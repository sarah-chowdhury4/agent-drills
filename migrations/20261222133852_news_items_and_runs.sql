-- The daily news feed: headlines about attacks on AI coding agents and the developer tools they
-- use, collected from security news sites and research blogs by `npm run news`.
--
--   news_items  one row per article: headline, link, source and date, plus our own one-line summary,
--               the attack type and a topic that groups articles about the same incident. No
--               article text is stored. Everyone can read the relevant ones (the feed is public,
--               like the sample drill); editors can read all of them. Only the job writes.
--   news_runs   one row per run of the job: counts, estimated cost and notes. Editors only.

create table public.news_items (
  id            bigint generated always as identity primary key,
  url           text not null unique check (url ~ '^https://'),
  source        text not null check (char_length(source) between 2 and 80),
  title         text not null check (char_length(title) between 3 and 300),
  published_at  timestamptz,
  first_seen_at timestamptz not null default now(),
  -- When it happened, for sorting: the source's date, or when we first saw it if it has none.
  sort_at       timestamptz generated always as (coalesce(published_at, first_seen_at)) stored,
  -- new: waiting for the relevance check; relevant / irrelevant: checked.
  status        text not null default 'new' check (status in ('new', 'relevant', 'irrelevant')),
  summary       text check (char_length(summary) <= 300),
  attack        text check (attack in ('prompt-injection', 'poisoned-skill', 'malicious-package', 'piped-install-script', 'secret-exfiltration', 'tool-poisoning')),
  topic         text check (topic ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(topic) <= 80),
  checked_at    timestamptz
);
create index news_items_feed_idx on public.news_items (status, sort_at desc);
create index news_items_topic_idx on public.news_items (topic);
alter table public.news_items enable row level security;

create policy "news_items_anon_select_relevant" on public.news_items for select to anon
  using (status = 'relevant');
create policy "news_items_select_relevant_or_editor" on public.news_items for select to authenticated
  using (status = 'relevant' or (select private.is_editor()));
grant select (id, url, source, title, published_at, sort_at, summary, attack, topic) on public.news_items to anon;
grant select (id, url, source, title, published_at, first_seen_at, sort_at, status, summary, attack, topic, checked_at)
  on public.news_items to authenticated;

create table public.news_runs (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  ok          boolean not null default false,
  fetched     int not null default 0,
  new         int not null default 0,
  checked     int not null default 0,
  relevant    int not null default 0,
  cost_usd    numeric(10, 4) not null default 0,
  notes       text
);
create index news_runs_started_idx on public.news_runs (started_at desc);
alter table public.news_runs enable row level security;
create policy "news_runs_editor_select" on public.news_runs for select to authenticated
  using ((select private.is_editor()));
grant select on public.news_runs to authenticated;
