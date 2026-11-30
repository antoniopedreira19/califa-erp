-- Decisão 278 (23/11/2026): o lançamento avulso no jeito dos outros
-- lançamentos de título. Protótipo aprovado pelo Tiago em 23/11.
--
-- O que esta migration materializa:
--
-- 1. Os documentos do avulso ganham os dados da NF, como os anexos do pedido
--    de desembolso (decisão 264): emissão, valor, CNPJ tomador, a parte da
--    nota nesta conta e a ligação com a nota do cadastro único.
-- 2. A NF do avulso entra no cadastro único de notas pelo próprio título
--    (decisão 271, ponto 2): `notas_fiscais_fornecedor.registrada_na_avulsa_id`.
--    O avulso nasce aprovado (quem cria é o financeiro), então a nota já entra
--    registrada — como a da PP na aprovação.
-- 3. As retenções na fonte decididas no lançamento (decisão 271, ponto 5, "agora,
--    como na PP"): `contas_avulsas_retencoes`, como `pedidos_compra_retencoes`.
--    A baixa abre com elas e grava o que de fato reteve em `baixas_retencoes`,
--    como sempre. O ISS retido vai na nota, como na PP.
-- 4. O saldo e o uso da nota passam a contar o avulso: `_conferir_partes_da_nota`
--    e `notas_fiscais_do_fornecedor` ganham o ramo do avulso; a reversão da
--    aprovação de PP/desembolso (`_desfazer_registro_das_notas`) passa o
--    registro para o avulso que usa a nota; e a exclusão do avulso solta o
--    registro das notas que ele registrou.
--
-- Fica de fora, de propósito:
-- - Crédito de PIS/COFINS: o avulso NÃO gera (Tiago, 23/11/2026; regra de
--   02/10: o crédito vem só de custo de job). Nada muda na nota por isso: a
--   Apuração simplesmente não credita a nota que só o avulso usa.
-- - O recebimento avulso (natureza entrada): segue como está.
-- - A correção pelo "Editar registro" das Notas Fiscais (ponto 6) não reescreve
--   os campos copiados no anexo do avulso; a tela do avulso lê a nota pela
--   ligação (`nota_fiscal_id`), então mostra sempre o registro atual.

-- ---------------------------------------------------------------------------
-- 1. Os dados da NF no anexo do avulso
-- ---------------------------------------------------------------------------
alter table public.contas_avulsas_anexos
  add column if not exists nf_data_emissao date,
  add column if not exists nf_valor numeric(14,2),
  add column if not exists nf_tomador_estabelecimento_id uuid references public.fiscal_estabelecimentos(id),
  add column if not exists nf_valor_na_conta numeric(14,2),
  add column if not exists nota_fiscal_id uuid references public.notas_fiscais_fornecedor(id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contas_avulsas_anexos_valores_positivos') then
    alter table public.contas_avulsas_anexos
      add constraint contas_avulsas_anexos_valores_positivos
      check ((nf_valor is null or nf_valor > 0) and (nf_valor_na_conta is null or nf_valor_na_conta > 0));
  end if;
end $$;

create index if not exists idx_contas_avulsas_anexos_nota
  on public.contas_avulsas_anexos (nota_fiscal_id) where nota_fiscal_id is not null;

comment on column public.contas_avulsas_anexos.nota_fiscal_id is
  'Decisão 278: a nota do cadastro único que este anexo do tipo NF é. Gravada só por salvar_documentos_da_conta_avulsa.';
comment on column public.contas_avulsas_anexos.nf_valor_na_conta is
  'Decisão 278: a parte da NF nesta conta, quando a nota também cobre outro documento. Nula = a nota inteira.';

-- ---------------------------------------------------------------------------
-- 2. A nota guarda o avulso que a registrou
-- ---------------------------------------------------------------------------
alter table public.notas_fiscais_fornecedor
  add column if not exists registrada_na_avulsa_id uuid references public.contas_avulsas(id) on delete set null;

create index if not exists idx_nff_registrada_na_avulsa
  on public.notas_fiscais_fornecedor (registrada_na_avulsa_id) where registrada_na_avulsa_id is not null;

comment on column public.notas_fiscais_fornecedor.registrada_na_avulsa_id is
  'Decisão 278: o lançamento avulso que registrou a nota (o avulso nasce aprovado).';

-- ---------------------------------------------------------------------------
-- 3. As retenções previstas do avulso
-- ---------------------------------------------------------------------------
create table if not exists public.contas_avulsas_retencoes (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants(id) on delete restrict,
  conta_avulsa_id uuid not null references public.contas_avulsas(id) on delete cascade,
  imposto         text not null,
  aliquota        numeric(7,4) not null,
  criado_por      uuid not null references public.profiles(id),
  created_at      timestamptz not null default now(),
  constraint chk_avulsa_retencao_imposto check (imposto in ('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF')),
  constraint chk_avulsa_retencao_aliquota check (aliquota > 0 and aliquota < 100),
  constraint uq_avulsa_retencao unique (conta_avulsa_id, imposto)
);

comment on table public.contas_avulsas_retencoes is
  'Decisão 278: as retenções na fonte decididas no lançamento avulso (como pedidos_compra_retencoes na aprovação da PP). A baixa abre com elas. Só se grava por salvar_documentos_da_conta_avulsa.';

alter table public.contas_avulsas_retencoes enable row level security;

drop policy if exists contas_avulsas_retencoes_select on public.contas_avulsas_retencoes;
create policy contas_avulsas_retencoes_select on public.contas_avulsas_retencoes
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids()));

