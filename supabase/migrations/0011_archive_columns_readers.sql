-- Three things: an archive of ended stories, columns by invited writers, and private visitor counts.
-- The rules of 0009 stay: only live stories are in the lists, and only they can be voted on.
-- Everything here is reached through functions, so no table is opened to the public.

-- ================================================================== archive
-- What readers may see of a story, in the shape the website reads.
create function public.story_json(s stories, p_live boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'title', s.title, 'summary', s.summary, 'source_url', s.source_url, 'published_at', s.published_at,
    'score', s.score, 'topic', s.topic, 'checked_by', s.checked_by, 'prompt', s.prompt, 'live', p_live,
    'sources', (select jsonb_build_object('name', name) from sources where id = s.source_id),
    'story_sources', coalesce((select jsonb_agg(jsonb_build_object('url', x.url, 'label', x.label) order by x.id) from story_sources x where x.story_id = s.id), '[]'),
    'profiles', (select jsonb_build_object('display_name', display_name, 'role', role) from profiles where id = s.author_id),
    'figures', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'chart_spec', f.chart_spec, 'data', f.data, 'is_prediction', f.is_prediction) order by f.id)
                           from figures f where f.story_id = s.id), '[]'));
$$;

-- One approved story, live or ended. A story that was taken down is not "published", so it stays hidden.
create function public.published_story(p_story bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select story_json(s, is_live(s.id)) from stories s where s.id = p_story and s.status = 'published';
$$;

-- Ended stories, newest first.
create function public.archived_stories(p_topic text default null, p_limit integer default 20, p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(story_json(page, false) order by page.published_at desc, page.id desc), '[]')
    from (select * from stories s
           where s.status = 'published' and s.published_at <= now() - interval '24 hours'
             and s.id <> all ((select top_story_ids())::bigint[]) and (p_topic is null or s.topic = p_topic)
           order by s.published_at desc, s.id desc
           limit greatest(least(p_limit, 50), 0) offset greatest(p_offset, 0)) page;
$$;

-- Addresses for search engines. Small on purpose: no figures.
create function public.story_addresses()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'published_at', published_at)), '[]')
    from (select id, published_at from stories where status = 'published' order by published_at desc limit 5000) s;
$$;

-- Search over live and ended stories.
create function public.search_all_stories(p_query text, p_limit integer default 20, p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(story_json(hit.s, is_live((hit.s).id)) order by hit.place), '[]')
    from (select s, row_number() over (order by ts_rank(to_tsvector('english', s.title || ' ' || s.summary), q) desc, s.published_at desc) as place
            from stories s, websearch_to_tsquery('english', left(p_query, 200)) q
           where s.status = 'published' and to_tsvector('english', s.title || ' ' || s.summary) @@ q
           order by place limit greatest(least(p_limit, 50), 0) offset greatest(p_offset, 0)) hit;
$$;

