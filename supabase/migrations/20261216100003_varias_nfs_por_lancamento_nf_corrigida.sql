-- 322 — Várias NFs por lançamento de People (parte 3: a NF corrigida).
--
-- Achado no teste do Sandbox em 16/12/2026. A linha aprovada, devolvida e
-- aprovada de novo com outro valor de NF guardava a retenção nova, mas a nota
-- continuava em Notas Fiscais com o valor da primeira aprovação, sem aviso, e
-- a guia do ISS saía pela nota errada (R$ 3,00 no lugar de R$ 2,80).
--
-- Só muda registrar_nfs_e_retencoes_da_folha, a função criada na parte 2:
--   - a nota que ficou sem registro e sem documento é corrigida com os dados
--     conferidos na nova aprovação (a mesma regra do lançamento avulso, 285);
--   - a nota que outro documento usa, com dados diferentes, para a aprovação
--     com a explicação.
--
-- A função da 311 (uma NF só) tem o mesmo comportamento antigo e NÃO muda
-- aqui. Nenhum dado é alterado, nenhuma tabela muda.

create or replace function public.registrar_nfs_e_retencoes_da_folha(
  p_folha_id uuid,
  p_nfs jsonb,
  p_outros jsonb default '[]'::jsonb
)
returns uuid[]
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid        uuid := auth.uid();
  v_folha      public.folhas_pagamento%rowtype;
  v_colab      public.colaboradores%rowtype;
  v_regime     text;
  v_avulsas    uuid[];
  v_qtd        int;
  v_total      numeric;
  v_retido     numeric := 0;
  v_outros     jsonb := coalesce(p_outros, '[]'::jsonb);
  v_nf         jsonb;
  v_item       jsonb;
  v_imp        text;
  v_vistos     text[];
  v_chaves     text[] := '{}';
  v_chave      text;
  v_cnpj       text;
  v_fornecedor uuid;
  v_avulsa     record;
  v_resta      numeric;
  v_parte      numeric;
  v_anexo      uuid;
  v_nota       uuid;
  v_notas      uuid[] := '{}';
  v_iss        numeric;
  v_corrige    boolean;
  v_cadastro   record;
