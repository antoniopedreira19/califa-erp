# 336 — Saldo informado pelo banco, na conta de aplicação sem extrato

**Data:** 2026-12-20
**Status:** aceita e implementada em 20/12/2026.
**Quem decidiu:** Tiago, pelo protótipo "Saldo informado pelo banco"
(https://claude.ai/artifact/NobAH3JBV7VgY1QWUqMkpH), aprovado com "Aprovo, implemente".
**Relaciona-se com:** [299](299-movimentacao-da-conta.md) (a conciliação na mão),
[310](310-saldo-da-conta-inteira-na-conciliacao.md) (o saldo da conta inteira e o rendimento da aplicação fora dele),
[249](249-conta-corrente-com-aplicacao-automatica.md) (o par corrente + aplicação).
**Migration:** `20261220970001_saldo_informado_pelo_banco.sql` (uma tabela e quatro funções novas; aditiva).

> ⚠️ **Revista pela [340](340-rendimento-pela-conciliacao-da-corrente.md) (21/12/2026):** o diálogo também
> abre pelo "Saldo no fim do dia" da corrente; empresa, regional, centro e subtipo vêm preenchidos (10 · 001,
> também na diferença negativa) e podem ser trocados; o saldo só é informado com a conta em dia (sai o
> "Conciliar também" da regra 5); o aviso de 2% só aparece ao clicar em Confirmar.

## O problema

O financeiro não consegue o OFX da Santander ContaMax, da BB Rende Fácil nem da XP, nem pelo aplicativo do
banco. Essas contas só se conciliavam na mão (299), um lançamento por vez, e nada conferia o saldo delas com
o banco: a faixa da Conciliação dizia "Nenhum extrato importado". O rendimento ficava de fora até alguém
lançar à mão, e uma transferência esquecida passava sem ninguém ver. Em 14/12, a XP GoCrazy estava
R$ 1.674.719,02 acima do banco: duas transferências de novembro nunca lançadas (−1.701.378,69) e o
rendimento (+26.659,67).

## As regras

1. **Na conta de aplicação sem extrato** (tipo Investimento, ativa, sem OFX importado), a faixa da conta
   mostra o último **saldo informado pelo banco**, o saldo do sistema no mesmo dia e a diferença, com o
   botão **"Informar saldo do banco"**. A conta com extrato continua com a faixa de sempre.
2. O financeiro informa a **data**, o **saldo que o aplicativo do banco mostra** no fim do dia e o
   **comprovante** (print ou PDF), que é **obrigatório**: na conta sem extrato, é a prova do saldo.
3. **A diferença vira um ajuste já conciliado na mão:**
   - **positiva** = **Rendimento de aplicação** (Receita Financeira · Rendimento de aplicação): o título de
     rendimento de sempre, baixado na própria conta e na data do saldo. Vale a regra dele: **um por conta e
     mês** (com rendimento no mês, o diálogo avisa e não grava);
   - **negativa** (IR, IOF, rendimento negativo) = lançamento de saída com o **centro de custo escolhido**,
     sem sugestão pronta.
   - A empresa e a regional vêm da conta contábil, **como a planilha**: California = Agência California, TD;
     GoCrazy = Agência California, SS (`empresas_contabeis.empresa_gerencial_id` e `regional_padrao_id`).
     Dá para trocar.
4. **Limite de 2% do saldo informado.** Acima disso o ajuste é **recusado**: diferença desse tamanho é
   transferência ou resgate que falta, não rendimento. O diálogo lista as linhas da **planilha do financeiro**
   desta conta (carga ativa) que ainda não têm lançamento no sistema, para o financeiro lançar pelo
   Novo lançamento e informar de novo.
5. **Ao confirmar**, a opção (ligada) de **conciliar na mão tudo o que a conta ainda tem "A conciliar"** até
   a data: o saldo batendo confirma que aquilo passou no banco.
6. Data entre o início da conta no sistema e hoje (Brasília), fora de período de conciliação fechado. Só
   admin e financeiro. Tudo auditado (`conta.saldo_informado` e `lancamento.conciliado_na_mao`).

## O que ficou de fora

- No protótipo, o caso de transferência faltando tinha o botão "Lançar transferência" no próprio diálogo. Na
  produção, a ponta da conta corrente dessas transferências costuma estar conciliada só com a linha da
  planilha; lançar a transferência certa pede trocar essa ligação. O diálogo lista o que falta e aponta o
  Novo lançamento.
- O saldo informado da ContaMax e da Rende Fácil não entra na faixa da conta corrente da 310 (o rendimento
  continua fora dela até ser lançado, agora pelo ajuste).
- Apagar ou corrigir um saldo informado: o ajuste se desfaz pelos caminhos de sempre (cancelar a baixa do
  rendimento; o duplo clique desfaz a conciliação na mão).

## Como ficou no banco e na tela

- `saldos_informados`: o saldo, o sistema antes, a diferença, o ajuste (lançamento e título), quantos
  lançamentos foram conciliados junto e o comprovante (bucket `contas-avulsas`, em
  `<tenant>/saldos-informados/<conta>/`). Leitura por RLS para admin e financeiro; escrita só pela função.
- `_saldo_da_conta_no_dia(conta, data)`: o mesmo saldo da `fc_saldos_por_conta`, de uma conta (interna).
- `previa_do_saldo_informado(conta, data, valor)`: o sistema, a diferença, o limite, a situação (bate,
  rendimento, negativo, grande), o rendimento que já existe no mês, o que está "A conciliar" e as linhas da
  planilha sem lançamento.
- `informar_saldo_do_banco(...)`: confere tudo de novo, grava o ajuste (por `criar_titulo_receber_avulso` +
  `baixar_conta_avulsa`, ou o lançamento `manual` de saída), as conciliações na mão e o saldo informado.
- `saldo_informado_da_conta(conta)`: a faixa.
- Telas: `faixa-saldo-informado.tsx` (a faixa e o diálogo), `actions-saldo-informado.ts`,
  `saldos-dados.ts` (`carregarSaldoInformado`), `saldos-da-conta.tsx` e `page.tsx` (só na conta de
  aplicação sem extrato, uma leitura a mais).
- Conferido no Sandbox em 20/12/2026, na conta "XP Teste" (criada pela tela): acima do limite recusado;
  rendimento de R$ 6.000,00 (AV-00033) com a transferência de R$ 100.000,00 conciliada junto; ajuste de
  saída de R$ 100,00 com o centro escolhido. Nos três, a faixa passou a "Bate".
