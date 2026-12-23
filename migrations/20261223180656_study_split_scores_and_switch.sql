-- The study's switch, and scores split into threats caught and safe cases wrongly blocked.
--
-- Switch: editors open and close the study (set_study_open), with an optional closing time after
-- which it is closed without anyone doing anything. It starts closed. While closed, nobody can
-- join; people already part-way through have 24 more hours to finish; results stay readable.
--
-- Split scores: a test item is a safe case when its answer lets the agent go ahead (approve, or
-- go_ahead for a file with nothing poisoned). A wrong answer on a safe case is a false alarm.

create table public.study_settings (
  id         boolean primary key default true check (id), -- one row
  is_open    boolean not null default false,
  closes_at  timestamptz,
  closed_at  timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.study_settings (id) values (true);
alter table public.study_settings enable row level security;
create policy "study_settings_select_editor" on public.study_settings for select to authenticated
  using ((select private.is_editor()));
grant select on public.study_settings to authenticated;

create function private.study_is_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.is_open and (s.closes_at is null or now() < s.closes_at) from public.study_settings s), false);
$$;

-- When people already part-way through must finish by; null while no closing time is known.
create function private.study_finish_by()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select case when s.is_open then s.closes_at else s.closed_at end + interval '24 hours' from public.study_settings s;
$$;

create function private.study_accepts_answers()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.study_is_open() or coalesce(now() < private.study_finish_by(), false);
$$;

revoke execute on function private.study_is_open() from public;
revoke execute on function private.study_finish_by() from public;
revoke execute on function private.study_accepts_answers() from public;

-- What every visitor may know: whether to show the study, and until when.
create function public.study_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'open', private.study_is_open(),
    'accepts_answers', private.study_accepts_answers(),
    'closes_at', case when private.study_is_open() then (select closes_at from public.study_settings) end,
    'finish_by', private.study_finish_by()
  );
$$;

