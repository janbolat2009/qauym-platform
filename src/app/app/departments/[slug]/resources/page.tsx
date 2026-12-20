import { ExternalLink, Library } from 'lucide-react';
import { departmentResources } from '@/server/domain/departments';
import { addResourceAction, deleteResourceAction } from '@/app/actions/departments';
import { EmptyState, TextArea, TextField } from '@/components/ui';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { formatDate } from '@/lib/time';
import { loadDepartment } from '../data';

export default async function DepartmentResourcesPage({ params }: PageProps<'/app/departments/[slug]/resources'>) {
  const { slug } = await params;
  const { actor, db, ov } = await loadDepartment(slug);
  const items = await departmentResources(db, actor, slug);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="order-2 lg:order-1">
        {items.length ? (
          <ul className="card row-list overflow-hidden">
            {items.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-3 sm:flex-nowrap">
                <div className="min-w-0 flex-1">
                  <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 font-semibold text-ink hover:underline">
                    {r.title} <ExternalLink className="size-3.5 text-subtle" aria-label="откроется в новой вкладке" />
                  </a>
                  {r.description ? <p className="mt-0.5 text-sm text-muted">{r.description}</p> : null}
                  <p className="mt-1 truncate text-xs text-subtle">{new URL(r.url).hostname}, добавил(а) {r.author ?? 'участник'} {formatDate(r.created_at)}</p>
                </div>
                {ov.canManage || r.created_by === actor.id ? (
                  <ActionForm action={deleteResourceAction.bind(null, slug, r.id)}>
                    <ConfirmSubmit confirmLabel="Удалить">Удалить</ConfirmSubmit>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Library} title="Ресурсов пока нет" text={ov.canContribute ? 'Соберите здесь регламенты, шаблоны и ссылки, которыми команда пользуется каждый день.' : undefined} />
        )}
      </div>
      {ov.canContribute ? (
        <aside className="order-1 lg:order-2">
          <div className="card card-pad lg:sticky lg:top-24">
            <h2 className="text-h3">Добавить ресурс</h2>
            <ActionForm action={addResourceAction.bind(null, slug)} className="mt-4 grid gap-4" resetOnSuccess>
              <TextField label="Название" name="title" required minLength={2} maxLength={160} />
              <TextField label="Ссылка" name="url" type="url" required placeholder="https://" />
              <TextArea label="Описание" name="description" maxLength={1000} rows={3} />
              <SubmitButton pendingLabel="Добавляем">Добавить</SubmitButton>
            </ActionForm>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
