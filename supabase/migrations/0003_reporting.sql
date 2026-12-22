-- PieBook M3-M6: submissions, verification, duplicate checks, AI worker, headlines.
-- Stories can only be created and published through the functions in this file.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------- tightening
-- Direct inserts would let a reporter set status = 'published' and skip checks.
drop policy if exists "verified reporters insert" on stories;

alter table stories add constraint source_url_is_http check (source_url ~* '^https?://');
alter table stories add constraint title_length check (length(title) between 8 and 200);
alter table stories add constraint summary_length check (length(summary) between 20 and 2000);
alter table reporter_applications
  add constraint portfolio_is_http check (portfolio_url is null or portfolio_url ~* '^https?://');

-- Chart specs come from users. Reject keys that could load remote data, add links
-- or run expressions, and cap the size.
alter table figures add constraint safe_chart_spec check (
  chart_spec::text !~* '"(url|href|expr|signal|transform|params|data|datasets|usermeta|\$schema|config|projection|test|calculate|labelExpr)"\s*:'
  and length(chart_spec::text) < 20000
);
alter table figures add constraint data_is_small_array check (
  jsonb_typeof(data) = 'array' and jsonb_array_length(data) between 1 and 1000
  and length(data::text) < 200000
);

-- A rejected story must not block a corrected resubmission.
drop index stories_content_hash_idx;
create unique index stories_content_hash_idx on stories (content_hash) where status <> 'rejected';
create index stories_title_trgm_idx on stories using gin (title extensions.gin_trgm_ops);

alter table stories add column source_excerpt text;   -- evidence for reviewers, never shown to the public
alter table stories add column review_note text;
-- Column privileges: hide reviewer-only columns from the public API.
revoke select on stories from anon, authenticated;
grant select (id, author_id, source_id, source_url, title, summary, status, published_at, created_at, review_note)
  on stories to anon, authenticated;

-- -------------------------------------------------------------------- votes
-- Keep the score on the story so individual votes can stay private.
alter table stories add column score integer not null default 0;
grant select (score) on stories to anon, authenticated;
update stories s set score = coalesce((select sum(value) from votes v where v.story_id = s.id), 0);

create or replace function public.apply_vote_to_score()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update stories set score = score - old.value where id = old.story_id;
  end if;
  if tg_op in ('UPDATE', 'INSERT') then
    update stories set score = score + new.value where id = new.story_id;
  end if;
  return null;
end $$;
create trigger votes_update_score after insert or update or delete on votes
  for each row execute function public.apply_vote_to_score();

drop policy if exists "votes readable" on votes;
drop policy if exists "own votes" on votes;
create policy "own votes" on votes for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from stories s where s.id = story_id and s.status = 'published'));

-- ------------------------------------------------------------ admin reading
create policy "admins read all figures" on figures for select using (public.is_admin());
create policy "admins and authors read verifications" on verifications for select
  using (public.is_admin()
    or exists (select 1 from stories s where s.id = story_id and s.author_id = auth.uid()));

-- Status changes go through review_story(), which also records who decided.
drop policy if exists "admins moderate stories" on stories;

-- ---------------------------------------------------------- trusted sources
alter table sources add column host text;
update sources set host = lower(regexp_replace(homepage_url, '^https?://(www\.)?([^/:]+).*$', '\2', 'i'));
alter table sources alter column host set not null;
create unique index sources_host_idx on sources (host);

insert into sources (name, homepage_url, host, trusted) values
  ('The Guardian', 'https://www.theguardian.com', 'theguardian.com', true),
  ('BBC News', 'https://www.bbc.com', 'bbc.com', true),
  ('BBC News (UK)', 'https://www.bbc.co.uk', 'bbc.co.uk', true),
  ('Reuters', 'https://www.reuters.com', 'reuters.com', true),
  ('Associated Press', 'https://apnews.com', 'apnews.com', true),
  ('Al Jazeera', 'https://www.aljazeera.com', 'aljazeera.com', true),
  ('Deutsche Welle', 'https://www.dw.com', 'dw.com', true),
  ('The New York Times', 'https://www.nytimes.com', 'nytimes.com', true),
  ('NPR', 'https://www.npr.org', 'npr.org', true),
  ('France 24', 'https://www.france24.com', 'france24.com', true),
  ('The Daily Star', 'https://www.thedailystar.net', 'thedailystar.net', true),
  ('World Bank', 'https://data.worldbank.org', 'worldbank.org', true),
  ('IMF', 'https://www.imf.org', 'imf.org', true),
  ('United Nations', 'https://www.un.org', 'un.org', true),
  ('World Health Organization', 'https://www.who.int', 'who.int', true),
  ('OECD', 'https://www.oecd.org', 'oecd.org', true),
  ('Our World in Data', 'https://ourworldindata.org', 'ourworldindata.org', true)
