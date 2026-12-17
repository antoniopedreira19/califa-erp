# 318 — A previsão de impostos da abertura nasce destrinchada por tributo

**Data:** 2026-12-15
**Status:** aceita e implementada em 15/12/2026, conferida no Sandbox. Revista em 16 e 17/12/2026
(nota sem mês, datas presas aos vencimentos, % sobre a nota, notas recolhidas): ver "Revisão de
16–17/12/2026".
**Quem decidiu:** Tiago, a pedido do financeiro (áudio de 14/12/2026), no protótipo
"Impostos por tributo na abertura" (artifact https://claude.ai/artifact/Gk2zQAihSUoek3fdAmudJT,
duas rodadas: escolheu o modo **C · cotas na mesma linha**).
**Revê:** [100](100-previsao-de-impostos-na-abertura.md) §2 e §5 (uma linha por parcela, data à mão).
**Relaciona-se com:** [096](096-so-a-aliquota-de-19-53.md) (a alíquota de 19,53%),
[206](206-excecao-no-fechamento-do-internacional.md) (exceção de alíquota), o Fluxo de caixa do
módulo fiscal (`lib/fiscal/fluxo-fiscal.ts`).
**Migration:** `20261215950001_impostos_por_tributo_na_abertura.sql` (aditiva).
**Número:** nasceu 314 e virou 318 antes do push (o main publicou outra 314 e as 315 a 317).
A `20261215950001` foi aplicada com "314" no cabeçalho e nos comentários das colunas e fica
como está; a `20261215950002_impostos_por_tributo_numero_318.sql` só reescreve os comentários.

## O problema

Depois de lançar a receita na abertura, o financeiro digitava à mão cinco linhas de imposto por
job (ISS, PIS/COFINS e IRPJ/CSLL em 3 cotas). Em 14/12/2026 todos os jobs abertos recentemente
tinham essas 5 linhas, sem o tributo gravado, com 3,60% onde a planilha usa 3,65% de PIS/COFINS
e com datas sem regra: o AMB-1108/26 fatura em agosto/2027 e tinha o ISS em 01/01/2027.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Composição | A dos 19,53% das abas de faturamento da Planilha Fin: ISS 5 · PIS 0,65 · COFINS 3 · CSLL (32% × 9%) 2,88 · IRPJ = IR (32% × 15%) 4,8 + Ad. IR (32% × 10%) 3,2. A parte de cada tributo é a fração dele nos 19,53 do imposto previsto |
| D2 | Uma nota por parcela | Cada parcela de recebimento é uma nota prevista; o imposto dela se reparte pelos tributos |
| D3 | Mês de faturamento | **Toda nota nasce sem mês e sem datas** ("Selecione o mês"), também a 1ª e as do job mensal (Fee/Always On): o mês de faturamento nem sempre é o da parcela. O financeiro escolhe o mês na faixa da nota, ou escolhe a data do ISS, do PIS ou da COFINS, que diz o mês (R1). ⚠️ Até 16/12 a 1ª nota vinha do mês da data prevista de faturamento e a do mensal, do mês dela |
| D4 | Vencimentos | ISS no **dia de Salvador** (dia 5 do mês seguinte, prorrogando dia não útil, lido do cadastro fiscal da matriz); PIS/COFINS no `pis_cofins_dia` (25) do mês seguinte, antecipando; IRPJ/CSLL em 3 cotas, no último dia útil de cada mês do trimestre seguinte. Feriados do cadastro fiscal |
| D5 | Sem CNPJ | A previsão **não se liga a CNPJ nenhum**: só serve ao fluxo de caixa e é substituída pelo título no Faturar, que é quem tem o CNPJ e vai para a apuração (Tiago, 15/12). Por isso o ISS usa sempre o dia de Salvador |
| D6 | Internacional | Os impostos BR se destrincham como em D1; as int. taxes viram duas linhas próprias, **IR (int. taxes)** e **IOF** (17,64 : 0,37), com a data escolhida à mão |
| D7 | Outra alíquota | Fora dos 19,53 (exceção da 206), PIS, COFINS, IRPJ e CSLL ficam nos 14,53 e a diferença sai do ISS (17,03 → ISS 2,5). Abaixo de 14,53, tudo encolhe na proporção |
| D8 | Tela (modo C) | Uma linha por imposto; no IRPJ e na CSLL, as 3 cotas ficam lado a lado, cada uma com a sua data e o valor embaixo, e o valor da linha é o total (mudá-lo reparte em 3). A faixa de cada nota mostra o valor, o imposto, a situação e o **Faturada em**, e recolhe as linhas da nota (R4). Trocar o mês refaz as datas da nota, também no cronograma ajustado à mão |
| D9 | Ajuste à mão | Como na 100: mexer em valor solta o cronograma; **Refazer pelas notas** volta à sugestão |
| D10 | Fluxo de caixa | A descrição diz o tributo: "Recolhimento de impostos · ISS · TES-1050/26", "… · IRPJ 1/3 · …". O consumo pelo faturado continua o da entrega 2 do fiscal (da data mais próxima para a mais distante) |

