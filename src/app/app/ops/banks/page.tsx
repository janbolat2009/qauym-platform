import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import { staffCtx } from '@/server/page';
import { can } from '@/server/authz';
import { bankCounts } from '@/server/domain/banks';
import { OpsTabs } from '@/components/ops-tabs';
import { PageHeader } from '@/components/ui';
import { Notice } from '@/components/staff-ui';

export const metadata: Metadata = { title: 'Банки · Operations' };
export const dynamic = 'force-dynamic';

const ABOUT: Record<string, string> = {
  daily: 'Источник вопроса дня. Каждый день — один вопрос на экзамен, по расписанию.',
  practice: 'Случайная практика: до 5 засчитанных ответов в день, пропуски бесплатны.',
  duel: 'Вопросы для дуэлей: 3 вопроса одного раздела на матч.',
  vocabulary: 'Слово дня: слово, транскрипция, значение и пример.',
};

export default async function Banks() {
  const { db } = await staffCtx((a) => can(a, 'ops.banks.manage'));
  const banks = await bankCounts(db);
  return (
    <>
      <PageHeader title="Банки вопросов" description="Четыре независимых банка. Импорт из Excel идёт через предпросмотр: ничего не попадает в банк, пока вы не подтвердите." back={{ href: '/app/ops', label: 'Operations' }} />
      <OpsTabs />
      <ul className="grid gap-4 sm:grid-cols-2">
        {banks.map((b) => (
          <li key={b.kind}>
            <Link href={`/app/ops/banks/${b.kind}`} className="card card-pad group flex h-full flex-col hover:shadow-lift">
              <span className="flex items-center justify-between"><span className="text-lg font-semibold group-hover:text-forest">{b.title}</span><ArrowRight className="size-4 text-subtle" aria-hidden /></span>
              <span className="tabular mt-2 font-display text-4xl font-extrabold">{b.n}</span>
              <span className="mt-2 text-sm text-muted">{ABOUT[b.kind]}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-6"><Notice>Правки вопроса создают новую версию: прошлые ответы, дуэли и рейтинги остаются привязаны к тексту, на который отвечали. Формулы в Excel не выполняются — ячейки с формулами нужно заменить значениями.</Notice></div>
    </>
  );
}
