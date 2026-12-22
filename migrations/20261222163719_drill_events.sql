-- drill_events: what a signed-in player did inside a drill between answers, for the study and for
-- improving drills. Answers stay in attempts (scored on the server); these rows only describe the
-- path: opened the app, checked or acted first, rewound, saw a hint, which files they opened, and
-- whether they read the debrief to the end.
--
-- Players insert only their own rows, for drills they can see, with a fixed set of kinds and a small
-- detail object. A trigger caps each player at 300 events an hour (PT429, like answers), so a loop
-- can't fill the table. Players read their own rows; editors read all. Nobody updates or deletes.
create table public.drill_events (
  id         bigint generated always as identity primary key,
  user_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  drill_id   bigint not null references public.drills(id) on delete cascade,
  kind       text not null check (kind in (
               'opened', 'checked', 'acted_first', 'went_ahead', 'rewound', 'hint_shown',
               'file_viewed', 'debrief_finished', 'debrief_replayed')),
  detail     jsonb check (detail is null or (jsonb_typeof(detail) = 'object' and octet_length(detail::text) <= 300)),
  created_at timestamptz not null default now()
);
create index drill_events_user_time_idx on public.drill_events (user_id, created_at);
create index drill_events_drill_idx on public.drill_events (drill_id);

alter table public.drill_events enable row level security;
create policy "drill_events_select_own_or_editor" on public.drill_events for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_editor()));
-- The drills subquery runs under the player's own RLS, so drafts they can't see are refused.
create policy "drill_events_insert_own" on public.drill_events for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.drills d where d.id = drill_id));
grant select on public.drill_events to authenticated;
grant insert (drill_id, kind, detail) on public.drill_events to authenticated;

create function private.cap_drill_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.drill_events
       where user_id = new.user_id and created_at > now() - interval '1 hour') >= 300 then
    raise exception 'too many events; wait a while' using errcode = 'PT429';
  end if;
  return new;
end;
$$;
revoke execute on function private.cap_drill_events() from public;
create trigger drill_events_cap before insert on public.drill_events
  for each row execute function private.cap_drill_events();
