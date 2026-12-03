-- Decisão 295: GP dispensa a faixa de 'envio rejeitado' na página do job. Padrão espelhado de freelas_notificacoes_dismissed.

create table if not exists public.jobs_envio_rejeicao_dismiss (
  envio_id      uuid not null references public.jobs_envio_faturamento(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  dismissed_at  timestamptz not null default now(),
  primary key (envio_id, user_id)
);

create index idx_dismiss_envio on public.jobs_envio_rejeicao_dismiss (envio_id);

alter table public.jobs_envio_rejeicao_dismiss enable row level security;

create policy sel_dismiss_proprio on public.jobs_envio_rejeicao_dismiss
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy ins_dismiss_proprio on public.jobs_envio_rejeicao_dismiss
  for insert to authenticated
  with check (user_id = (select auth.uid()));

grant select, insert on public.jobs_envio_rejeicao_dismiss to authenticated;

comment on table public.jobs_envio_rejeicao_dismiss is
  'Decisão 295: cada usuário dispensa individualmente a faixa de envio rejeitado na página do job.';
