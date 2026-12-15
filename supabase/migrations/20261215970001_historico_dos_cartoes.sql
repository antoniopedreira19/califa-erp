-- =============================================================================
-- O histórico dos cartões de crédito: tabelas, carga e classificação (decisão 316)
-- =============================================================================
-- A planilha "CARTÃO DE CRÉDITO" guarda, item a item, as faturas dos cartões do
-- grupo. Este histórico entra em tabelas próprias, no molde da decisão 211, e
-- serve para consultar e analisar o gasto por estabelecimento e por conta.
--
-- ⚠️ FORA DA DRE, DO FLUXO DE CAIXA E DA CONCILIAÇÃO, de propósito: o pagamento
-- dessas faturas já está em `historico_movimentos`, dividido por plano de
-- contas. Somar os itens daqui contaria a mesma despesa duas vezes. Nenhuma
-- view de DRE ou de fluxo deve ler estas tabelas.
--
-- • `historico_cartoes_cargas`: um registro por planilha carregada. A situação:
--   carregando → ativa → substituída ou desfeita; carregando → descartada.
--   Há no máximo uma ativa e uma em andamento por tenant.
-- • `historico_cartoes_lancamentos`: uma linha por lançamento, como a planilha
--   diz, com o tipo e o subtipo que vieram dela.
-- • `historico_cartoes_classificacoes`: o tipo e o subtipo definidos NA TELA,
--   pela chave `codigo` (o ID_LANCAMENTO). Fica fora da carga, de propósito:
--   trocar ou desfazer a planilha não apaga o trabalho de ninguém, e o que foi
--   classificado na tela prevalece sobre a planilha.
-- • `vw_historico_cartoes`: os lançamentos da carga ativa com a classificação
--   que vale (a da tela; senão, a da planilha).
--
-- Regras:
-- • Só entra fatura com VENCIMENTO a partir de janeiro de 2023 (CHECK).
-- • Tipo e subtipo são opcionais: sem eles o lançamento entra do mesmo jeito e
--   a tela mostra "Verificar".
-- • Só admin e financeiro leem, carregam e classificam. Escrita só pelas
--   funções (security definer, com trava de papel); `authenticated` só lê.
-- • Auditoria em `audit_events`: carga concluída, desfeita e descartada, e cada
--   classificação, com o valor de antes.
--
-- Os dados NÃO vêm nesta migration nem no repositório: a planilha tem nomes de
-- pessoas e entra pela tela de carga.
--
-- Migration aditiva: só cria objetos novos, não altera nenhum existente.
-- =============================================================================

set local lock_timeout = '5s';

-- -----------------------------------------------------------------------------
-- 1. Tabelas
-- -----------------------------------------------------------------------------

create table public.historico_cartoes_cargas (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants(id) on delete restrict,
  arquivo          text not null check (length(btrim(arquivo)) between 1 and 255),
  arquivo_sha256   text not null check (arquivo_sha256 ~ '^[0-9a-f]{64}$'),
  -- O que a tela leu na planilha, para conferir ao concluir.
  linhas           integer not null check (linhas between 1 and 100000),
  soma             numeric(14,2) not null,
  -- Lançamentos da planilha que ficaram de fora (fatura vencida antes de jan/2023).
  ignorados        integer not null default 0 check (ignorados >= 0),
  -- A primeira e a última fatura, pelo vencimento. Preenchidas ao concluir.
  vencimento_de    date,
  vencimento_ate   date,
  situacao         text not null default 'carregando'
                   check (situacao in ('carregando', 'ativa', 'substituida', 'desfeita', 'descartada')),
  criada_por       uuid not null references public.profiles(id),
  created_at       timestamptz not null default now(),
  concluida_em     timestamptz,
  encerrada_em     timestamptz,
  encerrada_por    uuid references public.profiles(id),
  constraint chk_hist_cartoes_cargas_encerrada check ((encerrada_em is null) = (encerrada_por is null)),
  constraint chk_hist_cartoes_cargas_ativa
    check (situacao <> 'ativa' or (concluida_em is not null and vencimento_de is not null and vencimento_ate is not null))
);
comment on table public.historico_cartoes_cargas is
  'As cargas da planilha dos cartões de crédito (decisão 316). Uma ativa por tenant.';

