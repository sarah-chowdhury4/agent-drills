-- drill_reading: name sub-techniques in full. ATLAS stores a sub-technique's name on its own
-- ("Indirect"), so prefix its parent's ("LLM Prompt Injection: Indirect"). Otherwise unchanged.
create or replace function public.drill_reading(p_drill_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'techniques', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id,
               'name', case when p.name is not null then p.name || ': ' || t.name else t.name end,
               'url', t.url) order by t.id)
        from public.atlas_techniques t
        left join public.atlas_techniques p on p.id = t.parent_id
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
