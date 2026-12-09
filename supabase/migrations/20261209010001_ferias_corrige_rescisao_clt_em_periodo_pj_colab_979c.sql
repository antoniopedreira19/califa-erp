-- Migration: 20261209010001_ferias_corrige_rescisao_clt_em_periodo_pj_colab_979c.sql
--
-- Correção pontual de dados históricos de uma colaboradora PJ do tenant
-- Agência California (id 979c372b-c322-4f8e-a198-faa2bdcdabd6). Diagnóstico
-- feito em 2026-12-09 ao tentar lançar 7 dias retroativos de usufruto do
-- período aquisitivo PJ #6 (2024-12-19 → 2025-12-18) — o trigger
-- fn_valida_saldo_periodo barrou com "30 já usados + 7 novos > 30 de direito".
--
-- O período #6 estava com 30 dias usados por causa de dois registros errados:
--
--   1) `0a835bfa-deb1-4525-838b-01d470317edd` — abono_excepcional, 20 dias,
--      29/04-18/05/2025. Esse valor é na verdade a quitação em rescisão do
--      contrato CLT 2024/2025 (18/04/2024 a 18/12/2024, 20 dias vendidos na
--      rescisão). Pagamento CLT não deve ocupar aquisitivo PJ — deve sair
--      da tabela de lançamentos.
--
--   2) `38ce0985-4338-41ce-8b36-810c72fc0d51` — usufruto, 13 dias,
--      registrado como 10-22/08/2026 no período #7 (2025-12-19 → 2026-12-18).
--      Data correta é 10-22/08/2025 e o período certo é o #6. Corrige data
--      e periodo_id.
--
-- Pós-correção o período #6 fica com 10 abono_excepcional (18-27/04/2025) +
-- 13 usufruto (10-22/08/2025) = 23 dias, liberando espaço pros 7 dias de
-- usufruto 05-11/01/2026 que o RH precisa lançar agora. O período #7 fica
-- só com o abono_avulso de 10 dias (23/11-02/12/2026), batendo com o relato
-- do operador ("restam 20 dias").
--
-- Dependências verificadas antes de aplicar (nenhuma): folhas_pagamento,
-- colaboradores_nf_anexos, audit_events, FKs apontando pra esses UUIDs.

begin;

-- 1) Remove o lançamento de rescisão CLT indevidamente marcado como abono PJ
delete from public.colaboradores_ferias_lancamentos
 where id = '0a835bfa-deb1-4525-838b-01d470317edd'
   and tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';

-- 2) Move os 13 dias do período #7 pro #6 e corrige o ano 2026 → 2025
update public.colaboradores_ferias_lancamentos
   set periodo_id  = '4d5325c7-0abf-44f1-b64f-df103a306c58',  -- #6 (2024/2025 PJ)
       data_inicio = date '2025-08-10',
       data_fim    = date '2025-08-22'
 where id = '38ce0985-4338-41ce-8b36-810c72fc0d51'
   and tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';

-- 3) Recalcula status dos dois períodos afetados
select public.fn_recalcular_status_periodo('4d5325c7-0abf-44f1-b64f-df103a306c58'); -- #6
select public.fn_recalcular_status_periodo('af696cf0-a068-4cb3-96d8-8184deb7e7b1'); -- #7

commit;
