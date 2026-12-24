-- Study length and habits.
--
-- Length: everyone answers the same core questions (positions 1-7) first in each test, so all
-- results can be compared. People who choose the long session answer 5 more after them (8-12).
--
-- Habits: two more optional questions at the end, on the same scale: how often someone reads
-- security articles about their coding tools, and how often they would do a short drill.

alter table public.study_sessions
  add column length         text not null default 'short' check (length in ('short', 'long')),
  add column habit_articles text check (habit_articles in ('never', 'monthly', 'weekly', 'daily')),
  add column habit_drills   text check (habit_drills in ('never', 'monthly', 'weekly', 'daily'));

-- The last question position in a session of this length.
create function private.study_last_position(p_length text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_length when 'long' then 12 else 7 end;
$$;
revoke execute on function private.study_last_position(text) from public;

-- As before, plus the length. Replaced, not overloaded: calls without a length still work.
drop function public.start_study(text);
create function public.start_study(p_background text, p_length text default 'short')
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
    if p_length is null or p_length not in ('short', 'long') then
      raise exception 'length must be short or long' using errcode = '22023';
    end if;
    -- Serialise joins so two at once can't both get the same set. Each length alternates A and B
    -- on its own, so both are balanced.
    lock table public.study_sessions in share row exclusive mode;
    insert into public.study_sessions (user_id, background, length, first_set)
    values (v_uid, p_background, p_length,
            case when (select count(*) from public.study_sessions s where s.length = p_length) % 2 = 0 then 'A' else 'B' end)
    returning * into v_row;
    update public.profiles set study_consent = true where user_id = v_uid;
  end if;
  return jsonb_build_object('first_set', v_row.first_set, 'background', v_row.background, 'length', v_row.length, 'finished', v_row.finished_at is not null);
end;
$$;
revoke execute on function public.start_study(text, text) from public, anon;
grant execute on function public.start_study(text, text) to authenticated;

-- As before, plus: only questions in this person's session count and are accepted.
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
  v_last    int;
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
  v_last := private.study_last_position(v_session.length);
  select * into v_item from public.assessment_items where id = p_item_id and position <= v_last;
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
  ) < (select count(*) from public.assessment_items where item_set = v_session.first_set and position <= v_last) then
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

-- As before, plus the habits. Unknown answers are stored as unanswered, like the rating.
drop function public.finish_study(smallint, text);
create function public.finish_study(
  p_useful         smallint default null,
  p_text           text default null,
  p_habit_articles text default null,
  p_habit_drills   text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid     text := (select auth.uid());
  v_session public.study_sessions;
begin
  if v_uid is null then
    raise exception 'sign in to take part' using errcode = '28000';
  end if;
  select * into v_session from public.study_sessions where user_id = v_uid;
  if not found then
    raise exception 'join the study first' using errcode = 'P0001';
  end if;
  if not private.study_accepts_answers() and v_session.finished_at is null then
    raise exception 'the study is closed' using errcode = 'PT403';
  end if;
  if (select count(*) from public.assessment_responses where user_id = v_uid)
     < (select count(*) from public.assessment_items where position <= private.study_last_position(v_session.length)) then
    raise exception 'answer both tests first' using errcode = 'P0001';
  end if;
  update public.study_sessions
     set finished_at     = now(),
         feedback_useful = case when p_useful between 1 and 5 then p_useful end,
         feedback_text   = nullif(left(btrim(coalesce(p_text, '')), 500), ''),
         habit_articles  = case when p_habit_articles in ('never', 'monthly', 'weekly', 'daily') then p_habit_articles end,
         habit_drills    = case when p_habit_drills in ('never', 'monthly', 'weekly', 'daily') then p_habit_drills end
   where user_id = v_uid and finished_at is null;
  return public.study_results();
end;
$$;
revoke execute on function public.finish_study(smallint, text, text, text) from public, anon;
grant execute on function public.finish_study(smallint, text, text, text) to authenticated;