on conflict do nothing;

create or replace function public.url_host(url text)
returns text language sql immutable as $$
  -- Drops scheme, any user:pass@ prefix, port, path and a leading www.
  select lower(regexp_replace(
    regexp_replace(split_part(split_part(split_part(regexp_replace(url, '^https?://', '', 'i'), '/', 1), '?', 1), '#', 1), '^.*@', ''),
    '(^www\.|:\d+$)', '', 'gi'));
$$;

-- The source row whose host equals, or is a parent domain of, the URL's host.
create or replace function public.match_source(url text)
returns bigint language sql stable security definer set search_path = public as $$
  select id from sources
   where url_host(url) = host or url_host(url) like '%.' || host
   order by length(host) desc limit 1;
$$;

-- --------------------------------------------------------- duplicate checks
create or replace function public.normalize_url(url text)
returns text language sql immutable as $$
  select url_host(url) || rtrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(regexp_replace(url, '#.*$', ''), '^https?://[^/?]+', '', 'i'),
        '([?&])(utm_[a-z]+|fbclid|gclid|at_medium|at_campaign|cmp|ref|smid)=[^&]*', '\1', 'gi'),
      '/?\?&*', '?'),
    '/?&');
$$;

create or replace function public.find_duplicates(p_url text, p_title text, p_days integer default 14)
returns table (id bigint, title text, similarity real)
language sql stable security definer set search_path = public, extensions as $$
  select s.id, s.title,
         case when s.content_hash = md5(normalize_url(p_url)) then 1::real
              else extensions.similarity(s.title, p_title) end as similarity
    from stories s
   where s.status in ('published', 'pending_review')
     and (s.content_hash = md5(normalize_url(p_url))
          or (s.created_at > now() - make_interval(days => p_days)
              and extensions.similarity(s.title, p_title) > 0.6))
   order by 3 desc limit 5;
$$;

