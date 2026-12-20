import type { Metadata } from 'next';
import Link from 'next/link';
import { Library, Plus } from 'lucide-react';
import { translate } from '@/lib/interface-language';
import { pageCtx, requestLanguage } from '@/server/page';
import { APPLICATION_STATUS, canManagePrograms, listPrograms, PROGRAM_STATUS } from '@/server/domain/programs';
import { createProgramAction } from '@/app/actions/programs';
import { Dialog } from '@/components/client';
import { ActionForm, SubmitButton } from '@/components/forms';
import { ProgramFields } from '@/components/program-fields';
import { EmptyState, PageHeader, Status } from '@/components/ui';
import { formatDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Программы' };

const STATUS_DOT: Record<string, string> = { draft: 'todo', open: 'review', active: 'in_progress', completed: 'done', archived: 'todo' };

export default async function ProgramsPage() {
  const [{ actor, db }, language] = await Promise.all([pageCtx(), requestLanguage()]);
  const t = (value: string) => translate(language, value);
  const list = await listPrograms(db, actor);
  const manage = canManagePrograms(actor);
  return (
    <div>
      <PageHeader title={t('Программы')} description={t('Подготовка, интенсивы и проекты QAUYM.')}
        actions={manage ? (
          <Dialog title="Новая программа" wide trigger={<><Plus className="size-4" aria-hidden /> Новая программа</>}>
            <ActionForm action={createProgramAction} className="grid gap-4">
              <ProgramFields />
              <SubmitButton pendingLabel="Создаём">Создать программу</SubmitButton>
            </ActionForm>
          </Dialog>
        ) : undefined} />
      {list.length ? (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.map((p) => (
            <li key={p.id}>
              <Link href={`/app/programs/${p.id}`} className="card group flex h-full flex-col overflow-hidden">
                {p.cover_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.cover_url} alt="" loading="lazy" decoding="async" className="aspect-[16/7] w-full object-cover" />
                ) : null}
                <div className="flex flex-1 flex-col gap-2 p-5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Status value={STATUS_DOT[p.status]} label={PROGRAM_STATUS[p.status as 'open']} />
                    {p.exam ? <span className="badge badge-neutral">{p.exam}</span> : null}
                  </div>
                  <h2 className="wrap-break-word text-h2 text-ink group-hover:underline">{p.title}</h2>
                  {p.summary ? <p className="text-sm text-muted">{p.summary}</p> : null}
                  <p className="mt-auto pt-2 text-sm text-subtle">
                    {p.starts_on ? `С ${formatDayKey(p.starts_on)}` : 'Даты уточняются'}{p.ends_on ? ` по ${formatDayKey(p.ends_on)}` : ''}
                    {p.capacity ? `, ${p.accepted} из ${p.capacity} мест занято` : ''}
                  </p>
                  {p.my_application ? <p className="text-sm font-semibold text-forest">Ваша заявка: {APPLICATION_STATUS[p.my_application as 'submitted'].toLowerCase()}</p> : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Library} title={t('Программ пока нет')}
          text={manage ? 'Создайте первую программу: черновик видят только организаторы, пока вы не откроете набор.' : 'Когда команда Operations and Programs откроет набор, программа появится здесь.'} />
      )}
    </div>
  );
}
