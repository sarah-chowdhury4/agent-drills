-- my_progress(): a year of activity for the heatmap on the profile page. Starts from the version in
-- the progress_live_total migration; only `days` changes:
--
--   days   answers per day (UTC) for today and the 370 days before it, which covers 53 weeks from
--          any weekday. Every drill answer counts, also when the drill has been taken down since:
--          what someone did on a day doesn't change afterwards.
create or replace function public.my_progress()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with live as (
    select id, slug, is_hero, difficulty, published_at,
           case when difficulty <= 2 then 'easy' when difficulty = 3 then 'medium' else 'hard' end as level
      from public.drills where status = 'approved' and published_at is not null
  ),
  mine as (
    select a.drill_id, a.correct, a.created_at, s.solution ->> 'attack' as attack
      from public.attempts a
      join live d on d.id = a.drill_id
      join public.drill_solutions s on s.drill_id = a.drill_id
     where a.user_id = (select auth.uid())
  ),
  per_drill as (
    select drill_id, attack, bool_or(correct) as solved,
           (array_agg(correct order by created_at))[1] as first_right
      from mine group by drill_id, attack
  ),
  month_drills as (
    select id from live
     where published_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
  )
  select case when (select auth.uid()) is null then null else jsonb_build_object(
    'played',    (select count(*) from per_drill),
    'solved',    (select count(*) from per_drill where solved),
    'total',     (select count(*) from live),
    'first_try', (select count(*) from per_drill where first_right),
    'by_difficulty', coalesce((
      select jsonb_agg(jsonb_build_object('level', level, 'total', total, 'solved', solved) order by easiest)
        from (select l.level, min(l.difficulty) as easiest, count(*) as total, count(*) filter (where p.solved) as solved
                from live l left join per_drill p on p.drill_id = l.id group by l.level) t
    ), '[]'::jsonb),
    'next', (
      select l.slug from live l
       where not exists (select 1 from per_drill p where p.drill_id = l.id and p.solved)
       order by l.is_hero desc, l.difficulty, l.published_at desc, l.id limit 1
    ),
    'by_attack', coalesce((
      select jsonb_agg(jsonb_build_object('attack', attack, 'played', played, 'solved', solved) order by attack)
        from (select attack, count(*) as played, count(*) filter (where solved) as solved
                from per_drill where attack is not null group by attack) t
    ), '[]'::jsonb),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', day, 'count', n) order by day)
        from (select (created_at at time zone 'utc')::date as day, count(*) as n
                from public.attempts
               where user_id = (select auth.uid())
                 and created_at >= (date_trunc('day', now() at time zone 'utc') - interval '370 days') at time zone 'utc'
               group by 1) t
    ), '[]'::jsonb),
    'month', jsonb_build_object(
      'published', (select count(*) from month_drills),
      'solved', (select count(*) from per_drill p join month_drills m on m.id = p.drill_id where p.solved)
    )
  ) end;
$$;
revoke execute on function public.my_progress() from public, anon;
grant execute on function public.my_progress() to authenticated;
