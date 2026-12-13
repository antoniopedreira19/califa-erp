-- Fix crítico: aplicar_fechamento_beneficios tinha `status in ('rascunho','avaliacao')`
-- em 3 locais, mas o enum `folha_linha_status` NUNCA teve o valor `'avaliacao'`
-- (só rascunho/enviada/aprovada/pendente_correcao/paga/cancelada_rescisao).
-- Qualquer chamada runtime à fn quebra com `invalid input value for enum`.
--
-- Bug pré-existente desde migration 20261203200001 (idempotência contra resíduos);
-- herdado pelas migrations 20261213100003 e 20261213100005 desta frente de trabalho.
-- Como `aplicar_fechamento_beneficios` quase não é chamada depois do fluxo novo de
-- dez/26 (sem avulsa automática + sem aplicar no envio), ninguém exercitou — mas
-- descoberto no teste e2e sandbox desta spec.
--
-- Fix: trocar 'avaliacao' por 'pendente_correcao' (semântica real do que se quer
-- cobrir: status editável pelo RH). Comportamento efetivo igual onde o bug não
-- era exercitado + agora a fn funciona.
--
-- Spec: docs/superpowers/plans/2026-12-13-beneficios-retroativos.md

begin;

create or replace function public.aplicar_fechamento_beneficios(
  p_tenant_id uuid,
  p_ano integer,
  p_mes integer
)
returns table(
  fechamento_id uuid,
  qtd_vinculos integer,
  total_empresa numeric,
  total_colaborador numeric,
  folha_linhas_afetadas integer
)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_fechamento_id uuid;
  v_qtd_vinculos int;
  v_total_empresa numeric := 0;
  v_total_colaborador numeric := 0;
  v_folha_linhas_afetadas int := 0;
  r_bad record;
