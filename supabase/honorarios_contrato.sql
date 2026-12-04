-- Contrato de honorarios adjunto a cada caso.
alter table public.honorarios
  add column if not exists contrato_url text;

alter table public.honorarios
  add column if not exists contrato_nombre text;
