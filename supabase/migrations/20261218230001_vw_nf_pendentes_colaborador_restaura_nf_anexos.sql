-- =============================================================================
-- Restaura `nf_anexos` (jsonb[]) e `folha_status` em
-- vw_nf_pendentes_colaborador
-- =============================================================================
--
-- Mesmo padrão do fix de hoje em vw_people_aprovar_financeiro
-- (20261218200001). A migration 20261217100008_vw_nf_pendentes_colaborador_
-- com_bonus.sql recriou a view para adicionar a CTE de bônus, mas partiu da
-- versão de 30/nov e dropou silenciosamente as colunas `nf_anexos` e
-- `folha_status` que a migration 20261216100001_varias_nfs_por_lancamento_
-- anexos.sql tinha acrescentado 1 dia antes. A migration 20261217100058
-- (origem='california' na CTE bonus) propagou a mesma shape incompleta.
--
-- Sintoma: /perfil quebrava no SSR do Quadro de NFs
-- (app/(app)/perfil/_components/quadro-nf-linha.tsx:141 lê
-- `linha.nf_anexos` e passa para ArquivosDaNf, que chama `arquivos.length`),
-- derrubando a tela inteira com:
--   TypeError: Cannot read properties of undefined (reading 'length')
--
-- Esta migration recria a view com a shape completa:
--   - mantém as 4 CTEs (folha_mensal_ferias, decimo_parcelas,
--     decimo_adiantamento, bonus) e seus filtros de origem='california'
--   - troca o LEFT JOIN plano em colaboradores_nf_anexos por LEFT JOIN LATERAL
--     com jsonb_agg (ganho extra: antes, um lançamento com N anexos
--     multiplicaria a linha N vezes — o uniq_nf_anexos_escopo foi dropado em
--     16/dez)
--   - adiciona `nf_anexos` jsonb e `folha_status` text ao final do SELECT
--
-- `CREATE OR REPLACE VIEW` (sem DROP) porque as 16 colunas existentes
-- mantêm nome/tipo/ordem; as 2 colunas novas entram no fim, que é o
-- permitido pela regra de replace do Postgres.
-- =============================================================================

BEGIN;

CREATE OR REPLACE VIEW public.vw_nf_pendentes_colaborador AS
WITH
folha_mensal_ferias AS (
  SELECT
    f.tenant_id,
    f.colaborador_id,
    CASE f.tipo
      WHEN 'salario'::folha_tipo THEN 'folha_mensal'::nf_anexo_escopo
      WHEN 'ferias'::folha_tipo  THEN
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
bonus AS (
  -- Bônus confirmados: visíveis ao colaborador SOMENTE depois que o RH
  -- envia a linha (action `enviarLinhasBonus`). Antes do envio, bônus
  -- existe apenas em bonus_linhas (RLS: admin+rh). Depois, aparece aqui
  -- para o colaborador emitir a NF.
  SELECT
    fp.tenant_id,
    fp.colaborador_id,
    'bonus'::nf_anexo_escopo                                            AS escopo_tipo,
    fp.bonus_linha_id                                                   AS escopo_id,
    'Bônus · ' || public.mes_pt_br(fp.competencia_mes::int)
    || '/' || fp.competencia_ano::text                                  AS label,
    fp.competencia_ano::int                                             AS competencia_ano,
    fp.competencia_mes::int                                             AS competencia_mes,
    fp.salario_base::numeric                                            AS valor,
    -- Bônus não tem desconto de benefícios aplicado → bruto = líquido.
    fp.salario_base::numeric                                            AS valor_bruto,
    0::numeric                                                          AS desconto_beneficios,
    make_date(fp.competencia_ano::int, fp.competencia_mes::int, 3)      AS prazo_anexo,
    NULL::text                                                          AS tipo_folha_ferias,
    fp.status::text                                                     AS _folha_status
  FROM public.folhas_pagamento fp
  WHERE fp.tipo = 'bonus'::folha_tipo
    AND fp.origem = 'california'::folha_origem
    AND fp.status NOT IN ('paga'::folha_linha_status)
    AND (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
todas_folhas AS (
  SELECT * FROM folha_mensal_ferias
  UNION ALL
  SELECT * FROM decimo_parcelas
  UNION ALL
  SELECT * FROM decimo_adiantamento
  UNION ALL
  SELECT * FROM bonus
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
  tf.valor_bruto,
  tf.desconto_beneficios,
  -- 322: todos os arquivos do lançamento, do mais antigo ao mais novo.
  -- Linha 141 de perfil/_components/quadro-nf-linha.tsx depende disso.
  COALESCE(n.anexos, '[]'::jsonb)      AS nf_anexos,
  -- `folha_status` precisa estar visível para o colaborador saber que o
  -- Financeiro já aprovou (depois disso ele não remove mais arquivo).
  tf._folha_status                     AS folha_status
FROM todas_folhas tf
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
WHERE tf._folha_status <> 'paga';

GRANT SELECT ON public.vw_nf_pendentes_colaborador TO authenticated;

COMMIT;
