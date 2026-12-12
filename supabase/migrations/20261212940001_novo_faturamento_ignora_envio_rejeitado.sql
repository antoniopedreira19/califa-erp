-- Decisão 292 × ADR 295: as peças que juntam o envio do GP com o Novo
-- faturamento passam a ignorar o envio rejeitado.
--
-- A ADR 295 (03/12/2026) fez da rejeição um soft-delete
-- (`jobs_envio_faturamento.rejeitado_em`) e decidiu que "toda leitura passa a
-- filtrar rejeitado_em is null", mas no banco só a `vw_faturamento_pendente`
-- foi filtrada. As três peças abaixo, mantidas pela decisão 292, ainda
-- contavam o envio rejeitado como enviado:
--
-- - `job_faturamento_todo_enviado`: o envio rejeitado somava como enviado e
--   podia fechar (e carimbar) o job no Novo faturamento seguinte.
-- - `vw_job_rentabilidade`: o faturamento realizado somava o envio rejeitado
--   (o GOO-1019/26 aparecia com R$ 185.184,19 realizados sem nenhuma NF), e o
--   save enviado e os meses da Mídia Off também.
-- - `vw_fluxo_caixa`: o job com envio rejeitado perdia a previsão de
--   recebimento e ficava com as parcelas do envio rejeitado como entrada
--   prevista; com o reenvio do GP ou o Novo faturamento, o valor entraria duas
--   vezes.
--
-- Só muda o resultado dos jobs com envio rejeitado (hoje, na produção, o
-- GOO-1019/26). As views são trocadas por trecho, com a conferência de que o
-- trecho existe (a mesma técnica da 20261130940001).

create or replace function pg_temp._trocar(p_texto text, p_alvo text, p_novo text, p_vezes int, p_rotulo text)
returns text
language plpgsql
as $$
declare
  v_achou int := (length(p_texto) - length(replace(p_texto, p_alvo, ''))) / greatest(length(p_alvo), 1);
begin
  if v_achou <> p_vezes then
    raise exception 'Trecho de % achado % vez(es), esperado %: %', p_rotulo, v_achou, p_vezes, left(p_alvo, 120);
  end if;
  return replace(p_texto, p_alvo, p_novo);
end;
$$;

-- 1. O job (ou o mês) está todo enviado: sem o envio rejeitado.
create or replace function public.job_faturamento_todo_enviado(p_job_id uuid, p_previsto numeric)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with novo as (
    select coalesce(fi.mes_referencia, f.mes_novo_faturamento) as mes,
           max(coalesce(fi.previsto_do_mes, f.previsto_do_mes)) as previsto_do_mes
      from public.faturamentos f
      join public.faturamento_itens fi on fi.faturamento_id = f.id
     where f.faturado_pelo_financeiro
       and f.status = 'emitido'
       and fi.origem_tipo in ('job', 'save')
       and fi.origem_id = p_job_id
       and fi.envio_parcela_id is null
     group by coalesce(fi.mes_referencia, f.mes_novo_faturamento)
  ),
  enviado as (
    select coalesce(sum(e.valor_faturado), 0)
           + coalesce((select sum(n.previsto_do_mes) from novo n where n.mes is not null), 0) as valor
      from public.jobs_envio_faturamento e
     where e.job_id = p_job_id
       and e.rejeitado_em is null
       and (e.mes is null
            or e.mes not in (select n.mes from novo n where n.mes is not null))
  )
  select coalesce(p_previsto, 0) > 0.004
     and (
       exists (select 1 from novo where mes is null)
       or ((select valor from enviado) > 0
           and (select valor from enviado) >= coalesce(p_previsto, 0) - 0.05)
     );
$function$;

-- 2. As duas views.
do $$
declare
  d text;
  opcoes text;
begin
  d := pg_get_viewdef('public.vw_fluxo_caixa'::regclass, true);
  d := pg_temp._trocar(d,
    'FROM jobs_envio_faturamento e
                ), meses_com_envio AS (',
    'FROM jobs_envio_faturamento e
                  WHERE e.rejeitado_em IS NULL
                ), meses_com_envio AS (',
    1, 'vw_fluxo_caixa (jobs com envio)');
  d := pg_temp._trocar(d,
    'WHERE e.mes IS NOT NULL
                ), previsao_recebimento AS (',
    'WHERE e.mes IS NOT NULL AND e.rejeitado_em IS NULL
                ), previsao_recebimento AS (',
    1, 'vw_fluxo_caixa (meses com envio)');
  d := pg_temp._trocar(d,
    'JOIN jobs_envio_faturamento e ON e.id = pa.envio_id',
    'JOIN jobs_envio_faturamento e ON e.id = pa.envio_id AND e.rejeitado_em IS NULL',
    1, 'vw_fluxo_caixa (parcelas do envio)');
  select coalesce(' with (' || array_to_string(c.reloptions, ', ') || ')', '') into opcoes
    from pg_class c where c.oid = 'public.vw_fluxo_caixa'::regclass;
  execute 'create or replace view public.vw_fluxo_caixa' || opcoes || ' as ' || d;

  d := pg_get_viewdef('public.vw_job_rentabilidade'::regclass, true);
  d := pg_temp._trocar(d,
    'FROM jobs_envio_faturamento e
             JOIN jobs j ON j.id = e.job_id
          GROUP BY e.job_id',
    'FROM jobs_envio_faturamento e
             JOIN jobs j ON j.id = e.job_id
          WHERE e.rejeitado_em IS NULL
          GROUP BY e.job_id',
    1, 'vw_job_rentabilidade (save enviado)');
  d := pg_temp._trocar(d,
    'FROM jobs_envio_faturamento e0
                        UNION',
    'FROM jobs_envio_faturamento e0
                          WHERE e0.rejeitado_em IS NULL
                        UNION',
    1, 'vw_job_rentabilidade (meses da Mídia Off)');
  d := pg_temp._trocar(d,
    'WHERE jobs_envio_faturamento.job_id = j.id) fr ON true',
    'WHERE jobs_envio_faturamento.job_id = j.id AND jobs_envio_faturamento.rejeitado_em IS NULL) fr ON true',
    1, 'vw_job_rentabilidade (faturamento realizado)');
  select coalesce(' with (' || array_to_string(c.reloptions, ', ') || ')', '') into opcoes
    from pg_class c where c.oid = 'public.vw_job_rentabilidade'::regclass;
  execute 'create or replace view public.vw_job_rentabilidade' || opcoes || ' as ' || d;
end;
$$;
