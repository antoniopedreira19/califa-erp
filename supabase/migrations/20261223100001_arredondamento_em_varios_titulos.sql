-- Decisão 307, entrega 4 (23/12/2026): o arredondamento da Conciliação dia a
-- dia na linha do banco que paga (ou recebe) DOIS OU MAIS títulos.
--
-- O caso (22/12/2026): a linha de 09/12, de −6.117,93, paga dois títulos de
-- R$ 3.058,97 (soma 6.117,94): R$ 0,01 de diferença. Outro igual: dois avulsos
-- de 8.625,28 (17.250,56) contra o débito de 17.250,50. A
-- `arredondar_baixa_e_conciliar` só aceita UMA baixa, e a linha não fechava.
--
-- A regra é a mesma do título único (Tiago: "que o processo funcione
-- exatamente igual"): até `_limite_do_arredondamento()` no TOTAL da linha,
-- para mais ou para menos, no pagamento e no recebimento. A diferença inteira
-- entra em UMA baixa (`p_ajuste_lancamento_id`: a tela manda a do título de
-- maior valor e, no empate, a do último); as outras ficam pelo valor cheio.
-- Quem grava o ajuste, as travas (cartão, juros, verba com prestação enviada,
-- limite) e a auditoria `financeiro.diferenca_na_baixa` continua sendo a
-- `_registrar_diferenca_na_baixa`, sem mudança. A `conciliar_linha` confere
-- que a soma das baixas fecha com a linha no centavo.
--
-- Aditiva: função nova. A `arredondar_baixa_e_conciliar(uuid, uuid)` fica como
-- está (a versão publicada ainda a chama).

create or replace function public.arredondar_baixas_e_conciliar(
  p_linha_id uuid,
  p_lancamento_ids uuid[],
  p_ajuste_lancamento_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_linha  extrato_linhas%rowtype;
  v_uid    uuid;
  v_l      public.lancamentos_financeiros%rowtype;
  v_n      integer;
  v_soma   numeric;
  v_dif    numeric;
  v_ajuste numeric;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor = 0 then
    raise exception 'A linha do banco não tem valor.';
  end if;
  if coalesce(cardinality(p_lancamento_ids), 0) = 0 then
    raise exception 'Escolha o título que esta linha do banco pagou.';
  end if;
  if cardinality(p_lancamento_ids) <> (select count(distinct x) from unnest(p_lancamento_ids) x)
     or not (p_ajuste_lancamento_id = any (p_lancamento_ids)) then
    raise exception 'As baixas do arredondamento não conferem: recarregue a página.';
  end if;

  perform 1 from public.lancamentos_financeiros where id = any (p_lancamento_ids) for update;

  -- Todas as baixas são desta conta, livres, no sentido da linha e de título
  -- que aceita o arredondamento (PP, avulsa ou NF a receber).
  select count(*)::int, coalesce(sum(valor), 0)
    into v_n, v_soma
    from public.lancamentos_financeiros
   where id = any (p_lancamento_ids)
     and tenant_id = v_linha.tenant_id
     and conta_bancaria_id = v_linha.conta_bancaria_id
     and extrato_linha_id is null
     and (natureza = 'entrada') = (v_linha.valor > 0)
     and origem in ('pp_baixa', 'avulsa_baixa', 'titulo_baixa');
  if v_n <> cardinality(p_lancamento_ids) then
    raise exception 'Alguma baixa não é desta conta, já está conciliada ou está no sentido contrário da linha do banco.';
  end if;

  select * into v_l from public.lancamentos_financeiros where id = p_ajuste_lancamento_id;

  -- O mesmo cálculo do título único, pela soma: o lançamento guarda o valor sem sinal.
  v_dif := round(abs(v_linha.valor) - v_soma, 2);
  if v_dif > 0.004 then
    v_ajuste := -v_dif;
  elsif v_dif > -0.005 then
    v_ajuste := public._falta_do_documento_da_baixa(v_l);
  else
    raise exception 'As baixas passam do valor da linha do banco.';
  end if;

  perform public._registrar_diferenca_na_baixa(v_l.id, 'arredondamento', null, v_ajuste, v_uid);
  perform public.conciliar_linha(p_linha_id, p_lancamento_ids, 'baixa', null, null);

  return jsonb_build_object('ajuste', v_ajuste, 'lancamento_id', v_l.id, 'baixas', v_n);
end;
$function$;

comment on function public.arredondar_baixas_e_conciliar(uuid, uuid[], uuid) is
  'Decisão 307, entrega 4: arredondamento (até R$ 2,00 no total da linha) com um ou mais títulos; o ajuste entra numa baixa só e a linha é conciliada com todas.';

revoke all on function public.arredondar_baixas_e_conciliar(uuid, uuid[], uuid) from public, anon;
grant execute on function public.arredondar_baixas_e_conciliar(uuid, uuid[], uuid) to authenticated;
