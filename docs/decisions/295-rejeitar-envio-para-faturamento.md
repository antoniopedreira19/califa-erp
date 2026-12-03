# 295 — Rejeitar envio para faturamento (financeiro / admin)

**Data:** 2026-12-03
**Status:** aceita e implementada em 03/12/2026.
**Quem decidiu:** Tiago (confirmou revogação da regra de 31/08/2026) + Daniel (brief com o financeiro, caso GOO-1019/26 enviado por engano).
**Revê:** o parágrafo "Esta porta NÃO tem volta" em `lib/data/envio-faturamento.ts` (linhas 15-22), decisão de Tiago em 31/08/2026.

**ADRs relacionadas:** [040](040-errata-nao-toca-linha-com-pp-e-trava-o-envio-de-pp.md) · [078](078-orcamento-mensal-fee-e-always-on.md) · [099](099-aprovacao-de-save.md) · [123](123-o-envio-para-faturamento-vira-notas-fiscais.md) · [130](130-recebimento-antes-da-nf.md) · [188](188-envio-em-lote-para-faturamento.md) · [256](256-novo-faturamento-e-faturar-unificado.md) · [265](265-mais-faturamento-um-formulario-so.md) · [279](279-nota-parcial-do-novo-faturamento-destrava-edicao-por-valor.md) · [288](288-planilha-do-job-no-faturamento.md)

## O problema

Desde 31/08/2026, o envio para faturamento era uma porta sem volta — a regra estava documentada em `lib/data/envio-faturamento.ts:15-22` e refletia a posição do Tiago: "a negociação com o cliente já terminou quando o job é enviado".

Na prática, envios por engano acontecem — job trocado, mês errado, valor errado. Antes desta decisão, o único caminho era emitir a NF e depois cancelá-la pela esteira (caro, aparece na contabilidade) ou usar o "Ajustar valor" (dec. 288), que cobre diferenças pequenas, não enganos totais. O financeiro pediu uma porta de saída antes da emissão da nota.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Soft-delete na tabela | Três colunas novas em `jobs_envio_faturamento`: `rejeitado_em`, `rejeitado_por`, `motivo_rejeicao`. Soft-delete é o padrão do projeto (`jobs.encerrado_em`, `orcamentos.arquivado_em`). Toda leitura passa a filtrar `rejeitado_em is null`. O histórico das rejeições fica auditável — quantas por mês, por GP — sem parse de JSON. |
| D2 | Notificação ao GP | Aviso dentro do próprio job: faixa vermelha no topo da página do job exibindo valor, quem rejeitou, quando e motivo. O GP clica "Entendi" para dispensar; o dismiss é gravado em `jobs_envio_rejeicao_dismiss`. Nenhuma notificação por e-mail ou WhatsApp neste MVP. |
| D3 | Motivo obrigatório | Campo textarea com mínimo de 10 caracteres. O banco aplica `check (length(trim(motivo_rejeicao)) >= 10)` além da validação de frontend (Zod). O GP lê o motivo antes de reenviar. |
| D4 | Granularidade: por envio, não por lote nem por job | Envio mensal (dec. 078): rejeita 1 mês sem contaminar os outros. Envio em lote (dec. 188): cada `jobs_envio_faturamento` é tratado individualmente — rejeitar 1 job do lote não afeta os outros. |
| D5 | A planilha e o save não são revertidos | A rejeição limpa o registro de envio (soft-delete), reabre a errata e o consumo de save. Mas alterações já gravadas na planilha antes ou durante o envio (dec. 288) não são desfeitas — quem quiser revertê-las usa o Desfazer da planilha. |
| D6 | Dois pontos de acesso ao botão | (1) Fila de pendentes em `/financeiro/contas-a-receber` → aba Faturamento: ícone `XCircle` na calha à direita, pílula do lado do `(i)` existente. (2) Drawer "Faturar": ícone `XCircle` no card de cada job em "O que esta nota cobre", ao lado da lixeira "Remover job desta NF" (que continua para remoção local do drawer). Os dois abrem o mesmo `RejeitarEnvioDialog`. |
| D7 | Bloqueio por NF emitida ou recebimento conciliado | O botão não aparece se já existe NF emitida sobre o envio (alguma `jobs_envio_faturamento_parcelas` linkada a `faturamento_itens`). A RPC `rejeitar_envio_faturamento` repete a checagem no servidor e recusa com mensagem legível. Se houver recebimento antes da NF conciliado contra parcela do envio (dec. 130), a RPC também recusa: "Reverta o recebimento antes." Nessas situações, o caminho é o cancelamento de NF pela esteira (dec. 016 §9). |
| D8 | Texto condicional no dialog | O aviso em caixa amarela do `RejeitarEnvioDialog` tem dois textos distintos resolvidos como Opção 1 (informativa, sem bloquear). Sem NF do Novo Faturamento aberta no job: "Isso desfaz o envio, reabre a planilha e o save do job, e o job volta para a fila do GP com o motivo que você escrever abaixo." Com NF do Novo Faturamento aberta no job: "Isso desfaz **o envio**. A planilha e o save deste job seguem travados porque existe NF do Novo Faturamento sobre ele — pra editar a planilha, cancele aquela NF antes." A resolução é 100% frontend; a RPC não muda. |
| D9 | Permissão | A RPC só executa para `tenant_members.role ∈ { administrador, financeiro }` do tenant do envio (verificação tenant-scoped, mais segura que ler `profiles.papel` global). GP não tem acesso — rejeitar é sempre pelo financeiro. O botão no frontend só aparece quando `podeRejeitar` é `true` (prop passada pelo server component). |

