-- =============================================================================
-- Os juros de PP já lançados passam para o centro da baixa (decisão 309)
-- =============================================================================
-- Até 14/12/2026, `_lancar_juros_da_baixa` mandava os juros para
-- 11 · Despesa com Juros · 999. A regra nova (migration 20261214600001) põe os
-- juros no tipo e subtipo da baixa. Esta migration corrige os que já existiam.
--
-- Em 14/12 eram 7, todos de PP, todos de 11 · 999 para 02 · Custo Operacional ·
-- 999 Geral (provisório), somando R$ 477,47: PP-00264 (9,76), PP-00726 (1,77),
-- PP-00727 (2,76), PP-00641 (29,39), PP-00692 (148,15), PP-00886 (2,24) e
-- PP-01298 (283,40). Nenhum de avulsa ou recorrência.
--
-- Mudança DESTRUTIVA (sobrescreve o centro): confirmada pelo Tiago em
-- 14/12/2026 ("Sim, os dois": reclassificar os 7 e o push). A trava confere a
-- contagem e a soma antes de gravar; cada troca fica em audit_events.
-- =============================================================================

do $$
declare
  n  int;
  s  numeric;
begin
  create temp table _juros_309 on commit drop as
    select j.id, j.tenant_id, j.plano_conta_tipo_id as de_tipo, j.plano_conta_subtipo_id as de_sub,
           b.plano_conta_tipo_id as para_tipo, b.plano_conta_subtipo_id as para_sub, j.valor
      from public.lancamentos_financeiros j
      join public.lancamentos_financeiros b on b.id = j.juros_de_lancamento_id
     where j.origem = 'juros_baixa'
       and j.pedido_compra_id is not null
       and (j.plano_conta_tipo_id, j.plano_conta_subtipo_id)
           is distinct from (b.plano_conta_tipo_id, b.plano_conta_subtipo_id);

  select count(*), coalesce(sum(valor), 0) into n, s from _juros_309;
  if n <> 7 or s <> 477.47 then
    raise exception 'Esperava 7 juros somando 477,47; achou % somando %. Nada foi alterado.', n, s;
  end if;

  update public.lancamentos_financeiros l
     set plano_conta_tipo_id = a.para_tipo, plano_conta_subtipo_id = a.para_sub
    from _juros_309 a
   where l.id = a.id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  select a.tenant_id, 'lancamento_financeiro', a.id::text, 'lancamento.centro_alterado', null,
         jsonb_build_object('de', jsonb_build_object('tipo', a.de_tipo, 'subtipo', a.de_sub),
                            'para', jsonb_build_object('tipo', a.para_tipo, 'subtipo', a.para_sub),
                            'origem', 'migration_20261214600002', 'decisao', '309')
    from _juros_309 a;
end;
$$;
