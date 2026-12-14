set search_path=qauym,public;
alter table profiles add column notify_meetings boolean not null default true;
alter table profiles add column notify_deadlines boolean not null default true;
alter table profiles add column notify_assignments boolean not null default true;
alter table profiles add column notify_announcements boolean not null default true;
alter table profiles add column notify_daily boolean not null default false;
