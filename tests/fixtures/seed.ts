import type { Database, Queryable, Row } from '@/server/db/client';
import { addDays, kzDayKey, kzDayStart, kzWeekStart } from '@/lib/time';

/**
 * Test fixture: fictional people and records for the isolated test database (in-memory PGlite in
 * Vitest, the local ./.pglite for browser checks). It is not part of the application bundle and
 * scripts/db-seed.ts refuses to load it into any server database. Questions are original examples,
 * NOT official exam questions.
 */

const SEED_PERSONAS = [
  { key: 'student', name: 'Айгерим С.', tracks: ['SAT', 'IELTS'], blurb: 'Участница двух Pod: SAT и IELTS' },
  { key: 'student_nopod', name: 'Алия Н.', tracks: ['NUET'], blurb: 'Участница без назначенного Pod' },
  { key: 'mentor', name: 'Ерлан К.', tracks: ['SAT', 'IELTS'], blurb: 'Ментор SAT Pod 1 и участник IELTS Pod 2' },
  { key: 'ops', name: 'Камила Т.', tracks: [], blurb: 'Operations admin, head Program Operations' },
  { key: 'media', name: 'Бекзат О.', tracks: [], blurb: 'Head Media' },
  { key: 'events', name: 'Асель Ж.', tracks: [], blurb: 'Сотрудник Events' },
  { key: 'cos', name: 'Руслан А.', tracks: [], blurb: 'Chief of Staff' },
  { key: 'ceo', name: 'Дана М.', tracks: [], blurb: 'CEO' },
  { key: 'support', name: 'Олжас Б.', tracks: [], blurb: 'Support agent' },
  { key: 'curator', name: 'Гульнара Б.', tracks: [], blurb: 'Curator: обзор организации и департаментов' },
  { key: 'admin', name: 'Ильяс Н.', tracks: [], blurb: 'Platform Administrator' },
  { key: 'partner', name: 'Мирас Ж.', tracks: [], blurb: 'Head Partnerships' },
] as const;

/** Who is who in the fixture, for tests and the local sign-in screen. */
export const TEST_PERSONAS = {
  ceo: 'Дана М.', chiefOfStaff: 'Руслан А.', curator: 'Гульнара Б.', platformAdmin: 'Ильяс Н.',
  opsHead: 'Камила Т.', mediaHead: 'Бекзат О.', partnershipsHead: 'Мирас Ж.', eventsMember: 'Асель Ж.',
  support: 'Олжас Б.', mentor: 'Ерлан К.', participant: 'Айгерим С.', newcomer: 'Алия Н.',
} as const;

const OTHERS = [
  { key: 'daniyar', name: 'Данияр Е.', tracks: ['SAT'] },
  { key: 'madina', name: 'Мадина Р.', tracks: ['SAT'] },
  { key: 'arman', name: 'Арман Т.', tracks: ['IELTS'] },
  { key: 'zhanel', name: 'Жанель К.', tracks: ['AP'] },
  { key: 'timur', name: 'Тимур С.', tracks: ['NUET'] },
  { key: 'saule', name: 'Сауле И.', tracks: ['IELTS', 'AP'] },
  { key: 'nurlan', name: 'Нурлан Д.', tracks: ['NUET'] },
];

type Q = [exam: string, section: string, topic: string, stem: string, choices: string[], correct: number, explanation: string, difficulty?: "easy"|"medium"|"hard"];

