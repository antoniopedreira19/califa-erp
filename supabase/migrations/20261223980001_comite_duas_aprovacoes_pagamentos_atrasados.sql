-- Decisão 354 — Duas aprovações nas PPs dos jobs de Pagamentos Atrasados
-- (23/12/2026). Protótipo aprovado pelo Gustavo no mesmo dia, a pedido do
-- financeiro; liberado com o Antonio e o Tiago (o Comitê é da decisão 223).
--
-- Os jobs de Pagamentos Atrasados (um por BU e por trimestre) são jobs de
-- pagamentos (decisão 266) de um mesmo projeto unificado. Neles, cada PP
-- passa a precisar de DUAS aprovações em Aprovações, em qualquer ordem:
--   * a do aprovador obrigatório, e
--   * a de mais um entre os outros escolhidos (basta um deles).
-- Ninguém aprova sozinho: nem outro membro, nem o administrador. Qualquer um
-- dos escolhidos que ainda não aprovou pode devolver; a devolução encerra o
-- pedido e a aprovação que já havia deixa de valer (o reenvio é um pedido
-- novo, que pede as duas de novo).
--
-- Nesses jobs toda PP com valor vai a Aprovações: a linha vermelha, a
-- tolerância, a chave "Realizado acima do orçado" e o "administrador aprova
-- direto" deixam de valer (o orçado do job de pagamentos é sempre zero).
--
-- A regra é uma configuração do tenant, em Aprovações › Configurações:
--   * `comite_dupla_config` — ligada, o projeto unificado e o obrigatório;
--   * `comite_dupla_outros` — os outros (basta um deles).
-- Os nomes não moram no código. A regra é lida VIVA: o pedido pendente de um
-- job do projeto passa a pedir as duas no instante em que a regra é ligada.
-- As aprovações dadas ficam em `comite_pedidos_aprovacoes`, com a vaga que
-- cada uma ocupou, e não dependem da configuração de depois.
--
-- O que muda no que já existe:
--   * gatilho novo `trg_comite_pedidos_zz_dupla` (before update) em
--     `comite_pedidos`: roda depois do `comite_pedido_guarda`, que não muda;
--   * `pp_confere_orcado_na_geracao`: um ramo no começo para o job com a
--     regra (o resto do corpo igual).
--
-- Tudo aditivo: tabelas novas, funções novas, um gatilho novo e um ramo a
-- mais numa função. Nenhum dado é alterado. As tabelas só se escrevem pelas
-- funções: GRANT de select para `authenticated`, nada para `anon`.

-- ---------------------------------------------------------------------------
-- 1. A regra do tenant
-- ---------------------------------------------------------------------------
create table if not exists public.comite_dupla_config (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  ligada boolean not null default false,
  projeto_financeiro_id uuid references public.projetos_financeiro(id) on delete set null,
  obrigatorio_id uuid references public.profiles(id) on delete set null,
  atualizado_por uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.comite_dupla_config is
  'Decisão 354: duas aprovações nas PPs dos jobs de pagamentos do projeto unificado escolhido (Pagamentos Atrasados). Uma linha por tenant; escreve-se por salvar_dupla_do_comite.';

create index if not exists idx_comite_dupla_config_projeto on public.comite_dupla_config (projeto_financeiro_id);
create index if not exists idx_comite_dupla_config_obrigatorio on public.comite_dupla_config (obrigatorio_id);

drop trigger if exists trg_comite_dupla_config_updated_at on public.comite_dupla_config;
create trigger trg_comite_dupla_config_updated_at
  before update on public.comite_dupla_config
  for each row execute function public.set_updated_at();

create table if not exists public.comite_dupla_outros (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
comment on table public.comite_dupla_outros is
  'Decisão 354: os outros aprovadores da regra das duas aprovações; basta um deles além do obrigatório.';
create index if not exists idx_comite_dupla_outros_user on public.comite_dupla_outros (user_id);

alter table public.comite_dupla_config enable row level security;
alter table public.comite_dupla_outros enable row level security;

drop policy if exists comite_dupla_config_select on public.comite_dupla_config;
create policy comite_dupla_config_select on public.comite_dupla_config
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids()));