-- --------------------------------------------------------------- submitting
-- Internal: every story, human or AI, is created here and starts unpublished.
create or replace function public.create_story(
  p_author uuid, p_url text, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_prediction boolean
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  dup record;
  new_id bigint;
begin
  -- Serialise so two reporters filing the same story at once can't both pass.
  perform pg_advisory_xact_lock(hashtext('piebook.create_story'));
  select * into dup from find_duplicates(p_url, p_title) limit 1;
  if found then
    raise exception 'Duplicate of story #%: %', dup.id, dup.title using errcode = 'unique_violation';
  end if;

  insert into stories (author_id, source_id, source_url, title, summary, source_excerpt, status, content_hash)
  values (p_author, match_source(p_url), p_url, trim(p_title), trim(p_summary),
          left(nullif(trim(p_excerpt), ''), 8000), 'pending_review', md5(normalize_url(p_url)))
  returning id into new_id;

  insert into figures (story_id, kind, chart_spec, data, is_prediction)
  values (new_id, p_kind, p_spec, p_data, p_prediction or p_kind = 'forecast');
  return new_id;
end $$;

create or replace function public.submit_story(
  p_url text, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_prediction boolean default false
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
  return create_story(auth.uid(), p_url, p_title, p_summary, p_excerpt, p_kind, p_spec, p_data, p_prediction);
end $$;

-- Bot account that owns AI-generated stories. It has no password, so nobody can sign in as it.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                        confirmation_token, recovery_token, email_change_token_new, email_change,
                        created_at, updated_at)
values ('00000000-0000-0000-0000-00000000a1a1', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'ai-bot@piebook.invalid', '{"display_name":"PieBook AI"}',
        '', '', '', '', now(), now())
on conflict (id) do nothing;
insert into profiles (id, display_name, role, reporter_verified)
values ('00000000-0000-0000-0000-00000000a1a1', 'PieBook AI', 'ai_reporter', true)
on conflict (id) do update set role = 'ai_reporter', reporter_verified = true;

create or replace function public.submit_ai_story(
  p_url text, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_prediction boolean default false
) returns bigint language sql security definer set search_path = public as $$
  select create_story('00000000-0000-0000-0000-00000000a1a1', p_url, p_title, p_summary, p_excerpt,
                      p_kind, p_spec, p_data, p_prediction);
$$;

-- -------------------------------------------------------------- publishing
-- Server only. Publishes when the check passed AND the source is trusted;
-- anything else waits for an admin.
create or replace function public.record_verification(
  p_story bigint, p_verifier text, p_passed boolean, p_reasons text
) returns story_status language plpgsql security definer set search_path = public as $$
declare
  result story_status;
begin
  insert into verifications (story_id, verifier, passed, reasons)
  values (p_story, p_verifier, p_passed, left(p_reasons, 4000));

  update stories s set status = 'published', published_at = now()
   where s.id = p_story and s.status = 'pending_review' and p_passed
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
         review_note = nullif(trim(p_note), '')
   where id = p_story;
  if not found then raise exception 'Story not found'; end if;
  insert into verifications (story_id, verifier, passed, reasons)
  values (p_story, 'admin:' || auth.uid(), p_publish, p_note);
end $$;

-- What the review queue shows, including the private source excerpt.
create or replace function public.review_queue()
returns table (id bigint, title text, summary text, source_url text, source_trusted boolean,
               source_excerpt text, author_name text, created_at timestamptz,
               kind figure_kind, chart_spec jsonb, data jsonb, is_prediction boolean,
               check_passed boolean, check_reasons text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'Only admins can review stories' using errcode = 'insufficient_privilege';
  end if;
  return query
    select s.id, s.title, s.summary, s.source_url, coalesce(src.trusted, false), s.source_excerpt,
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

-- ------------------------------------------------------ worker bookkeeping
create table pipeline_runs (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('stories', 'headlines')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  stats jsonb not null default '{}'
);
create index pipeline_runs_kind_idx on pipeline_runs (kind, started_at desc);

create table ai_usage (
  id bigint generated always as identity primary key,
  purpose text not null,
  model text not null,
  input_tokens integer not null,
  output_tokens integer not null,
  created_at timestamptz not null default now()
);
-- RLS on with no policies: only the server's service role can touch these.
alter table pipeline_runs enable row level security;
alter table ai_usage enable row level security;

create or replace function public.ai_tokens_this_month()
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(input_tokens + output_tokens), 0)::bigint from ai_usage where created_at >= date_trunc('month', now());
$$;

-- --------------------------------------------------------- top-news strip
create table headlines (
  id bigint generated always as identity primary key,
  outlet text not null,
  title text not null check (length(title) between 5 and 300),
  url text not null unique check (url ~* '^https?://'),
  topic text not null,
  published_at timestamptz not null,
  fetched_at timestamptz not null default now()
);
create index headlines_recent_idx on headlines (published_at desc);
alter table headlines enable row level security;
create policy "headlines readable" on headlines for select using (true);

-- -------------------------------------------------------------- privileges
-- Postgres lets PUBLIC run new functions by default; lock down server-only ones.
revoke execute on function
  public.create_story(uuid, text, text, text, text, figure_kind, jsonb, jsonb, boolean),
  public.submit_ai_story(text, text, text, text, figure_kind, jsonb, jsonb, boolean),
  public.record_verification(bigint, text, boolean, text),
  public.ai_tokens_this_month()
from public, anon, authenticated;
grant execute on function
  public.submit_ai_story(text, text, text, text, figure_kind, jsonb, jsonb, boolean),
  public.record_verification(bigint, text, boolean, text),
  public.ai_tokens_this_month()
to service_role;

revoke execute on function
  public.submit_story(text, text, text, text, figure_kind, jsonb, jsonb, boolean),
  public.review_story(bigint, boolean, text),
  public.review_queue(),
  public.find_duplicates(text, text, integer),
  public.review_reporter_application(bigint, boolean, text),
  public.set_user_role(uuid, user_role)
from public, anon;
grant execute on function
  public.submit_story(text, text, text, text, figure_kind, jsonb, jsonb, boolean),
  public.review_story(bigint, boolean, text),
  public.review_queue(),
  public.find_duplicates(text, text, integer),
  public.review_reporter_application(bigint, boolean, text),
  public.set_user_role(uuid, user_role)
to authenticated, service_role;
