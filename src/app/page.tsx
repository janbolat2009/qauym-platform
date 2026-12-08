import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, BookOpen, CalendarClock, MessagesSquare, Swords, Target, Users, Video, Compass, ClipboardList, LineChart } from 'lucide-react';
import { Logo, Mark } from '@/components/brand';
import { Reveal } from '@/components/client';
import { env } from '@/server/env';
import { getSession } from '@/server/auth/session';

export const metadata: Metadata = {
  title: { absolute: 'QAUYM — Большие цели. Сильное окружение.' },
  description: 'Подготовка к SAT, IELTS, AP и NUET в Study Pods: группа, ментор, недельный план, практика и дуэли.',
};

const STEPS = [
  { icon: Compass, title: 'Выбираете направление', text: 'SAT, IELTS, AP или NUET — то, к чему готовитесь сейчас.' },
  { icon: Users, title: 'Попадаете в Pod', text: 'Команда Operations назначает вас в учебную группу с ментором.' },
  { icon: ClipboardList, title: 'Получаете недельный план', text: 'Ментор публикует план, задания и сроки — всё в одном месте.' },
  { icon: Video, title: 'Работаете вместе', text: 'Встречи Pod, записи, материалы, вопросы и помощь от группы.' },
  { icon: LineChart, title: 'Видите прогресс', text: 'Сдачи, практика, посещаемость и обратная связь — по реальным данным.' },
];

const TRACKS = [
  { exam: 'SAT', text: 'Math и Reading and Writing: регулярная практика, разбор ошибок и пробные секции.' },
  { exam: 'IELTS', text: 'Academic: Listening, Reading, Writing и Speaking — с заданиями и обратной связью.' },
  { exam: 'AP', text: 'Предметы Advanced Placement: от Calculus до Biology — по плану вашего Pod.' },
  { exam: 'NUET', text: 'Математика и критическое мышление — тренировка задач и стратегии.' },
];

const FEATURES = [
  { icon: CalendarClock, title: 'Встречи и календарь', text: 'Встречи Pod, вебинары и дедлайны в одном календаре по времени Астаны. Напоминания приходят заранее.' },
  { icon: BookOpen, title: 'Уроки и материалы', text: 'Записи встреч и уроки с фильтрами по экзамену и теме. Можно продолжить с того места, где остановились.' },
  { icon: Target, title: 'Практика каждый день', text: 'Вопрос дня, слово дня и случайная практика — до пяти ответов в день, чтобы держать ритм без перегруза.' },
  { icon: Swords, title: 'Дуэли', text: 'Три вопроса на время против участника. Победы идут в рейтинг вашего Pod и общий лидерборд.' },
  { icon: MessagesSquare, title: 'Сообщество', text: 'Чат Pod и общий чат, вопросы и ответы, запрос помощи у ментора и поддержка платформы.' },
];

const FAQ = [
  { q: 'Как вступить в QAUYM?', a: 'Вступите в наш Discord-сервер, затем войдите на платформу через Discord. Доступ открывается участникам сервера — платформа проверяет это автоматически.' },
  { q: 'Зачем нужен Discord?', a: 'Discord — это наше сообщество и способ входа. Отдельный пароль не нужен: вход идёт через ваш аккаунт Discord, платформа получает только базовый профиль.' },
  { q: 'Как меня назначат в Pod?', a: 'После входа выберите направление подготовки. Команда Operations назначит вас в подходящий Pod; до этого вам доступны практика, уроки и сообщество.' },
  { q: 'Как связаться с ментором?', a: 'В кабинете есть страница вашего Pod: чат группы, встречи и кнопка «Нужна помощь». Запрос видит ваш ментор.' },
  { q: 'Что делать при технической проблеме?', a: 'Откройте «Поддержка» в кабинете и создайте обращение с категорией «Техническая проблема». Ответ придёт в обращение и в уведомления.' },
];

