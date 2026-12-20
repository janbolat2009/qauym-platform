import type { Metadata } from 'next';
import { staffCtx } from '@/server/page';
import { can, EXAMS } from '@/server/authz';
import { orgShow } from '@/server/nav';
import { podsForActor } from '@/server/domain/pods';
import { announcementAction } from '@/app/actions/org';
import { OrgTabs } from '@/components/ops-tabs';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Badge, Card, Checkbox, PageHeader, SelectField, TextArea, TextField } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Публикации' };
export const dynamic = 'force-dynamic';

export default async function AnnouncementsAdmin() {
  const { actor, db } = await staffCtx((a) => can(a, 'content.announcements.publish'));
  const [pods, list] = await Promise.all([
    podsForActor(db, actor, { all: true }),
    db.query(`select an.*, p.display_name as author, po.exam as pod_exam, po.number as pod_number from announcements an
                left join profiles p on p.id=an.author_id left join pods po on po.id=an.pod_id order by an.published_at desc limit 50`),
  ]);
  return (
    <>
      <PageHeader title="Публикации" description="Объявление появляется на главной и в разделе «Объявления» у выбранной аудитории." />
      <OrgTabs show={orgShow(actor)} />
      <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
        <Card as="section" aria-labelledby="new" className="self-start">
          <h2 id="new" className="text-lg">Новое объявление</h2>
          <ActionForm action={announcementAction} resetOnSuccess className="mt-3 grid gap-3">
            <TextField label="Заголовок" name="title" required maxLength={160} />
            <TextArea label="Текст" name="body" rows={6} required maxLength={4000} />
            <SelectField label="Кому" name="audience" options={[{ value: 'all', label: 'Всем участникам' }, { value: 'staff', label: 'Только команде (департаменты и руководство)' }, { value: 'exam', label: 'Одному экзамену' }, { value: 'pod', label: 'Одному Pod' }]} />
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField label="Экзамен (если выбран экзамен)" name="exam" options={[{ value: '', label: '—' }, ...EXAMS.map((e) => ({ value: e, label: e }))]} />
              <SelectField label="Pod (если выбран Pod)" name="podId" options={[{ value: '', label: '—' }, ...pods.filter((p) => !p.archived).map((p) => ({ value: p.id, label: p.name }))]} />
            </div>
            <Checkbox name="pinned" label="Закрепить сверху" />
            <SubmitButton pendingLabel="Публикуем">Опубликовать</SubmitButton>
          </ActionForm>
        </Card>
        <section aria-labelledby="list">
          <h2 id="list" className="mb-3 text-lg">Опубликованные</h2>
          <ul className="grid gap-3">
            {list.map((a) => (
              <li key={a.id} className="card card-pad">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">{a.title}</p>
                  <Badge tone="neutral">{a.audience === 'all' ? 'Всем' : a.audience === 'staff' ? 'Команде' : a.audience === 'department' ? 'Департаменту' : a.audience === 'exam' ? a.exam : `${a.pod_exam} Pod ${a.pod_number}`}</Badge>
                </div>
                <p className="prose-plain mt-2 line-clamp-4 whitespace-pre-line text-sm text-muted">{a.body}</p>
                <p className="mt-2 text-xs text-subtle">{a.author ?? 'QAUYM'}, {formatDateTime(a.published_at)}</p>
              </li>
            ))}
            {!list.length ? <li className="text-sm text-muted">Пока ничего не опубликовано.</li> : null}
          </ul>
        </section>
      </div>
    </>
  );
}
