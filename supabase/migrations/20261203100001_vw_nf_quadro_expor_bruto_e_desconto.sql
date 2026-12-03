-- Migration: 20261203100001_vw_nf_quadro_expor_bruto_e_desconto.sql
--
-- Antes: a view vw_nf_pendentes_colaborador expunha apenas f.salario_base como `valor`.
-- Para PJ/MEI com benefício aplicado na folha (plano de saúde, VR, etc), salario_base
-- já é o LÍQUIDO (bruto − desconto_beneficios). O card no perfil mostrava esse número
-- sem rótulo — e, pior, mudava sozinho quando o benefício entrava na folha
-- (primeiro o colaborador via o bruto, depois via o líquido, sem explicação).
--
-- Mateus Souza Ribeiro (Nov/2026): bruto 5.800,00 (NF emitida) → líquido 5.501,08
-- (após R$ 298,92 de plano de saúde). Ele emitiu NF por 5.800 e depois ficou perdido
-- quando o card passou a mostrar 5.501,08.
--
-- Depois: a view ganha duas colunas novas:
--   - valor_bruto: salario_base + COALESCE(desconto_beneficios, 0) → valor da NF
--   - desconto_beneficios: o valor descontado (0 quando não há desconto)
--
-- A coluna `valor` continua como salario_base (líquido), pra não quebrar a aba People
-- do financeiro (onde o valor que importa é o LÍQUIDO a pagar; o desconto vai pra
-- operadora via outra conta).
--
-- Apenas vw_nf_pendentes_colaborador é alterada — a vw_people_aprovar_financeiro
-- fica intocada (aba People do financeiro já exibe o líquido corretamente, que é o
-- que ela precisa).