-- ================================================================== columns
-- Writers an admin has invited. Being one is separate from the account's role.
create table columnists (
  user_id uuid primary key references profiles(id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  bio text not null default '' check (length(bio) <= 400),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- A column always has a figure and a source, with the same limits as a story's.
create table columns (
  id bigint generated always as identity primary key,
  author_id uuid not null references columnists(user_id) on delete cascade,
  title text not null check (length(title) between 8 and 200),
  body text not null check (length(body) between 300 and 12000),
  source_url text not null check (source_url ~* '^https?://' and source_url !~ '[\\[:space:][:cntrl:]]' and source_url !~* '^https?://[^/?#]*@'),
  kind figure_kind not null,
  chart_spec jsonb not null check (
    chart_spec::text !~* '"(url|href|expr|signal|transform|params|data|datasets|usermeta|\$schema|config|projection|test|calculate|labelExpr)"\s*:'
    and length(chart_spec::text) < 20000),
  data jsonb not null check (jsonb_typeof(data) = 'array' and jsonb_array_length(data) between 1 and 1000 and length(data::text) < 200000),
  is_prediction boolean not null default false,
  status story_status not null default 'pending_review',
  revision integer not null default 1,
  feedback text,
  check_note text,
  reviewed_by uuid references profiles(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create index columns_feed_idx on columns (published_at desc) where status = 'published';
create index columns_author_idx on columns (author_id, created_at desc);

create table follows (
  user_id uuid not null references profiles(id) on delete cascade,
  writer_id uuid not null references columnists(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, writer_id)
);
create index follows_writer_idx on follows (writer_id);

-- RLS on with no policies and no grants: reached only through the functions below.
alter table columnists enable row level security;
alter table columns enable row level security;
alter table follows enable row level security;
revoke all on columnists, columns, follows from anon, authenticated;
grant select, insert, update, delete on columnists, columns, follows to service_role;

create function public.is_columnist()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from columnists where user_id = auth.uid() and active);
$$;

create function public.column_json(c columns, p_full boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'source_url', c.source_url, 'published_at', c.published_at,
    'body', case when p_full then c.body end,
    -- The opening words, without subheadings, for lists and link previews.
    'intro', left(trim(regexp_replace(regexp_replace(c.body, '(^|\n)## [^\n]*', ' ', 'g'), '\s+', ' ', 'g')), 260),
    'figure', jsonb_build_object('id', c.id, 'kind', c.kind, 'chart_spec', c.chart_spec, 'data', c.data, 'is_prediction', c.is_prediction),
    'writer', (select jsonb_build_object('handle', w.handle, 'name', p.display_name, 'bio', w.bio)
                 from columnists w join profiles p on p.id = w.user_id where w.user_id = c.author_id));
$$;

create function public.published_column(p_column bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select column_json(c, true) from columns c where c.id = p_column and c.status = 'published';
$$;

-- Newest first. p_following: only writers the signed-in reader follows.
create function public.published_columns(p_handle text default null, p_following boolean default false, p_limit integer default 20, p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(column_json(page, false) order by page.published_at desc, page.id desc), '[]')
    from (select c.* from columns c join columnists w on w.user_id = c.author_id
           where c.status = 'published' and (p_handle is null or w.handle = p_handle)
             and (not p_following or exists (select 1 from follows f where f.writer_id = c.author_id and f.user_id = auth.uid()))
           order by c.published_at desc, c.id desc
           limit greatest(least(p_limit, 50), 0) offset greatest(p_offset, 0)) page;
$$;

create function public.writer(p_handle text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('handle', w.handle, 'name', p.display_name, 'bio', w.bio,
           'followers', (select count(*) from follows where writer_id = w.user_id),
           'following', exists (select 1 from follows where writer_id = w.user_id and user_id = auth.uid()),
           'is_me', w.user_id is not distinct from auth.uid())
    from columnists w join profiles p on p.id = w.user_id
   where w.handle = p_handle and (w.active or exists (select 1 from columns c where c.author_id = w.user_id and c.status = 'published'));
$$;

create function public.follow_writer(p_handle text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  target uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to follow writers' using errcode = 'insufficient_privilege'; end if;
  select user_id into target from columnists where handle = p_handle;
  if target is null or target = auth.uid() then raise exception 'You can''t follow this writer'; end if;
  if p_on then
    insert into follows (user_id, writer_id) values (auth.uid(), target) on conflict do nothing;
  else
    delete from follows where user_id = auth.uid() and writer_id = target;
  end if;
end $$;

-- ---------------------------------------------------------- the writer's side
create function public.my_columnist()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('handle', handle, 'bio', bio) from columnists where user_id = auth.uid() and active;
$$;

create function public.set_columnist_bio(p_bio text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_columnist() then raise exception 'Only invited writers have a bio' using errcode = 'insufficient_privilege'; end if;
  update columnists set bio = trim(p_bio) where user_id = auth.uid();
end $$;

-- A new column, or with p_column a corrected one that a moderator sent back.
create function public.submit_column(
  p_title text, p_body text, p_url text, p_kind figure_kind, p_spec jsonb, p_data jsonb,
  p_prediction boolean default false, p_column bigint default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  result bigint;
  free_on timestamptz;
begin
  if not is_columnist() then
    raise exception 'Only invited writers can submit columns' using errcode = 'insufficient_privilege';
  end if;
  -- One at a time for each writer, so two quick clicks can't pass the weekly limit.
  perform pg_advisory_xact_lock(hashtext('piebook.column.' || auth.uid()));
  if p_column is not null then
    update columns
       set title = trim(p_title), body = trim(p_body), source_url = p_url, kind = p_kind, chart_spec = p_spec, data = p_data,
           is_prediction = p_prediction or p_kind = 'forecast', status = 'pending_review', revision = revision + 1, check_note = null
     where id = p_column and author_id = auth.uid() and status = 'changes_requested'
    returning id into result;
    if result is null then
      raise exception 'This column is not waiting for your changes' using errcode = 'insufficient_privilege';
    end if;
    return result;
  end if;

  select max(created_at) + interval '7 days' into free_on from columns
   where author_id = auth.uid() and status <> 'rejected' and created_at > now() - interval '7 days';
  if free_on is not null then
    raise exception 'You can submit one column a week. Your next is possible from %.', to_char(free_on at time zone 'UTC', 'FMDD FMMonth YYYY, HH24:MI "UTC"');
  end if;
  if (select count(*) from columns where author_id = auth.uid() and created_at > now() - interval '7 days') >= 3 then
    raise exception 'You have reached this week''s limit. Try again in a few days.';
  end if;
  insert into columns (author_id, title, body, source_url, kind, chart_spec, data, is_prediction)
  values (auth.uid(), trim(p_title), trim(p_body), p_url, p_kind, p_spec, p_data, p_prediction or p_kind = 'forecast')
  returning id into result;
  return result;
end $$;

create function public.my_columns()
returns table (id bigint, title text, status story_status, feedback text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.title, c.status, c.feedback, c.created_at from columns c where c.author_id = auth.uid()
   order by c.status = 'changes_requested' desc, c.created_at desc limit 50;
$$;

-- One sent-back column, complete, for the edit form. Null if it isn't this writer's to fix.
create function public.my_column(p_column bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('title', title, 'body', body, 'url', source_url, 'feedback', feedback,
           'kind', kind, 'chart_spec', chart_spec, 'data', data)
    from columns where id = p_column and author_id = auth.uid() and status = 'changes_requested';
$$;

-- ------------------------------------------------------- the moderators' side
create function public.column_queue(p_status story_status default 'pending_review')
returns table (id bigint, title text, body text, source_url text, source_trusted boolean, author_name text, is_own boolean,
               created_at timestamptz, revision integer, feedback text, check_note text,
               kind figure_kind, chart_spec jsonb, data jsonb, is_prediction boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then
    raise exception 'Only moderators can review columns' using errcode = 'insufficient_privilege';
  end if;
  if p_status not in ('pending_review', 'changes_requested') then raise exception 'Nothing to list for that status'; end if;
  return query
    select c.id, c.title, c.body, c.source_url, coalesce((select trusted from sources s where s.id = match_source(c.source_url)), false),
           p.display_name, c.author_id = auth.uid(), c.created_at, c.revision, c.feedback, c.check_note,
           c.kind, c.chart_spec, c.data, c.is_prediction
      from columns c join profiles p on p.id = c.author_id
     where c.status = p_status order by c.created_at limit 50;
end $$;

create function public.review_column(p_column bigint, p_decision text, p_feedback text default null, p_revision integer default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  c columns%rowtype;
  note text := nullif(trim(p_feedback), '');
begin
  if not is_staff() then
    raise exception 'Only moderators can review columns' using errcode = 'insufficient_privilege';
  end if;
  if p_decision is null or p_decision not in ('publish', 'changes', 'reject') then raise exception 'Unknown decision'; end if;
  select * into c from columns where id = p_column for update;
  if not found then raise exception 'Column not found'; end if;
  if c.author_id = auth.uid() and not is_admin() then
    raise exception 'Another moderator has to review your own column' using errcode = 'insufficient_privilege';
  end if;
  if p_revision is not null and p_revision <> c.revision then
    raise exception 'The writer has changed this column since you opened it. Reload to see the new version.';
  end if;
  if c.status in ('rejected', 'draft') or (c.status = 'published' and p_decision = 'publish')
     or (c.status = 'changes_requested' and p_decision = 'changes') then
    raise exception 'Someone has already decided on this column. Reload to see it.';
  end if;
  if p_decision <> 'publish' and coalesce(length(note), 0) < 10 then
    raise exception 'Write at least 10 characters of feedback for the writer.';
  end if;
  update columns
     set status = case p_decision when 'publish' then 'published' when 'changes' then 'changes_requested' else 'rejected' end::story_status,
         -- A column that comes back after a fix keeps its first date.
         published_at = case when p_decision = 'publish' then coalesce(published_at, now()) else published_at end,
         feedback = left(note, 4000), reviewed_by = auth.uid()
   where id = c.id;
end $$;

-- Server only: what the number check found, to help the moderator.
create function public.record_column_check(p_column bigint, p_note text)
returns void language sql security definer set search_path = public as $$
  update columns set check_note = left(p_note, 1000) where id = p_column and status = 'pending_review';
$$;

-- Admins invite writers. Stopping someone keeps the columns they have published.
create function public.set_columnist(p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  base text;
  chosen text;
  n integer := 1;
begin
  if not is_admin() then raise exception 'Only admins can invite writers' using errcode = 'insufficient_privilege'; end if;
  update columnists set active = p_on where user_id = p_user;
  if found or not p_on then return; end if;
  select trim(both '-' from left(regexp_replace(lower(display_name), '[^a-z0-9]+', '-', 'g'), 40)) into base from profiles where id = p_user;
  if not found then raise exception 'Account not found'; end if;
  base := coalesce(nullif(base, ''), 'writer');
  chosen := base;
  while exists (select 1 from columnists where handle = chosen) loop
    n := n + 1;
    chosen := base || '-' || n;
  end loop;
  insert into columnists (user_id, handle) values (p_user, chosen);
end $$;

create function public.active_columnists()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(user_id), '[]') from columnists where active and is_staff();
$$;

-- ================================================================== readers
-- Daily totals only. No addresses, cookies or anything about a person, so there is nobody to identify.
create table page_views (
  day date not null default current_date,
  page text not null,
  -- Where the visit came from. "inside": a reader moving around the site.
  source text not null check (source in ('search', 'social', 'direct', 'other', 'inside')),
  views integer not null default 1,
  primary key (day, page, source)
);
alter table page_views enable row level security;
revoke all on page_views from anon, authenticated;
grant select, insert, update, delete on page_views to service_role;

-- Anyone may call this, so it only accepts pages that exist. That keeps the table small.
create function public.count_view(p_path text, p_source text)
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
  elsif p_path is null or p_path not in ('/', '/latest', '/archive', '/columns', '/forecasts', '/about', '/search',
      '/topic/world', '/topic/politics', '/topic/conflict', '/topic/economy', '/topic/climate',
      '/topic/health', '/topic/science', '/topic/society', '/topic/sport', '/topic/creative') then
    place := 'other';
  end if;
  insert into page_views (page, source) values (place, p_source)
  on conflict (day, page, source) do update set views = page_views.views + 1;
end $$;

create function public.reader_stats(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  since date := current_date - (greatest(least(p_days, 365), 1) - 1);
begin
  if not is_admin() then raise exception 'Only admins can see visitor counts' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object(
    'days', (select jsonb_agg(jsonb_build_object('day', d::date,
                'views', coalesce((select sum(views) from page_views where day = d::date), 0),
                'visits', coalesce((select sum(views) from page_views where day = d::date and source <> 'inside'), 0)) order by d)
               from generate_series(since, current_date, interval '1 day') d),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('source', source, 'visits', n) order by n desc), '[]')
                  from (select source, sum(views) as n from page_views where day >= since and source <> 'inside' group by source) x),
    'pages', (select coalesce(jsonb_agg(jsonb_build_object('page', page, 'views', n, 'title',
                  case when page like '/story/%' then (select title from stories where id = substring(page from 8)::bigint)
                       when page like '/columns/%' then (select title from columns where id = substring(page from 10)::bigint) end) order by n desc, page), '[]')
                from (select page, sum(views) as n from page_views where day >= since group by page order by n desc, page limit 20) x));
end $$;

-- =============================================================== privileges
revoke execute on function
  public.story_json(stories, boolean), public.column_json(columns, boolean), public.record_column_check(bigint, text)
from public, anon, authenticated;
grant execute on function public.record_column_check(bigint, text) to service_role;

grant execute on function
  public.published_story(bigint), public.archived_stories(text, integer, integer), public.story_addresses(), public.search_all_stories(text, integer, integer),
  public.published_column(bigint), public.published_columns(text, boolean, integer, integer), public.writer(text), public.count_view(text, text)
to anon, authenticated, service_role;

revoke execute on function
  public.is_columnist(), public.follow_writer(text, boolean), public.my_columnist(), public.set_columnist_bio(text),
  public.submit_column(text, text, text, figure_kind, jsonb, jsonb, boolean, bigint), public.my_columns(), public.my_column(bigint),
  public.column_queue(story_status), public.review_column(bigint, text, text, integer), public.set_columnist(uuid, boolean),
  public.active_columnists(), public.reader_stats(integer)
from public, anon;
grant execute on function
  public.is_columnist(), public.follow_writer(text, boolean), public.my_columnist(), public.set_columnist_bio(text),
  public.submit_column(text, text, text, figure_kind, jsonb, jsonb, boolean, bigint), public.my_columns(), public.my_column(bigint),
  public.column_queue(story_status), public.review_column(bigint, text, text, integer), public.set_columnist(uuid, boolean),
  public.active_columnists(), public.reader_stats(integer)
to authenticated, service_role;
