-- Decisão 311 (14/12/2026): retenção na fonte na folha de PJ, como na PP.
--
-- O protótipo aprovado (artifact "Retenção na fonte na folha", v7) e as
-- respostas do Tiago:
--   1. A NF do PJ entra no cadastro de notas fiscais na aprovação, como a
--      da PP, e a Apuração lê de lá. A nota entra PELO FORNECEDOR de mesmo
--      CNPJ (82 dos 168 PJ ativos já são fornecedor); quem não é vira
--      fornecedor na aprovação.
--   2. O regime tributário fica no colaborador e vem da consulta do CNPJ na
--      Receita, como no cadastro de fornecedor. Simples: só ISS; Lucro
--      Presumido ou Real: os cinco; MEI: nada. Sem regime, não retém.
--   3. A retenção vem da NF: sem NF anexada, não há retenção, nem na
--      aprovação nem na baixa. Com NF, a retenção pode ir sem destrinchar
--      (casos passados), com motivo; fica fora do fiscal.
--   4. A folha ganha o que a PP tem na baixa (decisão 307): parcial com
--      motivo, desconto e arredondamento.
--   5. A aprovação em lote continua sem retenção.
--   6. CLT fica de fora (só a linha California de PJ, MEI e Híbrido).
--
-- O que esta migration faz (tudo aditivo; as funções são substituídas com
-- a mesma assinatura):
--   a) colaboradores: regime_tributario, regime_desde, regime_consultado_em;
--   b) baixas_retencoes.motivo (a retenção sem destrinchar na baixa da
--      folha guarda o porquê, como contas_avulsas_retencoes.motivo);
--   c) _nf_anexo_da_folha: a NF anexada da linha, pelo mesmo escopo da
--      vw_people_aprovar_financeiro;
--   d) colaboradores_resumo_da_folha: o que o cartão "quem recebe" da
--      aprovação mostra e o financeiro não lê direto de colaboradores;
--   e) gravar_regime_do_colaborador: a consulta do CNPJ grava o regime;
--   f) registrar_nf_e_retencoes_da_folha: na aprovação, a NF no cadastro
--      (pelo fornecedor) e as retenções nos títulos da linha;
--   g) baixar_conta_avulsa: a folha deixa de exigir o valor inteiro; a
--      retenção da folha só com NF anexada;
--   h) _retencoes_total_do_avulso: na folha com NF, o ajuste sem destrinchar
--      entra também na baixa, com motivo;
--   i) _retencoes_gravar: grava o motivo.

-- a) O regime do colaborador ------------------------------------------------
alter table public.colaboradores
  add column if not exists regime_tributario text,
  add column if not exists regime_desde date,
  add column if not exists regime_consultado_em date;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_colaborador_regime') then
    alter table public.colaboradores
      add constraint chk_colaborador_regime
      check (regime_tributario is null or regime_tributario in ('normal', 'simples', 'mei'));
  end if;
end $$;

comment on column public.colaboradores.regime_tributario is
  'Decisão 311: o regime do CNPJ do PJ pela consulta na Receita (normal = Lucro Presumido ou Real, simples, mei). Define o que a aprovação da folha pode reter.';
comment on column public.colaboradores.regime_consultado_em is
  'Decisão 311: o dia da consulta do CNPJ na Receita que gravou o regime.';

-- b) O motivo da retenção na baixa -----------------------------------------
alter table public.baixas_retencoes add column if not exists motivo text;
comment on column public.baixas_retencoes.motivo is
  'Decisão 311: o porquê da retenção sem destrinchar (NAO_DESTRINCHADO) registrada na baixa da folha.';