create unique index uq_hist_cartoes_cargas_carregando on public.historico_cartoes_cargas (tenant_id) where situacao = 'carregando';
create unique index uq_hist_cartoes_cargas_ativa on public.historico_cartoes_cargas (tenant_id) where situacao = 'ativa';
create index idx_hist_cartoes_cargas_tenant on public.historico_cartoes_cargas (tenant_id, created_at desc);
create index idx_hist_cartoes_cargas_criada_por on public.historico_cartoes_cargas (criada_por);
create index idx_hist_cartoes_cargas_encerrada_por on public.historico_cartoes_cargas (encerrada_por) where encerrada_por is not null;

create table public.historico_cartoes_lancamentos (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null references public.tenants(id) on delete restrict,
  carga_id               uuid not null references public.historico_cartoes_cargas(id) on delete restrict,
  -- O ID_LANCAMENTO da planilha: reconhece o lançamento de uma carga para outra.
  codigo                 text not null check (length(btrim(codigo)) between 1 and 40),
  -- Os 4 últimos dígitos; nulo quando a planilha não informou.
  cartao_final           text check (cartao_final ~ '^[0-9]{4}$'),
  titular                text not null check (length(btrim(titular)) between 1 and 120),
  banco                  text check (length(banco) <= 80),
  bandeira               text check (length(bandeira) <= 40),
  cartao_em_uso          boolean not null,
  -- O primeiro dia do mês. O vencimento identifica a fatura na tela.
  fatura_fechamento      date not null check (extract(day from fatura_fechamento) = 1),
  fatura_vencimento      date not null check (extract(day from fatura_vencimento) = 1 and fatura_vencimento >= date '2023-01-01'),
  -- Nula quando a data da planilha não é válida (o alerta diz).
  data_compra            date,
  descricao_original     text not null check (length(descricao_original) <= 300),
  estabelecimento        text not null check (length(btrim(estabelecimento)) between 1 and 300),
  parcela_atual          smallint,
  parcela_total          smallint,
  -- Negativo = estorno ou crédito.
  valor                  numeric(14,2) not null,
  tipo_lancamento        text not null check (tipo_lancamento in ('a_vista', 'parcelada', 'estorno', 'iof', 'tarifa')),
  -- Textos livres da planilha: não definem a conta.
  centro_custo           text check (length(centro_custo) <= 500),
  observacao             text check (length(observacao) <= 500),
  -- A conta que veio da planilha. Nula = a verificar.
  plano_conta_tipo_id    uuid references public.plano_contas_tipos(id) on delete restrict,
  plano_conta_subtipo_id uuid references public.plano_contas_subtipos(id) on delete restrict,
  -- O tipo é proposta de regra automática, ainda não confirmada por ninguém.
  tipo_sugerido          boolean not null default false,
  aba_origem             text not null check (length(aba_origem) <= 120),
  linha_origem           integer not null,
  cartao_titulo          text check (length(cartao_titulo) <= 200),
  alerta                 text check (length(alerta) <= 500),
  created_at             timestamptz not null default now(),
  constraint uq_hist_cartoes_lanc_codigo unique (carga_id, codigo),
  constraint chk_hist_cartoes_lanc_fatura check (fatura_fechamento <= fatura_vencimento),
  constraint chk_hist_cartoes_lanc_parcela
    check ((parcela_atual is null) = (parcela_total is null) and (parcela_atual is null or parcela_atual between 1 and parcela_total)),
  constraint chk_hist_cartoes_lanc_conta check (plano_conta_subtipo_id is null or plano_conta_tipo_id is not null),
  constraint chk_hist_cartoes_lanc_sugerido check (not tipo_sugerido or plano_conta_tipo_id is not null)
);
comment on table public.historico_cartoes_lancamentos is
  'Os lançamentos das faturas de cartão da planilha (decisão 316). Só consulta: fora da DRE, do fluxo e da conciliação, que já têm o pagamento das faturas em historico_movimentos.';

