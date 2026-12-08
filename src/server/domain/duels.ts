import type { Database, Queryable } from '../db/client';
import { assertCan, assertCanManagePod, EXAMS, type Actor } from '../authz';
import { AppError, conflict, forbidden, invalid, notFound } from '../errors';
import { audit, notify, rateLimit } from '../platform';
import { kzWeekStart, kzDayStart, addDays } from '@/lib/time';

export const DUEL = {
  questions: 3,
  answerSeconds: 30,
  graceMs: 2000, // network allowance on top of the answer window
  matchMinutes: 10,
  invitationMinutes: 30,
  points: { win: 3, draw: 1, loss: 0 },
};

export function decideOutcome(p1: { correct: number; timeMs: number }, p2: { correct: number; timeMs: number }): 'player1' | 'player2' | 'draw' {
  if (p1.correct !== p2.correct) return p1.correct > p2.correct ? 'player1' : 'player2';
  if (p1.timeMs !== p2.timeMs) return p1.timeMs < p2.timeMs ? 'player1' : 'player2';
  return 'draw';
}

async function expireInvitations(q: Queryable) {
  await q.query(`update duel_invitations set status = 'expired' where status = 'pending' and expires_at < now()`);
}

export async function duelSections(q: Queryable) {
  return q.query<{ exam: string; section: string; n: number }>(
    `select qu.exam, qu.section, count(*)::int as n from questions qu join content_banks b on b.id = qu.bank_id
      where b.kind = 'duel' and qu.deleted_at is null group by 1,2 having count(*) >= 3 order by 1,2`,
  );
}

export async function invite(q: Queryable, a: Actor, opponentId: string, exam: string, section: string) {
  if (!EXAMS.includes(exam as never)) throw invalid('Выберите экзамен');
  if (opponentId === a.id) throw invalid('Нельзя вызвать самого себя');
  await rateLimit(q, 'duel_invite', a.id, 10, 3600);
  await expireInvitations(q);
  const [opp] = await q.query(`select id, display_name, is_demo from profiles where id=$1 and onboarded_at is not null`, [opponentId]);
  if (!opp) throw notFound('Участник не найден');
  if (opp.is_demo !== a.isDemo) throw forbidden();
  const [{ n }] = await q.query(
    `select count(*)::int as n from questions qu join content_banks b on b.id = qu.bank_id
      where b.kind='duel' and qu.deleted_at is null and qu.exam=$1 and qu.section=$2`, [exam, section]);
  if (n < DUEL.questions) throw invalid('В этом разделе пока недостаточно вопросов для дуэли');
  const [dup] = await q.query(
    `select 1 from duel_invitations where challenger_id=$1 and opponent_id=$2 and status='pending'`, [a.id, opponentId]);
  if (dup) throw conflict('Приглашение этому участнику уже отправлено');
  const [inv] = await q.query(
    `insert into duel_invitations (challenger_id, opponent_id, exam, section, expires_at)
     values ($1,$2,$3,$4, now() + make_interval(mins => $5)) returning *`,
    [a.id, opponentId, exam, section, DUEL.invitationMinutes],
  );
  await notify(q, [opponentId], {
    kind: 'duel_invite', title: `${a.displayName} вызывает вас на дуэль`, body: `${exam} · ${section}`, link: '/app/duels',
    dedupeKey: `duel_invite:${inv.id}`,
  });
  return inv;
}

export async function cancelInvitation(q: Queryable, a: Actor, invitationId: string) {
  const r = await q.query(
    `update duel_invitations set status='cancelled', responded_at=now() where id=$1 and challenger_id=$2 and status='pending' returning id`,
    [invitationId, a.id]);
  if (!r.length) throw invalid('Приглашение уже неактивно');
}