// Original demo questions (пример). Not taken from official tests.
const QUESTIONS: Q[] = [
  ["SAT","Math","Advanced Math","For the quadratic function f(x)=x²−(k+3)x+3k, one zero is twice the other. If k>3, what is k?",["4","5","6","9"],2,"Factor (x−3)(x−k). Since k>3, k=2×3=6.","hard"],
  ["SAT","Reading and Writing","Transitions","A study found that urban trees reduced surface temperature during the day. ______, researchers observed little change in overnight air temperatures. Which transition best completes the text?",["Consequently","However","Furthermore","For instance"],1,"The second sentence contrasts the reported daytime and nighttime effects.","medium"],
  ["IELTS","Reading","True/False/Not Given","Text: In 2019, the city began collecting rainwater at schools. The tanks supplied gardens during the summer. Officials measured savings in water use, but did not record maintenance costs. Statement: The study found that maintenance costs decreased.",["True","False","Not Given"],2,"Maintenance costs were not recorded, so whether they decreased is unknown.","medium"],
  ["IELTS","Reading","Matching Headings","Paragraph: Early maps of the river used different scales, making direct comparison impossible. Researchers identified unchanged landmarks, then aligned the maps with satellite images. Choose the best heading.",["Unexpected costs of river transport","A method for comparing historical records","A decline in satellite accuracy","The history of river navigation"],1,"The paragraph explains a method to align records using common landmarks.","hard"],
  ["AP","Calculus AB","Accumulation","A rate is given by r(t)=6t−3t² for 0≤t≤3. Which value equals the net accumulation from t=0 to t=3?",["0","9","18","27"],0,"Integrate: [3t²−t³] from 0 to 3 equals 27−27=0.","medium"],
  ["AP","Calculus BC","Series","Which interval describes convergence of the series Σ (x/3)^n/n, n≥1?",["(−3,3)","[−3,3]","[−3,3)","(−3,3]"],2,"The radius is 3. At −3 the alternating harmonic series converges; at 3 the harmonic series diverges.","hard"],
  ["NUET","Math","Rates","Two pumps deliver 8 and 12 litres per minute. Both run together for 3 minutes, then the first stops. When will a 180-litre tank be full?",["9 minutes","12 minutes","13 minutes","15 minutes"],2,"The first 3 minutes supply 60 litres; the remaining 120 litres take 10 minutes.","medium"],
  ["NUET","Critical Thinking","Assumptions","A library extended opening hours and visitor numbers rose. The manager concludes the extra hours caused the increase. Which assumption is necessary?",["All visitors came during the new hours","No unrelated major change explains the increase","Visitor numbers will rise next year","Library staff prefer the schedule"],1,"Without excluding a competing explanation, the observed increase cannot establish the claimed causal link.","hard"],
  ['SAT', 'Math', 'Linear equations', 'Пример. Если 4x − 7 = 21, чему равен x?', ['5', '6', '7', '8'], 2, '4x = 28, значит x = 7.'],
  ['SAT', 'Math', 'Linear equations', 'Пример. Прямая проходит через точки (0, 3) и (2, 7). Каков её угловой коэффициент?', ['1', '2', '3', '4'], 1, '(7 − 3) / (2 − 0) = 2.'],
  ['SAT', 'Math', 'Percentages', 'Пример. Цена 80 увеличилась на 25%. Новая цена?', ['95', '100', '105', '120'], 1, '80 × 1,25 = 100.'],
  ['SAT', 'Math', 'Quadratics', 'Пример. Сколько действительных корней у x² + 4 = 0?', ['0', '1', '2', 'Бесконечно много'], 0, 'x² = −4 не имеет действительных решений.'],
  ['SAT', 'Math', 'Ratios', 'Пример. В классе отношение мальчиков к девочкам 2 : 3, всего 25 учеников. Сколько девочек?', ['10', '12', '15', '18'], 2, '25 / 5 = 5 частей по 5, девочек 3 × 5 = 15.'],
  ['SAT', 'Reading and Writing', 'Grammar', 'Example. Choose the correct option: "Each of the students ___ a notebook."', ['have', 'has', 'are having', 'were having'], 1, '"Each" is singular, so the verb is "has".'],
  ['SAT', 'Reading and Writing', 'Transitions', 'Example. "The experiment failed twice; ___, the team tried a third time." Choose the best transition.', ['nevertheless', 'similarly', 'for example', 'in contrast to'], 0, 'The team continued despite failure — "nevertheless".'],
  ['SAT', 'Reading and Writing', 'Vocabulary in context', 'Example. In "a candid review", the word "candid" most nearly means:', ['hidden', 'honest', 'brief', 'angry'], 1, '"Candid" means frank and honest.'],
  ['IELTS', 'Vocabulary', 'Academic words', 'Example. Choose the closest meaning of "substantial".', ['tiny', 'considerable', 'temporary', 'invisible'], 1, '"Substantial" means large in size or importance.'],
  ['IELTS', 'Vocabulary', 'Collocations', 'Example. Complete: "to ___ a decision".', ['do', 'make', 'take on', 'put'], 1, 'The natural collocation is "make a decision".'],
  ['IELTS', 'Vocabulary', 'Linking words', 'Example. Which word introduces a contrast?', ['Moreover', 'However', 'Therefore', 'Furthermore'], 1, '"However" signals contrast.'],
  ['IELTS', 'Grammar', 'Tenses', 'Example. "By next year, she ___ here for a decade."', ['works', 'will have worked', 'worked', 'is working'], 1, 'Future perfect for an action completed by a future time.'],
  ['IELTS', 'Grammar', 'Articles', 'Example. "She is ___ honest person."', ['a', 'an', 'the', '—'], 1, '"Honest" starts with a vowel sound, so "an".'],
  ['IELTS', 'Reading', 'True/False/Not Given', 'Example. Text: "The library opens at 9." Statement: "The library closes at 6." Answer?', ['True', 'False', 'Not Given'], 2, 'The text says nothing about closing time.'],
  ['AP', 'Calculus', 'Derivatives', 'Example. What is the derivative of f(x) = 3x²?', ['3x', '6x', 'x³', '6'], 1, 'Power rule: 2 · 3x = 6x.'],
  ['AP', 'Calculus', 'Limits', 'Example. lim (x→2) of (x + 3) equals:', ['2', '3', '5', 'does not exist'], 2, 'Substitute x = 2: 5.'],
  ['AP', 'Calculus', 'Integrals', 'Example. ∫ 2x dx equals:', ['x² + C', '2x² + C', 'x + C', '2 + C'], 0, 'The antiderivative of 2x is x² + C.'],
  ['AP', 'Biology', 'Cells', 'Example. Which organelle carries out photosynthesis?', ['Mitochondrion', 'Chloroplast', 'Ribosome', 'Nucleus'], 1, 'Photosynthesis happens in chloroplasts.'],
  ['AP', 'Biology', 'Genetics', 'Example. A cross Aa × Aa gives which share of aa offspring?', ['0%', '25%', '50%', '75%'], 1, 'Punnett square: 1 of 4 is aa.'],
  ['NUET', 'Math', 'Arithmetic', 'Пример. Чему равно 15% от 240?', ['24', '30', '36', '40'], 2, '0,15 × 240 = 36.'],
  ['NUET', 'Math', 'Algebra', 'Пример. Если a + b = 10 и a − b = 4, чему равно a?', ['3', '6', '7', '14'], 2, 'Сложив уравнения: 2a = 14, a = 7.'],
  ['NUET', 'Math', 'Geometry', 'Пример. Сумма внутренних углов треугольника равна:', ['90°', '180°', '270°', '360°'], 1, 'Сумма углов треугольника — 180°.'],
  ['NUET', 'Math', 'Sequences', 'Пример. Продолжите ряд: 2, 6, 18, 54, …', ['72', '108', '162', '216'], 2, 'Каждый член умножается на 3: 54 × 3 = 162.'],
  ['NUET', 'Critical Thinking', 'Logic', 'Пример. Все A — это B. Некоторые B — это C. Что точно верно?', ['Все A — это C', 'Некоторые A — это C', 'Все A — это B', 'Ни одно A не C'], 2, 'Надёжно следует только исходная посылка «все A — это B».'],
  ['NUET', 'Critical Thinking', 'Assumptions', 'Пример. «Магазин закрыт, значит сегодня выходной». Какое допущение сделано?', ['Магазин закрывается только в выходные', 'Магазин большой', 'Сегодня понедельник', 'Магазин новый'], 0, 'Вывод верен, только если магазин закрыт исключительно в выходные.'],
  ['NUET', 'Critical Thinking', 'Patterns', 'Пример. Какое слово лишнее: яблоко, груша, морковь, слива?', ['яблоко', 'груша', 'морковь', 'слива'], 2, 'Морковь — овощ, остальные — фрукты.'],
];

