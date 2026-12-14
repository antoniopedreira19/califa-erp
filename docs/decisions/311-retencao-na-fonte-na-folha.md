# 311 — Retenção na fonte na folha de PJ, como na PP

**Data:** 2026-12-14
**Status:** aceita e implementada em 14/12/2026, conferida no Sandbox.
**Quem decidiu:** Tiago, no protótipo "Retenção na fonte na folha" (artifact
https://claude.ai/artifact/3kkf6Cb4Gfy1KHUi9jr1n7, versões 1 a 7; "pode
implementar" depois da v7).
**Relaciona-se com:** [285](285-lancamento-avulso-formulario-documentos-e-retencao.md) e
[286](286-avulso-pela-linha-do-banco-e-retencao-no-lancamento.md) (retenção do avulso e o ajuste sem NF),
[307](307-diferenca-na-baixa-desconto-e-arredondamento.md) (desconto,
arredondamento e motivo da parcial), [152](152-nf-do-fornecedor-com-cadastro-proprio.md)
(cadastro de notas fiscais), [132](132-folha-paga-pela-remessa-com-o-liquido.md)
(título da folha por empresa).

## O problema

O banco pagava o PJ com a retenção (ISS de 2%, por exemplo) e a folha só aceitava a
baixa do valor inteiro, sem retenção: a linha do banco não conciliava, e o retido não
chegava à Apuração.

## O que vale

1. **Como a PP.** A linha inteira da aba People abre a revisão; a coluna da direita
   tem o cartão de quem recebe, a "Nota fiscal do colaborador" (lida pela IA do anexo,
   editável) e "Seguir para a aprovação" abre a conferência: data de pagamento (a da
   folha, editável), como vai ser pago (PIX ou transferência), centro de custo e as
   retenções na fonte.
2. **A retenção vem da NF.** Sem NF anexada, não há retenção, nem na aprovação nem na
   baixa ou na conciliação. Com NF, destrinchada imposto a imposto ou, para os casos
   passados, sem destrinchar (um valor só, com motivo, fora do fiscal).
3. **Regime do colaborador, pela Receita.** `colaboradores.regime_tributario` vem da
   consulta do CNPJ (a mesma do cadastro de fornecedor): Simples, só ISS; Lucro
   Presumido ou Real, os cinco; MEI, nada; sem regime, a retenção trava.
4. **A NF entra em Notas Fiscais pelo fornecedor de mesmo CNPJ** (82 dos 168 PJ já
   eram fornecedor); quem não é vira fornecedor na aprovação (sem dados de pagamento:
   o pagamento segue ao colaborador). O PDF é copiado para o título
   (`contas_avulsas_anexos`), e a Apuração lê a nota pelo avulso (decisão 285).
5. **A folha ganha o que a PP tem na baixa (decisão 307):** parcial com motivo,
   desconto e arredondamento.
6. **Aprovação em lote continua sem retenção.** Quem tem retenção é aprovado um a um.
7. **CLT fica de fora.** Só a linha California de PJ, MEI e a parte PJ do Híbrido.
8. O cartão de quem recebe mostra também o **último pagamento** (a linha mais recente
   com o título baixado).

## Onde mora

- Banco: `20261214980001_retencao_na_folha.sql` (regime, `baixas_retencoes.motivo`,
  `_nf_anexo_da_folha`, `colaboradores_resumo_da_folha`,
  `gravar_regime_do_colaborador`, `registrar_nf_e_retencoes_da_folha`, as travas de
  `baixar_conta_avulsa`), `20261214980002` (regime dos 77 PJ que já eram fornecedor,
  pela consulta do cadastro de fornecedor) e `20261214980003` (`folha_com_nf` no
  título).
- Regras puras: `lib/financeiro/retencao-da-folha.ts` (+ teste).
- Tela: `app/(app)/financeiro/contas-a-pagar/aprovacao-da-folha/` e
  `actions-aprovacao-da-folha.ts`; aprovação em `actions-folhas.ts`.
- Baixa e conciliação: `alvos-da-baixa.ts`, `valor-da-baixa.tsx`,
  `baixa-titulo-dialog.tsx`, `lib/conciliacao/motor.ts`, `motor-da-conta.ts`,
  `dia-a-dia-tabela.tsx`, `linhas-da-aba.ts`, `lib/data/planilha-de-titulos.ts`,
  `lib/financeiro/baixa-em-lote.ts`.

## O que ficou de fora

- O regime dos PJ que não são fornecedor (91 em 14/12) se preenche pelo botão
  "Consultar" no cartão da aprovação, no navegador (a BrasilAPI recusa consulta em
  massa fora do navegador).
- A linha da folha continua "aprovada" depois da baixa (já era assim antes desta
  decisão; o doc 15 fala de um gatilho para "paga" que não existe).
