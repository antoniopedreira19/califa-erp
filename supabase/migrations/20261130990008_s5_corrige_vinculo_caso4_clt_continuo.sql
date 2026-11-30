-- Subsistema "Vínculos de Colaborador" — Fase 1, Sessão S5.
-- Spec: docs/modulos/rh/70-vinculos-colaborador.md
-- Corrige o "caso 4" aplicado pela migration S4
-- (20261116100004_vinculos_viradas_4_casos.sql).
--
-- A S4 interpretou o colaborador 6ca2d4cd-11ca-4d1e-aa60-4af180515b2c como
-- "CLT curto 2020-04-01 → 2020-08-07 + gap de 4 anos + PJ 2024-08-08".
-- Isso está errado. O real, confirmado pelo RH e pelo relatório oficial
-- de controle de férias, é:
--   - CLT contínuo 2020-04-01 → 2024-08-07 (4+ anos)
--   - PJ 2024-08-08 → ativo
--
-- Consequências do erro atual no banco:
--   1) Não existem aquisitivos CLT (2020/2021, 2021/2022, 2022/2023,
--      2023/2024 e proporcional 2024/2025).
--   2) Lançamentos históricos CLT ficaram grudados em aquisitivos PJ.
--   3) Lançamentos PJ (abono 07/2026 + usufruto 07-08/2026) ficaram no
--      aquisitivo PJ errado (#2 em vez de #1).
--   4) Datas sintéticas do abono ("2025-08-08 → 2025-08-17", marcadas no
--      import como "sem data na planilha") precisam virar as datas reais
--      (14-23/07/2026).
--   5) O lançamento de 15d "férias de gaveta" (02-16/03/2026) precisa ser
--      dividido: 10d no CLT 2023/2024 (fecha os 30) + 5d no proporcional
--      2024/2025 (que tem direito de 10d por 4 meses de serviço).
--   6) Faltam 3 lançamentos históricos que não entraram no import:
--      - 15d 17-31/07/2023 (CLT 2022/2023)
--      - 15d 04-18/03/2024 (CLT 2022/2023)
--      - 5d 26-30/03/2026 "férias de gaveta" (proporcional 2024/2025)
--
-- Estratégia:
--   1) Renumerar os aquisitivos PJ existentes pra deixar #1-#5 livres
--      pros CLT (usa números temporários 100-101 pra evitar conflito do
--      unique(colaborador_id, numero)).
--   2) Deletar aquisitivos PJ futuros vazios (#3, #4, #5).
--   3) Inserir 5 aquisitivos CLT (status pago_rescisao) + 3 PJ futuros.
--   4) Reassociar/corrigir lançamentos existentes (incluindo split do 15d).
--   5) Inserir 3 lançamentos faltantes.
--
-- Triggers temporariamente desabilitadas (mesmo padrão da S4):
--   - trg_vinculo_regenera_ferias
--   - trg_vinculo_sincroniza_colab
--   - trg_ferias_lancamentos_valida_saldo

begin;

-- ============================================================
-- Guardas
-- ============================================================
do $$
declare v_nome text;
begin
  select nome into v_nome from public.tenants where id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  if v_nome <> 'Agência California' then raise exception 'Tenant errado: %', v_nome; end if;
end $$;

do $$
declare v_count int;
begin
  select count(*) into v_count
    from public.colaboradores
   where id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c';
  if v_count <> 1 then raise exception 'Colaborador alvo não encontrado'; end if;
end $$;

-- ============================================================
-- Backup defensivo
-- ============================================================
create table if not exists public._backup_20261130_s5_vinculos as
  select * from public.colaborador_vinculos
   where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c';

create table if not exists public._backup_20261130_s5_periodos as
  select * from public.colaboradores_ferias_periodos
   where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c';

create table if not exists public._backup_20261130_s5_lancamentos as
  select * from public.colaboradores_ferias_lancamentos
   where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c';

