import { z } from 'zod';
import type { Queryable } from '../db/client';
import { can, canManagePod, type Actor } from '../authz';
import { forbidden, invalid, notFound } from '../errors';
import { audit, notify } from '../platform';
import { parse, safeHttpUrl, text } from '../validation';

export type Provider = 'youtube' | 'vimeo' | 'loom' | 'gdrive' | 'external' | 'upload';

/** Embeddable providers (whitelist). Anything else is shown as an honest "Открыть запись" link. */
export function classifyVideoUrl(raw: string): { provider: Provider; url: string; embedUrl: string | null } {
  const url = safeHttpUrl(raw, { field: 'Ссылка на видео' });
  const u = new URL(url);
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    const id = host === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v') ?? u.pathname.split('/').filter(Boolean).pop();
    if (id && /^[\w-]{6,20}$/.test(id)) return { provider: 'youtube', url, embedUrl: `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&rel=0` };
  }
  if (host === 'vimeo.com') {
    const id = u.pathname.split('/').filter(Boolean)[0];
    if (id && /^\d+$/.test(id)) return { provider: 'vimeo', url, embedUrl: `https://player.vimeo.com/video/${id}` };
  }
  if (host === 'loom.com') {
    const id = u.pathname.split('/').filter(Boolean).pop();
    if (id && /^[a-f0-9]{16,40}$/i.test(id)) return { provider: 'loom', url, embedUrl: `https://www.loom.com/embed/${id}` };
  }
  if (host === 'drive.google.com') {
    const m = /\/file\/d\/([\w-]+)/.exec(u.pathname);
    if (m) return { provider: 'gdrive', url, embedUrl: `https://drive.google.com/file/d/${m[1]}/preview` };
  }
  return { provider: 'external', url, embedUrl: null };
}

function visibleClause() {
  return `(l.audience = 'all' or (l.audience = 'exam' and (l.exam = any($2::text[]) or $4))
           or (l.audience = 'pod' and l.pod_id = any($3::uuid[])))`;
}

export async function listLessons(q: Queryable, a: Actor, f: { exam?: string; section?: string; search?: string; kind?: string; mentor?: string }) {
  const podIds = [...new Set([...a.memberPodIds, ...a.mentorPodIds])];
  const term = (f.search ?? '').trim().slice(0, 80).replace(/[%_\\]/g, '');
  return q.query(
    `select l.id, l.title, l.exam, l.section, l.topic, l.kind, l.provider, l.duration_sec, l.published_at,
            m.display_name as mentor_name, lp.completed_at, lp.completion_method, lp.position_sec
       from lessons l left join profiles m on m.id = l.mentor_id
       left join lesson_progress lp on lp.lesson_id = l.id and lp.user_id = $1
      where l.published_at is not null and ${visibleClause()}
        and ($5::text is null or l.exam = $5) and ($6::text is null or l.section = $6) and ($7::text is null or l.kind = $7)
        and ($8::uuid is null or l.mentor_id = $8)
        and ($9 = '' or l.title ilike '%' || $9 || '%' or l.topic ilike '%' || $9 || '%' or l.description ilike '%' || $9 || '%')
      order by l.published_at desc limit 100`,
    [a.id, a.examTracks, podIds, can(a, 'content.lessons.publish_all'), f.exam || null, f.section || null, f.kind || null, f.mentor || null, term],
  );
}

export async function lessonFacets(q: Queryable) {
  return q.query<{ exam: string; section: string }>(
    `select distinct exam, section from lessons where published_at is not null and section <> '' order by 1, 2`);
}

export async function getLesson(q: Queryable, a: Actor, id: string) {
  const podIds = [...new Set([...a.memberPodIds, ...a.mentorPodIds])];
  const [l] = await q.query(
    `select l.*, m.display_name as mentor_name, lp.position_sec, lp.completed_at, lp.completion_method
       from lessons l left join profiles m on m.id = l.mentor_id
       left join lesson_progress lp on lp.lesson_id = l.id and lp.user_id = $1
      where l.id = $5 and l.published_at is not null and ${visibleClause()}`,
    [a.id, a.examTracks, podIds, can(a, 'content.lessons.publish_all'), id],
  );
  if (!l) throw notFound('Урок не найден или недоступен');
  const resources = await q.query(`select * from resources where lesson_id=$1 order by created_at`, [id]);
  const embed = l.provider === 'upload' ? null : l.video_url ? classifyVideoUrl(l.video_url).embedUrl : null;
  return { lesson: l, resources, embedUrl: embed };
}

