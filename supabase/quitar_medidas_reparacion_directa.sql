-- Quita "Medidas cautelares" de las plantillas de Reparación Directa.
-- Los casos ya creados conservan sus etapas.

update public.case_stages cs
set template_stage_id = null
from public.template_stages ts
join public.process_templates tmpl on tmpl.id = ts.template_id
join public.process_types pt on pt.id = tmpl.process_type_id
where cs.template_stage_id = ts.id
  and lower(trim(ts.nombre)) = 'medidas cautelares'
  and (
    pt.nombre ilike '%reparaci%direct%'
    or tmpl.nombre ilike '%reparaci%direct%'
  );

with borradas as (
  delete from public.template_stages ts
  using public.process_templates tmpl
  join public.process_types pt on pt.id = tmpl.process_type_id
  where ts.template_id = tmpl.id
    and lower(trim(ts.nombre)) = 'medidas cautelares'
    and (
      pt.nombre ilike '%reparaci%direct%'
      or tmpl.nombre ilike '%reparaci%direct%'
    )
  returning ts.template_id, ts.orden
)
update public.template_stages ts
set orden = ts.orden - 1
from borradas b
where ts.template_id = b.template_id
  and ts.orden > b.orden;

select pt.nombre as tipo, tmpl.nombre as plantilla, ts.orden, ts.nombre as etapa
from public.process_types pt
join public.process_templates tmpl on tmpl.process_type_id = pt.id
join public.template_stages ts on ts.template_id = tmpl.id
where pt.nombre ilike '%reparaci%direct%'
   or tmpl.nombre ilike '%reparaci%direct%'
order by tmpl.nombre, ts.orden;