/** Accept/decline. Race-safe: the invitation row is locked and the match has a UNIQUE invitation_id. */
export async function respond(q: Queryable, a: Actor, invitationId: string, accept: boolean) {
  const [inv] = await q.query(`select * from duel_invitations where id=$1 for update`, [invitationId]);
  if (!inv) throw notFound('Приглашение не найдено');
  if (inv.opponent_id !== a.id) throw forbidden();
  if (inv.status === 'accepted') {
    const [m] = await q.query(`select id from duel_matches where invitation_id=$1`, [invitationId]);
    return { matchId: m?.id as string | undefined };
  }
  if (inv.status !== 'pending') throw invalid('Приглашение уже неактивно');
  if (new Date(inv.expires_at) < new Date()) {
    await q.query(`update duel_invitations set status='expired' where id=$1`, [invitationId]);
    throw invalid('Срок приглашения истёк');
  }
  if (!accept) {
    await q.query(`update duel_invitations set status='declined', responded_at=now() where id=$1`, [invitationId]);
    await notify(q, [inv.challenger_id], { kind: 'duel_declined', title: `${a.displayName} отклонил(а) вызов`, link: '/app/duels' });
    return { matchId: undefined };
  }
  const qs = await q.query<{ id: string }>(
    `select qv.id from questions qu join content_banks b on b.id = qu.bank_id and b.kind = 'duel'
       join question_versions qv on qv.question_id = qu.id and qv.version = qu.current_version
      where qu.deleted_at is null and qu.exam=$1 and qu.section=$2 order by random() limit $3`,
    [inv.exam, inv.section, DUEL.questions],
  );
  if (qs.length < DUEL.questions) throw invalid('В разделе недостаточно вопросов');
  const pods = async (uid: string) =>
    (await q.query<{ pod_id: string }>(`select pod_id from pod_memberships where user_id=$1 and left_at is null`, [uid])).map((r) => r.pod_id);
  const [m] = await q.query(
    `insert into duel_matches (invitation_id, exam, section, player1_id, player2_id, deadline_at, p1_pod_ids, p2_pod_ids)
     values ($1,$2,$3,$4,$5, now() + make_interval(mins => $6), $7::uuid[], $8::uuid[]) returning id`,
    [invitationId, inv.exam, inv.section, inv.challenger_id, inv.opponent_id, DUEL.matchMinutes,
     await pods(inv.challenger_id), await pods(inv.opponent_id)],
  );
  for (let i = 0; i < qs.length; i++) {
    await q.query(`insert into duel_questions (match_id, idx, question_version_id) values ($1,$2,$3)`, [m.id, i, qs[i].id]);
  }
  await q.query(`update duel_invitations set status='accepted', responded_at=now() where id=$1`, [invitationId]);
  await notify(q, [inv.challenger_id], { kind: 'duel_accepted', title: `${a.displayName} принял(а) вызов`, link: `/app/duels/${m.id}` });
  return { matchId: m.id as string };
}

/**
 * The state one player sees. Showing a question stamps `shown_at` with the DB clock
 * the first time; the answer window is measured from that stamp, never from the client.
 */
export async function matchState(q: Queryable, a: Actor, matchId: string) {
  await finalizeIfDue(q, matchId);
  const [m] = await q.query(
    `select m.*, p1.display_name as p1_name, p2.display_name as p2_name from duel_matches m
       join profiles p1 on p1.id = m.player1_id join profiles p2 on p2.id = m.player2_id where m.id=$1`,
    [matchId],
  );
  if (!m) throw notFound('Матч не найден');
  if (m.player1_id !== a.id && m.player2_id !== a.id) throw forbidden();
  const answers = await q.query(
    `select da.*, qv.correct_index from duel_answers da join duel_questions dq on dq.match_id = da.match_id and dq.idx = da.idx
       join question_versions qv on qv.id = dq.question_version_id where da.match_id=$1 and da.user_id=$2 order by da.idx`,
    [matchId, a.id],
  );
  const base = {
    match: {
      id: m.id, exam: m.exam, section: m.section, status: m.status as 'active' | 'finished', deadlineAt: m.deadline_at,
      me: m.player1_id === a.id ? 'player1' : 'player2', p1Name: m.p1_name, p2Name: m.p2_name,
      result: m.result, p1Correct: m.p1_correct, p2Correct: m.p2_correct, p1TimeMs: m.p1_time_ms, p2TimeMs: m.p2_time_ms,
    },
    myAnswers: answers.filter((x) => x.answered_at || x.timed_out).map((x) => ({
      idx: x.idx, isCorrect: x.is_correct, timedOut: x.timed_out, elapsedMs: x.elapsed_ms,
      // correct answers are revealed only after the player's own answer is accepted
      correctIndex: x.correct_index, selectedIndex: x.selected_index,
    })),
  };
  if (m.status !== 'active') return { ...base, current: null };
  const done = base.myAnswers.length;
  if (done >= DUEL.questions) return { ...base, current: null, waiting: true };
  await q.query(
    `insert into duel_answers (match_id, idx, user_id) values ($1,$2,$3) on conflict do nothing`, [matchId, done, a.id]);
  const [cur] = await q.query(
    `select da.shown_at, qv.stem, qv.choices, now() as server_now from duel_answers da
       join duel_questions dq on dq.match_id = da.match_id and dq.idx = da.idx
       join question_versions qv on qv.id = dq.question_version_id
      where da.match_id=$1 and da.idx=$2 and da.user_id=$3`,
    [matchId, done, a.id],
  );
  const deadline = new Date(cur.shown_at).getTime() + DUEL.answerSeconds * 1000;
  return {
    ...base,
    current: {
      idx: done, stem: cur.stem as string, choices: cur.choices as string[],
      secondsLeft: Math.max(0, Math.round((deadline - new Date(cur.server_now).getTime()) / 1000)),
    },
  };
}

