-- Decisão 308 (protótipo "PP de verba paga diferente", v1 aprovada pelo Tiago
-- em 14/12/2026: "Aprovado, implemente"): a decisão 307 (a diferença do
-- pagamento mora na baixa) passa a valer também para a PP de verba.
--
-- Pedido do Tiago (14/12): "a função de pagar menos, eu não vejo motivo para
-- não servir para PP de verba". Caso que motivou: verbas do AMB-1084 pagas
-- com valor diferente da PP, que o banco recusava.
--
-- Por que a trava existia: a prestação de contas usa o valor da PP como a
-- verba (teto dos documentos e saldo a devolver). Só tirar a trava faria a
-- verba de R$ 2.000,00 paga com R$ 1.460,00 (gasto R$ 1.320,00) cobrar um
-- estorno de R$ 680,00 em vez de R$ 140,00, e o Realizado do item cair para
-- R$ 780,00 (PP − ajuste − devolvido tiraria o pago a menos duas vezes).
--
-- O que muda (nada de tabela, coluna ou dado; só funções):
-- 1. `_verba_paga(pp)`: o valor da PP menos o ajuste das baixas dela
--    (desconto, que na verba a tela chama "Verba paga a menos", e
--    arredondamento, com o sinal). Sem ajuste, é o valor da PP.
-- 2. `baixar_parcela_pp`: a verba aceita a baixa parcial (e, por
--    `baixar_titulo_com_diferenca`, o pago a menos e o motivo da parcial;
--    por `arredondar_baixa_e_conciliar`, o arredondamento). A retenção
--    continua proibida na verba.
-- 3. A prestação passa a ser sobre a verba paga: `enviar_prestacao_verba`,
--    `enviar_prestacao_verba_salva`, `aprovar_prestacao_verba` e
--    `corrigir_documento_prestacao_verba` usam `_verba_paga` no teto dos
--    documentos e no saldo a devolver. A PP da auditoria da Mídia System
--    (não é verba de produção) continua pelo valor da PP.
-- 4. `_registrar_diferenca_na_baixa`: com a prestação da verba já enviada ou
--    aprovada, a diferença não se registra (o saldo dela já foi calculado).
--
-- Fora: a verba paga A MAIS acima de R$ 2,00 (continua juros ou o pago a
-- mais da decisão 290); a baixa pelo histórico (261) segue sem ajuste.
-- Corpos copiados das migrations em que cada função foi definida pela última
-- vez (conferidos pelo md5 contra o banco em 14/12), com só as trocas abaixo.

-- ---------------------------------------------------------------------------
-- 1. A verba paga
-- ---------------------------------------------------------------------------
create or replace function public._verba_paga(p_pp public.pedidos_compra)
returns numeric
language sql
stable security definer
set search_path to 'public'
as $$
  select round(
    p_pp.valor - coalesce((
      select sum(l.ajuste_valor)
        from public.lancamentos_financeiros l
       where l.pedido_compra_id = p_pp.id
         and l.origem = 'pp_baixa'
         and l.ajuste_valor is not null
    ), 0),
    2)
$$;

comment on function public._verba_paga(public.pedidos_compra) is
  'Decisão 308: a verba que a prestação de contas usa — o valor da PP menos o ajuste das baixas (desconto/pago a menos e arredondamento, com o sinal).';

