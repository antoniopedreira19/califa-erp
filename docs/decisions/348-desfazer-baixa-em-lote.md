# 348 — Desfazer a baixa em lote, em Títulos a Pagar e em Títulos a Receber

**Data:** 2026-12-22
**Status:** aceita e implementada em 22/12/2026.
**Quem decidiu:** Gustavo, pelo protótipo "Desfazer baixa em lote"
(https://claude.ai/artifact/1VazcmpD7feDukfUsYfJc4).
**Relaciona-se com:** [120](120-cancelar-e-estornar-baixa.md) (cancelar uma baixa),
[125](125-baixa-parcial-e-impostos-retidos.md) (várias baixas por título),
[140](140-baixa-em-lote-e-aba-titulos.md) (a seleção da baixa em lote),
[205](205-fechamento-da-conciliacao.md) (o fechamento da conciliação),
[313](313-aprovar-e-reverter-pps-em-lote.md) (o padrão do lote: um motivo, falha que não interrompe).
**Migration:** nenhuma.

## O problema

Cancelar uma baixa era um título por vez, pelo olho: abrir, escolher a baixa, escrever o motivo. Um lote
baixado com a data ou a conta errada pedia o mesmo gesto para cada título.

## Decisão

| # | Tema | Decisão |
|---|---|---|
| D1 | Onde | Títulos a Pagar e Títulos a Receber. Com títulos já baixados marcados, a barra da seleção mostra **Desfazer baixa em N** |
| D2 | Seleção | Os títulos baixados ganham caixa. O lote é **só de baixados** ou **só de em aberto**: com um tipo marcado, o outro fica sem caixa, com o motivo na dica |
| D3 | Baixa conciliada | **Entra**. O pop-up avisa quantas linhas do banco voltam a pendente na Conciliação, por conta |
| D4 | Título pago em várias baixas | **Todas se cancelam**, e o título volta inteiro para A pagar ou Em aberto |
| D5 | Motivo | **Um só**, com pelo menos 10 caracteres, gravado na auditoria de cada baixa |
| D6 | Período fechado | A baixa com data até o fechamento da conciliação da conta fica de fora, com o motivo; o resto segue |
| D7 | Fica sem caixa | Pagar: item pago no cartão e pagamento de fatura de cartão. Receber: transferência e rendimento. Desfazem-se pelo olho, como antes |
| D8 | Falha | A de um título não interrompe os outros. Quem falhou fica no pop-up com o motivo e "Tentar de novo"; o aviso final soma todos os desfeitos |

## Como ficou no código

- `app/(app)/financeiro/actions-desfazer-baixa-em-lote.ts`:
  - `cancelarBaixasEmLote` chama, para cada baixa, o `cancelarBaixa` do pop-up do olho, dentro de
    `semRevalidar`. Permissão, travas e auditoria são as de sempre. A tela manda de 10 em 10 títulos e
    relê a página uma vez.
  - `lerBaixasParaDesfazer` diz, ao abrir o pop-up, quais baixas têm linha do extrato e até quando
    cada conta está fechada. O tipo da baixa (`BaixaDoTitulo`) não mudou.
- `components/financeiro/desfazer-baixa-em-lote.tsx`: o pop-up, o mesmo nas duas telas.
- `BarraDeSelecao` (`baixa-em-lote.tsx`): prop opcional `desfazer`, que troca a barra quando os marcados
  já foram baixados.
- `lib/financeiro/baixa-em-lote.ts`: a origem `desfazer` na regra "uma origem por lote" e as mensagens de
  quem tenta misturar baixado com em aberto (arquivo do Tiago, alteração aditiva autorizada pelo Gustavo).
- `PlanilhaDeTitulos` e `TitulosEmCards`: prop opcional `caixaNosPagos`. Só as duas listas passam; a
  Conciliação segue como era.

## Riscos aceitos

- O pop-up lê o estado do banco ao abrir. Se a baixa for conciliada ou mudar depois disso, o servidor
  ainda decide (as funções do banco são as do olho), e a falha aparece no título.

## Conferido no Sandbox (22/12/2026)

Em Títulos a Pagar, o lote de duas PPs desfeito (voltaram para A pagar, sem baixa, com o motivo na
auditoria) e baixado de novo pelo "Dar baixa em lote", com a mesma data e conta. O aviso de duas baixas
conciliadas; a trava de misturar pago com em aberto; Cancelar e Esc. Em Títulos a Receber, o pop-up de duas
notas recebidas, e transferência e rendimento sem caixa, com o motivo.