## Onde mora

- **Migration 1** `20261203940001_rejeitar_envio_schema.sql` — colunas de rejeição, constraint `chk_envio_rejeicao_coerente`, índice parcial `idx_envio_rejeitado`, rebuild dos unique indexes para ignorar linhas soft-deletadas.
- **Migration 2** `20261203940002_vw_faturamento_pendente_filtra_rejeitado.sql` — atualização de `vw_faturamento_pendente` para filtrar `rejeitado_em is null`.
- **Migration 3** `20261203940003_rejeitar_envio_rpc.sql` — RPC `rejeitar_envio_faturamento(envio_id uuid, motivo text)` com as 5 pré-condições e o `log_audit_event`.
- **Migration 4** `20261203940004_dismiss_rejeicao_envio.sql` — tabela `jobs_envio_rejeicao_dismiss` com RLS.
- **Server Action** `app/(app)/financeiro/contas-a-receber/actions-rejeicao-envio.ts` — exporta `rejeitarEnvio({ envioId, motivo })`.
- **Dialog** `app/(app)/financeiro/contas-a-receber/rejeitar-envio-dialog.tsx` — componente compartilhado pelos dois pontos de acesso, com texto condicional (D8).
- **Botão 1** `app/(app)/financeiro/contas-a-receber/faturamento-list.tsx` — ícone `XCircle` na calha à direita da fila de pendentes.
- **Botão 2** `app/(app)/financeiro/contas-a-receber/faturar-drawer.tsx` — ícone `XCircle` no card do job dentro do drawer "Faturar".
- **Faixa** `app/(app)/jobs/[jobId]/page.tsx` + `carregar-detalhe.ts` — faixa vermelha no topo do job exibindo a rejeição ao GP.
- **Dismiss** `app/(app)/jobs/[jobId]/page.tsx` — botão "Entendi" grava em `jobs_envio_rejeicao_dismiss`.
- **Tipos** `lib/types.ts` — três campos novos em `EnvioFaturamento`: `rejeitado_em`, `rejeitado_por`, `motivo_rejeicao`.
- **Auditoria** `lib/auth/audit.ts` — action `"envio_faturamento.rejeitado"` adicionada à union.
- **Filtro existente** `lib/data/envio-faturamento.ts` — `jobJaEnviadoParaFaturamento` e `mesesEnviadosDoJob` ganham `rejeitado_em is null`; comentário do topo atualizado para citar ADR 295.

## Conferido no Sandbox

A conferir em 03/12/2026 após implementação.
