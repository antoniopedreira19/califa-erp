-- =============================================================================
-- Importar a planilha de movimentações de uma conta
-- =============================================================================
-- Decisão 374. O OFX não serve para as contas menores (sem agência e número no
-- cadastro), e lançar o extrato linha a linha leva horas. O financeiro preenche
-- uma planilha, confere a prévia na aba Movimentação e grava tudo de uma vez.
--
-- ADITIVA: só cria a função. Nenhum dado, tabela ou função existente muda.
--
-- Ela não tem regra própria de lançamento: chama, para cada linha, as funções
-- que as telas já usam, numa transação só (ou entra tudo, ou nada):
--   'criar'      saída: criar_conta_avulsa; entrada: criar_titulo_receber_avulso;
--                e a baixa, baixar_conta_avulsa, na data e na conta da planilha;
--   'transferir' criar_transferencia, já efetivada (só entre contas do mesmo CNPJ);
--   'baixar'     baixar_conta_avulsa, baixar_parcela_pp ou baixar_titulo_receber,
--                do título que já estava em aberto, só pelo valor inteiro.
-- Com p_conciliar, marca o lançamento desta conta com conciliar_na_mao. A outra
-- ponta da transferência fica a conciliar, na conta dela.
--
-- SECURITY INVOKER de propósito: o RLS de quem importa continua valendo, e o
-- papel (admin ou financeiro) é conferido aqui e em cada função chamada. O
-- período fechado é barrado pelo gatilho dos lançamentos.
--
-- p_lote é o número da importação, dado pela tela: o mesmo lote não entra duas
-- vezes (clique repetido, conexão que caiu depois de gravar).
-- =============================================================================

create or replace function public.importar_movimentacoes(
  p_conta_id  uuid,
  p_lote      uuid,
  p_itens     jsonb,
  p_conciliar boolean default true
)
returns jsonb
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  -- O mesmo teto da tela.
  c_teto     constant integer := 500;
  v_conta    public.contas_bancarias%rowtype;
  v_uid      uuid;
  v_ap       uuid;
  v_i        record;
  v_valor    numeric;
  v_natureza text;
  v_avulsa   uuid;
  v_lanc     uuid;
  v_valor_l  numeric;
  v_nat_l    text;
  v_criados  integer := 0;
  v_transf   integer := 0;
  v_baixados integer := 0;
