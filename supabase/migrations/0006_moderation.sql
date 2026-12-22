-- PieBook moderation: nothing is published until a moderator approves it. A moderator can
-- send a story back with feedback; its writer (a person or the AI) fixes and resubmits it.

-- ---------------------------------------------------------------- who is who
-- Moderators and admins review stories. Only admins manage people.
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'moderator'));
$$;

drop policy "admins read all stories" on stories;
create policy "staff read all stories" on stories for select using (public.is_staff());
drop policy "admins read all figures" on figures;
create policy "staff read all figures" on figures for select using (public.is_staff());
drop policy "admins and authors read verifications" on verifications;
create policy "staff and authors read verifications" on verifications for select
  using (public.is_staff()
    or exists (select 1 from stories s where s.id = story_id and s.author_id = auth.uid()));

-- ------------------------------------------------------------------- stories
alter table stories add column revision integer not null default 1;
alter table stories add column ai_attempts integer not null default 0;  -- failed tries at the latest feedback
alter table stories add column ai_error text;
-- Feedback is between the writer and the moderators. my_submissions() shows it to the writer.
revoke select (review_note) on stories from anon, authenticated;

-- Every decision, with the version it was made about.
create table reviews (
  id bigint generated always as identity primary key,
  story_id bigint not null references stories(id) on delete cascade,
  revision integer not null,
  moderator_id uuid references profiles(id) on delete set null,
  decision text not null check (decision in ('publish', 'changes', 'reject')),
  feedback text,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);
create index reviews_story_idx on reviews (story_id, id desc);
-- RLS on with no policies: read through the functions below.
alter table reviews enable row level security;

-- --------------------------------------------------------- duplicate checks
-- Counts stories that are being fixed. With p_rejected, a link that was turned down also
-- counts, so the AI does not bring the same story back every 66 hours.
drop function public.find_duplicates(text, text, integer);
create function public.find_duplicates(p_url text, p_title text, p_days integer default 14, p_rejected boolean default false)
returns table (id bigint, title text, similarity real, same_link boolean)
language sql stable security definer set search_path = public, extensions as $$
  select s.id, s.title, extensions.similarity(s.title, p_title), s.content_hash = md5(normalize_url(p_url))
    from stories s
   where (s.status in ('published', 'pending_review', 'changes_requested')
          and (s.content_hash = md5(normalize_url(p_url))
               or (s.created_at > now() - make_interval(days => p_days)
                   and extensions.similarity(s.title, p_title) > 0.6)))
      or (p_rejected and s.status = 'rejected' and s.content_hash = md5(normalize_url(p_url)))
   order by 4 desc, 3 desc limit 5;
$$;

