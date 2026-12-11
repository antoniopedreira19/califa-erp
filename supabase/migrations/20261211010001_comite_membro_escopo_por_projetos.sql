-- Decisão 306: Comitê de Aprovações — escopo por projetos (11/12/2026).
--
-- Refina a decisão 223. Um membro do Comitê pode ter escopo 'todos' (padrão,
-- comportamento atual) ou 'projetos' (vê e decide APENAS pedidos cujo projeto
-- está na sua lista de projetos autorizados).
--
-- Peças adicionadas nesta migration:
--   1. comite_membros.escopo  — coluna text com check ('todos'|'projetos').
--   2. comite_membros_projetos — lista de projetos por membro restrito.
--   3. comite_pedidos.projeto_id — coluna denormalizada, preenchida por trigger.
--   4. Trigger trg_comite_pedidos_set_projeto — resolve projeto_id no INSERT.
--   5. equipe_do_usuario(uuid, uuid) — projetos em que o user é parte da equipe.
--   6. pode_decidir_no_comite / is_comite_membro reescritas com escopo.
--   7. comite_pedidos_select reescrita para usar projeto_id denormalizado.
--   8. comite_pedido_guarda — chamada de pode_decidir_no_comite passa old.id.
--   9. editar_escopo_membro_comite — RPC transacional (Task 3 chama).
--
-- Aditiva: sem remoção de dado existente. Backfill de projeto_id nos 162
-- pedidos existentes antes de setar NOT NULL.

begin;

-- ---------------------------------------------------------------------------
-- 1. comite_membros: coluna escopo
-- ---------------------------------------------------------------------------

alter table public.comite_membros
  add column escopo text not null default 'todos'
    check (escopo in ('todos', 'projetos'));

create index idx_comite_membros_escopo
  on public.comite_membros(tenant_id, escopo);

-- ---------------------------------------------------------------------------
-- 2. Tabela comite_membros_projetos
-- ---------------------------------------------------------------------------

create table public.comite_membros_projetos (
  membro_id  uuid not null references public.comite_membros(id) on delete cascade,
  projeto_id uuid not null references public.projetos(id)       on delete cascade,
  tenant_id  uuid not null references public.tenants(id)        on delete cascade,
  created_at timestamptz not null default now(),
  primary key (membro_id, projeto_id)
);

create index idx_comite_membros_projetos_tenant_projeto
  on public.comite_membros_projetos(tenant_id, projeto_id);
create index idx_comite_membros_projetos_projeto
  on public.comite_membros_projetos(projeto_id);

-- RLS
alter table public.comite_membros_projetos enable row level security;

revoke all on public.comite_membros_projetos from anon;
grant select, insert, delete on public.comite_membros_projetos to authenticated;

-- SELECT: qualquer membro do tenant pode ver (mostra a configuração de escopo)
create policy comite_membros_projetos_select
  on public.comite_membros_projetos for select to authenticated
  using (public.is_tenant_member(tenant_id));

-- INSERT/DELETE criadas na seção 6b, depois que pode_decidir_no_comite é recriada.

-- ---------------------------------------------------------------------------
-- 3. comite_pedidos: coluna projeto_id denormalizada
-- ---------------------------------------------------------------------------

alter table public.comite_pedidos
  add column projeto_id uuid references public.projetos(id);

create index idx_comite_pedidos_projeto
  on public.comite_pedidos(projeto_id);

-- ---------------------------------------------------------------------------
-- 4. Função de resolução de projeto e trigger de preenchimento
-- ---------------------------------------------------------------------------

-- Resolve o projeto_id de um pedido a partir de orcamento_id (versao)
-- ou job_id (pp). Usada tanto no trigger de INSERT quanto no backfill.
create or replace function public.comite_pedidos_resolve_projeto(p_pedido public.comite_pedidos)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case p_pedido.tipo
    when 'versao' then
      (select o.projeto_id from public.orcamentos o
        where o.id = p_pedido.orcamento_id and o.tenant_id = p_pedido.tenant_id)
    when 'pp' then
      (select j.projeto_id from public.jobs j
        where j.id = p_pedido.job_id and j.tenant_id = p_pedido.tenant_id)
    else null
  end;
$$;

create or replace function public.comite_pedidos_set_projeto()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.projeto_id := public.comite_pedidos_resolve_projeto(new);
  if new.projeto_id is null and new.tipo in ('versao', 'pp') then
    raise exception 'pedido sem orcamento nem job: nao foi possivel determinar o projeto_id do pedido tipo ''%''', new.tipo;
  end if;
  return new;
end;
$$;

