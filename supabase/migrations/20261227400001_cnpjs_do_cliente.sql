-- Vários CNPJs por cliente (decisão 362, Tiago, 27/12/2026).
--
-- Filial e subsidiária são o MESMO cliente, com outro CNPJ. Até aqui o
-- cadastro só guardava um (`clientes.cnpj`), e quem mandava a nota para
-- outro precisava saber o número e digitar.
--
-- O que esta migration cria:
--   * `cliente_cnpjs`: os OUTROS CNPJs do cliente, com o nome da filial ou
--     subsidiária. O principal continua em `clientes.cnpj`.
--   * a trava: CNPJ que já recebeu nota neste cliente não é excluído nem
--     troca de número, só fica inativo. Fica no banco porque a leitura de
--     `faturamentos` depende da empresa de quem está logado, e a tela
--     sozinha poderia não enxergar a nota.
--   * duas leituras para o cadastro: quais CNPJs do cliente já têm nota, e de
--     quem mais é um CNPJ digitado.
--
-- O que fica de fora, de propósito:
--   * o job NÃO guarda CNPJ. A abertura continua como é, e o job segue
--     vinculado ao cliente. O CNPJ escolhido vive na nota, onde já vivia
--     (`jobs_envio_faturamento_notas.cnpj` e `faturamentos.cnpj_tomador`).
--   * nenhum backfill: os CNPJs são cadastrados pela tela.
--   * o mesmo CNPJ pode estar em dois clientes ("Usar nos dois"), por isso a
--     unicidade é por cliente, não por tenant.

create table if not exists public.cliente_cnpjs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  cnpj text not null,
  nome text not null,
  ativo boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_cliente_cnpj_digitos check (cnpj ~ '^[0-9]{14}$'),
  constraint chk_cliente_cnpj_nome check (length(trim(both from nome)) > 0),
  constraint uniq_cliente_cnpj unique (cliente_id, cnpj)
);

comment on table public.cliente_cnpjs is
  'Os outros CNPJs do cliente (filiais e subsidiárias), para a nota sair em um deles. O principal fica em clientes.cnpj. Decisão 362.';

create index if not exists idx_cliente_cnpjs_tenant_cnpj on public.cliente_cnpjs (tenant_id, cnpj);

-- ---------------------------------------------------------------------------
-- Já saiu nota para este CNPJ neste cliente? Conta a nota pedida no envio
-- para faturamento e a nota emitida (a cancelada também: ela existiu).
-- ---------------------------------------------------------------------------
create or replace function public.cliente_cnpj_tem_nota(p_cliente_id uuid, p_cnpj text)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select exists (
           select 1
             from public.faturamentos f
            where f.cliente_id = p_cliente_id
              and f.cnpj_tomador = p_cnpj)
      or exists (
           select 1
             from public.jobs j
             join public.jobs_envio_faturamento_notas n on n.job_id = j.id
            where j.cliente_id = p_cliente_id
              and n.cnpj = p_cnpj);
$function$;

-- Só a trava e a leitura abaixo a chamam.
revoke all on function public.cliente_cnpj_tem_nota(uuid, text) from public, anon, authenticated;

create or replace function public.protege_cliente_cnpj()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if tg_op = 'DELETE' then
    if public.cliente_cnpj_tem_nota(old.cliente_id, old.cnpj) then
      raise exception 'cliente_cnpj_com_nota';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if new.cliente_id is distinct from old.cliente_id or new.tenant_id is distinct from old.tenant_id then
      raise exception 'cliente_cnpj_nao_muda_de_cliente';
    end if;
    if new.cnpj is distinct from old.cnpj and public.cliente_cnpj_tem_nota(old.cliente_id, old.cnpj) then
      raise exception 'cliente_cnpj_com_nota';
    end if;
  end if;

  -- O CNPJ é do tenant do cliente, e não repete o principal dele.
  if not exists (
       select 1 from public.clientes c
        where c.id = new.cliente_id and c.tenant_id = new.tenant_id) then
    raise exception 'cliente_cnpj_de_outro_tenant';
  end if;
  if (tg_op = 'INSERT' or new.cnpj is distinct from old.cnpj)
     and exists (select 1 from public.clientes c where c.id = new.cliente_id and c.cnpj = new.cnpj) then
    raise exception 'cliente_cnpj_igual_ao_principal';
  end if;
  return new;
end;
$function$;

revoke all on function public.protege_cliente_cnpj() from public, anon, authenticated;

drop trigger if exists trg_cliente_cnpjs_protege on public.cliente_cnpjs;
create trigger trg_cliente_cnpjs_protege
  before insert or update or delete on public.cliente_cnpjs
  for each row execute function public.protege_cliente_cnpj();

