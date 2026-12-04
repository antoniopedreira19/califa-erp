-- =============================================================================
-- Decisão 296 — Renomear o job aberto pelo "⋯" do cabeçalho (04/12/2026)
-- =============================================================================
--
-- Pedido da produção: mudar o nome do job depois da abertura. Até aqui o
-- nome só mudava no envio para abertura (decisão 057); a 174 tirou o
-- "Editar" do job. A 296 abre UMA exceção, pelo menu "⋯" ao lado da Equipe:
--
--   * muda só o nome da PRODUÇÃO (`jobs.nome`). O nome do financeiro
--     (`jobs.nome_financeiro`, decisão 243) não muda — o financeiro
--     continua lendo o dele (`nomeDoJobNoFinanceiro`). Em 04/12/2026 os
--     206 jobs abertos da produção têm `nome_financeiro` preenchido;
--   * o orçamento de origem ganha o mesmo nome (`orcamentos.nome`), opção
--     "Muda junto" do protótipo: o "Orçamento aprovado" da ficha e a lista
--     de Orçamentos acompanham o job;
--   * só GP e administrador (os papéis da troca de responsáveis, 176);
--   * só job aberto (`aberto`, `em_producao`), inclusive em faturamento ou
--     com pedido de cancelamento no ar. Encerrado, finalizado, cancelado e
--     antes da abertura, não — antes da abertura o nome muda pelo próprio
--     formulário de envio, no orçamento;
--   * o job de pagamentos (decisão 266) fica fora: é do financeiro e não tem
--     orçamento à vista.
--
-- `security definer` porque a escrita passa por gatilhos de `jobs` e
-- `orcamentos` que olham o papel da sessão; a regra fica toda aqui. A
-- auditoria (`job.renomeado`, de → para) é gravada pela Server Action.
--
-- Sem tabela, coluna, RLS ou índice novos. Só a função e o grant dela.
-- =============================================================================

create or replace function public.renomear_job(p_job_id uuid, p_nome text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job record;
  v_nome text := regexp_replace(btrim(coalesce(p_nome, '')), '\s+', ' ', 'g');
begin
  if v_uid is null then
    raise exception 'Sessão inválida.';
  end if;

  select id, tenant_id, status, orcamento_id, nome, de_pagamentos
    into v_job
    from public.jobs
   where id = p_job_id
   for update;
  if not found or not public.is_tenant_member(v_job.tenant_id) then
    raise exception 'Job não encontrado.';
  end if;

  if not (
    public.is_tenant_admin(v_job.tenant_id)
    or exists (
      select 1 from public.tenant_members tm
       where tm.user_id = v_uid and tm.tenant_id = v_job.tenant_id
         and tm.status = 'ativo' and tm.role = 'gerente_producao')
  ) then
    raise exception 'Só o GP ou o administrador renomeia o job.' using errcode = '42501';
  end if;

  if coalesce(v_job.de_pagamentos, false) then
    raise exception 'O job de pagamentos não se renomeia por aqui.' using errcode = '42501';
  end if;
  if v_job.status not in ('aberto', 'em_producao') then
    raise exception 'Só o job aberto pode ser renomeado.' using errcode = '42501';
  end if;

  if char_length(v_nome) < 2 then
    raise exception 'Informe o nome do job (mín. 2 caracteres).';
  end if;
  if char_length(v_nome) > 200 then
    raise exception 'O nome do job tem no máximo 200 caracteres.';
  end if;
  if v_nome = v_job.nome then
    return;
  end if;

  update public.jobs set nome = v_nome where id = p_job_id;

  if v_job.orcamento_id is not null then
    update public.orcamentos set nome = v_nome where id = v_job.orcamento_id;
  end if;
end;
$$;

comment on function public.renomear_job(uuid, text) is
  'Decisão 296: renomeia o job aberto (jobs.nome) e o orçamento de origem, nunca o nome do financeiro. GP e administrador.';

revoke all on function public.renomear_job(uuid, text) from public, anon;
grant execute on function public.renomear_job(uuid, text) to authenticated;
