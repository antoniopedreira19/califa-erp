-- Correção future-proof em `public.descricao_titulo_folha(uuid)` (14/12/2026).
--
-- Review da branch 2026-12-14-titulos-folha-tipados apontou que a função
-- usa `count(*)` sobre `contas_avulsas` com mesmo `folha_id` para detectar
-- rateio multi-empresa, enquanto a função TS equivalente (`aprovarFolha`,
-- `descricaoDoTituloDeFolha` em lib/financeiro/retencao-da-folha.ts) usa
-- `grupos.length > 1` — contagem de EMPRESAS DISTINTAS, não de linhas.
--
-- Hoje o invariante "uma linha por empresa" é verdade em todo o banco
-- (confirmado em 14/12: zero folhas com count(*) <> count(distinct empresa_id)),
-- então as duas contagens coincidem. Mas se alguma rota futura criar >1
-- avulsa na MESMA empresa pra um mesmo `folha_id` (parcelamento, estorno
-- com folha_id, re-aprovação após correção), o backfill passaria a sufixar
-- `· {nome_fantasia}` sem rateio real, divergindo do texto que a aprovação
-- escreveria.
--
-- Mudança: trocar `count(*)` por `count(DISTINCT empresa_id)`. Aditiva no
-- comportamento observável de hoje (idempotente para as 3 linhas em aberto).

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
  SELECT fp.tipo, fp.tipo_folha_ferias, fp.origem, fp.competencia_ano, fp.competencia_mes,
         fp.lancamento_ferias_id, fp.decimo_terceiro_adiantamento_id, fp.rescisao_id,
         c.nome, c.tipo_contratacao, ca.folha_id
    INTO v_tipo, v_tipo_folha_ferias, v_origem, v_comp_ano, v_comp_mes,
         v_lancamento_ferias_id, v_adiant_id, v_rescisao_id,
         v_nome, v_tipo_contratacao, v_folha_id
    FROM public.contas_avulsas ca
    JOIN public.folhas_pagamento fp ON fp.id = ca.folha_id
    JOIN public.colaboradores c ON c.id = fp.colaborador_id
   WHERE ca.id = p_conta_avulsa_id;
  IF v_folha_id IS NULL THEN RETURN NULL; END IF;
  IF v_origem = 'california' THEN
    IF v_tipo_contratacao IN ('pj','mei','clt_recibo') THEN v_vinculo := 'PJ';
    ELSE v_vinculo := upper(v_tipo_contratacao); END IF;
  ELSE
    v_vinculo := CASE v_tipo_contratacao
      WHEN 'clt' THEN 'CLT' WHEN 'clt_recibo' THEN 'CLT'
      WHEN 'estagio' THEN 'ESTÁGIO' WHEN 'socio' THEN 'SÓCIO'
      ELSE upper(v_tipo_contratacao) END;
  END IF;
  v_comp := lpad(v_comp_mes::text, 2, '0') || '/' || v_comp_ano::text;
  IF v_tipo = 'ferias' AND v_lancamento_ferias_id IS NOT NULL THEN
    SELECT fl.dias, fl.dias_abono, fp_aq.aquisitivo_inicio, fp_aq.aquisitivo_fim
      INTO v_dias, v_dias_abono, v_aquisitivo_inicio, v_aquisitivo_fim
      FROM public.colaboradores_ferias_lancamentos fl
      LEFT JOIN public.colaboradores_ferias_periodos fp_aq ON fp_aq.id = fl.periodo_id
     WHERE fl.id = v_lancamento_ferias_id;
    v_dias_ferias := CASE WHEN v_tipo_folha_ferias='abono' THEN v_dias_abono ELSE v_dias END;
    IF v_aquisitivo_inicio IS NOT NULL AND v_aquisitivo_fim IS NOT NULL THEN
      v_periodo := to_char(v_aquisitivo_inicio,'YYYY')||'/'||to_char(v_aquisitivo_fim,'YYYY');
    END IF;
  END IF;
  IF v_tipo = 'decimo_terceiro_adiantamento' AND v_adiant_id IS NOT NULL THEN
    SELECT da.data INTO v_data_adiantamento FROM public.decimo_terceiro_adiantamentos da WHERE da.id = v_adiant_id;
  END IF;
  IF v_tipo = 'rescisao' AND v_rescisao_id IS NOT NULL THEN
    SELECT r.data_rescisao INTO v_data_rescisao FROM public.rescisoes r WHERE r.id = v_rescisao_id;
  END IF;

  -- Multi-empresa: EMPRESAS DISTINTAS com o mesmo folha_id, para espelhar
  -- `grupos.length > 1` da função TS. Antes era `count(*)`, que empata
  -- com `count(DISTINCT empresa_id)` enquanto o invariante "uma linha por
  -- empresa" valer — essa troca protege contra futuras rotas que criem
  -- mais de uma avulsa pra mesma folha+empresa.
  SELECT count(DISTINCT empresa_id) INTO v_qtde_empresas
    FROM public.contas_avulsas WHERE folha_id = v_folha_id;

  IF v_qtde_empresas > 1 THEN
    SELECT e.nome_fantasia INTO v_nome_fantasia
      FROM public.contas_avulsas ca2
      JOIN public.empresas e ON e.id = ca2.empresa_id
     WHERE ca2.id = p_conta_avulsa_id;
  END IF;
  CASE v_tipo
    WHEN 'salario' THEN
      v_base := 'Salário '||v_comp||' · '||v_vinculo||' · '||v_nome;
    WHEN 'decimo_terceiro_1a_parcela' THEN
      v_base := '1ª parcela 13° · '||v_vinculo||' · '||v_nome;
    WHEN 'decimo_terceiro_2a_parcela' THEN
      v_base := '2ª parcela 13° · '||v_vinculo||' · '||v_nome;
    WHEN 'decimo_terceiro_adiantamento' THEN
      IF v_data_adiantamento IS NOT NULL THEN
        v_base := 'Adiantamento 13° · '||v_vinculo||' · '||v_nome||' · '||to_char(v_data_adiantamento,'DD/MM/YYYY');
      ELSE v_base := 'Adiantamento 13° '||v_comp||' · '||v_vinculo||' · '||v_nome; END IF;
    WHEN 'ferias' THEN
      v_rotulo_ferias := CASE WHEN v_tipo_folha_ferias='abono' THEN 'Abono' ELSE 'Férias' END;
      v_dias_str := CASE WHEN v_dias_ferias IS NOT NULL AND v_dias_ferias>0 THEN v_dias_ferias::text||'d' ELSE NULL END;
      v_contexto_ferias := trim(both ' ' FROM concat_ws(' ', v_dias_str, v_periodo));
      IF v_contexto_ferias <> '' THEN
        v_base := v_rotulo_ferias||' '||v_contexto_ferias||' · '||v_vinculo||' · '||v_nome;
      ELSE v_base := v_rotulo_ferias||' · '||v_vinculo||' · '||v_nome; END IF;
    WHEN 'rescisao' THEN
      IF v_data_rescisao IS NOT NULL THEN
        v_base := 'Rescisão · '||to_char(v_data_rescisao,'DD/MM/YYYY')||' · '||v_vinculo||' · '||v_nome;
      ELSE v_base := 'Rescisão · '||v_comp||' · '||v_vinculo||' · '||v_nome; END IF;
    ELSE RETURN NULL;
  END CASE;
  IF v_qtde_empresas > 1 AND v_nome_fantasia IS NOT NULL AND v_nome_fantasia <> '' THEN
    v_base := v_base||' · '||v_nome_fantasia;
  END IF;
  RETURN v_base;
END;
$$;

GRANT EXECUTE ON FUNCTION public.descricao_titulo_folha(uuid) TO authenticated;