create or replace function public.create_story(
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
  select * into dup from find_duplicates(p_url, p_title, 14, p_author = '00000000-0000-0000-0000-00000000a1a1')
   where same_link limit 1;
  if found then
    raise exception 'This link was already used for story #%: %', dup.id, dup.title using errcode = 'unique_violation';
  end if;

  insert into stories (author_id, source_id, source_url, title, summary, source_excerpt, status, content_hash, topic, is_forecast)
  values (p_author, match_source(p_url), p_url, trim(p_title), trim(p_summary),
          left(nullif(trim(p_excerpt), ''), 12000), 'pending_review', md5(normalize_url(p_url)), p_topic, forecast)
  returning id into new_id;

  insert into figures (story_id, kind, chart_spec, data, is_prediction)
  values (new_id, p_kind, p_spec, p_data, forecast);
  return new_id;
end $$;

-- ------------------------------------------------------------ automatic check
-- Server only. Records what the check found, to help the moderator. It never publishes.
create or replace function public.record_verification(
  p_story bigint, p_verifier text, p_passed boolean, p_reasons text
) returns story_status language plpgsql security definer set search_path = public as $$
declare
  result story_status;
  official boolean := p_verifier = 'official-data';
  twin_id bigint;
  twin_title text;
begin
  -- Official data repeats its wording by design, so its titles are not compared.
  if not official then
    select o.id, o.title into twin_id, twin_title
      from stories s join stories o on o.id <> s.id and o.status in ('published', 'pending_review', 'changes_requested')
       and o.created_at > now() - interval '14 days'
       and extensions.similarity(o.title, s.title) > 0.6
     where s.id = p_story
     order by extensions.similarity(o.title, s.title) desc limit 1;
  end if;

  insert into verifications (story_id, verifier, passed, reasons)
  values (p_story, p_verifier, p_passed, left(p_reasons, 3500)
    || case when twin_id is not null then format(' Similar to story #%s: %s', twin_id, twin_title) else '' end);

  update stories
     set checked_by = case when not p_passed then null when official then 'official-data' else 'ai' end
   where id = p_story and status = 'pending_review';

  select status into result from stories where id = p_story;
  return result;
end $$;

-- ---------------------------------------------------------------- reviewing
drop function public.review_story(bigint, boolean, text);
create function public.review_story(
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
  if s.author_id = auth.uid() and not is_admin() then
    raise exception 'Another moderator has to review your own story' using errcode = 'insufficient_privilege';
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
         published_at = case when p_decision = 'publish' then coalesce(published_at, now()) else published_at end,
         checked_by = case when p_decision = 'publish' then coalesce(checked_by, 'editor') else checked_by end,
         review_note = left(note, 4000), ai_attempts = 0, ai_error = null
   where id = s.id;
end $$;

-- The moderation portal: stories waiting for a decision, or sent back for fixing.
drop function public.review_queue();
create function public.review_queue(p_status story_status default 'pending_review')
returns table (id bigint, title text, summary text, topic text, source_url text, source_trusted boolean,
               source_excerpt text, author_name text, by_ai boolean, is_own boolean, created_at timestamptz,
               revision integer, feedback text, previous jsonb, ai_error text,
               kind figure_kind, chart_spec jsonb, data jsonb, is_prediction boolean,
               check_passed boolean, check_reasons text)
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
           p.display_name, p.role = 'ai_reporter', s.author_id = auth.uid(), s.created_at,
           s.revision, r.feedback, r.snapshot, s.ai_error,
           f.kind, f.chart_spec, f.data, f.is_prediction, v.passed, v.reasons
      from stories s
      join profiles p on p.id = s.author_id
      left join sources src on src.id = s.source_id
      left join lateral (select * from figures where story_id = s.id order by figures.id limit 1) f on true
      left join lateral (select * from verifications where story_id = s.id
                         order by verifications.id desc limit 1) v on true
      left join lateral (select * from reviews where story_id = s.id order by reviews.id desc limit 1) r on true
     where s.status = p_status
     order by s.created_at
     limit 50;
end $$;

-- ---------------------------------------------------- fixing and resubmitting
-- Internal: replaces a sent-back story with a corrected version and queues it again.
create function public.replace_submission(
  p_story bigint, p_author uuid, p_url text, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_prediction boolean, p_topic text
) returns integer language plpgsql security definer set search_path = public as $$
declare
  dup record;
  new_revision integer;
  forecast boolean := p_prediction or p_kind = 'forecast';
begin
  perform pg_advisory_xact_lock(hashtext('piebook.create_story'));
  select * into dup from find_duplicates(p_url, p_title) d where d.same_link and d.id <> p_story limit 1;
  if found then
    raise exception 'This link was already used for story #%: %', dup.id, dup.title using errcode = 'unique_violation';
  end if;

  update stories
     set source_url = p_url, source_id = match_source(p_url), content_hash = md5(normalize_url(p_url)),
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

create function public.resubmit_story(
  p_story bigint, p_url text, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_prediction boolean default false, p_topic text default 'World'
) returns integer language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and reporter_verified
                 and role in ('reporter', 'ai_reporter', 'admin')) then
    raise exception 'Only verified reporters can submit stories' using errcode = 'insufficient_privilege';
  end if;
  return replace_submission(p_story, auth.uid(), p_url, p_title, p_summary, p_excerpt, p_kind, p_spec, p_data, p_prediction, p_topic);
end $$;

-- A writer's own stories, with the moderators' feedback.
create function public.my_submissions()
returns table (id bigint, title text, status story_status, feedback text, revision integer, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, s.title, s.status, s.review_note, s.revision, s.created_at
    from stories s where s.author_id = auth.uid()
   order by s.status = 'changes_requested' desc, s.created_at desc limit 50;
$$;

-- One sent-back story, complete, for the edit form. Null if it isn't this writer's to fix.
create function public.my_submission(p_story bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.id, 'title', s.title, 'summary', s.summary, 'topic', s.topic, 'url', s.source_url,
           'excerpt', coalesce(s.source_excerpt, ''), 'feedback', s.review_note, 'revision', s.revision,
           'kind', f.kind, 'chart_spec', f.chart_spec, 'data', f.data)
    from stories s join figures f on f.story_id = s.id
   where s.id = p_story and s.author_id = auth.uid() and s.status = 'changes_requested'
   order by f.id limit 1;
$$;

-- ------------------------------------------------------------- the AI's turn
-- Server only: AI stories a moderator sent back, for the worker to fix.
create function public.ai_revision_queue()
returns table (id bigint, url text, title text, summary text, topic text, excerpt text,
               kind figure_kind, chart_spec jsonb, data jsonb, feedback text, last_error text)
language sql stable security definer set search_path = public as $$
  select s.id, s.source_url, s.title, s.summary, s.topic, coalesce(s.source_excerpt, ''),
         f.kind, f.chart_spec, f.data, s.review_note, s.ai_error
    from stories s join figures f on f.story_id = s.id
   where s.author_id = '00000000-0000-0000-0000-00000000a1a1' and s.status = 'changes_requested'
   order by s.id limit 25;
$$;

create function public.resubmit_ai_story(
  p_story bigint, p_url text, p_title text, p_summary text, p_excerpt text,
  p_kind figure_kind, p_spec jsonb, p_data jsonb, p_prediction boolean default false, p_topic text default 'World'
) returns integer language sql security definer set search_path = public as $$
  select replace_submission(p_story, '00000000-0000-0000-0000-00000000a1a1', p_url, p_title, p_summary, p_excerpt,
                            p_kind, p_spec, p_data, p_prediction, p_topic);
$$;

-- The AI could not fix it. After three tries (or at once, when it says it can't) the story
-- goes back to the moderators unchanged, with the reason.
create function public.ai_revision_failed(p_story bigint, p_reason text, p_give_up boolean default false)
returns story_status language plpgsql security definer set search_path = public as $$
declare
  result story_status;
begin
  update stories
     set ai_attempts = ai_attempts + 1, ai_error = left(p_reason, 1000),
         status = case when p_give_up or ai_attempts + 1 >= 3 then 'pending_review'::story_status else status end
   where id = p_story and status = 'changes_requested'
     and author_id = '00000000-0000-0000-0000-00000000a1a1'
  returning status into result;
  return result;
end $$;

alter table pipeline_runs drop constraint pipeline_runs_kind_check;
alter table pipeline_runs add constraint pipeline_runs_kind_check check (kind in ('stories', 'headlines', 'revisions'));

-- -------------------------------------------------------------- privileges
revoke execute on function
  public.replace_submission(bigint, uuid, text, text, text, text, figure_kind, jsonb, jsonb, boolean, text),
  public.resubmit_ai_story(bigint, text, text, text, text, figure_kind, jsonb, jsonb, boolean, text),
  public.ai_revision_queue(),
  public.ai_revision_failed(bigint, text, boolean)
from public, anon, authenticated;
grant execute on function
  public.resubmit_ai_story(bigint, text, text, text, text, figure_kind, jsonb, jsonb, boolean, text),
  public.ai_revision_queue(),
  public.ai_revision_failed(bigint, text, boolean)
to service_role;

revoke execute on function
  public.find_duplicates(text, text, integer, boolean),
  public.review_story(bigint, text, text, integer),
  public.review_queue(story_status),
  public.resubmit_story(bigint, text, text, text, text, figure_kind, jsonb, jsonb, boolean, text),
  public.my_submissions(),
  public.my_submission(bigint)
from public, anon;
grant execute on function
  public.find_duplicates(text, text, integer, boolean),
  public.review_story(bigint, text, text, integer),
  public.review_queue(story_status),
  public.resubmit_story(bigint, text, text, text, text, figure_kind, jsonb, jsonb, boolean, text),
  public.my_submissions(),
  public.my_submission(bigint)
to authenticated, service_role;
