# Envio parcial da 2ª parcela do 13º — folha vira linha a linha (2026-12-17)

> O RH passa a mandar colaboradores da folha de 13º ao Financeiro quando quiser, sem precisar fechar a folha inteira. A seleção é por linha, o sistema decide sozinho qual parcela cada linha envia, e o status global da folha deixa de ser um botão e vira derivado do que de fato foi enviado.

## O que muda pro negócio

Antes: a folha de 13º tinha dois botões — "Fechar 1ª parcela" e "Fechar 2ª parcela" — e cada um empurrava todas as linhas elegíveis pro Financeiro em bloco. Isso quebrou em dois casos reais que apareceram em dez/2026:

1. **Reajustes aprovados em ondas**: RH recebeu uma planilha com 41 LIBERADO e 135 AGUARDANDO FEEDBACK. Precisava mandar os LIBERADO agora e os outros depois — mas o botão não deixava.
2. **Colaboradores fora da folha original**: 3 PJs cadastrados mas ausentes da `decimo_terceiro_linhas` foram incluídos por hotfix e precisavam enviar a 1ª parcela deles enquanto o resto da folha já estava na 2ª.

Depois: checkbox por linha. RH seleciona qualquer subconjunto, clica "Enviar selecionadas (N)", o sistema descobre se cada linha está pendente na 1ª ou na 2ª, e dispara um ou dois passos de confirmação (um por parcela). O status da folha (`rascunho → fechada_parcial_1 → fechada_parcial_2 → concluida`) muda sozinho quando 100% das linhas de uma parcela estão enviadas, é monotônico (nunca volta pra trás), e **não é mais um gate** — é apenas um indicador de progresso.

## Estado atual

- **Banco**: função SQL `recalcular_status_folha_13(uuid)` + trigger em `folhas_pagamento` (3 triggers separados por operação — Postgres não aceita `NEW` em AFTER DELETE). Status derivado de `folhas_pagamento.status IN ('enviada','aprovada','paga')` filtrando `decimo_terceiro_linhas.avos > 0`.
- **Função de progresso**: `progresso_folha_13(uuid)` retorna sempre 2 linhas (parcela 1 e 2) com contagens por estado (`enviadas`, `aprovadas`, `pagas`, `devolvidas`, `pendentes`, `elegiveis`).
- **Server action**: `enviarSelecionadasDecimoTerceiro({ folhaId, linhaIds[] })` em `app/(app)/rh/decimo-terceiro/actions.ts`. Lógica em `lib/decimo-terceiro/enviar-selecionadas-core.ts` (puro, testável). Reutiliza `montarFolhasParcela`. Idempotente via `ON CONFLICT (tenant, ano, mes, colab, origem, tipo, tipo_folha_ferias) DO NOTHING`. Devolução (`pendente_correcao`) vira UPDATE preservando o `id`.
- **UI** em `/rh/decimo-terceiro/[ano]`: faixa de progresso (server component consumindo `progresso_folha_13`), badge de estado por linha (10 estados possíveis em `estado-da-linha.ts`), checkbox por linha (só aparece em `_pendente | _devolvida`), menu de seleção (ESC fecha, aria completo), barra de seleção com botão "Enviar selecionadas (N)", modal de confirmação 1 ou 2 passos (mistura de parcelas → sequencial).
- **Testes de integração**: 4 testes do trigger + 2 testes da função de progresso + 8 testes da server action + 10 testes do helper `estadoDaLinha`. Todos verificam banco real via sandbox (`california-sandbox`).
- **Código legado deletado**: `fecharPrimeiraParcelaDecimoTerceiro`, `fecharSegundaParcelaDecimoTerceiro`, `fecharParcela` e o botão `BotaoFecharParcela` sumiram (313 linhas).

## Decisões que vão importar amanhã

