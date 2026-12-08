-- Migration: RPC aprovar_solicitacao_beneficio — materialização atômica do vínculo
-- Spec: docs/superpowers/specs/2026-12-08-solicitacao-beneficios-design.md §RPC de aprovação
-- Plan: .superpowers/sdd/2026-12-08-solicitacao-beneficios/task-2-brief.md
--
-- Fluxo:
--   1. Valida solicitação (existe, está pendente, caller tem permissão, sem cross-tenant).
--   2. Para cada dependente novo (payload sem dependente_id): INSERT em dependentes → captura id.
--   3. INSERT em colaborador_beneficio → captura vinculo_id.
--   4. Para cada dependente (referenciado ou recém-materializado):
--      INSERT em colaborador_beneficio_dependente.
--   5. UPDATE solicitacao_beneficio SET status='aprovada' + campos de aprovação.
--   6. RETURN jsonb_build_object('ok', true, 'vinculo_id', <uuid>).
--
-- SECURITY DEFINER porque o caller (perfil RH) não teria permissão direta de INSERT
-- em colaborador_beneficio e dependentes sem a RLS do próprio colaborador.
-- search_path fixo = 'public' previne hijack.
-- Transação implícita: qualquer raise faz rollback total.

create or replace function public.aprovar_solicitacao_beneficio(
  p_solicitacao_id  uuid,
  p_modo_custeio    public.beneficio_modo_custeio,
  p_data_inicio     date,
  p_observacao_rh   text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sol           public.solicitacao_beneficio%rowtype;
  v_benef_tenant  uuid;
  v_vinculo_id    uuid;
  v_dep_id        uuid;
  v_novo_dep_id   uuid;
  rec             record;
begin
  -- -------------------------------------------------------------------------
  -- 1. Carrega a solicitação
  -- -------------------------------------------------------------------------
  select * into v_sol
    from public.solicitacao_beneficio
   where id = p_solicitacao_id;

  -- Validação 1: solicitação existe
  if not found then
    raise exception 'Solicitação não encontrada (id=%).', p_solicitacao_id;
  end if;

  -- Validação 2: status deve ser pendente (proteção contra double-click / race)
  if v_sol.status <> 'pendente' then
    raise exception 'Solicitação não está pendente (status atual: %).', v_sol.status;
  end if;

  -- Validação 3: caller deve ser admin ou RH do tenant da solicitação
  if not (
    public.is_tenant_admin(v_sol.tenant_id)
    or public.is_tenant_rh(v_sol.tenant_id)
  ) then
    raise exception 'Sem permissão para aprovar solicitações deste tenant.';
  end if;

  -- Validação 4: benefício deve pertencer ao mesmo tenant (bloqueia cross-tenant)
  select tenant_id into v_benef_tenant
    from public.beneficios
   where id = v_sol.beneficio_id;

  if v_benef_tenant is distinct from v_sol.tenant_id then
    raise exception 'Benefício de outro tenant — operação não permitida.';
  end if;

  -- -------------------------------------------------------------------------
  -- 2. Materializa dependentes novos (Caminho B: payload sem dependente_id)
  --    Para cada linha de solicitacao_beneficio_dependente sem dependente_id,
  --    cria o registro em dependentes e guarda o id gerado numa tabela temporária.
  -- -------------------------------------------------------------------------
  create temp table if not exists _aprov_dep_ids (
    sbd_id        uuid primary key,
    dependente_id uuid not null
  ) on commit drop;

  -- Limpa caso a função tenha sido chamada em série na mesma sessão (improvável, mas seguro)
  delete from _aprov_dep_ids;

  for rec in
    select id, nome, cpf, data_nascimento, parentesco, observacao
      from public.solicitacao_beneficio_dependente
     where solicitacao_id = p_solicitacao_id
       and dependente_id is null   -- Caminho B: payload novo
  loop
    insert into public.dependentes (
      tenant_id,
      colaborador_id,
      nome,
      cpf,
      data_nascimento,
      parentesco,
      data_inicio,
      observacao
    )
    values (
      v_sol.tenant_id,
      v_sol.colaborador_id,
      rec.nome,
      rec.cpf,
      rec.data_nascimento,
      rec.parentesco,
      p_data_inicio,   -- mesmo dia em que começa a cobertura
      rec.observacao
    )
    returning id into v_novo_dep_id;

    insert into _aprov_dep_ids (sbd_id, dependente_id)
    values (rec.id, v_novo_dep_id);
  end loop;

  -- -------------------------------------------------------------------------
  -- 3. Cria o vínculo colaborador × benefício
  -- -------------------------------------------------------------------------
  begin
    insert into public.colaborador_beneficio (
      tenant_id,
      colaborador_id,
      beneficio_id,
      modo_custeio,
      data_inicio,
      created_by
    )
    values (
      v_sol.tenant_id,
      v_sol.colaborador_id,
      v_sol.beneficio_id,
      p_modo_custeio,
      p_data_inicio,
      auth.uid()
    )
    returning id into v_vinculo_id;
  exception
    when unique_violation then
      raise exception 'Colaborador já tem vínculo ativo neste plano — não é possível aprovar.';
  end;

  -- -------------------------------------------------------------------------
  -- 4. Liga os dependentes ao novo vínculo
  --    Caminho A: dependente já existia → dependente_id direto da tabela
  --    Caminho B: dependente recém-materializado → id na temp table
  -- -------------------------------------------------------------------------
  for rec in
    select
      sbd.id,
      coalesce(sbd.dependente_id, tmp.dependente_id) as dep_id
    from public.solicitacao_beneficio_dependente sbd
    left join _aprov_dep_ids tmp on tmp.sbd_id = sbd.id
   where sbd.solicitacao_id = p_solicitacao_id
  loop
    if rec.dep_id is null then
      -- Não deve acontecer se constraint sbd_xor_dep estiver íntegra
      raise exception 'Dependente sem id resolvido — verifique constraint sbd_xor_dep (sbd_id=%).', rec.id;
    end if;

    begin
      insert into public.colaborador_beneficio_dependente (
        colaborador_beneficio_id,
        dependente_id,
        data_inicio
      )
      values (
        v_vinculo_id,
        rec.dep_id,
        p_data_inicio
      );
    exception
      when unique_violation then
        raise exception 'Dependente já está incluído neste vínculo (dependente_id=%).', rec.dep_id;
    end;
  end loop;

  -- -------------------------------------------------------------------------
  -- 5. Marca a solicitação como aprovada
  -- -------------------------------------------------------------------------
  update public.solicitacao_beneficio
     set status               = 'aprovada',
         modo_custeio_aprovado = p_modo_custeio,
         data_inicio_aprovado  = p_data_inicio,
         observacao_rh         = p_observacao_rh,
         resolvido_por         = auth.uid(),
         resolvido_em          = now(),
         updated_at            = now()
   where id = p_solicitacao_id;

  -- -------------------------------------------------------------------------
  -- 6. Retorna resultado
  -- -------------------------------------------------------------------------
  return jsonb_build_object('ok', true, 'vinculo_id', v_vinculo_id);
end;
$$;

-- =============================================================================
-- GRANTS
-- =============================================================================

-- Revoga de public e anon (boa prática defensiva)
revoke all on function public.aprovar_solicitacao_beneficio(
  uuid, public.beneficio_modo_custeio, date, text
) from public;

revoke all on function public.aprovar_solicitacao_beneficio(
  uuid, public.beneficio_modo_custeio, date, text
) from anon;

-- Apenas usuários autenticados (RH/admin validado internamente pela função)
grant execute on function public.aprovar_solicitacao_beneficio(
  uuid, public.beneficio_modo_custeio, date, text
) to authenticated;

comment on function public.aprovar_solicitacao_beneficio(
  uuid, public.beneficio_modo_custeio, date, text
) is
  'RPC atômica de aprovação de solicitação de benefício. '
  'Materializa dependentes novos → cria vínculo colaborador_beneficio → liga dependentes → marca solicitação como aprovada. '
  'SECURITY DEFINER: o RH não precisa ter permissão direta nas tabelas subjacentes. '
  'Qualquer violação faz rollback total (transação implícita do bloco PL/pgSQL).';
