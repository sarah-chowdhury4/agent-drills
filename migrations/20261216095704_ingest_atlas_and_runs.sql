-- M3: what the ingest job (npm run ingest) writes.
--   source_items    + kind, ecosystem, severity, cwe_ids, facts and atlas_suggested. Facts only:
--                   structured fields plus a summary we generate, never the advisory's own text.
--                   atlas_suggested holds ATLAS IDs the job suggests; an editor confirms them
--                   into atlas_ids.
--   atlas_techniques  MITRE ATLAS techniques (ID, name, parent, tactics), from the official file.
--   ingest_runs     one row per source per run: the counts the job logs, and where the next
--                   run starts.
-- All three are written by the job as service_role. Editors read them; players never do.

-- ---------------------------------------------------------------------------
alter table public.source_items
  add column kind            text not null default 'vulnerability' check (kind in ('vulnerability', 'malware')),
  add column ecosystem       text,
  add column severity        text,
  add column cwe_ids         text[] not null default '{}',
  add column facts           jsonb not null default '{}',
  add column atlas_suggested text[] not null default '{}';
create index source_items_published_idx on public.source_items (published_at desc);
create index source_items_status_idx on public.source_items (status);

-- ---------------------------------------------------------------------------
create table public.atlas_techniques (
  id          text primary key check (id ~ '^AML\.T[0-9]{4}(\.[0-9]{3})?$'),
  name        text not null,
  parent_id   text,
  tactic_ids  text[] not null default '{}',
  url         text not null,
  version     text not null,
  updated_at  timestamptz not null default now()
);
alter table public.atlas_techniques enable row level security;
create policy "atlas_techniques_editor_select" on public.atlas_techniques for select to authenticated
  using ((select private.is_editor()));
grant select on public.atlas_techniques to authenticated;

-- ---------------------------------------------------------------------------
create table public.ingest_runs (
  id           bigint generated always as identity primary key,
  source       text not null,
  since        timestamptz not null,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  ok           boolean not null default false,
  fetched      int not null default 0,
  relevant     int not null default 0,
  new          int not null default 0,
  skipped      int not null default 0,
  notes        text
);
create index ingest_runs_source_idx on public.ingest_runs (source, started_at desc);
alter table public.ingest_runs enable row level security;
create policy "ingest_runs_editor_select" on public.ingest_runs for select to authenticated
  using ((select private.is_editor()));
grant select on public.ingest_runs to authenticated;
