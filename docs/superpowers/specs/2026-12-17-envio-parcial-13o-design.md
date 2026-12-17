# Envio Parcial da Folha de 13º — Design

**Data:** 2026-12-17
**Escopo:** módulo RH / 13º salário
**Autores:** Daniel + Claude

## Intenção e porquê

Hoje a folha de 13º tem fluxo tudo-ou-nada: RH clica "Fechar 1ª parcela" → todas as linhas elegíveis viram `folhas_pagamento` com `status='enviada'` em um único envio ao Financeiro; depois, "Fechar 2ª parcela" faz o mesmo com a 2ª. O status da folha (`decimo_terceiro_folha_status`) governa quando cada botão aparece.

Esse modelo quebra em dois cenários reais que apareceram em dez/2026:

1. **Reajustes aprovados em ondas** — RH recebe uma planilha de reajuste com 41 LIBERADO e 135 AGUARDANDO FEEDBACK. Precisa mandar os LIBERADO agora e os outros depois, sem esperar o lote inteiro.
2. **Colaboradores fora da folha original** — 3 pessoas com reajuste PJ estavam cadastradas mas não tinham linha em `decimo_terceiro_linhas` (foram adicionadas em dez/2026 via hotfix). Elas ainda precisam da 1ª parcela enviada **enquanto** o resto da folha já está na 2ª.

A solução é tornar o envio **por linha**, não por folha inteira. O RH seleciona N linhas, confirma, e o sistema envia o que estiver pendente de cada uma.

## Goals

- RH consegue enviar um subconjunto arbitrário de linhas ao Financeiro em qualquer momento do fluxo.
- O sistema deriva automaticamente qual parcela (1ª ou 2ª) está pendente pra cada linha selecionada.
- Linhas em estados diferentes (1ª pendente + 2ª pendente) podem ser selecionadas juntas; o sistema separa o envio com 2 confirmações sequenciais.
- Visualização por linha do estado atual (pendente/enviada/aprovada/paga/devolvida) de cada parcela.
- Faixa de progresso no topo mostra em tempo real quantos % de cada parcela estão em cada estado.
- Status global da folha (`decimo_terceiro_folha_status`) transiciona automaticamente conforme linhas são enviadas, sem botão manual.

## Non-goals

- Enviar parcela **por si só**, sem passar pela folha de 13 (a linha em `decimo_terceiro_linhas` continua sendo a origem obrigatória).
- Enviar colaboradores CLT puros por esse fluxo (parte CLT e parte CLT dos híbridos vem pelo importador do relatório da contabilidade — Task 3 separada).
- Edição de valores da parcela no momento do envio (edição acontece antes, no drawer da linha, igual ao fluxo atual).
- Mudança no fluxo do Financeiro: linhas enviadas continuam aparecendo na aba People do contas-a-pagar da mesma forma que hoje.

## Anti-goals

- **Ter dois caminhos de envio simultâneos** ("Fechar folha inteira" **e** "Enviar selecionadas") que fazem a mesma coisa com UX diferente. O design unifica: envio parcial é o único caminho; o equivalente ao antigo "fechar folha" é "selecionar todas pendentes".
- **Status global como gate**: nada na UI deve precisar olhar `decimo_terceiro_folhas.status` pra decidir se uma ação é permitida. Gate é sempre por linha.
- **Status com valores novos no enum** (`enviando_parcial`, etc.). Enum fica intocado; status vira derivado da realidade das linhas.
- **Devolução que faz o status voltar atrás**. Status é monotônico: uma vez atingido `fechada_parcial_1`, não volta pra `rascunho` só porque uma linha foi devolvida.

## Constraints