-- c) A NF anexada da linha da folha ---------------------------------------
create or replace function public._nf_anexo_da_folha(p_folha_id uuid)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select n.id
    from public.folhas_pagamento f
    join public.colaboradores_nf_anexos n
      on n.tenant_id = f.tenant_id
     and n.colaborador_id = f.colaborador_id
     and (
          (f.tipo = 'salario' and n.escopo_tipo = 'folha_mensal' and n.escopo_id = f.id)
       or (f.tipo = 'ferias' and coalesce(f.tipo_folha_ferias, 'usufruto') = 'usufruto'
           and n.escopo_tipo = 'ferias_usufruto' and n.escopo_id = f.lancamento_ferias_id)
       or (f.tipo = 'ferias' and f.tipo_folha_ferias = 'abono'
           and n.escopo_tipo = 'ferias_abono' and n.escopo_id = f.lancamento_ferias_id)
       or (f.tipo = 'decimo_terceiro_1a_parcela' and n.escopo_tipo = 'decimo_terceiro_p1'
           and n.escopo_id = f.decimo_terceiro_linha_id)
       or (f.tipo = 'decimo_terceiro_2a_parcela' and n.escopo_tipo = 'decimo_terceiro_p2'
           and n.escopo_id = f.decimo_terceiro_linha_id)
       or (f.tipo = 'decimo_terceiro_adiantamento' and n.escopo_tipo = 'decimo_terceiro_adiantamento'
           and n.escopo_id = f.decimo_terceiro_adiantamento_id)
       or (f.tipo = 'rescisao' and n.escopo_tipo = 'rescisao' and n.escopo_id = f.rescisao_id)
     )
   where f.id = p_folha_id
   limit 1;
$$;
revoke all on function public._nf_anexo_da_folha(uuid) from public, anon;
grant execute on function public._nf_anexo_da_folha(uuid) to authenticated;

-- d) O resumo do colaborador para a aprovação ------------------------------
create or replace function public.colaboradores_resumo_da_folha(p_tenant_id uuid, p_ids uuid[])
returns table (
  id uuid,
  area text,
  data_admissao date,
  data_encerramento date,
  regime_tributario text,
  regime_consultado_em date
)
language sql
stable
security definer
set search_path to 'public'
as $$
  select c.id, c.area, c.data_admissao, c.data_encerramento, c.regime_tributario, c.regime_consultado_em
    from public.colaboradores c
   where c.tenant_id = p_tenant_id
     and c.id = any (p_ids)
     and (
       public.is_tenant_admin(p_tenant_id)
       or public.is_tenant_rh(p_tenant_id)
       or public.is_tenant_financeiro(p_tenant_id)
     );
$$;
revoke all on function public.colaboradores_resumo_da_folha(uuid, uuid[]) from public, anon;
grant execute on function public.colaboradores_resumo_da_folha(uuid, uuid[]) to authenticated;

