-- The transaction pooler hands out connections the site did not open itself, so the schema must be
-- the default of the application role rather than a setting of one session.
alter role current_user set search_path = qauym, public;
