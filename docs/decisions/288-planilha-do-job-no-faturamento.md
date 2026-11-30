# 288 — A Planilha Interna editável no faturamento, o ajuste ao valor a faturar e o Novo faturamento como o Faturar do envio

**Data:** 2026-11-30
**Status:** aceita e implementada em 30/11/2026. Base: o protótipo "Planilha do job no faturamento", rodadas 1 a 3 e v10, aprovados em 29 e 30/11/2026. Conferida no Sandbox.
**Quem decidiu:** Tiago (29 e 30/11/2026).
- Rodada 1. O pedido: "acessar a planilha interna do job em questão e potencialmente alterá-la antes de fazer o faturamento", pela linha (como na lista de PPs) e por dentro do formulário, no envio da produção e no faturamento feito direto pelo financeiro.
- Rodada 2: "grava direto como está no protótipo" e "confirmar e seguir para o faturamento [...] No caso de ter sido aberta diretamente do formulário, essa deverá ser a única opção".
- Rodada 3: um atalho "a partir do valor a ser faturado", que ajusta "a linha com mais rentabilidade da planilha para compensar essa diferença".
- 30/11, nos comentários do protótipo:
  - "Pode retirar o texto abaixo de cada um desses tópicos. Eles são autoexplicativos";
  - o pop-up do ajuste fica, sem "a parte [...] que destrinchava em qual linha a modificação seria feita", e leva à planilha;
  - "Não quero que a alteração na linha venha feita";
  - o botão vira "Ajustar na linha mais rentável";
  - "coloque primeiro de confirmar a alteração apenas e o segundo de seguir ao formulário".
- v10: o valor que não acompanhava no Faturar era erro. No faturamento parcial não há "Ajustar valor". O Novo faturamento deve se comportar "da mesma maneira que o formulário normal, de quando o envio é feito". Sobre a regra do botão: "Em Valor integral, ele aparece sempre, mesmo quando o job já teve uma nota antes. Isso é correto". Depois, "Sim, implementar".

**Migrations:** nenhuma. A gravação é a RPC `registrar_alteracao_do_financeiro` de sempre.
**Relacionadas:**
- [115](115-o-financeiro-edita-o-orcado-do-job.md): o "Editar orçado" do financeiro.
- [224](224-parametros-do-job-na-abertura.md): os parâmetros na planilha.
- [256](256-novo-faturamento-e-faturar-unificado.md): o Novo faturamento.
- [257](257-pp-paga-diz-que-esta-paga.md): o ícone da planilha na lista.
- [265](265-mais-faturamento-um-formulario-so.md): o "+ Faturamento".
- [279](279-nota-parcial-do-novo-faturamento-destrava-edicao-por-valor.md): a trava por valor.

## O problema

Na hora de faturar, o financeiro às vezes encontra a planilha do job com um valor que não fecha com a nota combinada com o cliente. Em geral é uma diferença pequena.

Para acertar, era preciso sair do Contas a Receber, abrir o job, editar a planilha e voltar para faturar. O ícone da planilha na lista só abria em leitura.

No Novo faturamento, o job já enviado pela produção parava num aviso "Faturar pelo envio". O job ainda não enviado abria com o valor em branco.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Planilha pela linha | O ícone da planilha na linha a faturar de um job abre a Planilha Interna com o "Editar planilha" do financeiro. A dica diz "Ver ou editar a Planilha Interna do job". As travas são as da aba Planilha Interna do job no financeiro: job encerrado, envio que virou nota e mês com nota. A conta é a mesma, em `edicao-do-financeiro.ts`. O BV e as notas já emitidas continuam só em leitura. |
| D2 | Planilha dentro do Faturar | Ao lado do job, em "O que esta nota cobre", fica o botão "Planilha". No envio, ele aparece em cada job da nota; no Novo faturamento, na linha do job escolhido. A planilha abre por cima do formulário. |
| D3 | Grava sem a revisão da abertura | Fora das abas do job, o "Confirmar" grava na hora: o envio ainda sem nota e as previsões acompanham (`registrarAlteracaoDoFinanceiro`). Não passa pela revisão da abertura da opção C. |
| D4 | Confirmar e faturar | No pop-up de confirmação, o rodapé tem: "Vale na hora, sem aprovação", "Voltar", "Confirmar" (só grava) e "Confirmar e faturar" (verde; grava e abre o Faturar da linha com o valor novo). Aberta de dentro do Faturar, fica só "Confirmar e faturar", que volta ao formulário. Fora do faturamento, o botão continua "Confirmar alteração". |
| D5 | O pop-up sem explicação | Em todos os lugares, cada tópico do pop-up de confirmação fica só com o título e os números. O quadro "A alteração vale na hora" virou a linha do rodapé. |
| D6 | Ajustar valor | No Faturar, o botão "Ajustar valor" abre um pop-up só com o valor certo a faturar, o que a planilha dá hoje e a diferença. "Seguir para a planilha" abre a planilha com a faixa preenchida. |
| D7 | A faixa e o botão | No topo da planilha aberta pelo faturamento fica a faixa "Ajustar ao valor a faturar". A planilha abre sem nada mexido. "Ajustar na linha mais rentável" põe a diferença no rascunho, na linha de maior rentabilidade, que ganha a borda vermelha; o botão passa a mostrar "Ajustado na linha mais rentável". Quem grava é a confirmação de sempre. |
| D8 | A linha mais rentável | É a de maior orçado − planejado, em R$, entre as que o financeiro pode mexer. Ficam de fora a linha cancelada, a vermelha, a com save e a com BV. No mensal, só as linhas do mês da nota. O R$ unitário sai pela mesma conta da gravação (`preverAlteracaoComRevisao`). Quando QT × D/M > 1 e o centavo não fecha, a faixa diz quanto ficou. |
| D9 | Quando aparece o "Ajustar valor" | Some no "Faturamento parcial", onde fica só o "Planilha". No Valor integral, aparece quando a nota encerra o que o job (ou o mês, no mensal) ainda tem a faturar no envio, somando todas as notas abertas — mesmo com nota anterior do job. Vale também para a nota do lote: o botão aparece na última nota aberta do job. Se sobra saldo do job em outra nota, ele some, porque o ajuste se repartiria por ela (Tiago, 30/11: opção A). Some também no job encerrado. |
| D10 | O Faturar acompanha | Gravada a alteração, as parcelas do envio se refazem. No Faturar aberto, a linha que estava no valor cheio vai para o valor novo, e as parcelas da nota também, quando ninguém as mexeu. Antes, a soma das parcelas ficava no valor antigo. No Novo faturamento, o valor integral segue o que falta faturar. |
| D11 | Novo faturamento como o envio | Escolhido um job ainda não enviado, o formulário abre em "Valor integral" (o que falta faturar do job, ou do mês) ou "Faturamento parcial" (o valor se digita, com "50% do valor"). O "Tudo o que falta" saiu. |
| D12 | Job já enviado | Escolhido no Novo faturamento um job que a produção já enviou, o formulário vira na hora o Faturar do envio, com as parcelas do GP, sem o aviso. O título continua sendo o do Novo, e em cima ficam o vínculo (no "+ Faturamento") e o job, trocáveis. Outro job volta ao Novo; Save avulso ou Sem job voltam ao "+ Faturamento". |

