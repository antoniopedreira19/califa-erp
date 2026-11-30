-- Migration: 20261130100000_vw_people_corrige_13_rescisao_escopo_id.sql
--
-- Corrige regressão introduzida por 20261126400001 em `vw_people_aprovar_financeiro`.
-- A migration anterior reescreveu a view do zero pra adicionar a coluna
-- `folha_anexo_url` (recibo CLT de férias da contabilidade) e, nessa reescrita,
-- perdeu as CTEs específicas de 13° parcelas, 13° adiantamento e rescisão que a
-- 20261028110002 (13°) e 20261124100004 (rescisão) tinham montado.
--
-- Efeito do bug (verificado no banco em 2026-11-30):
--   - 150 linhas com tipo IN ('decimo_terceiro_1a_parcela','decimo_terceiro_2a_parcela')
--     caíam no `ELSE NULL::uuid` do CASE de escopo_id → LEFT JOIN em
--     colaboradores_nf_anexos nunca casava (NULL = NULL é NULL em SQL) →
--     nf_anexada=false pra todos, mesmo com 123 anexos existentes no banco pra
--     escopo_tipo='decimo_terceiro_p1'.
--   - 1 linha de rescisão caía no `ELSE 'folha_mensal'::nf_anexo_escopo`
--     do CASE de escopo_tipo e também perdia o escopo_id.
--   - Adiantamento de 13° (nenhuma no momento) teria o mesmo destino.
--
-- Correção: restaurar as 4 CTEs (folha+férias, 13° parcelas, 13° adiantamento,
-- rescisão), cada uma com o JOIN que resolve escopo_id no identificador certo
-- (folhas_pagamento.id / lancamento_ferias_id / decimo_terceiro_linhas.id /
-- decimo_terceiro_adiantamentos.id / rescisoes.id). Mantém a coluna
-- folha_anexo_url que a 20261126400001 adicionou — mas só em férias CLT
-- tem recibo da contabilidade; nas demais CTEs vem NULL.
--
-- Mudança aditiva/corretiva: CREATE OR REPLACE VIEW, sem perda de dado.