## O dado

`jobs_previsao_impostos` ganhou quatro colunas opcionais: `tributo` (ISS, PIS, COFINS, IRPJ, CSLL,
IR_INT, IOF), `cota` (1 a 3), `nota` (a parcela, 1 = R01) e `mes_faturamento` (dia 1). Cada cota é
uma linha; é a tela que junta. As linhas gravadas antes ficam com as quatro nulas e aparecem
como antes; na primeira edição, **Refazer pelas notas** as destrincha. A foto da abertura
(`jobs_aberturas.impostos`) leva os mesmos campos, e o "Visualizar" mostra o tributo.

## Onde mora

- `lib/calculos/impostos-por-tributo.ts` — a composição, os vencimentos e o destrinche (puros, com testes).
- `lib/data/calendario-fiscal-da-abertura.ts` — o dia de Salvador, o do PIS/COFINS e os feriados.
- `app/(app)/financeiro/abertura-de-job/[jobId]/impostos-por-tributo-ui.tsx` — o cabeçalho da nota
  (`CabecalhoDaNota`, que recolhe), o seletor do mês e a linha das cotas.
- `abertura-form.tsx`, `actions.ts` (as duas gravações), `lib/validations/abertura-financeiro.ts`,
  `imposto-previsto.ts` (`intTaxesPrevisto`), `lib/fiscal/fluxo-fiscal*.ts` (a descrição).

## Como foi conferido (15/12/2026, Sandbox, admin@sandbox.local)

- TES-1004/26 (job antigo, uma linha de R$ 3.805,52): **Editar registro → Refazer pelas notas**
  deu ISS R$ 974,28 (07/12, porque 05/12/2026 é sábado), PIS R$ 126,66 e COFINS R$ 584,57 (25/12),
  IRPJ R$ 1.558,84 e CSLL R$ 561,17 em cotas de 29/01, 26/02 e 31/03/2027. Salvo, a tela voltou do
  banco com os tributos e o mês; o Fluxo de caixa do job passou a ter R$ 706,67 (IRPJ + CSLL) em
  cada mês de jan a mar/2027.
- TES-1036/26 (internacional), sem salvar: IR (int. taxes) e IOF sem data, cobrados pela barra;
  com uma 2ª parcela, a nota R02 nasceu sem mês ("Escolha o mês de faturamento da nota R02 nos
  impostos") e, escolhido o mês, as datas se preencheram.
- **Não conferido na tela:** a abertura de um job da fila com imposto (não havia nenhum no
  Sandbox). Ela usa o mesmo formulário e a mesma gravação da edição.

## Revisão de 16–17/12/2026

O Tiago viu a 318 na produção e pediu os ajustes abaixo, validados no mesmo protótipo (rodadas v3 e
v4).

| # | Tema | Decisão |
|---|---|---|
| R1 | Nota vazia | Toda nota nasce sem mês e sem datas, também a do mensal (D3). Escolher a data do ISS, do PIS ou da COFINS diz o mês de faturamento (o anterior ao do vencimento) e preenche os outros impostos da nota pelo padrão de Salvador. A data do IRPJ e da CSLL não diz o mês: uma cota serve a três meses de faturamento |
| R2 | Datas possíveis | O calendário de cada tributo só deixa os dias em que ele vence: ISS no dia de **qualquer** CNPJ ativo do cadastro fiscal (hoje 5 em Salvador, 10 em São Paulo e Fortaleza, 20 em Santo André), prorrogando; PIS/COFINS no dia 25, antecipando; IRPJ/CSLL no último dia útil do mês. Embaixo da data, a regra que ela cumpre ("dia 10 do mês seguinte · São Paulo, Fortaleza"). O padrão continua Salvador (D4, D5) |
| R3 | Percentual | O % de cada imposto é sobre o **valor da nota**: cada nota soma a alíquota (19,53%), e o rodapé do bloco dá a do job. ⚠️ Até 16/12 era sobre o imposto total (somava 100%); de 16 a 17/12 no protótipo, sobre o valor do job |
| R4 | Várias notas | Cada parcela é uma nota com a sua cadeia de impostos, como no mensal (12 notas são mais de 60 linhas). A faixa da nota vira um cabeçalho que abre e fecha: com uma nota só, aberta; com várias, fechadas, com o resumo dos vencimentos numa linha e a situação (pronta, falta o mês, falta data). "Abrir todas as notas" mostra a lista inteira. Escolhida entre três formas (uma linha por nota com os tributos em colunas; um cartão por nota; esta) |

Conferido em 17/12/2026 no Sandbox (admin@sandbox.local), sem salvar: TET-1010/26 (em revisão, uma
linha antiga) → **Refazer pelas notas** → a nota "Nov" nasceu sem mês e sem datas; escolhido o mês,
ISS, PIS, COFINS e as cotas se preencheram, com o % somando 19,53. O job mensal de 12 notas e as
duas notas foram conferidos no protótipo, com os componentes reais.