export default async function LandingPage() {
  const session = await getSession();
  const signedIn = session.status === 'ok';
  const joinHref = env.inviteUrl || '/login';
  const ext = env.inviteUrl ? { target: '_blank', rel: 'noopener noreferrer' } : {};

  return (
    <div className="overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-forest focus:px-4 focus:py-2 focus:text-white">
        К содержанию
      </a>
      <header className="sticky top-0 z-40 border-b border-line/70 bg-ivory/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link href="/" aria-label="QAUYM — на главную"><Logo size="sm" /></Link>
          <nav aria-label="Главная навигация" className="hidden items-center gap-7 text-sm font-semibold text-muted md:flex">
            <a href="#how" className="hover:text-forest">Как это работает</a>
            <a href="#tracks" className="hover:text-forest">Направления</a>
            <a href="#community" className="hover:text-forest">Сообщество</a>
            <a href="#faq" className="hover:text-forest">FAQ</a>
          </nav>
          <Link href={signedIn ? '/app' : '/login'} className="btn btn-primary btn-sm">
            {signedIn ? 'Открыть кабинет' : 'Войти'}
          </Link>
        </div>
      </header>

      <main id="main">
        <section className="relative mx-auto grid max-w-[1240px] items-center gap-12 px-5 pb-16 pt-12 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-10 lg:pb-24 lg:pt-20">
          <div>
            <p className="mb-5 text-xs font-semibold uppercase tracking-[0.14em] text-calm">Study Pods · SAT · IELTS · AP · NUET</p>
            <h1 className="text-[2.5rem] leading-[0.98] text-forest sm:text-[3.6rem] lg:text-[5.1rem]">
              Большие цели.<br />Сильное окружение.
            </h1>
            <p className="mt-6 max-w-xl text-[1.05rem] leading-relaxed text-muted sm:text-lg">
              QAUYM — сообщество для подготовки к SAT, IELTS, AP и NUET. Вы учитесь в небольшой группе — Pod — с ментором,
              недельным планом, встречами и ежедневной практикой.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a href={joinHref} {...ext} className="btn btn-primary btn-lg">
                Присоединиться к QAUYM <ArrowRight className="size-4" aria-hidden />
              </a>
              <Link href="/login" className="btn btn-secondary btn-lg">Войти через Discord</Link>
            </div>
          </div>
          <HeroComposition />
        </section>

        <section id="how" className="border-t border-line bg-surface/60">
          <div className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8 lg:py-28">
            <SectionLabel n="01" label="Как работают Study Pods" />
            <h2 className="max-w-3xl text-[2rem] leading-[1.05] text-ink sm:text-[2.8rem]">От выбора направления до видимого прогресса — пять шагов</h2>
            <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <Reveal delay={i * 0.06} className="h-full">
                    <div className="relative h-full rounded-[var(--radius-card)] border border-line bg-surface p-5">
                      <div className="mb-6 flex items-center justify-between">
                        <span className="grid size-10 place-items-center rounded-full bg-mist-soft text-forest"><s.icon className="size-5" aria-hidden /></span>
                        <span className="tabular font-display text-sm font-extrabold text-calm">0{i + 1}</span>
                      </div>
                      <h3 className="text-lg leading-snug text-ink">{s.title}</h3>
                      <p className="mt-2 text-sm text-muted">{s.text}</p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="tracks" className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8 lg:py-28">
          <SectionLabel n="02" label="Направления подготовки" />
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <h2 className="text-[2rem] leading-[1.05] text-ink sm:text-[2.8rem]">Четыре экзамена. Один ритм подготовки.</h2>
            <ul className="grid gap-4 sm:grid-cols-2">
              {TRACKS.map((t, i) => (
                <li key={t.exam}>
                  <Reveal delay={i * 0.05} className="h-full">
                    <div className="group relative h-full overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface p-6 transition-shadow duration-200 hover:shadow-[var(--shadow-lift)]">
                      <span aria-hidden className="absolute -right-10 -top-10 size-32 rounded-full border border-mist transition-transform duration-500 group-hover:scale-110" />
                      <span aria-hidden className="absolute -right-4 -top-4 size-20 rounded-full border border-dashed border-sage/70" />
                      <div className="font-display text-[2.4rem] font-extrabold leading-none text-forest">{t.exam}</div>
                      <p className="relative mt-4 text-sm text-muted">{t.text}</p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="community" className="on-dark relative overflow-hidden bg-forest text-ivory">
          <Orbits className="pointer-events-none absolute -right-40 -top-40 size-[34rem] text-mint/20" />
          <div className="relative mx-auto max-w-[1240px] px-5 py-20 sm:px-8 lg:py-28">
            <SectionLabel n="03" label="Возможности платформы" dark />
            <h2 className="max-w-3xl text-[2rem] leading-[1.05] text-ivory sm:text-[2.8rem]">Всё, что нужно группе, — в одном кабинете</h2>
            <ul className="mt-12 divide-y divide-ivory/15 border-y border-ivory/15">
              {FEATURES.map((f, i) => (
                <li key={f.title}>
                  <Reveal delay={i * 0.04}>
                    <div className="grid gap-3 py-6 sm:grid-cols-[3rem_1fr_1.4fr] sm:items-center sm:gap-8">
                      <span className="grid size-11 place-items-center rounded-full bg-ivory/10 text-mint"><f.icon className="size-5" aria-hidden /></span>
                      <h3 className="text-xl text-ivory sm:text-2xl">{f.title}</h3>
                      <p className="text-[0.95rem] leading-relaxed text-ivory/85">{f.text}</p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8 lg:py-28">
          <SectionLabel n="04" label="Частые вопросы" />
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <h2 className="text-[2rem] leading-[1.05] text-ink sm:text-[2.8rem]">Коротко о главном</h2>
            <div className="divide-y divide-line border-y border-line">
              {FAQ.map((f) => (
                <details key={f.q} className="group py-1">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-left text-base font-semibold text-ink [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border border-line-strong text-forest transition-transform duration-200 group-open:rotate-45">+</span>
                  </summary>
                  <p className="pb-5 pr-10 text-[0.95rem] leading-relaxed text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="px-5 pb-20 sm:px-8">
          <div className="on-dark relative mx-auto max-w-[1240px] overflow-hidden rounded-[28px] bg-community px-6 py-14 text-center sm:px-12 sm:py-20">
            <Orbits className="pointer-events-none absolute -bottom-40 -left-32 size-[28rem] text-mint/25" />
            <Mark tone="light" className="relative mx-auto mb-6 size-14" />
            <h2 className="relative mx-auto max-w-2xl text-[2rem] leading-[1.05] text-ivory sm:text-[3rem]">Готовиться легче, когда рядом сильная группа</h2>
            <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <a href={joinHref} {...ext} className="btn btn-mint btn-lg">Присоединиться к QAUYM</a>
              <Link href="/login" className="btn btn-lg border border-ivory/40 text-ivory hover:bg-ivory/10">Войти через Discord</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-8 px-5 py-10 sm:flex-row sm:items-start sm:justify-between sm:px-8">
          <div>
            <Logo size="sm" />
            <p className="mt-3 max-w-xs text-sm text-muted">Образовательное сообщество и Study Pods для подготовки к SAT, IELTS, AP и NUET.</p>
          </div>
          <nav aria-label="Ссылки в подвале" className="grid grid-cols-2 gap-x-10 gap-y-2 text-sm font-semibold text-forest">
            <Link href="/login" className="hover:underline">Войти</Link>
            <a href="https://www.instagram.com/qauym_kz/" target="_blank" rel="noopener noreferrer" className="hover:underline">Instagram</a>
            {env.inviteUrl ? <a href={env.inviteUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">Discord</a> : null}
            <Link href="/privacy" className="hover:underline">Конфиденциальность</Link>
            <Link href="/terms" className="hover:underline">Условия</Link>
          </nav>
        </div>
        <p className="mx-auto max-w-[1240px] px-5 pb-8 text-xs text-subtle sm:px-8">© {new Date().getFullYear()} QAUYM</p>
      </footer>
    </div>
  );
}

function SectionLabel({ n, label, dark }: { n: string; label: string; dark?: boolean }) {
  return (
    <p className={`mb-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.14em] ${dark ? 'text-mint' : 'text-calm'}`}>
      <span className="tabular">{n}</span>
      <span aria-hidden className={`h-px w-8 ${dark ? 'bg-mint/60' : 'bg-sage'}`} />
      {label}
    </p>
  );
}

function Orbits({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 400" className={className} aria-hidden fill="none" stroke="currentColor">
      <circle cx="200" cy="200" r="198" strokeWidth="1.2" />
      <circle cx="200" cy="200" r="150" strokeWidth="1.2" strokeDasharray="3 7" />
      <circle cx="200" cy="200" r="96" strokeWidth="1.2" />
      <path d="M60 340 A198 198 0 0 1 60 60" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Hero visual: real cabinet components with demo values, clearly labelled as an example. */
function HeroComposition() {
  const bars = [3, 5, 2, 4, 5, 1, 4];
  const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  return (
    <figure className="relative mx-auto w-full max-w-[34rem]">
      <div aria-hidden className="absolute left-1/2 top-1/2 -z-10 size-[120%] -translate-x-1/2 -translate-y-1/2 text-sage/50">
        <Orbits className="size-full animate-[spin_160s_linear_infinite] motion-reduce:animate-none" />
      </div>
      <div className="relative grid gap-4" aria-hidden>
        <span className="badge badge-warning absolute -top-3 left-2 z-10">Пример интерфейса</span>
        <div className="card relative ml-auto w-[88%] animate-fade-up border-forest bg-forest p-5 text-ivory [animation-delay:80ms]">
          <div className="text-xs font-semibold uppercase tracking-[0.1em] text-mint">Ближайшая встреча</div>
          <div className="mt-2 font-display text-2xl font-extrabold">Встреча SAT Pod</div>
          <div className="mt-1 text-sm text-ivory/85">Вторник · 19:00 · Астана</div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-sm text-ivory/85">Ментор Pod</span>
            <span className="btn btn-mint btn-sm pointer-events-none">Открыть встречу</span>
          </div>
        </div>
        <div className="grid grid-cols-[1.25fr_1fr] gap-4">
          <div className="card animate-fade-up p-5 [animation-delay:180ms]">
            <div className="text-xs font-semibold uppercase tracking-[0.1em] text-subtle">Практика за неделю</div>
            <div className="mt-4 flex h-24 items-end gap-2">
              {bars.map((b, i) => (
                <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <div className="w-full rounded-md bg-forest/85" style={{ height: `${b * 17}%` }} />
                  <span className="text-[0.62rem] text-subtle">{days[i]}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card animate-fade-up p-5 [animation-delay:280ms]">
            <div className="text-xs font-semibold uppercase tracking-[0.1em] text-subtle">Мой Pod</div>
            <div className="mt-2 font-display text-xl font-extrabold text-forest">IELTS Pod</div>
            <div className="mt-4 flex -space-x-2">
              {['А', 'Е', 'Д', 'С'].map((l, i) => (
                <span key={i} className="grid size-9 place-items-center rounded-full border-2 border-surface bg-mist text-xs font-bold text-forest">{l}</span>
              ))}
            </div>
            <div className="mt-3 text-xs text-muted">Задание до пятницы</div>
          </div>
        </div>
      </div>
      <figcaption className="sr-only">Пример интерфейса кабинета: ближайшая встреча Pod, практика за неделю и состав группы. Данные демонстрационные.</figcaption>
    </figure>
  );
}
