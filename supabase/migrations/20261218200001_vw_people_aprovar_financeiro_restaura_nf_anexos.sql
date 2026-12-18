-- =============================================================================
-- Restaura `nf_anexos` e `desconto_beneficios` em vw_people_aprovar_financeiro
-- =============================================================================
--
-- A migration 20261217100007_vw_people_aprovar_financeiro_com_bonus.sql
-- recriou a view adicionando a CTE `bonus_pend`, mas partiu da versão de
-- 20261130100000 e não da versão de 20261216100001
-- (varias_nfs_por_lancamento_anexos), que tinha acrescentado as colunas
-- `nf_anexos` (jsonb_agg via lateral) e `desconto_beneficios`.
--
-- Com a coluna `nf_anexos` ausente, `people-list.tsx` crashava no SSR da aba
-- People de /financeiro/contas-a-pagar ao ler `item.nf_anexos.length`,
-- derrubando a tela inteira com:
--   TypeError: Cannot read properties of undefined (reading 'length')
--
-- Esta migration recria a view com a shape completa:
--   - mantém a CTE bonus_pend da 100007
--   - restaura o LEFT LATERAL em colaboradores_nf_anexos com jsonb_agg
--   - restaura a subquery de desconto_beneficios (via folhas_pagamento)
--
-- Também restaura `security_invoker = on`, que a 100007 removeu — todas as
-- views financeiras usam isso desde 20261207400001.
-- =============================================================================

CREATE OR REPLACE VIEW public.vw_people_aprovar_financeiro
  WITH (security_invoker = on) AS