create index idx_hist_cartoes_lanc_fatura on public.historico_cartoes_lancamentos (carga_id, fatura_vencimento, cartao_final);
create index idx_hist_cartoes_lanc_tenant on public.historico_cartoes_lancamentos (tenant_id);
create index idx_hist_cartoes_lanc_tipo on public.historico_cartoes_lancamentos (plano_conta_tipo_id) where plano_conta_tipo_id is not null;
create index idx_hist_cartoes_lanc_subtipo on public.historico_cartoes_lancamentos (plano_conta_subtipo_id) where plano_conta_subtipo_id is not null;

create table public.historico_cartoes_classificacoes (
  tenant_id              uuid not null references public.tenants(id) on delete restrict,
  codigo                 text not null check (length(btrim(codigo)) between 1 and 40),
  -- Os dois nulos = a pessoa devolveu o lançamento para "Verificar".
  plano_conta_tipo_id    uuid references public.plano_contas_tipos(id) on delete restrict,
  plano_conta_subtipo_id uuid references public.plano_contas_subtipos(id) on delete restrict,
  classificado_por       uuid not null references public.profiles(id),
  classificado_em        timestamptz not null default now(),
  primary key (tenant_id, codigo),
  constraint chk_hist_cartoes_class_conta check (plano_conta_subtipo_id is null or plano_conta_tipo_id is not null)
);
comment on table public.historico_cartoes_classificacoes is
  'O tipo e o subtipo definidos na tela para um lançamento do histórico dos cartões (decisão 316). Prevalece sobre a planilha e sobrevive à troca de carga.';

create index idx_hist_cartoes_class_tipo on public.historico_cartoes_classificacoes (plano_conta_tipo_id) where plano_conta_tipo_id is not null;
create index idx_hist_cartoes_class_subtipo on public.historico_cartoes_classificacoes (plano_conta_subtipo_id) where plano_conta_subtipo_id is not null;
create index idx_hist_cartoes_class_por on public.historico_cartoes_classificacoes (classificado_por);

-- -----------------------------------------------------------------------------
-- 2. RLS e permissões: admin e financeiro leem; ninguém escreve direto
-- -----------------------------------------------------------------------------

alter table public.historico_cartoes_cargas enable row level security;
alter table public.historico_cartoes_lancamentos enable row level security;
alter table public.historico_cartoes_classificacoes enable row level security;

create policy historico_cartoes_cargas_select on public.historico_cartoes_cargas
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids_com_papel('administrador'))
      or tenant_id in (select public.current_tenant_ids_com_papel('financeiro')));

create policy historico_cartoes_lancamentos_select on public.historico_cartoes_lancamentos
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids_com_papel('administrador'))
      or tenant_id in (select public.current_tenant_ids_com_papel('financeiro')));

create policy historico_cartoes_classificacoes_select on public.historico_cartoes_classificacoes
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids_com_papel('administrador'))
      or tenant_id in (select public.current_tenant_ids_com_papel('financeiro')));

revoke all on public.historico_cartoes_cargas, public.historico_cartoes_lancamentos,
  public.historico_cartoes_classificacoes from public, anon, authenticated;
grant select on public.historico_cartoes_cargas, public.historico_cartoes_lancamentos,
  public.historico_cartoes_classificacoes to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Leitura
-- -----------------------------------------------------------------------------

create view public.vw_historico_cartoes with (security_invoker = true) as
select
  l.id, l.tenant_id, l.carga_id, l.codigo,
  l.cartao_final, l.titular, l.banco, l.bandeira, l.cartao_em_uso,
  l.fatura_fechamento, l.fatura_vencimento, l.data_compra,
  l.descricao_original, l.estabelecimento, l.parcela_atual, l.parcela_total,
  l.valor, l.tipo_lancamento, l.centro_custo, l.observacao,
  case when k.codigo is not null then k.plano_conta_tipo_id else l.plano_conta_tipo_id end as plano_conta_tipo_id,
  case when k.codigo is not null then k.plano_conta_subtipo_id else l.plano_conta_subtipo_id end as plano_conta_subtipo_id,
  (k.codigo is null and l.tipo_sugerido) as tipo_sugerido,
  (k.codigo is not null) as classificado_na_tela,
  l.aba_origem, l.linha_origem, l.cartao_titulo, l.alerta
