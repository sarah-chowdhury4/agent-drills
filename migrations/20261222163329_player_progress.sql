-- my_progress(): the signed-in player's own profile numbers, in one call.
-- Mastery by attack type needs each drill's attack, which lives in drill_solutions (players can't
-- read it: it would give answers away), so this SECURITY DEFINER function returns only totals for
-- the caller's own attempts on approved drills, never a solution.
--
--   played / solved   distinct approved drills answered / answered right at least once
--   first_try         distinct drills whose earliest answer was right
--   by_attack         the same per attack type, for the mastery map
--   days              answers per day over the last 84 days (UTC), for the activity grid
--   month             approved drills published this calendar month (UTC) and how many of them
--                     the player has solved: "you're current with N of M this month"
create function public.my_progress()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select a.drill_id, a.correct, a.created_at, s.solution ->> 'attack' as attack
      from public.attempts a
      join public.drills d on d.id = a.drill_id and d.status = 'approved'
      join public.drill_solutions s on s.drill_id = a.drill_id
     where a.user_id = (select auth.uid())
  ),
  per_drill as (
    select drill_id, attack, bool_or(correct) as solved,
           (array_agg(correct order by created_at))[1] as first_right
      from mine group by drill_id, attack
  ),
  month_drills as (
    select d.id from public.drills d
     where d.status = 'approved' and d.published_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
  )
  select case when (select auth.uid()) is null then null else jsonb_build_object(
    'played',    (select count(*) from per_drill),
    'solved',    (select count(*) from per_drill where solved),
    'first_try', (select count(*) from per_drill where first_right),
    'by_attack', coalesce((
      select jsonb_agg(jsonb_build_object('attack', attack, 'played', played, 'solved', solved) order by attack)
        from (select attack, count(*) as played, count(*) filter (where solved) as solved
                from per_drill where attack is not null group by attack) t
    ), '[]'::jsonb),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', day, 'count', n) order by day)
        from (select (created_at at time zone 'utc')::date as day, count(*) as n
                from mine where created_at > now() - interval '84 days' group by 1) t
    ), '[]'::jsonb),
    'month', jsonb_build_object(
      'published', (select count(*) from month_drills),
      'solved', (select count(*) from per_drill p join month_drills m on m.id = p.drill_id where p.solved)
    )
  ) end;
$$;
revoke execute on function public.my_progress() from public, anon;
grant execute on function public.my_progress() to authenticated;
