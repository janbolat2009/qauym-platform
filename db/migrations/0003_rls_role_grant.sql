-- The app connects as the role that ran the migrations and switches to `qauym_user`
-- with SET LOCAL ROLE for RLS-checked reads. Since Postgres 16 a role's creator gets
-- only ADMIN on it, not SET, so the switch must be granted explicitly.
-- Superusers (local PGlite) can already switch; the grant is then skipped.
do $$ begin
  if not (select rolsuper from pg_roles where rolname = current_user) then
    execute format('grant qauym_user to %I with set true, inherit false', current_user);
  end if;
end $$;
