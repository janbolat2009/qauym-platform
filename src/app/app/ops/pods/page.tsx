import Link from 'next/link';
import type { Metadata } from 'next';
import { staffCtx } from '@/server/page';
import { EXAMS, isOps, canInspectPods } from '@/server/authz';
import { podsForActor } from '@/server/domain/pods';
import { createPodAction } from '@/app/actions/staff';
import { OpsTabs } from '@/components/ops-tabs';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Badge, Card, ExamBadge, PageHeader, SelectField, TextArea, TextField } from '@/components/ui';

export const metadata: Metadata = { title: 'Pod · Operations' };
export const dynamic = 'force-dynamic';

export default async function OpsPods() {
  const { actor, db } = await staffCtx(canInspectPods);
  const admin = isOps(actor);
  const pods = await podsForActor(db, actor, { all: true });
  const nextNumber = (exam: string) => Math.max(0, ...pods.filter((p) => p.exam === exam).map((p) => p.number)) + 1;
  return (
    <>
      <PageHeader title="Pod и составы" description={admin ? "Создание Pod, назначение менторов, переводы участников." : "Просмотр групп и распределение участников."} back={{ href: '/app/ops', label: 'Обзор' }} />
      <OpsTabs limited={!admin} />
      <div className={admin ? "grid gap-5 lg:grid-cols-[1fr_2fr]" : "grid gap-5"}>
        {admin && <Card as="section" aria-labelledby="new-pod" className="self-start">
          <h2 id="new-pod" className="text-lg">Новый Pod</h2>
          <p className="mt-1 text-sm text-muted">Следующие свободные номера: {EXAMS.map((e) => `${e} ${nextNumber(e)}`).join(' · ')}</p>
          <ActionForm action={createPodAction} className="mt-4 grid gap-4">
            <SelectField label="Экзамен" name="exam" required options={EXAMS.map((e) => ({ value: e, label: e }))} />
            <TextField label="Номер" name="number" type="number" min={1} max={999} required defaultValue={nextNumber('SAT')} hint="Название будет «SAT Pod 3». Номер уникален внутри экзамена." />
            <TextArea label="Описание (необязательно)" name="description" rows={3} maxLength={500} />
            <SubmitButton pendingLabel="Создаём…">Создать Pod</SubmitButton>
          </ActionForm>
        </Card>}
        <Card as="section" aria-labelledby="all-pods" className="!p-0 overflow-hidden">
          <h2 id="all-pods" className="px-5 pt-5 text-lg">Все Pod ({pods.length})</h2>
          <div className="overflow-x-auto">
            <table className="table mt-2">
              <thead><tr><th scope="col">Pod</th><th scope="col">Ментор</th><th scope="col" className="text-right">Участники</th><th scope="col">Статус</th></tr></thead>
              <tbody>{pods.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/app/ops/pods/${p.id}`} className="flex items-center gap-2 font-semibold hover:text-forest"><ExamBadge exam={p.exam} />{p.name}</Link></td>
                  <td className="text-sm">{p.mentor?.name ?? <span className="text-warning">не назначен</span>}</td>
                  <td className="tabular text-right">{p.memberCount}</td>
                  <td>{p.archived ? <Badge tone="neutral">Архив</Badge> : <Badge tone="success">Активен</Badge>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
