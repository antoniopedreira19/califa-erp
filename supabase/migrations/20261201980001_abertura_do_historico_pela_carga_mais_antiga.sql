-- =============================================================================
-- 20261201980001 — A abertura do histórico pela carga mais antiga da conta
-- (decisão 211; 01/12/2026)
-- =============================================================================
-- O Extrato antes do início (extrato_antes_do_inicio) e o Extrato do histórico
-- (historico_extrato_da_conta) somam ao histórico da planilha o "saldo de
-- abertura": o saldo da planilha antes da carga mais antiga. A regra pegava a
-- primeira linha de abertura que existisse, de qualquer carga. Numa conta cujo
-- histórico começa do zero dentro da 1ª carga (aberta em 2024), a 1ª carga não
-- tem linha de abertura para ela; a regra pegava então a abertura do 3T (o
-- saldo de 30/06/2026) e a somava por cima de todo o histórico desde 2024, que
-- já leva a esse saldo. O valor contava duas vezes: Santander GoCrazy
-- R$ 8.093,42, Santander Hitlab R$ 51.511,48, BB GoCrazy R$ 47.918,59 e BB
-- Americas R$ 215.026,86 (o Paypal tinha abertura zero).
--
-- Regra nova (Tiago, 01/12/2026: "Sim, corrigir"): a abertura é a da carga de
-- período mais antiga em que a conta aparece, com linha de abertura ou com
-- movimento. Sem linha de abertura nessa carga, a conta começou do zero nela, e
-- a abertura é zero. Conta que só aparece no 3T continua com a abertura do 3T.
--
-- Só muda o cálculo; nenhum dado é alterado. A auxiliar não fica exposta ao
-- authenticated: só as duas funções (SECURITY DEFINER) a chamam.
-- =============================================================================

create or replace function public._historico_abertura_da_conta(p_conta_bancaria_id uuid, p_tenant_id uuid)
returns numeric
language sql
stable
set search_path to 'public'
as $$
  with primeira as (
    select c.id
      from public.historico_cargas c
     where c.tenant_id = p_tenant_id
       and c.situacao = 'ativa'
       and c.tipo = 'periodo'
       and (exists (select 1 from public.historico_saldos s
                     where s.carga_id = c.id and s.conta_bancaria_id = p_conta_bancaria_id and s.abertura)
            or exists (select 1 from public.historico_movimentos m
                        where m.carga_id = c.id and m.conta_bancaria_id = p_conta_bancaria_id))
     order by c.periodo_de, c.created_at
     limit 1
  )
  select coalesce((
    select s.saldo_planilha
      from public.historico_saldos s
      join primeira p on p.id = s.carga_id
     where s.conta_bancaria_id = p_conta_bancaria_id and s.abertura
     order by s.mes
     limit 1), 0);
$$;

revoke all on function public._historico_abertura_da_conta(uuid, uuid) from public, anon, authenticated;

comment on function public._historico_abertura_da_conta(uuid, uuid) is
  'Saldo de abertura do histórico da planilha: o da carga de período mais antiga em que a conta aparece; zero quando ela começa do zero nessa carga (decisão 211, 01/12/2026).';
