set search_path = qauym, public;

-- A cached check is valid only for the Discord identity and guild it was performed against.
alter table profiles add column discord_membership_guild_id text;
