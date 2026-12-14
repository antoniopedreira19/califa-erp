-- Decisão 307, entrega 3 (14/12/2026): o "Conciliar" no lugar do "Completar".
--
-- O Tiago aprovou a v8 do protótipo "Valor pago diferente da PP": na Conciliação
-- automática, o pago a mais, o desconto do fornecedor e a baixa parcial levam o
-- motivo escrito na própria linha, e os juros e multa saem num clique em qualquer
-- forma de pagamento (antes, só no boleto, e pelo pop-up nos outros casos). O
-- "Completar" fica só para a retenção na fonte.
--
-- Duas funções novas, no molde de `arredondar_baixa_e_conciliar` (a baixa pelo
-- lote já foi feita pela tela, com o valor certo; a função registra o que falta
-- e liga a linha):
--
--   * juros_e_conciliar(linha, baixa): o banco pagou mais que a baixa; a
--     diferença entra como juros e multa (`_lancar_juros_da_baixa`, no centro do
--     título, decisão 309) e a linha é conciliada. A forma de pagamento não
--     importa: quem escolheu "Juros e multa" na linha foi a pessoa.
--   * diferenca_e_conciliar(linha, baixa, tipo, motivo): o desconto do
--     fornecedor (quita o título com menos) ou o motivo da baixa parcial
--     (combinado, erro, outro), pela `_registrar_diferenca_na_baixa`, e a
--     linha conciliada.
--
-- As duas exigem o papel da conciliação (`_exige_financeiro_conciliacao`), só
-- pagamento (linha de saída), e auditam pela conciliação (`extrato.conciliado`)
-- e pela diferença (`financeiro.diferenca_na_baixa`).

create or replace function public.juros_e_conciliar(p_linha_id uuid, p_lancamento_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_linha  extrato_linhas%rowtype;
  v_uid    uuid;
  v_l      public.lancamentos_financeiros%rowtype;
  v_juros  numeric;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor >= 0 then
    raise exception 'Juros e multa são de uma linha de saída do banco.';
  end if;

  select * into v_l from public.lancamentos_financeiros where id = p_lancamento_id for update;
  if not found or v_l.tenant_id <> v_linha.tenant_id or v_l.conta_bancaria_id <> v_linha.conta_bancaria_id then
    raise exception 'A baixa não é desta conta.';
  end if;
  if v_l.extrato_linha_id is not null then
    raise exception 'A baixa já está conciliada.';
  end if;
  if v_l.origem not in ('pp_baixa', 'avulsa_baixa') or v_l.natureza <> 'saida' then
    raise exception 'Juros e multa só no pagamento de PP, avulso ou recorrência.';
  end if;
  if v_l.diferenca_tipo is not null then
    raise exception 'A baixa com desconto ou arredondamento não leva juros.';
  end if;
  if exists (select 1 from public.lancamentos_financeiros j where j.juros_de_lancamento_id = v_l.id) then
    raise exception 'Esta baixa já tem juros e multa.';
  end if;

  v_juros := round(abs(v_linha.valor) - v_l.valor, 2);
  if v_juros < 0.01 then
    raise exception 'O banco não pagou mais que a baixa: não há juros a lançar.';
  end if;

  perform public._lancar_juros_da_baixa(v_l.id, v_juros, v_uid);
  perform public.conciliar_linha(p_linha_id, array[v_l.id], 'baixa', null, null);

  return jsonb_build_object('juros', v_juros);
end;
$function$;

create or replace function public.diferenca_e_conciliar(p_linha_id uuid, p_lancamento_id uuid, p_tipo text, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_linha  extrato_linhas%rowtype;
  v_uid    uuid;
  v_l      public.lancamentos_financeiros%rowtype;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor >= 0 then
    raise exception 'O desconto e o motivo da parcial são de uma linha de saída do banco.';
  end if;
  if p_tipo not in ('desconto', 'combinado', 'erro', 'outro') then
    raise exception 'Tipo de diferença desconhecido.';
  end if;

  select * into v_l from public.lancamentos_financeiros where id = p_lancamento_id;
  if not found or v_l.tenant_id <> v_linha.tenant_id or v_l.conta_bancaria_id <> v_linha.conta_bancaria_id then
    raise exception 'A baixa não é desta conta.';
  end if;
  if abs(abs(v_linha.valor) - v_l.valor) >= 0.005 then
    raise exception 'A baixa não tem o valor da linha do banco.';
  end if;

  perform public._registrar_diferenca_na_baixa(v_l.id, p_tipo, p_motivo, null, v_uid);
  perform public.conciliar_linha(p_linha_id, array[v_l.id], 'baixa', null, null);

  return jsonb_build_object('tipo', p_tipo);
end;
$function$;

revoke all on function public.juros_e_conciliar(uuid, uuid) from public, anon;
revoke all on function public.diferenca_e_conciliar(uuid, uuid, text, text) from public, anon;
grant execute on function public.juros_e_conciliar(uuid, uuid) to authenticated;
grant execute on function public.diferenca_e_conciliar(uuid, uuid, text, text) to authenticated;
