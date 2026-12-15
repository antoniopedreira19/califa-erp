-- Decisão 319 — Produtores da equipe enviam PP no job comum (15/12/2026)
--
-- Pedido da produção (14/12/2026): um produtor adicionado à Equipe do
-- projeto "para lançar PPs", que não é o Produtor Responsável do job, não
-- conseguia enviá-las ao financeiro. Até aqui, num job comum, só UMA pessoa
-- além dos GPs enviava: o Produtor Responsável com a chave (decisão 174).
-- No job de pagamentos já é diferente: cada produtor da equipe tem a sua
-- chave (decisão 282).
--
-- Protótipo aprovado pelo Tiago em 14/12/2026 (https://claude.ai/artifact/
-- 7qbivd51SofVAbmf9Hq4fN): no pop-up "Equipe" do job, cada produtor da
-- equipe do projeto ganha a chave "Envia PPs", que vale SÓ para aquele job.
-- Só o GP ou o administrador liga (a mesma regra da chave do Produtor
-- Responsável). Quem entra na equipe começa com a chave desligada; quem
-- sai da equipe perde a chave. Escolhas do Tiago em 15/12/2026: tabela nova
-- (a do job de pagamentos é a equipe dele e fica como está) e nada novo na
-- visão agregada.
--
-- O que muda no banco, tudo aditivo:
--   1. tabela `jobs_produtores_que_enviam_pp` (job, produtor), só leitura
--      para `authenticated`; escreve-se pela função do item 2 e é limpa
--      pelo gatilho do item 4;
--   2. `definir_envio_de_pp_do_membro(job, pessoa, liga)`: GP ou
--      administrador, job comum vivo e não encerrado, pessoa produtora ativa
--      e da equipe do projeto, e não o próprio Produtor Responsável (esse
--      tem a chave dele);
--   3. `produtor_envia_pp_do_job` com um terceiro caminho. Todas as
--      policies e funções que já a chamam (PP, anexos, prestação da verba,
--      correção da NF) passam a tratar esse produtor como o Produtor
--      Responsável com a chave;
--   4. gatilho em `projeto_responsaveis`: quem sai da equipe do projeto (e
--      não continua nela por outro motivo) perde as chaves dos jobs dele.
--
-- Nada existente é alterado: nenhuma linha nasce ligada (127 produtores já
-- estão em equipes de 98 projetos; ninguém passa a enviar sem um GP ligar).

-- ---------------------------------------------------------------------------
-- 1. A tabela
-- ---------------------------------------------------------------------------
create table if not exists public.jobs_produtores_que_enviam_pp (
  job_id     uuid        not null references public.jobs(id) on delete cascade,
  profile_id uuid        not null references public.profiles(id) on delete restrict,
  tenant_id  uuid        not null references public.tenants(id) on delete restrict,
  ligado_por uuid        references public.profiles(id) on delete set null,
  ligado_em  timestamptz not null default now(),
  primary key (job_id, profile_id)
);

comment on table public.jobs_produtores_que_enviam_pp is
  'Decisão 319: os produtores da equipe do projeto que enviam PP deste job comum (a chave "Envia PPs" do pop-up Equipe). Escreve-se só por definir_envio_de_pp_do_membro; o gatilho de projeto_responsaveis tira quem sai da equipe.';

create index if not exists idx_jobs_produtores_que_enviam_pp_profile
  on public.jobs_produtores_que_enviam_pp (profile_id);
create index if not exists idx_jobs_produtores_que_enviam_pp_tenant
  on public.jobs_produtores_que_enviam_pp (tenant_id);
create index if not exists idx_jobs_produtores_que_enviam_pp_ligado_por
  on public.jobs_produtores_que_enviam_pp (ligado_por) where ligado_por is not null;

alter table public.jobs_produtores_que_enviam_pp enable row level security;

-- Leitura como a da equipe do projeto e a do job de pagamentos: todo membro
-- do tenant. Sem policy de escrita: só a função grava.
drop policy if exists jobs_produtores_que_enviam_pp_select on public.jobs_produtores_que_enviam_pp;
create policy jobs_produtores_que_enviam_pp_select on public.jobs_produtores_que_enviam_pp
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids()));

