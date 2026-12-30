# 370 — A Conciliação em duas telas, e a corrente com a aplicação automática numa conta só

**Data:** 2026-12-29
**Status:** aceita e implementada em 29/12/2026. Conferida no Sandbox.
**Quem decidiu:** Gustavo, em 29/12/2026, com o acordo do Tiago sobre o protótipo.
**Relaciona-se com:** [091](091-a-conciliacao-comeca-pela-lista-de-contas.md), [290](290-pagamento-a-maior-busca-e-saldos-na-conciliacao.md), [358](358-conferencia-da-conta-sem-extrato.md), [367](367-aplicacao-automatica-fora-da-baixa.md), [368](368-movimentacao-sistema-e-banco-separados.md) e [369](369-contas-por-empresa-e-conciliacao-em-uma-tela.md).

## O problema

- A lista de contas não dizia por onde começar: qual tem pendência, qual diverge e qual está sem saldo do banco.
- O banco leva o dinheiro da corrente para a ContaMax ou o Rende Fácil sozinho. Só o extrato OFX trazia esse movimento. Sem ele, a corrente fica negativa e a aplicação inflada, e nenhuma das duas bate com o banco.

## Decisão

1. **Duas telas, com a troca no topo:** Contas e Movimentação. A Movimentação volta para a última conta aberta. *(Desde 30/12/2026 são três, com o OFX como principal: decisão [375](375-ofx-e-a-tela-principal-de-conciliar.md).)*
2. **Contas** agrupa por empresa. As contas de pagamentos e de recebimentos do grupo vêm primeiro; depois, a ordem é divergência, pendência, sem saldo e em dia. Conta inativa só aparece no filtro dela.
3. **O saldo do banco é o mais recente** entre o do extrato e o informado. Sem nenhum, a tela diz "sem saldo", nunca R$ 0,00.
4. **Os valores abrem ocultos** nas duas telas, e o olho mostra. A escolha vale para a aba do navegador.
5. **A corrente e a aplicação automática dela são uma conta só** (Santander e ContaMax, BB e Rende Fácil). O vínculo é o do cadastro (`conta_corrente_id`), sem nome fixo no código. A Movimentação soma as duas, e o endereço da aplicação leva para a corrente.
6. **O movimento entre as duas não muda o saldo e não se concilia.** Fica recolhido, e um botão mostra.
7. **Informar saldo pede os dois saldos**, e o sistema compara a soma:

| Soma do banco menos a do sistema | O que entra sozinho, já conciliado |
|---|---|
| Zero | A transferência automática que falta para cada uma ficar igual ao banco |
| Sobra de até 2% da aplicação | A transferência e o rendimento do mês |
| O resto | Nada. O saldo fica registrado e a conta não fecha |

8. **O segundo rendimento do mês entra como "Complemento do rendimento"**, porque o título de rendimento é um por conta e por mês.
9. **O pop-up mostra o que vai ser lançado antes de gravar.**
10. **Fechar e reabrir valem para as duas.** Se entrar lançamento depois do saldo informado e a divisão deixar de bater, a tela pede para informar de novo.

## Consequências

- O rendimento exige que o CNPJ da aplicação tenha empresa gerencial. Sem ela, nada é gravado e a tela diz o motivo.
- Conta com duas aplicações automáticas não vira par: cada conta segue sozinha.
- A Carteira Flash aparece como conta-ponte, com "Ver repasses" abrindo a carteira no Contas a Pagar.
- O hub antigo (`hub.tsx`, `hub-tabela.tsx` e `hub-resumo.tsx`) ficou no repositório, sem uso. A leitura `hub-dados.ts` continua em uso.

## Onde está

- `entrada.tsx`, `entrada-dados.ts`, `entrada-regras.ts`, `cabecalho.tsx` e `movimentacao-topo.tsx` da Conciliação.
- `conferencia-da-conta.tsx`, `rodape-sistema-banco.tsx` e `actions-conferencia.ts`.
- `movimentacao_da_conta`, `conferencia_da_conta`, `previa_dos_saldos_do_par`, `informar_saldos_do_par`, `fechar_conciliacao_pelo_saldo`, `reabrir_mes_da_conciliacao` e `conciliacao_entrada_das_contas` (migration `20261229130001`).
