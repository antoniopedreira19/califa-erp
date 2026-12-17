# 324 — Transferência e mútuo no lançamento avulso a pagar

**Data:** 2026-12-17
**Status:** aceita e implementada em 17/12/2026.
**Quem decidiu:** Tiago, pelo protótipo "Transferência no lançamento avulso"
(https://claude.ai/artifact/1HuiBh5T49q1KxQBSUqbyo, v2), em 17/12/2026.
**Relaciona-se com:** [285](285-lancamento-avulso-formulario-documentos-e-retencao.md) (o pop-up do avulso),
[286](286-avulso-pela-linha-do-banco-e-retencao-no-lancamento.md) (o avulso pela linha do banco, que entra
na linha já escolhido), [230](230-mutuo-entre-empresas.md) (o mútuo e o "Lançar mútuo" da linha).
**Migrations:** nenhuma. A transferência usa a função `criar_transferencia` e o mútuo, as funções do mútuo,
as mesmas do Recebimento avulso e da tela Mútuos.

## O problema

A transferência entre contas só podia ser lançada pelo Recebimento avulso (Títulos a Receber e a linha de
ENTRADA da Conciliação) e pelo menu Novo lançamento. Pela conta de onde o dinheiro SAI, não: na linha de
saída, o "Lançar avulso" abria só o pagamento avulso. O mútuo pela linha de saída só aparecia quando o
sistema reconhecia a linha como mútuo (o par na conta da outra empresa ou a parte no histórico), e em
Títulos a Pagar não havia mútuo.

## O que vale

1. **O pop-up de criação do avulso a pagar tem três cartões:** "Pagamento avulso" (o formulário de sempre),
   "Transferência entre contas" e "Mútuo entre empresas". Vale em Títulos a Pagar, no "Pagamento avulso"
   do menu Novo lançamento e na linha de saída da Conciliação. No cartão de crédito não: lá só há compra.
   A edição de um avulso também não tem cartões.
2. **Transferência:** os campos da do Recebimento avulso (origem → destino, data, valor, descrição e o
   "Sai de / Entra em" com o saldo das duas contas). As contas são as ativas, sem as de cartão.
   - **Pela linha de saída:** a origem é a conta da linha e a data e o valor são os dela, travados; falta
     só o destino. "Criar" lança a transferência a transferir e a põe na linha, já escolhida, como o
     avulso da 286: lá, é só conciliar.
   - **Sem linha:** "Criar" lança a transferência a transferir; "Criar e dar baixa" já a registra feita,
     com as duas linhas no extrato.
3. **Mútuo:** o formulário de mútuo do sistema, sem mudança.
   - **Pela linha de saída:** no modo "linha" do formulário (origem, data e valor da linha). "Lançar e
     conciliar" lança o mútuo e já concilia a linha, como o "Lançar mútuo" de hoje.
   - **Sem linha:** "Criar" e "Criar e dar baixa", como no Recebimento avulso.
4. **A ida e a volta:** na transferência, contas de CNPJs diferentes mostram o aviso com "Lançar como
   mútuo", que leva as contas, o valor e a data ao cartão Mútuo. No mútuo, contas do mesmo CNPJ oferecem
   "Lançar como transferência". O banco continua recusando transferência entre CNPJs diferentes.

## Fica como está

- A linha de ENTRADA continua com o Recebimento avulso de hoje: o cartão Transferência não preenche a
  conta da linha, e o Valor aparece vazio embora guarde o valor da linha. Achado levado ao Tiago no
  protótipo, sem mudança nesta decisão.
- A transferência "a transferir" criada por Títulos a Pagar aparece em Títulos a Receber, onde as
  transferências já moram.
- Na linha, a transferência mostra Tipo e Subtipo "Escolher" (regra de 16/11, que libera o centro de custo
  em todo lançamento), sem bloquear a conciliação.

## Implementação

- `app/(app)/financeiro/contas-a-pagar/transferencia-e-mutuo-no-avulso.tsx`: os cartões, a transferência e
  o mútuo do pop-up.
- `conta-avulsa-drawer.tsx`: o tipo escolhido, os cartões no cabeçalho do pagamento e as props
  `onTransferenciaNaLinha` e `onMutuoNaLinha`; `LinhaDoBancoDoAvulso` ganhou `linhaId`, `contaId` e
  `contaNome`.
- `conciliacao/aba-banco.tsx`: a linha leva a conta ao pop-up; a transferência criada entra na linha
  (`paraALinha` com o lado `transferencia`); o mútuo lançado avisa e relê a página.
- `contas-a-receber/actions-recebimento-avulso.ts`: `contasDaTransferencia()`, as contas ativas sem as de
  cartão, só para administrador e financeiro (o mesmo portão da transferência).
