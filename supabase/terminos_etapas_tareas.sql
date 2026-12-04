alter table public.tasks add column if not exists fecha_termino date;
alter table public.tasks add column if not exists aviso_3d_para date;
alter table public.tasks add column if not exists aviso_vence_para date;

alter table public.case_stages add column if not exists fecha_termino date;
alter table public.case_stages add column if not exists aviso_3d_para date;
alter table public.case_stages add column if not exists aviso_vence_para date;

create index if not exists tasks_fecha_termino_idx on public.tasks(fecha_termino);
create index if not exists case_stages_fecha_termino_idx on public.case_stages(fecha_termino);
