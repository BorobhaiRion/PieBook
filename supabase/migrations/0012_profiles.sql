-- A public page for everyone who publishes: reporters, column writers and the AI. Readers can
-- follow each of them. Accounts that only read and vote never get a page.

-- ------------------------------------------------------------------ profiles
alter table profiles add column handle text unique
  check (handle ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(handle) between 2 and 48);
alter table profiles add column bio text not null default '' check (length(bio) <= 400);

-- A free page address made from a name.
create function public.free_handle(p_name text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  base text := trim(both '-' from left(regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'), 40));
  chosen text;
  n integer := 1;
begin
  if length(coalesce(base, '')) < 2 then base := 'writer'; end if;
  chosen := base;
  while exists (select 1 from profiles where handle = chosen) loop
    n := n + 1;
    chosen := base || '-' || n;
  end loop;
  return chosen;
end $$;

-- Column writers have pages already: keep their addresses, bios and followers.
update profiles p set handle = c.handle, bio = c.bio from columnists c where c.user_id = p.id;
do $$
declare
  person record;
begin
  for person in select id, display_name from profiles p
     where handle is null and (reporter_verified or role = 'ai_reporter' or exists (select 1 from stories s where s.author_id = p.id))
     order by role = 'ai_reporter' desc, created_at
  loop
    update profiles set handle = free_handle(person.display_name) where id = person.id;
  end loop;
end $$;
alter table follows drop constraint follows_writer_id_fkey;
alter table follows add constraint follows_writer_id_fkey foreign key (writer_id) references profiles(id) on delete cascade;
alter table columnists drop column handle, drop column bio;

-- Anyone approved as a reporter from now on gets an address at once.
create function public.give_handle()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.handle is null and (new.reporter_verified or new.role = 'ai_reporter') then
    new.handle := free_handle(new.display_name);
  end if;
  return new;
end $$;
create trigger profiles_give_handle before insert or update of role, reporter_verified on profiles
  for each row execute function public.give_handle();

-- Readers choose whom to trust by name, so a name can't copy another writer's or PieBook's own.
create function public.name_is_taken(p_user uuid, p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select regexp_replace(lower(p_name), '[^[:alnum:]]', '', 'g') like '%piebook%'
      or exists (select 1 from profiles where id <> p_user and handle is not null
                  and regexp_replace(lower(display_name), '\s+', ' ', 'g') = regexp_replace(lower(trim(p_name)), '\s+', ' ', 'g'));
$$;
create function public.check_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.display_name is distinct from old.display_name and auth.uid() is not null and not is_admin() then
    if length(trim(new.display_name)) not between 2 and 60 then raise exception 'Use 2 to 60 characters for your name.'; end if;
    if name_is_taken(new.id, new.display_name) then raise exception 'That name is taken. Choose another.'; end if;
  end if;
  return new;
end $$;
create trigger profiles_check_name before update of display_name on profiles
  for each row execute function public.check_name();

-- Whose page readers can open. Someone who has published keeps theirs, even if their role changes.
create function public.has_public_page(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = p_user and p.handle is not null
    and (p.role in ('reporter', 'ai_reporter')
      or exists (select 1 from columnists where user_id = p.id and active)
      or exists (select 1 from stories where author_id = p.id and status = 'published')
      or exists (select 1 from columns where author_id = p.id and status = 'published')));
$$;

-- ------------------------------------------------------------------ the AI
-- What the AI's page says about the software behind it. The page always says it is automated.
create table ai_page (
  only_row boolean primary key default true check (only_row),
  show_model boolean not null default true,
  show_provider boolean not null default true
);
insert into ai_page default values;

-- Filled in by the worker, so the page names what was really used.
create table ai_models (
  model text not null check (length(model) between 1 and 120),
  provider text not null default '' check (length(provider) <= 80),
  last_used timestamptz not null default now(),
  primary key (model, provider)
);
insert into ai_models (model, last_used)
select left(model, 120), max(created_at) from ai_usage where model <> '' and created_at > now() - interval '30 days' group by 1;

alter table ai_page enable row level security;
alter table ai_models enable row level security;
revoke all on ai_page, ai_models from anon, authenticated;
grant select, insert, update, delete on ai_page, ai_models to service_role;

-- Server only.
create function public.report_ai_model(p_model text, p_provider text)
returns void language sql security definer set search_path = public as $$
  delete from ai_models where model = p_model and provider = '' and p_provider <> '';
  insert into ai_models (model, provider) values (p_model, p_provider)
  on conflict (model, provider) do update set last_used = now();
$$;

update profiles set bio = 'An automated reporter. It reads official data and open news sources and turns them into figures.'
 where id = '00000000-0000-0000-0000-00000000a1a1' and bio = '';

-- The settings, for the admin's form.
create function public.ai_page_settings()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', p.display_name, 'handle', p.handle, 'bio', p.bio, 'show_model', a.show_model, 'show_provider', a.show_provider,
           'models', (select coalesce(jsonb_agg(jsonb_build_object('model', model, 'provider', provider) order by last_used desc), '[]') from ai_models where last_used > now() - interval '30 days'))
    from profiles p, ai_page a where p.id = '00000000-0000-0000-0000-00000000a1a1' and is_admin();
$$;

create function public.save_ai_page(p_name text, p_handle text, p_bio text, p_show_model boolean, p_show_provider boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only admins can change the AI''s page' using errcode = 'insufficient_privilege'; end if;
  if length(trim(p_name)) not between 2 and 60 then raise exception 'Use 2 to 60 characters for the name.'; end if;
  if exists (select 1 from profiles where handle = p_handle and id <> '00000000-0000-0000-0000-00000000a1a1') then
    raise exception 'That page address is taken. Choose another.';
  end if;
  -- The AI must not carry a real writer's name.
  if exists (select 1 from profiles where handle is not null and id <> '00000000-0000-0000-0000-00000000a1a1' and lower(display_name) = lower(trim(p_name))) then
    raise exception 'A writer already uses that name. Choose another.';
  end if;
  update profiles set display_name = trim(p_name), handle = p_handle, bio = trim(p_bio) where id = '00000000-0000-0000-0000-00000000a1a1';
  update ai_page set show_model = coalesce(p_show_model, true), show_provider = coalesce(p_show_provider, true);
end $$;

-- ----------------------------------------------------------- reading a page
create or replace function public.writer(p_handle text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('handle', p.handle, 'name', p.display_name, 'bio', p.bio,
           'followers', (select count(*) from follows where writer_id = p.id),
           'following', exists (select 1 from follows where writer_id = p.id and user_id = auth.uid()),
           'is_me', p.id is not distinct from auth.uid(),
           'is_ai', p.role = 'ai_reporter',
           'is_reporter', p.role <> 'ai_reporter' and (p.role = 'reporter' or n.stories > 0),
           'is_columnist', n.columns > 0 or exists (select 1 from columnists where user_id = p.id and active),
           'stories', n.stories, 'columns', n.columns,
           'show_model', p.role = 'ai_reporter' and a.show_model, 'show_provider', p.role = 'ai_reporter' and a.show_provider,
           -- Hidden parts are left out here, not just in the page's design.
           'models', case when p.id = '00000000-0000-0000-0000-00000000a1a1' and (a.show_model or a.show_provider) then
               (select coalesce(jsonb_agg(x.line order by x.last_used desc), '[]') from (
                  select jsonb_build_object('model', case when a.show_model then model end, 'provider', case when a.show_provider then nullif(provider, '') end) as line, max(last_used) as last_used
                    from ai_models where last_used > now() - interval '30 days' group by 1) x)
             else '[]'::jsonb end)
    from profiles p cross join ai_page a
    cross join lateral (select (select count(*) from stories where author_id = p.id and status = 'published') as stories,
                               (select count(*) from columns where author_id = p.id and status = 'published') as columns) n
   where p.handle = p_handle and has_public_page(p.id);
$$;

-- Everything someone has published, newest first, ended or not.
create function public.writer_stories(p_handle text, p_limit integer default 20, p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(story_json(page, is_live(page.id)) order by page.published_at desc, page.id desc), '[]')
    from (select s.* from stories s join profiles p on p.id = s.author_id
           where p.handle = p_handle and s.status = 'published' order by s.published_at desc, s.id desc
           limit greatest(least(p_limit, 50), 0) offset greatest(p_offset, 0)) page;
$$;
create index stories_author_idx on stories (author_id, published_at desc) where status = 'published';

create function public.followed_stories(p_limit integer default 20, p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(story_json(page, is_live(page.id)) order by page.published_at desc, page.id desc), '[]')
    from (select s.* from stories s join follows f on f.writer_id = s.author_id and f.user_id = auth.uid()
           where s.status = 'published' order by s.published_at desc, s.id desc
           limit greatest(least(p_limit, 50), 0) offset greatest(p_offset, 0)) page;
$$;

create function public.followed_writers()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('handle', p.handle, 'name', p.display_name, 'is_ai', p.role = 'ai_reporter') order by p.display_name), '[]')
    from follows f join profiles p on p.id = f.writer_id where f.user_id = auth.uid() and has_public_page(p.id);
$$;

create function public.writer_addresses()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(handle order by handle), '[]') from profiles where has_public_page(id);
$$;

create or replace function public.follow_writer(p_handle text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  target uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to follow writers' using errcode = 'insufficient_privilege'; end if;
  select id into target from profiles where handle = p_handle;
  if target is null or target = auth.uid() or (p_on and not has_public_page(target)) then raise exception 'You can''t follow this writer'; end if;
  if p_on then
    insert into follows (user_id, writer_id) values (auth.uid(), target) on conflict do nothing;
  else
    delete from follows where user_id = auth.uid() and writer_id = target;
  end if;
end $$;

-- ------------------------------------------------------- changing your page
-- Null for people who don't publish.
create function public.my_page()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', display_name, 'handle', handle, 'bio', bio, 'public', has_public_page(id))
    from profiles where id = auth.uid() and handle is not null;
$$;

create function public.save_my_page(p_name text, p_handle text, p_bio text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and handle is not null) then
    raise exception 'Only people who publish have a page' using errcode = 'insufficient_privilege';
  end if;
  if p_handle is null or p_handle !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_handle) not between 2 and 48 then
    raise exception 'The page address can use a to z, 0 to 9 and single hyphens, 2 to 48 characters.';
  end if;
  if exists (select 1 from profiles where handle = p_handle and id <> auth.uid()) or (not is_admin() and replace(p_handle, '-', '') like '%piebook%') then
    raise exception 'That page address is taken. Choose another.';
  end if;
  if length(p_bio) > 400 then raise exception 'Use at most 400 characters about yourself.'; end if;
  update profiles set display_name = trim(p_name), handle = p_handle, bio = trim(p_bio) where id = auth.uid();
end $$;

-- --------------------------------------------- existing functions, new home
create or replace function public.story_json(s stories, p_live boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'title', s.title, 'summary', s.summary, 'source_url', s.source_url, 'published_at', s.published_at,
    'score', s.score, 'topic', s.topic, 'checked_by', s.checked_by, 'prompt', s.prompt, 'live', p_live,
    'sources', (select jsonb_build_object('name', name) from sources where id = s.source_id),
    'story_sources', coalesce((select jsonb_agg(jsonb_build_object('url', x.url, 'label', x.label) order by x.id) from story_sources x where x.story_id = s.id), '[]'),
    'profiles', (select jsonb_build_object('display_name', display_name, 'role', role, 'handle', handle) from profiles where id = s.author_id),
    'figures', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'chart_spec', f.chart_spec, 'data', f.data, 'is_prediction', f.is_prediction) order by f.id)
                           from figures f where f.story_id = s.id), '[]'));
