-- Renomeia "Comitê de Aprovações" para "Aprovações" nas mensagens das
-- exceções do banco (10/12/2026).
--
-- O módulo passa a se chamar só "Aprovações" na UI. Esta migration só
-- atualiza o texto das `raise exception` nas quatro funções do fluxo
-- (comite_pedido_guarda, comite_trava_versao_pendente,
-- versao_confere_limites_na_aprovacao, pp_confere_orcado_na_geracao).
-- Nada de assinatura, parâmetros, lógica ou objetos muda — só a frase
-- que o usuário vê quando o banco barra uma ação.
--
-- Aditiva: `create or replace function` com corpo idêntico ao atual,
-- apenas com os literais de texto renomeados. Nomes das funções, dos
-- triggers, enums, tabelas e colunas (`comite_*`) continuam como estão
-- no banco — são identificadores de código, nunca ficaram visíveis ao
-- usuário.

begin;

-- 1. comite_pedido_guarda: a última versão vem de
--    20261028500001_excecao_no_fechamento_pelo_gp_e_comite.sql.
create or replace function public.comite_pedido_guarda()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_lim record;
  v_versao public.versoes_orcamento;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pendente' then
      raise exception 'O pedido de aprovação nasce pendente.';
    end if;
    if (select auth.uid()) is not null then
      new.enviado_por := (select auth.uid());
    end if;
    new.enviado_em := now();
    new.decidido_por := null;
    new.decidido_em := null;
    new.comentario := null;
    if new.tipo = 'versao' then
      select v.orcamento_id into new.orcamento_id
        from public.versoes_orcamento v
       where v.id = new.versao_orcamento_id and v.tenant_id = new.tenant_id;
      if new.orcamento_id is null then
        raise exception 'Versão não encontrada.';
      end if;
      select * into v_versao from public.versoes_orcamento where id = new.versao_orcamento_id;
      select l.itens_acima, l.resultado_geral, l.valor_job into v_lim
        from public.versao_limites(new.versao_orcamento_id) l;
      new.snapshot := jsonb_build_object('itens_acima', v_lim.itens_acima, 'resultado_geral', v_lim.resultado_geral, 'valor_job', v_lim.valor_job,
                                         'excecao', public.comite_retrato_da_excecao(v_versao));
    else
      select a.job_id, a.item_realizado_id into new.job_id, new.item_realizado_id
        from public.pedidos_compra_a_emitir a
       where a.id = new.pp_a_emitir_id and a.tenant_id = new.tenant_id and a.excluida_em is null and a.pp_id is null;
      if new.job_id is null then
        raise exception 'PP a emitir não encontrada.';
      end if;
      new.snapshot := public.comite_retrato_da_pp(new.pp_a_emitir_id);
    end if;
    return new;
  end if;

  if old.status <> 'pendente' then
    raise exception 'Este pedido de aprovação já foi encerrado.' using errcode = '42501';
  end if;
  if new.tenant_id <> old.tenant_id or new.tipo <> old.tipo
     or new.versao_orcamento_id is distinct from old.versao_orcamento_id
     or new.orcamento_id is distinct from old.orcamento_id
     or new.pp_a_emitir_id is distinct from old.pp_a_emitir_id
     or new.job_id is distinct from old.job_id
     or new.item_realizado_id is distinct from old.item_realizado_id
     or new.enviado_por <> old.enviado_por or new.enviado_em <> old.enviado_em
     or new.motivo <> old.motivo then
    raise exception 'O pedido de aprovação não pode ser alterado.' using errcode = '42501';
  end if;

  if new.status = 'cancelado' then
    new.decidido_por := null;
    new.decidido_em := null;
    new.snapshot := old.snapshot;
  elsif new.status in ('aprovado', 'devolvido') then
    if (select auth.uid()) is not null and not public.pode_decidir_no_comite(old.tenant_id) then
      raise exception 'Só um membro de Aprovações decide este pedido.' using errcode = '42501';
    end if;
    new.decidido_por := coalesce((select auth.uid()), new.decidido_por);
    new.decidido_em := now();
    if old.tipo = 'versao' then
      select * into v_versao from public.versoes_orcamento where id = old.versao_orcamento_id;
      select l.itens_acima, l.resultado_geral, l.valor_job into v_lim
        from public.versao_limites(old.versao_orcamento_id) l;
      new.snapshot := jsonb_build_object('itens_acima', v_lim.itens_acima, 'resultado_geral', v_lim.resultado_geral, 'valor_job', v_lim.valor_job,
                                         'excecao', public.comite_retrato_da_excecao(v_versao));
    else
      new.snapshot := public.comite_retrato_da_pp(old.pp_a_emitir_id);
    end if;
  elsif new.status = 'pendente' then
    new.snapshot := old.snapshot;
  end if;
  return new;
end;
$function$;

