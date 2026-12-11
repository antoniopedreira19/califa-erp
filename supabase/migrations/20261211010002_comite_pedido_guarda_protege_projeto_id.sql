-- Fix round 1 (2026-12-11):
--   B1: comite_pedido_guarda não protegia projeto_id contra UPDATE — adicionado
--       à cláusula de imutabilidade.
--   M1: comite_pedidos_resolve_projeto tinha mensagem de exceção sem acentos —
--       corrigido para pt-BR completo.
--
-- Ambas as funções são recriadas via CREATE OR REPLACE.
-- Nenhuma estrutura de tabela ou policy é alterada.

begin;

-- ---------------------------------------------------------------------------
-- M1: comite_pedidos_resolve_projeto — mensagem corrigida para pt-BR completo
-- ---------------------------------------------------------------------------

create or replace function public.comite_pedidos_set_projeto()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.projeto_id := public.comite_pedidos_resolve_projeto(new);
  if new.projeto_id is null and new.tipo in ('versao', 'pp') then
    raise exception 'pedido sem orçamento nem job: não foi possível determinar o projeto_id do pedido tipo ''%''', new.tipo;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- B1: comite_pedido_guarda — adiciona projeto_id à cláusula de imutabilidade
-- ---------------------------------------------------------------------------

create or replace function public.comite_pedido_guarda()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lim record;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pendente' then
      raise exception 'O pedido ao Comitê nasce pendente.';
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
      select l.itens_acima, l.resultado_geral into v_lim
        from public.versao_limites(new.versao_orcamento_id) l;
      new.snapshot := jsonb_build_object('itens_acima', v_lim.itens_acima, 'resultado_geral', v_lim.resultado_geral);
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

  -- UPDATE: só sai de pendente, e o alvo não muda.
  if old.status <> 'pendente' then
    raise exception 'Este pedido ao Comitê já foi encerrado.' using errcode = '42501';
  end if;
  if new.tenant_id <> old.tenant_id or new.tipo <> old.tipo
     or new.versao_orcamento_id is distinct from old.versao_orcamento_id
     or new.orcamento_id is distinct from old.orcamento_id
     or new.pp_a_emitir_id is distinct from old.pp_a_emitir_id
     or new.job_id is distinct from old.job_id
     or new.item_realizado_id is distinct from old.item_realizado_id
     or new.enviado_por <> old.enviado_por or new.enviado_em <> old.enviado_em
     or new.motivo <> old.motivo
     or new.projeto_id is distinct from old.projeto_id then   -- B1: protege projeto_id
    raise exception 'O pedido ao Comitê não pode ser alterado.' using errcode = '42501';
  end if;

  if new.status = 'cancelado' then
    new.decidido_por := null;
    new.decidido_em := null;
    new.snapshot := old.snapshot;
  elsif new.status in ('aprovado', 'devolvido') then
    -- Decisão 306: passa old.id para verificar cobertura de escopo
    if (select auth.uid()) is not null and not public.pode_decidir_no_comite(old.tenant_id, old.id) then
      raise exception 'Só um membro do Comitê de Aprovações decide este pedido.' using errcode = '42501';
    end if;
    new.decidido_por := coalesce((select auth.uid()), new.decidido_por);
    new.decidido_em := now();
    if old.tipo = 'versao' then
      select l.itens_acima, l.resultado_geral into v_lim
        from public.versao_limites(old.versao_orcamento_id) l;
      new.snapshot := jsonb_build_object('itens_acima', v_lim.itens_acima, 'resultado_geral', v_lim.resultado_geral);
    else
      new.snapshot := public.comite_retrato_da_pp(old.pp_a_emitir_id);
    end if;
  elsif new.status = 'pendente' then
    new.snapshot := old.snapshot;
  end if;
  return new;
end;
$$;

commit;
