-- O orçamento financeiro do Previsto x Realizado (decisão 317).
--
-- Por quê: o relatório compara o que se previu para cada categoria do plano
-- novo com o que entrou, saiu e ainda vence. O previsto é digitado, e não
-- existia onde guardar. "Orçamento" já é o comercial (tabela orcamentos), daí
-- o prefixo orcamento_financeiro_.
--
--   orcamento_financeiro_versoes         Original (0), Revisado 1, 2...; só a
--                                        última pode estar aberta
--   orcamento_financeiro_valores         o previsto por mês, subtipo e lado,
--                                        dividido ou não por empresa e regional
--   orcamento_financeiro_justificativas  o texto por mês e subtipo; vale para o
--                                        mês, não para a versão
--
-- A escrita é só pelas funções daqui: elas conferem o papel (administrador ou
-- financeiro), a versão aberta e se a categoria, a empresa e a regional são do
-- mesmo tenant, gravam tudo ou nada e auditam. `authenticated` só lê.
--
-- Fica de fora: a leitura do realizado e do realizar, que vem na entrega da
-- tela, e o orçamento por job, que já existe no próprio job.
--
-- Depende da 20261215990001 (a natureza do subtipo). Tudo novo: nada que já
-- existe é alterado.

-- ---------------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------------

create table if not exists public.orcamento_financeiro_versoes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  ano smallint not null check (ano between 2020 and 2100),
  numero smallint not null check (numero >= 0),
  status text not null default 'aberta' check (status in ('aberta', 'fechada')),
  copiada_de uuid references public.orcamento_financeiro_versoes(id),
  motivo text check (char_length(motivo) <= 200),
  criada_por uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  fechada_por uuid references auth.users(id),
  fechada_em timestamptz,
  unique (tenant_id, ano, numero),
  check ((status = 'fechada') = (fechada_em is not null))
);
create unique index if not exists orcamento_financeiro_versoes_uma_aberta
  on public.orcamento_financeiro_versoes (tenant_id, ano) where status = 'aberta';
comment on column public.orcamento_financeiro_versoes.numero is '0 é o Original; 1, 2... são as revisões.';

