-- PieBook sample data (M1). Run after every file in migrations/.
-- Numbers are made up for testing. Delete before going live:
--   delete from stories where source_url like 'https://example.com/%';

insert into sources (name, homepage_url, host, trusted)
values ('Example Source', 'https://example.com', 'example.com', false)
on conflict (homepage_url) do nothing;

with s as (
  insert into stories (author_id, source_id, source_url, title, summary, status, content_hash, published_at)
  values (
    '00000000-0000-0000-0000-00000000a1a1',
    (select id from sources where homepage_url = 'https://example.com'),
    'https://example.com/rainfall',
    'Sample: City rainfall over twelve months',
    'Demo story showing a time-series figure.',
    'published', 'sample-rainfall', now()
  )
  on conflict (content_hash) where status <> 'rejected' do nothing
  returning id
)
insert into figures (story_id, kind, chart_spec, data, is_prediction)
select id, 'time_series',
  '{"mark":{"type":"line","point":true},"encoding":{"x":{"field":"month","type":"ordinal","sort":null,"title":"Month"},"y":{"field":"mm","type":"quantitative","title":"Rainfall (mm)"}}}',
  '[{"month":"Jan","mm":12},{"month":"Feb","mm":18},{"month":"Mar","mm":35},{"month":"Apr","mm":60},{"month":"May","mm":120},{"month":"Jun","mm":210},{"month":"Jul","mm":260},{"month":"Aug","mm":240},{"month":"Sep","mm":170},{"month":"Oct","mm":80},{"month":"Nov","mm":25},{"month":"Dec","mm":10}]',
  false
from s;

with s as (
  insert into stories (author_id, source_id, source_url, title, summary, status, content_hash, published_at)
  values (
    '00000000-0000-0000-0000-00000000a1a1',
    (select id from sources where homepage_url = 'https://example.com'),
    'https://example.com/commute',
    'Sample: Average commute time in five cities',
    'Demo story showing a comparison figure.',
    'published', 'sample-commute', now() - interval '1 hour'
  )
  on conflict (content_hash) where status <> 'rejected' do nothing
  returning id
)
insert into figures (story_id, kind, chart_spec, data, is_prediction)
select id, 'comparison',
  '{"mark":"bar","encoding":{"y":{"field":"city","type":"nominal","sort":"-x","title":null},"x":{"field":"minutes","type":"quantitative","title":"Minutes"}}}',
  '[{"city":"City A","minutes":48},{"city":"City B","minutes":41},{"city":"City C","minutes":35},{"city":"City D","minutes":29},{"city":"City E","minutes":22}]',
  false
from s;