revoke all on public.jobs_produtores_que_enviam_pp from public, anon, authenticated;
grant select on public.jobs_produtores_que_enviam_pp to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Ligar e desligar a chave de um produtor da equipe
-- ---------------------------------------------------------------------------
-- A pessoa é da equipe do projeto do job quando: foi acrescentada (ou é GP
-- do projeto) em `projeto_responsaveis`, criou o projeto, é responsável de
-- algum job vivo dele ou produtora de algum orçamento dele — os mesmos
-- motivos de `lib/data/equipe-do-projeto.ts` (decisões 037 e 174).
create or replace function public._esta_na_equipe_do_projeto(p_projeto_id uuid, p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select exists (select 1 from public.projeto_responsaveis pr
                  where pr.projeto_id = p_projeto_id and pr.profile_id = p_profile_id)
      or exists (select 1 from public.projetos p
                  where p.id = p_projeto_id and p.created_by = p_profile_id)
      or exists (select 1 from public.jobs j
                  where j.projeto_id = p_projeto_id and j.status <> 'cancelado'
                    and (j.produtor_id = p_profile_id or j.responsavel_id = p_profile_id))
      or exists (select 1 from public.orcamentos o
                  where o.projeto_id = p_projeto_id and o.produtor_id = p_profile_id);
$$;

revoke all on function public._esta_na_equipe_do_projeto(uuid, uuid) from public, anon, authenticated;

create or replace function public.definir_envio_de_pp_do_membro(
  p_job_id     uuid,
  p_profile_id uuid,
  p_liga       boolean
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job record;
begin
  if v_uid is null then
    raise exception 'Sua sessão expirou. Entre de novo.' using errcode = '42501';
  end if;

  select id, tenant_id, projeto_id, status, produtor_id, de_pagamentos
    into v_job
    from public.jobs
   where id = p_job_id
   for update;
  if not found or not public.is_tenant_member(v_job.tenant_id) then
    raise exception 'Job não encontrado.' using errcode = '42501';
  end if;

  -- A mesma porta da chave do Produtor Responsável (decisão 174).
  if not (
    public.is_tenant_admin(v_job.tenant_id)
    or exists (
      select 1 from public.tenant_members tm
       where tm.user_id = v_uid and tm.tenant_id = v_job.tenant_id
         and tm.status = 'ativo' and tm.role = 'gerente_producao')
  ) then
    raise exception 'Só o GP ou o administrador libera o envio de PP pelo produtor.' using errcode = '42501';
  end if;

  if v_job.de_pagamentos then
    raise exception 'No job de pagamentos, a chave fica na equipe do próprio job.' using errcode = 'check_violation';
  end if;

  if not p_liga then
    delete from public.jobs_produtores_que_enviam_pp
     where job_id = p_job_id and profile_id = p_profile_id;
    return;
  end if;

  if v_job.status in ('cancelado', 'encerrado', 'finalizado') then
    raise exception 'O job já foi encerrado: a chave não muda mais.' using errcode = 'check_violation';
  end if;
  if v_job.produtor_id = p_profile_id then
    raise exception 'O Produtor Responsável usa a chave do próprio cartão.' using errcode = 'check_violation';
  end if;
  if not exists (
    select 1 from public.tenant_members tm
     where tm.user_id = p_profile_id and tm.tenant_id = v_job.tenant_id
       and tm.status = 'ativo' and tm.role = 'produtor'
  ) then
    raise exception 'Só produtor ativo recebe a chave do envio de PP.' using errcode = 'check_violation';
  end if;
  if not public._esta_na_equipe_do_projeto(v_job.projeto_id, p_profile_id) then
    raise exception 'A pessoa não está na equipe do projeto. Recarregue a página.' using errcode = 'check_violation';
  end if;

  insert into public.jobs_produtores_que_enviam_pp (job_id, profile_id, tenant_id, ligado_por)
  values (p_job_id, p_profile_id, v_job.tenant_id, v_uid)
  on conflict (job_id, profile_id) do nothing;
end;
$$;

revoke all on function public.definir_envio_de_pp_do_membro(uuid, uuid, boolean) from public, anon;
grant execute on function public.definir_envio_de_pp_do_membro(uuid, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Quem envia PP: o Produtor Responsável com a chave (174), o produtor da
--    equipe do job de pagamentos com a chave (282) e, no job comum, o
--    produtor da equipe com a chave (319)
-- ---------------------------------------------------------------------------
-- Mesma definição de 20261127500001, com o terceiro `exists`.
create or replace function public.produtor_envia_pp_do_job(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1
      from public.jobs j
     where j.id = p_job_id
       and j.produtor_envia_pp
       and j.produtor_id = (select auth.uid())
       and public.is_tenant_member(j.tenant_id)
  )
  or exists (
    select 1
      from public.jobs_equipe_de_pagamentos x
      join public.jobs j on j.id = x.job_id
     where x.job_id = p_job_id
       and x.profile_id = (select auth.uid())
       and x.envia_pp
       and j.de_pagamentos
       and public.is_tenant_member(j.tenant_id)
  )
  or exists (
    select 1
      from public.jobs_produtores_que_enviam_pp x
      join public.jobs j on j.id = x.job_id
     where x.job_id = p_job_id
       and x.profile_id = (select auth.uid())
       and not j.de_pagamentos
       and public.is_tenant_member(j.tenant_id)
  );
$$;

-- ---------------------------------------------------------------------------
-- 4. Quem sai da equipe perde a chave
-- ---------------------------------------------------------------------------
-- Dispara quando sai uma linha de `projeto_responsaveis` (o "×" do Equipe).
-- Se a pessoa continua na equipe por outro motivo (GP do projeto,
-- responsável de outro job, produtora de orçamento), a chave fica.
create or replace function public._tirar_chaves_de_quem_saiu_da_equipe()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if not public._esta_na_equipe_do_projeto(old.projeto_id, old.profile_id) then
    delete from public.jobs_produtores_que_enviam_pp x
     using public.jobs j
     where j.id = x.job_id
       and j.projeto_id = old.projeto_id
       and x.profile_id = old.profile_id;
  end if;
  return null;
end;
$$;

revoke all on function public._tirar_chaves_de_quem_saiu_da_equipe() from public, anon, authenticated;

drop trigger if exists trg_tirar_chaves_de_quem_saiu_da_equipe on public.projeto_responsaveis;
create trigger trg_tirar_chaves_de_quem_saiu_da_equipe
  after delete on public.projeto_responsaveis
  for each row execute function public._tirar_chaves_de_quem_saiu_da_equipe();

notify pgrst, 'reload schema';
