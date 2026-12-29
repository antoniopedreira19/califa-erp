# 358 — Conferência da conta sem extrato: saldo informado e fechamento pela Movimentação

**Data:** 2026-12-23
**Status:** aceita e implementada em 23/12/2026. Conferida no Sandbox (Conta Teste): saldo que não bate, saldo que bate, fechar, a trava e reabrir.
**Quem decidiu:** Gustavo, em 23/12/2026, com o OK do Tiago à proposta "Conciliação só com a Movimentação" (itens C5 e B7). As duas regras abaixo (diferença e trava) foram escolhidas pelo Gustavo no mesmo dia.

## O problema

Sem a Conciliação automática, a conta corrente não tinha como dizer "o saldo bateu" nem fechar o período: o saldo informado (decisão 336) era só da conta de aplicação sem extrato, e o fechamento (decisão 205) exigia as linhas do extrato importado. A faixa do topo da Movimentação mostrava o saldo do último extrato, que deixa de valer quando o financeiro concilia na mão.

## Decisão

1. **Na Movimentação da conta corrente** (não aplicação, não cartão), a faixa do topo passa a ser a **conferência**: o saldo do banco informado num dia, o saldo do sistema no mesmo dia, a diferença ("Bate" ou o valor em vermelho), quanto falta conciliar até o dia, e os botões **"Informar saldo do banco"** e **"Fechar até dd/mm"**. As abas Extrato, Títulos e Conciliação automática continuam com a faixa do extrato.
2. **Informar o saldo:** data (padrão: ontem), o saldo do aplicativo do banco e o comprovante (obrigatório, PDF ou imagem). O diálogo mostra a prévia (sistema, banco, diferença e o que falta conciliar).
3. **Sem ajuste automático na conta corrente** (regra do Gustavo): qualquer diferença, mesmo de centavos, fica registrada e só impede o fechamento. O financeiro lança o que falta e informa de novo. Na conta de aplicação, o ajuste de até 2% da 336 continua.
4. **O saldo se informa a qualquer momento** (regra do Gustavo), mesmo com lançamentos a conciliar e mesmo com extrato importado. Só o fechamento exige tudo conciliado.
5. **Fechar:** até o dia mais recente, depois do fechamento ativo, em que o saldo informado bate ao centavo com o sistema e nada está a conciliar até ele (a mesma conta do "A conciliar" da Movimentação). Um saldo mais novo que ainda não bate não esconde um dia anterior que já fecha. As linhas do extrato importado que sobraram pendentes não impedem: sem extrato, a prova é o saldo batendo. O registro é o mesmo de sempre (`conciliacao_fechamentos`): a trava dos lançamentos e o "Reabrir" da faixa do fechamento valem igual.

## Como fica no banco

- Migration `20261223990001_conferencia_da_conta_sem_extrato.sql`: `informar_saldo_da_conta` (grava em `saldos_informados`, sem ajuste), `conferencia_da_conta` (leitura da faixa), `fechar_conciliacao_pelo_saldo` e a auxiliar `_a_conciliar_ate`. Nada das funções existentes muda.
- Migration `20261223990002_conferencia_dia_que_fecha.sql`: a leitura devolve também o dia que fecha (`fechavel`).
- Execução só para `authenticated`, com o papel conferido por `_exige_financeiro_conciliacao` (admin e financeiro); nada para `anon`. Auditoria em `audit_events` (`conta.saldo_informado`, `conciliacao.fechada` com `pelo: saldo_informado`).

## Como fica no código

- `app/(app)/financeiro/conciliacao/conferencia-da-conta.tsx` (novo): a faixa e o diálogo.
- `conferencia-dados.ts` (novo, com teste): a leitura e o motivo de não fechar.
- `actions-conferencia.ts` (novo): `informarSaldoDaConta` e `fecharPeloSaldo`. A prévia e o link do comprovante usam as ações da 336 (`previaDoSaldoInformado`, `urlDoComprovanteDoSaldo`).
- `page.tsx`: na aba Movimentação da conta corrente, a faixa da conferência no lugar da faixa do extrato.

## Na produção, hoje

Nenhum saldo informado em conta corrente. A California Santander tem 8 lançamentos a conciliar; as outras contas correntes, nenhum.

⚠️ **A conferência foi para o pé da tela (2026-12-29).** A faixa do topo virou o pé fixo da decisão 368, com os selos Sistema e Banco. As regras do saldo informado e do fechamento não mudaram.
