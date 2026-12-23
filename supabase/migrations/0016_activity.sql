-- A record of who decided what: reviews, roles, invitations, applications and the AI's page.
-- Triggers write it, so no path in the website or the API can skip it. Nobody can change it through the API.
-- Safe to run twice.

create table if not exists activity (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  -- Null when it was done outside the website, or when the person has since left.
  actor_id uuid references profiles(id) on delete set null,
  action text not null check (action in ('story_publish', 'story_changes', 'story_reject', 'column_publish', 'column_changes', 'column_reject',
    'role', 'columns_on', 'columns_off', 'application_approve', 'application_reject', 'ai_page')),
  item_id bigint,
  -- Whom it was about: the writer, or the person whose access changed. Names are looked up, not copied, so they leave with the person.
  person_id uuid references profiles(id) on delete set null,
  title text,
  note text,
  detail jsonb not null default '{}'
);
create index if not exists activity_actor_idx on activity (actor_id, id desc);
create index if not exists activity_person_idx on activity (person_id, id desc);
-- No policies and no grants: read through activity_list() below.
alter table activity enable row level security;
revoke all on activity from anon, authenticated;
grant select on activity to service_role;

-- ------------------------------------------------------------------ writing it
create or replace function public.log_activity(p_action text, p_item bigint, p_person uuid, p_title text, p_note text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into activity (actor_id, action, item_id, person_id, title, note, detail)
  values (auth.uid(), p_action, p_item, p_person, p_title, nullif(trim(p_note), ''),
          p_detail || case when auth.uid() is null then '{"outside": true}'::jsonb else '{}'::jsonb end);
$$;

create or replace function public.log_review()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  s record;
begin
  -- review_story() saves the review first, so the status is still the one before the decision.
  select author_id, status into s from stories where id = new.story_id;
  perform log_activity('story_' || new.decision, new.story_id, s.author_id, new.snapshot->>'title', new.feedback,
    case when s.status = 'published' then '{"taken_down": true}'::jsonb else '{}'::jsonb end);
  return null;
end $$;
drop trigger if exists reviews_log on reviews;
create trigger reviews_log after insert on reviews for each row execute function public.log_review();

create or replace function public.log_column_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform log_activity('column_' || case new.status when 'published' then 'publish' when 'rejected' then 'reject' else 'changes' end,
    new.id, new.author_id, new.title, new.feedback, case when old.status = 'published' then '{"taken_down": true}'::jsonb else '{}'::jsonb end);
  return null;
end $$;
drop trigger if exists columns_log on columns;
create trigger columns_log after update of status on columns for each row
  when (new.status is distinct from old.status and new.status in ('published', 'changes_requested', 'rejected'))
  execute function public.log_column_review();

create or replace function public.log_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Approving an application also changes the role. That is one decision, and the application's own line says it.
  if exists (select 1 from reporter_applications where user_id = new.id and status = 'approved' and reviewed_at = now()) then return null; end if;
  perform log_activity('role', null, new.id, null, null, jsonb_build_object('from', old.role, 'to', new.role));
  return null;
end $$;
drop trigger if exists profiles_log_role on profiles;
create trigger profiles_log_role after update of role on profiles for each row
  when (new.role is distinct from old.role) execute function public.log_role();

create or replace function public.log_columnist()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.active is not distinct from old.active then return null; end if;
  perform log_activity(case when new.active then 'columns_on' else 'columns_off' end, null, new.user_id, null, null);
  return null;
end $$;
drop trigger if exists columnists_log on columnists;
create trigger columnists_log after insert or update of active on columnists for each row execute function public.log_columnist();

create or replace function public.log_application()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform log_activity(case new.status when 'approved' then 'application_approve' else 'application_reject' end, new.id, new.user_id, null, new.review_note);
  return null;
end $$;
drop trigger if exists applications_log on reporter_applications;
create trigger applications_log after update of status on reporter_applications for each row
  when (old.status = 'pending' and new.status <> 'pending') execute function public.log_application();

create or replace function public.log_ai_page()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform log_activity('ai_page', null, null, null, null);
  return null;
end $$;
drop trigger if exists ai_page_log on ai_page;
create trigger ai_page_log after update on ai_page for each row execute function public.log_ai_page();

-- What was already known: every story review, and who answered each application.
do $$ begin
  if not exists (select 1 from activity) then
    insert into activity (at, actor_id, action, item_id, person_id, title, note, detail)
    select * from (
      select r.created_at as at, r.moderator_id, 'story_' || r.decision, r.story_id, s.author_id, r.snapshot->>'title', nullif(trim(r.feedback), ''),
             -- Only a published story can be decided on right after it was approved.
             case when r.decision <> 'publish' and lag(r.decision) over (partition by r.story_id order by r.id) = 'publish'
                  then '{"taken_down": true}'::jsonb else '{}'::jsonb end
        from reviews r join stories s on s.id = r.story_id
      union all
      select a.reviewed_at, a.reviewed_by, case a.status when 'approved' then 'application_approve' else 'application_reject' end, a.id, a.user_id, null,
             nullif(trim(a.review_note), ''), '{}'::jsonb
        from reporter_applications a where a.status <> 'pending' and a.reviewed_at is not null) old
    order by at;
  end if;
end $$;

-- ------------------------------------------------------------------ reading it
-- Newest first. Moderators see decisions on stories and columns. Admins see everything.
create or replace function public.activity_list(p_show text default 'all', p_mine boolean default false, p_person uuid default null,
                                                p_before bigint default null, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  admin boolean := is_admin();
begin
  if not is_staff() then raise exception 'Only moderators can see the history' using errcode = 'insufficient_privilege'; end if;
  if p_person is not null and not admin then raise exception 'Only admins can look people up' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'at', a.at, 'action', a.action, 'item_id', a.item_id, 'title', a.title, 'note', a.note, 'detail', a.detail,
      'actor', actor.display_name, 'actor_id', case when admin then a.actor_id end,
      'person', person.display_name, 'person_id', case when admin then a.person_id end,
      'published', case when a.action like 'story%' then exists (select 1 from stories where id = a.item_id and status = 'published')
                        when a.action like 'column\_%' then exists (select 1 from columns where id = a.item_id and status = 'published') else false end
    ) order by a.id desc), '[]')
    from (select * from activity x
           where (admin or x.action like 'story%' or x.action like 'column\_%')
             and case p_show when 'stories' then x.action like 'story%' when 'columns' then x.action like 'column\_%'
                             when 'reviews' then x.action like 'story%' or x.action like 'column\_%'
                             when 'people' then x.action in ('role', 'columns_on', 'columns_off', 'application_approve', 'application_reject')
                             when 'ai' then x.action = 'ai_page' else true end
             and (not p_mine or x.actor_id = auth.uid())
             and (p_person is null or x.actor_id = p_person or x.person_id = p_person)
             and (p_before is null or x.id < p_before)
           order by x.id desc limit greatest(least(p_limit, 101), 0)) a
    left join profiles actor on actor.id = a.actor_id
    left join profiles person on person.id = a.person_id);