-- 2. comite_trava_versao_pendente: versão vigente vem de
--    20261027970001_comite_de_aprovacoes.sql (não foi redefinida depois).
create or replace function public.comite_trava_versao_pendente()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_versao uuid;
begin
  if (select auth.uid()) is null then return coalesce(new, old); end if;
  if tg_table_name = 'versoes_orcamento' then
    v_versao := new.id;
  elsif tg_op = 'DELETE' then
    v_versao := old.versao_orcamento_id;
  else
    v_versao := new.versao_orcamento_id;
  end if;
  if exists (
    select 1 from public.comite_pedidos p
     where p.versao_orcamento_id = v_versao and p.status = 'pendente'
  ) then
    raise exception 'A versão está aguardando aprovação. Cancele o envio para editar.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

-- 3. versao_confere_limites_na_aprovacao: a última versão vem de
--    20261028500001_excecao_no_fechamento_pelo_gp_e_comite.sql.
create or replace function public.versao_confere_limites_na_aprovacao()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_sit jsonb;
begin
  if new.status <> 'aprovada' or old.status = 'aprovada' then return new; end if;
  v_sit := public.comite_situacao_da_versao(new.id);
  if v_sit is null or not coalesce((v_sit->>'regra')::boolean, false) then return new; end if;
  if (v_sit->>'direto')::boolean or (v_sit->>'coberta')::boolean then return new; end if;
  raise exception 'Esta versão precisa passar por Aprovações: %. Solicite a aprovação.',
    concat_ws(' e ',
      case when (v_sit->>'planejado')::boolean then 'há item com planejado acima do orçado' end,
      case when (v_sit->>'resultado')::boolean
        then 'o resultado geral está abaixo de '
             || replace(replace(to_char((v_sit->>'resultado_minimo')::numeric, 'FM990.0'), '.0', ''), '.', ',') || '%' end,
      case when (v_sit->>'excecao')::boolean then 'há exceção no fechamento do internacional' end)
    using errcode = '42501';
end;
$function$;

-- 4. pp_confere_orcado_na_geracao: versão vigente vem de
--    20261027970001_comite_de_aprovacoes.sql (não foi redefinida depois).
create or replace function public.pp_confere_orcado_na_geracao()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_orcado numeric;
  v_realizado numeric;
  v_devolvido numeric;
  v_linha_vermelha boolean;
  v_cfg public.comite_config;
  v_excesso numeric;
begin
  if new.status = 'cancelada' then return new; end if;
  if tg_op = 'UPDATE' and new.status <> 'gerada'
     and old.status <> 'cancelada'
     and new.valor is not distinct from old.valor
     and new.item_realizado_id is not distinct from old.item_realizado_id
     and new.tenant_id is not distinct from old.tenant_id then return new; end if;

  perform 1 from public.jobs_itens_realizado
   where id = new.item_realizado_id and tenant_id = new.tenant_id for update;
  select o.total_orcado, o.linha_vermelha into v_orcado, v_linha_vermelha
    from public.jobs_itens_realizado r
    join public.jobs_itens_orcado o
      on o.id = r.job_item_orcado_id
      or (r.job_item_orcado_id is null and o.item_versao_id = r.item_id and o.job_id = r.job_id)
   where r.id = new.item_realizado_id and r.tenant_id = new.tenant_id
     and o.tenant_id = new.tenant_id;
  if v_orcado is null then
    raise exception 'Não foi possível conferir o orçado do item da PP.';
  end if;

  v_cfg := public.comite_regras(new.tenant_id);
  if v_cfg.admin_direto and public.is_tenant_admin(new.tenant_id) then return new; end if;
  if not v_cfg.pp_ligado then return new; end if;
  if v_linha_vermelha and not v_cfg.linhas_vermelhas then return new; end if;

  select coalesce(sum(p.valor), 0) + new.valor into v_realizado
    from public.pedidos_compra p
   where p.item_realizado_id = new.item_realizado_id and p.tenant_id = new.tenant_id
     and p.id <> new.id and p.status <> 'cancelada';
  select coalesce(sum(pv.valor_devolvido), 0) into v_devolvido
    from public.pp_verba_prestacoes pv
    join public.pedidos_compra p on p.id = pv.pedido_compra_id
   where p.item_realizado_id = new.item_realizado_id and p.tenant_id = new.tenant_id
     and (p.status <> 'cancelada' or p.id = new.id) and pv.status = 'aprovada';
  v_excesso := round(v_realizado - v_devolvido, 2) - v_orcado;
  if v_excesso <= 0.005 then return new; end if;
  if v_cfg.tolerancia_ligada
     and v_excesso <= v_cfg.tolerancia_valor + 0.005
     and v_excesso <= v_orcado * v_cfg.tolerancia_pct / 100 + 0.005 then
    return new;
  end if;
  if public.comite_pp_aprovada(new.tenant_id, new.id, new.valor) then return new; end if;
  raise exception 'Esta PP precisa passar por Aprovações: o realizado acumulado do item ultrapassa o orçado. Salve a PP a emitir e solicite a aprovação.' using errcode = '42501';
end;
$$;

commit;
