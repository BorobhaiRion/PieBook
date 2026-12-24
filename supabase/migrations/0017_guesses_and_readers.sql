-- "Guess the number": a question about a published figure, answered before the figure is seen.
-- And how many readers come in a month. Both keep totals only: nothing here says who guessed or who came.
-- Safe to run twice.

-- ================================================================== guesses
create table if not exists guesses (
  id bigint generated always as identity primary key,
  story_id bigint not null unique references stories(id) on delete cascade,
  question text not null check (char_length(question) between 15 and 140),
  answer numeric not null,
  -- The slider: from low to high, in at most 100 steps.
  low numeric not null,
  high numeric not null,
  step numeric not null check (step > 0),
  -- What stands beside a value: "%", "$" or "million people".
  unit text not null default '' check (char_length(unit) <= 24),
  -- The question of this day, until a newer one takes over.
  day date not null unique,
  asked_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (high > low and answer between low and high and (high - low) / step between 10 and 100 and mod(high - low, step) = 0)
);
-- How many readers chose each place on the slider. At most 101 small rows a question.
create table if not exists guess_counts (
  guess_id bigint not null references guesses(id) on delete cascade,
  slot smallint not null check (slot between 0 and 100),
  readers integer not null default 0,
  primary key (guess_id, slot)
);
-- No policies and no grants: read through the functions below, which keep the answer back.
alter table guesses enable row level security;
alter table guess_counts enable row level security;
revoke all on guesses, guess_counts from anon, authenticated;
grant select on guesses, guess_counts to service_role;

-- What a reader may see before guessing. The story is left out, because its headline has the answer.
create or replace function public.guess_json(g guesses)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object('id', g.id, 'question', g.question, 'low', g.low, 'high', g.high, 'step', g.step, 'unit', g.unit, 'day', g.day);
$$;

create or replace function public.guess_question(p_id bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select guess_json(g) from guesses g join stories s on s.id = g.story_id
   where g.id = p_id and g.day <= current_date and s.status = 'published';
$$;

-- The newest question, for up to a week. The website also gets the story, so it can keep the answer off the same page.
create or replace function public.current_guess()
returns jsonb language sql stable security definer set search_path = public as $$
  select guess_json(g) || jsonb_build_object('story_id', g.story_id) from guesses g join stories s on s.id = g.story_id
   where g.day <= current_date and g.day > current_date - 7 and s.status = 'published' order by g.day desc limit 1;
$$;

-- Too few guesses say nothing, and would show what single readers answered.
create or replace function public.guess_counts_json(p_id bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when sum(readers) >= 20 then jsonb_object_agg(slot, readers) end from guess_counts where guess_id = p_id;
$$;

-- Counts one guess and gives the answer. Without a value it only gives the answer, for someone who has guessed before.
create or replace function public.make_guess(p_id bigint, p_value numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  g guesses;
  place smallint;
begin
  select x.* into g from guesses x join stories s on s.id = x.story_id where x.id = p_id and x.day <= current_date and s.status = 'published';
  if not found then raise exception 'This question is closed' using errcode = 'no_data_found'; end if;
  if p_value is not null then
    if p_value not between g.low and g.high then raise exception 'That is outside the slider' using errcode = 'check_violation'; end if;
    place := round((p_value - g.low) / g.step);
    insert into guess_counts (guess_id, slot, readers) values (g.id, place, 1)
    on conflict (guess_id, slot) do update set readers = guess_counts.readers + 1;
  end if;
  return jsonb_build_object('answer', g.answer, 'counts', guess_counts_json(g.id),
    'story', (select jsonb_build_object('id', id, 'title', title) from stories where id = g.story_id));
end $$;

-- Earlier questions that enough readers answered: what they thought, and what is true.
create or replace function public.past_guesses(p_limit integer default 10)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(row order by day desc), '[]') from (
    select g.day, guess_json(g) || jsonb_build_object('answer', g.answer, 'counts', guess_counts_json(g.id), 'story_id', g.story_id) as row
      from guesses g join stories s on s.id = g.story_id
     where s.status = 'published' and g.day < coalesce((current_guess()->>'day')::date, current_date + 1) and guess_counts_json(g.id) is not null
     order by g.day desc limit greatest(least(p_limit, 50), 0)) past;
$$;

-- ------------------------------------------------------------- for moderators
create or replace function public.guess_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only moderators can see the questions' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(guess_json(g) || jsonb_build_object('answer', g.answer, 'story_id', g.story_id, 'title', s.title,
            'published', s.status = 'published', 'counts', guess_counts_json(g.id),
            'guesses', (select coalesce(sum(readers), 0) from guess_counts where guess_id = g.id)) order by g.day desc), '[]')
            from (select * from guesses order by day desc limit 60) g join stories s on s.id = g.story_id);
