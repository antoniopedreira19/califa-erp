-- Decisão 295: fila de faturamento esconde envios rejeitados.
-- Adiciona `AND e.rejeitado_em IS NULL` no JOIN com jobs_envio_faturamento (alias e)
-- dentro da CTE `parcelas`, e `AND ef.rejeitado_em IS NULL` no JOIN final da branch
-- job, para que envios soft-deletados não apareçam em vw_faturamento_pendente.

create or replace view public.vw_faturamento_pendente as
 SELECT origem_tipo,
    origem_id,
    tenant_id,
    empresa_id,
    codigo,
    descricao,
    cliente_id,
    fornecedor_id,
    valor_previsto,
    valor_ja_faturado,
    saldo,
    data_prevista,
    envio_parcela_id,
    parcela_numero,
    parcela_total,
    saldo_job,
    valor_proprio_da_parcela,
    valor_save_da_parcela,
    saldo_proprio,
    saldo_save,
    job_id,
    mes_referencia,
    envio_nota_id,
    nota_ordem,
    nota_total,
    cnpj_tomador,
    cnae_sugerido,
    descritivo_nota,
    autor_nome,
    autor_em,
    tomador_exterior,
    variacao_cambial
   FROM ( WITH parcela_faturada AS (
                 SELECT fi.envio_parcela_id,
                    sum(fi.valor)::numeric(14,2) AS valor_faturado,
                    COALESCE(sum(fi.valor) FILTER (WHERE fi.origem_tipo <> 'save'::faturamento_origem), 0::numeric)::numeric(14,2) AS faturado_proprio,
                    COALESCE(sum(fi.valor) FILTER (WHERE fi.origem_tipo = 'save'::faturamento_origem), 0::numeric)::numeric(14,2) AS faturado_save
                   FROM faturamento_itens fi
                     JOIN faturamentos f ON f.id = fi.faturamento_id
                  WHERE f.status = 'emitido'::faturamento_status AND fi.envio_parcela_id IS NOT NULL
                  GROUP BY fi.envio_parcela_id
                ), variacao_da_nota AS (
                 SELECT r.envio_nota_id,
                    sum(r.variacao_cambial)::numeric(14,2) AS variacao_cambial
                   FROM recebimentos_antes_nf r
                  WHERE (r.status = ANY (ARRAY['aguardando'::text, 'aplicado'::text])) AND r.variacao_cambial IS NOT NULL AND r.envio_nota_id IS NOT NULL
                  GROUP BY r.envio_nota_id
                ), variacao AS (
                 SELECT par.id,
                        CASE
                            WHEN row_number() OVER (PARTITION BY par.nota_id ORDER BY par.ordem, par.id) = 1 THEN COALESCE(vn.variacao_cambial, 0::numeric)
                            ELSE 0::numeric
                        END AS variacao_cambial
                   FROM jobs_envio_faturamento_parcelas par
                     LEFT JOIN variacao_da_nota vn ON vn.envio_nota_id = par.nota_id
                ), parcelas AS (
                 SELECT par.id,
                    par.envio_id,
                    par.job_id,
                    par.tenant_id,
                    par.ordem,
                    par.valor AS valor_enviado,
                    (par.valor + va.variacao_cambial)::numeric(14,2) AS valor,
                    va.variacao_cambial,
                    par.data_vencimento,
                    count(*) OVER (PARTITION BY par.envio_id)::smallint AS total,
                    COALESCE(pf.valor_faturado, 0::numeric)::numeric(14,2) AS ja_faturado,
                    COALESCE(pf.faturado_proprio, 0::numeric)::numeric(14,2) AS faturado_proprio,
                    COALESCE(pf.faturado_save, 0::numeric)::numeric(14,2) AS faturado_save,
                    (GREATEST(0::numeric, LEAST(par.valor,
                        CASE
                            WHEN e.mes IS NOT NULL THEN e.valor_faturado - COALESCE(e.valor_save, 0::numeric)
                            ELSE COALESCE(j.faturamento_previsto, 0::numeric) - COALESCE(j.faturamento_save_previsto, 0::numeric)
                        END - (sum(par.valor) OVER (PARTITION BY par.envio_id ORDER BY par.ordem, par.id) - par.valor))) + va.variacao_cambial)::numeric(14,2) AS bruto_proprio,
                    e.mes,
                    par.nota_id,
                    n.ordem AS nota_ordem,
                    (( SELECT count(*) AS count
                           FROM jobs_envio_faturamento_notas n2
                          WHERE n2.envio_id = par.envio_id))::smallint AS nota_total,
                    n.cnpj AS nota_cnpj,
                    n.cnae_sugerido AS nota_cnae_sugerido,
                    n.descritivo AS nota_descritivo,
                    n.tomador_exterior AS nota_tomador_exterior
                   FROM jobs_envio_faturamento_parcelas par
                     JOIN jobs_envio_faturamento e ON e.id = par.envio_id AND e.rejeitado_em IS NULL
                     JOIN jobs j ON j.id = par.job_id
                     JOIN jobs_envio_faturamento_notas n ON n.id = par.nota_id
                     JOIN variacao va ON va.id = par.id
                     LEFT JOIN parcela_faturada pf ON pf.envio_parcela_id = par.id
                )
         SELECT 'job'::text AS origem_tipo,
            j.id AS origem_id,
            j.tenant_id,
            j.empresa_id,
            j.codigo,
            j.nome AS descricao,
            j.cliente_id,
            NULL::uuid AS fornecedor_id,
            par.valor_enviado::numeric AS valor_previsto,
            par.ja_faturado AS valor_ja_faturado,
            (par.valor - par.ja_faturado)::numeric(14,2) AS saldo,
            par.data_vencimento AS data_prevista,
            par.id AS envio_parcela_id,
            par.ordem AS parcela_numero,
            par.total AS parcela_total,
            ( SELECT sum(x_1.valor - x_1.ja_faturado)::numeric(14,2) AS sum
                   FROM parcelas x_1
                  WHERE x_1.envio_id = par.envio_id AND (x_1.valor - x_1.ja_faturado) > 0::numeric) AS saldo_job,
            LEAST(par.valor, par.bruto_proprio) AS valor_proprio_da_parcela,
            (par.valor - LEAST(par.valor, par.bruto_proprio))::numeric(14,2) AS valor_save_da_parcela,
            GREATEST(0::numeric, LEAST(par.valor, par.bruto_proprio) - par.faturado_proprio)::numeric(14,2) AS saldo_proprio,
            GREATEST(0::numeric, par.valor - LEAST(par.valor, par.bruto_proprio) - par.faturado_save)::numeric(14,2) AS saldo_save,
            j.id AS job_id,
            par.mes AS mes_referencia,
            par.nota_id AS envio_nota_id,
            par.nota_ordem,
            par.nota_total,
            par.nota_cnpj AS cnpj_tomador,
            par.nota_cnae_sugerido AS cnae_sugerido,
            par.nota_descritivo AS descritivo_nota,
            pe.nome AS autor_nome,
            ef.enviado_em AS autor_em,
            par.nota_tomador_exterior AS tomador_exterior,
            par.variacao_cambial
           FROM parcelas par
             JOIN jobs j ON j.id = par.job_id
             JOIN projetos p ON p.id = j.projeto_id
             JOIN jobs_envio_faturamento ef ON ef.id = par.envio_id AND ef.rejeitado_em IS NULL
             LEFT JOIN profiles pe ON pe.id = ef.enviado_por
          WHERE (j.status = ANY (ARRAY['aberto'::job_status, 'encerrado'::job_status, 'finalizado'::job_status])) AND (par.valor - par.ja_faturado) > 0::numeric
        UNION ALL
         SELECT 'bv'::text AS origem_tipo,
            bv.id AS origem_id,
            bv.tenant_id,
            NULL::uuid AS empresa_id,
            jbv.codigo,
            'BV — '::text || COALESCE(NULLIF(btrim(v.item), ''::text), NULLIF(btrim(jio.item), ''::text), NULLIF(concat_ws(' · '::text, NULLIF(btrim(jio.praca), ''::text), jg.nome, to_char(mm.mes::timestamp without time zone, 'MM/YYYY'::text)), ''::text), 'Item'::text) AS descricao,
            NULL::uuid AS cliente_id,
            bv.fornecedor_id,
            bv.valor AS valor_previsto,
            0::numeric(14,2) AS valor_ja_faturado,
            bv.valor AS saldo,
            bv.prazo_repasse AS data_prevista,
            NULL::uuid AS envio_parcela_id,
            1::smallint AS parcela_numero,
            1::smallint AS parcela_total,
            bv.valor AS saldo_job,
            bv.valor AS valor_proprio_da_parcela,
            0::numeric(14,2) AS valor_save_da_parcela,
            bv.valor AS saldo_proprio,
            0::numeric(14,2) AS saldo_save,
            jio.job_id,
            NULL::date AS mes_referencia,
            NULL::uuid AS envio_nota_id,
            NULL::smallint AS nota_ordem,
            NULL::smallint AS nota_total,
            NULL::text AS cnpj_tomador,
            NULL::text AS cnae_sugerido,
            NULL::text AS descritivo_nota,
            pb.nome AS autor_nome,
            bv.confirmado_em AS autor_em,
            false AS tomador_exterior,
            0::numeric(14,2) AS variacao_cambial
           FROM itens_bv bv
             LEFT JOIN versoes_orcamento_itens v ON v.id = bv.item_versao_id
             LEFT JOIN jobs_itens_orcado jio ON jio.id = bv.job_item_orcado_id
             LEFT JOIN jobs_grupos jg ON jg.id = jio.job_grupo_id
             LEFT JOIN versoes_orcamento_meses mm ON mm.id = jg.mes_id
             LEFT JOIN jobs jbv ON jbv.id = jio.job_id
             LEFT JOIN profiles pb ON pb.id = bv.confirmado_por
          WHERE bv.situacao = 'confirmado'::bv_situacao AND NOT (EXISTS ( SELECT 1
                   FROM faturamento_itens fi
                     JOIN faturamentos f ON f.id = fi.faturamento_id
                  WHERE fi.origem_tipo = 'bv'::faturamento_origem AND fi.origem_id = bv.id AND f.status = 'emitido'::faturamento_status))) x
  WHERE (tenant_id IN ( SELECT current_tenant_ids() AS current_tenant_ids)) OR (COALESCE(( SELECT auth.role() AS role), ''::text) <> ALL (ARRAY['authenticated'::text, 'anon'::text]));

grant select on public.vw_faturamento_pendente to authenticated;
