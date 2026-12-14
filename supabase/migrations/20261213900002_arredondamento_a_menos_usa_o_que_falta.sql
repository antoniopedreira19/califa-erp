-- Decisão 307, correção achada no teste do Sandbox (13/12/2026): no
-- arredondamento a MENOS, a baixa sai pelo valor do banco (o título menos a
-- diferença), então a linha e o lançamento já batem e a diferença calculada
-- entre os dois dava zero ("O arredondamento é de até R$ 2,00"). Agora:
-- - o banco pagou a mais que a baixa: o ajuste é negativo (o lançamento sobe);
-- - a linha e a baixa batem: o ajuste é o que falta do título (positivo).
create or replace function public.arredondar_baixa_e_conciliar(p_linha_id uuid, p_lancamento_id uuid)
returns jsonb
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_linha  extrato_linhas%rowtype;
  v_uid    uuid;
  v_l      public.lancamentos_financeiros%rowtype;
  v_dif    numeric;
  v_ajuste numeric;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor >= 0 then
    raise exception 'O arredondamento é de uma linha de saída do banco.';
  end if;

  select * into v_l from public.lancamentos_financeiros where id = p_lancamento_id;
  if not found or v_l.tenant_id <> v_linha.tenant_id or v_l.conta_bancaria_id <> v_linha.conta_bancaria_id then
    raise exception 'A baixa não é desta conta.';
  end if;

  v_dif := round(abs(v_linha.valor) - v_l.valor, 2);
  if v_dif > 0.004 then
    v_ajuste := -v_dif;
  elsif v_dif > -0.005 then
    v_ajuste := public._falta_do_documento_da_baixa(v_l);
  else
    raise exception 'A baixa passa do valor da linha do banco.';
  end if;

  perform public._registrar_diferenca_na_baixa(v_l.id, 'arredondamento', null, v_ajuste, v_uid);
  perform public.conciliar_linha(p_linha_id, array[v_l.id], 'baixa', null, null);

  return jsonb_build_object('ajuste', v_ajuste);
end;
$$;

revoke all on function public.arredondar_baixa_e_conciliar(uuid, uuid) from public, anon;
grant execute on function public.arredondar_baixa_e_conciliar(uuid, uuid) to authenticated;