-- Interna: só as funções da prestação chamam (e o PostgREST não a expõe como
-- campo calculado de pedidos_compra).
revoke all on function public._verba_paga(public.pedidos_compra) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. A baixa da verba: parcial e pago a menos, sem retenção
-- ---------------------------------------------------------------------------
create or replace function public.baixar_parcela_pp(
  p_parcela_id          uuid,
  p_pago_em             date,
  p_conta_bancaria_id   uuid,
  p_tipo_id             uuid,
  p_subtipo_id          uuid,
  p_forma_pagamento     forma_pagamento default null,
  p_cartao_credito_id   uuid default null,
  p_valor_baixa         numeric default null,
  p_retencoes           jsonb default '[]'::jsonb,
  p_juros               numeric default 0,
  p_fatura_competencia  date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid            uuid;
  v_parcela        pedidos_compra_parcelas%rowtype;
  v_pp             pedidos_compra%rowtype;
  v_conta          contas_bancarias%rowtype;
  v_total          integer;
  v_em_aberto      integer;
  v_subtipo_tipo   uuid;
  v_baixado        numeric;
  v_aberto         numeric;
  v_valor          numeric;
  v_retido         numeric;
  v_juros          numeric := round(coalesce(p_juros, 0), 2);
  v_fatura_id      uuid;
  v_lancamento_id  uuid;
  v_descricao      text;
  v_res            record;
  v_remessa        record;
begin
  if p_pago_em is null then
    raise exception 'Informe a data do pagamento.';
  end if;
  if p_forma_pagamento = 'cartao_credito' and p_cartao_credito_id is null then
    raise exception 'Cartão obrigatório quando forma = cartão de crédito.';
  end if;
  if p_forma_pagamento is distinct from 'cartao_credito' and p_cartao_credito_id is not null then
    raise exception 'Cartão só pode ser informado quando forma = cartão de crédito.';
  end if;
  if v_juros < 0 then
    raise exception 'Juros e multa não podem ser negativos.';
  end if;
  if v_juros > 0 and p_forma_pagamento = 'cartao_credito' then
    raise exception 'No cartão não há juros na baixa: o atraso vem na fatura.';
  end if;
  if p_fatura_competencia is not null and p_forma_pagamento is distinct from 'cartao_credito' then
    raise exception 'A fatura só se escolhe na baixa no cartão.';
  end if;

  select * into v_parcela from public.pedidos_compra_parcelas where id = p_parcela_id for update;
  if not found then raise exception 'Parcela não encontrada.'; end if;

  v_uid := public._exige_financeiro_para_baixar(v_parcela.tenant_id);

  if v_parcela.fatura_cartao_id is not null then
    raise exception 'Parcela paga no cartão não se baixa sozinha: ela espera na aba Cartão e sai na baixa da fatura inteira.';
  end if;
  if v_parcela.pago_em is not null then
    raise exception 'Esta parcela já está paga.';
  end if;

  select * into v_pp from public.pedidos_compra where id = v_parcela.pedido_compra_id;
  if v_pp.status <> 'aprovada' then
    raise exception 'A PP precisa estar aprovada antes da baixa (status atual: %).', v_pp.status;
  end if;

  select tipo_id into v_subtipo_tipo from public.plano_contas_subtipos where id = p_subtipo_id;
  if not found then raise exception 'Subtipo não encontrado.'; end if;
  if v_subtipo_tipo <> p_tipo_id then
    raise exception 'Subtipo não pertence ao tipo escolhido.';
  end if;

  v_baixado := public._bruto_baixado('pp_baixa', p_parcela_id);
  v_aberto := v_parcela.valor - v_baixado;
  if v_aberto <= 0.004 then
    raise exception 'Esta parcela já está quitada.';
  end if;
  v_valor := public._valor_da_baixa(p_valor_baixa, v_aberto);
  v_retido := public._retencoes_total(p_retencoes, v_valor);

  if v_valor < v_aberto - 0.004 or v_retido > 0 then
    -- Decisão 308: a verba aceita a parcial e o pago a menos; a retenção não.
    if v_pp.verba_producao and v_retido > 0 then
      raise exception 'PP de verba não leva retenção: a verba vai inteira para quem a recebe.';
    end if;
    if p_forma_pagamento = 'cartao_credito' then
      raise exception 'No cartão, a baixa é sempre do valor inteiro: o item entra inteiro na fatura.';
    end if;
  end if;

  -- Parcela numa remessa ativa (decisão 145): o banco pagou o documento
  -- inteiro, pelo valor do item. A baixa é do que falta, e o líquido dela é
  -- o que o banco pagou — sem retenção, se a remessa pagou o valor cheio.
  select * into v_remessa from public._item_da_remessa(p_parcela_id);
  if found then
    if v_valor < v_aberto - 0.004 then
      raise exception 'Pago pela remessa: esta parcela só aceita a baixa do que falta.';
    end if;
    if v_remessa.retido <= 0 and v_retido > 0 then
      raise exception 'Pago pela remessa com o valor cheio: esta parcela só aceita a baixa do que falta, sem retenção.';
    end if;
    if v_remessa.retido > 0 and abs((v_valor - v_retido) - v_remessa.valor) >= 0.005 then
      raise exception 'A remessa pagou R$ % ao fornecedor (o que faltava menos a retenção da aprovação da PP): o líquido da baixa precisa ser esse valor.',
        translate(to_char(v_remessa.valor, 'FM999,999,990.00'), ',.', '.,');
    end if;
  end if;

  select count(*)::int into v_total from public.pedidos_compra_parcelas where pedido_compra_id = v_pp.id;

  if p_forma_pagamento = 'cartao_credito' then
    if v_baixado > 0 then
      raise exception 'Esta parcela já tem baixa parcial: o restante não vai para o cartão.';
    end if;

    -- A fatura escolhida (decisão 197); sem ela, a da data do pagamento.
    if p_fatura_competencia is not null then
      v_fatura_id := public._fatura_da_competencia(p_cartao_credito_id, p_fatura_competencia, p_pago_em);
    end if;

    v_descricao := 'Cartão · PP ' || v_pp.codigo || ' ' || v_parcela.numero || '/' || v_total
                   || ' — ' || substring(v_pp.servico, 1, 140);

    select * into v_res from public.cartao_lancar_item(
      v_pp.tenant_id, v_pp.empresa_id, p_cartao_credito_id, p_pago_em,
      v_parcela.valor, 'saida', v_descricao,
      p_tipo_id, p_subtipo_id,
      v_pp.fornecedor_id, null, v_pp.job_id,
      null, v_pp.id, v_parcela.id, null, null,
      'pp_baixa', 'item', v_uid, v_fatura_id
    );
    v_lancamento_id := v_res.lancamento_id;

    update public.pedidos_compra_parcelas
       set pago_em = p_pago_em, pago_por = v_uid,
           fatura_cartao_id = v_res.fatura_id
     where id = p_parcela_id;
  else
    v_conta := public._conta_da_baixa(p_conta_bancaria_id, v_parcela.tenant_id, p_pago_em, 'pagamento');

    v_descricao := 'PP ' || v_pp.codigo || ' ' || v_parcela.numero || '/' || v_total
                   || ' — ' || substring(v_pp.servico, 1, 140);

    insert into public.lancamentos_financeiros (
      tenant_id, empresa_id, conta_bancaria_id, data_movimento, valor,
      natureza, descricao, plano_conta_tipo_id, plano_conta_subtipo_id,
      fornecedor_id, job_id, pedido_compra_id, pedido_compra_parcela_id,
      forma_pagamento, cartao_credito_id,
      origem, criado_por
    ) values (
      v_pp.tenant_id, v_pp.empresa_id, p_conta_bancaria_id, p_pago_em, v_valor - v_retido,
      'saida', v_descricao, p_tipo_id, p_subtipo_id,
      v_pp.fornecedor_id, v_pp.job_id, v_pp.id, v_parcela.id,
      p_forma_pagamento, null,
      'pp_baixa', v_uid
    )
    returning id into v_lancamento_id;

    perform public._retencoes_gravar(v_lancamento_id, v_parcela.tenant_id, p_retencoes, v_uid);

    -- Os juros e a multa (decisão 196): um lançamento à parte, que não quita.
    if v_juros > 0 then
      perform public._lancar_juros_da_baixa(v_lancamento_id, v_juros, v_uid);
    end if;

    if v_baixado + v_valor >= v_parcela.valor - 0.004 then
      update public.pedidos_compra_parcelas
         set pago_em = p_pago_em, pago_por = v_uid
       where id = p_parcela_id;
    end if;
  end if;

  select count(*)::int into v_em_aberto
    from public.pedidos_compra_parcelas
   where pedido_compra_id = v_pp.id and pago_em is null;

  if v_em_aberto = 0 then
    update public.pedidos_compra
       set status = 'pago', pago_em = p_pago_em, pago_por = v_uid
     where id = v_pp.id;
  end if;

  return v_lancamento_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. A prestação sobre a verba paga
-- ---------------------------------------------------------------------------
create or replace function public.enviar_prestacao_verba(p_pp_id uuid, p_documentos jsonb, p_sem_gasto boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_verba numeric(14,2);
  v_uid          uuid := auth.uid();
  v_pp           pedidos_compra%rowtype;
  v_papel        text;
  v_prest        pp_verba_prestacoes%rowtype;
  v_prest_id     uuid;
  v_doc          jsonb;
  v_valor        numeric;
  v_soma         numeric(14,2) := 0;
  v_prefixo      text;
  v_ids_mantidos uuid[];
begin
  select * into v_pp from public.pedidos_compra where id = p_pp_id for update;
  if not found then raise exception 'PP não encontrada.'; end if;
  -- Decisão 308: a prestação é sobre a verba paga.
  v_verba := public._verba_paga(v_pp);

  select tm.role::text into v_papel
    from public.tenant_members tm
    join public.profiles p on p.id = tm.user_id
   where tm.user_id = v_uid
     and tm.tenant_id = v_pp.tenant_id
     and tm.status = 'ativo'
     and p.ativo = true;
  if v_papel is null then raise exception 'Sem acesso a esta PP.'; end if;

  if v_pp.verba_producao is not true then
    raise exception 'Esta PP não é de verba.';
  end if;
  if v_pp.status <> 'pago' then
    raise exception 'A prestação de contas abre depois que a verba estiver paga.';
  end if;

  -- Decisões 164 e 171: o titular pode nem ter acesso ao sistema — presta
  -- contas quem gera PP no job, em qualquer das três verbas. O responsável
  -- da verba de produção anterior à 171 segue podendo prestar a dele.
  if not (
    v_papel in ('administrador', 'gerente_producao', 'produtor')
    or v_pp.responsavel_verba_id = v_uid
    or (
      v_papel = 'freelancer'
      and exists (
        select 1 from public.jobs j
         where j.id = v_pp.job_id
           and public.is_freelancer_do_projeto(j.projeto_id)
      )
    )
  ) then
    raise exception 'Só um administrador, um GP, um produtor ou o freela do job presta contas desta verba.';
  end if;

  select * into v_prest
    from public.pp_verba_prestacoes
   where pedido_compra_id = p_pp_id
   for update;
  if found and v_prest.status = 'em_avaliacao' then
    raise exception 'A prestação desta verba já está com o financeiro.';
  end if;
  if found and v_prest.status = 'aprovada' then
    raise exception 'A prestação desta verba já foi aprovada.';
  end if;

  if coalesce(p_sem_gasto, false) then
    if p_documentos is not null
       and jsonb_typeof(p_documentos) = 'array'
       and jsonb_array_length(p_documentos) > 0 then
      raise exception 'Sem gasto, a prestação vai sem documento. Retire os documentos ou desmarque "não houve gasto".';
    end if;
    p_documentos := '[]'::jsonb;
  elsif p_documentos is null
     or jsonb_typeof(p_documentos) <> 'array'
     or jsonb_array_length(p_documentos) = 0 then
    raise exception 'Anexe ao menos um documento — NF ou recibo.';
  end if;

  v_prefixo := v_pp.tenant_id::text || '/verba-prestacoes/' || v_pp.id::text || '/';

  -- Valida o conjunto inteiro antes de gravar qualquer coisa.
  for v_doc in select value from jsonb_array_elements(p_documentos) loop
    v_valor := nullif(v_doc->>'valor', '')::numeric;
    if v_valor is null or v_valor <= 0 then
      raise exception 'Informe o valor de cada documento.';
    end if;
    if coalesce(v_doc->>'documento_tipo', '') not in ('nota_fiscal', 'recibo') then
      raise exception 'Só NF e recibo comprovam gasto da verba.';
    end if;
    if nullif(v_doc->>'id', '') is not null then
      if v_prest.id is null or not exists (
        select 1 from public.pp_verba_prestacoes_anexos a
         where a.id = (v_doc->>'id')::uuid and a.prestacao_id = v_prest.id
      ) then
        raise exception 'Documento não pertence a esta prestação.';
      end if;
    else
      if left(coalesce(v_doc->>'path', ''), length(v_prefixo)) <> v_prefixo then
        raise exception 'Documento em caminho inválido.';
      end if;
      if coalesce(btrim(v_doc->>'nome_original'), '') = ''
         or coalesce(nullif(v_doc->>'tamanho_bytes', '')::bigint, 0) <= 0
         or coalesce(v_doc->>'mimetype', '') = '' then
        raise exception 'Documento sem arquivo válido.';
      end if;
    end if;
    v_soma := v_soma + round(v_valor, 2);
  end loop;

  if v_soma > v_verba then
    raise exception 'Os documentos somam R$ %, acima da verba de R$ %. O excedente precisa de uma PP nova.',
      translate(to_char(v_soma, 'FM999,999,999,990.00'), ',.', '.,'),
      translate(to_char(v_verba, 'FM999,999,999,990.00'), ',.', '.,');
  end if;

  if v_prest.id is null then
    insert into public.pp_verba_prestacoes (
      tenant_id, pedido_compra_id, valor_gasto, valor_devolvido, fechada_por, status
    ) values (
      v_pp.tenant_id, v_pp.id, v_soma, v_verba - v_soma, v_uid, 'em_avaliacao'
    )
    returning id into v_prest_id;
  else
    v_prest_id := v_prest.id;
    update public.pp_verba_prestacoes
       set valor_gasto     = v_soma,
           valor_devolvido = v_verba - v_soma,
           status          = 'em_avaliacao',
           fechada_em      = now(),
           fechada_por     = v_uid
     where id = v_prest_id;
  end if;

  select coalesce(array_agg((d.value->>'id')::uuid), '{}')
    into v_ids_mantidos
    from jsonb_array_elements(p_documentos) d
   where nullif(d.value->>'id', '') is not null;

  delete from public.pp_verba_prestacoes_anexos
   where prestacao_id = v_prest_id
     and not (id = any (v_ids_mantidos));

  for v_doc in select value from jsonb_array_elements(p_documentos) loop
    if nullif(v_doc->>'id', '') is not null then
      update public.pp_verba_prestacoes_anexos
         set documento_tipo   = (v_doc->>'documento_tipo')::documento_tipo,
             documento_numero = nullif(btrim(coalesce(v_doc->>'documento_numero', '')), ''),
             valor            = round((v_doc->>'valor')::numeric, 2)
       where id = (v_doc->>'id')::uuid;
    else
      insert into public.pp_verba_prestacoes_anexos (
        tenant_id, prestacao_id, arquivo_path, arquivo_nome_original,
        arquivo_tamanho_bytes, arquivo_mimetype, documento_tipo,
        documento_numero, valor, created_by
      ) values (
        v_pp.tenant_id, v_prest_id, v_doc->>'path', btrim(v_doc->>'nome_original'),
        (v_doc->>'tamanho_bytes')::bigint, v_doc->>'mimetype',
        (v_doc->>'documento_tipo')::documento_tipo,
        nullif(btrim(coalesce(v_doc->>'documento_numero', '')), ''),
        round((v_doc->>'valor')::numeric, 2), v_uid
      );
    end if;
  end loop;

  return v_prest_id;
end;
$function$;

create or replace function public.enviar_prestacao_verba_salva(p_pp_id uuid, p_sem_gasto boolean default false)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_verba numeric(14,2);
  v_uid   uuid := auth.uid();
  v_pp    public.pedidos_compra%rowtype;
  v_prest public.pp_verba_prestacoes%rowtype;
  v_soma  numeric(14,2) := 0;
  v_id    uuid;
  v_midia boolean;
begin
  v_pp := public._verba_para_prestar(p_pp_id);
  -- Decisão 216: a NF da PP da auditoria vai quando chegar, paga ou não.
  v_midia := public._pp_da_auditoria_liberada(v_pp);
  -- Decisão 308: a prestação é sobre a verba paga.
  v_verba := case when v_pp.verba_producao then public._verba_paga(v_pp) else v_pp.valor end;
  if not v_midia and v_pp.status <> 'pago' then
    raise exception 'O envio ao financeiro libera depois que a verba estiver paga. Os documentos ficam salvos até lá.';
  end if;
  if v_midia and coalesce(p_sem_gasto, false) then
    raise exception 'A PP que foi sem NF presta contas com a NF do fornecedor.';
  end if;

  select * into v_prest
    from public.pp_verba_prestacoes
   where pedido_compra_id = p_pp_id
   for update;
  if found and v_prest.status = 'em_avaliacao' then
    raise exception 'A prestação desta verba já está com o financeiro.';
  end if;
  if found and v_prest.status = 'aprovada' then
    raise exception 'A prestação desta verba já foi aprovada.';
  end if;

  if coalesce(p_sem_gasto, false) then
    if v_prest.id is not null then
      delete from public.pp_verba_prestacoes_anexos where prestacao_id = v_prest.id;
    end if;
  else
    if v_prest.id is null or not exists (
      select 1 from public.pp_verba_prestacoes_anexos where prestacao_id = v_prest.id
    ) then
      if v_midia then
        raise exception 'Anexe a NF do fornecedor.';
      end if;
      raise exception 'Anexe ao menos um documento — ou marque “Não houve gasto”.';
    end if;
    if v_midia and not exists (
      select 1 from public.pp_verba_prestacoes_anexos
       where prestacao_id = v_prest.id and documento_tipo = 'nota_fiscal'
    ) then
      raise exception 'Anexe a NF do fornecedor, com o tipo NF.';
    end if;
    perform public._conferir_documentos_da_prestacao(v_prest.id);
    select coalesce(sum(valor), 0) into v_soma
      from public.pp_verba_prestacoes_anexos
     where prestacao_id = v_prest.id and valor is not null;
    if v_soma <= 0 then
      raise exception 'Anexe ao menos um documento que comprove gasto — NF, recibo, fatura, cupom fiscal ou outro. Boleto e contrato acompanham a compra, mas não somam.';
    end if;
    if v_soma > v_verba then
      if v_midia then
        raise exception 'As NFs somam R$ %, acima do valor da PP (R$ %). Em cada NF, informe só a parte desta PP.',
          translate(to_char(v_soma, 'FM999,999,999,990.00'), ',.', '.,'),
          translate(to_char(v_verba, 'FM999,999,999,990.00'), ',.', '.,');
      end if;
      raise exception 'Os documentos somam R$ %, acima da verba de R$ %. O excedente precisa de uma PP nova.',
        translate(to_char(v_soma, 'FM999,999,999,990.00'), ',.', '.,'),
        translate(to_char(v_verba, 'FM999,999,999,990.00'), ',.', '.,');
    end if;
  end if;

  if v_prest.id is null then
    insert into public.pp_verba_prestacoes (
      tenant_id, pedido_compra_id, valor_gasto, valor_devolvido, fechada_por, status
    ) values (
      v_pp.tenant_id, v_pp.id, v_soma,
      case when v_midia then 0 else v_verba - v_soma end,
      v_uid, 'em_avaliacao'
    )
    returning id into v_id;
  else
    v_id := v_prest.id;
    update public.pp_verba_prestacoes
       set valor_gasto     = v_soma,
           valor_devolvido = case when v_midia then 0 else v_verba - v_soma end,
           status          = 'em_avaliacao',
           fechada_em      = now(),
           fechada_por     = v_uid
     where id = v_id;
  end if;

  return v_id;
end;
$function$;

create or replace function public.aprovar_prestacao_verba(p_pp_id uuid, p_data_prevista date, p_notas jsonb default '[]'::jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_verba numeric(14,2);
  v_uid       uuid := auth.uid();
  v_pp        public.pedidos_compra%rowtype;
  v_papel     text;
  v_prest     public.pp_verba_prestacoes%rowtype;
  v_dev_id    uuid;
  v_soma      numeric(14,2);
  v_saldo     numeric(14,2);
  a           public.pp_verba_prestacoes_anexos%rowtype;
  v_cfg       jsonb;
  v_sem_cred  boolean;
  v_motivo    text;
  v_forn      uuid;
  v_nota      uuid;
  v_notas     uuid[] := '{}';
  v_midia     boolean;
begin
  select * into v_pp from public.pedidos_compra where id = p_pp_id for update;
  if not found then raise exception 'PP não encontrada.'; end if;
  v_midia := public._pp_da_auditoria_liberada(v_pp);
  -- Decisão 308: a prestação é sobre a verba paga.
  v_verba := case when v_pp.verba_producao then public._verba_paga(v_pp) else v_pp.valor end;

  select tm.role::text into v_papel
    from public.tenant_members tm
    join public.profiles p on p.id = tm.user_id
   where tm.user_id = v_uid
     and tm.tenant_id = v_pp.tenant_id
     and tm.status = 'ativo'
     and p.ativo = true;
  if v_papel is null then raise exception 'Sem acesso a esta PP.'; end if;
  if v_papel not in ('administrador', 'financeiro') then
    raise exception 'Só administrador ou financeiro aprova prestação de contas.';
  end if;

  select * into v_prest
    from public.pp_verba_prestacoes
   where pedido_compra_id = p_pp_id
   for update;
  if not found or v_prest.status = 'rascunho' then
    raise exception 'Esta verba ainda não tem prestação de contas.';
  end if;
  if v_prest.status = 'aprovada' then
    raise exception 'Esta prestação já foi aprovada.';
  end if;
  if v_prest.status = 'reprovada' then
    raise exception 'Esta prestação foi reprovada e está com a produção.';
  end if;
  -- A PP da auditoria: primeiro a PP, depois a prestação (decisão 216).
  if v_midia and v_pp.status not in ('aprovada', 'pago') then
    raise exception 'Aprove a PP antes da prestação de contas.';
  end if;

  perform public._conferir_documentos_da_prestacao(v_prest.id);
  select coalesce(sum(valor), 0) into v_soma
    from public.pp_verba_prestacoes_anexos
   where prestacao_id = v_prest.id and valor is not null;
  if v_soma > v_verba then
    if v_midia then
      raise exception 'As NFs somam R$ %, acima do valor da PP (R$ %).',
        translate(to_char(v_soma, 'FM999,999,999,990.00'), ',.', '.,'),
        translate(to_char(v_verba, 'FM999,999,999,990.00'), ',.', '.,');
    end if;
    raise exception 'Os documentos somam R$ %, acima da verba de R$ %.',
      translate(to_char(v_soma, 'FM999,999,999,990.00'), ',.', '.,'),
      translate(to_char(v_verba, 'FM999,999,999,990.00'), ',.', '.,');
  end if;
  -- Decisão 216: a PP da auditoria foi paga cheia ao fornecedor. Não há
  -- saldo a devolver, e o realizado do item não cai.
  v_saldo := case when v_midia then 0 else v_verba - v_soma end;
  if v_saldo > 0 and p_data_prevista is null then
    raise exception 'Informe a data prevista da devolução.';
  end if;

  for a in
    select * from public.pp_verba_prestacoes_anexos
     where prestacao_id = v_prest.id and documento_tipo = 'nota_fiscal'
     order by created_at, id
  loop
    select e.value into v_cfg
      from jsonb_array_elements(case when jsonb_typeof(p_notas) = 'array' then p_notas else '[]'::jsonb end) e
     where e.value->>'documento_id' = a.id::text
     limit 1;
    v_sem_cred := coalesce((v_cfg->>'credito_retirado')::boolean, false);
    v_motivo := nullif(btrim(coalesce(v_cfg->>'credito_motivo', '')), '');
    if v_sem_cred and v_motivo is null then
      raise exception 'Escolha por que a NF % não gera crédito de PIS/COFINS.', a.documento_numero;
    end if;
    if not exists (
      select 1 from public.fiscal_estabelecimentos e
       where e.id = a.tomador_estabelecimento_id and e.tenant_id = v_pp.tenant_id and e.ativo
    ) then
      raise exception 'Escolha o CNPJ tomador da NF % entre os CNPJs ativos do cadastro de impostos.', a.documento_numero;
    end if;

    select f.id into v_forn
      from public.fornecedores f
     where f.tenant_id = v_pp.tenant_id and f.cpf_cnpj = a.emitente_documento;
    if v_forn is null then
      insert into public.fornecedores (
        tenant_id, tipo_pessoa, nome, razao_social, cpf_cnpj, sem_dados_pagamento, created_by
      ) values (
        v_pp.tenant_id, 'juridica', btrim(a.emitente_nome), btrim(a.emitente_nome),
        a.emitente_documento, true, v_uid
      )
      returning id into v_forn;
    end if;

    select n.id into v_nota
      from public.notas_fiscais_fornecedor n
     where n.tenant_id = v_pp.tenant_id
       and n.fornecedor_id = v_forn
       and n.numero_chave = public.chave_do_numero_da_nf(a.documento_numero)
     for update;
    if v_nota is null then
      insert into public.notas_fiscais_fornecedor (
        tenant_id, fornecedor_id, numero, data_emissao, valor, tomador_estabelecimento_id,
        criada_por, registrada_em, registrada_por, registrada_na_pp_id,
        credito_pis_cofins_retirado, credito_pis_cofins_motivo
      ) values (
        v_pp.tenant_id, v_forn, btrim(a.documento_numero), a.documento_data, a.valor,
        a.tomador_estabelecimento_id, v_uid, now(), v_uid, v_pp.id,
        v_sem_cred, case when v_sem_cred then v_motivo end
      )
      returning id into v_nota;
    else
      if v_nota = any(v_notas) then
        raise exception 'A NF % foi anexada duas vezes nesta prestação.', a.documento_numero;
      end if;
      update public.notas_fiscais_fornecedor
         set registrada_na_pp_id = coalesce(registrada_na_pp_id, v_pp.id),
             registrada_por = coalesce(registrada_por, v_uid),
             credito_pis_cofins_retirado = case when registrada_em is null then v_sem_cred
                                                else credito_pis_cofins_retirado end,
             credito_pis_cofins_motivo = case when registrada_em is null
                                              then (case when v_sem_cred then v_motivo end)
                                              else credito_pis_cofins_motivo end,
             registrada_em = coalesce(registrada_em, now())
       where id = v_nota;
    end if;
    v_notas := v_notas || v_nota;

    update public.pp_verba_prestacoes_anexos set nota_fiscal_id = v_nota where id = a.id;
  end loop;

  update public.pp_verba_prestacoes
     set status          = 'aprovada',
         aprovada_em     = now(),
         aprovada_por    = v_uid,
         valor_gasto     = v_soma,
         valor_devolvido = v_saldo,
         documentos_na_aprovacao = (
           select coalesce(
             jsonb_agg(jsonb_build_object(
               'id', x.id,
               'nome', x.arquivo_nome_original,
               'documento_tipo', x.documento_tipo,
               'documento_numero', x.documento_numero,
               'documento_data', x.documento_data,
               'valor', x.valor,
               'tomador_estabelecimento_id', x.tomador_estabelecimento_id,
               'emitente_documento', x.emitente_documento,
               'emitente_nome', x.emitente_nome,
               'descricao', x.descricao,
               'nota_fiscal_id', x.nota_fiscal_id
             ) order by x.created_at, x.id),
             '[]'::jsonb
           )
             from public.pp_verba_prestacoes_anexos x
            where x.prestacao_id = v_prest.id
         )
   where id = v_prest.id;

  if v_saldo > 0 then
    insert into public.pp_verba_devolucoes (
      tenant_id, empresa_id, prestacao_id, pedido_compra_id, valor,
      data_pagamento, data_pagamento_primeira
    ) values (
      v_pp.tenant_id, v_pp.empresa_id, v_prest.id, v_pp.id, v_saldo,
      p_data_prevista, p_data_prevista
    )
    returning id into v_dev_id;
  end if;

  return v_dev_id;
end;
$function$;

create or replace function public.corrigir_documento_prestacao_verba(p_documento_id uuid, p_documento jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_verba numeric(14,2);
  v_uid   uuid := auth.uid();
  v_doc   public.pp_verba_prestacoes_anexos%rowtype;
  v_novo  public.pp_verba_prestacoes_anexos%rowtype;
  v_prest public.pp_verba_prestacoes%rowtype;
  v_pp    public.pedidos_compra%rowtype;
  v_papel text;
  v_soma  numeric(14,2);
  v_midia boolean;
begin
  if p_documento is null or jsonb_typeof(p_documento) <> 'object' then
    raise exception 'Documento inválido.';
  end if;
  select * into v_doc from public.pp_verba_prestacoes_anexos where id = p_documento_id for update;
  if not found then raise exception 'Documento não encontrado.'; end if;
  select * into v_prest from public.pp_verba_prestacoes where id = v_doc.prestacao_id for update;
  select * into v_pp from public.pedidos_compra where id = v_prest.pedido_compra_id;
  v_midia := public._pp_da_auditoria_liberada(v_pp);
  -- Decisão 308: a prestação é sobre a verba paga.
  v_verba := case when v_pp.verba_producao then public._verba_paga(v_pp) else v_pp.valor end;

  select tm.role::text into v_papel
    from public.tenant_members tm
    join public.profiles p on p.id = tm.user_id
   where tm.user_id = v_uid
     and tm.tenant_id = v_pp.tenant_id
     and tm.status = 'ativo'
     and p.ativo = true;
  if v_papel is null then raise exception 'Sem acesso a esta PP.'; end if;
  if v_papel not in ('administrador', 'financeiro') then
    raise exception 'Só administrador ou financeiro corrige os documentos da prestação.';
  end if;
  if v_prest.status <> 'em_avaliacao' then
    raise exception 'Só se corrige documento de prestação em avaliação.';
  end if;

  v_novo := public._campos_do_documento_da_prestacao(
    v_pp.tenant_id, p_documento - 'documento_tipo', v_doc);
  if v_novo.documento_tipo not in ('boleto', 'contrato') and v_novo.valor is null then
    raise exception 'Informe o valor do documento.';
  end if;

  update public.pp_verba_prestacoes_anexos
     set documento_numero           = v_novo.documento_numero,
         documento_data             = v_novo.documento_data,
         valor                      = v_novo.valor,
         tomador_estabelecimento_id = v_novo.tomador_estabelecimento_id,
         emitente_documento         = v_novo.emitente_documento,
         emitente_nome              = v_novo.emitente_nome,
         descricao                  = v_novo.descricao
   where id = p_documento_id;

  select coalesce(sum(valor), 0) into v_soma
    from public.pp_verba_prestacoes_anexos
   where prestacao_id = v_prest.id and valor is not null;
  if v_soma > v_verba then
    if v_midia then
      raise exception 'Com essa correção as NFs somam R$ %, acima do valor da PP (R$ %).',
        translate(to_char(v_soma, 'FM999,999,999,990.00'), ',.', '.,'),
        translate(to_char(v_verba, 'FM999,999,999,990.00'), ',.', '.,');
    end if;
    raise exception 'Com essa correção os documentos somam R$ %, acima da verba de R$ %.',
      translate(to_char(v_soma, 'FM999,999,999,990.00'), ',.', '.,'),
      translate(to_char(v_verba, 'FM999,999,999,990.00'), ',.', '.,');
  end if;
  update public.pp_verba_prestacoes
     set valor_gasto = v_soma,
         valor_devolvido = case when v_midia then 0 else v_verba - v_soma end
   where id = v_prest.id;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. A diferença não muda depois da prestação enviada
-- ---------------------------------------------------------------------------
create or replace function public._registrar_diferenca_na_baixa(
  p_lancamento_id uuid, p_tipo text, p_motivo text, p_ajuste numeric, p_uid uuid
)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_l      public.lancamentos_financeiros%rowtype;
  v_falta  numeric;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_ajuste numeric;
begin
  select * into v_l from public.lancamentos_financeiros where id = p_lancamento_id for update;
  if not found then raise exception 'Baixa não encontrada.'; end if;
  if v_l.origem not in ('pp_baixa', 'avulsa_baixa') or v_l.natureza <> 'saida' then
    raise exception 'A diferença na baixa vale só para o pagamento de PP ou de avulsa.';
  end if;
  if v_l.fatura_cartao_id is not null then
    raise exception 'No cartão, a baixa é sempre do valor inteiro: o item entra inteiro na fatura.';
  end if;
  if v_l.extrato_linha_id is not null then
    raise exception 'A baixa já está conciliada: desfaça a conciliação antes.';
  end if;
  if exists (select 1 from public.lancamentos_financeiros j where j.juros_de_lancamento_id = v_l.id) then
    raise exception 'A baixa com juros e multa não leva desconto nem arredondamento.';
  end if;
  if v_l.diferenca_tipo is not null then
    raise exception 'Esta baixa já tem a diferença registrada.';
  end if;
  -- Decisão 308: o saldo da prestação da verba sai da verba paga; depois de
  -- enviada, a diferença não muda mais.
  if v_l.origem = 'pp_baixa' and exists (
    select 1
      from public.pp_verba_prestacoes pv
      join public.pedidos_compra pc on pc.id = pv.pedido_compra_id
     where pv.pedido_compra_id = v_l.pedido_compra_id
       and pc.verba_producao
       and pv.status in ('em_avaliacao', 'aprovada')
  ) then
    raise exception 'A prestação de contas desta verba já foi enviada ao financeiro: a diferença do pagamento não muda mais.';
  end if;

  v_falta := public._falta_do_documento_da_baixa(v_l);

  if p_tipo = 'desconto' then
    if v_falta <= 0.004 then
      raise exception 'O título já está quitado: não há desconto a registrar.';
    end if;
    if length(coalesce(v_motivo, '')) < 5 then
      raise exception 'Escreva o motivo do desconto.';
    end if;
    update public.lancamentos_financeiros
       set ajuste_valor = v_falta, diferenca_tipo = 'desconto', diferenca_motivo = v_motivo
     where id = v_l.id
    returning * into v_l;
    perform public._quitar_documento_da_baixa(v_l, p_uid);

  elsif p_tipo = 'arredondamento' then
    v_ajuste := round(coalesce(p_ajuste, 0), 2);
    if abs(v_ajuste) < 0.01 or abs(v_ajuste) > public._limite_do_arredondamento() then
      raise exception 'O arredondamento é de até R$ 2,00, para mais ou para menos.';
    end if;
    if v_ajuste > 0 and abs(v_falta - v_ajuste) >= 0.005 then
      raise exception 'O arredondamento não fecha o título: faltam R$ % depois da baixa.',
        translate(to_char(v_falta, 'FM999,999,990.00'), ',.', '.,');
    end if;
    if v_ajuste < 0 and v_falta > 0.004 then
      raise exception 'O banco pagou a mais, mas o título ainda não está quitado pela baixa.';
    end if;
    update public.lancamentos_financeiros
       set valor = case when v_ajuste < 0 then valor - v_ajuste else valor end,
           ajuste_valor = v_ajuste,
           diferenca_tipo = 'arredondamento',
           diferenca_motivo = coalesce(v_motivo,
             'Arredondamento de R$ ' || translate(to_char(abs(v_ajuste), 'FM990.00'), '.', ',')
             || case when v_ajuste > 0 then ' a menos' else ' a mais' end || ' na conciliação.')
     where id = v_l.id
    returning * into v_l;
    perform public._quitar_documento_da_baixa(v_l, p_uid);

  elsif p_tipo in ('combinado', 'erro', 'outro') then
    if v_falta <= 0.004 then
      raise exception 'A baixa cobre o título inteiro: não é parcial.';
    end if;
    if p_tipo <> 'combinado' and length(coalesce(v_motivo, '')) < 5 then
      raise exception 'Escreva o motivo da baixa parcial.';
    end if;
    update public.lancamentos_financeiros
       set diferenca_tipo = p_tipo,
           diferenca_motivo = coalesce(v_motivo, 'Pago em partes, como combinado com o fornecedor.')
     where id = v_l.id;
  else
    raise exception 'Tipo de diferença desconhecido.';
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (
    v_l.tenant_id,
    case when v_l.origem = 'pp_baixa' then 'pedido_compra' else 'conta_avulsa' end,
    coalesce(v_l.pedido_compra_id, v_l.conta_avulsa_id)::text,
    'financeiro.diferenca_na_baixa',
    p_uid,
    jsonb_build_object('lancamento_id', v_l.id, 'tipo', p_tipo,
                       'ajuste', (select ajuste_valor from public.lancamentos_financeiros where id = v_l.id),
                       'falta_antes', v_falta, 'motivo', v_motivo)
  );
end;
$$;
