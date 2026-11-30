-- ============================================================================
-- Decisão 286 (29/11/2026): o ajuste sem NF, não destrinchado.
--
-- Enquanto o sistema não está em dia com a operação, há lançamentos que não
-- batem com o banco nem com a planilha, e às vezes o acerto é uma retenção
-- sem NF que a sustente. O Tiago (29/11): "incluir apenas a opção que não está
-- destrinchada, para que possamos registrar uma modificação de um valor mas
-- não corremos o risco de inventar algo. Ela não entraria no cálculo do
-- fiscal, porque isso não foi definido e nem deveria."
--
-- - `NAO_DESTRINCHADO` entra como imposto em `contas_avulsas_retencoes` (o
--   lançamento avulso: o total como alíquota sobre o valor da conta, com o
--   `motivo`) e em `baixas_retencoes` (a baixa: o valor, sem alíquota; sem
--   alíquota ele fica fora do "Repetir" de `vw_retencao_mais_recente`).
-- - Só sem NF, só ele (um valor), com motivo de 10 caracteres ou mais. Com NF,
--   a retenção continua destrinchada nos cinco impostos.
-- - O fiscal (Apuração, guias) lê só os cinco impostos: o ajuste não gera
--   guia. As views e funções do banco que leem `baixas_retencoes` só somam os
--   valores (o bruto baixado), e o ajuste entra nelas como deve.
--
-- Aditiva: as duas restrições de imposto ficam mais largas (nenhuma linha
-- muda), uma coluna nova (`motivo`) e duas restrições novas que as linhas de
-- hoje já cumprem. A função `salvar_documentos_da_conta_avulsa` (decisão
-- 285) muda só no trecho das retenções.
-- ============================================================================

alter table public.contas_avulsas_retencoes add column if not exists motivo text;
comment on column public.contas_avulsas_retencoes.motivo is
  'Decisão 286: o motivo do ajuste sem NF (imposto NAO_DESTRINCHADO). Nulo nas retenções destrinchadas.';

alter table public.contas_avulsas_retencoes drop constraint if exists chk_avulsa_retencao_imposto;
alter table public.contas_avulsas_retencoes
  add constraint chk_avulsa_retencao_imposto check (imposto in ('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF', 'NAO_DESTRINCHADO'));
alter table public.contas_avulsas_retencoes drop constraint if exists chk_avulsa_retencao_motivo;
alter table public.contas_avulsas_retencoes
  add constraint chk_avulsa_retencao_motivo check (imposto <> 'NAO_DESTRINCHADO' or length(btrim(coalesce(motivo, ''))) >= 10);

alter table public.baixas_retencoes drop constraint if exists chk_baixa_retencao_imposto;
alter table public.baixas_retencoes
  add constraint chk_baixa_retencao_imposto check (imposto in ('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF', 'NAO_DESTRINCHADO'));
alter table public.baixas_retencoes drop constraint if exists chk_baixa_retencao_nao_destrinchada;
alter table public.baixas_retencoes
  add constraint chk_baixa_retencao_nao_destrinchada check (imposto <> 'NAO_DESTRINCHADO' or aliquota is null);
comment on constraint chk_baixa_retencao_nao_destrinchada on public.baixas_retencoes is
  'Decisão 286: o ajuste sem NF (NAO_DESTRINCHADO) grava só o valor; sem alíquota, não entra no Repetir nem no fiscal.';

