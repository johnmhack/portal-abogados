-- Plantilla de Restitución de Tierras.
-- Crea el tipo de proceso y sus etapas si todavía no existen.
-- Los casos ya creados no se modifican.

do $$
declare
  v_type uuid;
  v_template uuid;
begin
  select id into v_type
  from public.process_types
  where nombre = 'Restitución de Tierras'
  limit 1;

  if v_type is null then
    insert into public.process_types (nombre, modulo, descripcion)
    values (
      'Restitución de Tierras',
      'Víctimas',
      'Trámite de restitución de tierras: vinculación, etapa administrativa ante la URT, etapa judicial y cumplimiento de la sentencia.'
    )
    returning id into v_type;
  end if;

  select id into v_template
  from public.process_templates
  where process_type_id = v_type
  limit 1;

  if v_template is null then
    insert into public.process_templates (process_type_id, nombre, descripcion, activo)
    values (
      v_type,
      'Restitución de Tierras',
      'Etapas del trámite de restitución de tierras.',
      true
    )
    returning id into v_template;
  end if;

  if exists (
    select 1
    from public.template_stages
    where template_id = v_template
      and orden = 1
      and nombre = 'Firma del contrato de prestación de servicios'
  ) then
    return;
  end if;

  update public.case_stages cs
  set template_stage_id = null
  from public.template_stages ts
  where cs.template_stage_id = ts.id
    and ts.template_id = v_template;

  delete from public.template_stages where template_id = v_template;

  insert into public.template_stages (template_id, nombre, descripcion, orden)
  values
    (v_template, 'Firma del contrato de prestación de servicios', 'Etapa preliminar – Vinculación del cliente', 1),
    (v_template, 'Otorgamiento y firma del poder', 'Etapa preliminar – Vinculación del cliente', 2),
    (v_template, 'Recolección de documentos y pruebas', 'Etapa preliminar – Vinculación del cliente', 3),
    (v_template, 'Estudio jurídico inicial del caso', 'Etapa preliminar – Vinculación del cliente', 4),
    (v_template, 'Identificación jurídica y catastral del inmueble', 'Etapa preliminar – Vinculación del cliente', 5),
    (v_template, 'Organización del expediente del cliente', 'Etapa preliminar – Vinculación del cliente', 6),
    (v_template, 'Presentación de solicitud ante la Unidad de Restitución de Tierras', 'Etapa preliminar – Vinculación del cliente', 7),

    (v_template, 'Radicación de la solicitud de restitución', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 8),
    (v_template, 'Asignación de número de radicado', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 9),
    (v_template, 'Estudio preliminar de la solicitud', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 10),
    (v_template, 'Verificación de requisitos legales', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 11),
    (v_template, 'Verificación de microfocalización', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 12),
    (v_template, 'Comunicación de inicio del estudio formal', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 13),
    (v_template, 'Requerimiento de información o documentación adicional', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 14),
    (v_template, 'Respuesta a requerimientos de la URT', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 15),
    (v_template, 'Recolección y práctica de pruebas', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 16),
    (v_template, 'Caracterización del solicitante y núcleo familiar', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 17),
    (v_template, 'Identificación jurídica, física y catastral del predio', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 18),
    (v_template, 'Análisis de contexto y situación de abandono o despojo', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 19),
    (v_template, 'Valoración jurídica y probatoria', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 20),
    (v_template, 'Decisión sobre inclusión en el RTDAF', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 21),
    (v_template, 'Notificación del acto administrativo', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 22),
    (v_template, 'Interposición de recursos administrativos, cuando procedan', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 23),
    (v_template, 'Respuesta a recursos y decisión definitiva', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 24),
    (v_template, 'Expedición de constancia o certificación de inscripción en el RTDAF', 'Fase I. Etapa administrativa – Unidad de Restitución de Tierras (URT)', 25),

    (v_template, 'Elaboración de la demanda judicial', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 26),
    (v_template, 'Presentación de la demanda de restitución de tierras', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 27),
    (v_template, 'Reparto y asignación del despacho judicial', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 28),
    (v_template, 'Estudio de admisibilidad', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 29),
    (v_template, 'Auto inadmisorio, si corresponde', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 30),
    (v_template, 'Subsanación de la demanda', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 31),
    (v_template, 'Auto admisorio de la demanda', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 32),
    (v_template, 'Inscripción de la demanda y medidas cautelares', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 33),
    (v_template, 'Notificación a terceros determinados', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 34),
    (v_template, 'Emplazamiento de terceros indeterminados', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 35),
    (v_template, 'Intervención del Ministerio Público', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 36),
    (v_template, 'Presentación de oposiciones', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 37),
    (v_template, 'Contestación y pronunciamiento frente a oposiciones', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 38),
    (v_template, 'Reconocimiento de opositores', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 39),
    (v_template, 'Decreto de pruebas', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 40),
    (v_template, 'Práctica de pruebas', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 41),
    (v_template, 'Presentación de memoriales y solicitudes probatorias', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 42),
    (v_template, 'Cierre de la etapa probatoria', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 43),
    (v_template, 'Remisión del expediente al Tribunal Superior, cuando existan opositores reconocidos', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 44),
    (v_template, 'Estudio del expediente por el Tribunal, cuando corresponda', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 45),
    (v_template, 'Sentencia judicial de única instancia', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 46),
    (v_template, 'Notificación de la sentencia', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 47),
    (v_template, 'Consulta, cuando legalmente proceda', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 48),
    (v_template, 'Recurso extraordinario de revisión, cuando proceda', 'Fase II. Etapa judicial – Jurisdicción especializada en restitución de tierras', 49),

    (v_template, 'Ejecutoria de la sentencia', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 50),
    (v_template, 'Expedición de oficios y comunicaciones judiciales', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 51),
    (v_template, 'Inscripción de la sentencia en la Oficina de Registro de Instrumentos Públicos', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 52),
    (v_template, 'Cancelación de antecedentes registrales ordenados', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 53),
    (v_template, 'Formalización del derecho de propiedad, cuando corresponda', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 54),
    (v_template, 'Coordinación de entrega material del inmueble', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 55),
    (v_template, 'Diligencia de entrega material del predio', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 56),
    (v_template, 'Cumplimiento de órdenes de protección', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 57),
    (v_template, 'Cumplimiento de órdenes de reparación integral', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 58),
    (v_template, 'Implementación de proyectos productivos, cuando corresponda', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 59),
    (v_template, 'Seguimiento a las entidades responsables', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 60),
    (v_template, 'Solicitudes de cumplimiento de órdenes judiciales', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 61),
    (v_template, 'Requerimientos por incumplimiento', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 62),
    (v_template, 'Incidentes y medidas judiciales por incumplimiento, cuando procedan', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 63),
    (v_template, 'Verificación de restitución material y jurídica', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 64),
    (v_template, 'Cierre y archivo del proceso', 'Fase III. Etapa postfallo – Cumplimiento de la sentencia', 65);
end $$;

select ts.orden, ts.nombre, ts.descripcion
from public.template_stages ts
join public.process_templates tmpl on tmpl.id = ts.template_id
join public.process_types pt on pt.id = tmpl.process_type_id
where pt.nombre = 'Restitución de Tierras'
order by ts.orden;
