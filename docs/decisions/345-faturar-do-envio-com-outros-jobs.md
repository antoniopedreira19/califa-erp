# 345 — O Faturar do envio com outros jobs, uma linha por job, o Distribuir e o Devolver envio

**Data:** 2026-12-21
**Status:** aceita e implementada em 21/12/2026 (sem migration).
**Quem decidiu:** Tiago, pelo protótipo "Faturar do envio com outros jobs" (v1 a v8, 20 e 21/12/2026).
**Protótipo:** https://claude.ai/artifact/W3KqY6wNbrDHejKYDLGE4A (v8)
**Revê:** [292](292-novo-faturamento-com-varios-jobs.md) (o Adicionar job ficava só no Novo faturamento) e [295](295-rejeitar-envio-para-faturamento.md) (o botão da fila e o nome "Rejeitar").
**Relaciona-se com:** [288](288-planilha-do-job-no-faturamento.md) (D12: o Novo vira o Faturar do envio quando o job já foi enviado) e [130](130-recebimento-antes-da-nf.md) (recebido antes da NF).

## O problema

No Novo faturamento, quem escolhe um job que o GP já enviou cai no Faturar do envio (288, D12), e esse formulário não tinha o **Adicionar job**. A nota de vários jobs só saía começando por um job sem envio. O Tiago: "não entendo por que ter dois processos diferentes"; o caso comum é o GP enviar um job e esquecer o outro, e o financeiro querer juntar os dois numa NF.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Um processo só | O Faturar do envio de job, aberto pela fila ou pelo Novo, ganha o **Adicionar job**: os outros jobs do mesmo cliente na mesma empresa (gerencial), com ou sem envio. A linha adicionada é a do Novo (292): Integral × Parcial, mês no mensal, Planilha, Ajustar valor. O envio continua dando o que o GP mandou: CNPJ, descritivo, PO, parcelas e o recebido antes da NF na parcela 1. |
| D2 | Como cada job entra | Sem envio: pelo Novo, e a nota fica "do financeiro" (o job carimba como se o GP tivesse enviado). Com envio: pela parcela do envio, e o envio fecha. Só envios na nota: ela não fica "do financeiro". |
| D3 | Parcelas do GP | O valor dos jobs adicionados **se acerta à mão** (Tiago). Com uma parcela livre, ela acompanha o total; com mais, um aviso diz quanto falta. |
| D4 | Distribuir | Ao lado do 2× 3× 6×, divide o que falta da nota (fora o recebido antes) em partes iguais entre as parcelas, como nas previsões da abertura. Aparece com duas parcelas ou mais, ou quando a soma não fecha. Vale em todo Faturar. |
| D5 | Uma linha por job | No "O que esta nota cobre", as parcelas do envio do mesmo job (e mês) viram uma linha, com "N parcelas do GP"; o detalhe fica no item 4. No parcial, o valor da linha se reparte entre as parcelas pela ordem do vencimento. |
| D6 | Fila: três pontinhos | O (i) e o botão vermelho de rejeitar saem da linha da fila. No lugar, um botão de três pontinhos: **Ver informações do envio** (o mesmo conteúdo do (i), que também está no pop-up do Faturar) e **Devolver envio ao GP**, quando dá. O Devolver não aparece, na fila nem no Faturar, quando o banco recusa: envio com recebido antes da NF ou com alguma nota já emitida (inclusive cancelada), mesmo que seja a outra nota do mesmo envio. |
| D7 | "Devolver" no lugar de "Rejeitar" | Na tela: botão, diálogo ("Devolver envio ao GP", "Motivo da devolução"), faixa do GP na página do job ("Envio para faturamento devolvido") e mensagens. As mensagens da RPC `rejeitar_envio_faturamento` (ADR 295) ainda dizem "rejeitar" e são trocadas na Server Action; a função, as colunas (`rejeitado_em`) e a auditoria (`envio_faturamento.rejeitado`) não mudam. |

## Implementação

- `faturar-drawer.tsx`: `envioComExtras` e `jobBase` (o job de referência do envio); as linhas extras, o total e o pedido também no Faturar do envio; a linha por job; o Distribuir; o aviso das parcelas; o aviso do saldo que volta só com o envio; a mensagem de sucesso com os jobs; o Devolver escondido com recebido antes.
- `actions.ts` (`emitirFaturamento`): a nota "do financeiro" aceita item com parcela do envio; `do_envio` se resolve também na nota de envio (sem o Novo); a conferência de errata (338) e o mês olham só os jobs do Novo; a auditoria registra os itens também na nota de envio com jobs adicionados.
- `faturamento-list.tsx`: o menu de três pontinhos. `rejeitar-envio-dialog.tsx`, `actions-rejeicao-envio.ts` e `jobs/[jobId]/envio-rejeitado-faixa.tsx`: os textos.
- O banco já aceitava a nota mista (292): nenhuma migration.

## Conferido no Sandbox (21/12/2026)

- **NF 339A** (R$ 59.509,14): Novo › TES-1036/26 (envio com recebido antes) virou o Faturar do envio; Adicionar job › TES-1030/26 (sem envio, saldo em save). Parcela 1 quitada pelo recebido (R$ 56.158,20), parcela 2 pelo Distribuir (R$ 3.350,94). Nota "do financeiro"; os dois saíram da fila; o TES-1030/26 carimbado. O Devolver não aparece no TES-1036/26.
- **NF 339B** (R$ 276.249,47): pela fila, TET-1004/26 + TET-1005/26 (os dois com envio). Itens pelas parcelas do envio; nota não "do financeiro"; uma parcela; os dois saíram da fila.
- O menu de três pontinhos abre sem abrir o Faturar da linha; Ver informações abre o (i); o diálogo de Devolver abre com os textos novos (cancelado, nada devolvido).

## Revisão de 22/12/2026

- **Conferido na versão publicada, pelo Sandbox:** NF 345A (R$ 204.260,77), nota de lote com o TET-1006/26 e o TET-1007/26 em duas parcelas do GP, mais o TET-1010/26, mensal e sem envio. O aviso e o Distribuir fecharam a soma; as outras notas do lote seguiram na fila.
- **O Devolver olhava a linha, e o banco olha o envio:** com o envio dividido em mais de uma nota, a nota que faltava ainda oferecia o Devolver depois de a outra ter saído, e o banco recusava. O `page.tsx` agora só entrega em `envioIdPorChave` o envio que ainda pode ser devolvido, e a fila e o Faturar usam o mesmo mapa.

## Fica de fora

- O recebido antes da NF de um envio **adicionado** como linha extra continua recusado pelo banco (limite da 292): esse envio se fatura começando por ele.
- A PO do envio de um job adicionado com envio não entra na nota (fica no envio), como na 292.
- A `rejeitar_envio_faturamento` recusa também quando o recebido antes da NF foi **cancelado** (não olha o status); a tela oferece o Devolver nesse caso. É da ADR 295.
- O Devolver na linha do envio em lote devolve o envio do primeiro job da linha, como antes.