create table if not exists public.orcamento_financeiro_valores (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  versao_id uuid not null references public.orcamento_financeiro_versoes(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  subtipo_id uuid not null references public.plano_novo_subtipos(id),
  natureza public.natureza_lancamento not null,
  -- Sem empresa: o grupo todo. Sem regional: rateio do ano.
  empresa_id uuid references public.empresas(id),
  regional_id uuid references public.regionais(id),
  -- Negativo quando reduz o lado: o BV, dentro do custo.
  valor numeric(14,2) not null check (valor <> 0),
  atualizado_por uuid not null references auth.users(id),
  atualizado_em timestamptz not null default now(),
  check (regional_id is null or empresa_id is not null),
  unique nulls not distinct (versao_id, mes, subtipo_id, natureza, empresa_id, regional_id)
);
create index if not exists orcamento_financeiro_valores_tenant_idx on public.orcamento_financeiro_valores (tenant_id);
create index if not exists orcamento_financeiro_valores_subtipo_idx on public.orcamento_financeiro_valores (subtipo_id);

create table if not exists public.orcamento_financeiro_justificativas (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  subtipo_id uuid not null references public.plano_novo_subtipos(id),
  natureza public.natureza_lancamento not null,
  texto text not null check (char_length(texto) between 1 and 500),
  atualizado_por uuid not null references auth.users(id),
  atualizado_em timestamptz not null default now(),
  primary key (tenant_id, mes, subtipo_id, natureza)
);

comment on table public.orcamento_financeiro_versoes is 'Versões do orçamento do Previsto x Realizado. Decisão 317.';
comment on table public.orcamento_financeiro_valores is 'O previsto por mês e categoria do plano novo. Escrita só por orcamento_financeiro_gravar. Decisão 317.';
comment on table public.orcamento_financeiro_justificativas is 'A justificativa de cada categoria no mês, no Previsto x Realizado. Decisão 317.';

do $$
declare t text;
begin
  foreach t in array array['orcamento_financeiro_versoes', 'orcamento_financeiro_valores', 'orcamento_financeiro_justificativas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (tenant_id in (select public.current_tenant_ids_com_papel(''administrador'')) or tenant_id in (select public.current_tenant_ids_com_papel(''financeiro'')))',
      t || '_select', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Funções de escrita
-- ---------------------------------------------------------------------------

create or replace function public._exige_orcamento_financeiro(p_tenant_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $function$
begin
  if p_tenant_id is null or auth.uid() is null
     or not (public.is_tenant_admin(p_tenant_id) or public.is_tenant_financeiro(p_tenant_id)) then
    raise exception 'Só o administrador e o financeiro alteram o orçamento.' using errcode = '42501';
  end if;
  return auth.uid();
end;
$function$;
revoke all on function public._exige_orcamento_financeiro(uuid) from public, anon, authenticated;

-- O Original, quando o ano não tem versão; depois, a próxima revisão, que
-- nasce como cópia da última e a fecha.
create or replace function public.orcamento_financeiro_criar_versao(p_tenant_id uuid, p_ano integer, p_motivo text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_uid    uuid := public._exige_orcamento_financeiro(p_tenant_id);
  v_ultima public.orcamento_financeiro_versoes%rowtype;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_nova   uuid;
  v_copias integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('orcamento_financeiro:' || p_tenant_id || ':' || p_ano, 0));

  select * into v_ultima
    from public.orcamento_financeiro_versoes
   where tenant_id = p_tenant_id and ano = p_ano
   order by numero desc
   limit 1
     for update;

  if v_ultima.id is null then
    insert into public.orcamento_financeiro_versoes (tenant_id, ano, numero, motivo, criada_por)
    values (p_tenant_id, p_ano, 0, v_motivo, v_uid)
    returning id into v_nova;
  else
    if v_motivo is null then
      raise exception 'Informe o motivo da revisão.';
    end if;
    if v_ultima.status = 'aberta' then
      update public.orcamento_financeiro_versoes
         set status = 'fechada', fechada_por = v_uid, fechada_em = now()
       where id = v_ultima.id;
    end if;
    insert into public.orcamento_financeiro_versoes (tenant_id, ano, numero, copiada_de, motivo, criada_por)
    values (p_tenant_id, p_ano, v_ultima.numero + 1, v_ultima.id, v_motivo, v_uid)
    returning id into v_nova;
    insert into public.orcamento_financeiro_valores
      (tenant_id, versao_id, mes, subtipo_id, natureza, empresa_id, regional_id, valor, atualizado_por)
    select tenant_id, v_nova, mes, subtipo_id, natureza, empresa_id, regional_id, valor, v_uid
      from public.orcamento_financeiro_valores
     where versao_id = v_ultima.id;
    get diagnostics v_copias = row_count;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (p_tenant_id, 'orcamento_financeiro_versao', v_nova::text, 'orcamento_financeiro.versao_criada', v_uid,
          jsonb_build_object('ano', p_ano, 'copiada_de', v_ultima.id, 'motivo', v_motivo, 'valores_copiados', v_copias));
  return v_nova;
end;
$function$;

create or replace function public.orcamento_financeiro_fechar_versao(p_versao_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_versao public.orcamento_financeiro_versoes%rowtype;
  v_uid    uuid;
begin
  select * into v_versao from public.orcamento_financeiro_versoes where id = p_versao_id for update;
  v_uid := public._exige_orcamento_financeiro(v_versao.tenant_id);
  if v_versao.status = 'fechada' then
    raise exception 'Esta versão já está fechada.';
  end if;
  update public.orcamento_financeiro_versoes
     set status = 'fechada', fechada_por = v_uid, fechada_em = now()
   where id = p_versao_id;
  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_versao.tenant_id, 'orcamento_financeiro_versao', p_versao_id::text, 'orcamento_financeiro.versao_fechada', v_uid,
          jsonb_build_object('ano', v_versao.ano, 'numero', v_versao.numero));
end;
$function$;

-- Troca o previsto das células enviadas (mês × subtipo × lado), e só delas. É
-- a mesma para digitar, copiar mês, reajustar e importar: p_origem diz qual.
-- p_celulas: [{"mes", "subtipo_id", "natureza", "linhas": [{"empresa_id", "regional_id", "valor"}]}]
-- Célula sem linhas, ou só com zeros, fica vazia.
create or replace function public.orcamento_financeiro_gravar(p_versao_id uuid, p_celulas jsonb, p_origem text default 'digitado')
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_versao public.orcamento_financeiro_versoes%rowtype;
  v_uid    uuid;
  v_n      integer;
  v_antes  jsonb;
begin
  select * into v_versao from public.orcamento_financeiro_versoes where id = p_versao_id for update;
  v_uid := public._exige_orcamento_financeiro(v_versao.tenant_id);
  if v_versao.status <> 'aberta' then
    raise exception 'Esta versão está fechada. Crie uma revisão para alterar.';
  end if;
  if p_origem is null or p_origem not in ('digitado', 'copiado', 'reajustado', 'importado') then
    raise exception 'Origem inválida.';
  end if;
  if p_celulas is null or jsonb_typeof(p_celulas) <> 'array' then
    raise exception 'Nada para gravar.';
  end if;
  v_n := jsonb_array_length(p_celulas);
  if v_n = 0 then
    return 0;
  end if;
  if v_n > 5000 then
    raise exception 'São valores demais de uma vez: divida em partes.';
  end if;

  if exists (
    select 1
      from jsonb_to_recordset(p_celulas) as c(mes date, subtipo_id uuid, natureza text)
     where c.mes is null or extract(day from c.mes) <> 1 or extract(year from c.mes) <> v_versao.ano
  ) then
    raise exception 'Há mês fora do ano desta versão.';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(p_celulas) as c(mes date, subtipo_id uuid, natureza text)
      left join public.plano_novo_subtipos s
        on s.id = c.subtipo_id and s.tenant_id = v_versao.tenant_id and s.ativo
     where s.id is null
        or c.natureza is null
        or c.natureza not in ('entrada', 'saida')
        or s.natureza is null
        or s.natureza not in ('ambos', c.natureza)
  ) then
    raise exception 'Há categoria que não existe no plano novo, ou que não passa pelo caixa.';
  end if;
  if (select count(*) from (
        select distinct c.mes, c.subtipo_id, c.natureza
          from jsonb_to_recordset(p_celulas) as c(mes date, subtipo_id uuid, natureza text)) d) <> v_n then
    raise exception 'A mesma categoria veio duas vezes no mesmo mês.';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(p_celulas) as c(linhas jsonb)
      cross join lateral jsonb_to_recordset(coalesce(c.linhas, '[]'::jsonb)) as l(empresa_id uuid, regional_id uuid, valor numeric)
      left join public.empresas e on e.id = l.empresa_id and e.tenant_id = v_versao.tenant_id
      left join public.regionais r
        on r.id = l.regional_id and r.tenant_id = v_versao.tenant_id and r.empresa_id = l.empresa_id
     where l.valor is null
        or (l.empresa_id is not null and e.id is null)
        or (l.regional_id is not null and r.id is null)
  ) then
    raise exception 'Há valor vazio, ou empresa e regional que não combinam.';
  end if;

  -- Numa célula só, o valor de antes vai para a auditoria.
  if v_n = 1 then
    select jsonb_agg(jsonb_build_object('empresa_id', v.empresa_id, 'regional_id', v.regional_id, 'valor', v.valor)) into v_antes
      from public.orcamento_financeiro_valores v
      join jsonb_to_recordset(p_celulas) as c(mes date, subtipo_id uuid, natureza public.natureza_lancamento)
        on v.mes = c.mes and v.subtipo_id = c.subtipo_id and v.natureza = c.natureza
     where v.versao_id = p_versao_id;
  end if;

  delete from public.orcamento_financeiro_valores v
   using jsonb_to_recordset(p_celulas) as c(mes date, subtipo_id uuid, natureza public.natureza_lancamento)
   where v.versao_id = p_versao_id
     and v.mes = c.mes and v.subtipo_id = c.subtipo_id and v.natureza = c.natureza;

  -- Duas linhas do mesmo lugar, na mesma célula, se somam.
  insert into public.orcamento_financeiro_valores
    (tenant_id, versao_id, mes, subtipo_id, natureza, empresa_id, regional_id, valor, atualizado_por)
  select v_versao.tenant_id, p_versao_id, c.mes, c.subtipo_id, c.natureza, l.empresa_id, l.regional_id,
         sum(round(l.valor, 2)), v_uid
    from jsonb_to_recordset(p_celulas) as c(mes date, subtipo_id uuid, natureza public.natureza_lancamento, linhas jsonb)
    cross join lateral jsonb_to_recordset(coalesce(c.linhas, '[]'::jsonb)) as l(empresa_id uuid, regional_id uuid, valor numeric)
   group by c.mes, c.subtipo_id, c.natureza, l.empresa_id, l.regional_id
  having sum(round(l.valor, 2)) <> 0;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_versao.tenant_id, 'orcamento_financeiro_versao', p_versao_id::text, 'orcamento_financeiro.valores_gravados', v_uid,
          jsonb_build_object('origem', p_origem, 'celulas', v_n)
          || case when v_n = 1 then jsonb_build_object('antes', v_antes, 'depois', p_celulas -> 0) else '{}'::jsonb end);
  return v_n;
