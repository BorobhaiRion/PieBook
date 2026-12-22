-- Creative stories: a moderator or admin asks a question, the AI researches it on the web and
-- makes a figure, and it waits for approval like any other story.

-- ------------------------------------------------------------------ stories
alter table stories add column prompt text;
alter table stories add column requested_by uuid references profiles(id) on delete set null;
alter table stories drop constraint stories_topic_check;
alter table stories add constraint stories_topic_check check (topic in (
  'World', 'Politics', 'War & conflict', 'Economy', 'Climate & disasters',
  'Health', 'Science & tech', 'Society', 'Sport', 'Creative'));
-- "Creative" belongs to prompts, so nobody can file an ordinary story there.
alter table stories add constraint creative_has_a_prompt check ((topic = 'Creative') = (prompt is not null));
grant select (prompt) on stories to anon, authenticated;

-- A creative figure mixes several pages, so each number keeps its own source.
create table story_sources (
  id bigint generated always as identity primary key,
  story_id bigint not null references stories(id) on delete cascade,
  url text not null check (url ~* '^https?://' and url !~ '[\\[:space:][:cntrl:]]' and url !~* '^https?://[^/?#]*@'),
  label text not null check (length(label) between 1 and 120),
  quote text not null check (length(quote) <= 600)
);
create index story_sources_story_idx on story_sources (story_id);
alter table story_sources enable row level security;
create policy "sources of visible stories" on story_sources for select
  using (exists (select 1 from stories s where s.id = story_id));
revoke all on story_sources from anon, authenticated;
grant select (id, story_id, url, label) on story_sources to anon, authenticated;
grant select, insert, update, delete on story_sources to service_role;

-- ------------------------------------------------------------------ prompts
create table creative_prompts (
  id bigint generated always as identity primary key,
  prompt text not null check (length(prompt) between 15 and 500),
  run_on date not null,
  requested_by uuid references profiles(id) on delete set null,
  status text not null default 'waiting' check (status in ('waiting', 'done', 'failed', 'cancelled')),
  attempts integer not null default 0,
  last_attempt timestamptz,
  error text,
  story_id bigint references stories(id) on delete set null,
  created_at timestamptz not null default now()
);
create index creative_prompts_day_idx on creative_prompts (run_on);
-- RLS on with no policies: reached only through the functions below.
alter table creative_prompts enable row level security;
revoke all on creative_prompts from anon, authenticated;
grant select, insert, update, delete on creative_prompts to service_role;

-- THE LIMIT. At most this many creative stories in any run of this many days, one a day.
create function public.creative_limit()
returns table (stories integer, days integer) language sql immutable as $$ select 2, 5 $$;

-- Is this day free? Checks every run of days that includes it. Failed and cancelled prompts don't count.
create function public.creative_day_free(p_day date, p_except bigint default null)
returns boolean language sql stable security definer set search_path = public as $$
  with taken as (select run_on from creative_prompts
                  where status in ('waiting', 'done') and id is distinct from p_except)
  select not exists (select 1 from taken where run_on = p_day)
     and not exists (
       select 1 from creative_limit() l, generate_series(0, l.days - 1) back
        where (select count(*) from taken
                where run_on between p_day - back and p_day - back + l.days - 1) >= l.stories);
$$;

-- The coming days, for the calendar on the prompts page.
create function public.creative_calendar(p_days integer default 21)
returns table (day date, free boolean) language sql stable security definer set search_path = public as $$
  select d::date, creative_day_free(d::date)
    from generate_series(current_date, current_date + least(p_days, 90) - 1, interval '1 day') d
   where is_staff() order by d;
$$;

create function public.next_creative_day(p_except bigint default null)
returns date language sql stable security definer set search_path = public as $$
  select d::date from generate_series(current_date, current_date + 90, interval '1 day') d
   where creative_day_free(d::date, p_except) order by d limit 1;
$$;

create function public.check_creative_day(p_day date, p_except bigint default null)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_day is null or p_day < current_date or p_day > current_date + 90 then
    raise exception 'Choose a day from today up to 90 days ahead.';
  end if;
  if not creative_day_free(p_day, p_except) then
    raise exception 'That day is full. The next free day is %.', to_char(next_creative_day(p_except), 'FMDD FMMonth YYYY');
  end if;
