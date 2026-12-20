# QAUYM — платформа учебного сообщества

Study Pods для подготовки к SAT, IELTS, AP и NUET: поды с менторами, недельные планы и задания, уроки, вопрос дня, практика, дуэли и рейтинги, сообщество, поддержка и шесть департаментов с рабочими областями (Operations and Programs, Mass Media, Partnerships, HR, Events, Tech and Staff), программы и заявки, приглашения и роли (CEO, Chief of Staff, Curator, Head, Mentor).

Стек: Next.js 16 (App Router) · React 19 · Tailwind 4 · Postgres (postgres.js) / PGlite для разработки · zod · exceljs · Vitest.

## Быстрый старт (локально, без внешних сервисов)

```bash
npm install
cp .env.example .env.local   # DATABASE_URL пустой, QAUYM_DEV_LOGIN=true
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

1. Supabase-проект, схема `qauym`, роль `qauym_app` (владелец схемы). `DATABASE_URL` — session pooler `:5432`. Миграции ничего не удаляют; применённые записаны в `qauym_meta.applied_migrations`.
2. Supabase Auth: включить провайдер Discord (Client ID/Secret из Discord Developer Portal). Site URL = `APP_URL`, Redirect URL = `https://<домен>/auth/callback`.
3. Переменные окружения (см. `.env.example`): `DATABASE_URL`, `APP_URL`, `SESSION_SECRET`, `CRON_SECRET`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Опционально: `DISCORD_GUILD_ID` + `DISCORD_BOT_TOKEN` + `REQUIRE_DISCORD_MEMBERSHIP`, `BRAVE_SEARCH_API_KEY`, `BOOTSTRAP_ADMIN_EMAILS`.
4. Первый Platform Administrator появляется только по подтверждённому email из `BOOTSTRAP_ADMIN_EMAILS`. Остальные роли назначают CEO и Admin через «Люди и роли» и «Приглашения»; приглашение действует только для подтверждённого email. Участник не может выбрать роль сам.
5. Членство в Discord проверяет сервер (бот или токен пользователя); сам факт входа через Discord членством не считается.
6. Storage: бакет `avatars` (публичный, JPEG до 2 МБ, запись только в свою папку `auth.uid()/`) создаётся скриптом `db/storage.sql`.
7. Деплой на Vercel из `main`. `vercel.json` запускает `/api/cron/jobs` раз в сутки.

Service-role ключ Supabase не используется нигде. Секреты только на сервере.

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
- Enable `TELEGRAM_INTEGRATION_ENABLED=true` only on the real Railway production service. Use the existing server-side `TELEGRAM_BOT_API` token, the private `DATABASE_URL`, the public HTTPS `APP_URL`, and a strong `SESSION_SECRET`.
- The integration is disabled when `DEMO_MODE=true`, outside production Node, or without the required configuration. Demo profiles cannot create or confirm connections or receive notifications.
- `npm run db:prepare` applies migration 0012 before deployment. The server registers the webhook after starting; it refuses to overwrite a different webhook already registered on the same bot token.
- Real users connect via Settings → Telegram, start the bot with a one-time link, and confirm the identified Telegram account on the website.
- Commands: /start, /next, /meetings, /lessons, /settings, /help. Mentors and Operations can follow the management commands to their existing meeting tools.
- Google API credentials are not required. Mentors add valid meeting links manually on the site. Automatic Google Meet creation and recording import remain unimplemented.
- A production-only 30-second server task processes due reminders and the durable Telegram delivery queue. It sends website links that require access checks, never public recording files or fabricated meeting URLs.