end $$;

-- ----------------------------------------------------------------- new numbers
-- For the writer alone: how readers voted, and how often a story was approved without going back.
create or replace function public.my_numbers()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'score', (select coalesce(sum(score), 0) from stories where author_id = auth.uid() and status = 'published'),
    'decided', count(*), 'first_time', count(*) filter (where decision = 'publish'))
    from (select distinct on (r.story_id) r.decision from reviews r join stories s on s.id = r.story_id
           where s.author_id = auth.uid() order by r.story_id, r.id) firsts;
$$;

-- For the team as a whole, never by moderator: how long a story usually waits for its first decision.
create or replace function public.usual_wait(p_days integer default 30)
returns double precision language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only moderators can see this' using errcode = 'insufficient_privilege'; end if;
  return (select percentile_cont(0.5) within group (order by extract(epoch from first_at - created_at) / 3600)
    from (select s.created_at, min(r.created_at) as first_at from reviews r join stories s on s.id = r.story_id group by s.id) w
   where first_at > now() - make_interval(days => p_days));
end $$;

revoke execute on function public.log_activity(text, bigint, uuid, text, text, jsonb), public.log_review(), public.log_column_review(), public.log_role(),
  public.log_columnist(), public.log_application(), public.log_ai_page() from public, anon, authenticated;
revoke execute on function public.activity_list(text, boolean, uuid, bigint, integer), public.my_numbers(), public.usual_wait(integer) from public, anon;
grant execute on function public.activity_list(text, boolean, uuid, bigint, integer), public.my_numbers(), public.usual_wait(integer) to authenticated, service_role;
