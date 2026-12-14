set search_path = qauym, public;
alter table events add column meeting_format text check(meeting_format in ('online','offline'));
alter table events add column location text check(location is null or char_length(location)<=300);
alter table events add column conducted_at timestamptz;
update events set meeting_format='online' where kind='pod_meeting' and meeting_url is not null;
