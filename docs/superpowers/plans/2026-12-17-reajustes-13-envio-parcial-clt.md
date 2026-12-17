# Reajustes de 13º, Envio Parcial e Importação CLT — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolver a 2ª parcela do 13º/2026 da California em três entregas: (1) aplicar reajustes de PJ direto no banco a partir da planilha do RH, (2) dar ao RH a capacidade de enviar linhas selecionadas ao Financeiro sem precisar fechar a folha inteira, (3) importar o relatório da contabilidade pra atualizar a parte CLT e a parte CLT dos híbridos.

**Architecture:** Task 1 é hotfix de dados num bloco transacional único via MCP — nenhuma mudança de código. Task 2 reaproveita `folhas_pagamento` (tipo `decimo_terceiro_2a_parcela`) e introduz uma server action `enviarSelecionadasDecimoTerceiro`, com UI de seleção por checkbox na página `/rh/decimo-terceiro/[ano]`. Task 3 adiciona UI de upload + server action `importarCltDecimoTerceiro` que faz parser do relatório, match por nome/CPF e UPDATE nas colunas `parte_clt_*` e `desconto_*` das linhas existentes.

**Tech Stack:** Next.js App Router (server components + server actions), Supabase Postgres + RLS, React Hook Form + Zod, shadcn/ui, Tailwind, lucide-react, ExcelJS para parser, `node --test` + tsx para testes de lib pura.

**Spec:** `docs/superpowers/specs/2026-12-17-reajustes-13-envio-parcial-clt-design.md` (**a escrever antes de executar Tasks 2 e 3** — Task 1 vai direto pelo plano por ser hotfix de dados).

## Global Constraints

- **Fluxo de banco (CLAUDE.md § FLUXO-BANCO):** Task 1 não cria migration (só UPDATE/INSERT de dados). Tasks 2 e 3, quando tiverem mudança de schema, seguem o fluxo normal (migration numerada, aplicada pelo MCP, GRANT `authenticated`).
- **Multi-tenant:** toda query filtra `tenant_id='d2a02c10-9c7e-4157-8dd5-84bbf5a7044c'` (Agência California) nesta operação. Em código futuro, usar `session.activeTenant.id`.
- **PII (CLAUDE.md § PII):** nenhum nome real neste plano, em testes ou em commits. Placeholders: `COLABORADOR NNN EXEMPLO`, CPF `190.000.NNN-00`.
- **Decimo_terceiro fonte-verdade do cálculo:** `decimo_terceiro_linhas` é a verdade do que vai pra 2ª parcela. `folhas_pagamento` é a materialização do envio (criada por `fecharSegundaParcelaDecimoTerceiro` ou pela nova action da Task 2).
- **"Não recalcule":** linhas editadas manualmente carregam `editado_manualmente=true`; a função `recalcularFolhaDecimoTerceiro` **ignora** linhas com esse flag (confirmado em `actions.ts:646`).
- **Parte PJ vs CLT (ADR 220):** PJ puro: usa `segunda_parcela`. Híbrido (`clt_recibo`): usa `parte_pj_segunda_parcela` (vira folha PJ) + `parte_clt_segunda_parcela` (vai pra contabilidade). CLT puro: `parte_clt_segunda_parcela` com INSS/IRRF.
- **Ortografia pt-BR:** toda string visível com acentos corretos.
- **Tipos à mão:** `lib/types.ts` recebe novos tipos (ex: `EnvioSelecionadoInput`) no mesmo commit que o uso.

## Review Focus

Entradas que o plano implica mas que nenhuma task cobre diretamente — cada uma tem teste atribuído na lista abaixo:

