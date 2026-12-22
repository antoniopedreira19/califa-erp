# 308 — A PP de verba também aceita o pagamento diferente, e a prestação de contas é sobre o que foi pago

**Data:** 2026-12-14
**Status:** aceita em 14/12/2026 (banco aplicado no mesmo dia); telas no main em 22/12/2026,
revistas sobre o que entrou no main nesse meio-tempo (ver "A revisão de 22/12").
**Quem decidiu:** Tiago. Pedido em 14/12: "a função de pagar menos, eu não vejo motivo
para não servir para PP de verba. Deveria seguir assim como serve para as outras."
Protótipo "PP de verba paga diferente" (https://claude.ai/artifact/2JokLVdTKgADktc1CYEsnQ,
v1), aprovado no mesmo dia: "Aprovado, implemente". O nome "Verba paga a menos" foi a
opção recomendada no seletor do protótipo (a outra era "Desconto do fornecedor").
**Relaciona-se com:** [307](307-diferenca-na-baixa-desconto-e-arredondamento.md) (a
diferença mora na baixa), [081](081-a-producao-presta-contas-da-verba-e-o-financeiro-aprova.md)
e [189](189-prestacao-de-contas-da-verba-documento-a-documento.md) (a prestação de contas
da verba), [125](125-baixa-parcial-e-impostos-retidos.md) (a baixa parcial).

## O problema

A 307 deu à PP comum e ao avulso o desconto, o arredondamento até R$ 2,00 e o motivo
da baixa parcial. Na PP de verba, o banco continuava recusando tudo
(`baixar_parcela_pp`: "PP de verba só aceita a baixa do valor inteiro, sem retenção."),
e a Conciliação já oferecia "✓ Arredondamento", desconto e parcial nas linhas de verba,
que falhavam na hora de conciliar. O caso real: verbas do AMB-1084 que a planilha do
financeiro mostra pagas com valor diferente da PP.

## Por que a trava existia

A prestação de contas usava o **valor da PP** como a verba: no teto dos documentos e no
saldo a devolver (`enviar_prestacao_verba`, `enviar_prestacao_verba_salva`,
`aprovar_prestacao_verba`, `corrigir_documento_prestacao_verba`). Só tirar a trava
quebraria a conta. Exemplo: verba de R$ 2.000,00 paga com R$ 1.460,00 e R$ 1.320,00
de gasto:

| | Só sem a trava | Com a 308 |
|---|---|---|
| Saldo a devolver (estorno) | R$ 680,00 (R$ 2.000,00 − R$ 1.320,00) | R$ 140,00 (R$ 1.460,00 − R$ 1.320,00) |
| Realizado do item (PP − ajuste − devolvido) | R$ 780,00 (o pago a menos sai duas vezes) | R$ 1.320,00, o que foi gasto |

## A decisão

- **A verba da prestação é o que foi pago:** o valor da PP menos o ajuste das baixas
  (o pago a menos e o arredondamento, com o sinal). Sem baixa diferente, é o valor da
  PP, como sempre foi. No banco, `_verba_paga(pp)`; na tela, `verbaPaga()` em
  `lib/financeiro/diferenca-na-baixa.ts`.
- **Na baixa** (Títulos a Pagar e "Completar" pela linha do banco), a verba ganha:
  - **"Verba paga a menos"**: no lugar do "Desconto do fornecedor", porque quem recebe
    é o titular, não um fornecedor que deu desconto. É a mesma diferença da 307
    (`diferenca_tipo = 'desconto'`). A verba fica quitada com o pago, o motivo é
    obrigatório e a PP não muda de valor.
  - **Baixa parcial com motivo**: o resto fica a pagar, e a prestação de contas só vai
    ao financeiro quando a verba estiver toda paga (a regra de antes: o envio pede a
    verba paga).
  - **Arredondamento até R$ 2,00** pela linha do banco, num clique.
  - **Retenção continua proibida:** "PP de verba não leva retenção: a verba vai
    inteira para quem a recebe."