const lessonSchema = z.object({
  title: text(1, 160, 'Название'),
  description: z.string().trim().max(4000).default(''),
  exam: z.enum(['SAT', 'IELTS', 'AP', 'NUET'], { message: 'Выберите экзамен' }),
  section: z.string().trim().max(80).default(''),
  topic: z.string().trim().max(80).default(''),
  kind: z.enum(['lesson', 'recording', 'webinar']).default('lesson'),
  videoUrl: z.string().trim().optional(),
  storagePath: z.string().trim().max(300).optional(),
  durationMin: z.coerce.number().int().min(1).max(600).optional(),
  audience: z.enum(['all', 'exam', 'pod']),
  podId: z.string().uuid().optional().or(z.literal('')),
  eventId: z.string().uuid().optional().or(z.literal('')),
  resources: z.array(z.object({ title: z.string().trim().min(1).max(160), url: z.string() })).max(10).default([]),
});

export async function createLesson(q: Queryable, a: Actor, input: z.input<typeof lessonSchema>) {
  const d = parse(lessonSchema, input);
  if (d.audience === 'pod') {
    if (!d.podId || !canManagePod(a, d.podId)) throw forbidden('Публиковать в Pod может его ментор или Operations');
  } else if (!can(a, 'content.lessons.publish_all')) {
    throw forbidden('Публикация для всех доступна Media и Operations');
  }
  if (!d.videoUrl && !d.storagePath) throw invalid('Добавьте ссылку на запись или загрузите файл');
  const video = d.videoUrl ? classifyVideoUrl(d.videoUrl) : null;
  if (d.storagePath && !/^lessons\/[\w-]+\/[\w.-]+$/.test(d.storagePath)) throw invalid('Некорректный файл');
  const [l] = await q.query(
    `insert into lessons (title, description, exam, section, topic, kind, provider, video_url, storage_path, duration_sec,
                          mentor_id, audience, pod_id, event_id, published_at, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now(),$11) returning id`,
    [d.title, d.description, d.exam, d.section, d.topic, d.kind, video ? video.provider : 'upload', video?.url ?? null,
     d.storagePath ?? null, d.durationMin ? d.durationMin * 60 : null, a.id, d.audience,
     d.audience === 'pod' ? d.podId : null, d.eventId || null],
  );
  for (const r of d.resources) {
    await q.query(`insert into resources (lesson_id, title, url, created_by) values ($1,$2,$3,$4)`, [l.id, r.title, safeHttpUrl(r.url), a.id]);
  }
  if (d.audience === 'pod' && d.podId) {
    const members = await q.query<{ user_id: string }>(`select user_id from pod_memberships where pod_id=$1 and left_at is null`, [d.podId]);
    await notify(q, members.map((m) => m.user_id), { kind: 'material_new', title: `Новый урок: ${d.title}`, link: `/app/lessons/${l.id}` });
  }
  await audit(q, a.id, 'lesson.publish', { type: 'lesson', id: l.id }, { audience: d.audience });
  return l.id as string;
}

/** Position is only saved for players that expose it (YouTube API, uploaded files). */
export async function saveProgress(q: Queryable, a: Actor, lessonId: string, positionSec: number, completed: boolean, method: 'player' | 'manual') {
  await getLesson(q, a, lessonId);
  const pos = Math.max(0, Math.min(Math.floor(positionSec || 0), 24 * 3600));
  await q.query(
    `insert into lesson_progress (lesson_id, user_id, position_sec, completed_at, completion_method) values ($1,$2,$3, case when $4 then now() end, case when $4 then $5 end)
     on conflict (lesson_id, user_id) do update set position_sec = excluded.position_sec, updated_at = now(),
       completed_at = coalesce(lesson_progress.completed_at, excluded.completed_at),
       completion_method = coalesce(lesson_progress.completion_method, excluded.completion_method)`,
    [lessonId, a.id, pos, completed, method]);
}

export async function continueLesson(q: Queryable, a: Actor) {
  const [l] = await q.query(
    `select l.id, l.title, l.exam, lp.position_sec, l.duration_sec from lesson_progress lp join lessons l on l.id = lp.lesson_id
      where lp.user_id=$1 and lp.completed_at is null and lp.position_sec > 0 order by lp.updated_at desc limit 1`, [a.id]);
  return l ?? null;
}