- **CLAUDE.md § FLUXO-BANCO:** se houver migration, segue o fluxo normal (numerada, aplicada pelo MCP, GRANT `authenticated`).
- **CLAUDE.md § PII:** zero nome real em docs, testes, migrations.
- **CLAUDE.md § PERFORMANCE:** derivação de progresso roda server-side (não puxar as 195+ folhas de pagamento no cliente); query agregada por parcela.
- **CLAUDE.md § ortografia pt-BR:** toda string visível com acentos.
- **CLAUDE.md §13º:** 2ª parcela PJ não cria avulsa automática ao enviar; só ao aprovar+pagar (comportamento atual preservado).
- **Idempotência:** re-selecionar e re-enviar a mesma linha já enviada é no-op (não cria duplicata em `folhas_pagamento`).
- **Multi-tenant:** toda query filtra `tenant_id`; policies RLS existentes continuam valendo.
- **Compatibilidade com legado:** DRE, dashboards e filtros que leem `decimo_terceiro_folhas.status` continuam funcionando porque o enum não muda e a semântica de "100% da parcela enviada" é preservada.

## Approaches consideradas

**A. Botão "Fechar X parcela" vira "Enviar selecionadas X"** — remove o fluxo tudo-ou-nada; pra enviar tudo, "selecionar todas + enviar". *Rejeitado:* dois cliques pro caso mais comum (envio em lote).

**B. Dois botões lado a lado** — mantém "Fechar X parcela" (envia tudo) + adiciona "Enviar selecionadas" (envia subconjunto). *Rejeitado:* duas ações similares na UI, usuário confunde qual usar; cria dois caminhos de código.

**C. Checkbox por linha + botão contextual único — ESCOLHIDO.** Checkbox em cada linha. Botão no topo mostra "Enviar selecionadas (N)" quando houver seleção, desabilitado quando N=0. "Selecionar todas pendentes da parcela K" fica como atalho no header da tabela (igual ao padrão de qualquer lista com seleção múltipla). Confirmação por parcela: se a seleção mistura 1ª pendente + 2ª pendente, o modal faz 2 passos sequenciais.

Razão da escolha: unifica o caminho, mantém o lote em 1-2 cliques, deixa a UI óbvia sobre o escopo da ação.

## Decisões de design

### 1. Seleção e ação

- **Checkbox por linha** em `decimo_terceiro_linhas`, exibido apenas quando a linha tem algo a enviar (1ª pendente, ou 1ª enviada/aprovada/paga e 2ª pendente, ou devolvida).
- Linhas com `avos=0`, com ambas as parcelas em `paga`, ou sem direito ao envio por esse fluxo (CLT puro) não mostram checkbox.
- Header da tabela: checkbox "selecionar todas" + dropdown "Selecionar: todas pendentes 1ª / todas pendentes 2ª / todas pendentes (mistura)".
- Botão fixo "Enviar selecionadas (N)" no topo, ao lado do título. Desabilitado se N=0.

### 2. Modal de confirmação

- Abre ao clicar "Enviar selecionadas".
- Resumo:
  - *"X linhas na 1ª parcela (R$ …)"*
  - *"Y linhas na 2ª parcela (R$ …)"*
- Se X > 0 e Y > 0 (mistura): dois passos — confirma 1ª parcela, depois confirma 2ª.
- Se só X > 0 ou só Y > 0: um passo.
- Cancelar em qualquer passo descarta tudo (nada enviado).

### 3. Server action: `enviarSelecionadasDecimoTerceiro`

Assinatura:

```ts
export async function enviarSelecionadasDecimoTerceiro(
  folhaId: string,
  linhaIds: string[],
): Promise<ActionResult<{
  enviadas_1a: number;
  enviadas_2a: number;
  novo_status: DecimoTerceiroFolhaStatus;
}>>
```

**Valores literais do enum `folha_tipo`** (confirmados em `app/(app)/rh/decimo-terceiro/actions.ts:1306-1309`):
- `'decimo_terceiro_1a_parcela'`
- `'decimo_terceiro_2a_parcela'`

Comportamento:

