# Права доступа QAUYM

Источник истины — `src/server/authz.ts` (возможности) и `db/migrations/0002_rls.sql` (RLS). Этот файл их пересказывает; при расхождении прав код.

## Принципы

- Каждое действие проверяется **на сервере**. Скрытая кнопка — не защита; server actions и API-маршруты вызывают `assertCan` / `assertCanManagePod`.
- Страницы сотрудников без нужной возможности отвечают **404** (не раскрывают существование раздела).
- Поля от клиента вроде «правильно», «время ответа», «победитель», «очки» не принимаются: сервер считает их сам.
- Правильный ответ отправляется клиенту только после того, как ответ принят и записан.
- Роли выдаются только людьми с правом выдачи и записываются в журнал аудита. Роль CEO через интерфейс не выдаётся вообще — только `BOOTSTRAP_CEO_DISCORD_IDS`.
- Ошибка Discord или проверки членства блокирует вход через Discord. Google-вход доступен отдельно с подтверждённым email.

## Участники и менторы (по подам)

| Кто | Что может |
|---|---|
| Любой вошедший участник сервера | свой профиль, уроки, вопрос дня, практика, дуэли с участниками своего Pod, рейтинг Pod, общий чат, вопросы и помощь, свои обращения в поддержку |
| Участник пода | материалы, план, задания, встречи и чат **своего** пода; сдача заданий; отзыв о поде (видят только он и Operations) |
| Активный ментор пода | всё по своему поду: планы, задания, проверка работ, встречи (ссылка Meet вводится вручную), посещаемость, недельный отчёт, запросы помощи пода. **Не видит** отзывы о поде |
| Operations | действует как ментор любого пода (под своим именем, с аудитом) |

## Организационные роли → возможности

| Роль | Возможности |
|---|---|
| `operations_admin` | `ops.pods.manage`, `ops.academic.view_all`, `ops.banks.manage`, `ops.reports.manage`, `ops.feedback.read`, `ops.ratings.manage`, `ops.participant_stats`, `content.announcements.publish`, `content.lessons.publish_all`, `events.general.manage`, `support.queue.operations` |
| `ceo` | `org.overview`, `org.tasks.cross_department`, `org.roles.assign`, `admin.audit.read` |
| `chief_of_staff` | `org.overview`, `org.tasks.cross_department` |
| `support_agent` | `support.queue.operations`, `support.queue.technical` |
| `technical_admin` | `support.queue.technical`, `admin.audit.read`, `admin.integrations`, `org.roles.assign_technical` |

## Отделы → возможности

| Отдел | Возможности |
|---|---|
| Media | `content.announcements.publish`, `content.lessons.publish_all` |
| Events | `events.general.manage` |
| HR, Mentorship, Program Operations | только задачи и состав своего отдела |

Руководитель отдела (`head`) добавляет сотрудников в свой отдел и ставит задачи отдела. Назначать руководителей может только обладатель `org.roles.assign`.

## Разделы интерфейса

| Раздел | Нужно |
|---|---|
| `/app/mentor/*` | активный ментор пода или Operations |
| `/app/ops/*` | `ops.*` (Operations); `/app/ops/lessons` — `content.lessons.publish_all` |
| `/app/org` | любая из: `org.overview`, задачи отдела, объявления, мероприятия, выдача ролей, публикация уроков |
| `/app/org/roles` | `org.roles.assign` или `org.roles.assign_technical` (последний — только роли поддержки/тех. админа) |
| `/app/support` | `support.queue.*` |
| `/app/admin` | `admin.audit.read` или `admin.integrations` |
| `/api/ops/banks/*` (шаблон, экспорт) | `ops.banks.manage` |
| `/api/cron/jobs` | заголовок `Authorization: Bearer $CRON_SECRET` |

## RLS (второй уровень защиты)

Все таблицы схемы `qauym` с включённым RLS: роль без прав владельца ничего не видит. Чтение приватных данных идёт под ролью `qauym_user` с `app.user_id` (`db.asUser`), и база сама повторно проверяет доступ:

- работы (`submissions`) — автор, активный ментор пода, Operations;
- отзывы о поде — автор и Operations (**менторы исключены намеренно**);
- запросы помощи — автор, ментор пода, Operations;
- обращения в поддержку — автор, назначенный сотрудник, разрешённые очереди;
- каналы чата — общий для всех, под — участникам, ментору, Operations;
- уведомления и попытки — только владелец;
- профили и поды — только публичные поля (имя, аватар; экзамен и номер пода).