create trigger trg_comite_pedidos_set_projeto
  before insert on public.comite_pedidos
  for each row execute function public.comite_pedidos_set_projeto();

-- ---------------------------------------------------------------------------
-- 4b. Backfill dos 162 pedidos existentes
-- O trigger comite_pedido_guarda (UPDATE) rejeita pedidos já encerrados,
-- então desativamos ele temporariamente durante o backfill de projeto_id.
-- ---------------------------------------------------------------------------

alter table public.comite_pedidos disable trigger trg_comite_pedido_guarda;

update public.comite_pedidos p
   set projeto_id = public.comite_pedidos_resolve_projeto(p)
 where projeto_id is null;

alter table public.comite_pedidos enable trigger trg_comite_pedido_guarda;

alter table public.comite_pedidos alter column projeto_id set not null;

-- ---------------------------------------------------------------------------
-- 5. equipe_do_usuario
-- ---------------------------------------------------------------------------

-- Retorna os UUIDs de projetos em que p_user_id faz parte da Equipe:
--   - criador do projeto (projetos.created_by)
--   - GP responsável (projeto_responsaveis.papel = 'gp')
--   - acréscimo manual de equipe (projeto_responsaveis.papel = 'equipe')
--   - produtor de qualquer orçamento do projeto (orcamentos.produtor_id)
-- Guard de tenant: só projetos do tenant do membro.
create or replace function public.equipe_do_usuario(p_user_id uuid, p_tenant_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- Criador do projeto
  select id from public.projetos
   where tenant_id = p_tenant_id and created_by = p_user_id
  union
  -- GP ou acréscimo de equipe em projeto_responsaveis
  select pr.projeto_id from public.projeto_responsaveis pr
   where pr.tenant_id = p_tenant_id and pr.profile_id = p_user_id
  union
  -- Produtor de orçamento do projeto
  select o.projeto_id from public.orcamentos o
   where o.tenant_id = p_tenant_id and o.produtor_id = p_user_id;
$$;

-- ---------------------------------------------------------------------------
-- 6. Reescrever pode_decidir_no_comite e is_comite_membro com escopo
--    Postgres não suporta sobrecarga por default: dropar e recriar.
--    pode_decidir_no_comite(uuid) tem 4 políticas dependentes que serão
--    recriadas logo abaixo, por isso CASCADE.
-- ---------------------------------------------------------------------------

drop function if exists public.is_comite_membro(uuid);
drop function if exists public.pode_decidir_no_comite(uuid) cascade;

-- is_comite_membro: verdadeiro quando o usuário é membro ativo do Comitê E
--   tem cobertura sobre o pedido (se p_pedido_id fornecido):
--   - escopo 'todos': sempre cobre
--   - escopo 'projetos': cobre se o pedido.projeto_id está na sua lista
-- Se p_pedido_id é null, basta ser membro (usado para verificar acesso ao módulo).
create or replace function public.is_comite_membro(
  p_tenant_id uuid,
  p_pedido_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.comite_membros m
      join public.tenant_members tm on tm.user_id = m.user_id and tm.tenant_id = m.tenant_id
      join public.profiles pr on pr.id = m.user_id
     where m.tenant_id = p_tenant_id
       and m.user_id = (select auth.uid())
       and tm.status = 'ativo'
       and tm.role <> 'freelancer'
       and pr.ativo = true
       and (
         -- Sem pedido: basta ser membro
         p_pedido_id is null
         -- Escopo todos: sempre autorizado
         or m.escopo = 'todos'
         -- Escopo projetos: o projeto do pedido deve estar na lista do membro
         or (
           m.escopo = 'projetos'
           and exists (
             select 1
               from public.comite_pedidos cp
               join public.comite_membros_projetos cmp
                 on cmp.membro_id = m.id
                and cmp.projeto_id = cp.projeto_id
              where cp.id = p_pedido_id
                and cp.tenant_id = p_tenant_id
           )
         )
       )
  );
$$;

-- pode_decidir_no_comite: admin direto; ou membro com cobertura.
create or replace function public.pode_decidir_no_comite(
  p_tenant_id uuid,
  p_pedido_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_tenant_admin(p_tenant_id)
      or public.is_comite_membro(p_tenant_id, p_pedido_id);
$$;

-- ---------------------------------------------------------------------------
-- 6b. Recriar as 4 políticas que foram eliminadas pelo CASCADE
--     (comite_config_insert, comite_config_update, comite_membros_insert,
--      comite_membros_delete — todas chamam pode_decidir_no_comite(tenant_id)
--      que agora funciona com o segundo arg em default null)
-- ---------------------------------------------------------------------------

create policy comite_config_insert on public.comite_config for insert to authenticated
  with check (public.pode_decidir_no_comite(tenant_id));

create policy comite_config_update on public.comite_config for update to authenticated
  using (public.pode_decidir_no_comite(tenant_id))
  with check (public.pode_decidir_no_comite(tenant_id));

create policy comite_membros_insert on public.comite_membros for insert to authenticated
  with check (public.pode_decidir_no_comite(tenant_id));

create policy comite_membros_delete on public.comite_membros for delete to authenticated
  using (public.pode_decidir_no_comite(tenant_id));

-- comite_membros_projetos: políticas INSERT/DELETE (vinculadas à função nova)
create policy comite_membros_projetos_insert
  on public.comite_membros_projetos for insert to authenticated
  with check (public.pode_decidir_no_comite(tenant_id));

create policy comite_membros_projetos_delete
  on public.comite_membros_projetos for delete to authenticated
  using (public.pode_decidir_no_comite(tenant_id));

-- ---------------------------------------------------------------------------
-- 7. Reescrever policy comite_pedidos_select com projeto_id denormalizado
--    (escopo por projetos: membro 'projetos' vê só pedidos do seu escopo)
-- ---------------------------------------------------------------------------

drop policy if exists comite_pedidos_select on public.comite_pedidos;

create policy comite_pedidos_select on public.comite_pedidos for select to authenticated
  using (
    -- Deve ser membro do tenant e não freelancer
    (tenant_id in (select public.current_tenant_ids()))
    and (select public.session_role()) <> 'freelancer'
    and (
      -- Admin vê tudo
      public.is_tenant_admin(tenant_id)
      -- Membro com escopo 'todos' vê tudo
      or exists (
        select 1 from public.comite_membros m
         where m.tenant_id = comite_pedidos.tenant_id
           and m.user_id = (select auth.uid())
           and m.escopo = 'todos'
      )
      -- Membro com escopo 'projetos' vê só pedidos do seu escopo
      or exists (
        select 1
          from public.comite_membros m
          join public.comite_membros_projetos cmp on cmp.membro_id = m.id
         where m.tenant_id = comite_pedidos.tenant_id
           and m.user_id = (select auth.uid())
           and m.escopo = 'projetos'
           and cmp.projeto_id = comite_pedidos.projeto_id
      )
      -- Quem enviou sempre vê o próprio pedido
      or enviado_por = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- 8. Reescrever comite_pedido_guarda: pode_decidir_no_comite(old.tenant_id, old.id)
-- ---------------------------------------------------------------------------

create or replace function public.comite_pedido_guarda()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lim record;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pendente' then
      raise exception 'O pedido ao Comitê nasce pendente.';
    end if;
    if (select auth.uid()) is not null then
      new.enviado_por := (select auth.uid());
    end if;
    new.enviado_em := now();
    new.decidido_por := null;
    new.decidido_em := null;
    new.comentario := null;
    if new.tipo = 'versao' then
      select v.orcamento_id into new.orcamento_id
        from public.versoes_orcamento v
       where v.id = new.versao_orcamento_id and v.tenant_id = new.tenant_id;
      if new.orcamento_id is null then
        raise exception 'Versão não encontrada.';
      end if;
      select l.itens_acima, l.resultado_geral into v_lim
        from public.versao_limites(new.versao_orcamento_id) l;
      new.snapshot := jsonb_build_object('itens_acima', v_lim.itens_acima, 'resultado_geral', v_lim.resultado_geral);
    else
      select a.job_id, a.item_realizado_id into new.job_id, new.item_realizado_id
        from public.pedidos_compra_a_emitir a
       where a.id = new.pp_a_emitir_id and a.tenant_id = new.tenant_id and a.excluida_em is null and a.pp_id is null;
      if new.job_id is null then
        raise exception 'PP a emitir não encontrada.';
      end if;
      new.snapshot := public.comite_retrato_da_pp(new.pp_a_emitir_id);
    end if;
    return new;
  end if;

  -- UPDATE: só sai de pendente, e o alvo não muda.
  if old.status <> 'pendente' then
    raise exception 'Este pedido ao Comitê já foi encerrado.' using errcode = '42501';
  end if;
  if new.tenant_id <> old.tenant_id or new.tipo <> old.tipo
     or new.versao_orcamento_id is distinct from old.versao_orcamento_id
     or new.orcamento_id is distinct from old.orcamento_id
     or new.pp_a_emitir_id is distinct from old.pp_a_emitir_id
     or new.job_id is distinct from old.job_id
     or new.item_realizado_id is distinct from old.item_realizado_id
     or new.enviado_por <> old.enviado_por or new.enviado_em <> old.enviado_em
     or new.motivo <> old.motivo then
    raise exception 'O pedido ao Comitê não pode ser alterado.' using errcode = '42501';
  end if;

  if new.status = 'cancelado' then
    new.decidido_por := null;
    new.decidido_em := null;
    new.snapshot := old.snapshot;
  elsif new.status in ('aprovado', 'devolvido') then
    -- Decisão 306: passa old.id para verificar cobertura de escopo
    if (select auth.uid()) is not null and not public.pode_decidir_no_comite(old.tenant_id, old.id) then
      raise exception 'Só um membro do Comitê de Aprovações decide este pedido.' using errcode = '42501';
    end if;
    new.decidido_por := coalesce((select auth.uid()), new.decidido_por);
    new.decidido_em := now();
    if old.tipo = 'versao' then
      select l.itens_acima, l.resultado_geral into v_lim
        from public.versao_limites(old.versao_orcamento_id) l;
      new.snapshot := jsonb_build_object('itens_acima', v_lim.itens_acima, 'resultado_geral', v_lim.resultado_geral);
    else
      new.snapshot := public.comite_retrato_da_pp(old.pp_a_emitir_id);
    end if;
  elsif new.status = 'pendente' then
    new.snapshot := old.snapshot;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. RPC transacional editar_escopo_membro_comite
-- ---------------------------------------------------------------------------

create or replace function public.editar_escopo_membro_comite(
  p_membro_id  uuid,
  p_escopo     text,
  p_projeto_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_membro public.comite_membros;
  v_pid    uuid;
begin
  -- Validação de parâmetro
  if p_escopo not in ('todos', 'projetos') then
    raise exception 'Valor inválido para escopo: %. Use ''todos'' ou ''projetos''.', p_escopo;
  end if;

  -- Garantia de coerência: escopo 'projetos' com lista vazia não faz sentido
  if p_escopo = 'projetos' and (p_projeto_ids is null or cardinality(p_projeto_ids) = 0) then
    raise exception 'Escopo ''projetos'' exige ao menos um projeto na lista.';
  end if;

  -- Bloqueia a linha do membro para evitar concorrência
  select * into v_membro
    from public.comite_membros
   where id = p_membro_id
   for update;

  if not found then
    raise exception 'Membro do Comitê não encontrado: %', p_membro_id;
  end if;

  -- Autorização: quem chama deve poder decidir neste tenant
  if not public.pode_decidir_no_comite(v_membro.tenant_id) then
    raise exception 'Sem permissão para editar o escopo deste membro.' using errcode = '42501';
  end if;

  -- Atualiza escopo
  update public.comite_membros
     set escopo = p_escopo
   where id = p_membro_id;

  -- Limpa projetos existentes
  delete from public.comite_membros_projetos
   where membro_id = p_membro_id;

  -- Insere novos projetos (apenas quando escopo = 'projetos')
  if p_escopo = 'projetos' then
    foreach v_pid in array p_projeto_ids loop
      insert into public.comite_membros_projetos (membro_id, projeto_id, tenant_id)
      values (p_membro_id, v_pid, v_membro.tenant_id)
      on conflict (membro_id, projeto_id) do nothing;
    end loop;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. REVOKE/GRANT nas funções novas/reescritas
-- ---------------------------------------------------------------------------

-- Funções reescritas (is_comite_membro e pode_decidir_no_comite agora com 2 args)
revoke all on function public.is_comite_membro(uuid, uuid) from public, anon;
revoke all on function public.pode_decidir_no_comite(uuid, uuid) from public, anon;
grant execute on function public.is_comite_membro(uuid, uuid) to authenticated;
grant execute on function public.pode_decidir_no_comite(uuid, uuid) to authenticated;

-- Funções novas
revoke all on function public.equipe_do_usuario(uuid, uuid) from public, anon;
revoke all on function public.comite_pedidos_resolve_projeto(public.comite_pedidos) from public, anon, authenticated;
revoke all on function public.comite_pedidos_set_projeto() from public, anon, authenticated;
revoke all on function public.editar_escopo_membro_comite(uuid, text, uuid[]) from public, anon;
grant execute on function public.equipe_do_usuario(uuid, uuid) to authenticated;
grant execute on function public.editar_escopo_membro_comite(uuid, text, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 11. audit_log: sem CHECK constraint encontrada — nenhuma ação necessária
--     (verificado em Step 1.1; 'comite.membro.escopo_alterado' será registrado
--     dinamicamente pela action da Task 3)
-- ---------------------------------------------------------------------------

commit;
