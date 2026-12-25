-- Questions for the AI stay inside the free allowance. A moderator's question that could go over it waits for an admin's permission.
-- Safe to run twice.

alter table creative_prompts drop constraint if exists creative_prompts_status_check;
alter table creative_prompts add constraint creative_prompts_status_check check (status in ('asking', 'waiting', 'done', 'failed', 'cancelled', 'refused'));
-- Why it needed permission, and who gave or refused it.
alter table creative_prompts add column if not exists over_limit text;
alter table creative_prompts add column if not exists decided_by uuid references profiles(id) on delete set null;
alter table creative_prompts add column if not exists decided_at timestamptz;

-- THE FREE ALLOWANCE. The AI host's free tokens a day for one model, the part of it PieBook plans with, and what one question can use.
create or replace function public.ai_allowance()
returns table (daily integer, planned integer, question integer) language sql immutable as $$ select 200000, 160000, 20000 $$;

-- What the busiest model uses on a day. Today: the last 24 hours. Later days: an average day of the last week.
create or replace function public.ai_tokens_on(p_day date)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(max(used), 0)::bigint from (
    select case when p_day <= current_date then sum(input_tokens + output_tokens) filter (where created_at > now() - interval '24 hours')
                else sum(input_tokens + output_tokens) / 7 end as used
      from ai_usage where created_at > now() - interval '7 days' group by model) models;
$$;

-- Why a question on this day could go over the free limit. Null when it can't.
create or replace function public.creative_over_limit(p_day date, p_except bigint default null)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  free record;
  rule record;
  expected bigint;
begin
  select * into free from ai_allowance();
  select * into rule from creative_limit();
  -- Questions already booked for that day will use tokens too.
  expected := ai_tokens_on(p_day) + free.question
    + free.question * (select count(*) from creative_prompts where status = 'waiting' and run_on = p_day and id is distinct from p_except);
  if expected > free.planned then
    return format('With it, the AI could use about %s of its %s free tokens that day. The last %s are kept for the news.',
      to_char(expected, 'FM999,999,999'), to_char(free.daily, 'FM999,999,999'), to_char(free.daily - free.planned, 'FM999,999,999'));
  elsif not creative_day_free(p_day, p_except) then
    return format('It would be more than %s creative stories in %s days, or a second one on the same day.', rule.stories, rule.days);
  end if;
  return null;
end $$;

-- Sends a question. Inside the limit it is booked. Over it, a moderator's question waits for an admin, and an admin is asked to be sure.
create or replace function public.ask_creative(p_prompt text, p_day date default null, p_sure boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  chosen date;
  problem text;
begin
  if not is_staff() then
    raise exception 'Only moderators can send creative prompts' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('piebook.creative'));
  chosen := coalesce(p_day, next_creative_day());
  if chosen is null or chosen < current_date or chosen > current_date + 90 then
    raise exception 'Choose a day from today up to 90 days ahead.';
  end if;
  problem := creative_over_limit(chosen);
  if problem is not null and is_admin() and not coalesce(p_sure, false) then
    return jsonb_build_object('status', 'confirm', 'day', chosen, 'reason', problem);
  end if;
  if problem is not null and not is_admin() and (select count(*) from creative_prompts where status = 'asking' and requested_by = auth.uid()) >= 3 then
    raise exception 'Three of your questions already wait for permission. Cancel one first.';
  end if;
  insert into creative_prompts (prompt, run_on, requested_by, status, over_limit, decided_by, decided_at)
  values (trim(p_prompt), chosen, auth.uid(), case when problem is null or is_admin() then 'waiting' else 'asking' end, problem,
          case when problem is not null and is_admin() then auth.uid() end, case when problem is not null and is_admin() then now() end);
  return jsonb_build_object('status', case when problem is null or is_admin() then 'waiting' else 'asking' end, 'day', chosen, 'reason', problem);
end $$;

-- The older way to ask. It never goes over the limit.
create or replace function public.request_creative(p_prompt text, p_day date default null)
returns date language plpgsql security definer set search_path = public as $$
declare
  chosen date;
begin
  if not is_staff() then
    raise exception 'Only moderators can send creative prompts' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('piebook.creative'));
  chosen := coalesce(p_day, next_creative_day());
  perform check_creative_day(chosen);
  if creative_over_limit(chosen) is not null then raise exception '%', creative_over_limit(chosen); end if;
  insert into creative_prompts (prompt, run_on, requested_by) values (trim(p_prompt), chosen, auth.uid());
  return chosen;
end $$;

-- An admin's answer. An allowed question goes to the AI on the day it asked for, or today when that has passed.
create or replace function public.decide_creative(p_id bigint, p_allow boolean, p_note text default null)
returns date language plpgsql security definer set search_path = public as $$
declare
  chosen date;
