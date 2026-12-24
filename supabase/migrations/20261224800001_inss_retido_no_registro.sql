-- =============================================================================
-- 20261224800001 — INSS retido de fornecedores: o registro (decisão 361)
-- =============================================================================
-- Pedido do Tiago em 24/12/2026: no acerto do financeiro apareceram notas de
-- fornecedor com INSS retido (11%, cessão de mão de obra: vigilância) e o
-- sistema só aceitava ISS, PIS, COFINS, CSLL e IRRF como imposto retido. A
-- decisão 125 tinha deixado o INSS de fora "por enquanto" (D6 1a); a 141 §7
-- (01/12/2026) pôs o INSS retido só como imposto avulso do Fiscal.
--
-- A reforma tributária (EC 132/2023, LC 214/2025) troca PIS, COFINS, ISS,
-- ICMS e IPI por CBS, IBS e Imposto Seletivo; a retenção previdenciária do
-- art. 31 da Lei 8.212/1991 continua.
--
-- Mudança ADITIVA, sem tocar em dado existente:
--   1. as três tabelas de retenção passam a aceitar 'INSS':
--      `pedidos_compra_retencoes` (aprovação da PP), `contas_avulsas_retencoes`
--      (lançamento avulso, recorrência e folha) e `baixas_retencoes` (o que
--      foi de fato retido na baixa);
--   2. `fiscal_aprovacoes.tributo` aceita 'INSS_RET' (a guia do INSS retido
--      passa a nascer na Apuração; `impostos_a_pagar` já aceitava desde a
--      20261201960001);
--   3. as funções que conferem a lista de impostos retidos passam a aceitar
--      'INSS'. Só a lista muda: o corpo de cada função é o que está no banco
--      na hora da aplicação, lido de `pg_get_functiondef`, para não
--      sobrescrever alteração de outra frente com uma cópia velha.
--
-- Fica como está: `emitir_faturamento` (a retenção que o CLIENTE faz na nossa
-- nota não ganha INSS nesta entrega) e a regra da folha "Colaborador do
-- Simples: só o ISS é retido".
-- =============================================================================

alter table public.pedidos_compra_retencoes drop constraint if exists chk_pp_retencao_imposto;
alter table public.pedidos_compra_retencoes add constraint chk_pp_retencao_imposto
  check (imposto = any (array['ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF', 'INSS']));

alter table public.contas_avulsas_retencoes drop constraint if exists chk_avulsa_retencao_imposto;
alter table public.contas_avulsas_retencoes add constraint chk_avulsa_retencao_imposto
  check (imposto = any (array['ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF', 'INSS', 'NAO_DESTRINCHADO']));

alter table public.baixas_retencoes drop constraint if exists chk_baixa_retencao_imposto;
alter table public.baixas_retencoes add constraint chk_baixa_retencao_imposto
  check (imposto = any (array['ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF', 'INSS', 'NAO_DESTRINCHADO']));

alter table public.fiscal_aprovacoes drop constraint if exists fiscal_aprovacoes_tributo_check;
alter table public.fiscal_aprovacoes add constraint fiscal_aprovacoes_tributo_check
  check (tributo = any (array['ISS', 'PIS', 'COFINS', 'IRPJ', 'CSLL', 'ISS_RET', 'CSRF', 'IRRF', 'IOF', 'INSS_RET']));

-- As funções: a lista ('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF') ganha 'INSS'.
-- A função que não tiver a lista como esperado para a migration (não se
-- aplica nada pela metade); a que já tiver o INSS fica como está.
do $migration$
declare
  v_antiga constant text := $lista$('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF')$lista$;
  v_nova   constant text := $lista$('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF', 'INSS')$lista$;
  v_nome   text;
  v_qtd    int;
  v_f      record;
  v_def    text;
begin
  foreach v_nome in array array[
    '_retencoes_total',
    'registrar_nf_da_pp',
    'registrar_notas_fiscais_da_pp',
    'salvar_documentos_da_conta_avulsa',
    'registrar_nf_e_retencoes_da_folha',
    'registrar_nfs_e_retencoes_da_folha'
  ] loop
    select count(*) into v_qtd
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_nome;
    if v_qtd <> 1 then
      raise exception 'Esperava uma função public.% e achei %.', v_nome, v_qtd;
    end if;
    select p.oid into v_f
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_nome;
    v_def := pg_get_functiondef(v_f.oid);
    if position(v_nova in v_def) > 0 then
      continue;
    end if;
    if position(v_antiga in v_def) = 0 then
      raise exception 'A função public.% não tem a lista de impostos retidos esperada.', v_nome;
    end if;
    execute replace(v_def, v_antiga, v_nova);
  end loop;
end
$migration$;

comment on constraint chk_pp_retencao_imposto on public.pedidos_compra_retencoes is
  'Decisão 361: o INSS retido (Lei 8.212/1991, art. 31) entra ao lado de ISS, PIS, COFINS, CSLL e IRRF.';