create table if not exists public._backup_20261130_s5_colaboradores as
  select id, tenant_id, nome, tipo_contratacao, data_admissao
    from public.colaboradores
   where id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c';

-- ============================================================
-- Desabilitar triggers
-- ============================================================
alter table public.colaborador_vinculos
  disable trigger trg_vinculo_regenera_ferias;
alter table public.colaborador_vinculos
  disable trigger trg_vinculo_sincroniza_colab;
alter table public.colaboradores_ferias_lancamentos
  disable trigger trg_ferias_lancamentos_valida_saldo;

-- ============================================================
-- 1. Corrigir vínculo CLT: data_fim 2020-08-07 → 2024-08-07
-- ============================================================
update public.colaborador_vinculos
   set data_fim = '2024-08-07',
       observacao = 'Correção S5: CLT contínuo de 2020-04-01 a 2024-08-07 (S4 havia gravado curto 2020-04 a 2020-08 por má leitura da ata; não houve gap).'
 where id = 'aac5f1c0-1547-4934-83d9-906b9a0e2862';

-- ============================================================
-- 2. Renumerar aquisitivos PJ existentes
--    #1 (2024-08-08) → temp 100, depois 6
--    #2 (2025-08-08) → temp 101, depois 7
--    #3, #4, #5: deletar (futuros, sem lançamento)
-- ============================================================
update public.colaboradores_ferias_periodos
   set numero = 100
 where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c'
   and numero = 1;

update public.colaboradores_ferias_periodos
   set numero = 101
 where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c'
   and numero = 2;

delete from public.colaboradores_ferias_periodos
 where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c'
   and numero in (3, 4, 5)
   and not exists (
     select 1 from public.colaboradores_ferias_lancamentos l
      where l.periodo_id = public.colaboradores_ferias_periodos.id
   );