end $$;

create function public.request_creative(p_prompt text, p_day date default null)
returns date language plpgsql security definer set search_path = public as $$
declare
  chosen date;
begin
  if not is_staff() then
    raise exception 'Only moderators can send creative prompts' using errcode = 'insufficient_privilege';
  end if;
  -- One at a time, so two people can't take the same day.
  perform pg_advisory_xact_lock(hashtext('piebook.creative'));
  chosen := coalesce(p_day, next_creative_day());
  perform check_creative_day(chosen);
  insert into creative_prompts (prompt, run_on, requested_by) values (trim(p_prompt), chosen, auth.uid());
  return chosen;
end $$;

-- Change a prompt that hasn't started. Admins may take a day another prompt has: the two swap.
create function public.update_creative(p_id bigint, p_prompt text, p_day date)
returns void language plpgsql security definer set search_path = public as $$
declare
  mine creative_prompts%rowtype;
  other bigint;
begin
  perform pg_advisory_xact_lock(hashtext('piebook.creative'));
  select * into mine from creative_prompts where id = p_id;
  if not is_staff() or not found or not (is_admin() or mine.requested_by = auth.uid()) then
    raise exception 'You can only change your own prompts' using errcode = 'insufficient_privilege';
  end if;
  if mine.status <> 'waiting' or mine.attempts > 0 then
    raise exception 'The AI has already started on this prompt.';
  end if;
  if p_day is distinct from mine.run_on then
    select id into other from creative_prompts
     where run_on = p_day and status = 'waiting' and attempts = 0 and id <> p_id and p_day >= current_date;
    if other is not null and is_admin() and mine.run_on >= current_date then
      update creative_prompts set run_on = mine.run_on where id = other;
    else
      perform check_creative_day(p_day, p_id);
    end if;
  end if;
  update creative_prompts set prompt = trim(p_prompt), run_on = p_day where id = p_id;
end $$;

create function public.cancel_creative(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('piebook.creative'));
  update creative_prompts set status = 'cancelled'
   where id = p_id and status = 'waiting' and is_staff() and (is_admin() or requested_by = auth.uid());
  if not found then
    raise exception 'This prompt can''t be cancelled any more.';
  end if;
end $$;

create function public.creative_prompt_list()
returns table (id bigint, prompt text, run_on date, asked_by text, is_own boolean, status text, attempts integer,
               error text, story_id bigint, story_title text, story_status story_status)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then
    raise exception 'Only moderators can see creative prompts' using errcode = 'insufficient_privilege';
  end if;
  return query
    select c.id, c.prompt, c.run_on, p.display_name, c.requested_by = auth.uid(), c.status, c.attempts,
           c.error, c.story_id, s.title, s.status
      from creative_prompts c left join profiles p on p.id = c.requested_by left join stories s on s.id = c.story_id
     where c.status <> 'cancelled'
     order by c.status = 'waiting' desc, case when c.status = 'waiting' then c.run_on end, c.run_on desc limit 60;
end $$;

-- ------------------------------------------------------------- the AI's side
-- Server only. The prompt to work on now, if any. A failed one is tried once more the next day.
create function public.next_creative_prompt()
returns table (id bigint, prompt text) language sql stable security definer set search_path = public as $$
  select c.id, c.prompt from creative_prompts c
   where c.status = 'waiting' and c.run_on <= current_date
     and (c.last_attempt is null or c.last_attempt::date < current_date)
   order by c.run_on limit 1;
$$;

create function public.creative_failed(p_id bigint, p_reason text)
returns text language sql security definer set search_path = public as $$
  update creative_prompts
     set attempts = attempts + 1, last_attempt = now(), error = left(p_reason, 1000),
         status = case when attempts + 1 >= 2 then 'failed' else 'waiting' end
   where id = p_id and status = 'waiting' returning status;
$$;

