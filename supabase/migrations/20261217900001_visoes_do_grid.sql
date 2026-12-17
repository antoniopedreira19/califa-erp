-- Visões do grid: as colunas, os filtros, a ordem e a exibição que cada pessoa
-- salva para uma lista do sistema (decisão 328, 17/12/2026, Gustavo).
--
-- Por que existe: em Contas a Pagar cada pessoa do time precisa de colunas
-- diferentes, e todas juntas não cabem na tela. A pessoa monta a "visão" dela,
-- dá um nome e volta a ela pelo seletor no topo da lista.
--
-- O que guarda:
--   * visoes_grid         uma linha por visão salva, de uma pessoa, numa tela;
--   * visoes_grid_padrao  qual visão abre primeiro, por pessoa e tela.
--
-- O que fica de fora, de propósito:
--   * as visões do sistema ("Em aberto", "Atrasados"…) moram no código: são
--     iguais para todos e ninguém edita. Por isso a visão padrão aponta OU para
--     uma visão salva OU para a chave de uma do sistema;
--   * compartilhar visão com o time: nesta versão a visão é só de quem criou;
--   * auditoria: é preferência de tela, não muda dado de negócio.
--
-- `tela` já nasce na tabela para outra lista poder usar o mesmo recurso sem
-- tabela nova. Hoje só existe 'contas_a_pagar'.
--
-- Só cria objeto novo: não toca em nenhuma tabela existente.

create table if not exists public.visoes_grid (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tela text not null check (tela in ('contas_a_pagar')),
  nome text not null check (char_length(btrim(nome)) between 1 and 40),
  -- Colunas na ordem, filtros, funil dos títulos, títulos por página e modo.
  -- O formato é conferido no servidor (zod) ao gravar e ao ler.
  config jsonb not null check (jsonb_typeof(config) = 'object' and octet_length(config::text) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.visoes_grid is
  'Visões salvas de uma lista (colunas, filtros, ordem e exibição). Cada pessoa só vê as suas. Decisão 328.';

-- Duas visões da mesma pessoa, na mesma tela, não repetem o nome. O índice
-- também serve a leitura da página (tenant + pessoa + tela).
create unique index if not exists visoes_grid_nome_unico
  on public.visoes_grid (tenant_id, user_id, tela, lower(btrim(nome)));
create index if not exists visoes_grid_user_id_idx on public.visoes_grid (user_id);

create table if not exists public.visoes_grid_padrao (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tela text not null check (tela in ('contas_a_pagar')),
  -- Excluiu a visão, a escolha sai junto e a lista volta a abrir em "Em aberto".
  visao_id uuid references public.visoes_grid(id) on delete cascade,
  visao_sistema text check (char_length(visao_sistema) between 1 and 40),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, user_id, tela),
  check (num_nonnulls(visao_id, visao_sistema) = 1)
);

comment on table public.visoes_grid_padrao is
  'A visão que abre primeiro em cada lista, por pessoa: uma salva (visao_id) ou uma do sistema (visao_sistema). Decisão 328.';

create index if not exists visoes_grid_padrao_visao_id_idx on public.visoes_grid_padrao (visao_id);
create index if not exists visoes_grid_padrao_user_id_idx on public.visoes_grid_padrao (user_id);

drop trigger if exists visoes_grid_updated_at on public.visoes_grid;
create trigger visoes_grid_updated_at before update on public.visoes_grid
  for each row execute function public.set_updated_at();
drop trigger if exists visoes_grid_padrao_updated_at on public.visoes_grid_padrao;
create trigger visoes_grid_padrao_updated_at before update on public.visoes_grid_padrao
  for each row execute function public.set_updated_at();

-- RLS: cada um só lê e mexe no que é seu, dentro do próprio tenant. Nem o
-- administrador vê a visão dos outros.
alter table public.visoes_grid enable row level security;
alter table public.visoes_grid_padrao enable row level security;

drop policy if exists visoes_grid_select on public.visoes_grid;
create policy visoes_grid_select on public.visoes_grid for select to authenticated
  using (user_id = (select auth.uid()) and tenant_id in (select public.current_tenant_ids()));
drop policy if exists visoes_grid_insert on public.visoes_grid;
create policy visoes_grid_insert on public.visoes_grid for insert to authenticated
  with check (user_id = (select auth.uid()) and tenant_id in (select public.current_tenant_ids()));
drop policy if exists visoes_grid_update on public.visoes_grid;
create policy visoes_grid_update on public.visoes_grid for update to authenticated
  using (user_id = (select auth.uid()) and tenant_id in (select public.current_tenant_ids()))
  with check (user_id = (select auth.uid()) and tenant_id in (select public.current_tenant_ids()));
drop policy if exists visoes_grid_delete on public.visoes_grid;
create policy visoes_grid_delete on public.visoes_grid for delete to authenticated
  using (user_id = (select auth.uid()) and tenant_id in (select public.current_tenant_ids()));

drop policy if exists visoes_grid_padrao_select on public.visoes_grid_padrao;
create policy visoes_grid_padrao_select on public.visoes_grid_padrao for select to authenticated
  using (user_id = (select auth.uid()) and tenant_id in (select public.current_tenant_ids()));
-- A subconsulta em visoes_grid passa pelo RLS de lá: só aponta para visão sua.
drop policy if exists visoes_grid_padrao_insert on public.visoes_grid_padrao;
create policy visoes_grid_padrao_insert on public.visoes_grid_padrao for insert to authenticated
  with check (
    user_id = (select auth.uid()) and tenant_id in (select public.current_tenant_ids())
    and (visao_id is null or exists (
      select 1 from public.visoes_grid v
      where v.id = visao_id and v.tenant_id = visoes_grid_padrao.tenant_id and v.tela = visoes_grid_padrao.tela))
  );
drop policy if exists visoes_grid_padrao_update on public.visoes_grid_padrao;
create policy visoes_grid_padrao_update on public.visoes_grid_padrao for update to authenticated
  using (user_id = (select auth.uid()) and tenant_id in (select public.current_tenant_ids()))
  with check (
    user_id = (select auth.uid()) and tenant_id in (select public.current_tenant_ids())
    and (visao_id is null or exists (
      select 1 from public.visoes_grid v
      where v.id = visao_id and v.tenant_id = visoes_grid_padrao.tenant_id and v.tela = visoes_grid_padrao.tela))
  );
drop policy if exists visoes_grid_padrao_delete on public.visoes_grid_padrao;
create policy visoes_grid_padrao_delete on public.visoes_grid_padrao for delete to authenticated
  using (user_id = (select auth.uid()) and tenant_id in (select public.current_tenant_ids()));

revoke all on public.visoes_grid, public.visoes_grid_padrao from anon, public;
grant select, insert, update, delete on public.visoes_grid, public.visoes_grid_padrao to authenticated;
