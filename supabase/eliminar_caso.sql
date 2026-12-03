-- Permite borrar un caso junto con lo que lo bloquea:
-- documentos, tareas, actuaciones, mensajes y etapas.
-- Audiencias, partes y honorarios ya se van en cascada con el caso.
-- Solo quien ya puede eliminar el caso (admin o su abogado, nunca el asistente).

create or replace function public.eliminar_caso(p_case_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_case_id is null then
    raise exception 'Falta el caso';
  end if;

  if not exists (select 1 from public.cases where id = p_case_id) then
    raise exception 'No se encontró el caso';
  end if;

  if not (
    public.is_admin()
    or (
      exists (
        select 1 from public.cases
        where id = p_case_id and abogado_id = public.my_user_id()
      )
      and not public.is_asistente()
    )
  ) then
    raise exception 'No tiene permiso para eliminar este caso';
  end if;

  delete from public.documents
  where case_id = p_case_id
     or task_id in (select id from public.tasks where case_id = p_case_id);

  delete from public.tasks where case_id = p_case_id;
  delete from public.events where case_id = p_case_id;
  delete from public.messages where case_id = p_case_id;
  delete from public.case_stages where case_id = p_case_id;

  delete from public.notifications
  where link_tipo = 'caso' and link_id = p_case_id;

  delete from public.cases where id = p_case_id;
end;
$$;

revoke all on function public.eliminar_caso(uuid) from public;
grant execute on function public.eliminar_caso(uuid) to authenticated;