const WORDS = [
  ['meticulous', '/məˈtɪkjələs/', 'adjective', 'Showing great attention to detail; very careful and precise.', 'She kept meticulous notes for every practice test.'],
  ['ambiguous', '/æmˈbɪɡjuəs/', 'adjective', 'Open to more than one interpretation.', 'The question was ambiguous, so two answers seemed possible.'],
  ['perseverance', '/ˌpɜːsɪˈvɪərəns/', 'noun', 'Continued effort despite difficulties.', 'Her perseverance paid off on the third mock exam.'],
  ['concise', '/kənˈsaɪs/', 'adjective', 'Giving a lot of information clearly in few words.', 'Keep your essay introduction concise.'],
  ['infer', '/ɪnˈfɜː/', 'verb', 'To reach a conclusion from evidence and reasoning.', 'What can you infer from the second paragraph?'],
  ['substantiate', '/səbˈstænʃieɪt/', 'verb', 'To provide evidence to support a claim.', 'Substantiate each argument with an example.'],
  ['diligent', '/ˈdɪlɪdʒənt/', 'adjective', 'Having or showing care in one’s work.', 'Diligent review before the exam made a difference.'],
  ['coherent', '/kəʊˈhɪərənt/', 'adjective', 'Logical and consistent.', 'A coherent essay connects every paragraph to the thesis.'],
];

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function ins(q: Queryable, table: string, obj: Record<string, unknown>): Promise<Row> {
  const keys = Object.keys(obj);
  const vals = keys.map((k) => {
    const v = obj[k];
    if (v instanceof Date) return v.toISOString();
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) return JSON.stringify(v);
    if (Array.isArray(v) && (k === 'choices' || k === 'materials' || k === 'payload' || k === 'snapshot')) return JSON.stringify(v);
    return v;
  });
  const [r] = await q.query(
    `insert into ${table} (${keys.join(',')}) values (${keys.map((_, i) => `$${i + 1}`).join(',')}) returning *`, vals);
  return r;
}

const at = (day: string, hh: number, mm = 0) => new Date(kzDayStart(day).getTime() + (hh * 60 + mm) * 60_000);

export async function ensureTestSeed(db: Database) {
  const [exists] = await db.query(`select 1 from audit_logs where action = 'test.seed' limit 1`);
  if (exists) return false;
  await db.tx((q) => seed(q));
  return true;
}