-- e) A consulta do CNPJ grava o regime ------------------------------------
create or replace function public.gravar_regime_do_colaborador(
  p_colaborador_id uuid,
  p_regime text,
  p_desde date default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_tenant uuid;
begin
  if auth.uid() is null then raise exception 'Sessão inválida.'; end if;
  select tenant_id into v_tenant from public.colaboradores where id = p_colaborador_id;
  if v_tenant is null or v_tenant not in (select public.current_tenant_ids()) then
    raise exception 'Colaborador não encontrado.';
  end if;
  if not (public.is_tenant_admin(v_tenant) or public.is_tenant_rh(v_tenant) or public.is_tenant_financeiro(v_tenant)) then
    raise exception 'Apenas admin, RH ou financeiro grava o regime do colaborador.' using errcode = '42501';
  end if;
  if p_regime is null or p_regime not in ('normal', 'simples', 'mei') then
    raise exception 'Regime inválido.';
  end if;
  update public.colaboradores
     set regime_tributario = p_regime,
         regime_desde = p_desde,
         regime_consultado_em = (now() at time zone 'America/Sao_Paulo')::date
   where id = p_colaborador_id;
end;
$$;
revoke all on function public.gravar_regime_do_colaborador(uuid, text, date) from public, anon;
grant execute on function public.gravar_regime_do_colaborador(uuid, text, date) to authenticated;

-- f) A NF e as retenções da aprovação da folha -----------------------------
-- Chamada pela aprovação depois de criar os títulos da linha (um por
-- empresa). p_nf: {numero, emissao, valor, tomador_estabelecimento_id,
-- arquivo_path (já copiado para o bucket contas-avulsas), arquivo_nome,
-- arquivo_tamanho, arquivo_mimetype} ou null. p_retencoes: como no avulso,
-- [{imposto, aliquota, motivo?}]; o ajuste sem destrinchar vai sozinho, com
-- a alíquota equivalente sobre o valor da linha.
create or replace function public.registrar_nf_e_retencoes_da_folha(
  p_folha_id uuid,
  p_nf jsonb,
  p_retencoes jsonb
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid        uuid := auth.uid();
  v_folha      public.folhas_pagamento%rowtype;
  v_colab      public.colaboradores%rowtype;
  v_regime     text;
  v_anexo_nf   uuid;
  v_avulsas    uuid[];
  v_qtd        int;
  v_ret        jsonb := coalesce(p_retencoes, '[]'::jsonb);
  v_item       jsonb;
  v_imp        text;
  v_aliq       numeric;
  v_motivo     text;
  v_iss        numeric;
  v_cnpj       text;
  v_fornecedor uuid;
  v_avulsa     record;
  v_anexo      uuid;
  v_nota       uuid;
  v_primeira   uuid;
begin
  if v_uid is null then raise exception 'Sessão inválida.'; end if;

  select * into v_folha from public.folhas_pagamento where id = p_folha_id for update;
  if not found or v_folha.tenant_id not in (select public.current_tenant_ids()) then
    raise exception 'Linha da folha não encontrada.';
  end if;
  if not (public.is_tenant_admin(v_folha.tenant_id) or public.is_tenant_financeiro(v_folha.tenant_id)) then
    raise exception 'Apenas admin ou financeiro aprova a folha.' using errcode = '42501';
  end if;
  if jsonb_typeof(v_ret) <> 'array' then raise exception 'Lista de retenções inválida.'; end if;
  if p_nf is null and jsonb_array_length(v_ret) = 0 then
    return null;
  end if;

  select * into v_colab from public.colaboradores where id = v_folha.colaborador_id;
  if v_folha.origem <> 'california' or v_colab.tipo_contratacao not in ('pj', 'mei', 'clt_recibo') then
    raise exception 'A NF e a retenção na fonte valem só para a linha de PJ, MEI e a parte PJ do Híbrido.';
  end if;

  select array_agg(id order by created_at, id), count(*) into v_avulsas, v_qtd
    from public.contas_avulsas
   where folha_id = p_folha_id and status = 'aprovada';
  if coalesce(v_qtd, 0) = 0 then
    raise exception 'A linha ainda não tem título a pagar.';
  end if;
  if exists (select 1 from public.lancamentos_financeiros l where l.conta_avulsa_id = any (v_avulsas)) then
    raise exception 'O título da linha já tem baixa: a retenção da aprovação não muda depois de pago.';
  end if;

  v_anexo_nf := public._nf_anexo_da_folha(p_folha_id);
  if v_anexo_nf is null then
    raise exception 'A retenção vem da NF: esta linha não tem NF anexada.';
  end if;

  -- As retenções, conferidas antes de gravar qualquer coisa.
  if jsonb_array_length(v_ret) > 0 then
    v_regime := case when v_colab.tipo_contratacao = 'mei' then 'mei' else v_colab.regime_tributario end;
    if v_regime is null then
      raise exception 'Regime tributário do colaborador não consultado: consulte o CNPJ antes de reter.';
    end if;
    if v_regime = 'mei' then
      raise exception 'MEI não tem retenção na fonte.';
    end if;
    for v_item in select value from jsonb_array_elements(v_ret) loop
      v_imp := upper(btrim(v_item->>'imposto'));
      v_aliq := (v_item->>'aliquota')::numeric;
      if v_aliq is null or v_aliq <= 0 or v_aliq >= 100 then
        raise exception 'Alíquota inválida para %.', v_imp;
      end if;
      if v_imp = 'NAO_DESTRINCHADO' then
        if jsonb_array_length(v_ret) > 1 then
          raise exception 'A retenção sem destrinchar é um valor só.';
        end if;
        v_motivo := nullif(btrim(v_item->>'motivo'), '');
        if v_motivo is null or length(v_motivo) < 10 then
          raise exception 'Registre o motivo da retenção sem destrinchar (pelo menos 10 caracteres).';
        end if;
      elsif v_imp in ('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF') then
        if p_nf is null then
          raise exception 'A retenção destrinchada precisa dos dados da NF (número, emissão, valor e CNPJ tomador).';
        end if;
        if v_regime = 'simples' and v_imp <> 'ISS' then
          raise exception 'Colaborador do Simples: só o ISS é retido na fonte.';
        end if;
      else
        raise exception 'Imposto retido inválido: %', v_imp;
      end if;
    end loop;
    if (select sum((x->>'aliquota')::numeric) from jsonb_array_elements(v_ret) x) >= 100 then
      raise exception 'A retenção não pode passar do valor da linha.';
    end if;

    foreach v_anexo in array v_avulsas loop
      delete from public.contas_avulsas_retencoes where conta_avulsa_id = v_anexo;
      insert into public.contas_avulsas_retencoes (tenant_id, conta_avulsa_id, imposto, aliquota, motivo, criado_por)
      select v_folha.tenant_id, v_anexo, upper(btrim(x->>'imposto')), round((x->>'aliquota')::numeric, 4),
             left(nullif(btrim(x->>'motivo'), ''), 500), v_uid
        from jsonb_array_elements(v_ret) x;
    end loop;
    v_anexo := null;
    select aliquota into v_iss from public.contas_avulsas_retencoes
     where conta_avulsa_id = v_avulsas[1] and imposto = 'ISS';
  end if;

  -- A NF no cadastro, pelo fornecedor de mesmo CNPJ.
  if p_nf is not null then
    if nullif(btrim(p_nf->>'numero'), '') is null
       or nullif(p_nf->>'emissao', '') is null
       or coalesce((p_nf->>'valor')::numeric, 0) <= 0
       or nullif(p_nf->>'tomador_estabelecimento_id', '') is null then
      raise exception 'Complete a NF: número, emissão, valor e CNPJ tomador.';
    end if;
    if not exists (select 1 from public.fiscal_estabelecimentos e
                    where e.id = (p_nf->>'tomador_estabelecimento_id')::uuid
                      and e.tenant_id = v_folha.tenant_id and e.ativo) then
      raise exception 'Escolha o CNPJ tomador entre os CNPJs ativos do cadastro de impostos.';
    end if;
    if public.tenant_do_caminho_no_storage(p_nf->>'arquivo_path') is distinct from v_folha.tenant_id then
      raise exception 'Caminho do anexo inválido.';
    end if;
    v_cnpj := regexp_replace(coalesce(v_colab.cnpj, ''), '\D', '', 'g');
    if length(v_cnpj) <> 14 then
      raise exception 'O colaborador não tem CNPJ no cadastro: a NF entra no cadastro pelo CNPJ de quem emitiu.';
    end if;

    select id into v_fornecedor from public.fornecedores
     where tenant_id = v_folha.tenant_id and cpf_cnpj = v_cnpj;
    if v_fornecedor is null then
      insert into public.fornecedores
        (tenant_id, tipo_pessoa, nome, razao_social, cpf_cnpj, status, sem_dados_pagamento,
         regime_tributario, regime_consulta, regime_consultado_em, regime_desde)
      values
        (v_folha.tenant_id, 'juridica', coalesce(nullif(btrim(v_colab.razao_social), ''), v_colab.nome),
         nullif(btrim(v_colab.razao_social), ''), v_cnpj, 'ativo', true,
         v_colab.regime_tributario, v_colab.regime_tributario, v_colab.regime_consultado_em, v_colab.regime_desde)
      returning id into v_fornecedor;
    end if;

    for v_avulsa in
      select c.id, c.valor from public.contas_avulsas c where c.id = any (v_avulsas) order by c.created_at, c.id
    loop
      insert into public.contas_avulsas_anexos
        (tenant_id, conta_avulsa_id, arquivo_path, arquivo_nome_original, arquivo_tamanho_bytes, arquivo_mimetype,
         created_by, documento_tipo, documento_numero, nf_data_emissao, nf_valor, nf_tomador_estabelecimento_id,
         nf_valor_na_conta)
      values
        (v_folha.tenant_id, v_avulsa.id, p_nf->>'arquivo_path', coalesce(nullif(p_nf->>'arquivo_nome', ''), 'nf.pdf'),
         coalesce((p_nf->>'arquivo_tamanho')::bigint, 0), coalesce(nullif(p_nf->>'arquivo_mimetype', ''), 'application/pdf'),
         v_uid, 'nota_fiscal', btrim(p_nf->>'numero'), (p_nf->>'emissao')::date, round((p_nf->>'valor')::numeric, 2),
         (p_nf->>'tomador_estabelecimento_id')::uuid,
         case when v_qtd > 1 then v_avulsa.valor else null end)
      returning id into v_anexo;
      v_nota := public._nota_fiscal_do_anexo(
        v_folha.tenant_id, v_fornecedor, v_anexo, p_nf->>'numero', (p_nf->>'emissao')::date,
        (p_nf->>'valor')::numeric, (p_nf->>'tomador_estabelecimento_id')::uuid, v_uid, false);
      update public.contas_avulsas_anexos a
         set nota_fiscal_id = v_nota,
             documento_numero = nf.numero,
             nf_data_emissao = nf.data_emissao,
             nf_valor = nf.valor,
             nf_tomador_estabelecimento_id = nf.tomador_estabelecimento_id
        from public.notas_fiscais_fornecedor nf
       where a.id = v_anexo and nf.id = v_nota;
      v_primeira := coalesce(v_primeira, v_avulsa.id);
    end loop;

    update public.notas_fiscais_fornecedor nf
       set registrada_em = now(), registrada_por = v_uid, registrada_na_avulsa_id = v_primeira,
           iss_retido_aliquota = v_iss
     where nf.id = v_nota and nf.registrada_em is null;
    perform public._conferir_partes_da_nota(v_nota);
  end if;

  return v_nota;
end;
$$;
revoke all on function public.registrar_nf_e_retencoes_da_folha(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.registrar_nf_e_retencoes_da_folha(uuid, jsonb, jsonb) to authenticated;

-- g) A baixa da conta avulsa: a folha aceita parcial, desconto e, com NF,
--    retenção. O resto é o corpo de 20261021600002 / 20261129950003.
create or replace function public.baixar_conta_avulsa(
  p_conta_avulsa_id uuid,
  p_pago_em date,
  p_conta_bancaria_id uuid,
  p_tipo_id uuid,
  p_subtipo_id uuid,
  p_forma_pagamento forma_pagamento default null::forma_pagamento,
  p_cartao_credito_id uuid default null::uuid,
  p_valor_baixa numeric default null::numeric,
  p_retencoes jsonb default '[]'::jsonb,
  p_juros numeric default 0,
  p_fatura_competencia date default null::date
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid            uuid;
  v_avulsa         contas_avulsas%rowtype;
  v_conta          contas_bancarias%rowtype;
  v_subtipo_tipo   uuid;
  v_baixado        numeric;
  v_aberto         numeric;
  v_valor          numeric;
  v_retido         numeric;
  v_juros          numeric := round(coalesce(p_juros, 0), 2);
  v_fatura_id      uuid;
  v_descricao      text;
  v_lancamento_id  uuid;
  v_res            record;
  v_remessa        record;
  v_regime         text;
begin
  if p_pago_em is null then
    raise exception 'Informe a data da baixa.';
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

  select * into v_avulsa from public.contas_avulsas where id = p_conta_avulsa_id for update;
  if not found then raise exception 'Conta avulsa não encontrada.'; end if;

  v_uid := public._exige_financeiro_para_baixar(v_avulsa.tenant_id);

  if v_avulsa.status <> 'aprovada' then
    raise exception 'Só avulsa aprovada pode ser baixada (status atual: %).', v_avulsa.status;
  end if;
  if v_avulsa.fatura_cartao_id is not null then
    raise exception 'Item pago no cartão não se baixa sozinho: ele espera na aba Cartão e sai na baixa da fatura inteira.';
  end if;
  if v_avulsa.estorno_de_avulsa_id is not null then
    raise exception 'Estorno de compra não tem baixa própria: ele já entra na fatura quando é lançado.';
  end if;
  if v_avulsa.folha_id is not null and p_forma_pagamento = 'cartao_credito' then
    raise exception 'Folha não se paga com cartão de crédito.';
  end if;
  if v_juros > 0 and v_avulsa.natureza = 'entrada' then
    raise exception 'Juros e multa só no pagamento.';
  end if;

  select tipo_id into v_subtipo_tipo from public.plano_contas_subtipos where id = p_subtipo_id;
  if not found then raise exception 'Subtipo não encontrado.'; end if;
  if v_subtipo_tipo <> p_tipo_id then
    raise exception 'Subtipo não pertence ao tipo escolhido.';
  end if;

  v_baixado := public._bruto_baixado('avulsa_baixa', p_conta_avulsa_id);
  v_aberto := v_avulsa.valor - v_baixado;
  if v_aberto <= 0.004 then
    raise exception 'Esta conta já está quitada.';
  end if;
  v_valor := public._valor_da_baixa(p_valor_baixa, v_aberto);
  -- Decisão 286: a conferência do avulso (aceita o ajuste sem NF do lançamento).
  -- Decisão 311: na folha com NF, o ajuste sem destrinchar entra também aqui.
  v_retido := public._retencoes_total_do_avulso(p_conta_avulsa_id, p_retencoes, v_valor);

  -- Decisão 311: a retenção da folha vem da NF e respeita o regime do
  -- colaborador (Simples: só ISS; MEI: nada; sem regime: não retém).
  if v_avulsa.folha_id is not null and v_retido > 0 then
    if public._nf_anexo_da_folha(v_avulsa.folha_id) is null then
      raise exception 'A retenção vem da NF: esta linha da folha não tem NF anexada.';
    end if;
    select case when c.tipo_contratacao = 'mei' then 'mei' else c.regime_tributario end
      into v_regime
      from public.folhas_pagamento f join public.colaboradores c on c.id = f.colaborador_id
     where f.id = v_avulsa.folha_id;
    if v_regime is null then
      raise exception 'Regime tributário do colaborador não consultado: consulte o CNPJ antes de reter.';
    end if;
    if v_regime = 'mei' then
      raise exception 'MEI não tem retenção na fonte.';
    end if;
    if v_regime = 'simples' and exists (
      select 1 from jsonb_array_elements(p_retencoes) x
       where upper(btrim(x->>'imposto')) not in ('ISS', 'NAO_DESTRINCHADO')
         and coalesce((x->>'valor')::numeric, 0) > 0
    ) then
      raise exception 'Colaborador do Simples: só o ISS é retido na fonte.';
    end if;
  end if;

  if v_valor < v_aberto - 0.004 or v_retido > 0 then
    if v_avulsa.tipo_entrada = 'rendimento' then
      raise exception 'Rendimento só aceita a baixa do valor inteiro, sem retenção.';
    end if;
    if p_forma_pagamento = 'cartao_credito' then
      raise exception 'No cartão, a baixa é sempre do valor inteiro: o item entra inteiro na fatura.';
    end if;
  end if;

  -- Decisão 286: a remessa, pela regra da PP (20261004100001).
  select * into v_remessa from public._item_da_remessa(p_conta_avulsa_id);
  if found then
    if v_valor < v_aberto - 0.004 then
      raise exception 'Pago pela remessa: esta conta só aceita a baixa do que falta.';
    end if;
    if v_remessa.retido <= 0 and v_retido > 0 then
      raise exception 'Pago pela remessa com o valor cheio: esta conta só aceita a baixa do que falta, sem retenção.';
    end if;
    if v_remessa.retido > 0 and abs((v_valor - v_retido) - v_remessa.valor) >= 0.005 then
      raise exception 'A remessa pagou R$ % ao fornecedor (o que faltava menos a retenção do lançamento): o líquido da baixa precisa ser esse valor.',
        translate(to_char(v_remessa.valor, 'FM999,999,990.00'), ',.', '.,');
    end if;
  end if;

  if p_forma_pagamento = 'cartao_credito' then
    if v_baixado > 0 then
      raise exception 'Esta conta já tem baixa parcial: o restante não vai para o cartão.';
    end if;

    if p_fatura_competencia is not null then
      v_fatura_id := public._fatura_da_competencia(p_cartao_credito_id, p_fatura_competencia, p_pago_em);
    end if;

    v_descricao := 'Cartão · ' || substring(v_avulsa.descricao, 1, 180);

    select * into v_res from public.cartao_lancar_item(
      v_avulsa.tenant_id, v_avulsa.empresa_id, p_cartao_credito_id, p_pago_em,
      v_avulsa.valor, v_avulsa.natureza, v_descricao,
      p_tipo_id, p_subtipo_id,
      v_avulsa.fornecedor_id, v_avulsa.cliente_id, v_avulsa.job_id,
      v_avulsa.id, null, null, null, null,
      'avulsa_baixa', 'item', v_uid, v_fatura_id
    );
    v_lancamento_id := v_res.lancamento_id;

    update public.contas_avulsas
       set status = 'baixada', pago_em = p_pago_em, pago_por = v_uid,
           conta_bancaria_baixa_id = v_res.conta_espelho_id,
           forma_pagamento = 'cartao_credito',
           cartao_credito_id = p_cartao_credito_id,
           fatura_cartao_id = v_res.fatura_id
     where id = p_conta_avulsa_id;

    return v_lancamento_id;
  end if;

  v_conta := public._conta_da_baixa(
    p_conta_bancaria_id, v_avulsa.tenant_id, p_pago_em,
    case when v_avulsa.natureza = 'entrada' then 'recebimento' else 'pagamento' end
  );

  v_descricao := 'Avulsa · ' || substring(v_avulsa.descricao, 1, 180);

  insert into public.lancamentos_financeiros (
    tenant_id, empresa_id, conta_bancaria_id, data_movimento, valor,
    natureza, descricao, plano_conta_tipo_id, plano_conta_subtipo_id,
    fornecedor_id, cliente_id, job_id, conta_avulsa_id,
    forma_pagamento, cartao_credito_id,
    origem, criado_por
  ) values (
    v_avulsa.tenant_id, v_avulsa.empresa_id, p_conta_bancaria_id, p_pago_em, v_valor - v_retido,
    v_avulsa.natureza, v_descricao, p_tipo_id, p_subtipo_id,
    v_avulsa.fornecedor_id, v_avulsa.cliente_id, v_avulsa.job_id, v_avulsa.id,
    p_forma_pagamento, null,
    'avulsa_baixa', v_uid
  )
  returning id into v_lancamento_id;

  perform public._retencoes_gravar(v_lancamento_id, v_avulsa.tenant_id, p_retencoes, v_uid);

  if v_juros > 0 then
    perform public._lancar_juros_da_baixa(v_lancamento_id, v_juros, v_uid);
  end if;

  if v_baixado + v_valor >= v_avulsa.valor - 0.004 then
    update public.contas_avulsas
       set status = 'baixada', pago_em = p_pago_em, pago_por = v_uid,
           conta_bancaria_baixa_id = p_conta_bancaria_id
     where id = p_conta_avulsa_id;
  end if;

  return v_lancamento_id;
end;
$function$;

-- h) O ajuste sem destrinchar na baixa da folha com NF ---------------------
create or replace function public._retencoes_total_do_avulso(p_conta_avulsa_id uuid, p_retencoes jsonb, p_valor_baixa numeric)
returns numeric
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  v_ajuste jsonb;
  v_valor  numeric;
  v_folha  uuid;
  v_motivo text;
begin
  if p_retencoes is null or p_retencoes = 'null'::jsonb or p_retencoes = '[]'::jsonb then
    return 0;
  end if;
  if jsonb_typeof(p_retencoes) <> 'array' then
    raise exception 'Impostos retidos em formato inválido.';
  end if;

  select value into v_ajuste
    from jsonb_array_elements(p_retencoes)
   where upper(btrim(value->>'imposto')) = 'NAO_DESTRINCHADO'
   limit 1;

  -- Sem o ajuste: a conferência de sempre (os cinco impostos).
  if v_ajuste is null then
    return public._retencoes_total(p_retencoes, p_valor_baixa);
  end if;

  if jsonb_array_length(p_retencoes) > 1 then
    raise exception 'O ajuste sem NF vai sozinho: não se soma a impostos destrinchados.';
  end if;
  if nullif(v_ajuste->>'aliquota', '') is not null then
    raise exception 'O ajuste sem NF não tem alíquota: só o valor retido.';
  end if;
  if not exists (
    select 1 from public.contas_avulsas_retencoes
     where conta_avulsa_id = p_conta_avulsa_id
       and imposto = 'NAO_DESTRINCHADO'
  ) then
    -- Decisão 311: na folha com NF, a retenção sem destrinchar também entra
    -- direto na baixa, com o motivo (os casos pagos antes da aprovação com
    -- retenção existir).
    select folha_id into v_folha from public.contas_avulsas where id = p_conta_avulsa_id;
    if v_folha is null then
      raise exception 'O ajuste sem NF só entra na baixa quando foi registrado no lançamento, com o motivo.';
    end if;
    if public._nf_anexo_da_folha(v_folha) is null then
      raise exception 'A retenção vem da NF: esta linha da folha não tem NF anexada.';
    end if;
    v_motivo := nullif(btrim(v_ajuste->>'motivo'), '');
    if v_motivo is null or length(v_motivo) < 10 then
      raise exception 'Registre o motivo da retenção sem destrinchar (pelo menos 10 caracteres).';
    end if;
  end if;

  v_valor := round((v_ajuste->>'valor')::numeric, 2);
  if v_valor is null or v_valor <= 0 then
    raise exception 'Informe o valor do ajuste sem NF.';
  end if;
  if v_valor >= p_valor_baixa then
    raise exception 'Os impostos retidos não podem ser maiores que o valor a dar baixa.';
  end if;
  return v_valor;
end;
$function$;

-- i) O motivo gravado com a retenção da baixa ------------------------------
create or replace function public._retencoes_gravar(p_lancamento_id uuid, p_tenant_id uuid, p_retencoes jsonb, p_uid uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if p_retencoes is null or p_retencoes = 'null'::jsonb or p_retencoes = '[]'::jsonb then
    return;
  end if;
  insert into public.baixas_retencoes (tenant_id, lancamento_id, imposto, aliquota, valor, motivo, criado_por)
  select p_tenant_id, p_lancamento_id,
         upper(btrim(x->>'imposto')),
         round(nullif(x->>'aliquota', '')::numeric, 4),
         round((x->>'valor')::numeric, 2),
         left(nullif(btrim(x->>'motivo'), ''), 500),
         p_uid
    from jsonb_array_elements(p_retencoes) as x;
end;
$function$;
