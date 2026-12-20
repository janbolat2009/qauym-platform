import type { Metadata } from 'next';
import { pageCtx, requestLanguage } from '@/server/page';
import { podsForActor } from '@/server/domain/pods';
import { translate } from '@/lib/interface-language';
import { EXAMS } from '@/server/authz';
import { createThreadAction } from '@/app/actions/study';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Card, PageHeader, SelectField, TextArea, TextField } from '@/components/ui';

export const metadata: Metadata = { title: 'Новый вопрос' };
export const dynamic = 'force-dynamic';

export default async function NewQuestionPage() {
  const [{ actor, db }, language] = await Promise.all([pageCtx(), requestLanguage()]);
  const t = (value: string) => translate(language, value);
  const pods = (await podsForActor(db, actor)).filter((p) => !p.archived);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t('Новый вопрос')} back={{ href: '/app/qa', label: t('Вопросы и ответы') }} description={t('Опишите, что именно непонятно, и что вы уже пробовали. Не публикуйте личные данные.')} />
      <Card>
        <ActionForm action={createThreadAction} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label={t('Экзамен')} name="exam" required defaultValue={actor.examTracks[0] ?? 'SAT'} options={[...EXAMS.map((e) => ({ value: e, label: e })), { value: 'GENERAL', label: t('Общее') }]} />
            <TextField label={t('Тема')} name="topic" maxLength={80} placeholder="Например, Algebra" />
          </div>
          <TextField label={t('Заголовок')} name="title" required minLength={3} maxLength={160} />
          <TextArea label={t('Вопрос')} name="body" required rows={8} maxLength={6000} />
          <SelectField label={t('Кто видит')} name="podId" options={[{ value: '', label: t('Все участники') }, ...pods.map((p) => ({ value: p.id, label: `Только ${p.name}` }))]} />
          <SubmitButton pendingLabel={t('Публикуем…')}>{t('Опубликовать вопрос')}</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
