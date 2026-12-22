-- Openly licensed sources the worker reads (worker/piebook/official.py and feeds.py).
insert into sources (name, homepage_url, host, trusted) values
  ('Eurostat', 'https://ec.europa.eu/eurostat', 'ec.europa.eu', true),
  ('US Geological Survey', 'https://www.usgs.gov', 'usgs.gov', true),
  ('European Central Bank', 'https://www.ecb.europa.eu', 'ecb.europa.eu', true),
  ('Global Voices', 'https://globalvoices.org', 'globalvoices.org', true)
on conflict do nothing;
