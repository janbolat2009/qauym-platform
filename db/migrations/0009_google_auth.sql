set search_path = qauym, public;
alter table profiles add column google_sub text unique;
alter table profiles add column email text;
create unique index profiles_verified_email_uq on profiles(lower(email)) where email is not null;
alter table sessions add column auth_provider text not null default 'discord' check(auth_provider in ('discord','google'));
