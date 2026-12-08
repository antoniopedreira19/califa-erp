-- Cadastros financeiros: escrita só pra administrador e financeiro.
--
-- O banco não pode depender do guard da tela. Hoje as 3 telas de cadastro
-- do financeiro (contas bancárias, plano de contas, cartões de crédito)
-- têm o check certo nas server actions ("administrador" ou "financeiro"),
-- mas as policies de INSERT/UPDATE/DELETE pediam só `is_tenant_member`
-- (plano de contas) ou só vínculo com a empresa via
-- `can_access_empresa_regional` (contas bancárias e cartões) — sem checar
-- papel. Um usuário autenticado chamando a API do PostgREST direto
-- (fora da UI) conseguia inserir conta bancária fantasma, alterar
-- subtipo do plano de contas (muda a classificação dos lançamentos no
-- DRE), cadastrar cartão falso.
--
-- O pattern alinha com `fiscal_estabelecimentos` (02/10/2026): segue
-- exigindo `tenant_id in current_tenant_ids()` + a segmentação que já
-- existia (empresa/regional, onde aplicável), e ADICIONA
-- `is_tenant_admin(tenant_id) OR is_tenant_financeiro(tenant_id)`.
--
-- Mesmo lado da regra da matriz `lib/permissoes.ts`:
--   `cadastros.contas_bancarias.editar` -> [administrador, financeiro]
--   `cadastros.plano_contas.editar`     -> [administrador, financeiro]
--   `cadastros.cartoes.editar`          -> [administrador, financeiro]
--
-- SELECT dessas tabelas FICA como está (qualquer membro do tenant lê).
-- A leitura pelo banco é usada por outros módulos: lançamentos,
-- conciliação, DRE, tela de item em orçamento, etc. Fechar leitura é
-- outra conversa — se fizer, tem que migrar o consumo em paralelo.
-- Essa migration é só o porteiro da escrita.
--
-- plano_contas_{tipos,subtipos}: não existe policy DELETE hoje, então
-- authenticated já não deleta (default RLS). Só INSERT/UPDATE precisam
-- ser trocados.
--
-- Risco: baixíssimo. Nenhuma server action depende de papel diferente
-- (produtor, GP, RH, colaborador) pra escrever nessas 4 tabelas. O
-- comportamento pela tela não muda — só a porta dos fundos fecha.

begin;

-- ===========================================================
-- contas_bancarias: I/U/D exigem admin ou financeiro
-- ===========================================================
drop policy if exists contas_bancarias_modify_insert on public.contas_bancarias;
create policy contas_bancarias_modify_insert on public.contas_bancarias
  for insert to authenticated
  with check (
    tenant_id in (select current_tenant_ids())
    and (empresa_id is null or can_access_empresa_regional((select auth.uid()), empresa_id, null))
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  );

drop policy if exists contas_bancarias_modify_update on public.contas_bancarias;
create policy contas_bancarias_modify_update on public.contas_bancarias
  for update to authenticated
  using (
    tenant_id in (select current_tenant_ids())
    and (empresa_id is null or can_access_empresa_regional((select auth.uid()), empresa_id, null))
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  )
  with check (
    tenant_id in (select current_tenant_ids())
    and (empresa_id is null or can_access_empresa_regional((select auth.uid()), empresa_id, null))
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  );

drop policy if exists contas_bancarias_modify_delete on public.contas_bancarias;
create policy contas_bancarias_modify_delete on public.contas_bancarias
  for delete to authenticated
  using (
    tenant_id in (select current_tenant_ids())
    and (empresa_id is null or can_access_empresa_regional((select auth.uid()), empresa_id, null))
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  );

-- ===========================================================
-- cartoes_credito: I/U/D exigem admin ou financeiro
-- ===========================================================
drop policy if exists cartoes_credito_modify_insert on public.cartoes_credito;
create policy cartoes_credito_modify_insert on public.cartoes_credito
  for insert to authenticated
  with check (
    tenant_id in (select current_tenant_ids())
    and can_access_empresa_regional((select auth.uid()), empresa_id, null)
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  );

drop policy if exists cartoes_credito_modify_update on public.cartoes_credito;
create policy cartoes_credito_modify_update on public.cartoes_credito
  for update to authenticated
  using (
    tenant_id in (select current_tenant_ids())
    and can_access_empresa_regional((select auth.uid()), empresa_id, null)
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  )
  with check (
    tenant_id in (select current_tenant_ids())
    and can_access_empresa_regional((select auth.uid()), empresa_id, null)
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  );

drop policy if exists cartoes_credito_modify_delete on public.cartoes_credito;
create policy cartoes_credito_modify_delete on public.cartoes_credito
  for delete to authenticated
  using (
    tenant_id in (select current_tenant_ids())
    and can_access_empresa_regional((select auth.uid()), empresa_id, null)
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  );

-- ===========================================================
-- plano_contas_tipos: I/U exigem admin ou financeiro
-- (DELETE não tem policy — authenticated nunca deletou)
-- ===========================================================
drop policy if exists tipos_insert on public.plano_contas_tipos;
create policy tipos_insert on public.plano_contas_tipos
  for insert to authenticated
  with check (
    is_tenant_member(tenant_id)
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  );

drop policy if exists tipos_update on public.plano_contas_tipos;
create policy tipos_update on public.plano_contas_tipos
  for update to authenticated
  using (
    is_tenant_member(tenant_id)
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  )
  with check (
    is_tenant_member(tenant_id)
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  );

-- ===========================================================
-- plano_contas_subtipos: I/U exigem admin ou financeiro
-- ===========================================================
drop policy if exists subtipos_insert on public.plano_contas_subtipos;
create policy subtipos_insert on public.plano_contas_subtipos
  for insert to authenticated
  with check (
    is_tenant_member(tenant_id)
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  );

drop policy if exists subtipos_update on public.plano_contas_subtipos;
create policy subtipos_update on public.plano_contas_subtipos
  for update to authenticated
  using (
    is_tenant_member(tenant_id)
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  )
  with check (
    is_tenant_member(tenant_id)
    and (is_tenant_admin(tenant_id) or is_tenant_financeiro(tenant_id))
  );

commit;
