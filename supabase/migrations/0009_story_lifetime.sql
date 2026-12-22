-- How long stories stay on the site: 24 hours from approval. The three most upvoted of the
-- last 7 days stay as long as they hold their place. After that a story is hidden, not
-- deleted, so its record remains and the AI does not report the same link again.

create index stories_live_idx on stories (published_at desc) where status = 'published';

create function public.top_story_ids()
returns bigint[] language sql stable security definer set search_path = public as $$
  select array(select id from stories
                where status = 'published' and score > 0 and published_at > now() - interval '7 days'
                order by score desc, published_at desc limit 3);
$$;

create function public.is_live(p_story bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from stories
                  where id = p_story and status = 'published'
                    and (published_at > now() - interval '24 hours' or id = any (top_story_ids())));
$$;

-- Readers see live stories only. Figures, search and the app follow from this rule.
-- The inner select makes Postgres work out the top three once, not for every story.
drop policy "published stories readable" on stories;
create policy "live stories readable" on stories for select
  using (author_id = auth.uid()
    or (status = 'published'
        and (published_at > now() - interval '24 hours' or id = any ((select public.top_story_ids())::bigint[]))));

-- Votes count only while a story is live, so an old one cannot be voted back.
drop policy "own votes" on votes;
create policy "read own votes" on votes for select using (user_id = auth.uid());
create policy "vote on live stories" on votes for insert
  with check (user_id = auth.uid() and public.is_live(story_id));
create policy "change vote on live stories" on votes for update
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_live(story_id));
create policy "clear vote on live stories" on votes for delete
  using (user_id = auth.uid() and public.is_live(story_id));

-- Approving again after changes starts a new 24 hours.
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
         published_at = case when p_decision = 'publish' then now() else published_at end,
         checked_by = case when p_decision = 'publish' then coalesce(checked_by, 'editor') else checked_by end,
         review_note = left(note, 4000), ai_attempts = 0, ai_error = null
   where id = s.id;
end $$;

-- A writer's own stories, now saying whether readers can still see them.
drop function public.my_submissions();
create function public.my_submissions()
returns table (id bigint, title text, status story_status, feedback text, revision integer, created_at timestamptz, live boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.title, s.status, s.review_note, s.revision, s.created_at, is_live(s.id)
    from stories s where s.author_id = auth.uid()
   order by s.status = 'changes_requested' desc, s.created_at desc limit 50;
$$;

grant execute on function public.top_story_ids(), public.is_live(bigint) to anon, authenticated, service_role;
revoke execute on function public.my_submissions() from public, anon;
grant execute on function public.my_submissions() to authenticated, service_role;
