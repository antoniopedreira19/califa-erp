-- 30/11/2026: contrato de freelancer vencido vira Inativo automaticamente,
-- pra QUALQUER tipo (diárias, mensal, período). Generaliza a regra que
-- antes só valia pra 'diarias' (migration 20261104200002).
--
-- Contexto: a lista de freelancers tinha 72 contratos ativos marcados como
-- "Trabalhando" com data_termino já vencida. Semanticamente o rótulo
-- mentia (contrato acabou, mas a pílula seguia verde), e o card "Contrato
-- vencido / Trabalhando sem renovação" era uma dívida permanente.
--
-- Decisão de produto (30/11/2026): vencido = Inativo, sem distinção entre
-- "encerrado manualmente" e "encerrado por vencimento". Renovação é ação
-- deliberada do usuário: clicar Trabalhando + estender data_termino.
--
-- Mecânica:
--   1. Nova função fn_encerrar_contratos_freelancer_vencidos() — igual à
--      antiga mas sem o filtro `tipo='diarias'`.
--   2. pg_cron 'freelancers_encerrar_contratos_vencidos' roda 05:00 BRT.
--   3. Trigger BEFORE INSERT: contrato criado com data_termino no passado
--      já nasce status_real=false. NÃO colocamos em UPDATE porque isso
--      bloquearia a renovação manual (clicar Trabalhando numa pílula que
--      acabou de vencer). Se o usuário clicar Trabalhando e esquecer de
--      estender a data, o cron diário corrige no dia seguinte.
--   4. Backfill: encerra os 91 contratos de qualquer tipo já vencidos.
--   5. Remove a função antiga fn_encerrar_diarias_vencidas() — agora
--      redundante com a função geral.
--
-- Mudança destrutiva (sobrescreve status_real = true -> false em 91 linhas)
-- autorizada explicitamente pelo Antonio. O trigger de histórico
-- (trg_freelancer_contrato_historico) registra cada flip com
-- alterado_por = NULL (semântica: "sistema fechou automaticamente").
--
-- Reversão: `select cron.unschedule('freelancers_encerrar_contratos_vencidos');`
-- + `drop trigger trg_freelancer_contrato_desativa_vencido on freelancer_contratos;`
-- + revisar manualmente os contratos reabertos.

begin;

-- 1) Função geral: encerra contratos de freelancer vencidos (qualquer tipo).
create or replace function public.fn_encerrar_contratos_freelancer_vencidos()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_count integer;
begin
  update public.freelancer_contratos
     set status_real = false,
         updated_at = now()
   where status_real = true
     and data_termino is not null
     and data_termino < v_hoje;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.fn_encerrar_contratos_freelancer_vencidos is
  'Rotina diária: fecha contratos de freelancer de QUALQUER tipo com data_termino < hoje (BRT). Idempotente. Retorna quantidade encerrada.';

-- 2) Troca o cron antigo (só diárias) pelo novo (todos os tipos).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'freelancers_encerrar_diarias_vencidas') then
    perform cron.unschedule('freelancers_encerrar_diarias_vencidas');
  end if;
  if exists (select 1 from cron.job where jobname = 'freelancers_encerrar_contratos_vencidos') then
    perform cron.unschedule('freelancers_encerrar_contratos_vencidos');
  end if;
end$$;

select cron.schedule(
  'freelancers_encerrar_contratos_vencidos',
  '0 8 * * *',
  $$select public.fn_encerrar_contratos_freelancer_vencidos();$$
);

-- 3) Trigger BEFORE INSERT: contrato criado com data_termino no passado
--    já nasce inativo. Cobertura de importação/edição manual com data velha.
create or replace function public.fn_contrato_freelancer_desativa_se_vencido()
returns trigger
language plpgsql
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.status_real is true
     and new.data_termino is not null
     and new.data_termino < v_hoje then
    new.status_real := false;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_freelancer_contrato_desativa_vencido on public.freelancer_contratos;
create trigger trg_freelancer_contrato_desativa_vencido
  before insert on public.freelancer_contratos
  for each row
  execute function public.fn_contrato_freelancer_desativa_se_vencido();

-- 4) Backfill: encerra os contratos de qualquer tipo que já estão vencidos.
select public.fn_encerrar_contratos_freelancer_vencidos() as encerrados_no_backfill;

-- 5) Remove a função antiga (não é mais chamada por ninguém).
drop function if exists public.fn_encerrar_diarias_vencidas();

commit;
