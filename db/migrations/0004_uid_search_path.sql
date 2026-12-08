-- Pin the search_path of qauym.uid() (Supabase linter 0011: function_search_path_mutable).
alter function qauym.uid() set search_path = pg_catalog;