WITH folha_mensal_ferias AS (
  SELECT f.tenant_id,
         f.colaborador_id,
         f.id AS linha_id,
         CASE f.tipo
           WHEN 'salario'::folha_tipo THEN 'folha_mensal'::nf_anexo_escopo
           WHEN 'ferias'::folha_tipo  THEN CASE f.tipo_folha_ferias
             WHEN 'usufruto' THEN 'ferias_usufruto'::nf_anexo_escopo
             WHEN 'abono'    THEN 'ferias_abono'::nf_anexo_escopo
             ELSE                 'ferias_usufruto'::nf_anexo_escopo
           END
         END AS escopo_tipo,
         CASE f.tipo
           WHEN 'salario'::folha_tipo THEN f.id
           WHEN 'ferias'::folha_tipo  THEN f.lancamento_ferias_id
         END AS escopo_id,
         CASE f.tipo
           WHEN 'salario'::folha_tipo THEN
             'Folha mensal · ' || to_char(
               make_date(f.competencia_ano::integer, f.competencia_mes::integer, 1)::timestamptz,
               'TMMonth/YYYY'
             )
           WHEN 'ferias'::folha_tipo THEN CASE f.tipo_folha_ferias
             WHEN 'usufruto' THEN
               'Férias · ' || to_char(fl.data_inicio::timestamptz, 'DD/MM')
               || ' a ' || to_char(fl.data_fim::timestamptz, 'DD/MM')
             WHEN 'abono' THEN
               'Abono de férias · ' || COALESCE(fl.dias::text, '?') || ' dias'
             ELSE
               'Férias · ' || to_char(fl.data_inicio::timestamptz, 'DD/MM')
               || ' a ' || to_char(fl.data_fim::timestamptz, 'DD/MM')
           END
         END AS label,
         f.competencia_ano::integer AS competencia_ano,
         f.competencia_mes::integer AS competencia_mes,
         f.salario_base::numeric    AS valor,
         CASE f.tipo
           WHEN 'salario'::folha_tipo THEN
             (make_date(f.competencia_ano::integer, f.competencia_mes::integer, 1)
              + interval '1 mon 2 days')::date
           WHEN 'ferias'::folha_tipo THEN
             (fl.data_inicio - interval '2 days')::date
         END AS prazo_anexo,
         f.tipo_folha_ferias,
         f.origem,
         f.anexo_url AS folha_anexo_url
    FROM folhas_pagamento f
    LEFT JOIN colaboradores_ferias_lancamentos fl ON fl.id = f.lancamento_ferias_id
   WHERE f.tipo IN ('salario'::folha_tipo, 'ferias'::folha_tipo)
     AND f.status = 'enviada'::folha_linha_status
     AND (f.competencia_ano * 100 + f.competencia_mes) >= 202610
),
decimo_parcelas AS (
  SELECT fp.tenant_id,
         fp.colaborador_id,
         fp.id AS linha_id,
         CASE fp.tipo
           WHEN 'decimo_terceiro_1a_parcela'::folha_tipo THEN 'decimo_terceiro_p1'::nf_anexo_escopo
           ELSE                                               'decimo_terceiro_p2'::nf_anexo_escopo
         END AS escopo_tipo,
         dtl.id AS escopo_id,
         CASE fp.tipo
           WHEN 'decimo_terceiro_1a_parcela'::folha_tipo THEN
             '13° — 1ª parcela · ' || fp.competencia_ano::text
           ELSE
             '13° — 2ª parcela · ' || fp.competencia_ano::text
         END AS label,
         fp.competencia_ano::integer AS competencia_ano,
         fp.competencia_mes::integer AS competencia_mes,
         fp.salario_base::numeric    AS valor,
         COALESCE(
           fp.data_pagamento_prevista,
           CASE fp.tipo
             WHEN 'decimo_terceiro_1a_parcela'::folha_tipo THEN
               make_date(fp.competencia_ano::integer, 11, 30)
             ELSE
               make_date(fp.competencia_ano::integer, 12, 20)
           END
         ) AS prazo_anexo,
         NULL::text AS tipo_folha_ferias,
         fp.origem,
         NULL::text AS folha_anexo_url
    FROM folhas_pagamento fp
    JOIN decimo_terceiro_linhas dtl ON dtl.id = fp.decimo_terceiro_linha_id
   WHERE fp.tipo IN ('decimo_terceiro_1a_parcela'::folha_tipo, 'decimo_terceiro_2a_parcela'::folha_tipo)
     AND fp.status = 'enviada'::folha_linha_status
     AND (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
decimo_adiantamento AS (
  SELECT fp.tenant_id,
         fp.colaborador_id,
         fp.id AS linha_id,
         'decimo_terceiro_adiantamento'::nf_anexo_escopo AS escopo_tipo,
         dta.id AS escopo_id,
         '13° — Adiantamento · ' || dta.ano::text AS label,
         fp.competencia_ano::integer AS competencia_ano,
         fp.competencia_mes::integer AS competencia_mes,
         fp.salario_base::numeric    AS valor,
         COALESCE(fp.data_pagamento_prevista, dta.data) AS prazo_anexo,
         NULL::text AS tipo_folha_ferias,
         fp.origem,
         NULL::text AS folha_anexo_url
    FROM folhas_pagamento fp
    JOIN decimo_terceiro_adiantamentos dta ON dta.id = fp.decimo_terceiro_adiantamento_id
   WHERE fp.tipo = 'decimo_terceiro_adiantamento'::folha_tipo
     AND fp.status = 'enviada'::folha_linha_status
     AND (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
rescisoes_pend AS (
  SELECT fp.tenant_id,
         fp.colaborador_id,
         fp.id AS linha_id,
         'rescisao'::nf_anexo_escopo AS escopo_tipo,
         r.id AS escopo_id,
         'Rescisão · ' || to_char(r.data_rescisao, 'DD/MM/YYYY') AS label,
         fp.competencia_ano::integer AS competencia_ano,
         fp.competencia_mes::integer AS competencia_mes,
         fp.salario_base::numeric    AS valor,
         COALESCE(
           fp.data_pagamento_prevista,
           (r.data_rescisao + interval '10 days')::date
         ) AS prazo_anexo,
         NULL::text AS tipo_folha_ferias,
         fp.origem,
         NULL::text AS folha_anexo_url
    FROM folhas_pagamento fp
    JOIN rescisoes r ON r.id = fp.rescisao_id
   WHERE fp.tipo = 'rescisao'::folha_tipo
     AND fp.status = 'enviada'::folha_linha_status
),
bonus_pend AS (
  -- Bônus enviados pelo RH (task 8, 2026-12-17). Cada bonus_linha enviada
  -- gera um folhas_pagamento com tipo='bonus'. Aparece na aba People do
  -- financeiro com badge "BÔNUS" amarelo para o colaborador subir a NF.
  SELECT fp.tenant_id,
         fp.colaborador_id,
         fp.id AS linha_id,
         'bonus'::nf_anexo_escopo AS escopo_tipo,
         fp.bonus_linha_id AS escopo_id,
         'Bônus · ' || to_char(
           make_date(fp.competencia_ano::integer, fp.competencia_mes::integer, 1)::timestamptz,
           'TMMonth/YYYY'
         ) AS label,
         fp.competencia_ano::integer AS competencia_ano,
         fp.competencia_mes::integer AS competencia_mes,
         fp.salario_base::numeric    AS valor,
         make_date(fp.competencia_ano::integer, fp.competencia_mes::integer, 3) AS prazo_anexo,
         NULL::text AS tipo_folha_ferias,
         fp.origem,
         NULL::text AS folha_anexo_url
    FROM folhas_pagamento fp
   WHERE fp.tipo = 'bonus'::folha_tipo
     AND fp.status = 'enviada'::folha_linha_status
     AND (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
todas_folhas_pend AS (
  SELECT * FROM folha_mensal_ferias
  UNION ALL
  SELECT * FROM decimo_parcelas
  UNION ALL
  SELECT * FROM decimo_adiantamento
  UNION ALL
  SELECT * FROM rescisoes_pend
  UNION ALL
  SELECT * FROM bonus_pend
)
SELECT tf.tenant_id,
       tf.colaborador_id,
       tf.escopo_tipo,
       tf.escopo_id,
       tf.linha_id,
       tf.label,
       tf.competencia_ano,
       tf.competencia_mes,
       tf.valor,
       tf.prazo_anexo,
       n.id IS NOT NULL      AS nf_anexada,
       n.id                  AS nf_anexo_id,
       n.arquivo_nome        AS nf_arquivo_nome,
       n.uploaded_at         AS nf_uploaded_at,
       c.tipo_contratacao,
       c.funcao,
       tf.origem,
       ( SELECT string_agg(a.percentual::text || '%', ' / ' ORDER BY a.percentual DESC)
           FROM folhas_pagamento_alocacoes a
          WHERE a.folha_id = tf.linha_id
            AND tf.escopo_tipo = 'folha_mensal'::nf_anexo_escopo
       ) AS alocacao_resumo,
       tf.tipo_folha_ferias,
       tf.folha_anexo_url,
       -- 322/334: todos os arquivos da linha, e o desconto de benefícios
       -- (as NFs somam o bruto, e não o valor a pagar).
       COALESCE(n.anexos, '[]'::jsonb) AS nf_anexos,
       ( SELECT COALESCE(fd.desconto_beneficios, 0)::numeric
           FROM folhas_pagamento fd
          WHERE fd.id = tf.linha_id
       ) AS desconto_beneficios
  FROM todas_folhas_pend tf
  LEFT JOIN LATERAL (
    SELECT (array_agg(x.id ORDER BY x.uploaded_at, x.id))[1]           AS id,
           (array_agg(x.arquivo_nome ORDER BY x.uploaded_at, x.id))[1] AS arquivo_nome,
           min(x.uploaded_at)                                          AS uploaded_at,
           jsonb_agg(
             jsonb_build_object(
               'id', x.id,
               'arquivo_nome', x.arquivo_nome,
               'arquivo_tamanho_bytes', x.arquivo_tamanho_bytes,
               'uploaded_at', x.uploaded_at,
               'documento_tipo', x.documento_tipo,
               'emissor_cnpj', x.emissor_cnpj,
               'emissor_lido_em', x.emissor_lido_em
             ) ORDER BY x.uploaded_at, x.id
           )                                                           AS anexos
      FROM colaboradores_nf_anexos x
     WHERE x.tenant_id      = tf.tenant_id
       AND x.colaborador_id = tf.colaborador_id
       AND x.escopo_tipo    = tf.escopo_tipo
       AND x.escopo_id      = tf.escopo_id
  ) n ON true
  LEFT JOIN colaboradores c ON c.id = tf.colaborador_id;

GRANT SELECT ON public.vw_people_aprovar_financeiro TO authenticated;
