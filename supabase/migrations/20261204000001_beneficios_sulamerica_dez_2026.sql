-- Migration: atualização do catálogo SulAmérica — novos valores vigentes a
-- partir de dezembro/2026.
--
-- Fonte: planilha SulAmérica recebida pela California em 2026-12-04.
--   ESPECIAL 100 - Apartamento  → nome no sistema: "SulAmerica Especial"
--   DIRETO NACIONAL - Apartamento → nome no sistema: "SulAmerica Direto"
--
-- Ambos os planos usam modelo `faixa_etaria`, IOF 0%, rateio empresa 60%.
-- Nenhum desses parâmetros muda — só o valor por faixa.
--
-- Escopo: só tenant Agência California prod
-- (d2a02c10-9c7e-4157-8dd5-84bbf5a7044c). Sandbox/outros tenants intocados.
--
-- =============================================================================
-- Valores ANTIGOS (preservados aqui no comentário porque beneficio_faixas_preco
-- não tem coluna de vigência — esse histórico se perderia sem este registro):
-- =============================================================================
--
-- SulAmerica Direto (vigente até 2026-11):
--   Faixa      Valor
--   0-18       400,08
--   19-23      500,10
--   24-28      620,12
--   29-33      688,34
--   34-38      736,54
--   39-43      854,37
--   44-48    1.021,31
--   49-53    1.196,98
--   54-58    1.425,02
--   59+      2.400,43
--
-- SulAmerica Especial (vigente até 2026-11):
--   Faixa      Valor
--   0-18       482,13
--   19-23      602,66
--   24-28      747,29
--   29-33      829,50
--   34-38      887,56
--   39-43    1.029,57
--   44-48    1.230,75
--   49-53    1.442,43
--   54-58    1.717,24
--   59+      2.892,69
--
-- =============================================================================
-- Valores NOVOS (vigentes a partir desta migration = dez/2026 em diante):
-- =============================================================================
--
-- SulAmerica Direto:
--   0-18       365,47
--   19-23      456,84
--   24-28      566,48
--   29-33      628,80
--   34-38      672,82
--   39-43      780,46
--   44-48      932,96
--   49-53    1.093,43
--   54-58    1.301,74
--   59+      2.192,77
--
-- SulAmerica Especial:
--   0-18       440,42
--   19-23      550,53
--   24-28      682,65
--   29-33      757,75
--   34-38      810,79
--   39-43      940,51
--   44-48    1.124,29
--   49-53    1.317,66
--   54-58    1.568,69
--   59+      2.642,45
--
-- =============================================================================
-- Efeito operacional:
-- =============================================================================
--
-- Nov/26 (0 rascunho PJ, folha fechada): INTOCADA. A trava `status='rascunho'`
-- da RPC ressincronizar_salarios_pj impede qualquer alteração em linhas
-- enviadas/aprovadas/pagas. O snapshot `beneficio_fechamento_linha` de nov/26
-- também não muda (tabela imutável por design — sem policy de UPDATE).
--
-- Dez/26 (176 linhas rascunho PJ): depois desta migration o RH clica
-- "Atualizar folha" no card PJ de dez/26. A RPC lê o catálogo novo via
-- fn_beneficios_custo_mensal e recalcula `desconto_beneficios` de cada
-- linha rascunho. Como os valores novos são ~9% menores que os antigos,
-- o desconto do colaborador CAI e o salário líquido SOBE pelo mesmo delta.
--
-- Avulsa de operadora: NÃO é mais criada automaticamente (removido em
-- 2026-12-03). Quando a fatura real da SulAmerica chegar com esses valores
-- novos, o Financeiro cria a avulsa à mão em /financeiro/contas-a-pagar.
-- Nenhuma avulsa pré-existente precisa ser ajustada.
--
-- Snapshot de dez/26: permanece com valores antigos. Isso é apenas auditoria
-- histórica ("foto do momento em que a folha foi aberta inicialmente") e
-- não impacta nenhum fluxo automatizado. Se futuramente for necessário
-- regenerar o snapshot, o caminho é desaplicar+aplicar em /rh/beneficios.

begin;

-- =============================================================================
-- SulAmerica Direto
-- =============================================================================

update public.beneficio_faixas_preco bfp
   set valor = v.valor_novo,
       updated_at = now()
  from (values
    (0,  18,   365.47::numeric),
    (19, 23,   456.84::numeric),
    (24, 28,   566.48::numeric),
    (29, 33,   628.80::numeric),
    (34, 38,   672.82::numeric),
    (39, 43,   780.46::numeric),
    (44, 48,   932.96::numeric),
    (49, 53,  1093.43::numeric),
    (54, 58,  1301.74::numeric),
    (59, null,2192.77::numeric)
  ) as v(idade_min, idade_max, valor_novo)
 where bfp.beneficio_id in (
         select id from public.beneficios
          where tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
            and nome = 'SulAmerica Direto'
       )
   and bfp.idade_min = v.idade_min
   and ((bfp.idade_max = v.idade_max)
        or (bfp.idade_max is null and v.idade_max is null));

-- =============================================================================
-- SulAmerica Especial
-- =============================================================================

update public.beneficio_faixas_preco bfp
   set valor = v.valor_novo,
       updated_at = now()
  from (values
    (0,  18,   440.42::numeric),
    (19, 23,   550.53::numeric),
    (24, 28,   682.65::numeric),
    (29, 33,   757.75::numeric),
    (34, 38,   810.79::numeric),
    (39, 43,   940.51::numeric),
    (44, 48,  1124.29::numeric),
    (49, 53,  1317.66::numeric),
    (54, 58,  1568.69::numeric),
    (59, null,2642.45::numeric)
  ) as v(idade_min, idade_max, valor_novo)
 where bfp.beneficio_id in (
         select id from public.beneficios
          where tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
            and nome = 'SulAmerica Especial'
       )
   and bfp.idade_min = v.idade_min
   and ((bfp.idade_max = v.idade_max)
        or (bfp.idade_max is null and v.idade_max is null));

commit;