from public.historico_cartoes_lancamentos l
join public.historico_cartoes_cargas c on c.id = l.carga_id and c.situacao = 'ativa'
left join public.historico_cartoes_classificacoes k on k.tenant_id = l.tenant_id and k.codigo = l.codigo;
comment on view public.vw_historico_cartoes is
  'Os lançamentos da carga ativa dos cartões, com a conta que vale: a da tela; senão, a da planilha (decisão 316).';
revoke all on public.vw_historico_cartoes from public, anon, authenticated;
grant select on public.vw_historico_cartoes to authenticated;

-- A lista num JSON só: o PostgREST corta em 1.000 linhas, e o histórico tem
-- perto de 10 mil. Cada lançamento é um array, sem repetir o nome das colunas
-- (com objetos eram 7 MB), e a conta vai pelos códigos do plano. A ORDEM É
-- CONTRATO com quem lê em `lib/historico-cartoes`: coluna nova, só no fim.
-- Sem `p_vencimento`, vem tudo ("Todos os lançamentos"). Security invoker:
-- quem filtra é o RLS.
create function public.historico_cartoes_lista(p_tenant_id uuid, p_vencimento date default null)
returns json
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(json_agg(json_build_array(
           v.codigo, v.cartao_final, v.titular, v.fatura_fechamento, v.fatura_vencimento, v.data_compra,
           v.estabelecimento, nullif(v.descricao_original, v.estabelecimento), v.parcela_atual, v.parcela_total,
           v.valor, v.tipo_lancamento, v.centro_custo, v.observacao,
           t.codigo, s.codigo, v.tipo_sugerido, v.classificado_na_tela,
           v.aba_origem, v.linha_origem, v.cartao_titulo, v.alerta
         ) order by v.data_compra desc nulls last, v.linha_origem, v.codigo), '[]'::json)
    from public.vw_historico_cartoes v
    left join public.plano_contas_tipos t on t.id = v.plano_conta_tipo_id
    left join public.plano_contas_subtipos s on s.id = v.plano_conta_subtipo_id
   where v.tenant_id = p_tenant_id
     and (p_vencimento is null or v.fatura_vencimento = p_vencimento);
$$;
revoke all on function public.historico_cartoes_lista(uuid, date) from public, anon;
grant execute on function public.historico_cartoes_lista(uuid, date) to authenticated;

