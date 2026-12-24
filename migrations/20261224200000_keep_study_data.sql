-- Deleting an account keeps its study data, without the person's identity.
--
-- Every table with a user_id deletes its rows with the account. Before the site deletes an account
-- (app/account/delete), it calls keep_study_data(), which moves what the study report needs into one
-- study_kept row under a random ID. Nothing links that ID to the account: no email, name or user_id.
-- Everything else about the person goes with the account.
--
-- It is a move, not a copy, in one transaction: if deleting the account then fails, nothing is lost
-- or counted twice, and trying again finishes the job. Deleting a user any other way (the AWS CLI)
-- doesn't call it, so that still erases the study data too.

create table public.study_kept (
  participant_id uuid primary key default gen_random_uuid(),
  session        jsonb not null,               -- the study_sessions row, without user_id
  practised      boolean not null,             -- answered any drill before joining
  responses      jsonb not null default '[]',  -- test answers: item_id, phase, correct, time_ms
  attempts       jsonb not null default '[]',  -- study drill answers after joining
  events         jsonb not null default '[]',  -- study drill activity after joining
  later          jsonb not null default '[]'   -- times of any drill answers in the 7 days after finishing
);
-- For the study report only (service_role): no grants or policies for people, editors included.
alter table public.study_kept enable row level security;
revoke all on public.study_kept from public, anon, authenticated;
grant select, insert, delete on public.study_kept to service_role;

create function public.keep_study_data(p_user_id text, p_study_drills text[])
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_s public.study_sessions;
begin
  select * into v_s from public.study_sessions where user_id = p_user_id for update;
  if not found then
    return false;
  end if;
  insert into public.study_kept (session, practised, responses, attempts, events, later)
  select
    to_jsonb(v_s) - 'user_id',
    exists (select 1 from public.attempts a where a.user_id = p_user_id and a.created_at < v_s.consented_at),
    coalesce((
      select jsonb_agg(jsonb_build_object('item_id', r.item_id, 'phase', r.phase, 'correct', r.correct, 'time_ms', r.time_ms) order by r.id)
        from public.assessment_responses r where r.user_id = p_user_id
    ), '[]'),
    coalesce((
      select jsonb_agg(jsonb_build_object('drill_id', a.drill_id, 'correct', a.correct, 'try_number', a.try_number,
                                          'checked_first', a.checked_first, 'created_at', a.created_at) order by a.id)
        from public.attempts a join public.drills d on d.id = a.drill_id
       where a.user_id = p_user_id and d.slug = any (p_study_drills) and a.created_at >= v_s.consented_at
    ), '[]'),
    coalesce((
      select jsonb_agg(jsonb_build_object('drill_id', e.drill_id, 'kind', e.kind, 'detail', e.detail, 'created_at', e.created_at) order by e.id)
        from public.drill_events e join public.drills d on d.id = e.drill_id
       where e.user_id = p_user_id and d.slug = any (p_study_drills) and e.created_at >= v_s.consented_at
    ), '[]'),
    coalesce((
      select jsonb_agg(a.created_at order by a.id) from public.attempts a
       where a.user_id = p_user_id and a.created_at between v_s.finished_at and v_s.finished_at + interval '7 days'
    ), '[]');
  delete from public.assessment_responses where user_id = p_user_id;
  delete from public.study_sessions where user_id = p_user_id;
  return true;
end;
$$;
revoke execute on function public.keep_study_data(text, text[]) from public, anon, authenticated;
grant execute on function public.keep_study_data(text, text[]) to service_role;

-- As before, except that A and B keep alternating when participants delete their accounts.
create or replace function public.start_study(p_background text, p_length text default 'short')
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
            case when ((select count(*) from public.study_sessions s where s.length = p_length)
                     + (select count(*) from public.study_kept k where k.session ->> 'length' = p_length)) % 2 = 0 then 'A' else 'B' end)
    returning * into v_row;
    update public.profiles set study_consent = true where user_id = v_uid;
  end if;
  return jsonb_build_object('first_set', v_row.first_set, 'background', v_row.background, 'length', v_row.length, 'finished', v_row.finished_at is not null);
end;
$$;