drop policy if exists comite_dupla_outros_select on public.comite_dupla_outros;
create policy comite_dupla_outros_select on public.comite_dupla_outros
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids()));

revoke all on public.comite_dupla_config from anon, authenticated;
revoke all on public.comite_dupla_outros from anon, authenticated;
grant select on public.comite_dupla_config to authenticated;
grant select on public.comite_dupla_outros to authenticated;

-- ---------------------------------------------------------------------------
-- 2. As aprovações dadas em cada pedido
-- ---------------------------------------------------------------------------
create table if not exists public.comite_pedidos_aprovacoes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  pedido_id uuid not null references public.comite_pedidos(id) on delete cascade,
  aprovado_por uuid not null references public.profiles(id),
  vaga text not null check (vaga in ('obrigatoria', 'outra')),
  comentario text check (comentario is null or char_length(comentario) <= 2000),
  created_at timestamptz not null default now(),
  unique (pedido_id, vaga),
  unique (pedido_id, aprovado_por)
);
comment on table public.comite_pedidos_aprovacoes is
  'Decisão 354: cada aprovação dada num pedido que pede duas, com a vaga (obrigatória ou outra). Escreve-se por aprovar_pedido_do_comite_na_dupla.';
create index if not exists idx_comite_pedidos_aprovacoes_tenant on public.comite_pedidos_aprovacoes (tenant_id);
create index if not exists idx_comite_pedidos_aprovacoes_por on public.comite_pedidos_aprovacoes (aprovado_por);

alter table public.comite_pedidos_aprovacoes enable row level security;

-- Vê a aprovação quem vê o pedido (a policy de comite_pedidos vale dentro do exists).
drop policy if exists comite_pedidos_aprovacoes_select on public.comite_pedidos_aprovacoes;
create policy comite_pedidos_aprovacoes_select on public.comite_pedidos_aprovacoes
  for select to authenticated
  using (
    tenant_id in (select public.current_tenant_ids())
    and exists (select 1 from public.comite_pedidos p where p.id = comite_pedidos_aprovacoes.pedido_id)
  );

revoke all on public.comite_pedidos_aprovacoes from anon, authenticated;
grant select on public.comite_pedidos_aprovacoes to authenticated;

-- ---------------------------------------------------------------------------
-- 3. A regra vale para este job? Quem aprova.
-- ---------------------------------------------------------------------------
create or replace function public.comite_dupla_do_job(p_tenant_id uuid, p_job_id uuid)
returns table (obrigatorio_id uuid, outros_ids uuid[])
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.obrigatorio_id,
         coalesce(array(select o.user_id from public.comite_dupla_outros o where o.tenant_id = c.tenant_id order by o.created_at), '{}')
    from public.comite_dupla_config c
    join public.jobs j on j.tenant_id = c.tenant_id and j.id = p_job_id
   where c.tenant_id = p_tenant_id
     and c.ligada
     and c.obrigatorio_id is not null
     and c.projeto_financeiro_id is not null
     and j.de_pagamentos
     and j.projeto_financeiro_id = c.projeto_financeiro_id
     and exists (select 1 from public.comite_dupla_outros o where o.tenant_id = c.tenant_id);
$$;
comment on function public.comite_dupla_do_job(uuid, uuid) is
  'Decisão 354: o obrigatório e os outros, quando o job está no projeto unificado da regra ligada. Vazio: a regra não vale para o job. Só lê.';