create or replace view public.vw_people_aprovar_financeiro as
with folha_mensal_ferias as (
  select f.tenant_id,
         f.colaborador_id,
         f.id as linha_id,
         case f.tipo
           when 'salario'::folha_tipo then 'folha_mensal'::nf_anexo_escopo
           when 'ferias'::folha_tipo then case f.tipo_folha_ferias
             when 'usufruto' then 'ferias_usufruto'::nf_anexo_escopo
             when 'abono'    then 'ferias_abono'::nf_anexo_escopo
             else                 'ferias_usufruto'::nf_anexo_escopo
           end
         end as escopo_tipo,
         case f.tipo
           when 'salario'::folha_tipo then f.id
           when 'ferias'::folha_tipo  then f.lancamento_ferias_id
         end as escopo_id,
         case f.tipo
           when 'salario'::folha_tipo then
             'Folha mensal · ' || to_char(
               make_date(f.competencia_ano::integer, f.competencia_mes::integer, 1)::timestamptz,
               'TMMonth/YYYY'
             )
           when 'ferias'::folha_tipo then case f.tipo_folha_ferias
             when 'usufruto' then
               'Férias · ' || to_char(fl.data_inicio::timestamptz, 'DD/MM')
               || ' a ' || to_char(fl.data_fim::timestamptz, 'DD/MM')
             when 'abono' then
               'Abono de férias · ' || coalesce(fl.dias::text, '?') || ' dias'
             else
               'Férias · ' || to_char(fl.data_inicio::timestamptz, 'DD/MM')
               || ' a ' || to_char(fl.data_fim::timestamptz, 'DD/MM')
           end
         end as label,
         f.competencia_ano::integer as competencia_ano,
         f.competencia_mes::integer as competencia_mes,
         f.salario_base::numeric    as valor,
         case f.tipo
           when 'salario'::folha_tipo then
             (make_date(f.competencia_ano::integer, f.competencia_mes::integer, 1)
              + interval '1 mon 2 days')::date
           when 'ferias'::folha_tipo then
             (fl.data_inicio - interval '2 days')::date
         end as prazo_anexo,
         f.tipo_folha_ferias,
         f.origem,
         f.anexo_url as folha_anexo_url
    from folhas_pagamento f
    left join colaboradores_ferias_lancamentos fl on fl.id = f.lancamento_ferias_id
   where f.tipo in ('salario'::folha_tipo, 'ferias'::folha_tipo)
     and f.status = 'enviada'::folha_linha_status
     and (f.competencia_ano * 100 + f.competencia_mes) >= 202610
),
decimo_parcelas as (
  select fp.tenant_id,
         fp.colaborador_id,
         fp.id as linha_id,
         case fp.tipo
           when 'decimo_terceiro_1a_parcela'::folha_tipo then 'decimo_terceiro_p1'::nf_anexo_escopo
           else                                               'decimo_terceiro_p2'::nf_anexo_escopo
         end as escopo_tipo,
         dtl.id as escopo_id,
         case fp.tipo
           when 'decimo_terceiro_1a_parcela'::folha_tipo then
             '13° — 1ª parcela · ' || fp.competencia_ano::text
           else
             '13° — 2ª parcela · ' || fp.competencia_ano::text
         end as label,
         fp.competencia_ano::integer as competencia_ano,
         fp.competencia_mes::integer as competencia_mes,
         fp.salario_base::numeric    as valor,
         coalesce(
           fp.data_pagamento_prevista,
           case fp.tipo
             when 'decimo_terceiro_1a_parcela'::folha_tipo then
               make_date(fp.competencia_ano::integer, 11, 30)
             else
               make_date(fp.competencia_ano::integer, 12, 20)
           end
         ) as prazo_anexo,
         null::text as tipo_folha_ferias,
         fp.origem,
         null::text as folha_anexo_url
    from folhas_pagamento fp
    join decimo_terceiro_linhas dtl on dtl.id = fp.decimo_terceiro_linha_id
   where fp.tipo in ('decimo_terceiro_1a_parcela'::folha_tipo, 'decimo_terceiro_2a_parcela'::folha_tipo)
     and fp.status = 'enviada'::folha_linha_status
     and (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
decimo_adiantamento as (
  select fp.tenant_id,
         fp.colaborador_id,
         fp.id as linha_id,
         'decimo_terceiro_adiantamento'::nf_anexo_escopo as escopo_tipo,
         dta.id as escopo_id,
         '13° — Adiantamento · ' || dta.ano::text as label,
         fp.competencia_ano::integer as competencia_ano,
         fp.competencia_mes::integer as competencia_mes,
         fp.salario_base::numeric    as valor,
         coalesce(fp.data_pagamento_prevista, dta.data) as prazo_anexo,
         null::text as tipo_folha_ferias,
         fp.origem,
         null::text as folha_anexo_url
    from folhas_pagamento fp
    join decimo_terceiro_adiantamentos dta on dta.id = fp.decimo_terceiro_adiantamento_id
   where fp.tipo = 'decimo_terceiro_adiantamento'::folha_tipo
     and fp.status = 'enviada'::folha_linha_status
     and (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
rescisoes_pend as (
  select fp.tenant_id,
         fp.colaborador_id,
         fp.id as linha_id,
         'rescisao'::nf_anexo_escopo as escopo_tipo,
         r.id as escopo_id,
         'Rescisão · ' || to_char(r.data_rescisao, 'DD/MM/YYYY') as label,
         fp.competencia_ano::integer as competencia_ano,
         fp.competencia_mes::integer as competencia_mes,
         fp.salario_base::numeric    as valor,
         coalesce(
           fp.data_pagamento_prevista,
           (r.data_rescisao + interval '10 days')::date
         ) as prazo_anexo,
         null::text as tipo_folha_ferias,
         fp.origem,
         null::text as folha_anexo_url
    from folhas_pagamento fp
    join rescisoes r on r.id = fp.rescisao_id
   where fp.tipo = 'rescisao'::folha_tipo
     and fp.status = 'enviada'::folha_linha_status
),
todas_folhas_pend as (
  select * from folha_mensal_ferias
  union all
  select * from decimo_parcelas
  union all
  select * from decimo_adiantamento
  union all
  select * from rescisoes_pend
)
select tf.tenant_id,
       tf.colaborador_id,
       tf.escopo_tipo,
       tf.escopo_id,
       tf.linha_id,
       tf.label,
       tf.competencia_ano,
       tf.competencia_mes,
       tf.valor,
       tf.prazo_anexo,
       n.id is not null     as nf_anexada,
       n.id                  as nf_anexo_id,
       n.arquivo_nome        as nf_arquivo_nome,
       n.uploaded_at         as nf_uploaded_at,
       c.tipo_contratacao,
       c.funcao,
       tf.origem,
       ( select string_agg(a.percentual::text || '%', ' / ' order by a.percentual desc)
           from folhas_pagamento_alocacoes a
          where a.folha_id = tf.linha_id
            and tf.escopo_tipo = 'folha_mensal'::nf_anexo_escopo
       ) as alocacao_resumo,
       tf.tipo_folha_ferias,
       tf.folha_anexo_url
  from todas_folhas_pend tf
  left join colaboradores_nf_anexos n
    on  n.tenant_id      = tf.tenant_id
    and n.colaborador_id = tf.colaborador_id
    and n.escopo_tipo    = tf.escopo_tipo
    and n.escopo_id      = tf.escopo_id
  left join colaboradores c on c.id = tf.colaborador_id;

grant select on public.vw_people_aprovar_financeiro to authenticated;
