-- Security hardening.
--
-- drill_reviews: reviewed_by and reviewed_at are set by the database, not the client. Before, an
-- editor could send any user id as reviewed_by; an update also kept the first reviewer's name and time.
--
-- submit_drill_answer: a signed-in caller may record at most 30 answers a minute. Every recorded
-- answer is a row, and a Basic-plan backend pauses when it hits its storage allowance, so one script
-- in a loop could take the app offline. Over the limit the call fails with SQLSTATE PT429, which the
-- Data API returns as HTTP 429. Guests write nothing, so they aren't counted.

create function private.stamp_drill_review() returns trigger
  language plpgsql set search_path = ''
  as $$
  begin
    new.reviewed_by := (select auth.uid());
    new.reviewed_at := now();
    return new;
  end;
  $$;
revoke execute on function private.stamp_drill_review() from public;

create trigger drill_reviews_stamp before insert or update on public.drill_reviews
  for each row execute function private.stamp_drill_review();

create or replace function public.submit_drill_answer(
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
  if v_uid is not null and (
    select count(*) from public.attempts a
     where a.user_id = v_uid and a.created_at > now() - interval '1 minute'
  ) >= 30 then
    raise exception 'too many answers; wait a minute' using errcode = 'PT429';
  end if;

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

create index attempts_user_created_idx on public.attempts (user_id, created_at desc);
