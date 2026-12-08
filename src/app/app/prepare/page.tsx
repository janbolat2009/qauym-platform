import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, ClipboardList, LineChart, PlayCircle, Sparkles, Swords, Trophy } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { practiceUsage, PRACTICE_DAILY_LIMIT } from '@/server/domain/practice';
import { myAssignments } from '@/server/domain/assignments';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Подготовка' };
export const dynamic = 'force-dynamic';

export default async function PreparePage() {
  const { actor, db } = await pageCtx();
  const [usage, asg] = await Promise.all([practiceUsage(db, actor.id), myAssignments(db, actor, { limit: 60 })]);
  const open = asg.filter((a) => a.status === 'pending' || a.status === 'overdue').length;
  const tiles = [
    { href: '/app/practice', icon: Sparkles, title: 'Практика', text: `Вопрос дня и случайные вопросы · осталось ${usage.remaining}/${PRACTICE_DAILY_LIMIT}` },
    { href: '/app/assignments', icon: ClipboardList, title: 'Задания', text: open ? `Открытых: ${open}` : 'Открытых заданий нет' },
    { href: '/app/lessons', icon: PlayCircle, title: 'Уроки', text: 'Видео, записи встреч и вебинары' },
    { href: '/app/duels', icon: Swords, title: 'Дуэли', text: '3 вопроса на скорость с другом' },
    { href: '/app/leaderboard', icon: Trophy, title: 'Лидерборд', text: 'Общий рейтинг и рейтинг Pod' },
    { href: '/app/progress', icon: LineChart, title: 'Прогресс', text: '7, 10, 30 дней или месяц' },
  ];
  return (
    <>
      <PageHeader title="Подготовка" description="Всё для ежедневной практики в одном месте." />
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="card card-pad group flex items-center gap-4 transition-shadow duration-150 hover:shadow-lift">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-mist-soft text-forest group-hover:bg-forest group-hover:text-mint"><t.icon className="size-6" aria-hidden /></span>
              <span className="min-w-0 flex-1"><span className="block font-display text-lg font-extrabold">{t.title}</span><span className="block text-sm text-muted">{t.text}</span></span>
              <ArrowRight className="size-5 text-calm transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
