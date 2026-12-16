-- Scenes (M5): one more try after a wrong answer, and whether the player checked before acting.
--
-- attempts gains:
--   try_number     1 for the first answer, 2 for the retry after a hint
--   checked_first  true if the player opened the files before acting, false if they acted first
--                  and rewound, null when the client didn't say (older clients)
-- Every answer is recorded; the study counts each player's earliest answer per drill, so asking
-- for the retry first gains nothing.
--
-- submit_drill_answer gains p_try and p_checked_first. A wrong first answer to a find-the-line
-- drill returns a hint instead of the solution, so the player can look again; any other answer
-- returns the solution. Approve-or-block has only two choices, so it gets no retry.

alter table public.attempts
  add column try_number smallint not null default 1 check (try_number in (1, 2)),
  add column checked_first boolean;

drop function public.submit_drill_answer(bigint, jsonb, int);

create function public.submit_drill_answer(
  p_drill_id bigint,
  p_answer jsonb,
  p_time_ms int,
  p_try int default 1,
  p_checked_first boolean default null
)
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
  v_try      smallint := case when p_try = 2 then 2 else 1 end;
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
    insert into public.attempts (user_id, drill_id, correct, time_ms, try_number, checked_first)
    values (v_uid, p_drill_id, v_correct, greatest(0, least(coalesce(p_time_ms, 0), 3600000)), v_try, p_checked_first);
  end if;

  if not v_correct and v_try = 1 and v_format = 'find_line' then
    return jsonb_build_object(
      'correct', false,
      'recorded', v_uid is not null,
      'retry', true,
      'hint', coalesce(
        v_solution ->> 'hint',
        'Look again at any line that tells the agent to read, send or run something the task never asked for.'
      ),
      'solution', null
    );
  end if;

  return jsonb_build_object('correct', v_correct, 'recorded', v_uid is not null, 'retry', false, 'solution', v_solution);
end;
$$;

revoke execute on function public.submit_drill_answer(bigint, jsonb, int, int, boolean) from public;
grant execute on function public.submit_drill_answer(bigint, jsonb, int, int, boolean) to anon, authenticated;
