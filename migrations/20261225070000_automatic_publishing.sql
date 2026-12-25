-- Automatic publishing: the weekly job publishes a drafted drill once it passes the job's checks and
-- a second AI review (jobs/generate/review.mjs). No person has to approve it first.
--
--   drill_checks          one row per drill the job drafted: what the automatic review decided and
--                         why. "published" went live by itself, "held" waits at /editor. Editors read
--                         it; only the job (service_role) writes it.
--   generate_runs.published   how many of a run's drafts were published at once
--
-- Unpublishing needs nothing new: an editor may already update a drill, and players only ever see
-- status = 'approved'. Players' answers stay, because the drill row stays.

create table public.drill_checks (
  drill_id   bigint primary key references public.drills(id) on delete cascade,
  outcome    text not null check (outcome in ('published', 'held')),
  reasons    text[] not null default '{}',
  model_id   text,
  checked_at timestamptz not null default now(),
  check (outcome = 'published' or cardinality(reasons) > 0)
);
alter table public.drill_checks enable row level security;
create policy "drill_checks_editor_select" on public.drill_checks for select to authenticated
  using ((select private.is_editor()));
revoke all on public.drill_checks from anon, authenticated;
grant select on public.drill_checks to authenticated;

alter table public.generate_runs add column published int not null default 0;