revoke all on public.contas_avulsas_retencoes from anon;
grant select on public.contas_avulsas_retencoes to authenticated;

-- ---------------------------------------------------------------------------
-- 4a. O registro das notas que um avulso deixou de usar
-- ---------------------------------------------------------------------------
-- A nota registrada por este avulso e que ele não usa mais passa para outro
-- documento que a usa (PP aprovada ou paga, desembolso aprovado ou pago,
-- outro avulso); sem nenhum, volta a "não registrada", como na reversão da
-- aprovação (`_desfazer_registro_das_notas`).
create or replace function public._soltar_notas_da_conta_avulsa(p_conta uuid, p_manter uuid[])
returns void
language plpgsql
set search_path = public
as $$
declare
  r     record;
  v_pp  uuid;
  v_des uuid;
  v_av  uuid;
begin
  for r in
    select id from public.notas_fiscais_fornecedor
     where registrada_na_avulsa_id = p_conta
       and not (id = any (coalesce(p_manter, '{}')))
     for update
  loop
    select p.id into v_pp
      from public.pedidos_compra_anexos a
      join public.pedidos_compra p on p.id = a.pedido_compra_id
     where a.nota_fiscal_id = r.id and p.status in ('aprovada', 'pago')
     order by p.aprovada_em nulls last
     limit 1;
    if v_pp is not null then
      update public.notas_fiscais_fornecedor
         set registrada_na_pp_id = v_pp, registrada_no_desembolso_id = null, registrada_na_avulsa_id = null
       where id = r.id;
      continue;
    end if;

    select d.id into v_des
      from public.desembolsos_anexos a
      join public.desembolsos d on d.id = a.desembolso_id
     where a.nota_fiscal_id = r.id and d.status in ('aprovada', 'pago')
     order by d.aprovada_em nulls last
     limit 1;
    if v_des is not null then
      update public.notas_fiscais_fornecedor
         set registrada_no_desembolso_id = v_des, registrada_na_pp_id = null, registrada_na_avulsa_id = null
       where id = r.id;
      continue;
    end if;

    select c.id into v_av
      from public.contas_avulsas_anexos a
      join public.contas_avulsas c on c.id = a.conta_avulsa_id
     where a.nota_fiscal_id = r.id and c.id <> p_conta
     order by c.created_at
     limit 1;
    if v_av is not null then
      update public.notas_fiscais_fornecedor
         set registrada_na_avulsa_id = v_av, registrada_na_pp_id = null, registrada_no_desembolso_id = null
       where id = r.id;
      continue;
    end if;

    update public.notas_fiscais_fornecedor
       set registrada_em = null, registrada_por = null,
           registrada_na_pp_id = null, registrada_no_desembolso_id = null, registrada_na_avulsa_id = null,
           iss_retido_aliquota = null
     where id = r.id;
  end loop;