end;
$function$;

-- Texto vazio apaga a justificativa.
create or replace function public.orcamento_financeiro_justificar(
  p_tenant_id uuid, p_mes date, p_subtipo_id uuid, p_natureza public.natureza_lancamento, p_texto text)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_uid   uuid := public._exige_orcamento_financeiro(p_tenant_id);
  v_texto text := nullif(btrim(coalesce(p_texto, '')), '');
  v_mes   date := date_trunc('month', p_mes)::date;
  v_antes text;
begin
  if v_mes is null or p_natureza is null or not exists (
    select 1 from public.plano_novo_subtipos s
     where s.id = p_subtipo_id and s.tenant_id = p_tenant_id and s.natureza in ('ambos', p_natureza::text)
  ) then
    raise exception 'A categoria não existe no plano novo.';
  end if;
  if char_length(v_texto) > 500 then
    raise exception 'A justificativa passa de 500 caracteres.';
  end if;

  select texto into v_antes
    from public.orcamento_financeiro_justificativas
   where tenant_id = p_tenant_id and mes = v_mes and subtipo_id = p_subtipo_id and natureza = p_natureza;

  if v_texto is null then
    delete from public.orcamento_financeiro_justificativas
     where tenant_id = p_tenant_id and mes = v_mes and subtipo_id = p_subtipo_id and natureza = p_natureza;
  else
    insert into public.orcamento_financeiro_justificativas (tenant_id, mes, subtipo_id, natureza, texto, atualizado_por)
    values (p_tenant_id, v_mes, p_subtipo_id, p_natureza, v_texto, v_uid)
    on conflict (tenant_id, mes, subtipo_id, natureza)
    do update set texto = excluded.texto, atualizado_por = excluded.atualizado_por, atualizado_em = now();
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (p_tenant_id, 'plano_novo_subtipo', p_subtipo_id::text, 'orcamento_financeiro.justificado', v_uid,
          jsonb_build_object('mes', v_mes, 'natureza', p_natureza, 'de', v_antes, 'para', v_texto));
end;
$function$;

revoke all on function public.orcamento_financeiro_criar_versao(uuid, integer, text) from public, anon;
revoke all on function public.orcamento_financeiro_fechar_versao(uuid) from public, anon;
revoke all on function public.orcamento_financeiro_gravar(uuid, jsonb, text) from public, anon;
revoke all on function public.orcamento_financeiro_justificar(uuid, date, uuid, public.natureza_lancamento, text) from public, anon;
grant execute on function public.orcamento_financeiro_criar_versao(uuid, integer, text) to authenticated;
grant execute on function public.orcamento_financeiro_fechar_versao(uuid) to authenticated;
grant execute on function public.orcamento_financeiro_gravar(uuid, jsonb, text) to authenticated;
grant execute on function public.orcamento_financeiro_justificar(uuid, date, uuid, public.natureza_lancamento, text) to authenticated;