- **Status é monotônico e automático**: nunca mais vai ter botão "Fechar X parcela". Se o Financeiro devolver uma folha (status `enviada → pendente_correcao`), o status global **não desce** — a linha volta a aparecer selecionável, mas a folha permanece `fechada_parcial_1`/`_2`. O "marco atingido" não se perde.
- **Trigger em 3 pedaços (INSERT, UPDATE, DELETE)**: Postgres rejeita `NEW` na WHEN clause de AFTER DELETE. Se alguém tentar reunir em um só, vai quebrar com `42P17`.
- **UPDATE trigger cobre reassignment**: se alguém fizer `UPDATE folhas_pagamento SET decimo_terceiro_linha_id = …` mudando de linha A pra linha B, o trigger recalcula **as duas folhas** (A e B). Hoje esse caminho não existe no código, mas a defesa está lá.
- **`ActionResult<T>` genérico foi adicionado em `lib/types.ts`**. 52 arquivos do projeto ainda têm `type ActionResult` local — a convenção legada é "declarar local". O global coexiste sem conflito agora, mas se alguém mexer em `lib/types.ts` e remover (ou renomear), quebra o import da action nova.
- **`react.cache` + `"use server"` não funciona no test runner**: por isso a lógica da server action vive em `lib/decimo-terceiro/enviar-selecionadas-core.ts` como função pura recebendo `SupabaseClient`. A action em si virou wrapper fino. Mesmo padrão já existe em `lib/nf/validar-input-ler-nf.ts`.
- **Testes de integração dependem de colaboradores reais do sandbox**: UUIDs `COLAB_A`/`COLAB_B`/`COLAB_C` hardcoded. Se deletarem esses colaboradores do sandbox, os testes quebram sem relação com o código.
- **MenuSelecao é componente próprio**: o projeto não tinha DropdownMenu shadcn, então o componente foi implementado do zero com popover+backdrop+ESC+aria. Se alguém adicionar o shadcn DropdownMenu, vale migrar.
- **Minors deferred**: `router.refresh()` dentro de `BarraSelecao` (acopla a Next.js), `loteAtual` aponta lote1 no estado `enviando` da 2ª parcela (resumo errado por ~500ms enquanto carrega), dupla chamada de `replicar_alocacao_para_folha` em UPDATEs (inofensiva, idempotente). Todos registrados no ledger SDD em `.superpowers/sdd/2026-12-17-envio-parcial-13o/progress.md`.

## O que fica pra próxima sessão

- **Objetivo**: importador CLT (Task 3 do plano original `2026-12-17-reajustes-13-envio-parcial-clt.md`). Hoje a 2ª parcela dos CLTs puros e a `parte_clt_segunda_parcela` dos híbridos ficam vazias no banco esperando o relatório da contabilidade.
- **Por onde começar**: definir o formato do relatório (xlsx? pdf? csv?) com o pessoal da contabilidade. A spec esqueleto está no plano original, Task 3, com 7 decisões abertas.
- **O que já está pronto pra suportar**: `decimo_terceiro_linhas` tem `parte_clt_segunda_parcela`, `parte_clt_desconto_inss`, `parte_clt_desconto_irrf`. A função `recalcular_status_folha_13` já conta linhas CLT normalmente. A UI mostra badge de estado pra qualquer tipo de linha. O caminho de envio já suporta híbrido (origem `california` para parte PJ + `contabilidade` para parte CLT).

## Rastros técnicos

Migrations aplicadas (projeto Supabase `avlwxyknvhlzvnysbzrg`):

```
20261217200001_recalcular_status_folha_13.sql
20261217200002_trg_folhas_pagamento_recalcula_status_folha_13.sql
20261217200003_fn_progresso_folha_13.sql
```

Commits (base `2568e554` → head `f0e21945`):

- `f89193bc` — feat(13o): funcao + trigger de status derivado monotonico na folha de 13o
- `d7edb479` — test(13o): monotonicidade e nao-reentrancia do trigger de status
- `48e094b3` — feat(13o): server action enviarSelecionadasDecimoTerceiro (envio parcial por linha)
- `c5cd10fa` — feat(13o): funcao progresso_folha_13 pra faixa de progresso
- `6a70bfad` — feat(13o): UI de envio parcial — checkbox por linha, modal de confirmacao, faixa de progresso
- `f0e21945` — refactor(13o): remove botoes legados fecharPrimeira/SegundaParcelaDecimoTerceiro (substituidos por envio parcial)

Plano SDD + ledger de execução preservados em `.superpowers/sdd/2026-12-17-envio-parcial-13o/` (gitignorado).
