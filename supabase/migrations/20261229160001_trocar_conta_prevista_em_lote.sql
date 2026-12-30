-- =============================================================================
-- Trocar a conta prevista de vários lançamentos em aberto de uma vez
-- =============================================================================
-- Decisão 371. O ⇄ da Movimentação troca a conta de um previsto por vez
-- (`trocar_conta_prevista`, decisão 299). Em 29/12/2026, tirar 23 recebimentos
-- da BB California exigiu uma migration. Esta função faz a mesma troca para a
-- lista que o financeiro marcou na tela, numa transação só: ou troca todos, ou
-- nenhum.
--
-- ADITIVA: só cria a função. Nenhum dado, tabela ou função existente muda.
--
-- As regras são as da troca individual, que ela chama para cada lançamento:
-- admin ou financeiro da empresa, conta bancária ativa da mesma empresa (cartão
-- não) e uma linha de auditoria por lançamento. `p_conta_id` nulo volta todos à
-- conta sugerida. Valor, datas, status e saldo não são tocados.
-- =============================================================================

create or replace function public.trocar_conta_prevista_em_lote(p_documentos jsonb, p_conta_id uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  -- O mesmo teto da tela.
  c_teto constant integer := 500;
  v_doc  record;
  v_n    integer := 0;
begin
  if p_documentos is null or jsonb_typeof(p_documentos) <> 'array' or jsonb_array_length(p_documentos) = 0 then
    raise exception 'Selecione ao menos um lançamento.';
  end if;
  if jsonb_array_length(p_documentos) > c_teto then
    raise exception 'Troque no máximo % lançamentos por vez.', c_teto;
  end if;

  -- Em ordem fixa: duas trocas ao mesmo tempo não se travam uma à outra.
  for v_doc in
    select distinct d.origem, d.id
      from jsonb_to_recordset(p_documentos) as d(origem text, id uuid)
     order by d.origem, d.id
  loop
    perform public.trocar_conta_prevista(v_doc.origem, v_doc.id, p_conta_id);
    v_n := v_n + 1;
  end loop;

  return v_n;
end;
$$;

revoke all on function public.trocar_conta_prevista_em_lote(jsonb, uuid) from public, anon;
grant execute on function public.trocar_conta_prevista_em_lote(jsonb, uuid) to authenticated;
