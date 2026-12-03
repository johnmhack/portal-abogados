-- Plantilla de Insolvencia Persona Natural.
-- Solo cambia las etapas de esa plantilla. Los casos ya creados conservan las suyas.
-- Si un caso tenía en las notas el texto genérico de la plantilla, se deja en blanco
-- para que el informe no lo muestre como una actuación propia.

do $$
declare
  v_template uuid;
begin
  select tmpl.id into v_template
  from public.process_templates tmpl
  join public.process_types pt on pt.id = tmpl.process_type_id
  where pt.nombre = 'Insolvencia Persona Natural'
  limit 1;

  if v_template is null then
    raise exception 'No existe la plantilla de Insolvencia Persona Natural';
  end if;

  if exists (
    select 1
    from public.template_stages ts
    where ts.template_id = v_template
      and ts.orden = 1
      and ts.nombre = 'Verificación de requisitos y procedencia'
  ) then
    return;
  end if;

  update public.case_stages cs
  set notas = null
  from public.template_stages ts
  where cs.template_stage_id = ts.id
    and ts.template_id = v_template
    and btrim(coalesce(cs.notas, '')) = btrim(coalesce(ts.descripcion, ''));

  update public.case_stages cs
  set template_stage_id = null
  from public.template_stages ts
  where cs.template_stage_id = ts.id
    and ts.template_id = v_template;

  delete from public.template_stages where template_id = v_template;

  insert into public.template_stages (template_id, nombre, descripcion, orden)
  values
    (v_template, 'Verificación de requisitos y procedencia', 'Estudio de la situación económica del deudor, cesación de pagos, obligaciones y cumplimiento de los requisitos legales.', 1),
    (v_template, 'Elaboración y presentación de la solicitud', 'Preparación de la solicitud, relación de acreedores, inventario de bienes, obligaciones, causas de insolvencia y propuesta de pago.', 2),
    (v_template, 'Designación del conciliador y revisión', 'Designación del conciliador y verificación de los requisitos de la solicitud. Subsanación, si es necesaria.', 3),
    (v_template, 'Aceptación de la solicitud', 'Admisión del trámite de negociación de deudas y fijación de fecha para audiencia.', 4),
    (v_template, 'Notificación a los acreedores', 'Comunicación a los acreedores relacionados por el deudor y demás actuaciones de convocatoria.', 5),
    (v_template, 'Audiencia de negociación de deudas', 'Instalación de audiencia, revisión de reparos jurídicos a la aceptación, presentación de acreencias y discusión de las obligaciones.', 6),
    (v_template, 'Presentación y trámite de objeciones', 'Discusión de existencia, naturaleza, cuantía y prelación de los créditos. Si no hay conciliación, remisión al juez civil competente para resolverlas.', 7),
    (v_template, 'Negociación de la propuesta de pago', 'Presentación de propuestas y contrapropuestas entre el deudor y sus acreedores.', 8),
    (v_template, 'Celebración del acuerdo de pago', 'Aprobación del acuerdo conforme a las mayorías legales y aceptación expresa del deudor.', 9),
    (v_template, 'Formalización y cumplimiento del acuerdo', 'Suscripción del acuerdo, cumplimiento de cuotas y obligaciones pactadas, y seguimiento a los pagos.', 10),
    (v_template, 'Terminación del procedimiento', 'Finalización por cumplimiento del acuerdo o, si fracasa la negociación o se presenta incumplimiento no subsanado, apertura de la liquidación patrimonial cuando corresponda.', 11);
end $$;

select ts.orden, ts.nombre, ts.descripcion
from public.template_stages ts
join public.process_templates tmpl on tmpl.id = ts.template_id
join public.process_types pt on pt.id = tmpl.process_type_id
where pt.nombre = 'Insolvencia Persona Natural'
order by ts.orden;