async function seed(q: Queryable) {
  const rand = rng(20261207);
  const today = kzDayKey();
  const week = kzWeekStart();
  const now = new Date();
  const P: Record<string, string> = {};

  for (const p of [...SEED_PERSONAS, ...OTHERS]) {
    const r = await ins(q, 'profiles', {
      display_name: p.name, is_demo: false, exam_tracks: [...p.tracks], onboarded_at: addDaysDate(now, -40),
      goal: p.key === 'student' ? 'Набрать 1450+ на SAT и 7.5 на IELTS' : null,
    });
    P[p.key] = r.id;
  }

  // organisation
  const role = (key: string, r: string, permissions?: string[]) =>
    ins(q, 'organization_role_assignments', { user_id: P[key], role: r, note: 'Тестовые данные', ...(permissions ? { permissions } : {}) });
  await role('ops', 'operations_admin');
  await role('cos', 'chief_of_staff');
  await role('ceo', 'ceo');
  await role('support', 'support_agent');
  await role('curator', 'curator', ['org.overview', 'departments.view']);
  await role('admin', 'platform_admin');
  const dept = async (slug: string) => (await q.query(`select id from departments where slug=$1`, [slug]))[0].id as string;
  const D = { ops: await dept('operations_programs'), media: await dept('mass_media'), partnerships: await dept('partnerships'),
    hr: await dept('hr'), events: await dept('events'), tech: await dept('tech_staff') };
  const member = async (d: string, key: string, r: 'head' | 'staff', title: string) =>
    ins(q, 'department_memberships', { department_id: d, user_id: P[key], role: r, title });
  await member(D.ops, 'ops', 'head', 'Head of Operations and Programs');
  await member(D.media, 'media', 'head', 'Head of Mass Media');
  await member(D.partnerships, 'partner', 'head', 'Head of Partnerships');
  await member(D.events, 'events', 'staff', 'Event coordinator');
  await member(D.hr, 'cos', 'head', 'HR (временно)');
  await member(D.tech, 'support', 'staff', 'Поддержка участников');

  // pods
  const pod = async (exam: string, number: number, description: string) => {
    const r = await ins(q, 'pods', { exam, number, description, created_by: P.ops, created_at: addDaysDate(now, -45) });
    await ins(q, 'chat_channels', { kind: 'pod', pod_id: r.id, title: `Чат ${exam} Pod ${number}` });
    await ins(q, 'rating_seasons', { scope: 'pod', pod_id: r.id, title: 'Сезон 1', started_at: addDaysDate(now, -45) });
    return r.id as string;
  };
  const SAT1 = await pod('SAT', 1, 'Цель — 1400+. Математика и Reading & Writing.');
  const IELTS2 = await pod('IELTS', 2, 'Academic IELTS, цель — 7.0+.');
  const AP1 = await pod('AP', 1, 'AP Calculus AB и AP Biology.');
  const NUET1 = await pod('NUET', 1, 'Математика и критическое мышление.');
  const podMember = (podId: string, key: string, daysAgo: number) =>
    ins(q, 'pod_memberships', { pod_id: podId, user_id: P[key], joined_at: addDaysDate(now, -daysAgo), join_reason: 'Назначение Operations', added_by: P.ops });
  await podMember(SAT1, 'student', 40); await podMember(SAT1, 'daniyar', 40); await podMember(SAT1, 'madina', 4);
  await podMember(IELTS2, 'student', 40); await podMember(IELTS2, 'arman', 40); await podMember(IELTS2, 'mentor', 30);
  await podMember(AP1, 'zhanel', 40); await podMember(NUET1, 'timur', 40);
  // history example: Тимур was moved from AP to NUET
  await ins(q, 'pod_memberships', { pod_id: AP1, user_id: P.timur, joined_at: addDaysDate(now, -44), left_at: addDaysDate(now, -41), join_reason: 'Назначение Operations', leave_reason: 'Перевод: выбрал NUET', added_by: P.ops, removed_by: P.ops });
  const mentorOf = (podId: string, key: string) => ins(q, 'mentor_assignments', { pod_id: podId, mentor_id: P[key], started_at: addDaysDate(now, -44), reason: 'Назначение Operations', assigned_by: P.ops });
  await mentorOf(SAT1, 'mentor'); await mentorOf(IELTS2, 'saule'); await mentorOf(AP1, 'saule'); await mentorOf(NUET1, 'nurlan');

  // weekly plans
  for (const [podId, author] of [[SAT1, 'mentor'], [IELTS2, 'saule']] as const) {
    for (let w = -3; w <= 0; w++) {
      const ws = addDays(week, w * 7);
      await ins(q, 'weekly_plans', {
        pod_id: podId, week_start: ws, title: w === 0 ? 'Неделя: повторение и пробный тест' : `План недели ${ws}`,
        body: '• Разобрать ошибки прошлой недели\n• Выполнить задания до срока\n• Прийти на встречу Pod во вторник 19:00',
        status: 'published', published_at: at(ws, 9), author_id: P[author],
      });
    }
    await ins(q, 'weekly_plans', { pod_id: podId, week_start: addDays(week, 7), title: 'Черновик следующей недели', body: 'Черновик — участники его не видят.', status: 'draft', author_id: P[author] });
  }

  // assignments with frozen recipients and realistic statuses
  const asg = async (podId: string, title: string, dueDay: string, recipients: string[], subs: Record<string, 'on_time' | 'late'>, closed = false) => {
    const due = at(dueDay, 23, 59);
    const a = await ins(q, 'assignments', {
      pod_id: podId, title, description: 'Выполните задание и прикрепите ответ текстом или ссылкой на документ.', due_at: due,
      materials: [], status: closed ? 'closed' : 'open', closed_at: closed ? addDaysDate(due, 2) : null,
      created_by: P[podId === SAT1 ? 'mentor' : 'saule'], created_at: addDaysDate(due, -7),
    });
    for (const r of recipients) await ins(q, 'assignment_recipients', { assignment_id: a.id, user_id: P[r], added_at: addDaysDate(due, -7) });
    for (const [k, s] of Object.entries(subs)) {
      const when = s === 'late' ? addDaysDate(due, 1) : addDaysDate(due, -1);
      const sub = await ins(q, 'submissions', { assignment_id: a.id, user_id: P[k], content: 'Мой ответ (демо).', submitted_at: when, first_submitted_at: when, is_late: s === 'late' });
      await ins(q, 'submission_versions', { submission_id: sub.id, version: 1, content: sub.content, saved_at: when, is_late: s === 'late' });
    }
    return a.id as string;
  };
  await asg(SAT1, 'Linear equations: 20 задач', addDays(today, -20), ['student', 'daniyar'], { student: 'on_time', daniyar: 'late' }, true);
  await asg(SAT1, 'Reading: 2 пассажа с разбором', addDays(today, -13), ['student', 'daniyar'], { student: 'on_time' });
  await asg(SAT1, 'Grammar: transitions', addDays(today, -6), ['student', 'daniyar'], { student: 'late', daniyar: 'on_time' });
  const curSat = await asg(SAT1, 'Пробная секция Math (35 мин)', addDays(today, 2), ['student', 'daniyar', 'madina'], { daniyar: 'on_time' });
  await asg(SAT1, 'Эссе-рефлексия по ошибкам', addDays(today, 6), ['student', 'daniyar', 'madina'], {});
  await asg(IELTS2, 'Writing Task 1: описание графика', addDays(today, -9), ['student', 'arman', 'mentor'], { student: 'on_time', arman: 'on_time', mentor: 'late' });
  await asg(IELTS2, 'Speaking: запись ответа Part 2', addDays(today, 3), ['student', 'arman', 'mentor'], { arman: 'on_time' });
  await asg(AP1, 'Derivatives practice set', addDays(today, 1), ['zhanel'], {});
  await asg(NUET1, 'Critical thinking: 15 задач', addDays(today, 4), ['timur'], {});

  // meetings: Tuesdays 19:00 Astana
  const tuesday = addDays(week, 1);
  for (const [podId, mentorKey, roster] of [[SAT1, 'mentor', ['student', 'daniyar']], [IELTS2, 'saule', ['student', 'arman', 'mentor']]] as const) {
    for (let w = -3; w <= 1; w++) {
      const day = addDays(tuesday, w * 7 + (podId === IELTS2 ? 2 : 0));
      const ev = await ins(q, 'events', {
        kind: 'pod_meeting', title: podId === SAT1 ? 'Встреча SAT Pod 1' : 'Встреча IELTS Pod 2', description: 'Разбор недели и вопросы к ментору.',
        audience: 'pod', pod_id: podId, exam: podId === SAT1 ? 'SAT' : 'IELTS', organizer_id: P[mentorKey],
        starts_at: at(day, 19), ends_at: at(day, 20), meeting_url: null, created_by: P[mentorKey],
      });
      if (at(day, 19) < now && w < 0) {
        for (const r of roster) {
          const s = rand() < 0.75 ? 'present' : rand() < 0.5 ? 'excused' : 'absent';
          await ins(q, 'attendance', { event_id: ev.id, user_id: P[r], status: s, marked_by: P[mentorKey], marked_at: at(day, 20, 30) });
        }
      }
    }
  }
  const cancelled = await ins(q, 'events', {
    kind: 'pod_meeting', title: 'Доп. занятие AP Pod 1', audience: 'pod', pod_id: AP1, exam: 'AP', organizer_id: P.saule,
    starts_at: at(addDays(today, 1), 18), ends_at: at(addDays(today, 1), 19), status: 'cancelled', cancelled_at: now,
    cancel_reason: 'Перенесено на другое время', created_by: P.saule,
  });
  await ins(q, 'events', {
    kind: 'pod_meeting', title: 'Доп. занятие AP Pod 1', audience: 'pod', pod_id: AP1, exam: 'AP', organizer_id: P.saule,
    starts_at: at(addDays(today, 3), 18), ends_at: at(addDays(today, 3), 19), rescheduled_from: cancelled.id, created_by: P.saule,
  });
  await ins(q, 'events', {
    kind: 'webinar', title: 'Вебинар: как планировать подготовку на месяц', description: 'Открытый вебинар для всех участников.',
    audience: 'all', organizer_id: P.events, starts_at: at(addDays(today, 5), 18), ends_at: at(addDays(today, 5), 19, 30),
    requires_registration: true, created_by: P.events,
  });
  await ins(q, 'events', {
    kind: 'general', title: 'Q&A с менторами NUET', audience: 'exam', exam: 'NUET', organizer_id: P.events,
    starts_at: at(addDays(today, 8), 17), ends_at: at(addDays(today, 8), 18), created_by: P.events,
  });

  // content banks
  const bank = async (kind: string) => (await q.query(`select id from content_banks where kind=$1`, [kind]))[0].id as string;
  const B = { daily: await bank('daily'), practice: await bank('practice'), duel: await bank('duel'), vocabulary: await bank('vocabulary') };
  const versions: Record<string, { qid: string; vid: string; exam: string; section: string }[]> = { daily: [], practice: [], duel: [] };
  for (const kind of ['daily', 'practice', 'duel'] as const) {
    for (const [exam, section, topic, stem, choices, correct, explanation, difficulty] of QUESTIONS) {
      const qu = await ins(q, 'questions', { bank_id: B[kind], exam, section, topic, difficulty: difficulty??'easy', is_demo: true, created_by: P.ops });
      const v = await ins(q, 'question_versions', { question_id: qu.id, version: 1, stem, choices, correct_index: correct, explanation, created_by: P.ops });
      versions[kind].push({ qid: qu.id, vid: v.id, exam, section });
    }
  }
  // question of the day: past 14 days + next 7 days for every exam
  for (const exam of ['SAT', 'IELTS', 'AP', 'NUET']) {
    const pool = versions.daily.filter((v) => v.exam === exam);
    for (let d = -14; d <= 7; d++) {
      const v = pool[(d + 14) % pool.length];
      await ins(q, 'daily_question_schedule', { exam, publish_date: addDays(today, d), question_id: v.qid, question_version_id: v.vid });
    }
  }
  for (let i = 0; i < WORDS.length; i++) {
    const [word, pronunciation, part_of_speech, definition, example] = WORDS[i];
    await ins(q, 'vocabulary_entries', { bank_id: B.vocabulary, word, pronunciation, part_of_speech, definition, example,translation:['тщательный','двусмысленный','настойчивость','лаконичный','делать вывод','обосновывать','усердный','связный'][i], publish_date: addDays(today, i - 2), is_demo: true });
  }

  // a month of practice activity for the main personas
  for (const key of ['student', 'daniyar', 'arman', 'mentor']) {
    for (let d = -29; d <= -1; d++) {
      if (rand() < (key === 'student' ? 0.3 : 0.55)) continue;
      const day = addDays(today, d);
      const n = 1 + Math.floor(rand() * 4);
      await ins(q, 'practice_daily_usage', { user_id: P[key], kz_day: day, used: n });
      for (let i = 0; i < n; i++) {
        const v = versions.practice[Math.floor(rand() * versions.practice.length)];
        const draw = await ins(q, 'practice_draws', { user_id: P[key], question_version_id: v.vid, exam: v.exam, section: v.section, drawn_at: at(day, 17, i * 5), resolved_at: at(day, 17, i * 5 + 2), resolution: 'answered' });
        const correct = rand() < 0.68;
        await ins(q, 'attempts', { user_id: P[key], mode: 'practice', question_version_id: v.vid, exam: v.exam, section: v.section, draw_id: draw.id, selected_index: 0, is_correct: correct, answered_at: at(day, 17, i * 5 + 2), kz_day: day });
      }
      const sched = (await q.query(`select s.id, s.question_version_id, s.exam from daily_question_schedule s where s.publish_date=$1 and s.exam='SAT'`, [day]))[0];
      if (sched && rand() < 0.7) {
        await ins(q, 'attempts', { user_id: P[key], mode: 'daily', question_version_id: sched.question_version_id, exam: 'SAT', section: 'Math', schedule_id: sched.id, selected_index: 1, is_correct: rand() < 0.6, answered_at: at(day, 9), kz_day: day });
      }
    }
  }

  // finished matches for personal history
  const duel = async (p1: string, p2: string, podId: string, daysAgo: number, result: 'player1' | 'player2' | 'draw', c1: number, c2: number) => {
    const when = addDaysDate(now, -daysAgo);
    const inv = await ins(q, 'duel_invitations', { challenger_id: P[p1], opponent_id: P[p2], exam: 'SAT', section: 'Math', status: 'accepted', created_at: when, expires_at: when, responded_at: when });
    await ins(q, 'duel_matches', {
      invitation_id: inv.id, exam: 'SAT', section: 'Math', player1_id: P[p1], player2_id: P[p2], status: 'finished', started_at: when,
      deadline_at: when, finished_at: when, p1_correct: c1, p2_correct: c2, p1_time_ms: 41000, p2_time_ms: 52000, result,
      winner_id: result === 'draw' ? null : result === 'player1' ? P[p1] : P[p2], p1_pod_ids: [podId], p2_pod_ids: [podId],
    });
  };
  await duel('student', 'daniyar', SAT1, 12, 'player1', 3, 1);
  await duel('daniyar', 'student', SAT1, 8, 'player1', 2, 1);
  await duel('student', 'madina', SAT1, 3, 'draw', 2, 2);
  await duel('student', 'daniyar', SAT1, 1, 'player1', 3, 2);
  await duel('arman', 'student', IELTS2, 2, 'player2', 1, 2);
  await ins(q, 'duel_invitations', { challenger_id: P.daniyar, opponent_id: P.student, exam: 'SAT', section: 'Math', expires_at: new Date(now.getTime() + 25 * 60_000) });

  // lessons (external example links — honest "Открыть запись" with manual completion)
  const lesson = (title: string, exam: string, section: string, url: string, mentor: string, audience: string, podId: string | null, durationMin: number) =>
    ins(q, 'lessons', {
      title, description: 'Пример материала для демонстрации библиотеки. Ссылка ведёт на официальный ресурс экзамена.', exam, section,
      topic: section, kind: 'lesson', provider: 'external', video_url: url, duration_sec: durationMin * 60, mentor_id: P[mentor],
      audience, pod_id: podId, published_at: addDaysDate(now, -10), created_by: P[mentor],
    });
  await lesson('Пример: официальная практика SAT', 'SAT', 'Math', 'https://satsuite.collegeboard.org/practice', 'mentor', 'all', null, 30);
  await lesson('Пример: структура IELTS Academic', 'IELTS', 'Reading', 'https://www.ielts.org/', 'saule', 'all', null, 20);
  await lesson('Пример: ресурсы AP для учеников', 'AP', 'Calculus', 'https://apstudents.collegeboard.org/', 'saule', 'all', null, 25);
  const satPodLesson = await lesson('Запись встречи SAT Pod 1 (пример)', 'SAT', 'Reading and Writing', 'https://satsuite.collegeboard.org/practice', 'mentor', 'pod', SAT1, 55);
  await ins(q, 'lesson_progress', { lesson_id: satPodLesson.id, user_id: P.student, position_sec: 0, completed_at: addDaysDate(now, -5), completion_method: 'manual' });
  await ins(q, 'resources', { lesson_id: satPodLesson.id, title: 'Официальные практические тесты SAT', url: 'https://satsuite.collegeboard.org/practice', created_by: P.mentor });

  // help, feedback, support
  await ins(q, 'help_requests', { pod_id: SAT1, user_id: P.student, assignment_id: curSat, description: 'Не понимаю, как решать задачи с процентами быстрее. Можно разобрать на встрече?' });
  await ins(q, 'pod_feedback', { pod_id: SAT1, user_id: P.student, rating: 5, body: 'Встречи полезные, хотелось бы больше разборов Reading. (демо)' });
  const t = await ins(q, 'support_tickets', { user_id: P.student, category: 'technical', queue: 'technical', subject: 'Не открывается запись урока', status: 'waiting', assignee_id: P.support });
  await ins(q, 'ticket_messages', { ticket_id: t.id, author_id: P.student, body: 'При нажатии на запись ничего не происходит.', created_at: addDaysDate(now, -2) });
  await ins(q, 'ticket_messages', { ticket_id: t.id, author_id: P.support, body: 'Попробуйте открыть в другом браузере и напишите, помогло ли.', created_at: addDaysDate(now, -1) });
  await ins(q, 'support_tickets', { user_id: P.daniyar, category: 'study', queue: 'operations', subject: 'Хочу перейти в другой Pod', status: 'open' });

  // weekly reports
  const prevStart = addDays(week, -7);
  const c1 = await ins(q, 'report_cycles', { starts_on: prevStart, opens_at: kzDayStart(prevStart), due_at: kzDayStart(week), created_by: P.ops });
  await ins(q, 'report_cycles', { starts_on: week, opens_at: kzDayStart(week), due_at: kzDayStart(addDays(week, 7)), created_by: P.ops });
  const rep = await ins(q, 'pod_reports', { cycle_id: c1.id, pod_id: SAT1, author_id: P.mentor, done: 'Разобрали линейные уравнения, провели пробную секцию.', meetings: 'Встреча во вторник прошла.', attendance_notes: '2 из 2 присутствовали.', problems: 'Данияр пропускает сроки.', help_needed: 'Нужны доп. материалы по Reading.', submitted_at: at(addDays(week, -2), 20), first_submitted_at: at(addDays(week, -2), 20) });
  await ins(q, 'pod_report_versions', { report_id: rep.id, version: 1, author_id: P.mentor, payload: { done: rep.done }, saved_at: rep.submitted_at, is_late: false });
  const rep2 = await ins(q, 'pod_reports', { cycle_id: c1.id, pod_id: IELTS2, author_id: P.saule, done: 'Writing Task 1, словарь.', meetings: 'Встреча прошла.', attendance_notes: 'Все присутствовали.', problems: '—', help_needed: '—', submitted_at: at(addDays(week, 1), 10), first_submitted_at: at(addDays(week, 1), 10), is_late: true });
  await ins(q, 'pod_report_versions', { report_id: rep2.id, version: 1, author_id: P.saule, payload: { done: rep2.done }, saved_at: rep2.submitted_at, is_late: true });

  // community
  const community = (await q.query(`select id from chat_channels where kind='community'`))[0].id as string;
  const satChat = (await q.query(`select id from chat_channels where pod_id=$1`, [SAT1]))[0].id as string;
  const msgs: [string, string, string, number][] = [
    [community, 'events', 'Всем привет! В пятницу открытый вебинар по планированию подготовки — регистрация в календаре.', 50],
    [community, 'arman', 'Кто готовится к IELTS Speaking — давайте тренироваться в парах?', 30],
    [community, 'student', 'Я за! Пишите в личку в Discord.', 25],
    [satChat, 'mentor', 'Напоминаю: пробная секция Math — до четверга.', 20],
    [satChat, 'daniyar', 'Принято! Можно задать вопрос по задаче 14 на встрече?', 15],
    [satChat, 'mentor', 'Конечно, приносите вопросы.', 10],
  ];
  for (const [ch, who, body, minAgo] of msgs) {
    await ins(q, 'messages', { channel_id: ch, author_id: P[who], client_id: crypto.randomUUID(), body, created_at: new Date(now.getTime() - minAgo * 60_000) });
  }
  const th = await ins(q, 'qa_threads', { exam: 'SAT', topic: 'Math', title: 'Как быстро решать задачи на проценты?', body: 'Трачу слишком много времени на задачи с процентами. Есть приёмы?', author_id: P.student });
  const ans = await ins(q, 'qa_answers', { thread_id: th.id, author_id: P.mentor, body: 'Переводите проценты в множители: +25% — это ×1,25, −20% — ×0,8. Так считается в одно действие.' });
  await q.query(`update qa_threads set status='solved', accepted_answer_id=$2 where id=$1`, [th.id, ans.id]);
  await ins(q, 'qa_threads', { exam: 'IELTS', topic: 'Writing', title: 'Сколько слов писать в Task 2?', body: 'Минимум 250 — а сколько оптимально?', author_id: P.arman });

  // org tasks & announcements
  await ins(q, 'department_tasks', { department_id: D.media, title: 'Пост о старте нового набора', assignee_id: P.media, due_date: addDays(today, 3), status: 'in_progress', created_by: P.media });
  await ins(q, 'department_tasks', { department_id: D.events, title: 'Подготовить вебинар по планированию', assignee_id: P.events, due_date: addDays(today, 4), status: 'todo', created_by: P.cos });
  await ins(q, 'department_tasks', { department_id: D.ops, title: 'Запустить сбор отчётов', assignee_id: P.ops, due_date: addDays(today, -1), status: 'done', created_by: P.ops });
  await ins(q, 'department_tasks', { department_id: null, title: 'Квартальная сводка для CEO', assignee_id: P.cos, due_date: addDays(today, 10), status: 'todo', created_by: P.ceo });
  await ins(q, 'announcements', { title: 'Открыта регистрация на вебинар', body: 'В эту пятницу — вебинар о планировании подготовки на месяц. Регистрация — в календаре.', audience: 'all', author_id: P.media, published_at: addDaysDate(now, -1) });
  await ins(q, 'announcements', { title: 'SAT: новые практические задания', body: 'В банк практики добавлены задания по Reading and Writing.', audience: 'exam', exam: 'SAT', author_id: P.ops, published_at: addDaysDate(now, -4) });

  await ins(q, 'notifications', { user_id: P.student, kind: 'assignment_new', title: 'Новое задание: Пробная секция Math (35 мин)', link: `/app/assignments/${curSat}` });
  await ins(q, 'notifications', { user_id: P.student, kind: 'duel_invite', title: 'Данияр Е. вызывает вас на дуэль', link: '/app/duels' });
  await ins(q, 'department_tasks', { department_id: D.partnerships, title: 'Список потенциальных партнёров', assignee_id: P.partner, due_date: addDays(today, 7), status: 'todo', created_by: P.partner });
  await ins(q, 'audit_logs', { actor_id: null, action: 'test.seed', metadata: { note: 'Test fixture' } });
}

function addDaysDate(d: Date, n: number) {
  return new Date(d.getTime() + n * 86_400_000);
}
