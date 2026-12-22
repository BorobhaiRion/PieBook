-- Openly licensed sources the worker reads (worker/piebook/opendata.py).
insert into sources (name, homepage_url, host, trusted) values
  ('US Treasury', 'https://fiscaldata.treasury.gov', 'treasury.gov', true),
  ('Frankfurter', 'https://frankfurter.dev', 'frankfurter.dev', true),
  ('Humanitarian Data Exchange', 'https://data.humdata.org', 'humdata.org', true),
  ('Uppsala Conflict Data Program', 'https://ucdp.uu.se', 'ucdp.uu.se', true),
  ('UNHCR', 'https://www.unhcr.org', 'unhcr.org', true),
  ('Epoch AI', 'https://epoch.ai', 'epoch.ai', true),
  -- Only this address: anyone can publish on the rest of github.com.
  ('GitHub Innovation Graph', 'https://innovationgraph.github.com', 'innovationgraph.github.com', true),
  ('VoteHub', 'https://votehub.com', 'votehub.com', true)
on conflict do nothing;
