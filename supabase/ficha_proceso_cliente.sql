-- Datos del proceso que el cliente puede ver de SUS casos:
-- abogado, juzgado, ciudad y partes. No abre la ficha de otros usuarios.

create or replace function public.ficha_proceso_cliente(p_case_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_client uuid := public.my_client_id();
  v_abogado text;
  v_juzgado text;
  v_ciudad text;
  v_partes jsonb;
  v_case_ciudad text;
  v_juzgado_id uuid;
  v_abogado_id uuid;
begin
  if v_client is null or p_case_id is null then
    return null;
  end if;

  select c.ciudad, c.juzgado_id, c.abogado_id
    into v_case_ciudad, v_juzgado_id, v_abogado_id
  from public.cases c
  where c.id = p_case_id
    and c.client_id = v_client;

  if not found then
    return null;
  end if;

  select nullif(trim(concat(u.nombre, ' ', coalesce(u.apellido, ''))), '')
    into v_abogado
  from public.users u
  where u.id = v_abogado_id;

  select j.nombre, j.ciudad
    into v_juzgado, v_ciudad
  from public.juzgados j
  where j.id = v_juzgado_id;

  v_ciudad := coalesce(nullif(trim(v_case_ciudad), ''), nullif(trim(v_ciudad), ''));

  select coalesce(jsonb_agg(jsonb_build_object(
    'nombre', coalesce(
      nullif(trim(cp.nombre), ''),
      nullif(trim(concat(cl.nombre, ' ', coalesce(cl.apellido, ''))), ''),
      'Sin nombre'
    ),
    'calidad', cp.calidad,
    'es_nuestro_cliente', cp.es_nuestro_cliente
  ) order by cp.creado_en), '[]'::jsonb)
    into v_partes
  from public.case_parties cp
  left join public.clients cl on cl.id = cp.client_id
  where cp.case_id = p_case_id;

  return jsonb_build_object(
    'abogado', v_abogado,
    'juzgado', v_juzgado,
    'ciudad', v_ciudad,
    'partes', v_partes
  );
end;
$$;

revoke all on function public.ficha_proceso_cliente(uuid) from public;
grant execute on function public.ficha_proceso_cliente(uuid) to authenticated;
