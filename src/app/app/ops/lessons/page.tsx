import Link from 'next/link';
import type { Metadata } from 'next';
import { staffCtx } from '@/server/page';
import { can, EXAMS } from '@/server/authz';
import { listLessons } from '@/server/domain/lessons';
import { lessonAction } from '@/app/actions/staff';
import { OpsTabs, OrgTabs } from '@/components/ops-tabs';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Card, ExamBadge, PageHeader, SelectField, TextArea, TextField } from '@/components/ui';
import { MaterialFields } from '@/components/staff-ui';
import { formatDate } from '@/lib/time';
import { isOps } from '@/server/authz';

export const metadata: Metadata = { title: 'Уроки для всех' };
export const dynamic = 'force-dynamic';

/** Operations and Media publish lessons for everyone or for one exam. Mentors publish for their Pod in their workspace. */
export default async function PublishLessons() {
  const { actor, db } = await staffCtx((a) => can(a, 'content.lessons.publish_all'));
  const lessons = await listLessons(db, actor, {});
  return (
    <>
      <PageHeader title="Уроки для всех" description="Публикация уроков и вебинаров для всех участников или для одного экзамена." back={isOps(actor) ? { href: '/app/ops', label: 'Operations' } : { href: '/app/org', label: 'Организация' }} />
      {isOps(actor) ? <OpsTabs /> : <OrgTabs show={{}} />}
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Card as="section" aria-labelledby="new">
          <h2 id="new" className="text-lg">Новый урок</h2>
          <ActionForm action={lessonAction} className="mt-4 grid gap-4">
            <TextField label="Название" name="title" required maxLength={160} />
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField label="Экзамен" name="exam" required options={EXAMS.map((e) => ({ value: e, label: e }))} />
              <SelectField label="Кому" name="audience" options={[{ value: 'all', label: 'Всем' }, { value: 'exam', label: 'Только этому экзамену' }]} />
              <SelectField label="Тип" name="kind" options={[{ value: 'lesson', label: 'Урок' }, { value: 'webinar', label: 'Вебинар' }, { value: 'recording', label: 'Запись' }]} />
            </div>
            <TextField label="Ссылка на видео" name="videoUrl" type="url" required placeholder="YouTube, Vimeo, Loom или Google Drive" />
            <div className="grid gap-4 sm:grid-cols-3"><TextField label="Раздел" name="section" maxLength={80} /><TextField label="Тема" name="topic" maxLength={80} /><TextField label="Минут" name="durationMin" type="number" min={1} max={600} /></div>
            <TextArea label="Описание" name="description" rows={3} maxLength={4000} />
            <MaterialFields rows={2} />
            <SubmitButton pendingLabel="Публикуем…">Опубликовать</SubmitButton>
          </ActionForm>
        </Card>
        <Card as="section" aria-labelledby="list" className="!p-0 overflow-hidden">
          <h2 id="list" className="px-5 pt-5 text-lg">Опубликованные</h2>
          <ul className="mt-2 divide-y divide-line">
            {lessons.slice(0, 40).map((l) => (
              <li key={l.id}><Link href={`/app/lessons/${l.id}`} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm hover:bg-mist-soft/50">
                <span className="flex min-w-0 items-center gap-2"><ExamBadge exam={l.exam} /><span className="truncate">{l.title}</span></span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-subtle">{formatDate(l.published_at)}</span>
              </Link></li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