-- ============================================================
-- 3. Inserir aquisitivos CLT (#1 a #5)
-- ============================================================
-- Todos com status pago_rescisao porque o vínculo CLT foi encerrado em
-- 2024-08-07 e o saldo foi quitado na rescisão (parte em dinheiro
-- "férias de gaveta", parte gozada depois como acordo pós-rescisão).

insert into public.colaboradores_ferias_periodos
  (tenant_id, colaborador_id, numero,
   aquisitivo_inicio, aquisitivo_fim,
   concessivo_inicio, concessivo_fim,
   data_limite_gozo, dias_direito, status, observacao)
values
  -- #1 CLT 2020/2021: sem registro de gozo, indenizado na rescisão
  ('d2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
   '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c', 1,
   '2020-04-01', '2021-03-31',
   '2021-04-01', '2022-03-31',
   '2022-02-28', 30, 'pago_rescisao',
   'S5: aquisitivo CLT sem registro de gozo; saldo indenizado na rescisão de 07/08/2024.'),

  -- #2 CLT 2021/2022: 30d gozados 02-31/05/2022
  ('d2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
   '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c', 2,
   '2021-04-01', '2022-03-31',
   '2022-04-01', '2023-03-31',
   '2023-02-28', 30, 'pago_rescisao',
   'S5: aquisitivo CLT totalmente gozado em 02-31/05/2022.'),

  -- #3 CLT 2022/2023: 15d em 07/2023 + 15d em 03/2024
  ('d2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
   '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c', 3,
   '2022-04-01', '2023-03-31',
   '2023-04-01', '2024-03-31',
   '2024-02-29', 30, 'pago_rescisao',
   'S5: aquisitivo CLT gozado em 2 parcelas (15d em 07/2023, 15d em 03/2024). Lançamentos reinseridos pela S5 — ausentes do import original.'),

  -- #4 CLT 2023/2024: 30d "férias de gaveta" (20d + 10d) gozados pós-rescisão
  ('d2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
   '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c', 4,
   '2023-04-01', '2024-03-31',
   '2024-04-01', '2025-03-31',
   '2025-02-28', 30, 'pago_rescisao',
   'S5: "Férias de gaveta" quitadas em dinheiro na rescisão 07/08/2024; gozadas por acordo em 2025-2026 (20d em 10/2025 + 10d em 03/2026).'),

  -- #5 CLT proporcional 2024/2025: 4 meses × 2.5 = 10 dias
  ('d2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
   '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c', 5,
   '2024-04-01', '2024-08-07',
   '2024-08-08', '2025-08-07',
   '2025-07-07', 10, 'pago_rescisao',
   'S5: proporcional CLT (4 meses de serviço). 10d de direito, quitados em dinheiro na rescisão; 5d gozados em 12-16/03/2026 + 5d em 26-30/03/2026 (férias de gaveta).');

-- ============================================================
-- 4. Renumerar PJ: 100 → 6, 101 → 7
-- ============================================================
update public.colaboradores_ferias_periodos
   set numero = 6
 where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c'
   and numero = 100;

update public.colaboradores_ferias_periodos
   set numero = 7
 where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c'
   and numero = 101;

-- ============================================================
-- 5. Inserir aquisitivos PJ futuros (#8 a #10)
-- ============================================================
insert into public.colaboradores_ferias_periodos
  (tenant_id, colaborador_id, numero,
   aquisitivo_inicio, aquisitivo_fim,
   concessivo_inicio, concessivo_fim,
   data_limite_gozo, dias_direito, status)
values
  ('d2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
   '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c', 8,
   '2026-08-08', '2027-08-07',
   '2027-08-08', '2028-08-07',
   '2028-07-07', 30, 'incompleto'),
  ('d2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
   '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c', 9,
   '2027-08-08', '2028-08-07',
   '2028-08-08', '2029-08-07',
   '2029-07-07', 30, 'incompleto'),
  ('d2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
   '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c', 10,
   '2028-08-08', '2029-08-07',
   '2029-08-08', '2030-08-07',
   '2030-07-07', 30, 'incompleto');

-- ============================================================
-- 6. Corrigir lançamentos existentes
-- ============================================================

-- 6.1) Lançamento de 30d (hoje em PJ #6, datas 02-31/03/2022)
--      Mover pro CLT #2 e corrigir data pra 02-31/05/2022.
update public.colaboradores_ferias_lancamentos
   set periodo_id = (
     select id from public.colaboradores_ferias_periodos
      where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c' and numero = 2
   ),
       data_inicio = '2022-05-02',
       data_fim    = '2022-05-31',
       observacao  = 'RETROATIVO CLT. S5: período corrigido pro CLT 2021/2022 e datas corrigidas pra maio/2022 conforme relatório oficial (banco tinha março).'
 where id = '925b2725-d504-467c-97d6-fa079f398b6d';

-- 6.2) Lançamento de 10d abono_excepcional (hoje em PJ #7, datas sintéticas 08/2025)
--      Mover pro PJ #6 e corrigir datas pra 14-23/07/2026.
--      Nota: continua como abono_excepcional porque é o tipo original. O
--      RH pode retipificar depois pra abono_combinado se quiser.
update public.colaboradores_ferias_lancamentos
   set periodo_id = (
     select id from public.colaboradores_ferias_periodos
      where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c' and numero = 6
   ),
       data_inicio = '2026-07-14',
       data_fim    = '2026-07-23',
       observacao  = '[Import FériasAtt 2025 r102] Datas sintéticas originais substituídas pela S5 pelas datas reais do relatório oficial (abono 14-23/07/2026, PJ 2024/2025).'
 where id = 'e81e9309-c009-4b3d-b9f9-4912a17ee6b6';

-- 6.3) Lançamento de 20d (hoje em PJ #7, 13/10-01/11/2025 "Férias de gaveta")
--      Mover pro CLT #4.
update public.colaboradores_ferias_lancamentos
   set periodo_id = (
     select id from public.colaboradores_ferias_periodos
      where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c' and numero = 4
   )
 where id = 'fb5ab0da-5023-4d56-99dd-e4e6e1ecffa9';

-- 6.4) Lançamento de 15d (hoje em PJ #7, 02-16/03/2026 "Férias de gaveta")
--      SPLIT: 10d (02-11/03/2026) pro CLT #4, 5d (12-16/03/2026) pro CLT #5
--      proporcional. Atualiza o existente pra 10d/CLT #4; INSERT novo
--      logo abaixo pros 5d/CLT #5.
update public.colaboradores_ferias_lancamentos
   set periodo_id = (
     select id from public.colaboradores_ferias_periodos
      where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c' and numero = 4
   ),
       data_fim = '2026-03-11',
       dias     = 10,
       observacao = '[Import FériasAtt Férias 2026 r34] Férias de gaveta - FAZER RECIBO APENAS COM A DIF. SALARIAL. S5: split 10d (CLT 2023/2024) + 5d (proporcional 2024/2025); esta é a parte do CLT.'
 where id = '4733645c-ac15-4a99-a40d-e18aff64d506';

-- 6.5) Lançamento de 15d (hoje em PJ #7, 27/07-10/08/2026)
--      Mover pro PJ #6 (concessivo do primeiro aquisitivo PJ).
update public.colaboradores_ferias_lancamentos
   set periodo_id = (
     select id from public.colaboradores_ferias_periodos
      where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c' and numero = 6
   )
 where id = '2fa35ab5-7f76-423a-8081-d3f8b5a571e9';

-- ============================================================
-- 7. Inserir 3 lançamentos faltantes
-- ============================================================
-- solicitado_por: admin 3a933b18 (mesmo padrão da S4).
-- status: concluido. lancado_direto_por_rh: true.

insert into public.colaboradores_ferias_lancamentos
  (tenant_id, colaborador_id, periodo_id, tipo,
   data_inicio, data_fim, dias, status,
   solicitado_por, lancado_direto_por_rh, observacao)
select
  'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
  '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c',
  (select id from public.colaboradores_ferias_periodos
    where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c' and numero = 3),
  'usufruto'::public.ferias_lancamento_tipo,
  '2023-07-17', '2023-07-31', 15, 'concluido'::public.ferias_lancamento_status,
  '3a933b18-156d-48b3-b100-a8099292b1c2', true,
  'S5: lançamento histórico CLT 2022/2023 ausente do import original — reinserido conforme relatório oficial de controle de férias.';

insert into public.colaboradores_ferias_lancamentos
  (tenant_id, colaborador_id, periodo_id, tipo,
   data_inicio, data_fim, dias, status,
   solicitado_por, lancado_direto_por_rh, observacao)
select
  'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
  '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c',
  (select id from public.colaboradores_ferias_periodos
    where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c' and numero = 3),
  'usufruto'::public.ferias_lancamento_tipo,
  '2024-03-04', '2024-03-18', 15, 'concluido'::public.ferias_lancamento_status,
  '3a933b18-156d-48b3-b100-a8099292b1c2', true,
  'S5: lançamento histórico CLT 2022/2023 ausente do import original — reinserido conforme relatório oficial de controle de férias.';

-- 5d parte do split do 15d — insere como lançamento novo no proporcional CLT #5
insert into public.colaboradores_ferias_lancamentos
  (tenant_id, colaborador_id, periodo_id, tipo,
   data_inicio, data_fim, dias, status,
   solicitado_por, lancado_direto_por_rh, observacao)
select
  'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
  '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c',
  (select id from public.colaboradores_ferias_periodos
    where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c' and numero = 5),
  'usufruto'::public.ferias_lancamento_tipo,
  '2026-03-12', '2026-03-16', 5, 'concluido'::public.ferias_lancamento_status,
  '3a933b18-156d-48b3-b100-a8099292b1c2', true,
  'S5: parte do split do lançamento de 15d (02-16/03/2026) original do import r34 — esta é a parte proporcional 2024/2025 (5d) complementando os 10d que ficaram no CLT 2023/2024.';

-- 5d adicional em 26-30/03/2026 — "férias de gaveta" ausente do import
insert into public.colaboradores_ferias_lancamentos
  (tenant_id, colaborador_id, periodo_id, tipo,
   data_inicio, data_fim, dias, status,
   solicitado_por, lancado_direto_por_rh, observacao)
select
  'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
  '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c',
  (select id from public.colaboradores_ferias_periodos
    where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c' and numero = 5),
  'usufruto'::public.ferias_lancamento_tipo,
  '2026-03-26', '2026-03-30', 5, 'concluido'::public.ferias_lancamento_status,
  '3a933b18-156d-48b3-b100-a8099292b1c2', true,
  'S5: "Férias de gaveta" 26-30/03/2026 ausente do import original — reinserido conforme relatório oficial. Proporcional CLT 2024/2025.';

-- ============================================================
-- 8. Reabilitar triggers
-- ============================================================
alter table public.colaborador_vinculos
  enable trigger trg_vinculo_regenera_ferias;
alter table public.colaborador_vinculos
  enable trigger trg_vinculo_sincroniza_colab;
alter table public.colaboradores_ferias_lancamentos
  enable trigger trg_ferias_lancamentos_valida_saldo;

-- ============================================================
-- 9. Forçar recálculo de updated_at (dispara trigger de updated_at)
-- ============================================================
update public.colaboradores_ferias_periodos
   set updated_at = now()
 where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c';

-- ============================================================
-- 10. Verificação final (raise em caso de inconsistência)
-- ============================================================
do $$
declare
  v_qtde_periodos int;
  v_qtde_lanc int;
  v_dias_clt int;
  v_dias_pj int;
  v_data_fim_clt date;
begin
  select count(*) into v_qtde_periodos
    from public.colaboradores_ferias_periodos
   where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c';
  if v_qtde_periodos <> 10 then
    raise exception 'S5: esperado 10 períodos, encontrou %', v_qtde_periodos;
  end if;

  select count(*) into v_qtde_lanc
    from public.colaboradores_ferias_lancamentos
   where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c';
  if v_qtde_lanc <> 9 then
    raise exception 'S5: esperado 9 lançamentos, encontrou %', v_qtde_lanc;
  end if;

  -- Dias somados nos aquisitivos CLT (deve ser 30+30+30+10 = 100, com
  -- #1 2020/2021 sem gozo registrado)
  select coalesce(sum(l.dias), 0) into v_dias_clt
    from public.colaboradores_ferias_lancamentos l
    join public.colaboradores_ferias_periodos p on p.id = l.periodo_id
   where l.colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c'
     and p.numero between 1 and 5;
  if v_dias_clt <> 100 then
    raise exception 'S5: esperado 100d gozados em aquisitivos CLT, encontrou %', v_dias_clt;
  end if;

  -- Dias somados nos aquisitivos PJ (deve ser 10+15 = 25, só em #6)
  select coalesce(sum(l.dias), 0) into v_dias_pj
    from public.colaboradores_ferias_lancamentos l
    join public.colaboradores_ferias_periodos p on p.id = l.periodo_id
   where l.colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c'
     and p.numero between 6 and 10;
  if v_dias_pj <> 25 then
    raise exception 'S5: esperado 25d gozados em aquisitivos PJ, encontrou %', v_dias_pj;
  end if;

  -- Vínculo CLT com data_fim correta
  select data_fim into v_data_fim_clt
    from public.colaborador_vinculos
   where id = 'aac5f1c0-1547-4934-83d9-906b9a0e2862';
  if v_data_fim_clt <> '2024-08-07' then
    raise exception 'S5: vínculo CLT com data_fim errada: %', v_data_fim_clt;
  end if;
end $$;

commit;