end $$;

create or replace function public.save_guess(p_story bigint, p_question text, p_answer numeric, p_low numeric, p_high numeric, p_step numeric, p_unit text, p_day date)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  made bigint;
begin
  if not is_staff() then raise exception 'Only moderators can ask readers' using errcode = 'insufficient_privilege'; end if;
  if p_day is null or p_day < current_date or p_day > current_date + 30 then raise exception 'Choose a day in the next 30 days' using errcode = 'check_violation'; end if;
  if not exists (select 1 from stories where id = p_story and status = 'published') then raise exception 'Choose a published story' using errcode = 'check_violation'; end if;
  -- The answer has to be a number that the story's own figure shows.
  if not exists (select 1 from figures f, jsonb_array_elements(f.data) r
                  where f.story_id = p_story and jsonb_typeof(r->'y') = 'number' and (r->>'y')::numeric = p_answer) then
    raise exception 'The answer is not in the story''s figure' using errcode = 'check_violation';
  end if;
  if exists (select 1 from guesses where story_id = p_story) then raise exception 'This story already has a question' using errcode = 'unique_violation'; end if;
  if exists (select 1 from guesses where day = p_day) then raise exception 'That day already has a question' using errcode = 'unique_violation'; end if;
  insert into guesses (story_id, question, answer, low, high, step, unit, day, asked_by)
  values (p_story, trim(p_question), p_answer, p_low, p_high, p_step, trim(coalesce(p_unit, '')), p_day, auth.uid()) returning id into made;
  return made;
end $$;

-- Takes the question and its guesses away. The story stays.
create or replace function public.remove_guess(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only moderators can remove questions' using errcode = 'insufficient_privilege'; end if;
  delete from guesses where id = p_id;
end $$;

-- ================================================================== readers
-- A reader's own device remembers that it was counted this month, and says so once. "returned": it came back on another day.
create table if not exists reader_months (
  month date primary key,
  readers integer not null default 0,
  returned integer not null default 0
);
alter table reader_months enable row level security;
revoke all on reader_months from anon, authenticated;
grant select on reader_months to service_role;

create or replace function public.count_reader(p_again boolean default false)
returns void language sql security definer set search_path = public as $$
  insert into reader_months (month, readers, returned)
  values (date_trunc('month', current_date)::date, case when p_again then 0 else 1 end, case when p_again then 1 else 0 end)
  on conflict (month) do update set readers = reader_months.readers + excluded.readers, returned = reader_months.returned + excluded.returned;
$$;

create or replace function public.monthly_readers()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only admins can see visitor counts' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('month', month, 'readers', readers, 'returned', returned) order by month desc), '[]')
            from (select * from reader_months order by month desc limit 12) m);
end $$;

-- The newer pages get their own lines in the visitor counts.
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
  elsif p_path ~ '^/guess(/|$)' then
    place := '/guess';
  elsif p_path ~ '^/by/' then
    if not exists (select 1 from profiles where handle = substring(p_path from 5) and has_public_page(id)) then return; end if;
  elsif p_path is null or p_path not in ('/', '/latest', '/archive', '/columns', '/forecasts', '/about', '/search', '/following',
      '/weather', '/bangladesh', '/write-for-us',
      '/topic/world', '/topic/politics', '/topic/conflict', '/topic/economy', '/topic/climate',
      '/topic/health', '/topic/science', '/topic/society', '/topic/sport', '/topic/creative') then
    place := 'other';
  end if;
  insert into page_views (page, source) values (place, p_source)
  on conflict (day, page, source) do update set views = page_views.views + 1;
end $$;

-- =============================================================== privileges
revoke execute on function public.guess_json(guesses), public.guess_counts_json(bigint) from public, anon, authenticated;
grant execute on function public.guess_question(bigint), public.current_guess(), public.make_guess(bigint, numeric), public.past_guesses(integer),
  public.count_reader(boolean) to anon, authenticated, service_role;
revoke execute on function public.guess_list(), public.save_guess(bigint, text, numeric, numeric, numeric, numeric, text, date), public.remove_guess(bigint), public.monthly_readers() from public, anon;
grant execute on function public.guess_list(), public.save_guess(bigint, text, numeric, numeric, numeric, numeric, text, date), public.remove_guess(bigint), public.monthly_readers() to authenticated, service_role;
