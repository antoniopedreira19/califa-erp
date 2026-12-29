-- PP negociada passa por Aprovações (decisão 366, revê a 364).
--
-- A PP parcelada com condição negociada com o fornecedor (decisão 364) ia
-- direto ao financeiro. Agora, com a regra ligada em Aprovações ›
-- Configurações, ela passa antes pelo Comitê, e só decide quem está na lista
-- escolhida ali (basta um). O administrador que gera a PP segue a regra
-- "administrador aprova direto" (`comite_config.admin_direto`). Depois da
-- aprovação, a PP segue ao financeiro como na 364: ele aprova o pagamento e
-- ajusta só a parcela em dia não útil.
--
-- O que esta migration cria ou muda:
--   1. A regra do tenant (`comite_negociada_config`) e a lista de quem aprova
--      (`comite_negociada_aprovadores`). Escreve-se só por
--      `salvar_negociada_do_comite`; nasce desligada, nada muda até alguém
--      ligar a regra na tela.
--   2. `comite_retrato_da_pp` passa a guardar, na PP negociada, as parcelas
--      (`parcelas_negociadas`): é a condição que o Comitê viu e aprovou.
--   3. Um gatilho em `comite_pedidos`: o pedido de PP negociada só é decidido
--      (aprovar ou devolver) por quem está na lista.
--   4. Um gatilho no envio ao financeiro (`gerada`/`rejeitada` →
--      `em_avaliacao`): a PP negociada só segue se as parcelas são as que o
--      Comitê aprovou. Mudou data, valor ou número de parcelas depois da
--      aprovação: pede Aprovações de novo (cancelar e refazer).
--   5. O evento `condicao_aprovada` no histórico da PP, gravado quando a PP
--      nasce de uma condição aprovada, com quem aprovou e quando.
--
-- Só aditiva: nenhuma linha existente muda. As PPs negociadas já enviadas
-- não passam pelo gatilho do envio (só a transição para `em_avaliacao`).

-- ---------------------------------------------------------------------------
-- 1. A regra e a lista de quem aprova
-- ---------------------------------------------------------------------------
create table if not exists public.comite_negociada_config (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  ligada boolean not null default false,
  atualizado_por uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.comite_negociada_config is
  'Decisão 366: a PP com condição negociada com o fornecedor passa por Aprovações. Uma linha por tenant; escreve-se por salvar_negociada_do_comite.';
create index if not exists idx_comite_negociada_config_atualizado_por on public.comite_negociada_config (atualizado_por);

drop trigger if exists trg_comite_negociada_config_updated_at on public.comite_negociada_config;
create trigger trg_comite_negociada_config_updated_at
  before update on public.comite_negociada_config
  for each row execute function public.set_updated_at();

create table if not exists public.comite_negociada_aprovadores (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
comment on table public.comite_negociada_aprovadores is
  'Decisão 366: quem aprova a PP com condição negociada (basta um). Só estes decidem o pedido; administrador fora da lista não.';
create index if not exists idx_comite_negociada_aprovadores_user on public.comite_negociada_aprovadores (user_id);

alter table public.comite_negociada_config enable row level security;
alter table public.comite_negociada_aprovadores enable row level security;

drop policy if exists comite_negociada_config_select on public.comite_negociada_config;
create policy comite_negociada_config_select on public.comite_negociada_config
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids()));

drop policy if exists comite_negociada_aprovadores_select on public.comite_negociada_aprovadores;
create policy comite_negociada_aprovadores_select on public.comite_negociada_aprovadores
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids()));

revoke all on public.comite_negociada_config from anon, authenticated;
revoke all on public.comite_negociada_aprovadores from anon, authenticated;
grant select on public.comite_negociada_config to authenticated;
grant select on public.comite_negociada_aprovadores to authenticated;

-- Quem aprova, com a regra ligada. Vazio: a regra não vale. Só lê.
create or replace function public.comite_negociada_aprovadores_ids(p_tenant_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array(
    select a.user_id
      from public.comite_negociada_aprovadores a
      join public.comite_negociada_config c on c.tenant_id = a.tenant_id and c.ligada
     where a.tenant_id = p_tenant_id
     order by a.created_at
  ), '{}');
$$;
comment on function public.comite_negociada_aprovadores_ids(uuid) is
  'Decisão 366: quem aprova a PP negociada, com a regra ligada; vazio quando a regra não vale. Só lê.';
revoke all on function public.comite_negociada_aprovadores_ids(uuid) from public, anon;
grant execute on function public.comite_negociada_aprovadores_ids(uuid) to authenticated;