revoke all on function public.comite_dupla_do_job(uuid, uuid) from public, anon;
grant execute on function public.comite_dupla_do_job(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Salvar a regra (Aprovações › Configurações)
-- ---------------------------------------------------------------------------
create or replace function public.salvar_dupla_do_comite(
  p_tenant_id uuid,
  p_ligada boolean,
  p_projeto_financeiro_id uuid,
  p_obrigatorio_id uuid,
  p_outros_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_outros uuid[] := coalesce(array(select distinct x from unnest(coalesce(p_outros_ids, '{}')) x where x is not null), '{}');
  v_pessoa uuid;
begin
  if v_uid is null or not public.pode_decidir_no_comite(p_tenant_id) then
    raise exception 'Só um membro de Aprovações altera as regras.' using errcode = '42501';
  end if;

  if p_ligada then
    if p_projeto_financeiro_id is null or not exists (
      select 1 from public.projetos_financeiro pf where pf.id = p_projeto_financeiro_id and pf.tenant_id = p_tenant_id
    ) then
      raise exception 'Escolha o projeto unificado dos Pagamentos Atrasados.';
    end if;
    if p_obrigatorio_id is null then
      raise exception 'Escolha quem aprova obrigatoriamente.';
    end if;
    if cardinality(v_outros) = 0 then
      raise exception 'Escolha ao menos um membro para a segunda aprovação.';
    end if;
    if p_obrigatorio_id = any (v_outros) then
      raise exception 'O aprovador obrigatório não pode estar também entre os outros.';
    end if;
    -- Todos são membros de Aprovações.
    foreach v_pessoa in array (array[p_obrigatorio_id] || v_outros) loop
      if not exists (
        select 1 from public.comite_membros m where m.tenant_id = p_tenant_id and m.user_id = v_pessoa
      ) then
        raise exception 'Quem aprova os Pagamentos Atrasados precisa ser membro de Aprovações.';
      end if;
    end loop;
  end if;

  insert into public.comite_dupla_config as c (tenant_id, ligada, projeto_financeiro_id, obrigatorio_id, atualizado_por)
  values (p_tenant_id, p_ligada, p_projeto_financeiro_id, p_obrigatorio_id, v_uid)
  on conflict (tenant_id) do update
    set ligada = excluded.ligada,
        projeto_financeiro_id = excluded.projeto_financeiro_id,
        obrigatorio_id = excluded.obrigatorio_id,
        atualizado_por = excluded.atualizado_por;

  delete from public.comite_dupla_outros o
   where o.tenant_id = p_tenant_id and not (o.user_id = any (v_outros));
  insert into public.comite_dupla_outros (tenant_id, user_id)
  select p_tenant_id, x from unnest(v_outros) x
  on conflict do nothing;
end;
$$;
comment on function public.salvar_dupla_do_comite(uuid, boolean, uuid, uuid, uuid[]) is
  'Decisão 354: grava a regra das duas aprovações. Só quem decide em Aprovações; o obrigatório e os outros têm de ser membros.';

revoke all on function public.salvar_dupla_do_comite(uuid, boolean, uuid, uuid, uuid[]) from public, anon;
grant execute on function public.salvar_dupla_do_comite(uuid, boolean, uuid, uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Aprovar um pedido que pede duas
-- ---------------------------------------------------------------------------
-- Grava a aprovação na vaga de quem aprova. Com as duas vagas cheias, o
-- pedido fica aprovado em nome de quem deu a segunda (o `comite_pedido_guarda`
-- confere que é membro, como sempre). Devolve 'parcial' ou 'aprovado'.
create or replace function public.aprovar_pedido_do_comite_na_dupla(p_pedido_id uuid, p_comentario text default null)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ped public.comite_pedidos;
  v_obrigatorio uuid;
  v_outros uuid[];
  v_vaga text;
  v_texto text := nullif(left(btrim(coalesce(p_comentario, '')), 2000), '');
begin
  if v_uid is null then
    raise exception 'Sessão expirada.' using errcode = '42501';
  end if;
  select * into v_ped from public.comite_pedidos where id = p_pedido_id for update;
  if not found or not public.is_tenant_member(v_ped.tenant_id) then
    raise exception 'Pedido não encontrado.';
  end if;
  if v_ped.status <> 'pendente' then
    raise exception 'Este pedido já foi decidido ou cancelado. Recarregue a página.';
  end if;
  if v_ped.tipo <> 'pp' then
    raise exception 'Este pedido não pede duas aprovações.';
  end if;
  select d.obrigatorio_id, d.outros_ids into v_obrigatorio, v_outros
    from public.comite_dupla_do_job(v_ped.tenant_id, v_ped.job_id) d;
  if v_obrigatorio is null then
    raise exception 'Este pedido não pede duas aprovações.';
  end if;

  if v_uid = v_obrigatorio then
    v_vaga := 'obrigatoria';
  elsif v_uid = any (v_outros) then
    v_vaga := 'outra';
  else
    raise exception 'Esta PP é decidida só pelos aprovadores dos Pagamentos Atrasados.' using errcode = '42501';
  end if;
  if exists (select 1 from public.comite_pedidos_aprovacoes a where a.pedido_id = p_pedido_id and (a.vaga = v_vaga or a.aprovado_por = v_uid)) then
    raise exception 'Esta aprovação já foi dada. Recarregue a página.';
  end if;

  insert into public.comite_pedidos_aprovacoes (tenant_id, pedido_id, aprovado_por, vaga, comentario)
  values (v_ped.tenant_id, p_pedido_id, v_uid, v_vaga, v_texto);

  if (select count(*) from public.comite_pedidos_aprovacoes a where a.pedido_id = p_pedido_id) >= 2 then
    update public.comite_pedidos
       set status = 'aprovado', comentario = v_texto
     where id = p_pedido_id and status = 'pendente';
    return 'aprovado';
  end if;
  return 'parcial';
end;
$$;
comment on function public.aprovar_pedido_do_comite_na_dupla(uuid, text) is
  'Decisão 354: grava a aprovação do obrigatório ou de um dos outros; com as duas, aprova o pedido. Devolve parcial ou aprovado.';

revoke all on function public.aprovar_pedido_do_comite_na_dupla(uuid, text) from public, anon;
grant execute on function public.aprovar_pedido_do_comite_na_dupla(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. A guarda do pedido que pede duas (roda depois do comite_pedido_guarda)
-- ---------------------------------------------------------------------------
-- Aprovado só com as duas vagas cheias (vale também para o service role:
-- é integridade, não permissão). Aprovar e devolver, só os escolhidos; quem
-- já aprovou não devolve.
create or replace function public.comite_pedido_guarda_dupla()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_obrigatorio uuid;
  v_outros uuid[];
begin
  if old.status <> 'pendente' or new.status not in ('aprovado', 'devolvido') or old.tipo <> 'pp' then
    return new;
  end if;
  select d.obrigatorio_id, d.outros_ids into v_obrigatorio, v_outros
    from public.comite_dupla_do_job(old.tenant_id, old.job_id) d;
  if v_obrigatorio is null then
    return new;
  end if;

  if new.status = 'aprovado' then
    if (select count(distinct a.vaga) from public.comite_pedidos_aprovacoes a where a.pedido_id = old.id) < 2 then
      raise exception 'Esta PP precisa de duas aprovações: a obrigatória e mais uma.' using errcode = '42501';
    end if;
    return new;
  end if;

  -- Devolvido
  if v_uid is not null then
    if not (v_uid = v_obrigatorio or v_uid = any (v_outros)) then
      raise exception 'Esta PP é decidida só pelos aprovadores dos Pagamentos Atrasados.' using errcode = '42501';
    end if;
    if exists (select 1 from public.comite_pedidos_aprovacoes a where a.pedido_id = old.id and a.aprovado_por = v_uid) then
      raise exception 'Você já aprovou esta PP.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
comment on function public.comite_pedido_guarda_dupla() is
  'Decisão 354: no pedido que pede duas, aprovado só com as duas vagas e devolvido só pelos escolhidos que ainda não aprovaram.';

drop trigger if exists trg_comite_pedidos_zz_dupla on public.comite_pedidos;
create trigger trg_comite_pedidos_zz_dupla
  before update on public.comite_pedidos
  for each row execute function public.comite_pedido_guarda_dupla();

-- ---------------------------------------------------------------------------
-- 7. A geração da PP no job com a regra
-- ---------------------------------------------------------------------------
-- Igual à de antes (20261027970001 e seguintes), com um ramo a mais logo
-- depois de achar o orçado: no job com a regra, não valem o "administrador
-- aprova direto", a chave da regra de PP, a linha vermelha nem a tolerância.
create or replace function public.pp_confere_orcado_na_geracao()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_orcado numeric;
  v_realizado numeric;
  v_devolvido numeric;
  v_linha_vermelha boolean;
  v_cfg public.comite_config;
  v_excesso numeric;
  v_dupla boolean;
begin
  if new.status = 'cancelada' then return new; end if;
  if tg_op = 'UPDATE' and new.status <> 'gerada'
     and old.status <> 'cancelada'
     and new.valor is not distinct from old.valor
     and new.item_realizado_id is not distinct from old.item_realizado_id
     and new.tenant_id is not distinct from old.tenant_id then return new; end if;

  perform 1 from public.jobs_itens_realizado
   where id = new.item_realizado_id and tenant_id = new.tenant_id for update;
  select o.total_orcado, o.linha_vermelha into v_orcado, v_linha_vermelha
    from public.jobs_itens_realizado r
    join public.jobs_itens_orcado o
      on o.id = r.job_item_orcado_id
      or (r.job_item_orcado_id is null and o.item_versao_id = r.item_id and o.job_id = r.job_id)
   where r.id = new.item_realizado_id and r.tenant_id = new.tenant_id
     and o.tenant_id = new.tenant_id;
  if v_orcado is null then
    raise exception 'Não foi possível conferir o orçado do item da PP.';
  end if;

  -- Decisão 354: o job de Pagamentos Atrasados com a regra ligada.
  v_dupla := exists (select 1 from public.comite_dupla_do_job(new.tenant_id, new.job_id));

  v_cfg := public.comite_regras(new.tenant_id);
  if not v_dupla then
    if v_cfg.admin_direto and public.is_tenant_admin(new.tenant_id) then return new; end if;
    if not v_cfg.pp_ligado then return new; end if;
    if v_linha_vermelha and not v_cfg.linhas_vermelhas then return new; end if;
  end if;

  select coalesce(sum(p.valor), 0) + new.valor into v_realizado
    from public.pedidos_compra p
   where p.item_realizado_id = new.item_realizado_id and p.tenant_id = new.tenant_id
     and p.id <> new.id and p.status <> 'cancelada';
  select coalesce(sum(pv.valor_devolvido), 0) into v_devolvido
    from public.pp_verba_prestacoes pv
    join public.pedidos_compra p on p.id = pv.pedido_compra_id
   where p.item_realizado_id = new.item_realizado_id and p.tenant_id = new.tenant_id
     and (p.status <> 'cancelada' or p.id = new.id) and pv.status = 'aprovada';
  v_excesso := round(v_realizado - v_devolvido, 2) - v_orcado;
  if v_excesso <= 0.005 then return new; end if;
  if not v_dupla
     and v_cfg.tolerancia_ligada
     and v_excesso <= v_cfg.tolerancia_valor + 0.005
     and v_excesso <= v_orcado * v_cfg.tolerancia_pct / 100 + 0.005 then
    return new;
  end if;
  if public.comite_pp_aprovada(new.tenant_id, new.id, new.valor) then return new; end if;
  raise exception 'Esta PP precisa passar por Aprovações: o realizado acumulado do item ultrapassa o orçado. Salve a PP a emitir e solicite a aprovação.' using errcode = '42501';
end;
$function$;
