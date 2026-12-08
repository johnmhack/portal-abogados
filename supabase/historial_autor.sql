alter table public.tasks
  add column if not exists creado_por uuid references public.users(id) on delete set null;

alter table public.documents
  add column if not exists creado_por uuid references public.users(id) on delete set null;

create index if not exists tasks_creado_por_idx on public.tasks (creado_por);
create index if not exists documents_creado_por_idx on public.documents (creado_por);
