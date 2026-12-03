-- Recordatorios de audiencias.
-- Un correo al entrar en los próximos 3 días y otro al entrar en las últimas 24 horas.
-- El reloj corre cada hora, aunque nadie tenga el portal abierto.

alter table public.audiencias
  add column if not exists aviso_3d_para timestamptz,
  add column if not exists aviso_24h_para timestamptz;

grant select, update on public.audiencias to service_role;
grant select on public.cases to service_role;
grant select on public.clients to service_role;

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- La clave avisos_service_role vive en Vault y no se guarda en este archivo.
-- El reloj la usa para llamar la función avisos-audiencias.
do $$
declare
  jid bigint;
begin
  select jobid into jid from cron.job where jobname = 'avisos-audiencias';
  if jid is not null then
    perform cron.unschedule(jid);
  end if;
end $$;

select cron.schedule(
  'avisos-audiencias',
  '0 * * * *',
  $job$
  select net.http_post(
    url := 'https://mlujhiryxpmyxgwmshtr.supabase.co/functions/v1/avisos-audiencias',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_service_role'),
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_service_role')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $job$
);
