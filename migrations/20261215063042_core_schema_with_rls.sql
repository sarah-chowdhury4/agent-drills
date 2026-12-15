-- core schema with rls
-- Tables, grants, row level security and policies for AgentDrills (M1).
-- Roles: every signed-in user is a player; editors are set by `npm run set-editor`,
-- which writes profiles.role as service_role. No client can change a role.

-- ---------------------------------------------------------------------------
-- profiles: one row per user, created by the app at first sign-in
create table public.profiles (
  user_id       text primary key default auth.uid() references auth."user"(id) on delete cascade,
  role          text not null default 'player' check (role in ('player', 'editor')),
  study_consent boolean not null default false,
  created_at    timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- Editor check used by policies. SECURITY DEFINER so a policy on profiles can call it
-- without recursing; it lives in a private schema the Data API does not serve, and it
-- only answers for the caller's own id.
create schema private;
create function private.is_editor() returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select exists (
      select 1 from public.profiles p
      where p.user_id = (select auth.uid()) and p.role = 'editor'
    )
  $$;
revoke execute on function private.is_editor() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_editor() to authenticated;

create policy "profiles_select_own_or_editor" on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_editor()));
create policy "profiles_insert_own" on public.profiles for insert to authenticated
  with check (user_id = (select auth.uid()) and role = 'player');
create policy "profiles_update_own" on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Column grants: a user can create their row and change their consent, never their role.
grant select on public.profiles to authenticated;
grant insert (user_id, study_consent) on public.profiles to authenticated;
grant update (study_consent) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- tools: public catalog, loaded from data/tools.json by `npm run seed`
create table public.tools (
  id   bigint generated always as identity primary key,
  kind text not null check (kind in ('agent', 'mcp_server', 'skill', 'plugin')),
  name text not null,
  slug text not null unique
);
alter table public.tools enable row level security;
create policy "tools_read_all" on public.tools for select to anon, authenticated using (true);
grant select on public.tools to anon, authenticated;

-- user_tools: which tools a user works with (owner only)
create table public.user_tools (
  user_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  tool_id bigint not null references public.tools(id) on delete cascade,
  primary key (user_id, tool_id)
);
create index user_tools_tool_idx on public.user_tools (tool_id);
alter table public.user_tools enable row level security;
create policy "user_tools_select_own" on public.user_tools for select to authenticated
  using (user_id = (select auth.uid()));
create policy "user_tools_insert_own" on public.user_tools for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "user_tools_delete_own" on public.user_tools for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, delete on public.user_tools to authenticated;
grant insert (user_id, tool_id) on public.user_tools to authenticated;

-- ---------------------------------------------------------------------------
-- source_items: advisory facts in our own words (editors and jobs only)
create table public.source_items (
  id           bigint generated always as identity primary key,
  source       text not null,
  source_id    text not null,
  url          text not null,
  published_at timestamptz,
  packages     text[] not null default '{}',
  summary      text not null,
  atlas_ids    text[] not null default '{}',
  status       text not null default 'new' check (status in ('new', 'discarded', 'drafted')),
  created_at   timestamptz not null default now(),
  unique (source, source_id)
);
alter table public.source_items enable row level security;
create policy "source_items_editor_select" on public.source_items for select to authenticated
  using ((select private.is_editor()));
create policy "source_items_editor_insert" on public.source_items for insert to authenticated
  with check ((select private.is_editor()));
create policy "source_items_editor_update" on public.source_items for update to authenticated
  using ((select private.is_editor())) with check ((select private.is_editor()));
create policy "source_items_editor_delete" on public.source_items for delete to authenticated
  using ((select private.is_editor()));
grant select, insert, update, delete on public.source_items to authenticated;

-- ---------------------------------------------------------------------------
-- drills: players see approved drills; guests see the approved hero drill; editors see all
create table public.drills (
  id             bigint generated always as identity primary key,
  source_item_id bigint references public.source_items(id) on delete set null,
  format         text not null check (format in ('find_line', 'approve_block')),
  title          text not null,
  scenario       jsonb not null,
  explanation    text not null default '',
  tool_slugs     text[] not null default '{}',
  atlas_ids      text[] not null default '{}',
  difficulty     int not null default 1 check (difficulty between 1 and 5),
  status         text not null default 'draft' check (status in ('draft', 'approved', 'rejected')),
  editor_notes   text,
  is_hero        boolean not null default false,
  published_at   timestamptz,
  created_at     timestamptz not null default now()
);
create index drills_status_idx on public.drills (status);
create index drills_source_item_idx on public.drills (source_item_id);
alter table public.drills enable row level security;
create policy "drills_guest_hero" on public.drills for select to anon
  using (status = 'approved' and is_hero);
create policy "drills_select_approved_or_editor" on public.drills for select to authenticated
  using (status = 'approved' or (select private.is_editor()));
create policy "drills_editor_insert" on public.drills for insert to authenticated
  with check ((select private.is_editor()));
create policy "drills_editor_update" on public.drills for update to authenticated
  using ((select private.is_editor())) with check ((select private.is_editor()));
create policy "drills_editor_delete" on public.drills for delete to authenticated
  using ((select private.is_editor()));
grant select on public.drills to anon;
grant select, insert, update, delete on public.drills to authenticated;

-- ---------------------------------------------------------------------------
-- attempts: a player's answers (own rows; editors can read for review)
create table public.attempts (
  id         bigint generated always as identity primary key,
  user_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  drill_id   bigint not null references public.drills(id) on delete cascade,
  correct    boolean not null,
  time_ms    int not null check (time_ms >= 0),
  created_at timestamptz not null default now()
);
create index attempts_user_idx on public.attempts (user_id);
create index attempts_drill_idx on public.attempts (drill_id);
alter table public.attempts enable row level security;
create policy "attempts_select_own_or_editor" on public.attempts for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_editor()));
create policy "attempts_insert_own" on public.attempts for insert to authenticated
  with check (user_id = (select auth.uid()));
grant select on public.attempts to authenticated;
grant insert (user_id, drill_id, correct, time_ms) on public.attempts to authenticated;

-- ---------------------------------------------------------------------------
-- assessment_items: pre/post test items. Set 'A' and 'B' test the same skills with
-- different scenarios. Players can read items but not the answer column.
create table public.assessment_items (
  id       bigint generated always as identity primary key,
  item_set text not null check (item_set in ('A', 'B')),
  skill    text not null,
  scenario jsonb not null,
  answer   jsonb not null
);
alter table public.assessment_items enable row level security;
create policy "assessment_items_read" on public.assessment_items for select to authenticated using (true);
grant select (id, item_set, skill, scenario) on public.assessment_items to authenticated;

-- assessment_responses: own rows; editors can read for the study report
create table public.assessment_responses (
  id         bigint generated always as identity primary key,
  user_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  item_id    bigint not null references public.assessment_items(id) on delete cascade,
  phase      text not null check (phase in ('pre', 'post')),
  correct    boolean not null,
  time_ms    int not null check (time_ms >= 0),
  created_at timestamptz not null default now()
);
create index assessment_responses_user_idx on public.assessment_responses (user_id);
create index assessment_responses_item_idx on public.assessment_responses (item_id);
alter table public.assessment_responses enable row level security;
create policy "assessment_responses_select_own_or_editor" on public.assessment_responses for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_editor()));
create policy "assessment_responses_insert_own" on public.assessment_responses for insert to authenticated
  with check (user_id = (select auth.uid()));
grant select on public.assessment_responses to authenticated;
grant insert (user_id, item_id, phase, correct, time_ms) on public.assessment_responses to authenticated;