/** Idempotent: a repeated answer for the same question returns the stored result. */
export async function answerDuel(q: Queryable, a: Actor, matchId: string, idx: number, selectedIndex: number) {
  await rateLimit(q, 'duel_answer', a.id, 60, 60);
  const [m] = await q.query(`select * from duel_matches where id=$1`, [matchId]);
  if (!m) throw notFound('Матч не найден');
  if (m.player1_id !== a.id && m.player2_id !== a.id) throw forbidden();
  if (m.status !== 'active') throw new AppError('CLOSED', 'Матч уже завершён');
  const [row] = await q.query(
    `select da.*, qv.correct_index, jsonb_array_length(qv.choices) as n,
            (extract(epoch from (now() - da.shown_at)) * 1000)::int as elapsed
       from duel_answers da join duel_questions dq on dq.match_id = da.match_id and dq.idx = da.idx
       join question_versions qv on qv.id = dq.question_version_id
      where da.match_id=$1 and da.idx=$2 and da.user_id=$3 for update of da`,
    [matchId, idx, a.id],
  );
  if (!row) throw invalid('Сначала откройте вопрос');
  if (!(row.answered_at || row.timed_out)) {
    if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= row.n) throw invalid('Выберите вариант');
    const timedOut = row.elapsed > DUEL.answerSeconds * 1000 + DUEL.graceMs;
    await q.query(
      `update duel_answers set answered_at = now(), selected_index = $4, is_correct = $5, elapsed_ms = $6, timed_out = $7
        where match_id=$1 and idx=$2 and user_id=$3`,
      [matchId, idx, a.id, timedOut ? null : selectedIndex, !timedOut && selectedIndex === row.correct_index,
       Math.min(row.elapsed, DUEL.answerSeconds * 1000), timedOut],
    );
  }
  await finalizeIfDue(q, matchId);
}

async function ensureSeason(q: Queryable, scope: 'global' | 'pod', podId: string | null) {
  const [s] = await q.query(
    `select id from rating_seasons where scope=$1 and ended_at is null and ($2::uuid is null or pod_id=$2)`, [scope, podId]);
  if (s) return s.id as string;
  if (scope === 'pod') {
    const [p] = await q.query(`select 1 from pods where id=$1 and archived_at is null`, [podId]);
    if (!p) return null;
  }
  const [n] = await q.query(
    `insert into rating_seasons (scope, pod_id, title) values ($1,$2,'Сезон 1') returning id`, [scope, podId]);
  return n.id as string;
}

/**
 * Finalises a match exactly once: when both players finished or the match deadline passed.
 * The status flip `active -> finished` is the single winner; the ledger has UNIQUE(match, user, season).
 */
