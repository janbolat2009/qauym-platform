# QAUYM — платформа учебного сообщества

Study Pods для подготовки к SAT, IELTS, AP и NUET: поды с менторами, недельные планы и задания, уроки, вопрос дня, практика, дуэли и рейтинги, сообщество, поддержка и шесть департаментов с рабочими областями (Operations and Programs, Mass Media, Partnerships, HR, Events, Tech and Staff), программы и заявки, приглашения и роли (CEO, Chief of Staff, Curator, Head, Mentor).

Стек: Next.js 16 (App Router) · React 19 · Tailwind 4 · Postgres (postgres.js) / PGlite для разработки · zod · exceljs · Vitest.

## Быстрый старт (локально, без внешних сервисов)

```bash
npm ci
cp -n .env.example .env.local # установите QAUYM_DEV_LOGIN=true в .env.local
npm run db:seed              # тестовая фикстура в локальную PGlite (./.pglite)
npm run dev
```

На http://localhost:3000/login появятся тестовые профили (CEO, Chief of Staff, Head департамента, ментор, участник и др.). Это вымышленные люди из `tests/fixtures/seed.ts`. Блок входа существует только при `NODE_ENV=development`, `QAUYM_DEV_LOGIN=true`, пустом `DATABASE_URL` и вне Vercel. `db:seed` отказывается работать, если задан `DATABASE_URL`: вымышленные данные не попадают на сервер.

## Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер |
| `npm run build` / `npm start` | production-сборка и запуск |
| `npm run lint` | ESLint |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` |
| `npm test` | Vitest: роли, департаменты, RLS, приглашения, программы, поиск, игровые правила |
| `npm run db:migrate -- --yes` | применить `db/migrations/*.sql` к `DATABASE_URL` |
| `npm run db:seed` | тестовая фикстура в локальную PGlite |

## Production

### База данных и Vercel

1. Подключите Supabase Postgres через session pooler на порту `5432`. Его используют миграции. Сам сайт на Vercel переключается на transaction pooler (порт `6543`) того же адреса, чтобы замороженные серверы не занимали все подключения. Укажите `DATABASE_URL` для роли-владельца схемы `qauym` (в существующей установке это `qauym_app`). Она должна иметь право `SET ROLE qauym_user`. Приложение использует `qauym_user` для запросов с RLS. Держите схему `qauym` вне списка **Exposed schemas** Supabase Data API.
2. В Vercel выберите `main` как Production Branch и используйте команду сборки из `vercel.json`. После успешной компиляции production-деплой запускает `npm run db:prepare` с `DATABASE_URL` проекта до публикации. Preview-деплои выполняют только сборку. Ручной запуск доступен через `npm run db:migrate` для проверки адреса и `npm run db:migrate -- --yes` для применения к базе, заданной в окружении. Миграция `0015_discord_membership.sql` привязывает проверку к серверу Discord, а `0016_qa_read_policies.sql` ограничивает чтение обсуждений и ответов.
3. В **Vercel → Project Settings → Environment Variables** для Production настройте `APP_URL=https://qauym-platform.vercel.app`, `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `DISCORD_GUILD_ID`, `DISCORD_BOT_TOKEN`, `DISCORD_INVITE_URL` и `REQUIRE_DISCORD_MEMBERSHIP=true`. Остальные переменные описаны в [.env.example](.env.example). Укажите отдельный случайный `CRON_SECRET` для `/api/cron/jobs`. У внешних интеграций свои переменные, например `SESSION_SECRET` для Telegram. Пересоберите и разверните приложение после изменения конфигурации Vercel.
4. Для загрузки аватаров выполните [db/storage.sql](db/storage.sql) в SQL Editor нужного Supabase-проекта. В бакете `avatars` файлы доступны по публичному URL, а писать и удалять может только владелец своей папки `auth.uid()`. Service-role ключ приложению не нужен.

Production использует Supabase. Локальный сценарий работает на PGlite с вымышленными профилями и без внешних сервисов. `npm run build` компилируется без доступа к Google Fonts: Onest и Montserrat поставляются вместе с npm-зависимостями.

### Напоминания каждую минуту

Расписание Vercel в этом проекте срабатывает раз в сутки и остаётся запасным. Основное расписание работает в Supabase:

1. Разверните сайт: миграция `0017_reliable_reminders.sql` применится сама.
2. Проверьте, что в Vercel задан `CRON_SECRET` длиной не меньше 16 символов. Vercel не показывает сохранённое значение. Если оно не записано, задайте новое случайное и разверните сайт ещё раз.
3. В Supabase → SQL Editor сохраните то же значение в Vault: `select vault.create_secret('<CRON_SECRET>', 'qauym_cron_secret');`. Сам запрос не сохраняйте.
4. Там же выполните [db/cron.sql](db/cron.sql).
5. Через пару минут откройте **Администрирование → Система**. В строке «Запуск каждую минуту» должно быть время последнего запуска.

### Google и Discord через Supabase Auth

1. В **Supabase → Authentication → URL Configuration** задайте **Site URL** `https://qauym-platform.vercel.app` и внесите `https://qauym-platform.vercel.app/auth/callback` в **Redirect URLs**. Для локальной OAuth-проверки добавьте `http://localhost:3000/auth/callback` и используйте `APP_URL=http://localhost:3000`. Включите **Allow manual linking** в настройках Auth. Код использует тот же callback для входа и привязки.
2. В **Discord Developer Portal → Applications → OAuth2** добавьте Redirect URI `https://<project-ref>.supabase.co/auth/v1/callback` (используйте точный Callback URL из карточки Discord в Supabase). В **Supabase → Authentication → Sign In / Providers → Discord** включите провайдер и внесите Client ID и Client Secret из Discord. Установите бота в официальный Discord-сервер с областью `bot`. Скопируйте ID сервера и сохраните токен бота в серверных переменных Vercel. Для обычного входа приложение запрашивает `identify email`. При локальной проверке без токена бота используется `guilds.members.read`. После истечения проверки потребуется снова подтвердить Discord через OAuth.
3. В **Google Cloud Console → Google Auth Platform** настройте Branding и Audience. Для внешнего приложения в режиме Testing добавьте тестовые аккаунты. В **Clients** создайте OAuth Client типа **Web application** и внесите `https://<project-ref>.supabase.co/auth/v1/callback` в **Authorized redirect URIs** (точное значение показано в карточке Google в Supabase). В **Supabase → Authentication → Sign In / Providers → Google** включите провайдер с этим Client ID и Client Secret. OAuth Client Secrets обоих провайдеров хранятся в Supabase.
4. Проверьте вход существующего участника через Discord и нового пользователя через Google. Для Google-аккаунта без Discord сначала откроется `/join`. Кнопка «Привязать Discord» добавит подтверждённую identity к этому же Supabase-аккаунту. Пользователь вне сервера остаётся на `/join`, может вступить и нажать «Проверить снова». Подтверждённое членство сохраняется до пяти минут для конкретных аккаунта и сервера. После истечения проверка проводится повторно. При ошибке Discord повторная проверка доступна на `/join`.
5. Для первого Platform Administrator укажите его подтверждённый OAuth email в `BOOTSTRAP_ADMIN_EMAILS`. После входа и проверки членства удалите значение из окружения. Для команды используйте **Приглашения**, например назначьте подтверждённому email роль Head в **Mass Media**. Приглашение применяется один раз, после первого подходящего входа. Обычный участник получает кабинет ученика. Назначения и отзыв управляются через **Люди и роли**, сохраняются в аудите и учитываются при следующей серверной проверке. Отзыв bootstrap-роли сохраняется при повторном входе.

## Документы

- [PERMISSIONS.md](PERMISSIONS.md) — роли, возможности, RLS
- [GAME_RULES.md](GAME_RULES.md) — дуэли, практика, вопрос дня, рейтинги
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — что сделано, что нет, ограничения

## Структура

```
db/migrations/        SQL-схема (qauym) и политики RLS
scripts/              db-migrate, db-seed
src/app/              страницы (App Router), server actions, API-маршруты
src/server/           авторизация, доменная логика, доступ к БД, Discord, сессии
src/components/       UI-компоненты
src/lib/              время (Asia/Almaty, UTC+5), утилиты
tests/                Vitest
```

## Telegram integration (production MVP)

- The web application hosts the Telegram HTTPS webhook at `/api/integrations/telegram/webhook`; no separate repository or bot service is required for this MVP.
- Enable `TELEGRAM_INTEGRATION_ENABLED=true` only on the real production service (Vercel). Use the existing server-side `TELEGRAM_BOT_API` token, the private `DATABASE_URL`, the public HTTPS `APP_URL`, and a strong `SESSION_SECRET`.
- The integration is disabled when `DEMO_MODE=true`, outside production Node, or without the required configuration. Demo profiles cannot create or confirm connections or receive notifications.
- `npm run db:prepare` applies migration 0012 before deployment. The server registers the webhook after starting; it refuses to overwrite a different webhook already registered on the same bot token.
- Real users connect via Settings → Telegram, start the bot with a one-time link, and confirm the identified Telegram account on the website.
- Commands: /start, /next, /meetings, /lessons, /settings, /help. Mentors and Operations can follow the management commands to their existing meeting tools.
- Google API credentials are not required. Mentors add valid meeting links manually on the site. Automatic Google Meet creation and recording import remain unimplemented.
- Reminders go out a day, an hour and 10 minutes before a meeting, for Pods and departments. The "Подключиться" button opens `/app/calendar/<id>/join`, which checks access and then redirects to the call.
- `/api/cron/jobs` processes due reminders and then the durable Telegram delivery queue. On Vercel it must be called every minute, see [Напоминания каждую минуту](#напоминания-каждую-минуту). On a long-running server a 30-second timer does the same; it never starts on Vercel. It sends website links that require access checks, never public recording files or fabricated meeting URLs.

