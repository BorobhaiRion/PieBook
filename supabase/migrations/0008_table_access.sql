-- Says exactly who may touch each table. New Supabase projects may not share tables with
-- the API by themselves, and older ones share too much. Row-level security still decides
-- which rows; this decides which tables and actions exist at all.
grant usage on schema public to anon, authenticated, service_role;
revoke all on all tables in schema public from anon, authenticated;

-- Everyone, signed in or not. Stories hide the columns meant for writers and moderators.
grant select on profiles, sources, figures, headlines to anon, authenticated;
grant select (id, author_id, source_id, source_url, title, summary, status, published_at, created_at,
              score, topic, is_forecast, checked_by) on stories to anon, authenticated;

-- Signed-in readers.
grant select, insert, update, delete on votes to authenticated;
grant select, insert on reporter_applications to authenticated;
grant select on verifications to authenticated;
grant update (display_name) on profiles to authenticated;

-- The website's server and the worker.
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Functions used by the rules above, and search.
grant execute on function public.is_admin(), public.is_staff() to anon, authenticated, service_role;
grant execute on function public.search_stories(text, integer, integer) to anon, authenticated, service_role;
