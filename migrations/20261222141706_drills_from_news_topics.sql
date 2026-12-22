-- Drills drafted from news stories.
--
--   drills.news_topic  the news story (news_items.topic) a drill was drafted from, so the feed can
--                      link a story to its drill ("Practise this") and the drill can say what it
--                      is based on. Readable by everyone who can read the drill.
--   news_topics        one row per story the weekly job tried to draft from: how many tries, so a
--                      story that keeps failing the checks is not retried forever. Editors only.

alter table public.drills add column news_topic text
  check (news_topic ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(news_topic) <= 80);
create index drills_news_topic_idx on public.drills (news_topic) where news_topic is not null;
grant select (news_topic) on public.drills to anon, authenticated;

create table public.news_topics (
  topic           text primary key check (topic ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(topic) <= 80),
  draft_attempts  int not null default 0,
  last_attempt_at timestamptz
);
alter table public.news_topics enable row level security;
create policy "news_topics_editor_select" on public.news_topics for select to authenticated
  using ((select private.is_editor()));
grant select on public.news_topics to authenticated;