create function public.submit_creative(
  p_prompt bigint, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_sources jsonb
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  asked creative_prompts%rowtype;
  new_id bigint;
begin
  select * into asked from creative_prompts where id = p_prompt and status = 'waiting' for update;
  if not found then raise exception 'This prompt is not waiting'; end if;

  insert into stories (author_id, source_id, source_url, title, summary, source_excerpt, status, content_hash, topic, prompt, requested_by)
  values ('00000000-0000-0000-0000-00000000a1a1', match_source(p_sources -> 0 ->> 'url'), p_sources -> 0 ->> 'url',
          trim(p_title), trim(p_summary), left(p_excerpt, 12000), 'pending_review', 'creative:' || p_prompt, 'Creative', asked.prompt, asked.requested_by)
  returning id into new_id;
  insert into figures (story_id, kind, chart_spec, data) values (new_id, p_kind, p_spec, p_data);
  insert into story_sources (story_id, url, label, quote)
  select new_id, x ->> 'url', left(x ->> 'label', 120), left(x ->> 'quote', 600) from jsonb_array_elements(p_sources) x;

  update creative_prompts set status = 'done', story_id = new_id, error = null, attempts = attempts + 1, last_attempt = now() where id = p_prompt;
  return new_id;
end $$;

-- Creative research has its own daily limit above, so it must not use up the news budget.
create or replace function public.ai_tokens_this_month()
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(input_tokens + output_tokens), 0)::bigint from ai_usage
   where created_at >= date_trunc('month', now()) and purpose not like 'creative%';
$$;

alter table pipeline_runs drop constraint pipeline_runs_kind_check;
alter table pipeline_runs add constraint pipeline_runs_kind_check check (kind in ('stories', 'headlines', 'revisions', 'creative'));