1. **Planilha com nome que casa parcialmente** (ex: apelido entre parênteses, "dos" extra). Esperado: match normalizado (NFD + lower + remove não-alfanum); linhas não casadas vão pra um bloco separado "Não casaram — 7" com o nome como aparece na planilha e no banco. — **Task 1** (relatório de pré-aplicação deve expor).
2. **Diff zero (planilha = banco)** — 42 linhas. Esperado: regra "não toco", nem UPDATE nem marca `editado_manualmente`. — **Task 1** step de validação da contagem.
3. **Híbrido na planilha PJ.** Esperado: L da planilha vira `parte_pj_segunda_parcela`; `parte_clt_*` fica intocada; `segunda_parcela` total recalculada como `parte_pj + parte_clt`. — **Task 1**.
4. **Envio parcial com linha já enviada.** Esperado: tentar re-enviar a mesma linha é no-op (idempotência); UI oculta o checkbox pras já enviadas. — **Task 2**.
5. **Importar CLT depois do envio parcial.** Esperado: se a linha já virou `folhas_pagamento`, o import ajusta apenas `parte_clt_*` em `decimo_terceiro_linhas` (não mexe em `folhas_pagamento` já enviada); gera aviso no relatório pós-import. — **Task 3**.
6. **Híbrido inserido na Task 1 sem `parte_clt_*`.** Esperado: quando o relatório CLT chegar, o parser preenche `parte_clt_segunda_parcela` e recalcula `segunda_parcela`. — **Task 3**.

---

### Task 1 · Hotfix de dados — reajustes PJ na folha de 13º/2026

**Entrega:** reajustes da planilha `C:\Users\anton\OneDrive\Desktop\Califa\REAJUSTES.xlsx` aplicados em `decimo_terceiro_linhas` do tenant Agência California (`d2a02c10-9c7e-4157-8dd5-84bbf5a7044c`), ano 2026. Zero mudança de código. Operação executada em bloco transacional único via MCP Supabase.

**Files:**
- Criar (fora do repo): `C:\Users\anton\OneDrive\Desktop\Califa\_diagnostico-reajustes-aplicados.json` — relatório pós-aplicação com contagem e linhas afetadas por id. Nunca versionado.
- Modificar (dados): `decimo_terceiro_linhas` (UPDATE em ~127 linhas existentes + INSERT em 3 novas).

**Interfaces:**
- Consumes: estado atual do banco pré-aplicação (`folha 13 status='fechada_parcial_1'`, 195 linhas 2026, 0 linhas em `folhas_pagamento` tipo `decimo_terceiro_2a_parcela`).
- Produces: snapshot atualizado em `decimo_terceiro_linhas` que será materializado em `folhas_pagamento` quando Task 2 rodar (ou pela action atual `fecharSegundaParcelaDecimoTerceiro`).

**Dados-chave (congelados nesta sessão):**
- 169 nomes da planilha casam com `snapshot_nome` por normalização NFD + lower + remove não-alfanum; 7 não casam.
- Dos 7: 2 têm match óbvio no banco (nome do cadastro omite apelido entre parênteses, ou tem/não tem "dos" no meio) — ambos diff zero → regra "não toco".
- Dos 7: 5 não têm linha em `decimo_terceiro_linhas` apesar de existirem em `colaboradores` ativos. Desses 5: **3 com reajuste PJ** (1 híbrido +500, 2 PJ +1.000 cada) → INSERT novo. **2 sem reajuste** → fica de fora (RH decide depois).
- 42 linhas com diff zero → não toco.
- 110 linhas com planilha > banco + 17 com planilha < banco = 127 UPDATEs.
- 7 híbridos entre os UPDATEs → UPDATE em `parte_pj_segunda_parcela`, não em `segunda_parcela` direto.

- [ ] **Step 1: Gerar relatório pré-aplicação**

Rodar o script node já usado na sessão para produzir `_diagnostico-reajustes-aplicados.json` com, pra cada linha afetada: `decimo_terceiro_linha_id | colaborador_id | tipo_contratacao | segunda_parcela_antes | segunda_parcela_depois | parte_pj_antes | parte_pj_depois | operacao (UPDATE|INSERT)`. Fora do repo (Desktop/Califa). Vale como `git diff` do hotfix.

- [ ] **Step 2: Montar bloco transacional de UPDATEs (124 linhas PJ puro + 7 híbridos)**

Via MCP `supabase-write.execute_sql` num único `DO $$ ... $$` com validação por contagem. Estrutura:

