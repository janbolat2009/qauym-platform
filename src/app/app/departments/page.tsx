import type { Metadata } from 'next';
import Link from 'next/link';
import clsx from 'clsx';
import { notFound } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { listDepartments } from '@/server/domain/departments';
import { Avatar, PageHeader } from '@/components/ui';
import { DEPT_ROLE_LABELS, can } from '@/server/authz';
import { plural } from '@/lib/time';

export const metadata: Metadata = { title: 'Департаменты' };

export default async function DepartmentsPage() {
  const { actor, db } = await pageCtx();
  if (!actor.departments.length && !can(actor, 'departments.view_all')) notFound();
  const list = await listDepartments(db, actor);
  return (
    <div>
      <PageHeader title="Департаменты" description="Шесть команд QAUYM. Открываются те, где вы работаете; руководство видит все." />
      <div className="card overflow-hidden">
        <ul className="row-list">
          {list.map((d) => {
            const body = (
              <>
                <span aria-hidden className={clsx('w-1 self-stretch rounded-full', d.myRole ? 'bg-forest' : 'bg-transparent')} />
                <span className="min-w-0 flex-1 py-1">
                  <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-display text-h3 font-semibold text-ink">{d.name}</span>
                    {d.myRole ? <span className="text-sm font-semibold text-forest">{DEPT_ROLE_LABELS[d.myRole]}</span> : null}
                  </span>
                  {d.description ? <span className="mt-0.5 line-clamp-2 block max-w-2xl text-sm text-muted">{d.description}</span> : null}
                  <span className="mt-2 flex items-center gap-2 text-sm text-subtle">
                    {d.head_name ? <><Avatar name={d.head_name} url={d.head_avatar} size={22} /> {d.head_name}</> : 'Head не назначен'}
                  </span>
                </span>
                <span className="hidden shrink-0 grid-cols-3 gap-6 text-right sm:grid">
                  <Counter label={plural(d.members, 'человек', 'человека', 'человек')} value={d.members} />
                  <Counter label="открытых задач" value={d.open_tasks} />
                  <Counter label="просрочено" value={d.overdue_tasks} alert />
                </span>
                {d.visible ? <ChevronRight className="size-5 shrink-0 text-subtle" aria-hidden /> : null}
              </>
            );
            return (
              <li key={d.id}>
                {d.visible
                  ? <Link href={`/app/departments/${d.slug}`} className="row-link !items-stretch !py-4">{body}</Link>
                  : <div className="row-link !items-stretch !py-4 hover:!bg-transparent">{body}</div>}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Counter({ label, value, alert }: { label: string; value: number | null; alert?: boolean }) {
  return (
    <span className="w-24">
      <span className={clsx('tabular block font-display text-xl font-semibold', alert && value ? 'text-danger' : 'text-ink')}>{value ?? '—'}</span>
      <span className="block text-xs text-subtle">{label}</span>
    </span>
  );
}
