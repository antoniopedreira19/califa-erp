-- =====================================================================
-- Devolver errata: do financeiro à produção (decisão 333)
--
-- A errata de job aberto volta ao mural do financeiro para a revisão da
-- abertura, e até aqui o financeiro só podia registrar a revisão. Se a
-- errata viesse errada, o pedido de correção saía por fora do sistema.
-- Agora ele devolve a errata com um motivo, quantas vezes precisar.
--
-- A regra:
--   * devolver não desfaz nada: o job segue aberto, em revisão, e os
--     números da errata continuam valendo. `jobs` não muda;
--   * a correção é uma errata nova, pelo caminho de sempre. A devolução
--     está PENDENTE enquanto a última errata a revisar for a devolvida;
--   * cada errata é devolvida no máximo uma vez (índice único). A 2ª
--     devolução é da errata que veio corrigir a 1ª;
--   * registrar a revisão encerra a devolução, corrigida ou não;
--   * a errata de pedido de save fica de fora: ela tem a recusa própria
--     (decisão 099). Também não conta como correção.
--
-- Só cria: uma tabela e uma função. Nenhuma tabela, função ou linha que já
-- existe é alterada. Histórico sem UPDATE nem DELETE, e a escrita é só pela
-- função.
--
-- Fora daqui: aviso à produção fora da página do job.
-- =====================================================================

create table if not exists public.jobs_erratas_devolucoes (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id),
  job_id        uuid not null references public.jobs(id) on delete cascade,
  -- A última errata da revisão no momento da devolução. A devolução vale
  -- para a revisão inteira; esta é a que a correção precisa suceder.
  errata_id     uuid not null references public.jobs_erratas(id) on delete cascade,
  motivo        text not null
                  check (char_length(btrim(motivo)) between 10 and 500),
  devolvida_por uuid not null references public.profiles(id),
  devolvida_em  timestamptz not null default now()
);

comment on table public.jobs_erratas_devolucoes is
  'Devoluções da errata pelo financeiro (decisão 333). Escrita só por devolver_errata_do_job.';

create unique index if not exists uq_jobs_erratas_devolucoes_errata
  on public.jobs_erratas_devolucoes (errata_id);
create index if not exists idx_jobs_erratas_devolucoes_job
  on public.jobs_erratas_devolucoes (job_id, devolvida_em);
create index if not exists idx_jobs_erratas_devolucoes_tenant
  on public.jobs_erratas_devolucoes (tenant_id);
create index if not exists idx_jobs_erratas_devolucoes_por
  on public.jobs_erratas_devolucoes (devolvida_por);

alter table public.jobs_erratas_devolucoes enable row level security;

revoke all on public.jobs_erratas_devolucoes from anon, authenticated;
grant select on public.jobs_erratas_devolucoes to authenticated;

-- Quem lê a errata lê a devolução: a mesma regra de `jobs_erratas_select`.
drop policy if exists jobs_erratas_devolucoes_select on public.jobs_erratas_devolucoes;
create policy jobs_erratas_devolucoes_select on public.jobs_erratas_devolucoes
  for select to authenticated
  using (
    tenant_id in (select public.current_tenant_ids())
    and (
      (select public.session_role()) <> 'freelancer'::public.app_role
      or exists (
        select 1 from public.jobs j
        where j.id = jobs_erratas_devolucoes.job_id
          and public.is_freelancer_do_projeto(j.projeto_id)
      )
    )
  );

create or replace function public.devolver_errata_do_job(p_job_id uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_job     record;
  v_role    text;
  v_desde   timestamptz;
  v_errata  uuid;
  v_id      uuid;
  v_motivo  text := btrim(coalesce(p_motivo, ''));
begin
  if char_length(v_motivo) not between 10 and 500 then
    raise exception 'Escreva o motivo com 10 a 500 caracteres.';
  end if;

  -- A trava da linha evita duas devoluções ao mesmo tempo.
  select id, tenant_id, codigo, status::text as status, abertura_em_revisao, data_abertura_financeiro
    into v_job
    from public.jobs
   where id = p_job_id
     for update;

  -- Quem não é do tenant recebe a mesma resposta do job que não existe.
  if found then
    select tm.role::text into v_role
      from public.tenant_members tm
     where tm.user_id = auth.uid()
       and tm.tenant_id = v_job.tenant_id
       and tm.status = 'ativo';
  end if;
  if v_role is null then
    raise exception 'Job não encontrado.';
  end if;
  if v_role not in ('administrador', 'financeiro') then
    raise exception 'Só administrador ou financeiro pode devolver uma errata.';
  end if;

  if v_job.status not in ('aberto', 'em_producao') or v_job.abertura_em_revisao is not true then
    raise exception 'Este job não tem errata esperando revisão.';
  end if;

  -- A janela da revisão: depois da última foto da abertura ou, sem foto,
  -- da data de abertura. A mesma do mural (`revisoesPendentes`).
  select max(a.registrado_em) into v_desde
    from public.jobs_aberturas a
   where a.job_id = p_job_id;
  v_desde := coalesce(v_desde, v_job.data_abertura_financeiro);

  select e.id into v_errata
    from public.jobs_erratas e
   where e.job_id = p_job_id
     and (v_desde is null or e.created_at > v_desde)
     and not exists (select 1 from public.saves_aprovacoes s where s.errata_id = e.id)
   order by e.created_at desc, e.id desc
   limit 1;
  if v_errata is null then
    raise exception 'Este job não tem errata esperando revisão.';
  end if;

  insert into public.jobs_erratas_devolucoes (tenant_id, job_id, errata_id, motivo, devolvida_por)
  values (v_job.tenant_id, p_job_id, v_errata, v_motivo, auth.uid())
  on conflict (errata_id) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'Esta errata já foi devolvida e aguarda a correção da produção.';
  end if;

  perform public.log_audit_event(
    p_acao          => 'job.errata_devolvida',
    p_tenant_id     => v_job.tenant_id,
    p_entidade_tipo => 'job',
    p_entidade_id   => p_job_id::text,
    p_metadata      => jsonb_build_object(
      'devolucao_id', v_id,
      'errata_id',    v_errata,
      'codigo_job',   v_job.codigo,
      'motivo',       v_motivo
    )
  );
  return v_id;
end;
$function$;

revoke all on function public.devolver_errata_do_job(uuid, text) from public, anon;
grant execute on function public.devolver_errata_do_job(uuid, text) to authenticated;
