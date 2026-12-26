import 'server-only';
import type { Queryable } from '../db/client';
import { can, canViewCore, canViewDept, type Actor } from '../authz';
import { env } from '../env';

/*
 * Internal search across what this person may open. Every branch repeats the page's access rule,
 * so a result never links to something that would 404 for them.
 */

export interface SearchHit { type: string; title: string; subtitle: string | null; href: string }

const like = (term: string) => `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

export async function searchInternal(q: Queryable, a: Actor, raw: string, perType = 5): Promise<SearchHit[]> {
  const term = raw.trim().slice(0, 80);
  if (term.length < 2) return [];
  const t = like(term);
  const podIds = [...new Set([...a.memberPodIds, ...a.mentorPodIds])];
  const deptIds = a.departments.map((d) => d.departmentId);
  const allDepts = can(a, 'departments.view_all');
  const seeDrafts = can(a, 'programs.manage') || can(a, 'programs.view_all');

  const [programs, events, departments, resources, people, tasks] = await Promise.all([
    q.query(`select id, title, summary from programs where (title ilike $1 or summary ilike $1) and status <> 'archived' and (status <> 'draft' or $2)
              order by starts_on desc nulls last limit $3`, [t, seeDrafts, perType]),
    q.query(`select id, title, starts_at from events e
              where e.title ilike $1 and e.status = 'scheduled' and e.starts_at > now() - interval '30 days'
                and (e.audience = 'all' or (e.audience = 'exam' and e.exam = any($2::text[]))
                     or (e.audience = 'pod' and e.pod_id = any($3::uuid[]))
                     or (e.audience = 'department' and (e.department_id = any($4::uuid[]) or $5))
                     or (e.audience = 'core' and $7))
              order by e.starts_at limit $6`, [t, a.examTracks, podIds, deptIds, allDepts, perType, canViewCore(a)]),
    q.query(`select slug, name, description from departments where archived_at is null and (name ilike $1 or description ilike $1) order by sort_order`, [t]),
    q.query(`select r.id, r.title, r.url, d.slug, d.name as dept from resources r join departments d on d.id = r.department_id
              where (r.title ilike $1 or r.description ilike $1) and (r.department_id = any($2::uuid[]) or $3)
              order by r.created_at desc limit $4`, [t, deptIds, allDepts, perType]),
    q.query(`select id, display_name, headline from profiles where profile_public and not is_demo and onboarded_at is not null
              and (display_name ilike $1 or headline ilike $1) order by display_name limit $2`, [t, perType]),
    q.query(`select tk.id, tk.title, d.name as dept from department_tasks tk left join departments d on d.id = tk.department_id
              where tk.title ilike $1 and (tk.assignee_id = $2 or tk.created_by = $2 or tk.department_id = any($3::uuid[]) or $4)
              order by (tk.status = 'done'), tk.updated_at desc limit $5`, [t, a.id, deptIds, allDepts, perType]),
  ]);

  return [
    ...departments.filter((d) => canViewDept(a, d.slug)).map((d) => ({ type: 'Департамент', title: d.name, subtitle: d.description || null, href: `/app/departments/${d.slug}` })),
    ...programs.map((p) => ({ type: 'Программа', title: p.title, subtitle: p.summary || null, href: `/app/programs/${p.id}` })),
    ...events.map((e) => ({ type: 'Мероприятие', title: e.title, subtitle: new Date(e.starts_at).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Almaty' }), href: `/app/calendar/${e.id}` })),
    ...tasks.map((k) => ({ type: 'Задача', title: k.title, subtitle: k.dept ?? 'Между отделами', href: `/app/tasks/${k.id}` })),
    ...resources.map((r) => ({ type: 'Ресурс', title: r.title, subtitle: r.dept, href: `/app/departments/${r.slug}/resources` })),
    ...people.map((p) => ({ type: 'Человек', title: p.display_name, subtitle: p.headline || null, href: `/app/people/${p.id}` })),
  ];
}

export interface WebHit { title: string; url: string; description: string; host: string }
export type WebSearch = { available: false } | { available: true; ok: true; results: WebHit[] } | { available: true; ok: false; error: string };

/** External web search through Brave Search API. Without a key the feature reports itself unavailable. */
export async function searchWeb(raw: string): Promise<WebSearch> {
  const key = env.search.braveKey;
  if (!key) return { available: false };
  const term = raw.trim().slice(0, 200);
  if (term.length < 2) return { available: true, ok: true, results: [] };
  try {
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(term)}&count=8&safesearch=strict`, {
      headers: { accept: 'application/json', 'X-Subscription-Token': key },
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
    });
    if (!res.ok) return { available: true, ok: false, error: res.status === 429 ? 'Лимит внешнего поиска исчерпан, попробуйте позже' : 'Внешний поиск не ответил' };
    const j = (await res.json()) as { web?: { results?: { title: string; url: string; description?: string }[] } };
    const results = (j.web?.results ?? [])
      .filter((r) => /^https?:\/\//.test(r.url))
      .map((r) => ({ title: r.title.replace(/<[^>]+>/g, ''), url: r.url, description: (r.description ?? '').replace(/<[^>]+>/g, ''), host: new URL(r.url).hostname }));
    return { available: true, ok: true, results };
  } catch {
    return { available: true, ok: false, error: 'Внешний поиск не ответил' };
  }
}