- **Na prestação de contas** (gaveta "Prestar contas" da produção, tela da PP e
  "Aprovar prestação" do financeiro), a verba aparece como a paga ("Verba paga
  R$ 1.460,00", "paga · PP de R$ 2.000,00"), o teto dos documentos e o saldo a devolver
  saem dela.
- **Na PP e no job:** embaixo do valor, "paga R$ 1.460,00" (e não "− R$ 540,00
  desconto"); no bloco "Pago" e no painel do item, "(−) Verba paga a menos".
- **Depois de a prestação ir ao financeiro, a diferença não muda:**
  `_registrar_diferenca_na_baixa` recusa ("A prestação de contas desta verba já foi
  enviada ao financeiro: a diferença do pagamento não muda mais.").
- A PP da auditoria da Mídia System (decisão 216), que não é verba de produção, continua
  prestando contas pelo valor da PP.

## Banco

`20261214500001_verba_paga_diferente.sql`: só funções, nenhuma tabela, coluna ou dado.
`_verba_paga` (interna, sem `EXECUTE` para `authenticated`), `baixar_parcela_pp` (a
trava fica só para a retenção), as quatro funções da prestação e
`_registrar_diferenca_na_baixa`. Os corpos foram copiados das migrations em que cada
função foi definida pela última vez, conferidos pelo md5 contra o banco antes e depois.
Na aplicação, nenhuma das 424 PPs de verba tinha ajuste: nada muda nas prestações que
já existem.

## Conferido (Sandbox, 14/12/2026)

Pelas telas, com o admin do Sandbox, na PP-00960 (verba de produção de R$ 500,00 do
TES-1041/26, que estava em avaliação):

- **Aprovação e baixa:** aprovada pela tela; na baixa, "Verba paga a menos" com
  R$ 400,00. Sem motivo, "Escreva por que a verba foi paga a menos."; com motivo, a PP
  ficou paga, com a baixa de R$ 400,00 e R$ 100,00 de ajuste (`desconto`).
- **Produção:** na aba de PPs, embaixo do valor, "paga R$ 400,00"; o Resultado Op.
  (Realizado) do job foi a −R$ 400,00. A gaveta "Prestar contas" mostrou "R$ 400,00 ·
  paga · PP de R$ 500,00", "Verba paga R$ 400,00" e o "Não houve gasto" com estorno de
  R$ 400,00. Enviada sem gasto: o banco gravou `valor_devolvido` R$ 400,00.
- **Financeiro:** a lista "Prestação de Contas" com saldo R$ 400,00; na tela da PP, o
  bloco "Pago" com "(−) Verba paga a menos − R$ 100,00" e o motivo; na prestação,
  "Verba paga R$ 400,00", "Valor da PP R$ 500,00", "Saldo → estorno R$ 400,00"; na faixa,
  "gasto R$ 0,00 de R$ 400,00". "Aprovar prestação": "Verba de R$ 400,00", estorno
  −R$ 400,00. Aprovada: estorno de verba de R$ 400,00 em Títulos a Pagar, e o Realizado do
  item em R$ 0,00 (o gasto).
- Testes: `lib/financeiro/diferenca-na-baixa.test.ts` (8), `lib/conciliacao` (motor,
  dia a dia, custo fixo: 37), todos passando.

**Não exercitado no navegador:** a recusa da diferença depois da prestação enviada. A gaveta e
a tela da PP leem o pago depois de abrir: por um instante mostram o valor da PP e
trocam para a verba paga (o saldo gravado é sempre o do banco).

## A revisão de 22/12 (o que entrou no main entre a implementação e o push)

O banco foi aplicado em 14/12 e o código das telas só foi para o main em 22/12. Conferido
nesse intervalo:

- **O número da migration mudou** de `20261214900001` para `20261214500001`: o primeiro
  ficou com o arredondamento no recebimento (307, entrega 2), aplicado **depois** desta e
  que redefine `_registrar_diferenca_na_baixa`. Com número anterior, o replay termina com a
  versão mais nova, que preserva a trava desta decisão. As outras seis funções seguiam
  idênticas no banco (md5).
- **O motivo na própria linha da Conciliação (307, entrega 3):** a verba entra nesse
  caminho. O campo pergunta "Por que foi paga a menos?", o aviso do botão e a confirmação
  falam em verba, e a dica da retenção na fonte não aparece (verba não leva retenção).
- **Os juros no Realizado (revisão da 307 com a 309):** somam no Realizado também na
  verba, mas **não** na verba da prestação: juros são custo do atraso, não dinheiro do
  titular.
- **A folha (311) e a compra no cartão (285)** passaram pelos mesmos componentes da baixa;
  os textos e as travas delas ficaram como estavam.
- **O pop-up da baixa registrada** chama o desconto da verba de "Verba paga a menos".
- **Corrigido junto, achado no teste:** a baixa parcial escrita na linha (307, entrega 3)
  era recusada para **qualquer** PP, avulso ou recorrência ("O banco não pagou menos que o
  título."): a tela mandava a `diferencaEConciliar` a parte já paga no lugar do que falta.
  Vai agora o que falta do título.

Conferido no Sandbox em 22/12 (Conta Teste 253, extrato `teste-verba-308.ofx` importado e
retirado no fim; verba PP-00971 de R$ 5.000,00, criada para o teste, no TES-1001/26):

| Linha do banco | Escolha | Resultado |
|---|---|---|
| R$ 4.000,00 | Verba paga a menos | sem motivo, "Escreva o motivo para conciliar."; com motivo, PP paga, R$ 1.000,00 de ajuste, Realizado − R$ 1.000,00 |
| R$ 3.000,00 | Baixa parcial, combinado | PP segue em aberto, motivo gravado, Realizado igual |
| R$ 4.999,69 | Arredondamento (já escolhido) | PP paga, R$ 0,31 de ajuste; gaveta "R$ 4.999,69 · paga · PP de R$ 5.000,00" |

"Desfazer" e a retirada do extrato voltaram a PP a em aberto e o Realizado ao valor
cheio. A PP comum continua com "Desconto do fornecedor" e a retenção.

## Fora desta decisão

- **A verba paga a MAIS acima de R$ 2,00** (o caso de PP de R$ 1.390,00 paga com
  R$ 1.460,00): continua indo para juros e multa ou para o pago a mais da 290 (a
  recuperar do titular). Pergunta em aberto para o Tiago.
- A baixa pelo histórico (261) segue sem ajuste, como na 307.
- Desfazer ou estornar a baixa de uma verba cuja prestação já foi aprovada continua
  como antes (o saldo da prestação não é recalculado).
