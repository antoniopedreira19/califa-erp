# 375 — O OFX é a tela principal de conciliar, e a Movimentação é o plano B

**Data:** 2026-12-30
**Status:** aceita e implementada em 30/12/2026. Conferida no Sandbox.
**Quem decidiu:** Gustavo, em 30/12/2026, depois de alinhar com o Tiago.
**Relaciona-se com:** [199](199-motor-de-correspondencia-e-secoes-do-banco.md) e 254 (o motor), [358](358-conferencia-da-conta-sem-extrato.md), [369](369-contas-por-empresa-e-conciliacao-em-uma-tela.md) (revista no item 5) e [370](370-entrada-por-contas-e-corrente-com-aplicacao.md) (revista no item 1).

## Decisão

1. **A Conciliação automática volta, com o nome "OFX".** Só o nome muda: importação, motor, dias e fechamento são os de sempre.
2. **Três telas no topo:** Contas, OFX e Movimentação, nesta ordem.
3. **O OFX é o caminho principal.** Em Contas, o clique na conta e o "Conciliar" abrem o OFX. O "Informar saldo" continua abrindo a Movimentação.
4. **A Movimentação é o plano B:** conciliar à mão, informar saldo e importar planilha, para quando não houver OFX.
5. No OFX o seletor traz também as aplicações automáticas, porque o extrato é de cada conta.
6. Extrato e Títulos (com a Remessa Santander) continuam ocultos, só pelo endereço.

## Consequências

- O endereço sem `aba` segue na Movimentação, pelos links que já existem. O OFX é `&aba=banco`.
- **As duas formas na mesma conta:** o "Informar saldo" lança a aplicação ou o resgate automático (decisão 370), e o OFX traz esses mesmos movimentos. O motor reaproveita o que já está lançado só com o mesmo dia e o mesmo valor. Se um deles for diferente, a regra do extrato cria outra transferência. A soma da corrente com a aplicação não muda, mas cada uma fica errada.
- No banco, uma mensagem de `conciliar_na_mao` ainda diz "Conciliação automática"; a action troca por "OFX" antes de mostrar.

## Onde está

- `cabecalho.tsx`, `entrada.tsx`, `movimentacao-topo.tsx`, `abas-da-conta.tsx`, `hub-periodo.ts` (`hrefOfx`) e `page.tsx` da Conciliação. Sem migration.
