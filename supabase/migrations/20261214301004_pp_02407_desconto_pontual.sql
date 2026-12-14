-- Correção pontual: PP-02407 (a PP-01991 refeita) fecha em 3.400,00.
--
-- Por quê: o banco pagou 3.400,00 em 08/12 (dentro do PIX de 41.858,33 ao
-- fornecedor, linha 136b75fd) por uma PP de 3.500,00. A baixa saiu parcial e
-- deixou 100,00 em aberto. O Tiago decidiu em 14/12 ("Pode lançar como 3.400" /
-- "Sim, feche assim") que a PP vale o que foi pago, sem saldo a pagar.
--
-- O caminho de sempre não serve: o desconto da decisão 307
-- (`_registrar_diferenca_na_baixa`) só aceita baixa ainda sem linha do banco, e
-- desfazer a linha pela tela cancelaria as 8 baixas do mesmo PIX. Esta função
-- aceita só esta baixa: solta a linha, registra o desconto de 100,00 (quita a
-- parcela; o Realizado fica nos 3.400,00 pagos) e religa a mesma linha, numa
-- transação. É removida pela migration seguinte.

create or replace function public.pp_02407_desconto_pontual()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c_baixa  constant uuid := '3f2739f9-9e32-4b4b-808d-4efaf110c823';
  c_linha  constant uuid := '136b75fd-cbd7-4737-814d-b35b004bbb10';
  c_motivo constant text := 'PP refeita pelo valor pago (3.400,00): decisão do Tiago em 14/12, sem saldo a pagar.';
  v_l   public.lancamentos_financeiros%rowtype;
  v_uid uuid;
begin
  select * into v_l from public.lancamentos_financeiros where id = c_baixa for update;
  if not found then raise exception 'Baixa não encontrada.'; end if;
  if v_l.extrato_linha_id is distinct from c_linha then
    raise exception 'A baixa não está mais na linha de 08/12: nada foi feito.';
  end if;
  v_uid := public._exige_financeiro_para_baixar(v_l.tenant_id);

  update public.lancamentos_financeiros set extrato_linha_id = null where id = c_baixa;
  perform public._registrar_diferenca_na_baixa(c_baixa, 'desconto', c_motivo, null, v_uid);
  update public.lancamentos_financeiros set extrato_linha_id = c_linha where id = c_baixa;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_l.tenant_id, 'pedido_compra', v_l.pedido_compra_id::text, 'pedido_compra.desconto_pontual', v_uid,
          jsonb_build_object('pp_codigo', 'PP-02407', 'lancamento_id', c_baixa, 'linha_id', c_linha,
                             'valor_pago', v_l.valor, 'desconto', 100, 'motivo', c_motivo, 'correcao_pontual', true));

  return (select jsonb_build_object('ajuste', ajuste_valor, 'tipo', diferenca_tipo, 'linha', extrato_linha_id)
            from public.lancamentos_financeiros where id = c_baixa);
end;
$function$;

revoke all on function public.pp_02407_desconto_pontual() from public, anon;
grant execute on function public.pp_02407_desconto_pontual() to authenticated;
