-- Migration: aplicar_fechamento_beneficios idempotente contra residuos.
--
-- Bug ate hoje: a RPC `aplicar_fechamento_beneficios` tem no UPDATE da folha PJ
-- a condicao `and d.desc_total > 0`. Isso impede zerar `desconto_beneficios`
-- em uma folha que PRECISA ir para 0 (caso tipico: colaborador hibrido
-- clt_recibo que mudou o regime dos beneficios de PJ para CLT). O fluxo
-- "desaplicar -> aplicar" normalmente fecharia o loop porque o desaplicar ja
-- zera `desconto_beneficios`. Porem:
--   - Qualquer edicao manual entre desaplicar e aplicar (edicao do RH,
--     recalculo, etc.) pode deixar residuo na folha.
--   - O caso real de 2026-11 (California prod) gerou 6 folhas com residuo
--     silencioso, somando R$ 3.200,25. Uma delas (LUFA) ficou com Bruto
--     fantasma R$ 8.331,80 no drawer (salario_base 8.000 + desconto_beneficios
--     residual 331,80) porque o financeiro ajustou so o `salario_base` depois
--     de aprovar errado uma vez.
--
-- Correcao desta migration:
--   1. Antes do UPDATE principal, zera `desconto_beneficios` em todas as
--      folhas PJ (tipo='salario', origem='california') que estao em
--      rascunho/avaliacao da competencia. Nao mexe no `salario_base`
--      (assume que o financeiro deixou o valor que ele quer pagar).
--   2. Remove a condicao `and d.desc_total > 0` para permitir que a
--      aplicacao normal tambem UPDATE linhas que vao para 0. Como o passo
--      (1) ja limpou, o UPDATE principal so vai afetar linhas com desconto
--      real novo.
--   3. Mantem todos os outros filtros (tipo salario, origem california,
--      competencia, permissao RH/admin).
--
-- Reaplicacao que resolve o cenario "mudou de PJ para CLT":
--   - desaplicar -> (zera salario+desc, delete snapshot)
--   - aplicar -> passo 1 reforca zerado, passo 2 UPDATE insere nada
--     (desc_total=0 para esse colab); folha fica limpa.
--
-- Zero impacto nas folhas ja enviadas (continuam travadas pelo desaplicar).
-- Zero impacto no snapshot historico (so mexe em folhas em rascunho).
--
-- CREATE OR REPLACE preserva o GRANT.

begin;

create or replace function public.aplicar_fechamento_beneficios(
  p_tenant_id uuid,
  p_ano int,
  p_mes int
)
returns table (
  fechamento_id uuid,
  qtd_vinculos int,
  total_empresa numeric,
  total_colaborador numeric,
  folha_linhas_afetadas int
)
language plpgsql
security definer
set search_path = public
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

  -- Passo 1 (NOVO): reset defensivo. Zera `desconto_beneficios` em folhas PJ
  -- em rascunho/avaliacao da competencia. Nao soma ao `salario_base` porque
  -- (a) o fluxo normal passa aqui depois do desaplicar (campo ja esta zero)
  -- e (b) se houver residuo por edicao manual, o financeiro ajustou o
  -- `salario_base` e espera pagar aquele valor. Garante idempotencia.
  update public.folhas_pagamento fp
     set desconto_beneficios = 0
   where fp.tenant_id = p_tenant_id
     and fp.competencia_ano = p_ano
     and fp.competencia_mes = p_mes
     and fp.tipo = 'salario'
     and fp.origem = 'california'
     and fp.status in ('rascunho', 'avaliacao')
     and fp.desconto_beneficios <> 0;

  -- Passo 2 (ALTERADO): UPDATE usa valor_colaborador_folha_pj do snapshot.
  -- Removido `and d.desc_total > 0`. Se desc_total = 0, o UPDATE nao muda
  -- nada agora (passo 1 ja zerou). Se > 0, aplica desconto e reduz salario.
  with desc_por_col as (
    select l.colaborador_id, sum(l.valor_colaborador_folha_pj) as desc_total
    from public.beneficio_fechamento_linha l
    where l.fechamento_id = v_fechamento_id
    group by l.colaborador_id
    having sum(l.valor_colaborador_folha_pj) > 0
  )
  update public.folhas_pagamento fp
    set salario_base = fp.salario_base - d.desc_total,
        desconto_beneficios = d.desc_total
    from desc_por_col d
   where fp.tenant_id = p_tenant_id
     and fp.colaborador_id = d.colaborador_id
     and fp.competencia_ano = p_ano
     and fp.competencia_mes = p_mes
     and fp.tipo = 'salario'
     and fp.origem = 'california';
  get diagnostics v_folha_linhas_afetadas = row_count;

  return query select v_fechamento_id, v_qtd_vinculos, v_total_empresa,
                      v_total_colaborador, v_folha_linhas_afetadas;
end;
$$;

grant execute on function public.aplicar_fechamento_beneficios(uuid, int, int) to authenticated;

commit;
