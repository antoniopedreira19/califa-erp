-- =============================================================================
-- 20261130980004 — A alíquota de imposto de cada job na planilha (decisão 211;
-- relatórios do Fechamento, 30/11/2026)
-- =============================================================================
-- Nos relatórios do Fechamento, o Tiago decidiu em 30/11/2026 seguir o
-- Fechamento no imposto da Hitlab: a consolidada da planilha ("DRE Califa +
-- CCH + Hit + Vet", linhas 139 a 142 de 2025 e 2026) soma a coluna IMPOSTO das
-- abas Res. Jobs HTLB, e não o faturamento × "Imp Real %", como faz para a
-- California e a CCH. No 3T de 2026, R$ 1.230.261,12 contra R$ 1.050.919,00;
-- o lucro não muda, só a parte entre imposto e benefício.
--
-- historico_jobs ganha imposto_planilha_percentual: a coluna IMPOSTO da aba
-- Res. Jobs dividida pela TOTAL RECEITA do job (a coluna "IMP." das abas da
-- Hitlab). O relatório multiplica o faturamento de cada lançamento por ela.
--   * a carga passa a gravar a coluna (historico_gravar_parte, ramo 'jobs');
--     o pacote a calcula de planilha_imposto ÷ planilha_receita de jobs.csv;
--   * as cargas ativas (versão de 29/11 da planilha) recebem o valor dos jobs
--     das abas Res. Jobs HTLB 2024 a 2027, pela aba e pela linha. As outras
--     abas ficam vazias até a próxima carga: só a Hitlab usa a coluna.
--
-- Aditiva: coluna nova e preenchimento só onde está vazia; nenhuma linha
-- existente muda de valor. A função de carga mantém assinatura e GRANT.
-- =============================================================================

alter table public.historico_jobs add column if not exists imposto_planilha_percentual numeric;
comment on column public.historico_jobs.imposto_planilha_percentual is
  'A alíquota do job na planilha: a coluna IMPOSTO da aba Res. Jobs ÷ a TOTAL RECEITA (decisão 211, 30/11/2026). Usada no imposto da Hitlab dos relatórios do Fechamento.';

-- A carga grava a coluna nova: três trechos do ramo 'jobs' da função, trocados
-- sobre a definição em vigor (cada troca tem de acontecer uma vez).
do $$
declare
  v_def  text := pg_get_functiondef('public.historico_gravar_parte(uuid,text,jsonb)'::regprocedure);
  v_novo text;
  v_trocas text[][] := array[
    array['fee_percentual' || chr(10) || '    )' || chr(10) || '    select v_carga.tenant_id, v_carga.id, r.chave,',
          'fee_percentual, imposto_planilha_percentual' || chr(10) || '    )' || chr(10) || '    select v_carga.tenant_id, v_carga.id, r.chave,'],
    array['rt.rateio, r.imposto_teorico_percentual, r.fee_percentual' || chr(10),
          'rt.rateio, r.imposto_teorico_percentual, r.fee_percentual, r.imposto_planilha_percentual' || chr(10)],
    array['imposto_teorico_percentual numeric, fee_percentual numeric)',
          'imposto_teorico_percentual numeric, fee_percentual numeric, imposto_planilha_percentual numeric)']
  ];
  i int;
begin
  v_novo := v_def;
  for i in 1 .. array_length(v_trocas, 1) loop
    if (length(v_novo) - length(replace(v_novo, v_trocas[i][1], ''))) / length(v_trocas[i][1]) <> 1 then
      raise exception 'historico_gravar_parte: o trecho % não aparece exatamente uma vez.', i;
    end if;
    v_novo := replace(v_novo, v_trocas[i][1], v_trocas[i][2]);
  end loop;
  execute v_novo;
end;
$$;

-- Preenche as cargas ativas com a alíquota da planilha de 29/11 (aba, linha, IMPOSTO ÷ TOTAL RECEITA).
update public.historico_jobs j
   set imposto_planilha_percentual = v.percentual
  from (values
    ('Res. Jobs HTLB 2027', 3, 0.1653),
    ('Res. Jobs HTLB 2027', 4, 0.1653),
    ('Res. Jobs HTLB 2027', 5, 0.1653),
    ('Res. Jobs HTLB 2027', 6, 0.1653),
    ('Res. Jobs HTLB 2026', 3, 0.0444398097),
    ('Res. Jobs HTLB 2026', 4, 0.1653),
    ('Res. Jobs HTLB 2026', 6, 0.3401000007),
    ('Res. Jobs HTLB 2026', 7, 0.0083155168),
    ('Res. Jobs HTLB 2026', 8, 0.3339481067),
    ('Res. Jobs HTLB 2026', 11, 0.1375037843),
    ('Res. Jobs HTLB 2026', 12, 0.1653),
    ('Res. Jobs HTLB 2026', 13, 0.1653),
    ('Res. Jobs HTLB 2026', 14, 0.1653),
    ('Res. Jobs HTLB 2026', 15, 0.0242328395),
    ('Res. Jobs HTLB 2026', 16, 0.1653),
    ('Res. Jobs HTLB 2026', 17, 0.1653),
    ('Res. Jobs HTLB 2026', 18, 0.2166190394),
    ('Res. Jobs HTLB 2026', 19, 0.2213),
    ('Res. Jobs HTLB 2026', 20, 0.2213),
    ('Res. Jobs HTLB 2026', 23, 0.2204717178),
    ('Res. Jobs HTLB 2026', 24, 0.1653),
    ('Res. Jobs HTLB 2026', 25, 0.1653),
    ('Res. Jobs HTLB 2026', 26, 0.1411443743),
    ('Res. Jobs HTLB 2026', 30, 0.2147239257),
    ('Res. Jobs HTLB 2025', 3, 0.0197777403),
    ('Res. Jobs HTLB 2025', 7, 0.0172464668),
    ('Res. Jobs HTLB 2025', 8, 0.0097583656),
    ('Res. Jobs HTLB 2025', 9, 0.0),
    ('Res. Jobs HTLB 2025', 10, 0.0853),
    ('Res. Jobs HTLB 2025', 12, 0.0853),
    ('Res. Jobs HTLB 2025', 13, 0.0853),
    ('Res. Jobs HTLB 2025', 14, 0.0236858733),
    ('Res. Jobs HTLB 2025', 15, 0.0),
    ('Res. Jobs HTLB 2025', 20, 0.2213),
    ('Res. Jobs HTLB 2024', 3, 0.02),
    ('Res. Jobs HTLB 2024', 4, 0.02),
    ('Res. Jobs HTLB 2024', 5, 0.025),
    ('Res. Jobs HTLB 2024', 6, 0.0),
    ('Res. Jobs HTLB 2024', 7, 0.02),
    ('Res. Jobs HTLB 2024', 9, 0.1332661092),
    ('Res. Jobs HTLB 2024', 11, 0.0),
    ('Res. Jobs HTLB 2024', 12, 0.04)
  ) as v(aba, linha, percentual)
 where j.aba = v.aba
   and j.linha = v.linha
   and j.imposto_planilha_percentual is null
   and j.carga_id in (select c.id from public.historico_cargas c where c.situacao = 'ativa')
   and j.tenant_id in (select t.id from public.tenants t where t.nome ilike 'Agência California%');
