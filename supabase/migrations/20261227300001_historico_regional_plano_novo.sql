-- DRE por regional no plano de contas novo (decisão 304, entrega 4).
--
-- Por quê: o Resultado por regional soma por Grupo da planilha, com a regra de
-- rateio de cada grupo. No plano novo, quase todo grupo cai inteiro num tipo
-- (CF em gerais e administrativas, DP em pessoal…), e a visão por regional sai
-- das mesmas linhas de hoje. O que não cai inteiro são os códigos que o
-- de-para leva para OUTRO tipo: a tarifa bancária (CF · Tar, que vai para o
-- resultado financeiro) e o que foi lançado num grupo com o código de outro
-- (CF · Job, DA · Obr…). Para a regional acompanhar a DRE por empresa, a tela
-- precisa só dessas linhas, com a regional de cada uma.
--
--   historico_regional_plano_novo   as linhas do histórico cujo destino no
--                                   de-para é um tipo diferente do tipo do
--                                   grupo, somadas por sigla, grupo, destino,
--                                   trimestre, conta e regional.
--
-- O mesmo filtro de `historico_regional` (cargas ativas; previsões que já
-- aconteceram ou todas) e a mesma leitura da regional do lançamento. Ficam de
-- fora REC, CO e CT, que a regional divide pelo job e pelo imposto teórico e
-- não remaneja. `p_tipo_do_grupo` é o tipo novo de cada grupo por natureza
-- (`TIPO_NOVO_DO_GRUPO`, em lib/financeiro/plano-novo.ts): {"CF": "06", …}.
--
-- A regra do rateio continua em lib/historico-financeiro/regional.ts; o
-- remanejo, em regional-plano-novo.ts. Só leitura. Aditivo: nada muda em
-- `historico_regional` nem em `historico_fechamento`.

create or replace function public.historico_regional_plano_novo(
  p_tenant_id uuid,
  p_ano integer,
  p_previsoes boolean,
  p_tipo_do_grupo jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cargas    uuid[];
  v_previstas uuid[];
  v_linhas    jsonb;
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
           'sigla', g.sigla, 'grupo', g.grupo, 'trimestre', g.trimestre, 'aba', g.aba,
           'regional', g.regional, 'todas', g.todas,
           'tipo', g.tipo, 'subtipo', g.subtipo, 'nome', g.nome,
           'credito', g.credito, 'debito', g.debito)), '[]'::jsonb)
    into v_linhas
    from (
      select coalesce(m.sigla_planilha, '') as sigla, m.grupo, m.competencia_trimestre as trimestre, m.aba,
             case when m.regional_todas then null
                  else coalesce(m.regional_nome, nullif(upper(btrim(m.regional_planilha)), '')) end as regional,
             m.regional_todas as todas,
             t.codigo as tipo, s.codigo as subtipo, s.nome as nome,
             sum(coalesce(m.credito_planilha, 0)) as credito,
             sum(coalesce(m.debito_planilha, 0)) as debito
        from public.historico_movimentos m
        join public.plano_depara_planilha p
          on p.tenant_id = m.tenant_id and p.grupo = m.grupo and p.cod = lower(btrim(coalesce(m.cod, '')))
        join public.plano_novo_tipos t on t.id = p.tipo_novo_id
        left join public.plano_novo_subtipos s on s.id = p.subtipo_novo_id
       where m.tenant_id = p_tenant_id
         and (m.carga_id = any(v_cargas)
              or (m.carga_id = any(v_previstas) and (p_previsoes or m.extrato_linha_id is not null or m.id in (select x from public._historico_previsoes_pagas(p_tenant_id) x))))
         and m.competencia_ano = p_ano
         and m.competencia_trimestre is not null
         and m.grupo is not null
         and m.grupo not in ('REC', 'CO', 'CT')
         and p_tipo_do_grupo ? m.grupo
         and t.codigo <> (p_tipo_do_grupo ->> m.grupo)
       group by 1, 2, 3, 4, 5, 6, 7, 8, 9
    ) g;

  return jsonb_build_object('remanejos', v_linhas);
end;
$$;

revoke all on function public.historico_regional_plano_novo(uuid, integer, boolean, jsonb) from public, anon;
grant execute on function public.historico_regional_plano_novo(uuid, integer, boolean, jsonb) to authenticated;
comment on function public.historico_regional_plano_novo(uuid, integer, boolean, jsonb) is
  'As linhas do histórico que o de-para leva para um tipo diferente do tipo do grupo, com a regional, para a DRE por regional no plano de contas novo. Decisão 304.';