```sql
DO $$
DECLARE v_updates_pj int; v_updates_hib int; v_inserts int;
BEGIN
  -- UPDATE PJ puro: segunda_parcela = L da planilha, editado_manualmente=true
  WITH novos(linha_id, novo_valor) AS (VALUES
    ('<uuid1>'::uuid, <L1>::numeric),
    -- ... 124 linhas
  )
  UPDATE decimo_terceiro_linhas dtl
  SET segunda_parcela = n.novo_valor,
      editado_manualmente = true,
      updated_at = now()
  FROM novos n
  WHERE dtl.id = n.linha_id;
  GET DIAGNOSTICS v_updates_pj = ROW_COUNT;
  IF v_updates_pj <> 124 THEN RAISE EXCEPTION 'update pj: esperava 124, atualizou %', v_updates_pj; END IF;

  -- UPDATE híbrido: parte_pj_segunda_parcela = L, segunda_parcela = parte_pj + parte_clt, editado_manualmente=true
  WITH novos(linha_id, novo_pj) AS (VALUES ...)
  UPDATE decimo_terceiro_linhas dtl
  SET parte_pj_segunda_parcela = n.novo_pj,
      segunda_parcela = n.novo_pj + COALESCE(dtl.parte_clt_segunda_parcela, 0),
      editado_manualmente = true,
      updated_at = now()
  FROM novos n
  WHERE dtl.id = n.linha_id;
  GET DIAGNOSTICS v_updates_hib = ROW_COUNT;
  IF v_updates_hib <> 7 THEN RAISE EXCEPTION 'update hibrido: esperava 7, atualizou %', v_updates_hib; END IF;

  -- INSERT 3 novas (1 híbrido + 2 PJ)
  INSERT INTO decimo_terceiro_linhas (
    tenant_id, folha_id, colaborador_id,
    snapshot_nome, snapshot_cpf, snapshot_tipo_contratacao, snapshot_funcao,
    snapshot_data_admissao, snapshot_salario, snapshot_empresa_id, snapshot_valor_recibo,
    avos, total_adiantado, primeira_parcela, segunda_parcela,
    parte_pj_primeira_parcela, parte_pj_segunda_parcela,
    parte_clt_primeira_parcela, parte_clt_segunda_parcela,
    desconto_inss, desconto_irrf, total_bruto, total_liquido,
    editado_manualmente, teve_reajuste_no_ano
  ) VALUES
    -- Híbrido (clt_recibo): parte_pj_segunda_parcela = L da planilha, parte_clt_*=NULL
    (...),
    -- PJ #1: segunda_parcela = L, primeira_parcela conforme planilha, total_adiantado conforme planilha
    (...),
    -- PJ #2: idem
    (...);
  GET DIAGNOSTICS v_inserts = ROW_COUNT;
  IF v_inserts <> 3 THEN RAISE EXCEPTION 'insert: esperava 3, inseriu %', v_inserts; END IF;

  RAISE NOTICE 'OK: pj=%, hib=%, inserts=%', v_updates_pj, v_updates_hib, v_inserts;
END$$;
```

Os valores VALUES são gerados no script node a partir da planilha. O script imprime o SQL completo pra conferência antes do `execute_sql`.

- [ ] **Step 3: Executar o bloco via MCP e verificar**

Se qualquer contagem falhar, o `RAISE EXCEPTION` força rollback automático (toda função PL/pgSQL anônima roda numa transação implícita). Pós-execução:

```sql
SELECT
  COUNT(*) FILTER (WHERE editado_manualmente) AS editadas,
  COUNT(*) AS total,
  (SELECT COUNT(*) FROM decimo_terceiro_linhas dtl
    JOIN decimo_terceiro_folhas dtf ON dtf.id = dtl.folha_id
   WHERE dtf.tenant_id='d2a02c10-9c7e-4157-8dd5-84bbf5a7044c' AND dtf.ano=2026) AS total_pos_insert
FROM decimo_terceiro_linhas dtl
JOIN decimo_terceiro_folhas dtf ON dtf.id = dtl.folha_id
WHERE dtf.tenant_id='d2a02c10-9c7e-4157-8dd5-84bbf5a7044c' AND dtf.ano=2026;
```