drop trigger if exists trg_cliente_cnpjs_updated_at on public.cliente_cnpjs;
create trigger trg_cliente_cnpjs_updated_at
  before update on public.cliente_cnpjs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: quem é do tenant lê (o envio para faturamento é da produção); quem
-- edita cadastro de cliente grava, os mesmos papéis de
-- `cadastros.clientes.editar`.
-- ---------------------------------------------------------------------------
alter table public.cliente_cnpjs enable row level security;

drop policy if exists cliente_cnpjs_select on public.cliente_cnpjs;
create policy cliente_cnpjs_select on public.cliente_cnpjs
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids()));

drop policy if exists cliente_cnpjs_insert on public.cliente_cnpjs;
create policy cliente_cnpjs_insert on public.cliente_cnpjs
  for insert to authenticated
  with check (
    tenant_id in (select public.current_tenant_ids_com_papel('administrador'))
    or tenant_id in (select public.current_tenant_ids_com_papel('financeiro'))
    or tenant_id in (select public.current_tenant_ids_com_papel('gerente_producao'))
  );

drop policy if exists cliente_cnpjs_update on public.cliente_cnpjs;
create policy cliente_cnpjs_update on public.cliente_cnpjs
  for update to authenticated
  using (
    tenant_id in (select public.current_tenant_ids_com_papel('administrador'))
    or tenant_id in (select public.current_tenant_ids_com_papel('financeiro'))
    or tenant_id in (select public.current_tenant_ids_com_papel('gerente_producao'))
  )
  with check (
    tenant_id in (select public.current_tenant_ids_com_papel('administrador'))
    or tenant_id in (select public.current_tenant_ids_com_papel('financeiro'))
    or tenant_id in (select public.current_tenant_ids_com_papel('gerente_producao'))
  );

drop policy if exists cliente_cnpjs_delete on public.cliente_cnpjs;
create policy cliente_cnpjs_delete on public.cliente_cnpjs
  for delete to authenticated
  using (
    tenant_id in (select public.current_tenant_ids_com_papel('administrador'))
    or tenant_id in (select public.current_tenant_ids_com_papel('financeiro'))
    or tenant_id in (select public.current_tenant_ids_com_papel('gerente_producao'))
  );

revoke all on public.cliente_cnpjs from anon;
revoke all on public.cliente_cnpjs from authenticated;
grant select, insert, update, delete on public.cliente_cnpjs to authenticated;

-- ---------------------------------------------------------------------------
-- Os outros CNPJs deste cliente que já receberam nota: a tela troca a
-- lixeira pelo inativar.
-- ---------------------------------------------------------------------------
create or replace function public.cliente_cnpjs_com_nota(p_cliente_id uuid)
returns setof text
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select cc.cnpj
    from public.cliente_cnpjs cc
   where cc.cliente_id = p_cliente_id
     and cc.tenant_id in (select public.current_tenant_ids())
     and public.cliente_cnpj_tem_nota(cc.cliente_id, cc.cnpj);
$function$;

revoke all on function public.cliente_cnpjs_com_nota(uuid) from public, anon;
grant execute on function public.cliente_cnpjs_com_nota(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- De quem mais é este CNPJ, entre os clientes ativos. As contagens dizem se
-- o outro cadastro pode vir para cá (nenhum job, nota nem orçamento) ou se o
-- CNPJ fica nos dois. São contagens do tenant inteiro, não só das empresas
-- de quem está logado.
-- ---------------------------------------------------------------------------
create or replace function public.dono_do_cnpj(p_tenant_id uuid, p_cnpj text, p_exceto uuid default null)
returns table (id uuid, nome text, principal boolean, jobs integer, notas integer, orcamentos integer)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select c.id,
         c.nome_fantasia,
         (c.cnpj = p_cnpj) is true,
         (select count(*)::integer from public.jobs j where j.cliente_id = c.id),
         (select count(*)::integer from public.faturamentos f where f.cliente_id = c.id),
         (select count(*)::integer from public.orcamentos o where o.cliente_id = c.id)
    from public.clientes c
   where c.tenant_id = p_tenant_id
     and p_tenant_id in (select public.current_tenant_ids())
     and c.status = 'ativo'
     and (p_exceto is null or c.id <> p_exceto)
     and (c.cnpj = p_cnpj
          or exists (select 1 from public.cliente_cnpjs cc
                      where cc.tenant_id = p_tenant_id
                        and cc.cnpj = p_cnpj
                        and cc.cliente_id = c.id
                        and cc.ativo))
   order by ((c.cnpj = p_cnpj) is true) desc, c.nome_fantasia
   limit 1;
$function$;

revoke all on function public.dono_do_cnpj(uuid, text, uuid) from public, anon;
grant execute on function public.dono_do_cnpj(uuid, text, uuid) to authenticated;
