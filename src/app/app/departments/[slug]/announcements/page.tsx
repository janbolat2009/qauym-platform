import { Megaphone, Pin } from 'lucide-react';
import { departmentAnnouncements } from '@/server/domain/departments';
import { deleteDeptAnnouncementAction, publishDeptAnnouncementAction } from '@/app/actions/departments';
import { Avatar, Checkbox, EmptyState, TextArea, TextField } from '@/components/ui';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { formatDateTime } from '@/lib/time';
import { loadDepartment } from '../data';

export default async function DepartmentAnnouncementsPage({ params }: PageProps<'/app/departments/[slug]/announcements'>) {
  const { slug } = await params;
  const { actor, db, ov } = await loadDepartment(slug);
  const posts = await departmentAnnouncements(db, actor, slug);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="order-2 lg:order-1">
        {posts.length ? (
          <ul className="grid gap-4">
            {posts.map((p) => (
              <li key={p.id} className="card card-pad">
                <div className="flex items-start gap-3">
                  <Avatar name={p.author ?? 'QAUYM'} url={p.author_avatar} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-subtle"><span className="font-semibold text-ink">{p.author ?? 'QAUYM'}</span>, {formatDateTime(p.published_at)}</p>
                    <h3 className="mt-2 flex items-center gap-2 text-ink">{p.pinned ? <Pin className="size-4 shrink-0 text-gold" aria-label="Закреплено" /> : null}{p.title}</h3>
                    <p className="prose-plain mt-1.5 text-[0.95rem] text-muted">{p.body}</p>
                  </div>
                  {ov.canManage ? (
                    <ActionForm action={deleteDeptAnnouncementAction.bind(null, slug, p.id)}>
                      <ConfirmSubmit confirmLabel="Удалить">Удалить</ConfirmSubmit>
                    </ActionForm>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Megaphone} title="Объявлений пока нет" text={ov.canManage ? 'Напишите команде: каждый получит уведомление.' : 'Здесь Head департамента делится новостями команды.'} />
        )}
      </div>
      {ov.canManage ? (
        <aside className="order-1 lg:order-2">
          <div className="card card-pad lg:sticky lg:top-24">
            <h2 className="text-h3">Написать команде</h2>
            <ActionForm action={publishDeptAnnouncementAction.bind(null, slug)} className="mt-4 grid gap-4" resetOnSuccess>
              <TextField label="Заголовок" name="title" required minLength={2} maxLength={160} />
              <TextArea label="Текст" name="body" required minLength={2} maxLength={4000} rows={5} />
              <Checkbox name="pinned" label="Закрепить сверху" />
              <SubmitButton pendingLabel="Публикуем">Опубликовать</SubmitButton>
            </ActionForm>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