CREATE OR REPLACE VIEW public.vw_nf_pendentes_colaborador AS
WITH
folha_mensal_ferias AS (
  SELECT
    f.tenant_id,
    f.colaborador_id,
    CASE f.tipo
      WHEN 'salario'::folha_tipo  THEN 'folha_mensal'::nf_anexo_escopo
      WHEN 'ferias'::folha_tipo   THEN
        CASE f.tipo_folha_ferias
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
        'Folha mensal · '
        || public.mes_pt_br(f.competencia_mes::int)
        || '/' || f.competencia_ano::text
      WHEN 'ferias'::folha_tipo  THEN
        CASE f.tipo_folha_ferias
          WHEN 'usufruto' THEN
            'Férias · ' || to_char(fl.data_inicio::timestamptz, 'DD/MM')
            || ' a ' || to_char(fl.data_fim::timestamptz, 'DD/MM')
          WHEN 'abono' THEN
            'Abono de férias · ' || COALESCE(
              CASE fl.tipo
                WHEN 'abono_combinado'::ferias_lancamento_tipo THEN fl.dias_abono::text
                ELSE fl.dias::text
              END, '?'
            ) || ' dias'
          ELSE
            'Férias · ' || to_char(fl.data_inicio::timestamptz, 'DD/MM')
            || ' a ' || to_char(fl.data_fim::timestamptz, 'DD/MM')
        END
    END AS label,
    f.competencia_ano::int AS competencia_ano,
    f.competencia_mes::int AS competencia_mes,
    f.salario_base::numeric AS valor,
    -- NOVO: bruto = líquido + desconto_beneficios. Para ferias (tipo='ferias' em
    -- folhas_pagamento) o desconto_beneficios é 0, então valor_bruto = valor.
    (f.salario_base + COALESCE(f.desconto_beneficios, 0))::numeric AS valor_bruto,
    COALESCE(f.desconto_beneficios, 0)::numeric AS desconto_beneficios,
    CASE f.tipo
      WHEN 'salario'::folha_tipo THEN
        (make_date(f.competencia_ano::int, f.competencia_mes::int, 1) + interval '1 month 2 days')::date
      WHEN 'ferias'::folha_tipo  THEN
        (fl.data_inicio - interval '2 days')::date
    END AS prazo_anexo,
    f.tipo_folha_ferias,
    f.status::text AS _folha_status
  FROM folhas_pagamento f
  LEFT JOIN colaboradores_ferias_lancamentos fl ON fl.id = f.lancamento_ferias_id
  WHERE f.tipo IN ('salario'::folha_tipo, 'ferias'::folha_tipo)
    AND f.status <> 'paga'::folha_linha_status
    AND (f.competencia_ano * 100 + f.competencia_mes) >= 202610
    AND f.origem = 'california'::folha_origem
),
decimo_parcelas AS (
  SELECT
    fp.tenant_id,
    fp.colaborador_id,
    CASE fp.tipo
      WHEN 'decimo_terceiro_1a_parcela'::folha_tipo THEN 'decimo_terceiro_p1'::nf_anexo_escopo
      ELSE                                               'decimo_terceiro_p2'::nf_anexo_escopo
    END AS escopo_tipo,
    dtl.id AS escopo_id,
    CASE fp.tipo
      WHEN 'decimo_terceiro_1a_parcela'::folha_tipo THEN
        '13º ' || fp.competencia_ano::text || ' — 1ª parcela'
      ELSE
        '13º ' || fp.competencia_ano::text || ' — 2ª parcela'
    END AS label,
    fp.competencia_ano::int AS competencia_ano,
    fp.competencia_mes::int AS competencia_mes,
    fp.salario_base::numeric AS valor,
    -- 13° não tem desconto de benefícios aplicado → bruto = líquido.
    (fp.salario_base + COALESCE(fp.desconto_beneficios, 0))::numeric AS valor_bruto,
    COALESCE(fp.desconto_beneficios, 0)::numeric AS desconto_beneficios,
    COALESCE(
      fp.data_pagamento_prevista,
      CASE fp.tipo
        WHEN 'decimo_terceiro_1a_parcela'::folha_tipo THEN
          make_date(fp.competencia_ano::int, 11, 30)
        ELSE
          make_date(fp.competencia_ano::int, 12, 20)
      END
    ) AS prazo_anexo,
    NULL::text AS tipo_folha_ferias,
    fp.status::text AS _folha_status
  FROM folhas_pagamento fp
  JOIN decimo_terceiro_linhas dtl ON dtl.id = fp.decimo_terceiro_linha_id
  JOIN colaboradores c ON c.id = fp.colaborador_id
  WHERE fp.tipo IN ('decimo_terceiro_1a_parcela'::folha_tipo, 'decimo_terceiro_2a_parcela'::folha_tipo)
    AND fp.origem = 'california'::folha_origem
    AND fp.status <> 'paga'::folha_linha_status
    AND c.tipo_contratacao IN ('pj', 'mei', 'clt_recibo')
    AND (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
decimo_adiantamento AS (
  SELECT
    fp.tenant_id,
    fp.colaborador_id,
    'decimo_terceiro_adiantamento'::nf_anexo_escopo AS escopo_tipo,
    dta.id AS escopo_id,
    '13º ' || dta.ano::text || ' — Adiantamento' AS label,
    fp.competencia_ano::int AS competencia_ano,
    fp.competencia_mes::int AS competencia_mes,
    fp.salario_base::numeric AS valor,
    (fp.salario_base + COALESCE(fp.desconto_beneficios, 0))::numeric AS valor_bruto,
    COALESCE(fp.desconto_beneficios, 0)::numeric AS desconto_beneficios,
    COALESCE(fp.data_pagamento_prevista, dta.data) AS prazo_anexo,
    NULL::text AS tipo_folha_ferias,
    fp.status::text AS _folha_status
  FROM folhas_pagamento fp
  JOIN decimo_terceiro_adiantamentos dta ON dta.id = fp.decimo_terceiro_adiantamento_id
  JOIN colaboradores c ON c.id = fp.colaborador_id
  WHERE fp.tipo = 'decimo_terceiro_adiantamento'::folha_tipo
    AND fp.origem = 'california'::folha_origem
    AND fp.status <> 'paga'::folha_linha_status
    AND c.tipo_contratacao IN ('pj', 'mei', 'clt_recibo')
    AND (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
todas_folhas AS (
  SELECT * FROM folha_mensal_ferias
  UNION ALL
  SELECT * FROM decimo_parcelas
  UNION ALL
  SELECT * FROM decimo_adiantamento
)
SELECT
  tf.tenant_id,
  tf.colaborador_id,
  tf.escopo_tipo,
  tf.escopo_id,
  tf.label,
  tf.competencia_ano,
  tf.competencia_mes,
  tf.valor,
  tf.prazo_anexo,
  n.id IS NOT NULL                     AS nf_anexada,
  n.id                                 AS nf_anexo_id,
  n.arquivo_nome                       AS nf_arquivo_nome,
  n.uploaded_at                        AS nf_uploaded_at,
  tf.tipo_folha_ferias,
  -- Novas colunas (acrescentadas no fim para que CREATE OR REPLACE VIEW aceite).
  tf.valor_bruto,
  tf.desconto_beneficios
FROM todas_folhas tf
LEFT JOIN colaboradores_nf_anexos n
  ON  n.tenant_id      = tf.tenant_id
  AND n.colaborador_id = tf.colaborador_id
  AND n.escopo_tipo    = tf.escopo_tipo
  AND n.escopo_id      = tf.escopo_id
WHERE tf._folha_status <> 'paga';

GRANT SELECT ON public.vw_nf_pendentes_colaborador TO authenticated;
