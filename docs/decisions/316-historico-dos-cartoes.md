# 316 — O histórico dos cartões de crédito

**Data:** 2026-12-15
**Status:** aceita e implementada em 15/12/2026; a data da compra editável entrou no mesmo dia. A
planilha real foi carregada em 15/12/2026, e os totais bateram.
**Quem decidiu:** Gustavo, pelo protótipo "Histórico do cartão"
(https://claude.ai/artifact/8i7yPLGnM1c379oqMjFCPE, versão 6), aprovado em 15/12/2026. O OK do Tiago, dono do módulo, foi confirmado pelo Gustavo em
15/12/2026.
**Relaciona-se com:** [093](093-o-item-entra-na-fatura-na-confirmacao-do-pagamento.md) (a aba Cartão),
[165](165-filtro-por-coluna-nas-listas.md) (o filtro por coluna),
[211](211-importacao-do-historico-da-planilha-financeira.md) (o histórico da planilha financeira, de
onde vem o modelo da carga).
**Migrations:** `20261215970001_historico_dos_cartoes.sql` e
`20261215970002_historico_dos_cartoes_data_da_compra.sql`.

## O que é

Os lançamentos das faturas de cartão, item a item, que até aqui só existiam numa planilha: 9.989
lançamentos, R$ 9.433.171,28, nas faturas que vencem de janeiro de 2023 a dezembro de 2026.

- **Contas a Pagar › Cartão › Histórico:** uma fatura por vez, ou todos os lançamentos numa lista
  com busca e filtro por coluna.
- **Financeiro › Cadastros › Histórico dos cartões:** a carga da planilha.

## As regras

1. **Fora da DRE, do fluxo de caixa e da conciliação.** O pagamento dessas faturas já está em
   `historico_movimentos`, dividido por plano de contas. Somar os itens contaria a despesa duas
   vezes. Nenhuma view de DRE ou de fluxo lê estas tabelas.
2. **Começa na fatura que vence em janeiro de 2023.** O que venceu antes fica de fora da carga, e
   a tela diz quantos foram. O banco recusa (CHECK).
3. **No histórico, a fatura se identifica pelo mês do vencimento**, como o financeiro fala dela. A
   fatura do sistema continua pela competência do fechamento.
4. **Tipo e Subtipo são os do plano de contas.** A "Classificação" da planilha é texto livre, vira
   "Observação" e não define a conta.
5. **Falta de classificação não barra nada.** O lançamento entra como "Verificar" e conta nos
   totais. O tipo que saiu de regra automática aparece como "sugerido" até alguém confirmar.
6. **Classifica-se na tela**, um lançamento ou vários de uma vez. Valor, fatura e textos não mudam.
   A **data da compra** se corrige num lançamento por vez (protótipo
   https://claude.ai/artifact/UitdZdbHJRJr2vQWRFnpQM, aprovado pelo Gustavo em 15/12/2026, com o
   Tiago ciente; até ali a data também não mudava). Vai até o fim do mês em que a fatura vence, e
   corrigir só a data não confirma a sugestão de tipo.
7. **A tela prevalece sobre a planilha.** Numa carga nova, a conta e a data mudadas na tela ficam, e
   a conferência mostra onde as duas divergem. Planilha em branco não é divergência.
8. **O `ID_LANCAMENTO` reconhece o lançamento** de uma carga para outra. Não pode ser reaproveitado:
   a classificação iria para o lançamento errado. A conferência avisa quando o estabelecimento ou o
   valor de um lançamento classificado na tela mudou.
9. **A carga nova substitui a anterior**, só depois de conferir linhas e total com a planilha.
   Desfazer esvazia o histórico, mas guarda as classificações da tela para a próxima carga.
10. **Erro impede a carga inteira; aviso não.** Erro: coluna que falta, valor que não é número, ID
    repetido, fatura vazia. Aviso: data inválida (entra sem data), tipo ou subtipo fora do plano
    (entra a verificar).
11. **Só admin e financeiro** veem, carregam e classificam. Carga e classificação vão para a
    auditoria, com o valor de antes.

## De onde saiu a classificação

As siglas do centro de custo da planilha (DC, CF, DA, IMOB) são as mesmas do de-para aprovado na
decisão 211. Conferido contra os pagamentos de cartão do histórico, por ano:

| | Planilha | Histórico financeiro |
|---|---|---|
| 2023 | R$ 1.489 mil | R$ 1.491 mil |
| 2024 | R$ 1.463 mil | R$ 1.465 mil |
| 2025 | R$ 2.251 mil | R$ 2.376 mil |
| 2026, até novembro | R$ 3.978 mil | R$ 3.932 mil |

- **"Empréstimo Hitlab" e os jobs "HIT IMOB" vão em Imobilizado**, porque assim o tipo bate com o
  histórico (em 2024, R$ 349,6 mil nos dois).
- **O IOF fica na conta da compra**, como no histórico.
- A diferença de 2025 não foi explicada.

## Como foi feito

- A planilha é lida no navegador (`lib/historico-cartoes`), conferida de novo no servidor e gravada
  em partes de 1.000. O banco confere linhas e total antes de trocar a carga ativa.
- Os lançamentos chegam de uma vez por `/api/financeiro/cartao/historico`, só quando alguém abre o
  Histórico: ~10 mil linhas, 2 MB, ~210 KB comprimidos, até 270 ms no banco. A página de Contas a
  Pagar não ficou mais pesada. A tabela desenha 100 por vez.
- `historico_cartoes_lista` devolve arrays, e a ordem das colunas é contrato com `LinhaDaLista`:
  coluna nova, só no fim.
- As classificações e as datas corrigidas moram em tabelas próprias, fora da carga. São duas
  porque a linha em `historico_cartoes_classificacoes` quer dizer "a conta foi definida na tela".

## Conferido em 15/12/2026

No Sandbox, com planilha fictícia de 7.478 lançamentos: carga, segunda carga por cima de 1.045
classificações, desfazer e carregar de novo (as classificações voltaram), planilha com erros,
classificação de um, de 7 e de 1.036 de uma vez, saídas dos pop-ups e o GP barrado na tela e na rota.
A planilha real foi só lida, sem gravar: 9.989 lançamentos, total exato, nenhum erro e 14 avisos de
data.

## Dados pessoais

A planilha tem nomes de titulares e de pessoas no texto do centro de custo. Ela não entra no
repositório nem em migration: só pela tela de carga.

## O que fica para depois

- Ligar cada fatura ao pagamento dela no Extrato do histórico.
- Regional e job a partir do texto do centro de custo.
