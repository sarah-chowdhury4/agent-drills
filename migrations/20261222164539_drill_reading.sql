-- "Read more" for a drill: links from trusted data only, never from model output.
--
-- drill_reading(p_drill_id) returns the drill's MITRE ATLAS technique pages (from atlas_techniques,
-- ingested from ATLAS itself) and, for a drill drafted from an advisory, the advisory's own URL and
-- CWE ids (from source_items, ingested from OSV/GitHub). Players can't read either table, so this
-- SECURITY DEFINER function returns only those links, and only for a drill the caller may see: the
-- same rule as the drills policies (guests: the approved sample drill; players: approved drills;
-- editors: all). Any other drill returns null. Only https links are returned.
--
-- The hand-checked explainers per attack type are in data/explainers.json, shown by the app.
-- drill_events gains 'read_more_opened' (detail: { url }) so the study can see reading.
create function public.drill_reading(p_drill_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'techniques', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'url', t.url) order by t.id)
        from public.atlas_techniques t
       where t.id = any (d.atlas_ids) and t.url like 'https://atlas.mitre.org/%'
    ), '[]'::jsonb),
    'advisory', (
      select jsonb_build_object('url', s.url, 'source', s.source, 'cwe_ids', coalesce(to_jsonb(s.cwe_ids), '[]'::jsonb))
        from public.source_items s
       where s.id = d.source_item_id and s.url like 'https://%'
    )
  )
  from public.drills d
  where d.id = p_drill_id
    and ((d.status = 'approved' and ((select auth.uid()) is not null or d.is_hero)) or (select private.is_editor()));
$$;
revoke execute on function public.drill_reading(bigint) from public;
grant execute on function public.drill_reading(bigint) to anon, authenticated;

alter table public.drill_events drop constraint drill_events_kind_check;
alter table public.drill_events add constraint drill_events_kind_check check (kind in (
  'opened', 'checked', 'acted_first', 'went_ahead', 'rewound', 'hint_shown',
  'file_viewed', 'debrief_finished', 'debrief_replayed', 'read_more_opened'));