create or replace function public.salvar_negociada_do_comite(
  p_tenant_id uuid,
  p_ligada boolean,
  p_aprovadores uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_lista uuid[] := coalesce(array(select distinct x from unnest(coalesce(p_aprovadores, '{}')) x where x is not null), '{}');
  v_pessoa uuid;
begin
  if v_uid is null or not public.pode_decidir_no_comite(p_tenant_id) then
    raise exception 'Só um membro de Aprovações altera as regras.' using errcode = '42501';
  end if;

  if p_ligada and cardinality(v_lista) = 0 then
    raise exception 'Escolha ao menos uma pessoa para aprovar a condição negociada.';
  end if;
  foreach v_pessoa in array v_lista loop
    if not exists (
      select 1 from public.comite_membros m where m.tenant_id = p_tenant_id and m.user_id = v_pessoa
    ) then
      raise exception 'Quem aprova a condição negociada precisa ser membro de Aprovações.';
    end if;
  end loop;

  insert into public.comite_negociada_config as c (tenant_id, ligada, atualizado_por)
  values (p_tenant_id, p_ligada, v_uid)
  on conflict (tenant_id) do update
    set ligada = excluded.ligada,
        atualizado_por = excluded.atualizado_por;

  delete from public.comite_negociada_aprovadores a
   where a.tenant_id = p_tenant_id and not (a.user_id = any (v_lista));
  insert into public.comite_negociada_aprovadores (tenant_id, user_id)
  select p_tenant_id, x from unnest(v_lista) x
  on conflict do nothing;
end;
$$;
comment on function public.salvar_negociada_do_comite(uuid, boolean, uuid[]) is
  'Decisão 366: grava a regra da PP negociada. Só quem decide em Aprovações; quem aprova tem de ser membro.';
revoke all on function public.salvar_negociada_do_comite(uuid, boolean, uuid[]) from public, anon;
grant execute on function public.salvar_negociada_do_comite(uuid, boolean, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. O retrato da PP guarda as parcelas da condição negociada
-- ---------------------------------------------------------------------------
-- Igual à versão anterior, mais `parcelas_negociadas` quando a PP a emitir
-- tem condição negociada (decisão 364: `dados.condicao_negociada`).
create or replace function public.comite_retrato_da_pp(p_a_emitir_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
  v_a public.pedidos_compra_a_emitir;
  v_orcado numeric;
  v_planejado numeric;
  v_lv boolean;
  v_outras numeric;
  v_devolvido numeric;
  v_realizado numeric;
  v_retrato jsonb;
begin
  select * into v_a from public.pedidos_compra_a_emitir where id = p_a_emitir_id;
  if not found then return '{}'::jsonb; end if;
  select o.total_orcado, o.total_planejado, o.linha_vermelha into v_orcado, v_planejado, v_lv
    from public.jobs_itens_realizado r
    join public.jobs_itens_orcado o
      on o.id = r.job_item_orcado_id
      or (r.job_item_orcado_id is null and o.item_versao_id = r.item_id and o.job_id = r.job_id)
   where r.id = v_a.item_realizado_id and r.tenant_id = v_a.tenant_id and o.tenant_id = v_a.tenant_id;
  select coalesce(sum(p.valor), 0) into v_outras
    from public.pedidos_compra p
   where p.item_realizado_id = v_a.item_realizado_id and p.tenant_id = v_a.tenant_id
     and p.id <> v_a.id and p.status <> 'cancelada'
     and p.id is distinct from v_a.refaz_pp_id;
  select coalesce(sum(pv.valor_devolvido), 0) into v_devolvido
    from public.pp_verba_prestacoes pv
    join public.pedidos_compra p on p.id = pv.pedido_compra_id
   where p.item_realizado_id = v_a.item_realizado_id and p.tenant_id = v_a.tenant_id
     and p.status <> 'cancelada' and pv.status = 'aprovada';
  v_realizado := round(v_outras - v_devolvido + v_a.valor, 2);
  v_retrato := jsonb_build_object(
    'valor', v_a.valor,
    'orcado', coalesce(v_orcado, 0),
    'planejado', coalesce(v_planejado, 0),
    'ja_em_pps', round(v_outras - v_devolvido, 2),
    'realizado', v_realizado,
    'excesso', round(v_realizado - coalesce(v_orcado, 0), 2),
    'linha_vermelha', coalesce(v_lv, false)
  );
  if jsonb_typeof(v_a.dados -> 'condicao_negociada') = 'object'
     and jsonb_typeof(v_a.dados -> 'parcelas') = 'array' then
    v_retrato := v_retrato || jsonb_build_object('parcelas_negociadas', v_a.dados -> 'parcelas');
  end if;
  return v_retrato;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Só a lista decide o pedido da PP negociada
-- ---------------------------------------------------------------------------
-- Roda depois de `trg_comite_pedido_guarda` (que confere que é membro) e
-- antes de `trg_comite_pedidos_zz_dupla`. Olha o retrato do envio
-- (`old.snapshot`): é ele que diz se o pedido é de condição negociada.
create or replace function public.comite_pedido_guarda_negociada()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_lista uuid[];
begin
  if old.status <> 'pendente' or new.status not in ('aprovado', 'devolvido')
     or old.tipo <> 'pp' or not (coalesce(old.snapshot, '{}'::jsonb) ? 'parcelas_negociadas') then
    return new;
  end if;
  v_lista := public.comite_negociada_aprovadores_ids(old.tenant_id);
  if cardinality(v_lista) = 0 then
    return new;
  end if;
  if v_uid is not null and not (v_uid = any (v_lista)) then
    raise exception 'Só quem está na lista da condição negociada decide esta PP.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_comite_pedidos_zy_negociada on public.comite_pedidos;
create trigger trg_comite_pedidos_zy_negociada
  before update on public.comite_pedidos
  for each row execute function public.comite_pedido_guarda_negociada();

-- ---------------------------------------------------------------------------
-- 4. O envio confere que as parcelas são as aprovadas
-- ---------------------------------------------------------------------------
-- Duas listas de parcelas ({data_vencimento, valor}, na ordem) são a mesma
-- condição? Só lê.
create or replace function public.parcelas_negociadas_iguais(p_a jsonb, p_b jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  with a as (
    select e.ordem::int as numero, (e.p ->> 'data_vencimento')::date as data_vencimento, round((e.p ->> 'valor')::numeric, 2) as valor
      from jsonb_array_elements(case when jsonb_typeof(p_a) = 'array' then p_a else '[]'::jsonb end) with ordinality as e(p, ordem)
  ),
  b as (
    select e.ordem::int as numero, (e.p ->> 'data_vencimento')::date as data_vencimento, round((e.p ->> 'valor')::numeric, 2) as valor
      from jsonb_array_elements(case when jsonb_typeof(p_b) = 'array' then p_b else '[]'::jsonb end) with ordinality as e(p, ordem)
  )
  select (select count(*) from a) > 0
     and not exists (
       (select numero, data_vencimento, valor from a except select numero, data_vencimento, valor from b)
       union all
       (select numero, data_vencimento, valor from b except select numero, data_vencimento, valor from a)
     );
$$;
revoke all on function public.parcelas_negociadas_iguais(jsonb, jsonb) from public, anon;
grant execute on function public.parcelas_negociadas_iguais(jsonb, jsonb) to authenticated;

-- O pedido aprovado em Aprovações com esta condição negociada, para a PP a
-- emitir (ou a PP que ela refaz, como em `comite_pp_aprovada`). Null: não
-- há. Usado no gerar (as parcelas do formulário) e no envio (as gravadas).
-- Só lê.
create or replace function public.comite_pedido_negociado_aprovado(p_tenant_id uuid, p_a_emitir_id uuid, p_parcelas jsonb)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid := p_a_emitir_id;
  v_passos integer := 0;
  v_pedido uuid;
begin
  while v_id is not null and v_passos < 30 loop
    select p.id into v_pedido
      from public.comite_pedidos p
     where p.tenant_id = p_tenant_id and p.tipo = 'pp' and p.pp_a_emitir_id = v_id
       and p.status = 'aprovado'
       and p.snapshot ? 'parcelas_negociadas'
       and public.parcelas_negociadas_iguais(p.snapshot -> 'parcelas_negociadas', p_parcelas)
     order by p.decidido_em desc
     limit 1;
    if v_pedido is not null then
      return v_pedido;
    end if;
    select a.refaz_pp_id into v_id
      from public.pedidos_compra_a_emitir a
     where a.id = v_id and a.tenant_id = p_tenant_id;
    if not found then v_id := null; end if;
    v_passos := v_passos + 1;
  end loop;
  return null;
end;
$$;
comment on function public.comite_pedido_negociado_aprovado(uuid, uuid, jsonb) is
  'Decisão 366: o pedido aprovado em Aprovações com estas parcelas negociadas; segue a cadeia do refazer. Null: não há. Só lê.';
revoke all on function public.comite_pedido_negociado_aprovado(uuid, uuid, jsonb) from public, anon;
grant execute on function public.comite_pedido_negociado_aprovado(uuid, uuid, jsonb) to authenticated;

create or replace function public.pp_confere_negociada_no_envio()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cfg public.comite_config;
begin
  if not new.condicao_negociada then
    return new;
  end if;
  if cardinality(public.comite_negociada_aprovadores_ids(new.tenant_id)) = 0 then
    return new;
  end if;
  -- Administrador aprova direto: vale quem gerou a PP.
  v_cfg := public.comite_regras(new.tenant_id);
  if v_cfg.admin_direto and exists (
    select 1
      from public.tenant_members tm
      join public.profiles pr on pr.id = tm.user_id
     where tm.tenant_id = new.tenant_id and tm.user_id = new.emitida_por
       and tm.status = 'ativo' and tm.role = 'administrador' and pr.ativo
  ) then
    return new;
  end if;
  if public.comite_pedido_negociado_aprovado(
       new.tenant_id, new.id,
       (select coalesce(jsonb_agg(jsonb_build_object('data_vencimento', pc.data_vencimento, 'valor', pc.valor) order by pc.numero), '[]'::jsonb)
          from public.pedidos_compra_parcelas pc
         where pc.pedido_compra_id = new.id)
     ) is not null then
    return new;
  end if;
  raise exception 'A condição negociada desta PP precisa da aprovação em Aprovações com estas datas e valores. Se mudou depois da aprovação, cancele e refaça a PP para pedir de novo.' using errcode = '42501';
end;
$$;

drop trigger if exists trg_pp_confere_negociada_no_envio on public.pedidos_compra;
create trigger trg_pp_confere_negociada_no_envio
  before update of status on public.pedidos_compra
  for each row
  when (new.status = 'em_avaliacao'::pp_status and old.status in ('gerada'::pp_status, 'rejeitada'::pp_status))
  execute function public.pp_confere_negociada_no_envio();

-- ---------------------------------------------------------------------------
-- 5. O histórico da PP registra quem aprovou a condição
-- ---------------------------------------------------------------------------
alter table public.pedidos_compra_eventos drop constraint if exists pedidos_compra_eventos_evento_check;
alter table public.pedidos_compra_eventos add constraint pedidos_compra_eventos_evento_check
  check (evento = any (array[
    'emitida', 'urgente', 'urgencia_retirada', 'fora_do_cadastro', 'enviada', 'envio_desfeito',
    'rejeitada', 'reenviada', 'aprovada', 'aprovacao_desfeita', 'reprovada', 'paga', 'baixa_desfeita',
    'cancelada', 'prestacao_enviada', 'prestacao_reenviada', 'prestacao_reprovada', 'prestacao_aprovada',
    'nf_corrigida', 'editada', 'emissora_trocada', 'nota_anexada', 'nota_conferida',
    'prestacao_envio_cancelado', 'rejeicao_desfeita', 'condicao_aprovada'
  ]::text[]));

-- Quando a PP nasce de uma condição aprovada em Aprovações, o histórico
-- ganha a aprovação com quem decidiu e quando (antes do "emitida").
create or replace function public.pp_registra_condicao_aprovada()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ped record;
  v_id uuid := new.id;
  v_passos integer := 0;
begin
  if not new.condicao_negociada then
    return null;
  end if;
  while v_id is not null and v_passos < 30 loop
    select p.decidido_por, p.decidido_em into v_ped
      from public.comite_pedidos p
     where p.tenant_id = new.tenant_id and p.tipo = 'pp' and p.pp_a_emitir_id = v_id
       and p.status = 'aprovado' and p.snapshot ? 'parcelas_negociadas'
     order by p.decidido_em desc
     limit 1;
    if found then
      insert into public.pedidos_compra_eventos (tenant_id, pedido_compra_id, evento, por, em)
      values (new.tenant_id, new.id, 'condicao_aprovada', v_ped.decidido_por, v_ped.decidido_em);
      return null;
    end if;
    select a.refaz_pp_id into v_id
      from public.pedidos_compra_a_emitir a
     where a.id = v_id and a.tenant_id = new.tenant_id;
    if not found then v_id := null; end if;
    v_passos := v_passos + 1;
  end loop;
  return null;
end;
$$;

drop trigger if exists trg_pp_registra_condicao_aprovada on public.pedidos_compra;
create trigger trg_pp_registra_condicao_aprovada
  after insert on public.pedidos_compra
  for each row execute function public.pp_registra_condicao_aprovada();
