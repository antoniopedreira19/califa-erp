-- Correção pontual: 5 PPs pagas a menos por retenção antiga não destrinchada.
--
-- Por quê: o financeiro pagou estas PPs pelo líquido (a retenção saiu do
-- pagamento, mas nunca foi destrinchada em impostos). A PP precisa ficar
-- quitada pelo valor cheio, sem saldo aberto, sem guia e fora do Fiscal, com
-- o Realizado no valor da PP. O Tiago aprovou em 12/12/2026 ("Sim, aprovo";
-- "Migration pontual") quitar a diferença com o "Ajuste sem NF"
-- (NAO_DESTRINCHADO, decisão 286).
--
-- O caminho de sempre não serve: `baixar_parcela_pp` passa as retenções por
-- `_retencoes_total`, que só aceita ISS, PIS, COFINS, CSLL e IRRF (o ajuste sem
-- NF é só do avulso, decisão 286). A regra continua valendo para tudo: esta
-- função só aceita as 5 parcelas abaixo, e será removida depois do uso.
--
-- O que ela faz é a baixa de `baixar_parcela_pp` fora do cartão: um
-- lançamento `pp_baixa` pelo valor pago (o líquido que saiu do banco), a
-- diferença em `baixas_retencoes` como NAO_DESTRINCHADO (o bruto baixado fica
-- no valor da PP, e `_bruto_baixado` quita a parcela), e a auditoria com o
-- motivo. O Fiscal (`lib/fiscal/apuracao-fatos.ts`) e
-- `vw_retencao_mais_recente` ignoram o NAO_DESTRINCHADO. A conciliação com o
-- banco e a ligação com a planilha seguem pelas actions de sempre.
--
--   PP-00242  21.000,00  pago 19.708,50 (10/11)  ajuste 1.291,50
--   PP-00426   6.000,00  pago  5.700,00 (09/11)  ajuste   300,00
--   PP-00424     290,00  pago    283,71 (09/11)  ajuste     6,29
--   PP-00227   1.555,20  pago    618,50 (09/11)  ajuste   936,70
--   PP-00232   6.955,20  pago  4.769,56 (21/10)  ajuste 2.185,64