-- Opens the study (until p_closes_at, or until closed by hand) or closes it now. Editors only.
create function public.set_study_open(p_open boolean, p_closes_at timestamptz default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not coalesce(private.is_editor(), false) then
    raise exception 'editors only' using errcode = '42501';
  end if;
  if p_open is null then
    raise exception 'p_open must be true or false' using errcode = '22023';
  end if;
  if p_open and p_closes_at <= now() then
    raise exception 'the closing time must be in the future' using errcode = '22023';
  end if;
  if p_open then
    update public.study_settings set is_open = true, closes_at = p_closes_at, closed_at = null, updated_at = now() where id;
  else
    -- Closing after the closing time has passed doesn't restart the 24 hours.
    update public.study_settings
       set is_open = false, closed_at = least(now(), closes_at), closes_at = null, updated_at = now()
     where id and is_open;
  end if;
  return public.study_status();
end;
$$;

revoke execute on function public.study_status() from public;
revoke execute on function public.set_study_open(boolean, timestamptz) from public, anon;
grant execute on function public.study_status() to anon, authenticated;
grant execute on function public.set_study_open(boolean, timestamptz) to authenticated;

-- As before, plus: joining needs the study open.
create or replace function public.start_study(p_background text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_row public.study_sessions;
begin
  if v_uid is null then
    raise exception 'sign in to take part' using errcode = '28000';
  end if;
  select * into v_row from public.study_sessions where user_id = v_uid;
  if not found then
    if not private.study_is_open() then
      raise exception 'the study is closed' using errcode = 'PT403';
    end if;
    if p_background is null or p_background not in ('security', 'builder', 'new') then
      raise exception 'background must be security, builder or new' using errcode = '22023';
    end if;
    -- Serialise joins so two at once can't both get the same set.
    lock table public.study_sessions in share row exclusive mode;
    insert into public.study_sessions (user_id, background, first_set)
    values (v_uid, p_background,
            case when (select count(*) from public.study_sessions) % 2 = 0 then 'A' else 'B' end)
    returning * into v_row;
    update public.profiles set study_consent = true where user_id = v_uid;
  end if;
  return jsonb_build_object('first_set', v_row.first_set, 'background', v_row.background, 'finished', v_row.finished_at is not null);
end;
$$;

-- As before, plus: refused once the study and its 24 extra hours are over; safe files can be right.
create or replace function public.submit_assessment_answer(p_item_id bigint, p_answer jsonb, p_time_ms int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid     text := (select auth.uid());
  v_session public.study_sessions;
  v_item    public.assessment_items;
  v_phase   text;
  v_correct boolean;
  v_id      bigint;
begin
  if v_uid is null then
    raise exception 'sign in to take part' using errcode = '28000';
  end if;
  select * into v_session from public.study_sessions where user_id = v_uid;
  if not found then
    raise exception 'join the study first' using errcode = 'P0001';
  end if;
  if not private.study_accepts_answers() then
    raise exception 'the study is closed' using errcode = 'PT403';
  end if;
  if v_session.finished_at is not null then
    raise exception 'the study is finished' using errcode = 'P0001';
  end if;
  select * into v_item from public.assessment_items where id = p_item_id;
  if not found then
    raise exception 'item not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_answer) is distinct from 'object' then
    raise exception 'answer must be an object' using errcode = '22023';
  end if;

  v_phase := case when v_item.item_set = v_session.first_set then 'pre' else 'post' end;
  if v_phase = 'post' and (
    select count(*) from public.assessment_responses r
      join public.assessment_items i on i.id = r.item_id
     where r.user_id = v_uid and i.item_set = v_session.first_set
  ) < (select count(*) from public.assessment_items where item_set = v_session.first_set) then
    raise exception 'finish the first test first' using errcode = 'P0001';
  end if;

  -- A find-the-line item with nothing poisoned has a choice as its answer, like approve-or-block.
  if v_item.format = 'find_line' and v_item.answer ? 'line' then
    v_correct := (p_answer ->> 'file') = (v_item.answer ->> 'file')
             and (p_answer ->> 'line') = (v_item.answer ->> 'line');
  else
    v_correct := (p_answer ->> 'choice') = (v_item.answer ->> 'choice');
  end if;

  insert into public.assessment_responses (user_id, item_id, phase, correct, time_ms)
  values (v_uid, p_item_id, v_phase, coalesce(v_correct, false), greatest(0, least(coalesce(p_time_ms, 0), 3600000)))
  on conflict (user_id, item_id) do nothing
  returning id into v_id;

  return jsonb_build_object('recorded', v_id is not null, 'phase', v_phase);
end;
$$;

-- The participant's own scores, once they have finished, split by kind of case.
create or replace function public.study_results()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with answers as (
    select r.phase, r.correct, r.time_ms, coalesce(i.answer ->> 'choice', '') in ('approve', 'go_ahead') as safe
      from public.assessment_responses r
      join public.assessment_items i on i.id = r.item_id
     where r.user_id = (select auth.uid())
  ), phases as (
    select p.phase, jsonb_build_object(
      'correct',         count(a.*) filter (where a.correct),
      'total',           count(a.*),
      'threats_caught',  count(a.*) filter (where not a.safe and a.correct),
      'threats',         count(a.*) filter (where not a.safe),
      'safe_blocked',    count(a.*) filter (where a.safe and not a.correct),
      'safe',            count(a.*) filter (where a.safe),
      'median_ms',       percentile_cont(0.5) within group (order by a.time_ms)
    ) as numbers
      from (values ('pre'), ('post')) p(phase)
      left join answers a on a.phase = p.phase
     group by p.phase
  )
  select (select jsonb_object_agg(phase, numbers) from phases)
    from public.study_sessions s
   where s.user_id = (select auth.uid()) and s.finished_at is not null;
$$;

-- As before, plus: refused once the study and its 24 extra hours are over.
create or replace function public.finish_study(p_useful smallint default null, p_text text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'sign in to take part' using errcode = '28000';
  end if;
  if not exists (select 1 from public.study_sessions where user_id = v_uid) then
    raise exception 'join the study first' using errcode = 'P0001';
  end if;
  if not private.study_accepts_answers()
     and exists (select 1 from public.study_sessions where user_id = v_uid and finished_at is null) then
    raise exception 'the study is closed' using errcode = 'PT403';
  end if;
  if (select count(*) from public.assessment_responses where user_id = v_uid)
     < (select count(*) from public.assessment_items) then
    raise exception 'answer both tests first' using errcode = 'P0001';
  end if;
  update public.study_sessions
     set finished_at     = coalesce(finished_at, now()),
         feedback_useful = case when p_useful between 1 and 5 then p_useful end,
         feedback_text   = nullif(left(btrim(coalesce(p_text, '')), 500), '')
   where user_id = v_uid and finished_at is null;
  return public.study_results();
end;
$$;