create or replace function public.salvar_documentos_da_conta_avulsa(
  p_conta_avulsa_id uuid,
  p_anexos jsonb,
  p_retencoes jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_c        public.contas_avulsas%rowtype;
  v_anexos   jsonb := coalesce(p_anexos, '[]'::jsonb);
  v_anexo    jsonb;
  v_anexo_id uuid;
  v_manter   uuid[] := '{}';
  v_nota     uuid;
  v_notas    uuid[] := '{}';
  v_corrige  boolean;
  v_tem_nf   boolean;
  v_soma     numeric;
  v_item     jsonb;
  v_imp      text;
  v_aliq     numeric;
  v_iss      numeric;
  v_motivo   text;
  n          record;
begin
  if v_uid is null then raise exception 'Sessão inválida.'; end if;

  select * into v_c from public.contas_avulsas where id = p_conta_avulsa_id for update;
  if not found or v_c.tenant_id not in (select public.current_tenant_ids()) then
    raise exception 'Conta avulsa não encontrada.';
  end if;
  if not (public.is_tenant_admin(v_c.tenant_id) or public.is_tenant_financeiro(v_c.tenant_id)) then
    raise exception 'Apenas admin ou financeiro salva os documentos da conta avulsa.' using errcode = '42501';
  end if;
  if jsonb_typeof(v_anexos) <> 'array' then raise exception 'Lista de anexos inválida.'; end if;

  -- O que o formulário já confere, de novo aqui.
  if exists (select 1 from jsonb_array_elements(v_anexos) x where nullif(x->>'documento_tipo', '') is null) then
    raise exception 'Escolha o tipo de cada arquivo.';
  end if;
  if exists (select 1 from jsonb_array_elements(v_anexos) x
              where x->>'documento_tipo' = 'nota_fiscal'
                and (nullif(btrim(x->>'documento_numero'), '') is null
                     or nullif(x->>'nf_data_emissao', '') is null
                     or coalesce((x->>'nf_valor')::numeric, 0) <= 0
                     or nullif(x->>'nf_tomador_estabelecimento_id', '') is null)) then
    raise exception 'Complete cada NF: número, emissão, valor e CNPJ tomador.';
  end if;
  v_tem_nf := exists (select 1 from jsonb_array_elements(v_anexos) x where x->>'documento_tipo' = 'nota_fiscal');
  if v_tem_nf and v_c.fornecedor_id is null then
    raise exception 'Com NF, escolha o fornecedor: a nota entra no cadastro pelo fornecedor e pelo número.';
  end if;
  if exists (select 1 from jsonb_array_elements(v_anexos) x
              where x->>'documento_tipo' = 'nota_fiscal'
                and not exists (select 1 from public.fiscal_estabelecimentos e
                                 where e.id = nullif(x->>'nf_tomador_estabelecimento_id', '')::uuid
                                   and e.tenant_id = v_c.tenant_id and e.ativo)) then
    raise exception 'Escolha o CNPJ tomador de cada NF entre os CNPJs ativos do cadastro de impostos.';
  end if;

  -- Os anexos: mantém pelo id, grava os novos, tira os que saíram.
  for v_anexo in select value from jsonb_array_elements(v_anexos) loop
    v_anexo_id := nullif(v_anexo->>'id', '')::uuid;
    if v_anexo_id is not null then
      update public.contas_avulsas_anexos a
         set documento_tipo = (v_anexo->>'documento_tipo')::documento_tipo,
             documento_numero = nullif(btrim(v_anexo->>'documento_numero'), ''),
             nf_data_emissao = nullif(v_anexo->>'nf_data_emissao', '')::date,
             nf_valor = round(nullif(v_anexo->>'nf_valor', '')::numeric, 2),
             nf_tomador_estabelecimento_id = nullif(v_anexo->>'nf_tomador_estabelecimento_id', '')::uuid,
             nf_valor_na_conta = round(nullif(v_anexo->>'nf_valor_na_conta', '')::numeric, 2),
             nota_fiscal_id = null
       where a.id = v_anexo_id and a.conta_avulsa_id = v_c.id;
      if not found then raise exception 'Anexo não encontrado nesta conta.'; end if;
    else
      if public.tenant_do_caminho_no_storage(v_anexo->>'path') is distinct from v_c.tenant_id then
        raise exception 'Caminho do anexo inválido.';
      end if;
      insert into public.contas_avulsas_anexos
        (tenant_id, conta_avulsa_id, arquivo_path, arquivo_nome_original, arquivo_tamanho_bytes, arquivo_mimetype,
         created_by, documento_tipo, documento_numero, nf_data_emissao, nf_valor, nf_tomador_estabelecimento_id, nf_valor_na_conta)
      values
        (v_c.tenant_id, v_c.id, v_anexo->>'path', v_anexo->>'nome', (v_anexo->>'tamanho')::bigint, v_anexo->>'mimetype',
         v_uid, (v_anexo->>'documento_tipo')::documento_tipo, nullif(btrim(v_anexo->>'documento_numero'), ''),
         nullif(v_anexo->>'nf_data_emissao', '')::date, round(nullif(v_anexo->>'nf_valor', '')::numeric, 2),
         nullif(v_anexo->>'nf_tomador_estabelecimento_id', '')::uuid, round(nullif(v_anexo->>'nf_valor_na_conta', '')::numeric, 2))
      returning id into v_anexo_id;
    end if;
    v_manter := v_manter || v_anexo_id;
  end loop;
  delete from public.contas_avulsas_anexos a where a.conta_avulsa_id = v_c.id and not (a.id = any (v_manter));

  -- Cada NF no cadastro único, reconhecida pelo fornecedor + número.
  for n in
    select a.id, a.documento_numero, a.nf_data_emissao, a.nf_valor, a.nf_tomador_estabelecimento_id
      from public.contas_avulsas_anexos a
     where a.conta_avulsa_id = v_c.id and a.documento_tipo = 'nota_fiscal'
  loop
    select nf.id into v_nota
      from public.notas_fiscais_fornecedor nf
     where nf.tenant_id = v_c.tenant_id and nf.fornecedor_id = v_c.fornecedor_id
       and nf.numero_chave = public.chave_do_numero_da_nf(n.documento_numero);
    -- Corrige a nota que só esta conta usa e que ela mesma registrou (ou que
    -- ninguém registrou); a de outro documento vale como está no cadastro.
    v_corrige := v_nota is not null
      and (select nf.registrada_em is null or nf.registrada_na_avulsa_id = v_c.id
             from public.notas_fiscais_fornecedor nf where nf.id = v_nota)
      and not exists (select 1 from public.pedidos_compra_anexos pa
                        join public.pedidos_compra pc on pc.id = pa.pedido_compra_id
                       where pa.nota_fiscal_id = v_nota and pc.status <> 'cancelada')
      and not exists (select 1 from public.desembolsos_anexos da
                        join public.desembolsos dd on dd.id = da.desembolso_id
                       where da.nota_fiscal_id = v_nota and dd.status <> 'cancelada')
      and not exists (select 1 from public.pp_verba_prestacoes_anexos va
                        join public.pp_verba_prestacoes vp on vp.id = va.prestacao_id
                       where va.nota_fiscal_id = v_nota and vp.status in ('em_avaliacao', 'aprovada'))
      and not exists (select 1 from public.contas_avulsas_anexos ca
                       where ca.nota_fiscal_id = v_nota and ca.conta_avulsa_id <> v_c.id);
    v_nota := public._nota_fiscal_do_anexo(v_c.tenant_id, v_c.fornecedor_id, n.id, n.documento_numero, n.nf_data_emissao,
                                           n.nf_valor, n.nf_tomador_estabelecimento_id, v_uid, coalesce(v_corrige, false));
    if v_nota = any (v_notas) then
      raise exception 'A NF % foi anexada duas vezes nesta conta.', n.documento_numero;
    end if;
    v_notas := v_notas || v_nota;
    update public.contas_avulsas_anexos a
       set nota_fiscal_id = v_nota,
           documento_numero = nf.numero,
           nf_data_emissao = nf.data_emissao,
           nf_valor = nf.valor,
           nf_tomador_estabelecimento_id = nf.tomador_estabelecimento_id
      from public.notas_fiscais_fornecedor nf
     where a.id = n.id and nf.id = v_nota;
  end loop;

  -- As NFs desta conta não passam do valor dela.
  select coalesce(sum(coalesce(a.nf_valor_na_conta, a.nf_valor)), 0) into v_soma
    from public.contas_avulsas_anexos a
   where a.conta_avulsa_id = v_c.id and a.documento_tipo = 'nota_fiscal';
  if v_soma > v_c.valor + 0.005 then
    raise exception 'As NFs somam % nesta conta, mais que o valor dela (%).', public._reais(v_soma), public._reais(v_c.valor);
  end if;

  -- As retenções (NULL = ficam como estão). Com NF, destrinchadas imposto a
  -- imposto. Sem NF, só o ajuste não destrinchado (decisão 286): o total
  -- retido, como alíquota sobre o valor da conta, com o motivo; fora do fiscal.
  if p_retencoes is not null then
    if jsonb_typeof(p_retencoes) <> 'array' then raise exception 'Lista de retenções inválida.'; end if;
    if jsonb_array_length(p_retencoes) > 0 and v_c.forma_pagamento = 'cartao_credito' then
      raise exception 'No cartão, sem retenção na fonte.';
    end if;
    delete from public.contas_avulsas_retencoes where conta_avulsa_id = v_c.id;
    for v_item in select value from jsonb_array_elements(p_retencoes) loop
      v_imp := upper(btrim(v_item->>'imposto'));
      v_aliq := (v_item->>'aliquota')::numeric;
      v_motivo := null;
      if v_imp = 'NAO_DESTRINCHADO' then
        if v_tem_nf then
          raise exception 'Com NF, a retenção se destrincha imposto a imposto.';
        end if;
        if jsonb_array_length(p_retencoes) > 1 then
          raise exception 'O ajuste sem NF é um valor só, sem destrinchar.';
        end if;
        v_motivo := nullif(btrim(v_item->>'motivo'), '');
        if v_motivo is null or length(v_motivo) < 10 then
          raise exception 'Registre o motivo do ajuste sem NF (pelo menos 10 caracteres).';
        end if;
      elsif v_imp in ('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF') then
        if not v_tem_nf then
          raise exception 'A retenção destrinchada precisa da NF anexada. Sem NF, use o ajuste sem destrinchar.';
        end if;
      else
        raise exception 'Imposto retido inválido: %', v_imp;
      end if;
      if v_aliq is null or v_aliq <= 0 or v_aliq >= 100 then
        raise exception 'Alíquota inválida para %.', v_imp;
      end if;
      insert into public.contas_avulsas_retencoes (tenant_id, conta_avulsa_id, imposto, aliquota, motivo, criado_por)
      values (v_c.tenant_id, v_c.id, v_imp, v_aliq, left(v_motivo, 500), v_uid);
    end loop;
  end if;
  -- Sem NF, a retenção destrinchada sai (fica só o ajuste); com NF, sai o ajuste.
  if not v_tem_nf then
    delete from public.contas_avulsas_retencoes where conta_avulsa_id = v_c.id and imposto <> 'NAO_DESTRINCHADO';
  else
    delete from public.contas_avulsas_retencoes where conta_avulsa_id = v_c.id and imposto = 'NAO_DESTRINCHADO';
  end if;
  select aliquota into v_iss from public.contas_avulsas_retencoes where conta_avulsa_id = v_c.id and imposto = 'ISS';

  -- O avulso nasce aprovado: a nota que ninguém registrou fica registrada
  -- por ele, com o ISS retido dele. A que ele já registrou acompanha o ISS.
  update public.notas_fiscais_fornecedor nf
     set registrada_em = now(), registrada_por = v_uid, registrada_na_avulsa_id = v_c.id, iss_retido_aliquota = v_iss
   where nf.id = any (v_notas) and nf.registrada_em is null;
  update public.notas_fiscais_fornecedor nf
     set iss_retido_aliquota = v_iss
   where nf.id = any (v_notas) and nf.registrada_na_avulsa_id = v_c.id;

  -- As notas que esta conta registrou e não usa mais.
  perform public._soltar_notas_da_conta_avulsa(v_c.id, v_notas);

  foreach v_nota in array v_notas loop
    perform public._conferir_partes_da_nota(v_nota);
  end loop;
end;
$$;

comment on function public.salvar_documentos_da_conta_avulsa(uuid, jsonb, jsonb) is
  'Decisão 285: grava os documentos, as NFs e as retenções do lançamento avulso. Decisão 286: sem NF, só o ajuste não destrinchado (com motivo).';
