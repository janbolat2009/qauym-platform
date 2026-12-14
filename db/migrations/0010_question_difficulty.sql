set search_path = qauym, public;
alter table questions add column difficulty text check(difficulty is null or difficulty in ('easy','medium','hard'));
