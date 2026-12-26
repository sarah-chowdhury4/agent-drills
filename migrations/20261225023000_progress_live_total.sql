-- my_progress(): also how many drills are live, so pages can show "solved out of live".
-- Live means approved and published, the same drills as the list on /drills; a drill that is taken
-- down counts in no number. New since the player_progress migration, which describes the rest:
--
--   total          drills live now
--   by_difficulty  live and solved drills per level (easy 1-2, medium 3, hard 4-5), levels with none left out
--   next           slug of the drill to play next: the sample, then the easiest not solved yet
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
