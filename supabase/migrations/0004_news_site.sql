-- PieBook news site: topics, search, "how it was checked", and fairer duplicate checks.

-- ------------------------------------------------------------------- topics
alter table stories add column topic text not null default 'World' check (topic in (
  'World', 'Politics', 'War & conflict', 'Economy', 'Climate & disasters',
  'Health', 'Science & tech', 'Society', 'Sport'));
alter table stories add column is_forecast boolean not null default false;
update stories s set is_forecast = exists (select 1 from figures f where f.story_id = s.id and f.is_prediction);
create index stories_topic_idx on stories (topic, published_at desc) where status = 'published';
create index stories_score_idx on stories (score desc, published_at desc) where status = 'published';

-- Who approved it, shown to readers.
alter table stories add column checked_by text check (checked_by in ('official-data', 'ai', 'editor'));
grant select (topic, is_forecast, checked_by) on stories to anon, authenticated;

-- ------------------------------------------------------- links that mislead
-- Browsers read "https://evil.com\@un.org" as evil.com, but a pattern can read it as
-- un.org. Refuse backslashes, spaces and user names so there is only one reading.
alter table stories add constraint source_url_is_plain
  check (source_url !~ '[\\[:space:][:cntrl:]]' and source_url !~* '^https?://[^/?#]*@');

create or replace function public.url_host(url text)
returns text language sql immutable as $$
  select lower(regexp_replace(
    regexp_replace(substring(url from '(?i)^https?://([^/\\?#]*)'), '^.*@', ''),
    '(^www\.|:\d+$)', '', 'gi'));
$$;

-- --------------------------------------------------------- duplicate checks
-- The same link is a duplicate. A similar title only might be: "UK inflation rises
-- to 3.2%" and "US inflation rises to 3.2%" are different stories. So a similar
-- title stops automatic publishing and an admin decides.
drop function public.find_duplicates(text, text, integer);
create function public.find_duplicates(p_url text, p_title text, p_days integer default 14)
returns table (id bigint, title text, similarity real, same_link boolean)
language sql stable security definer set search_path = public, extensions as $$
  select s.id, s.title, extensions.similarity(s.title, p_title), s.content_hash = md5(normalize_url(p_url))
    from stories s
   where s.status in ('published', 'pending_review')
     and (s.content_hash = md5(normalize_url(p_url))
          or (s.created_at > now() - make_interval(days => p_days)
              and extensions.similarity(s.title, p_title) > 0.6))
   order by 4 desc, 3 desc limit 5;
$$;

drop function public.submit_story(text, text, text, text, figure_kind, jsonb, jsonb, boolean);
drop function public.submit_ai_story(text, text, text, text, figure_kind, jsonb, jsonb, boolean);
drop function public.create_story(uuid, text, text, text, text, figure_kind, jsonb, jsonb, boolean);

