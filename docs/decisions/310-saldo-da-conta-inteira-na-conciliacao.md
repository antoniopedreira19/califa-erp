# 310 — O saldo da conta inteira na Conciliação, e a barra de dias no dia mais recente

**Data:** 2026-12-14
**Status:** aceita e implementada em 14/12/2026.
**Quem decidiu:** Tiago, em 14/12/2026, pelo protótipo "Conciliação automática"
(https://claude.ai/artifact/TfvwbA57nESwSg4AzZfVRM), aprovado pelos comentários. A
escolha do saldo foi a opção 1, o total com a divisão embaixo ("Opção 1: total"), depois
de ele notar que "a conta max é a mesma conta" e que o saldo ficava zerado.
**Revê:** a [262](262-conciliacao-acertar-e-conciliar.md) (o dia fechado saía da barra
de dias) e a faixa da [290](290-pagamento-a-maior-busca-e-saldos-na-conciliacao.md)
("Saldo conciliado").
**Relaciona-se com:** [249](249-conta-corrente-com-aplicacao-automatica.md) (o par
corrente + aplicação), [254](254-conciliacao-dia-a-dia.md) (os saldos dos dias).
**Migration:** `20261214960001_saldo_da_conta_com_a_aplicacao.sql` (só funções novas de
leitura; as antigas ficam como estão).


> ⚠️ **Revista pela [340](340-rendimento-pela-conciliacao-da-corrente.md) (21/12/2026):** embaixo do "Saldo no
> fim do dia", o último saldo informado da aplicação e o botão "Informar saldo" (o diálogo da 336).
> `saldos_dos_dias_da_conta` passou a trazer a conta da aplicação e o saldo informado.

## O problema

- No Santander e no BB, o banco varre a corrente para a aplicação automática no fim de
  cada dia ("APLICACAO CONTAMAX", "RESGATE CONTAMAX AUTOMATICO", "BB RENDE FACIL"). A
  corrente fecha o dia em R$ 0,00, e a faixa mostrava "Saldo no banco R$ 0,00" e
  "Saldo conciliado R$ 0,00". O dinheiro estava na aplicação, que não aparecia.
- A tela abria no dia mais antigo em aberto, e a pessoa rolava a barra até o dia de hoje.
- O saldo do dia só aparecia num aviso, quando não batia, e o dia de mês fechado saía da
  barra: não havia como ver o saldo de um dia passado.

## A regra

1. **A faixa do topo é da conta inteira:** "Saldo atual no banco · Saldo atual no
   sistema · Diferença", no último dia completo dos extratos.
   - **Sistema** = o conciliado mais as baixas ainda sem linha no banco (não só o
     conciliado).
   - **Conta com aplicação automática** (o par da 249): os dois lados somam a aplicação,
     com a divisão embaixo do valor ("Corrente R$ 0,00 + aplicação R$ 1.361.200,02").
   - A **diferença** é banco − sistema. O "i" diz de onde ela vem: pendentes, ignoradas,
     baixas sem linha, varreduras da aplicação que o sistema não tem e o resto.
2. **A aplicação "pelo banco"** sai do próprio extrato da corrente, porque a aplicação
   não tem extrato (o financeiro não consegue o OFX dela).
   - Conta: o saldo dela no sistema, com as transferências entre a corrente e ela
     trocadas pelas linhas do extrato da corrente que as regras de transferência para
     ela reconhecem (`extrato_regras.conta_destino_id`, o mesmo "começa com" do motor,
     sem acento).
   - O que não é varredura (rendimento lançado, transferência com outra conta) vale igual
     dos dois lados.
3. **O saldo no fim do dia** fica num bloco próprio, à direita do quadro do dia, sempre
   visível. Mostra banco e sistema da conta inteira em destaque, a divisão corrente e
   aplicação embaixo, e o selo "Bate" ou "Diferença R$ X". Em "Todos os dias", vale o
   último dia em aberto.
4. **A barra de dias abre no dia mais recente**: o último com linha no extrato, inclusive
   o dia em andamento. O servidor já traz esse dia sem pedido, e a barra rola sozinha até
   o dia escolhido.
5. **O dia de mês fechado continua na barra**, em cinza e com cadeado, à esquerda. Aberto,
   ele mostra as linhas, os totais e o saldo no fim do dia, só para consulta, com o aviso
   "Outubro está fechado…". Para mudar algo, reabre-se o mês (a trava do banco continua).
   "Todos os dias" continua sendo só os dias em aberto.

## O que fica de fora

- O **rendimento da aplicação** não vem no extrato da corrente. Até ser lançado, o total
  fica abaixo do saldo do aplicativo do banco, e a diferença não acusa isso, porque não há
  outra fonte (pendência da 249). Em 14/12, nenhum rendimento estava lançado desde 03/11.
- A lista das contas (a coluna "Saldo no banco" e o "Saldo por tipo de conta") não mudou.
- O fechamento do mês e os avisos de saldo do dia continuam olhando a corrente sozinha.

## Como ficou no banco e na tela

- `saldos_dos_dias_da_conta(conta)` substitui a `saldos_dos_dias_em_aberto` na tela. Ela
  traz todo dia do extrato (do início da conta ao último dia com linha), com a aplicação
  do par em `aplicacao`. Os campos da corrente saem iguais aos da antiga (conferido nos 25
  dias em aberto da Santander). Ela leva 31 ms na Santander, contra 21 ms da antiga.
- `saldo_da_aplicacao_do_par(conta, ate)`: a aplicação num dia, para a faixa. Sem dia,
  vale o mesmo dia da `saldos_banco_e_conciliado`, e as duas são pedidas juntas.
- `_aplicacao_do_par_nos_dias(conta, dias[])`: interna, em plpgsql. Como função `sql`, o
  plano genérico levava ~78 ms.
- Conferido em 14/12 nas quatro contas com par (Santander California, GoCrazy, Hitlab e
  BB): a aplicação pelo banco bate centavo a centavo com a do sistema em todos os dias.
- Telas: `saldos-da-conta.tsx` (a faixa), `dia-a-dia.tsx` (o bloco do saldo, o dia mais
  recente, os dias fechados), `banco-dados.ts` (o resumo desde o início da conta e o dia
  padrão), `saldos-dados.ts` e `fechamento-dados.ts` (as leituras novas).