1. Carrega as linhas selecionadas (snapshot completo pra `montarFolhasParcela`) + o estado atual de `folhas_pagamento` existentes por `decimo_terceiro_linha_id` (join com filtro por tipo).
2. Pra cada linha, determina qual parcela está pendente:
   - Se não há `folhas_pagamento` com `tipo='decimo_terceiro_1a_parcela'` e `status IN ('enviada','aprovada','paga')` → envia 1ª.
   - Senão, se não há `tipo='decimo_terceiro_2a_parcela'` nesses estados → envia 2ª.
   - Senão → pula (idempotência).
   - **Caso especial devolução:** se existe `folhas_pagamento` em `status='pendente_correcao'`, trata como "a enviar" usando UPDATE (ver seção 10), não INSERT.
3. Chama `montarFolhasParcela(linhaParaMontar, numeroParcela)` de `lib/decimo-terceiro/montar-folhas-parcela.ts` pra cada linha-parcela. Essa função lib já trata híbrido (PJ+CLT), CLT puro e PJ/MEI — mesma lógica usada pelo fluxo atual.
4. **Insert idempotente:** usa o UNIQUE existente `folhas_pagamento_tenant_ano_mes_colab_origem_tipo_ff_idx` (confirmado no banco) via `INSERT ... ON CONFLICT (tenant_id, competencia_ano, competencia_mes, colaborador_id, origem, tipo, tipo_folha_ferias) DO NOTHING`. **Não** precisa criar UNIQUE novo.
5. Replica alocação via RPC `replicar_alocacao_para_folha` em cada folha nova (mesmo pattern do `fecharParcela` atual, actions.ts:1426).
6. Recalcula status global (próxima seção).
7. Registra audit: 1 ou 2 eventos conforme teve envio da 1ª e/ou 2ª.

### 4. Derivação automática do status global

Após qualquer envio, roda função SQL pra recalcular `decimo_terceiro_folhas.status`:

```sql
-- Novo status = o MAIOR marco atingido
CREATE OR REPLACE FUNCTION recalcular_status_folha_13(p_folha_id uuid)
RETURNS decimo_terceiro_folha_status
LANGUAGE plpgsql
AS $$
DECLARE
  v_elegiveis int;
  v_com_1a int;
  v_com_2a int;
  v_pagas int;
  v_novo decimo_terceiro_folha_status;
  v_atual decimo_terceiro_folha_status;
BEGIN
  SELECT status INTO v_atual FROM decimo_terceiro_folhas WHERE id = p_folha_id;

  SELECT COUNT(*) INTO v_elegiveis
  FROM decimo_terceiro_linhas WHERE folha_id = p_folha_id AND avos > 0;

  SELECT COUNT(DISTINCT dtl.id) INTO v_com_1a
  FROM decimo_terceiro_linhas dtl
  JOIN folhas_pagamento fp ON fp.decimo_terceiro_linha_id = dtl.id
  WHERE dtl.folha_id = p_folha_id
    AND dtl.avos > 0
    AND fp.tipo = 'decimo_terceiro_1a_parcela'
    AND fp.status IN ('enviada','aprovada','paga');

  SELECT COUNT(DISTINCT dtl.id) INTO v_com_2a
  FROM decimo_terceiro_linhas dtl
  JOIN folhas_pagamento fp ON fp.decimo_terceiro_linha_id = dtl.id
  WHERE dtl.folha_id = p_folha_id
    AND dtl.avos > 0
    AND fp.tipo = 'decimo_terceiro_2a_parcela'
    AND fp.status IN ('enviada','aprovada','paga');

  SELECT COUNT(DISTINCT dtl.id) INTO v_pagas
  FROM decimo_terceiro_linhas dtl
  JOIN folhas_pagamento fp ON fp.decimo_terceiro_linha_id = dtl.id
  WHERE dtl.folha_id = p_folha_id
    AND dtl.avos > 0
    AND fp.tipo = 'decimo_terceiro_2a_parcela'
    AND fp.status = 'paga';

  IF v_pagas = v_elegiveis AND v_elegiveis > 0 THEN
    v_novo := 'concluida';
  ELSIF v_com_2a = v_elegiveis AND v_elegiveis > 0 THEN
    v_novo := 'fechada_parcial_2';
  ELSIF v_com_1a = v_elegiveis AND v_elegiveis > 0 THEN
    v_novo := 'fechada_parcial_1';
  ELSE
    v_novo := 'rascunho';
  END IF;

  -- Monotônico: nunca volta
  IF v_novo < v_atual THEN
    RETURN v_atual;
  END IF;

  UPDATE decimo_terceiro_folhas SET status = v_novo, updated_at = now()
  WHERE id = p_folha_id AND status <> v_novo;

  RETURN v_novo;
END$$;
```

