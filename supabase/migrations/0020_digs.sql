-- Digs: odd, funny and surprising numbers, filed together once a week (worker/piebook/digs.py).
alter table stories drop constraint stories_topic_check;
alter table stories add constraint stories_topic_check check (topic in (
  'World', 'Politics', 'War & conflict', 'Economy', 'Climate & disasters',
  'Health', 'Science & tech', 'Society', 'Sport', 'Creative', 'Digs'));
alter table pipeline_runs drop constraint pipeline_runs_kind_check;
alter table pipeline_runs add constraint pipeline_runs_kind_check check (kind in ('stories', 'headlines', 'revisions', 'creative', 'digs'));

-- The worker files no Digs until the first of these is here.
insert into sources (name, homepage_url, host, trusted) values
  ('NYC Open Data', 'https://opendata.cityofnewyork.us', 'cityofnewyork.us', true),
  ('London Datastore', 'https://data.london.gov.uk', 'data.london.gov.uk', true),
  ('City of Seattle', 'https://data.seattle.gov', 'data.seattle.gov', true),
  ('The Economist', 'https://www.economist.com', 'economist.com', true),
  ('The Nobel Prize', 'https://www.nobelprize.org', 'nobelprize.org', true),
  ('NASA/JPL', 'https://cneos.jpl.nasa.gov', 'jpl.nasa.gov', true),
  -- Only this address: anyone can run a tool on the rest of wmcloud.org.
  ('Wikimedia', 'https://pageviews.wmcloud.org', 'pageviews.wmcloud.org', true),
  ('openFDA', 'https://open.fda.gov', 'open.fda.gov', true)
on conflict do nothing;

-- The same as in 0017, with a line for the new section.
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
      '/topic/health', '/topic/science', '/topic/society', '/topic/sport', '/topic/creative', '/topic/digs') then
    place := 'other';
  end if;
  insert into page_views (page, source) values (place, p_source)
  on conflict (day, page, source) do update set views = page_views.views + 1;
end $$;