Esperado: `editadas=134` (127 UPDATEs + 3 INSERTs + 7 híbridos — contados conforme a divisão exata validada no step 2), `total=198` (195 originais + 3 INSERTs).

- [ ] **Step 4: Gerar relatório pós-aplicação**

Mesmo script node, mas puxando o estado ATUAL do banco e comparando com a planilha. Grava em `_diagnostico-reajustes-aplicados.json` (sobrescreve o pré-aplicação). Deve mostrar 0 divergências pros LIBERADO e pros AGUARDANDO FEEDBACK que entraram no lote.

- [ ] **Step 5: Confirmar com o Daniel que o relatório pós-aplicação bate**

Abrir o JSON lado a lado com a planilha e confirmar visualmente. Não há commit — é hotfix de dados.

---

### Task 2 · Enviar linhas selecionadas ao Financeiro (envio parcial)

**Entrega:** o RH escolhe N linhas da folha de 13º e envia só essas pro Financeiro, sem fechar a folha inteira. Reutiliza o fluxo atual (linha vira `folhas_pagamento` com `status='enviada'` e `tipo='decimo_terceiro_2a_parcela'`).

**Status desta task:** ESQUELETO — precisa de brainstorm/spec dedicado.

**Files a criar/modificar (estimado):**
- Modify: `app/(app)/rh/decimo-terceiro/[ano]/page.tsx` (adicionar checkbox por linha)
- Create: `app/(app)/rh/decimo-terceiro/[ano]/_components/envio-parcial-bar.tsx` (barra fixa com "Enviar N selecionados" quando houver seleção)
- Modify: `app/(app)/rh/decimo-terceiro/actions.ts` (nova action `enviarSelecionadasDecimoTerceiroSegundaParcela(folhaId: string, linhaIds: string[])`)
- Possível migration: novo valor em `decimo_terceiro_folha_status` se decidirmos criar status `fechada_parcial_2_parcial` (a decidir no spec).

**Pontos abertos pro spec/brainstorm:**

- [ ] **Decisão 1:** a action valida que o status da folha é `fechada_parcial_1` ou cria status novo `enviando_parcial_2`? Ponto focal: como a UI sinaliza "folha 2ª parcela em progresso de envio parcial".
- [ ] **Decisão 2:** idempotência — linha já com `folhas_pagamento` criada pra ela (`decimo_terceiro_linha_id` em uso com `tipo='decimo_terceiro_2a_parcela'`) deve ter o checkbox desabilitado? Ou mostrar "já enviada" + opção de "cancelar envio" (reverter)?
- [ ] **Decisão 3:** quando TODAS as linhas forem enviadas por partes, a folha vira `fechada_parcial_2` automaticamente? Ou continua precisando de um "Fechar folha" final?
- [ ] **Decisão 4:** o botão atual "Fechar 2ª parcela" fica? Vira "Enviar todos pendentes"? O UX precisa evitar o RH clicar os dois (envio parcial + fechar) e gerar duplicata.
- [ ] **Decisão 5:** audit — cada envio parcial gera `audit_events.acao='decimo_terceiro.parcela_2a.enviada_parcial'` com `metadata.linhas_ids`?
- [ ] **Decisão 6:** devolução pelo Financeiro de uma linha enviada parcialmente — volta pra `decimo_terceiro_linhas` como linha disponível pra re-envio? (Hoje, "Aprovada → paga" é 1-way; "Aprovada → reprovada" devolve. Precisa ver como a devolução interage com envio parcial.)

**Review Focus relacionado:** item 4 (idempotência) e item 5 da seção global precisam de teste quando a spec existir.

---

### Task 3 · Importar relatório CLT (parser)

**Entrega:** upload do relatório da contabilidade com os valores de CLT (parte CLT dos híbridos + CLT puro), com parser que atualiza `parte_clt_segunda_parcela`, `parte_clt_desconto_inss`, `parte_clt_desconto_irrf` (e equivalentes) nas linhas correspondentes em `decimo_terceiro_linhas`, recalculando `segunda_parcela` total e `total_liquido`.

**Status desta task:** ESQUELETO — precisa do formato do relatório (pdf? xlsx? csv?) e brainstorm/spec.