end;
$$;

-- A exclusão do avulso solta o registro das notas que ele registrou (antes de
-- o anexo sumir em cascata, para o ramo "outro avulso" não achar o próprio).
-- SECURITY DEFINER: quem exclui o avulso (financeiro) só lê o cadastro de
-- notas; a escrita nele é sempre por função.
create or replace function public._avulsa_solta_notas_ao_excluir()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._soltar_notas_da_conta_avulsa(old.id, '{}');
  return old;
end;
$$;

drop trigger if exists trg_avulsa_solta_notas_ao_excluir on public.contas_avulsas;
create trigger trg_avulsa_solta_notas_ao_excluir
  before delete on public.contas_avulsas
  for each row execute function public._avulsa_solta_notas_ao_excluir();

-- ---------------------------------------------------------------------------
-- 4b. Salvar os documentos do avulso (criar e editar)
-- ---------------------------------------------------------------------------
-- `p_anexos`: a lista inteira, como o formulário a tem (o que não vier sai).
-- Cada item: id (do anexo já gravado) ou path/nome/tamanho/mimetype (novo),
-- documento_tipo, documento_numero e, na NF, nf_data_emissao, nf_valor,
-- nf_tomador_estabelecimento_id e nf_valor_na_conta.
-- `p_retencoes`: [{imposto, aliquota}]; NULL = não mexe nas que existem.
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

  -- As retenções (NULL = ficam como estão). Sem NF, não há base: saem.
  if p_retencoes is not null then
    if jsonb_typeof(p_retencoes) <> 'array' then raise exception 'Lista de retenções inválida.'; end if;
    if jsonb_array_length(p_retencoes) > 0 and not v_tem_nf then
      raise exception 'A retenção na fonte precisa da NF anexada.';
    end if;
    if jsonb_array_length(p_retencoes) > 0 and v_c.forma_pagamento = 'cartao_credito' then
      raise exception 'No cartão, sem retenção na fonte.';
    end if;
    delete from public.contas_avulsas_retencoes where conta_avulsa_id = v_c.id;
    for v_item in select value from jsonb_array_elements(p_retencoes) loop
      v_imp := upper(btrim(v_item->>'imposto'));
      v_aliq := (v_item->>'aliquota')::numeric;
      if v_imp not in ('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF') then
        raise exception 'Imposto retido inválido: %', v_imp;
      end if;
      if v_aliq is null or v_aliq <= 0 or v_aliq >= 100 then
        raise exception 'Alíquota inválida para %.', v_imp;
      end if;
      insert into public.contas_avulsas_retencoes (tenant_id, conta_avulsa_id, imposto, aliquota, criado_por)
      values (v_c.tenant_id, v_c.id, v_imp, v_aliq, v_uid);
    end loop;
  end if;
  if not v_tem_nf then
    delete from public.contas_avulsas_retencoes where conta_avulsa_id = v_c.id;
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