-- Os cartões e as faturas (calendário e seletor), sem trazer os lançamentos.
create function public.historico_cartoes_faturas(p_tenant_id uuid)
returns table (
  cartao_final text, titular text, banco text, bandeira text, cartao_em_uso boolean,
  fatura_vencimento date, itens integer, total numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  select l.cartao_final, l.titular, max(l.banco), max(l.bandeira), bool_or(l.cartao_em_uso),
         l.fatura_vencimento, count(*)::integer, sum(l.valor)
    from public.historico_cartoes_lancamentos l
    join public.historico_cartoes_cargas c on c.id = l.carga_id and c.situacao = 'ativa'
   where l.tenant_id = p_tenant_id
   group by l.cartao_final, l.titular, l.fatura_vencimento;
$$;
revoke all on function public.historico_cartoes_faturas(uuid) from public, anon;
grant execute on function public.historico_cartoes_faturas(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. A carga
-- -----------------------------------------------------------------------------

create function public._exige_financeiro_historico_cartoes(p_tenant_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sessão inválida.';
  end if;
  if not coalesce(public.is_tenant_admin(p_tenant_id) or public.is_tenant_financeiro(p_tenant_id), false) then
    raise exception 'Só admin ou financeiro mexe no histórico dos cartões.' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;
revoke all on function public._exige_financeiro_historico_cartoes(uuid) from public, anon, authenticated;

create function public.historico_cartoes_iniciar_carga(
  p_tenant_id uuid, p_arquivo text, p_sha256 text, p_linhas integer, p_soma numeric, p_ignorados integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := public._exige_financeiro_historico_cartoes(p_tenant_id);
  v_parada  public.historico_cartoes_cargas%rowtype;
  v_id      uuid;
begin
  -- A carga que parou no meio (conexão que caiu) sai sozinha quando é da mesma
  -- pessoa ou já tem 15 minutos: "Tentar de novo" não pede faxina antes.
  select * into v_parada from public.historico_cartoes_cargas
   where tenant_id = p_tenant_id and situacao = 'carregando' for update;
  if found then
    if v_parada.criada_por <> v_uid and v_parada.created_at > now() - interval '15 minutes' then
      raise exception 'Outra pessoa está carregando a planilha dos cartões agora. Espere terminar e tente de novo.';
    end if;
    delete from public.historico_cartoes_lancamentos where carga_id = v_parada.id;
    update public.historico_cartoes_cargas
       set situacao = 'descartada', encerrada_em = now(), encerrada_por = v_uid
     where id = v_parada.id;
    insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
    values (p_tenant_id, 'historico_cartoes_carga', v_parada.id::text, 'historico_cartoes.carga_descartada', v_uid,
            jsonb_build_object('arquivo', v_parada.arquivo));
  end if;

  insert into public.historico_cartoes_cargas (tenant_id, arquivo, arquivo_sha256, linhas, soma, ignorados, criada_por)
  values (p_tenant_id, btrim(p_arquivo), p_sha256, p_linhas, p_soma, coalesce(p_ignorados, 0), v_uid)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.historico_cartoes_iniciar_carga(uuid, text, text, integer, numeric, integer) from public, anon;
grant execute on function public.historico_cartoes_iniciar_carga(uuid, text, text, integer, numeric, integer) to authenticated;

-- As linhas chegam em partes. O tipo vem pelo código do plano ("08") e o
-- subtipo pelo nome; o que não existir no plano do tenant fica a verificar.
create function public.historico_cartoes_gravar_parte(p_carga_id uuid, p_linhas jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_carga public.historico_cartoes_cargas%rowtype;
  v_n     integer;
begin
  select * into v_carga from public.historico_cartoes_cargas where id = p_carga_id for update;
  if not found then raise exception 'Carga não encontrada.'; end if;
  perform public._exige_financeiro_historico_cartoes(v_carga.tenant_id);
  if v_carga.situacao <> 'carregando' then
    raise exception 'Esta carga não está em andamento.';
  end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) not between 1 and 2000 then
    raise exception 'Cada parte leva de 1 a 2.000 lançamentos.';
  end if;

  insert into public.historico_cartoes_lancamentos (
    tenant_id, carga_id, codigo, cartao_final, titular, banco, bandeira, cartao_em_uso,
    fatura_fechamento, fatura_vencimento, data_compra, descricao_original, estabelecimento,
    parcela_atual, parcela_total, valor, tipo_lancamento, centro_custo, observacao,
    plano_conta_tipo_id, plano_conta_subtipo_id, tipo_sugerido,
    aba_origem, linha_origem, cartao_titulo, alerta
  )
  select
    v_carga.tenant_id, v_carga.id, x.codigo, x.cartao_final, x.titular, x.banco, x.bandeira, x.cartao_em_uso,
    x.fatura_fechamento, x.fatura_vencimento, x.data_compra, x.descricao_original, x.estabelecimento,
    x.parcela_atual, x.parcela_total, x.valor, x.tipo_lancamento, x.centro_custo, x.observacao,
    t.id, s.id, coalesce(x.tipo_sugerido, false) and t.id is not null,
    x.aba_origem, x.linha_origem, x.cartao_titulo, x.alerta
  from jsonb_to_recordset(p_linhas) as x(
    codigo text, cartao_final text, titular text, banco text, bandeira text, cartao_em_uso boolean,
    fatura_fechamento date, fatura_vencimento date, data_compra date, descricao_original text, estabelecimento text,
    parcela_atual smallint, parcela_total smallint, valor numeric, tipo_lancamento text, centro_custo text, observacao text,
    tipo_codigo text, subtipo_nome text, tipo_sugerido boolean,
    aba_origem text, linha_origem integer, cartao_titulo text, alerta text
  )
  left join public.plano_contas_tipos t
    on t.tenant_id = v_carga.tenant_id and t.codigo = x.tipo_codigo and t.ativo
  left join public.plano_contas_subtipos s
    on s.tenant_id = v_carga.tenant_id and s.tipo_id = t.id and s.nome = x.subtipo_nome and s.ativo;
  get diagnostics v_n = row_count;
  return v_n;
exception
  when unique_violation then
    raise exception 'A planilha repete um ID_LANCAMENTO. Corrija e carregue de novo.';
end;
$$;
revoke all on function public.historico_cartoes_gravar_parte(uuid, jsonb) from public, anon;
grant execute on function public.historico_cartoes_gravar_parte(uuid, jsonb) to authenticated;

-- Confere linhas e soma com o que a tela leu e só então troca a ativa: até
-- aqui, o histórico que todos veem continua o de antes.
create function public.historico_cartoes_concluir_carga(p_carga_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_carga  public.historico_cartoes_cargas%rowtype;
  v_uid    uuid;
  v_linhas integer;
  v_soma   numeric;
  v_de     date;
  v_ate    date;
  v_antiga uuid;
begin
  select * into v_carga from public.historico_cartoes_cargas where id = p_carga_id for update;
  if not found then raise exception 'Carga não encontrada.'; end if;
  v_uid := public._exige_financeiro_historico_cartoes(v_carga.tenant_id);
  if v_carga.situacao <> 'carregando' then
    raise exception 'Esta carga não está em andamento.';
  end if;

  select count(*), coalesce(sum(valor), 0), min(fatura_vencimento), max(fatura_vencimento)
    into v_linhas, v_soma, v_de, v_ate
    from public.historico_cartoes_lancamentos where carga_id = v_carga.id;
  if v_linhas <> v_carga.linhas then
    raise exception 'A carga não está completa: % de % lançamentos.', v_linhas, v_carga.linhas;
  end if;
  if v_soma <> v_carga.soma then
    raise exception 'O total gravado (%) não bate com o da planilha (%).', v_soma, v_carga.soma;
  end if;

  select id into v_antiga from public.historico_cartoes_cargas
   where tenant_id = v_carga.tenant_id and situacao = 'ativa' for update;
  if v_antiga is not null then
    delete from public.historico_cartoes_lancamentos where carga_id = v_antiga;
    update public.historico_cartoes_cargas
       set situacao = 'substituida', encerrada_em = now(), encerrada_por = v_uid
     where id = v_antiga;
  end if;

  update public.historico_cartoes_cargas
     set situacao = 'ativa', concluida_em = now(), vencimento_de = v_de, vencimento_ate = v_ate
   where id = v_carga.id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_carga.tenant_id, 'historico_cartoes_carga', v_carga.id::text, 'historico_cartoes.carga_concluida', v_uid,
          jsonb_build_object('arquivo', v_carga.arquivo, 'linhas', v_linhas, 'soma', v_soma,
                             'vencimento_de', v_de, 'vencimento_ate', v_ate, 'substituiu', v_antiga));
  return jsonb_build_object('linhas', v_linhas, 'soma', v_soma, 'substituiu', v_antiga is not null);
end;
$$;
revoke all on function public.historico_cartoes_concluir_carga(uuid) from public, anon;
grant execute on function public.historico_cartoes_concluir_carga(uuid) to authenticated;

-- Tira os lançamentos do histórico. As classificações da tela ficam, e voltam
-- a valer quando a planilha for carregada de novo.
create function public.historico_cartoes_desfazer_carga(p_carga_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_carga public.historico_cartoes_cargas%rowtype;
  v_uid   uuid;
begin
  select * into v_carga from public.historico_cartoes_cargas where id = p_carga_id for update;
  if not found then raise exception 'Carga não encontrada.'; end if;
  v_uid := public._exige_financeiro_historico_cartoes(v_carga.tenant_id);
  if v_carga.situacao <> 'ativa' then
    raise exception 'Só a carga ativa se desfaz.';
  end if;
  delete from public.historico_cartoes_lancamentos where carga_id = v_carga.id;
  update public.historico_cartoes_cargas
     set situacao = 'desfeita', encerrada_em = now(), encerrada_por = v_uid
   where id = v_carga.id;
  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_carga.tenant_id, 'historico_cartoes_carga', v_carga.id::text, 'historico_cartoes.carga_desfeita', v_uid,
          jsonb_build_object('arquivo', v_carga.arquivo, 'linhas', v_carga.linhas));
end;
$$;
revoke all on function public.historico_cartoes_desfazer_carga(uuid) from public, anon;
grant execute on function public.historico_cartoes_desfazer_carga(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. A classificação na tela (um ou vários lançamentos)
-- -----------------------------------------------------------------------------

create function public.historico_cartoes_classificar(
  p_tenant_id uuid, p_codigos text[], p_tipo_id uuid, p_subtipo_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := public._exige_financeiro_historico_cartoes(p_tenant_id);
  v_codigos text[];
  v_antes   jsonb;
begin
  select coalesce(array_agg(distinct c), '{}') into v_codigos from unnest(p_codigos) c where c is not null;
  if cardinality(v_codigos) not between 1 and 20000 then
    raise exception 'Selecione ao menos um lançamento.';
  end if;
  if p_tipo_id is null and p_subtipo_id is not null then
    raise exception 'Escolha o tipo antes do subtipo.';
  end if;
  if p_tipo_id is not null and not exists (
    select 1 from public.plano_contas_tipos where id = p_tipo_id and tenant_id = p_tenant_id and ativo
  ) then
    raise exception 'Este tipo não está no plano de contas.';
  end if;
  if p_subtipo_id is not null and not exists (
    select 1 from public.plano_contas_subtipos
     where id = p_subtipo_id and tipo_id = p_tipo_id and tenant_id = p_tenant_id and ativo
  ) then
    raise exception 'Este subtipo não é do tipo escolhido.';
  end if;

  select jsonb_object_agg(v.codigo, jsonb_build_array(v.plano_conta_tipo_id, v.plano_conta_subtipo_id))
    into v_antes
    from public.vw_historico_cartoes v
   where v.tenant_id = p_tenant_id and v.codigo = any(v_codigos);
  if (select count(*) from jsonb_object_keys(coalesce(v_antes, '{}'::jsonb))) <> cardinality(v_codigos) then
    raise exception 'A planilha foi trocada enquanto você classificava. Atualize a página e tente de novo.';
  end if;

  insert into public.historico_cartoes_classificacoes as k
    (tenant_id, codigo, plano_conta_tipo_id, plano_conta_subtipo_id, classificado_por)
  select p_tenant_id, c, p_tipo_id, p_subtipo_id, v_uid from unnest(v_codigos) c
  on conflict (tenant_id, codigo) do update
    set plano_conta_tipo_id = excluded.plano_conta_tipo_id,
        plano_conta_subtipo_id = excluded.plano_conta_subtipo_id,
        classificado_por = excluded.classificado_por,
        classificado_em = now();

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (p_tenant_id, 'historico_cartoes_lancamento',
          case when cardinality(v_codigos) = 1 then v_codigos[1] else 'lote' end,
          'historico_cartoes.classificado', v_uid,
          jsonb_build_object('quantidade', cardinality(v_codigos), 'tipo_id', p_tipo_id, 'subtipo_id', p_subtipo_id,
                             'antes', v_antes));
  return cardinality(v_codigos);
end;
$$;
revoke all on function public.historico_cartoes_classificar(uuid, text[], uuid, uuid) from public, anon;
grant execute on function public.historico_cartoes_classificar(uuid, text[], uuid, uuid) to authenticated;
