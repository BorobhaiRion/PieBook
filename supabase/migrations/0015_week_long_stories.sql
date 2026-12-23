-- Stories stay a week instead of a day (0009), because only a few arrive each day and most sections stood empty.
-- The three most upvoted stay two days longer: up to 9 days.
-- Safe to run twice. Nothing is deleted: stories that ended within the last week come back.

create or replace function public.top_story_ids()
returns bigint[] language sql stable security definer set search_path = public as $$
  select array(select id from stories
                where status = 'published' and score > 0 and published_at > now() - interval '9 days'
                order by score desc, published_at desc limit 3);
$$;

create or replace function public.is_live(p_story bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from stories
                  where id = p_story and status = 'published'
                    and (published_at > now() - interval '7 days' or id = any (top_story_ids())));
$$;

-- The inner select makes Postgres work out the top three once, not for every story.
drop policy if exists "live stories readable" on stories;
create policy "live stories readable" on stories for select
  using (author_id = auth.uid()
    or (status = 'published'
        and (published_at > now() - interval '7 days' or id = any ((select public.top_story_ids())::bigint[]))));

create or replace function public.archived_stories(p_topic text default null, p_limit integer default 20, p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(story_json(page, false) order by page.published_at desc, page.id desc), '[]')
    from (select * from stories s
           where s.status = 'published' and s.published_at <= now() - interval '7 days'
             and s.id <> all ((select top_story_ids())::bigint[]) and (p_topic is null or s.topic = p_topic)
           order by s.published_at desc, s.id desc
           limit greatest(least(p_limit, 50), 0) offset greatest(p_offset, 0)) page;
$$;