begin
  if v_uid is null then raise exception 'Sessão inválida.'; end if;

  select * into v_folha from public.folhas_pagamento where id = p_folha_id for update;
  if not found or v_folha.tenant_id not in (select public.current_tenant_ids()) then
    raise exception 'Linha da folha não encontrada.';
  end if;
  if not (public.is_tenant_admin(v_folha.tenant_id) or public.is_tenant_financeiro(v_folha.tenant_id)) then
    raise exception 'Apenas admin ou financeiro aprova a folha.' using errcode = '42501';
  end if;
  if p_nfs is null or jsonb_typeof(p_nfs) <> 'array' or jsonb_typeof(v_outros) <> 'array' then
    raise exception 'Lista de arquivos inválida.';
  end if;

  select * into v_colab from public.colaboradores where id = v_folha.colaborador_id;
  if v_folha.origem <> 'california' or v_colab.tipo_contratacao not in ('pj', 'mei', 'clt_recibo') then
    raise exception 'A NF e a retenção na fonte valem só para a linha de PJ, MEI e a parte PJ do Híbrido.';
  end if;

  select array_agg(id order by created_at, id), count(*), sum(valor)
    into v_avulsas, v_qtd, v_total
    from public.contas_avulsas
   where folha_id = p_folha_id and status = 'aprovada';
  if coalesce(v_qtd, 0) = 0 or coalesce(v_total, 0) <= 0 then
    raise exception 'A linha ainda não tem título a pagar.';
  end if;
  if exists (select 1 from public.lancamentos_financeiros l where l.conta_avulsa_id = any (v_avulsas)) then
    raise exception 'O título da linha já tem baixa: a retenção da aprovação não muda depois de pago.';
  end if;

  v_regime := case when v_colab.tipo_contratacao = 'mei' then 'mei' else v_colab.regime_tributario end;

  -- Confere tudo antes de gravar.
  for v_nf in select value from jsonb_array_elements(p_nfs) loop
    if nullif(btrim(v_nf->>'numero'), '') is null
       or nullif(v_nf->>'emissao', '') is null
       or coalesce((v_nf->>'valor')::numeric, 0) <= 0
       or nullif(v_nf->>'tomador_estabelecimento_id', '') is null then
      raise exception 'Complete cada NF: número, emissão, valor e CNPJ tomador.';
    end if;
    v_chave := public.chave_do_numero_da_nf(v_nf->>'numero');
    if v_chave is null then
      raise exception 'Número de NF inválido: %.', v_nf->>'numero';
    end if;
    if v_chave = any (v_chaves) then
      raise exception 'A NF % está repetida nesta linha.', btrim(v_nf->>'numero');
    end if;
    v_chaves := v_chaves || v_chave;
    if not exists (select 1 from public.fiscal_estabelecimentos e
                    where e.id = (v_nf->>'tomador_estabelecimento_id')::uuid
                      and e.tenant_id = v_folha.tenant_id and e.ativo) then
      raise exception 'Escolha o CNPJ tomador da NF % entre os CNPJs ativos do cadastro de impostos.', btrim(v_nf->>'numero');
    end if;
    if public.tenant_do_caminho_no_storage(v_nf->>'arquivo_path') is distinct from v_folha.tenant_id then
      raise exception 'Caminho do anexo inválido.';
    end if;

    if jsonb_typeof(coalesce(v_nf->'retencoes', '[]'::jsonb)) <> 'array' then
      raise exception 'Lista de retenções inválida.';
    end if;
    v_vistos := '{}';
    for v_item in select value from jsonb_array_elements(coalesce(v_nf->'retencoes', '[]'::jsonb)) loop
      v_imp := upper(btrim(v_item->>'imposto'));
      if v_imp is null or v_imp not in ('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF') then
        raise exception 'Imposto retido inválido: %.', coalesce(v_item->>'imposto', '(vazio)');
      end if;
      if v_imp = any (v_vistos) then
        raise exception 'O % aparece duas vezes na NF %.', v_imp, btrim(v_nf->>'numero');
      end if;
      v_vistos := v_vistos || v_imp;
      if v_regime is null then
        raise exception 'Regime tributário do colaborador não consultado: consulte o CNPJ antes de reter.';
      end if;
      if v_regime = 'mei' then
        raise exception 'MEI não tem retenção na fonte.';
      end if;
      if v_regime = 'simples' and v_imp <> 'ISS' then
        raise exception 'Colaborador do Simples: só o ISS é retido na fonte.';
      end if;
      if coalesce((v_item->>'aliquota')::numeric, 0) <= 0 or (v_item->>'aliquota')::numeric >= 100
         or coalesce((v_item->>'valor')::numeric, 0) <= 0 then
        raise exception 'Alíquota ou valor inválido de % na NF %.', v_imp, btrim(v_nf->>'numero');
      end if;
      v_retido := v_retido + round((v_item->>'valor')::numeric, 2);
    end loop;
  end loop;
  if v_retido >= v_total then
    raise exception 'A retenção não pode passar do valor da linha.';
  end if;
  for v_item in select value from jsonb_array_elements(v_outros) loop
    if public.tenant_do_caminho_no_storage(v_item->>'arquivo_path') is distinct from v_folha.tenant_id then
      raise exception 'Caminho do anexo inválido.';
    end if;
  end loop;

  -- A retenção do título: a soma das notas, imposto a imposto, como alíquota
  -- sobre o valor da linha (a mesma em todos os títulos dela).
  delete from public.contas_avulsas_retencoes where conta_avulsa_id = any (v_avulsas);
  insert into public.contas_avulsas_retencoes (tenant_id, conta_avulsa_id, imposto, aliquota, criado_por)
  select v_folha.tenant_id, a.id, r.imposto, round(r.valor / v_total * 100, 8), v_uid
    from unnest(v_avulsas) as a(id)
   cross join (
     select upper(btrim(x->>'imposto')) as imposto, sum(round((x->>'valor')::numeric, 2)) as valor
       from jsonb_array_elements(p_nfs) n
      cross join lateral jsonb_array_elements(coalesce(n->'retencoes', '[]'::jsonb)) x
      group by 1
   ) r;

  -- O emitente, pelo CNPJ do colaborador (como na 311).
  if jsonb_array_length(p_nfs) > 0 then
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
  end if;

  for v_nf in select value from jsonb_array_elements(p_nfs) loop
    v_nota := null;
    v_resta := round((v_nf->>'valor')::numeric, 2);
    for v_avulsa in
      select c.id, c.valor, row_number() over (order by c.created_at, c.id) as ordem
        from public.contas_avulsas c where c.id = any (v_avulsas)
       order by c.created_at, c.id
    loop
      -- Linha com mais de uma empresa tem mais de um título: cada um leva a
      -- sua parte da NF, e o último fica com os centavos.
      v_parte := null;
      if v_qtd > 1 then
        v_parte := case when v_avulsa.ordem = v_qtd then v_resta
                        else round((v_nf->>'valor')::numeric * v_avulsa.valor / v_total, 2) end;
        v_resta := v_resta - v_parte;
      end if;
      insert into public.contas_avulsas_anexos
        (tenant_id, conta_avulsa_id, arquivo_path, arquivo_nome_original, arquivo_tamanho_bytes, arquivo_mimetype,
         created_by, documento_tipo, documento_numero, nf_data_emissao, nf_valor, nf_tomador_estabelecimento_id,
         nf_valor_na_conta, nf_retencoes)
      values
        (v_folha.tenant_id, v_avulsa.id, v_nf->>'arquivo_path', coalesce(nullif(v_nf->>'arquivo_nome', ''), 'nf.pdf'),
         (v_nf->>'arquivo_tamanho')::bigint, coalesce(nullif(v_nf->>'arquivo_mimetype', ''), 'application/pdf'),
         v_uid, 'nota_fiscal', btrim(v_nf->>'numero'), (v_nf->>'emissao')::date, round((v_nf->>'valor')::numeric, 2),
         (v_nf->>'tomador_estabelecimento_id')::uuid, v_parte, coalesce(v_nf->'retencoes', '[]'::jsonb))
      returning id into v_anexo;
      -- A nota que já está no cadastro: a que ninguém registrou e nenhum
      -- documento usa (a linha foi devolvida e aprovada de novo) é corrigida
      -- com o que o financeiro conferiu agora.
      select nf.registrada_em is null
             and not exists (select 1 from public.pedidos_compra_anexos x
                               join public.pedidos_compra p on p.id = x.pedido_compra_id
                              where x.nota_fiscal_id = nf.id and p.status <> 'cancelada')
             and not exists (select 1 from public.desembolsos_anexos x
                               join public.desembolsos d on d.id = x.desembolso_id
                              where x.nota_fiscal_id = nf.id and d.status <> 'cancelada')
             and not exists (select 1 from public.pp_verba_prestacoes_anexos x
                               join public.pp_verba_prestacoes p on p.id = x.prestacao_id
                              where x.nota_fiscal_id = nf.id and p.status in ('em_avaliacao', 'aprovada'))
             and not exists (select 1 from public.contas_avulsas_anexos x where x.nota_fiscal_id = nf.id)
        into v_corrige
        from public.notas_fiscais_fornecedor nf
       where nf.tenant_id = v_folha.tenant_id and nf.fornecedor_id = v_fornecedor
         and nf.numero_chave = public.chave_do_numero_da_nf(v_nf->>'numero');
      v_nota := public._nota_fiscal_do_anexo(
        v_folha.tenant_id, v_fornecedor, v_anexo, v_nf->>'numero', (v_nf->>'emissao')::date,
        (v_nf->>'valor')::numeric, (v_nf->>'tomador_estabelecimento_id')::uuid, v_uid, coalesce(v_corrige, false));
      -- A que outro documento usa não muda por aqui: dados diferentes param a
      -- aprovação, em vez de valer o cadastro em silêncio.
      select nf.valor, nf.data_emissao, nf.tomador_estabelecimento_id into v_cadastro
        from public.notas_fiscais_fornecedor nf where nf.id = v_nota;
      if v_cadastro.valor <> round((v_nf->>'valor')::numeric, 2)
         or v_cadastro.data_emissao <> (v_nf->>'emissao')::date
         or v_cadastro.tomador_estabelecimento_id <> (v_nf->>'tomador_estabelecimento_id')::uuid then
        raise exception 'A NF % deste colaborador já está em Notas Fiscais com outros dados (%, emitida em %). Confira o número, o valor, a emissão e o CNPJ tomador.',
          btrim(v_nf->>'numero'), public._reais(v_cadastro.valor), to_char(v_cadastro.data_emissao, 'DD/MM/YYYY');
      end if;
      update public.contas_avulsas_anexos a
         set nota_fiscal_id = v_nota,
             documento_numero = nf.numero,
             nf_data_emissao = nf.data_emissao,
             nf_valor = nf.valor,
             nf_tomador_estabelecimento_id = nf.tomador_estabelecimento_id
        from public.notas_fiscais_fornecedor nf
       where a.id = v_anexo and nf.id = v_nota;
    end loop;

    select round((x->>'aliquota')::numeric, 4) into v_iss
      from jsonb_array_elements(coalesce(v_nf->'retencoes', '[]'::jsonb)) x
     where upper(btrim(x->>'imposto')) = 'ISS';
    update public.notas_fiscais_fornecedor nf
       set registrada_em = now(), registrada_por = v_uid, registrada_na_avulsa_id = v_avulsas[1],
           iss_retido_aliquota = v_iss
     where nf.id = v_nota and nf.registrada_em is null;
    perform public._conferir_partes_da_nota(v_nota);
    v_notas := v_notas || v_nota;
  end loop;

  -- O que não é NF fica no título, como anexo.
  insert into public.contas_avulsas_anexos
    (tenant_id, conta_avulsa_id, arquivo_path, arquivo_nome_original, arquivo_tamanho_bytes, arquivo_mimetype,
     created_by, documento_tipo)
  select v_folha.tenant_id, a.id, x->>'arquivo_path', coalesce(nullif(x->>'arquivo_nome', ''), 'arquivo.pdf'),
         (x->>'arquivo_tamanho')::bigint, coalesce(nullif(x->>'arquivo_mimetype', ''), 'application/pdf'),
         v_uid, coalesce(nullif(x->>'documento_tipo', ''), 'outro')::public.documento_tipo
    from unnest(v_avulsas) as a(id)
   cross join jsonb_array_elements(v_outros) x
   where x->>'documento_tipo' is distinct from 'nota_fiscal';

  return v_notas;
end;
$function$;

revoke all on function public.registrar_nfs_e_retencoes_da_folha(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.registrar_nfs_e_retencoes_da_folha(uuid, jsonb, jsonb) to authenticated;
