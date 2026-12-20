import type { Metadata } from 'next';
import { LinkTabs } from '@/components/client';
import { Avatar } from '@/components/ui';
import { DEPT_ROLE_LABELS } from '@/server/authz';
import { loadDepartment } from './data';

export async function generateMetadata({ params }: LayoutProps<'/app/departments/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const { ov } = await loadDepartment(slug);
  return { title: ov.department.name };
}

export default async function DepartmentLayout({ children, params }: LayoutProps<'/app/departments/[slug]'>) {
  const { slug } = await params;
  const { ov } = await loadDepartment(slug);
  const base = `/app/departments/${slug}`;
  const tabs = [
    { value: 'overview', label: 'Обзор', href: base },
    { value: 'team', label: `Команда ${ov.stats.members}`, href: `${base}/team` },
    { value: 'tasks', label: 'Задачи', href: `${base}/tasks` },
    { value: 'projects', label: 'Проекты', href: `${base}/projects` },
    { value: 'events', label: 'Мероприятия', href: `${base}/events` },
    { value: 'announcements', label: 'Объявления', href: `${base}/announcements` },
    { value: 'resources', label: 'Ресурсы', href: `${base}/resources` },
    { value: 'history', label: 'История', href: `${base}/history` },
  ];
  return (
    <div>
      <header className="mb-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          <p className="mb-2 text-sm font-semibold text-calm">
            {ov.myRole ? `Вы: ${DEPT_ROLE_LABELS[ov.myRole]}` : 'Просмотр руководства'}
          </p>
          <h1 className="text-[2rem] leading-[1.1] text-ink sm:text-display">{ov.department.name}</h1>
          {ov.department.description ? <p className="mt-3 max-w-2xl text-muted">{ov.department.description}</p> : null}
        </div>
        <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface px-4 py-3">
          {ov.head ? (
            <>
              <Avatar name={ov.head.display_name} url={ov.head.avatar_url} size={40} />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-subtle">Head департамента</p>
                <p className="truncate font-semibold text-ink">{ov.head.display_name}</p>
              </div>
            </>
          ) : (
            <div>
              <p className="text-xs font-semibold text-subtle">Head департамента</p>
              <p className="text-sm text-muted">Пока не назначен</p>
            </div>
          )}
        </div>
      </header>
      <LinkTabs tabs={tabs} layoutId={`dept-tab-${slug}`} />
      {children}
    </div>
  );
}
