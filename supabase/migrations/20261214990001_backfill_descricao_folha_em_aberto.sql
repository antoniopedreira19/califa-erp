-- Backfill da descrição dos títulos de folha em aberto (14/12/2026).
--
-- Decisão: até hoje, todo título com `folha_id` nascia como
-- "Folha {MM/AAAA} · {nome} · {nome do subtipo}" na aprovação e carregava
-- o badge rosa FOLHA na lista de Contas a Pagar. Essa decisão fecha os
-- 5 badges tipados (SALÁRIO/13°/FÉRIAS/ABONO/RESCISÃO) e troca o texto
-- gravado por sete templates por tipo de folha (ver
-- `lib/financeiro/retencao-da-folha.ts: descricaoDoTituloDeFolha` e
-- `docs/superpowers/plans/2026-12-14-titulos-folha-tipados.md`).
--
-- Esta migration faz DUAS coisas aditivas:
-- 1) Cria a função plpgsql `descricao_titulo_folha(uuid)` que espelha a
--    função pura TS, para o backfill e para re-backfill futuro se precisar.
-- 2) Backfill da `contas_avulsas.descricao` de todo título com `folha_id`
--    e `status = 'aprovada'` (o único estado "em aberto" para folha,
--    confirmado em 14/12/2026 no banco: 3 linhas em aprovada e 371 em
--    baixada; não existe `cancelada`). Cada linha reescrita é registrada
--    em `contas_avulsas_historico` com `alterado_por` = Gustavo Mello
--    (convenção já usada na migration de correção manual 20261209700001).
--
-- Mudança reversível: a migration só edita campo texto, e `contas_avulsas_historico`
-- preserva o texto anterior para auditoria. Nenhum campo estrutural muda.
-- Idempotente: só UPDATE/INSERT quando a descrição calculada difere da atual.
--
-- Dry-run (rodar antes do apply para ver o que vai mudar):
-- SELECT ca.id, ca.codigo, ca.descricao AS antes, public.descricao_titulo_folha(ca.id) AS depois
--   FROM public.contas_avulsas ca
--  WHERE ca.folha_id IS NOT NULL
--    AND ca.status = 'aprovada'
--    AND ca.descricao IS DISTINCT FROM public.descricao_titulo_folha(ca.id);

