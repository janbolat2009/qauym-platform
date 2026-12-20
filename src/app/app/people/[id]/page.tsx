import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isUuid, orNotFound, pageCtx } from '@/server/page';
import { DEPT_ROLE_LABELS, ORG_ROLE_LABELS, type DeptRole } from '@/server/authz';
import { publicProfile } from '@/server/domain/organization';
import { Avatar } from '@/components/ui';

export const metadata: Metadata = { title: 'Профиль' };

export default async function PersonPage({ params }: PageProps<'/app/people/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { profile: p, departments, roles } = await orNotFound(publicProfile(db, id));
  return (
    <div className="mx-auto max-w-2xl">
      <div className="card card-pad flex flex-col items-start gap-5 sm:flex-row">
        <Avatar name={p.display_name} url={p.avatar_url} size={96} />
        <div className="min-w-0">
          <h1 className="text-h1 text-ink">{p.display_name}</h1>
          {p.headline ? <p className="mt-1 text-muted">{p.headline}</p> : null}
          {roles.length || departments.length ? (
            <ul className="mt-4 grid gap-1 text-sm">
              {roles.map((r) => <li key={r} className="font-semibold text-forest">{ORG_ROLE_LABELS[r]}</li>)}
              {departments.map((d) => (
                <li key={d.slug}>
                  {DEPT_ROLE_LABELS[d.role as DeptRole]}, <Link href={`/app/departments/${d.slug}`} className="link">{d.name}</Link>{d.title ? `: ${d.title}` : ''}
                </li>
              ))}
            </ul>
          ) : null}
          {p.exam_tracks?.length ? <p className="mt-3 flex flex-wrap gap-1.5">{p.exam_tracks.map((e: string) => <span key={e} className="badge badge-neutral">{e}</span>)}</p> : null}
        </div>
      </div>
      {p.bio ? (
        <section aria-labelledby="bio" className="card card-pad mt-6">
          <h2 id="bio" className="text-h3">О себе</h2>
          <p className="prose-plain mt-2 text-muted">{p.bio}</p>
        </section>
      ) : null}
      {p.id === actor.id ? <p className="mt-4 text-sm text-subtle">Так ваш профиль видят другие. <Link href="/app/settings" className="link">Изменить</Link></p> : null}
    </div>
  );
}
