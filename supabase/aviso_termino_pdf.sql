grant select, update on public.tasks to service_role;
grant select, update on public.case_stages to service_role;
grant select on public.documents to service_role;

alter table public.tasks
  add column if not exists aviso_alta_para date,
  add column if not exists aviso_pdf_para date,
  add column if not exists termino_puesto_en timestamptz;

alter table public.case_stages
  add column if not exists aviso_alta_para date,
  add column if not exists aviso_pdf_para date,
  add column if not exists termino_puesto_en timestamptz;

create or replace function public.marcar_termino_nuevo()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if new.fecha_termino is not null then
      new.termino_puesto_en := now();
      new.aviso_alta_para := null;
      new.aviso_pdf_para := null;
    end if;
    return new;
  end if;
  if new.fecha_termino is distinct from old.fecha_termino then
    new.termino_puesto_en := case when new.fecha_termino is null then null else now() end;
    new.aviso_alta_para := null;
    new.aviso_pdf_para := null;
    new.aviso_3d_para := null;
    new.aviso_vence_para := null;
  end if;
  return new;
end;
$$;

create or replace function public.enviar_aviso_termino(
  p_case_id uuid,
  p_registro_id uuid,
  p_tabla text,
  p_titulo text,
  p_fecha date,
  p_clase text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform net.http_post(
    url := 'https://mlujhiryxpmyxgwmshtr.supabase.co/functions/v1/notify-document',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_service_role'),
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_service_role')
    ),
    body := jsonb_build_object(
      'aviso_termino', true,
      'case_id', p_case_id,
      'registro_id', p_registro_id,
      'tabla', p_tabla,
      'titulo', p_titulo,
      'fecha', p_fecha,
      'clase', p_clase
    ),
    timeout_milliseconds := 20000
  );
end;
$$;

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

create or replace function public.avisar_termino_al_subir_pdf()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  hoy date := (timezone('America/Bogota', now()))::date;
  es_pdf boolean := coalesce(new.nombre, '') ilike '%.pdf' or coalesce(new.tipo_documento, '') ilike '%pdf%';
  tarea public.tasks%rowtype;
  etapa public.case_stages%rowtype;
begin
  if not es_pdf then
    return new;
  end if;

  if new.task_id is not null then
    select * into tarea from public.tasks where id = new.task_id;
    if not found or tarea.fecha_termino is null or tarea.fecha_termino < hoy then
      return new;
    end if;
    if coalesce(tarea.completado, false) then
      return new;
    end if;
    if tarea.aviso_alta_para is not distinct from tarea.fecha_termino then
      return new;
    end if;
    perform public.enviar_aviso_termino(
      tarea.case_id, tarea.id, 'tasks', coalesce(tarea.titulo, 'Tarea'), tarea.fecha_termino, 'Tarea'
    );
    return new;
  end if;

  if new.stage_id is not null then
    select * into etapa from public.case_stages where id = new.stage_id;
    if not found or etapa.fecha_termino is null or etapa.fecha_termino < hoy then
      return new;
    end if;
    if etapa.estado in ('completado', 'omitido') then
      return new;
    end if;
    if etapa.aviso_alta_para is not distinct from etapa.fecha_termino then
      return new;
    end if;
    perform public.enviar_aviso_termino(
      etapa.case_id, etapa.id, 'case_stages', coalesce(etapa.nombre, 'Etapa'), etapa.fecha_termino, 'Etapa'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_marcar_termino on public.tasks;
create trigger tasks_marcar_termino
  before insert or update of fecha_termino on public.tasks
  for each row execute function public.marcar_termino_nuevo();

drop trigger if exists etapas_marcar_termino on public.case_stages;
create trigger etapas_marcar_termino
  before insert or update of fecha_termino on public.case_stages
  for each row execute function public.marcar_termino_nuevo();

drop trigger if exists tasks_aviso_termino on public.tasks;
create trigger tasks_aviso_termino
  after insert or update of fecha_termino on public.tasks
  for each row execute function public.avisar_termino_al_guardar();

drop trigger if exists etapas_aviso_termino on public.case_stages;
create trigger etapas_aviso_termino
  after insert or update of fecha_termino on public.case_stages
  for each row execute function public.avisar_termino_al_guardar();

drop trigger if exists documents_aviso_termino_pdf on public.documents;
create trigger documents_aviso_termino_pdf
  after insert on public.documents
  for each row execute function public.avisar_termino_al_subir_pdf();

do $$
declare
  jid bigint;
begin
  select jobid into jid from cron.job where jobname = 'aviso-termino-pendiente';
  if jid is not null then
    perform cron.unschedule(jid);
  end if;
end $$;

select cron.schedule(
  'aviso-termino-pendiente',
  '* * * * *',
  $job$
  select public.enviar_aviso_termino(p.case_id, p.id, p.tabla, p.titulo, p.fecha_termino, p.clase)
  from (
    select t.case_id, t.id, 'tasks'::text as tabla, coalesce(t.titulo, 'Tarea') as titulo, t.fecha_termino, 'Tarea'::text as clase
    from public.tasks t
    where t.fecha_termino is not null
      and t.fecha_termino >= (timezone('America/Bogota', now()))::date
      and coalesce(t.completado, false) = false
      and t.aviso_alta_para is null
      and t.termino_puesto_en is not null
      and t.termino_puesto_en < now() - interval '2 minutes'
      and not exists (
        select 1 from public.documents d
        where d.task_id = t.id
          and (coalesce(d.nombre, '') ilike '%.pdf' or coalesce(d.tipo_documento, '') ilike '%pdf%')
      )
    union all
    select s.case_id, s.id, 'case_stages'::text, coalesce(s.nombre, 'Etapa'), s.fecha_termino, 'Etapa'::text
    from public.case_stages s
    where s.fecha_termino is not null
      and s.fecha_termino >= (timezone('America/Bogota', now()))::date
      and coalesce(s.estado, '') not in ('completado', 'omitido')
      and s.aviso_alta_para is null
      and s.termino_puesto_en is not null
      and s.termino_puesto_en < now() - interval '2 minutes'
      and not exists (
        select 1 from public.documents d
        where d.stage_id = s.id
          and d.task_id is null
          and (coalesce(d.nombre, '') ilike '%.pdf' or coalesce(d.tipo_documento, '') ilike '%pdf%')
      )
  ) p;
  $job$
);