begin
  if not (public.is_tenant_admin(p_tenant_id) or public.is_tenant_rh(p_tenant_id)) then
    raise exception 'permissao_negada';
  end if;

  select nome into r_bad
  from public.beneficios
  where ativo = true
    and tenant_id = p_tenant_id
    and (fornecedor_id is null or empresa_id is null or dia_vencimento_fatura is null or regional_id is null)
  limit 1;
  if found then
    raise exception 'catalogo_incompleto: %', r_bad.nome;
  end if;

  if exists (
    select 1 from public.beneficio_fechamento_mensal
    where tenant_id = p_tenant_id and ano = p_ano and mes = p_mes
      and reaberto_em is null
  ) then
    raise exception 'competencia_ja_aplicada';
  end if;

  if not exists (
    select 1 from public.colaboradores c
    join public.colaborador_beneficio cb on cb.colaborador_id = c.id
    where c.tenant_id = p_tenant_id
      and cb.data_inicio <= (make_date(p_ano, p_mes, 1) + interval '1 month' - interval '1 day')::date
      and (cb.data_fim is null or cb.data_fim > make_date(p_ano, p_mes, 1))
  ) then
    raise exception 'nenhum_vinculo_ativo';
  end if;

  insert into public.beneficio_fechamento_mensal
    (tenant_id, ano, mes, fechado_em, fechado_por, reaberto_em, reaberto_por)
  values (p_tenant_id, p_ano, p_mes, now(), auth.uid(), null, null)
  returning id into v_fechamento_id;

  insert into public.beneficio_fechamento_linha (
    tenant_id, fechamento_id,
    colaborador_beneficio_id, colaborador_id, beneficio_id,
    beneficio_nome, beneficio_operadora, beneficio_tipo, modo_custeio,
    valor_titular, valor_dependentes_total, valor_integral, valor_empresa, valor_colaborador,
    valor_colaborador_folha_pj,
    qtd_dependentes_na_competencia
  )
  select
    p_tenant_id, v_fechamento_id,
    colaborador_beneficio_id, colaborador_id, beneficio_id,
    beneficio_nome, beneficio_operadora, beneficio_tipo, modo_custeio,
    valor_titular, valor_dependentes_total, valor_integral, valor_empresa, valor_colaborador,
    valor_colaborador_folha_pj,
    qtd_dependentes_na_competencia
  from public.fn_beneficios_calcular_fechamento(p_tenant_id, p_ano, p_mes);

  select count(*),
         coalesce(sum(l.valor_empresa), 0),
         coalesce(sum(l.valor_colaborador), 0)
    into v_qtd_vinculos, v_total_empresa, v_total_colaborador
    from public.beneficio_fechamento_linha l
   where l.fechamento_id = v_fechamento_id;

  -- FIX: 'avaliacao' trocado por 'pendente_correcao'.
  update public.folhas_pagamento fp
     set desconto_beneficios = 0
   where fp.tenant_id = p_tenant_id
     and fp.competencia_ano = p_ano
     and fp.competencia_mes = p_mes
     and fp.tipo = 'salario'
     and fp.origem = 'california'
     and fp.status in ('rascunho', 'pendente_correcao')
     and fp.desconto_beneficios <> 0;

  with desc_por_col as (
    select l.colaborador_id,
           sum(l.valor_colaborador_folha_pj) as desc_mensalidade
      from public.beneficio_fechamento_linha l
     where l.fechamento_id = v_fechamento_id
     group by l.colaborador_id
  ),
  retro_por_col as (
    select r.colaborador_id,
           sum(r.valor) as desc_retro
      from public.beneficio_retroativos r
      join public.colaborador_beneficio cb on cb.id = r.colaborador_beneficio_id
     where r.competencia_cobranca_ano = p_ano
       and r.competencia_cobranca_mes = p_mes
       and r.cobrado_em_folha_id is null
       and (cb.desconto_titular_em = 'pj' or cb.desconto_deps_em = 'pj')
       and exists (
         select 1 from public.colaboradores c
         where c.id = r.colaborador_id and c.tenant_id = p_tenant_id
       )
     group by r.colaborador_id
  ),
  total_por_col as (
    select coalesce(d.colaborador_id, rt.colaborador_id) as colaborador_id,
           coalesce(d.desc_mensalidade, 0) + coalesce(rt.desc_retro, 0) as desc_total
      from desc_por_col d
      full outer join retro_por_col rt on rt.colaborador_id = d.colaborador_id
  )
  update public.folhas_pagamento fp
     set salario_base = fp.salario_base - t.desc_total,
         desconto_beneficios = t.desc_total
    from total_por_col t
   where fp.tenant_id = p_tenant_id
     and fp.colaborador_id = t.colaborador_id
     and fp.competencia_ano = p_ano
     and fp.competencia_mes = p_mes
     and fp.tipo = 'salario'
     and fp.origem = 'california'
     and fp.status in ('rascunho','pendente_correcao')
     and t.desc_total > 0;
  get diagnostics v_folha_linhas_afetadas = row_count;

  update public.beneficio_retroativos
     set cobrado_em_folha_id = fp.id
    from public.folhas_pagamento fp
    join public.colaborador_beneficio cb
      on cb.id = public.beneficio_retroativos.colaborador_beneficio_id
   where fp.tenant_id = p_tenant_id
     and fp.competencia_ano = p_ano
     and fp.competencia_mes = p_mes
     and fp.tipo = 'salario'
     and fp.origem = 'california'
     and fp.status in ('rascunho','pendente_correcao')
     and public.beneficio_retroativos.colaborador_id = fp.colaborador_id
     and public.beneficio_retroativos.competencia_cobranca_ano = p_ano
     and public.beneficio_retroativos.competencia_cobranca_mes = p_mes
     and public.beneficio_retroativos.cobrado_em_folha_id is null
     and (cb.desconto_titular_em = 'pj' or cb.desconto_deps_em = 'pj');

  return query select v_fechamento_id, v_qtd_vinculos, v_total_empresa,
                      v_total_colaborador, v_folha_linhas_afetadas;
end;
$$;

commit;