export async function finalizeIfDue(q: Queryable, matchId: string) {
  const [m] = await q.query(`select * from duel_matches where id=$1 for update`, [matchId]);
  if (!m || m.status !== 'active') return false;
  // questions whose answer window passed are timeouts (covers disconnects)
  await q.query(
    `update duel_answers set timed_out = true, is_correct = false, elapsed_ms = $2
      where match_id = $1 and answered_at is null and not timed_out
        and shown_at < now() - make_interval(secs => $3)`,
    [matchId, DUEL.answerSeconds * 1000, (DUEL.answerSeconds * 1000 + DUEL.graceMs) / 1000],
  );
  const stats = await q.query<{ user_id: string; finished: number; correct: number; time_ms: number }>(
    `select user_id, count(*) filter (where answered_at is not null or timed_out)::int as finished,
            count(*) filter (where is_correct)::int as correct,
            coalesce(sum(elapsed_ms) filter (where is_correct), 0)::int as time_ms
       from duel_answers where match_id = $1 group by user_id`,
    [matchId],
  );
  const s = (uid: string) => stats.find((x) => x.user_id === uid) ?? { finished: 0, correct: 0, time_ms: 0 };
  const p1 = s(m.player1_id);
  const p2 = s(m.player2_id);
  const bothDone = p1.finished >= DUEL.questions && p2.finished >= DUEL.questions;
  const [{ past }] = await q.query(`select now() > $1::timestamptz as past`, [new Date(m.deadline_at).toISOString()]);
  if (!bothDone && !past) return false;
  const result = decideOutcome({ correct: p1.correct, timeMs: p1.time_ms }, { correct: p2.correct, timeMs: p2.time_ms });
  const flipped = await q.query(
    `update duel_matches set status='finished', finished_at=now(), result=$2, winner_id=$3,
            p1_correct=$4, p2_correct=$5, p1_time_ms=$6, p2_time_ms=$7
      where id=$1 and status='active' returning id`,
    [matchId, result, result === 'player1' ? m.player1_id : result === 'player2' ? m.player2_id : null,
     p1.correct, p2.correct, p1.time_ms, p2.time_ms],
  );
  if (!flipped.length) return false;
  const outcome = (who: 'player1' | 'player2') => (result === 'draw' ? 'draw' : result === who ? 'win' : 'loss');
  const players: [string, 'win' | 'draw' | 'loss', string[]][] = [
    [m.player1_id, outcome('player1'), m.p1_pod_ids ?? []],
    [m.player2_id, outcome('player2'), m.p2_pod_ids ?? []],
  ];
  const globalSeason = await ensureSeason(q, 'global', null);
  for (const [uid, out, pods] of players) {
    const pts = DUEL.points[out];
    await q.query(
      `insert into rating_ledger (match_id, user_id, season_id, points, outcome) values ($1,$2,$3,$4,$5)
       on conflict (match_id, user_id, season_id) do nothing`,
      [matchId, uid, globalSeason, pts, out],
    );
    // Pod ratings: the Pods the player belonged to AT MATCH START (snapshot).
    for (const podId of pods) {
      const season = await ensureSeason(q, 'pod', podId);
      if (!season) continue;
      await q.query(
        `insert into rating_ledger (match_id, user_id, season_id, pod_id, points, outcome) values ($1,$2,$3,$4,$5,$6)
         on conflict (match_id, user_id, season_id) do nothing`,
        [matchId, uid, season, podId, pts, out],
      );
    }
  }
  return true;
}

export async function duelLobby(q: Queryable, a: Actor) {
  await expireInvitations(q);
  const [incoming, outgoing, active, history] = await Promise.all([
    q.query(`select i.*, p.display_name as challenger_name from duel_invitations i join profiles p on p.id = i.challenger_id
              where i.opponent_id=$1 and i.status='pending' order by i.created_at desc`, [a.id]),
    q.query(`select i.*, p.display_name as opponent_name from duel_invitations i join profiles p on p.id = i.opponent_id
              where i.challenger_id=$1 and i.status='pending' order by i.created_at desc`, [a.id]),
    q.query(`select m.id, m.exam, m.section, m.deadline_at, case when m.player1_id=$1 then p2.display_name else p1.display_name end as opponent
               from duel_matches m join profiles p1 on p1.id=m.player1_id join profiles p2 on p2.id=m.player2_id
              where (m.player1_id=$1 or m.player2_id=$1) and m.status='active' order by m.started_at desc`, [a.id]),
    q.query(`select m.id, m.exam, m.section, m.finished_at, m.result, m.player1_id,
                    case when m.player1_id=$1 then p2.display_name else p1.display_name end as opponent,
                    case when m.player1_id=$1 then m.p1_correct else m.p2_correct end as my_correct,
                    case when m.player1_id=$1 then m.p2_correct else m.p1_correct end as their_correct
               from duel_matches m join profiles p1 on p1.id=m.player1_id join profiles p2 on p2.id=m.player2_id
              where (m.player1_id=$1 or m.player2_id=$1) and m.status='finished' order by m.finished_at desc limit 20`, [a.id]),
  ]);
  for (const m of active) await finalizeIfDue(q, m.id);
  return { incoming, outgoing, active, history };
}

/** Background sweep (cron): finalises abandoned matches so ratings never hang. */
export async function sweepMatches(db: Database) {
  const due = await db.query<{ id: string }>(`select id from duel_matches where status='active' and deadline_at < now() limit 50`);
  for (const m of due) await db.tx((q) => finalizeIfDue(q, m.id));
  return due.length;
}

