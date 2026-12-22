-- Fixes from the code review of 23 December 2026. Safe to run before or after the matching website.

-- ------------------------------------------------------- who can be looked up
-- Readers' names, roles and join dates were open to anyone. Now a profile is public only when its
-- owner publishes. You always see your own, and admins see everyone.
drop policy "profiles readable" on profiles;
create policy "public writers, yourself, or admins" on profiles for select
  using (id = auth.uid() or public.is_admin() or public.has_public_page(id));
grant execute on function public.has_public_page(uuid) to anon, authenticated, service_role;
-- Guests get only what a byline needs.
revoke select on profiles from anon;
grant select (id, display_name, role, handle, bio) on profiles to anon;

-- ------------------------------------------------------------ names at sign-up
-- The rules for changing a name now hold for the first one too. A refused name becomes "Reader",
-- because an error here would stop the sign-up without saying why. It can be changed on the account page.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  chosen text := trim(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)));
begin
  if length(chosen) not between 2 and 60 or name_is_taken(new.id, chosen) then chosen := 'Reader'; end if;
  insert into public.profiles (id, display_name) values (new.id, chosen);
  return new;
end $$;

-- --------------------------------------------------------- unpublished stories
-- Told signed-in readers about stories still waiting for a moderator. Only the worker asks for it.
revoke execute on function public.find_duplicates(text, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.find_duplicates(text, text, integer, boolean) to service_role;

-- -------------------------------------------------------------------- columns
-- "revision" lets a corrected column get a new picture, although it keeps its first date.
create or replace function public.column_json(c columns, p_full boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'source_url', c.source_url, 'published_at', c.published_at, 'revision', c.revision,
    'body', case when p_full then c.body end,
    'intro', left(trim(regexp_replace(regexp_replace(c.body, '(^|\n)## [^\n]*', ' ', 'g'), '\s+', ' ', 'g')), 260),
    'figure', jsonb_build_object('id', c.id, 'kind', c.kind, 'chart_spec', c.chart_spec, 'data', c.data, 'is_prediction', c.is_prediction),
    'writer', (select jsonb_build_object('handle', p.handle, 'name', p.display_name, 'bio', p.bio) from profiles p where p.id = c.author_id));
$$;

-- Every published column for search engines, not just the newest 50.
create function public.column_addresses()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'published_at', published_at)), '[]')
    from (select id, published_at from columns where status = 'published' order by published_at desc limit 5000) c;
$$;
grant execute on function public.column_addresses() to anon, authenticated, service_role;
