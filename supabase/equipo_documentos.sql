alter table public.users add column if not exists hoja_vida_url text;
alter table public.users add column if not exists hoja_vida_nombre text;
alter table public.users add column if not exists tarjeta_url text;
alter table public.users add column if not exists tarjeta_nombre text;

drop policy if exists users_desk_admin_update on public.users;
create policy users_desk_admin_update on public.users
  for update to authenticated
  using (
    public.is_desk_admin()
    and rol in ('abogado', 'socio', 'asistente', 'contador', 'cliente', 'admin')
  )
  with check (rol in ('abogado', 'socio', 'asistente', 'contador', 'cliente', 'admin'));

drop policy if exists users_asistente_update_staff on public.users;
create policy users_asistente_update_staff on public.users
  for update to authenticated
  using (
    exists (
      select 1 from public.users u
      where u.auth_id = auth.uid() and u.rol = 'asistente'
    )
    and rol in ('abogado', 'socio', 'asistente', 'contador')
  )
  with check (rol in ('abogado', 'socio', 'asistente', 'contador'));