// ───────────── Leaderboards ─────────────
export async function standings(q: Queryable, seasonId: string, limit = 100) {
  return q.query<{ user_id: string; display_name: string; avatar_url: string | null; points: number; wins: number; draws: number; losses: number }>(
    `select l.user_id, p.display_name, p.avatar_url, sum(l.points)::int as points,
            count(*) filter (where outcome='win')::int as wins, count(*) filter (where outcome='draw')::int as draws,
            count(*) filter (where outcome='loss')::int as losses
       from rating_ledger l join profiles p on p.id = l.user_id
      where l.season_id = $1 group by l.user_id, p.display_name, p.avatar_url
      order by points desc, wins desc, p.display_name limit $2`,
    [seasonId, limit],
  );
}

export async function activeSeason(q: Queryable, scope: 'global' | 'pod', podId?: string) {
  const [s] = await q.query(
    `select * from rating_seasons where scope=$1 and ended_at is null and ($2::uuid is null or pod_id=$2)`, [scope, podId ?? null]);
  return s ?? null;
}

/** Weekly podium: top-3 by global rating points earned during a Kazakhstan week (Mon–Sun). */
export async function weeklyPodium(q: Queryable, weekStart = kzWeekStart()) {
  return q.query(
    `select l.user_id, p.display_name, p.avatar_url, sum(l.points)::int as points
       from rating_ledger l join rating_seasons s on s.id = l.season_id and s.scope='global'
       join profiles p on p.id = l.user_id
      where l.created_at >= $1::timestamptz and l.created_at < $2::timestamptz
      group by l.user_id, p.display_name, p.avatar_url having sum(l.points) > 0
      order by points desc, p.display_name limit 3`,
    [kzDayStart(weekStart).toISOString(), kzDayStart(addDays(weekStart, 7)).toISOString()],
  );
}

export async function latestPublication(q: Queryable, scope: 'global' | 'pod', podId?: string) {
  const [p] = await q.query(
    `select lp.*, pr.display_name as publisher from leaderboard_publications lp left join profiles pr on pr.id = lp.published_by
      where lp.scope=$1 and ($2::uuid is null or lp.pod_id=$2) order by lp.published_at desc limit 1`,
    [scope, podId ?? null],
  );
  return p ?? null;
}

/** Mentor publishes their Pod; Operations publishes global or any Pod. */
export async function publishLeaderboard(q: Queryable, a: Actor, scope: 'global' | 'pod', podId?: string) {
  if (scope === 'global') assertCan(a, 'ops.ratings.manage');
  else assertCanManagePod(a, podId!);
  const season = await activeSeason(q, scope, podId);
  if (!season) throw invalid('Нет активного сезона');
  const rows = await standings(q, season.id, 50);
  const snapshot = rows.map((r, i) => ({ rank: i + 1, name: r.display_name, avatarUrl: r.avatar_url, points: r.points, wins: r.wins, draws: r.draws, losses: r.losses, userId: r.user_id }));
  await q.query(
    `insert into leaderboard_publications (scope, pod_id, season_id, snapshot, published_by) values ($1,$2,$3,$4::jsonb,$5)`,
    [scope, podId ?? null, season.id, JSON.stringify(snapshot), a.id],
  );
  await audit(q, a.id, 'leaderboard.publish', { type: scope, id: podId ?? 'global' }, { rows: snapshot.length });
}

/** Reset = close the season and open a new one. Match history and the ledger stay. */
export async function resetRatings(q: Queryable, a: Actor, target: { scope: 'global' } | { scope: 'pod'; podId: string } | { scope: 'all_pods' }, confirm: string) {
  assertCan(a, 'ops.ratings.manage');
  if (confirm.trim().toUpperCase() !== 'СБРОС') throw invalid('Для подтверждения введите слово СБРОС');
  const where = target.scope === 'global' ? `scope='global'` : target.scope === 'pod' ? `scope='pod' and pod_id=$1` : `scope='pod'`;
  const closed = await q.query(
    `update rating_seasons set ended_at = now() where ended_at is null and ${where} returning scope, pod_id, title`,
    target.scope === 'pod' ? [target.podId] : [],
  );
  for (const s of closed) {
    const num = Number(String(s.title).replace(/\D/g, '')) || 1;
    await q.query(`insert into rating_seasons (scope, pod_id, title, started_by, reason) values ($1,$2,$3,$4,'Сброс рейтинга')`,
      [s.scope, s.pod_id, `Сезон ${num + 1}`, a.id]);
  }
  await audit(q, a.id, 'ratings.reset', { type: target.scope, id: target.scope === 'pod' ? target.podId : target.scope }, { seasons: closed.length });
  return closed.length;
}