Monotonicidade garantida pelo `IF v_novo < v_atual THEN RETURN v_atual`.

**Enum confirmado no banco** (`SELECT enumsortorder FROM pg_enum`):
`rascunho=1 < fechada_parcial_1=2 < fechada_parcial_2=3 < concluida=4`. Comparação `<` direta entre valores do enum funciona nativamente (Postgres usa `enumsortorder`). Nenhuma função auxiliar `_ord()` necessária.

### 5. Trigger pra manter o status sincronizado

Além da chamada explícita na server action, criar trigger em `folhas_pagamento` AFTER INSERT/UPDATE/DELETE que chama `recalcular_status_folha_13` **escopado por `WHEN (NEW.decimo_terceiro_linha_id IS NOT NULL OR OLD.decimo_terceiro_linha_id IS NOT NULL)`** — evita acionamento em folhas mensais, férias, rescisões e bônus.

Garante que:

- Envio parcial → status atualiza.
- Devolução (Financeiro reprova = status `enviada` → `pendente_correcao`) → status NÃO desce (monotônico).
- Pagamento → status sobe pra `concluida` quando todas pagarem.

**Verificação de não-conflito com triggers existentes:**
- `fn_rescisao_propaga_pagamento_folha` (confirmado via `pg_proc`): só age quando `tipo='rescisao'`. Nunca afeta linhas de 13º. **Zero conflito.**
- `aplicar_fechamento_beneficios`: não escreve em `folhas_pagamento` com `decimo_terceiro_linha_id`. **Zero conflito.**
- Não há recursão: a trigger nova só lê de `folhas_pagamento` + atualiza `decimo_terceiro_folhas.status`. Nada reentra em `folhas_pagamento`.

### 6. Visualização por linha (badge na coluna "Status")

| Combinação de estado | Badge |
|---|---|
| Sem `folhas_pagamento` da 1ª | `1ª pendente` (cinza) |
| 1ª status=`enviada` | `1ª enviada` (azul) |
| 1ª status=`aprovada` | `1ª aprovada` (verde claro) |
| 1ª status=`pendente_correcao` | `1ª devolvida` (laranja) |
| 1ª status=`paga`, sem 2ª | `2ª pendente` (cinza) |
| 2ª status=`enviada` | `2ª enviada` (azul) |
| 2ª status=`aprovada` | `2ª aprovada` (verde claro) |
| 2ª status=`pendente_correcao` | `2ª devolvida` (laranja) |
| 2ª status=`paga` | `✓ concluído` (cinza/apagado) |
| `avos=0` | `sem direito` (cinza/apagado) |

Badges seguem o padrão visual existente no projeto (ver `components/ui/badge.tsx` + convenção de cores de `app/globals.css`).

### 7. Faixa de progresso no topo da folha

Server component renderiza card no topo mostrando:

```
1ª parcela: X enviadas · Y aprovadas · Z pagas · W pendentes (de T elegíveis)
2ª parcela: X enviadas · Y aprovadas · Z pagas · W pendentes (de T elegíveis)
```

Query agregada única (COUNT FILTER WHERE), sem puxar `folhas_pagamento` para o cliente.

### 8. Checkbox: quando aparece

Visible se a linha pode ter envio:

- `avos > 0` AND
- (não tem `folhas_pagamento` da 1ª em estado `enviada|aprovada|paga` **OU** 1ª está em estado `paga` e não tem `folhas_pagamento` da 2ª nesses estados) **OU** qualquer `folhas_pagamento` em `pendente_correcao` (devolução → reenvio).

Caso contrário, oculto (não cinza/desabilitado — apenas sai).