-- ---------------------------------------------------------------------------
-- 1) Função plpgsql: descricao_titulo_folha(conta_avulsa_id) -> text
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.descricao_titulo_folha(p_conta_avulsa_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  v_tipo                 text;
  v_tipo_folha_ferias    text;
  v_origem               text;
  v_comp_ano             int;
  v_comp_mes             int;
  v_nome                 text;
  v_tipo_contratacao     text;
  v_folha_id             uuid;
  v_lancamento_ferias_id uuid;
  v_adiant_id            uuid;
  v_rescisao_id          uuid;
  v_dias                 int;
  v_dias_abono           int;
  v_aquisitivo_inicio    date;
  v_aquisitivo_fim       date;
  v_data_adiantamento    date;
  v_data_rescisao        date;
  v_qtde_empresas        int;
  v_nome_fantasia        text;

  v_vinculo              text;
  v_comp                 text;
  v_periodo              text;
  v_dias_ferias          int;
  v_dias_str             text;
  v_rotulo_ferias        text;
  v_contexto_ferias      text;
  v_base                 text;
BEGIN
  -- Dados da folha e do colaborador --------------------------------------
  SELECT
    fp.tipo, fp.tipo_folha_ferias, fp.origem,
    fp.competencia_ano, fp.competencia_mes,
    fp.lancamento_ferias_id, fp.decimo_terceiro_adiantamento_id, fp.rescisao_id,
    c.nome, c.tipo_contratacao,
    ca.folha_id
    INTO
    v_tipo, v_tipo_folha_ferias, v_origem,
    v_comp_ano, v_comp_mes,
    v_lancamento_ferias_id, v_adiant_id, v_rescisao_id,
    v_nome, v_tipo_contratacao,
    v_folha_id
    FROM public.contas_avulsas ca
    JOIN public.folhas_pagamento fp ON fp.id = ca.folha_id
    JOIN public.colaboradores c ON c.id = fp.colaborador_id
   WHERE ca.id = p_conta_avulsa_id;

  IF v_folha_id IS NULL THEN
    RETURN NULL; -- Não é título de folha.
  END IF;

  -- Vínculo: MEI colapsa em PJ; clt_recibo depende da origem. ------------
  IF v_origem = 'california' THEN
    IF v_tipo_contratacao IN ('pj', 'mei', 'clt_recibo') THEN
      v_vinculo := 'PJ';
    ELSE
      v_vinculo := upper(v_tipo_contratacao);
    END IF;
  ELSE -- contabilidade
    v_vinculo := CASE v_tipo_contratacao
      WHEN 'clt'        THEN 'CLT'
      WHEN 'clt_recibo' THEN 'CLT'
      WHEN 'estagio'    THEN 'ESTÁGIO'
      WHEN 'socio'      THEN 'SÓCIO'
      ELSE upper(v_tipo_contratacao)
    END;
  END IF;

  v_comp := lpad(v_comp_mes::text, 2, '0') || '/' || v_comp_ano::text;

  -- Contexto específico por tipo -----------------------------------------
  IF v_tipo = 'ferias' AND v_lancamento_ferias_id IS NOT NULL THEN
    SELECT fl.dias, fl.dias_abono, fp_aq.aquisitivo_inicio, fp_aq.aquisitivo_fim
      INTO v_dias, v_dias_abono, v_aquisitivo_inicio, v_aquisitivo_fim
      FROM public.colaboradores_ferias_lancamentos fl
      LEFT JOIN public.colaboradores_ferias_periodos fp_aq ON fp_aq.id = fl.periodo_id
     WHERE fl.id = v_lancamento_ferias_id;
    v_dias_ferias := CASE WHEN v_tipo_folha_ferias = 'abono' THEN v_dias_abono ELSE v_dias END;
    IF v_aquisitivo_inicio IS NOT NULL AND v_aquisitivo_fim IS NOT NULL THEN
      v_periodo := to_char(v_aquisitivo_inicio, 'YYYY') || '/' || to_char(v_aquisitivo_fim, 'YYYY');
    END IF;
  END IF;

  IF v_tipo = 'decimo_terceiro_adiantamento' AND v_adiant_id IS NOT NULL THEN
    SELECT da.data INTO v_data_adiantamento
      FROM public.decimo_terceiro_adiantamentos da
     WHERE da.id = v_adiant_id;
  END IF;

  IF v_tipo = 'rescisao' AND v_rescisao_id IS NOT NULL THEN
    SELECT r.data_rescisao INTO v_data_rescisao
      FROM public.rescisoes r
     WHERE r.id = v_rescisao_id;
  END IF;

  -- Multi-empresa: mais de um título criado pra MESMA folha_id. ----------
  SELECT count(*) INTO v_qtde_empresas
    FROM public.contas_avulsas
   WHERE folha_id = v_folha_id;

  IF v_qtde_empresas > 1 THEN
    SELECT e.nome_fantasia INTO v_nome_fantasia
      FROM public.contas_avulsas ca2
      JOIN public.empresas e ON e.id = ca2.empresa_id
     WHERE ca2.id = p_conta_avulsa_id;
  END IF;

  -- Template por tipo ----------------------------------------------------
  CASE v_tipo
    WHEN 'salario' THEN
      v_base := 'Salário ' || v_comp || ' · ' || v_vinculo || ' · ' || v_nome;

    WHEN 'decimo_terceiro_1a_parcela' THEN
      v_base := '1ª parcela 13° · ' || v_vinculo || ' · ' || v_nome;

    WHEN 'decimo_terceiro_2a_parcela' THEN
      v_base := '2ª parcela 13° · ' || v_vinculo || ' · ' || v_nome;

    WHEN 'decimo_terceiro_adiantamento' THEN
      IF v_data_adiantamento IS NOT NULL THEN
        v_base := 'Adiantamento 13° · ' || v_vinculo || ' · ' || v_nome || ' · ' || to_char(v_data_adiantamento, 'DD/MM/YYYY');
      ELSE
        v_base := 'Adiantamento 13° ' || v_comp || ' · ' || v_vinculo || ' · ' || v_nome;
      END IF;

    WHEN 'ferias' THEN
      v_rotulo_ferias := CASE WHEN v_tipo_folha_ferias = 'abono' THEN 'Abono' ELSE 'Férias' END;
      v_dias_str := CASE WHEN v_dias_ferias IS NOT NULL AND v_dias_ferias > 0 THEN v_dias_ferias::text || 'd' ELSE NULL END;
      v_contexto_ferias := trim(both ' ' FROM concat_ws(' ', v_dias_str, v_periodo));
      IF v_contexto_ferias <> '' THEN
        v_base := v_rotulo_ferias || ' ' || v_contexto_ferias || ' · ' || v_vinculo || ' · ' || v_nome;
      ELSE
        v_base := v_rotulo_ferias || ' · ' || v_vinculo || ' · ' || v_nome;
      END IF;

    WHEN 'rescisao' THEN
      IF v_data_rescisao IS NOT NULL THEN
        v_base := 'Rescisão · ' || to_char(v_data_rescisao, 'DD/MM/YYYY') || ' · ' || v_vinculo || ' · ' || v_nome;
      ELSE
        v_base := 'Rescisão · ' || v_comp || ' · ' || v_vinculo || ' · ' || v_nome;
      END IF;

    ELSE
      RETURN NULL; -- Tipo não previsto: não mexe.
  END CASE;

  IF v_qtde_empresas > 1 AND v_nome_fantasia IS NOT NULL AND v_nome_fantasia <> '' THEN
    v_base := v_base || ' · ' || v_nome_fantasia;
  END IF;

  RETURN v_base;
END;
$$;

GRANT EXECUTE ON FUNCTION public.descricao_titulo_folha(uuid) TO authenticated;

COMMENT ON FUNCTION public.descricao_titulo_folha(uuid) IS
'Espelho plpgsql de descricaoDoTituloDeFolha (lib/financeiro/retencao-da-folha.ts, 14/12/2026). Usado pelo backfill 20261214990001 e ok para re-backfill futuro. STABLE/SECURITY INVOKER: só lê dados a que o chamador tem acesso.';

-- ---------------------------------------------------------------------------
-- 2) Backfill dos títulos em aberto + histórico
-- ---------------------------------------------------------------------------
WITH alvo AS (
  SELECT ca.id, ca.tenant_id,
         ca.descricao AS antes,
         public.descricao_titulo_folha(ca.id) AS depois
    FROM public.contas_avulsas ca
   WHERE ca.folha_id IS NOT NULL
     AND ca.status = 'aprovada'
),
mudanca AS (
  SELECT *
    FROM alvo
   WHERE depois IS NOT NULL
     AND depois IS DISTINCT FROM antes
),
atualizado AS (
  UPDATE public.contas_avulsas ca
     SET descricao = mudanca.depois
    FROM mudanca
   WHERE ca.id = mudanca.id
  RETURNING ca.id
)
INSERT INTO public.contas_avulsas_historico
  (tenant_id, conta_avulsa_id, campo_alterado, valor_anterior, valor_novo, alterado_por)
SELECT mudanca.tenant_id, mudanca.id, 'descricao', mudanca.antes, mudanca.depois,
       '1545b5db-fefc-48d8-b906-41f18268cb08' -- Gustavo Mello (convenção de sistema, segue 20261209700001)
  FROM mudanca
  JOIN atualizado ON atualizado.id = mudanca.id;