$$;

create or replace function public.column_json(c columns, p_full boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'source_url', c.source_url, 'published_at', c.published_at,
    'body', case when p_full then c.body end,
    'intro', left(trim(regexp_replace(regexp_replace(c.body, '(^|\n)## [^\n]*', ' ', 'g'), '\s+', ' ', 'g')), 260),
    'figure', jsonb_build_object('id', c.id, 'kind', c.kind, 'chart_spec', c.chart_spec, 'data', c.data, 'is_prediction', c.is_prediction),
    'writer', (select jsonb_build_object('handle', p.handle, 'name', p.display_name, 'bio', p.bio) from profiles p where p.id = c.author_id));
$$;

create or replace function public.published_columns(p_handle text default null, p_following boolean default false, p_limit integer default 20, p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(column_json(page, false) order by page.published_at desc, page.id desc), '[]')
    from (select c.* from columns c join profiles p on p.id = c.author_id
           where c.status = 'published' and (p_handle is null or p.handle = p_handle)
             and (not p_following or exists (select 1 from follows f where f.writer_id = c.author_id and f.user_id = auth.uid()))
           order by c.published_at desc, c.id desc
           limit greatest(least(p_limit, 50), 0) offset greatest(p_offset, 0)) page;
$$;

create or replace function public.my_columnist()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('handle', p.handle, 'bio', p.bio) from columnists c join profiles p on p.id = c.user_id where c.user_id = auth.uid() and c.active;
$$;