**Files a criar/modificar (estimado):**
- Create: `lib/decimo-terceiro/parser-relatorio-clt.ts` (parser puro, testável com `node --test`)
- Create: `lib/decimo-terceiro/parser-relatorio-clt.test.ts`
- Create: `app/(app)/rh/decimo-terceiro/[ano]/_components/importar-clt-drawer.tsx`
- Modify: `app/(app)/rh/decimo-terceiro/actions.ts` (nova action `importarCltDecimoTerceiro(folhaId, arquivoBase64)`)
- Possível: novo bucket Storage `decimo-terceiro-relatorios-clt/` pra guardar o arquivo original (auditoria).

**Pontos abertos pro spec/brainstorm:**

- [ ] **Decisão 1:** formato do relatório — xlsx (ExcelJS), pdf (pdfjs), ou csv. Define o parser e o teste.
- [ ] **Decisão 2:** chave de match — nome (NFD + lower + remove não-alfanum) ou CPF? Se a contabilidade usa CPF, melhor casar por CPF e usar nome como validação cruzada. A planilha de REAJUSTES casou 169/176 por nome normalizado; relatório CLT pode ser melhor que isso se tiver CPF.
- [ ] **Decisão 3:** preview antes de aplicar — mostrar "N linhas vão ser atualizadas, X não casaram" com confirmação. Igual pattern da importação de folha. Reutilizar `lib/nf/arquivos-da-nf`?
- [ ] **Decisão 4:** idempotência — rodar o import 2x com o mesmo relatório não duplica nada (UPDATE, não INSERT). Linha com `editado_manualmente=true` **pela parte PJ** aceita UPDATE na parte CLT? Resposta provável: sim, porque `editado_manualmente` protege contra `recalcularFolhaDecimoTerceiro`, não contra override manual do admin/RH.
- [ ] **Decisão 5:** linhas não casadas no relatório (ex: colaborador CLT cadastrado na contabilidade mas sem linha na folha de 13) — gerar relatório e deixar o RH decidir manualmente (igual ao Step 5 da Task 1).
- [ ] **Decisão 6:** se o relatório trouxer parte CLT pra alguém que não é híbrido/CLT no banco (ex: alguém virou PJ depois), tratar como erro no preview.
- [ ] **Decisão 7:** quando o híbrido inserido na Task 1 (sem `parte_clt_*`) receber import, recalcular `segunda_parcela = parte_pj + parte_clt`. Teste explícito desse caso.

**Review Focus relacionado:** itens 5 e 6 da seção global precisam de teste quando a spec existir.

---

## Ordem de execução recomendada

1. **Task 1 agora** — hotfix de dados, não bloqueia nada, zero mudança de código. Permite o fluxo atual de "Fechar 2ª parcela" rodar com os valores corretos de PJ.
2. **Task 3 em seguida** — assim que o relatório da contabilidade chegar. Preenche a parte CLT.
3. **Task 2 por último** — depois que o RH e Financeiro validarem o uso com envio total; só então faz sentido investir em envio parcial.

Alternativa: se a urgência é mandar PJ pro Financeiro em partes **antes** do CLT chegar, Task 2 sobe pra 2º.

## Self-Review

- **Cobertura spec:** Task 1 coberta integralmente (dados congelados nesta sessão). Tasks 2 e 3 marcadas como ESQUELETO, pontos abertos listados pra brainstorm. Nenhum requisito do usuário ("reajustar valores", "envio selecionado", "importar CLT") sem task atribuída.
- **Step scan:** Task 1 steps são todos acionáveis com saída verificável. Tasks 2/3 marcam decisões abertas como checkbox pra guiar o próximo brainstorm — não é implementação, é checklist de spec.
- **Type consistency:** tipos citados (`EnvioSelecionadoInput`, `folha_linha_status`, `parte_clt_*`) existem ou são o padrão do projeto. Task 1 usa só colunas reais do schema atual.
- **Review Focus:** 6 itens, cada um com task atribuída.
- **Proporção:** plano maior que a spec implícita, aceitável porque Task 1 é operação destrutiva em produção que exige detalhamento. Tasks 2/3 ficam curtas (esqueleto) até ganharem spec.