begin
  if p_lote is null or p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Nenhuma linha para importar.';
  end if;
  if jsonb_array_length(p_itens) > c_teto then
    raise exception 'Importe no máximo % linhas por vez.', c_teto;
  end if;

  select * into v_conta from public.contas_bancarias where id = p_conta_id;
  if not found then raise exception 'Conta bancária não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_conta.tenant_id);
  if not v_conta.ativo or v_conta.cartao_credito_id is not null then
    raise exception 'Escolha uma conta bancária ativa.';
  end if;

  -- Uma importação por vez na conta, e cada lote uma vez só.
  perform pg_advisory_xact_lock(hashtext('importar_movimentacoes_' || p_conta_id::text));
  if exists (
    select 1 from public.audit_events
     where acao = 'movimentacao.planilha_importada' and entidade_id = p_conta_id::text
       and metadata->>'lote' = p_lote::text
  ) then
    raise exception 'Esta planilha já foi importada: recarregue a página.';
  end if;

  v_ap := public._aplicacao_automatica(p_conta_id);

  for v_i in
    select * from jsonb_to_recordset(p_itens) as x(
      n integer, acao text, data date, descricao text, valor numeric,
      empresa_id uuid, tipo_id uuid, subtipo_id uuid, rateio jsonb, forma text,
      fornecedor_id uuid, cliente_id uuid, conta_id uuid, origem text, origem_id uuid)
  loop
    begin
      v_valor := round(abs(v_i.valor), 2);
      v_natureza := case when v_i.valor > 0 then 'entrada' else 'saida' end;
      v_lanc := null;
      if v_valor is null or v_valor = 0 then raise exception 'Informe o valor.'; end if;
      if v_i.data is null then raise exception 'Informe a data.'; end if;
      if v_i.data > public.hoje_em_sao_paulo() then raise exception 'A data está no futuro.'; end if;
      if v_i.data < v_conta.saldo_inicial_data then
        raise exception 'A data é anterior ao saldo inicial da conta (%).', to_char(v_conta.saldo_inicial_data, 'DD/MM/YYYY');
      end if;

      if v_i.acao = 'criar' then
        if length(btrim(coalesce(v_i.descricao, ''))) < 3 then raise exception 'Informe a descrição.'; end if;
        if not exists (
          select 1 from public.empresas e where e.id = v_i.empresa_id and e.tenant_id = v_conta.tenant_id and e.ativo
        ) then
          raise exception 'Escolha a empresa.';
        end if;
        if not exists (
          select 1 from public.plano_contas_subtipos s join public.plano_contas_tipos t on t.id = s.tipo_id
           where s.id = v_i.subtipo_id and t.id = v_i.tipo_id and s.ativo and t.ativo
             and s.uso_especifico is null and s.tenant_id = v_conta.tenant_id
        ) then
          raise exception 'Escolha o centro de custo.';
        end if;
        if v_i.rateio is null or jsonb_typeof(v_i.rateio) <> 'array' or jsonb_array_length(v_i.rateio) = 0 or exists (
          select 1 from jsonb_to_recordset(v_i.rateio) as r(regional_id uuid, percentual numeric)
            left join public.regionais g on g.id = r.regional_id and g.empresa_id = v_i.empresa_id
           where g.id is null
        ) then
          raise exception 'Escolha uma regional desta empresa.';
        end if;

        if v_natureza = 'entrada' then
          v_avulsa := public.criar_titulo_receber_avulso(
            jsonb_build_object(
              'tipo_entrada', 'recebimento_avulso', 'empresa_id', v_i.empresa_id, 'valor', v_valor,
              'data_prevista', v_i.data, 'descricao', btrim(v_i.descricao),
              'cliente_id', v_i.cliente_id, 'fornecedor_id', v_i.fornecedor_id,
              'plano_conta_tipo_id', v_i.tipo_id, 'plano_conta_subtipo_id', v_i.subtipo_id),
            v_i.rateio);
        else
          if v_i.forma is null or v_i.forma not in ('pix', 'transferencia', 'boleto', 'debito_automatico') then
            raise exception 'Escolha a forma de pagamento.';
          end if;
          v_avulsa := public.criar_conta_avulsa(
            jsonb_build_object(
              'tenant_id', v_conta.tenant_id, 'codigo', public.gerar_codigo_avulsa(v_conta.tenant_id),
              'empresa_id', v_i.empresa_id, 'descricao', btrim(v_i.descricao), 'valor', v_valor, 'natureza', 'saida',
              'data_prevista_pagamento', v_i.data, 'data_pagamento', v_i.data, 'data_pagamento_primeira', v_i.data,
              'fornecedor_id', v_i.fornecedor_id, 'cliente_id', v_i.cliente_id,
              'plano_conta_tipo_id', v_i.tipo_id, 'plano_conta_subtipo_id', v_i.subtipo_id,
              'forma_pagamento', v_i.forma, 'criado_por', v_uid, 'aprovada_em', now(), 'aprovada_por', v_uid),
            v_i.rateio);
        end if;
        v_lanc := public.baixar_conta_avulsa(
          v_avulsa, v_i.data, p_conta_id, v_i.tipo_id, v_i.subtipo_id,
          case when v_natureza = 'saida' then v_i.forma::public.forma_pagamento end);

        insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
        select v_conta.tenant_id, 'conta_avulsa', v_avulsa::text, a.acao, v_uid,
               jsonb_build_object('origem', 'planilha', 'lote', p_lote, 'linha', v_i.n, 'descricao', btrim(v_i.descricao),
                 'valor', v_valor, 'natureza', v_natureza, 'data', v_i.data, 'conta_bancaria_id', p_conta_id, 'lancamento_id', v_lanc)
          from unnest(array['conta_avulsa.criada', 'conta_avulsa.baixada']) as a(acao);
        v_criados := v_criados + 1;

      elsif v_i.acao = 'transferir' then
        v_avulsa := public.criar_transferencia(
          jsonb_build_object(
            'conta_origem_id', case when v_natureza = 'saida' then p_conta_id else v_i.conta_id end,
            'conta_destino_id', case when v_natureza = 'saida' then v_i.conta_id else p_conta_id end,
            'valor', v_valor, 'data_prevista', v_i.data, 'descricao', left(btrim(coalesce(v_i.descricao, '')), 200)),
          true);
        -- O movimento com a aplicação automática não se concilia (decisão 370).
        if v_i.conta_id is distinct from v_ap then
          select l.id into v_lanc from public.lancamentos_financeiros l
           where l.transferencia_id = v_avulsa and l.conta_bancaria_id = p_conta_id;
        end if;
        v_transf := v_transf + 1;

      elsif v_i.acao = 'baixar' then
        if v_i.origem in ('avulsa', 'recorrente') then
          v_lanc := public.baixar_conta_avulsa(
            v_i.origem_id, v_i.data, p_conta_id, v_i.tipo_id, v_i.subtipo_id,
            case when v_natureza = 'saida' then v_i.forma::public.forma_pagamento end);
        elsif v_i.origem = 'pp' then
          v_lanc := public.baixar_parcela_pp(
            v_i.origem_id, v_i.data, p_conta_id, v_i.tipo_id, v_i.subtipo_id, v_i.forma::public.forma_pagamento);
        elsif v_i.origem = 'titulo' then
          v_lanc := public.baixar_titulo_receber(v_i.origem_id, v_i.data, p_conta_id, v_i.tipo_id, v_i.subtipo_id);
        else
          raise exception 'Dê a baixa deste título pela tela dele.';
        end if;

        -- O título mudou entre a prévia e a gravação: não baixa outro valor.
        select l.valor, l.natureza::text into v_valor_l, v_nat_l from public.lancamentos_financeiros l where l.id = v_lanc;
        if v_valor_l is distinct from v_valor or v_nat_l is distinct from v_natureza then
          raise exception 'O valor em aberto do título não é mais o da planilha: envie o arquivo de novo.';
        end if;

        insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
        values (v_conta.tenant_id,
                case v_i.origem when 'pp' then 'pedido_compra' when 'titulo' then 'titulo_receber' else 'conta_avulsa' end,
                case when v_i.origem = 'pp'
                     then (select p.pedido_compra_id::text from public.pedidos_compra_parcelas p where p.id = v_i.origem_id)
                     else v_i.origem_id::text end,
                case v_i.origem when 'pp' then 'pedido_compra.parcela_paga' when 'titulo' then 'titulo.baixado' else 'conta_avulsa.baixada' end,
                v_uid,
                jsonb_build_object('origem', 'planilha', 'lote', p_lote, 'linha', v_i.n, 'documento_id', v_i.origem_id,
                  'valor', v_valor, 'pago_em', v_i.data, 'conta_bancaria_id', p_conta_id, 'lancamento_id', v_lanc));
        v_baixados := v_baixados + 1;
      else
        raise exception 'Linha inválida.';
      end if;

      if coalesce(p_conciliar, false) and v_lanc is not null then
        perform public.conciliar_na_mao(v_lanc, true);
      end if;
    exception when others then
      -- Desfaz tudo e diz em que linha da planilha parou.
      raise exception 'Linha % da planilha: %', v_i.n, sqlerrm;
    end;
  end loop;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_conta.tenant_id, 'conta_bancaria', p_conta_id::text, 'movimentacao.planilha_importada', v_uid,
          jsonb_build_object('lote', p_lote, 'criados', v_criados, 'transferencias', v_transf,
            'baixados', v_baixados, 'conciliados', coalesce(p_conciliar, false)));

  return jsonb_build_object('criados', v_criados, 'transferencias', v_transf, 'baixados', v_baixados);
end;
$$;

revoke all on function public.importar_movimentacoes(uuid, uuid, jsonb, boolean) from public, anon;
grant execute on function public.importar_movimentacoes(uuid, uuid, jsonb, boolean) to authenticated;