-- ------------------------------------- existing functions that learn about prompts
-- Moderators can't approve a story made from their own prompt. Admins can.
create or replace function public.review_story(
  p_story bigint, p_decision text, p_feedback text default null, p_revision integer default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  s stories%rowtype;
  note text := nullif(trim(p_feedback), '');
begin
  if not is_staff() then
    raise exception 'Only moderators can review stories' using errcode = 'insufficient_privilege';
  end if;
  if p_decision is null or p_decision not in ('publish', 'changes', 'reject') then
    raise exception 'Unknown decision';
  end if;

  select * into s from stories where id = p_story for update;
  if not found then raise exception 'Story not found'; end if;
  if auth.uid() in (s.author_id, s.requested_by) and not is_admin() then
    raise exception 'Another moderator has to review your own story or prompt' using errcode = 'insufficient_privilege';
  end if;
  if p_revision is not null and p_revision <> s.revision then
    raise exception 'The writer has changed this story since you opened it. Reload to see the new version.';
  end if;
  if s.status = 'rejected' or s.status = 'draft' or (s.status = 'published' and p_decision = 'publish')
     or (s.status = 'changes_requested' and p_decision = 'changes') then
    raise exception 'Someone has already decided on this story. Reload to see it.';
  end if;
  if p_decision <> 'publish' and coalesce(length(note), 0) < 10 then
    raise exception 'Write at least 10 characters of feedback for the writer.';
  end if;

  insert into reviews (story_id, revision, moderator_id, decision, feedback, snapshot)
  select s.id, s.revision, auth.uid(), p_decision, left(note, 4000),
         jsonb_build_object('title', s.title, 'summary', s.summary, 'topic', s.topic, 'source_url', s.source_url, 'data', f.data)
    from (select data from figures where story_id = s.id order by id limit 1) f;

  update stories
     set status = case p_decision when 'publish' then 'published' when 'changes' then 'changes_requested' else 'rejected' end::story_status,
         published_at = case when p_decision = 'publish' then now() else published_at end,
         checked_by = case when p_decision = 'publish' then coalesce(checked_by, 'editor') else checked_by end,
         review_note = left(note, 4000), ai_attempts = 0, ai_error = null
   where id = s.id;
end $$;

create or replace function public.replace_submission(
  p_story bigint, p_author uuid, p_url text, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_prediction boolean, p_topic text
) returns integer language plpgsql security definer set search_path = public as $$
declare
  dup record;
  creative boolean;
  new_revision integer;
  forecast boolean := p_prediction or p_kind = 'forecast';
begin
  perform pg_advisory_xact_lock(hashtext('piebook.create_story'));
  -- A creative story draws on several pages, which other stories may use too.
  creative := exists (select 1 from stories where id = p_story and prompt is not null);
  select * into dup from find_duplicates(p_url, p_title) d where d.same_link and d.id <> p_story limit 1;
  if found and not creative then
    raise exception 'This link was already used for story #%: %', dup.id, dup.title using errcode = 'unique_violation';
  end if;

  update stories
     set source_url = p_url, source_id = match_source(p_url), content_hash = case when creative then content_hash else md5(normalize_url(p_url)) end,
         title = trim(p_title), summary = trim(p_summary), source_excerpt = left(nullif(trim(p_excerpt), ''), 12000),
         topic = p_topic, is_forecast = forecast, status = 'pending_review', checked_by = null,
         revision = revision + 1, ai_attempts = 0, ai_error = null
   where id = p_story and author_id = p_author and status = 'changes_requested'
  returning revision into new_revision;
  if not found then
    raise exception 'This story is not waiting for your changes' using errcode = 'insufficient_privilege';
  end if;

  update figures set kind = p_kind, chart_spec = p_spec, data = p_data, is_prediction = forecast where story_id = p_story;
  return new_revision;
end $$;

drop function public.review_queue(story_status);
create function public.review_queue(p_status story_status default 'pending_review')
returns table (id bigint, title text, summary text, topic text, source_url text, source_trusted boolean,
               source_excerpt text, author_name text, by_ai boolean, is_own boolean, created_at timestamptz,
               revision integer, feedback text, previous jsonb, ai_error text,
               kind figure_kind, chart_spec jsonb, data jsonb, is_prediction boolean,
               check_passed boolean, check_reasons text, prompt text, requested_by text, sources jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then
    raise exception 'Only moderators can review stories' using errcode = 'insufficient_privilege';
  end if;
  if p_status not in ('pending_review', 'changes_requested') then
    raise exception 'Nothing to list for that status';
  end if;
  return query
    select s.id, s.title, s.summary, s.topic, s.source_url, coalesce(src.trusted, false), s.source_excerpt,
           p.display_name, p.role = 'ai_reporter', auth.uid() in (s.author_id, s.requested_by), s.created_at,
           s.revision, r.feedback, r.snapshot, s.ai_error,
           f.kind, f.chart_spec, f.data, f.is_prediction, v.passed, v.reasons, s.prompt, asker.display_name,
           (select jsonb_agg(jsonb_build_object('url', x.url, 'label', x.label, 'quote', x.quote) order by x.id) from story_sources x where x.story_id = s.id)
      from stories s
      join profiles p on p.id = s.author_id
      left join profiles asker on asker.id = s.requested_by
      left join sources src on src.id = s.source_id
      left join lateral (select * from figures where story_id = s.id order by figures.id limit 1) f on true
      left join lateral (select * from verifications where story_id = s.id
                         order by verifications.id desc limit 1) v on true
      left join lateral (select * from reviews where story_id = s.id order by reviews.id desc limit 1) r on true
     where s.status = p_status
     order by s.created_at
     limit 50;
end $$;

-- -------------------------------------------------------------- privileges
revoke execute on function
  public.next_creative_prompt(), public.creative_failed(bigint, text),
  public.submit_creative(bigint, text, text, text, figure_kind, jsonb, jsonb, jsonb),
  public.check_creative_day(date, bigint)
from public, anon, authenticated;
grant execute on function
  public.next_creative_prompt(), public.creative_failed(bigint, text),
  public.submit_creative(bigint, text, text, text, figure_kind, jsonb, jsonb, jsonb)
to service_role;
revoke execute on function
  public.creative_calendar(integer), public.creative_day_free(date, bigint), public.next_creative_day(bigint), public.request_creative(text, date),
  public.update_creative(bigint, text, date), public.cancel_creative(bigint), public.creative_prompt_list(), public.review_queue(story_status)
from public, anon;
grant execute on function
  public.creative_calendar(integer), public.creative_day_free(date, bigint), public.next_creative_day(bigint), public.creative_limit(), public.request_creative(text, date),
  public.update_creative(bigint, text, date), public.cancel_creative(bigint), public.creative_prompt_list(), public.review_queue(story_status)
to authenticated, service_role;