create or replace function public.set_columnist_bio(p_bio text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_columnist() then raise exception 'Only invited writers have a bio' using errcode = 'insufficient_privilege'; end if;
  update profiles set bio = trim(p_bio) where id = auth.uid();
end $$;

create or replace function public.set_columnist(p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only admins can invite writers' using errcode = 'insufficient_privilege'; end if;
  update columnists set active = p_on where user_id = p_user;
  if found or not p_on then return; end if;
  insert into columnists (user_id) values (p_user);
  update profiles set handle = free_handle(display_name) where id = p_user and handle is null;
end $$;

-- Visitor counts learn about the new pages.
create or replace function public.count_view(p_path text, p_source text)
returns void language plpgsql security definer set search_path = public as $$
declare
  place text := p_path;
  number bigint := substring(p_path from '^/(?:story|columns)/(\d{1,15})$')::bigint;
begin
  if p_source is null or p_source not in ('search', 'social', 'direct', 'other', 'inside') then return; end if;
  if p_path ~ '^/story/\d' then
    if not exists (select 1 from stories where id = number and status = 'published') then return; end if;
  elsif p_path ~ '^/columns/\d' then
    if not exists (select 1 from columns where id = number and status = 'published') then return; end if;
  elsif p_path like '/by/%' then
    if not exists (select 1 from profiles where handle = substring(p_path from 5) and has_public_page(id)) then return; end if;
  elsif p_path is null or p_path not in ('/', '/latest', '/archive', '/columns', '/following', '/forecasts', '/about', '/search',
      '/topic/world', '/topic/politics', '/topic/conflict', '/topic/economy', '/topic/climate',
      '/topic/health', '/topic/science', '/topic/society', '/topic/sport', '/topic/creative') then
    place := 'other';
  end if;
  insert into page_views (page, source) values (place, p_source)
  on conflict (day, page, source) do update set views = page_views.views + 1;
end $$;

-- --------------------------------------------------------------- privileges
revoke execute on function
  public.free_handle(text), public.give_handle(), public.name_is_taken(uuid, text), public.check_name(), public.has_public_page(uuid), public.report_ai_model(text, text)
from public, anon, authenticated;
grant execute on function public.report_ai_model(text, text) to service_role;

grant execute on function public.writer_stories(text, integer, integer), public.writer_addresses() to anon, authenticated, service_role;

revoke execute on function
  public.ai_page_settings(), public.save_ai_page(text, text, text, boolean, boolean), public.followed_stories(integer, integer),
  public.followed_writers(), public.my_page(), public.save_my_page(text, text, text)
from public, anon;
grant execute on function
  public.ai_page_settings(), public.save_ai_page(text, text, text, boolean, boolean), public.followed_stories(integer, integer),
  public.followed_writers(), public.my_page(), public.save_my_page(text, text, text)
to authenticated, service_role;
