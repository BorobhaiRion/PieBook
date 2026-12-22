-- PieBook initial schema (M0). Run in Supabase SQL editor or via `supabase db push`.

create type user_role as enum ('reader', 'reporter', 'ai_reporter', 'admin');
create type story_status as enum ('draft', 'pending_review', 'published', 'rejected');
create type figure_kind as enum ('time_series', 'direct_numbers', 'forecast', 'comparison');

-- One profile per auth user
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null,
  role user_role not null default 'reader',
  reporter_verified boolean not null default false,
  created_at timestamptz not null default now()
);

-- News outlets / APIs we accept as sources
create table sources (
  id bigint generated always as identity primary key,
  name text not null,
  homepage_url text not null unique,
  trusted boolean not null default false,
  created_at timestamptz not null default now()
);

create table stories (
  id bigint generated always as identity primary key,
  author_id uuid not null references profiles(id),
  source_id bigint references sources(id),
  source_url text not null,
  title text not null,
  summary text not null,              -- written in our own words, never copied
  status story_status not null default 'draft',
  content_hash text not null,         -- normalized URL + title hash for duplicate checks
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index stories_content_hash_idx on stories (content_hash);
create index stories_feed_idx on stories (status, published_at desc);

-- Figure stored as a Vega-Lite spec so web and mobile render the same chart
create table figures (
  id bigint generated always as identity primary key,
  story_id bigint not null references stories(id) on delete cascade,
  kind figure_kind not null,
  chart_spec jsonb not null,
  data jsonb not null,                -- extracted numbers, kept for re-verification
  is_prediction boolean not null default false,
  created_at timestamptz not null default now()
);

-- AI / admin verification results
create table verifications (
  id bigint generated always as identity primary key,
  story_id bigint not null references stories(id) on delete cascade,
  verifier text not null,             -- model name or admin id
  passed boolean not null,
  reasons text,
  created_at timestamptz not null default now()
);

create table votes (
  user_id uuid not null references profiles(id) on delete cascade,
  story_id bigint not null references stories(id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (user_id, story_id)
);

-- Row level security: public can read published content; writes need auth.
alter table profiles enable row level security;
alter table sources enable row level security;
alter table stories enable row level security;
alter table figures enable row level security;
alter table verifications enable row level security;
alter table votes enable row level security;

create policy "profiles readable" on profiles for select using (true);
create policy "own profile update" on profiles for update using (auth.uid() = id)
  with check (role = (select role from profiles where id = auth.uid()));  -- can't self-promote

create policy "sources readable" on sources for select using (true);

create policy "published stories readable" on stories for select
  using (status = 'published' or author_id = auth.uid());
create policy "verified reporters insert" on stories for insert
  with check (
    author_id = auth.uid() and exists (
      select 1 from profiles p where p.id = auth.uid()
        and p.role in ('reporter', 'ai_reporter', 'admin') and p.reporter_verified
    )
  );

create policy "figures of visible stories" on figures for select
  using (exists (select 1 from stories s where s.id = story_id
    and (s.status = 'published' or s.author_id = auth.uid())));

create policy "votes readable" on votes for select using (true);
create policy "own votes" on votes for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
