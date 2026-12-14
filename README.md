# QAUYM — платформа учебного сообщества

Study Pods для подготовки к SAT, IELTS, AP и NUET: поды с менторами, недельные планы и задания, уроки, вопрос дня, практика, дуэли и рейтинги, сообщество, поддержка и рабочие места команды (менторы, Operations, отделы, CEO / Chief of Staff, поддержка, тех. админ).

Стек: Next.js 16 (App Router) · React 19 · Tailwind 4 · Postgres (postgres.js) / PGlite для разработки · zod · exceljs · Vitest.

## Быстрый старт (демо, без внешних сервисов)

```bash
npm install
cp .env.example .env.local     # оставьте DATABASE_URL пустым
# в .env.local: DEMO_MODE=true, SESSION_SECRET=<32+ случайных символа>
npm run dev
```

Откройте http://localhost:3000/login и выберите демо-персону (ученик, ментор, Operations, CEO и т. д.). Без `DATABASE_URL` используется PGlite в памяти: миграции и демо-данные применяются автоматически, после перезапуска данные сбрасываются.

Демо-режим включается **только** серверной переменной `DEMO_MODE=true`, всегда подписан «Демонстрация», использует вымышленных людей (`is_demo`) и не даёт реальных ролей.

## Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер |
| `npm run build` / `npm start` | production-сборка и запуск |
| `npm run lint` | ESLint |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` |
| `npm test` | Vitest: правила игры, время Казахстана, авторизация и RLS, импорт Excel, отчёты |
| `npm run db:migrate -- --yes` | применить `db/migrations/*.sql` к `DATABASE_URL` (печатает хост; без `--yes` ничего не делает) |
| `npm run db:seed` | загрузить демо-данные; отказывается работать без `DEMO_MODE=true` |

Скрипты БД читают переменные из окружения процесса (экспортируйте их в shell перед запуском).

## Production

1. Создайте **новую отдельную** базу Postgres для QAUYM (не переиспользуйте существующую). Миграции только создают объекты, ничего не удаляют.
2. `npm run db:migrate -- --yes` с заданным `DATABASE_URL`. С `DATABASE_URL` приложение само миграции **не** применяет. Миграции запускайте той же ролью, под которой будет работать приложение (она станет владельцем схемы `qauym`). Для Supabase: отдельная роль с `LOGIN CREATEROLE` и `CREATE` на базу, подключение через пулер сессий `…pooler.supabase.com:5432` с `?sslmode=require`.
3. Discord: создайте приложение, redirect URI `https://<домен>/api/auth/discord/callback`. Scopes: `identify email guilds.members.read` (или `identify email`, если задан `DISCORD_BOT_TOKEN`). Заполните `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_GUILD_ID`. При входе через Discord проверяется членство в сервере. Google — независимый способ входа.
   Google OAuth: задайте `GOOGLE_CLIENT_ID` и `GOOGLE_CLIENT_SECRET`, добавьте redirect URI `https://<домен>/api/auth/google/callback` в Google Cloud. Для существующего профиля используйте привязку из настроек. Совпадающий подтверждённый email не объединяет аккаунты автоматически. У старых Discord-профилей без email требуется явная привязка.
4. Первых руководителей задайте явно: `BOOTSTRAP_CEO_DISCORD_IDS`, `BOOTSTRAP_TECH_ADMIN_DISCORD_IDS`. Правила «первый пользователь — CEO» нет.
5. `SESSION_SECRET` (32+ символов), `CRON_SECRET` (16+), `APP_URL`, `DEMO_MODE=false`.
6. Деплой на Vercel. `vercel.json` запускает `/api/cron/jobs` раз в сутки (лимит тарифа Hobby); кроме того, фоновые задачи выполняются после ответов страниц (не чаще раза в минуту на инстанс).

Все секреты — только на сервере, ни один не имеет префикса `NEXT_PUBLIC_`.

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
