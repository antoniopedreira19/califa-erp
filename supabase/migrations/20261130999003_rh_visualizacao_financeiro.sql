-- =====================================================================
-- RH: libera visualizacao pro financeiro em todo o modulo (30/11/2026)
-- =====================================================================
--
-- O financeiro aprova folha mensal, consome DRE de pessoal e beneficios
-- e, a partir de agora, abre as telas do RH (sidebar.rh) pra consultar
-- colaboradores, niveis, contratacoes, ferias, rescisoes, beneficios,
-- documentos/contratos, 13o e os anexos da NF. As server actions de
-- escrita continuam restritas a admin+rh — isso aqui e so RLS de leitura.
--
-- Mudanca puramente aditiva: cada policy ganha o OR do papel financeiro
-- ao lado dos papeis ja existentes (admin, rh, dono-da-linha quando
-- aplicavel). Nenhuma policy perde capacidade.
--
-- Tabelas tocadas (todas RLS enabled, a alteracao e no USING de SELECT):
--   1.  colaboradores
--   2.  colaboradores_salarios
--   3.  colaboradores_alocacoes
--   4.  colaboradores_alocacoes_itens
--   5.  colaboradores_alocacoes_itens_regionais
--   6.  colaboradores_documentos         (contratos CLT/PJ e demais docs)
--   7.  colaboradores_ferias_periodos
--   8.  colaboradores_ferias_lancamentos (unifica — remove a policy antiga
--                                          ferias_lancamentos_financeiro_select
--                                          que so dava select nos status=aprovado)
--   9.  niveis
--   10. contratacoes
--   11. decimo_terceiro_folhas
--   12. decimo_terceiro_adiantamentos
--   13. beneficios
--   14. colaborador_beneficio
--   15. beneficio_faixas_preco
--   16. beneficio_fechamento_mensal
--   17. beneficio_fechamento_linha
--
-- Nao tocadas (ja dao select pro financeiro):
--   - folhas_pagamento, folhas_pagamento_ajustes, folhas_pagamento_alocacoes
--   - colaboradores_nf_anexos
--   - decimo_terceiro_linhas
--   - rescisoes (gate ja e array admin/rh/financeiro no policy)
--
-- Padrao em uso no projeto: `current_tenant_ids_com_papel('<role>')`.
-- =====================================================================

-- 1) colaboradores ----------------------------------------------------
drop policy if exists colaboradores_select on public.colaboradores;
create policy colaboradores_select on public.colaboradores
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );

-- 2) colaboradores_salarios -------------------------------------------
drop policy if exists salarios_select on public.colaboradores_salarios;
create policy salarios_select on public.colaboradores_salarios
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );

-- 3) colaboradores_alocacoes ------------------------------------------
drop policy if exists alocacoes_select on public.colaboradores_alocacoes;
create policy alocacoes_select on public.colaboradores_alocacoes
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );

-- 4) colaboradores_alocacoes_itens ------------------------------------
drop policy if exists alocacoes_itens_select on public.colaboradores_alocacoes_itens;
create policy alocacoes_itens_select on public.colaboradores_alocacoes_itens
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );

-- 5) colaboradores_alocacoes_itens_regionais --------------------------
drop policy if exists alocacoes_item_regionais_select on public.colaboradores_alocacoes_itens_regionais;
create policy alocacoes_item_regionais_select on public.colaboradores_alocacoes_itens_regionais
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );

-- 6) colaboradores_documentos (contratos) -----------------------------
drop policy if exists colaboradores_documentos_select on public.colaboradores_documentos;
create policy colaboradores_documentos_select on public.colaboradores_documentos
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
    or colaborador_eh_do_usuario_logado(colaborador_id)
  );

-- 7) colaboradores_ferias_periodos ------------------------------------
drop policy if exists ferias_periodos_select on public.colaboradores_ferias_periodos;
create policy ferias_periodos_select on public.colaboradores_ferias_periodos
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
    or is_colaborador_proprio(colaborador_id)
  );

-- 8) colaboradores_ferias_lancamentos ---------------------------------
-- A policy antiga `ferias_lancamentos_financeiro_select` dava select so
-- em status=aprovado. Agora o financeiro ve tudo (unificada na
-- ferias_lancamentos_select). A policy restritiva sai.
drop policy if exists ferias_lancamentos_financeiro_select on public.colaboradores_ferias_lancamentos;
drop policy if exists ferias_lancamentos_select on public.colaboradores_ferias_lancamentos;
create policy ferias_lancamentos_select on public.colaboradores_ferias_lancamentos
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
    or is_colaborador_proprio(colaborador_id)
  );

-- 9) niveis -----------------------------------------------------------
drop policy if exists niveis_select on public.niveis;
create policy niveis_select on public.niveis
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );

-- 10) contratacoes ----------------------------------------------------
drop policy if exists contratacoes_select on public.contratacoes;
create policy contratacoes_select on public.contratacoes
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );

-- 11) decimo_terceiro_folhas ------------------------------------------
drop policy if exists decimo_terceiro_folhas_rh_admin_all_select on public.decimo_terceiro_folhas;
create policy decimo_terceiro_folhas_rh_admin_all_select on public.decimo_terceiro_folhas
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );

-- 12) decimo_terceiro_adiantamentos -----------------------------------
drop policy if exists decimo_terceiro_adiantamentos_rh_admin_all_select on public.decimo_terceiro_adiantamentos;
create policy decimo_terceiro_adiantamentos_rh_admin_all_select on public.decimo_terceiro_adiantamentos
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );

-- 13) beneficios ------------------------------------------------------
drop policy if exists beneficios_select on public.beneficios;
create policy beneficios_select on public.beneficios
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
    or exists (
      select 1
      from colaborador_beneficio cb
      where cb.beneficio_id = beneficios.id
        and is_colaborador_proprio(cb.colaborador_id)
    )
  );

-- 14) colaborador_beneficio -------------------------------------------
drop policy if exists vinculo_select on public.colaborador_beneficio;
create policy vinculo_select on public.colaborador_beneficio
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
    or is_colaborador_proprio(colaborador_id)
  );

-- 15) beneficio_faixas_preco ------------------------------------------
drop policy if exists faixas_select on public.beneficio_faixas_preco;
create policy faixas_select on public.beneficio_faixas_preco
  for select to authenticated
  using (
    exists (
      select 1
      from beneficios b
      where b.id = beneficio_faixas_preco.beneficio_id
        and (
          b.tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
          or b.tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
          or b.tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
          or exists (
            select 1
            from colaborador_beneficio cb
            where cb.beneficio_id = b.id
              and is_colaborador_proprio(cb.colaborador_id)
          )
        )
    )
  );

-- 16) beneficio_fechamento_mensal -------------------------------------
drop policy if exists sel_fechamento_mensal_admin_rh on public.beneficio_fechamento_mensal;
create policy sel_fechamento_mensal_admin_rh on public.beneficio_fechamento_mensal
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );

-- 17) beneficio_fechamento_linha --------------------------------------
drop policy if exists sel_fechamento_linha_admin_rh on public.beneficio_fechamento_linha;
create policy sel_fechamento_linha_admin_rh on public.beneficio_fechamento_linha
  for select to authenticated
  using (
    tenant_id in (select current_tenant_ids_com_papel('administrador'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('rh'::app_role))
    or tenant_id in (select current_tenant_ids_com_papel('financeiro'::app_role))
  );
