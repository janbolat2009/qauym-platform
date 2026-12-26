# План: еженедельная встреча core team

> Для исполнителя: REQUIRED SUB-SKILL superpowers:executing-plans. Шаги отмечаются чекбоксами.

**Цель:** каждую субботу в 20:00 у CEO, Chief of Staff и всех Heads есть встреча в календаре и напоминания, без ручного создания.

**Устройство:** расписание хранится в `meeting_series`, каждая неделя остаётся обычным событием в `events`. Ежеминутный запуск добавляет встречи на две недели вперёд. Напоминания, перенос и отмена используют существующий код.

**Стек:** Next.js 16, Postgres/PGlite, Vitest. Новых зависимостей нет.

**Дизайн:** `docs/superpowers/specs/2026-12-27-meeting-poll-design.md`, раздел «Встреча core team».

## Общие ограничения

- Время по Астане (UTC+5). По умолчанию суббота, 20:00, 60 минут.
- Состав берётся из ролей: `ceo`, `chief_of_staff`, действующие Heads. Управляют `ceo`, `chief_of_staff`, `platform_admin`.
- Одно действующее расписание core team. Одна встреча на дату расписания.
- Код не публикуется и не коммитится без просьбы владельца.

## На что смотреть при проверке

1. Сотрудник Events знает адрес встречи: не видит её, не может отменить или поменять ссылку.
2. Пропущенная неделя не создаётся заново при следующем запуске.
3. Два запуска одновременно не создают две встречи.
4. Head снят с должности: встречу не видит, напоминаний не получает.
5. Время сменили в субботу днём: старая встреча отменена, новая одна.

## Задача 1. Расписание, доступ и создание встреч

**Файлы:** `db/migrations/0018_core_team_series.sql`, `src/server/domain/meeting-series.ts`, `src/server/authz.ts`, `src/server/domain/events.ts`, `src/server/domain/search.ts`, `src/server/platform.ts`, `src/server/maintenance.ts`, тест `tests/core-team.test.ts`.

**Даёт:**
- `isCoreTeam(a: Actor): boolean`, `canManageCore(a: Actor): boolean`
- `saveCoreSeries(q, a, input): Promise<{ id: string }>`; поля `title, description, weekday (0–6, 0 = воскресенье), time 'HH:MM', durationMin, meetingFormat, location, meetingUrl`
- `stopCoreSeries(q, a): Promise<void>`
- `ensureSeriesOccurrences(q, now?: Date): Promise<number>`, число созданных
- `coreSeries(q, a)`: расписание, ближайшие встречи и состав
- `everyWeekday(weekday: number): string`, например «каждую субботу»
- `canManageEvent(a, ev): boolean` в `events.ts`: группа, core team или общие события

- [x] Тесты: создаются две субботы в 20:00 с напоминаниями; повторный запуск ничего не добавляет; через неделю добавляется одна; состав получателей; доступ и отказ сотруднику Events; пропуск, перенос, смена времени, смена ссылки, остановка.
- [x] Тесты падают, затем реализация, затем проходят.

## Задача 2. Страница «Core team»

**Файлы:** `src/app/app/org/core/page.tsx`, `src/app/actions/org.ts`, `src/components/ops-tabs.tsx`, `src/server/nav.ts`, `src/app/app/org/events/page.tsx`, `src/app/app/calendar/[id]/page.tsx`, `PERMISSIONS.md`, `IMPLEMENTATION_STATUS.md`.

- [x] Форма расписания, список ближайших встреч с «Перенести» и «Пропустить», состав, остановка расписания.
- [x] Общие мероприятия не показывают встречи core team.
- [x] `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, проверка в браузере на 375 и 1440 пикселей.