begin
  if not is_admin() then raise exception 'Only admins can give permission' using errcode = 'insufficient_privilege'; end if;
  perform pg_advisory_xact_lock(hashtext('piebook.creative'));
  update creative_prompts
     set status = case when p_allow then 'waiting' else 'refused' end, run_on = greatest(run_on, current_date),
         error = case when p_allow then null else left(nullif(trim(p_note), ''), 500) end, decided_by = auth.uid(), decided_at = now()
   where id = p_id and status = 'asking' returning run_on into chosen;
  if chosen is null then raise exception 'This question no longer waits for permission.'; end if;
  return chosen;
end $$;

-- Change a prompt that hasn't started. Admins may take a day another prompt has: the two swap.
create or replace function public.update_creative(p_id bigint, p_prompt text, p_day date)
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
  -- Permission was given for one question, not for whatever it becomes later.
  if mine.decided_by is not null and not is_admin() then
    raise exception 'An admin allowed this question as it is. Cancel it and ask a new one instead.';
  end if;
  if p_day is distinct from mine.run_on then
    select id into other from creative_prompts
     where run_on = p_day and status = 'waiting' and attempts = 0 and id <> p_id and p_day >= current_date;
    if other is not null and is_admin() and mine.run_on >= current_date then
      update creative_prompts set run_on = mine.run_on where id = other;
    else
      perform check_creative_day(p_day, p_id);
      if creative_over_limit(p_day, p_id) is not null and not is_admin() then raise exception '%', creative_over_limit(p_day, p_id); end if;
    end if;
  end if;
  update creative_prompts set prompt = trim(p_prompt), run_on = p_day where id = p_id;
end $$;

create or replace function public.cancel_creative(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('piebook.creative'));
  update creative_prompts set status = 'cancelled'
   where id = p_id and status in ('asking', 'waiting') and is_staff() and (is_admin() or requested_by = auth.uid());
  if not found then
    raise exception 'This prompt can''t be cancelled any more.';
  end if;
end $$;

-- The list gets three more columns, so it has to be made anew.
drop function if exists public.creative_prompt_list();
create function public.creative_prompt_list()
returns table (id bigint, prompt text, run_on date, asked_by text, is_own boolean, status text, attempts integer,
               error text, story_id bigint, story_title text, story_status story_status, over_limit text, allowed boolean, held boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then
    raise exception 'Only moderators can see creative prompts' using errcode = 'insufficient_privilege';
  end if;
  return query
    select c.id, c.prompt, c.run_on, p.display_name, c.requested_by = auth.uid(), c.status, c.attempts,
           c.error, c.story_id, s.title, s.status, c.over_limit, c.decided_by is not null and c.status <> 'refused',
           c.status = 'waiting' and c.decided_by is null and c.run_on <= current_date and not creative_fits_now()
      from creative_prompts c left join profiles p on p.id = c.requested_by left join stories s on s.id = c.story_id
     where c.status <> 'cancelled'
     order by c.status in ('asking', 'waiting') desc, case when c.status in ('asking', 'waiting') then c.run_on end, c.run_on desc limit 60;
end $$;

-- How many questions wait for permission. For the admin's menu.
create or replace function public.creative_asking()
returns integer language sql stable security definer set search_path = public as $$
  select case when is_admin() then (select count(*)::integer from creative_prompts where status = 'asking') else 0 end;
$$;

-- ------------------------------------------------------------- the AI's side
-- Is there room for one more question right now?
create or replace function public.creative_fits_now()
returns boolean language sql stable security definer set search_path = public as $$
  select ai_tokens_on(current_date) + question <= planned from ai_allowance();
$$;

-- Server only. The prompt to work on now, if any. When a busy day has used up the plan, a question waits, unless an admin allowed it.
create or replace function public.next_creative_prompt()
returns table (id bigint, prompt text) language sql stable security definer set search_path = public as $$
  select c.id, c.prompt from creative_prompts c
   where c.status = 'waiting' and c.run_on <= current_date
     and (c.last_attempt is null or c.last_attempt::date < current_date)
     and (c.decided_by is not null or creative_fits_now())
   order by c.run_on, c.id limit 1;
$$;

revoke execute on function public.ai_allowance(), public.ai_tokens_on(date), public.creative_over_limit(date, bigint), public.creative_fits_now(), public.next_creative_prompt() from public, anon, authenticated;
grant execute on function public.next_creative_prompt(), public.creative_fits_now() to service_role;
revoke execute on function public.ask_creative(text, date, boolean), public.decide_creative(bigint, boolean, text), public.creative_prompt_list(), public.creative_asking() from public, anon;
grant execute on function public.ask_creative(text, date, boolean), public.decide_creative(bigint, boolean, text), public.creative_prompt_list(), public.creative_asking() to authenticated, service_role;
