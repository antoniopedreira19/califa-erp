# 340 — Rendimento pela Conciliação da corrente

**Data:** 2026-12-21
**Status:** aceita e implementada em 21/12/2026.
**Quem decidiu:** Tiago, pelo protótipo "Conciliação automática"
(https://claude.ai/artifact/TfvwbA57nESwSg4AzZfVRM, v8 a v10 e dois comentários), aprovado com "Aprovo, pode
implementar".
**Revê:** [336](336-saldo-informado-pelo-banco.md) (o diálogo "Informar saldo do banco") e
[310](310-saldo-da-conta-inteira-na-conciliacao.md) (o bloco "Saldo no fim do dia").
**Migration:** `20261221890001_rendimento_pela_conciliacao_da_corrente.sql` (duas funções reescritas, mesma
assinatura; aditiva).

## O problema

O rendimento da ContaMax e da Rende Fácil só se lançava fora da tela em que o financeiro trabalha: pelo Novo
lançamento › Rendimento de aplicação, ou abrindo a conta da aplicação e usando o "Informar saldo do banco" da
336. Na tela da corrente, o "Saldo no fim do dia" soma a aplicação, mas não dizia se o saldo dela já tinha
sido conferido com o banco.

O diálogo da 336 também tinha três incômodos que o Tiago apontou ao testar:

- os avisos piscavam enquanto se digitava o saldo: "450" passa do limite de 2% antes de virar "450.000,00";
- o "Conciliar também N lançamentos" conciliava em lote, por um seletor, sem o financeiro ver cada um;
- os textos eram longos.

## As regras

1. **No "Saldo no fim do dia" da corrente**, embaixo do bloco: "Aplicação informada em dd/mm: R$ X" (o último
   saldo informado até o dia) ou "Aplicação sem saldo informado do banco", com o botão **"Informar saldo"**.
   Ele abre o diálogo da 336 para a aplicação, na data do dia aberto. Só aparece quando o par tem uma
   aplicação só, ativa e sem extrato (a que aceita saldo informado).
2. **Tudo vem preenchido e pode ser trocado** por quem lança:
   - empresa: a gerencial da conta contábil, e na falta dela a California;
   - regional: a padrão da conta contábil, e na falta dela Todas (TD). A GoCrazy continua em SS;
   - centro e subtipo: **10 Receita Financeira · 001 Rendimento de aplicação**. Vale também na diferença
     negativa (IR ou IOF do resgate), que **abate o rendimento**: o plano não tem linha de despesa financeira.
     O rendimento passou a mostrar o centro (antes ele ficava fixo e escondido).
3. **O saldo só é informado com a aplicação em dia.** Se ela tem lançamento "A conciliar" até a data, o diálogo
   só mostra um resumo ("2 lançamentos a conciliar na ContaMax até 09/11 (−R$ 97.943,62). Concilie antes de
   informar o saldo.") e trava o saldo, o comprovante e o Confirmar. Sem lista e sem atalho: podem ser muitos,
   e o aviso basta. O financeiro concilia um a um na conta da aplicação (duplo clique na linha). Sai o
   "Conciliar também".
4. **O aviso do limite de 2% só aparece ao clicar em Confirmar.** Enquanto se digita, aparecem só o sistema,
   o banco e a diferença, sem cor de erro. Se o valor ou a data mudam, o aviso some.
5. Textos curtos: "Informe o saldo do aplicativo do Santander. A diferença para o sistema vira um ajuste, já
   conciliado.", "Rendimento de R$ 2.000,00 em 10/11, já conciliado.", "Ajuste de saída de R$ 3.097,81 em
   10/11, já conciliado (IR ou IOF do resgate).", "Acima do limite de 2% (R$ 9,00): deve faltar lançar uma
   transferência ou resgate. Lance e informe de novo." O campo do comprovante virou "Comprovante
   (obrigatório)".

## Como ficou no banco e na tela

- `informar_saldo_do_banco`: recusa se a conta tem lançamento "A conciliar" até a data ("2 lançamentos a
  conciliar na … até dd/mm: concilie antes de informar o saldo."). `p_conciliar_tudo` fica na assinatura e é
  ignorado: tirá-lo pediria drop + create, e duas sobrecargas deixariam o PostgREST ambíguo. No rendimento,
  aceita o centro escolhido (validado como o da diferença negativa); o título continua nascendo como
  rendimento (a trava de um por conta e mês segue) e recebe o mesmo centro do lançamento, porque
  `criar_titulo_receber_avulso` grava sempre 10 · 001.
- `saldos_dos_dias_da_conta`: a aplicação de cada dia ganha `conta_id`, `banco_da_conta` e `informado`
  ({data, valor}). Tipo `AplicacaoDoDia` em `lib/types.ts`.
- Telas: `faixa-saldo-informado.tsx` (o diálogo, exportado), `actions-saldo-informado.ts` (os tipos de
  entrada no contexto, a California na falta da gerencial), `fechamento-dados.ts` e `dia-a-dia.tsx`
  (`SaldoNoFimDoDia`).
- As pendências do diálogo vêm da mesma `previa_do_saldo_informado`, com valor 0 (a contagem não depende do
  valor).

## O que ficou de fora

- O duplo clique na conta da aplicação não conciliou para o Tiago no protótipo (o caso ganhou um atalho). Na
  produção é o caminho de sempre da 299; não foi investigado no protótipo.
- Uma corrente com mais de uma aplicação fica sem o botão (não acontece hoje).
