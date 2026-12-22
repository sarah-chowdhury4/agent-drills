-- The study path (docs/GAME_DESIGN.md, Decisions, Dec 17): consent and role -> pre-test (5 items,
-- no feedback) -> the same 3 drills for everyone -> post-test (the other set) -> 2 optional
-- feedback questions -> results. Set A or B first alternates between participants.
--
-- Scoring happens here, not in the browser: players could insert their own assessment_responses
-- (with a `correct` they chose), so that grant is revoked and answers go through
-- submit_assessment_answer, which compares them with the answer column players can't read.
-- Players also stop reading `correct` on their responses, so the tests give no feedback; they see
-- their scores through study_results() once they have finished.

-- assessment_items: the columns the seed fills from data/assessments/set-*.json
alter table public.assessment_items
  add column slug     text unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  add column position int check (position between 1 and 20),
  add column format   text check (format in ('find_line', 'approve_block')),
  add column title    text check (char_length(title) between 3 and 200);
create unique index assessment_items_set_position_idx on public.assessment_items (item_set, position);
grant select (slug, position, format, title) on public.assessment_items to authenticated;

-- assessment_responses: one answer per item, written only by submit_assessment_answer
alter table public.assessment_responses add constraint assessment_responses_one_per_item unique (user_id, item_id);
drop policy "assessment_responses_insert_own" on public.assessment_responses;
revoke insert on public.assessment_responses from authenticated;
revoke select on public.assessment_responses from authenticated;
grant select (id, user_id, item_id, phase, time_ms, created_at) on public.assessment_responses to authenticated;

-- study_sessions: one per participant; written only by the functions below
create table public.study_sessions (
  user_id         text primary key references auth."user"(id) on delete cascade,
  background      text not null check (background in ('security', 'builder', 'new')),
  first_set       text not null check (first_set in ('A', 'B')),
  consented_at    timestamptz not null default now(),
  finished_at     timestamptz,
  feedback_useful smallint check (feedback_useful between 1 and 5),
  feedback_text   text check (char_length(feedback_text) <= 500)
);
alter table public.study_sessions enable row level security;
create policy "study_sessions_select_own_or_editor" on public.study_sessions for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_editor()));
grant select on public.study_sessions to authenticated;

-- Joins the study: records consent and role, and assigns the first set (alternating A, B, A...).
-- Running it again returns the existing session unchanged.
create function public.start_study(p_background text)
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

-- Records one test answer and scores it. The phase follows from the participant's first set.
-- The post-test opens only once the pre-test is complete; nothing is accepted after finishing.
-- Returns only whether it was recorded: the tests give no feedback.
create function public.submit_assessment_answer(p_item_id bigint, p_answer jsonb, p_time_ms int)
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

  if v_item.format = 'find_line' then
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

-- The participant's own scores, once they have finished.
create function public.study_results()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when s.finished_at is null then null else jsonb_build_object(
    'pre_correct',  count(*) filter (where r.phase = 'pre' and r.correct),
    'pre_total',    count(*) filter (where r.phase = 'pre'),
    'post_correct', count(*) filter (where r.phase = 'post' and r.correct),
    'post_total',   count(*) filter (where r.phase = 'post'),
    'pre_median_ms',  percentile_cont(0.5) within group (order by r.time_ms) filter (where r.phase = 'pre'),
    'post_median_ms', percentile_cont(0.5) within group (order by r.time_ms) filter (where r.phase = 'post')
  ) end
  from public.study_sessions s
  left join public.assessment_responses r on r.user_id = s.user_id
  where s.user_id = (select auth.uid())
  group by s.finished_at;
$$;

-- Finishes the study once both tests are complete, with the two optional feedback answers.
create function public.finish_study(p_useful smallint default null, p_text text default null)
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

revoke execute on function public.start_study(text) from public, anon;
revoke execute on function public.submit_assessment_answer(bigint, jsonb, int) from public, anon;
revoke execute on function public.study_results() from public, anon;
revoke execute on function public.finish_study(smallint, text) from public, anon;
grant execute on function public.start_study(text) to authenticated;
grant execute on function public.submit_assessment_answer(bigint, jsonb, int) to authenticated;
grant execute on function public.study_results() to authenticated;
grant execute on function public.finish_study(smallint, text) to authenticated;
