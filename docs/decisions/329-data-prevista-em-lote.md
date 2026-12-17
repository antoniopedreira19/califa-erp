# 329 — Alterar a data prevista em lote, em Títulos a Pagar

**Data:** 2026-12-17
**Status:** aceita e implementada em 17/12/2026, conferida no Sandbox.
**Quem decidiu:** Gustavo, pelo protótipo "Títulos a Pagar: data prevista em lote"
(https://claude.ai/artifact/7erZ29YfPJ6QtV8xZwA84w). Entre as duas versões do pop-up, escolheu a com a
lista dos títulos.
**Relaciona-se com:** [313](313-aprovar-e-reverter-pps-em-lote.md) (o envio em partes e a falha que não
interrompe as outras), [321](321-data-de-vencimento-em-titulos-a-pagar.md) (o lápis da data prevista).
**Migration:** nenhuma.

## O problema

A data prevista só mudava título a título, pelo lápis. Quando um grupo de títulos vencidos era adiado
para o mesmo dia, cada um pedia abrir o pop-up, escolher a data e salvar.

## Decisão

1. **"Alterar data" na barra da seleção.** Abre um pop-up com **uma data só**, que vale para todos os
   marcados.
2. **A lista no pop-up** mostra todos os marcados, com vencimento, data prevista de hoje e a nova. A
   seleção pode ter títulos de outra página ou escondidos por um filtro, e ali eles aparecem.
3. **Aviso de atraso:** quantos ficam com a data prevista depois do vencimento ("a baixa vai pedir multa
   e juros"). Avisa, não impede.
4. **O que não muda:** o vencimento e a 1ª data de pagamento. As travas e a auditoria
   (`titulo_pagar.data_repactuada`, uma por título) são as do lápis.
5. **Quem entra:** o que a seleção da tela já aceita, uma origem por vez: PP, avulso, recorrência ou
   People. Desembolso, devolução de verba, fatura de cartão e pagamento fora do cadastro não se marcam.
6. **Uma falha não interrompe as outras.** Quem mudou sai da seleção; quem falhou fica no pop-up, com o
   motivo, para tentar de novo. Se todos mudaram, o pop-up fecha e a seleção é limpa.

## Como ficou no código

- `contas-a-pagar/actions-data-em-lote.ts`: `repactuarDatasEmLote` chama `repactuarDataPagamento` para
  cada título, dentro de `semRevalidar`. A tela manda de 10 em 10 e relê a página uma vez no fim.
- `contas-a-pagar/alterar-data-em-lote-dialog.tsx`: o pop-up.
- `BarraDeSelecao` (`components/financeiro/baixa-em-lote.tsx`): prop opcional `onAlterarData`. Só
  Títulos a Pagar passa; a Conciliação e Contas a Receber seguem como eram.

## Conferido no Sandbox (17/12/2026)

Lote de 5 PPs, de 2 avulsos, de uma recorrência e de um lançamento de People, com a data gravada, a 1ª
data intacta e um registro de auditoria por título; falha parcial e nova tentativa; salvar sem data;
Cancelar e Esc; larguras de 1.756 e 1.366 px (no notebook, os textos da barra quebram em duas linhas). As
datas dos títulos de teste voltaram às originais.
