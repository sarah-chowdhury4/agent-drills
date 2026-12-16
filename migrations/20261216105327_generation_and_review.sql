-- M4: drafting drills with Bedrock, and the editor review queue.
--
-- generate_runs   one row per run of jobs/generate: model, counts, tokens and cost (editors read)
-- drill_reviews   the editor's note on a drill, e.g. why it was rejected (editors only)
-- source_items.draft_attempts   how many runs tried to draft from this item; the job skips an
--                 item after two failed tries so one bad item can't use the budget every week
-- drills.editor_notes is no longer readable by players: authenticated users get every drills
-- column except it. Review notes live in drill_reviews instead.

create table public.generate_runs (
  id            bigint generated always as identity primary key,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  ok            boolean,
  model_id      text not null,
  tried         int not null default 0,
  drafted       int not null default 0,
  rejected      int not null default 0,
  failed        int not null default 0,
  input_tokens  bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_usd      numeric(10, 4) not null default 0,
  notes         text
);
alter table public.generate_runs enable row level security;
create policy "generate_runs_editor_select" on public.generate_runs for select to authenticated
  using ((select private.is_editor()));
grant select on public.generate_runs to authenticated;

create table public.drill_reviews (
  drill_id    bigint primary key references public.drills(id) on delete cascade,
  note        text not null default '',
  reviewed_by text default auth.uid() references auth."user"(id) on delete set null,
  reviewed_at timestamptz not null default now()
);
alter table public.drill_reviews enable row level security;
create policy "drill_reviews_editor_select" on public.drill_reviews for select to authenticated
  using ((select private.is_editor()));
create policy "drill_reviews_editor_insert" on public.drill_reviews for insert to authenticated
  with check ((select private.is_editor()));
create policy "drill_reviews_editor_update" on public.drill_reviews for update to authenticated
  using ((select private.is_editor())) with check ((select private.is_editor()));
grant select, insert, update on public.drill_reviews to authenticated;

alter table public.source_items add column draft_attempts int not null default 0;

-- Players read approved drills; none of them needs the editor's notes.
revoke select on public.drills from authenticated;
grant select (id, slug, source_item_id, format, title, scenario, explanation, tool_slugs, atlas_ids,
              difficulty, status, is_hero, published_at, created_at)
  on public.drills to authenticated;
