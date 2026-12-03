-- Decisão 295: envio para faturamento rejeitável por financeiro/admin.
-- Quebra a trava do Tiago de 31/08/2026 (revogada em 03/12/2026).

alter table public.jobs_envio_faturamento
  add column rejeitado_em timestamptz,
  add column rejeitado_por uuid references public.profiles(id) on delete set null,
  add column motivo_rejeicao text,
  add constraint chk_envio_rejeicao_coerente
    check (
      (rejeitado_em is null and rejeitado_por is null and motivo_rejeicao is null)
      or (rejeitado_em is not null and rejeitado_por is not null and motivo_rejeicao is not null
          and length(trim(motivo_rejeicao)) >= 10)
    );

create index idx_envio_rejeitado
  on public.jobs_envio_faturamento (job_id)
  where rejeitado_em is not null;

comment on column public.jobs_envio_faturamento.rejeitado_em is
  'Decisão 295: financeiro/admin pode rejeitar o envio antes da NF emitida. '
  'Soft-delete: linhas com este campo preenchido saem da fila e reabrem as '
  'portas do envio (errata, consumo de save, trava por valor). O lado Novo '
  'Faturamento (dec. 265) NÃO é tocado por esta rejeição.';

-- Permitir reenvio após rejeição: os UNIQUE indexes atuais impedem um
-- segundo envio do mesmo job (ou do mesmo job+mês). Depois de rejeitar o
-- GP precisa poder reenviar, então os unique passam a ignorar linhas
-- soft-deletadas.
drop index if exists public.uniq_envio_faturamento_job_sem_mes;
drop index if exists public.uniq_envio_faturamento_job_mes;

create unique index uniq_envio_faturamento_job_sem_mes
  on public.jobs_envio_faturamento (job_id)
  where mes is null and rejeitado_em is null;

create unique index uniq_envio_faturamento_job_mes
  on public.jobs_envio_faturamento (job_id, mes)
  where mes is not null and rejeitado_em is null;