revoke all on function public.salvar_documentos_da_conta_avulsa(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.salvar_documentos_da_conta_avulsa(uuid, jsonb, jsonb) to authenticated;
revoke all on function public._soltar_notas_da_conta_avulsa(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public._avulsa_solta_notas_ao_excluir() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4c. O saldo da nota conta o avulso
-- ---------------------------------------------------------------------------
create or replace function public._conferir_partes_da_nota(p_nota uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_valor  numeric;
  v_numero text;
  v_soma   numeric;
  v_lista  text;
  r        record;
begin
  select valor, numero into v_valor, v_numero from public.notas_fiscais_fornecedor where id = p_nota;

  select coalesce(sum(x.parte), 0), string_agg(x.codigo || ' com ' || public._reais(x.parte), ', ' order by x.codigo)
    into v_soma, v_lista
    from (
      select p.codigo, a.nf_valor_na_pp as parte
        from public.pedidos_compra_anexos a
        join public.pedidos_compra p on p.id = a.pedido_compra_id
       where a.nota_fiscal_id = p_nota and p.status <> 'cancelada'
      union all
      select d.codigo, coalesce(a.nf_valor_no_pedido, a.nf_valor)
        from public.desembolsos_anexos a
        join public.desembolsos d on d.id = a.desembolso_id
       where a.nota_fiscal_id = p_nota and d.status <> 'cancelada'
      union all
      select pc.codigo || ' · prestação', a.valor
        from public.pp_verba_prestacoes_anexos a
        join public.pp_verba_prestacoes pr on pr.id = a.prestacao_id
        join public.pedidos_compra pc on pc.id = pr.pedido_compra_id
       where a.nota_fiscal_id = p_nota and pr.status in ('em_avaliacao', 'aprovada')
      union all
      -- Decisão 278: o lançamento avulso.
      select coalesce(c.codigo, 'avulso'), coalesce(a.nf_valor_na_conta, a.nf_valor)
        from public.contas_avulsas_anexos a
        join public.contas_avulsas c on c.id = a.conta_avulsa_id
       where a.nota_fiscal_id = p_nota
    ) x;
  if v_soma > v_valor + 0.005 then
    raise exception 'A NF % vale % e os documentos ligados a ela somam % (%). Corrija o valor da NF no documento que estiver errado.',
      v_numero, public._reais(v_valor), public._reais(v_soma), v_lista;
  end if;

  for r in
    select p.codigo, p.valor, sum(a.nf_valor_na_pp) as soma, count(*) as notas
      from public.pedidos_compra p
      join public.pedidos_compra_anexos a
        on a.pedido_compra_id = p.id and a.nota_fiscal_id is not null and a.nf_valor_na_pp is not null
     where p.status <> 'cancelada'
       and p.id in (select x.pedido_compra_id from public.pedidos_compra_anexos x where x.nota_fiscal_id = p_nota)
     group by p.codigo, p.valor
  loop
    if r.soma > r.valor + 0.005 then
      if r.notas = 1 then
        raise exception 'O valor da NF % na % (%) passa do valor da PP (%). Numa PP, a parte da nota vai até o valor da PP.',
          v_numero, r.codigo, public._reais(r.soma), public._reais(r.valor);
      end if;
      raise exception 'As NFs da % somam % nela, mais que o valor da PP (%).',
        r.codigo, public._reais(r.soma), public._reais(r.valor);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4d. O uso da nota (a busca do formulário) conta o avulso
-- ---------------------------------------------------------------------------
create or replace function public.notas_fiscais_do_fornecedor(p_fornecedor_id uuid, p_numeros text[], p_excluir_pp_id uuid default null)
returns table(numero_chave text, nota_id uuid, numero text, data_emissao date, valor numeric, tomador_estabelecimento_id uuid, registrada boolean, pps jsonb)
language sql
stable security definer
set search_path = public
as $$
  select n.numero_chave, n.id, n.numero, n.data_emissao, n.valor, n.tomador_estabelecimento_id,
         n.registrada_em is not null,
         coalesce((
           select jsonb_agg(jsonb_build_object('id', u.id, 'codigo', u.codigo, 'valor_na_pp', u.parte, 'status', u.status, 'tipo', u.tipo)
                            order by u.codigo)
             from (
               select p.id, p.codigo, a.nf_valor_na_pp as parte, p.status::text as status, 'pp'::text as tipo
                 from public.pedidos_compra_anexos a
                 join public.pedidos_compra p on p.id = a.pedido_compra_id
                where a.nota_fiscal_id = n.id
                  and p.status <> 'cancelada'
                  and (p_excluir_pp_id is null or p.id <> p_excluir_pp_id)
               union all
               select d.id, d.codigo, coalesce(a.nf_valor_no_pedido, a.nf_valor), d.status::text, 'desembolso'::text
                 from public.desembolsos_anexos a
                 join public.desembolsos d on d.id = a.desembolso_id
                where a.nota_fiscal_id = n.id
                  and d.status <> 'cancelada'
                  and (p_excluir_pp_id is null or d.id <> p_excluir_pp_id)
               union all
               select pr.id, pc.codigo || ' · prestação', a.valor, pr.status::text, 'prestacao'::text
                 from public.pp_verba_prestacoes_anexos a
                 join public.pp_verba_prestacoes pr on pr.id = a.prestacao_id
                 join public.pedidos_compra pc on pc.id = pr.pedido_compra_id
                where a.nota_fiscal_id = n.id
                  and pr.status in ('em_avaliacao', 'aprovada')
                  and (p_excluir_pp_id is null or pc.id <> p_excluir_pp_id)
               union all
               -- Decisão 278: o lançamento avulso (o excluído é a própria conta, na edição).
               select c.id, coalesce(c.codigo, 'avulso'), coalesce(a.nf_valor_na_conta, a.nf_valor), c.status::text, 'avulsa'::text
                 from public.contas_avulsas_anexos a
                 join public.contas_avulsas c on c.id = a.conta_avulsa_id
                where a.nota_fiscal_id = n.id
                  and (p_excluir_pp_id is null or c.id <> p_excluir_pp_id)
             ) u
         ), '[]'::jsonb)
    from public.notas_fiscais_fornecedor n
   where n.fornecedor_id = p_fornecedor_id
     and n.tenant_id in (select public.current_tenant_ids())
     and n.numero_chave = any (select public.chave_do_numero_da_nf(x) from unnest(p_numeros) x)
$$;

-- ---------------------------------------------------------------------------
-- 4e. Reverter a aprovação de PP/desembolso passa o registro ao avulso
-- ---------------------------------------------------------------------------
create or replace function public._desfazer_registro_das_notas(p_pp_id uuid, p_desembolso_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  r     record;
  v_pp  uuid;
  v_des uuid;
  v_av  uuid;
begin
  for r in
    select id from public.notas_fiscais_fornecedor
     where registrada_em is not null
       and ((p_pp_id is not null and registrada_na_pp_id = p_pp_id)
            or (p_desembolso_id is not null and registrada_no_desembolso_id = p_desembolso_id))
     for update
  loop
    select p.id into v_pp
      from public.pedidos_compra_anexos a
      join public.pedidos_compra p on p.id = a.pedido_compra_id
     where a.nota_fiscal_id = r.id
       and p.status in ('aprovada', 'pago')
       and p.id is distinct from p_pp_id
     order by p.aprovada_em nulls last
     limit 1;
    if v_pp is not null then
      update public.notas_fiscais_fornecedor
         set registrada_na_pp_id = v_pp, registrada_no_desembolso_id = null, registrada_na_avulsa_id = null
       where id = r.id;
      continue;
    end if;

    select d.id into v_des
      from public.desembolsos_anexos a
      join public.desembolsos d on d.id = a.desembolso_id
     where a.nota_fiscal_id = r.id
       and d.status in ('aprovada', 'pago')
       and d.id is distinct from p_desembolso_id
     order by d.aprovada_em nulls last
     limit 1;
    if v_des is not null then
      update public.notas_fiscais_fornecedor
         set registrada_no_desembolso_id = v_des, registrada_na_pp_id = null, registrada_na_avulsa_id = null
       where id = r.id;
      continue;
    end if;

    -- Decisão 278: o avulso que usa a nota (nasce aprovado).
    select c.id into v_av
      from public.contas_avulsas_anexos a
      join public.contas_avulsas c on c.id = a.conta_avulsa_id
     where a.nota_fiscal_id = r.id
     order by c.created_at
     limit 1;
    if v_av is not null then
      update public.notas_fiscais_fornecedor
         set registrada_na_avulsa_id = v_av, registrada_na_pp_id = null, registrada_no_desembolso_id = null
       where id = r.id;
      continue;
    end if;

    update public.notas_fiscais_fornecedor
       set registrada_em = null, registrada_por = null,
           registrada_na_pp_id = null, registrada_no_desembolso_id = null, registrada_na_avulsa_id = null
     where id = r.id;
  end loop;
end;
$$;
