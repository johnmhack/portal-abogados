alter table public.case_stages
  add column if not exists notas_en timestamptz;

update public.case_stages
set notas_en = creado_en
where notas_en is null
  and nullif(trim(notas), '') is not null;
