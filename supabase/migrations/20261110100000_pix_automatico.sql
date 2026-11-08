-- Pix Automático: autorização de débito recorrente guardada na matrícula.
-- Sem mudar o enum payment_method: quem usa Pix Automático continua com forma 'pix'; o que o distingue é ter autorização.
alter table public.enrollments
  add column if not exists pix_automatic_authorization_id text,
  add column if not exists pix_automatic_status text;

alter table public.enrollments drop constraint if exists enrollments_pix_automatic_status_check;
alter table public.enrollments
  add constraint enrollments_pix_automatic_status_check
  check (pix_automatic_status is null or pix_automatic_status in ('aguardando','ativa','recusada','cancelada','expirada'));

create unique index if not exists enrollments_pix_automatic_auth_uidx
  on public.enrollments (pix_automatic_authorization_id)
  where pix_automatic_authorization_id is not null;
