create or replace function public.avisar_termino_al_guardar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  titulo text;
  clase text;
  hoy date := (timezone('America/Bogota', now()))::date;
  hay_pdf boolean := false;
  fila jsonb := to_jsonb(new);
begin
  if new.fecha_termino is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.fecha_termino is not distinct from new.fecha_termino then
    return new;
  end if;
  if new.fecha_termino < hoy then
    return new;
  end if;
  if tg_table_name = 'tasks' then
    if coalesce((fila ->> 'completado')::boolean, false) then
      return new;
    end if;
    titulo := coalesce(fila ->> 'titulo', 'Tarea');
    clase := 'Tarea';
    select exists (
      select 1 from public.documents d
      where d.task_id = new.id
        and (coalesce(d.nombre, '') ilike '%.pdf' or coalesce(d.tipo_documento, '') ilike '%pdf%')
    ) into hay_pdf;
  elsif tg_table_name = 'case_stages' then
    if coalesce(fila ->> 'estado', '') in ('completado', 'omitido') then
      return new;
    end if;
    titulo := coalesce(fila ->> 'nombre', 'Etapa');
    clase := 'Etapa';
    select exists (
      select 1 from public.documents d
      where d.stage_id = new.id
        and d.task_id is null
        and (coalesce(d.nombre, '') ilike '%.pdf' or coalesce(d.tipo_documento, '') ilike '%pdf%')
    ) into hay_pdf;
  else
    return new;
  end if;

  if not hay_pdf then
    return new;
  end if;

  perform public.enviar_aviso_termino(new.case_id, new.id, tg_table_name, titulo, new.fecha_termino, clase);
  return new;
end;
$$;

drop trigger if exists tasks_aviso_termino on public.tasks;
create trigger tasks_aviso_termino
  after insert or update of fecha_termino on public.tasks
  for each row execute function public.avisar_termino_al_guardar();

drop trigger if exists etapas_aviso_termino on public.case_stages;
create trigger etapas_aviso_termino
  after insert or update of fecha_termino on public.case_stages
  for each row execute function public.avisar_termino_al_guardar();
