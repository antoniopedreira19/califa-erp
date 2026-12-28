# 363 — Importar planilha na edição do job, e as duas visões da errata

**Data:** 2026-12-28
**Status:** aceita; implementada e conferida no Sandbox.
**Quem decidiu:** Tiago, por protótipo com componentes reais (dez versões). Escolheu a versão "sem avisos".
**Relaciona-se com:** [088](088-a-planilha-interna-sai-pelo-exportar.md) (a interna exportada do job não volta),
[151](151-errata-nao-mexe-no-planejado-e-cancela-linha.md) (apagar é cancelar), [337](337-errata-de-remanejamento-depois-do-envio.md) e
[359](359-fechar-saldo-e-save-na-edicao.md) (errata depois do envio).
**Migration:** `20261228100001_errata_com_importacao`. Aditiva: uma coluna e a RPC que a grava.

## O problema

O cliente aprova outra planilha com o job já aberto. O GP tinha de refazer a diferença à mão, linha a linha, na errata.
E, com muita linha mudada, a tela da errata misturava o que fica com o que sai.

## As regras da importação

1. Com o "Editar planilha" aberto, **"Importar planilha" toma o lugar do "Exportar"**. O pop-up tem quatro etapas:
   planilha (arquivo e aba), o que sai do job, o que entra no job, versão final.
2. **O sistema não reconhece linha nenhuma.** O que a pessoa apaga é cancelado pela errata; o que ela adiciona entra
   como linha nova, mesmo com nome igual ao de outra. Nome repetido é comum, e casar errado levaria o valor de uma linha
   para a PP de outra. Só o agrupamento de mesmo nome se junta.
3. **Não pode ser apagada** a linha com PP, BV, custo pago pelo sócio ou save, com o motivo ao lado. São as mesmas
   travas do cancelamento, que o servidor confere de novo.
4. **Nada é gravado no pop-up.** "Levar para a planilha" preenche o rascunho da errata num passo só do Desfazer; quem
   grava é a errata, com a revisão de sempre. O produtor deixa a errata pronta e o GP envia.
5. Planilha sem planejado entra com planejado zerado. No Interno, o planejado é o próprio orçado.
6. **Job já enviado:** o valor precisa fechar igual (359). A última etapa avisa e aponta o "Fechar saldo".
7. A errata guarda que usou a importação (`jobs_erratas.com_importacao`), e o financeiro vê o selo "Planilha importada".

**Fora por enquanto:** Fee, Always On e Mídia (cada linha é de um mês ou tem campos próprios) e o job de pagamentos.
Neles o "Exportar" continua.

## As duas visões da errata

Em toda errata da produção, com ou sem importação, a planilha mostra **"Planilha final"** (como vai ficar, sem as
canceladas) ou **"Só o que mudou"** (com a cancelada riscada, nos valores de antes). É só recorte de tela: subtotais e
Totais seguem com a planilha inteira. "Alterada" e "renomeado" só aparecem em "Só o que mudou".

## O selo "Planilha importada" (financeiro)

Aprovado pelo Tiago em 28/12/2026, por protótipo. É só aviso: não trava nem pede nada.

- **Na fila da Abertura de Job:** vermelho de fundo claro, na coluna Job, quando alguma errata da revisão usou a
  importação. Ao lado de outro selo fica só o ícone, com o nome na dica. Com várias erratas, a dica diz quantas.
- **No resumo da errata:** ao lado de "Descrição"; com várias, embaixo de cada errata importada.
- **"Faturado parcialmente" (339) passou de vermelho a laranja**, para os dois não se confundirem. Não é âmbar porque
  "Números mantidos" (342) já é, e os dois dividem a linha.

## Corrigido junto

- **Errata pronta em job já enviado:** o produtor podia deixá-la pronta, mas o "Revisar e enviar" do GP ficava travado.
  A trava era de antes da 337. Agora abre, com a conferência de valor igual.
- **Rentabilidade planejada durante a edição:** a linha nova contava como orçado zero na abertura e derrubava o
  percentual até a errata ser gravada.
- **Descrição do item na errata:** o limite era de 200 caracteres e recusava descrições que o orçamento aceita. Agora,
  4.000.

## Corrigido depois (28/12/2026)

- **Devolução com "Voltam ao que eram":** a errata que voltava pronta para a Produção perdia a marca da importação, e o
  reenvio chegava ao financeiro sem o selo. Agora ela volta marcada se alguma das erratas desfeitas usou a importação
  (`lib/calculos/desfazer-errata.ts`).

## Onde mora

- Regras puras: `lib/importacao/linhas-da-planilha.ts` e `lib/calculos/visoes-da-errata.ts`
  (`npm run test:importar-na-edicao`).
- Leitura do arquivo: `realizado/actions-importar-na-edicao.ts` (só leitura; o arquivo sai do Storage em seguida).
- Tela: `realizado/importar-na-edicao.tsx` e `realizado/visoes-da-errata.tsx`.
- Rascunho: `importar` em `realizado/errata-rascunho.ts`.
- Selo: `comImportacao` em `ErrataDaRevisao` (`financeiro/abertura-de-job/dados.ts`), `fila-celulas.tsx`, `fila-list.tsx` e
  `resumo-errata-dialog.tsx`.
