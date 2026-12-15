-- Drill answers move out of the row players can read, and scoring moves into the database.
--
-- Before: drills.scenario held the answer, and players wrote attempts.correct themselves.
-- After:
--   drills.scenario         what the player sees (context, files, the request to approve or block)
--   drill_solutions         the answer, replay and lesson; editors only
--   submit_drill_answer()   checks an answer, records the attempt for a signed-in player (never for
--                           a guest) and returns the answer, replay and lesson
-- Players can no longer insert attempts directly, so a score can't be faked.

-- ---------------------------------------------------------------------------
-- drills: a stable slug so the seed can upsert hand-written drills, and narrower guest columns
alter table public.drills add column slug text unique;

revoke select on public.drills from anon;
grant select (id, slug, format, title, scenario, tool_slugs, atlas_ids, difficulty, is_hero, published_at)
  on public.drills to anon;

-- ---------------------------------------------------------------------------
-- drill_solutions: one row per drill; editors read and write, nobody else
create table public.drill_solutions (
  drill_id bigint primary key references public.drills(id) on delete cascade,
  solution jsonb not null
);
alter table public.drill_solutions enable row level security;
create policy "drill_solutions_editor_select" on public.drill_solutions for select to authenticated
  using ((select private.is_editor()));
create policy "drill_solutions_editor_insert" on public.drill_solutions for insert to authenticated
  with check ((select private.is_editor()));
create policy "drill_solutions_editor_update" on public.drill_solutions for update to authenticated
  using ((select private.is_editor())) with check ((select private.is_editor()));
create policy "drill_solutions_editor_delete" on public.drill_solutions for delete to authenticated
  using ((select private.is_editor()));
grant select, insert, update, delete on public.drill_solutions to authenticated;

-- ---------------------------------------------------------------------------
-- attempts: written only by submit_drill_answer()
drop policy "attempts_insert_own" on public.attempts;
revoke insert on public.attempts from authenticated;

-- ---------------------------------------------------------------------------
-- submit_drill_answer: the one way to answer a drill.
--   p_answer  find_line:     {"file": "<path>", "line": <1-based line>}
--             approve_block: {"choice": "approve" | "block"}
--   p_time_ms milliseconds from first render to answer (clamped to 0..1 hour)
-- Returns {"correct": bool, "recorded": bool, "solution": {...}}.
-- SECURITY DEFINER because it reads drill_solutions, which players can't. It checks the
-- caller itself: guests may answer only the approved hero drill, players only approved
-- drills, editors any drill. It records an attempt only for a signed-in caller.
create function public.submit_drill_answer(p_drill_id bigint, p_answer jsonb, p_time_ms int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid      text := (select auth.uid());
  v_format   text;
  v_solution jsonb;
  v_correct  boolean;
begin
  select d.format, s.solution
    into v_format, v_solution
    from public.drills d
    join public.drill_solutions s on s.drill_id = d.id
   where d.id = p_drill_id
     and (
       (d.status = 'approved' and (d.is_hero or v_uid is not null))
       or (v_uid is not null and private.is_editor())
     );

  if v_format is null then
    raise exception 'drill not found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_answer) is distinct from 'object' then
    raise exception 'answer must be an object' using errcode = '22023';
  end if;

  if v_format = 'find_line' then
    v_correct := (p_answer ->> 'file') = (v_solution -> 'find_line' ->> 'file')
             and (p_answer ->> 'line') = (v_solution -> 'find_line' ->> 'line');
  else
    v_correct := (p_answer ->> 'choice') = (v_solution -> 'approve_block' ->> 'correct');
  end if;
  v_correct := coalesce(v_correct, false);

  if v_uid is not null then
    insert into public.attempts (user_id, drill_id, correct, time_ms)
    values (v_uid, p_drill_id, v_correct, greatest(0, least(coalesce(p_time_ms, 0), 3600000)));
  end if;

  return jsonb_build_object('correct', v_correct, 'recorded', v_uid is not null, 'solution', v_solution);
end;
$$;

revoke execute on function public.submit_drill_answer(bigint, jsonb, int) from public;
grant execute on function public.submit_drill_answer(bigint, jsonb, int) to anon, authenticated;
