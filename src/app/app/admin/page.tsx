import type { Metadata } from 'next';
import { CheckCircle2, CircleSlash } from 'lucide-react';
import { staffCtx } from '@/server/page';
import { can } from '@/server/authz';
import { env, membershipCheckConfigured, supabaseConfigured } from '@/server/env';
import { authSettings } from '@/server/supabase/server';
import { LinkTabs } from '@/components/client';
import { Badge, Card, PageHeader } from '@/components/ui';
import { Notice } from '@/components/staff-ui';
import { formatDateTime } from '@/lib/time';
import { cronStatus } from '@/server/maintenance';
import { telegramEnabled } from '@/server/integrations/telegram/config';

export const metadata: Metadata = { title: 'Администрирование' };
export const dynamic = 'force-dynamic';

const STEP_LABELS: Record<string, string> = { jobs: 'напоминания', telegram: 'Telegram', duels: 'дуэли', daily: 'практика дня' };

function Row({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      {ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden /> : <CircleSlash className="mt-0.5 size-5 shrink-0 text-subtle" aria-hidden />}
      <span><span className="font-medium">{label}</span> <span className="sr-only">{ok ? 'настроено' : 'не настроено'}</span><span className="block text-sm text-muted">{detail}</span></span>
    </li>
  );
}

export default async function AdminPage({ searchParams }: PageProps<'/app/admin'>) {
  const sp = await searchParams;
  const { actor, db } = await staffCtx((a) => can(a, 'admin.audit.read') || can(a, 'admin.integrations'));
  const tabs = [
    ...(can(actor, 'admin.audit.read') ? [{ value: 'audit', label: 'Журнал аудита', href: '/app/admin?tab=audit' }] : []),
    ...(can(actor, 'admin.integrations') ? [{ value: 'system', label: 'Система', href: '/app/admin?tab=system' }] : []),
  ];
  const tab = tabs.some((t) => t.value === sp.tab) ? (sp.tab as string) : tabs[0].value;
  const action = typeof sp.action === 'string' ? sp.action.slice(0, 60) : '';

  return (
    <>
      <PageHeader title="Администрирование" />
      <LinkTabs param="tab" layoutId="admin-tab" tabs={tabs} />
      {tab === 'audit' ? await (async () => {
        const rows = await db.query(
          `select l.*, p.display_name from audit_logs l left join profiles p on p.id=l.actor_id
            where ($1 = '' or l.action like $1 || '%') order by l.created_at desc limit 200`, [action.replace(/[%_\\]/g, '')]);
        const actions = await db.query<{ prefix: string }>(`select distinct split_part(action, '.', 1) as prefix from audit_logs order by 1`);
        return (
          <section aria-labelledby="audit">
            <h2 id="audit" className="sr-only">Журнал аудита</h2>
            <nav className="mb-4 flex flex-wrap gap-2" aria-label="Фильтр действий">
              <a href="/app/admin?tab=audit" className="chip" aria-current={!action ? 'true' : undefined}>Все</a>
              {actions.map((a) => <a key={a.prefix} href={`/app/admin?tab=audit&action=${a.prefix}`} className="chip" aria-current={action === a.prefix ? 'true' : undefined}>{a.prefix}</a>)}
            </nav>
            <div className="card overflow-x-auto !p-0">
              <table className="table">
                <thead><tr><th scope="col">Когда</th><th scope="col">Кто</th><th scope="col">Действие</th><th scope="col">Объект</th><th scope="col">Детали</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular whitespace-nowrap text-sm">{formatDateTime(r.created_at)}</td>
                    <td className="text-sm">{r.display_name ?? 'система'}</td>
                    <td><code className="text-xs">{r.action}</code></td>
                    <td className="text-xs text-subtle">{r.target_type}{r.target_id ? ` · ${String(r.target_id).slice(0, 13)}` : ''}</td>
                    <td className="max-w-xs break-words text-xs text-subtle">{Object.keys(r.metadata ?? {}).length ? JSON.stringify(r.metadata).slice(0, 160) : ''}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-subtle">Показаны последние 200 записей. Журнал хранит действия, не содержимое сообщений и не токены.</p>
          </section>
        );
      })() : null}

      {tab === 'system' ? await (async () => {
        const jobs = await db.query(`select status, count(*)::int as n from scheduled_jobs group by status order by status`);
        const failed = await db.query(`select kind, last_error, attempts, run_at from scheduled_jobs where status='failed' order by run_at desc limit 10`);
        const [{ last }] = await db.query(`select max(completed_at) as last from scheduled_jobs where status='done'`);
        const methods = await authSettings();
        const cron = await cronStatus(db);
        const cronOk = cron.fresh && !cron.failedSteps.length;
        const cronDetail = env.cronSecret.length < 16 ? 'CRON_SECRET не задан, запуск по расписанию отключён.'
          : !cron.lastRunAt ? 'Запусков ещё не было. Включите расписание по инструкции db/cron.sql.'
          : `Последний запуск: ${formatDateTime(cron.lastRunAt)}.${cron.fresh ? '' : ' Больше 5 минут назад: напоминания могут опаздывать.'}${cron.failedSteps.length ? ` Ошибка: ${cron.failedSteps.map((s) => STEP_LABELS[s] ?? s).join(', ')}.` : ''}`;
        return (
          <div className="grid gap-5 lg:grid-cols-2">
            <Card as="section" aria-labelledby="integr">
              <h2 id="integr" className="text-lg">Интеграции</h2>
              <p className="mt-1 text-sm text-muted">Показано только, задана ли настройка. Значения секретов никогда не выводятся.</p>
              <ul className="mt-2 divide-y divide-line">
                <Row ok={supabaseConfigured()} label="Supabase Auth" detail={supabaseConfigured() ? 'URL проекта и publishable key заданы.' : 'Не задан NEXT_PUBLIC_SUPABASE_URL или NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY — вход невозможен.'} />
                <Row ok={methods.discord} label="Вход через Discord" detail={methods.discord ? 'Провайдер включён в Supabase.' : 'Провайдер Discord выключен в Supabase Auth.'} />
                <Row ok={methods.google} label="Вход через Google" detail={methods.google ? 'Провайдер включён в Supabase.' : 'Выключен.'} />
                <Row ok={methods.email} label="Вход по почте" detail={methods.email ? 'Одноразовые ссылки включены (AUTH_EMAIL_ENABLED).' : 'Выключен — нужен SMTP-отправитель в Supabase и AUTH_EMAIL_ENABLED=true.'} />
                <Row ok={membershipCheckConfigured()} label="Проверка участия в Discord-сервере" detail={!env.discord.guildId ? 'DISCORD_GUILD_ID не задан — участие не проверяется.' : env.discord.botToken ? `Через бота. Обязательна для входа: ${env.discord.requireMembership ? 'да' : 'нет'}.` : `Через токен пользователя (guilds.members.read). Обязательна для входа: ${env.discord.requireMembership ? 'да' : 'нет'}.`} />
                <Row ok={Boolean(env.search.braveKey)} label="Внешний поиск" detail={env.search.braveKey ? 'BRAVE_SEARCH_API_KEY задан.' : 'Не подключён — веб-поиск показывает честное состояние недоступности.'} />
                <Row ok={Boolean(env.databaseUrl)} label="База данных Postgres" detail={env.databaseUrl ? 'Подключена Supabase Postgres (DATABASE_URL).' : 'Встроенная PGlite — только для локальной разработки.'} />
                <Row ok={cronOk} label="Запуск каждую минуту" detail={cronDetail} />
                <Row ok={telegramEnabled()} label="Telegram-бот" detail={telegramEnabled() ? 'Включён, сообщения отправляются при каждом запуске.' : 'Выключен: уведомления приходят только на сайте.'} />
                <Row ok={Boolean(env.inviteUrl)} label="Приглашение в Discord" detail={env.inviteUrl ? 'Ссылка задана.' : 'Ссылка не задана — на странице «Вступить» будет подсказка обратиться к организаторам.'} />
              </ul>
            </Card>
            <Card as="section" aria-labelledby="jobs">
              <h2 id="jobs" className="text-lg">Фоновые задачи</h2>
              <p className="mt-1 text-sm text-muted">Напоминания о встречах и сроках. Последнее выполнение: {last ? formatDateTime(last) : 'ещё не было'}.</p>
              <div className="mt-3 flex flex-wrap gap-2">{jobs.map((j) => <Badge key={j.status} tone={j.status === 'failed' ? 'danger' : 'neutral'}>{j.status}: {j.n}</Badge>)}</div>
              {failed.length ? (
                <ul className="mt-4 grid gap-2 text-sm">{failed.map((f, i) => <li key={i} className="rounded-xl bg-danger-soft/50 px-3 py-2"><span className="font-medium">{f.kind}</span> · попыток {f.attempts}<span className="block text-xs text-subtle">{String(f.last_error ?? '').slice(0, 200)}</span></li>)}</ul>
              ) : null}
              <div className="mt-4"><Notice>Напоминания и сообщения Telegram отправляются каждую минуту по расписанию Supabase. Если оно остановится, отправка пойдёт только при посещениях сайта, и напоминания могут опоздать.</Notice></div>
            </Card>
          </div>
        );
      })() : null}
    </>
  );
}