create function public.create_story(
  p_author uuid, p_url text, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_prediction boolean, p_topic text
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  dup record;
  new_id bigint;
  forecast boolean := p_prediction or p_kind = 'forecast';
begin
  -- Serialise so two reporters filing the same story at once can't both pass.
  perform pg_advisory_xact_lock(hashtext('piebook.create_story'));
  select * into dup from find_duplicates(p_url, p_title) where same_link limit 1;
  if found then
    raise exception 'This link was already used for story #%: %', dup.id, dup.title using errcode = 'unique_violation';
  end if;

  insert into stories (author_id, source_id, source_url, title, summary, source_excerpt, status, content_hash, topic, is_forecast)
  values (p_author, match_source(p_url), p_url, trim(p_title), trim(p_summary),
          left(nullif(trim(p_excerpt), ''), 8000), 'pending_review', md5(normalize_url(p_url)), p_topic, forecast)
  returning id into new_id;

  insert into figures (story_id, kind, chart_spec, data, is_prediction)
  values (new_id, p_kind, p_spec, p_data, forecast);
  return new_id;
end $$;

create function public.submit_story(
  p_url text, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_prediction boolean default false, p_topic text default 'World'
) returns bigint language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and reporter_verified
                 and role in ('reporter', 'ai_reporter', 'admin')) then
    raise exception 'Only verified reporters can submit stories' using errcode = 'insufficient_privilege';
  end if;
  if (select count(*) from stories where author_id = auth.uid()
        and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Daily limit reached: 30 stories';
  end if;
  return create_story(auth.uid(), p_url, p_title, p_summary, p_excerpt, p_kind, p_spec, p_data, p_prediction, p_topic);
end $$;

create function public.submit_ai_story(
  p_url text, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_prediction boolean default false, p_topic text default 'World'
) returns bigint language sql security definer set search_path = public as $$
  select create_story('00000000-0000-0000-0000-00000000a1a1', p_url, p_title, p_summary, p_excerpt,
                      p_kind, p_spec, p_data, p_prediction, p_topic);
$$;

-- -------------------------------------------------------------- publishing
-- Server only. Publishes when the check passed, the source is trusted and no recent
-- published story has a similar title. Official data repeats its wording by design,
-- so it skips the title comparison.
create or replace function public.record_verification(
  p_story bigint, p_verifier text, p_passed boolean, p_reasons text
) returns story_status language plpgsql security definer set search_path = public as $$
declare
  result story_status;
  official boolean := p_verifier = 'official-data';
  twin_id bigint;
  twin_title text;
begin
  perform pg_advisory_xact_lock(hashtext('piebook.create_story'));
  if not official then
    select o.id, o.title into twin_id, twin_title
      from stories s join stories o on o.id <> s.id and o.status = 'published'
       and o.created_at > now() - interval '14 days'
       and extensions.similarity(o.title, s.title) > 0.6
     where s.id = p_story
     order by extensions.similarity(o.title, s.title) desc limit 1;
  end if;

  insert into verifications (story_id, verifier, passed, reasons)
  values (p_story, p_verifier, p_passed, left(p_reasons, 3500)
    || case when twin_id is not null then format(' Similar to published story #%s: %s', twin_id, twin_title) else '' end);

  update stories s
     set status = 'published', published_at = now(),
         checked_by = case when official then 'official-data' else 'ai' end
   where s.id = p_story and s.status = 'pending_review' and p_passed and twin_id is null
     and exists (select 1 from sources where id = s.source_id and trusted);

  select status into result from stories where id = p_story;
  return result;
end $$;

create or replace function public.review_story(p_story bigint, p_publish boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'Only admins can review stories' using errcode = 'insufficient_privilege';
  end if;
  update stories
     set status = case when p_publish then 'published'::story_status else 'rejected'::story_status end,
         published_at = case when p_publish then coalesce(published_at, now()) else published_at end,
         checked_by = case when p_publish then 'editor' else checked_by end,
         review_note = nullif(trim(p_note), '')
   where id = p_story;
  if not found then raise exception 'Story not found'; end if;
  insert into verifications (story_id, verifier, passed, reasons)
  values (p_story, 'admin:' || auth.uid(), p_publish, p_note);
end $$;

drop function public.review_queue();
create function public.review_queue()
returns table (id bigint, title text, summary text, topic text, source_url text, source_trusted boolean,
               source_excerpt text, author_name text, created_at timestamptz,
               kind figure_kind, chart_spec jsonb, data jsonb, is_prediction boolean,
               check_passed boolean, check_reasons text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'Only admins can review stories' using errcode = 'insufficient_privilege';
  end if;
  return query
    select s.id, s.title, s.summary, s.topic, s.source_url, coalesce(src.trusted, false), s.source_excerpt,
           p.display_name, s.created_at, f.kind, f.chart_spec, f.data, f.is_prediction, v.passed, v.reasons
      from stories s
      join profiles p on p.id = s.author_id
      left join sources src on src.id = s.source_id
      left join lateral (select * from figures where story_id = s.id order by figures.id limit 1) f on true
      left join lateral (select * from verifications where story_id = s.id
                         order by verifications.id desc limit 1) v on true
     where s.status = 'pending_review'
     order by s.created_at
     limit 50;
end $$;

-- ------------------------------------------------------------------- search
create index stories_search_idx on stories using gin (to_tsvector('english', title || ' ' || summary));
create function public.search_stories(p_query text, p_limit integer default 20, p_offset integer default 0)
returns table (id bigint) language sql stable set search_path = public as $$
  select s.id
    from stories s, websearch_to_tsquery('english', left(p_query, 200)) q
   where s.status = 'published' and to_tsvector('english', s.title || ' ' || s.summary) @@ q
   order by ts_rank(to_tsvector('english', s.title || ' ' || s.summary), q) desc, s.published_at desc
   limit least(p_limit, 50) offset greatest(p_offset, 0);
$$;

-- -------------------------------------------------------------- privileges
revoke execute on function
  public.create_story(uuid, text, text, text, text, figure_kind, jsonb, jsonb, boolean, text),
  public.submit_ai_story(text, text, text, text, figure_kind, jsonb, jsonb, boolean, text)
from public, anon, authenticated;
grant execute on function
  public.submit_ai_story(text, text, text, text, figure_kind, jsonb, jsonb, boolean, text) to service_role;
revoke execute on function
  public.submit_story(text, text, text, text, figure_kind, jsonb, jsonb, boolean, text),
  public.review_queue(),
  public.find_duplicates(text, text, integer)
from public, anon;
grant execute on function
  public.submit_story(text, text, text, text, figure_kind, jsonb, jsonb, boolean, text),
  public.review_queue(),
  public.find_duplicates(text, text, integer)
to authenticated, service_role;
