import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, BookOpen, CalendarDays, ClipboardList, LineChart, MessageCircleQuestion, Target } from 'lucide-react';
import { pageCtx, requestLanguage } from '@/server/page';
import { practiceUsage } from '@/server/domain/practice';
import { openAssignmentCount } from '@/server/domain/assignments';
import { nextMeeting } from '@/server/domain/events';
import { Card, PageHeader, Section } from '@/components/ui';
import { localeFor, translate } from '@/lib/interface-language';

export const metadata: Metadata = { title: 'Учёба' };
export const dynamic = 'force-dynamic';

export default async function PreparePage() {
  const [{ actor, db }, language] = await Promise.all([pageCtx(), requestLanguage()]);
  const t = (value: string) => translate(language, value);
  const now = new Date();
  const [usage, open, meeting] = await Promise.all([
    practiceUsage(db, actor.id),
    openAssignmentCount(db, actor.id),
    actor.memberPodIds.length || actor.mentorPodIds.length
      ? nextMeeting(db, actor, now, new Date(now.getTime() + 60 * 86400_000))
      : null,
  ]);
  const date = new Intl.DateTimeFormat(localeFor(language), { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Almaty' });
  const links = [
    { href: '/app/practice', icon: Target, title: 'Практика', detail: `${t('Доступно вопросов:')} ${usage.remaining}/${usage.limit}` },
    { href: '/app/assignments', icon: ClipboardList, title: 'Задания', detail: open ? `${t('Открытых заданий:')} ${open}` : t('Открытых заданий нет') },
    { href: '/app/lessons', icon: BookOpen, title: 'Учебные материалы', detail: t('Видео, записи встреч и вебинары') },
    { href: '/app/progress', icon: LineChart, title: 'Прогресс', detail: t('Результаты и посещаемость') },
    { href: '/app/qa', icon: MessageCircleQuestion, title: 'Вопросы и ответы' },
  ];
  return (
    <>
      <PageHeader title={t('Учёба')} description={t('Практика, задания и встречи вашей группы.')} />
      <Card as="section" aria-labelledby="next-meeting" className="mb-7 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <CalendarDays className="mt-0.5 size-5 shrink-0 text-forest" aria-hidden />
          <div className="min-w-0">
            <h2 id="next-meeting" className="text-h3">{t('Ближайшая встреча')}</h2>
            {meeting ? (
              <>
                <p className="mt-1 wrap-break-word font-semibold">{meeting.title}</p>
                <p className="text-sm text-muted">{date.format(new Date(meeting.starts_at))}{meeting.meta ? ` · ${meeting.meta}` : ''}</p>
              </>
            ) : <p className="mt-1 text-sm text-muted">{t('Встреч пока нет.')}</p>}
          </div>
        </div>
        <Link href={meeting ? `/app/calendar/${meeting.id}` : '/app/calendar'} className="btn btn-secondary justify-self-start">
          {t(meeting ? 'Открыть встречу' : 'Открыть календарь')}
        </Link>
      </Card>
      <Section title={t('Подготовка к экзаменам')} id="study-links">
        <ul className="card row-list">
          {links.map(({ href, icon: Icon, title, detail }) => (
            <li key={href}>
              <Link href={href} className="row-link gap-4">
                <Icon className="size-5 shrink-0 text-forest" aria-hidden />
                <span className="min-w-0 flex-1 wrap-break-word">
                  <span className="block font-semibold">{t(title)}</span>
                  {detail && <span className="block text-sm text-muted">{detail}</span>}
                </span>
                <ArrowRight className="size-4 shrink-0 text-calm" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
