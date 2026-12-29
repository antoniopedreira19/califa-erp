# Handoff — Jobs

Registro da implementação dos designs do módulo de Jobs, mais as decisões de
modelagem e de negócio tomadas junto com o time durante a execução.

O documento tem **cinco partes**, mais as entregas avulsas que vieram
depois delas:

| Parte | Design | Telas | Seções |
|---|---|---|---|
| **I** | `Jobs - Fluxo.dc.html` + `Chat Job.dc.html` | as quatro abas do detalhe do job | 1 a 11 |
| **II** | `Jobs - Lista e Projeto.dc.html` | lista de jobs e visão agregada do projeto | 12 a 17 |
| **III** | `Orcamento - BV - Opcoes.dc.html` | BV na Planilha Interna + travas na errata | 18 a 23 |
| **IV** | `Comparativo Cores - Orcamento e Job.dc.html` | cor dos blocos e faixa do agrupamento, nas 2 telas de planilha | 24 e 25 |
| **V** | planilhas oficiais do time (sem design) | Faturamento previsto × Valor do Job, nas telas de Totais, lista e erratas | 26 a 29 |

> A Parte IV é transversal aos módulos de Orçamento e Job. A regra vive em
> `docs/09-identidade-visual-ui.md`; aqui fica só o que é do Job.

### Entregas avulsas (seções 30+)

Cada uma nasceu de um pedido pontual, não de um design fechado — por isso
não formam parte própria. Estão em ordem cronológica no fim do arquivo.

| Seção | Entrega | Data | Commit | Migration |
|---|---|---|---|---|
| 30 | `A · Repasse` na calha: BV **e** PP na mesma linha | 2026-08-13 | — | — |
| 31 | Navegação por teclado nas planilhas | 2026-08-13 | — | — |
| 32 | Planilha Interna visível antes da abertura | 2026-08-17 | `a21b910` | — |
| 33 | PPs parciais por item + parcelas de pagamento | 2026-08-17 | `f2d3ccf` | `20260817000002` |
| 34 | PDF da PP: um documento por parcela | 2026-08-17 | `93b58ea` | — |

As seções **32 a 34** são o Grupo D do plano de alterações de telas
(Telas 2.1, 2.2 e 2.3), executado numa sessão em 17/08/2026. As regras de
negócio que elas fixaram viraram `docs/decisions/013-realizado-antes-da-abertura.md`
e `docs/decisions/014-pps-parciais-e-parcelas.md`.

> ⚠️ **As três estão sem verificação no navegador.** Lint, `tsc` e build
> limpos; o trigger de saldo foi exercitado direto no banco. A conferência
> logada ficou para uma etapa final, depois de todas as telas do plano —
> decisão do Tiago em 17/08/2026. O caso mais importante a rodar lá é a
> emissão real de uma PP parcelada.

---

# Parte I — as quatro abas do detalhe do job

**Datas:** 2026-08-03 (entrega 1) · 2026-08-04 (entregas 2–5)
**Origem do design:** projeto Claude Design `69342d83-28d9-4bea-a8af-c99e233f5f13`,
arquivos `Jobs - Fluxo.dc.html` e `Chat Job.dc.html`, lidos via MCP `claude_design`.
**Branch:** `design/planilha-interna`

---

## 1. Status

| Entrega | Estado |
|---|---|
| **1 — Planilha Interna conforme o design** | ✅ `58f2c02` (2026-08-03) |
| **2 — Aba Pedidos de Produção + ciclo de avaliação** | ✅ `0920bb9` (2026-08-04) |
| **3 — Erratas do orçado + default 1 em QT/DM** | ✅ `97cb26c` (2026-08-04) |
| **4 — "Em produção" removido, "Finalizado" vira "Encerrado"** | ✅ `69831e5` (2026-08-04) |
| **5 — Aba Comunicação com chat e realtime** | ✅ `84e3e96` (2026-08-04) |

`tsc --noEmit`, `next lint` e `next build` limpos em todas. Todas verificadas
de ponta a ponta no browser contra o banco real — as seções abaixo dizem o que
foi conferido em cada uma.

O design está **completo**: as quatro abas do mock entraram.

---

## 2. Decisões de negócio tomadas nesta sessão

Registradas aqui porque nenhuma delas está no design nem no código — vieram de
perguntas ao time durante a execução.

| Tema | Decisão |
|---|---|
| **Nomenclatura** | "Pedido de Compra" passa a se chamar **"Pedido de Produção"** em toda string visível. Tabela e colunas continuam `pedidos_compra`. O PDF em `lib/pdf/pedido-compra.ts` já dizia "Pedido de Produção" — o rename corrigiu uma inconsistência que já existia. |
| **Rentabilidade %** | Divide pelo **orçado**, não pelo custo. Contraria os percentuais do mockup, mas mantém uma definição só entre a Planilha Interna e a tela de versão do orçamento. |
| **Bloco VARIAÇÃO** | Removido da planilha, seguindo o design. A comparação passa a ser a linha "Rentabilidade" no rodapé de cada grupo. |
| **Ciclo da PP** | Criado agora (`em_avaliacao` / `pago` / `rejeitada` / `cancelada`), antecipando o que a spec da Fase 2 tinha jogado pra Fase 3. |
| **"Pago"** | Flag simples aplicada pelo financeiro, com data informada (pode ser retroativa). O botão continua se chamando **"Dar Baixa"** e o status resultante é **Pago**. Contas a pagar de verdade (`lancamentos_financeiros`, estorno) continua pendente e vai partir daqui. |
| **Nome da tela do financeiro** | `/financeiro/pedidos-compra` passa a se chamar **"Contas a Pagar"** (título, breadcrumb e card do hub). A **rota não mudou**, pra não quebrar links existentes. |
| **Valor da PP** | ⚠️ **Mudou em 01/09/2026** (decisão 035). Era um campo só, `Quantidade`, e o valor saía de `quantidade × (total do item ÷ QT orçada)` — conta que embutia o D/M dentro do "unitário" e fazia a tela chamar de unitário um número que era o total. Agora o formulário abre com **R$ Unit., QT e D/M**, as mesmas colunas do item na planilha, e o valor é o **produto dos três**, ao vivo. Os três são do GP: o unitário da PP **pode diferir** do orçado (é o desconto do fornecedor). `pedidos_compra` ganhou `valor_unitario` e `dias_meses`; as funções `valorDaPP`/`unitarioEfetivo` foram **removidas** de `lib/calculos/pps-item.ts`. O **PDF da PP não mudou** — continua imprimindo quantidade e valor, sem a decomposição. |
| **Teto da PP** | ⚠️ **Reafirmado em 01/09/2026** (decisão 035). Continua sendo **só o saldo em R$** do item, no cliente e no trigger `pp_valida_saldo_do_item`. **Quantidade não limita:** um item orçado como `R$ 5.000 × 1 × 2` aceita uma PP de `R$ 2.500 × 1 × 4` — 4 diárias num item de 2, pelos mesmos R$ 10.000. O aviso de estouro passou a aparecer **ao vivo** dentro do bloco de valor, e não só no erro do topo ao clicar em Gerar PP. |
| **Campos da PP nascem vazios** | ⚠️ **Estendido em 01/09/2026** (decisão 035). Valia para `Descrição` e `Quantidade` desde 17/08; agora vale para **R$ Unit., QT e D/M**: preenchê-los com o orçado induziria a pedir o item inteiro a um fornecedor só. A decomposição do orçado (`5.000,00 × 1 × 2`) fica no cartão de cima, como referência. **Exceção:** a correção de PP rejeitada abre **com** os valores gravados — ali o GP conserta um documento que já existe. |
| **Decomposição do REALIZADO** | ⚠️ **Mudou em 01/09/2026** (decisão 035 §7). Antes derivava por rateio (`dias_meses` fixo em 1, unitário = total ÷ QT), o que contradizia o formulário. Agora: **com UMA PP no item**, as colunas R$ Unit., QT e D/M trazem o trio daquela PP e a linha fica idêntica ao que o GP digitou; **com mais de uma**, ficam **zeradas** e a planilha mostra `— · — · —`, porque a soma de compras diferentes produziria um unitário que nunca foi contratado. A quebra vive na tela de PPs do item, e o chip `PPs · N` da calha leva até ela. **`total_realizado` está correto nos dois casos** — é a soma dos `valor`, e nenhum cálculo do sistema deriva dinheiro das outras três colunas. Zerar bastou: `CelulaLeitura` e o card da visão agregada já tratam zero como travessão. |
| **Verba de Produção: emissão** | ⚠️ **Corrigido em 01/09/2026.** Nunca tinha emitido: a validação do responsável filtrava `profiles.tenant_id`, coluna que **não existe**, então toda PP de verba morria em "Responsável inválido ou não encontrado". Passou a checar por `listActiveMembers`, a MESMA fonte que monta a lista da tela — o formulário não oferece mais nome que o servidor recusa. |
| **Reenvio de PP: PDF** | ⚠️ **Corrigido em 01/09/2026.** Nunca tinha salvado: o reenvio regera o PDF sobre o mesmo path, e `upsert` sobre objeto existente é UPDATE no Storage — o bucket `pedidos-compra` tinha policy de INSERT, SELECT e DELETE e **nenhuma de UPDATE**. Falhava em "new row violates row-level security policy" **antes** de gravar a correção (a PP não era corrompida, só não avançava). Migration `20260901160001` acrescenta `pp_storage_update` com o mesmo predicado das irmãs. |
| **Lista de Jobs: filtros** | ⚠️ **Mudou em 01/09/2026** (decisão 036). A barra abre com a chave **Meus / Todos** (`components/ui/chave-meus-todos.tsx`), e **Meus é o padrão** — "meu" é `jobs.responsavel_id = usuário` (12 de 29 hoje). As cinco pílulas de status viraram um **Select de seleção única**, ao lado de dois Selects novos, **Produto** e **Regional**. Perda aceita: não dá mais para combinar dois status. Trigger ganha borda vermelha quando o filtro está aplicado. |
| **Lista de Jobs: colunas** | ⚠️ **Novas em 01/09/2026** (decisão 036). **Produto** e **Regional**, entre Projeto e Cliente. Saem do **próprio job** (`jobs.produto`, `jobs.regional_id`), não do projeto: os dois divergem na base — o JOB-0003 é "Ativação de marca" num projeto "Pevetech". A coluna **Projeto ficou** (o design a removia; instrução do Tiago foi manter o resto como está). |
| **Lista de Jobs: descritivos** | ⚠️ **Novo em 04/09/2026** (decisão 051). Um ícone ao lado do nome abre o descritivo num **cartão ancorado** sobre a tabela: o do **projeto na faixa do grupo** (`projetos.descricao`) e o do **job na linha** (`jobs.observacoes`). Um por vez; fecha com clique fora, X ou `Esc`, e o clique dentro NÃO fecha (dá para copiar o texto). Do cartão do job há um salto para o do projeto. Registro anterior à obrigatoriedade da 043 fica com o **ícone apagado** — hoje 27 dos 30 jobs. A busca **não** olha o descritivo (decisão do Tiago, 04/09). Componente: `components/ui/descritivo-popover.tsx`. |
| **Lista de Jobs: faixa do projeto** | ⚠️ **Corrigido em 04/09/2026.** A faixa usava `colSpan={10}` numa tabela de **12 colunas** e morria antes de "Valor total" e "Status", deixando o fim de cada linha de projeto em branco. |
| **"Marca" (era "Produto")** | ⚠️ **Renomeado em 02/09/2026** (decisão 037). O rótulo mudou na coluna e no filtro da lista de Jobs, na ficha e no editor do job, nas telas de abertura do Financeiro e no PDF da PP. Os nomes técnicos **não** mudaram: segue `jobs.produto`, alimentado por `projetos.produto_id` → `cliente_produtos` na abertura. |
| **Descritivo do job** | ⚠️ **Ganhou origem em 02/09/2026** (decisão 037). `jobs.observacoes` continua nascendo no modal de envio para abertura, mas agora chega **pré-preenchido** com o Descritivo escrito no orçamento (`orcamentos.descritivo`). Segue editável no modal, e job já enviado manda no que aparece — sobrescrever apagaria a edição feita ali. |
| **Cancelar PP** | Existe **só na aba de PPs do job**, e só pra PP em avaliação ou rejeitada. Saiu da Planilha Interna e da caixa do financeiro. |
| **PDF no reenvio** | Regerado sobrescrevendo o anterior no mesmo path. É o documento que vai pro fornecedor e o que o financeiro confere — não pode contradizer a PP. |
| **Anexo na emissão da PP** | Obrigatório (mín. 1): a nota do fornecedor já existe quando o pedido é feito, e é ela que o justifica. ⚠️ **Exceção desde 27/08/2026:** PP de **Verba de Produção** sai SEM anexo — ela é adiantamento, o dinheiro vai para o responsável interno *antes* de existir nota. As notas dela entram na **prestação de contas**, que exige no mínimo uma (`fecharPrestacaoVerba`). A trava é no cliente e na server action; a devolução do saldo (`pp_verba_devolucoes`) não tem anexo e nunca teve. |
| **Errata: onde grava** | O job ganha **cópia própria** dos itens orçados. A versão aprovada continua sendo o documento que o cliente aprovou e segue read-only. |
| **Errata: o que edita** | ⚠️ **Mudou em 27/08/2026** (decisão 030). Era "só R$ unitário e tipo de custo; QT, D/M, adição e remoção ficaram fora". Agora a errata corrige **R$ unitário, QT, D/M e tipo**, **cria** linha (normal ou vermelha) e **remove** linha. |
| **Errata: onde acontece** | ⚠️ **Mudou em 27/08/2026** (decisão 030). "Alterar orçado" abria um drawer com uma segunda tabela; agora ele liga o **modo errata** na própria Planilha Interna, e o rodapé vira a barra da errata. |
| **PP: gerar × enviar** | ⚠️ **Mudou em 08/09/2026** (decisão 056). Gerar PP era do job já aberto; agora vale também na **pré-abertura** (`aguardando_abertura` e `rejeitado_financeiro`), junto com editar, cancelar e marcar "todas as PPs geradas". O **envio ao financeiro** é que continua esperando a abertura — a PP fica `gerada`, no job, como já ficava na revisão de abertura por errata (040). `jobAceitaAcoesPlanilha` deixou de valer para PP: nasceram `jobAceitaGerarPP` e `jobAceitaEnvioDePP` em `lib/types.ts`, e `barrarEnvioEmRevisao` virou **`barrarEnvioDePP`**, com as duas travas do envio. BV e errata **não** mudaram. |
| **Errata: o botão e o planejado** | ⚠️ **Mudou em 07/09/2026** (decisão 054). O botão passou a se chamar **"Realizar errata"** ("Realizando errata" quando ligado). E a errata abre o **PLANEJADO** (R$ Unit., QT, D/M) da linha nova e da linha existente cujo **orçado mudou** — planejado sozinho não é errata; sem mudança no orçado as células ficam de leitura com o motivo no `title`. `A`/`D` seguem espelhando; vermelha e save seguem zeradas. O histórico (`jobs_erratas_itens`) gravou os oito números do planejado e o card de Erratas ganhou a coluna **Planejado**. |
| **Errata: agrupamento** | ⚠️ **Mudou em 27/08/2026** (decisão 030). Era "título obrigatório e justificativa opcional". Agora é **um campo só, "Descrição da errata", obrigatório** — ele grava em `titulo`, e a coluna `justificativa` **foi removida do banco** no mesmo dia. |
| **Errata: permissão** | Liberada pra qualquer usuário nesta fase (decisão explícita do time, com intenção de travar mais tarde). Exige job em "Aberto". ⚠️ **27/08/2026:** criar linha normal e remover linha passaram a ter gate próprio (`podeEditarLinhas`), hoje aberto para todos; criar **linha vermelha** nunca terá gate. |
| **Errata: depois de gravar** | ⚠️ **Novo em 27/08/2026** (decisão 030). Toda errata sobre job já aberto marca `jobs.abertura_em_revisao`: o job volta ao mural de abertura do financeiro e o **envio para faturamento fica fechado** até a abertura ser salva de novo. O status do job não muda. |
| **Linha vermelha** | ⚠️ **Nova em 27/08/2026** (decisão 030). Orçado e planejado zerados (o banco cobra), só recebe realizado por PP, e é **isenta do teto do orçado** no `pp_valida_saldo_do_item`. |
| **Chave da planilha** | ⚠️ **Mudou em 27/08/2026** (decisão 030). `ItemPlanilhaJob.id` era o id do item da VERSÃO; agora é o da **cópia do job** (`jobs_itens_orcado.id`). `jobs_itens_realizado` e `itens_bv` ganharam `job_item_orcado_id`. A linha criada por errata não existe na versão, e por isso a chave antiga não servia mais. ⚠️ **A escrita do BV ficou para trás nessa troca** e só foi consertada em 11/09/2026 (decisão 071) — ver seção 19.2. |
| **Status do job** | "Em produção" removido — nunca separou nada. "Finalizado" virou "Encerrado". |
| **Chat: remetente** | A área vem do **papel**, não de um toggle. No mock qualquer um escolhia, o que permitiria um GP se passar pelo financeiro. |
| **Chat: cards automáticos** | Montados na leitura, não gravados. |
| **Chat: anexos** | Ficaram pra depois; botão de clipe desabilitado com tooltip. |

---

## 3. Entrega 1 — Planilha Interna

**Commit:** `58f2c02` · aba antes chamada "Rentabilidade".

### Arquivos

| Arquivo | Mudança |
|---|---|
| [`job-tabs.tsx`](app/(app)/jobs/[jobId]/job-tabs.tsx) | aba renomeada pra "Planilha Interna" |
| [`job-item-realizado-table.tsx`](app/(app)/jobs/[jobId]/realizado/job-item-realizado-table.tsx) | +coluna Categoria, −bloco VARIAÇÃO, +linha Rentabilidade no rodapé |
| [`job-totais-card.tsx`](app/(app)/jobs/[jobId]/realizado/job-totais-card.tsx) | reescrito conforme o design |
| [`lib/calculos/versao-totais.ts`](lib/calculos/versao-totais.ts) | nova `calcularRentabilidade`, reusada por `calcularTotaisPlanejados` |
| [`job-realizado-section.tsx`](app/(app)/jobs/[jobId]/realizado/job-realizado-section.tsx) · [`job-grupo-card.tsx`](app/(app)/jobs/[jobId]/realizado/job-grupo-card.tsx) · [`page.tsx`](app/(app)/jobs/[jobId]/page.tsx) | propagação de `categoriasMap` |

### Card de Totais

Passa a ter, na ordem do design: tabela de agrupamentos com "Total dos custos"
e "Rentabilidade"; painel "Fechamento do orçado · por tipo de custo"; painel
"Resultado" com o box "Composto por" e o "Resultado geral"; nota de fórmulas
no rodapé.

As fórmulas foram validadas contra os números do próprio mockup e depois
conferidas na tela com dados reais (JOB-0002): honorários 12% sobre A+B+D =
R$ 13.446,00; impostos gross-up sobre B+C+honorários = R$ 11.048,87;
faturamento R$ 136.544,87; resultado operacional R$ 107.496,00 — que é
exatamente honorários + rentabilidade, a identidade que o box "Composto por"
promete.

### Ponto de atenção

A coluna **Categoria aparece vazia** até alguém cadastrar categorias em
`/categorias` e atribuí-las aos itens: no momento da entrega havia 0 categorias
no tenant e 0 dos 166 itens com `categoria_id`.

---

## 4. Entrega 2 — aba Pedidos de Produção

**Commit:** `0920bb9`
**Migration:** `20260804043443_pp_ciclo_status_avaliacao.sql`

### Banco

`emitida` foi **renomeada** pra `em_avaliacao` (rename migra as rows junto: toda
PP emitida estava, de fato, aguardando avaliação). Entraram `pago` e `rejeitada`.
Colunas novas: `pago_em`, `pago_por`, `rejeitada_por`, `rejeitada_em`,
`motivo_rejeicao`.

O unique parcial `uniq_pp_ativa_por_item_realizado` continua valendo — o
predicado é `status <> 'cancelada'`. Ou seja, PP rejeitada **continua ocupando o
item**: o GP corrige e reenvia, não duplica. Só o cancelamento libera.

### Arquivos

| Arquivo | Mudança |
|---|---|
| [`pps/job-pps-section.tsx`](app/(app)/jobs/[jobId]/pps/job-pps-section.tsx) | aba nova: cards, chips, busca, tabela e trilha de cancelar |
| [`pps/editar-pp-drawer.tsx`](app/(app)/jobs/[jobId]/pps/editar-pp-drawer.tsx) | correção da PP rejeitada, com o motivo em destaque |
| [`pps/pp-status-chip.tsx`](app/(app)/jobs/[jobId]/pps/pp-status-chip.tsx) | chip de status |
| [`realizado/actions-pp.ts`](app/(app)/jobs/[jobId]/realizado/actions-pp.ts) | `reenviarPedidoCompra`, `prefixoAnexosPedidoCompra`; cancelamento com a nova regra |
| [`financeiro/pedidos-compra/actions.ts`](app/(app)/financeiro/pedidos-compra/actions.ts) | `marcarPagaFinanceiro` e `rejeitarPedidoCompraFinanceiro` entram; `cancelarPedidoCompraFinanceiro` **sai** |
| [`financeiro/pedidos-compra/page.tsx`](app/(app)/financeiro/pedidos-compra/page.tsx) · [`financeiro/page.tsx`](app/(app)/financeiro/page.tsx) | tela renomeada pra "Contas a Pagar" (título, breadcrumb e card do hub) |

No rodapé do drawer, **"Dar Baixa"** é verde (`bg-emerald-600`) e **"Rejeitar"**
vermelho — as duas saídas da avaliação ficam visualmente opostas. O verde é o
mesmo tom que o projeto já usava no antigo botão "Finalizado" do card de Status
do job, removido na Entrega 4.
| [`realizado/pp-actions-cell.tsx`](app/(app)/jobs/[jobId]/realizado/pp-actions-cell.tsx) | pílulas "Ver PP"/"Gerar PP" com rótulo, sem cancelar |

### Detalhes que não estão no design

- A coluna **"Prazo" (`15 dias`) era derivada** de `created_at` × `prazo_pagamento` —
  não existe campo pra isso no banco. ⚠️ Substituída por **"Dt. Pagamento"**
  em 2026-09-28 (decisão 112, ver a nota no fim deste arquivo).
- Os **cards de resumo ignoram canceladas**: PP cancelada não é PP gerada.

### Verificado

Rejeição pelo financeiro → status `rejeitada` com motivo e autor gravados → na
aba do job aparece "REJEITADO" com botão Editar → reenvio → volta pra
`em_avaliacao`, campos de rejeição limpos, PDF regerado no mesmo path, auditoria
com `pedido_compra.rejeitada` e `pedido_compra.reenviada`.

---

## 5. Entrega 3 — erratas e default de QT/DM

**Commit:** `97cb26c`
**Migrations:** `20260804052819_realizado_default_qt_dm_um.sql`,
`20260804054350_erratas_orcado_do_job.sql`,
`20260804054416_erratas_backfill_jobs_existentes.sql`,
`20260804061500_erratas_arredondar_faturamento_abertura.sql`

### 5.1 Default de QT e D/M

`total_realizado` é coluna gerada (`unitário × QT × D/M`). Com os defaults em 0,
preencher só o unitário deixava o total zerado. Agora nascem 1.

Nenhuma linha existente foi alterada — nenhuma tinha QT ou D/M em zero.

### 5.2 Modelagem das erratas

**O job passa a ter cópia própria do orçado** (`jobs_itens_orcado`), criada na
abertura. A errata altera a cópia; a versão aprovada nunca muda.

A ligação com `jobs_itens_realizado` e com as PPs continua sendo
`item_versao_id` — por isso **nada precisou ser remapeado**. Na UI, o tipo
`ItemPlanilhaJob` mantém `id` = id do item na versão e adiciona `orcado_id`,
que é o alvo da errata.

Tabelas: `jobs_itens_orcado`, `jobs_erratas`, `jobs_erratas_itens`. Coluna nova
`jobs.faturamento_abertura`, congelada na abertura, que é a base do card.

Erratas **não têm policy de UPDATE nem DELETE**: são registro histórico.

### 5.3 Efeito no faturamento por item

Honorários e imposto são **lineares nas somas**, então o efeito de cada item é
exato e a soma dos itens fecha com o delta da errata:

```
Δcusto       = total_para − total_de
Δbase_honor  = parcela A+B+D depois − antes
Δhonorários  = Δbase_honor × h
Δbase_imp    = parcela B+C depois − antes + Δhonorários
Δimposto     = Δbase_imp × t / (1 − t)
Δfaturamento = Δcusto + Δhonorários + Δimposto
```

Implementado em `calcularEfeitoNoFaturamento`
([`lib/calculos/versao-totais.ts`](lib/calculos/versao-totais.ts)) e validado
contra o mockup: a reclassificação B→C de R$ 6.000 dá −894,74 e o design mostra
−894,75.

### 5.4 Fluxo na tela

Botão **"Alterar orçado"** no topo da Planilha Interna, único caminho. Abre
drawer com R$ unitário e tipo de custo editáveis por item, mostrando o impacto
no rodapé. Salvar abre o pop-up "Tem certeza que deseja realizar essa
alteração?", que explica as consequências e pede título e justificativa.

O histórico fica no card **Erratas na aba Informações**, conforme o design.

### Layout da aba Informações

Segue o grid do design: **Metadata e Origem lado a lado** (uma coluna cada),
**Erratas** e **Status** em largura total, nessa ordem. O card de Origem usa
label estreito (`150px 1fr`) porque os valores ali são links longos, diferente
do Metadata, que é 50/50.

O card de Erratas **aparece mesmo sem errata nenhuma**, com um estado vazio que
diz onde fazer a alteração. Antes ele sumia quando a lista estava vazia, e isso
fez a funcionalidade parecer inexistente nos jobs que nunca tiveram errata.

### 5.5 Arredondamento

Todo valor monetário é gravado com 2 casas. Antes, `faturamento_abertura`
guardava o valor cheio e `valor_total` gravava 2 casas, o que fazia o mesmo
delta aparecer como "+R$ 1.391,99" no cabeçalho e "+R$ 1.392,00" na linha da
errata.

### Backfill

Os 5 jobs existentes ganharam a cópia dos itens (44/44 no JOB-0004, etc.) e o
`faturamento_abertura`, que bateu com o valor já exibido na tela. Como não havia
errata nenhuma, "faturamento na abertura" = faturamento atual, que é a verdade
histórica desses jobs.

### Verificado

Alteração do item "DA" do JOB-0002 de R$ 8.000 para R$ 9.000: a cópia do job foi
pra 9.000 e **a versão aprovada continuou em 8.000**. Efeito gravado
(1.391,996) bate com o delta total. Auditoria `job.errata_registrada`.

---

## 6. Entrega 4 — status do job

**Commit:** `69831e5`
**Migrations:** `20260804064500_jobs_remover_em_producao.sql`,
`20260804064600_jobs_finalizado_vira_encerrado.sql`

### Por que "Em produção" saiu

Investigação feita a pedido do time: os cinco gates de negócio checavam
`status === "aberto" || status === "em_producao"` de forma idêntica —
[`actions-realizado.ts`](app/(app)/jobs/[jobId]/actions-realizado.ts),
[`actions-pp.ts`](app/(app)/jobs/[jobId]/realizado/actions-pp.ts) (2×),
[`actions-errata.ts`](app/(app)/jobs/[jobId]/realizado/actions-errata.ts) e
`podeEditarRealizado` em [`page.tsx`](app/(app)/jobs/[jobId]/page.tsx).

A única diferença real era a máquina de transições: `em_producao` era degrau
obrigatório entre `aberto` e `finalizado`. Fora isso, só cor de badge e chip de
filtro.

### O que mudou

Job aberto pelo financeiro fica **"Aberto"** até o encerramento. "Finalizado"
virou **"Encerrado"**.

`encerrado` **não entra em `JOB_STATUS_TRANSICOES` de propósito** (a tabela
inteira saiu em 28/09/2026 — ver a nota ⚠️ de 2026-09-28 (4)): essa tabela
gera os botões automaticamente, e incluí-lo criaria um botão ativo que encerraria
o job sem processo nenhum por trás. O botão "Enviar job para encerramento" é
renderizado à parte, **desabilitado**, com tooltip — mesmo padrão do "Dar Baixa"
da Fase 2 das PPs. **O fluxo de encerramento ainda não existe.**

Os valores `em_producao` e `encerrado` seguem no enum do banco: o Postgres não
remove valor de enum sem recriar o tipo, e recriar derrubaria coluna, defaults e
policies por nenhum ganho prático.

Rótulo dos botões de status passa a ser a ação ("Cancelar job") e não o status
de destino ("Cancelado").

---

## 7. Entrega 5 — aba Comunicação

**Commit:** `84e3e96`
**Migrations:** `20260804070000_jobs_chat_comunicacao.sql`,
`20260804071500_chat_realtime_mensagens.sql`
**Design:** `Chat Job.dc.html`, variante `aba`

### Banco

`jobs_mensagens` (com enum `chat_area`) e `jobs_chat_leituras`. Mensagem
**não se edita nem se apaga**: só há policy de SELECT e INSERT, e o INSERT exige
`autor_id = auth.uid()`.

### Thread

Mistura dois tipos de item:

- **balões de pessoas** — avatar, área e horário. Produção à direita, Financeiro
  à esquerda, fixo por área, para a thread ficar igual pros dois times;
- **cards automáticos expansíveis** — "Job aberto" e "Errata registrada".

Os cards automáticos são **montados na leitura** em
[`lib/data/job-chat.ts`](lib/data/job-chat.ts), a partir de `jobs` e
`jobs_erratas`. Não duplicam dado, não precisam de backfill e as erratas já
registradas apareceram retroativamente. Errata que só reclassifica tipo de custo
ganha ícone e cor próprios — o valor orçado não muda mas o faturamento sim, e
isso confunde quem lê.

### Área do remetente

Vem de `areaDoPapel` ([`lib/types.ts`](lib/types.ts)): financeiro e admin falam
como "Financeiro", os demais como "Produção". Aparece como etiqueta, não como
escolha.

> A função mora em `lib/types.ts` e não junto das actions porque arquivo
> `"use server"` exige que **todo export seja async** — o build quebra com um
> helper síncrono ali dentro, e o `tsc` não pega isso.

### Fidelidade ao design

Ajustes feitos numa revisão posterior, comparando lado a lado com o mock:

- **`p-4.5` e `px-4.5` não existem no Tailwind** (a escala pula de 4 para 5), então
  a lista e o header ficavam com padding **zero** e os cards colavam nas bordas.
  Trocados por `p-[18px]` / `px-[18px]`.
- `leading-relaxed` (1.625) substituído pelos valores do design: **1.45** nos
  resumos, linhas e textarea; **1.5** nos balões. Era o que deixava tudo mais alto.
- Gaps acertados: 9px entre avatar e balão, 7px na metadata, 9px nas linhas.
- Fundo da lista fixado em `#FAFAFA`, como no design.
- **Só a errata mais recente nasce aberta**; o card de abertura fica fechado. Num
  job sem errata ele sozinho aberto ocupava a thread inteira.
- Entrou o link **"Abrir na aba Informações →"** dentro do card expandido, que
  faltava. Como as abas são estado local e não rota, o `JobTabs` expõe um contexto
  (`useIrParaAbaInformacoes`) para o chat trocar de aba.

A **única** divergência intencional em relação ao mock é o composer: o design tem
toggle "Enviar como: Produção | Financeiro" e aqui é etiqueta fixa, pelo motivo
da seção anterior.

### Não lidas

Soma mensagens **e** erratas de outras pessoas posteriores à última leitura.
Abrir a aba marca como lido.

O painel **só monta quando a aba está ativa** — as outras abas ficam montadas
escondidas, mas o chat marca como lido ao montar, e montado escondido zeraria o
badge sem ninguém ler.

### Realtime

`jobs_mensagens` entrou na publicação `supabase_realtime`. O componente assina
INSERT filtrado por `job_id`; o payload é **ignorado de propósito** — a thread é
montada no servidor, então o `router.refresh()` traz tudo já ordenado em vez de
remontar no client e arriscar divergir. Antes do refresh a thread é marcada como
lida, senão o badge subiria na cara de quem está lendo naquele momento.

O RLS vale no canal: o Realtime aplica as policies da tabela.

### Verificado

Mensagem inserida direto no banco por outro autor apareceu na aba aberta **sem
reload**, no lado e cor certos.

---

## 8. Trilhas laterais — nota de layout

As trilhas de "Ver PP"/"Gerar PP" (Planilha Interna) e "Cancelar" (aba de PPs)
ficam **fora do frame** do card, como no design. Posicionadas por cima, elas eram
**cortadas na borda direita da página** abaixo de ~1260px de viewport.

A correção foi reservar a calha: `pr-[114px]` no container quando editável. Isso
encolhe os cards ~114px em relação ao mockup, que assume overflow visível na
página — foi o jeito de manter os botões fora do frame sem cortá-los.

Na aba de PPs, as linhas têm altura variável (o serviço quebra em 2–3 linhas),
então a trilha **mede cada `<tr>`** e posiciona o botão no mesmo offset, em vez
de assumir altura fixa.

### Largura da Planilha Interna

A tabela de 15 colunas **não cabia em resolução nenhuma**, nem em 1920px. A
causa não era o monitor: o layout já permite `max-w-[1600px]`, mas a página do
job se limitava ao padrão `max-w-7xl` (1280px). Descontada a calha da trilha,
sobravam 1164px para uma tabela que pedia 1280 — 116px cortados sempre.

Três ajustes, medidos no browser:

1. Página do job vai a **`max-w-[1440px]`** (até 16/09/2026; ver nota abaixo) — mais que o padrão do app, porque é
   a tela com tabela de 15 colunas, mas sem ir ao máximo de 1600.
2. Calha da Planilha Interna: `pr-[114px]` → **`pr-[104px]`**. Os 10px de respiro
   da trilha podem invadir o padding do layout sem encostar na borda.
3. Coluna **Item ganha largura própria (18%)**. Antes era `<col />` sem largura,
   então absorvia toda folga liberada das outras colunas e a tabela voltava a
   estourar pelas bordas de 2px entre os blocos, que as porcentagens não preveem.
   Categoria caiu de 11% para 8,5%; o mínimo da tabela, de 1280px para 1160px.

Resultado medido: 0px de corte em 1920, 1680 e 1440 (1px sub-pixel). Abaixo de
~1400px a tabela volta a rolar horizontalmente, que é o comportamento correto.

A página ganhou `min-[1600px]:mr-6` (até 16/09/2026): a partir de 1600px, onde passa a
sobrar folga dos dois lados, o conteúdo desloca 24px pra direita — encosta um
pouco mais na borda e afasta da sidebar (folga de 226px à esquerda contra 178px
à direita, em 1920). O breakpoint é necessário: aplicar a margem em telas
menores roubaria 24px da tabela e ela voltaria a cortar.

> A tela de **versão do orçamento** tem a mesma tabela larga e segue em
> `max-w-7xl` — provavelmente sofre do mesmo corte. Não foi tocada aqui.

⚠️ **A página do job perdeu a largura própria (2026-09-16).** Os itens 1 e o
`min-[1600px]:mr-6` acima não valem mais: a página do job (e as de job e
projeto no financeiro) não tem `max-w` nem `mx-auto`, e ocupa a largura do
layout — 1616px, centralizada, com o teto do layout subindo de 1600 para
1680px no mesmo dia ([decisão 085](../decisions/085-a-tela-principal-ocupa-a-largura-do-layout.md)).
A calha e as larguras de coluna seguem como estão. Medido em viewport de
1840px no JOB-0029: planilha com 1498px (era 1418), calha dentro da página,
sem rolagem horizontal.

---

## 9. Pendências conhecidas

| Item | Situação |
|---|---|
| **Fluxo de encerramento** | Não existe. Botão desabilitado com tooltip. |
| **Contas a pagar** (`lancamentos_financeiros`, baixa, estorno) | Pendente. "Pago" é flag simples e vai servir de ponto de partida. |
| **Anexos no chat** | Pendente. Botão de clipe desabilitado com tooltip. |
| **Adição e remoção de itens por errata** | Fora do escopo aprovado. O card já sabe renderizar as tags "Adição"/"Remoção" quando entrarem. |
| **Permissão da errata** | Liberada pra todos por decisão do time; travar mais tarde. |
| **Campo "Cliente" na aba Informações** | Mostra o nome do **projeto**, não do cliente. `projetos.cliente_id` existe e nunca é usado. Bug pré-existente, fora do escopo destas entregas. |
| **Coluna Categoria** | Vazia até categorias serem cadastradas e atribuídas. |

---

## 10. Migrations desta sessão

Aplicadas no Supabase e versionadas em `supabase/migrations/`. O nome do arquivo
bate com a versão aplicada — o descompasso que existia em migrations anteriores
foi evitado aqui de propósito.

| Versão | Nome |
|---|---|
| `20260804043443` | `pp_ciclo_status_avaliacao` |
| `20260804052819` | `realizado_default_qt_dm_um` |
| `20260804054350` | `erratas_orcado_do_job` |
| `20260804054416` | `erratas_backfill_jobs_existentes` |
| `20260804061500` | `erratas_arredondar_faturamento_abertura` |
| `20260804064500` | `jobs_remover_em_producao` |
| `20260804064600` | `jobs_finalizado_vira_encerrado` |
| `20260804070000` | `jobs_chat_comunicacao` |
| `20260804071500` | `chat_realtime_mensagens` |

> ⚠️ **Duas delas renomeiam valor de enum** (`emitida` → `em_avaliacao` e
> `finalizado` → `encerrado`). Migration e código precisam subir juntos: enquanto
> a `main` antiga estiver deployada contra este banco, as queries que filtram
> pelos nomes antigos erram.

---

## 11. Dados de teste deixados no banco

A verificação de ponta a ponta foi feita contra o banco real e deixou registros
que **não podem ser apagados pela UI**, por design:

- **Errata "Cachê do DA reajustado"** no JOB-0002 (item DA de R$ 8.000 → R$ 9.000,
  faturamento R$ 136.544,87 → R$ 137.936,86). Erratas não têm policy de DELETE.
- **Uma mensagem** de Tiago Mendonça na Comunicação do JOB-0002.

Se quiser ambiente limpo, precisa remover via SQL.

---

# Parte II — lista de jobs e visão agregada do projeto

**Datas:** 2026-08-04 (entregas 6 e 7) · 2026-08-05 (entrega 8)
**Origem do design:** mesmo projeto Claude Design `69342d83-28d9-4bea-a8af-c99e233f5f13`,
arquivo `Jobs - Lista e Projeto.dc.html`, lido via MCP `claude_design`. O arquivo
foi **atualizado pelo time no meio da execução** (seletor de ótica e média das
taxas) e relido — a entrega 8 é esse segundo estado do design.
**Branch:** `design/jobs-lista-e-projeto`

---

## 12. Status

| Entrega | Estado |
|---|---|
| **6 — lista de jobs e visão agregada conforme o design** | ✅ `fe1b5fa` (2026-08-04) |
| **7 — resumo de resultado no cabeçalho das duas telas** | ✅ `fe1b5fa` (2026-08-04) |
| **8 — seletor Planejada/Realizada e média das taxas** | ✅ `fe1b5fa` (2026-08-05) |

As três foram aprovadas uma a uma e entraram no mesmo commit: as entregas se
sobrepõem nos mesmos arquivos (`projeto/page.tsx` e `projeto-totais-card.tsx`),
e separar exigiria staging parcial.

`tsc --noEmit`, `next lint` e `next build` limpos. Verificadas no browser contra
o banco real, com o mock do design servido em paralelo pra comparação lado a
lado — as seções abaixo dizem o que foi conferido em cada uma.

**Nenhuma migration.** Esta parte é só leitura: nada de novo foi gravado no
banco.

---

## 13. Decisões desta entrega

Nenhuma delas está no design nem no código — vieram de perguntas ao time ou de
conflito entre o mock e o que o sistema já fazia.

| Tema | Decisão |
|---|---|
| **Fonte do orçado na visão agregada** | Vem de `jobs_itens_orcado` (a cópia do job), não de `versoes_orcamento_itens`. Sem isso, depois de uma errata a planilha consolidada do projeto divergiria da Planilha Interna do job — a versão aprovada fica congelada de propósito. |
| **Rótulos de tipo de custo** | Seguem `tipoCustoLabel()` do app ("A · Fat. direto", "B · Bi-trib.", …), **não** os do mock ("A · Terceiros com nota", …). O mock usava texto de exemplo; mudar quebraria a consistência com o card de Totais do job e com a tela da versão. |
| **O que saiu da visão agregada** | A tabela "Rentabilidade agregada" (consolidava por nome de grupo entre jobs) e a tabela "Jobs do projeto". O design as substitui pela árvore no cabeçalho, um card de planilha por job e o card de Totais do projeto. `agregarRentabilidadePorProjeto` segue em uso pelo card de Totais do job. |
| **Agrupamento na lista** | Todo projeto vira grupo, inclusive os de um job só, e os grupos **nascem abertos**. Antes o grupo só existia com 2+ jobs. |
| **Resultado planejado / realizado** | Exibidos em **percentual**, como o "Resultado geral" da tela da versão — não em R$. |
| **Ótica default do painel de Resultado** | Abre em **"Realizada"**, como o design. |
| **Honorários e impostos do projeto** | Percentual exibido é a **média simples** das taxas dos jobs (não ponderada pelo valor). Antes listava a taxa de cada job ("12% · 15% · 15%"). |
| **Ortografia** | O placeholder da busca ficou "Buscar por nome ou código", com acento; o mock está sem. Regra do `CLAUDE.md` vence o mock. |

---

## 14. Entrega 6 — lista de jobs e visão agregada

**Commit:** `fe1b5fa`

### Arquivos

| Arquivo | Mudança |
|---|---|
| [`jobs-list.tsx`](app/(app)/jobs/jobs-list.tsx) | reescrita conforme o design |
| [`projeto/[projetoId]/page.tsx`](app/(app)/jobs/projeto/[projetoId]/page.tsx) | reescrita: árvore de jobs, barra "Planilha consolidada", cards por job, Totais do projeto |
| [`planilha-job-card.tsx`](app/(app)/jobs/projeto/[projetoId]/planilha-job-card.tsx) | **novo** — card colapsável por job com a planilha Orçado × Planejado × Realizado |
| [`projeto-totais-card.tsx`](app/(app)/jobs/projeto/[projetoId]/projeto-totais-card.tsx) | **novo** — Totais do projeto |
| [`tipos.ts`](app/(app)/jobs/projeto/[projetoId]/tipos.ts) | **novo** — o formato que a página monta no servidor e entrega pronto aos cards; nenhum dos dois refaz conta |
| `jobs-do-projeto-table.tsx` | **removido** |

### Lista de jobs

A linha de projeto passou a ocupar a largura toda (`colspan={10}`) com um grid
de 5 colunas: chevron, código + nome + cliente, contagem, total e o link
**"Visão agregada →"**. Clicar na linha só expande — quem navega é o link. Antes
a linha inteira navegava, o que tornava impossível colapsar sem sair da tela.

Os jobs filhos ganharam a calha de árvore (linha vertical que morre no meio da
última linha + traço horizontal), no lugar do `└` com borda vermelha à esquerda.

Grupos nascem abertos, como no design. O state guarda os **fechados**, não os
abertos — assim não é preciso semear os ids dos projetos no mount.

### Visão agregada

Um bloco por job, cada um com a planilha completa de 15 colunas, agrupamentos
colapsáveis e rodapé com "Total do job" e "Rentabilidade". Abaixo, o card de
Totais com uma linha por job e os dois painéis de fechamento.

A **coluna "Valor total" da lista** e a árvore de jobs usam `jobs.valor_total`,
que **é** o faturamento previsto — gravado na abertura e ressincronizado pela
errata. Foi o que permitiu não carregar os itens de todos os jobs só pra montar
a lista.

### Layout das tabelas

As tabelas de 15 colunas aqui usam **largura automática**, sem `table-fixed` nem
`colgroup` — diferente da Planilha Interna do job. O que fecha as proporções com
o mock é `w-[210px]` na primeira coluna da planilha do job (e `w-[320px]` na
coluna "Job" dos Totais) mais `min-w-[132px]` nas colunas Total.

Com `table-fixed` e as porcentagens da Planilha Interna, os blocos numéricos
ficavam ~30% mais estreitos que o design. Medido no browser:

| | 1ª coluna | Tipo | Categoria | R$ Unit. | QT | D/M | Total |
|---|---|---|---|---|---|---|---|
| mock | 198 | 43 | 99 | 112 | 28 | 34 | **158** |
| `table-fixed` | 246 | 55 | 116 | 103 | 41 | 41 | **116** |
| entregue | 210 | 51 | 105 | 86 | 33 | 41 | **157** |

> ⚠️ O efeito colateral é o mesmo do design: um nome de item muito longo alarga
> a primeira coluna, porque `truncate` não constrange em layout automático.

### Verificado

Mock do design servido localmente e comparado lado a lado com a aplicação, nas
duas telas, colapsado e expandido. Larguras de coluna medidas com
`getBoundingClientRect` nos dois. Console limpo em carga nova.

---

## 15. Entrega 7 — resumo de resultado no cabeçalho

**Commit:** `fe1b5fa` · pedido do time, não está no design.

Faixa de cinco blocos no canto superior direito, no mesmo padrão do
`ResumoRentabilidade` da tela da versão do orçamento.

| Arquivo | Mudança |
|---|---|
| [`components/resumo-resultado.tsx`](components/resumo-resultado.tsx) | **novo** |
| [`jobs/[jobId]/page.tsx`](app/(app)/jobs/[jobId]/page.tsx) | resumo no cabeçalho da página |
| [`projeto/[projetoId]/page.tsx`](app/(app)/jobs/projeto/[projetoId]/page.tsx) | idem |

Ordem dos blocos, definida pelo time: faturamento previsto, custo planejado,
custo realizado, resultado planejado, resultado realizado. Os dois resultados
saem em **percentual**, de `calcularResultadoOperacional` — a mesma função da
tela da versão e do card de Totais, então o "resultado realizado" do cabeçalho
é sempre igual ao "resultado geral" do rodapé. Sem custo lançado o bloco mostra
travessão com "sem planejado" / "sem realizado".

No job o resumo fica no **cabeçalho da página**, acima das abas, e por isso
aparece nas quatro. Só é renderizado se o job tiver itens.

### Alinhamento vertical

O topo do card alinha com o topo das **maiúsculas** do título, não com o topo
do bloco: `mt-[27px]` na página do job (h1 `text-3xl`) e `mt-[24px]` na visão
agregada (h1 `text-2xl`). São 16px da linha do código mais ~7px de folga entre
a caixa de linha do `h1` e o topo das maiúsculas da Inter.

Medido no browser comparando o topo do card com a altura de maiúscula real da
fonte (`TextMetrics.actualBoundingBoxAscent` sobre "H"): −0,17px no job e
−0,04px no projeto. A referência é a **altura de maiúscula**, não o glifo mais
alto do título — "O" tem overshoot e "t"/"l" passam da linha de maiúscula, então
alinhar pelo título faria o resultado mudar conforme o nome.

---

## 16. Entrega 8 — seletor Planejada/Realizada e média das taxas

**Commit:** `fe1b5fa` · segunda versão do design.

| Arquivo | Mudança |
|---|---|
| [`components/painel-resultado.tsx`](components/painel-resultado.tsx) | **novo** — o painel "Resultado" dos dois cards de Totais, agora client component |
| [`job-totais-card.tsx`](app/(app)/jobs/[jobId]/realizado/job-totais-card.tsx) | usa o painel; legenda atualizada |
| [`projeto-totais-card.tsx`](app/(app)/jobs/projeto/[projetoId]/projeto-totais-card.tsx) | usa o painel; média das taxas; legenda atualizada |

### O seletor

Troca a ótica inteira de uma vez. Faturamento previsto e impostos não dependem
dela.

| | Planejada | Realizada |
|---|---|---|
| linha do custo | − Custo planejado | − Custo realizado |
| resultado | Resultado operacional **planejado** | Resultado operacional **realizado** |
| composto por | Rentabilidade (orçado × **planejado**) | Rentabilidade (orçado × **realizado**) |
| caixa final | Resultado geral **planejado** | Resultado geral **realizado** |

Conferido no JOB-0002: planejada R$ 22.016,00 / 16,0%; realizada
R$ 108.616,00 / 78,7% — os mesmos percentuais que a faixa do cabeçalho mostra.
Os estilos computados do pill batem com o mock (fundo `#f1f0ec`, `padding 3px`,
`gap 2px`, botão `5px 14px`, ativo branco com sombra `0 1px 2px rgba(0,0,0,.08)`).

### Média das taxas

No "Fechamento do orçado" do **projeto**, honorários e impostos passam a exibir
a média simples das taxas dos jobs, arredondada em 2 casas — no projeto de
teste, `(13 + 12 + 14)/3` vira "Honorários (13%)". O card do job continua com a
taxa da própria versão, inclusive o "· 12%" ao lado dos honorários em
"Composto por".

> ⚠️ **Os valores em R$ continuam sendo a soma job a job**, cada um calculado
> com a sua própria taxa. O percentual exibido é referência, não a taxa que
> gerou aqueles números: quem tentar reconferir `custos × 13%` vai achar
> diferente, de propósito. A legenda do rodapé diz isso.

---

## 17. Pendências da Parte II

| Item | Situação |
|---|---|
| **Média ponderada das taxas** | A média é simples. Um job pequeno com taxa fora da curva mexe no percentual exibido tanto quanto um job grande. |
| **"Valor total" da lista** | Usa `jobs.valor_total`. Hoje ele acompanha o faturamento (abertura + errata o ressincronizam); se algum caminho futuro gravar custo sem atualizar o campo, lista e visão agregada divergem. |
| **Nome de item longo** | Alarga a primeira coluna das tabelas da visão agregada, por causa do layout automático. Mesmo comportamento do design. |
| **Moeda do projeto** | O card de Totais assume a moeda do primeiro job. Projeto com jobs em moedas diferentes somaria valores incomparáveis — não existe hoje, mas nada impede. |

---

# Parte III — BV na planilha interna

**Data:** 2026-08-07
**Origem do design:** projeto Claude Design `69342d83-28d9-4bea-a8af-c99e233f5f13`,
arquivo `Orcamento - BV - Opcoes.dc.html`, lido via MCP `claude_design`. O design
cobre três telas; a de Orçamentos foi feita antes (Entrega 12 do
`HANDOFF_ORCAMENTO.md`) e esta é a do job.
**Branch:** `main`

A modelagem do BV, o ciclo de vida da situação e as travas por situação
estão em `HANDOFF_ORCAMENTO.md`, seções 13 e 14. Aqui fica só o que é do
módulo de Jobs.

---

## 18. O que é o BV, em uma linha

Valor que o fornecedor devolve à California como comissão, em item de
custo **tipo A ou D** — os tipos em que o cliente paga o fornecedor
diretamente. Em B e C o custo passa pela agência e o que existe é o
Pedido de Produção.

⚠️ **O BV ainda não abate custo nem entra em rentabilidade.** Isso só
vale quando ele tiver sido faturado e estiver no contas a receber —
módulos que não existem. Nada em `lib/calculos/` foi tocado.

---

## 19. Entrega 9 — BV na Planilha Interna e a troca BV↔PP

### 19.1 A calha deixou de ser só de PP

Mudança de design pedida pelo time: **BV e PP não coexistem**. A coluna
**Tipo** decide o que a linha mostra.

| Tipo | Calha |
|---|---|
| A, D | quadrado de BV |
| B, C | Ver PP / Gerar PP |

Levantamento antes de mudar: as 6 PPs existentes estão **todas em itens
tipo B**. Nenhuma ficou inacessível.

O quadrado fala a mesma língua da tela de Orçamentos — vazado com `+BV`
quando não há, preenchido com `BV` quando há. A largura da calha
(`w-[104px]` / `pr-[104px]`) **não mudou**: o quadrado de 26px cabe
folgado onde a pílula de PP já cabia.

**A trilha passou a existir em job congelado**, o que antes não
acontecia: com o job fora de edição, ela aparece só se houver BV a
consultar, e só com o quadrado. Itens sem BV viram espaçador da altura da
linha, senão a trilha desalinha das linhas de baixo.

### 19.2 O formulário, na variante do job

Mesmo componente da tela de Orçamentos (`app/(app)/_bv/bv-dialog.tsx`),
com três diferenças, todas pedidas pelo time:

1. **Realizado no lugar da rentabilidade.** O terceiro bloco da coluna
   esquerda é o Realizado — é o número que importa em execução, e a
   rentabilidade continua no rodapé do grupo.
2. **Salvar e Confirmar**, não só um botão. `Salvar` grava mantendo
   `a_negociar`, sem popup e sem exigir fornecedor — é o que permite
   ajustar o BV depois da aprovação sem bater o martelo. `Confirmar`
   exige fornecedor, abre o popup de "tem certeza" e enviaria ao
   financeiro.
3. **Fornecedor obrigatório para confirmar.** No orçamento é opcional; a
   cobrança acontece aqui, que é onde o BV é fechado.

O item da planilha do job (`ItemPlanilhaJob.id`) **já é o id do item na
versão**, que é a chave do BV — não houve mapeamento a fazer.

> ⚠️ **Deixou de valer em 27/08/2026, e isso virou defeito
> (2026-09-11, [decisão 071](../decisions/071-o-bv-do-job-se-grava-pelo-item-da-versao.md)).**
> O commit `56ba52e` trocou `ItemPlanilhaJob.id` para o id da **cópia**
> (`jobs_itens_orcado.id`) — ver a linha "Chave da planilha" na seção 2. A
> leitura do BV foi migrada junto (`itens_bv.job_item_orcado_id`); **a
> escrita não**. Desde aquele dia, Salvar e Confirmar na planilha do job
> devolviam **"Item não encontrado."**, com a lista de BVs aparecendo
> certa — e por isso **nenhum BV chegou a ser confirmado**: `confirmarBv`
> só existe a partir do job. Corrigido: o `BvDialog` recebe a chave numa
> prop própria e obrigatória, `chaveDoItem`, e a planilha do job passa
> `item_versao_id`. **Linha nascida de errata não tem item de versão e
> passou a não oferecer BV** — o botão existia mas não gravava. Ficou uma
> pergunta de negócio em aberto: hoje são 2 linhas assim de tipo com BV
> (JOB-0029, `A` e `AR`); se errata puder ter comissão negociada, o
> endereçamento por `job_item_orcado_id` volta à mesa.

### 19.3 Destaque de BV sem fornecedor

BV lançado sem fornecedor aparece com o quadrado **âmbar** e um pontinho
na calha, com tooltip dizendo o que falta. Fecha o combinado da Entrega
12: "se não preenchido, deverá haver um destaque quando chegar na tela de
acompanhamento".

### 19.4 O envio ao financeiro está desativado

⚠️ O botão do popup **nasce desabilitado**, a pedido do time: não existe
módulo de faturamento para onde enviar. O popup explica o motivo — botão
morto sem explicação lê como defeito.

`confirmarBv` está implementado e foi testado de verdade (habilitando o
botão temporariamente): grava `confirmado`, registra
`item_bv.confirmado` e trava o BV nas duas telas. Para liberar, basta
tirar o `confirmDisabled` do `ConfirmDialog` em `bv-dialog.tsx`.

`ConfirmDialog` ganhou `confirmDisabled` + `confirmDisabledReason` para
isso — desabilita só o confirmar, mantendo o cancelar vivo.

---

## 20. Erratas ganharam trava de tipo de custo

Esta é a parte da entrega que **mexe em comportamento que já existia**.

### 20.1 O problema que apareceu

A planilha do job lê `jobs_itens_orcado.tipo_custo` (a cópia), mas o
trigger do banco validava `versoes_orcamento_itens.tipo_custo` (a
versão). A errata altera **só a cópia** — de propósito, para a versão
seguir sendo o que o cliente aprovou ([actions-errata.ts:288](app/(app)/jobs/[jobId]/realizado/actions-errata.ts:288)).

Reproduzido no JOB-0002: item levado de B para A pela errata passou a
mostrar `+BV`, e o banco recusou com *"BV só pode ser lançado em item de
custo tipo A ou D"* — mensagem que contradizia a tela.

⚠️ A intuição engana aqui: **a versão estar travada depois do envio ao
financeiro é o que garante a divergência, não o que a impede.** A cópia
anda com a errata; a versão fica parada.

### 20.2 As três regras (decisão do time)

1. **Depois da errata, quem manda é a cópia** — migration
   `20260807000003`. O trigger aceita quando a versão **ou** a cópia
   forem A/D. Se a planilha do job diz A, o BV grava.
2. **Errata não troca o tipo de item com PP ativa ou BV
   confirmado/recebido.** Bloqueio **por item** — os outros itens da
   errata seguem normalmente, para quem está corrigindo dez linhas não
   perder o trabalho por causa de uma. A mensagem nomeia o item e diz o
   que cancelar.
3. **Errata que tira o item de A/D cancela o BV `a_negociar`** junto, com
   auditoria (`motivo: "errata_mudou_tipo_de_custo"`). **A→D não
   cancela**: em D o cliente também paga o fornecedor direto e o BV segue
   válido.

**A trava é só na troca de TIPO.** Corrigir valor unitário de item com PP
ativa continua permitido, como sempre foi — o time optou por não mexer
nisso agora.

O bloqueio roda **antes** do insert da errata: quando barra, nada é
gravado (nem a errata, nem o tipo, nem o `valor_total` do job).

---

## 21. Verificado (2026-08-07)

`tsc --noEmit`, `next lint` (só os warnings pré-existentes de
`combobox.tsx` e `multi-select.tsx`) e `npm run build` limpos. No
navegador, contra o banco real, no JOB-0002:

| Cenário | Resultado |
|---|---|
| Troca BV↔PP | "Gerador" e "Luz" (A) mostram BV; itens B mostram PP. Nenhuma linha com os dois |
| Formulário no job | Bloco Realizado presente, rentabilidade ausente, rodapé Cancelar / Salvar / Confirmar, fornecedor com `*` |
| Confirmar sem fornecedor | Bloqueado com mensagem; popup não abre |
| Confirmar com fornecedor | Popup abre com valor e nome do fornecedor; "Confirmar envio" **desabilitado**, com o motivo escrito |
| Salvar pelo job | Gravou `a_negociar`, auditoria com `origem: "job"` |
| Destaque âmbar | BV sem fornecedor ficou âmbar, com tooltip |
| Tipo D | Item marcado D (versão + cópia) mostrou BV; trigger aceitou |
| `confirmarBv` | Habilitado temporariamente: gravou `confirmado`, auditou e travou o BV. Botão devolvido ao estado desabilitado |
| **Errata A→B com BV `a negociar`** | BV virou `cancelado`, auditoria com `motivo`, `de: A`, `para: B` |
| **Errata B→A e depois lançar BV** | Gravou com versão=B e cópia=A — o caso que quebrava |
| **Errata trocando tipo com BV confirmado** | Barrada com mensagem nomeando o item; **nada gravado** (nenhuma errata criada, tipo intacto) |

Console sem erros em aba limpa. Todos os dados de teste revertidos:
BVs apagados, tipos da cópia restaurados (Gerador=A, Locação de rádios=B),
as duas erratas de teste removidas e `jobs.valor_total` de volta a
R$ 137.936,86.

⚠️ Como toda sessão deste projeto, o `next dev` escreveu **direto em
produção**.

---

## 22. Migrations desta entrega

| Migration | O que faz |
|---|---|
| `20260807000001_itens_bv.sql` | Cria `itens_bv`, o enum `bv_situacao` e o trigger de tipo. Detalhes em `HANDOFF_ORCAMENTO.md` §13.3 |
| `20260807000002_bv_tipo_a_ou_d.sql` | BV passa a valer para A **ou** D; função renomeada para `bv_exige_item_com_bv` |
| `20260807000003_bv_tipo_segue_copia_do_job.sql` | Trigger aceita quando a versão **ou** a cópia do job forem A/D — resolve a divergência da §20 |

---

## 23. Pendências da Parte III

| Item | Situação |
|---|---|
| **Envio ao financeiro** | Botão do popup desabilitado até existir o módulo de faturamento. `confirmarBv` pronto e testado |
| **`recebido`** | Sem produtor: depende do contas a receber. Só alcançável por SQL hoje |
| **Permissão por papel** | Não implementada — decisão do time ("por enquanto todos"). Quando entrar, vale para o botão da calha **e** para as três Server Actions |
| **PP ativa + correção de valor** | Segue permitido por errata. Só a troca de tipo é barrada |
| **BV cancelado é sobrescrito** | Relançar no mesmo item reaproveita a linha. Se a parte de confirmação exigir histórico de BVs cancelados, trocar `uniq_bv_item` por índice parcial ("um BV ativo por item") |

---

# Parte IV — cores dos blocos e faixa do agrupamento

**Data:** 2026-08-11
**Origem do design:** projeto Claude Design `69342d83-28d9-4bea-a8af-c99e233f5f13`,
arquivo `Comparativo Cores - Orcamento e Job.dc.html`, lido via MCP `claude_design`.
O design cobre orçamento e job de uma vez; a parte de Orçamentos é a Entrega 15
do `HANDOFF_ORCAMENTO.md`.
**Branch:** `design/bv-botoes-adicionar-abrir`

⚠️ **A regra em si não mora aqui.** O sistema de cor por bloco, as grades
compartilhadas e a faixa do agrupamento são transversais aos dois módulos —
estão em `docs/09-identidade-visual-ui.md`, seções "Cores das planilhas",
"Grades compartilhadas" e "Faixa do agrupamento". Duplicar a spec nos dois
handoffs faria as cópias divergirem, que é o defeito que esta entrega corrigiu
no código. Aqui fica só o que é do módulo de Jobs.

---

## 24. O que mudou nas telas de job

1. **Paleta trocada.** ORÇADO era bege/grafite e virou azul; PLANEJADO era azul
   e virou verde; REALIZADO era âmbar (`#fef3c7`/`#92400e`) e virou laranja
   (`#FFEDD5`/`#C2410C`). Vale na Planilha Interna, no card de Totais do job, na
   planilha consolidada do projeto e no card de Totais do projeto. As pílulas
   Orçado/Planejado/Realizado do cabeçalho de cada job na agregada seguem as
   mesmas cores — o resumo e a grade abaixo dele leem como a mesma coisa.
2. **A barra de título do `JobGrupoCard` saiu.** O nome do agrupamento subiu
   para a faixa do `<thead>` e o contador de itens foi para a calha à direita,
   onde já moram as pílulas de BV e PP. A calha do grupo se alinha pela altura
   **medida** da faixa (`faixaRef` + `ResizeObserver`).
3. **Rentabilidade em grafite.** As duas linhas de Rentabilidade do rodapé
   (orçado × planejado e orçado × realizado) continuam onde estavam, sob as
   colunas Total de PLANEJADO e REALIZADO — o job **não** ganhou bloco
   RENTABILIDADE. Decisão do time: *"essa modificação é de design, e não deverá
   afetar as informações presentes no modelo atual"*. Só a cor do número mudou.
4. **Grades extraídas.** `job-item-realizado-table.tsx` e `job-totais-card.tsx`
   tinham colgroups de 15 colunas duplicados e idênticos — viraram
   `app/(app)/_planilha/grade-job.tsx`. A visão agregada ganhou
   `grade-jobs-projeto.tsx`, que **não existia**: era o que faltava para os
   Totais alinharem (ver o case study no doc — reverte a decisão de layout
   automático da §14).

---

## 25. Verificação

`tsc --noEmit --incremental false` e `next lint` limpos. Alinhamento conferido
medindo `getBoundingClientRect()` no navegador, não a olho:

| Tela | Fronteiras das colunas | Resultado |
|---|---|---|
| Planilha Interna (3 grupos + Totais) | 153/575/879/1183/1487 nas 4 tabelas | exato |
| Agregada do projeto (planilha + Totais) | 111/579/935/1290/1645 nas 2 tabelas | exato |

Nenhuma migration. Nada em `lib/calculos/` foi tocado.

---

# Parte V — Faturamento previsto × Valor do Job

**Data:** 2026-08-11 · **Origem:** planilhas oficiais do time, não um design.
`[INT] SJ PEPSI CG - NE - 2026.xlsx` valeu como referência final.

> Transversal aos módulos de Orçamento e Job. A regra vive em
> `docs/decisions/003-tipos-de-custo.md`, e a fonte no código é
> `REGRAS_TIPO_CUSTO` em `lib/calculos/versao-totais.ts`. O contexto completo
> da decisão está na seção 17 do `HANDOFF_ORCAMENTO.md`; aqui fica só o que é
> do Job.

---

## 26. O que mudou nas telas de job

O fechamento passou a produzir **dois** números onde havia um:

```
faturamento previsto = Σ(AR, B, C)     + honorários + imposto   (o que a California emite nota)
valor do job         = Σ(tudo menos D) + honorários + imposto   (compromisso total do cliente)
```

O **Valor do Job é o número que o sistema já calculava** — a planilha oficial
chama de `FATURAMENTO`. Quem é novo é o faturamento previsto, menor.

1. **Card de Totais do job e da agregada do projeto** ganharam a linha "Valor
   do Job" abaixo de "Faturamento previsto". O fechamento por tipo de custo
   passou a listar sete tipos (`A`, `AR`, `B`, `C`, `D`, `F`, `FI`) — **hoje são
   cinco linhas**, ver a nota de 12/08/2026 no fim da seção.
2. **`PainelResultado` mudou de base.** A prop `faturamento` virou `valorJob`,
   e `Resultado operacional`/`Resultado geral` calculam sobre ele. O custo
   descontado é o do job inteiro, então a receita comparada precisa ser a do job
   inteiro — com o faturamento previsto ali, o resultado caía pelo valor dos
   custos pagos direto ao fornecedor, que a agência nem desembolsa. **Os
   percentuais na tela não mudaram**: a base continua sendo o mesmo número de
   antes, agora com o nome certo.
3. **`ResumoResultado`** (cabeçalho do job e da agregada) mostra **só o Valor do
   Job** — o bloco que dizia "Faturamento previsto" passou a dizer "Valor do
   Job", sem ganhar bloco novo.
4. **Lista de jobs: nenhuma coluna nova.** Segue com "Valor total" sozinha. A
   coluna `jobs.faturamento_previsto` existe no banco (gravada na abertura e
   pelas erratas), mas a lista **não a lê** — ver o aviso de escopo abaixo.
5. **A legenda das fórmulas virou `components/legenda-fechamento.tsx`**, único
   para as quatro telas de Totais. Estava copiada em quatro arquivos.

⚠️ **Correção de escopo (2026-08-12).** O pedido do time foi a linha "Valor do
Job" **nos Totais**. A primeira versão desta entrega estendeu o par de números
por conta própria para o cabeçalho do job, o da agregada e a lista de jobs — na
lista, o número a mais na linha do projeto **empurrou o botão "Visão agregada"
para a linha seguinte**. Revertido no commit `408444b`. A regra que ficou:
**fora dos cards de Totais, um número só — o Valor do Job.** As exceções, todas
conversadas com o time, são o card de Erratas (seção 28) e os dois modais do
envio de job (`HANDOFF_ORCAMENTO.md`, 17.4 item 3).

⚠️ **Fechamento em cinco linhas (2026-08-12).** A pedido do time, o painel
"Fechamento do orçado · por tipo de custo" soma as subdivisões: `A` + `AR` e
`F` + `FI` viram uma linha cada. Vale para o card do job e o da agregada do
projeto (e para as duas telas do módulo de Orçamentos). Em 13/08/2026 os
rótulos viraram **`Sub-total A` … `Sub-total F`**, o mesmo nome que o XLSX
exportado já usava; os descritores ("Bi-trib.", "Sem honor.", "Interno") saíram
do painel e seguem na legenda do rodapé. **Só a leitura mudou** — a conta
continua tipo a tipo em `REGRAS_TIPO_CUSTO`, e nenhum total se moveu. A fonte das linhas é `LINHAS_FECHAMENTO_POR_TIPO`
(`lib/calculos/versao-totais.ts`), com guarda de exaustividade. A legenda do
rodapé e o XLSX exportado seguem com os tipos separados. Regra completa em
`docs/decisions/003-tipos-de-custo.md`.

---

## 27. `jobs.valor_total` não é mais editável à mão

O drawer "Editar" do job tinha um campo `Valor Total (R$)` que **gravava direto
na coluna**, por cima do valor calculado dos itens. Não era hipótese: o
**JOB-0001 ficou com R$ 1.000.000,00 gravados contra R$ 5.617,00 de itens**, e
a lista e o card de Totais passaram a contar histórias diferentes.

Fechado em três pontas: o campo saiu do drawer, `valor_total` saiu do
`jobSchema` (`lib/validations/jobs.ts`) e a gravação saiu de
`atualizarJob`. As duas colunas agora só são escritas pela abertura do job e
pelas erratas. O card de Erratas passou a **recalcular dos itens** em vez de ler
`jobs.valor_total`, para nunca divergir da planilha logo acima.

⚠️ **O dado do JOB-0001 não foi corrigido** — é dinheiro gravado e ficou para
decisão do time.

---

## 28. Erratas registram os dois efeitos

Uma errata muda valor orçado e/ou tipo de custo, e as duas coisas podem mexer
nos dois números de forma **independente**: trocar `A · Direto` por `A · Repasse`
move o faturamento previsto e deixa o Valor do Job intacto. Guardar um número só
apagava metade do efeito no histórico.

As colunas antigas sempre guardaram o Valor do Job, então foram **renomeadas**,
não duplicadas:

| Antes | Depois | Novo |
|---|---|---|
| `jobs_erratas.faturamento_antes/depois` | `valor_job_antes/depois` | `faturamento_previsto_antes/depois` |
| `jobs_erratas_itens.efeito_faturamento` | `efeito_valor_job` | `efeito_faturamento_previsto` |
| `jobs.faturamento_abertura` | `valor_job_abertura` | `faturamento_previsto_abertura` |

Na tela, cada errata mostra os dois efeitos — no cabeçalho, na linha e por item.

**As colunas novas nascem `NULL` nas erratas anteriores a 11/08/2026**: o estado
histórico daquele momento não é reconstituível, e a tela mostra travessão em vez
de número inventado. Mesma regra para `faturamento_previsto_abertura`, que só
foi preenchido nos jobs **sem** errata — onde o valor de hoje é, por construção,
o da abertura.

---

## 29. Verificação (2026-08-11)

`tsc --noEmit` e `next lint` limpos; `npm run build` compila. O cálculo do
código foi conferido **contra a planilha oficial**, não contra uma réplica: as 5
abas batem em honorários, imposto e Valor do Job (tabela na seção 17.7 do
`HANDOFF_ORCAMENTO.md`).

No navegador, com dados reais:

| Tela | Resultado |
|---|---|
| Card de Totais do JOB-0004 | bate com a planilha Corona: honorários 44.287,80 · imposto 100.320,37 · 513.673,17 |
| Cabeçalho do job | um bloco só, "Valor do Job" |
| Agregada do projeto (A=80.000) | no card de Totais: fat. previsto 89.057,22 × Valor do Job 169.057,22 — diferença de exatos R$ 80.000, o subtotal A |
| Lista de jobs | uma coluna só ("Valor total"); linha do projeto em 47px, sem quebrar o botão "Visão agregada" |
| Card de Erratas do JOB-0002 | `EFEITO NO FAT. PREVISTO —` · `EFEITO NO VALOR DO JOB +R$ 1.392,00` (o travessão é a errata antiga, correto) |

### Migrations

| Migration | O que faz |
|---|---|
| `20260811000004_tipos_custo_subdivisoes.sql` | `AR`, `F`, `FI` no enum `tipo_custo` |
| `20260811000005_jobs_faturamento_previsto.sql` | `jobs.faturamento_previsto` + backfill |
| `20260811000006_erratas_dois_numeros.sql` | renomes das erratas + colunas de faturamento previsto |

---

## 30. `A · Repasse` na calha — BV **e** PP na mesma linha (2026-08-13)

Origem: design `Job - A com Repasse - BV e PP.dc.html` (projeto Claude
Design `69342d83`), lido via MCP `claude_design`.

> ⚠️ **Isto reverte uma regra escrita.** A decisão 003 dizia, com estas
> palavras, que o `A · Repasse` **não** tinha BV — "sem pagamento direto,
> não há comissão a negociar com o fornecedor". Passou a ter. Confirmado
> com o time em 13/08/2026 antes de qualquer linha de código.

### O que mudou

`AR` virou o único tipo com **duas** ações na linha da planilha: o
principal passa pela California e é repassado ao fornecedor (segue
gerando **PP**), e há comissão a negociar com esse mesmo fornecedor
(**BV**). Os outros tipos continuam com uma ação só.

### O que **não** mudou — confirmado com o time

**Nenhum número.** `REGRAS_TIPO_CUSTO.AR.calha` continua `"PP"`, então
faturamento previsto, valor do job, honorários, imposto e **previsão de
desembolso** ficaram idênticos. O BV segue sem abater custo e sem entrar
em rentabilidade, como desde `20260807000001_itens_bv.sql`. Incluir o BV
na conta é decisão futura do time, não desta entrega.

### A pílula dividida

A calha vive **fora** do frame da tabela, em 116px que a página reserva
com `pr-`. A regra do handoff: a tabela nunca cede espaço. Nas linhas de
`AR` a pílula **se divide em duas metades** dentro da mesma moldura —
BV à esquerda, PP à direita, fio de 1px entre elas —, o rótulo encurta
para a sigla e o texto completo vai para o tooltip.

Medido no navegador: pílula dividida **100,5px** contra **111px** de
"Adicionar BV". Ou seja, ela é mais estreita que a pílula mais larga que
já existia — nenhuma reserva precisou crescer e a tabela não perdeu um
pixel.

| Estado da linha `AR` | Calha |
|---|---|
| sem realizado lançado | `+ Adicionar BV` (pílula inteira) |
| com realizado, sem documentos | `+ BV │ 📄 PP` |
| BV lançado, PP emitida | `▦ BV │ 👁 PP` (neutro) |

**A PP só entra depois do realizado**, como em qualquer outro tipo — é
dele que sai o valor da PP. Por isso a linha começa inteira e se divide.

### Arquivos

| Arquivo | Papel |
|---|---|
| [`_planilha/calha-acoes.tsx`](app/(app)/_planilha/calha-acoes.tsx) | **Novo.** Fonte única da pílula da calha: forma inteira, forma dividida e `LARGURA_CALHA` |
| [`realizado/calha-linha.tsx`](app/(app)/jobs/[jobId]/realizado/calha-linha.tsx) | **Novo.** Junta as ações de uma linha e guarda o estado do "Ver PP" |
| `realizado/pp-actions-cell.tsx` | **Removido.** Só sabia de PP; virou o `calha-linha` |
| [`_bv/bv-action-button.tsx`](app/(app)/_bv/bv-action-button.tsx) | Passou a exportar `acaoBv()` (descrição) além do botão; visual delegado à calha |
| [`versao-totais.ts`](lib/calculos/versao-totais.ts) | `TIPOS_COM_BV` ganhou `AR`; `calha` documentado como "de quem sai o dinheiro", não "que botão aparece" |

### Migration

| Migration | O que faz |
|---|---|
| `20260813000001_bv_aceita_a_repasse.sql` | `bv_exige_item_com_bv` passa a aceitar `('A','AR','D')` — aditiva, só afrouxa |

Conferido pelo MCP depois de aplicar: função com os três tipos, trigger
ativo, `authenticated` **sem** execute na função, e os 4 BVs existentes
intactos.

### Verificado

`tsc --noEmit` limpo, `next lint` sem avisos novos (só os dois de
`combobox`/`multi-select`, que já existiam), `npm run build` compila.

A pílula foi conferida no navegador numa rota de preview temporária, já
removida: **não há item `AR` no banco hoje** (`select count(*) … tipo_custo
= 'AR'` → 0) e criar um só para ver a tela significaria escrever dado de
negócio numa base compartilhada. Falta, portanto, o teste de ponta a ponta
com item `AR` real — lançar BV e gerar PP na mesma linha.

---

## 31. Navegação por teclado nas planilhas (2026-08-13)

Pedido do time: "clicar em Tab com uma célula selecionada salva o ajuste e
abre a célula à direita". Setas direcionais entraram no mesmo pedido.

Vale para as **duas** grades editáveis do sistema, que são só duas:
`itens-table.tsx` (versão do orçamento, rascunho multi-jobs e rascunho
agregado — as três usam o mesmo componente) e
`job-item-realizado-table.tsx` (planilha interna do job).

### O que passou a valer

| Tecla | Efeito |
|---|---|
| `Tab` / `Shift+Tab` | confirma e anda na horizontal; na última coluna desce para a **primeira** coluna da linha seguinte |
| `Enter` / `Shift+Enter` | confirma e desce / sobe na mesma coluna |
| `↑` `↓` | idem Enter |
| `←` `→` | andam **só na borda** do texto — ver abaixo |
| `Esc` | desfaz, como antes |

No orçamento a sequência tem 9 colunas (Item, Tipo, Categoria e os 3+3 de
Orçado/Planejado) e o Tab cai na linha "Novo item" quando ela existe. No
job são 3 — só o bloco Realizado é editável.

Decisões do time (13/08/2026), perguntadas antes de codar: fim de linha
desce para a linha seguinte; as colunas de escolha entram na sequência
com o dropdown abrindo sozinho; e o Enter, que antes só fechava a edição,
passou a descer.

### As três coisas que não eram óbvias

**1. `←` e `→` disputam com o cursor do texto.** A regra: elas só saem da
célula com o cursor na primeira/última posição e sem seleção. No meio do
texto continuam sendo do cursor — senão não haveria como corrigir uma
descrição sem redigitar. `↑` e `↓` sempre navegam, porque o campo tem uma
linha só e não há cursor vertical a perder. Efeito colateral aceito: como
o campo entra com o valor todo selecionado, a primeira `→` só desfaz a
seleção; a segunda é que anda.

**2. O `<select>` não devolve o foco de forma confiável nesta grade.** A
primeira tentativa foi manter a célula ativa depois de escolher, com o
foco no gatilho, esperando o Tab. Não para de pé: nos editores de
rascunho toda escrita reconstrói a árvore de componentes, então qualquer
estado local da célula (inclusive a abertura do dropdown) se perde no
rebuild — a lista reabria sozinha e a célula ficava **presa**, sem como
sair pelo teclado. Duas versões foram testadas no navegador e as duas
falharam do mesmo jeito.

A saída foi eliminar a dependência: **escolher avança para a próxima
célula**, e o `<select>` some da tela. Não há foco a devolver nem popover
a manter. Para não arrastar quem usa mouse, a célula ativa registra
`porTeclado` — chegou por Tab/seta, escolher avança; chegou por clique,
escolher encerra a edição, como sempre foi. Esse sinalizador mora no pai
justamente porque estado de célula não sobrevive ao rebuild.

**3. Um bug antigo apareceu junto.** O `finalizado` das células nunca era
resetado: depois do primeiro Enter ele ficava `true` para sempre, e a
partir dali sair da célula pelo clique **não gravava**. Passava
despercebido porque o Enter fechava a edição e a célula raramente era
reaberta; com a navegação por teclado ela é reaberta o tempo todo. Um
`useEffect` de reset resolveu, nas duas grades.

### Verificado no navegador

No editor agregado do TESTE-0001/26, que é **rascunho** — o adaptador
grava em estado do React e nada vai ao banco até o "Salvar alterações",
então dá para exercitar a grade inteira sem escrever em base
compartilhada. E na planilha do JOB-0010, onde navegar sem alterar valor
não dispara escrita (`n === valorRealizado` só move a célula).

| Caso | Resultado |
|---|---|
| Tab horizontal | col 3 → 4 → 5 → **7**, pulando a coluna Total sozinho |
| Tab no fim da linha | linha 0 col 9 → linha 1 col 0 |
| Shift+Tab | linha 1 col 0 → linha 0 col 9 |
| Enter / ↑ / ↓ | descem e sobem na mesma coluna |
| `←` no meio do texto | fica na célula, move o cursor |
| `←` na posição 0 | sai da célula |
| Tab com dropdown aberto | atravessa a coluna **sem** alterar o valor |
| Escolher no dropdown, tendo chegado por Tab | grava e avança (Tipo → Categoria, coluna 2) |
| Escolher no dropdown, tendo chegado por clique | grava e encerra, sem avançar |
| Planilha do job | Tab 11 → 12 → 13 → linha seguinte; ↑ e Enter idem |

`tsc --noEmit` limpo, `next lint` sem avisos novos, `npm run build`
compila.

⚠️ **Não exercitado:** o Tab que sai da última linha para a linha "Novo
item" e dispara o salvamento dela. O código religa o foco ao id que a
`adicionar` devolve (as três origens devolvem), mas o caminho não foi
percorrido no navegador — testá-lo criaria item de verdade.

---

## 32. Planilha Interna visível antes da abertura (2026-08-17)

Regra do Tiago, registrada em `docs/decisions/013-realizado-antes-da-abertura.md`.

> ⚠️ **Isto muda o comportamento descrito na entrega 1.** Até aqui, job
> em `aguardando_abertura` ou `rejeitado_financeiro` mostrava na aba
> Planilha Interna apenas o bloco "Realizado indisponível" — a planilha
> inteira sumia. Esse bloco **não existe mais**.

### O que mudou

Nos dois status de pré-abertura a planilha aparece completa e o
**realizado já pode ser lançado** por administrador ou responsável do
job. Continuam presos ao job aberto pelo financeiro: **errata**
("Alterar orçado"), **BV** e **Pedido de Produção** — as ações que mexem
no orçado conferido ou viram compromisso de pagamento num job que ainda
pode ser devolvido.

No lugar do bloco removido, um aviso discreto acima da planilha diz o que
ainda não está disponível e por quê.

### O flag único virou dois

`podeEditarRealizado` controlava planilha, realizado, errata, BV e PP ao
mesmo tempo. Agora são dois, com o **mesmo** perfil de permissão
(administrador ou responsável) e status diferentes:

| Flag | Status aceitos | Controla |
|---|---|---|
| `podeEditarRealizado` | `aberto`, `em_producao`, `aguardando_abertura`, `rejeitado_financeiro` | células do bloco REALIZADO e a barra de atalhos de teclado |
| `podeAcoesPlanilha` | `aberto`, `em_producao` | "Alterar orçado", trilha lateral de BV/PP e a aba de PPs |

As duas listas de status moram em `jobAceitaRealizado` e
`jobAceitaAcoesPlanilha` (`lib/types.ts`), ao lado do `jobEstaCongelado`.
São elas que as server actions leem — a tela e o servidor não têm mais
como discordar sobre o que cada status permite.

### Arquivos

| Arquivo | Mudança |
|---|---|
| `lib/types.ts` | as duas funções novas |
| `jobs/[jobId]/page.tsx` | flag único → `podeEditarRealizado` + `podeAcoesPlanilha`; a aba de PPs passa a receber o restrito |
| `realizado/job-realizado-section.tsx` | early-return removido; prop `podeAcoes`; aviso de pré-abertura; "Alterar orçado" sob `podeAcoes` |
| `realizado/job-grupo-card.tsx` | repassa `podeAcoes` |
| `realizado/job-item-realizado-table.tsx` | células seguem `editable`; trilha de BV/PP passa a seguir `podeAcoes` |
| `jobs/[jobId]/actions-realizado.ts` | gate passa a aceitar a pré-abertura |
| `realizado/actions-errata.ts`, `realizado/actions-pp.ts` | mesmo bloqueio de antes, agora lendo a função compartilhada |
| `app/(app)/_bv/actions.ts` | **gate novo** |

### O gate do BV não existia

Errata e PP já recusavam a pré-abertura no servidor. O BV, não: a trava
dele em `carregarContexto` só cobria job **encerrado**, e a interface
escondia o botão — o que bastava enquanto a planilha inteira ficava
escondida. Com a planilha visível, uma chamada direta à action
(`origem: "job"`) passaria. A trava entrou no mesmo lugar da de
encerrado, então vale para lançar, confirmar e cancelar de uma vez.

### A reserva da calha acompanha a trilha

O `pr-[116px]` da seção seguia o flag único e a tabela desenhava a trilha
por outra condição (`editable || tem BV lançado`). Com os dois flags, as
duas passam a ler a **mesma** condição — `podeAcoes || tem BV lançado`.
Efeito colateral bem-vindo: job **encerrado** com BV lançado desenhava a
trilha sem reserva nenhuma e ela encostava na borda direita da página;
agora reserva.

### Verificação

`tsc --noEmit`, `next lint` (só os 2 avisos pré-existentes de
`components/ui`) e `npm run build` limpos. **Sem verificação no
navegador** — consolidada na etapa final do plano de alterações de telas,
por decisão do Tiago em 17/08/2026.

---

## 33. PPs parciais por item e parcelas de pagamento (2026-08-17)

Design: `Job - PPs Parciais - Opcoes.dc.html` (projeto Claude Design
`69342d83`), **opção 2a — Ficha numérica · sem gráfico**, lido via MCP.
Regras em `docs/decisions/014-pps-parciais-e-parcelas.md`.

> ⚠️ **Isto reverte duas regras escritas.** A entrega 1 dizia que o item
> tinha **uma** PP, e o índice `uniq_pp_ativa_por_item_realizado`
> materializava isso no banco. E a seção 30 descrevia a metade "Ver PP"
> da calha abrindo o PDF direto. As duas caíram: um item pode ter várias
> PPs, e a metade virou o chip `PPs · N`, que abre o painel.

### O que mudou

**1. Um item, várias PPs.** Sem limite de quantas e **sem limite por
fornecedor** (decisão explícita do Tiago — a primeira redação do plano
previa uma por fornecedor). O que trava é o saldo: a soma das PPs não
canceladas nunca passa do Realizado do item. PP **rejeitada continua
ocupando o saldo**; só o cancelamento devolve.

**2. Painel "Destrinchar realizado".** O chip `PPs · N` (ou "Gerar PP",
quando não há nenhuma) abre um painel lateral de 430px com a ficha
numérica do design: Realizado do item, Em PPs emitidas e Saldo, a lista
das PPs do item com "Ver PP" em cada uma, e o botão "Nova PP para este
item" com a nota do máximo aceito. É de lá que o formulário se abre — a
calha não abre mais PDF nem formulário direto.

**3. O valor da PP virou fatia.** Era `total_realizado` do item inteiro;
agora é `quantidade × (total_realizado ÷ quantidade_realizada)`. Dividir
o total pela quantidade embute o D/M sozinho. Sem campo de valor no
formulário: quem dimensiona é a quantidade, como nos números do design
(800 un / R$ 9.400,00 → R$ 11,75/un).

**4. Descrição e Quantidade abrem vazias**, para não induzir a pedir o
item inteiro a um fornecedor só.

**5. Parcelas.** "Prazo de pagamento" e "Parcelas" dividem a linha; com
2+ aparecem as linhas com vencimento (+1 mês, editável) e valor (divisão
igual com sobra na última, editável; desde 01/10/2026 também com o % de
cada parcela, e a última fecha os 100% — decisão 138). A soma tem que fechar com o valor
da PP — no cliente e na action. Na aba de PPs do job, **uma linha por
parcela** (`PP-00008 · 2/3`); Editar/Ver PDF/Cancelar só na linha da 1ª,
porque são da PP inteira.

**6. Financeiro (leitura).** Chip `3x` na lista de PPs e bloco de
parcelas no drawer. A **baixa continua por PP** até a Tela 3.2, por
decisão de escopo do Tiago: ela reestrutura Contas a Pagar em "Títulos a
Pagar" e refaria a mesma máquina (`dar_baixa_pp`, estorno, `vw_a_pagar`,
`vw_fluxo_caixa`).

### Migration `20260817000002_pedidos_compra_parcelas.sql`

Aplicada e conferida pelo MCP. Três partes:

| Parte | O quê |
|---|---|
| Aditivo | tabela `pedidos_compra_parcelas` (12 colunas, RLS + 3 policies, `authenticated=arwDxtm` sem DELETE, 5 índices, trigger de `updated_at`) |
| Aditivo | backfill: as 8 PPs existentes viraram 1 parcela 1/1, herdando prazo, valor, `pdf_path` e a baixa |
| **Destrutivo** | `drop index uniq_pp_ativa_por_item_realizado` — **autorizado pelo Tiago nesta sessão** |

No lugar do índice entrou o trigger **`pp_valida_saldo_do_item`**, que é
a regra de verdade: recusa insert/update cuja soma passe do realizado do
item, com mensagem em português. Vale para chamada direta à action e para
dois cliques simultâneos, que o índice não cobria e o código sozinho não
cobre. Testado no banco (update de +R$ 1.000 numa PP recusado, e nada
gravado). Conferido antes de aplicar: nenhuma das 8 PPs viola a regra.

**Advisors:** nenhum achado novo — a função nasceu com `search_path`
fixo e `security invoker`. Os ERROR/WARN da lista são pré-existentes
(views SECURITY DEFINER, RPCs executáveis por `authenticated`,
`search_path` de funções antigas, leaked password protection).

### Arquivos

| Arquivo | Mudança |
|---|---|
| `lib/calculos/pps-item.ts` | **novo** — as contas (valor, saldo, divisão em parcelas, próximo vencimento), usadas pela tela E pela action |
| `lib/types.ts` | `PedidoCompraParcela`; `PedidoCompraNaLista.parcelas` |
| `realizado/painel-pps-item.tsx` | **novo** — o painel 2a |
| `realizado/calha-linha.tsx` | "Ver PP"/"Gerar PP" → chip `PPs · N` que abre o painel; o estado do PDF saiu daqui |
| `realizado/job-item-realizado-table.tsx` | `Map<string, PedidoCompra[]>`; painel + formulário encadeados |
| `realizado/gerar-pp-drawer.tsx` | campos vazios, valor derivado da quantidade, grid de parcelas, máximo aceito |
| `realizado/actions-pp.ts` | valor da fatia, gate de saldo, insert das parcelas, reenvio coerente |
| `jobs/[jobId]/page.tsx` | embed das parcelas; mapa de PPs por item vira lista |
| `pps/job-pps-section.tsx` | uma linha por parcela |
| `financeiro/contas-a-pagar/*` | parcelas na query, chip `3x` na lista, bloco no drawer |

### Verificação

`tsc --noEmit`, `next lint` (só os 2 avisos pré-existentes) e
`npm run build` limpos. Trigger exercitado no banco. **Sem verificação no
navegador** — consolidada na etapa final do plano, por decisão do Tiago
em 17/08/2026.

---

## 34. PDF da PP: um documento por parcela (2026-08-17)

Depende da entrega 33. Sem migration própria: a coluna
`pedidos_compra_parcelas.pdf_path` já nasceu na migration `20260817000002`.

### O que mudou

**Um PDF por parcela, arquivado na emissão.** O gerador roda uma vez por
parcela e cada documento vai para o bucket com nome próprio
(`pp-PP-00008-parcela-2de3.pdf`); o caminho fica na linha da parcela. PP
de parcela única mantém o nome histórico (`pp-PP-00008.pdf`) — mudar
quebraria o link das PPs já emitidas sem ganhar nada.

**O que muda entre os documentos da mesma PP:** só três coisas.

| Campo | Comportamento |
|---|---|
| Prazo de Pagto | vencimento DAQUELA parcela |
| Parcela: N/T | linha nova, logo abaixo do prazo, **sempre presente** (inclusive `1/1`) |
| Valor | o valor da parcela em destaque; em PP parcelada, "Valor total do pedido" logo abaixo, em peso normal |

Todo o resto (código, emissão, fornecedor, serviço, especificações,
dados bancários) é idêntico.

**`renderPedidoCompraPDF` ganhou o parâmetro `parcela`** — obrigatório.
Não há assinatura antiga sobrevivendo: PP sem parcelamento manda `1/1`, e
o documento sai com o mesmo desenho. Padrão uniforme é o que evita o
fornecedor achar que "sem parcela" significa outra coisa.

**Cada linha baixa o seu papel.** A aba de PPs do job mostra o botão de
PDF em TODA linha de parcela (Editar e Cancelar seguem só na primeira,
porque são da PP inteira), chamando a action nova
`signedUrlPdfParcela`. Ela cai no `pdf_path` da PP quando a parcela não
tem caminho — o que cobre as 8 PPs legadas, cuja parcela 1/1 aponta para
o documento único de sempre, sem regerar nada.

**Reenvio de PP rejeitada regera os N documentos**, sobrescrevendo. Não
é quebra do snapshot: o reenvio já regerava o PDF desde a entrega 2,
porque o papel que vai ao fornecedor não pode contradizer o que o
financeiro vai aprovar. Falha de upload no meio da EMISSÃO desfaz a PP
inteira — PP com metade dos documentos seria pior que PP nenhuma.

### Arquivos

| Arquivo | Mudança |
|---|---|
| `lib/pdf/pedido-compra.ts` | parâmetro `parcela`; linha "Parcela: N/T"; bloco de valor com destaque na parcela e total como secundário |
| `realizado/actions-pp.ts` | emissão e reenvio em laço por parcela; `caminhoPdfParcela`; `signedUrlPdfParcela` |
| `pps/job-pps-section.tsx` | botão de PDF por linha de parcela |

### Verificação

`tsc --noEmit`, `next lint` (só os 2 avisos pré-existentes) e
`npm run build` limpos. **Sem verificação no navegador** — consolidada na
etapa final do plano. ⚠️ **Não exercitado:** a emissão real de uma PP
parcelada (gerar 3 PDFs e abrir cada um) — depende de criar PP de
verdade, com anexo, num job aberto. É o primeiro caso a rodar na etapa
final.

⚠️ **Revisto em 2026-09-28 (decisão 112): a PP voltou a ter UM documento
só, com todas as parcelas.** O financeiro aprova a PP inteira e as
parcelas seguem juntas para Títulos a Pagar; um papel por parcela, com só
o valor dela e o total, não correspondia a nada no fluxo, e o "Ver PDF"
do painel e da ficha abria só o da 1ª. O documento único tem a tabela
PARCELAS DO PEDIDO e o valor total em destaque; o nome é `pp-PP-XXXXX.pdf`
também na parcelada. `renderizarDocumentosDaPP` e `caminhoPdfParcela`
saíram (viraram `renderizarDocumentoDaPP` e `caminhoPdfDaPP`). As PPs
parceladas emitidas de 17/08 a 28/09 guardam os documentos por parcela
até a próxima edição ou reenvio.

---

## 35. Enviar para faturamento agora diz em quantas notas (2026-08-17)

> ⚠️ **Ajuste na seção 25 do `HANDOFF_FINANCEIRO.md` e no envio descrito
> antes deste documento.** O drawer "Enviar job para faturamento"
> carregava um valor e uma data. Agora carrega também **o parcelamento**.

Decisão do Tiago (registrada em
`docs/decisions/017-faturamento-agrupado-parcial-e-avulso.md` §3): quem
informa em quantas notas fiscais o job será faturado é a **produção**, no
envio — não o financeiro, e não a previsão de recebimento da abertura.

O drawer ganhou o bloco **"Em quantas notas este job será faturado"**,
com atalhos `1× 2× 3× 6×`, uma linha por parcela (valor + vencimento),
"Nova parcela" e o contador `Soma X / Y`. A 1ª parcela vence na data de
faturamento do formulário — mexer nela arrasta a primeira e deixa as
outras como estão, porque o espaçamento entre elas é acordo com o
cliente.

**O valor continua vindo travado** de `jobs.faturamento_previsto` e
relido no servidor. O que a action confere a mais é a **soma das
parcelas** contra esse número relido: o navegador diz como repartir, o
banco diz quanto. Se a gravação das parcelas falhar, o envio é desfeito —
envio sem parcela não apareceria na fila do financeiro, e o job ficaria
no limbo de "enviado, mas invisível".

Cada parcela vira uma **linha da aba Faturamento** em Contas a Receber,
com o seu próprio vencimento, faturada por sua própria NF (seção 35 do
`HANDOFF_FINANCEIRO.md`).

| Arquivo | O que mudou |
|---|---|
| `lib/validations/envio-faturamento.ts` | `parcelaFaturamentoSchema` e o campo `parcelas` |
| `jobs/[jobId]/actions-faturamento.ts` | confere a soma, grava as parcelas, desfaz o envio se falhar |
| `jobs/[jobId]/enviar-faturamento-drawer.tsx` | o bloco de parcelamento |
| `supabase/migrations/20260817000005_...sql` | tabela `jobs_envio_faturamento_parcelas` |

### Verificação

`tsc --noEmit`, `next lint` (só os 2 avisos pré-existentes) e
`npm run build` limpos. **Sem verificação no navegador** — consolidada na
etapa final do plano.

## 36. Verificação no navegador: a trilha de BV antes da abertura (2026-08-18)

**⚠️ Corrige a entrega 32.** A verificação final do plano de telas achou
uma sobra: num job **pré-abertura** (`aguardando_abertura` ou
`rejeitado_financeiro`) que já tinha um BV lançado lá atrás, a pílula
**"Abrir BV" continuava na calha** — e o popup abria **editável**, com
Fornecedor, Valor, Prazo e os botões Salvar · Confirmar · Remover BV
todos ativos. O critério da entrega 32 pede a trilha de BV ausente antes
da abertura.

**Por que aconteceu.** A calha aparece quando
`podeAcoes || itens.some(i => bvsPorItem[i.id])`. A exceção foi escrita
para o job **ENCERRADO** — "os BVs já lançados seguem consultáveis", que
é histórico e faz sentido — e a pré-abertura entrou depois no mesmo
`podeAcoes = false`, herdando uma regra que não era dela. Pior: o
`BvDialog` recebia `readOnly={!editable}`, e `editable` é o flag do
**REALIZADO**, que na pré-abertura é `true`. A calha até passava
`somenteLeitura: true`, mas isso só muda o *tooltip*.

**Nunca houve risco de dado**: a action recusava (gate de
`carregarContexto`, entrega 32), e o BV ficava intacto. Era beco sem
saída de UI — o usuário preenchia e tomava erro.

**O conserto.** Um `preAbertura` explícito, calculado em
`job-realizado-section.tsx` e descido até
`job-item-realizado-table.tsx`, separa os dois casos que `podeAcoes`
juntava:

- **encerrado** — `podeAcoes` falso, `preAbertura` falso: a pílula fica,
  para consulta, como sempre foi;
- **pré-abertura** — `podeAcoes` falso, `preAbertura` verdadeiro: a
  trilha some por inteiro, e a reserva de 116px (`pr-[116px]`) some
  junto, devolvendo a largura à planilha.

E o `BvDialog` passou a receber **`readOnly={!podeAcoes}`** em vez de
`!editable` — que é o certo nos três casos: aberto edita, encerrado
consulta, pré-abertura nem abre.

De quebra, a mensagem do gate em `_bv/actions.ts` passou a distinguir os
dois status: job devolvido lê "Job devolvido pelo financeiro — o BV fica
disponível depois da abertura", em vez de dizer "aguardando abertura"
para um job que foi devolvido.

**Conferido depois da correção:** JOB-0011 (`rejeitado_financeiro`) sem
nenhuma pílula na calha e com o realizado ainda editável; JOB-0010
(`aberto`) com "Abrir BV", "Gerar PP" e "Alterar orçado" no lugar, e o
popup do BV abrindo editável.

### A regra de PP por fornecedor, para quem for ler o plano antigo

O critério 3 da Tela 2.2 do plano local diz que "segunda PP do mesmo
fornecedor no mesmo item é recusada". **Esse critério está velho** — a
decisão do Tiago na própria entrega 33 (`docs/decisions/014`) removeu o
limite: não há teto de PPs por item nem por fornecedor, o que trava é o
saldo do realizado. A verificação confirmou o comportamento novo criando
a PP-00010 no mesmo item e mesmo fornecedor da PP-00009.

---

## 37. Aba Informações do Job: cabeçalho, ficha e barra de ações (2026-08-19)

Design: `Job - Informacoes - Cabecalho Opcoes.dc.html` (turno 6), com o
resumo do turno 1b de `Job - Resumo de Indicadores - Opcoes.dc.html` e a
barra de `Job - Informacoes - Barra de Acoes.dc.html`.

A aba tinha dois cards lado a lado — **Metadata** e **Origem** —, o card de
**Erratas** e um card de **Status** com os botões do fluxo. Virou: resumo de
duas linhas no topo, descritivo em faixa larga, ficha Job × Projeto,
três cards laterais, Erratas (inalterado) e uma barra fixa no rodapé.

### O resumo do topo virou duas linhas

`components/resumo-resultado.tsx`. A régua tinha cinco blocos irmãos —
Valor do Job, Custo planejado, Custo realizado, Resultado planejado,
Resultado realizado — e planejado e realizado só se pareavam na cabeça de
quem lia. Agora o Valor do Job fica isolado à esquerda, porque é o único
número sem par, e cada linha da direita é um cenário fechado: o custo e a
rentabilidade que ele produz.

⚠️ **O componente é compartilhado** com a visão agregada do projeto
(`/jobs/projeto/[projetoId]`). Decisão do Tiago em 19/08: **muda nas duas
telas**, não numa variante só do job. A conta (`calcularResultadoOperacional`)
não mudou; o travessão com "sem planejado"/"sem realizado" também não.

⚠️ **2026-09-04 (decisão 047): o número do meio deixou de ser o custo.**
Cada linha mostra o **resultado operacional** daquele cenário —
`RESULTADO OP. (PLANEJADO) · R$ 3.300,00 · rentab. 23,5%` no JOB-0029,
onde antes se lia `PLANEJADO · R$ 8.000,00 · rentab. 23,5%`. O R$ ganhou
cor semântica (verde/vermelho), como o Resultado operacional do card de
Totais; o custo era neutro porque custo não tem sinal. A conta segue a
mesma `calcularResultadoOperacional` — ela já devolvia os dois campos, o
cabeçalho é que descartava o primeiro. O rótulo passou a reservar
**176px** (medido: é o que o texto ocupa em Inter Bold 10.5px com
`tracking-[0.07em]`); com 162px ele encostava no número. O card foi de
~578px para 694px, e o cabeçalho `flex-wrap` absorve isso pela coluna do
título. Vale também para os dois espelhos do financeiro, que consomem o
mesmo componente.

### O descritivo saiu do pé da ficha

`jobs.observacoes` — rotulado "Descritivo do Job" desde 17/08/2026 — passou
a ser a **primeira coisa depois das abas**, numa faixa da largura da tela e
em 16px. Era o texto mais lido da abertura e não aparecia nesta tela; só no
financeiro. O corpo trava em `104ch`.

### "Metadata" e "Origem" viraram ficha Job × Projeto

O card "Metadata" misturava campo do job com campo do projeto — e rotulava
**"Cliente"** um valor que era o **nome do projeto**. A ficha agora tem duas
colunas da mesma tabela:

| Coluna **Job** | Coluna **Projeto** |
|---|---|
| Nome do job | Nome do projeto |
| **Categoria · Serviço** | Cliente — `clientes.nome_fantasia`, o de verdade |
| Marca | Período do projeto |
| Regional · Cidade | *Jobs do projeto* (lista, com badge de status) |
| Competência | |
| Período | |
| Abertura (data · quem abriu) | |
| Prev. recebimento | |

⚠️ **07/09/2026 — "Tipo do projeto" saiu da coluna do Projeto e virou o
"Serviço" do job.** A linha era `projetos.categoria_id`, que a
[decisão 037](../decisions/037-servico-no-orcamento-equipe-no-projeto-e-marca.md)
aposentou em 02/09: o Serviço desceu para `orcamentos.servico_id` porque
descreve o trabalho de **um job**, não a iniciativa inteira do cliente. A
ficha tinha ficado para trás lendo a coluna legada — **JOB-0031 já exibia
"—"**, porque projeto criado depois de 02/09 nasce com ela vazia.

Agora **Categoria e Serviço dividem uma linha só na coluna do Job**,
rotulada `Categoria · Serviço` e escrita `Evento · Ativação`. O separador é
o mesmo "·" de "Regional · Cidade", logo abaixo. As duas classificações
seguem vindo de listas irmãs, e continua fácil trocar uma pela outra lendo
a tela:

| campo | origem | escopo em `categorias_dominio` | opções |
|---|---|---|---|
| Categoria | `jobs.categoria_id` | `orcamento` | Cachê Artístico · Clearance · Conteúdo · Evento · Extra · Influencer · Prod. Musical |
| Serviço | `orcamentos.servico_id` | `projeto` | Always On · Ativação · Fee · Interno |

Quando um dos dois falta, a linha mostra só o outro (sem "·" solto); só
mostra "—" quando faltam os dois. Um único job no banco cai nesse caso — o
JOB-0004, cujo orçamento nunca teve serviço.

O `select` de `carregar-detalhe.ts` **exige a dica de FK**
(`servico:categorias_dominio!servico_id(...)`): `orcamentos` tem duas FKs
para `categorias_dominio` e sem ela o embed fica ambíguo. O embed da
categoria do projeto saiu do `select` no mesmo passo — nada mais o lia.

Cinco campos **nunca tinham aparecido no módulo de Jobs**, embora já
existissem no banco e na Central Financeira: categoria do job, competência,
data e autor da abertura, produtor responsável e os contatos de cobrança.
Nenhuma migration foi necessária — o `select` da página é que não os trazia.

⚠️ **Competência aparece em dois formatos.** Aqui é `competenciaLabelLongo`
("3º tri · 2026"), como o design pede; a Central Financeira segue com
`competenciaLabel` ("3T/2026"), onde o campo divide linha com outros seis.
As duas funções moram juntas em `lib/types.ts` de propósito.

### Cards laterais: Responsáveis, Origem e Contatos

- **Responsáveis** — GP responsável e Produtor (`jobs.produtor_id`, que a
  tela nunca mostrou).
- **Origem** — Código do job, Projeto e **"Orçamento aprovado"**. Decisão do
  Tiago: seguir o design ao pé da letra. Isso **funde orçamento e versão num
  link só** e **remove "Valor de faturamento"** da aba (ele continua no card
  de Erratas e no resumo do topo). O link aponta para a **versão**, não para
  o orçamento — o rótulo diz "aprovado", e o que foi aprovado é a versão; a
  tela da versão tem o caminho de volta.
- **Contatos de cobrança** — `jobs_contatos` via `contatosDeCobrancaDoJob`,
  o mesmo carregador das quatro telas do financeiro. O design fechava com
  "Ver todos os 4 contatos"; **não existe tela de contatos do job**, e são 1
  a 4 por job na prática, então o card lista todos. O primeiro leva a pílula
  "Principal", que é a ordem do formulário de abertura.

### O card "Status" virou barra fixa no rodapé

`app/(app)/jobs/[jobId]/barra-acoes-job.tsx`, no mesmo padrão da barra de
aprovação do orçamento (`fluxo-abertura.tsx` · `sticky bottom-0`). As frases
que moravam no card viraram o texto à esquerda — a barra **sempre** diz em
que ponto do fluxo o job está, inclusive quando não há botão nenhum.

| Estado | Texto | Botão |
|---|---|---|
| `aguardando_abertura` | aguardando o financeiro, com link para a Central | Cancelar job |
| `rejeitado_financeiro` | devolvido, corrija e reenvie | Cancelar job |
| `aberto` sem envio | faturamento previsto | Enviar job para faturamento |
| `aberto` com envio | registro do envio | Enviar job para encerramento |
| `encerrado` · `cancelado` | é histórico + registro do faturamento | — |

**Cancelar job só existe antes da abertura** — regra nova, em
`docs/decisions/020-cancelar-job-so-antes-da-abertura.md`. A server action
continua aceitando o cancelamento; o que mudou é a superfície que o oferece.

O rótulo do encerramento continua **"Enviar job para encerramento"** e
vermelho California, não o "Encerrar job" verde que o desenho da barra
mostra — decisão do Tiago, para não renomear uma ação que passa por resumo
de fechamento. O `ENCERRAMENTO_INDISPONIVEL` foi ajustado: dizia "no bloco
de Status", que deixou de existir.

⚠️ **A barra fica FORA das abas**, como no protótipo — as ações são do job,
não da aba de Informações. Na aba **PPs** o FAB do chat (`fixed bottom-6
right-6`, `z-40`) encosta na barra (`z-20`). Levantado antes de implementar e
**aceito pelo Tiago em 19/08**; medido depois, com a página rolada e a barra
grudada: a sobreposição é de **5px × 20px**, só o canto superior direito do
botão. O rótulo e a maior parte da área de clique ficam livres. Com a página
sem rolagem não há sobreposição nenhuma — a barra fica acima do FAB.

### O card de Erratas não mudou

O turno 6 desenha o card simplificado, sem o bloco de valores do cabeçalho.
É esboço: o recorte do turno era cabeçalho e ficha. Decisão do Tiago:
manter o `ErratasCard` como está.

### Arquivos

| Arquivo | O quê |
|---|---|
| `components/resumo-resultado.tsx` | régua de 5 blocos → 2 linhas (afeta o job **e** a visão do projeto) |
| `app/(app)/jobs/[jobId]/ficha-job.tsx` | **novo** — descritivo, ficha Job × Projeto e os 3 cards laterais |
| `app/(app)/jobs/[jobId]/barra-acoes-job.tsx` | **novo** — barra fixa, textos por estado |
| `app/(app)/jobs/[jobId]/page.tsx` | `select` com os campos que faltavam, 2 queries novas, render da aba |
| `app/(app)/jobs/[jobId]/status-actions.tsx` | layout de linha para caber na barra; "Cancelar job" virou secundário |
| `app/(app)/jobs/[jobId]/enviar-faturamento-drawer.tsx` | botão na altura da barra (h-9) |
| `lib/types.ts` | `competenciaLabelLongo`; texto do `ENCERRAMENTO_INDISPONIVEL` |

As duas queries novas são os **jobs irmãos do projeto** (coberta por
`idx_jobs_projeto`) e o **nome de quem abriu** — esta não pode ser embed
porque `jobs.aberto_por` aponta para `auth.users` e o nome mora em
`profiles`. As duas entraram no `Promise.all` que já existia; os contatos de
cobrança entraram no primeiro. Nenhuma query em série foi adicionada.

### Verificação

`tsc --noEmit`, `next lint` e `next build` limpos. O build rodou numa cópia
do repo fora da pasta, porque o `next dev` estava de pé — build com o dev
server ligado corrompe o `.next` e derruba o CSS do preview.

Os embeds novos do `select` (`profiles!produtor_id`,
`categorias_dominio!categoria_id` e o aninhado `projetos → clientes` /
`projetos → categorias_dominio`) foram exercitados contra a API: voltaram
**401 de GRANT**, não 400 de relacionamento — ou seja, o PostgREST resolveu
a árvore inteira antes de esbarrar no RLS. De quebra confirma que `anon` não
tem SELECT em `jobs`.

**Conferência logada no navegador, 19/08/2026** — os cinco estados do job,
sem nenhum erro de console em nenhum deles:

| Job | Estado | O que confirmou |
|---|---|---|
| JOB-0015 | `aberto`, já enviado, 2 contatos, descritivo preenchido | ficha completa; barra com o registro do envio e "Enviar job para encerramento" |
| JOB-0013 | `aberto`, sem envio, sem contato, sem descritivo | "Sem descritivo do job.", "Nenhum contato de cobrança informado na abertura."; barra com "Enviar job para faturamento" e **sem** Cancelar |
| JOB-0014 | `aguardando_abertura`, sem categoria nem competência | travessões nos três campos da abertura, "— sem realizado" no resumo; barra com **Cancelar job** e o link para a Central |
| JOB-0011 | `rejeitado_financeiro` | banner de rejeição e "Reenviar pra aprovação" preservados; barra com Cancelar |
| JOB-0009 | `encerrado` | sem botão Editar; barra sem botão nenhum, só o texto e o registro do faturamento |

A regra nova está de pé: **Cancelar job aparece em JOB-0014 e JOB-0011 e não
aparece em JOB-0013 nem em JOB-0015**, os dois abertos.

Também conferidos: os quatro links da ficha (projeto no cabeçalho da coluna,
job irmão com o `?from=` preservado, e os dois do card de Origem, sendo o de
"Orçamento aprovado" apontando para a versão); a **visão agregada do
projeto** com o resumo novo de duas linhas (`PEVETE-0001/26`); a barra
presente nas abas Planilha Interna e PPs; e `scrollWidth == clientWidth` em
todas — **zero rolagem horizontal**, inclusive na Planilha Interna, onde a
tabela mede 1334px.


---

## ⚠️ 21/08/2026 — o BV entrou na conta, e o realizado saiu do teclado

Handoff de design: `Job - A com Repasse - BV e PP.dc.html`, telas **4a** e
**3b**. Regra completa em `docs/decisions/022-bv-liquido-e-realizado-por-pp.md`
— aqui fica só o que mudou nesta tela.

### A Planilha Interna não tem mais célula editável

O bloco REALIZADO era o único digitável. Ele passou a ser **derivado**:

| Tipo | Realizado |
|---|---|
| `A`, `D` | o **orçado**, desde a abertura (não geram PP) |
| `AR`, `B`, `C`, `F`, `FI` | **soma das PPs** não canceladas |

Saíram junto: a navegação por Tab do bloco, os overrides otimistas e a
Server Action `upsertItemRealizado` — **removida**, não escondida, porque
Server Action é endpoint e um realizado digitado por fora romperia a
igualdade com as PPs em silêncio. O rodapé de ajuda ("clique em qualquer
célula...") virou a explicação de onde o número vem.

`jobs_itens_realizado` continua existindo como **âncora** da PP
(`item_realizado_id`), agora criada no envio para abertura, zerada, e
mantida pelo trigger `trg_pp_recalcula_realizado`.

### O saldo da PP vem do orçado

Não dá mais para o realizado ser o teto: ele é a própria soma das PPs. O
painel "Destrinchar realizado" trocou a primeira ficha de "Realizado do
item" para **"Orçado do item"**, e o formulário de PP passou a medir a
fatia sobre a quantidade orçada. Ver a nota de 21/08 na decisão 014.

Efeito na calha: a metade **PP** da linha `AR` **nasce visível**. Antes
ela só aparecia com realizado lançado — o que nunca mais aconteceria.

### A chave Bruto ⇄ Líquido

Uma por página, no topo da seção, ao lado de "Alterar orçado". Em Líquido
o Total de PLANEJADO e REALIZADO mostra o custo **sem o BV**, com a
dedução em sub-linha (na célula e no subtotal do grupo, ali somando os
BVs de todos os itens). O ORÇADO é idêntico nos dois modos.

`JobRealizadoSection` virou **client component** por causa dela: a chave
vale para os grupos e para o card de Totais juntos, e o estado precisa
morar no ancestral comum. A mesma seção serve `/jobs/[jobId]` e
`/financeiro/jobs/[jobId]` — mexer nela muda as duas, que é o que se quer.

### O painel Resultado ganhou "+ BVs"

`Valor do Job − Impostos − Custo bruto + BVs`. É a mesma conta que
`− Custo líquido`, escrita do outro lado do sinal — então **o Resultado dá
o mesmo número nas duas vistas**. A chave não mexe nele.

### Visão agregada do projeto

`/jobs/projeto/[projetoId]` e `/financeiro/projetos/[projetoId]` passaram
a montar os totais por `blocosDoItem`, a mesma função da planilha do job.
Sem isso a visão agregada teria zerado o realizado de **todo item `A`**,
que na tabela fica em zero de propósito. As duas telas dividem o
componente `PlanilhasDoProjeto`.

### O REALIZADO fica zerado na pré-abertura

Achado na conferência: a regra é "realizado = orçado **desde a abertura**",
e o `A` estava mostrando o orçado já na fila do financeiro. Corrigido com
o flag `jobAberto` em `realizadoBrutoDoItem` / `blocosDoItem`: em
`aguardando_abertura` e `rejeitado_financeiro` o bloco inteiro zera —
total E quebra (R$ Unit. / QT / D/M).

Job **encerrado** continua mostrando o realizado: ele é histórico. Por
isso o flag é "já foi aberto", e não `jobAceitaAcoesPlanilha`.

### Verificação

`tsc --noEmit`, `next lint` e `npm run build` limpos. Os três gatilhos
novos exercitados no banco com dado real, dentro de uma transação
abortada (nada gravado):

| Gatilho | Resultado |
|---|---|
| `planejado_espelha_orcado` | tentativa de gravar planejado 1×1×1 num item `A` virou R$ 77.000,00, igual ao orçado |
| `trg_pp_recalcula_realizado` | âncora zerada + PP de R$ 100,00 (qtd 2) → realizado 100,00 / qtd 2,000 |
| `pp_valida_saldo_do_item` | PP acima do teto recusada: "passaria do orçado. Orçado: 4500,00, já em PPs: 100,00" |

**Conferência logada no navegador, 21/08/2026** — JOB-0010 (aberto, com
"Sinalização" tipo `A` + BV de R$ 15,00 a 19,54%, e itens `B` com PP):

| O que | Confirmado |
|---|---|
| Realizado de `A` | R$ 3.000,00 = o orçado |
| Realizado de `B` com PP | R$ 4.000,00 = Σ PPs (era 3.000 digitado) |
| Realizado de `B` sem PP | travessão |
| Chave em Líquido | planejado da Sinalização R$ 2.987,93 com sub-linha `BV −R$ 12,07` |
| Realizado com BV `a_negociar` | R$ 3.000,00 + **"BV não emitido"** |
| Subtotal e Totais em Líquido | R$ 5.747,93 e R$ 14.747,93, com a sub-linha somando o grupo |
| Rótulos | ORÇADO segue "Total"; PLANEJADO e REALIZADO viram "Total líquido" |
| Painel Resultado | `− Custo planejado 14.760,00 + BVs 12,07 = 5.210,47`, **idêntico nas duas vistas** |
| BV confirmado (simulado no banco e revertido) | realizado virou R$ 2.987,93 com `BV −R$ 12,07`; Resultado ganhou `+ BVs (confirmados, líquidos)`; rentab. do cabeçalho 53,8% → 53,9% |
| Painel "Destrinchar realizado" | "Orçado do item" R$ 7.000,00 · em PPs R$ 4.000,00 · **saldo R$ 3.000,00** |
| Formulário de PP | "Orçado do item" e "R$ 7.000,00 por unidade do orçado" |
| Calha | `PPs · 1` e `Gerar PP` visíveis sem realizado lançado |
| Visão agregada do projeto | realizado R$ 7.000,00 (batendo com a planilha) e R$ 14.747,93 em Líquido |
| `/financeiro/jobs/[jobId]` | mesma planilha, mesma chave, realizado R$ 7.000,00 no resumo |
| Conferência da abertura (JOB-0012) | REALIZADO inteiro em travessão; chave presente; "Somente leitura" preservado |
| Rolagem horizontal | `scrollWidth == clientWidth` em todas |
| Console | zero erros em aba limpa |

O espelho de `A`/`D` foi exercitado ao vivo na versão em rascunho
TESTE-0003/26 · Teste B2: as três células do PLANEJADO não abrem, e mudar
o orçado de R$ 200,00 para R$ 250,00 arrastou o planejado junto, no banco
e na tela. Revertido para R$ 200,00.


---

## ⚠️ 21/08/2026 — a Planilha Interna passou a recolher agrupamento

Pedido do Tiago: o "Recolher todos" e o chevron por grupo, que só o
orçamento tinha, valem para **todas** as planilhas do sistema.

Na Planilha Interna (que serve `/jobs/[jobId]` e
`/financeiro/jobs/[jobId]`) e na conferência da abertura não havia nada
disso — nem botão, nem chevron. Agora têm os dois, no mesmo desenho do
orçamento.

Recolhido, o grupo mantém **subtotal e rentabilidade** à vista e esconde
as linhas de item, **a calha de BV/PP** e o rodapé de ajuda. A calha some
junto de propósito: ela é posicionada em `absolute` contra as linhas, e
sobreviver a elas deixaria as pílulas flutuando sobre o subtotal.

Na **visão agregada** os grupos já recolhiam, mas não havia o botão. Ele
entrou **dentro de cada card de job**, e não no topo da página: lá cada
bloco de job é uma planilha (grupos e subtotais próprios), e os cards
nascem fechados — um botão no topo mexeria em grupos invisíveis.

A máquina de estado virou fonte única em
`app/(app)/_planilha/recolher-grupos.tsx`, e o `GruposSection` do
orçamento passou a consumi-la em vez de manter a cópia dele. Ver a seção
"Recolher agrupamento" de `docs/09-identidade-visual-ui.md`.

**Verificação:** `tsc --noEmit`, `next lint` e `npm run build` limpos.
Conferido logado em 21/08/2026:

| Tela | Confirmado |
|---|---|
| Planilha Interna (JOB-0010) | "Recolher todos" → linhas e calha somem, SUBTOTAL e RENTABILIDADE ficam, contador vira "2 itens ocultos", botão vira "Expandir todos" |
| Chevron individual | abre só aquele grupo; com estado misto o botão do topo volta a "Recolher todos" |
| Conferência da abertura (JOB-0012) | mesmo comportamento, com "Somente leitura" preservado |
| Visão agregada | botão aparece ao abrir o card do job; "Expandir todos" abriu os dois grupos e virou "Recolher todos" |
| `/financeiro/jobs/[jobId]` | botão e chevrons presentes |
| Orçamento (sem regressão no refactor) | 7 linhas → 2, rótulo alterna, subtotal fica |

Zero erros de console em aba limpa e zero rolagem horizontal.

---

## ⚠️ 2026-08-24 — A Planilha Interna virou uma tabela só (design "Grupos Unificados")

**Origem:** projeto Claude Design `69342d83`, arquivo
`Planilha Interna - Grupos Unificados.dc.html`, tela `1b Job`. Regra
transversal em `docs/decisions/024-planilha-em-tabela-unica.md` e
`docs/09-identidade-visual-ui.md` ("Linha do agrupamento").

**O que mudou nesta tela.** Os cards de grupo acabaram: a Planilha
Interna é **um card e uma tabela**, com um `<thead>` só. Cada agrupamento
é uma linha de 40px, e a tabela fecha com **TOTAL DA PLANILHA** no
`<tfoot>`. Vale igual em `/jobs/[jobId]` e em `/financeiro/jobs/[jobId]`,
que sempre mostraram a mesma planilha.

**A sublinha "Rentabilidade" acabou.** Ela abria uma linha inteira embaixo
do subtotal, em cada grupo — duas por card, quatro numa tela de dois
agrupamentos. Agora a rentabilidade ocupa o **vão vazio** de PLANEJADO e
REALIZADO, à esquerda do total, na mesma linha do subtotal. No ORÇADO ela
não existe: ele é a base da comparação. Mesma mudança no card de Totais,
nas linhas de agrupamento e no rodapé.

**A calha deixou de contar linhas e passou a medi-las.** Com linhas de
alturas diferentes na mesma tabela (grupo 40px, item 34px, sub-linha do BV
crescendo na vista Líquido), `railTop` + altura fixa acumulava erro a cada
agrupamento. Cada `<tr>` agora se marca com `data-calha` e
`_planilha/calha.tsx` lê a posição real. O BV e a PP continuam na mesma
calha de 116px, e o `pr-[116px]` da página não mudou.

**Visão agregada do projeto:** a mesma correção. As linhas de agrupamento
de cada bloco de job ganharam a rentabilidade no vão e o fundo forte da
linha de grupo; as duas linhas de rodapé ("Total do job" + "Rentabilidade")
viraram uma. Idem no card de Totais do projeto, nas linhas por job.

**Cores:** nada mudou. ORÇADO azul, PLANEJADO verde, REALIZADO laranja,
rentabilidade em grafite (decisão 015). O handoff só repinta a tela de
orçamento, e essa parte foi recusada — ver a decisão 024.

**Arquivos:** `job-item-realizado-table.tsx` passou a receber `grupos`
(todos) e `job-grupo-card.tsx` deixou de existir — ele só dava moldura a
um agrupamento.

**Verificação:** `tsc --noEmit`, `next lint` e `npm run build` limpos.
Conferido logado em 24/08/2026: JOB-0006 (3 agrupamentos, calha de PP e BV
alinhada linha a linha — medido no DOM, zero célula transbordando),
conferência da abertura (JOB-0012) e visão agregada do projeto
`89f4c6b7` com os três jobs abertos.

---

## ⚠️ 2026-08-25 — O card de Totais perdeu a tabela de agrupamentos

Regra transversal em
`docs/decisions/026-agrupamentos-saem-do-totais-e-linha-nova-por-teclado.md`.
A mudança nasceu na tela da versão do orçamento e veio para cá porque o
motivo é o mesmo.

**O que saiu.** A tabela do topo do `JobTotaisCard` — "Agrupamento /
Grupo 1 / Grupo 2 / … / TOTAL DOS CUSTOS", com ORÇADO, PLANEJADO e
REALIZADO lado a lado. Vale em `/jobs/[jobId]` (Planilha Interna) e na
conferência da abertura, em
`/financeiro/abertura-de-job/[jobId]/planilha`, que sempre usaram o mesmo
card.

**Por quê.** Desde a decisão 024 o subtotal do agrupamento mora na
própria linha do grupo, já no eixo das colunas de cada bloco, e a
Planilha Interna tem "Recolher todos" desde 21/08/2026: recolher deixa
exatamente a lista de agrupamentos com os subtotais. A tabela do Totais
virou uma segunda cópia do mesmo número.

**O que NÃO mudou:** fechamento do orçado por tipo de custo, faturamento
previsto, Valor do Job e o `PainelResultado` inteiro — mesmos números,
mesmas contas. A visão agregada do projeto (`ProjetoTotaisCard`) e o
Totais do `/agregado` e do `/multi` (`TotaisProjetoCard`) **não foram
tocados**: as linhas deles são por job/planilha, não por agrupamento, e
não há "Recolher todos" que mostre aquilo.

⚠️ **O `JobTotaisCard` não recebe mais `visao` nem `grupos`.** A chave
Bruto ⇄ Líquido continua valendo para a planilha acima dele; o que restou
dentro do card lê o custo **bruto** e mostra o BV como linha própria
(decisão 022), então já dava o mesmo número nas duas vistas. Quem chamar
o card passando `visao` agora quebra o build — é de propósito.

**Verificação:** `tsc --noEmit`, `next lint` e `npm run build` limpos.
Conferido logado em 25/08/2026 na Planilha Interna do job `ceedcfb5` —
Totais com zero `<table>`, sem "Agrupamento", sem overlay de erro,
fechamento e `PainelResultado` (abas Planejada/Realizada) intactos — e na
conferência da abertura do JOB-0012
(`/financeiro/abertura-de-job/…/planilha`), idem.

## ⚠️ 24–27/08/2026 — o SAVE no job

**Regra:** `docs/decisions/028-save-entre-jobs.md`.
**Contexto no orçamento:** ver o handoff de Orçamentos, mesma data.

O save é crédito entre jobs: a linha marcada é faturada no job de origem,
não entra no valor dele, e vira saldo que **outro job do mesmo cliente**
consome. O saldo é do **job**, não da linha (nota de 26/08/2026 na decisão
023): qualquer job do cliente consome, uma linha pode beber de vários, e
nada fica reservado.

### O que apareceu na Planilha Interna

- Coluna **SAVE** à esquerda (15 → 16 colunas), com as pastilhas de
  origem (`JOB-0020`, `JOB-0020 +1`) e de destino (`o saldo deste job já
  foi consumido por JOB-0022`).
- Marcar save e definir consumo **depois da abertura passam pela
  ERRATA** (`save-errata-actions.ts`): os dois mudam o faturamento
  previsto e o valor do job, que é exatamente o que a errata registra.
- Linha em save não oferece **BV nem PP** na calha — os dois já eram
  recusados no banco; agora a calha nem os mostra.
- O card de Totais do job ganhou a mesma quebra em três colunas da tela
  da versão (save usado · save gerado · custos do job) — ⚠️ desde
  01/09/2026 **fechadas por padrão**, atrás do botão "Save", e a linha
  "Saldo em save" passou a se chamar **"Save gerado"**. O "Saldo em save"
  e o parágrafo que explica a divergência entre os dois totais.

### Achados do teste ponta a ponta (27/08/2026)

1. **A abertura não copiava a marca de save.** `enviarJobParaAbertura`
   montava `jobs_itens_orcado` sem `em_save`/`save_consumido`. O job
   nascia com os totais certos (calculados da versão) e a planilha
   "normal": o crédito não existia, e o planejado do tipo `A` voltava a
   espelhar o orçado pelo trigger. **Este era o pior achado do teste** —
   o save simplesmente não atravessava para o job.
2. **O consumo não mudava de ponta.** `saves_consumos` nasce apontando
   para a linha da versão; na abertura ele tem de passar a apontar para a
   cópia do job (`chk_save_consumo_uma_ponta` só admite uma ponta). Sem
   isso o dinheiro em save nunca migrava para o job consumidor no fluxo
   de caixa, e a errata do job — que apaga e recria por
   `job_item_orcado_id` — teria contado o consumo duas vezes.
   Migration acompanhante: `20260827010012`, que **congela o
   `save_consumido` da versão aprovada** para que a migração da ponta não
   zere o registro do que o cliente aprovou.
3. **O job pago 100% por save ficava preso.** Faturamento previsto zero:
   `enviarJobParaFaturamento` recusa valor zero e o encerramento só
   aparecia depois do envio. A regra do Tiago (27/08) é que ele **pula a
   etapa e se comporta como já faturado** — o portão do servidor
   (`encerrarJob`) já tinha a exceção, faltava a tela. `carregar-detalhe`
   passou a calcular `pagoSoPorSave` (faturamento zero **e** consumo de
   save) e a barra de ações mostra o encerramento, com a frase que explica
   por quê. O resumo de fechamento ganhou a linha "Pago com saldo em save
   de outro job".
4. **O envio para faturamento não dizia quanto era save.** O drawer ganhou
   a leitura "Deste total, R$ X é saldo em save: o cliente paga agora e
   gasta em outro job".
5. **Job recusado pelo financeiro continuava oferecendo crédito.**
   `vw_saves_por_job` não olhava o status. Migration `20260827010011`
   exclui `rejeitado_financeiro` e `cancelado`. `aguardando_abertura` e
   `encerrado` continuam valendo — o crédito é do cliente e sobrevive ao
   encerramento da origem.

### Depois do envio para faturamento, o save congela

Marcar save e mexer em consumo passam pelo mesmo portão da errata
(`jobJaEnviadoParaFaturamento` + `MENSAGEM_JA_ENVIADO`): *"Este job já foi
enviado para faturamento. O valor da nota está congelado… Para corrigir,
peça ao financeiro para desfazer o envio."*

**Verificação:** conferido logado, no projeto TESTE-0005/26 · Revisão
Save. JOB-0020 gerou R$ 60.000 de crédito, JOB-0021 nasceu de um orçamento
de save inteiro (valor do job R$ 0,00), JOB-0022 consumiu R$ 45.000 de
duas origens e JOB-0023 foi pago 100% por save, pulou o faturamento e
**encerrou**. `tsc`, `lint` e `build` limpos.

---

## ⚠️ 31/08/2026 — o envio para faturamento troca o CNAE pela descrição da NF

**Regra:** `docs/decisions/033-a-descricao-da-nf-vem-do-gp-e-o-cnae-do-financeiro.md`.

O formulário "Enviar job para faturamento" **perdeu o campo CNAE** e
**ganhou "Descrição a constar na nota fiscal"**, obrigatório, num
`Textarea` de 3 linhas.

O CNAE estava na mão errada: é classificação fiscal da nota, e quem emite
a nota é o financeiro. O GP não tinha como saber, e digitava qualquer
coisa porque o campo era obrigatório. Ele agora é pedido ao financeiro, no
drawer "Faturar" de Contas a Receber.

No lugar entrou o que só o GP sabe: como o cliente exige que a nota seja
descrita. O financeiro recebe esse texto pronto e o copia para a NF.

| Onde | O que mudou |
| --- | --- |
| `enviar-faturamento-drawer.tsx` | campo `cnae` → `descricao_nf` (`Textarea`, 2000 caracteres) |
| `lib/validations/envio-faturamento.ts` | `cnae` sai do schema; `descricao_nf` entra, obrigatória |
| `actions-faturamento.ts` | grava `descricao_nf`; o audit registra `tem_descricao_nf` |
| `carregar-detalhe.ts` | o `select` do envio troca `cnae` por `descricao_nf` |
| Banco | `jobs_envio_faturamento.descricao_nf` nasce; `cnae` perde `not null` e o CHECK |

O CNAE já gravado nos envios antigos **não foi apagado** — é o registro do
que a produção declarou e serve de rastro. Envios anteriores a 31/08/2026
ficam sem `descricao_nf`, e isso é estado legítimo: o financeiro vê o vazio
nomeado no botão de informações e escreve a descrição na mão.

**Verificação:** `tsc`, `lint` e `build` limpos. Conferência logada
combinada para o fim das três entregas de Contas a Receber.

---

## ⚠️ Nota de 2026-09-01 — save no módulo de Jobs

O que mudou nas telas daqui. O detalhe completo está na nota de
2026-09-01 do `HANDOFF_ORCAMENTO.md`; aqui fica só o que é de Jobs.

- **Visão agregada do projeto ganhou a coluna Save**, em leitura. O
  liga-desliga fica no menu "Exibir" da barra do topo, e não colado na
  tabela como nas planilhas internas: o card de cada job é
  `overflow-hidden` e uma alça em `right-full` seria cortada. O estado é
  um só para a tela — o card de Totais divide o `colgroup` com os blocos e
  não teria qual alça seguir.
- **A divisão do fechamento por função do save** agora existe na planilha
  interna E na agregada, com botão nas duas, **fechada por padrão**.
- **"Saldo em save" virou "Save gerado"** e a explicação das duas bases
  virou o segundo tópico da legenda, igual à tela da versão.
- **O save só é oferecido depois do envio para faturamento** (regra nova).
  Ponto que importa na operação: **o saldo não expira** — segue oferecido
  depois da nota emitida, do recebimento e do **encerramento do job**.
  Detalhe e prova na nota de 2026-09-01 da decisão 028.

---

## ⚠️ Nota de 2026-09-02 — a PP nasce gerada; a errata não toca linha com PP

Regras em `docs/decisions/039-pp-nasce-gerada-e-o-envio-ao-financeiro-e-uma-acao.md`
e `040-errata-nao-toca-linha-com-pp-e-trava-o-envio-de-pp.md`. Design:
`PPs - Gerar e Enviar ao Financeiro.dc.html` (projeto Claude Design
`69342d83`). Migrations `20260902160001` e `20260902160002`.

**Isto muda as seções 4, 20, 33 e a nota de 21/08 ("O saldo da PP vem do
orçado").**

### O que mudou para quem gera PP

- **"Gerar PP" não envia mais.** A PP nasce com status `gerada`, com
  código e PDF, e fica no job. O painel "Destrinchar realizado" ganhou
  dois blocos: **Aguardando envio** (com Enviar ao financeiro, editar,
  ver e cancelar por PP) e **Já no financeiro** (status + ver).
- **Planejado no lugar do orçado**, no painel e no formulário. "Em PPs
  emitidas" soma só o que já chegou ao financeiro e acende em vermelho
  acima do planejado. O Saldo e o "máximo aceito" saíram.
- **Sem teto por PP.** O trigger `pp_valida_saldo_do_item` foi removido.
  Passar do planejado não impede gerar; no envio, pede o responsável do
  job ou administrador, com o pop-up "Enviar PP acima do planejado?".
  Linha vermelha (planejado zero) sempre cai nele — e finalmente aparece
  na calha, que escondia a metade PP em item de valor zero.
- **Anexo opcional para gerar, obrigatório para enviar** (fora da verba
  de produção). A PP sem anexo mostra o pedido de NF em vermelho na
  própria linha, com o botão de enviar desabilitado.
- **Editar PP gerada** reabre o mesmo formulário (`GerarPPDrawer`, com
  `ppEditando`), permite mudar tudo — parcelamento e verba inclusive — e
  regera os PDFs. Server action `editarPedidoCompraGerada`.
- **Cancelar PP gerada** é o cancelamento de sempre (status `cancelada`).
- **O chip `PPs · N` da calha carrega um círculo vermelho** com as PPs
  geradas e não enviadas (`AcaoCalha.badge`, desenhado por `CalhaAcoes`
  fora da moldura para a pílula dividida não cortá-lo).
- **Aba "Pedidos de Produção":** chip "Gerada", cancelar da gerada e o
  número de PPs aguardando envio no card de resumo. Enviar e editar a
  gerada ficam no painel do item, onde o design os desenhou.
- **Fio de Comunicação de PPs:** a PP gerada fica fora; o card "PP
  emitida" é o envio (`enviada_financeiro_em` / `_por`).

### O que mudou para quem faz errata

- **Linha com PP no financeiro não entra em errata** — nem valor, QT,
  D/M, tipo, nem remover. Cadeado ao lado do nome, células de leitura,
  Remover desabilitado com o motivo. Servidor:
  `barrarLinhaComPPNoFinanceiro`. A regra de §20 (trava só na troca de
  tipo) caiu; `barrarTrocaDeTipo` ficou só com o BV.
- **Com a abertura em revisão, nenhuma PP é enviada** (nem reenviada).
  Servidor: `barrarEnvioEmRevisao`. Barra do job: "Aguardando revisão da
  abertura desde a última errata". O status do job continua `aberto`.

### Arquivos

| Arquivo | Mudança |
|---|---|
| `realizado/actions-pp.ts` | `gerada` no insert; sem saldo; `enviarPedidoCompraAoFinanceiro`, `editarPedidoCompraGerada`; PDFs por `renderizarDocumentosDaPP` (um helper para geração, edição e reenvio) |
| `realizado/painel-pps-item.tsx` | reescrito no layout do design |
| `realizado/gerar-pp-drawer.tsx` | planejado, prévia de "Em PPs emitidas", modo edição, anexo opcional |
| `realizado/calha-linha.tsx` · `_planilha/calha-acoes.tsx` | contador de pendências; sem filtro por valor |
| `realizado/job-item-realizado-table.tsx` | fiação nova; `travadasPorPP` no modo errata |
| `realizado/actions-errata.ts` | `barrarLinhaComPPNoFinanceiro` |
| `pps/editar-pp-drawer.tsx` | confirmação acima do planejado no reenvio |
| `lib/calculos/pps-item.ts` | `somaDasPPsEmitidas`, `contarPendentes`, `passaDoPlanejado`; `saldoDoItem`/`passaDoSaldo` removidos |
| `lib/types.ts` | `PPStatus` com `gerada`; `ppChegouAoFinanceiro`; `PP_STATUS_EM_ABERTO` inclui gerada |

### Verificado ao vivo (02–03/09/2026)

`tsc --noEmit`, `next lint` e `npm run build` limpos (build numa cópia
isolada, para não corromper o `.next` do dev server). No navegador,
logado, no JOB-0016 (projeto Teste Alterações), JOB-0013 e JOB-0002:

| Cenário | Resultado |
|---|---|
| Gerar PP sem anexo, R$ 12.000 > planejado 10.000 (PP-00018) | nasceu `gerada`; realizado do item seguiu 0; chip com círculo "1"; aviso âmbar no formulário |
| Painel do item | "Enviar ao financeiro" travado, pedido de NF em vermelho na linha |
| Editar a gerada para R$ 9.000 | gravou; parcela e PDF regerados; auditoria `gerada` + `editada`. **Achado:** `pedidos_compra_parcelas` não tinha DELETE — migration `20260902160003` |
| PP de verba R$ 21.000 > planejado 20.000 (PP-00019) → Enviar | pop-up "Enviar PP acima do planejado?" com os números → `em_avaliacao`, `enviada_financeiro_por` = Tiago, realizado 21.000, chip sem círculo |
| Gerar PP com NF anexada pelo formulário (PP-00020, R$ 5.000) → Enviar | anexo liberou o botão; dentro do planejado foi direto, sem pop-up |
| Cancelar gerada (painel) e em avaliação (aba de PPs) | canceladas; realizado voltou; aba com chip "Gerada" e "aguardando envio" no card |
| JOB-0013, modo errata | Item 1 (PP-00008 em avaliação): cadeado, células de leitura, tipo sem seletor, Remover desabilitado com o motivo; Item 2 editável. Descartado sem gravar |
| JOB-0002, corrigir PP-00006 rejeitada (R$ 18.000 > planejado 16.000) | "Salvar e reenviar" abriu "Reenviar PP acima do planejado?" com os números; "Voltar" — nada gravado |
| JOB-0016 com `abertura_em_revisao` ligada por SQL (revertida depois) | painel com a faixa âmbar e "Enviar" travado; `enviarPedidoCompraAoFinanceiro(id, true)` chamada direto pelo console recusou com a mensagem da revisão; JOB-0030 (em revisão de verdade) mostrou o selo novo na barra |

PPs de teste (PP-00018 a PP-00021) ficaram `cancelada`, que é o fim normal.

---

## ⚠️ Nota de 2026-09-03 — rentabilidade por item na planilha do job, e o "Exibir" que liga

Regra em [decisão 045](../decisions/045-rentabilidade-por-item-na-planilha-do-job.md);
esta nota registra o que entrou e como foi conferido. Design `Planilha
Interna do Job - Rentabilidade por Item.dc.html`, turno 1b. Vale para a
planilha do job no GP (`/jobs/[jobId]`) e no financeiro
(`/financeiro/jobs/[jobId]`) — é a mesma `JobRealizadoSection`.

### O menu "Exibir"

| Seção | Item | Comportamento |
|---|---|---|
| Colunas | Save | liga/desliga a coluna (como antes) |
| Colunas | Orçado | **liga/desliga o bloco inteiro** — só leitura enquanto a errata está ligada ("Na errata o Orçado fica sempre aberto."), e ligar a errata traz o bloco de volta |
| Colunas | Planejado | sempre exibido (dica no `title`) |
| Colunas | Realizado | sempre exibido — "é por ele que se acompanham as PPs" |
| Rentabilidade | Rentabilidade planejada | liga **Rentab. R$ · Rentab. %** como as duas últimas colunas do PLANEJADO |
| Rentabilidade | Rentabilidade realizada | idem, no REALIZADO |

As duas rentabilidades nascem **desligadas**: com elas fechadas a
planilha é bit a bit a de antes, "rentab." no vão da linha de grupo e do
total incluído. Ligada uma delas, o "rentab." daquele bloco sai do vão.

### A conta

- Por item: Orçado (base da rentabilidade, sem as linhas em save) −
  custo do bloco na vista escolhida; % sobre o orçado. Sem custo lançado
  ⇒ "–" (item sem PP não tem rentabilidade realizada).
- Grupo e total, **planejada**: a mesma de sempre.
- Grupo e total, **realizada**: só sobre os itens que já têm realizado,
  marcada com `*` (e `title`) quando deixou item com orçado de fora. A
  linha vermelha entra pelo custo; a linha em save não conta.
- Legenda no pé do card quando alguma coluna está ligada.

### A grade

`_planilha/grade-job.tsx`: 15 a 20 colunas. Larguras em `style` como
pesos renormalizados (os percentuais de sempre), piso de largura por
combinação (`larguraMinimaJob`). Com tudo ligado a tabela passa de
1500px e rola dentro do card; com o Orçado escondido e as duas
rentabilidades ligadas ela cabe. `totalDeColunasJob` e
`colunasDoRotuloJob` recebem o objeto `ColunasJobVisiveis` — nunca
literais.

⚠️ **04/09/2026:** em produção o cabeçalho "RENTAB. %" vazava para a
coluna vizinha — o `th` tinha `whitespace-nowrap`. Saiu o `nowrap`, o
padding dos dois cabeçalhos de rentabilidade caiu para `px-2` e o peso
da coluna "%" subiu de 5 para 5,5: o rótulo quebra em duas linhas
("RENTAB." / "%"), como "TOTAL LÍQUIDO" já fazia. Com os três blocos e as
duas rentabilidades a tabela pede ~1540px e **rola na horizontal** em
janela comum — caber inteira exigiria encolher fonte ou padding de
todas as células; com o Orçado escondido ela cabe.

**Fora desta entrega:** a visão agregada de jobs do projeto
(`/jobs/projeto/[id]`), por decisão do Tiago — lá o card de Totais
divide o `colgroup`. A conferência do financeiro usa a tabela com os
defaults e não mudou.

### Verificação (03/09/2026, servidor próprio na 3000, logado no Chrome)

| Tela | O que foi conferido |
|---|---|
| JOB-0016 (Teste Alterações Job 2, aberto) — padrão | planilha idêntica à anterior: três blocos, "rentab." no vão (Novo grupo 37,5% no realizado, total 64,3%) |
| idem — menu | "Colunas" Save · Orçado · Planejado · Realizado + "Rentabilidade" planejada · realizada, com as duas dicas |
| idem — as duas rentabilidades ligadas | PLANEJADO e REALIZADO com 6 colunas; "rentab." saiu do vão. Planejada: Montagem R$ 8.047 · 32,2%, Item 2 R$ 5.000 · 33,3%, Novo grupo R$ 13.047 · 32,6%, Infraestrutura R$ 10.000 · 33,3%, total R$ 23.047 · 32,9%. Realizada: Montagem (A) R$ 0,00 · 0,0%; Item 2 sem PP "–"; Novo grupo **R$ 0,00 · 0,0% \*** (só a Montagem na conta, e não os 37,5% de antes); Infraestrutura "–"; total **R$ 0,00 · 0,0% \***. Legenda no pé |
| idem — Orçado escondido com as duas ligadas | 16 colunas alinhadas, tabela cabe sem rolar; cabeçalhos "Rentab. R$ / Rentab. %" numa linha só |
| JOB-0029 (Job 2 do `0-0001/26`, aberto, sem faturamento) — Orçado escondido | 12 colunas, "rentab." no vão (Grupo 1: planejada R$ 2.000 · 20,0%; realizada R$ 0,00 · 0,0%) |
| idem — "Alterar orçado" com o Orçado escondido | o bloco voltou com os inputs da errata, "Novo item" e "Linha vermelha" no pé do grupo; no menu, Orçado marcado e só leitura. Errata descartada sem gravar |
| JOB-0016 e JOB-0015 | já enviados para faturamento: "Alterar orçado" travado, como manda a decisão 028 — por isso a errata foi conferida no JOB-0029 |
| `/financeiro/jobs/JOB-0029` | mesma seção, mesmo menu; console só com `trancy-version` (extensão do navegador) |

`tsc --noEmit`, `next lint` e `next build` limpos.

---

## ⚠️ Nota de 2026-09-03 — a célula selecionada na planilha do job, e a errata no mesmo teclado

Regra em [decisão 046](../decisions/046-navegacao-por-teclado-nas-planilhas.md);
a máquina de seleção é a mesma da planilha do orçamento
(`_planilha/selecao.tsx`) — ver a nota do mesmo dia no
`HANDOFF_ORCAMENTO.md` para o modelo completo.

### O que mudou na planilha do job

| Onde | Antes | Agora |
|---|---|---|
| fora da errata | nada reagia ao teclado | toda célula de item **seleciona** (moldura vermelha) e as setas andam; nada abre; a linha de dicas fora do card mostra só as setas |
| errata — Orçado | as três células viravam inputs de uma vez | mostram o valor do rascunho; Enter, digitar, duplo clique ou clique na célula selecionada abrem o campo; Tab/Enter/setas confirmam e andam |
| errata — Tipo | `<select>` nativo sempre aberto | a lista do Radix, como no orçamento: Enter abre, escolher grava e a seleção fica |
| errata — linha nova | input do nome sempre aberto | "Novo item" e "Linha vermelha" criam a linha **com a descrição já aberta** (`adicionar` devolve a chave); ↓ ou Enter na última linha do grupo também criam |
| célula travada (PP no financeiro) | input desligado | seleciona, não abre; Enter só desce |
| menu "Exibir" | — | ligar a errata traz o Orçado de volta; esconder um bloco tira as colunas dele da navegação |

A linha de dicas de tecla fica **fora do card** (a seção a desenha,
depois dele); o rodapé do design com endereço e valor da célula foi
retirado a pedido do Tiago no mesmo dia. A visão agregada de jobs (`/jobs/projeto/[id]`) **ainda não tem
seleção** — é o passo seguinte se o Tiago pedir; a máquina já existe.

### Verificação (03/09/2026, servidor próprio na 3000, logado no Chrome — JOB-0029)

| O quê | Resultado |
|---|---|
| leitura: clique no Total realizado, ← | moldura no D/M do Realizado; célula só de leitura, não abre |
| "Alterar orçado", clique no R$ Unit. do Item 1 (travado por PP), Enter | não abre (travada); o Enter desce e, na última linha do grupo, **abre a linha nova** com a descrição já aberta |
| Esc, Tab, tecla `5` no Tipo | a lista abre (A · AR · B…); Esc fecha sem mudar |
| "Novo item em Grupo 1", "Item da errata", Tab, Enter | nome gravado no rascunho, seleção no Tipo, Enter abre a lista; barra da errata "2 linhas novas" |
| Descartar | errata descartada, nada gravado; planilha de volta a 1 item |

`tsc --noEmit`, `next lint` e `next build` limpos.

---

## ⚠️ Nota de 2026-09-04 — o formulário de PP volta ao painel, e o fornecedor nasce ali (decisão 048)

- **Gerar PP, Salvar alterações e Cancelar** do `GerarPPDrawer` reabrem o
  painel "Destrinchar realizado" (`onOpenChange(false)` na tabela liga
  `painelOpen`). A PP nova aparece em "Aguardando envio" quando o
  refresh chega.
- **"+" ao lado do combo de fornecedor** abre `NovoFornecedorDialog`
  (`app/(app)/fornecedores/novo-fornecedor-dialog.tsx`): o
  `FornecedorForm` de sempre no modo `dialog`, com documento, e-mail e
  telefone obrigatórios (`fornecedorCompletoSchema`) além do endereço e do
  pagamento. Ao criar, `criarFornecedorRapido` devolve o registro e o
  drawer o seleciona na hora (`fornecedorNovo` mesclado à lista, como o
  projeto novo da abertura). **Sem `router.refresh()` nesse momento** —
  ele zerava o formulário da PP; o refresh fica para o fechamento.
- **Seleção em dois tempos** (`fornecedorPendenteId` → `fornecedorId`
  num efeito, só quando o id já está em `fornecedoresVisiveis`): o
  `Select` do Radix espelha o valor num `<select>` nativo e, se valor e
  `<option>` chegam na mesma renderização, ele devolve `""` pelo
  `onValueChange` e a escolha some. Custou uma tarde de depuração.
- **Bug antigo corrigido de passagem:** `tipo_conta` e `pix_tipo` eram
  `z.enum` sem `nullIfEmpty`; o `<select>` vazio mandava `""` e o
  cadastro sem banco/PIX falhava com "Invalid enum value" (na página
  também).
- **Verificado ao vivo em 04/09/2026** (JOB-0016, item 1, projeto "Teste
  Alterações"): criar no dialog → selecionado → Gerar PP → painel reabre
  com a PP em "Aguardando envio"; documento repetido (ativo) → aviso e
  "Selecionar este fornecedor" funciona; Cancelar → painel. Os
  fornecedores de teste ficaram inativos e a PP de teste, cancelada.
- **CPF/CNPJ repetido:** `buscarFornecedorPorDocumento` no blur do campo →
  aviso âmbar com "Selecionar este fornecedor" (só se ativo); o servidor
  confere de novo e devolve `duplicado`; o índice único é a rede final.
- `criarFornecedor` (página) passou a usar o mesmo `inserirFornecedor`;
  comportamento da página não mudou, exceto que o documento repetido agora
  é detectado antes do insert, com a mesma mensagem.

---

## ⚠️ 04/09/2026 — o portal do cliente nasce de dentro do envio para faturamento

**Regra:** `docs/decisions/050-portal-do-cliente-nasce-de-dentro-do-envio-para-faturamento.md`.

O campo "Portal de fornecedor do cliente" do drawer "Enviar job para
faturamento" **cadastra o portal ali mesmo**. Sem portal, o aviso "Este
cliente não tem portal cadastrado" ganhou o botão **Cadastrar portal**; com
portal, há um **"+"** ao lado do combo (o mesmo desenho do fornecedor na
PP, decisão 048). Os dois abrem um bloco com Nome e Link dentro do próprio
drawer; **Salvar e selecionar** grava e deixa o portal escolhido, sem sair
do formulário e sem perder o que já foi digitado.

| Onde | O que mudou |
| --- | --- |
| `enviar-faturamento-drawer.tsx` | bloco inline (`cadastrandoPortal`), lista mesclada `portaisVisiveis`, seleção em dois tempos (`portalPendenteId`); **Enviar desabilitado enquanto o bloco está aberto** |
| `actions-faturamento.ts` | `cadastrarPortalDoClienteDoJob(jobId, { nome, url })` — o cliente é relido do job no servidor; devolve o portal; revalida só `/clientes/[id]` |
| `lib/permissoes.ts` | `cadastros.clientes.portal_inline` = Admin + GP (espelho de `jobs.enviar_faturamento`); teste de contrato em `lib/permissoes.test.ts` |
| Banco | nada — tabela, unique e policies de 13/08 já bastavam |

- **Nome repetido** (`uniq_cliente_portal_nome`): mensagem em português
  apontando que o portal pode estar inativo e o caminho é reativar em
  Cadastros › Clientes. O drawer só lista ativos.
- **Sem `router.refresh()` e sem revalidar `/jobs/[id]`** no cadastro —
  o refresh no meio do preenchimento zerava o formulário (048).
- **Verificado ao vivo em 04/09/2026** (JOB-0018, cliente "Teste"):
  link sem `https://` → erro do servidor no campo; link certo → portal
  gravado, selecionado no combo, URL clicável abaixo, "+" aparece; nome
  repetido → mensagem de duplicado; Cancelar fecha o bloco e mantém a
  seleção; a página do cliente lista o portal novo. O job **não foi
  enviado**; o portal de teste ficou inativo.
- **Ponta solta:** as actions do card de portais na página do cliente
  (`clientes/[id]/portais-actions.ts`) não têm gate de papel — ver §3 da
  decisão 050.

  > ⚠️ **09/09/2026 — fechada.** O card de portais saiu da tela e o
  > arquivo foi apagado. Os portais passaram a entrar por `criarCliente` /
  > `atualizarCliente`, que já checam `cadastros.clientes.editar`. Ver
  > [`docs/decisions/066-o-cliente-nasce-com-marcas-e-portais.md`](docs/decisions/066-o-cliente-nasce-com-marcas-e-portais.md).

## ⚠️ Nota de 2026-09-04 — o item diz quando parou de gerar PP (decisão 052)

- **Pergunta obrigatória no formulário da PP:** *"Esta é a última PP deste
  item?"*, último campo antes dos botões. Sem resposta, "Gerar PP" não
  passa (`ultimaPPDoItem` em `finalizarPedidoCompra` e
  `editarPedidoCompraGerada`). A correção da PP **rejeitada** não pergunta.

  ⚠️ **17/09/2026:** ela saiu do bloco fixo acima dos botões e passou a
  **rolar com o formulário**, depois dos anexos — a regra é a mesma, e só
  a posição mudou. Como agora pode estar fora de vista, quem tenta gerar
  sem responder é levado até ela (`refUltimaPP` + `scrollIntoView`
  instantâneo — `smooth` não roda em aba fora do primeiro plano), e a
  mensagem de erro aparece **junto da pergunta**, não só no topo do
  formulário.
- **Botão no painel do item:** "Marcar: todas as PPs geradas", no rodapé,
  sem abrir formulário. Serve para o item antigo, para a resposta dada
  errado e para o custo que **nunca** vai gerar PP.
- **Reabrir não é botão.** "Nova PP" num item marcado abre um aviso; ao
  confirmar, o item é reaberto (`reabrirItemParaNovaPP`), a reabertura vai
  para o chat da Comunicação e só então o formulário abre.
- **Calha:** ✓ verde no chip quando o item está marcado, convivendo com o
  círculo vermelho das PPs geradas e não enviadas.
- **Encerramento travado** enquanto houver item de custo sem resposta. Só
  as linhas que geram PP (AR, B, C, F, FI) e fora do save; o diálogo de
  fechamento lista os itens que faltam pelo nome. **Job em andamento vai
  sentir:** nenhum item nasce marcado, então todo job aberto hoje precisa
  passar item a item antes de encerrar.
- **Quem pode marcar e reabrir:** qualquer pessoa com acesso ao job — não
  é a mesma regra de gerar PP, que exige responsável ou administrador.
- **Verificado ao vivo em 04/09/2026** (JOB-0016, "Teste Alterações Job 2"):
  marcar item sem PP, ✓ na calha, aviso de nova PP, reabertura com recado
  no chat, pergunta obrigatória barrando o envio, PP gerada com "Sim, é a
  última" e a trava do encerramento listando o item que faltou. A previsão
  de custo do job saiu de R$ 30.000 → R$ 10.000 (item marcado sem PP) →
  R$ 15.000 (com a PP gerada de R$ 5.000 segurando previsão). Ficou uma PP
  de teste gerada (PP-00025, R$ 5.000, fornecedor Antonio) no item 1.

## ⚠️ Nota de 2026-09-05 — "Concluir PPs" resolve a planilha inteira (decisão 052)

- **Botão na barra da planilha**, ao lado de "Alterar orçado"
  (`concluir-pps-button.tsx`). Marca de uma vez todos os itens que geram
  PP e ainda não responderam. O aviso conta quantos são e, em "Ver
  quais", lista cada um com a situação (*"2 PPs · R$ 10.000,00"* ou
  *"nenhuma PP"*). Sem ninguém em aberto ele vira o selo apagado "PPs
  concluídas".
- **A lista é refeita no servidor** (`concluirPPsDoJob`) antes de gravar:
  um UPDATE só e um evento de auditoria só
  (`item_realizado.pps_concluidas_em_lote`, com os nomes no metadata).
  Marcar não escreve no chat — só a reabertura escreve.
- **O recorte de quais linhas precisam responder virou função pura**,
  `itemPrecisaDeConclusao` em `lib/calculos/pps-item.ts`, lida pelos três
  lugares: a barra (client), a trava do encerramento (server action) e a
  página do job (memória).
  ⚠️ Ela mora em `pps-item.ts`, e não em `conclusao-item.ts`, porque este
  puxa `logAuditEvent` → `lib/supabase/server.ts`: importar de um client
  component quebra o build com *"You're importing a component that needs
  next/headers"*. `tsc` e `eslint` passam limpos — só o dev server e o
  `next build` pegam.
- **Teste ponta a ponta em 05/09/2026** (JOB-0018 "Teste Reunião", curva
  de R$ 14.000: GP 8.000, Palco 3.000, Iluminação 3.000, mais Produtor
  tipo A fora da conta). Cada passo conferido no fluxo de caixa:

  | Passo | Previsão | Títulos |
  |---|---|---|
  | Início (PP-00012 em avaliação, PP-00022 gerada) | 14.000 | 0 |
  | PP-00026 (2.500) gerada no Palco com "Sim, é a última" | 13.500 | 0 |
  | PP-00026 enviada ao financeiro | 13.500 | 0 |
  | PP-00026 **aprovada** | 11.000 | 2.500 |
  | PP-00012 (10.000) **aprovada** — GP em aberto, passa do planejado | 3.000 | 12.500 |
  | "Concluir PPs" marca GP e Iluminação | **4.000** | 12.500 |

  Os R$ 4.000 do fim são a PP-00022, gerada e ainda não aprovada,
  segurando previsão no item marcado — exatamente a regra. Ficaram no job
  de teste: duas PPs aprovadas e os três itens marcados.

---

## ⚠️ Nota de 2026-09-07 — "Realizar errata", e a errata abre o planejado (decisão 054)

**Commit:** ver `git log` desta data.
**Migration:** `20260907210001_errata_registra_planejado.sql` (aditiva:
oito colunas nulas em `jobs_erratas_itens`).
**Regra:** `docs/decisions/054-errata-abre-o-planejado-junto-com-o-orcado.md`.

Pedido do Tiago em 07/09/2026, em três partes:

1. **O botão da Planilha Interna passou de "Alterar orçado" para
   "Realizar errata"** ("Realizando errata" quando ligado). O arquivo e o
   componente continuam `alterar-orcado-button.tsx` / `AlterarOrcadoButton`
   — renomear arrastaria seção, handoff e histórico por uma troca de
   rótulo. O estado vazio do card de Erratas foi junto.
2. **A linha nova (não vermelha) da errata tem o planejado editável**
   — R$ Unit., QT e D/M do bloco PLANEJADO abrem como os do Orçado, na
   cor do bloco (`ERRATA.celulaEditavelPlanejado` / `inputPlanejado`).
   Ela nasce com QT e D/M em 1 nos dois blocos.
3. **A linha existente cujo orçado foi corrigido também abre o
   planejado** — e **só ela**. Com o orçado igual ao salvo, as três
   células ficam de leitura com o motivo no `title` ("O planejado só
   abre depois de corrigir o orçado desta linha."). Orçado devolvido ao
   valor original ⇒ o planejado digitado volta ao salvo na hora.

### Onde a regra mora

| Lugar | O quê |
|---|---|
| `realizado/errata-rascunho.ts` | `EdicaoLinha` ganhou `planUnitario/planQuantidade/planDiasMeses`; `CampoErrata` ganhou os três nomes. `planejadoLiberado(chave)` e `motivoPlanejadoTravado(chave)` são a regra num lugar só; `itens` (a planilha como ficaria) já a aplica: liberado → digitado; `A`/`D` → espelho do orçado; senão → salvo. `editarCampo` num campo do orçado que volta ao salvo reseta o planejado. `MudancaErrata` carrega `planejadoDe/Para`; o payload leva `valor_unitario_planejado`, `quantidade_planejada`, `dias_meses_planejado` em `alteracoes` e `novas`. |
| `realizado/job-item-realizado-table.tsx` | `CelulaOrcadoErrata` atende os dois blocos (campos `plan*`); as três `CelulaLeitura` do Planejado saíram. `editorDe` abre as colunas do planejado só com `planejadoLiberado`. Fora da errata a célula continua com a forma de sempre (zero = travessão). |
| `realizado/actions-errata.ts` | Os três campos do planejado são **opcionais** nos dois schemas. `planejadoQueFica` decide o que grava: vermelha e save → zero; `A`/`D` → espelho do orçado novo; orçado alterado e planejado informado → o informado; senão → o atual. Planejado sem mudança no orçado é **ignorado**. O UPDATE da correção e o INSERT da linha nova passaram a gravar os três; `jobs_erratas_itens` recebe os oito números. |
| `erratas-card.tsx` | Coluna **Planejado** entre "Valor orçado" e "Efeito no fat. previsto": travessão nas erratas anteriores (colunas nulas), `de → para` riscado quando mudou. |
| `errata-confirmar-dialog.tsx` | Sublinha "planejado R$ X → R$ Y" na linha em que ele mudou. |
| `_planilha/blocos.ts` | `ERRATA.celulaEditavelPlanejado` e `ERRATA.inputPlanejado`, no verde do PLANEJADO. |
| `lib/types.ts` | `JobErrataItem` com os oito campos, `number | null`. |

### O que fica como estava

- **`A` e `D` continuam espelhando o orçado** na errata (dica "Em custo A
  e D o planejado espelha o orçado."). O destravamento decidido em 04/09
  segue parado à espera da regra do REALIZADO; quando sair, a única
  função consultada é `planejadoEspelhaOrcado` — tela, rascunho e
  servidor — mais o trigger.
- Faturamento previsto e valor do job **não** mexem por planejado. A
  linha vermelha, o save e a linha com PP no financeiro seguem como na
  030 e na 040.

### Verificado em 07/09/2026 (JOB-0007 "Teste", rascunho)

| Passo | Resultado |
|---|---|
| Botão | "Realizar errata" / "Realizando errata" |
| Errata ligada, GP (B) sem mexer | as três células do planejado de leitura, `title` com o motivo; Teste (A) idem com a dica do espelho |
| GP: R$ Unit. do orçado 2.000 → 2.500 | planejado abre (fundo verde), barra "1 linha alterada" |
| GP: R$ Unit. do planejado 1.500 → 1.800 | total planejado R$ 1.800,00; total da planilha R$ 7.500,00 |
| GP: orçado de volta a 2.000 | planejado volta a 1.500 e tranca; barra "nenhuma alteração ainda" |
| "Novo item em Equipe", orçado 1.000, planejado 700 | linha `nova:1` com os dois totais; barra "1 linha nova" |
| Pop-up | GP: `R$ 2.000,00 → R$ 2.500,00 +R$ 500,00` e sublinha `planejado R$ 1.500,00 → R$ 1.800,00`; Item novo: `— → R$ 1.000,00` e `planejado — → R$ 700,00`; Total do orçado 7.000 → 8.500 |
| Descartar | planilha de volta ao salvo, botão "Realizar errata" |

### Gravação verificada em 08/09/2026 — a errata rodou de verdade

A pendência de 28/08 ("`registrarErrata` nunca gravou") **fechou para o
caminho do planejado**. Uma errata real foi registrada no JOB-0007
"Teste", com as três formas de linha na mesma errata:

| Linha | Orçado | Planejado | O que provava |
|---|---|---|---|
| GP (`B`) | 2.000 → 2.500 | 1.500 → **1.800** | o planejado destrava com o orçado e grava o digitado |
| Teste (`A`) | 5.000 → 5.500 | 5.000 → **5.500** | `A` espelha sozinho, e o espelho **entra no histórico** |
| Item novo com planejado (`B`, nova) | — → 1.000 | — → **700** | a linha nova nasce com o planejado da errata |

Conferido no banco depois de gravar:

- `jobs_erratas_itens`: as **oito colunas novas preenchidas** nas 3
  linhas (unitário, QT, D/M e total do planejado, antes e depois).
- `jobs_itens_orcado`: GP com `valor_unitario_planejado = 1800`, Teste
  (`A`) espelhado em `5500`, e a linha nova com `700` e
  `errata_origem_id` preenchido.
- Card de Erratas: coluna **PLANEJADO** com 7 colunas no cabeçalho e nas
  linhas, `de → para` riscado. **Errata antiga (JOB-0002) mostra "—"** —
  as colunas nulas se comportam como o previsto.
- Job devolvido ao mural, faturamento fechado, e a barra dizendo "gerar
  PP segue liberado" (a 040 e a 056 convivendo no mesmo texto).

**Bypass da action pelo console**, com payload adulterado que mexe só no
planejado e deixa o orçado como está: `registrarErrata` recusou com
*"Nenhum valor foi alterado."*, e o `valor_unitario_planejado` do GP
ficou em 1800. A regra da 054 vale no servidor, não só na tela.

⚠️ **Resíduo do teste:** o JOB-0007 ficou com essa errata gravada e **no
mural de abertura do financeiro**, com o envio para faturamento fechado
— que é o efeito correto de toda errata. Sai quando alguém salvar a
revisão da abertura.

⚠️ **Correção de 08/09/2026 — "isenção do teto" não é mais pendência
nenhuma.** A versão anterior desta nota listava, entre o que falta
testar, "a isenção do teto do orçado na linha vermelha". **Esse item
morreu em 02/09/2026**: a decisão 039 §4 tirou o teto de TODO item e a
migration `20260902160002` derrubou o trigger `pp_valida_saldo_do_item`
— conferido no banco em 08/09, o trigger não existe. Não há teto, logo
não há isenção a exercitar. A frase veio de uma anotação de 28/08 que
ficou para trás, e a nota de 02/09 na decisão 030 já a corrigia.

**O que rege a linha vermelha hoje** é o que ela sempre foi: nasce com
orçado e planejado zerados (o banco cobra em
`chk_jio_linha_vermelha_zerada`) e só recebe REALIZADO, por PP. Como o
planejado é zero, **toda PP dela passa do planejado** e cai na
confirmação do envio (`pedirConfirmacaoAcimaDoPlanejado`), que pede
responsável do job ou administrador. Isso não é exceção dela: é a regra
geral aplicada a um planejado zero.

⚠️ **Do roteiro de 28/08, segue aberto só um item:** as travas de
remoção de linha em errata (`barrarRemocao` — save marcado, save
consumido, PP em qualquer status e BV não cancelado). Continua sem teste
real, e importa porque `saves_consumos` é `on delete cascade`: uma falha
ali devolve crédito de save ao job de origem em silêncio.
`docs/design-briefs/2026-08-28-errata-teste-ponta-a-ponta.md`.


---

## ⚠️ Nota de 2026-09-08 — a PP nasce na pré-abertura (decisão 056)

**Commit:** ver `git log` desta data.
**Migration:** nenhuma — a regra é de status, não de estrutura.
**Regra:** `docs/decisions/056-pp-nasce-na-pre-abertura-e-o-envio-espera.md`.

Pedido do Tiago em 08/09/2026: **PP pode ser gerada com o job aguardando
abertura ou aguardando revisão da abertura; só o envio ao financeiro é
que não pode.** A metade "revisão da abertura" já valia desde a decisão
040 — o que entrou agora é a pré-abertura.

### Por que a linha da 013 se moveu

A 013 pôs a PP inteira do lado de lá da linha "registrar × gerar
documento", e naquele momento isso era uma frase só: emitir era gerar. A
**039** partiu a PP em duas em 02/09 (nasce `gerada`; enviar é outra
ação), e a frase da 013 passou a barrar coisa demais. A linha nova é a
da 039.

### Os dois gates

| Função (`lib/types.ts`) | Status | Quem lê |
|---|---|---|
| `jobAceitaAcoesPlanilha` | `aberto`, `em_producao` | errata, BV — **não mudaram** |
| `jobAceitaGerarPP` | os dois **+** `aguardando_abertura`, `rejeitado_financeiro` | `checarGatesRealizado` (gerar/editar), `cancelarPedidoCompra`, `actions-conclusao.ts` |
| `jobAceitaEnvioDePP` | `aberto`, `em_producao` | `barrarEnvioDePP` |

`barrarEnvioEmRevisao` virou **`barrarEnvioDePP`** e é a porta única do
envio: primeiro "o job ainda não foi aberto" (056), depois "a abertura
está em revisão" (040). Chamam-na `enviarPedidoCompraAoFinanceiro` e
`reenviarPedidoCompra`.

### Nada precisou mudar para o número não vazar

Os quatro somadores de PP já ignoram a `gerada`:
`recalcular_realizado_do_item` (`status not in ('cancelada','gerada')`),
Contas a Pagar (`.neq("status","gerada")`), o consumo das previsões da
abertura e a home do financeiro (`em_avaliacao`). E o job de
pré-abertura não está nas views de fluxo de caixa.

**Consequência visível:** na pré-abertura o REALIZADO da planilha fica em
travessão mesmo com PP gerada. É a regra de sempre — realizado conta PP
enviada.

### Onde a tela mudou

| Arquivo | O quê |
|---|---|
| `carregar-detalhe.ts` | `podeGerarPP` e `podeEnviarPP`, ao lado de `podeAcoesPlanilha` |
| `realizado/job-realizado-section.tsx` | prop `podeGerarPP`; a faixa de pré-abertura diz que PP já pode ser gerada; `temCalha` e o botão "Concluir PPs" passam a segui-la |
| `realizado/job-item-realizado-table.tsx` | prop `podeGerarPP` na pílula de PP da calha, na visibilidade da calha, no rodapé e em `onNovaPP`/`onEditar`. **A pílula de BV continua em `podeAcoes`** — na pré-abertura a calha mostra PP e não mostra BV |
| `realizado/painel-pps-item.tsx` | `aberturaEmRevisao: boolean` → **`envioBloqueadoPor: string | null`**: o painel mostra a frase, não decide qual porta fechou |
| `pps/job-pps-section.tsx` | `editable` (cancelar) segue `podeGerarPP`; o "Editar" da PP **rejeitada** ganhou `podeEnviar`, porque corrigir e reenviar é envio |
| `barra-acoes-job.tsx` | os dois textos de pré-abertura dizem que gerar PP está liberado |

### Verificado em 08/09/2026

JOB-0012 "Paraquedas teste" (`aguardando_abertura`) e **JOB-0017 "Teste
B3"** (`rejeitado_financeiro`, projeto "Teste Alterações"):

| Passo | Resultado |
|---|---|
| Faixa e barra do job | dizem que PP pode ser gerada e que o envio espera a abertura |
| Calha, item tipo `A` | sem "Abrir BV" — BV segue fechado na pré-abertura |
| Calha, item tipo `B` | **"Gerar PP"** presente; o painel abre com "Nova PP para este item" |
| PP gerada no Item c (R$ 2.000, sem anexo) | **PP-00027**, status `gerada` — o drawer já dizia "anexos: opcional para gerar · obrigatório para enviar" |
| Painel do item | faixa âmbar "O financeiro ainda não abriu este job. O envio de PPs volta com a abertura — gerar, editar e cancelar continuam liberados", e "Enviar ao financeiro" desabilitado |
| Coluna REALIZADO | travessão nos 7 itens, com a PP no Item c; "Em PPs emitidas R$ 0,00" |
| Aba de PPs | PP-00027 listada, chip `GERADA`, "Cancelar" disponível |
| **Bypass da action pelo console** | `enviarPedidoCompraAoFinanceiro` recusou: *"O financeiro devolveu este job e ele ainda não foi aberto. A PP fica gerada, no job — o envio ao financeiro volta com a abertura."* |
| Cancelar PP-00027 | cancelada; o job ficou sem PP viva |

⚠️ **Não exercitado:** o **reenvio** de PP rejeitada num job de
pré-abertura — não existe PP rejeitada nesse estado para testar (ela
precisaria ter sido enviada antes). O caminho é o mesmo
`barrarEnvioDePP`, chamado logo depois do gate de gerar.

⚠️ **Resíduo do teste:** PP-00027 ficou **cancelada** no JOB-0017 — o
cancelamento é soft delete, então a linha permanece no histórico do job
de teste.

## ⚠️ Nota de 2026-09-08 — a rejeição volta ao orçamento; "Cancelar job" saiu da pré-abertura (decisão 057)

**Commit:** ver `git log` desta data.
**Migrations:** `20260908100001` (orçamento sem job vivo volta a `aprovado` — pegou só TESTE-0005/26-01) e `20260908100002` (`jobs_contatos` aceita DELETE).
**Regra:** `docs/decisions/057-rejeicao-e-cancelamento-do-envio-a-abertura.md`.

Pedido do Tiago em 08/09/2026, sobre o print do JOB-0014 devolvido: o
job devolvido não se reenvia da própria página — **a abertura se revisa
e se reenvia no orçamento**, onde o formulário mora. E o envio pode ser
**cancelado** enquanto o financeiro não abriu, também pelo orçamento.

### O que mudou na página do job

| Arquivo | O quê |
|---|---|
| `page.tsx` | o cartão do motivo trocou "Reenviar pra aprovação" por **"Revisar abertura"**, link para `/orcamentos/[p]/[o]?v=[versão]&abertura=revisar`; explica que o formulário abre preenchido. Deixou de exigir `motivo_rejeicao` preenchido para aparecer ("— sem motivo informado") |
| `reenviar-aprovacao-button.tsx` | **removido**, junto com a action `reenviarJobParaAprovacao` de `jobs/actions.ts` (só trocava o status, sem ninguém rever nada) |
| `barra-acoes-job.tsx` | perdeu a prop `transicoes` e ganhou `orcamentoHref`. **Sem "Cancelar job" em nenhum status**: na pré-abertura o que se cancela é o envio, pelo orçamento; depois da abertura é ação do financeiro (020). Os dois textos de pré-abertura apontam para o orçamento |

`JOB_STATUS_TRANSICOES` e `atualizarStatusJob` seguem intactos (020) —
nenhuma superfície do módulo os chama para cancelar. ⚠️ Os dois saíram em
28/09/2026 — ver a nota ⚠️ de 2026-09-28 (4).

### Verificado em 08/09/2026 (servidor próprio, logado no Chrome)

Duas rodadas: a primeira cobriu o caminho feliz; a segunda, pedida pelo
Tiago, fechou os caminhos que tinham ficado de fora — e achou um erro.

**Rodada 1 — reenvio e cancelamento**

| Job | Passo | Resultado |
|---|---|---|
| JOB-0014 (`rejeitado_financeiro`, projeto "Teste A") | página do job | cartão com o motivo e "Revisar abertura"; barra "Job devolvido pelo financeiro. Revise a abertura pelo orçamento…", sem botão |
| JOB-0014 | "Revisar abertura" | abriu o orçamento com o formulário preenchido (JOB-0014, 17→31/08, recebimento 20/08); `abertura=revisar` saiu da URL |
| JOB-0014 | reenvio, 1ª tentativa | **falhou** em "permission denied for table jobs_contatos": a tabela nasceu sem DELETE. Migration `20260908100002` + a action passou a trocar os contatos ANTES de mexer no status |
| JOB-0017 "Teste B3" (`rejeitado_financeiro`, "Teste Alterações") | reenvio, 2ª tentativa | pop-up "Tem certeza que quer reenviar…", "no mesmo código", botão "Sim, reenviar job"; gravou: `aguardando_abertura`, motivo nulo, descritivo novo, contato substituído, auditoria `job.reenviado_para_aprovacao` |
| JOB-0017 | página do job depois | barra "Aguardando abertura… Para cancelar o envio, use o orçamento", sem botão |
| JOB-0014 (`aguardando_abertura`) | "Cancelar envio à abertura" no orçamento | job `cancelado`, NOV-0002/26-02 de volta a **`aprovado`**, barra com "Enviar Job para Abertura"; auditoria com `status_anterior` e `qtd_saves_devolvidos: 0` |

**Rodada 2 — os caminhos que faltavam**

| Cenário | Como | Resultado |
|---|---|---|
| Gate "o financeiro já abriu" | bypass da action pelo console, com o id do **JOB-0001** (`aberto`) | recusou: *"O financeiro já abriu este job. O cancelamento depois da abertura é ação do financeiro."* |
| Bloqueio por PP gerada | PP-00028 (R$ 1.000, fornecedor PRIME) gerada no Item c do **JOB-0017**, depois "Cancelar envio" no orçamento | barrou: *"Antes de cancelar o envio, cancele a PP gerada na aba de Pedidos de Produção do job."* Job seguiu `aguardando_abertura` e o orçamento `job_criado`. PP cancelada em seguida |
| Devolução de **BV** à versão | **JOB-0011** (`rejeitado_financeiro`, BV de R$ 1.500) teve o envio cancelado | BV manteve `item_versao_id` e soltou `job_item_orcado_id`; job `cancelado`, TESTE-0001/26-03 → `aprovado` |
| Devolução de **save** à versão | TESTE-0006/26-04 (save de R$ 10.000 na versão) aprovado → enviado (**JOB-0032**) → envio cancelado | no envio o save foi para a cópia do job; no cancelamento voltou **para a mesma linha da versão**, valor intacto; auditoria `qtd_saves_devolvidos: 1`. A aprovação foi desfeita depois |
| Rejeição → banner do orçamento | JOB-0017 reprovado pela fila do financeiro | saiu da fila; o orçamento passou a mostrar "Abertura devolvida pelo financeiro · JOB-0017" com o motivo, e a barra com os dois botões |

### ⚠️ O erro que a rodada 2 achou: o realizado não entra no bloqueio

O bloqueio nasceu somando **PP e realizado**, como a pergunta 4 foi
respondida. Está errado: **o realizado não é digitado desde 21/08/2026**
(`jobs/[jobId]/actions-realizado.ts` guarda o aviso no lugar da action
removida). Ele é derivado das PPs pelo trigger
`recalcular_realizado_do_item`, que soma as **não canceladas** — e em job
de pré-abertura a PP só pode estar `gerada`, que o trigger ignora. Logo o
realizado ali é sempre zero.

Pior que redundante, a mensagem era impossível de cumprir: mandava
"zerar o realizado lançado no item" numa célula que nenhuma tela edita.

O bloqueio ficou só na PP. O texto do diálogo de confirmação também: "Se
houver PP gerada no job, cancele-a antes."

⚠️ **Resíduos do teste:** JOB-0014 (NOV-0002/26-02) e JOB-0011
(TESTE-0001/26-03) ficaram **cancelados**, com os dois orçamentos de volta
em `aprovado` e prontos para novo envio; JOB-0032 nasceu e foi cancelado
no mesmo teste, e TESTE-0006/26-04 voltou a `em_revisao` (era `rascunho`
antes — a desaprovação não devolve a `rascunho`); PP-00027 e PP-00028
ficam canceladas no JOB-0017, que está de novo `rejeitado_financeiro`.

⚠️ **Chrome MCP:** clicar em textarea por `ref` e digitar em seguida
mandou o texto para o campo "Nome do Job" (o clique não moveu o foco).
`form_input` por `ref` funciona; digitar, não.

---

## Chat de PPs: a área da mensagem passou a vir da tela (2026-09-08)

Decisão 058. O detalhe completo está em `HANDOFF_FINANCEIRO.md`; aqui fica
o que muda para quem mexe no módulo Jobs.

⚠️ **`areaDoPapel()` não existe mais.** Toda mensagem escrita de dentro de
`/jobs` grava `area = 'producao'`, via a constante `AREA_PRODUCAO`
(`lib/types.ts`) — nas duas abas (PPs e Comunicação) e na mensagem
automática de reabertura de item (`realizado/conclusao-item.ts`).

Antes a área vinha do papel, e o mapa carimbava `administrador` como
"Financeiro". Como 19 dos 20 usuários são administradores, **toda
mensagem escrita no Jobs saía rotulada como do financeiro**. As 5
anteriores a 08/09/2026 continuam assim no banco: corrigir é mudança
destrutiva e depende de decisão.

⚠️ **O papel `financeiro` continua sem escrever aqui.** Ele ganhou
`chat.enviar_financeiro`, que vale em Contas a Pagar e em
`/financeiro/jobs`. O gate das telas de `/jobs` segue sendo
`chat.enviar` (administrador, GP, produtor).

⚠️ **O miolo da thread virou componente compartilhado.** Cards de PP e
balões saíram de `pps/job-pps-chat-section.tsx` para
`components/chat/thread-pps.tsx`, que o financeiro também renderiza — o
pedido era "o mesmo layout", e essa é a forma de continuar sendo. Quem
mexer no visual do fio mexe nos dois de uma vez, o que é o ponto.

O badge do FAB do job **continua contando MENSAGENS** não lidas (aqui há
um fio só). No financeiro ele conta CHATS.

---

## ⚠️ O BV vira lista e desconta o bruto; o A · Repasse precisa fechar o orçado (2026-09-08)

Decisão [062](../decisions/062-bv-so-no-realizado-multiplo-e-com-aliquota-propria.md).
Do lado dos JOBS são quatro mudanças na Planilha Interna, mais uma trava
nova no envio de PP.

### 1. O BV desconta o REALIZADO, e pelo BRUTO

A dedução **saiu do PLANEJADO** e ficou só no REALIZADO. E o que se
subtrai passou a ser o **valor cheio** do BV, não o líquido.

Some daqui a frase de 21/08/2026 sobre o **BV congelado no envio para
abertura**: sem dedução no planejado, não há o que congelar.
`bv_liquido_planejado` continua na cópia do job como histórico e ninguém
a lê. A linha `+ BVs` do painel Resultado ficou só na **ótica realizada**
— na planejada ela sumiu, e a prop `bvPlanejado` foi removida do
`PainelResultado`.

A chave Bruto ⇄ Líquido **continua nas três telas do job** (Planilha
Interna, conferência da abertura no financeiro, visão agregada de jobs do
projeto). Ela saiu só das telas de orçamento, onde não há realizado.

### 2. Vários BVs por item, cada um andando sozinho

O painel "BV do item" virou **lista**, no desenho do painel de PPs. Cada
BV tem fornecedor, prazo, situação e **alíquota próprios**, e é
confirmado e enviado ao contas a receber **individualmente** — dá para
lançar um BV novo num item que já tem outro confirmado ou recebido.

O realizado desconta a **soma** dos que estão `confirmado` ou `recebido`.

Na calha: o chip só vira consulta quando o job não aceita ações. Antes,
um BV confirmado travava a linha inteira — com vários, isso fecharia a
porta dos outros.

### 3. A alíquota do BV é digitada, e obrigatória só no Confirmar

Era a alíquota do job, exibida em leitura. Agora é
`itens_bv.percentual_imposto`, digitada, podendo ficar vazia enquanto se
negocia. O campo em branco mostra a do job como *placeholder*, só de
referência. `confirmarBv` recusa sem ela, e o banco também
(`chk_bv_confirmado_tem_aliquota`).

### 4. `A` e `D` têm planejado digitado; o realizado deles não mudou

O planejado desses dois tipos **destravou** (ver o handoff de Orçamento).
O **realizado** continua espelhando o **orçado** — eles não geram PP e
não há de onde montá-lo.

### 5. Trava nova: em `A · Repasse` as PPs precisam cobrir o orçado

Enquanto a soma das PPs **não canceladas** do item (a `gerada` inclusive)
for menor que o `total_orcado` da cópia do job:

- **nenhuma PP do item sai para o financeiro**;
- **o item não pode ser marcado como "todas as PPs já foram geradas"**.

Na prática: **gere todas as PPs do item `AR` antes de enviar a primeira.**

Vale **só para `AR`** — nele o principal é repasse ao fornecedor, não
margem. `B`, `C`, `F` e `FI` seguem como a
[039](../decisions/039-pp-nasce-gerada-e-o-envio-ao-financeiro-e-uma-acao.md)
deixou. Linha em save fica de fora.

A trava é sobre a FALTA (`soma < orçado`), não igualdade estrita: passar
do orçado já tem o "tem certeza?" da 039, e exigir exatidão criaria um
beco, porque não existe "des-enviar PP".

⚠️ **Resguardo junto:** item `AR` já marcado como concluído **não entra
em errata**. Soma-se à trava da
[040](../decisions/040-errata-nao-toca-linha-com-pp-e-trava-o-envio-de-pp.md),
que já barra qualquer linha com PP no financeiro.

## ⚠️ Nota de 2026-09-08 — a PP já enviada ganhou ficha e cancelamento no painel

Pedido do Tiago, olhando o painel "Destrinchar realizado" de um item com
PP em avaliação. O bloco **"Já no financeiro"** tinha só o olho do PDF: a
PP enviada não podia mais ser aberta (`editarPedidoCompraGerada` só
aceita a `gerada`) e não tinha como ser cancelada dali — o cancelamento
existia, mas só na aba "Pedidos de Produção". A
[039](../decisions/039-pp-nasce-gerada-e-o-envio-ao-financeiro-e-uma-acao.md)
já prometia "enviar, editar, **ver** e **cancelar** por PP" no painel.

Cada linha do bloco passou a ter três botões:

| | O que faz |
|---|---|
| **Ver formulário** | abre a ficha da PP em leitura, `pps/ver-pp-drawer.tsx` |
| **Ver PDF** | o de sempre (o rótulo era "Ver PP", que agora seria ambíguo) |
| **Cancelar PP** | a mesma `cancelarPedidoCompra` da aba de PPs |

**A ficha mostra o que o PDF não mostra:** empresa emissora, o trio
`R$ Unit. × QT × D/M`, especificações, parcelas com o vencimento
negociado **e a data que o financeiro programou**, anexos (cada um abre
por URL assinada), quem gerou, quem enviou, e o motivo de uma rejeição.
Ela não grava nada e não depende de permissão — quem só lê o job também
precisa do formulário. Como o de PP, fecha devolvendo para o painel.

**Cancelar segue a regra do servidor, sem regra nova:** `em_avaliacao` e
`rejeitada` ainda voltam atrás; `aprovada` já é título a pagar e `pago`
precisaria de estorno. Nesses dois o botão fica **apagado com o motivo no
`title`**, em vez de sumir — sumir parece falta de permissão. A
confirmação ganhou uma frase para a PP que já saiu do job: *"Ela já está
no financeiro: cancelar a tira da fila de avaliação e ela deixa de contar
no realizado do item."*

**De quebra:** o embed de parcelas de `carregar-detalhe.ts` passou a
trazer `data_pagamento` — é o que a ficha usa para dizer quando cada
parcela foi programada.

**Verificado no navegador** em 08/09/2026 (JOB-0015, job de teste):
ficha da PP em avaliação e da aprovada com 3 parcelas, botão apagado na
aprovada com o motivo certo, e o cancelamento de PP-00010 pelo painel —
"Em PPs emitidas" caiu de R$ 18.000,00 para R$ 12.000,00, com
`pedido_compra.cancelada` na auditoria.

## ⚠️ Nota de 2026-09-08 — a descrição da PP saiu da linha e foi para o cartão

Na aba "Pedidos de Produção" do job, a coluna "Serviço · item do job"
mostrava a descrição do serviço e a linha de grupo/emissão **empilhadas**.
Descrição é campo de 500 caracteres: a linha da tabela crescia até quatro
alturas.

Agora é **uma linha só**, com o ícone de formulário ao lado — o mesmo
cartão das listas de Orçamentos e Jobs
([051](../decisions/051-descritivo-em-cartao-nas-listas.md)). O cartão traz:

- a **descrição do serviço** inteira, com as quebras de linha originais;
- as **Especificações**, quando houver — elas não apareciam em lugar
  nenhum fora do formulário;
- rodapé com *"Emitida em … por …"* e, na PP parcelada, *"R$ X em Nx"*.

O cabeçalho do cartão é `PP-000NN · {grupo do item}`, e por isso o grupo
não se repete no rodapé.

Detalhes que valem para quem for repetir o padrão em outra tabela: o
texto de uma linha é `nowrap` e **precisa de teto de largura**
(`max-w-[520px]`), senão estica a tabela em vez de cortar; e a chave do
"um cartão por vez" é a **linha**, não a PP — PP parcelada tem uma linha
por parcela.

## ⚠️ Nota de 2026-09-09 — a aba de PPs diz de onde a PP veio, e a ficha virou o formulário travado

Duas telas revistas com o Tiago sobre um desenho apresentado antes de
codar (variante A da proposta de 09/09). O que estava errado nas duas era
a mesma coisa: **não dava para reconhecer o que se está lendo.**

### 1. A tabela da aba "Pedidos de Produção"

A coluna "Serviço · item do job" mostrava só o serviço, e a origem da PP
(a linha da planilha, o bloco) só aparecia dentro do cartão. Duas PPs de
"Sacola Personalizada" em blocos diferentes eram indistinguíveis.

| | Antes | Agora |
|---|---|---|
| Origem | escondida no cartão | coluna **"Origem no job"**: o item em negrito (até 2 linhas) e o bloco numa etiqueta |
| Serviço | uma linha `nowrap`, cortada | **até duas linhas** |
| Grade | layout automático | **`table-fixed`** com largura por coluna — a tabela parou de sair da página |
| Ícone | descrição + especificações | **especificações** (apagado quando não há) |
| Parcela | ao lado do código | **abaixo** dele |
| Fornecedor | "—" na verba de produção | *"Verba de produção · Fulano"* |
| Busca | código, serviço, fornecedor | \+ **item e bloco** |

O `table-fixed` é o ponto que não pode se perder: com layout automático,
uma descrição de 500 caracteres estica a tabela inteira e empurra o Status
para fora da tela. É a mesma regra que as planilhas já seguem
(`docs/09-identidade-visual-ui.md`).

`PedidoCompraNaLista` ganhou **`item_nome`**, preenchido em
`carregar-detalhe.ts` no mesmo laço que já resolvia `grupo_nome`.

### 2. A ficha da PP enviada

Deixou de ser uma tela própria e passou a ser **o formulário de PP,
travado** — mesma ordem, mesmos rótulos, campos em caixas de leitura.
Quem gerou a PP reconhece a tela na hora. No lugar da pergunta *"Esta é a
última PP deste item?"*, que só faz sentido na emissão, entrou a **linha
do tempo**: gerada → enviada → em avaliação → aprovação → pagamento, com o
passo de hoje aceso, os próximos apagados, e a rejeição com o motivo.

O rodapé leva **Ver PDF da PP · Cancelar PP · Fechar**. O cancelar é a
mesma action e a mesma confirmação do painel, e fica apagado com o motivo
na PP aprovada ou paga.

### Conferido no navegador (09/09/2026)

JOB-0031 (real): a tabela cabe na página sem rolagem lateral, com a origem
em cada linha e a verba de produção nomeada; a ficha da PP-00031 e da
PP-00040 (parcelada, com o bloco de parcelas) abrem com a linha do tempo.
JOB-0010: o cartão das especificações abre na PP-00007 — a única da base
com o campo preenchido — e os outros 12 ícones ficam apagados; a ficha da
PP-00011 (aprovada) mostra "Cancelar PP" desabilitado com o motivo certo.
JOB-0029 (teste): o cancelamento **pela ficha** levou a PP-00014 a
`cancelada`, com auditoria, e "Em PPs emitidas" do item caiu para R$ 0,00.

## ⚠️ Nota de 2026-09-09 — o campo de fornecedor da PP ganhou busca, ✕ e lápis

Decisão [067](../decisions/067-o-campo-de-fornecedor-busca-limpa-e-edita.md),
sobre os desenhos `PP - Campo Fornecedor` e `Fornecedores - Novo Cadastro
na PP` (projeto Claude Design `69342d83`). Vale para o formulário de PP
nova (`realizado/gerar-pp-drawer.tsx`), para o da PP rejeitada
(`pps/editar-pp-drawer.tsx`) e para o BV (`_bv/bv-dialog.tsx`).

O que mudou no campo:

- **escreve para buscar.** A lista abriu uma caixa de busca que filtra sem
  acento por **nome OU documento**, e cada opção tem duas linhas — nome em
  cima, CPF/CNPJ embaixo. Quatro consultas passaram a trazer `cpf_cnpj`
  junto do nome (a de `carregar-detalhe.ts`, a do BV do orçamento em
  `orcamentos/[projetoId]/[orcId]/page.tsx` e as duas de
  `fornecedores/actions.ts`);
- **busca sem resultado oferece cadastrar** com o nome já preenchido;
- **✕ dentro do campo zera a escolha**;
- **o botão ao lado troca de cara**: "+" com o campo vazio (cadastra),
  lápis com alguém escolhido (revisa o cadastro daquele fornecedor).

O `NovoFornecedorDialog` passou a **editar** além de criar — é o mesmo
`FornecedorForm` da página no modo `dialog`, com as réguas da decisão 065
inteiras. Salvar não mexe na escolha nem no que já foi digitado na PP.
Como ele abre de mais de uma tela, o texto do cabeçalho vem de um
`contexto` (`"pp"` | `"bv"`); tela nova acrescenta a sua chave em
`fornecedores/novo-fornecedor-dialog.tsx`.

**Pendência fechada em 10/09/2026:** o campo entrou também nas três telas
do financeiro que escolhem fornecedor — conta avulsa, recorrência e
desembolso —, que somam as 6 telas da lista original porque cada drawer é
montado de dois lugares. Contas a Receber ficou de fora com razão: o campo
de lá só EXIBE o fornecedor do BV, é `disabled`.

Nessas três o bloco inteiro virou um componente,
`app/(app)/fornecedores/campo-fornecedor.tsx` — busca, ✕, botão "+"/lápis,
o dialog e a lista mesclada com o recém-criado. **Tela nova com campo de
fornecedor deve usar esse componente**, não copiar o bloco. A PP e o BV
seguem com a versão que montaram à mão (altura e texto de apoio próprios);
unificar os dois fica para quem mexer neles de novo.

### A foto dos dados de pagamento, e o asterisco

O lápis deixaria alguém trocar a conta de um fornecedor que já tem PP
esperando pagamento. A saída (decisão 067, parte 4):

A PP **fotografa** os nove campos de pagamento do fornecedor — colunas
`fornecedor_*` + `dados_pagamento_congelados_em` em `pedidos_compra`,
migration `20260909210001`. **A foto sai junto do PDF**, nas três rotas de
`actions-pp.ts` que o montam (emitir, editar a gerada, reenviar a
rejeitada), do MESMO `select` do fornecedor: é o PDF que o financeiro
confere na hora de pagar, e foto e documento não podem divergir. Enviada,
nada mais re-monta o PDF — e é aí que a foto congela.

Tirar, ler e comparar a foto mora em `lib/data/foto-pagamento-da-pp.ts`.
**Toda rota nova que montar PDF de PP tem de tirar a foto junto**, ou o
documento e a foto passam a discordar.

As três rotas foram exercitadas uma a uma em 10/09/2026, trocando a
agência do fornecedor entre elas (0001 → 0002 → 0003): a foto acompanhou
nas três, e `dados_pagamento_congelados_em` avançou junto. O caminho
completo passou pelas travas reais — NF obrigatória para enviar, a trava
do `A · Repasse` (decisão 062) e o "tem certeza?" de PP acima do
planejado.

O **asterisco** é calculado no servidor, em `carregar-detalhe.ts`,
comparando a foto com o cadastro atual campo a campo — e só em PP
`em_avaliacao`, `aprovada` ou `pago`, porque em `gerada` e `rejeitada` o
próximo salvar re-tira a foto. Chega ao cliente como o booleano
`cadastro_do_fornecedor_mudou` de `PedidoCompraNaLista`; os dados
bancários não atravessam. Aparece na aba de PPs (tooltip) e na ficha da PP
em leitura (explicado por extenso).

Salvar dados de pagamento de um fornecedor com PP no financeiro passa por
um **"tem certeza?"**: `atualizarFornecedor` devolve
`pedeConfirmacaoPagamento` e o formulário reenvia com o flag.

**O que ficou de fora:** as telas de `app/(app)/financeiro/**` continuam
pagando pelo PDF e **não** mostram o asterisco. Aquele módulo é de outra
frente e está em obra — combinar antes de mexer. `lerFoto` já está
exportada para quando essa ponta for fechada.

## ⚠️ Nota de 2026-09-10 — `DatePicker` aceita `id`, e os rótulos órfãos acabaram

O `DatePicker` (`components/ui/date-picker.tsx`) ganhou uma prop **`id`**,
opcional, que vai no botão do gatilho. Ela existe porque `name` NÃO serve
para `<label htmlFor>`: o `name` vai no `<input type="hidden">`, que o
rótulo não deve focar — então todo `<Label htmlFor="…">` apontando para um
`DatePicker` era um rótulo órfão, que não foca nada e que o leitor de tela
não associa.

Aditiva: os 24 call sites que não passam `id` seguem exatamente como
estavam, sem `id` nenhum.

Corrigidos com ela, no `job-editor-drawer`: `data_inicio_prevista` e
`data_fim_prevista`. E, no mesmo arquivo, `regional_id` e `responsavel_id`
passaram a pôr o `id` no `SelectTrigger` do Radix — que é o elemento que
recebe foco.

**Uma varredura fecha o assunto:** `htmlFor` sem `id` correspondente em
`app/**` e `components/**` deu **zero** depois disto. Se a sua tela nova
tem `<Label htmlFor>`, confirme que o alvo existe — nem `Select` do Radix
nem `DatePicker` ganham `id` sozinhos.

---

## ⚠️ Nota de 2026-09-11 — a linha nascida de errata voltou a aceitar BV (decisão 073)

A [071](../decisions/071-o-bv-do-job-se-grava-pelo-item-da-versao.md),
escrita na madrugada do mesmo dia, fechou a linha de errata para BV
enquanto consertava a gravação — e deixou isso registrado como **pergunta
de negócio em aberto**, não como conclusão. A resposta veio no mesmo dia e
está na [073](../decisions/073-o-bv-nao-depende-da-versao-aprovada.md):

> **O BV não depende de a linha ter vindo da versão aprovada.** Qualquer
> linha da planilha do job aceita BV, **desde que o tipo de custo
> permita** — `A`, `AR` e `D`.

**O que isso muda para quem mexe na planilha do job:**

**A chave do BV agora é marcada, e tem dois espaços.** `BvDialog` recebe
`chaveDoItem: ChaveBvNoDialog`, não mais uma string:

```ts
// linha vinda da versão — endereça por lá, que é onde os BVs antigos moram
{ espaco: "versao", id: item.item_versao_id }
// linha nascida de errata — a cópia do job é o único endereço que existe
{ espaco: "job", id: item.id }
// editor de rascunho — chave local, nunca chega a Server Action
{ espaco: "rascunho", id: item.id }
```

Não volte a passar `item.id` cru. Foi essa ambiguidade que produziu o bug
da 071, e com duas chaves vivas ela passa a ter duas formas de errar.

**A calha não filtra mais por `item_versao_id`.** O que decide oferecer o
botão é `aceitaBV(item.tipo_custo)` e `em_save`. Se você precisar esconder
o BV de alguma linha, o critério é o tipo — não a origem dela.

**O banco valida pelas duas chaves.** `bv_exige_item_com_bv()` resolve o
item pela versão **ou** pela cópia, e `chk_bv_tem_item` passou a exigir
que pelo menos uma esteja preenchida. Um BV órfão não é mais possível.

⚠️ **O realizado não mudou, e não é para mudar.** BV só entra no realizado
— e, portanto, na rentabilidade — quando vira `confirmado`. Enquanto está
`a_negociar` a linha mostra "BV não emitido" e não deduz nada. Quem
quiser mexer nessa conta está mexendo na 062, não nesta.

⚠️ **A fila do faturamento tinha o mesmo defeito, e só o percurso
completo pegou.** A `vw_faturamento_pendente` fazia INNER JOIN em
`versoes_orcamento_itens`: o BV de errata era confirmado e **sumia do
contas a receber**, sem erro nenhum. Corrigido na
`20260911110002`. É o mesmo desenho que o `carregar-detalhe.ts` já havia
abandonado em 27/08 — a leitura da planilha foi consertada naquele dia e a
fila ficou para trás. **Se você soltar uma chave, varra todas as views que
leem a tabela**, não só a tela em que está mexendo.

✅ **Conferido logado no JOB-0029**, ponta a ponta: lançar na linha de
errata (grava com `item_versao_id` nulo), realizado intacto enquanto
`a_negociar`, recusa correta sem alíquota, confirmar com 19,53%, Item 2
caindo de R$ 10.000,00 para R$ 8.500,00, e "BV — Item 2 · R$ 1.500,00"
aparecendo em Contas a Receber. O BV confirmado ficou como resíduo no
projeto de teste — confirmado não se remove.

---

## ⚠️ Nota de 2026-09-11 — a PP gerada voltou a contar no realizado

Regra em
`docs/decisions/074-a-pp-gerada-conta-no-realizado-do-item.md`. Migration
`20260911210001_pp_gerada_conta_no_realizado.sql`.

**Isto revê o §4 da nota de 02/09 acima** ("Em PPs emitidas soma só o que
já chegou ao financeiro"). O resto daquela nota continua valendo inteiro:
gerar não envia, não há teto por PP, anexo é opcional para gerar e
obrigatório para enviar.

**Realizado do item = soma das PPs não canceladas.** A `gerada` conta. O
motivo é o caso que apareceu no JOB-0025: 7 PPs, R$ 15.230,94, todas
geradas — e a planilha inteira com realizado zerado, o painel dizendo
"Em PPs emitidas: R$ 0,00" logo acima da lista das PPs, e o cabeçalho
dizendo "sem realizado". Gerar PP é comprometer o item; o número não
podia dizer que nada tinha acontecido.

**O que NÃO mudou** — e é o que separa as duas leituras:

| Continua só com PP enviada ao financeiro | Onde |
|---|---|
| Consumo que congela a previsão de custo da abertura | `financeiro/abertura-de-job/consumo.ts` |
| Trava da errata (decisão 040) | `ppChegouAoFinanceiro`, `barrarLinhaComPPNoFinanceiro` |
| Lista de PPs do financeiro, contas a pagar, chat do financeiro | `.neq("status", "gerada")` nas queries de lá |

**Uma conta só.** `somaDasPPsEmitidas` saiu de
`lib/calculos/pps-item.ts`; ficou `somaDasPPsNaoCanceladas`, usada pela
tela, pelo servidor (`somaDasPPsDoItem` em `realizado/actions-pp.ts`) e
espelhada no banco por `recalcular_realizado_do_item`.
`ppChegouAoFinanceiro` continua em `lib/types.ts`, agora como recorte
**exclusivo do financeiro** — leia o comentário dela antes de
reaproveitar.

⚠️ **A armadilha, se você mexer nisto:** com a `gerada` dentro da soma,
todo `total + valorDestaPP` conta a PP duas vezes. No envio, na auditoria
da edição e na prévia do formulário em modo edição a PP em questão
precisa sair da base primeiro (`excetoPPId` no servidor,
`ppEditando.valor` no cliente). No painel, `pedirEnvio` não soma mais
nada: `emPPsDepois = emPPs`.

**O envio deixou de mexer no número.** Ele muda quem responde pelo valor,
não o valor. Por isso o pop-up virou "Este item está com X em PPs" e o
rótulo da ficha virou "Total do item em PPs".

**Conferido logado no projeto 0-0001/26** (11/09/2026): realizado e
painel no JOB-0029; prévia da edição sem dobrar; pop-up acima do
planejado com R$ 9.000,00; e no JOB-0033 uma PP de verba de R$ 8.000 num
item planejado de R$ 15.000 **enviada sem pedir confirmação** — que é o
caso que pegaria a soma dobrada no servidor. As PPs criadas para o teste
(PP-00054 no JOB-0029, PP-00055 no JOB-0033) foram canceladas pela tela
em seguida, e o realizado dos dois itens voltou sozinho ao valor anterior
— o que conferiu também o trigger no sentido do cancelamento.

**Segunda rodada de conferência, em produção (15/09/2026).** O que a
primeira não cobriu foi fechado no `0-0001/26`, JOB-0033, Item 3
(planejado R$ 15.000), e os números decisivos vieram da auditoria, não da
tela:

| Caminho | Evidência | O que a soma dobrada daria |
|---|---|---|
| Salvar a edição de uma PP gerada (8.000 → 9.000) | `pedido_compra.editada` com `acima_do_planejado: false` | `true` (9.000 + 9.000 > 15.000) |
| Enviar ao financeiro | `enviada_financeiro` com `em_pps_emitidas_depois: 9000` | 18.000 |
| Reenviar uma PP rejeitada (6.000 → 4.000) | `reenviada` com `em_pps_emitidas_depois: 4000` | 10.000 |

Também conferidos: a lista do **Concluir PPs** conta a PP ainda `gerada`
("Item 3 · 1 PP · R$ 8.000,00"); a **rejeitada** segue contando no
realizado; o **cancelamento** devolve o item a zero; e as três telas que
só LEEM o realizado — visão agregada do projeto, job no financeiro e
relatório de rentabilidade — subiram exatamente o valor da PP e voltaram
à linha de base depois do cancelamento. Zero divergências no banco ao
fim (realizado × soma das PPs não canceladas, com as devoluções de verba
descontadas).

⚠️ **Duas coisas achadas no caminho, nenhuma delas da 074:**

1. **PP de Verba de Produção rejeitada não pode ser reenviada.**
   `reenviarPedidoCompra` recusa com "Cancele e emita uma nova" — o
   formulário de edição pressupõe fornecedor. É limitação conhecida e
   comentada no código, mas com a 081 (prestação de contas da verba) vale
   decidir se continua aceitável.
2. **O anexo sobe para o bucket no instante em que é selecionado**, não
   no "Gerar PP". Desistir do formulário depois de anexar deixa o arquivo
   órfão em `pedidos-compra`, e o `DELETE` direto em `storage.objects` é
   bloqueado pelo Supabase — a limpeza é pelo painel.

Para o teste do reenvio foi preciso reativar o fornecedor "Teste
Alterações Fornecedor 048" (os sete fornecedores de teste estão
inativos); ele foi **desativado de novo** ao fim.

## ⚠️ Nota de 2026-09-11 — o job internacional lê pela cadeia do orçamento (decisão 072)

Terceira entrega da [072](../decisions/072-orcamento-internacional.md).
O job já **nascia** certo (segunda entrega); agora ele também **lê** certo.

### O que estava errado

`/jobs/[jobId]` mostrava R$ 423.016,79 num job cujo banco tinha
R$ 515.999,99 — `carregar-detalhe.ts` fechava pela cadeia nacional.

E havia um erro mais sutil no resultado: o resultado operacional é sempre
`principal + fee − custo`, então descontar só o imposto brasileiro de um
valor do job que já embute as int. taxes o inflava **exatamente pelo valor
delas** — R$ 411.962,09 no lugar de R$ 337.138,51.

### O que mudou

| Arquivo | O quê |
|---|---|
| `carregar-detalhe.ts` | embed traz os parâmetros da versão + `modelo_planilha` da categoria do ORÇAMENTO; expõe `modeloPlanilha` no retorno |
| `job-totais-card.tsx` | no internacional, o rodapé vira a **cadeia**; legenda internacional |
| `job-realizado-section.tsx` | o `Pick<VersaoOrcamento>` cresceu, e `paraTotais` fecha pela cadeia certa |
| `painel-resultado.tsx` | `intTaxes` e `intTransactionCosts` como linhas próprias; "Honorários" vira "Fee" |
| `resumo-resultado.tsx` | o prop `imposto` virou **`deducoes`** |
| `actions-errata.ts`, `save-errata-actions.ts` | a errata calcula e grava pela cadeia certa |
| `_planilha/cadeia-internacional.tsx` | o bloco da cadeia, extraído e compartilhado com a versão do orçamento |

### Por que a errata veio junto

A barra mostra o delta calculado no cliente; o servidor recalcula para
gravar. Corrigir um lado só faria o pop-up prometer um número e o banco
guardar outro. `calcularEfeitoDaMudanca` ganhou o degrau — e os **custos
de transação ficam fora dele**, porque são constante da versão e não
parcela de linha. `scripts/conferir-internacional.ts` §7 testa que a soma
dos efeitos fecha com o delta total.

### Armadilha

`ResumoResultado` e `PainelResultado` são de 7 telas. As agregadas passam
`intTaxes={0}` e `intTransactionCosts={0}` **explicitamente** — elas ainda
fecham pela cadeia nacional (entrega futura), e o zero explícito é o que
faz o TypeScript apontar onde mexer quando a vez delas chegar.

---

## ⚠️ Nota de 2026-09-14 — o envio para faturamento não deixa mais envio sem parcela, e o card da home para de contar job já enviado (decisão 075)

Duas falhas achadas na leitura do fluxo de envio para faturamento,
confirmadas antes de corrigir. Regra e evidências na
[075](../decisions/075-a-esteira-reconhece-a-nota-pelos-itens.md).

### 1. O envio grava numa transação só

**O que estava errado.** `enviarJobParaFaturamento` fazia dois INSERTs
(envio, depois parcelas). Se o segundo falhasse, a action tentava apagar o
primeiro com um DELETE que o banco recusa — `authenticated` não tem DELETE
em `jobs_envio_faturamento`, porque envio é evento, não rascunho — e não
conferia o erro. O job ficava com envio e sem parcela: fora da fila do
financeiro e, pelo `unique (job_id)`, sem poder ser reenviado.

Reproduzido como `authenticated` numa transação com rollback, no JOB-0033:
data de parcela `2026-02-30` (passa no regex do Zod, o Postgres recusa) →
envio gravado, parcelas recusadas, DELETE `42501`, reenvio `23505`.

**O que mudou.**

| Arquivo | O quê |
|---|---|
| `supabase/migrations/20260914000001_envio_faturamento_numa_transacao.sql` | RPC `enviar_job_para_faturamento(payload jsonb)`, **SECURITY INVOKER**, que grava envio e parcelas juntos e recusa envio sem parcela. `execute` só para `authenticated` |
| `app/(app)/jobs/[jobId]/actions-faturamento.ts` | os dois INSERTs e o DELETE saíram; a action chama a RPC. As regras (job aberto, errata, valor relido, soma, portal) ficam onde estavam |

Nenhum DELETE foi aberto para o cliente. A unicidade do envio por job fica
como está — a frente Fee/Always On (vários envios por job) não foi
antecipada.

**Conferido.** Pela action real, chamada do navegador com a mesma data
inválida: "Não foi possível enviar o job para faturamento. Nada foi
gravado — confira as parcelas e tente de novo.", o log do servidor com
`date/time field value out of range`, e **0 envios e 0 parcelas** no
JOB-0033. Em seguida o envio de verdade, pelo drawer: 1 envio de
R$ 113.897,60, 1 parcela vencendo em 30/09/2026, auditoria
`job.enviado_para_faturamento` gravada.

### 2. "Jobs prontos pra enviar pra faturamento" exclui quem já foi enviado

**O que estava errado.** A consulta do card em `lib/home/carregar.ts`
(home do Gerente de Produção) filtrava job aberto, com previsão positiva e
sem errata pendente — mas não olhava o envio. No Projeto Teste o card
dizia **2**, contando o JOB-0029, que já tinha sido enviado.

**O que mudou.** Anti-join do PostgREST: embed do envio e `is null` sobre
ele. Subtítulo: "Seus jobs abertos com previsão positiva, ainda não
enviados".

**Conferido.** Nenhum perfil tem a role `gerente_producao` hoje, então a
home foi aberta por uma rota temporária que renderiza a mesma
`HomeGerenteProducao` (apagada antes do commit): **2 → 1** com a correção
(só o JOB-0033), e o card **some** depois de enviar o JOB-0033.

⚠️ **Não mexido, e registrado:** o link do card
(`/jobs?filtro=faturamento_pronto&meus=1`) continua abrindo a lista sem
filtro — é o TODO que já estava em `app/(app)/jobs/page.tsx`. E o card
vizinho, "Jobs prontos pra encerrar", diz "Seus jobs com faturamento
emitido" mas conta job **enviado**, não faturado.

## ⚠️ Nota de 2026-09-14 — o cabeçalho do job no financeiro deduz as int. taxes (decisão 072)

`app/(app)/financeiro/jobs/[jobId]/page.tsx` passava `deducoes={totaisJob.imposto}`
ao `ResumoResultado`: num job internacional o resultado operacional do topo
não descontava int. taxes nem custos de transação (JOB-0009: R$ 379.782,71
no financeiro contra R$ 237.896,34 na página de Jobs). Agora lê
`totaisJob.deducoesDoResultado`, como a página de Jobs.

**Armadilha:** o `ResumoResultado` aparece nas duas páginas do job. Quem
mexer num lado confere o outro — a prop se chama `deducoes`, e não
`imposto`, justamente porque no internacional ela é a soma das três.


## ⚠️ Nota de 2026-09-14 — prazo da PP só em janela, parcelas por seletor, PP urgente e "Gerar e enviar" (decisão 077)

### O que mudou no formulário da PP

- **Prazo de pagamento:** o calendário só acende os dias 08 e 20 (fim de
  semana passa para a segunda) e nunca o passado. A sugestão é a primeira
  janela depois de hoje — era hoje + 15 dias.
- **Parcelas:** seletor de 1 a 6 e "Mais de 6…", que abre o número de 7 a
  24. As datas ficam travadas na mesma janela do 1º vencimento, mês a mês;
  os valores seguem editáveis.
- **Pagamento urgente:** interruptor logo abaixo; ligado, pede
  Justificativa com pelo menos 10 caracteres.
- **Rodapé:** "Gerar PP" e "Gerar e enviar ao financeiro" ("Salvar e enviar
  ao financeiro" na edição). O segundo só fica liberado quando o envio pelo
  painel do item também estaria; travado, a frase diz por quê.
- **Correção da rejeitada** (`pps/editar-pp-drawer.tsx`): o mesmo
  calendário de janelas, o aviso da PP anterior à regra e a urgência.

### Onde mora

- `lib/calculos/janelas-pagamento.ts` — a regra das janelas, agora também
  da abertura de job.
- `realizado/prazo-e-urgencia-pp.tsx` — calendário, aviso e bloco de
  urgência, divididos pelos dois formulários.
- `realizado/actions-pp.ts` — `validarVencimentosNasJanelas` e
  `camposDeUrgencia` nas três portas (gerar, editar gerada, reenviar);
  `MAX_PARCELAS` 36 → 24.
- `job-item-realizado-table.tsx` calcula `envioBloqueadoPor` uma vez e passa
  ao painel do item e ao formulário.

### Armadilhas

- **A PP anterior à regra passa no servidor com a data gravada**, comparada
  posição a posição. Não "corrija" validando todas as datas: as PPs
  editáveis com prazo fora da janela ficariam impossíveis de salvar — é a
  pergunta 6a.
- `proximoVencimento` (+1 mês) em `lib/calculos/pps-item.ts` deixou de ser
  usado pela PP. Continua exportado; o drawer de desembolsos tem uma cópia
  própria.
- Feriado não é tratado (pergunta 1a).
- **O envio tem quatro travas, não três.** Além de job, revisão e NF, o AR
  fora do save só envia com as PPs fechando o orçado (decisão 062,
  `barrarARComOrcadoEmAberto`). O formulário recebe `orcadoAFechar` da
  tabela para não oferecer "Gerar e enviar" nesse caso; quem acrescentar
  trava nova ao servidor acrescenta aqui também, senão o botão aparece e o
  envio volta recusado. O painel do item não pré-checa o AR (deixa o
  servidor responder) — não mexido.

### Conferido

No Projeto Teste (JOB-0029): janelas, parcelas travadas, "Mais de 6…",
justificativa curta barrada na tela e no banco, "Gerar e enviar" travado
por NF, por job não aberto (JOB-0007) e por AR sem fechar o orçado, e
liberado na verba (PP-00058 saiu direto para o financeiro). Detalhe na
decisão 077. Ficaram de dado de teste: PP-00056 (gerada, urgente, 3
parcelas) e PP-00057 (verba gerada no Item 3, que passa do planejado).

## ⚠️ Nota de 2026-09-14 — PP aprovada: a produção não cancela, fala com o financeiro

Regra confirmada pelo Tiago: a produção **não** cancela PP já aprovada (o
título a pagar existe), nem em Títulos a Pagar nem no job — ela se comunica
com o financeiro.

**Já era assim no código** (`podeCancelarPP`: gerada, em avaliação e
rejeitada) e **conferido**: no painel do item o botão de cancelar da
PP-00058 aprovada fica desabilitado, e `cancelarPedidoCompra` chamado por
fora da tela recusa.

**O que mudou:** o motivo exibido dizia "Peça a desaprovação antes de
cancelar", prometendo um caminho que a produção não tem (`desaprovarPP`
existe sem tela). Agora diz "Para cancelar, fale com o financeiro." — no
servidor, no painel do item e na ficha da PP.

**Pendente, do lado do financeiro:** o fluxo para a PP aprovada que não deve
seguir, guardado para depois. Resposta do Tiago (14/09/2026): **o
financeiro apenas reprova** — não cancela direto nem desaprova de volta para
"em avaliação". O que acontece com o título a pagar já criado entra no
desenho desse fluxo.

**Pendência registrada no mesmo dia, do lado do encerramento:** o job só
deveria encerrar com as NFs das PPs de verba de produção anexadas e o saldo
não justificado por documento estornado. Hoje o encerramento não olha isso
— ver a nota de 14/09/2026 no `HANDOFF_FINANCEIRO.md`.

## ⚠️ Nota de 2026-09-14 — o código do job segue o maior, não a contagem

**O que quebrou:** `gerarCodigoJob` (`lib/codigos/jobs.ts`) calculava o
próximo código como a *quantidade* de jobs do tenant + 1. Com job apagado a
contagem fica abaixo do maior código: o tenant tinha 9 jobs (JOB-0007 a
0010, 0024, 0025, 0029, 0031 e 0033), e depois que o JOB-0009 foi criado,
todo envio para abertura passou a tentar o JOB-0010 — que já existia — e
caía em `uniq_jobs_codigo_por_tenant` ("Já existe um job com este código").
Ninguém conseguia enviar job para abertura.

**O que mudou:** o próximo código é o **maior** `JOB-NNNN` do tenant + 1
(`proximoCodigoDeJob`). Código de job apagado não volta a ser usado — pode
estar em documento antigo (Tiago, 14/09/2026). A prévia do código no modal
de envio (`[orcId]/page.tsx`) usa a mesma função, e deixou de mostrar um
código que não seria o gravado.

**Os códigos de projeto tinham a mesma armadilha** e foram corrigidos no
mesmo dia — ver a nota "o código do projeto segue o maior do prefixo" no
HANDOFF_ORCAMENTO.

## ⚠️ Nota de 2026-09-14 — a errata voltou a gravar, e o teste de ponta a ponta dela no job internacional (decisão 072)

**Defeito corrigido.** De 11/09 (`ef5f297`) a 14/09 (`386ebe8`) nenhuma
errata gravava, nacional ou internacional: `registrarErrata` embutia
`orcamentos!inner(...)` a partir de `versoes_orcamento`, e o par tem duas
FKs (`orcamento_id` e `orcamentos.versao_aprovada_id`). O PostgREST
respondia 300 e a tela mostrava "Versão aprovada do job não encontrada."
A dica virou `orcamentos!orcamento_id`. O mesmo embed ambíguo estava em
`lib/data/saves.ts` (`saveDaVersao`, destino do consumo de save) e foi
corrigido junto — sem consumo de save no banco, esse ficou sem teste real.

**Formulário de save do internacional** (`03e52ee`): o "Faturamento desta
linha" saía pela conta nacional; `SaveDialog` ganhou a prop obrigatória
`internacional`.

**Teste de ponta a ponta, no JOB-0009 (0-0001/26-08, internacional):**

| Passo | Resultado |
|---|---|
| Errata: Passagem 4.500 → 5.000, nova "Hospedagem no exterior" (A, planejado 2.800), linha vermelha | pop-up e banco ao centavo com `calcularTotaisVersao`: valor do job 983.723,28, faturamento 980.723,28; âncoras de realizado criadas |
| Mural de abertura | faixa "Erratas · 1" com "Revisar abertura" |
| Envio para faturamento | botão some; a action chamada direto recusa e audita `abertura_em_revisao` |
| PP na linha vermelha | PP-00060 gerada (sem teto); "Gerar e enviar" travado pela revisão |
| Errata de save (Passagem) | valor do job 966.745,69, receita de save 16.977,59 |
| Travas (action chamada direto, nada gravou) | remover linha com PP, com BV e em save; mudar orçado da linha vermelha |
| Revisão da abertura | recebimento e curva redistribuídos (980.723,28 · 400.000,00); marca limpa, envio de volta, "Revisão 1 · errata" no financeiro |

**Não exercitado:** trava de save consumido (nenhum `saves_consumos` no
banco) e errata antes da abertura (a action exige job aberto).

**Observação em aberto (regra de negócio, com o Tiago):** com duas erratas
antes da revisão, o resumo do mural e o cabeçalho da revisão mostram só a
última (`abertura_revisao_errata_id`); a primeira não aparece na
conferência do financeiro.

## ⚠️ Nota de 2026-09-14 — Fee e Always On: a planilha do job por mês (decisão 078, entrega 2)

**Na branch `feat/planilha-mensal`, sem merge:** vai para o main junto com a
entrega 3 (Tiago, 14/09/2026). Regras na
[078](../decisions/078-orcamento-mensal-fee-e-always-on.md).

**O job não ganhou coluna nem tabela.** `jobs_itens_orcado.grupo_id` aponta
para o grupo da versão aprovada, e o grupo tem `mes_id`: as telas do job
leem os meses da versão aprovada (`mesesDaVersaoQuery`).

| Arquivo | O quê |
|---|---|
| `carregar-detalhe.ts` | meses da versão aprovada no `Promise.all`; `podeEnviarFaturamento` falso no mensal |
| `realizado/job-realizado-section.tsx` | régua "Meses do job", planilha e Totais do mês, trimestre empilhado; `tabela()` e `cardDeTotais()` servem os três recortes |
| `realizado/job-totais-card.tsx` | `titulo` e `subtitulo` |
| `jobs/[jobId]/page.tsx` · `financeiro/jobs/[jobId]/page.tsx` | `meses`, `mesPedido` (`?mes=`) e `hrefPlanilha` (sempre com `aba=planilha`) |
| `actions-faturamento.ts` · `barra-acoes-job.tsx` | envio único para faturamento recusado para job mensal, antes até da conferência de status; a barra diz que o faturamento é mês a mês |
| `abertura-de-job/[jobId]/planilha/page.tsx` · `jobs/projeto/[projetoId]/carregar-planilhas.ts` | planilha inteira, com o mês no nome do grupo e os grupos na ordem dos meses |

### Conferido (JOB-0034 · Teste Fee 4T/2026)

- **Régua:** Trimestre R$ 50.105,63 ("Nenhum mês faturado") e os três meses com R$ 16.701,88 ("A enviar").
- **Mês:** outubro abre por padrão, com "Total de outubro" e "Totais de outubro".
- **Trimestre:** `?mes=trimestre` empilha os meses e fecha com "Totais do trimestre" (Sub-total B R$ 36.000,00).
- **Conferência do financeiro:** "Equipe · Outubro", "· Novembro" e "· Dezembro", nessa ordem.
- **Competência:** sugerida como 4T/2026 100% na abertura, sem código novo — ela sai de `data_inicio_prevista`, que no mensal é o período travado.
- **Envio único para faturamento:** `enviarJobParaFaturamento` chamado pelo console para o JOB-0034 recusou com "Jobs de Fee e Always On são faturados mês a mês…" — antes da conferência de status, sem gravar nada.

### Armadilhas

- **A régua usa `?mes=` e só aparece com `hrefPlanilha`.** Sem ele, a seção mostra a planilha inteira. As duas telas que montam a seção passam o link.
- **A errata é uma só para todos os recortes.** Cada tabela recebe só os grupos do mês, mas o rascunho é da seção inteira: a barra da errata e o "antes × depois" contam o job todo.
- **Errata e save ainda NÃO travam por mês.** Quem trava um mês é o envio dele para faturamento, que chega na entrega 3.
- **`ReguaMeses` e `TrimestreEmpilhado` moram em `orcamentos/[projetoId]/[orcId]/versoes/[versaoId]/`.** A seção do job importa de lá.

## ⚠️ Nota de 2026-09-14 — Fee e Always On: faturamento por mês (decisão 078, entrega 3)

Regras e modelo em [078](../decisions/078-orcamento-mensal-fee-e-always-on.md), seção "Entrega 3".

**O que mudou no job:**

- **Barra de faturamento por mês no rodapé** (`barra-faturamento-mensal.tsx`), no lugar da barra de sempre quando o job mensal está aberto. Recolhida, mostra a situação de cada mês e o botão do mês mais antigo a enviar. Expandida, mostra uma linha por mês com "Enviar faturamento" ou "Ver envio". O encerramento aparece nela quando todos os meses com faturamento foram enviados.
- **`EnviarFaturamentoDrawer` em modo mês** (prop `mes`): título, textos e valor do mês; o vencimento nasce vazio. `enviarJobParaFaturamento` exige `mes` no mensal e o recusa nos outros jobs. O valor é relido no servidor (`lerFaturamentoPorMesDoJob`).
- **Travas por mês:** (⚠️ revisto pela 099 em 22/09/2026: no mês enviado travam a errata e o CONSUMO de save; gerar e retirar o save gerado seguem liberados, e o `valor_save` do envio acompanha a aprovação — ver a nota de 23/09/2026 mais abaixo)
  - errata e save travam só nas tabelas dos meses enviados, com aviso na régua;
  - no servidor, `registrarErrata` e `salvarSaveDaErrata` recusam mês enviado (`mesesEnviadosDoJob`);
  - `jobJaEnviadoParaFaturamento` passou a olhar só o envio sem mês.
- **Encerramento:** `levantarImpedimentos` devolve `mesesSemEnvio` (só meses com faturamento). A situação `sem_faturamento` cobre mês sem item.
- **`carregarDetalheDoJob`** devolve `envios` (todos, com parcelas) e `faturamentoMensal` (`montarFaturamentoMensal`). `envioFaturamento` continua sendo só o envio sem mês.

**Testado em 14/09/2026 no JOB-0034** (`0-0001/26-09 · Teste Fee 4T/2026`), tudo pela tela, dev server na 3011:

- Aberto no financeiro com dia do recebimento 20: as previsões ficaram 20/11/2026, 20/12/2026 e 20/01/2027, cada uma com R$ 16.701,88, `mes` e `valor_save` 0. A auditoria registrou 3 parcelas.
- Envio de outubro: PO de teste, 1 parcela vencendo em 20/11/2026. O banco gravou `mes` 2026-10-01 e `valor_save` 0, e a auditoria registrou o mês.
  - A barra passou para Out "Na fila" e o botão para "Enviar faturamento de novembro".
  - A régua mostrou "Outubro já foi enviado para faturamento: errata e save ficam travados nesse mês. Novembro e dezembro continuam editáveis."
- Fila e fluxo de caixa depois do envio:
  - `vw_faturamento_pendente` trouxe a linha com `mes_referencia`;
  - no `vw_fluxo_caixa`, a previsão de outubro saiu e deu lugar à parcela do envio, e novembro e dezembro seguiram previstos;
  - o contas a receber mostrou "Outubro de 2026" e "total do mês".
- Chamadas diretas pelo console:
  - `registrarErrata` em outubro, com os mesmos valores, foi recusada pela trava do mês. Nada foi gravado.
  - `levantarImpedimentos` listou `mesesSemEnvio: novembro, dezembro`.
- **Não testado no navegador:** emissão de nota do mês (as situações "Faturado parcial" e "Faturado" estão cobertas por teste unitário), o save por mês e o encerramento com todos os meses faturados.

## ⚠️ Nota de 2026-09-15 — `levantarImpedimentos` deixou de ser Server Action

**O problema (achado em 14/09/2026).** `levantarImpedimentos(tenantId, jobId, versaoAprovadaId)` era exportada de `actions-encerramento.ts`, que é arquivo `"use server"`. Todo export async de arquivo assim vira Server Action pública. Ela foi chamada pelo console do navegador com um `tenantId` qualquer, e não conferia sessão nem permissão.

**Por que não havia vazamento** (conferido em 15/09):

- sem login, o `middleware.ts` redireciona antes de a action rodar;
- as nove tabelas lidas têm RLS por participação no tenant (`is_tenant_member` ou `current_tenant_ids()`), e `anon` não tem SELECT em nenhuma;
- nada na cadeia usa `createServiceClient`, e a função só lê;
- existe um tenant só.

**O que mudou:** saiu o `export`, e nada mais. O único chamador é a própria `encerrarJob`, que já tira o tenant da sessão e a versão aprovada do job no banco. A regra do encerramento, a tela e o dialog não mudaram.

**O que ficou de fora de propósito:** `requireSession()` e checagem de permissão dentro da função, e a mudança dela para `lib/data/`. Com a função fora do alcance do navegador, os dois repetiriam o que a `encerrarJob` e a RLS já garantem.

**Efeito no teste:** a chamada pelo console usada no teste de 14/09 ("`levantarImpedimentos` listou `mesesSemEnvio`") não existe mais. Para ver os impedimentos, use o dialog de encerramento, que lê o resumo montado em `carregar-detalhe.ts`, ou a mensagem de recusa da `encerrarJob`. **Cuidado:** `encerrarJob` pelo console **encerra de verdade** quando não há impedimento.

**Varredura dos outros arquivos `"use server"`:** este era o único export que recebia `tenantId`. As actions que não chamam `requireSession()` diretamente passam por `requireAdmin()` ou por um helper do próprio arquivo (`checarGateFinanceiro`, `gateDoJob`, `checarGatesRealizado`) que chama a sessão.

**Ponto de atenção que continua:** a tela e a action calculam os impedimentos por caminhos diferentes. A tela usa `carregar-detalhe.ts`, em memória; a action usa `levantarImpedimentos`, relendo o banco. As duas precisam mudar juntas quando a regra do encerramento mudar.

## ⚠️ Nota de 2026-09-15 — confirmar o BV passou a ser só do administrador e do GP (decisão 080)

Regra na [080](../decisions/080-quem-emite-a-nota-e-quem-confirma-o-bv.md). A parte do banco (quem emite nota, BV só na nota do fornecedor) está no `HANDOFF_FINANCEIRO.md`, nota de mesma data.

**O que estava errado.** `confirmarBv` exigia `orcamentos.editar`, que vale para administrador, GP **e produtor**. Pela regra do Tiago, confirmar é do GP.

**O que mudou:**

| Arquivo | O quê |
|---|---|
| `lib/permissoes.ts` · `lib/permissoes.test.ts` | permissão nova `jobs.confirmar_bv` (administrador, gerente_producao) e o teste dela |
| `app/(app)/_bv/actions.ts` | `confirmarBv` exige `jobs.confirmar_bv` |
| `app/(app)/jobs/[jobId]/carregar-detalhe.ts` | `podeConfirmarBv` = quem pode mexer no job (`podeAcoesPlanilha`) **e** tem a permissão |
| `jobs/[jobId]/page.tsx` → `job-realizado-section.tsx` → `job-item-realizado-table.tsx` → `_bv/bv-dialog.tsx` | a prop desce **obrigatória** até o diálogo (`podeConfirmar`); sem ela o botão Confirmar some e o rodapé diz "A confirmação do BV é do administrador ou do gerente de produção." |
| `financeiro/jobs/[jobId]/page.tsx` · `planilha-conferencia.tsx` · `orcamentos/.../itens-table.tsx` | mandam `false` (leitura pura, ou orçamento, onde o Confirmar não existe) |

Lançar, editar e negociar o BV não mudou: segue em `podeAcoesPlanilha`.

**Conferido:** `tsc`, `next lint`, `npm run build` e `lib/permissoes.test.ts` (35/35) limpos. No navegador, logado como administrador, planilha do JOB-0029 (Projeto Teste) › Item 3 › "Adicionar BV": o rodapé mostra Cancelar, Salvar e **Confirmar**, sem o aviso de permissão — a prop chegou à tela. Fechado sem salvar; nenhum BV criado ou alterado no banco.

**Não testado no navegador:** a visão do produtor — não dá para entrar com outra conta nesta sessão. Fica coberta pelo teste da matriz e pela trava da action.

**Pendência registrada (não mexida):** a policy de UPDATE de `itens_bv` deixa qualquer membro do tenant alterar o BV direto pela API, inclusive a situação — o que contorna `confirmarBv`.

## ⚠️ Nota de 2026-09-15 — a produção presta contas da verba na aba de PPs (decisão 081)

### O que mudou

- **Aba de PPs** (`pps/job-pps-section.tsx`): filtro "Aguardando prestação"
  (verba sem prestação e prestação reprovada), chip de situação na linha, e
  "Prestar contas" / "Corrigir prestação" na trilha, onde já ficava o
  "Cancelar". A trilha passou de 104 para 140 px.
- **Gaveta** (`pps/prestar-contas-drawer.tsx`): documentos NF ou recibo, cada
  um com número e valor; o gasto é a soma e não passa da verba. Reprovada, abre
  com o motivo e com o que foi enviado. **"Não houve gasto — a verba volta
  inteira"** esconde os documentos e envia sem nenhum (migration
  `20260915170001`); reprovada sem documento, reabre com a opção marcada.
- **Actions** (`pps/actions-prestacao.ts`): prefixo de upload, envio pela
  função `enviar_prestacao_verba`, link do documento. Na correção, o arquivo do
  documento que sai é apagado do Storage depois que o envio é aceito.
- **Planilha interna e ficha da PP:** a situação da verba em leitura, com
  "Preste contas na aba de PPs".
- **Chat de PPs** (`lib/data/job-chat-pps.ts`): cartões de prestação enviada,
  reprovada e aprovada, também no chat do financeiro.
- **Encerramento** (`actions-encerramento.ts`, `encerrar-dialog.tsx`): verba
  paga que não está "Concluída" trava, listada com a situação (081 §7). A
  tela usa `verbasEmAberto` do resumo, montado de `ppsDoJob` com
  `verbaPendenteNoEncerramento`; o servidor lê de novo, com as mesmas dicas
  de FK, e trava se a leitura falhar.
- **Dados** (`carregar-detalhe.ts`): a PP traz `prestacao` e `devolucao` pelo
  trecho único `SELECT_PRESTACAO_DA_VERBA` (`lib/data/prestacao-da-verba.ts`), e
  a página recebe `ppsQuePossoPrestarContas`.

### Armadilhas

- **O embed da prestação precisa das dicas de FK.** `pp_verba_devolucoes`
  aponta para a PP e para a prestação, o que abre um segundo caminho entre as
  duas; sem `!pp_verba_prestacoes_pedido_compra_id_fkey` o PostgREST recusa e a
  tela fica vazia em silêncio. Use o trecho de `lib/data/prestacao-da-verba.ts`.
- `prestacao` e `devolucao` são **obrigatórios** em `PedidoCompraNaLista` e
  `PPParaThreadChat` — opcional, o `.map` os descartaria sem erro.
- A situação é **derivada** (`situacaoDaVerba` em `lib/types.ts`). O status da
  PP continua "pago"; não crie status novo na PP.

## ⚠️ Nota de 2026-09-15 — o que ficou pendente da frente do internacional e da errata

Verificação final da sessão: build completa limpa no main; conferidos pela
tela a coluna USD com o Orçado escondido, a importação com itens "Total…",
a porta da visão agregada e o formulário de save do internacional na
planilha da versão.

**Pendente, por decisão do Tiago:**

| O quê | Por que não foi testado | Quando testar |
|---|---|---|
| Trava de remoção de linha com save consumido (`barrarRemocao`) e o destino do consumo em `lib/data/saves.ts` (`saveDaVersao`, embed corrigido em 14/09) | O saldo de save só existe depois do envio do job de origem ao faturamento (`20260901100001`), e o envio é definitivo | O Tiago vai trocar essa trava por um **fluxo de aprovação do save**; os dois testes entram nele |
| Texto do formulário de save sem saldo ("O crédito nasce quando um job dele é aberto…") | Está errado para a regra de hoje, mas o Tiago pediu para não mexer | Muda junto com o fluxo de aprovação do save |
| Trava de Impostos BR e int. taxes do internacional sem `orcamentos.editar_impostos` | Todos os usuários são administradores | Depois que o Tiago redefinir os acessos, com um usuário sem a permissão |

## ⚠️ Nota de 2026-09-15 — a PP rejeitada trava o encerramento, e a reprovada volta como rejeitada (decisão 083)

- `PP_STATUS_EM_ABERTO` ganhou **`rejeitada`**: ela voltou a ser pendência da
  produção, e o job não encerra enquanto ninguém corrigir e reenviar ou
  cancelar. Só a cancelada fica fora da conta. O resumo de fechamento passou a
  dizer "PPs em aberto" (antes, "PPs sem baixa").
- A PP que o financeiro **reprova** depois de aprovada cai na mesma caixa: ela
  volta como `rejeitada`, com o motivo, e a gaveta de correção da aba de PPs
  abre como sempre — inclusive para mudar o prazo, que volta a ser o
  vencimento negociado com o fornecedor (as datas do financeiro são
  desfeitas).
- **Verba de produção também se corrige e reenvia** (083 §6): a gaveta
  (`pps/editar-pp-drawer.tsx`) ganhou o modo verba — Responsável no lugar do
  fornecedor, **trocável** na correção, e sem anexo obrigatório. O
  `reenviarPedidoCompra` deixou de recusar verba, valida o responsável pela
  mesma fonte da emissão (`listActiveMembers`) e **recusa troca de modo**:
  quem nasceu verba continua verba. A aba de PPs passou a receber
  `responsaveis` da página para montar o seletor.

## ⚠️ Nota de 2026-09-16 — faturamento e encerramento correm separados, e o job fica finalizado (decisão 087)

Regra completa em `docs/decisions/087-faturamento-e-encerramento-correm-separados.md`.

- **O encerramento não espera o faturamento.** Nem o envio, nem a nota. Trava só
  o que é da produção: PP em aberto, BV não recebido, verba não concluída e item
  sem marcação. A exceção do save (028 §11) saiu do `encerrarJob`.
- **Status novo `finalizado`**: encerrado E faturado. Quem grava é o banco —
  no encerramento de um job já faturado ou na nota que zera o saldo de um
  encerrado. Nota cancelada não volta o job a encerrado.
- **O envio para faturamento continua aceito no job encerrado**
  (`jobAceitaEnvioParaFaturamento`), inclusive o dos meses no mensal.
- **Barra do job com duas trilhas** (`barra-acoes-job.tsx` + `trilha-barra.tsx`):
  Faturamento (situação, "Ver envio" ou "Enviar job para faturamento"; no
  mensal, a barra por mês) e Encerramento ("N pendências" / "Liberado" /
  "Encerrado · por quem e quando", "Enviar job para encerramento" ou "Ver
  envio"). `status-actions.tsx` e `encerrar-dialog.tsx` foram removidos.
- **Envio para encerramento** (`enviar-encerramento-dialog.tsx`): moldura do
  "Enviar job para abertura", pendências em vermelho, "Falta faturar — mas isso
  não trava" em amarelo e o `JobTotaisCard` com `somenteRealizada` e
  `colunasSaveAbertas`. O número muda: o card soma o BV, o resumo antigo não
  somava (JOB-0033: R$ 95.950,00 → R$ 100.450,00).
- **"Ver envio para faturamento" no job normal**, com o mesmo pop-up do mensal
  (`envio-faturamento-ui.tsx`), agora com 640 px. Formulário de envio com 620 px,
  campo da descrição da NF com 8 linhas e contador.
- **Selo do status num lugar só**, `jobStatusBadgeClasses`: Encerrado violeta,
  Finalizado verde.
- `jobs.encerrado_em`, `encerrado_por` e `finalizado_em` entraram no tipo `Job`.

Conferido em 16/09/2026 no Projeto Teste: JOB-0034 encerrado com novembro e
dezembro por enviar (outubro continuou na fila), novembro enviado depois do
encerramento, trava do servidor pelo console no JOB-0033, e o `finalizado` dos
dois gatilhos por simulação desfeita no banco.

Segunda conferência, geral, antes do push (16/09/2026): pop-up de encerramento
no JOB-0009 (internacional com save) e no modo "ver" de um finalizado, lista de
jobs, Visualizar Jobs, fluxo de caixa do JOB-0034 e a auditoria
`job.finalizado` com usuário, pelos dois gatilhos. Detalhes na 087 §6. Na mesma
passada, os cards "Jobs com faturamento próximo" da home (administrador e GP)
passaram a contar o job `encerrado`, como a lista que eles abrem.

**Pendente:** o fluxo em que o financeiro confirma o encerramento (a desenhar
depois desta entrega) e a definição do card "Jobs prontos pra encerrar" da
home do GP, que ainda usa o critério antigo.

## ⚠️ Nota de 2026-09-16 — teste real da 087 de ponta a ponta, e duas correções

Detalhes e números na 087 §6 ("Teste real de ponta a ponta").

- **JOB-0007** (nacional com save): aberto, PP normal e PP de verba pagas na
  Conta Teste, prestação da verba com estorno, dois BVs recebidos, faturado e
  recebido, e **finalizado no encerramento**. **JOB-0034** (mensal): dezembro
  enviado depois do encerramento e **finalizado na nota de dezembro**. Os dois
  estão finalizados — não servem mais para testar nada que edite.
- **Corrigido — alíquota do BV** (062): `carregar-detalhe.ts`, a página do
  orçamento e a planilha da abertura passaram a trazer `percentual_imposto`
  dos BVs. Sem isso o diálogo reabria a alíquota vazia e salvar de novo a
  apagava.
- **Corrigido — data da 1ª parcela no envio para faturamento** (078): o campo
  da parcela passa a acompanhar a "Data de faturamento"
  (`enviar-faturamento-drawer.tsx`).
- **Corrigido — "Concluir PPs" em lote e o A · Repasse** (062 §6): o lote
  marcava item AR sem as PPs cobrirem o orçado (o Item6 do JOB-0007 ficou
  assim, e segue — o job está finalizado). Por decisão do Tiago, o lote agora
  **pula e avisa**: `concluirPPsDoJob` usa `faltaDosARsSemFechar`, devolve
  `pulados` e grava `pulados_ar` na auditoria; o aviso do botão
  (`concluir-pps-button.tsx`) mostra o quadro "Fica de fora" com quanto falta.
  Conferido no JOB-0029: marcou o Item 1 (B) e deixou o Item 3 (AR, faltam
  R$ 1.000,00); a ação chamada pelo console com a tela velha devolveu
  `marcados: 0` e o Item 3 em `pulados`; o painel do item segue recusando. No
  JOB-0033 o aviso mostrou 5 itens e o Item 2 (AR, faltam R$ 22.000,00) de
  fora — sem marcar nada.
- O fornecedor "Teste Alterações Fornecedor 048" foi **reativado** para o teste
  e ficou ativo; os BVs do JOB-0007 trocaram o fornecedor "Antonio" por ele.

## ⚠️ Nota de 2026-09-17 — A Planilha Interna do job tem Exportar (decisão 088)

[Decisão 088](../decisions/088-a-planilha-interna-sai-pelo-exportar.md).
Botão **Exportar** na barra da Planilha Interna, logo depois do "Exibir"
(`realizado/exportar-interna-button.tsx`), com o popover de confirmação no
mesmo formato do "Exportar esta versão?" do orçamento. Vale nas duas telas
que mostram a planilha (`/jobs/[jobId]` e `/financeiro/jobs/[jobId]`).

- **Rota:** `GET /api/jobs/[jobId]/export` → `interna-<código>.xlsx`, aba
  "Interna". Permissão `jobs.ver` — quem vê a tela exporta; o freelancer,
  que só tem `jobs.ver_restrito`, não.
- **O que sai:** o orçado da CÓPIA do job (com as erratas), o planejado e o
  realizado na visão **Líquido (− BV)**, a mesma da tela. Cada item traz
  sublinhas em itálico: uma por PP não cancelada, uma por devolução de
  verba (negativa) e uma por BV `confirmado`/`recebido` (negativa). Elas
  são agrupadas pelo recurso de tópicos do Excel, com o botão de recolher
  na linha do item.
- **As contas não foram reescritas:** `lib/exportacao/interna-do-job.ts`
  passa por `blocosDoItem` (BV só no realizado, `A` e `D` espelhando o
  orçado, pré-abertura zerada) e por `calcularTotaisVersao`. Se a tela
  mudar de conta, o export acompanha sozinho — não duplique a regra aqui.
- **Não volta pelo Importar:** a marca `interna:job` na linha 1 da coluna
  oculta faz os dois parsers recusarem o arquivo, com mensagem própria. O
  realizado nasce das PPs.
- **Mensal:** um bloco por mês, com o fechamento de cada mês e o resumo do
  trimestre.

Conferido em 17/09/2026 no JOB-0029 (planejado R$ 8.420,00 · 20,1%;
realizado R$ 11.470,00 · 27,4% — iguais ao cabeçalho da tela), no JOB-0009
(internacional, com save) e no JOB-0034 (mensal).

---

## ⚠️ Nota de 2026-09-18 — O campo Fornecedor da PP: dropdown do sistema e dois gates

Duas mudanças no campo Fornecedor do "Gerar PP", vindas de um relato da
produção (*"n to conseguindo cadastrar o tipo de chave"*).

**1. Nenhum `<select>` nativo dentro de dialog.** O cadastro rápido de
fornecedor tinha **Tipo de chave** e **Tipo de conta** como `<select>` do
sistema operacional, e dentro do dialog o menu do SO brigava com o foco do
Radix: abria e não aplicava a escolha. Os dois viraram `Select` do ERP.
A chave PIX passou a ser gravada no canônico do DICT
([decisão 090](../decisions/090-a-chave-pix-e-gravada-no-formato-do-banco.md)),
porque o arquivo de remessa CNAB leva a chave exatamente como o DICT a
guarda. O anexo da PP (**Tipo do documento**) também deixou de ser nativo.

**2. O "+" e o lápis obedecem a permissões diferentes.** Até aqui só o
servidor barrava, e o GP descobria depois de preencher o cadastro inteiro.
Agora:

- **"+" (criar) → `cadastros.fornecedores.inline`** — Admin, GP e Produtor.
  É o gate da [048](../decisions/048-fornecedor-nasce-de-dentro-da-pp.md),
  feito para a produção cadastrar sem sair da PP. **Ele continua valendo
  para o GP: a PP é o fluxo dele.**
- **Lápis (editar) → `cadastros.fornecedores.editar`** — só administrador (o financeiro entrou em 07/10/2026, decisão 142 §5).
- O atalho *"Cadastrar «…» como novo fornecedor"* da busca sem resultado
  segue o "+".

A prop chega pela cadeia `carregar-detalhe.ts` → `page.tsx` →
`job-realizado-section` → `job-item-realizado-table` → `gerar-pp-drawer`,
como `podeCadastrarFornecedor` e `podeEditarFornecedor`. As telas do
financeiro que reaproveitam a seção são leitura pura (`podeAcoes={false}`)
e não passam nada — o default fechado não tira botão de ninguém lá.

⚠️ **Se for esconder outro botão por permissão, leia qual permissão a
action DAQUELE botão checa.** A primeira versão desta mudança usou
`…editar` para os dois papéis e teria tirado do GP e do produtor o
cadastro rápido inteiro. Só o teste logado como GP pegou.

Conferido em 18/09/2026 no JOB-0033 (projeto de teste `0-0001/26`), como
GP Teste Claude e como administrador: GP vê o "+" e não vê o lápis; o
administrador vê os dois. Para o GP enxergar a planilha foi preciso passá-lo
a responsável do job (`quemPodeMexer` exige isso) — e o responsável voltou
a ser o Tiago no fim. Nenhuma PP e nenhum fornecedor foram gravados.

## ⚠️ Nota de 2026-09-20 — o selo "Em faturamento", e o Finalizado vale pelo envio (decisão 094)

Regra completa em `docs/decisions/094-em-faturamento-e-o-finalizado-vale-pelo-envio.md`.
Revê a nota de 16/09 (decisão 087) num ponto só: **quem decide o `finalizado`.**

### O que mudou

- Para o módulo Jobs a ação de faturamento é o **envio**, não a nota. Nota
  emitida, cancelada ou reemitida é controle do financeiro.
- **Finalizado = encerrado + todo o faturamento enviado.** O gatilho da nota
  (`trg_faturamento_itens_finaliza_job`) saiu; entrou
  `trg_envio_faturamento_marca_job` em `jobs_envio_faturamento`.
- **"Em faturamento"** é o job `aberto` com `jobs.faturamento_enviado_em`
  preenchido (no mensal, só no último mês enviado). É selo calculado:
  `jobStatusExibido()` em `lib/types.ts`. O status gravado continua `aberto` e
  nenhuma trava mudou — PP, realizado e BV seguem liberados.
- Job sem faturamento previsto nunca é carimbado: segue "Aberto" e finaliza
  direto no encerramento.
- O aviso do envio para encerramento fala do que falta **enviar**, não do que
  falta virar nota.

### Armadilhas

- **Não compare `status === "em_faturamento"` em regra de negócio**: esse valor
  não existe no banco. Trava lê `job.status`; selo lê o status exibido.
- O status exibido nasce **no carregador**. Tela nova que mostre o selo do job
  precisa trazer `faturamento_enviado_em` no `select` — sem ele o selo cai em
  "Aberto" calado.
- `faturamento_enviado_em` é do banco: um UPDATE direto na coluna é
  recalculado pelo gatilho `trg_jobs_carimba_faturamento_enviado`.
- O job **finalizado pode ter nota por emitir**. Ele continua na
  `vw_faturamento_pendente` — não o tire de lá.

## ⚠️ Nota de 2026-09-22 — o save passa pela aprovação do financeiro (decisão 099)

Regra completa em `docs/decisions/099-aprovacao-de-save.md`. Revê a nota de
01/09 da 028: o saldo de save deixa de nascer no envio para faturamento e
passa a nascer na **aprovação** do financeiro, linha a linha.

### O que mudou

- **Pop-up de save** (`_planilha/save-dialog.tsx`) ganhou a prop obrigatória
  `contexto: "orcamento" | "job"`. No orçamento só mudou o texto do estado
  vazio da aba Consumir. No job: bloco "Situação do save/consumo" (chip, texto,
  justificativa da recusa, histórico), rótulo do crédito ("a ser gerado" /
  "gerado" só quando aprovado / "não gerado"), segundo passo "Prosseguir com
  envio" no job aberto, "Cancelar pedido" no consumo que aguarda, e o passo de
  retirada com aviso. O formulário de consumo continua o de antes.
- **Errata de save vira pedido** (`save-errata-actions.ts`): no job aberto,
  marcar save ou consumir chama a RPC `save_pedir`, que muda a linha, grava a
  errata, põe o job em revisão e cria o pedido numa transação só. Os números
  do financeiro (`jobs.valor_total`, `faturamento_previsto`,
  `faturamento_save_previsto`) **não mudam** no pedido — só na aprovação. A
  planilha, o cabeçalho e os Totais mudam na hora.
- **Retirar** (`retirarSave`): aprovado é errata de save com os números na
  hora; recusado só arquiva; linha nunca enviada usa
  `save_retirar_nao_enviado`. **Cancelar pedido** (`cancelarPedidoDeSave`)
  volta a linha ao estado de antes do pedido e fecha a revisão sozinho quando
  ele era a única pendência.
- **Botão "Enviar N saves para aprovação"** acima da planilha: job aberto
  antes do fluxo, com linhas com save/consumo e sem pedido.
- **Job devolvido** (rejeitado_financeiro): o pop-up grava direto na cópia,
  sem pedido; os espelhos são recalculados no reenvio.
- **Travas:** errata e remoção travadas nas linhas com save, consumo, pedido
  aguardando ou recusa não arquivada (cadeado com o motivo); PP e BV somem na
  linha que gera save, inclusive aguardando e recusada; encerramento travado
  com save/consumo aguardando ou não enviado e com revisão pendente; envio
  para faturamento travado com consumo aguardando **ou nunca enviado**.
  Depois do envio ao faturamento, gerar save continua possível e consumir
  não (mensal: por mês) — cancelar um pedido de consumo também passa por
  essa porta.
- **Links:** saíram os da produção para o financeiro (barra de ações e o
  "Voltar para aprovações"). Os do orçamento ficaram.
- **Comunicação:** a recusa vira card ("Save recusado" / "Consumo de save
  recusado") com a justificativa do financeiro, e conta como não lida.
- **"Pago só por save"** só com consumo aprovado (`carregar-detalhe.ts` e
  `lib/data/faturamento-por-job.ts`).

### Armadilhas

- **Os números do financeiro têm uma conta só:** `lib/data/espelhos-do-job.ts`
  (`lerBaseDosEspelhos` + `totaisDoFinanceiro` + `espelhosDe`), que passa as
  linhas por `itensParaOFinanceiro` (`lib/calculos/save-financeiro.ts`). Quem
  gravar espelho por fora dela grava o save que ainda aguarda.
- **`saves_aprovacoes` é só leitura** para o cliente: tudo muda pelas RPCs. E
  tem quatro FKs para `profiles` — nunca embutir profiles a partir dela.
- **Travas de escrita direta** em job aberto (marca de save, consumo, errata e
  remoção de linha com save pela API) ligadas pela migration
  `20260922140003`, aplicada junto do deploy em 23/09/2026. Para desligar
  numa emergência, `save_aprovacao_em_vigor()` volta a `select false` — é a
  chave de todas elas.
- **O planejado da linha em save não muda nem por UPDATE direto:**
  `trg_planejado_espelha_orcado_job` roda antes da trava e zera o planejado
  de toda linha com `em_save`. Um teste de trava que tente mudar esse
  planejado "passa" sem mudar nada; teste com o orçado.
- **Linha recusada** não tem `em_save` nem consumo, mas continua no mapa do
  save (`pedidos.recusado`): quem filtra "linha com save" por `em_save` perde
  ela.
- **Consultar saldo como `postgres`** (MCP) mostra o saldo sem as reservas:
  `save_uso_do_job` filtra pelo tenant de quem está logado. Para conferir,
  simule como `authenticated`.
- **Origem do consumo** é conferida no servidor: só saldo de job do mesmo
  cliente e tenant (a tela já só oferecia esses).
- Testado no navegador em 22/09/2026 no JOB-0034 (TES-0001/26): gerar save,
  aprovar pela revisão, consumir do JOB-0032, cancelar, pedir de novo,
  recusar, arquivar a recusa e retirar o save aprovado.

---

## ⚠️ Nota de 2026-09-23 — aprovação de save: correções da conferência final (decisão 099 §5)

Migration `20260922140008_save_quem_pede_e_mes_enviado.sql`.

- **Quem mexe no save do job:** `registrarErrataDeSave`, `retirarSave` e
  `enviarSavesParaAprovacao` recusam quem não é administrador nem o
  responsável do job ("Apenas o responsável do job ou admin pode mudar o
  save deste job.", com `acao_negada` na auditoria). `cancelarPedidoDeSave`
  segue só com o papel: a especificação deixa qualquer membro que enxerga o
  job cancelar. O banco confere o mesmo nas RPCs de job aberto
  (`save_pode_mexer_no_job`); na cópia do job em pré-abertura ou devolvido
  a escrita é direta, e a conferência ali é só da action.
- **Mensal:** o `p_totais` das RPCs de save leva `saves_por_mes` quando há
  mês enviado (`totaisParaRpc`, em `lib/data/espelhos-do-job.ts`), e a
  parte de save do envio (`jobs_envio_faturamento.valor_save`) acompanha a
  aprovação e a retirada. `espelhosDe` continua só com os três espelhos:
  a errata comum grava o resultado dele direto em `jobs`.
- **Cache `save_consumido`** travado em job aberto fora do fluxo de save,
  no UPDATE e no INSERT (`trg_save_consumido_trava`, só com a `140003`
  ligada; o INSERT entrou na `20260922140009`).
- **Corrida com o envio do mês:** se um mês for enviado entre a leitura da
  tela e a RPC de save, `save_gravar_totais` recusa ("Um mês deste job
  acabou de ser enviado para faturamento. Tente de novo.").
- **Reenvio do job devolvido:** a página do orçamento lê o fechamento da
  cópia (`fechamentoDoReenvio`, mesma conta da action) e o formulário e a
  confirmação mostram "Fechamento do job devolvido" — os números que o
  reenvio grava — e a frase do save passa a "itens do job". Depois do
  envio, o "Ver dados do job" mostra o que foi gravado: a cópia enquanto
  aguarda abertura (lida com `comMeses: false`), e depois dela os
  `valor_job_abertura`/`faturamento_previsto_abertura` (o save continua o
  da versão: não há número congelado para ele).
- **Testado em 23/09/2026** no TES-0001/26, como administrador, como
  financeiro (GP Teste Claude com o papel trocado pela tela e devolvido) e
  como GP: JOB-0040 (conferência com "Saves deste job", devolução, consumo
  mudado no job devolvido, reenvio, pedidos `reenvio` com o autor certo,
  aprovação de save e de consumo, "Voltar para a fila" sem aprovar, edição
  de consumo aprovado → `substituido`); JOB-0034 (legado criado pelo código
  de produção, botão "Enviar 2 saves para aprovação", aprovação dos dois;
  outubro enviado, consumo travado em outubro e liberado em novembro,
  retirada e nova aprovação do save de outubro com o `valor_save` do envio,
  a fila e o fluxo de caixa acompanhando); GP não responsável barrado na
  tela e na action chamada pelo console. Depois da revisão adversarial,
  no `TES-0001/26-11` (JOB-0041): "Ver dados do job" aguardando abertura
  (cópia) e depois do reenvio (`*_abertura`), "itens do job" no reenvio,
  e o envio cancelado no fim (orçamento de volta a Aprovado).
- ⚠️ **Dado de teste que ficou:** a parcela de outubro do JOB-0034
  (R$ 144.749,60, descrição "TESTE 099 — NÃO EMITIR NOTA") está na fila do
  contas a receber — o envio de mês não tem volta.

## ⚠️ Nota de 2026-09-22 — Só o GP envia o job para abertura

> ⚠️ **Mudou em 22/09/2026.** Até aqui `enviarJobParaAbertura` não tinha
> gate de papel e a RLS de `jobs` só olha tenant, empresa e regional: o
> produtor via o botão e o envio passava. Em 22/09 dois produtores enviaram
> jobs (JOB-0037 e JOB-0038), e o JOB-0031 (04/09) também saiu de um
> usuário hoje produtor.

- Recurso novo `jobs.enviar_abertura` = Administrador + GP (Tiago, 22/09/2026).
  Vale para o envio e para o reenvio do job devolvido pelo financeiro, que
  são a mesma action.
- A trava está no servidor (`checarPermissao` no topo de
  `enviarJobParaAbertura`, com `acao_negada` na auditoria). Na tela, o botão
  "Enviar Job para Abertura" da barra do orçamento e o "Revisar abertura" da
  página do job devolvido somem para quem não tem o recurso; a barra diz que
  o próximo passo é do GP.
- **Não mudou:** "Cancelar envio à abertura" segue em `jobs.editar_metadata`
  (o produtor ainda cancela). Os jobs já enviados por produtor ficaram como
  estão.
- **Verificado em 22/09/2026** num worktree com o papel forçado para produtor
  só no código local (o banco não foi tocado): botão ausente, aviso do GP na
  barra, e a action chamada pelo console voltou "Você não tem permissão para
  essa ação." com `acao_negada` na auditoria. Como administrador, o botão
  aparece e a action passa da trava.

---

## ⚠️ Nota de 2026-09-22 — o `em_producao` legado encerra, fatura e passa pela revisão

> ⚠️ **Mudou em 22/09/2026.** Achado na revisão da 087 (16/09). Para um job
> em `em_producao`, a barra mostrava "Enviar job para encerramento", mas o
> servidor recusava com "Só job aberto…". O envio para faturamento e o
> salvamento da revisão da abertura também recusavam. Um job nesse status
> ficaria sem saída pela tela.

- `em_producao` é legado: todas as outras travas já o tratavam como `aberto`
  (ver o comentário de `JobStatus` em `lib/types.ts`). Hoje nenhum job está
  nesse status.
- Novo em `lib/types.ts`: `JOB_STATUS_ABERTO` (`aberto`, `em_producao`) e
  `jobEstaAberto(status)`. `jobAceitaEnvioParaFaturamento` usa a função.
- `encerrarJob` (`jobs/[jobId]/actions-encerramento.ts`) e
  `editarRegistroDaAbertura` (`financeiro/abertura-de-job/actions.ts`)
  aceitam os dois status, na checagem e na trava de corrida do update
  (`.in("status", JOB_STATUS_ABERTO)`).
- **Conferido:**
  - `tsc`, lint e build limpos;
  - nos testes, só as 2 falhas antigas do RH em `permissoes.test.ts`;
  - no banco, numa transação desfeita, o mesmo update do encerramento
    passou num job posto em `em_producao` (JOB-0034, que ficou como estava).
- **No navegador, em 22/09/2026 (dev server do worktree na 3014, TES-0001/26),
  só leitura:** nenhuma regressão no job aberto.
  - JOB-0032: selo "Em faturamento", trilha de faturamento "Na fila do
    financeiro" e encerramento com as 3 pendências.
  - JOB-0034 (Always On): "Enviar faturamento de outubro" disponível e
    encerramento com a pendência de marcação.
  - A rota `/financeiro/abertura-de-job` compilou e respondeu sem erro.
- **Não conferido pela tela:**
  - o job em `em_producao`: nenhum fluxo produz esse status, e o dado de
    teste não se cria por SQL;
  - a chamada da action pelo console: o ambiente bloqueou, porque ela pode
    gravar no banco de produção.

**Os outros dois achados da mesma revisão:**

- **Job encerrado com revisão da abertura pendente fica preso:** o
  impedimento `revisaoDaAberturaPendente` já está no encerramento da
  branch `feature/aprovacao-save` (decisão 099), com o texto nas duas
  trilhas da barra. Entra no main com ela.
- **Corrida entre encerramento e última nota:** fechada pela decisão 094
  (20/09). A nota deixou de finalizar o job, e o gatilho do envio trava a
  linha do job com `for update`.

---

## ⚠️ Nota de 2026-09-22 — encerramento: leitura que falha trava, e o estorno de verba por baixar não trava mais

> ⚠️ **Mudou em 22/09/2026**, com a regra do Tiago: o encerramento espera as
> pendências da produção, e a única que pode ficar para depois é o envio
> para faturamento.

- **Falha de leitura:** `itensSemConclusaoDoJob` devolvia lista vazia quando
  a consulta falhava, e o encerramento lia "nenhum item em aberto" e
  passava. Em `realizado/conclusao-item.ts` a leitura virou
  `lerItensSemConclusao`, que devolve `null` na falha.
  - Para o encerramento, `itensSemConclusaoDoJob` troca a falha por um item
    de trava ("Itens de custo (não foi possível conferir; tente de novo)"),
    como as outras três consultas de `levantarImpedimentos` já faziam.
  - O "Concluir PPs" (`actions-conclusao.ts`) usa `lerItensSemConclusao` e
    avisa "Não foi possível ler os itens do job" em vez de dizer que não
    havia nada a marcar.
  - `levantarImpedimentos` ficou intocada de propósito: a branch da
    aprovação de save (099) a reescreve.
- **Verba:** `verbaPendenteNoEncerramento` trava só a prestação por enviar,
  em avaliação ou reprovada. A "devolução pendente" (estorno do saldo por
  baixar) é do financeiro e não trava mais. A regra está em
  [081 §7](../decisions/081-a-producao-presta-contas-da-verba-e-o-financeiro-aprova.md).
  Os textos do diálogo e da recusa do servidor foram trocados.
- **Conferido:**
  - `lib/travas-do-encerramento.test.ts` (5 testes);
  - `tsc`;
  - mesclagem de teste com a branch da 099, sem conflito.
- **Confirmado pelo Tiago em 23/09/2026:** a verba é gasta num cartão
  controlado pela empresa, então o saldo não fica com o produtor.
- **No navegador (só leitura, 3014):** a trilha de encerramento do JOB-0032
  continua com as mesmas 3 pendências.
- **Não conferido pela tela:** não existe verba em "devolução pendente" no
  banco. Montar uma exige o fluxo inteiro, com o login do financeiro.


## ⚠️ Nota de 2026-09-25 — faixa do projeto na página do job e na agregada (decisão 106)

- A primeira linha da página do job (`/jobs/[jobId]`) e da agregada
  (`/jobs/projeto/[projetoId]`) é a **faixa do projeto**
  (`components/faixa-do-projeto.tsx`): o voltar, o projeto e uma aba para
  a Visão agregada e para cada job do projeto. O "Voltar para" solto saiu;
  o destino é o mesmo (`/jobs` com `?from=jobs`, o orçamento sem ele), com
  o texto encurtado na faixa e o completo no `title`.
  ⚠️ **Revisto em 27/09/2026 (decisão 108):** o voltar da faixa leva à
  página anterior à faixa; esses destinos viraram só a reserva.
- Entram os jobs da agregada — todos menos os cancelados — e o job aberto,
  sempre.
- **As abas do job gravam o `?aba=`** (`job-tabs.tsx`, `replaceState`),
  como as do financeiro já faziam. É por ele que a troca de job pela faixa
  mantém a aba de seção. O `?from=jobs` acompanha.
- **Da agregada, o job abre na Planilha Interna** (antes, Informações): a
  aba da faixa, a árvore, o "Abrir job" do bloco e o código no card de
  Totais levam `?from=jobs&aba=planilha`.
- A árvore sob o título e o card "Jobs do projeto" da ficha ficam.
- **Cabeçalho: o card de resumo não cobre mais o título.** Com a janela
  estreita (largura útil abaixo de ~950–1020 px) o card "Valor do job /
  Resultado Op." cobria o nome do job ou do projeto — defeito antigo, já na
  produção. O bloco do título tinha `min-w-0 flex-1` (base 0), e a linha
  nunca quebrava; agora tem `min-w-[18rem] flex-1`, e quando os dois não
  cabem o card desce para a linha de baixo, como na agregada de Orçamentos.
  Em 1838 px nada muda; o card desce abaixo de ~1150 px. Vale para a página
  do job e a agregada, em Jobs e no Financeiro.

## ⚠️ Nota de 2026-09-24 — save de administrador e GP, errata numa transação e horário da Comunicação

### Quem mexe no save (decisão 099 §7)

- Gerar, consumir, retirar, cancelar pedido e enviar o legado: **administrador
  ou qualquer GP**, responsável pelo job ou não. O produtor não mexe no save.
- `jobs.consumir_save` ficou com administrador e GP. As quatro actions de
  `save-errata-actions.ts` já passavam por esse portão; a conferência de
  responsável (`recusaQuemNaoResponde`) saiu.
- A seção da planilha recebe `podeMexerNoSave` (obrigatória; a página do
  financeiro manda `false`). O modo do pop-up (`pedido` no job aberto,
  `direto` no devolvido) deixou de depender de `podeAcoes`/`podeGerarPP`,
  que continuam valendo para errata e PP com a regra "admin ou responsável".
- No banco, `save_pode_mexer_no_job` é "administrador ou GP ativo", e
  `cancelar_pedido_save` também confere (`20260924100001`).

### Errata comum numa transação

- `registrarErrata` agora só confere e calcula; as gravações vão todas para
  `registrar_errata_do_job` (`20260924100005`), numa transação: a errata, as
  linhas novas com a âncora de realizado, os itens da errata, as alteradas,
  as removidas, o BV "a negociar" cancelado, os números do job e a revisão
  da abertura. Ou grava tudo, ou nada.
- SECURITY INVOKER: valem as mesmas policies e travas de antes. Mensagem de
  trava do banco (P0001) aparece na tela depois de "Não foi possível
  registrar a errata, e nada foi gravado."
- Acabaram os "desfazer" manuais e a mensagem "Errata registrada, mas o
  item X não foi atualizado. Avise o suporte".

### Envio para faturamento: autor e papel no banco

- Gatilho `trg_envio_faturamento_autor` (`20260924100002`): só
  administrador ou GP inserem envio, e `enviado_por` é sempre quem está
  logado, mesmo que o payload diga outro nome. No UPDATE o autor não muda.
  A tela já fazia isso; o banco aceitava o envio direto pela API de
  qualquer membro.

### Horário da Comunicação

- `lib/data/job-chat.ts` monta datas e horas no servidor, e o servidor da
  Vercel roda em UTC: as mensagens apareciam 3 horas adiantadas e, depois
  das 21:00, com a data do dia seguinte. Agora formata no horário de
  Brasília. Coluna `date` continua como corte de string.

## ⚠️ Nota de 2026-09-25 — job Interno, job sem faturamento e "prontos pra encerrar" (decisão 105)

- **Job Interno** (o serviço do orçamento de origem): na errata a linha nova
  nasce FI, Tipo e planejado não abrem e a prévia usa planejado = orçado;
  sem coluna nem pedido de save (`useRascunhoErrata(itens, interno)`,
  `JobRealizadoSection.interno`, obrigatória). `carregarDetalheDoJob`
  devolve `interno`.
- **Job sem faturamento:** ficha "Prev. recebimento: Sem faturamento"; a
  barra do mensal diz "Este job não tem faturamento previsto: não há nota a
  emitir." quando nenhum mês fatura. Ele continua ficando **finalizado só
  com o encerramento** (gatilho `jobs_finaliza_ao_encerrar`, da 087).
- **"Jobs prontos pra encerrar"** (home do GP) e **`/jobs?filtro=encerrar_pronto`**
  (era TODO): o job aberto que o botão de encerrar liberaria agora — sem PP
  por pagar, verba sem prestação aprovada, BV por receber, item sem marcar,
  save aguardando ou por enviar, revisão da abertura. O envio para
  faturamento não entra. A régua é `impedimentosDosJobs`
  (`lib/data/impedimentos-encerramento.ts`), que `encerrarJob` passou a usar
  também. Subtítulo do card: "Seus jobs abertos sem nenhuma pendência de
  produção".
- **"Jobs com faturamento próximo"** (home e filtro): o job com faturamento
  previsto zero saiu.
- **Conferido:** JOB-0047 (Interno, Always On, TES-0001/26) aberto, marcado
  pelo "Concluir PPs", listado no filtro e contado no card (2, com o
  JOB-0043), encerrado → **Finalizado** direto, sem envio.

## ⚠️ Nota de 2026-09-25 (2) — a calha da planilha do job só remede quando as linhas mudam (decisão 105 §7)

- `job-item-realizado-table.tsx`: `usePosicoesDaCalha` passou a depender da
  estrutura das linhas (ids, grupo aberto ou recolhido), não do array de
  grupos, que chega novo a cada render. Conferido no JOB-0032 que PPs, BV e
  a pílula dividida BV | PP seguem alinhados, inclusive ao recolher e
  expandir todos.

## ⚠️ Nota de 2026-09-25 (3) — "Jobs pendentes de envio para faturamento" (decisão 105 §8)

- **Home do administrador:** o card "Jobs com faturamento próximo" virou
  "Jobs pendentes de envio para faturamento" (empresa inteira). **Home do
  GP:** um card só com esse nome, no lugar de "prontos pra enviar" e de
  "faturamento próximo", nos jobs em que ele é o GP responsável.
- Pendente = aberto ou encerrado, faturamento previsto > 0 e sem
  `faturamento_enviado_em` (`pendentesDeEnvioQuery`). Filtro
  `/jobs?filtro=faturamento_pendente`; os links antigos caem nele.
- A lista abre em "Meus" com `meus=1`, em "Todos" com filtro sem `meus=1`, e
  no padrão sem filtro (`JobsList.meusInicial`).

---

## ⚠️ Nota de 2026-09-27 — botão Voltar (decisão 108)

- **Página do job e agregada de Jobs:** o voltar da faixa virou o botão
  contornado "Voltar", com o destino num balão. Ele leva à página de onde
  a pessoa entrou no projeto: do job aberto pelo orçamento, volta ao
  orçamento; trocar de job ou abrir a agregada pela faixa não muda isso
  (as abas da faixa não contam como página anterior). O `?from=jobs`
  ficou só para escolher a reserva (sem página anterior: `/jobs` com ele,
  o orçamento sem ele).
- **Errata com alteração não registrada** pergunta "Sair sem registrar a
  errata?" antes de sair pelo voltar ou pelas abas da faixa. O rascunho só
  vive na memória da tela e se perdia sem aviso.
- **`JobRealizadoSection`** ganhou `confirmarSaidaParaOrcamento`
  (obrigatória): no financeiro, "Ver versão aprovada" pede confirmação de
  saída de módulo. Na produção passa `false` e nada muda.
- **Ficha do job:** no financeiro, o link "Projeto" de job sem projeto do
  financeiro (vai para `/orcamentos/…`) também pede a confirmação.

## ⚠️ Nota de 2026-09-28 — "Categoria · Serviço" do job na fila mostra a categoria do orçamento

- **O defeito:** na página do job (`/jobs/[jobId]`), o campo "Categoria ·
  Serviço" da aba Informações mostrava só o serviço enquanto o job não
  tinha sido aberto (JOB-0051 · Teste 2 mostrava "Ativação" em vez de
  "Evento · Ativação"). A categoria vinha só de `jobs.categoria_id`, que
  o financeiro grava na abertura; o serviço já caía no do orçamento
  (decisão 055), a categoria não.
- **A correção:** a ficha usa `jobs.categoria_id` e, sem ele, a categoria
  do orçamento — a mesma regra da aba Informações da abertura (decisão
  111). `carregarDetalheDoJob` já embutia a categoria do orçamento para o
  `modelo_planilha`; o embed passou a trazer também o `nome`. Nenhuma
  consulta nova.
- **Job aberto não muda:** a abertura exige categoria
  (`abertura-financeiro.ts`), e a gravada no job vem antes do fallback.
  Em 28/09 os 13 jobs abertos ou finalizados tinham categoria gravada.
- **Quem passa a mostrar a categoria do orçamento:** aguardando abertura,
  devolvido pelo financeiro e cancelado antes da abertura. Os três já
  mostravam o serviço do orçamento.
- **Fora desta correção:** a página do job no financeiro
  (`/financeiro/jobs/[jobId]`) lê só `jobs.categoria_id`. Lá o aguardando
  abertura redireciona para a abertura, mas o devolvido e o cancelado
  antes da abertura continuam sem categoria. **Resolvido pela decisão 113,
  no mesmo dia:** os dois não abrem mais a página do financeiro.

## ⚠️ Nota de 2026-09-28 — o cancelado antes da abertura volta a ser só orçamento (decisão 113)

- **O job cancelado antes da abertura some da produção.** A linha fica no
  banco, com o código queimado; o orçamento já voltava a "aprovado" no
  cancelamento (decisão 057). "Antes da abertura" é sem
  `data_abertura_financeiro`: `jobCanceladoAntesDaAbertura` e
  `FILTRO_SEM_CANCELADO_ANTES_DA_ABERTURA`, em `lib/types.ts`.
- **Lista de Jobs:** sai da lista, da busca, das contagens e do total do
  projeto (18 jobs em vez de 23 em 28/09). A opção "Cancelado" saiu do
  filtro de status. O devolvido continua na lista: ele é da produção, que
  revisa e reenvia.
- **Página do job:** o link para um cancelado antes da abertura leva ao
  orçamento (`/orcamentos/[projetoId]/[orcId]`). Conferido com o JOB-0050,
  que caiu no TES-0002/26-02 com "Ver job JOB-0051".
- **"Jobs do projeto" na ficha** (`carregarDetalheDoJob`): o cancelado sai
  da consulta. A ficha do JOB-0051 passou de 4 para 3 jobs.
- **Fio de PPs do job** (`montarThreadChatPPs`): a PP cancelada que nunca
  foi enviada ao financeiro não gera mais card — o fio é a conversa com o
  financeiro. O do JOB-0040 ficou vazio (a PP-00092 nunca foi enviada).
- **Coluna Save da versão** (`saveDaVersao`): o consumidor resolvido pelo
  orçamento pula o cancelado; antes, pegava o primeiro job do orçamento.
  Sem consumo nessa situação em 28/09, então o caminho não foi exercitado
  em tela.
- **Home** do GP, do produtor e do freelancer: "Mensagens no chat" e "PPs
  emitidas por mim" deixam de contar o job cancelado antes da abertura
  (`lib/home/carregar.ts`, código do Antonio, mudança autorizada pelo
  Tiago). Conferido por rota temporária com as funções reais: 1 mensagem
  na home do freelancer e 11 PPs emitidas no mês na do produtor, como no
  banco; o formato da contagem do GP achou a 1 mensagem do projeto do
  JOB-0025 sem erro; e o mesmo filtro no embed tirou exatamente os 40 itens
  dos jobs cancelados (309 → 269).
- **Ficou de fora:** a exportação `/api/jobs/[jobId]/export` não confere o
  status.

## ⚠️ Nota de 2026-09-25 — a coluna Save nasce recolhida (decisão 107)

- **Planilha interna do job:** a coluna Save nasce recolhida na alça
  lateral. Só abre sozinha quando alguma linha do job gera ou consome save
  (ou tem recusa de save ainda não retirada).
- **Saiu o gatilho do saldo do cliente:** ter crédito disponível em outros
  jobs do cliente não abre mais a coluna. Quem quer criar o primeiro save
  abre pela alça ou pelo menu "Exibir".
- A agregada de jobs já seguia essa regra; o financeiro, que forçava a
  coluna sempre aberta, passou a segui-la também (ver `HANDOFF_FINANCEIRO`).

## ⚠️ Nota de 2026-09-28 (2) — quebra das PPs no painel, linha do tempo, PDF único e Dt. Pagamento (decisão 112)

- **Painel "Destrinchar realizado"** (`realizado/painel-pps-item.tsx`):
  cada PP em duas linhas — código, fornecedor e situação em cima (na PP
  ainda no job, o botão "Enviar ao financeiro" no lugar da situação);
  R$ Unit., QT, D/M e Total embaixo, com os botões na mesma linha, em
  colunas de largura fixa. O aviso de NF e o "Preste contas na aba de PPs"
  vão para uma terceira linha, quando existem. Fundo branco, sem a cor do
  REALIZADO. O painel foi de 430 para 500 px; os cartões do topo ganharam
  a conta do planejado e quantas PPs o item tem. `PPDoItem` ganhou
  `valorUnitario`, `quantidade` e `diasMeses` obrigatórios.
- **Ficha da PP** (`pps/ver-pp-drawer.tsx`): a linha do tempo saiu da
  faixa fixa acima do rodapé e é a última seção do formulário, rolando
  com ele.
- **PDF** (`lib/pdf/pedido-compra.ts`, `realizado/actions-pp.ts`): um
  documento só por PP (ver a nota ⚠️ da entrega 34). Emissão, edição da
  gerada e reenvio sobem um arquivo e gravam o mesmo caminho em todas as
  parcelas; edição e reenvio apagam os documentos por parcela que sobraram.
- **Aba "Pedidos de Produção"** (`pps/job-pps-section.tsx`): "Prazo" saiu
  e entrou **"Dt. Pagamento"** — paga: o dia em que foi paga; aprovada e
  ainda não paga: a data programada pelo financeiro (a atual, se ele
  repactuou); antes da aprovação: "—".
- **Nenhuma consulta nova, nenhuma migration.**
- **Teste:** PP-00092 gerada no JOB-0040 (TES-0001/26) com duas parcelas,
  editada para três e cancelada pela tela no fim. O reenvio de PP
  rejeitada não foi exercitado ao vivo (detalhes na decisão 112, §4).

## ⚠️ Nota de 2026-09-28 (3) — o código do job vira [SIGLA]-[SEQ]/[AA] (decisão 114)

**No ar desde 28/09/2026:** migration `20260928200001` (destrutiva)
aplicada na hora combinada com a frente do Antonio, junto da
`20260928200002`, que troca os códigos de projeto (ver HANDOFF_ORCAMENTO);
código publicado logo depois (`3305751`).

- **Formato novo:** `AMB-1006/26` — sigla atual do cliente, sequencial por
  sigla e ano, ano da criação do job. Em 2026 começa em 1001 (o outro
  sistema da agência usa o mesmo formato abaixo do milhar); de 2027 em
  diante, 0001.
- **Os 23 jobs existentes** trocam de código na ordem de criação; o
  `JOB-NNNN` fica em `jobs.codigo_anterior`, aparece na ficha como "Código
  anterior" e continua achando o job na busca da lista de Jobs.
- **Ordem:** a lista de Jobs, a visão agregada e os irmãos da ficha passam a
  ordenar pela criação, não pelo código.
- **Prévia do código** no envio para abertura: sigla do cliente e ano de
  hoje.

## ⚠️ Nota de 2026-09-28 (4) — a troca de status solta do job saiu (revisão da decisão 020)

- **O que era:** `atualizarStatusJob` (`jobs/actions.ts`) aceitava
  `aberto → cancelado` com o gate `jobs.editar_metadata` (administrador,
  GP, produtor) e sem conferir nada. Nenhuma tela a chamava desde 08/09
  (057), mas a Server Action estava exportada e respondia pelo console.
- **O que mudou:** a action e a tabela `JOB_STATUS_TRANSICOES`
  (`lib/types.ts`) foram removidas, junto com o `transicoes` que o
  `carregar-detalhe.ts` ainda calculava sem ninguém usar e o import morto
  do `page.tsx`.
- **O que continua:** o "Cancelar envio" do orçamento
  (`cancelarEnvioParaAbertura`) na pré-abertura; `rejeitarAberturaJob` no
  financeiro. Depois da abertura, nenhum caminho cancela job — a tela do
  financeiro, quando vier, traz action própria.
- **Ainda aberto:** o PATCH direto em `jobs.status` pela API do Supabase
  (RLS `jobs_modify`). A guarda preparada em `feat/travas-escrita-direta`
  aceita `aberto → cancelado` para GP e produtor e precisa desse ajuste
  antes de aplicar. ⚠️ Fechado no mesmo dia — ver a nota ⚠️ de
  2026-09-28 (6).
- **Nenhuma consulta nova, nenhuma migration.** `tsc` e `lint` limpos.

## ⚠️ Nota de 2026-09-28 (5) — a produção vê as Alterações do Financeiro (decisão 115)

- **O financeiro passou a editar o orçado** do job, na Planilha Interna
  dele: R$ Unit., QT e D/M, sem aprovação e sem revisão da abertura, desde
  a conferência na abertura até a primeira nota emitida ou o encerramento
  do job. No
  serviço Interno o planejado acompanha o orçado, como na errata; a curva
  de desembolso não. A planilha da produção não muda:
  segue só com o "Realizar errata", e a errata continua valendo sobre os
  valores novos.
- **Card "Alterações do Financeiro"** na aba Informações do Job, abaixo do
  de Erratas, só depois da primeira alteração: data, hora, motivo, autor e
  o antes → depois de cada item, com os efeitos no faturamento previsto e
  no valor do job.
- **Card no fio da Comunicação**, "Orçado alterado pelo financeiro ·
  dd/mm/aaaa", que conta como não lido para quem não fez a alteração.
- O valor do job e o faturamento previsto do cabeçalho mudam na hora. O
  "atual" do card de Erratas já inclui a alteração do financeiro.
- **Código:** `JobItemRealizadoTable` ganhou `modoDaEdicao` (`"errata"` ou
  `"financeiro"`), e `JobRealizadoSection` recebe `edicaoDoFinanceiro` —
  `null` na produção e na fila de abertura.

## ⚠️ Nota de 2026-09-29 — o envio para faturamento vira notas fiscais (decisão 123)

**Isto revoga "cada parcela vira uma nota própria" do envio para faturamento.**

- **Pop-up em duas colunas** no lugar do drawer (`enviar-faturamento-dialog.tsx`;
  o `enviar-faturamento-drawer.tsx` saiu). À esquerda, as notas fiscais: CNPJ
  do cliente (livre, nasce com o do cadastro), valor, vencimento ou parcelas
  (1× 2× 3× 6×, vencimentos da MESMA nota), CNAE sugerido e descritivo, os
  dois opcionais. À direita, fixos: valor total travado, a divisão entre as
  notas, número e anexos da PO (vários, PDF ou imagem, até 10 MB), portal e
  os contatos de cobrança.
- **Todas as notas se digitam** (D6); o envio só sai quando a soma bate com
  o total. O rodapé diz o que falta.
- **Contatos de cobrança** vêm da abertura, com selo "Da abertura",
  "Alterado" ou "Novo"; o que mudar no envio passa a ser a lista do job, e
  a auditoria guarda o antes e o depois.
- **A barra do job** diz "N notas fiscais, 1º vencimento em …", e o "Ver
  envio" mostra cada nota e abre os anexos.
- **Mensal (078):** o mesmo formulário, com o valor do mês e o vencimento em
  branco.

## ⚠️ Nota de 2026-09-28 (6) — o status do job só muda pelo sistema (decisão 117)

- **No ar:** migration `20260928400001` — guarda em `jobs`, no envio para
  faturamento e nas parcelas; INSERT/UPDATE direto de notas revogado. É a
  preparada em 22/09 (`feat/travas-escrita-direta`), revista: sem
  `aberto → cancelado`, e o UPDATE do envio virou guarda de papel
  (administrador e financeiro) por causa da 115.
- **Nada muda no app.** Cada transição de status continua na sua action;
  a guarda recusa a mesma escrita feita por fora, pela API.
- **Conferido antes de aplicar:** `scripts/conferir-travas-escrita-direta.sql`,
  34 casos numa transação desfeita — 14 escritas do app passam, 20 ataques
  são recusados. Repetir quando mudar papel, transição ou quem escreve em
  `jobs`, envio ou nota.

## ⚠️ Nota de 2026-09-29 — o código do orçamento sai do job (decisão 121)

- **Ficha do job:** o "Orçamento aprovado" mostra só o rótulo da versão
  ("Teste 1 - V1", que já traz o nome). `OrigemDaFicha.orcamentoCodigo`
  saiu, também das duas telas do financeiro que usam a ficha.
- **Card de abertura no chat:** "Criado a partir do orçamento “Teste 1” ·
  v1". `DadosAberturaChat.orcamentoCodigo` virou `orcamentoNome`.
- **PDF da PP** (`lib/pdf/pedido-compra.ts`): "Job: TES-1008/26" no lugar de
  "Orçamento: TES-P002/26-01". O `carregarContextoPdf` não lê mais o
  orçamento, e o job do `actions-pp.ts` agora carrega `codigo`.

## ⚠️ Nota de 2026-09-29 (3) — o código antigo sai do sistema, e a PP mostra só o código do job (decisão 126)

- **PDF da PP:** a linha "Projeto" saiu. A coluna da direita do cabeçalho
  fica com Emissão e Job. `Dados.projeto` é só `{ campanha }`, e o
  `carregarContextoPdf` não lê mais o código do projeto.
- **As 47 PPs existentes foram refeitas** com o modelo de hoje: mesmo
  número, mesma data de emissão, mesma foto bancária. PP-00040 e PP-00091,
  que tinham um PDF por parcela, viraram documento único com a tabela das
  parcelas. Os scripts estão em `scripts/rastros-codigo-anterior/`.
- **Ficha do job:** o "Código anterior" saiu, com `JobDaFicha.codigoAnterior`,
  nas três telas que usam a ficha.
- **Lista de Jobs:** a busca acha só pelo código atual.
- **`jobs.codigo_anterior`** foi esvaziado (migration `20260929700001`) e saiu
  do tipo `Job`. A coluna saiu do banco no mesmo dia (migration
  `20260929700002`, com o índice `idx_jobs_codigo_anterior`).
- O descritivo do TES-1003/26 citava o "JOB-0032"; agora cita o
  "TES-1001/26".

## ⚠️ Nota de 2026-09-29 (4) — a PP pode pagar por outra chave PIX ou outra conta (decisão 127)

- **Formulário da PP** (gerar, editar a gerada, corrigir a rejeitada): abaixo
  do fornecedor, "Pagamento *" com o seletor Cadastro do fornecedor / Outro
  PIX / Outra conta (`realizado/pagamento-da-pp-field.tsx`). No cadastro, uma
  linha com o PIX ou a conta que vale; "Outro" abre o meio e o motivo, sem
  texto de apoio. Trocar de fornecedor volta para o cadastro. Verba não tem
  o campo.
- **A foto da PP é o cadastro com só o meio trocado**, e o PDF sai igual ao
  de sempre, só com a chave (ou a conta) escolhida. O cadastro do fornecedor
  não muda.
- **Ficha da PP** (`ver-pp-drawer.tsx`): três linhas abaixo do fornecedor —
  "Fora do cadastro", a chave inteira, o motivo.
- **O asterisco da 067** passa a ignorar o meio trocado.
- `PedidoCompraNaLista.pagamento_fora_do_cadastro` (obrigatório) e as quatro
  colunas novas em `PedidoCompra`. Migration `20260929980001`.

## ⚠️ Nota de 2026-10-01 — qualquer GP mexe em qualquer job; o produtor gera PP e não envia (decisão 136, parte 1)

- A planilha do job (errata, BV, confirmar BV, concluir PPs) deixa de ser
  só do GP responsável: vale para **qualquer GP** e o administrador. O
  produtor continua fora de errata e BV, como na prática já era.
- **PP:** gerar, editar e cancelar a PP ainda não enviada vale também para o
  **produtor**; enviar e reenviar ao financeiro é de GP e administrador
  (recurso novo `jobs.enviar_pp`). O produtor vê o envio fechado no painel
  do item com "Só o GP envia PP ao financeiro", e cancela só a PP gerada.
- **Prestação de contas da verba:** o responsável pela verba, qualquer GP
  ou o administrador (migration `20261001400001`).
- O que diz "Apenas o responsável do job ou admin pode gerar PP" saiu do
  servidor; a trava agora é de papel, nas mesmas actions.
- Substitui o §5 da decisão 135. Registro de quem fez cada envio e as telas
  do financeiro vêm nas partes 2 a 4 da decisão 136.

## ⚠️ Nota de 2026-10-01 (2) — job devolvido com data e ficha com as etapas (decisão 136, parte 2)

- O aviso do job devolvido mostra "Devolvido pelo Financeiro em …" acima da
  justificativa (`jobs.devolvido_em`).
- A ficha "Informações do Job" lista as etapas com data, hora e autor: envio
  para abertura (o último, no reenvio), abertura, envio para faturamento e
  encerramento. A mesma ficha aparece no financeiro.
- Confirmar o BV grava quem confirmou (`itens_bv.confirmado_por/em`), que o
  financeiro vê no Faturamento.
- Ver decisão 136, §3.1.

## ⚠️ Nota de 2026-10-01 (3) — cada envio e reenvio de PP fica registrado (decisão 136, parte 3)

- Enviar, reenviar, cancelar e prestar contas de uma PP passam a gravar um
  evento em `pedidos_compra_eventos` (por gatilho, sem mudar as actions). O
  financeiro vê quem mandou e quando, e a rejeição não some mais no
  reenvio.
- No chat das PPs, o card da PP dizia "Emitida por" com o nome de quem
  ENVIOU; o rótulo virou "Enviada por".
- A ficha da PP no job (Ver PP) não mudou: continua montada das colunas.
- Ver decisão 136, §3.2.

## ⚠️ Nota de 2026-10-01 (4) — cargo de quem escreveu nos chats (decisão 136, parte 4)

- O balão das mensagens mostra "Nome · Cargo" na Comunicação do job e no
  chat das PPs. A área ("Produção"/"Financeiro") continua ao lado da hora.
- O cargo é gravado no envio por gatilho (`jobs_mensagens.autor_papel`,
  migration `20261001400004`); quem muda de papel depois não reescreve o que
  já escreveu. As mensagens antigas receberam o cargo atual do autor.
- Ver decisão 136, §3.3. Com esta parte a decisão 136 está entregue.

## ⚠️ Nota de 2026-10-01 (5) — linha do tempo do "Ver PP" pelos eventos (decisão 136, parte 5)

- A ficha "Ver PP" (planilha → PPs do item → Ver formulário) mostra um
  passo por evento: rejeições e reenvios ficam, com a justificativa e o
  ponto vermelho. O que o financeiro fez aparece sem o nome; o que a
  produção fez, com o nome.
- Urgência e pagamento fora do cadastro não entram nessa linha do tempo.
- `PedidoCompraNaLista.eventos` vem de `carregar-detalhe.ts`. Ver decisão
  136, §3.4.

## ⚠️ Nota de 2026-10-01 (6) — o percentual de cada parcela da PP (decisão 138)

- No "Gerar Pedido de Produção" (e na edição da PP gerada), cada parcela
  mostra **Vencimento · % do total · Valor (R$)**. Digitar o % refaz o
  R$ e vice-versa. A **última parcela é travada** e é sempre o que falta
  das anteriores, então a soma não sai de 100%; se as anteriores passam
  de 100%, o "Gerar" é barrado. Link "Dividir igualmente" no rodapé.
- Mudar R$ Unit., QT ou D/M mantém o % de cada parcela; mudar o prazo
  mantém a divisão. Antes, os dois voltavam à divisão igual.
- A PP grava só o R$; ao reabrir, o % se refaz do valor gravado. PDF e
  financeiro não mostram o %.
- **Reenvio da PP rejeitada:** se a correção muda o total, cada parcela
  mantém a sua proporção (30/70 de R$ 1.000 → R$ 1.200 grava 360 + 840).
  Antes redividia em partes iguais.
- Componente novo: `realizado/parcelas-da-pp.tsx`. Ver decisão 138.

## ⚠️ Nota de 2026-10-05 — parcelas da PP antes do valor (decisão 138, §7)

- Com R$ Unit., QT ou D/M vazio, o R$ de cada parcela fica travado em "—"
  e o bloco pede o trio; o % continua escolhível e vira R$ quando o trio é
  preenchido. Antes o R$ era digitável com a PP em R$ 0, e a última
  parcela ficava negativa (0 − o digitado) sem erro.
- A trava do "Gerar" também olha o R$: última parcela com R$ zerado ou
  negativo, ou outra com R$ zerado, barra. `problemaDasParcelas(parcelas,
  valorPP)` ganhou o segundo argumento.

## ⚠️ Nota de 2026-10-14 — sair do % da parcela não mexe mais no R$ (decisão 138, §8)

- Clicar no % de uma parcela e sair sem digitar refazia o R$ pelo %
  arredondado: R$ 6.000 em 3 virava 1.999,80 / 2.000,00 / 2.000,20, e um
  R$ 2.500,00 digitado (41,67%) virava 2.500,20, com a última absorvendo a
  diferença. A soma seguia fechando, então nada ficava vermelho.
- Agora o R$ só se refaz quando o número do % muda (`mudarPercentual` em
  `realizado/parcelas-da-pp.tsx`). O "33,5" continua virando "33,50" ao
  sair. Conferido no TES-1001/26 sem gerar PP.

## ⚠️ Nota de 2026-10-03 — "Meus" da lista de jobs inclui o produtor (decisão 036)

- O "Meus" de `/jobs` era só `jobs.responsavel_id` (o GP), e o produtor
  abria a lista vazia. Agora o job é "meu" se sou o GP **ou** o produtor.
- `page.tsx` passou a ler `produtor_id`; `JobRow.produtor_id` é obrigatório.
- Estado vazio em "Meus": "Você não é GP nem produtor de nenhum job que
  combine com os filtros."
- "Todos" conferido logado como administrador, GP e produtor: os mesmos 32
  jobs. Ver a nota de 03/10/2026 na decisão 036.

## ⚠️ Nota de 2026-10-03 (2) — o freelancer vê só os jobs da Equipe (decisão 036)

- A RLS de `jobs` e `pedidos_compra` deixava o freelancer ler tudo das
  empresas dele; agora só os jobs e PPs dos projetos em que está na
  Equipe. Ver a nota de 03/10/2026 na decisão 036.
- `/jobs`: freelancer sem Equipe vê "Nenhum job nos projetos da sua
  equipe" no lugar de "Nenhum job criado ainda".

## ⚠️ Nota de 2026-10-05 (2) — lista de jobs sem a coluna Projeto, em grade fixa e com teto de duas linhas (decisão 036)

- Em "Todos", os textos longos de Marca, Cliente e Responsável (razão
  social inteira, nome completo) alargavam as colunas. A tabela ia a
  ~2200 px, e Início, Valor total e Status saíam da tela.
- A coluna **Projeto saiu**, porque já está na faixa do grupo. O
  **Cliente ficou**. A faixa agora cobre 11 colunas.
- **Grade fixa** (`table-fixed` + `colgroup` em `ColunasDaLista`). O Nome
  fica com ~272 px, e a largura mínima é 1500 px.
- Nome, Marca, Cliente e Responsável quebram **até duas linhas**. O resto
  vira "…", com o texto inteiro ao passar o mouse (`TruncateTooltip` com
  `linhas={2}`).
- O código do job não quebra mais no hífen.
- Conferido logado em 1838 px: "Meus" e "Todos" sem rolagem horizontal, e
  nenhuma linha com mais de duas linhas. Números e larguras na nota de
  05/10/2026 da decisão 036.

## ⚠️ Nota de 2026-10-06 — o freelancer gera PP e não envia (revisão da decisão 136, §7)

- Uma freelancer da produção não via a coluna "Gerar PP" na Planilha
  Interna do job que a produtora via. Era a regra: `jobs.emitir_pp` e
  `jobs.cancelar_pp` não tinham o freelancer.
- Agora o freelancer **gera, edita e cancela a PP ainda não enviada**, como
  o produtor, e só nos jobs dos projetos em que está na Equipe (a RLS já
  recortava). **Enviar ao financeiro continua com GP e administrador.** No
  painel do item ele vê "Só o GP envia PP ao financeiro".
- Só a matriz de `lib/permissoes.ts` mudou, com o teste junto. Nenhuma
  migration.
- Com o "Gerar PP" vêm também o "Marcar: todas as PPs geradas" do item e o
  "Concluir PPs" do cabeçalho, que seguem a geração, como já era para o
  produtor.
- Testado logado como freelancer de teste no TES-1014/26: a PP-00124 foi
  gerada, ficou com o envio fechado e foi cancelada.
- Pendência registrada na decisão 136, §7: a tela do job mostra ao
  freelancer o orçado e a rentabilidade, que `jobs.ver_restrito` diz que
  ele não vê.

## ⚠️ Nota de 2026-10-07 — a errata não mexe no planejado e cancela a linha (decisão 151, entrega 1)

- O planejado do job passou a ser o da abertura. Na errata o planejado não
  abre em linha nenhuma: a linha nova entra com ele zerado e a existente
  guarda o dela, mesmo com o orçado corrigido. Isso revê a decisão 054.
- "Remover" uma linha que já existia virou **"Cancelar"**: ela fica na
  planilha com o selo "cancelada", o orçado em zero e o planejado da
  abertura; "Reativar" desfaz dentro da mesma errata. A linha criada na
  própria errata continua com "Remover".
- A linha cancelada não recebe PP, BV nem save, não entra em errata de
  novo, e as PPs dela ficam dadas por concluídas. A calha mostra
  "Cancelada".
- Histórico com a ação nova `cancelada`; as remoções antigas continuam
  "Removida". Migrations `20261007100001` e `20261007100002`.
- Testado no TES-1002/26 (dezembro). A revisão da abertura desse job ficou
  pendente porque faltavam as datas dos recolhimentos de impostos.
  ⚠️ 08/10/2026: registrada pela tela, com a regra do Tiago de usar o mês
  seguinte ao faturamento de cada parcela (30/10, 30/11 e 30/12/2026;
  impostos na Conta Teste). É a foto nº 7 da abertura.
- A entrega 2 (valor do job dividido entre inicial e atual, Totais e
  rentabilidade planejada pela abertura) está desenhada na própria decisão
  151 (nasceu como 150 e foi renumerada).

## ⚠️ Nota de 2026-10-07 (2) — PP a emitir e a NF com cadastro próprio (decisões 153 e 152)

- O formulário da PP agora salva uma **PP a emitir**: sem código, fora do
  realizado e invisível ao financeiro. Rodapé "Cancelar · Salvar · Gerar
  PP"; "Gerar PP" passa por uma revisão no painel do item antes de dar o
  código.
- **A PP gerada não se edita mais.** Saíram `editarPedidoCompraGerada`,
  `reenviarPedidoCompra` e `pps/editar-pp-drawer.tsx`. O envio ao
  financeiro virou um pop-up no painel com todos os campos obrigatórios.
- **PP rejeitada: "Cancelar e refazer"** (painel do item e aba Pedidos de
  Produção; "Reemitir PP" desde 19/10/2026). Ela é cancelada e volta como PP
  a emitir com os mesmos dados e anexos; a PP nova diz "Substitui a PP-…".
- **Pré-abertura: só PP a emitir.** Isso revê a decisão 056 (gerar PP na
  pré-abertura).
- Painel do item: "Em PPs a emitir" ao lado de "Em PPs emitidas", e a seção
  "PPs a emitir" com Gerar, Editar e Excluir.
- Anexo do tipo NF pede número, emissão, valor e CNPJ tomador; a mesma NF
  pode cobrir mais de uma PP (link "Esta NF também cobre outra PP"), e a NF
  que já existe em outra PP vem travada (decisão 152).
- Tabelas `pedidos_compra_a_emitir` e `pedidos_compra_a_emitir_anexos`;
  migrations `20261007300001` a `20261007300003`.
- Testado no TES-1014/26 (PP-00129 a PP-00131). A conferência lado a lado na
  produção é a entrega 3 da decisão 153, por fazer.

## ⚠️ Nota de 2026-10-07 (2) — o valor do job dividido entre inicial e atual (decisão 151, entrega 2)

- Quando uma errata muda o valor do job depois da abertura, o cabeçalho do
  job (produção e financeiro) se divide: "Valor do job · inicial" na linha
  do planejado — base do resultado planejado — e "Valor do job · atual" na
  do realizado. Errata que não muda o valor mantém o card de hoje.
- O card de Totais acompanha na ótica Planejada (valor, impostos,
  honorários e orçado da abertura). O card de um mês do modelo mensal fica
  como era.
- A RENTAB. planejada da planilha (grupo, item e rodapé) usa o orçado da
  abertura de cada linha; zero na linha criada por errata.
- Sem migration: a foto da abertura sai da versão aprovada
  (`lib/calculos/abertura-do-job.ts`) e reproduz o `valor_job_abertura` de
  todos os jobs abertos.
- A linha que vira save depois da abertura continua contando no planejado
  (resposta do Tiago no mesmo dia): ela mostra o planejado de antes do
  save e entra na conta. A que já era save na abertura segue fora.

## ⚠️ Nota de 2026-10-07 (3) — PP a emitir trava o encerramento e sai com a errata (decisão 153)

- **PP a emitir trava o encerramento** (resposta do Tiago). Entrou em
  `impedimentosDosJobs` como `ppsAEmitir` — vale para o envio para
  encerramento, o card da home do GP e o filtro da lista de jobs — e no
  `FechamentoDoJob` (barra e diálogo).
- **A errata que cancela a linha exclui a PP a emitir dela**: gatilho
  `trg_jio_cancelada_exclui_pp_a_emitir` (migration `20261007300004`) na
  passagem para cancelada. Linha com PP gerada continua sem poder ser
  cancelada (`barrarCancelamento`, como já era). A errata em si não mudou.
- A calha da planilha mostrando a PP a emitir está em protótipo.

## ⚠️ Nota de 2026-10-07 (4) — a parte da NF vai até o valor da PP; "Corrigir a NF" na PP em avaliação (revisão da decisão 152)

- **Origem:** a produção usou a NF 19 (R$ 450) em duas PPs, R$ 250 e R$ 200.
  A primeira foi enviada com a nota inteira como parte (sem o clique em
  "Esta NF também cobre outra PP"), e a segunda não enviava. A parte da
  PP-00138 foi corrigida no banco, com autorização do Tiago.
- **Regra nova:** a parte da NF numa PP vai até o valor da PP. Nota maior
  que a PP abre "Valor nesta PP" sozinho com o valor da PP, e o link "Esta
  NF é só desta PP" some. Passar do valor da PP barra o envio na tela e no
  banco; antes era só aviso amarelo.
- **Nota já em outra PP:** o campo vem com o que sobra da nota. Pedir mais
  barra antes do clique ("Da NF … sobram R$ … para esta PP") com o atalho
  "Corrigir a PP-…", que abre a correção da outra PP por cima do envio.
- **Botão "Corrigir a NF"** (ícone de folha com lápis) na PP em avaliação do
  painel do item, para GP, administrador e financeiro
  (`jobs.corrigir_nf_pp`, prop `papelCorrigeNf` → `podeCorrigirNf`): a
  parte da PP sempre; os dados da nota enquanto o financeiro não a
  registrou (valem para todas as PPs com ela). Componente
  `realizado/corrigir-nf-da-pp.tsx`; actions `carregarNfsDaPPParaCorrigir` e
  `corrigirNfsDaPP` em `actions-notas-da-pp.ts`.
- **Histórico:** evento `nf_corrigida` com o que mudou, na PP corrigida e
  nas outras com a mesma nota; aparece na linha do tempo do "Ver
  formulário".
- Migrations `20261007300006` a `20261007300008`. Testado no TES-1014/26
  (PP-00142 e PP-00143, NF 9019).
- ⚠️ Mesmo dia, achado na demonstração: corrigida a nota pelo atalho
  "Corrigir a PP-…", o envio continuava mostrando o CNPJ (e a data e o
  valor) antigos, porque `NfDoAnexo` só relia a nota quando o id dela
  mudava. A chave agora inclui emissão, valor e tomador. O banco já gravava
  o certo (`ligar_notas_fiscais_da_pp` usa os dados da nota); era só a tela.

## ⚠️ Nota de 2026-10-07 (5) — o CNPJ da PP separado da empresa gerencial (decisão 156)

- **"Empresa emissora" do formulário da PP agora é o CNPJ** (os CNPJs ativos
  do cadastro de impostos: California, GoCrazy, Hitlab), não a empresa
  gerencial. É o que sai no PDF, vem como tomador da NF e confere a nota
  (`pedidos_compra.estabelecimento_id`).
- **A empresa gerencial é a do job**: não se escolhe; aparece embaixo do
  campo. A geração grava a do job.
- **O CNPJ vem pela regional** (`fiscal_cnpj_da_pp_por_regional`, SS →
  GoCrazy), senão pela gerencial (Hitlab → Hitlab), senão pela principal.
  Prop `cnpjPadraoDaPP` (carregar-detalhe → seção → tabela → formulário e
  painel). Regra em `lib/fiscal/cnpj-da-pp.ts`, com teste.
- **Nota em outro CNPJ**: aviso vermelho na NF e pop-up "Enviar com a nota
  em outro CNPJ?" no envio (`confirmarTomadorDiferente`, 4º parâmetro de
  `enviarPedidoCompraAoFinanceiro`); o servidor devolve `tomadorDiferente`
  sem a confirmação.
- A revisão e o "Ver formulário" mostram o CNPJ. A correção da NF compara
  com o CNPJ da PP.
- Migration `20261007300009`. Testado no AMB-1026/26 (só leitura) e no
  TES-1014/26 (PP-00146).

## ⚠️ Nota de 2026-10-07 (6) — prazo de envio da PP e "Atualizar vencimento" (decisão 157)

- **Data-limite de envio = dia 08/20 do calendário − 15 dias corridos**; em
  sábado, domingo ou feriado nacional do cadastro, volta ao dia útil
  anterior. Em 07/10/2026 a primeira janela possível é 08/11 (paga 09/11,
  envio até 23/10).
- **Formulário da PP:** o calendário só acende janela com envio aberto, o
  prazo sugerido é a primeira delas e aparece "Envio ao financeiro até …".
  Data salva que perdeu o prazo ainda salva, mas não gera.
- **Servidor:** salvar a PP a emitir, gerar e enviar ao financeiro checam o
  prazo (`erroDoPrazoDeEnvio`; envio recusado grava `acao_negada`,
  `prazo_de_envio_encerrado`). Só o 1º vencimento conta.
- **PP gerada antes de 08/10/2026 passa como está**
  (`INICIO_DO_PRAZO_DE_ENVIO`).
- **"Atualizar vencimento"** no cartão da PP gerada que perdeu o prazo
  (painel do item): lista das 6 próximas janelas abertas + botão; o
  "Enviar" fica travado até lá. Refaz parcelas (mesma janela, mesmos
  valores) e PDF (emissão original, CNPJ da PP, foto do pagamento);
  auditoria `pedido_compra.vencimento_atualizado`. Action
  `atualizarVencimentoDaPP` (`jobs.emitir_pp`).
- Peças de tela em `realizado/prazo-de-envio-pp.tsx`; regra em
  `lib/calculos/janelas-pagamento.ts`, com teste. Sem migration.
- Testado no TES-1008/26 (PP-00088 → 09/11, PP-00122 → 20/11 e 21/12), com o
  corte antecipado só no servidor local. Em 08/10, a PP a emitir que perdeu o
  prazo, no TES-1001/26 (antecedência subida só no servidor local): aviso no
  cartão, recusa na geração, aviso e trava no formulário, correção para 20/11.

## ⚠️ Nota de 2026-10-08 — os documentos da PP lado a lado na produção (decisão 153, entrega 3)

- No envio ao financeiro, "Ver PP e documentos lado a lado" (ou o olho de um
  cartão) abre o PDF da PP, o documento à vista e a coluna "Documentos e
  dados", como a tela da PP no Contas a Pagar. Dá para preencher tudo e
  enviar dali ("Voltar ao resumo" volta ao pop-up).
- No formulário da PP a emitir, "Ver documentos lado a lado" abre o
  documento e os dados, sem o PDF da PP ("Voltar ao formulário").
- Componente `realizado/conferencia-dos-documentos.tsx`; o painel de
  documento saiu de `pp-tela.tsx` para `components/documentos/painel-documento.tsx`.
  Nova action `signedUrlAnexoAEmitir`. A pergunta do CNPJ (156) e o
  "Corrigir a NF" subiram para z-60.
- Testado no TES-1014/26 (PP-00147). Respostas do Tiago de 08/10: a calha
  da planilha não muda; refazer com a mesma NF segue como está.

## ⚠️ Nota de 2026-10-08 (2) — o "Ver PP" mostra as NFs, e "Visualizar" abre a tela do financeiro (decisões 152 e 136)

- **Ficha "Ver PP"** (`pps/ver-pp-drawer.tsx`, planilha → PPs do item → Ver
  formulário): os anexos viram o cartão do envio, travado — tipo do arquivo
  e, na NF, número, emissão, valor, CNPJ tomador, "Valor nesta PP" e
  "Também na PP-…", com "Registrada pelo financeiro em …" ou "Informada no
  envio…". Nos outros tipos, o número do documento.
- Os dados vêm de `carregarPPParaVisualizar` (`pps/actions-visualizar.ts`),
  chamada ao abrir a ficha, com a consulta e o mapeamento do Contas a Pagar:
  as notas são as do cadastro (o que o financeiro corrige); até a resposta,
  a cópia no anexo. Freelancer: sempre a cópia (não lê o cadastro).
- **"Ver PDF da PP" → "Visualizar"**: abre a `PPTela` do Contas a Pagar com
  `somenteLeitura` (carregada por `next/dynamic` só no clique). Sem rodapé
  de aprovação, NF sem edição, sem a aba Chat (ela exige o
  `ChatPPsProvider`; o `PPDossie` usa `useChatPPsOpcional`), "Origem no job"
  para `/jobs/…`. Fechar e Esc voltam à ficha.
- Rodapé da ficha: "Fechar" à esquerda; "Visualizar" e "Cancelar PP" à
  direita. `VerPPDrawer` ganhou a prop `tomadores` (CNPJs do job, até a
  consulta voltar).
- Testado logado como administrador, no TES-1014/26: PP-00143 (NF 9019 de
  R$ 400, R$ 200 nesta PP, também na PP-00142, em avaliação) e PP-00129 (NF
  9001 registrada, R$ 6.000 de R$ 10.000, e boleto 77); no TES-1008/26,
  PP-00087 (anexo antigo sem tipo, imagem). O Contas a Pagar seguiu igual
  (Chat, NF editável, Rejeitar e "Seguir para a aprovação"). Não testado com
  login de produtor, GP ou freelancer: a RLS foi conferida no banco.

## ⚠️ Nota de 2026-10-08 (3) — o produtor deixa a errata pronta para envio, e o GP a envia (decisão 159)

- O produtor passou a ver **"Realizar errata"**. Na barra da errata o botão
  dele é **"Deixar pronta para envio"**, e a descrição é opcional. Nada
  muda no job até um GP enviar: o orçado, o faturamento previsto e o mural
  do financeiro seguem como estavam.
- A errata pronta aparece numa **faixa no topo da Planilha Interna** (quem
  preparou, quando, resumo, descrição e o valor do job antes e depois) e no
  topo do card de Erratas, com o selo "Pronta para envio". O produtor tem
  "Editar errata" e "Descartar"; o GP, "Revisar e enviar" e "Descartar".
- O GP abre a mesma errata na planilha, pode mexer nela, e o pop-up já
  traz a descrição do produtor para ele corrigir — para o GP ela é
  obrigatória. A errata enviada mostra "· preparada por …" no card.
- Uma errata pronta por job; com ela parada, "Realizar errata" abre ela, e
  o **envio para faturamento fica travado** até ela ser enviada ou
  descartada.
- Registrar errata agora é só do GP e do administrador também no servidor
  e no banco (`jobs.criar_errata` sem o produtor; `registrar_errata_do_job`
  confere o papel). Permissão nova `jobs.preparar_errata`. Tabela nova
  `jobs_erratas_prontas` e coluna `jobs_erratas.preparada_por`, migration
  `20261008600001`.
- Aviso ao GP fora da página do job ficou para a fase de notificações.
- Testado no TES-1014/26 com o Produtor Teste Claude e o administrador
  (registro completo na decisão). Ficou no job a linha "Frete teste 159"
  de R$ 120 e a foto nº 2 da abertura.


## ⚠️ Nota de 2026-10-09 — a PP fica "Pronta para envio", e o GP a envia pela aba Pedidos de Produção (decisão 160)

- O produtor e o freelancer passaram a ter **"Deixar pronta para envio"** no
  painel do item, no lugar do "Enviar ao financeiro" apagado. O botão abre o
  mesmo pop-up do envio, com as mesmas regras (tipo de cada arquivo e dados
  da NF obrigatórios), e grava os documentos sem mandar ao financeiro. A PP
  continua "gerada", com a marca "Pronta para envio · quem · quando"; o botão
  vira "Editar conferência" até o GP enviar. O aviso do painel diz o caminho.
- A **aba Pedidos de Produção** ganhou a trilha só de ícones (enviar, ver
  formulário, cancelar — só os que valem na linha, colados), o olho abrindo a
  PP ao lado dos documentos (a tela do Contas a Pagar em leitura), a marca
  âmbar "Pronta para envio" embaixo do status, o chip de filtro e a contagem
  no cartão. O avião só aparece para GP e administrador, e só na PP gerada
  com arquivo anexado; abre o pop-up já preenchido com o que o produtor
  conferiu.
- **Filtro e ordem pelo título de cada coluna**, como no Excel
  (`components/ui/filtro-de-coluna.tsx`): busca dentro da coluna, lista de
  valores com contagem, árvore de blocos na Origem (a etiqueta do bloco na
  linha filtra), faixa no Valor, barra "Mostrando X de Y". A busca geral
  continua.
- **Pop-up de envio** (aba e painel): "Voltar" no canto esquerdo e
  "Verificar" (a PP e os documentos lado a lado) ao lado do envio, no lugar
  do "Ver PP e documentos lado a lado".
- A ficha "Ver formulário" da PP gerada diz "a PP gerada não se edita mais".
- Banco: `pedidos_compra.pronta_para_envio_em/por` e o gatilho
  `trg_pp_carimba_pronta_para_envio` (só PP gerada; quem e quando pela
  sessão), migration `20261009100001`. Action `deixarPPProntaParaEnvio`.
- Testado no TES-1014/26, no servidor do worktree: o Produtor Teste Claude
  gerou a **PP-00148** (R$ 120, linha "Frete teste 159", arquivo sem tipo),
  bateu na trava "Escolha o tipo…", marcou NF 9160, usou "Verificar" e
  "Editar conferência" e deixou pronta; a aba dele mostrou a marca, sem
  avião. O administrador viu a marca e o avião na aba, o pop-up abriu
  preenchido, passou pelo "tem certeza?" acima do planejado e enviou. No
  banco: em avaliação, enviada pelo administrador, pronta pelo produtor, NF
  ligada ao cadastro no envio. A trava do gatilho foi conferida em transação
  desfeita (PP enviada recusa; autor forjado vira o da sessão). Filtros,
  árvore (EQUIPE/LOGÍSTICA), atalho da etiqueta, olho e ficha conferidos
  como administrador.
- Ficou no TES-1014/26: a PP-00148 em avaliação no financeiro (R$ 120,
  FORNECEDOR TESTE LTDA) e a NF 9160 no cadastro de notas.

## ⚠️ Nota de 2026-10-09 (2) — PP por boleto ou chave aleatória; Empresa emissora antes do fornecedor (decisão 161)

- O campo **Pagamento** do formulário da PP virou `Cadastro do fornecedor |
  Chave aleatória | Boleto` (`pagamento-da-pp-field.tsx`). "Outro PIX" passou
  a aceitar só chave aleatória e mudou de nome; "Outra conta" e o campo
  **Motivo** saíram. Com Boleto, a linha diz "Anexe o boleto abaixo, com o
  tipo Boleto" e os anexos mostram **"Exigidos no envio: NF · Boleto"**
  (`ExigidosNoEnvio`, em `anexos-da-pp.tsx`), também no pop-up de envio.
- O envio ao financeiro e o "Deixar pronta para envio" (decisão 160)
  recusam a PP por boleto sem o anexo do tipo Boleto e sem a nota (NF ou
  recibo) — na tela (`faltaNosAnexosParaEnviar`, que ganhou o parâmetro
  `exigeBoleto`) e no servidor (`faltaNosAnexosDoEnvio`). O campo
  `pagaPorBoleto` atravessa `PPDoItem` e `PPParaEnviar` como obrigatório.
- **Fornecedor marcado "Sem conta nem PIX"**: "Cadastro do fornecedor" fica
  riscado e a PP pede chave aleatória ou boleto; a geração recusa sem um dos
  dois (`finalizarPedidoCompraImpl`). O resumo do cadastro
  (`resumoDoPagamentoDoFornecedor`) devolve `semDadosPagamento`.
- O PDF troca a linha do PIX por **"Pagamento: Boleto"** na PP por boleto
  (`renderizarDocumentoDaPP` → `pagamentoPorBoleto`), na geração e no
  "Atualizar vencimento".
- A **Empresa emissora** subiu para antes do Fornecedor (e do Responsável,
  na verba).
- O "X" do pop-up "Novo fornecedor" e do "Novo veículo" da planilha de mídia
  caía sobre o seletor PJ/PF: o cabeçalho ganhou `pr-14`.
- Testado no TES-1025/26 (PP-00149 por boleto, com o PDF conferido; PP-00150
  por chave aleatória com o ZZ Veículo Teste 150 A marcado), as duas
  canceladas no fim. Detalhes na decisão 161.

## ⚠️ Nota de 2026-10-09 (3) — Cadastro de fornecedor: o dígito da conta faltando não aparecia na tela

- **O caso:** um GP cadastrava fornecedor pelo "Novo fornecedor" da PP com
  PIX completo e a conta digitada com o dígito junto (`número-dígito`), sem nada na casinha
  do dígito. O rodapé dizia "Pronto para criar", o servidor recusava com
  `conta_dv: Dígito da conta obrigatório.` e a tela só mostrava
  "Verifique os campos destacados", sem nada destacado. A única mensagem
  à vista era a da consulta do CNPJ ("Não foi possível consultar o CNPJ
  agora"), e o GP achou que o problema era o CNPJ. A consulta falhava
  porque a BrasilAPI estava fora do ar para CNPJs fora do cache dela
  (HTTP 500, origem `minhareceita.org` em 503) — isso não trava o
  cadastro.
- **Correção** (`fornecedor-form.tsx`, vale também para o pop-up da PP e
  para o veículo de mídia):
  1. Conta começada e incompleta entra no rodapé ("Falta dígito da
     conta.") e trava o botão, como o servidor já fazia — mesmo com o PIX
     preenchido. A regra do servidor não mudou.
  2. O erro do dígito da agência e da conta aparece embaixo da caixa, com
     a moldura vermelha, e a tela rola até ele.
  3. "Número-dígito" digitado inteiro na conta ou na agência se separa ao
     sair do campo: o dígito vai para a casinha, se ela estiver vazia.
  4. Erro do servidor de um campo sem lugar na tela entra no aviso de
     cima, junto do "Verifique os campos destacados".
- Testado em `/fornecedores/novo` e no "Novo fornecedor" da PP do
  TES-1025/26, com o envio forçado pelo console para ver o erro do
  servidor. Nada gravado.
- ⚠️ **Mesmo dia, depois do deploy:** a GP tentou de novo numa aba aberta
  antes da correção e continuou travada (a aba fica presa à versão
  antiga). Agora o sistema avisa quando sai versão nova, e a consulta do
  CNPJ tem o CNPJ.ws de reserva quando a BrasilAPI cai — ver
  [2026-10-09-aviso-de-versao-e-cnpj-reserva.md](2026-10-09-aviso-de-versao-e-cnpj-reserva.md).

## ⚠️ Nota de 2026-10-09 (4) — A errata organiza a planilha: ordem, agrupamento novo, renomeado e o vazio que sai (decisão 162)

- **O pedido:** reordenar os itens da Planilha Interna do job como no
  orçamento (decisão 104) e renomear agrupamentos — **só dentro da
  errata**, que também cria agrupamento e tira o que ficou vazio. Protótipo
  aprovado: https://claude.ai/artifact/Exc6EikwGzVbx9i1ZNry1z.
- **Na errata:** alça (⋮⋮) no recuo do item e Alt + ↑ ↓ (o item troca de
  agrupamento; no mensal, dentro do mês); lápis no nome do agrupamento;
  "Novo grupo" no pé da planilha; o agrupamento que ficou vazio mostra
  "Ele sai quando a errata for confirmada." e sai sozinho. Desfazer volta
  cada passo. Pop-up, barra, histórico e Comunicação mostram "O que muda
  na organização".
- **Errata que só reorganiza** devolve o job ao mural como qualquer
  errata; o financeiro vê "Nenhum valor alterado · itens reorganizados" na
  fila, a caixa "Nenhum valor foi alterado" no Resumo da errata e o aviso
  na revisão da abertura. Demonstração com os componentes reais:
  https://claude.ai/artifact/KATBEZ9Kt9TqpJFWLqomNJ.
- **Banco** (migration `20261009300001`): `jobs_grupos` (os agrupamentos do
  job, copiados da versão; backfill de 361 nos 95 jobs que existiam),
  `jobs_itens_orcado.job_grupo_id` (não nulo) com o gatilho
  `jio_grupo_do_job` mantendo `grupo_id` na âncora da versão (o mês não
  muda), `jobs_erratas.estrutura`, `registrar_errata_do_job` com a
  organização, e as funções de save guardando o nome do job. A versão
  aprovada não muda.
- **Quem lê o agrupamento do job agora:** a página do job (e as telas do
  financeiro que a reusam), a exportação interna, a visão agregada de
  jobs, a conferência da abertura, a conferência de saves e a alteração do
  financeiro (decisão 115).
- Regra num lugar só: `lib/calculos/organizacao-errata.ts` (7 testes:
  `node --import tsx --test lib/calculos/organizacao-errata.test.ts`).

## ⚠️ Nota de 2026-10-09 (5) — Job cancelado sai do módulo de Jobs, antes ou depois da abertura (decisão 163)

- **Por quê:** o ANI-1004/26 foi cancelado depois de aberto (correção
  pontual pelo MCP, nota de 09/10 na decisão 020). O filtro da 113 só
  escondia o cancelado sem `data_abertura_financeiro`, e o 1004 seguia na
  lista com o selo "Cancelado". O cabeçalho do ANI-P005/26 dizia
  "2 JOBS · R$ 720.000,00".
- **Lista de Jobs, página do job, "Jobs do projeto" e home** (mensagens no
  chat e "PPs emitidas por mim"): o filtro passou a ser
  `status <> 'cancelado'`. O link de um job cancelado leva ao orçamento
  dele. A faixa do projeto e a agregada já filtravam assim.
- **Conferido no navegador (servidor do worktree, logado como
  administrador):** o ANI-P005/26 mostra "1 JOB · R$ 540.000,00", só com o
  ANI-1012/26. O link do ANI-1004/26 cai no orçamento ANI-P005/26-01 com o
  selo "Cancelado". A página do ANI-1012/26 não cita o 1004.
- O financeiro não muda: as listas dele já deixavam o cancelado de fora.

## ⚠️ Nota de 2026-10-09 (6) — Verba de Alimentação e Verba de Transporte (decisão 164)

- **Por quê:** a produção adianta verba de alimentação e de transporte a
  quem está no job — colaborador do RH, freela ou, fora do padrão, um
  terceiro. A verba de produção só aceitava um usuário do sistema.
- **Formulário da PP** (`gerar-pp-drawer.tsx` +
  `titular-da-verba-field.tsx`): o switch virou "Verba", com Produção ·
  Alimentação · Transporte ao lado (ligar cai em Produção). Na alimentação e
  no transporte, o campo é **"Titular da verba"**: uma lista só
  (colaboradores do RH e freelas trabalhando, agrupados), carregada quando a
  verba nova aparece (`listarPessoasParaVerba`, pela função
  `pessoas_para_verba`). A caixa "Terceiro (fornecedor)" troca para o campo
  Fornecedor de sempre, com o pagamento do fornecedor. Para a pessoa, sem
  campo de pagamento: o financeiro decide na aprovação.
- **Servidor** (`actions-pp.ts`): `tipo_verba`, `verba_titular_tipo` e
  `verba_titular_id` no schema, com as combinações num `superRefine`;
  `nomeDoTitularDaVerba` confere o titular contra a mesma lista e guarda o
  nome na PP (`verba_titular_nome`); `colunasDaVerba` monta as colunas da
  PP e da PP a emitir. "Cancelar e refazer" e "Atualizar vencimento" levam
  o tipo e o titular.
- **Prestação de contas:** na alimentação e no transporte, administrador,
  GP, produtor ou o freela do job (o titular pode não ter acesso). A
  produção segue como era. Tela (`carregar-detalhe.ts`) e banco
  (`enviar_prestacao_verba`) com a mesma regra.
- **Onde aparece o tipo e o titular:** painel do item e revisão da PP a
  emitir (linha "Verba"), aba de PPs ("Verba de alimentação · Fulano"),
  "Ver PP" (switch "Verba" + tipo, "Titular da verba"), prestação de contas,
  chat de PPs, planilha interna e PDF (layout da verba com "Titular da
  verba"; o terceiro sai no layout do fornecedor com a linha "Natureza").
  Os textos do encerramento dizem "verba" (valem para os três tipos).
- **Banco** (migrations `20261009400001` e `20261009400002`): colunas do
  tipo e do titular em `pedidos_compra` e `pedidos_compra_a_emitir`, CHECKs
  de coerência novas, pagamento fora do cadastro para toda PP com
  fornecedor, tabela `freelas` (provisória, até o RH ter os seus), função
  `pessoas_para_verba` e `enviar_prestacao_verba` nova. A carga dos 69
  freelas foi pelo MCP, fora do repositório (tem CPF).
- **Conferido no navegador (Chrome do Tiago, servidor do worktree, como
  administrador, no TES-1025/26):** a lista do titular traz 280 pessoas
  (211 do RH e 69 freelas) nos dois grupos, e a busca pelo nome social
  acha o freela; a Verba de Alimentação para um freela (PP-00158) e a de
  Transporte para o "Fornecedor Teste" como terceiro (PP-00159) foram
  salvas, revisadas ("Verba" e "Titular da verba" na revisão) e geradas,
  com as colunas certas no banco; o PDF da primeira sai com "Titular da
  verba", "DADOS DO TITULAR DA VERBA", a natureza e "Assinatura do Titular
  da Verba", sem dados bancários; o da segunda, no desenho do fornecedor,
  com os dados bancários e a linha "Natureza". Aba de PPs, "Ver PP" e
  "Visualizar" mostram o tipo e o titular. A verba de produção salva,
  reabre e exclui como antes. O Contas a Pagar do financeiro carrega com as
  colunas novas, e as verbas de produção seguem "Verba de Produção — nome".
- **Não conferido na tela:** a prestação de contas por produtor e freela
  (precisa de verba paga; a regra está na função aplicada) e a parcela
  "Verba — nome" em Títulos a Pagar (não há verba aprovada com parcela
  aberta hoje).
- **Resíduo de teste:** PP-00158 e PP-00159 canceladas no TES-1025/26; o
  freela "ZZ Freela Teste 164" ficou inativo (a PP cancelada aponta para
  ele); a PP a emitir de produção do teste foi excluída.
- ⚠️ **Revisto pela decisão 171 (2026-10-14):** a verba de produção também
  tem titular (lista, terceiro e prestação iguais às outras), e a PP do
  colaborador traz a conta e o PIX do RH. Ver a nota de 2026-10-14.

## ⚠️ Nota de 2026-10-09 (7) — PP travada para fornecedor sem regime ou sem CNAE (decisão 166)

- O formulário da PP (`gerar-pp-drawer.tsx`, no `campoFornecedor` — PP
  comum e verba de um terceiro, decisão 164) pergunta ao servidor o que
  falta no cadastro do fornecedor escolhido
  (`pendenciasDoCadastroDoFornecedor`): na pessoa jurídica, o regime (o
  legado "Lucro Real ou Presumido" conta como falta — até 15/10/2026: pela
  decisão 179 ele volta a ser regime completo, "Lucro Presumido ou Real") e
  o CNAE. Faltando, um
  aviso **vermelho** embaixo do campo diz o quê e aponta o lápis; o lápis
  ganha contorno vermelho e o **"Gerar PP" trava**. O **"Salvar" continua**:
  a PP a emitir espera o cadastro. Relido depois de cada edição do cadastro.
- **GP, produtor e freelancer** (que não editam fornecedor) ganham o lápis
  só com o cadastro pendente: ele abre o cadastro inteiro com só o regime e
  o CNAE editáveis (`somentePendentes` em `NovoFornecedorDialog` e
  `FornecedorForm`), gravados por `completarCadastroFiscalDoFornecedor`.
- No servidor, `gerarPPDaPPAEmitir` recusa com "O cadastro de … está
  incompleto: falta …", que a revisão da PP a emitir mostra. PP já gerada
  não muda de caminho.
- No mesmo dia, o regime dos 31 fornecedores sem regime que tinham PP
  lançada foi preenchido pela consulta do CNPJ (migration `20261009500002`).

## ⚠️ Nota de 2026-10-10 — Filtro e ordem pelo título da coluna na lista de Jobs e na aba PPs (decisão 165)

- **A regra** está na decisão 165: o título da coluna filtra e ordena (o
  cartão da aba PPs), os filtros de cima continuam e valem antes, a lista
  guarda a intenção ("só estes" × "todos menos estes", inclusive o grupo
  inteiro da árvore), e filtros e ordem ficam na aba do navegador, por tela.
  A conta mora em `lib/calculos/filtro-de-coluna.ts` (12 testes:
  `node --import tsx --test lib/calculos/filtro-de-coluna.test.ts`); o
  gancho é `useFiltrosDeColuna` em `components/ui/filtro-de-coluna.tsx`.
- **Lista de Jobs:** os 10 títulos filtram; a faixa do projeto soma só os
  jobs que sobraram, e com ordem pelo título os jobs se ordenam dentro do
  projeto e o projeto sobe com o seu primeiro job. Valor total 136 → 152 px
  (o título com a seta e o funil não cabia). Os Selects de Status, Marca,
  Regional e Empresa ficam (escolha do Tiago).
- **Aba PPs do job:** deixou a conta à mão e passou a usar o gancho. Ganhou a
  intenção guardada, Vencimento e Dt. Pagamento em árvore mês ▸ dia e o
  guardado por job (`contexto` = o job). A etiqueta do bloco na célula
  filtra o bloco INTEIRO (PP nova de um item dele também entra).
- **Conferido no navegador:** Jobs filtrou, ordenou e limpou; no
  TES-1014/26, desmarcar EQUIPE na Origem deixou 4 de 10 linhas e a
  etiqueta LOGÍSTICA marcou só o bloco.

## ⚠️ Nota de 2026-10-10 (2) — O lápis do GP abre o cadastro pendente inteiro, todo editável (revisão da decisão 166)

- A primeira versão da decisão 166 abria, para o GP, o produtor e o
  freelancer, o cadastro do fornecedor pendente com tudo travado menos regime
  e CNAE. O Tiago pediu o cadastro inteiro editável: se eles virem outro erro
  no cadastro, corrigem também.
- O lápis do campo Fornecedor da PP continua aparecendo para eles só com o
  cadastro pendente (sem regime, com o legado ou sem CNAE), e agora abre o
  mesmo formulário do administrador. *(Até 15/10/2026: desde a decisão 177
  o lápis aparece com qualquer cadastro — ver a nota daquele dia.)* O modo `somentePendentes` e a action
  `completarCadastroFiscalDoFornecedor` saíram.
- No servidor, `atualizarComSchema` usa `checarEditarFornecedor`: quem tem
  `cadastros.fornecedores.editar` edita sempre; quem tem só o cadastro rápido
  (`.inline`) edita enquanto o cadastro estiver pendente.
- A trava da PP continua valendo também para a verba de alimentação ou de
  transporte paga a um terceiro — confirmado pelo Tiago.

## ⚠️ Nota de 2026-10-13 — Job da Mídia Off: abre, fatura por mês e encerra com o último envio (decisão 167)

- **O job de Mídia Off existe** (entrega 2 de 4). O envio para abertura
  segue o do Fee e do Always On: período travado, Data Evento "Não se
  aplica", uma data de recebimento por mês com faturamento (até 24 meses).
  O job grava `valor_total`, `faturamento_previsto` e os `_abertura` pela
  conta da mídia, e a cópia (`jobs_itens_orcado`) leva o veículo e a
  veiculação da linha (migration `20261013500001`).
- **Planilha Interna = a planilha da mídia, só leitura** (`PlanilhaMidiaDoJob`,
  modo `doJob` da `PlanilhaMidiaOff`), com a régua "Meses do job". A
  `JobRealizadoSection` devolve essa planilha cedo quando `midia` não é
  nulo: errata, "Editar orçado", calha de PP e exportação não aparecem.
- **Faturamento por mês, depois da veiculação do mês.** Situação nova
  `em_veiculacao` ("Em veiculação até dd/mm"): o mês libera no dia seguinte
  à última veiculação das linhas dele (maior dia com inserção ou maior fim de
  período). `enviarJobParaFaturamento` confere de novo
  (`conferirEnvioDoMesDaMidia`).
- **O envio do último mês encerra o job.** O botão vira "Enviar {mês} e
  encerrar o job"; só passa sem pendência de encerramento, e depois do envio
  a action chama `encerrarJob` (com tudo enviado, o banco grava
  `finalizado`). A trilha "Encerramento" da Mídia Off não tem botão, só
  pendências — exceto se o encerramento falhar depois do envio: com todos os
  meses enviados, o botão volta.
- **Linha A · Repasse sem PP é pendência** ("N linhas A · Repasse sem a PP
  do repasse"): até a entrega 3 (PP do repasse), job com Repasse não envia
  o último mês. Job só com A · Direto fecha o ciclo.
- **Travas no servidor** (`travaDoJobDeMidia`): errata, errata pronta, PP
  (reserva e PP a emitir) e "Editar orçado" recusam o job de mídia;
  `/api/jobs/[jobId]/export` responde 400.
- **Testado** no TES-1026/26 (mídia com Repasse, nov–dez/2026) e no
  TES-1027/26 (só A · Direto, ago–set/2026: enviou agosto, depois "Enviar
  setembro e encerrar o job" → `finalizado`).
- **Realizado da mídia** (Tiago, 13/10/2026): A · Direto = a nota do
  veículo; A · Repasse = as PPs do repasse (`realizadoDaLinhaMidia`). Vale
  no cabeçalho do job e na visão agregada (`carregar-planilhas.ts`, onde o
  planejado da linha também é a nota).
- **Relatório de Rentabilidade:** o job de mídia sem A · Repasse mostra o
  resultado mesmo sem custo (decisão 167 §11). O BV no A · Direto da mídia
  fica para a entrega 3 (ver a 167, "Para conferir depois").

## ⚠️ Nota de 2026-10-13 — Cancelamento de job aberto (decisão 169)

- **Menu "⋯" no cabeçalho do job aberto** (ao lado de "Editar"), para o GP e
  o administrador: "Solicitar cancelamento" abre o pop-up do pedido
  (`cancelamento/solicitar-cancelamento-dialog.tsx`), com o motivo e, se
  houver, as PPs vivas para cancelar antes ("Cancelar as N PPs", padrão da
  143). PP aprovada ou paga, envio para faturamento, lançamento, recebimento
  antes da NF, desembolso e save travam o pedido
  (`trava_do_cancelamento_do_job`).
- **Pedido pendente:** selo "Cancelamento solicitado" (calculado por
  `jobStatusExibido`, o status continua `aberto`), faixa âmbar com "Retirar
  pedido" e a barra de faturamento e encerramento reduzida a uma linha. PP,
  errata, save, envio para faturamento e encerramento ficam escondidos na
  tela e barrados no banco (`guarda_job_com_cancelamento_pendente`).
- **Recusado:** faixa vermelha com a justificativa do financeiro e
  "Dispensar aviso" (GP, produtor e administrador).
- **Aprovado:** o job sai do módulo (163). A lista de Jobs ganhou o filtro de
  status "Cancelamento solicitado".
- Dados em `lib/data/cancelamentos.ts`; actions em
  `app/(app)/jobs/[jobId]/actions-cancelamento.ts`.

## ⚠️ Nota de 2026-10-14 — a PP gerada volta a se editar, no lugar (decisão 173)

- **Revê a 153.** No painel do item, a PP em "Aguardando envio" tem o lápis
  **Editar PP**. Regra do Tiago (14/10/2026): **antes do envio, só editar;
  depois do envio, só o "Ver formulário"** — nunca os dois. Quem só lê o job
  (sem o lápis) fica com a ficha em leitura. **Na aba Pedidos de Produção, a
  mesma regra:** o lápis no lugar do "Ver formulário" na PP gerada, abrindo
  o mesmo `GerarPPDrawer` ali (`edicaoDaPP`, montado na `page.tsx` com o que
  o painel recebe).
- **Formulário:** o `GerarPPDrawer` ganhou `ppGeradaEditando`; a PP gerada
  entra pelo mesmo caminho da PP a emitir (`ppGeradaComoAEmitir`). Título
  "Editar PP-…", aviso âmbar quando a PP está pronta para envio, e um botão só
  ("Salvar alterações"), que abre a `RevisaoDialog` em modo `edicao` ("Salvar
  as alterações da PP-…?", "Esta PP … (era R$ …)").
- **Action `editarPPGerada`** (`actions-pp.ts`): as mesmas regras da geração
  (janelas, prazo de envio — data gravada passa —, urgência, parcelas,
  cadastro do fornecedor, CNPJ da PP, titular da verba, save, mídia). Refaz o
  PDF antes de gravar, grava a PP só se ainda gerada, ajusta as parcelas no
  lugar (nunca fica sem parcela), grava os anexos como o envio
  (`conferirAnexosDaPP` + `gravarAnexosDoEnvio`), apaga a marca "Pronta para
  envio" e carimba `editada_em`. Auditoria `pedido_compra.editada` com o antes
  e o depois.
- **Banco:** `pedidos_compra.editada_em/por` + gatilho `trg_pp_carimba_edicao`
  (só PP gerada; quem e quando pela sessão; não se apaga) e o evento `editada`
  na linha do tempo (`pp_registra_evento`). Migrations `20261013950001` e
  `20261014950001` (a segunda só renumera: a decisão nasceu 170 e colidiu com
  a "GP só quem pode ser GP").
- **Textos:** a ficha da PP gerada (só para quem não edita) diz "A PP ainda
  não foi enviada ao financeiro"; a revisão do
  "Gerar PP" diz "A PP pode ser editada até o envio ao financeiro"; o aviso
  de cancelar da ficha não diz mais "já está no financeiro" para a PP gerada
  (defeito da 160).
- **Testado** no TES-1014/26, logado como administrador, no servidor do
  worktree: PP-00167 (linha "Frete teste 159") gerada a R$ 150, editada para
  R$ 200 em 2 parcelas (09/11 e 08/12) com o anexo NF 9170. No banco: mesmo
  código, PDF refeito no mesmo caminho (conferido o conteúdo: 2 parcelas de
  R$ 100, total R$ 200), eventos emitida → editada → cancelada, realizado do
  item 120 → 320 → 120, auditoria com o antes e o depois. A marca "Pronta" e
  a trava de PP enviada foram conferidas numa transação desfeita, na PP-00088.
- **Aba Pedidos de Produção, testada em 14/10/2026** como "Produtor Teste
  Claude" (link de acesso local), no TES-1014/26: PP-00176 (R$ 90) gerada,
  deixada pronta para envio com a NF 9173 completa, e editada pelo lápis da
  aba para 2 parcelas. Na aba, a PP gerada mostrou olho, "Editar" e cancelar
  (sem a ficha); a PP-00148, enviada, só olho e ficha. O formulário abriu ali
  mesmo, com o aviso âmbar; a revisão disse que a marca sai. No banco: marca
  "Pronta" apagada, `editada_por` = o produtor, PDF refeito, 2 parcelas de
  R$ 45, NF mantida, auditoria com `pronta_desfeita: true`. Cancelada pela
  aba ao fim (realizado do item de volta a R$ 120).
- **Resíduo de teste:** PP-00167 e PP-00176 canceladas no TES-1014/26, com os
  arquivos das NFs 9170 e 9173 de teste.

## ⚠️ Nota de 2026-10-14 — Verba de produção com titular e a conta do RH na PP do colaborador (decisão 171)

- **Por quê:** a PP-00160 (verba de alimentação para uma colaboradora do
  RH) saiu sem dados de pagamento, e a colaboradora tinha conta e PIX no RH
  — que nem a produção nem o financeiro enxergam. O Tiago escolheu imprimir
  a conta do RH no PDF e igualar a verba de produção às outras duas.
- **Formulário** (`gerar-pp-drawer.tsx`): o "Responsável" saiu. As três
  verbas usam "Titular da verba" (colaboradores do RH e freelas, ou a caixa
  "Terceiro (fornecedor)"). A prop `responsaveis` do drawer saiu também.
  A PP a emitir de produção salva antes abre sem titular.
- **Servidor** (`actions-pp.ts`): toda verba nova grava titular; o schema
  recusa `responsavel_verba_id` ("A verba de produção agora tem titular,
  como as outras"). Na verba do colaborador, a geração lê de volta da PP a
  foto que o banco tirou do RH (`fotoDoTitularDaPP`) e passa ao PDF
  (`pagamentoDoTitular`). "Atualizar vencimento" refaz o PDF com a mesma
  foto (`pagamentoDoTitularDaPP`, em `lib/data/foto-pagamento-da-pp.ts`).
- **PDF** (`lib/pdf/pedido-compra.ts`): bloco "DADOS BANCÁRIOS DO TITULAR
  DA VERBA PARA PAGAMENTO" quando há conta ou PIX; textos de titular nas
  três verbas. A verba sem titular (`verba_titular_tipo` nulo) é a de
  produção antiga e sai como foi gerada ("Responsável").
- **Telas:** `rotuloDeQuemRecebeAVerba(pp)` e `verbaDeResponsavel(pp)` em
  `lib/types.ts` decidem pelo registro, não pelo tipo: a verba antiga
  mostra "Responsável". `verbaTemTitular` saiu.
- **Prestação de contas** (`carregar-detalhe.ts` e
  `enviar_prestacao_verba`): administrador, GP, produtor ou freela do job
  nas três; o responsável da verba antiga segue prestando a dela.
- **Banco** (`20261014100001`): CHECKs aceitam a produção com titular;
  `verba_titular_cpf`; gatilho `trg_pp_foto_do_colaborador`, que copia a
  ficha do RH na geração (e de novo, na PP gerada, se o titular mudar) e
  não deixa a tela apagar a foto.
- **Com a edição da PP gerada (173):** `editarPPGerada` segue a mesma
  regra (sem responsável; titular no PDF) e, na verba do colaborador,
  refaz o documento depois do UPDATE com a foto lida de volta
  (`fotoDoTitularDaPP`) — o gatilho mantém a foto se o titular é o mesmo e
  tira outra se mudou.
- **PDFs refeitos:** PP-00160 e PP-00165 (DEE-1001/26), com
  `scripts/refazer-pdf-verba-colaborador-171.ts`; os de antes ficaram em
  `~/Documents/California/backups/verba-colaborador-171-2026-10-14/`.
- **Conferido no navegador (embutido, servidor do worktree, como
  administrador, no TES-1023/26):** PP-00168, verba de produção para o
  colaborador de teste "Teste PJ Gerar Contrato" — formulário, caixa do
  terceiro, revisão, foto no banco, PDF e "Ver PP"; a PP-00127 (antiga)
  segue "Responsável". PP-00168 cancelada depois.
- **Não conferido na tela:** a prestação por produtor ou freela numa verba
  de produção (precisa de verba paga; a regra está na função aplicada).

## ⚠️ Nota de 2026-10-14 — Quarta de exceções na PP urgente e datas das parcelas que se adiam (decisão 172)

- **Prazo:** com "Pagamento urgente" ligado, o calendário do prazo acende também
  as quartas, até a sexta anterior (ponto vermelho + legenda "Quarta de
  exceções"); embaixo, "Quarta de exceções · envio até dd/mm/aaaa". Desligar a
  urgência com uma quarta devolve o prazo à primeira janela, com aviso âmbar.
  Regra em `lib/calculos/janelas-pagamento.ts` (`tipoDoPrazo`,
  `dataLimiteDaQuarta`); `dataLimiteDeEnvio` passou a responder pela quarta.
- **Parcelas:** a 2ª pula a janela logo depois da anterior
  (`primeiraDataDaProximaParcela`) e, da 2ª em diante, a data abre um
  calendário que só adia (janelas a partir da padrão), com ↺ para voltar.
  `ParcelaLocal.ajustada` é obrigatório; `trocarDatas` saiu, entraram
  `acomodarParcelas` e `mudarDataDaParcela` (`parcelas-da-pp.tsx`).
- **Servidor:** `validarVencimentosNasJanelas(datas, gravadas, feriados,
  urgente)` em todas as portas (gerar, PP a emitir, edição da 173, atualizar);
  o envio recusa quarta sem urgência; o "Atualizar vencimento" aceita quarta
  na PP urgente e acomoda as parcelas (`acomodarDatasDasParcelas`).
- **Painel:** `PPDoItem.urgente` (obrigatório) leva a urgência ao
  `AtualizarVencimento`, que na PP urgente é um calendário; sem urgência,
  segue a lista de 6 janelas.
- **Financeiro:** selo "✓ quarta de exceções" (vermelho) no Vencimento
  original do dossiê, só na PP urgente.
- **Testado** no TES-1001/26 · Item 5 (detalhes na decisão 172). Resíduo:
  PP-00170 (verba de produção, "GP Teste"), rejeitada e cancelada.
- **Revisão do mesmo dia:** ligar a urgência zera o prazo (`mudarUrgencia`
  no `gerar-pp-drawer.tsx`), com a frase "Escolha o prazo de novo…"; sem
  prazo, as parcelas padrão ficam vazias (antes, limpar o prazo pelo "×"
  levava as parcelas para 1970). Testado também na edição da PP gerada
  (173): PP-00179, cancelada no fim.

## ⚠️ Nota de 2026-10-14 — Sem "Editar" no job, o botão "Equipe" e a chave do produtor (decisão 174)

- **O "Editar" do job saiu** (botão, `job-editor-drawer.tsx` e a action
  `atualizarJob`): depois da abertura o job não muda. A lista de regionais
  que só servia a ele saiu do `carregarDetalheDoJob`.
- **Botão "Equipe"** no cabeçalho do job e ao lado do nome do projeto na
  visão agregada (`app/(app)/jobs/_equipe/`, dados em
  `lib/data/equipe-do-projeto.ts`). Mostra os responsáveis do job em
  destaque e a Equipe do projeto agrupada por papel. GPs e produtores põem e
  tiram gente (`projetos.editar_equipe`); GP e Produtor Responsáveis de
  cada job entram sozinhos.
- **A chave "Envia PPs ao financeiro"** no Produtor Responsável de cada job:
  só GP e administrador mexem (`jobs.liberar_envio_pp_produtor`, função
  `definir_envio_de_pp_do_produtor`). Ligada, `enviaPPNoJob` e
  `corrigeNfNoJob` (`lib/permissoes.ts`) dão ao produtor a tela do GP para
  a PP daquele job — `papelEnviaPP`, `podeEnviarPP` e `papelCorrigeNf` no
  carregador, e os portões de `actions-pp.ts` e `actions-notas-da-pp.ts`.
  Trocar o produtor desliga a chave (gatilho no banco).

## ⚠️ Nota de 2026-10-15 — Trocar o GP e o Produtor Responsáveis pela Equipe (decisão 176)

- **"Trocar"** nos cards do GP e do Produtor Responsável do pop-up "Equipe"
  do job, e um ícone por célula na tabela da visão agregada. Só GP e
  administrador (`jobs.trocar_responsaveis`), só job aberto ou em produção
  (`JobNaEquipe.aceitaTroca`). Grava no mesmo "Salvar"
  (`salvarEquipeDoProjeto` recebe `trocas`), pela função
  `trocar_responsavel_do_job`.
- O novo GP pode ser qualquer GP ou administrador; quem não é GP do projeto
  passa a ser (`incluir_gp_no_projeto`). O novo produtor tem o papel
  Produtor. A troca do produtor desliga a chave da 174.
- A escrita direta de `responsavel_id` e `produtor_id` em job já aberto é
  barrada pelo gatilho `jobs_guarda_troca_de_responsavel`.
- Cada troca é uma linha em `jobs_trocas_de_responsavel` e um card na
  Comunicação (`lerTrocasDeResponsavelDoJob` no `carregarDetalheDoJob`),
  que conta como não lido para quem não trocou.

## ⚠️ Nota de 2026-10-15 — A errata volta a abrir o planejado, e o job mostra só o valor de hoje (decisão 175, revê a 151)

Pedido do Tiago em 14/10/2026. Regra completa na decisão 175.

- **Planejado na errata:** abre na linha nova e na existente (R$ Unit., QT
  e D/M). Fechado na vermelha, em save, na cancelada, na linha com PP no
  financeiro e no Interno. Mudar só o planejado já conta como "alterada".
- **Linha cancelada:** fica, com orçado e planejado zerados (função
  `registrar_errata_do_job`, migration `20261015100001`). O "Exibir" tem
  "Linhas canceladas" para escondê-las da tabela; na errata elas aparecem.
- **Cabeçalho, Totais e RENTAB. planejada:** só o valor de hoje — o
  carregador não lê mais a versão aprovada nem monta a foto da abertura. O
  valor da abertura segue no card de Erratas e vai para o histórico de
  versões. A linha que vira save sai do planejado.
- **Textos:** card de Erratas "orçados, planejados e tipos de custo"; o
  aviso do "+ Novo item" perdeu "entra com o planejado zerado"; o pop-up
  diz "O que muda na planilha" quando o planejado muda.
- **Conferido:** TES-1008/26 com valor único no cabeçalho; errata no
  rascunho do TES-1025/26 (planejado de linha existente e de linha nova,
  cancelada zerada, pop-up com o de → para), descartada; depois a mesma
  errata registrada no TES-1025/26 — banco com planejado de/para nas três
  linhas, Item 6 zerado nos dois lados, valor do job R$ 163.734,93 único
  na produção e no financeiro, "Linhas canceladas" esconde e mostra.

## ⚠️ Nota de 2026-10-15 — A produção edita o cadastro do fornecedor pelo lápis (decisão 177)

Pedido do Tiago em 15/10/2026, a partir do print de uma produtora que, na
PP-00107, não via botão ao lado do fornecedor. Regra completa na decisão 177.

- **Lápis:** o administrador, o GP, o produtor e o freelancer veem o lápis
  do campo Fornecedor da PP com qualquer fornecedor escolhido, pendente ou
  não, e salvam o cadastro inteiro. A permissão é a mesma do "+"
  (`cadastros.fornecedores.inline`).
- **Servidor:** `checarCadastroDeFornecedor` (era `checarCriarFornecedor` +
  `checarEditarFornecedor`) aceita `.editar` ou `.inline`. Vale também para
  o lápis do BV e o do veículo da Mídia Off, que já apareciam e eram
  recusados no cadastro completo.
- **Fica com o financeiro e o administrador:** a tela de Fornecedores,
  inativar e reativar.
- **Sem migration:** a policy de UPDATE de `fornecedores` já aceitava
  qualquer membro do tenant.
- **Conferido** em `127.0.0.1:3177`, no TES-1014/26 (Nova PP do item
  Produtor, fechada sem salvar), com o "Fornecedor Teste" (cadastro
  completo): como **Produtor Teste Claude** e como **Freelancer Teste
  Claude**, o lápis aparece com "O lápis abre o cadastro deste
  fornecedor…", o cadastro abre editável e salva — `fornecedor.editado` na
  auditoria com o nome e o papel de cada um. O telefone usado no teste
  voltou ao original; o freela entrou e saiu da Equipe do TES-P001/26;
  nenhuma PP foi criada.

## ⚠️ Nota de 2026-10-15 — "Fatura" no anexo, a revisão sem a linha "Nota fiscal" e a prévia da PP (decisão 178)

Pedido do Tiago em 15/10/2026, a partir do retorno de uma produtora que
anexou a fatura de locação de banheiros às PP-00197 e PP-00198 como
"Recibo" e leu na revisão que os dados da nota seriam pedidos no envio.
Regra completa na decisão 178.

- **Tipo "Fatura"** entre Recibo e Boleto (enum `documento_tipo`, migration
  `20261015950001`). Pede só o número, vale como comprovante
  (`DOCUMENTO_TIPOS_FISCAIS`) e como "a nota" da PP paga por boleto. Não é
  NF. A prestação de verba segue só NF ou recibo.
- **Revisão "Gerar o Pedido de Produção?"**: a linha "Nota fiscal" só com
  arquivo marcado NF; "Anexos" mostra o número ("Fatura 0129-2026 ·
  arquivo.pdf").
- **Prévia da PP na tela lado a lado do formulário**: `previaDoPdfDaPP`
  monta o PDF com o gerador de sempre (`previa: true` → "PRÉVIA" no lugar do
  código, "Não vale como PP" e marca d'água), não grava nada e abre num
  `blob:` sem baixar, sem abrir em aba e sem a barra do visualizador.
- **Conferido** em `localhost:3178`, como administrador, no TES-1014/26
  (item Passagem, Fornecedor Teste, R$ 100): lista do tipo, prévia montada
  pelo servidor, revisão sem a linha "Nota fiscal", `fatura` gravado na PP a
  emitir e na PP-00199 gerada; pop-up de envio com a fatura e o número. A
  PP-00199 foi fechada sem enviar e cancelada pela tela.

## ⚠️ Nota de 2026-10-16 — a empresa emissora segue o documento (revisão da decisão 156)

Decidido pelo Tiago em 14 a 16/10/2026; regra completa no fim da decisão 156.

- **A empresa emissora da PP é a do documento** (NF, fatura ou recibo).
  Sem documento, vale o seletor (pré-seleção pela regional). Regra em
  `emissoraDosDocumentos` (`lib/fiscal/cnpj-da-pp.ts`, com teste);
  documentos em CNPJs diferentes barram.
- **Fatura e recibo ganham "Contra qual CNPJ"** (`CnpjDoDocumento`, em
  `anexos-da-pp.tsx`; prop `renderCnpj` na `ListaDeAnexos` e na
  `ConferenciaDosDocumentos`), no mesmo campo da NF
  (`nf_tomador_estabelecimento_id`). Obrigatório no envio.
- **Formulário:** com documento, o seletor trava e diz "Definida pelo
  documento: …"; o servidor repete a conta (`emissoraPelosAnexos`) na
  geração, na edição e na PP a emitir.
- **Envio e Pronta para envio:** saiu o "Enviar com a nota em outro
  CNPJ?" (e o 4º parâmetro `confirmarTomadorDiferente`). O aviso azul
  informa a troca; `seguirDocumentoNaPP` troca a empresa e refaz o PDF
  depois de gravar os anexos. `ResultadoEnvio` ok traz `emissora`
  (`TrocaDeEmissora | null`) e o `onEnviada` do `EnvioDialog` a recebe.
- **Corrigir a NF:** `seguirDocumentosDaNotaCorrigida` aplica a regra na PP
  e nas outras com a mesma nota; `onCorrigida(codigo, emissora, aviso)`.
- **Linha do tempo:** evento `emissora_trocada` (gatilho
  `trg_pp_registra_troca_de_emissora`), rótulo "Empresa emissora trocada" na
  ficha (`ver-pp-drawer.tsx`) e no dossiê.
- **PDF:** "Empresa gerencial" e "Regional" embaixo de "Job:"
  (`ContextoPdf.empresaGerencial/regional`, obrigatórios no gerador).
- Migration `20261015970001`: o evento novo, o gatilho e a troca nas 15 PPs
  antigas confirmadas pelo Tiago. Testado como GP Teste Claude no
  TES-1014/26 (PP-00206, deixada em avaliação).

## ⚠️ Nota de 2026-10-16 — a verba cai na quarta de exceções sem urgência (revisão da decisão 172)

Pedido do Tiago em 16/10/2026 (opção A); regra completa no fim da decisão 172.

- **Regra:** `ppAceitaQuarta({ urgente, verba })` em
  `lib/calculos/janelas-pagamento.ts` — a quarta vale na PP urgente e em
  toda verba. `tipoDoPrazo` e `primeiraDataPossivelDoPrazo` recebem
  `quartaLiberada` no lugar de `urgente`.
- **Formulário** (`gerar-pp-drawer.tsx`): `quartaLiberada` alimenta o
  calendário, a legenda, os avisos e as checagens do envio. Na verba, ligar a
  urgência não zera o prazo; desligar a verba com uma quarta e sem urgência
  chama `tirarAQuartaDoPrazo` (o mesmo aviso de desligar a urgência).
  `UrgenciaPPField` ganhou `liberaQuartas` (falso na verba: a frase fica só
  "Avisa o financeiro…"); os avisos de `prazo-e-urgencia-pp.tsx` trocaram a
  prop `urgente` por `quartaLiberada`.
- **Servidor** (`actions-pp.ts`): `validarVencimentosNasJanelas` recebe
  `quartaLiberada` em gerar, PP a emitir, edição da PP gerada e "Atualizar
  vencimento"; o envio ao financeiro só barra a quarta fora da urgência e
  da verba.
- **Painel:** `AtualizarVencimento` recebe `quartaLiberada` (era `urgente`).
- **Financeiro:** selo "✓ quarta de exceções" no dossiê também na verba
  (`pp-dossie.tsx`).
- **Testado** no TES-1008/26 (formulário) e no TES-1001/26 (PP a emitir de
  verba salva em 04/11 sem urgência e excluída). Sem migration.


## ⚠️ Nota de 2026-10-16 (2) — "Tomador no exterior, sem CNPJ" no envio para faturamento (decisão 184)

- **Envio do GP** (`enviar-faturamento-dialog.tsx`): cada nota tem a caixa
  "Tomador no exterior, sem CNPJ" debaixo do CNPJ do cliente; marcada, o
  campo vira "Sem CNPJ", a pendência do CNPJ sai e a nota vai com
  `tomador_exterior` (resumo e confirmação dizem "Tomador no exterior").
- **Validação** (`notaFaturamentoSchema`): sem a marca, CNPJ de 14 números
  válido; com ela, o CNPJ vai nulo.
- **Banco:** `jobs_envio_faturamento_notas.tomador_exterior`; o `cnpj` só
  pode ser nulo com a marca (migrations 20261016700001 e 700003);
  `enviar_job_para_faturamento` grava a marca.
- **"Ver envio"** da página do job mostra "Tomador no exterior, sem CNPJ".
- **Testado** no TES-1007/26 (envio feito e mantido na fila como dado de
  teste; a nota TESTE-184C dele foi emitida e cancelada).

## ⚠️ Nota de 2026-10-16 (3) — a errata em revisão trava o envio de PP só na linha alterada (decisão 185, revê a 040)

Pedido do Tiago em 16/10/2026. Regra completa na decisão 185.

- **Antes:** com o job em revisão da abertura, nenhuma PP do job ia ao
  financeiro (040 §2). **Agora:** só a PP da linha que uma errata ainda não
  revisada mudou (orçado, planejado, tipo, linha nova, cancelada). As
  outras linhas enviam normalmente.
- **Janela:** a mesma do mural — errata depois do último registro de
  abertura ou revisão (`jobs_aberturas`), ou da data de abertura.
- **Reorganizar a planilha (162) não trava.** O faturamento continua
  travado pelo job inteiro.
- **Código:** `lib/data/linhas-da-revisao.ts` (regra + 4 testes);
  `barrarEnvioDePP` recebe a linha (`linha_alterada_em_revisao` na
  auditoria); o carregador devolve `linhasComEnvioTravado` e
  `podeEnviarPP` não olha mais a revisão; painel do item e aba PPs travam
  por linha com `TEXTO_LINHA_ALTERADA_EM_REVISAO`. Sem migration.
- **Caso real que motivou:** ANI-1001/26 — as PP-00240 e PP-00241, de
  linhas que a errata não tocou, passam a poder ser enviadas; as 3 PPs
  da linha nova "UNA: Viagem Itabira" seguem esperando a revisão.
- **Conferido:** ANI-1001/26 só olhando (2 liberadas, 3 travadas, no
  painel e na aba); TES-1025/26 com PP-00243 no Item 1 enviada em revisão
  e PP-00244 no Item 3 recusada na tela e na action
  (`linha_alterada_em_revisao`). As duas canceladas no fim.

## ⚠️ Nota de 2026-10-16 (4) — o "Meus" da lista de Jobs é a Equipe do projeto (revisão da decisão 036)

Pedido do Tiago em 16/10/2026, depois do caso do COL-1001/26 (a GP que
criou o projeto não via o job em "Meus" porque deixou outra GP como
responsável). Regra completa na nota de 16/10 da decisão 036.

- **Antes:** "meu" era o job em que sou o GP ou o Produtor Responsável.
  **Agora:** todo job do projeto em cuja Equipe estou (criador do
  projeto, GPs e acréscimos do projeto, responsáveis de qualquer job dele,
  produtores dos orçamentos).
- **Código:** `projetosNaEquipeDe` em `lib/data/equipe-do-projeto.ts`; a
  página calcula `JobRow.meu`; a lista filtra por ele. Sem migration.
- **Home do GP:** os cards "Jobs pendentes de envio para faturamento" e
  "Jobs prontos pra encerrar" também contam a Equipe (decidido pelo Tiago
  no mesmo dia), para o número bater com a lista que abrem
  (`lib/home/carregar.ts`).
- **Conferido:** logado como administrador (18 jobs em "Meus", com o
  AMB-0156/26); a Isabella simulada com a RLS dela vê o COL-1001/26; home
  do GP numa rota temporária: 10 pendentes de envio e 2 prontos pra
  encerrar, iguais às listas.

## ⚠️ Nota de 2026-10-16 (5) — o selo de status da aba PPs não fica mais embaixo do olho

Visto ao montar o guia da prestação de contas da verba com telas reais
(16/10/2026): a 1440×900, no TES-1003/26, "AGUARDANDO PRESTAÇÃO" aparecia
como "AGUARDANDC ◉ STA" — o olho do "Ver PP" por cima do fim do selo.
Correção só visual: sem regra nova, sem migration, nenhum texto mudou.

- **Causa:** o `colgroup` em % da tabela (`table-fixed` desde 09/09/2026)
  não previa a calha da prestação. Com "Prestar contas" na tela a calha
  alarga 99px e a tabela cai de 1219 para 1120px a 1440. O Status ficava
  com 73 a 82px úteis para selos de até 170px; o olho (28px) tinha 11 a
  15px e transbordava para a esquerda; e um valor de seis dígitos
  (R$ 250.000,00) transbordava para a direita, sobre o começo do selo.
- **Correção** (`job-pps-section.tsx`): Status 9 → 12%, Valor 8,5 →
  10,5%, olho 3,5 → 4% e sem recuo à esquerda; Origem e Serviço 20 → 18%,
  Fornecedor 15 → 13,5%. O selo e o "Pronta para envio" quebram linha
  dentro da coluna: numa linha seguem a pílula de sempre; em duas, um
  retângulo de canto 11px. Só nesta tabela — `PPStatusChip` e
  `SituacaoVerbaChip` não mudaram, e a aprovação e Títulos a Pagar seguem
  iguais.
- **Conferido** a 1440×900 e a 1838×1040 (Produtor Teste no WebKit,
  administrador no Chrome do app): no TES-1014/26 com as PPs postas em
  memória em cada situação da verba, "Pronta para envio" e R$ 250.000,00
  (nada gravado), e nas páginas reais do TES-1001/26, TES-1003/26 e
  TES-1014/26. Todos os selos inteiros dentro da coluna, o olho dentro da
  sua, o valor sem encostar no selo, sem rolagem lateral, e "Prestar
  contas"/"Corrigir prestação" dentro da tela (terminam em 1412 de 1440 e
  em 1769 de 1838). Antes, a 1440, o olho saía da própria coluna nas 16
  linhas e cobria todos os selos longos.
- **Em aberto:** (1) na PP rejeitada, quem envia PP (GP e administrador)
  vê o "Cancelar e refazer" (136px) na coluna do olho, e ele cobre o selo
  "REJEITADO". Já era assim; levar o botão para a trilha, como o "Prestar
  contas", pede decisão. (2) Com a calha da prestação, a 1440, o código
  quebra em "PP-/00206" — também já era assim.

## ⚠️ Nota de 2026-10-17 — o "Cancelar e refazer" da PP rejeitada foi para a trilha

Resolve o item (1) em aberto da nota de 16/10/2026 (5). Opção C, escolhida
pelo Tiago em 17/10/2026 entre três (A: o botão com texto na trilha,
alargando-a de 99 para 208px; B: ícone ao lado do olho; C: ícone na
trilha). Correção só visual: sem regra nova, sem migration, mesma
permissão (`podeEnviar`) e o mesmo pop-up de confirmação.

- **Causa:** o botão (138px) morava na coluna do olho, que tem 4% da
  tabela (49px a 1440, 45px com a calha da prestação, 61px a 1838), e
  transbordava para a esquerda. A 1440 cobria o selo "REJEITADO" (82px)
  inteiro; a 1838, 36 a 51px dele.
- **Correção** (`job-pps-section.tsx`): o botão virou ícone de 29px, lápis
  vermelho com borda clara (as cores do botão de antes) e a dica "Cancelar
  e refazer", na trilha entre o "Ver formulário" e o cancelar. A
  rejeitada não envia nem edita, então os três ícones cabem nos 99px de
  sempre: a trilha não alarga e a tabela não muda de largura. A coluna do
  olho ficou só com o olho.
- **Uma diferença de lugar:** como todo botão da trilha, ele aparece na primeira
  linha da PP que está na tela (com filtro ou ordem pelo título, a parcela
  1 pode ter saído). Antes ficava só na linha da parcela 1.
- **Conferido** a 1440×900 e 1838×1040, com e sem a calha da prestação:
  no TES-1014/26 com a PP-00132 e a PP-00147 rejeitadas em memória (nada
  gravado) e na PP-00087 (TES-1008/26), rejeitada de verdade. Selo inteiro
  nos três pontos medidos, ícone a 130 a 196px do fim do selo, trilha
  dentro da tela (termina em 1438 de 1440 e 1795 de 1838), sem rolagem
  lateral; o ícone abre "Cancelar a PP-00147 e refazer?" (fechado em
  "Voltar"). Comparação com fotos da tela real:
  https://claude.ai/artifact/RtJYas1UfQqLnpGY56MFhy

## ⚠️ Nota de 2026-10-17 (2) — data de errata, PP e prestação no dia de Brasília

Visto em 08/10/2026 no TES-1014/26: a errata registrada às 23:54 de 08/10
aparecia no card de Erratas como **09/10/2026**, enquanto a linha da errata
pronta, logo acima, mostrava 08/10. Correção só de exibição: sem regra
nova, sem migration, nenhum dado mudou.

- **Causa:** as telas formatavam `timestamptz` cortando o ISO
  (`iso.slice(0, 10)`), que é o dia em **UTC**. Tudo que é registrado
  depois das 21h de Brasília caía no dia seguinte. Coluna `date` (sem hora)
  não tem esse problema e ficou como estava. No banco, em 17/10: 7 de 35
  erratas, 6 de 203 PPs e 13 de 84 aberturas de job tinham o dia trocado.
- **Funções novas** em `lib/formatar-data-hora.ts`: `diaIsoBr` (o dia de
  Brasília como `aaaa-mm-dd`) e `formatDiaBr` (`dd/mm/aaaa`). As duas
  devolvem coluna `date` como está: passá-la ao `Date` a leria como
  meia-noite UTC, que em Brasília ainda é o dia anterior.
- **Corrigido nas telas do job:** card de Erratas (data da errata, e a da
  pronta pela mesma função); aba PPs ("Emitida em", na dica do código e no
  rodapé do descritivo); Prestar contas ("Reprovada pelo financeiro ·
  data").
- **Chat de PPs do job** (`lib/data/job-chat-pps.ts`): a thread é montada no
  servidor, que na Vercel roda em UTC, e usava `getHours()`/`getDate()`.
  Em produção, toda hora saía **3h adiantada** e, depois das 21h, com o dia
  seguinte (no dev local, que roda em Brasília, isso não aparecia). Passou a
  usar `formatDataEHoraBr` e `formatDiaHoraCurtoBr`, no mesmo formato. O
  "Prazo de pagamento" em dias conta a partir do dia de Brasília do envio.
- **Filtro por coluna** (`celulaData`, decisão 165): entra pelo dia de
  Brasília. Mudou o rótulo, a busca e o agrupamento por mês, inclusive na
  virada do mês (23:30 de 30/09 não cai mais em outubro). Teste novo em
  `lib/calculos/filtro-de-coluna.test.ts`.
- **Financeiro:** as telas de lá estão na nota de 2026-10-17 (2) do
  `HANDOFF_FINANCEIRO.md`.
- **Sem bug, ficaram como estão:** os eventos "só data" do Ver PP (vêm de
  coluna `date`; nenhum no banco hoje), a ficha do job (já tratava o fuso)
  e os `pago_em`, que apesar do nome são `date`.
- **Conferido** no dev do worktree, como administrador: TES-1014/26 (errata
  das 23:54 de 08/10 em 08/10/2026) e BOC-1003/26, só leitura (PP-00211 a
  PP-00216, emitidas entre 21:52 e 22:50 de 15/10, em 15/10/2026). O chat e
  as funções foram rodados com `TZ=UTC`, como na Vercel: a errata sai
  "08/10/2026 23:54", e antes saía "09/10/2026 02:54".
- **Em aberto:** (1) ~~a coluna "Criação" da aba Desembolsos do Contas a
  Pagar corta o `created_at` em UTC~~. ⚠️ **Resolvido em 2026-10-19**, a
  pedido do Tiago, apesar de a tela ser da frente do Antonio: ver a nota
  de 2026-10-19 (3) do `HANDOFF_FINANCEIRO.md`. (2) Vários `new Date().toISOString().slice(0, 10)` calculam
  o "hoje" em UTC: depois das 21h, "hoje" já é amanhã. Não é exibição de
  `timestamptz` e ficou fora desta correção. ⚠️ **Auditado e em parte
  corrigido em 2026-10-19:** ver a nota de 2026-10-19 (6) do
  `HANDOFF_FINANCEIRO.md`. ⚠️ **O resto (fluxo de caixa, vencidos e home)
  em 2026-10-21:** ver a nota de 2026-10-21 (1) do mesmo arquivo.

## ⚠️ Nota de 2026-10-17 — Histórico de versões da Planilha Interna (decisão 186)

Pedido do Tiago em 14/10/2026, protótipo aprovado em 15/10/2026. Regra
completa na decisão 186.

- **Botão "Histórico"** na barra da planilha, ao lado do Bruto/Líquido; a
  barra ficou em duas linhas (rótulo em cima; "Recolher todos" à esquerda).
  Na página do job, na do job no financeiro e na Abertura de Job
  (`comHistorico` no `JobRealizadoSection`, obrigatória). Fora da planilha
  da origem do save e da Mídia Off. Some na errata e no "Editar orçado".
- **Versão antiga só leitura:** `JobRealizadoSection` virou um invólucro que
  guarda a versão escolhida e entrega à planilha (`PlanilhaDoJob`) as linhas
  e os agrupamentos daquele momento, sem realizado, PP, BV, save, errata ou
  edição; faixa em cima (`FaixaDaVersao`), selo e fundo vermelho na linha que
  mudou (`seloDaLinha` e `destaque` na tabela, `HISTORICO` em `blocos.ts`),
  Totais só no planejado (`somentePlanejada`).
- **Reconstrução** de trás para a frente a partir da planilha de hoje,
  função pura `montarHistorico` (`lib/calculos/historico-da-planilha.ts`,
  `npm run test:historico-da-planilha`). Sem tabela nova. A leitura
  (`carregarHistoricoDaPlanilha`) só roda ao abrir o "Histórico".
- **Conferido:** os 26 jobs com histórico (15 reais) batem ao centavo em
  todas as 155 versões contra o valor gravado de cada momento, a abertura e a
  versão aprovada; na tela, TES-1025/26, TES-1002/26 (mensal) e TES-1029/26
  (fila), na produção e no financeiro.

## ⚠️ Nota de 2026-10-17 (4) — PP de reembolso (decisão 187)

Pedido do Tiago em 16/10/2026, protótipo aprovado em 17/10/2026 ("Marcar
empilhado"). Regra completa na decisão 187.

- **Seletor do tipo** (`TipoDaPPField`, em `titular-da-verba-field.tsx`):
  Normal · Verba · Reembolso empilhados; à direita, as verbas ou
  Despesas · Veículo próprio. O reembolso é `verba_producao = true` +
  `tipo_verba = 'reembolso'` + `reembolso_tipo`.
- **Titular do reembolso:** a lista da verba, sem "Terceiro"
  (`semTerceiro`).
- **Veículo próprio** (`deslocamentos-do-reembolso.tsx`): o valor é a conta
  dos deslocamentos (`lib/calculos/reembolso.ts`, a mesma do servidor); o
  trio vira total × 1 × 1; o desgaste por km vem do financeiro e a PP
  guarda o da data em que nasceu.
- **Comprovantes** (`comprovantes-do-reembolso.tsx`): opcionais para
  salvar e gerar, obrigatórios no envio. Despesas: tipo (com "Cupom
  fiscal"), número, data e valor, soma = valor da PP. Veículo: ≥ 1 arquivo
  sem tipo. `comprovanteDoReembolsoParaEnvio` manda data e valor de
  qualquer tipo (o `anexoParaEnvio` da PP normal ficou como estava).
- **Tipo obrigatório nas linhas:** `PPParaEnviar.reembolsoTipo`,
  `PPDoItem.reembolsoTipo`, `PPRow.reembolso_tipo/_deslocamentos` e os
  campos do comprovante no anexo do `PPRow` — opcionais, o `.map` os
  descartaria (ver o `CLAUDE.md`).
- **Sem prestação de contas:** `situacaoDaVerba` devolve nulo para o
  reembolso; `impedimentos-encerramento.ts` passou a ler o `tipo_verba`
  (sem isso, o reembolso pago travaria o encerramento do job).
- **PDF:** tabela dos deslocamentos; a seta "→" do trajeto vira ">" (a
  Helvetica do pdfmake é WinAnsi e a imprimia como "!").
- **Conferido** no TES-1001/26 com a PP-00250 (veículo, R$ 166,46) e a
  PP-00253 (despesas, R$ 150,00), as duas canceladas no fim.

## ⚠️ Nota de 2026-10-19 — Envio em lote para faturamento pela lista de Jobs (decisão 188, entrega 1)

Pedido do Tiago em 16/10/2026; design aprovado em 19/10/2026 sobre o
protótipo. Regra completa na decisão 188.

- **Lista de Jobs** (`jobs-list.tsx`): botão "Enviar para faturamento" (gate
  `jobs.enviar_faturamento`) liga o modo de seleção; a calha vira caixa; o job
  que não pode ir fica apagado com o motivo no tooltip (`motivo_fora_do_lote`,
  calculado em `page.tsx`: status, cancelamento pedido, envio completo, sem
  previsto) e, depois do primeiro marcado, outro cliente ou outra empresa. Barra
  no rodapé com quantos, total e cliente · empresa.
- **Pop-up** (`envio-em-lote-dialog.tsx`, por `dynamic`): abre relendo os jobs
  (`carregarEnvioEmLote`): valor relido, mês do mensal, contatos, portais e
  quem ficou fora com o motivo. Cartões dos jobs com a barra do que já está
  nas notas; tabela das notas com o "Rateio" (Proporcional · Só o job · Dividir
  à mão); vencimento, parcelas, CNAE e portal comuns; observação; contatos.
  (Refeito pela decisão 263 em 16/11/2026: ver a nota no fim.)
- **Envio** (`actions-envio-lote.ts` → `enviar_lote_para_faturamento`): confere
  cada job de novo com a mesma régua da página do job
  (`lib/faturamento/conferir-envio-do-job.ts`), refaz o rateio com os valores
  relidos (`lib/calculos/envio-em-lote.ts`, com testes) e grava numa transação.
- **A action da página do job** passou a usar a mesma conferência (só a Mídia
  Off segue com as travas próprias lá dentro).
- **Testado** no TES-P001/26: TES-1002/26 (outubro), TES-1004/26 e TES-1014/26
  enviados em 2 notas (ficaram como dado de teste); TES-1025/26 ficou fora pela
  revisão da abertura.
- **Fica para as entregas 2 e 3:** a fila do financeiro e o Faturar lendo a nota
  do lote de uma vez; "Copiar de um envio anterior".

## ⚠️ Nota de 2026-10-19 (2) — Repetir e copiar as notas de um envio anterior no envio em lote (decisão 188, entrega 3)

- **Onde:** no pop-up "Enviar para faturamento" da lista de Jobs, no começo das
  notas: **"Repetir as notas de {mês}"** (quando o envio mais recente com estes
  mesmos jobs existe) e **"Copiar de um envio anterior"** (os lotes e os envios
  de um job só do cliente, até 12, do mais recente ao mais antigo).
- **Ao copiar:** tomador, CNPJ ou exterior, valor (igual, ou na mesma proporção
  do total de agora) e descritivo com o mês trocado ("dezembro/2026" vira
  "janeiro/2027"). "Só o job X" continua se o job está no lote; de outro job e
  dividida à mão voltam para Proporcional. Um aviso diz o que foi feito.
- **Dado:** `carregarEnvioEmLote` devolve `anteriores` (`EnvioAnterior`),
  lidos junto da conferência; sem migration. Contas puras e testadas em
  `lib/calculos/envio-em-lote.ts` (`npm run test:envio-em-lote`, 8 testes).
- **Testado:** cópia no TES-P001/26 (TES-1002 + TES-1003, sem enviar); Repetir
  e troca do mês no protótipo com o pop-up real e dados fictícios
  (https://claude.ai/artifact/KYSb95HrtonmB4TvpPw54J).

## ⚠️ Nota de 2026-10-19 (3) — "Cancelar e refazer" virou "Reemitir PP" (revisão da decisão 153)

Um produtor achou que o "Cancelar e refazer" apagava o formulário. Não apaga
(o servidor copia campos e anexos para a PP a emitir antes de cancelar), mas o
texto começava por "é cancelada" e a aba de PPs não abria nada.

- **Textos** (`pp-a-emitir-ui.tsx`: `TextoDoReemitir` e `TOAST_DO_REEMITIR`,
  usados no painel do item e na aba): botão, dica e confirmação "Reemitir
  PP"; o pop-up começa por "O formulário volta preenchido, com os mesmos dados
  e anexos…". No formulário, "Reemitir a PP-…" e "Reemitindo a PP-…"; no
  selo, "Reemite a PP-…"; no motivo de cancelamento gravado, "Rejeitada pelo
  financeiro e reemitida (Reemitir PP)." O pop-up de rejeitar e o de reprovar
  do financeiro e o envio para encerramento dizem "reemite"/"reemitir".
- **A aba de PPs abre o formulário** (`job-pps-section.tsx`) na PP a emitir
  que voltou, e o "Gerar PP" abre a `RevisaoDialog` ali mesmo. O
  `page.tsx` passa `aEmitirReemitidas` em `edicaoDaPP` (as PPs a emitir com
  `refaz`). Sem `edicaoDaPP`, o aviso diz onde a PP a emitir está.
- **Defeito corrigido:** a revisão depois do "Gerar PP" de uma PP a emitir que
  já existia abria com a versão de antes de salvar, e o "Editar" voltava sem
  a resposta da "última PP". O pedido de revisão leva o `updated_at` de antes
  (`depoisDe`) e espera o novo (`job-item-realizado-table.tsx`,
  `painel-pps-item.tsx` e a aba).
- **"Esta é a última PP deste item?" volta respondida** como da primeira vez
  (comentário do Tiago no protótipo): `cancelarERefazerPP` lê o
  `ultima_pp_do_item` da PP a emitir que gerou a rejeitada e, na PP anterior à
  153, o `pps_concluidas_em` do item. Antes voltava `null`.
- **Sem migration.** Conferido no TES-1014/26: PP-00206 → PP-00255 pela aba
  de PPs, PP-00255 → PP-00257 pelo painel do item e PP-00257 → PP-00258 com
  "Não, ainda faltam PPs" já marcado; a PP-00258 voltou ao financeiro, como
  estava a PP-00206. Protótipo:
  https://claude.ai/artifact/BTHu9DZLTmsc18xzwyPp2r

## ⚠️ Nota de 2026-10-19 (4) — Selo no PDF da PP não enviada e da cancelada (decisão 190)

A PP corre por dois caminhos enquanto o financeiro migra (envio pelo ERP e
PDF por e-mail), e a PP-00100 e a PP-00101 foram geradas, mandadas por
e-mail e canceladas sem chegar ao financeiro pelo sistema, com um PDF igual
ao de uma PP válida. O PDF agora diz quando não vale.

- **Gerada** → faixa vermelha em toda página "NÃO ENVIADA AO FINANCEIRO
  PELO SISTEMA · NÃO PAGUE", marca d'água e aviso embaixo do número.
  **Cancelada** → "CANCELADA EM dd/mm/aaaa · NÃO PAGUE". Em avaliação,
  aprovada, paga e rejeitada saem limpas; a prévia (178) não muda.
- O selo segue o status gravado: `refazerPdfDaPP` lê `status` e
  `cancelada_em`; o envio e os dois cancelamentos (`cancelarPedidoCompra`,
  `cancelarERefazerPP`) chamam `trocarSeloDaPP` depois de gravar. Geração,
  edição (173), "Atualizar vencimento" (157) e troca de emissora (156) já
  passam pela `renderizarDocumentoDaPP`, onde o `selo` é obrigatório.
- Falha no PDF depois do status: o status fica e o erro vai ao log
  `[pp.selo]`.
- Textos dos pop-ups de cancelamento e da linha do tempo: "O PDF ganha o
  selo de cancelada e fica no histórico, com os anexos."
- **Sem migration.** Conferido no TES-1001/26 com o GP Teste Claude: a
  PP-00263 (verba de R$ 100,00, Fornecedor Teste) gerada com o selo,
  enviada limpa e cancelada com "CANCELADA EM 19/10/2026".
- **Retroativo, aplicado em 19/10/2026 depois do deploy**: 112 PDFs refeitos
  pela mesma função, sem erro — 57 geradas e 19 canceladas de jobs reais,
  5 geradas e 31 canceladas de teste. O original de cada um ficou em
  `pedidos-compra/_antes-da-decisao-190/<caminho>` (conferido na PP-00100).
- **Push forçado no meio do caminho**: o `main` foi reescrito em 19/10 pela
  sanitização de PII (`a89a2ba6`, `23d7f83b`) a partir de uma cópia sem os
  dois commits do "Reemitir PP" (`2c90f46c` e `777dc9a5`). Eles foram
  reaplicados, sem conflito, como `7b25c96f` e `b62a4084`, antes da 190.

## ⚠️ Nota de 2026-10-19 (5) — "Reemitir e editar PP" e a verba anterior à 171 (revisão da decisão 153)

- **Texto:** o "Reemitir PP" virou **"Reemitir e editar PP"** (botão do
  painel, ícone e dica da aba de PPs, confirmação, título do pop-up e do
  formulário, motivo de cancelamento gravado). Pedido do Tiago: a produção
  continuava achando que perdia o formulário.
- **Erro corrigido:** a PP-00127 (QPC-1001/26), verba de produção de antes da
  decisão 171 (com "responsável", sem titular), dava "Falha ao refazer: new
  row for relation pedidos_compra_a_emitir violates check constraint
  chk_ppae_verba". `cancelarERefazerPP` montava a PP a emitir com
  `colunasDaVerba`, que zera o responsável; sem titular, nenhuma forma da
  checagem fecha. Agora, quando `verbaDeResponsavel(pp)`, a PP a emitir
  guarda o `responsavel_verba_id` da PP (a forma "verba de responsável" da
  checagem), e o formulário pede o titular antes de gerar.
- **Conferência:** a expressão da `chk_ppae_verba` aplicada aos valores da
  PP-00127 (só leitura): antes recusa, agora passa. Os textos novos foram
  conferidos no protótipo montado com o código deste commit
  (https://claude.ai/artifact/BTHu9DZLTmsc18xzwyPp2r, versão 3). Não deu para
  subir um servidor do worktree (limite de 5 servidores por pasta, todos de
  outras conversas), e não há verba antiga rejeitável no TES-P001/26: o
  primeiro uso real será a própria PP-00127.

## ⚠️ Nota de 2026-10-19 (6) — "Editar e Reemitir PP" com o botão vermelho (revisão da decisão 153)

- **Texto:** "Reemitir e editar PP" virou **"Editar e Reemitir PP"** (botão do
  painel, dica da aba de PPs, confirmação); os títulos dizem "Editar e
  reemitir a PP-…". Motivo de cancelamento gravado: "(Editar e Reemitir PP)".
- **Botão vermelho:** o confirmar do pop-up era escuro (variante padrão do
  `ConfirmDialog`). Entrou a variante **`primary`**: vermelho como o
  `destructive`, sem o ícone de alerta. Os outros usos do componente não
  mudam.
- **A PP-00127 reemitiu** às 15h21 com a correção da nota (5): PP a emitir
  com o responsável, esperando a produção escolher o titular e gerar.
- Conferido no protótipo com o código deste commit
  (https://claude.ai/artifact/BTHu9DZLTmsc18xzwyPp2r, versão 4).

## ⚠️ Nota de 2026-10-19 (7) — A pasta das cópias da 190 travou "Gerar PP" (12h43–15h28)

- **Sintoma (relatado pela produção):** "Falha ao listar anexos: invalid
  input syntax for type uuid: "_antes-da-decisao-190"" no formulário da PP,
  nova ou a emitir, em qualquer job. Nenhuma PP foi gerada entre a PP de
  12h30 e a migration das 15h28.
- **Causa:** o retroativo da 190 copiou os 112 PDFs originais para
  `pedidos-compra/_antes-da-decisao-190/` às 12h43–12h45. As quatro
  policies do bucket faziam `split_part(name, '/', 1)::uuid` direto, e numa
  listagem o Postgres avalia a policy em todas as linhas do bucket antes do
  filtro de prefixo: o cast da pasta nova estourava para qualquer usuário
  logado. Quebrava o "Gerar PP" (lista a pasta da PP sempre), o "Salvar" da
  PP a emitir com anexo e o envio ao financeiro com anexo novo.
- **Correção:** migration `20261019900001_pp_storage_policy_tolera_pasta_fora_do_tenant.sql`.
  Função `tenant_do_caminho_no_storage(name)` (uuid do primeiro segmento, ou
  NULL quando não é uuid; `case` garante a ordem) e as policies
  `pp_storage_*` a usam. Para os arquivos em `<tenant_id>/...` o acesso é o
  mesmo; a pasta das cópias fica invisível para `authenticated` e segue
  legível pela chave de serviço. Nenhum arquivo foi movido nem apagado.
- **Conferência:** antes, a listagem como GP Teste Claude (`set local role
  authenticated`) reproduzia o erro; depois, a pasta do job lista, o GP vê os
  433 arquivos do tenant e nenhuma das 112 cópias, e `storage.search`
  responde. Na tela, o GP Teste Claude gerou a PP-00266 (R$ 100,00,
  Fornecedor Teste) no TES-1025/26 pelo servidor da 3000, cujo código é
  anterior à 190: o PDF dela saiu sem selo. Em produção a equipe gerou a
  PP-00265 (ANI-1012/26) às 15h31 e a PP-00267 (2GB-1002/26) às 15h33.
- **Ficou para a produção:** PPs a emitir criadas no intervalo e ainda não
  geradas, em BOC-1003/26, DEE-1001/26, QPC-1001/26 (3), EDU-1001/26,
  2GB-1002/26 e AMB-1002/26. Algumas podem ser repetição da mesma tentativa.
- **Risco que fica:** as policies dos outros buckets (avulsas, faturamentos,
  NF, fornecedores, freelancers etc.) têm o mesmo cast. Hoje esses buckets
  só têm pasta de tenant na raiz (conferido em 19/10); uma pasta fora disso
  quebra a listagem do bucket inteiro do mesmo jeito. Seis deles foram
  blindados no mesmo dia: ver a nota (8).

## ⚠️ Nota de 2026-10-19 (8) — Mais seis buckets toleram pasta fora do tenant

- **Por quê:** prevenção. A mesma pasta fora do padrão que travou o "Gerar
  PP" derrubaria a listagem de qualquer bucket com o cast cru. Nenhum dos
  seis tinha pasta assim; nada estava quebrado.
- **O que mudou:** migration `20261019900002_storage_policies_toleram_pasta_fora_do_tenant.sql`.
  As 18 policies de `impostos`, `fornecedores`, `envios-faturamento`,
  `orcamento-importacoes`, `faturamentos-nf` e `contas-avulsas` trocam o
  `::uuid` por `tenant_do_caminho_no_storage` (`alter policy`: nome, comando,
  papel e tipo ficam). A regra de acesso é a mesma; uma pasta estranha na
  raiz fica invisível em vez de dar erro. Escolha do Tiago: os três buckets
  da outra frente (`colaboradores-nf`, `contratacoes-anexos`,
  `freelancer-arquivos`) ficaram de fora.
- **Conferência:** antes de aplicar, as expressões antiga e nova deram o
  mesmo resultado nos 486 caminhos com pasta de tenant, como administrador,
  financeiro, produtor dono de importação e freelancer. Como `authenticated`
  (`begin read only` + `set local role`), administrador, financeiro, RH,
  GP, produtor, freelancer e o produtor dono de uma importação veem a mesma
  quantidade de arquivos antes e depois nos nove buckets. Com uma pasta
  `_teste-blindagem/` inserida e desfeita na mesma transação, o `impostos`
  dava "invalid input syntax for type uuid" antes; depois, os seis buckets
  listam normalmente (inclusive `storage.search`) e a pasta não aparece.

## ⚠️ Nota de 2026-10-19 (9) — Titular freela da verba: a FK passa para `freelancers` (decisão 171)

- **Sintoma (relatado pela produção):** "insert or update on table
  "pedidos_compra_a_emitir" violates foreign key constraint
  "pedidos_compra_a_emitir_verba_freela_id_fkey"" ao salvar ou gerar a
  reemissão da PP-00127 (verba de produção). Valia para qualquer verba com
  titular freela, em qualquer job, desde as 16h24; colaborador e terceiro
  seguiam normais.
- **Causa:** às 16h24 a migration `pessoas_para_verba_le_freelancers` trocou
  a origem da lista "Titular da verba" da tabela provisória `freelas` (70) para
  `freelancers` (221, migradas do RH). As FKs `verba_freela_id` de
  `pedidos_compra` e `pedidos_compra_a_emitir` seguiam em `freelas`, e as duas
  tabelas não têm id em comum. O titular da PP-00127 é um GP que só existe em
  `freelancers`.
- **Correção:** migration `20261019900003_titular_freela_da_verba_vem_de_freelancers.sql`
  (destrutiva, autorizada pelo Tiago). As duas FKs apontam para `freelancers`
  (`on delete restrict`, `not valid`). As referências antigas trocaram pelo
  CPF: 13 de 14 PPs e 14 de 15 PPs a emitir, com os gatilhos de usuário
  desligados no UPDATE (o `updated_at` das 29 linhas e os 739 eventos ficaram
  iguais). As 2 que sobram apontam para o "ZZ Freela Teste 164", sem CPF: a
  PP-00158 (cancelada) e uma PP a emitir de teste, ambas no TES-1025/26.
  `freelas` continua no banco.
- **Conferência:** no TES-1025/26, pelo servidor da 3000, "Salvar" de uma
  verba de produção com o titular freela que só existe em `freelancers`
  gravou a PP a emitir; "Gerar PP" gerou a PP-00274 com PDF. A PP-00274 foi
  cancelada depois.
- **O que falta (não resolvido aqui):** a PP com titular freela sai **sem
  conta**. O gatilho `pp_foto_do_colaborador` só copia a conta do colaborador
  do RH; `freelancers` tem conta em 208 dos 221, mas em texto livre (199
  bancos só pelo nome, 43 contas sem dígito). A PP-00127 foi recusada pelo
  financeiro justamente por estar sem os dados bancários.

## ⚠️ Nota de 2026-10-19 (10) — Prestação de contas da verba, documento a documento (decisão 189)

Redesenho aprovado pelo Tiago (versão A, "Junta e envia no fim"). Revê a 081
no lado da produção:

- **Onde:** além da trilha da aba de PPs, o **cartão da verba no "PPs" da
  Planilha Interna** (`painel-pps-item.tsx`, `PrestacaoNoCartao`) mostra a
  barra do comprovado, uma linha de onde a prestação está e o botão
  "Prestar contas / Continuar prestação / Corrigir prestação" (ou "Ver
  prestação"). O painel fecha e a gaveta abre (`job-item-realizado-table.tsx`,
  como a ficha "Ver PP"); fechar a gaveta devolve ao painel. A permissão vem
  de `ppsQuePossoPrestarContas` (página → `JobRealizadoSection` → tabela).
- **A gaveta** (`pps/prestar-contas-drawer.tsx`, reescrita): cada arquivo
  sobe e fica salvo como **rascunho** na hora; os campos se salvam a cada
  pausa (700 ms) ou ao sair do campo, sem revalidar a página — ela se
  atualiza quando a gaveta fecha. Vale **desde o envio da PP ao financeiro**;
  o envio só libera com a verba paga. Os 7 tipos, com os campos de cada um
  (`lib/calculos/prestacao-da-verba.ts`); boleto e contrato sem valor, fora
  da soma. NF e fatura já vêm com o CNPJ da PP como tomador.
- **Actions** (`pps/actions-prestacao.ts`): `salvarDocumentoPrestacao`,
  `removerDocumentoPrestacao` e `enviarPrestacaoVerba` (agora sem a lista de
  documentos: envia o que está salvo).
- **Aba de PPs** (`job-pps-section.tsx`): o botão aparece pela regra
  `producaoEditaPrestacao`; com o cancelar na linha (verba em avaliação), vira
  ícone. Coluna Status com o selo à esquerda e o da verba em duas linhas
  (`SituacaoVerbaChip duasLinhas`); `colgroup` com larguras fixas (92, 108,
  134, 144, 136, 46).
- **Textos:** "preste contas pelo PPs da planilha ou pela aba de PPs" na ficha
  "Ver PP" e no envio para encerramento.
- **Conferido em 19/10/2026 no TES-1001/26, PP-00261** (verba de produção de
  R$ 3.000,00): gerada e enviada pela tela; com a PP em avaliação, quatro
  documentos (NF 4521, cupom 9812, recibo 014 e boleto 4521) anexados e
  salvos — rascunho no banco, sem evento, invisível ao financeiro, envio
  travado. Paga na Conta Teste, o envio recusou o boleto sem data (a gaveta
  disse qual documento e marcou o campo); completo, saiu com R$ 1.716,40 (o
  boleto fora da soma). Reprovada pelo financeiro, a correção (CPF do recibo)
  foi pelo cartão da Planilha Interna e reenviada. Aprovada, a linha ficou
  "Concluída" depois da baixa do estorno.

## ⚠️ Nota de 2026-10-19 (11) — Titular da verba: freela encerrado sai da lista (decisão 171)

- **Por quê:** desde as 16h24 a lista "Titular da verba" lia os 221 freelas de
  `freelancers` sem filtro, inclusive os 157 com o contrato encerrado. O
  titular da PP-00127 era um deles. Resolvido o caso (a PP saiu como
  "Terceiro (fornecedor)", PP-00276), o Tiago pediu a lista de volta ao normal.
- **O que mudou:** migration `20261019900004_titular_da_verba_sem_freela_encerrado.sql`.
  `pessoas_para_verba` só leva o freela que não está "Encerrado" no módulo de
  Freelancers (`freelancers_com_status.status_calculado`, a mesma situação da
  tela do módulo). Colaboradores não mudam: já eram só os ativos do RH.
- **Conferência:** no TES-1025/26, pelo servidor da 3000, a lista do
  formulário trouxe 274 pessoas (210 colaboradores ativos e 64 freelas, todos
  "Sem minuta"), sem o titular da PP-00127. A lista provisória antiga tinha 69
  freelas ativos; 59 deles seguem na lista, 9 estão encerrados no módulo novo.
  A única PP a emitir com freela encerrado é um teste do TES-1025/26: ao
  salvar, pede o titular de novo.

## ⚠️ Nota de 2026-10-19 (12) — O item da planilha no PDF da PP (decisão 191)

- **Por quê:** o PDF da PP trazia o "Serviço" digitado por quem gera, mas não
  de qual linha da planilha a PP sai. O Tiago pediu o nome do item no
  documento (17/10) e aprovou a versão A do protótipo
  (https://claude.ai/artifact/6iho6wNwqbgzHrc6CaYMAn) em 19/10.
- **O que mudou:** a linha "Item: <nome>" sai embaixo do "Serviço", na célula
  que ficava vazia ao lado do "Prazo de Pagto" (ou das "Parcelas"). O
  documento não cresce. Vale para todos os formatos (fornecedor, verbas,
  reembolso, prévia e selos) e para todo PDF gerado ou refeito; os emitidos
  antes ficam como estão. `itemNome` é obrigatório em
  `renderPedidoCompraPDF` e em `renderizarDocumentoDaPP`; quem relê a PP
  gravada (`refazerPdfDaPP`, `atualizarVencimentoDaPP`) traz o nome pelo
  embed `ITEM_DA_PP`.
- **Conferência:** no TES-1001/26, linha "Item 7": a PP-00286 gerada, editada e
  cancelada pela tela saiu com "Item: Item 7" nos três PDFs (geração, edição
  e o selo de cancelada, que passa pelo `refazerPdfDaPP`). Os demais formatos
  foram conferidos pelo gerador. A prévia e o "Atualizar vencimento" não foram
  exercitados na tela.
- **Achado à parte (corrigido em 21/10/2026, ver a nota de 2026-10-21):** a
  "Emissão" do PDF usava o dia UTC de `created_at`. A PP-00286, gerada às
  23h17 de 19/10 (Brasília), saiu com "Emissão: 20/10/2026", enquanto o selo
  do mesmo documento diz "Cancelada em 19/10/2026". Acontecia com toda PP
  gerada entre 21h e meia-noite.

## ⚠️ Nota de 2026-10-19 (13) — Conta ou PIX do titular da verba (decisão 193)

- **Por quê:** a PP de verba do freela (e do colaborador sem conta no RH)
  saía sem dados bancários, e o financeiro passou a recusá-la (PP-00127).
- **O que mudou:** migration `20261019900005_conta_do_titular_da_verba.sql`
  e o formulário da PP. Quem paga pelo cadastro — colaborador com conta ou
  PIX na ficha (171) e freela com PIX completo no cadastro de freelas — não
  vê campo: o gatilho `pp_foto_do_colaborador` copia o pagamento para a PP, e
  a linha embaixo do titular diz de onde. Quem não paga pelo cadastro digita
  o PIX ou a conta no campo "Pagamento" (`pagamento-do-titular-field.tsx`),
  obrigatório no Salvar e no Gerar, conferido no servidor
  (`lib/validations/pagamento-do-titular.ts`). A revisão ganhou "Dados
  bancários". Vale também para o reembolso.
- **No banco:** `pix_do_cadastro_do_freelancer` (fechada para a tela),
  `pessoas_para_verba` com `paga_pelo_cadastro`, e o gatilho preservando o
  pagamento digitado enquanto a PP está "gerada" (enviada, não muda). Em
  19/10: 46 dos 64 freelas ativos vão automático; 18 colaboradores sem
  ficha digitam.
- **Conferência no banco** (bloco desfeito no fim): freela com PIX completo
  sai com o PIX e o CPF do cadastro e ignora o que a tela mandar; o digitado
  fica na PP gerada, muda numa edição e não muda depois do envio;
  colaborador com ficha continua com a ficha.

## ⚠️ Nota de 2026-10-19 (14) — A IA lê o anexo da PP logo que ele sobe (decisão 192)

Ideia do Tiago de 16/10/2026, depois das PP-00197 e PP-00198 (decisão 178).
Protótipo aprovado em 17/10. Regra completa na decisão 192.

- **O que mudou:** na PP comum, todo PDF anexado é lido pela IA assim que
  sobe, no formulário (Gerar PP e PP a emitir) e no envio ao financeiro. A
  leitura preenche **só o que está vazio**:
  - tipo e número;
  - na NF, também a data e o valor;
  - o CNPJ da California do documento, quando o campo ainda está no CNPJ
    da PP.

  Cada campo preenchido leva o selo âmbar "IA" até alguém mexer nele.
  Embaixo do arquivo aparece o estado da leitura ("lendo o documento…",
  "lido pela IA", "lido pela IA, com dúvida: confira", "não deu para ler:
  escolha o tipo").
- **Fora:** imagens, verba de produção e reembolso (`useAnexosEmEdicao`
  sem o terceiro argumento não lê). O servidor não muda: as travas da NF no
  envio, do boleto e do CNPJ continuam as de antes.
- **Custo e cache:** mesma chave e mesmo `gpt-4.1-mini` da leitura de NF.
  O cache é `nf_extracao_cache` com `modelo = gpt-4.1-mini|documento-v1`.
  A auditoria grava `pp.anexo.lido_por_ia`. O `custo_usd_estimado` das duas
  leituras passou a usar o preço do gpt-4.1-mini (`custoEstimadoUsd`).
- **Sem migration.**
- **Pendente: a conferência com a IA de verdade.** A conta da OpenAI está
  sem crédito desde 19/10/2026, 15h39 ("429 You have no credits
  remaining"), o que derruba também o botão "Ler NF automaticamente". Até o
  crédito voltar, cada PDF da PP comum termina em "não deu para ler:
  escolha o tipo". O Tiago decidiu subir assim mesmo (20/10). Com crédito,
  conferir pelo roteiro do fim da decisão 192.

## ⚠️ Nota de 2026-10-21 — A "Emissão" do PDF da PP no dia de Brasília (revisão da decisão 191)

- **Por quê:** a "Emissão" do bloco de metadados e o "Data" do rodapé
  cortavam o ISO do `created_at` (`fmtDate`, `iso.slice(0, 10)`), que é
  `timestamptz`: na Vercel, em UTC, toda PP gerada entre 21h e meia-noite
  de Brasília saía com o dia seguinte. Achado na PP-00286 do TES-1001/26
  (nota de 2026-10-19 (12)): gerada às 23h17 de 19/10, "Emissão:
  20/10/2026" ao lado do selo "Cancelada em 19/10/2026".
- **O que mudou:** as duas impressões do `created_at` em
  `lib/pdf/pedido-compra.ts` passam por `formatDiaBr`, o mesmo do selo. O
  `fmtDate` fica só para as colunas `date` (vencimento das parcelas, "Prazo
  de Pagto", datas dos deslocamentos do reembolso), que não podem passar
  pelo `new Date()`. Sem migration.
- **Conferência:** pelo gerador, com `TZ=UTC`, `created_at` em
  2026-10-20T02:00Z e `cancelada_em` em 2026-10-20T02:30Z (23h e 23h30 de
  19/10 em Brasília), PP de fornecedor em 3 parcelas e reembolso de veículo
  próprio. Antes: "Emissão 20/10" e "Data 20/10" com "Cancelada em 19/10".
  Depois: as três em 19/10; vencimentos (30/10, 30/11, 30/12) e
  deslocamentos (14/10, 15/10) iguais aos de antes.
- **PPs já emitidas com o dia trocado (21/10, 03h):** 10 de 256, todas com
  `created_at` entre 00h e 03h UTC. Nenhuma foi refeita.
  - 6 ainda "geradas" (PP-00211 a PP-00216 do BOC-1003/26, 15/10 entre
    21h52 e 22h50; impresso 16/10): o envio ao financeiro refaz o PDF pelo
    `refazerPdfDaPP` a partir do `created_at`, então saem certas sozinhas
    no envio (ou numa edição ou no "Atualizar vencimento").
  - 2 de teste, canceladas (PP-00285 do TES-1025/26 e PP-00286 do
    TES-1001/26).
  - 2 reais já no financeiro, em avaliação (PP-00283 do ANI-1013/26 e
    PP-00284 do DEE-1001/26, 19/10 às 21h12 e 21h21; impresso 20/10): o
    Tiago decidiu deixá-las como estão (21/10). Se uma delas voltar e for
    reenviada, o envio refaz o PDF com o dia certo.

## ⚠️ Nota de 2026-10-21 (2) — o anexo da PO: só GP e administrador anexam; enviada, ninguém apaga (revisão da decisão 123)

- **Por quê:** o bucket `envios-faturamento` pedia só que a pessoa fosse do
  tenant para abrir, anexar e apagar. Qualquer login podia apagar a PO já
  enviada ao financeiro pelo console do navegador.
- **O que mudou:** migration `20261021500002`. Abrir continua com qualquer
  membro (o "Ver envio" aparece para todo papel). Anexar: administrador e
  gerente de projeto, os mesmos do botão. Apagar: os mesmos, e só antes de
  enviar (enquanto `jobs_envio_faturamento_anexos` não aponta o arquivo).
  Regras e conferência na decisão 123 §6. No código, só um comentário em
  `enviar-faturamento-dialog.tsx`.
- **Na tela, nada muda.**

## ⚠️ Nota de 2026-10-21 (3) — administrador na geração/edição acima do orçado (decisão 204)

- **Regra aprovada:** a trava fica na geração e edição da PP. Usa o
  acumulado do item (todas as PPs não canceladas menos devoluções
  aprovadas), antes do BV, somando a nova PP ou substituindo o valor antigo
  na edição. Igualdade libera. Somente administrador excede; a chave de
  envio do produtor não concede essa permissão. Salvar PP a emitir continua
  permitido. O envio preserva seus papéis e a confirmação do planejado.
- **Formulário:** só acrescenta Orçado do item ao cartão inicial. Mantém
  Planejado com o trio e Em PPs emitidas com a prévia e ícones de alerta
  (triângulo âmbar para planejado; escudo vermelho para orçado). O aviso sob
  o total contém somente ícone e título, sem cálculo ou explicação. Campos,
  ordem e rodapé restantes preservados conforme o protótipo aprovado.
  Gerar PP/Salvar alterações bloqueados para não admin acima do orçado.
- **Planilha:** total realizado excedente vermelho em Bruto e Líquido.
- **Proteção:** actions auditam a recusa; gatilhos recalculam sob trava da
  âncora, incluindo geração/edição concorrentes. Migrations `20261021850001`
  e `20261021850002` aplicadas e conferidas pelo MCP, sem backfill.
- Regras e verificação na [decisão 204](../decisions/204-administrador-nas-excecoes-do-orcamento-e-da-pp.md).

- **Conferência no navegador (21/10/2026):** build de produção local,
  sessão de GP de teste. Avisos âmbar/vermelho, rascunho acima do orçado,
  recusa do servidor pela revisão, geração de PP dentro do limite, edição
  até o valor exato do orçado, bloqueio de um centavo excedente e segunda PP
  de R$ 0,01 sobre acumulado no limite. Mesma trava pela aba PPs. Realizado
  excedente vermelho em Bruto/Líquido; versão com Resultado geral 18,6% e
  item excedente com valores vermelhos e aprovação desabilitada. PP criada
  somente para conferir foi cancelada, sem envio ao financeiro; realizado
  do item retornou a zero. Exceções de administrador conferidas nos testes
  automatizados e SQL isolado, sem sessão administrativa de produção.

- Build final repetido após integrar `a40e1e4d` (feedback de validação do
  formulário). No navegador, 2.000 + 8.000,01 bloqueia em orçado de 10.000;
  2.000 + 8.000 libera, mantendo o aviso de planejado. “Salvar” disponível.
  40 testes automatizados e 22 cenários SQL aprovados; lint/typecheck/build
  passaram, com apenas o aviso anterior de ARIA no `multi-select`.


## Revisão visual — 22/10/2026 (decisão 204)

- Total realizado excedente passa de vermelho da marca para vermelho
  vibrante `text-red-600` (#dc2626), em Bruto e Líquido, para aumentar o
  contraste. A comparação continua sobre o acumulado bruto do item.
- Demais cores, formulário da PP, cálculos e permissões preservados.
- **Conferência:** build de produção, lint e tipos aprovados (apenas o
  aviso de ARIA anterior no `multi-select`); 40 testes existentes passaram.
  No navegador com GP de teste, orçado azul e planejado excedente vermelho,
  Resultado geral com fundo/rótulos verdes e só o percentual vermelho,
  realizado em `rgb(220, 38, 38)` nas vistas Bruto e Líquido. Prints da
  revisão de 22/10 capturados. Nenhum dado operacional alterado.


## Planejado excedente em todas as planilhas — 22/10/2026

- O total planejado fica vermelho ao ultrapassar o orçado nas linhas,
  subtotais de grupo e totais comparáveis. A mesma regra cobre Jobs,
  leitura do financeiro, histórico e visões agregadas de Jobs/Orçamentos,
  além da referência do planejado no formulário da PP.
- Comparação sobre o bruto, antes do BV; a vista Líquido preserva o alerta.
  Igualdade e valores dentro do orçado mantêm o verde.
- Sem alterar cálculo ou permissão. Os tons alternativos do alerta e dos
  totais normais do realizado estão apenas no protótipo para escolha.
- **Conferência:** 40 testes existentes passaram. No build de produção
  local, navegador autenticado como GP de teste: Item 1 de Jobs e da
  visão agregada com R$ 20.000 planejados para R$ 10.000 orçados exibe
  apenas o total planejado vermelho; orçado azul e valores dentro do
  limite verdes. Bruto/Líquido preservam o alerta; print capturado.
  Sem alteração de dados operacionais.


## Paleta “Grafite e cinza” aprovada — 22/10/2026

- Opção 3 do protótipo completo: totais de Orçado/Planejado/Realizado
  grafite (`#292929`), unitário/QT/D/M cinza (`#606060`); subtotal e total
  geral seguem a mesma regra. Fundos, bordas e cabeçalhos preservados.
- Fonte única `NUMEROS_PLANILHA` em `_planilha/blocos.ts`, compartilhada
  pelas planilhas individuais, agregadas, financeiro/histórico e BV.
  Prévias de importação também usam totais neutros.
- Totais de custo excedentes preservam o vermelho vibrante com comparação
  sobre o bruto, mesmo na vista Líquido. Sublinha de BV cinza.
- Sem mudar cálculo, permissão, consulta, navegação, grade ou campos da PP.
  Estados especiais de errata/save e painéis de resultado preservados.
- **Verificação:** 41 testes de limites, composição do resultado,
  Mídia Off e prestação de verba passaram; build/lint/tipos aprovados
  (`NODE_OPTIONS=--max-old-space-size=8192`; permanece somente o aviso
  anterior de ARIA no `multi-select`). Navegador com build de produção e
  GP de teste: planilhas individuais de Jobs/Orçamentos, visão agregada
  de Jobs e mini-planilha do BV. Confirmados `rgb(41, 41, 41)` nos totais,
  `rgb(96, 96, 96)` em unitário/QT/D/M e `rgb(220, 38, 38)` nos totais
  excedentes, preservando fundos. Bruto/Líquido e BV conferidos, prints
  capturados. Nenhum dado operacional alterado.

## ⚠️ Nota de 2026-10-22 — Aviso das PPs já prontas ao ligar a chave do produtor (decisão 174)

- Ao ligar "Envia PPs ao financeiro" no pop-up "Equipe", o job que já tem
  PP "pronta para envio" mostra sob a chave que ela segue na fila do GP e
  que o Produtor Responsável, com a chave, também pode enviá-la. Só aviso:
  nada muda no envio. Nasceu do relato da GP do ANI-1001/26 (19/10), que
  não era bug — ver a nota de 22/10 na
  [decisão 174](../decisions/174-equipe-do-job-e-envio-de-pp-pelo-produtor.md).

## ⚠️ Nota de 2026-10-22 — o envio pela aba Pedidos de Produção vale para toda PP gerada (revisão da decisão 160)

- O avião da trilha da aba Pedidos de Produção só aparecia na PP gerada com
  algum arquivo anexado (decisão 160 §4). Agora aparece em toda PP gerada,
  para quem envia, como o "Enviar ao financeiro" do painel do item: a nota
  entra no próprio pop-up. Relato do Tiago na PP-00355 (AMB-1041/26), gerada
  sem arquivo.
- A exigência da NF não mudou: o servidor recusa o envio sem nota.
- **Verificação:** no TES-1025/26, a PP-00266 (gerada, 0 anexos) passou a
  mostrar o avião ao lado do lápis e do cancelar; o pop-up abriu com
  "Anexar arquivos" e, ao enviar sem arquivo, recusou com "Anexe a nota
  fiscal do fornecedor." — a PP seguiu `gerada`, sem `enviada_financeiro_em`
  e sem anexo no banco. Ver
  [decisão 160](../decisions/160-pp-pronta-para-envio-e-envio-pela-aba.md).
- ⚠️ **Ordem dos ícones (2026-10-22).** Na PP gerada, a trilha passou a ser
  lápis → avião → cancelar (antes o avião vinha primeiro). Conferido na
  PP-00355: botões na ordem "Editar", "Enviar ao financeiro", "Cancelar".

## ⚠️ Nota de 2026-10-23 — a linha da Planilha Interna abre em sublinhas, uma por PP (decisão 208)

- Toda linha com PP ganha uma seta ao lado do nome; ela abre as PPs embaixo
  da linha, uma por sublinha, como a planilha exportada: "↳ PP-00214 · Pago
  — serviço", sem fornecedor nem titular, com R$ Unit., QT, D/M e Total no
  Realizado. Com duas PPs ou mais a linha mostra só o total; a sublinha
  devolve o detalhe de cada gasto.
- "Exibir › PPs abertas em todas as linhas" abre todas. Clicar na sublinha
  abre o painel do item (o mesmo da trilha). Na errata as PPs ficam
  fechadas.
- Responde ao caso da verba do ANI-1001/26: várias PPs na linha da verba,
  sem errata, e cada gasto visível na planilha.
- **Conferido** no TES-1014/26 (8 PPs em 4 linhas), com Save e as duas
  rentabilidades ligadas. Ver
  [decisão 208](../decisions/208-pps-em-sublinhas-na-planilha-interna.md).

## ⚠️ Nota de 2026-10-23 (2) — a PP no cartão corporativo (decisão 209)

- Quarto tipo de PP em "Fornecedor & Empresa": **Cartão corporativo**, ao
  lado de Normal, Verba e Reembolso. Sem fornecedor: no lugar do campo, a
  **Plataforma** e o **Link da compra**, lado a lado e obrigatórios
  (`cartao-corporativo-field.tsx`, régua em
  `lib/validations/cartao-corporativo.ts`).
- Parcelas: "Na fatura do cartão, pelo financeiro" (a PP sai com uma). O
  prazo segue as janelas. Anexos opcionais, sem o tipo "Nota fiscal".
- A revisão mostra a plataforma e o link; o envio ao financeiro não pede
  documento; o painel e a aba de PPs dizem "Cartão corporativo —
  {plataforma}". O PDF troca os dados bancários e o bloco do fornecedor
  pelo bloco "PAGAMENTO NO CARTÃO CORPORATIVO".
- **Conferido** no TES-1001/26: PP-00397 gerada, enviada e aprovada. Ver
  [decisão 209](../decisions/209-pp-no-cartao-corporativo.md).

## ⚠️ Nota de 2026-10-26 — o tipo da chave PIX no cadastro do freela (decisão 212)

- **Por quê:** completa a 193. A PP de verba ou reembolso do freela leva o
  PIX do cadastro sozinha quando o tipo da chave se sabe; o cadastro não
  guardava o tipo, e 13 freelas ativos ainda digitavam o PIX na PP.
- **O que mudou:** `freelancers.pix_tipo` e `freelancers.tipo_conta`
  (migration `20261026500001_tipo_do_pix_e_da_conta_do_freela.sql`), e a
  seção Pagamento do cadastro do freela (editar, novo, diálogo de 5 passos e
  link) com PIX e conta sempre à vista
  (`freelancers/_components/pagamento-do-freelancer.tsx`).
  `pix_do_cadastro_do_freelancer` usa o tipo gravado quando há; sem ele,
  deduz como na 193. O telefone passa a ir automático.
- **Para a PP:** nada muda no formulário da PP. Um freela passa a ir
  automático assim que o RH escolhe o tipo da chave dele no editar.
- **Chaves antigas:** as 45 chaves que não se deduziam ganharam o tipo pelo
  banco (`20261026500002`), cada uma com uma só leitura (CNPJ ou CPF do
  próprio freela, ou celular que não forma CPF válido). Dos 64 freelas
  ativos, os 59 com PIX vão automáticos (eram 46); os 5 sem PIX digitam na
  PP. Ver
  [decisão 212](../decisions/212-tipo-do-pix-e-da-conta-no-cadastro-do-freela.md).

## ⚠️ Nota de 2026-10-26 — Histórico: a troca de mês mantém a versão (revisão da decisão 186)

- No mensal, clicar noutro mês da régua com uma versão antiga na tela voltava
  à atual. O `JobRealizadoSection` descartava o histórico quando a lista de
  linhas mudava de referência; a troca de mês (`?mes=`) entrega uma lista
  nova com o mesmo conteúdo. Agora a comparação é pelo conteúdo
  (`assinaturaDaPlanilha`): errata, alteração e save continuam descartando o
  histórico; a troca de mês, não.
- Conferido no TES-1002/26 (versão de 22/09 → novembro) e no TES-1025/26
  (errata de teste do Item 4: histórico recarregado com 7 momentos).
- Possibilidade futura registrada na 186: atalho "ver esta versão" nos cards
  de Erratas e de Alterações do Financeiro.

## ⚠️ Nota de 2026-10-26 (2) — o tipo de conta no PDF da PP

- O "Tipo de Conta" do PDF saía como o banco grava: "corrente", "poupanca"
  (sem cedilha), "pagamento". Agora sai "Conta corrente", "Conta poupança" e
  "Conta de pagamento" (`fmtTipoConta` em `lib/pdf/pedido-compra.ts`), no
  bloco do titular da verba e no do fornecedor. Sem tipo, fica em branco —
  o PDF não supõe "corrente".
- Vale para os PDFs gerados daqui em diante; os já arquivados ficam como
  foram emitidos.
- Conferido montando o PDF com dados fictícios (titular com poupança,
  fornecedor com conta de pagamento e sem tipo).
- O "Tipo de Chave PIX" também: sai com o rótulo das telas (`PIX_TIPOS` de
  `lib/pix`) — "CPF", "CNPJ", "E-mail", "Telefone", "Chave aleatória" — em
  vez de "email" e "aleatoria" (`fmtTipoPix`). Conferido do mesmo jeito,
  com os cinco tipos e sem PIX.

## ⚠️ Nota de 2026-10-26 (3) — As apresentações do projeto na ficha do job (decisão 213)

O card PROJETO da aba "Informações do Job" ganha "Apresentação", depois do
período do projeto: os arquivos anexados no formulário do projeto. Cada
nome abre o arquivo numa aba nova; sem nenhum, "Nenhuma anexada". Vale nas
três telas da ficha (Jobs, Financeiro › Jobs e Abertura de Job), lido em
`carregarDetalheDoJob` junto das outras consultas.

## ⚠️ Nota de 2026-10-26 (4) — O cliente é do job, que o leva do orçamento (decisão 215)

- O card JOB da ficha mostra "Cliente · Marca"; o cliente saiu do card
  PROJETO.
- `jobs.cliente_id` é o cliente do job (o do orçamento, mantido pelo
  banco). Ficha, PDF da PP, saves, envio para faturamento (portal, CNPJ,
  envio em lote) e o chat das PPs leem dele. Jobs › projeto mostra os
  clientes dos jobs do projeto.

## ⚠️ Nota de 2026-10-26 (5) — Mídia System: a PP vai sem NF durante a auditoria do cliente (decisão 216)

- **Por quê:** o job que o cliente manda para a auditoria da Mídia System
  não tem NF enquanto ela corre, e o envio da PP exigia a nota.
- **O que mudou na produção:** o selo "Mídia System · em auditoria / NFs
  liberadas" no cabeçalho do job. Em auditoria, o envio da PP comum aceita
  zero anexo ("Anexos · opcionais na auditoria") e a PP mostra "Sem NF"
  embaixo do status. Depois que o financeiro libera as NFs, ela fica
  "Aguardando prestação" e a NF vai pelo mesmo "Prestar contas" da verba
  (aba PPs e painel "PPs" do item), na mesma gaveta, sem "Não houve gasto"
  nem saldo. As próximas PPs voltam a exigir a NF.
- **Encerramento:** trava até a prestação aprovada, também durante a
  auditoria ("1 PP sem NF da Mídia System: PP-…").
- **Conferido** no TES-1029/26 (P-0006/26): PP-00572 do envio sem anexo à
  prestação aprovada. Ver [decisão 216](../decisions/216-midia-system.md).

## O código do projeto sai das telas — 27/10/2026 (decisão 217)

- Lista de Jobs: o cabeçalho do grupo e o cartão "Descritivo do projeto"
  ficam só com o nome. A agregada perde a linha do código acima do título.
- Ficha do job: o código saiu do cabeçalho da coluna "Projeto"; o link do
  projeto passou para "Nome do projeto". O card "Origem" mostra só o nome.
- Equipe: subtítulo "Teste · 4 pessoas"; o motivo "Produtor do orçamento"
  usa o nome do orçamento.
- Tela da PP (Origem no job): "projeto · cliente", sem código.
- **Conferência (27/10/2026):** no Chrome, logado como administrador, no
  `P-0006/26 · Teste` e nos jobs TES do projeto: um verificador procurou
  `P-`/`F-NNNN/AA`, "código do projeto" e "nome ou o código" no texto
  visível, nas dicas e nos placeholders de cada tela e pop-up — zero em
  todas. Prints de antes e depois na página
  https://claude.ai/artifact/V2i6P4pthYtNJahKEAnWJG.

## Os três meses do trimestre — 27/10/2026 (decisão 219, entrega 1)

- Planilha interna do job mensal (produção e financeiro): abre no bloco
  "Total" (era "Trimestre") quando a URL não pede mês.
- A faixa fixa "Outubro já foi enviado para faturamento: errata e consumo de
  save ficam travados nesse mês" saiu da régua. Com a errata ligada, clicar
  numa linha de mês enviado mostra acima da planilha do mês "Outubro já foi
  enviado para faturamento: as linhas desse mês não mudam pela errata."
  (× fecha; recolher grupo não conta).
- **Conferência (27/10/2026):** TES-1002/26 (outubro na fila do financeiro):
  abriu no Total sem a faixa; com "Realizar errata", o clique numa linha de
  outubro mostrou o aviso, o × fechou e recolher o grupo não o trouxe de
  volta. Errata fechada sem registrar.

## ⚠️ Linha vermelha fora da trava de administrador da PP (2026-10-27)

- Na linha vermelha ("só realizado"), gerar ou editar PP acima do orçado
  não pede mais administrador: o GP gera e envia ao financeiro como em
  qualquer linha. A confirmação de planejado no envio continua.
- Aplicação (`bloqueioGeracaoPPPorLimite`, formulário da PP) e banco
  (`pp_confere_orcado_na_geracao`, migration `20261027950001`).
- Regras e verificação na [decisão 204](../decisions/204-administrador-nas-excecoes-do-orcamento-e-da-pp.md#revisão-de-27102026--linha-vermelha-fora-da-trava-da-pp).

## ⚠️ Nota de 2026-10-27 — o mês que faltou entra pela errata (decisão 219, entrega 2)

- Job de Fee ou Always On com mês faltando no trimestre: com "Realizar
  errata", os meses que faltam aparecem tracejados na régua; o clique
  inclui o mês com os itens do último mês do job ou vazio. A errata abre
  mesmo com todos os meses do job enviados, se falta mês.
- "Confirmar errata" lista os meses novos; o mês vazio não entra (o
  servidor recusa mês novo sem linha).
- No banco o mês entra também na versão aprovada, vazio, com um
  agrupamento-âncora vazio, marcados com a errata (`incluido_na_errata_id`).
  O período do job passa a cobrir o mês. O financeiro revisa a abertura e
  informa a data de recebimento do mês novo.
- Defeito antigo corrigido: errata que criava agrupamento sem reordenar
  linhas não gravava ("cannot extract elements from a scalar").
- **Conferência (27/10/2026):** TES-1035/26 (do `ZZ Teste 219 mês pela
  errata`, só outubro): novembro entrou pela errata com a linha de
  outubro; dezembro vazio não entrou; revisão da abertura pendente.


## ⚠️ Nota de 2026-10-27 — Comitê de Aprovações (decisão 223)

A exceção da 204 deixou de ser "só o administrador". No formulário da PP, quando o realizado do item com ela passa do orçado, "Gerar PP" vira "Solicitar aprovação": salva a PP a emitir e a envia ao Comitê. O cartão dela no painel do item mostra Aguardando aprovação / Devolvida / Aprovada (já pode gerar). O Comitê não gera a PP.

- Regras configuráveis em **Comitê de Aprovações → Configurações**
  (`comite_config`); sem linha, os padrões de antes (20%, planejado e
  realizado acima do orçado, linha vermelha fora, administrador direto).
- **Volta ao Comitê só se piorar:** a PP (ou a reemitida, pela cadeia de `refaz_pp_id`) gera e edita direto enquanto não ficar mais cara que o valor aprovado. A PP gerada não vai ao Comitê: a edição que passaria dele é recusada.
- Banco: `comite_pedidos` + os gatilhos da 204 lendo as regras e as
  aprovações (`20261027970001`, `20261027970002`).
- Detalhes na [decisão 223](../decisions/223-comite-de-aprovacoes.md).

## ⚠️ Nota de 2026-10-28 — os parâmetros do job (decisão 224)

- Honorários, impostos, as taxas do internacional, o câmbio e a base da
  Mídia Off agora podem ser do **job**: quando o financeiro os altera, o
  retrato vai para `jobs_parametros`, e a versão aprovada fica como o cliente
  aprovou. Toda leitura de job que usava os percentuais da versão passa por
  `comParametrosDoJob` (`lib/data/parametros-do-job.ts`); no banco,
  `vw_parametros_do_job` (que `vw_job_rentabilidade` e `vw_saves_por_job`
  passaram a ler). Leitura nova de job que use esses números deve seguir o
  mesmo caminho.
- A `JobRealizadoSection` ganhou a prop obrigatória `parametrosDoJob`: a
  linha só aparece nas telas do financeiro; a produção passa `null`.

## ⚠️ Nota de 2026-10-28 — "Cancelar" travado na linha com PP gerada (decisão 151)

- No modo errata, a calha oferecia "Cancelar" na linha com PP só gerada; o
  servidor recusava na confirmação ("tem o Pedido de Produção … no
  histórico"). Agora o botão nasce travado, com o motivo no `title`
  (`MOTIVO_CANCELAR_COM_PP`, `job-item-realizado-table.tsx`). Sem migration.
- Conferido no TES-1008/26 (Itens 3, 4, 5 e 7 do Agrupamento 1 travados;
  Item 6, sem PP, livre), sem gravar errata.
- Em aberto: linha com só PP cancelada (ver a nota na decisão 151).

## ⚠️ Nota de 2026-10-28 (2) — "Editar planilha" e a linha vermelha fora da errata (decisão 226)

- O "Realizar errata" virou **"Editar planilha"** ("Editando planilha"
  ligado). A barra fica neutra ("Planilha em edição", "Salvar") até haver
  mudança que é errata.
- **Linha vermelha não é errata:** só ela no rascunho → "Salvar linha
  vermelha" grava direto, sem pop-up (`salvarLinhasVermelhas`). Com errata
  junto, ela entra antes e fora da errata (seção própria no "Confirmar
  errata"). Não devolve ao mural, não trava o envio de PP (185) e o produtor
  a grava sem o GP. Vermelha em agrupamento novo da mesma errata fica nela.
- Banco: `jobs_itens_orcado.criada_por` e
  `adicionar_linhas_vermelhas_do_job` (migration `20261028800001`).
- O histórico da planilha (186) ganhou o momento "Linha vermelha".
- Em aberto: o BOC-1003/26 tem uma errata pronta com 7 vermelhas num
  agrupamento novo — segue esperando o GP.

## ⚠️ Nota de 2026-10-29 — agrupamento novo só de vermelhas e linha com PPs canceladas (decisão 226, revisão)

- O agrupamento novo composto **apenas** por linhas vermelhas nasce junto
  com elas, fora da errata (`gruposSoDeVermelhas` / `gruposForaDaErrata`;
  `jobs_grupos.criado_por`, migration `20261029800001`). Com item normal ou
  linha movida, segue errata. A nota de 28/10 sobre o BOC-1003/26 deixa de
  valer: no envio do GP, as 7 vermelhas e o agrupamento saem da errata.
- Linha com **todas** as PPs canceladas se cancela pela errata
  (`barrarCancelamento` ignora a PP cancelada).

## ⚠️ Nota de 2026-10-29 (2) — a PP paga por guia (decisão 227)

- O Pagamento da PP ganhou a quarta opção, **Guia** (taxa, licença ou alvará
  de órgão público), e as quatro opções têm a mesma largura. Os anexos
  ganharam o tipo **Guia**. Com Guia, "Exigidos no envio: Guia", e o envio
  ao financeiro pede a guia e **não pede NF** (`faltaNosAnexosDoEnvio` e
  `faltaNosAnexosParaEnviar`). O PDF da PP sai com "Pagamento: Guia".
- O meio pago pelo anexo passa pelas telas em `pagaPeloAnexo`
  (`"boleto" | "guia" | null`, `meioPeloAnexo` em `lib/types.ts`), no lugar
  do antigo `pagaPorBoleto`; o PDF recebe `pagamentoPeloAnexo`.
- Banco: valor `guia` no enum `documento_tipo` e nos CHECKs
  `pp_fora_do_cadastro_meio_valido` e `_formato` (migration
  `20261029900001`). A remessa não paga guia, como não paga boleto.
- A IA (192) passa a reconhecer a guia como tipo de documento.
- Conferido no TES-1035/26 como GP Teste: PP-00637 (Fornecedor Teste,
  R$ 450,00) gerada com Guia, PDF com "Pagamento: Guia", envio barrado com o
  anexo marcado Contrato ("Esta PP é paga por guia…") e aceito com o tipo
  Guia, sem NF. Não conferido: a leitura da IA (o `.env.local` local não tem
  a chave da OpenAI) e o cartão do financeiro ("Guia · Pagar pela guia
  anexada"), que o GP Teste não abre.
- Fora, de propósito (Tiago, 29/10): o código de barras da guia e como ela
  chega ao Contas a Pagar.

## ⚠️ Nota de 2026-10-30 — o "Recolher" e a linha do mês no job mensal (decisão 219)

- Na planilha interna do job mensal (produção e financeiro), o "Recolher
  todos" saiu da barra: cada mês tem o "Recolher grupos" na célula vazia
  do cabeçalho da tabela, e ele recolhe só os grupos daquele mês.
- Vista Total: título "4º trimestre de 2026 · N meses" com o "Recolher
  meses"; a linha do mês aberto encosta na tabela e mostra Faturamento,
  Resultado op. e Rentabilidade, sem o Custo planejado e sem o "Abrir
  {mês}" (a régua abre o mês).
- O job que não é mensal fica como era. Ver a nota de 30/10 na decisão 219.

## ⚠️ Nota de 2026-11-03 — a produção altera os parâmetros do job pela errata (decisão 233)

- A linha de parâmetros da 224 aparece também na Planilha Interna da
  produção (`parametrosDoJob` deixou de ser `null` em `jobs/[jobId]/page.tsx`):
  só leitura fora do "Editar planilha"; com ele, abre junto e vai na errata
  (`conteudo.parametros`), pronta ou registrada.
- Trava: a da errata — sem envio para faturamento, no mensal de nenhum mês.
  `edicao.cambioDepoisDaTrava` diz se o câmbio segue depois da trava (no
  financeiro, sim; na produção, não).
- `ConteudoErrata.parametros` é obrigatório; quem remonta o conteúdo da
  pronta precisa levá-lo (`carregar-detalhe.ts`).
- A linha de parâmetros não tem mais selo (revisão do mesmo dia): o card de
  Erratas mostra "Parâmetros do job" com o de → para, e o Histórico (186)
  mostra o momento com o chip do parâmetro. `DadosDoHistorico` ganhou
  `parametros` e `modeloPlanilha`; cada `VersaoDaPlanilha` leva os
  `parametros` dela e a `mudancaDeParametros`. O valor da versão antiga sai
  dos parâmetros dela.
- PP segue livre na errata só de parâmetros (a trava da 185 é por linha).

## ⚠️ Nota de 2026-11-03 (2) — o custo pago pelo sócio no realizado (decisão 236)

- Nos jobs de empresa com sócio (`empresas_socio_de_custos`; hoje a
  Ventura, com a Robotech), o painel "Destrinchar realizado" registra o
  custo que o sócio pagou: `jobs_custos_do_socio`, sem PP, sem título, fora
  do financeiro. Ele entra no realizado (`recalcular_realizado_do_item`
  soma os dois) e, por isso, no Resultado Op. e na rentabilidade.
- A quebra R$ Unit. × QT × D/M do realizado vale com UM lançamento no item,
  PP ou custo do sócio.
- Tela: faixa "Pago pela Robotech" e lista no painel; botão "Registrar custo
  Robotech" ao lado do "Nova PP para este item"; drawer próprio
  (`realizado/custo-do-socio.tsx`) com o resumo do item. A pílula da calha
  não muda; o tooltip e as sublinhas mostram o custo do sócio.
- Os dados chegam por contexto (`CustosDoSocioProvider`), montado em
  `jobs/[jobId]/page.tsx` e, em leitura, em `financeiro/jobs/[jobId]/page.tsx`.
  Fora do provedor a tela não muda.
- Só com o job aberto. Quem gera PP lança. A errata não cancela a linha com
  custo do sócio.

## ⚠️ Nota de 2026-11-04 — a errata pronta trava o envio de PP da linha (decisão 237)

- Com errata pronta parada no job, a PP da linha que ela altera ou cancela
  não vai ao financeiro. Gerar, editar e cancelar seguem livres; as outras
  linhas enviam normalmente. Antes, a PP podia sair no meio e a pronta
  deixava de passar pela trava da 040 §1 (caso do TNT-1001/26).
- Servidor: `barrarEnvioDePP` lê a pronta (`linhasNaErrataProntaDoJob`) e
  recusa com o nome do item; sem conseguir ler, trava. Auditoria
  `acao_negada`, motivo `linha_na_errata_pronta`.
- Tela: `linhasNaErrataPronta` sai do `carregar-detalhe.ts` para o painel do
  item (faixa âmbar e botão desabilitado) e para a aba de PPs (dica do
  botão), com o texto `TEXTO_LINHA_NA_ERRATA_PRONTA`.
- Testado no TES-1035/26 (PP-00825, cancelada; pronta descartada).

## ⚠️ Nota de 2026-11-05 — errata e PP sem trava mútua, só o Comitê (decisão 238)

- Saíram as travas do envio de PP pela errata: a linha alterada com a
  abertura em revisão (040 §4/185) e a linha da errata pronta (237).
  `barrarEnvioDePP` ficou só com o job não aberto.
- Saiu a 040 §1: a errata corrige linha com PP. Com a regra "Realizado
  acima do orçado" do Comitê ligada, não baixa o orçado abaixo do que a
  linha tem em PPs (`barrarErrataEmLinhaComPP`, função
  `realizado_em_pps_das_linhas_do_job`); abaixo disso, só o "Editar
  planilha" do financeiro. O tipo da linha com PP troca só entre AR, B, C,
  F e FI, como no financeiro. Cancelar linha com PP segue recusado.
- Tela: sem `linhasComEnvioTravado`, `linhasNaErrataPronta` nem
  `travadasPorPP`.
- Testado no TES-1003/26 (errata recusada e registrada; PP-00830 enviada
  com a revisão aberta e cancelada).

## ⚠️ Nota de 2026-11-06 — baixar e ver a PP (decisão 241)

- O PDF da PP sai como `PP-00613 - FORNECEDOR TESTE LTDA.pdf` (número e
  quem a PP paga: fornecedor, plataforma do cartão ou titular da verba) em
  todo lugar que baixa a PP: aba PPs, painel do item, tela da PP (produção
  e financeiro), conferência do envio e ⓘ dos títulos. Helper em
  `lib/nome-do-arquivo-da-pp.ts`.
- Botão de baixar ao lado do olho, na linha da aba PPs (coluna de 82 px) e
  no cartão da PP do painel do item (painel de 540 px, era 500).
- O olho do painel do item não abre mais aba nova: a PP abre ao lado do
  painel (`PPTela` com `aoLadoDoPainel`, não modal), com a NF lado a lado
  se houver e "Baixar PP" no topo; o painel segue funcionando.
- Na aba PPs e no "Visualizar" do Ver PP, a tela cheia esconde o anexo
  vazio, abre os dados recolhidos e ganha "Baixar PP" no topo.

## ⚠️ Nota de 2026-11-06 — PPs a emitir no Comitê na aba PPs e os filtros com número (decisão 242)

- A aba PPs mostra as PPs a emitir que foram ao Comitê, em cima da tabela:
  selo "PP a emitir", status "Em avaliação no Comitê", "Devolvida pelo
  Comitê" ou "Aprovada pelo Comitê" (dica com quem enviou, quando, motivo
  e resposta). Ações na trilha, as mesmas do cartão do painel do item:
  cancelar envio; editar, solicitar de novo e excluir; editar, gerar e
  excluir. Sem olho nem baixar: ainda não há documento.
- Saíram os quatro cartões do topo; o total vira o pé da tabela e
  acompanha os filtros.
- Filtros num controle só, na ordem do caminho da PP (Todas │ Comitê ›
  Gerada › Em avaliação › Pago │ Prestar contas · Rejeitado · Cancelada),
  todos com o número; ← → trocam. "Pronta para envio" deixou de ser filtro (voltou em 15/11, nota abaixo)
  (a marca na linha ficou vermelha); "Aguardando prestação" virou "Prestar
  contas".
- O cartão do painel do item diz "Em avaliação no Comitê" no lugar de
  "Aguardando aprovação".
- Dados: `page.tsx` monta `noComite` com `aEmitirPorItemId` e
  `comiteDaPP.pedidos`. Sem migration.


## ⚠️ Nota de 2026-11-06 (2) — o prazo de envio do 20/11 prorrogado até 06/11 (decisão 245)

- Exceção única à 157, aberta pelo Tiago em 06/11: a janela de 20/11/2026
  aceita envio até 06/11 (pela regra, era 05/11). Em 06/11 o calendário do
  formulário volta a acender o 20/11, e as PPs geradas com esse vencimento
  voltam a ter o "Enviar ao financeiro". A partir de 07/11 a regra volta, e
  a primeira janela é 08/12.
- Código: `PRAZOS_DE_ENVIO_PRORROGADOS` em `lib/calculos/janelas-pagamento.ts`,
  aplicada no fim do `dataLimiteDeEnvio`, por onde passam todas as travas
  da tela e do servidor. Só estende, nunca encurta. Sem migration.
- Provisório: o próximo passo é o financeiro registrar exceções pela tela.

## ⚠️ Nota de 2026-11-06 (3) — a produção cancela o envio da prestação (decisão 246)

- Com a prestação da verba em avaliação, quem presta contas cancela o
  envio de dois jeitos (as duas opções do protótipo, aprovadas juntas): o
  ícone ↶ "Cancelar envio da prestação" no cartão da verba (painel do item)
  e na trilha da aba PPs; e o "Cancelar envio" no rodapé da gaveta aberta
  pelo "Ver prestação", que vira edição na hora.
- Volta a rascunho no primeiro envio e a "reprovada" (com o motivo) no
  reenvio, com os mesmos documentos; a enviada com "Não houve gasto" volta
  a "Prestar contas". Histórico: "Envio da prestação cancelado".
- Na aba PPs, a linha da verba com a prestação enviada ganhou o ícone
  "Ver prestação".
- Banco: `cancelar_envio_prestacao_verba` e o evento
  `prestacao_envio_cancelado` (migration 20261106950001).
- Corrigida a trava de papel de `_verba_para_prestar` (migration
  20261106950003): na verba sem responsável, qualquer papel do tenant
  passava em salvar, remover, enviar e cancelar a prestação; agora só
  administrador, GP, produtor, o freela do projeto e o responsável da verba.


## ⚠️ Nota de 2026-11-09 — errata de save com o save avulso (decisão 247)

- A errata de save do job aberto e a gravação direta no job devolvido aceitam o save avulso como origem do consumo (`origensParaOBanco` separa job e save avulso pelo id). A conferência do cliente vale para os dois.

## ⚠️ Nota de 2026-11-10 — a errata renomeia o item que já existe (decisão 252)

- No "Editar planilha" da errata, o nome da linha que já existia passa a abrir (antes, só o da linha nova). Não abre na edição do financeiro, na linha cancelada, na travada pelo save e na linha com PP que chegou ao financeiro (cadeado "nome travado"). Com PP só gerada, o pop-up "Este item já tem PP" avisa que o "Item" dela muda junto.
- A renomeação vai como `item_renomeado` na estrutura da errata (organização, como a 162): "1 item renomeado" no rodapé e no pop-up, e "Nenhum valor alterado" quando é só isso. O nome vale no job e, pela leitura da 226, no orçamento. O histórico dos dois volta ao nome de antes e marca a linha como "renomeada".
- Banco: `registrar_errata_do_job` lê `estrutura.itens_renomeados` (migration `20261110800001`). Depois do registro, `refazerPdfsDasPPsGeradas` refaz o PDF das PPs geradas das linhas renomeadas.
- O P-0006/26 foi para o tenant Sandbox em 09/11/2026: a tela foi conferida só em rascunho num job real (2GB-1002/26, descartado), e o banco numa transação desfeita.
- 11/11/2026: testada de ponta a ponta no Sandbox (TES-1029/26): errata registrada, PDF da PP gerada refeito com o nome novo, histórico do job e do orçamento conferidos. Depois do "Renomear" do pop-up a seleção fica no item (antes descia e, na última linha do grupo, abria um "Novo item").


## ⚠️ Nota de 2026-11-12 — fornecedor por busca e o cadastro completo para a PP (decisão 255, amplia a 166)

- O combo de fornecedor da PP e o do BV buscam no servidor enquanto se digita (`buscar_fornecedores`, migration `20261112600001`): 30 por vez, por nome, razão social ou documento, sem acento. A tela do job deixou de carregar o cadastro inteiro (o PostgREST corta em 1.000): `carregar-detalhe.ts` traz só os fornecedores das PPs, das PPs a emitir e dos BVs do job.
- A trava da PP ficou maior: e-mail e telefone sempre (PF e PJ), conta ou PIX quando o pagamento é "Cadastro do fornecedor", e regime e CNAE na PJ. Mesma mensagem e mesmo lápis da 166; a lista troca ao trocar o pagamento. Conferida em `gerarPPDaPPAEmitir` e em `editarPPGerada`.
- A leitura da NF pela IA procura o CNPJ do emissor no cadastro quando ele não está entre os fornecedores da tela.
- Testada no Sandbox (TES-1038/26, como GP): busca por nome e por CNPJ com pontuação, a mensagem da PF e da PJ, a conta saindo da lista com boleto, e o lápis completando o cadastro e liberando o "Gerar PP". Os dois fornecedores de teste ("FORNECEDOR 901/902 EXEMPLO") foram gravados no Sandbox como a carga grava (só nome e documento).

## ⚠️ Nota de 2026-11-15 — "Pronta para envio" volta como filtro (revisão da decisão 242)

- A aba PPs ganha de volta o filtro "Pronta para envio", logo depois da
  Gerada: Comitê › Gerada › Pronta para envio › Em avaliação › Pago. Vale a
  marca do produtor (`pronta_para_envio_em`, decisão 160). A Gerada segue
  contando as prontas.


## ⚠️ Nota de 2026-11-15 — "Pago <data>" e o selo curto da verba na aba PPs e no painel do item (decisão 257)

- **Aba PPs do job:** a PP paga (e a verba) mostra o dia do pagamento embaixo do selo — o da parcela, na PP parcelada.
- **Painel do item:** o mesmo no cartão da PP, em "Já no financeiro". O `PPDoItem` ganhou `pagoEm` (obrigatório; a PP a emitir manda `null`).
- **Selo da verba:** A prestar · Prestação · Reprovada · A devolver · Concluída, com o nome inteiro na dica. O selo em duas linhas da coluna estreita deixou de ser preciso (a prop `duasLinhas` saiu).

## ⚠️ Nota de 2026-11-15 — o job faturado pelo financeiro (decisão 256)

- O financeiro pode faturar o job pelo **Novo faturamento**, sem o envio da produção. A trilha Faturamento da página do job mostra "Faturado pelo financeiro, sem envio da produção" (ou "Faturado parcial … o saldo fica com o financeiro") no lugar de "Enviar para faturamento", e o envio fica fechado (a trava do banco recusa).
- No mensal e na Mídia Off, vale por mês: o mês faturado pelo financeiro sai do "A enviar"; os outros seguem pelo GP.
- `lib/calculos/faturamento-por-mes.ts` ganhou `NotaDoFinanceiro` e `peloFinanceiro` (no envio único e no mês); `carregar-detalhe.ts` lê as notas do Novo faturamento junto com as notas das parcelas.

## ⚠️ Nota de 2026-11-16 — pagamentos atrasados em job encerrado ou finalizado (decisão 259)

- **Liberação pelo financeiro:** com ela aberta, o job fechado volta a aceitar PP em qualquer linha (calha e "Destrinchar realizado") e linha vermelha nova pelo "Editar planilha" (barra "Planilha em edição"; as linhas que já existem não mudam). A produção vê só o selo "Pagamentos atrasados liberados · 4T/26"; o rodapé do encerramento diz o que está liberado.
- **Marca vermelha:** relógio no nome da linha vermelha criada na liberação, "Atrasado · 4T/26" no cartão da PP do painel do item, relógio depois do código na aba PPs.
- **Painel do item:** "Nova PP de pagamento atrasado", sem "Marcar" e sem a confirmação de reabrir; rodapé "Job encerrado: a PP sai como pagamento atrasado…".
- **Formulário da PP:** faixa vermelha (competência e motivo), sem a opção Verba, sem "Esta é a última PP deste item?" (vale "sim") e com a pergunta obrigatória "Esta é a última PP atrasada deste job?". O "Sim" leva a conclusão ao financeiro no envio da PP.
- **Concluir:** "Concluir pagamentos atrasados" à direita de "Editar planilha" → "Conclusão enviada ao financeiro" e "Cancelar conclusão"; a planilha trava para a produção. Pendências que impedem: PP gerada sem envio, PP a emitir, linha vermelha da liberação sem PP.
- **AR:** só no job ainda não faturado. No faturado, o "Gerar PP" da linha AR trava e a linha vermelha nova não oferece AR.
- **"Só realizado":** o selo da linha vermelha aparece só na edição, em toda Planilha Interna.
- **Tipos:** `ItemPlanilhaJob.pagamento_atrasado_id`, `PedidoCompra.pagamento_atrasado_id`/`conclui_pagamentos_atrasados`, `PedidoCompraNaLista.pagamento_atrasado`, `PPDoItem.pagamentoAtrasado` e `DadosPpLinha.travadaPor` — todos obrigatórios; quem não tem o dado manda `null`.
- **Migration** `20261116600001_pagamentos_atrasados.sql`.

## ⚠️ Nota de 2026-11-16 — o produtor cancela e reemite a PP rejeitada (revisão das 136 e 153)

- **Regra:** a PP rejeitada pelo financeiro se cancela e se reemite também pelo produtor e pelo freelancer; a em avaliação segue só com quem envia (GP, administrador, produtor com a chave da 174). Motivo: a rejeitada continua no realizado do item até ser cancelada, e a linha não saía pela errata sem um GP.
- **Painel do item ("Já no financeiro"):** "Cancelar PP" habilitado na rejeitada para o produtor; na em avaliação, apagado com "PP em avaliação no financeiro: só o GP cancela." O pop-up de cancelar a rejeitada diz que ela ainda conta no realizado. "Editar e Reemitir PP" aparece para quem gera PP; a PP nova sai como PP a emitir, o produtor gera e usa o "Deixar pronta para envio" (decisão 160).
- **Aba PPs e gaveta "Ver formulário":** o mesmo cancelar; o ícone de reemitir segue `editable` (gerar PP) em vez de `podeEnviar`.
- **Código:** `cancelaPPNoPapel` em `lib/permissoes.ts` (com teste); `cancelarPedidoCompra` e `cancelarERefazerPP` em `realizado/actions-pp.ts`. Sem migration.

## ⚠️ Nota de 2026-11-16 — o envio em lote parecido com o envio de um job (decisão 263)

- **Pop-up** (`envio-em-lote-dialog.tsx`): abre já com a nota 1 (CNPJ do cliente, valor dos jobs, vencimento sugerido). Cada nota é o cartão do envio de um job: CNPJ (ou exterior), valor, vencimento, CNAE, atalhos 1×/2×/3×/6× com "Nova parcela" e lixeira, e descritivo de uma linha que cresce no foco. O campo do tomador saiu.
- **Jobs da nota:** no pé do cartão, caixa de marcar, porcentagem e valor de cada job; até 4 jobs numa linha. Desmarcar tira o job ("fora desta nota"); um só marcado leva a nota inteira; alguns marcados dividem a nota entre eles, na proporção do que falta de cada um (regra nova). "Dividir à mão" abre valor e porcentagem na mesma linha.
- **Muitas notas:** só a nota em edição fica aberta; as outras viram uma linha com o que falta. O título conta as notas e as pendências; "Adicionar nota fiscal" também embaixo.
- **À direita:** valor a faturar com a porcentagem de cada job e o que falta dele, sem barras nem cores; a PO de cada job; portal, observação e contatos. Largura 1.280 px.
- **Envio:** o vencimento, as parcelas e o CNAE vão por nota (`actions-envio-lote.ts`, `envio-faturamento-lote.ts`); a nota de alguns jobs leva `jobs_da_nota` e entra na conta de `ratearNotas` (5 testes novos). Sem migration.
- **Testado** no Sandbox: TET-1006, TET-1007 e TET-1008/26 (Teste 22) enviados em 3 notas — uma de dois jobs em 2 parcelas com CNAE, uma dividida à mão pela porcentagem e uma com os três.
- **Fica de fora:** a cópia de um envio anterior traz a nota de alguns jobs como nota de todos; 5 jobs ou mais em duas linhas não foi visto na tela.

## ⚠️ Nota de 2026-11-17 — a errata pronta com mês novo chega ao envio (correção da 219)

- **Defeito:** o GP não conseguia enviar a errata pronta que inclui mês no Fee ou Always On: "O mês do agrupamento novo não é deste job." A leitura da pronta (`carregar-detalhe.ts`) não copiava `meses_novos`, e o GP reabria a errata sem os meses. Visto no COL-1001/26 (novembro e dezembro).
- **Correção:** a leitura copia `meses_novos`; o campo ficou obrigatório em `ConteudoErrata` (o rascunho manda `[]` e a seção da planilha põe os meses por cima). Sem migration; a pronta no banco já estava completa.
- **Testado** no Sandbox: TES-1035/26, pronta do produtor com dezembro; recusada na versão publicada, enviada com a correção (dezembro na versão aprovada e no job, job no mural de abertura).



## ⚠️ Nota de 2026-11-18 — o Novo faturamento trava a planilha como o envio (decisão 265)

- **Antes:** a nota do Novo faturamento (256) fechava o envio da produção, mas a errata seguia aberta: a porta (`jobJaEnviadoParaFaturamento`, `mesesEnviadosDoJob`, `gravar_parametros_da_errata`) só olhava `jobs_envio_faturamento`.
- **Agora:** a nota do financeiro fecha a mesma porta — sem errata, linha vermelha (fora a dos pagamentos atrasados, 259) nem mudança de consumo de save; parâmetros só pelo financeiro. No mensal e na Mídia Off, por mês. O "Editar planilha" fica desabilitado com "Job já faturado pelo financeiro…".
- **Banco:** `novo_faturamento_do_job(job)` (`security definer`, só `authenticated`), lida pelas server actions; `gravar_parametros_da_errata` conta o Novo faturamento (migration `20261118400002`).
- **Conferido no Sandbox:** TES-1006/26 com o "Editar planilha" desabilitado e a trava dos parâmetros; TES-1035/26 com outubro travado e novembro editável.


## ⚠️ Nota de 2026-11-18 — o Novo faturamento substitui o envio na produção também (decisão 265, seção 7)

- **Envio em lote:** o mês já faturado pelo financeiro não é mais proposto (antes o lote inteiro falhava).
- **Mídia Off:** o mês faturado pelo financeiro conta como enviado. O Novo faturamento nunca encerra o job; desde a 273 (23/11/2026) o envio do último mês pelo GP também não — o job de mídia encerra pelo botão de sempre.
- **Envio recusado:** o GP que tenta enviar um job (ou mês) já faturado pelo financeiro recebe a mensagem certa, não a genérica.
- **Cancelar job:** o job faturado pelo financeiro não se cancela pelo sistema.
- **Ficha do job:** a etapa do envio mostra "Faturado pelo financeiro", com quem e quando.


## ⚠️ Nota de 2026-11-18 — o job de pagamentos na produção (decisão 266)

- **Planilha sem errata:** no job de pagamentos, item novo, linha vermelha, agrupamento novo e planejado entram direto pelo "Salvar" (`salvar_planilha_do_job_de_pagamentos`). Orçado sempre zero, tipo F · Interno, sem save; o planejado não acompanha o orçado, ao contrário do Interno. Sem "Editar orçado" e sem "Ver versão aprovada".
- **Ficha e Equipe:** envio para abertura "Não se aplica · criado pelo financeiro", sem a linha do orçamento aprovado e sem link para o projeto; sem GP e sem produtor, e a Equipe não oferece troca.
- **Conferido no Sandbox:** TES-1039/26 na lista de Jobs do GP, item de R$ 1.500,00 corrigido para R$ 1.800,00 e a linha vermelha "Frete de material" salvos direto (nenhuma errata), e o formulário da PP com o planejado de R$ 1.800,00.
- **Fica de fora:** no PDF da PP, a assinatura do GP sai em branco.
- **PP e Comitê (Tiago, 18/11):** a regra do Comitê vale como no Interno. Com o orçado zero, a PP de item com planejado vai ao Comitê; a da linha vermelha, não; o administrador aprova direto. Conferido na versão publicada: produtor lança o item sem errata, PP-00957 ao Comitê, aprovada, gerada pelo produtor e enviada pelo GP.
- **Voltar:** no job de pagamentos o "Voltar" leva à lista de Jobs, nunca ao orçamento escondido (antes abria o orçamento com "Editar" e "Duplicar"); o job de pagamentos cancelado também vai para a lista, e não para o orçamento.


## ⚠️ Nota de 2026-11-23 — Mídia Off, entrega 3: a PP do repasse e o encerramento depois da veiculação (decisão 273)

- **PP do repasse:** a linha A · Repasse da planilha da mídia tem a calha com "Gerar PP" / "PPs · N", a mesma PP do nacional (painel, formulário, revisão, envio, Comitê). O A · Direto não tem PP; o BV sai da linha (por veículo e mês, entrega 4).
- **PP nova preenchida:** veículo da linha, serviço "Veiculação de {mês} · {meio · formato} · {praça}", o que falta para a nota do veículo (decomposto em unitário × quantidade × períodos quando fecha no centavo) e "Sim, é a última". Tudo editável.
- **A · Repasse fecha na nota do veículo** (negociado × a parte do veículo do job), e não no negociado — na conclusão do item e no envio ao financeiro. O planejado da linha do job de mídia passou a ser a nota (gravado na abertura; backfill `20261123500001` nas 5 linhas do Sandbox).
- **Encerramento:** o envio do último mês não encerra mais o job. A Mídia Off encerra pelo "Enviar job para encerramento", que espera a veiculação da campanha terminar ("Campanha no ar até 31/12/2026") e as PPs do repasse pagas. A mesma régua no botão, na home do GP, na lista de Jobs e no servidor. A barra de faturamento perdeu o "Enviar e encerrar".
- **Combo da PP:** os veículos das linhas entram na lista de fornecedores do job (decisão 255), para a PP nascer com o veículo escolhido.
- **Conferido no Sandbox:** TES-1026/26 — PP-00958 de R$ 16.000,00 gerada pela calha, linha concluída, "PPs · 1" com ✓, trilha "Campanha no ar até 31/12/2026 · 1 PP em aberto (PP-00958)"; TES-1025/26 (nacional) com a calha de sempre.
- **Fica de fora:** envio e pagamento da PP do repasse não percorridos (pedem a NF); no PDF da PP da mídia a célula "Item" fica de fora (a linha não tem item; o serviço leva a descrição); entregas 4 e 5.


## ⚠️ Nota de 2026-11-23 — Mídia Off, entrega 4: os veículos do mês (decisão 274)

- **Card "Veículos de {mês}"** no pé de cada mês da planilha da mídia: uma linha por veículo com tipo, nota, AP, PI, NF do veículo, BV e "Para o faturamento".
- **Envio do mês travado** sem AP e PI de cada veículo, sem a NF do A · Direto (número, data, valor) e, no A · Repasse, sem a PP do repasse enviada e fechada. Barra: "Falta para enviar novembro: Veículo (AP, PI e NF)"; régua: "Falta AP, PI ou NF". O servidor confere de novo.
- **NF diferente da nota só avisa**; **mês enviado não muda** (documentos em consulta depois do envio, inclusive pelo Novo faturamento).
- **Quem anexa:** administrador, GP e produtor; abrir, todo o tenant. Tabela `jobs_midia_documentos` e bucket `jobs-midia` (migrations `20261123500002` e `…500003`).
- **BV do veículo no mês:** o formulário e o fluxo do BV de hoje (lançar e confirmar: administrador e GP; recebido na baixa do financeiro), já com o veículo escolhido (`fornecedorPadrao` no `BvDialog`). Trava o encerramento até recebido.
- **Conferido no Sandbox:** TES-1026/26 — novembro com AP, PI e NF anexados pelo GP (NF com aviso de −R$ 320,00), envio liberado; produtor trocou o AP, removeu e reanexou o PI; dezembro (já faturado) em consulta e com BV de R$ 960,00 lançado.
- **Fica de fora:** o texto do formulário do BV é o nacional ("a planilha desconta o bruto do realizado"); o BV de mídia aparece "BV — " sem nome na fila do financeiro (view do financeiro); entrega 5.


## ⚠️ Nota de 2026-11-23 — Mídia Off, entrega 5: planejado e realizado (decisão 275)

- **Visão única (opção A):** a planilha do job mostra a campanha como está — a linha que mudou em laranja, com o inicial riscado; inserção cortada e fim planejado riscados; a extensão em linha vermelha "Extensão". O planejado inicial é a versão aprovada.
- **Card "Planejado e realizado"** acima da planilha: valor do job, faturamento e resultado (inicial → atual), "Encerrar veiculação antes", "Estender veiculação" e o registro de cada mudança. O cabeçalho do job se divide em inicial e atual.
- **Encerrar antes:** grade perde as inserções depois do dia; período encurta, com o proporcional sugerido e editável. Aviso (sem trava) quando a PP do repasse já passa da nota que fica.
- **Estender:** linha nova no unitário da de origem, no mês dela ou nos dois seguintes; o mês novo entra na versão aprovada e no job. AP e PI de antes da extensão não a cobrem ("AP da extensão").
- **Mês enviado não muda; motivo opcional; administrador e GP.** Nada passa pela errata.
- **Financeiro:** espelhos do job, previsão de recebimento do mês (e a do mês novo) e previsão de impostos acompanham a diferença sozinhos, sem revisão da abertura (Tiago, "Ajusta sozinha").
- **Banco:** `jobs_midia_alteracoes`, `jobs_midia_alteracoes_linhas`, `jobs_itens_orcado.midia_extensao_id` e `registrar_alteracao_da_midia` (migration `20261123500004`).
- **Conferido no Sandbox:** TES-1026/26 — novembro encerrado em 05/11 numa linha (R$ 7.700 → R$ 3.300, previsão de novembro R$ 1.601,60 → R$ 1.144,00) e outdoor estendido para 01–15/01/2027 (janeiro novo, previsão em 10/02/2027 de R$ 8.748,39).
- **Fica de fora:** a data do job não acompanha a extensão; o texto de ajuda do cabeçalho dividido é o do nacional ("antes das erratas"); contrato do veículo.

## ⚠️ Nota de 2026-11-23 — Mídia Off: as pendências das entregas 3 a 5 fechadas (decisões 273, 274 e 275)

- **Nome da linha de mídia** (que não tem item): "praça · veículo" (`nomeDaLinhaDoJob` em `lib/calculos/midia-off.ts`) no PDF da PP, na origem da lista de PPs, no Comitê, na conclusão do item e nos avisos do encerramento.
- **A data do job acompanha a extensão:** `jobs.data_fim_prevista` vai até o último dia no ar da extensão, só para frente (migration `20261123500006`). Encerrar antes não mexe na data.
- **Textos:** o cabeçalho dividido da mídia diz "antes das mudanças da veiculação"; o BV do veículo diz que não desconta da planilha (o líquido entra no resultado realizado quando é recebido).
- **PP do repasse sugerida na extensão:** a conta respeita as 3 casas do D/M da PP; quando não fecha no centavo, vem valor × 1 × 1 (antes passava R$ 2,06 da nota).
- **Conferido no Sandbox (TES-1026/26):** PP-00958 enviada com NF, aprovada e paga; BV de dezembro confirmado e na fila do financeiro com nome; extensão para 22/01/2027 mudou o período do job; PDF da PP-00959 com "Item: Salvador/BA · Fornecedor Teste".
- **Card "Erratas":** saiu dos jobs de Mídia Off (produção e financeiro), a pedido do Tiago — a mídia não tem errata; o registro é o do "Planejado e realizado".
- **Ainda aberto:** contrato do veículo.


## ⚠️ Nota de 2026-11-27 — a equipe do job de pagamentos e o envio de PP pelo produtor (decisão 282)

- **Equipe de cada job:** no job de pagamentos, o botão Equipe abre a equipe do próprio job (`jobs_equipe_de_pagamentos`), não a do projeto escondido. "+ Adicionar pessoas" marca várias de uma vez (GPs, Produtores, Freelancers); o ✕ tira. Mudam o financeiro, os GPs, os produtores e o administrador (e quem criou o job); job encerrado não muda.
- **Chave "Envia PP" por produtor:** ligada, o produtor envia a PP ao financeiro como o GP (mesma aba de PPs: enviar, cancelar a em avaliação, prestar contas, corrigir a NF). Mais de um produtor pode ter a chave. GP e administrador enviam sempre; freelancer gera. O banco (`produtor_envia_pp_do_job`) e o TS (`JobParaEnvioDePP.enviam_pela_equipe`) dizem a mesma coisa.
- **Projeto escondido:** a equipe dele é a soma das equipes dos jobs (gravada pela função), para a RLS do freelancer e o "Meus" da Home; a visão agregada não mostra mais o Equipe do projeto. Na lista de Jobs, o "Meus" do job de pagamentos é por job.
- **O que existia:** a produtora da equipe do P-0182/26 foi copiada para os quatro jobs reais (CAL-1004 a 1007) com a chave desligada.
- **Conferido no Sandbox:** TES-1041/26 — produtora com a chave gerou e enviou a PP-00960 (depois do Comitê); sem a chave, o "Cancelar" da PP em avaliação sumiu para ela.


## ⚠️ Nota de 2026-11-27 — "Apólice" no anexo, para pagamentos de seguro (decisão 284)

Pedido do financeiro em 27/11/2026: começaram a lançar pagamentos de seguro
(seguradora emite apólice + boleto, nunca NF de serviço) e o sistema pedia NF
em todas as superfícies de anexo. Mesma receita da decisão 178 (fatura de
locação). Regra completa na decisão 284.

- **Tipo "Apólice"** entre Fatura e Boleto (enum `documento_tipo`, migration
  `20261127100001`). Pede só o número, vale como comprovante
  (`DOCUMENTO_TIPOS_FISCAIS`) e como "a nota" da PP paga por boleto. Não é
  NF: não entra no cadastro de notas (152) nem no fiscal (não gera crédito
  de PIS/COFINS). A prestação de verba segue só NF ou recibo.
- **Vale nas quatro superfícies:** PP, conta avulsa, desembolso e lista de
  comprovantes, que leem a mesma `DOCUMENTO_TIPOS_FISCAIS`
  (`faltaNosAnexosDoEnvio`, `faltaNosAnexosParaEnviar`, `documentoTemCnpj`,
  coluna Documento da Conciliação).
- **CNPJ do segurado:** por estar em `DOCUMENTO_TIPOS_FISCAIS`, a apólice
  pede "contra qual CNPJ foi emitida" no envio da PP (mesma regra da fatura
  e do recibo, revisão da 156).
- **A IA (192) passa a reconhecer a apólice** como tipo de documento
  (`TIPOS_LIDOS` em `lib/ia/ler-nf.ts`).
- **Enum do banco conferido pelo MCP:** `nota_fiscal, recibo, fatura,
  apolice, boleto, guia, contrato, outro, cupom_fiscal, orcamento`.

## ⚠️ Nota de 2026-11-30 — o job da planilha escolhida: digital e tradicional (decisão 287)

- **Linhas do job** copiam `conta_midia`, `percentual_retido`, `cpm` e `ctr` (gatilho `item_conta_da_midia` também em `jobs_itens_orcado`); o planejado da linha digital é a verba inteira.
- **Veículos do mês:** nas plataformas e na programática só a NF trava o envio; AP e PI mostram "Não se aplica" (`soNF`). O tipo aparece como "B · Bi-tributação".
- **PP do repasse:** a linha B das plataformas gera a PP do repasse (`linhaComRepasse`); a A não gera PP. A trava "a soma das PPs fecha a nota" segue só no A · Repasse. Revisão de 30/11: a PP do B nasce sem valor (nota abaixo). O aviso do encerramento passou a "linha com a PP do repasse por fechar".
- **Tradicional na mídia:** errata, edição do financeiro e fila da abertura tratam a linha como no Interno (planejado = orçado).
- **Parâmetros do job:** `vw_parametros_do_job.comissao_digital_base`.
- **Conferido no Sandbox (TET-1009/26):** AP/PI "Não se aplica", "Vem pela PP do repasse: falta gerar", "Gerar PP" só na linha B, com R$ 5.000,00 e o fornecedor da linha.

## ⚠️ Nota de 2026-11-30 (2) — a PP do B das plataformas nasce sem valor (revisão da 287)

- **Antes:** a PP nova da linha B das plataformas vinha com o valor da nota da plataforma.
- **Agora:** vem só com o veículo e o serviço; valor e "última PP" em branco (`sugestaoDaPPDoRepasse` devolve o valor nulo e `SugestaoDaPP` aceita nulo em `gerar-pp-drawer.tsx`). No B, o valor é negociado com o veículo e não se destrincha na nota; não há trava (Tiago, 30/11).
- **Conferido no Sandbox (TET-1009/26):** PP-00961 gerada com R$ 4.500 contra a nota de 5.000; o resultado realizado foi a R$ 2.081,30. Na tradicional (TET-1010/26), errata e edição do financeiro gravaram o planejado igual ao orçado; no digital de outubro (TET-1011/26), o mês foi enviado só com a NF.


## ⚠️ Nota de 2026-12-04 — "Renomear job" no menu "⋯" (decisão 296)

- **O que muda:** no cabeçalho do job, o "⋯" ao lado da Equipe ganha
  "Renomear job" (acima do "Solicitar cancelamento"). O pop-up tem só o
  campo "Nome do job" (2 a 200 caracteres). Salvo, o nome novo aparece no
  cabeçalho, na faixa do projeto, na ficha, em "Jobs do projeto" e nas
  listas; o orçamento de origem ganha o mesmo nome. O nome do financeiro
  fica como está.
- **Quem e quando:** GP e administrador, job aberto (inclusive em
  faturamento e com pedido de cancelamento). Encerrado, finalizado, antes da
  abertura e job de pagamentos, não. Para quem só pode renomear, o "⋯"
  aparece com esse item só.
- **Onde:** `actions-renomear.ts`, `cancelamento/menu-do-job.tsx`, a página
  do job e a função `renomear_job` (migration `20261204980001`). Auditoria
  `job.renomeado` (de → para).
- **A 174 foi revista:** depois da abertura o job continua sem "Editar",
  menos o nome.



## ⚠️ Nota de 2026-12-04 (2) — anexo que não sobe: mensagem em português

- **Antes:** quando o navegador não conseguia enviar o arquivo ao Storage, o
  cartão do anexo mostrava a mensagem crua do navegador, em inglês
  ("Failed to fetch"), sem dizer o que fazer.
- **Agora:** mostra "não foi possível enviar: salve uma cópia do arquivo no
  computador e anexe de novo". Outro erro do Storage mostra "falha no envio:
  tente anexar de novo". O motivo técnico vai para o console.
- **Por quê:** em 04/12 uma NF não subia de jeito nenhum. Os logs do
  Supabase mostraram que o pedido nem chegou lá (nenhuma requisição, nem a
  prévia do navegador) e que nome com acento sobe normalmente (o
  `nomeSeguro` troca o acento por `_`). A falha é do lado de quem anexa:
  bloqueador de anúncios barrando o endereço pelo nome do arquivo (causa
  real deste caso, achada em 11/12, ver a nota abaixo), arquivo que o
  navegador não consegue ler (pasta da nuvem só online, aberto direto do
  WhatsApp ou do e-mail, alterado depois de escolhido) ou conexão que caiu.
- **Onde:** `mensagemDeFalhaNoEnvio` em `realizado/anexos-da-pp.tsx`. Vale
  para a PP e para o lançamento avulso, que usam o mesmo `useAnexosEmEdicao`.
- **Conferido no Sandbox (TES-1001/26):** com o envio ao Storage bloqueado
  no navegador, o cartão mostrou a mensagem nova; sem o bloqueio, o envio
  subiu normalmente.

⚠️ **O nome do arquivo saiu do caminho no Storage (2026-12-11).** A mesma
NF ("CALIFÓRNIA FILMES E PUBLICIDADE LTDA.pdf", PP-02143) voltou a falhar
em 10/12, e "salvar uma cópia" não resolveu: a cópia tem o mesmo nome. O
caminho levava o nome (`<id>-CALIF_RNIA_FILMES_E_PUBLICIDADE_LTDA.pdf`), e
a EasyList Portuguese, que o uBlock liga sozinho em navegador em português,
tem a regra `_publicidade_`: o bloqueador cancelava o envio antes de sair
(nos logs de 10/12, o mesmo Chrome subiu outras NFs do job com OPTIONS e
POST 200, e a da PP-02143 não deixou nem o OPTIONS). Toda NF emitida para a
California traz "Publicidade" na razão social. Agora o caminho é só
`<prefixo><id>.<extensão>` (`lib/chave-do-anexo.ts`, com teste); o nome
original segue em `arquivo_nome_original`, que as telas, o ZIP das NFs e a
leitura da IA já usam. Os anexos antigos ficam como estão e abrem
normalmente. Quem abre o anexo no navegador e salva por lá recebe
`<id>.pdf`. Ainda levam o nome no caminho: envio ao faturamento, custo do
sócio, documentos do RH e guias do fiscal. Conferido no Sandbox
(TES-1001/26, PP-00955, sem salvar): um PDF com o nome da NF subiu como
`anexos/<id>.pdf`, a tela mostrou o nome original e o visualizador abriu.

## ⚠️ Nota de 2026-12-05 — sábado e domingo valem como data-limite de envio da PP (decisão 297)

- A produção avisou que o prazo para o vencimento de 21/12 era 05/12 (como
  no calendário do financeiro), mas o sistema fechou na sexta 04/12: pela
  157, a data-limite no fim de semana voltava para a sexta. O Tiago mudou a
  regra: sábado e domingo valem; só o feriado nacional volta um dia.
- Efeito imediato: o 21/12 aceita envio até o fim de 05/12. Em 2027 mudam
  sete datas-limite (tabela na 297). A quarta de exceções (172), a verba
  (291) e a prorrogação do 20/11 (245) ficam como estavam.
- Código: `dataLimiteDeEnvio` em `lib/calculos/janelas-pagamento.ts`, por
  onde passam todas as travas da tela e do servidor. Sem migration.

## ⚠️ Nota de 2026-12-14 — verba paga a menos: a prestação de contas é sobre o pago (decisão 308)

- **Prestar contas:** quando a verba foi paga com menos (ou com arredondamento), a gaveta mostra a verba paga ("R$ 800,00 · paga · PP de R$ 1.000,00"); o saldo a devolver e o teto dos documentos saem dela.
- **Aba de PPs:** embaixo do valor da verba paga a menos, "paga R$ X" (não "desconto"); no bloco "Pago" e no painel do item, "(−) Verba paga a menos".

## ⚠️ Nota de 2026-12-13 — o que foi pago aparece na PP e o Realizado desconta o desconto do fornecedor (decisão 307)

- **Aba de PPs:** embaixo do valor da PP paga diferente, uma linha curta ("− R$ 400,00 desconto", "pago R$ 1.540,13"), com a conta na dica.
- **PP pelo olho (coluna Dados):** bloco "Pago" embaixo de "Valor da PP", com o desconto e "No Realizado do job".
- **Painel de PPs do item:** "No Realizado do item" no topo (R$ X em PPs − desconto = Realizado) e a conta no cartão da PP.
- **Sublinha da PP na planilha:** o total passa a ser o valor no Realizado, com a marca do desconto.
- **Realizado:** a soma das PPs menos o desconto e o arredondamento das baixas (regra B). A produção não vê motivo, juros, arredondamento nem "falta pagar".

## ⚠️ Nota de 2026-12-15 — produtores da equipe enviam PP no job comum (decisão 319)

- **Equipe do job:** na coluna Produtores, cada produtor da equipe do
  projeto tem a chave "Envia PPs", que vale só para aquele job. Ligada, ele
  envia as PPs como o GP (a mesma tela do Produtor Responsável com a chave).
- **Quem liga:** só o GP ou o administrador. Quem entra na equipe começa
  desligado; quem sai perde a chave. A visão agregada não mudou.
- **Banco:** tabela `jobs_produtores_que_enviam_pp`, função
  `definir_envio_de_pp_do_membro`, terceiro caminho em
  `produtor_envia_pp_do_job` e gatilho em `projeto_responsaveis`
  (migration `20261215995001`). O job de pagamentos segue com a chave da
  equipe dele (282).


## ⚠️ Nota de 2026-12-17 — save em lote na Planilha Interna (decisão 325)

- **Botão "Save"** ao lado de "Colunas", no job aberto: "Selecionar linhas" ou
  "Selecionar todas". As caixas entram na coluna Save, no agrupamento e no
  cabeçalho; Shift + clique marca um intervalo.
- **Rodapé do lote:** do tipo da barra da errata, no lugar do rodapé de
  Faturamento e Encerramento enquanto se marcam as linhas. "Definir save de
  N linhas" abre o pop-up com as abas Gerar / Consumir / Retirar.
- **Envio em lote:** gerar e consumir vão ao financeiro num envio só, como
  a errata (uma errata com N linhas, pedidos com o mesmo `lote_id`). O
  financeiro aprova ou recusa o envio inteiro.
- **Consumo:** saldos escolhidos um por vez, com busca, e o valor de cada
  um; faltou, sobrou ou passou do livre, bloqueia.
- **O "+" que não abria:** com o "Editar planilha" aberto (ou sem
  permissão, ou com pedido de cancelamento, ou pela página do Comitê) o "+"
  fica cinza, com cadeado e o motivo.
- O job devolvido continua linha a linha.

⚠️ **A Home do GP e do produtor (2026-12-17), decisão 332.** Os jobs da pessoa no topo, com as PPs e
o que espera por ela em cada um, e os cards de pendência com a lista ao lado. Regras em
`lib/home/producao.ts` (com testes), leitura em `app/(app)/home/_producao/carregar.ts`. "Job da pessoa"
é mais estreito que o "Meus" da lista de Jobs: responsável, emitiu ou enviou PP, escreveu no chat ou
tem a chave de enviar PP. Situação nova de verba ou de PP entra também ali.

⚠️ **Errata devolvida pelo financeiro (2026-12-17), decisão 333.** O financeiro devolve a errata com um
motivo, quantas vezes precisar. A página do job mostra a faixa no topo (motivo, quem e quando) até a correção,
que é uma errata nova pelo caminho de sempre. Os números da errata devolvida continuam valendo, o envio de PP
segue liberado e o faturamento, travado até a revisão. O card de Erratas lista cada devolução entre as
erratas. Leitura em `lib/data/devolucoes-da-errata.ts`.

⚠️ **Linha vermelha depois do envio para faturamento (2026-12-18), decisão 335.** O job enviado deixa o
"Editar planilha" ativo, mas só para linha vermelha nova: linhas existentes, "+ Novo item", "Novo grupo",
parâmetros e mês que falta não abrem, e continua sem errata (orçado e planejado só mudam por errata). O AR
não entra (a nota já está fechada). No mensal com parte dos meses enviados, o mês enviado recebe só linha
vermelha e os outros seguem com a errata. O servidor (`gravarLinhasVermelhas`) deixou de recusar a linha
vermelha pelo envio e passou a recusar o AR depois dele. Origem: GOO-1012/26, cuja GP não conseguia mexer
na planilha depois do envio.

⚠️ **Errata de remanejamento depois do envio (2026-12-21), decisão 337 (revê a 335 no job de envio único).** O
"Editar planilha" do job enviado abre a errata só nas linhas que já existem: planejado livre e orçado remanejado
entre as linhas, com custo orçado, faturamento previsto e valor do job iguais no centavo (a barra mostra os três
e só libera "Confirmar errata" assim; `montarErrata` confere de novo, também na pronta). Tipo, nome, item novo,
cancelar, organização e parâmetros fecham; a linha vermelha segue. A errata vai ao mural como sempre (o financeiro
registra a revisão ou devolve). No mensal (mesmo dia), a conta é por mês enviado: no mês enviado a errata
remaneja só dentro dele, com custo, faturamento e valor do mês iguais; os meses não enviados seguem normais. A reprovação que desfaz a errata (338) é de outra
sessão e entra por cima deste código, sem mexer em `montarErrata`.

⚠️ **Novo faturamento completo fecha como o envio (2026-12-21), revisão da 337.** No job de envio único faturado
pelo financeiro pelo Novo faturamento, com a soma das notas igual ou maior que `jobs.faturamento_previsto` (no
centavo), a errata vira remanejamento, como depois do envio ("Job já faturado por inteiro"). Abaixo disso segue a
279. Régua única: `page.tsx` (`novoFaturamentoCompleto`) e `montarErrata`. Fica para depois: o ícone de
"faturado parcialmente" na caixa de erratas da Abertura de Job.


⚠️ **Devolver a errata desfazendo (2026-12-21), decisão 338, sobre a 333.** No pop-up "Devolver errata" o
financeiro escolhe se os números continuam valendo (333) ou voltam ao que eram: tudo o que as erratas da
revisão mudaram volta (valores, linhas, organização, parâmetros, mês), menos a ordem das linhas. Linha nova com
PP vira linha vermelha; linha que já existia e tem PP fica acima do orçado. A errata volta PRONTA para a
Produção (faixa "Errata devolvida e desfeita pelo financeiro", com o motivo). O "Editar planilha" passa a abrir
a errata do zero, sempre com esse nome; a pronta abre pelo "Revisar e enviar" da faixa, e a errata do zero, ao
ser gravada, substitui a pronta (`registrar_errata_substituindo_pronta`). A faixa da devolução ganha o "×"
(tirar do destaque, para todos). A errata desfeita fica no card, riscada, e sai da revisão, da foto e do
histórico da planilha (`jobs_erratas.desfeita_em`). Quem lê `jobs_erratas` para revisão filtra
`.is("desfeita_em", null)`.

⚠️ **A PP aprovada com nota não trava o encerramento (2026-12-21), decisão 343.** O job encerra com PP
aprovada ainda a pagar, desde que ela tenha nota anexada (nota fiscal, recibo, fatura ou apólice); ela segue
a pagar no Contas a Pagar. A aprovada sem nota continua travando, com a frase "PP aprovada sem nota"; gerada,
em avaliação e rejeitada travam com ou sem nota. A régua é `ppTravaEncerramento` (`lib/types.ts`), usada por
`impedimentosDosJobs` e pela página do job; o `job.encerrado` grava `pps_a_pagar_com_nota`. Com PP a pagar, o
rodapé liberado diz "1 PP aprovada com nota segue a pagar (PP-…)" e o pop-up de envio cita a PP no custo
realizado, no lugar de "Nenhuma PP em aberto" e "todas as PPs pagas". Corrige a frase
"job não encerra com PP em aberto" das notas anteriores: a aprovada com nota é a exceção. **Na Mídia Off o
repasse continua só liberando pago** (273, mantida): a PP de linha com repasse em job `midia_off` trava
aprovada, com ou sem nota, como "PP em aberto".

⚠️ **A PP de job mensal aberta pelo Comitê (2026-12-23), decisão 353.** No job mensal, a planilha aberta
pela caixa do Comitê abria no Total só com o primeiro mês, e a barra de decisão procurava o item da PP só
na tabela daquele mês: a PP de item de outro mês aparecia com item "—", orçado R$ 0,00, e o "Abrir PP" não
abria nada (devolvidas assim seis PPs em 21 e 22/12: ANI-1008/26, ANI-1011/26 e PAT-1001/26). Agora, aberta pelo Comitê sem
`?mes=`, a planilha abre no mês do item (`mesDoComite` em `job-realizado-section.tsx`); a barra vai para uma
tabela só (a do mês aberto; no Total, a do primeiro mês) e acha o item no job inteiro (prop `itensDoComite`
em `job-item-realizado-table.tsx`); e o `hrefPlanilha` da página leva `&comite=…&embutido=1`, para a régua de
meses não tirar a barra. Fora do Comitê nada muda.

⚠️ **Duas aprovações nas PPs dos Pagamentos Atrasados (2026-12-23), decisão 354.** Nos jobs de pagamentos
do projeto unificado escolhido em Aprovações › Configurações (seção "Pagamentos Atrasados"; em produção, o
F-0131/26), cada PP precisa de duas aprovações, em qualquer ordem: a do aprovador obrigatório e a de mais um
entre os outros. Corrige, só nesses jobs, o "basta um" da nota de 2026-10-27: ninguém aprova sozinho, nem o
administrador, e toda PP com valor vai a Aprovações (a linha vermelha, a tolerância e o "administrador aprova
direto" não valem). A régua mora no banco: `comite_dupla_do_job` (por job), `comite_pedidos_da_dupla` (por
pedido, sem depender da RLS de `jobs` de quem lê), `aprovar_pedido_do_comite_na_dupla` (grava a vaga e, com
as duas, aprova) e o gatilho `trg_comite_pedidos_zz_dupla`; o `pp_confere_orcado_na_geracao` ganhou o ramo do
job da regra. No código, `carregarRegrasDoComiteDoJob` substitui `carregarRegrasDoComite` nas três checagens
de `actions-pp.ts`, e `carregarComiteDaPP` já devolve as regras do job. A caixa mostra "Aguardando · 1 de 2"
com as vagas; a barra, a linha "Duas aprovações" e esconde Aprovar e Devolver de quem não pode; a aba PPs,
"1 de 2 · falta …". O pedido decidido antes da regra continua aparecendo como sempre.

⚠️ **"Fechar saldo", save na edição e a errata livre depois do envio (2026-12-24), decisão 359.** Corrige as notas
da 337 e da 335: depois do envio para faturamento a errata muda tudo (item novo, cancelar, tipo, nomes, agrupamentos,
ordem), e a única condição são custo orçado, faturamento previsto e valor do job iguais aos de antes; no mensal, por
mês enviado (349 no mês com nota). `montarErrata` perdeu as recusas de item, cancelamento, tipo e organização. O save
se define com o "Editar planilha" aberto e vai na mesma transação da errata (`registrar_errata_com_saves`); as
aprovações do financeiro continuam duas. "Fechar saldo" (`fechar-saldo-dialog.tsx`) ajusta uma linha para o orçado
voltar ao de antes ou para chegar a um faturamento previsto informado. A linha cancelada nasce escondida na planilha do
job ("Exibir › Linhas canceladas"). Limitação: "Devolver › Voltam ao que eram" (338) é recusado enquanto uma linha criada
pela errata tiver pedido de save em aberto.

⚠️ **Uma liberação só para a errata e o save (2026-12-24), decisão 360.** Corrige a nota da 359: as aprovações do
financeiro deixam de ser duas. O job continua nas faixas Erratas e Saves, as duas abrem a mesma conferência, e a revisão
aprova os dois ("Aprovar errata e save"); desmarcar o save o deixa aguardando (`?aprovarSave=nao|gera|consome`). Devolver
a errata, nos dois modos, cancela os saves pedidos com o job aberto (`devolver_errata_e_saves`), e a limitação do
"Voltam ao que eram" acabou; a faixa da errata devolvida diz quais saves a produção precisa definir de novo. O "depois"
da revisão é a soma dos efeitos (`numerosDaRevisao`), porque o save não encadeia com as erratas.

⚠️ **O CNPJ da nota se escolhe entre os do cliente (2026-12-27), decisão 362.** No envio para faturamento e no envio em
lote, cliente com mais de um CNPJ no cadastro ganha uma lista no lugar do campo de digitar (`CnpjDaNota`); a nota nasce
com o principal, e digitar os 14 números usa outro só naquela nota. O job e a abertura não mudam: o código continua com a
sigla do cliente e o job não guarda CNPJ.

⚠️ **Importar planilha na edição do job e as duas visões da errata (2026-12-28), decisão 363.** Com o "Editar planilha"
aberto, "Importar planilha" toma o lugar do "Exportar" (nacional, internacional e Interno; Fee, Always On, Mídia e
pagamentos ficam de fora). O pop-up (`importar-na-edicao.tsx`) não grava nada: `errata.importar(plano)` preenche o
rascunho num passo do Desfazer. Nenhuma linha é reconhecida pelo nome: a apagada é cancelada, a adicionada é nova. Toda
errata da produção tem "Planilha final" e "Só o que mudou": a tabela recebe o recorte em `grupos` e a planilha inteira em
`gruposDaConta`, de onde saem subtotais e Totais. `jobs_erratas.com_importacao` guarda o uso (selo na Abertura de Job). Corrigido
junto: a errata pronta em job já enviado voltou a abrir para o GP.

## ⚠️ Nota de 2026-12-23 — PP parcelada com condição negociada com o fornecedor (decisão 364)

- **O que mudou:** na PP com 2 ou mais parcelas, a opção "Condição negociada com o fornecedor" libera as
  datas das parcelas (qualquer dia, em ordem crescente, sem pular janela), pede a justificativa (mín. 20
  caracteres) e o comprovante da negociação (anexo do tipo Negociação, que sobe pelo campo próprio e fica
  fora da lista de documentos). Dia não útil é aceito com o alerta "precisa ser ajustada". O prazo de envio
  passa a ser 15 dias antes da 1ª parcela, e o "Atualizar vencimento" não vale para ela: com o prazo perdido,
  edita-se a PP. Desligar a opção volta às janelas e tira o comprovante.
- **Corrige o que está escrito acima:** a nota de 2026-09-14 (decisão 077) e as regras da 172 ("só janela" e
  "pula uma janela") continuam valendo para toda PP sem a condição negociada.
- **Arquivos:** `lib/calculos/condicao-negociada.ts` (+ teste), `realizado/condicao-negociada-field.tsx`,
  `parcelas-da-pp.tsx` (modo livre do calendário e o alerta), `gerar-pp-drawer.tsx`, `anexos-da-pp.tsx`
  (`subir` com tipo fixo; `itensDaLista` e a checagem do envio ignoram o comprovante), `actions-pp.ts`,
  `prazo-de-envio-pp.tsx`, `painel-pps-item.tsx`, `job-pps-section.tsx`.
- **Banco:** migration `20261223993001_pp_condicao_negociada.sql` (colunas, tipo `negociacao`, RPC
  `aprovar_pp_negociada`).

## ⚠️ Nota de 2026-12-29 — a PP com condição negociada passa por Aprovações (decisão 366)

- **O que mudou:** com a regra "Condição negociada com o fornecedor" ligada em Aprovações › Configurações (nasce
  desligada), a PP negociada não gera direto: o "Gerar PP" vira "Solicitar aprovação" e a PP a emitir vai para
  Aprovações, com a justificativa como motivo. Só decide quem está na lista da regra (basta um); administrador fora
  dela vê o pedido sem os botões. O administrador que gera aprova direto. Aprovada, gera e segue ao financeiro como na
  364. Mudar data, valor ou número de parcelas depois pede de novo (na PP gerada, a edição fica barrada).
- **Corrige o que está escrito acima:** na nota de 2026-12-23 (decisão 364), "o financeiro aprova a condição" passa a
  valer só com a regra desligada; a dica da opção no formulário diz qual dos dois vale.
- **Arquivos:** `lib/comite-negociada.ts` (+ teste), `lib/data/comite.ts` (`ComiteDaPP.negociada`,
  `PedidoEmDecisao.negociada`, `carregarRegraDaNegociada`, `negociadaPrecisaDoComite`), `realizado/gerar-pp-drawer.tsx`,
  `painel-pps-item.tsx`, `condicao-negociada-field.tsx`, `actions-pp.ts` (gerar, solicitar, editar),
  `job-item-realizado-table.tsx`, e em `app/(app)/comite/` as Configurações, a caixa, a barra de decisão e a consulta
  da PP.
- **Banco:** migration `20261229993001_pp_negociada_passa_por_aprovacoes.sql` (regra e lista, retrato com as
  parcelas, gatilho da lista, gatilho do envio, evento `condicao_aprovada`).
- **Conferido no Sandbox** (PP-01001, TES-1001/26): pedido pelo produtor, admin fora da lista sem botões, aprovado
  pelo GP, gerada, edição de data barrada, envio ao financeiro aceito.