create or replace function public.corrigir_pp_paga_a_menos_pontual(
  p_parcela_id        uuid,
  p_pago_em           date,
  p_conta_bancaria_id uuid,
  p_tipo_id           uuid,
  p_subtipo_id        uuid,
  p_forma_pagamento   forma_pagamento,
  p_valor_pago        numeric
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c_motivo constant text := 'Retenção antiga não destrinchada — correção pontual aprovada pelo Tiago em 12/12';
  v_uid           uuid;
  v_parcela       pedidos_compra_parcelas%rowtype;
  v_pp            pedidos_compra%rowtype;
  v_total         integer;
  v_em_aberto     integer;
  v_subtipo_tipo  uuid;
  v_aberto        numeric;
  v_pago          numeric := round(p_valor_pago, 2);
  v_ajuste        numeric;
  v_lancamento_id uuid;
begin
  if p_parcela_id not in (
    '6afddc55-4e0c-4076-a1cf-164a4dc4b055',  -- PP-00242
    '5aa61543-f5c6-4312-b474-99e0e80cf01c',  -- PP-00426
    '4bb06549-1e5c-4934-9133-8b10a3f0d300',  -- PP-00424
    '0087ad4e-02af-4d12-ac76-8b89edb07f32',  -- PP-00227
    '198f75a9-2d77-4845-b619-0de55fe5f60c'   -- PP-00232
  ) then
    raise exception 'Esta correção só vale para as 5 PPs aprovadas pelo Tiago em 12/12.';
  end if;
  if p_pago_em is null then raise exception 'Informe a data do pagamento.'; end if;
  if p_forma_pagamento is null or p_forma_pagamento = 'cartao_credito' then
    raise exception 'Informe a forma de pagamento (fora do cartão).';
  end if;

  select * into v_parcela from public.pedidos_compra_parcelas where id = p_parcela_id for update;
  if not found then raise exception 'Parcela não encontrada.'; end if;

  v_uid := public._exige_financeiro_para_baixar(v_parcela.tenant_id);

  if v_parcela.pago_em is not null then raise exception 'Esta parcela já está paga.'; end if;
  if public._bruto_baixado('pp_baixa', p_parcela_id) > 0 then
    raise exception 'Esta parcela já tem baixa: a correção pontual é só para parcela sem baixa.';
  end if;

  select * into v_pp from public.pedidos_compra where id = v_parcela.pedido_compra_id;
  if v_pp.status <> 'aprovada' then
    raise exception 'A PP precisa estar aprovada (status atual: %).', v_pp.status;
  end if;
  if v_pp.verba_producao then raise exception 'PP de verba não entra nesta correção.'; end if;

  select tipo_id into v_subtipo_tipo from public.plano_contas_subtipos where id = p_subtipo_id;
  if not found then raise exception 'Subtipo não encontrado.'; end if;
  if v_subtipo_tipo <> p_tipo_id then raise exception 'Subtipo não pertence ao tipo escolhido.'; end if;

  v_aberto := v_parcela.valor;
  v_ajuste := round(v_aberto - v_pago, 2);
  if v_pago <= 0 or v_ajuste <= 0 then
    raise exception 'O valor pago precisa ficar entre zero e o valor da parcela (%).', v_aberto;
  end if;

  perform public._conta_da_baixa(p_conta_bancaria_id, v_parcela.tenant_id, p_pago_em, 'pagamento');

  select count(*)::int into v_total from public.pedidos_compra_parcelas where pedido_compra_id = v_pp.id;

  insert into public.lancamentos_financeiros (
    tenant_id, empresa_id, conta_bancaria_id, data_movimento, valor,
    natureza, descricao, plano_conta_tipo_id, plano_conta_subtipo_id,
    fornecedor_id, job_id, pedido_compra_id, pedido_compra_parcela_id,
    forma_pagamento, cartao_credito_id, origem, criado_por
  ) values (
    v_pp.tenant_id, v_pp.empresa_id, p_conta_bancaria_id, p_pago_em, v_pago,
    'saida',
    'PP ' || v_pp.codigo || ' ' || v_parcela.numero || '/' || v_total || ' — '
      || substring(v_pp.servico, 1, 60) || ' · ' || c_motivo,
    p_tipo_id, p_subtipo_id,
    v_pp.fornecedor_id, v_pp.job_id, v_pp.id, v_parcela.id,
    p_forma_pagamento, null, 'pp_baixa', v_uid
  )
  returning id into v_lancamento_id;

  insert into public.baixas_retencoes (tenant_id, lancamento_id, imposto, aliquota, valor, criado_por)
  values (v_parcela.tenant_id, v_lancamento_id, 'NAO_DESTRINCHADO', null, v_ajuste, v_uid);

  update public.pedidos_compra_parcelas
     set pago_em = p_pago_em, pago_por = v_uid
   where id = p_parcela_id;

  select count(*)::int into v_em_aberto
    from public.pedidos_compra_parcelas
   where pedido_compra_id = v_pp.id and pago_em is null;
  if v_em_aberto = 0 then
    update public.pedidos_compra
       set status = 'pago', pago_em = p_pago_em, pago_por = v_uid
     where id = v_pp.id;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_pp.tenant_id, 'pedido_compra', v_pp.id::text, 'pedido_compra.parcela_paga', v_uid,
          jsonb_build_object(
            'pp_codigo', v_pp.codigo, 'parcela_id', v_parcela.id, 'parcela_numero', v_parcela.numero,
            'valor', v_parcela.valor, 'valor_pago', v_pago, 'ajuste_sem_nf', v_ajuste,
            'pago_em', p_pago_em, 'conta_bancaria_id', p_conta_bancaria_id,
            'forma_pagamento', p_forma_pagamento, 'lancamento_id', v_lancamento_id,
            'job_id', v_pp.job_id, 'motivo', c_motivo, 'correcao_pontual', true));

  return v_lancamento_id;
end;
$function$;

revoke all on function public.corrigir_pp_paga_a_menos_pontual(uuid, date, uuid, uuid, uuid, forma_pagamento, numeric) from public, anon;
grant execute on function public.corrigir_pp_paga_a_menos_pontual(uuid, date, uuid, uuid, uuid, forma_pagamento, numeric) to authenticated;
