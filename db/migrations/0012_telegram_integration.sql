set search_path = qauym, public;

-- All Telegram identifiers and delivery state remain server-only.
create table telegram_connections (
  profile_id uuid primary key references profiles(id) on delete cascade,
  telegram_user_id text not null,
  chat_id text not null,
  telegram_username text,
  linked_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index telegram_active_user_uq
  on telegram_connections(telegram_user_id) where revoked_at is null;

create table telegram_link_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  pending_user_id text,
  pending_chat_id text,
  pending_username text,
  used_at timestamptz
);
create index telegram_link_profile_idx on telegram_link_tokens(profile_id, expires_at);

create table telegram_updates (
  update_id bigint primary key,
  received_at timestamptz not null default now()
);

create table telegram_deliveries (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  dedupe_key text not null unique,
  kind text not null,
  title text not null,
  body text not null default '',
  link text not null,
  status text not null default 'pending' check(status in ('pending','sending','sent','failed','uncertain','cancelled')),
  attempts integer not null default 0,
  run_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz
);
create index telegram_deliveries_due_idx on telegram_deliveries(status, run_at);

alter table telegram_connections enable row level security;
alter table telegram_link_tokens enable row level security;
alter table telegram_updates enable row level security;
alter table telegram_deliveries enable row level security;