### 9. Audit events

Nova ação (ou reutilizar nomenclatura existente):

- `decimo_terceiro.parcela_1a.enviada_parcial`
- `decimo_terceiro.parcela_2a.enviada_parcial`

Metadata: `{ linhas_ids: uuid[], total_linhas: number, valor_total: number }`.

Uma por envio (1 ou 2 por chamada da action, nunca uma por linha — evita inflar `audit_events`).

### 10. Devolução pelo Financeiro

- Financeiro reprova uma folha específica → `folhas_pagamento.status` vai pra `pendente_correcao`.
- Trigger de devolução (hoje: `fn_rescisao_propaga_pagamento_folha` e similares) **não** apaga a `folhas_pagamento`; ela continua lá com `status=pendente_correcao`.
- A tela da folha de 13 detecta: linha tem `folhas_pagamento` em `pendente_correcao` → badge "1ª devolvida" ou "2ª devolvida", checkbox volta a aparecer.
- Próximo envio parcial dela: a server action precisa saber lidar com essa linha. Opções:
  - (a) Deletar a `folhas_pagamento` devolvida e inserir uma nova.
  - (b) Atualizar a existente (`UPDATE status='enviada'`).
- **Escolha: (b)** — UPDATE preserva o id, o histórico de `enviada_em`/`aprovada_em` fica no audit, e a operação é idempotente.

### 11. Remoção dos botões "Fechar 1ª/2ª parcela"

Deletar actions `fecharPrimeiraParcelaDecimoTerceiro` e `fecharSegundaParcelaDecimoTerceiro` (não ficam de legado — "selecionar todas pendentes + enviar" é equivalente). Remover referência na UI.

## O que fica pro builder

- Nome exato do componente de checkbox (reutilizar `Checkbox` do shadcn/ui).
- Layout exato da faixa de progresso (grid? card? decidir com o padrão do people-dashboard).
- Cores dos badges — usar variantes existentes do `Badge` (ver padrão de 14/12/2026 em `people-list`).
- Tamanho da modal de confirmação (`Dialog` ou `Drawer`? `Dialog` é padrão pra confirmação curta).
- Encoding do dropdown "Selecionar todas pendentes" — menu dropdown ou botão de ação secundária.
- Testes de `enviarSelecionadasDecimoTerceiro` cobrindo: envio 1ª, envio 2ª, mistura, idempotência, devolução → reenvio, linha com `avos=0` filtrada.

## Migrations necessárias

Após investigação direta no banco:

1. **~~UNIQUE `(decimo_terceiro_linha_id, tipo)`~~** — descartado. Já existe `folhas_pagamento_tenant_ano_mes_colab_origem_tipo_ff_idx` UNIQUE em `(tenant_id, competencia_ano, competencia_mes, colaborador_id, origem, tipo, tipo_folha_ferias)` que efetivamente impede duplicatas de 13º. `INSERT ... ON CONFLICT` usa esse índice.
2. **`CREATE OR REPLACE FUNCTION recalcular_status_folha_13(uuid)`** — nova.
3. **Trigger `trg_folhas_pagamento_recalcula_status_folha_13`** AFTER INSERT/UPDATE/DELETE em `folhas_pagamento` com `WHEN (NEW.decimo_terceiro_linha_id IS NOT NULL OR OLD.decimo_terceiro_linha_id IS NOT NULL)` — nova.
4. **~~Operador `<` para `decimo_terceiro_folha_status`~~** — descartado. Enum já tem `enumsortorder` 1→4 na ordem certa; comparação `<` direta funciona nativamente.

Total: **2 objetos novos**, zero `ALTER TABLE`.

## Fora do escopo desta entrega

- **Task 3** do plano: importador do relatório CLT. Essa Task preenche `parte_clt_*` em `decimo_terceiro_linhas` — não precisa alterar envio parcial.
- Reenvio em lote de linhas devolvidas (fluxo já coberto pela server action unificada).
- Edição de valores da parcela no momento do envio (continua no drawer da linha).
