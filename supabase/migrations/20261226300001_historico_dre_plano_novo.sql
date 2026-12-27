-- DRE por empresa no plano de contas novo (decisão 304, entrega 3).
--
-- Por quê: a DRE do histórico soma por Grupo da planilha (REC, CO, CF…), que
-- é o plano atual. Para a mesma DRE sair pelo plano novo, a soma precisa vir
-- aberta pelo que o de-para lê: o Cod de cada linha e, na receita, o serviço
-- do job.
--
--   historico_dre_plano_novo   as mesmas linhas de `historico_dre`, com o
--                              mesmo filtro (cargas ativas, previsões que já
--                              aconteceram ou todas), abertas por Grupo, Cod
--                              normalizado e serviço do job (só no grupo REC).
--
-- O Cod vem como o de-para guarda: lower(btrim(coalesce(cod, ''))). O serviço
-- é o do job da mesma carga (historico_jobs.servico_id), como a DRE por
-- regional já lê; sem job, ou job sem serviço, vem nulo.
--
-- A regra de cada linha, o de-para e as linhas da DRE nova ficam em
-- lib/historico-financeiro/dre-plano-novo.ts. Só leitura. Aditivo: nada muda
-- em `historico_dre` nem na DRE do plano atual.

create or replace function public.historico_dre_plano_novo(p_tenant_id uuid, p_ano integer, p_previsoes boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cargas    uuid[];
  v_previstas uuid[];
  v_grupos    jsonb;
begin
  if not (public.is_tenant_admin(p_tenant_id) or public.is_tenant_financeiro(p_tenant_id)) then
    return null;
  end if;

  select coalesce(array_agg(id), '{}') into v_cargas
    from public.historico_cargas
   where tenant_id = p_tenant_id and situacao = 'ativa' and tipo <> 'previsao';

  select coalesce(array_agg(id), '{}') into v_previstas
    from public.historico_cargas
   where tenant_id = p_tenant_id and situacao = 'ativa' and tipo = 'previsao';

  select coalesce(jsonb_agg(jsonb_build_object(
           'sigla', g.sigla, 'grupo', g.grupo, 'cod', g.cod, 'servico', g.servico,
           'trimestre', g.trimestre, 'aba', g.aba, 'credito', g.credito, 'debito', g.debito)), '[]'::jsonb)
    into v_grupos
    from (
      select coalesce(m.sigla_planilha, '') as sigla, m.grupo,
             lower(btrim(coalesce(m.cod, ''))) as cod,
             s.nome as servico,
             m.competencia_trimestre as trimestre, m.aba,
             sum(coalesce(m.credito_planilha, 0)) as credito,
             sum(coalesce(m.debito_planilha, 0)) as debito
        from public.historico_movimentos m
        left join public.historico_jobs j on m.grupo = 'REC' and j.carga_id = m.carga_id and j.chave = m.job_chave
        left join public.categorias_dominio s on s.id = j.servico_id
       where m.tenant_id = p_tenant_id
         and (m.carga_id = any(v_cargas)
              or (m.carga_id = any(v_previstas) and (p_previsoes or m.extrato_linha_id is not null or m.id in (select x from public._historico_previsoes_pagas(p_tenant_id) x))))
         and m.competencia_ano = p_ano
         and m.competencia_trimestre is not null
         and m.grupo is not null
       group by 1, 2, 3, 4, 5, 6
    ) g;

  return jsonb_build_object('grupos', v_grupos);
end;
$$;

revoke all on function public.historico_dre_plano_novo(uuid, integer, boolean) from public, anon;
grant execute on function public.historico_dre_plano_novo(uuid, integer, boolean) to authenticated;
comment on function public.historico_dre_plano_novo(uuid, integer, boolean) is
  'As somas da DRE do histórico abertas por Grupo, Cod e serviço do job, para a DRE no plano de contas novo. Decisão 304.';