## Onde mora

- `app/(app)/financeiro/jobs/[jobId]/edicao-do-financeiro.ts` concentra a conta do "Editar planilha" do financeiro: travas, envios que acompanham e parâmetros. Usam essa conta a página do job e `lerPlanilhaParaFaturar`.
- `planilha-em-leitura-actions.ts` traz `lerPlanilhaParaFaturar` e `sugerirAjusteAoValor`. A sugestão não grava: chama a prévia da gravação até achar o R$ unitário, primeiro por aproximação e depois numa busca fina de ±2 centavos.
- `planilha-em-leitura.tsx` tem as props `paraFaturar`, `doFormulario`, `onAlterou`, `valorAtual`, `valorDoAjuste` e `mes`, e a `FaixaDoAjuste`.
- `job-realizado-section.tsx` ganhou `onAlteracaoGravada`, `seguirParaFaturamento` e `ajusteNoRascunho`. Este último liga o "Editar planilha" e põe o R$ unitário pelo `editarCampo` do rascunho; o Desfazer volta.
- `edicao-financeiro-confirmar-dialog.tsx` tem a prop `seguir` e não mostra mais os textos.
- No Contas a Receber:
  - `ajuste-ao-valor-dialog.tsx`;
  - `faturamento-list.tsx`: o ícone editável, `trocarNovo`, a chave do formulário e as parcelas refeitas;
  - `faturar-drawer.tsx`: `BotoesDaPlanilha`, `parcelasDasLinhas`, Valor integral × parcial no Novo e `doNovo`.

## Conferido no Sandbox (30/11/2026)

- **TET-1005/26, envio de R$ 137.749,47.** Pela linha: faixa com R$ 138.000,00, e "Ajustar na linha mais rentável" levou o Item 6 de R$ 10.000,00 a R$ 10.180,00 (faturamento previsto R$ 138.000,00, exato). "Confirmar e faturar" gravou: o job e a parcela do envio ficaram em R$ 138.000,00.
- **Pelo Faturar do mesmo job.** "Ajustar valor" com R$ 138.500,00 abriu a planilha sem nada mexido e com a faixa preenchida; o botão levou o Item 6 a R$ 10.539,24. O rodapé mostrou só "Confirmar e faturar". O Faturar voltou com a NF e a soma das parcelas em R$ 138.500,00.
- **Nota 1 de 3 do lote 263, com dois vencimentos.** Depois da alteração de um dos jobs, a NF e a soma das parcelas foram juntas para R$ 200.564,98. O job ganhou R$ 1.000,00, mas a nota cresceu só R$ 564,98, porque o resto foi para as outras notas do lote. Daí a regra D9: os dois jobs desta nota têm saldo em outras notas e ficam só com "Planilha".
- **Nota 1 de 2 do lote de out/26.** O "Teste Always On", que também está na nota 2/2, ficou só com "Planilha". O "Teste 099 correções" e o "Teste importação 110", inteiros nesta nota, mostraram o "Ajustar valor".
- **Novo faturamento.**
  - TES-1008/26 abriu em Valor integral com R$ 145.147,26. No parcial, "50% do valor" deu R$ 72.573,63, sem o "Ajustar valor".
  - TET-1004/26, já enviado, virou o Faturar do envio, com "Enviado para faturamento por GP Sandbox" e R$ 137.749,47.
  - Trocar de volta para o TES-1008/26 voltou ao Novo.
