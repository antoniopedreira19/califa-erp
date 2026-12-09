# 211 — Importação do histórico da planilha financeira: como ler a planilha e o corte em 01/10/2026

**Data:** 2026-10-25
**Status:** aceita. E1 (extração), E2 (padronização, com o de-para aprovado)
e E3 (validação, com as DREs e as abas Gerencial) implementadas em
25/10/2026. A Copa sem lançamento e o rateio do TD foram decididos no mesmo
dia. A1 (as tabelas de histórico, com a do rateio, e a tela de carga) e A2
(a primeira carga, de 01/01/2023 a 30/06/2026, com as contas Fundo Fixo
California e BB Americas criadas antes) feitas e conferidas em 26/10/2026,
A3 (o histórico de cada conta no Extrato da Conciliação) e a A4 (a DRE do
histórico, o resultado por regional, a rentabilidade e o faturamento dos jobs
do histórico, em Relatórios) no mesmo dia. A5: o 3T carregado em 27/10/2026,
da versão de 25/10. A carga só DRE do 4T, em 30/10/2026; a cauda e o só DRE até
o extrato de cada conta, da versão de 01/11, em 02/11/2026, e no mesmo dia até
01/11 em todas as contas, com o extrato da California Santander de 31/10.
Próximo: as linhas soltas, fechar conta a conta e a interface da conciliação
para os usuários.
Toda diferença entre o sistema e a planilha fica no registro
`docs/divergencias-sistema-planilha.md` (02/11/2026), com o código DIV que
aparece ao lado das frases desta decisão. As previsões da planilha entraram no
sistema pela decisão 232 (02/11/2026): "Só o realizado" continua a visão padrão
da DRE, e o seletor mostra também as previsões. Revista em 23/11/2026 para o
fechamento do 3T: as cinco cargas trocadas pela mesma versão da planilha, e o
fechamento lê a DRE com previsões (seção "O fechamento do 3T"). Revista em
30/11/2026: a DRE consolidada em Relatórios, com o total até o lucro líquido
(seção "A DRE consolidada em Relatórios"), e os relatórios do Fechamento,
com o rateio da California e o imposto da Hitlab e da Ventura como o
Fechamento (seção "Os relatórios do Fechamento em Relatórios").
**Quem decidiu:** Tiago, no plano "Importação do histórico financeiro"
(página privada de 25/10/2026), com as respostas D1, D2 e D3 dadas no mesmo
dia: "Aprovo D1, D2 e D3 como você recomendou".

## O problema

A planilha do Google Sheets "Fin. Conta Califórnia" guarda o histórico
financeiro desde 2014: o extrato de cada conta, com as previsões em datas
futuras, as notas fiscais, com as previsões de faturamento, e o resultado de
cada job. O sistema precisa desse histórico na conciliação de cada conta e
nos relatórios. Ele não pode se misturar com o que o time lança hoje, e o
sistema não pode ganhar job ou nota que ele mesmo não sabe produzir: job
antigo não tem orçamento nem versão aprovada (decisão 002), nota antiga não
tem PDF nem CNAE.

A planilha também é inconsistente de um jeito sistemático, e as regras
abaixo vieram das fórmulas dela, conferidas contra a aba DRE.

## A regra

### Como a planilha se lê

1. **Coluna Tipo** = empresa + grupo da DRE + competência: "CMH CO 3T 2026" é
   CMH, Custo Operacional, 3º trimestre de 2026. Sem prefixo, a empresa é a
   California. A DRE da planilha soma por esse texto exato.
2. **Coluna Cod** = a subconta (Sal, Ben, Job, Equ…), da aba Centro de Custo
   Código. Corresponde aos subtipos do plano de contas do sistema, que nasceu
   desses mesmos grupos.
3. **O job muda de coluna conforme a empresa.** California e Go Crazy usam a
   coluna Jobs; CMH, Hitlab e Ventura usam a coluna Evento. Nessas três, a
   coluna Jobs guarda "CMH 3T 2026", que a DRE da California usa para as
   linhas de empréstimo entre empresas (e "FIT nT aaaa" para a perda da
   FitDance).
4. **Data depois da exportação é previsão.** O financeiro rola a previsão para
   frente quando ela não acontece, então linha com data passada é realizada.
5. **Tipo com o nome de uma conta** ("SANTANDER", "XP CALIFÓRNIA") é
   transferência entre contas; "ESTORNO" é estorno, com as duas pernas.
6. **Débito negativo é entrada; crédito negativo é saída.** O crédito negativo
   é o abatimento de uma previsão de recebimento, e a DRE da planilha soma a
   coluna de crédito com sinal: o padronizado guarda o crédito e o débito
   originais para refazer a mesma conta.
7. **Notas:** "PREVISÃO" na coluna NF é nota a emitir; número de nota sem
   emissão e sem valor é nota cancelada ou número pulado.
8. **Abas de resultado:** a lista de jobs acaba onde começam os blocos de
   resumo (ponto de equilíbrio, resultado por cliente, a DRE do semestre, a
   conferência com a DRE). Nas abas da CMH e da Hitlab, o código do sistema
   antigo fica na coluna STATUS.
9. **Os totais das abas de resultado não se importam.** Algumas fórmulas estão
   quebradas (o custo da Santander Go Crazy procura o trimestre em vez do job
   na aba de 2026; há `#REF!` nas despesas das contas Go Crazy na aba da CMH; a
   aba da Ventura copia as fórmulas da Hitlab). A rentabilidade se recalcula a
   partir dos lançamentos. Dois dados de cada job se importam, porque não são
   totais (A4, 26/10/2026): a divisão do job entre as regionais (o grupo
   "RATEIO %") e a alíquota teórica ("Imp Real %").
10. **A DRE da Doca soma pela coluna "DRE EXTRA"** ("DOC CO 1T 2023"), e não
    pelo Tipo. O padronizado guarda essa coluna e a "Ano Comp.".
11. **Regional "TD"** é o job ou o lançamento de todas as regionais, em rateio.
12. **Nas contas XP, a regional fica na coluna "Int."**, e não na "Reg". As
    abas Gerencial somam o TD da XP California por ela.

### Respostas de 25/10/2026, à noite

- **De-para:** as propostas valem como estão. O que veio igual, parecido, pela
  sigla, pela marca ou geral fica; o ambíguo e o sem par ficam como texto no
  histórico. O de-para aprovado mora em `tmp/historico-planilha/depara/` e
  vale para as próximas versões da planilha: a aprovação só acrescenta textos
  novos, e uma decisão se muda editando o CSV.
- **"COPA"** na regional das abas de resultado é um marcador dos projetos da
  Copa para os relatórios. Os lançamentos desses jobs trazem a regional de
  verdade, e a DRE usa a do lançamento. O job ganha o marcador "Copa" e a
  regional que mais aparece nos seus lançamentos.
- **Notas de distribuição de lucro:** a Obs. "DL" e, nas abas de faturamento da
  Go Crazy e da Hitlab, a nota sem cliente com o nome do sócio no lugar do job.
  Ficam na empresa do CNPJ emissor, fora da receita de job. "CANCELADA" no
  lugar do job é nota cancelada.
- **BB Americas:** criar a conta no sistema, na carga (A2). Ela é em dólar e a
  planilha a lança em reais convertidos ("Saldo em dólar: U$ …" na
  descrição): o histórico fica em reais, como a planilha, e o extrato OFX dessa
  conta, que vem em dólar, não vai bater com ele.

### Copa sem lançamento e rateio do TD (25/10/2026)

- **Os 4 jobs da Copa sem nenhum lançamento** (linhas 338, 343, 460 e 464 da
  aba Res. Jobs 2026, todos com status CANCELADO) são cancelados e saem dos
  relatórios de resultado. O padronizado os marca em `fora_do_resultado`.
- **O lançamento TD fica sem regional, com a marca "todas".** A DRE não rateia.
  O rateio entra só no relatório por regional e replica as abas Gerencial da
  planilha. Os percentuais ficam numa tabela de histórico própria
  (`historico_rateio_regional`, criada na A1), por ano e por empresa, com a
  origem de cada linha.
- **Percentuais, conferidos nas células da planilha:**

  | Ano | California (NE / NO / SP / RJ / SS) | Fonte | CCH (AGE / DOC / URB) | Fonte |
  |---|---|---|---|---|
  | 2022 | 26,5 / 26,5 / 27 / 20 / — | Gerencial 22, linha 127 | — | — |
  | 2023 | 25 / 20 / 30 / 25 / — | Gerencial 23, linha 131 | 25 / 50 / 25 | Gerencial 23 CMH, linha 143 |
  | 2024 | 30 / 15 / 40 / 15 / —; na linha 147, 25 / 20 / 30 / 25 | Gerencial 24, linhas 135 e 147 | 25 / 50 / 25 | Gerencial 24 CMH, linha 185 |
  | 2025 | 25 / 20 / 30 / 25 / — | Gerencial 25, linha 224 | 50 / 50 / 0 | Gerencial 25 CMH, linha 245 |
  | 2026 | 15 / 15 / 40 / 25 / 5 | Gerencial 26, linha 133 | 50 / 50 / — | Gerencial 26, Q133:R133 |

  A regional BH nunca recebe rateio. Hitlab e Ventura não têm rateio. A
  terceira regional da CMH é URB (Urbia). A tabela "HISTÓRICO" da Gerencial 26
  não vale: os anos dela estão deslocados.
- **Conferência:** o CUSTO FIXO GERAL do 1T 2026 (−389.199,82, dos quais NE
  −58.379,97) sai igual da planilha, do bruto e do padronizado (E3).

#### Onde a planilha não usa o percentual do ano

As fórmulas das abas Gerencial mostram critérios que a tabela acima não
descreve. A A1 cria a tabela com trimestre e grupo opcionais, para caber cada
um deles.

**Decidido (Tiago, 26/10/2026):** o relatório por regional rateia todo o TD
pelo percentual do ano, o da planilha (tabela acima), numa regra só. As
exceções abaixo ficam documentadas e não se reproduzem. Os percentuais de
cada ano ficam à vista, e os dos anos fechados continuam como a planilha os
registra; revisá-los fica para o futuro, sem perder o registro da planilha.

Medidas célula a célula (as 873 células com TD das abas Gerencial de 2023 a
2026, cada multiplicador comparado com a tabela), de 2023 a 2025 as exceções
só trocam custo entre regionais:

| Ano | O que a planilha faz | Na planilha, contra o percentual do ano |
|---|---|---|
| 2023 | 4T: custo fixo, pessoal e PL do TD ÷4 | NO paga R$ 59.281,02 a mais; SP, o mesmo a menos |
| 2024 | nada fora da tabela | — |
| 2025 | 3T e 4T: imobilizado do TD ÷4; 4T: PL ÷4 | NO paga R$ 22.593,76 a mais; SP, o mesmo a menos |
| 2025, CMH | 4T: o PL do TD inteiro na Doca | a Doca paga R$ 26.250,00 a mais, e as regionais somam R$ 26.250,00 além do total |

A soma só do débito não muda nada de 2023 a 2025: não há crédito do TD nas
linhas de custo. As exceções, como a planilha as escreveu:

- **Imobilizado:** o TD se divide em partes iguais entre as regionais (÷4 na
  California; ÷4 ou ÷2 na CMH) na maior parte dos trimestres de 2023 a 2026.
  O percentual do ano só aparece em alguns trimestres.
- **4T 2022 e 4T 2023:** custo fixo e pessoal TD divididos por 4, e não pelo
  percentual do ano.
- **Lucro (PL):** no 4T 2023 e no 4T 2025, dividido por 4. Algumas fórmulas de
  PL da CMH multiplicam por uma célula vazia e dão zero (Gerencial 26 no 2T
  2026 e Gerencial 25 CMH).
- **Percentual de outra coluna:** 8 células multiplicam pelo percentual de
  outra regional. Seis valem zero. As outras duas, H147 e I147 da Gerencial 25
  CMH, somam −1.231,28.
- **Crédito em linha de custo:** as Gerencial somam só o débito, e a DRE
  desconta o crédito. No custo fixo TD do 1T 2026, a diferença é de 8.009,45.
  Com o critério da planilha, a soma das regionais não fecha com a DRE.

### D1 — Empresas

| Na planilha | Empresa no sistema | CNPJ (pela conta) |
|---|---|---|
| sem prefixo | Agência California | California |
| CMH (regionais AGE e DOC) | CCH (regionais Agency e Doca) | California |
| HIT | Hitlab | Hitlab |
| VT, Ventura | Ventura | a confirmar |
| Go Crazy (abas de resultado e faturamento) | Agência California, regional SS | GoCrazy |
| FIT, CMT, IFL | FitDance, Community e Infloo como "empresa do histórico", só o nome | — |

A Go Crazy é o CNPJ da operação de São Sebastião: a DRE da California soma a
conta Santander Go Crazy na coluna "SS SANTANDER".

### D2 — Contas

Entram as nove abas de conta que já existem no sistema (BB, Santander,
Bradesco, XP e PayPal da California; BB, Santander e XP da GoCrazy; Santander
Hitlab). Fundo Fixo Califórnia e BB Americas entram em contas a criar (BB
Americas só se a conta ainda estiver aberta). Santander Community, BB
FitDance e Bradesco FitDance ficam fora.

### D3 — Período e corte

- **Primeira carga:** de 01/01/2023 a 30/06/2026.
- **3T de 2026:** entra quando o trimestre fechar, com a planilha nova pelo
  mesmo caminho. Critério proposto para "fechado": o saldo de cada conta em
  30/09 bate com o extrato do banco.
- **A partir de 01/10/2026 vale o sistema**: extrato OFX e conciliação. O saldo
  inicial de cada conta passa a ser o do extrato em 30/09, e as baixas de
  agosto e setembro que já estão no sistema ficam antes dele.

### Onde o histórico mora (A1, 26/10/2026)

Em seis tabelas próprias, que só admin e financeiro leem (RLS) e que só as
funções da carga escrevem (migration `20261026100001_historico_financeiro.sql`):

| Tabela | O que guarda |
|---|---|
| `historico_cargas` | Um registro por pacote: período, versão da planilha (dia e SHA-256), pacote (nome e SHA-256), o que ele declara (linhas e somas), o que entrou, quem carregou e a situação (carregando, ativa, substituída, desfeita, descartada). |
| `historico_movimentos` | O extrato de cada conta, com sinal (o que entra é positivo), o crédito e o débito como a planilha mostra, a classe, o grupo da DRE, o plano de contas, a regional (TD = todas), o job do histórico e o texto da planilha, com a aba e a linha de origem. |
| `historico_notas` | As notas emitidas e canceladas, com impostos, recebimento, o job do histórico e a classe (job, distribuição de lucro, sem job). |
| `historico_jobs` | Os jobs das abas de resultado, com projeto, cliente, marca, serviço, regional, o marcador da Copa, o motivo de ficar fora do resultado, o job do sistema quando há e, desde a A4, a divisão do job entre as regionais e a alíquota teórica. Cada carga traz todos; vale o da carga ativa mais recente. |
| `historico_rateio_regional` | Os percentuais da tabela do rateio, por ano e empresa, com trimestre e grupo quando a planilha usa a linha só ali: a linha 147 da Gerencial 24 vale para o imobilizado e o PL do 4T 2024. |
| `historico_saldos` | O saldo da planilha no fim de cada mês com movimento, por conta, e o de abertura (o mês antes do período). |

Regras da carga, no banco:

- **A conta tem de existir:** o histórico não cria conta. Empresa, regional,
  plano de contas, cliente, marca, serviço e job se ligam quando o cadastro
  existe e ficam só como texto quando não existe. A ligação com cadastro de
  outro módulo usa `on delete set null`: o histórico não trava a exclusão de
  ninguém, e o texto continua lá.
- **O período vai até 30/09/2026 (D3).** Movimento, nota ou saldo fora do
  período da carga é recusado.
- **Uma carga em andamento por vez.** Carregar o mesmo período de uma carga
  ativa a substitui, e as linhas da antiga saem. Período que cruza outra carga
  ativa sem ser igual é recusado.
- **Concluir confere no banco** as linhas de cada tabela e as somas dos
  movimentos e das notas contra o que o pacote declarou. Reenviar uma parte
  não repete linha: a chave é a aba e a linha da planilha.
- **Auditoria:** `historico.carga_concluida`, `historico.carga_desfeita` e
  `historico.carga_descartada`.

O pacote sai de `scripts/historico-financeiro/empacotar.ts`, que junta num
.json o que a carga leva. O contrato das colunas está em
`lib/historico-financeiro/pacote.ts` e é o mesmo para o script, a tela e o
servidor. A tela, em Financeiro › Cadastros › Histórico da planilha (admin e
financeiro), lê o arquivo no navegador e mostra o período, as linhas e as
somas. Ela avisa as contas que faltam cadastrar e a carga que vai ser
substituída, e envia em partes de até 2.000 linhas (600 KB). A carga que fica
incompleta (conexão que caiu, parte recusada) fica na lista para descartar.

O pacote da primeira carga (versão de 25/10/2026) tem 56.713 movimentos (soma
−3.445.279,56), 3.222 notas, 3.586 jobs, 40 linhas de rateio e 331 saldos,
em 25 MB. Ele traz as contas Fundo Fixo California e BB Americas, que ainda
não existem: a tela não deixa carregar enquanto elas não forem criadas (A2).

### O histórico no Extrato da Conciliação (A3, 26/10/2026)

- **O corte é o início da conta no sistema**, a data do saldo inicial dela.
  Antes dele, o Extrato mostra o histórico da planilha (cargas ativas); a
  partir dele, os lançamentos do sistema, como sempre. Hoje as contas começam
  entre 01/08 e 01/10/2026. Quando a virada (B3) puser o saldo inicial em
  01/10, o histórico vai até 30/09, como manda a D3.
- **Uma seção própria, acima do Extrato do sistema**, na mesma grade (Data ·
  Crédito · Débito · Saldo · Descrição · Fornecedor · Job · Centro de Custo ·
  TRI · Empresa · REG) e com os mesmos quatro cartões, só para leitura. O
  saldo parte da abertura da carga mais antiga e soma os movimentos.
  - **TRI:** o trimestre de competência que a planilha anotou, com o ano
    quando ele é outro: "T4/23" numa linha paga em 2024.
  - **ⓘ:** a aba e a linha da planilha, o Tipo e o Cod.
- **Período todo antes do corte:** só a seção do histórico; os cartões do
  sistema diriam o saldo inicial e "nenhum lançamento".
- **Período que atravessa o corte:** o histórico até a véspera, uma nota com o
  saldo em que ele termina e o saldo inicial do sistema, e os lançamentos do
  sistema embaixo.
- **Período sem histórico** numa conta que tem: uma faixa diz o que a planilha
  cobre, com atalhos para o primeiro e o último mês.
- **Mês a mês:** as setas ‹ › do filtro de período andam um mês inteiro a
  partir do mês do "De", e "Mês atual" volta ao padrão. As datas do filtro
  seguem a URL: acompanham os atalhos e o voltar do navegador. O mês é a
  unidade de navegação e o limite de 3.000 linhas fica como proteção, sem
  paginação (Tiago, 26/10/2026, combinado com o Antonio, dono do filtro).
- **Limite:** até 3.000 linhas por vez (um mês da conta principal tem perto
  de 1.700); os cartões valem para o período inteiro.
- A leitura é a função `historico_extrato_da_conta` (migration
  `20261026100002_historico_no_extrato.sql`), que confere admin e financeiro
  uma vez; pela RLS, a soma do saldo conferiria linha a linha.

### A DRE do histórico em Relatórios (A4, 26/10/2026)

- **Onde:** Relatórios › "DRE do histórico" (`/relatorios/dre-historico`), um
  cartão como os de Rentabilidade e Faturamento de Jobs, só para admin e
  financeiro (Tiago, 26/10/2026: os relatórios do histórico ficam no módulo de
  Relatórios). Escolhe-se a empresa (Agência California, CCH, Hitlab ou
  Ventura) e o ano, entre os que as cargas ativas cobrem (2023 a 2026); a
  tabela traz as linhas da DRE da planilha, os quatro trimestres e o ano.
- **De onde sai:** a função `historico_dre` (migrations
  `20261026100003_historico_dre.sql` e `20261026100004`, que a reaplicou sem
  expressão regular por linha) soma, num ano de competência, o crédito e o
  débito da planilha por sigla do Tipo, grupo, trimestre e conta, e pela chave
  de empréstimo da coluna Jobs ("CMH 1T 2025"). A regra de cada linha fica em
  `lib/historico-financeiro/dre.ts`. A função confere admin e financeiro uma
  vez e leva 0,2 s.
- **Uma regra só por linha.** A planilha muda a fórmula de uma célula para
  outra; aqui:
  - **Sinal:** receita e receita financeira, crédito − débito; custo e
    despesa, débito − crédito; juros, imobilizado, bonificação, distribuição,
    Doca, Makkna e provisão, débito − crédito com sinal negativo; empréstimos
    e mútuo separados como na planilha (o crédito no "(+)", o débito no
    "(−)"); os empréstimos entre empresas e a perda da FitDance, crédito −
    débito da chave na coluna Jobs.
  - **Contas:** cada DRE soma todas as contas do histórico (a sigla do Tipo
    diz de qual empresa é a linha), menos as contas próprias de outra empresa:
    a Santander Hitlab só entra na DRE da Hitlab, como na planilha.
  - **Ordem:** a da DRE da California desde 2024, com a bonificação depois do
    imobilizado em todas. Na DRE da CMH, da Hitlab e da Ventura (e na da
    California de 2023) ela vinha antes do resultado líquido operacional: só
    esse subtotal muda; o lucro líquido e o reinvestimento, não.
  - **Fora:** a linha "Empréstimo ao FitDance" da DRE CMH, que não tem fórmula
    (N/A e #REF!; a chave "FIT" da coluna Jobs é a perda da California), e os
    −40.000 digitados na fórmula da perda do 3T 2024.
- **O que a DRE do histórico não tem:** as previsões (as linhas com data
  depois da exportação), que a DRE da planilha soma; o que foi recebido ou
  pago antes de 01/01/2023 com competência de 2023; e, enquanto o 3T não
  entrar, o que foi recebido ou pago depois de 30/06/2026. A tela diz isso
  embaixo da tabela e marca com * os trimestres que terminam depois do fim do
  histórico.
- **Só o realizado (Tiago, 26/10/2026):** a DRE do histórico fica sem as
  previsões. Elas entram no sistema na virada do 4T (Trilha B), como títulos;
  no histórico, apareceriam duas vezes quando histórico e sistema se
  juntarem. Em 2025, por isso, a receita da California fica R$ 2,12 milhões
  abaixo da planilha e o lucro líquido, R$ 1,81 milhão.

### O resultado por regional em Relatórios (A4, 26/10/2026)

- **Onde:** Relatórios › "Resultado por regional do histórico"
  (`/relatorios/regional-historico`), cartão só para admin e financeiro.
  Escolhe-se a empresa (Agência California ou CCH, as que têm rateio), o ano e
  o período (o ano inteiro ou um trimestre).
- **As linhas são as da DRE regional da planilha** (as abas "DRE Califa
  Regional" e "DRE CMH Regional" do Fechamento, que somam as Res. Jobs e as
  Gerencial): faturamento, imposto sem o benefício e custo operacional
  (resultado operacional); gastos fixos da regional (custo fixo, pessoal,
  marketing, administrativa e comercial com regional); gastos fixos gerais (o
  custo fixo, o pessoal, o marketing, a administrativa e a comercial do TD
  rateados, e a trabalhista; até 08/12/2026 o marketing, a administrativa e a
  comercial ficavam inteiros nos gerais, abaixo); juros e empréstimos; a perda
  da FitDance (lucro líquido); o benefício tributário do ISS e do PERSE e a
  receita financeira (resultado após o benefício); imobilizado, participação
  nos lucros e o bloco dos projetos proprietários (lucro após investimento).
  Na CCH, também o investimento da Doca e a Makkna.
- **Uma regra só (Tiago, 26/10/2026):**
  - o faturamento e o custo operacional do job se dividem pelas partes dele
    (abaixo); o imposto é o teórico, com a mesma divisão;
  - os projetos proprietários (a Copa e os projetos da CCH) saem dessas linhas
    e entram num bloco abaixo do resultado, como no Fechamento (abaixo); a
    divisão de cada trimestre é a do Fechamento (Tiago, 29/11/2026: a planilha
    é a referência do histórico): os da CCH na Doca, menos no 3T 2026, na
    Agency (DIV-018);
  - o benefício do ISS e do PERSE se rateia, trimestre a trimestre, pelo
    faturamento de cada regional e dos projetos;
  - os demais lançamentos entram na regional deles; o TD se rateia pelo
    percentual do ano da planilha (no 4T 2024, o imobilizado e o PL pela linha
    147, que a tabela registra); o que não tem regional fica em "Sem regional".

  A coluna Total fecha com a DRE do histórico na última linha: o lucro após
  investimento é o lucro líquido dela (mais a perda da FitDance, na
  California), e o resultado após o benefício é o resultado líquido
  operacional. O resultado operacional e o lucro líquido das regionais usam o
  imposto teórico, como a planilha. A regional que o cadastro do sistema não
  tem entra pelo código da planilha ("URB", a Urbia da CMH; "AGE" e "DOC" na
  divisão dos jobs). **Nas linhas da CMH, a coluna Reg usa "NE" para a Doca e
  "SP" para a Agency** (Tiago, 26/10/2026); o relatório lê assim, e o de-para
  já liga as duas para as próximas cargas. Outro código de outra empresa (o
  "RJ" numa linha da CMH, ou o "NE" da divisão de um job da California) fica
  sem regional.
- **Onde as abas Gerencial fogem da regra:** a despesa administrativa e a
  comercial vêm ora pela regional, ora pelo total da DRE vezes o percentual;
  a perda e os juros, pelo total da DRE vezes o percentual. Na CCH, o
  relatório segue a regional de cada lançamento e o TD pelo percentual. **Na
  California, desde 30/11/2026, a despesa de marketing, a administrativa, a
  comercial, a receita financeira e os juros e empréstimos vão todos pelo
  percentual do ano, mesmo com regional, como o Fechamento** (seção "Os
  relatórios do Fechamento em Relatórios"); a perda de 2024 continua sem
  regional e fica em "Sem regional".
  - ⚠️ **Revisto em 30/11/2026.** Até então, na California também valia a
    regional de cada lançamento (a regra decidida em 26/10). O Tiago escolheu
    seguir o Fechamento nos relatórios do Fechamento, e a regra passou a valer
    também no Resultado por regional. Nos anos em que a Gerencial usa a
    regional para a administrativa e a comercial, o sistema agora difere dela
    nessas duas linhas; o total de cada linha não muda.
- **O rateio de cada ano fica à vista:** o do ano em cima da tabela, com a
  célula da planilha de onde veio, e o de todos os anos ao abrir. Revisar fica
  para o futuro, sem perder o registro da planilha.
- A leitura é a função `historico_regional` (migrations
  `20261026100005_historico_regional.sql`, reaplicada pela 100006 e pela
  100007; `20261026100008_historico_regional_pelos_jobs.sql`, reaplicada
  pela 100009; e `20261026100010_historico_regional_projetos_proprietarios.sql`).
  Ela confere admin e financeiro uma vez e leva cerca de 0,2 s num ano.

#### A divisão pelos jobs e o benefício (A4, revisão de 26/10/2026)

**Decidido (Tiago, 26/10/2026):** "divida pelos jobs como a planilha: traga
para o histórico a divisão de cada job entre as regionais (receita, imposto
teórico e custo) e ratei o benefício ISS + PERSE pelo percentual do
faturamento."

**Como a planilha faz** (as fórmulas do Fechamento, conferidas célula a
célula):

- Cada linha das abas Res. Jobs de 2021 em diante traz a parte de cada
  regional no job: o grupo "RATEIO %", com o código da regional embaixo (NE,
  NO, SP, RJ na California; SS, NO, SP, RJ na Go Crazy; AGE, DOC, URB, SN na
  CMH, na Hitlab, na Ventura e na Infloo), e a alíquota teórica, "Imp Real %"
  (19,53% na maior parte; 0%, 1,9%, 2,3%, 5% e outras em alguns jobs). A CMH
  de 2021 e 2022 não tem o grupo.
- O faturamento e o custo operacional de cada regional são os lançamentos do
  job vezes a parte dela; o "Imposto SEM PERSE", o faturamento vezes a parte e
  a alíquota.
- O benefício do trimestre é o imposto teórico menos o imposto real dos jobs
  (a coluna IMPOSTO das Res. Jobs, as notas do job, mais um ajuste digitado).
  Somado ao teórico, ele dá o custo tributário da DRE em todos os trimestres
  de 2023 a 2026, menos o 2T 2026 (abaixo). A planilha o divide pelo "% Por
  Regional", o faturamento de cada regional no trimestre, na maior parte dos
  trimestres; em alguns, job a job (a parte de cada regional no imposto real
  e no teórico de cada job).
- O job que a planilha não divide fica fora da DRE regional, e a soma das
  regionais não fecha com a DRE consolidada: no 2T 2026, as regionais da
  California somam R$ 24,1 milhões de faturamento e R$ 33,5 milhões de custo a
  menos que a DRE (a Copa, com as previsões); na CCH, no 1T 2026, R$ 0,51
  milhão e R$ 1,26 milhão. De 2023 a 2025 todo job com lançamento tem divisão,
  e as somas fecham. No histórico, nada fica de fora: o que não tem regional
  vai para "Sem regional", e a soma das colunas fecha sempre com a DRE.

**O que o histórico faz:**

- A padronização (E2) lê o grupo e a alíquota de cada job; o pacote os leva
  como texto ("NE:0.25;SP:0.75", só as partes que não são zero) e a carga os
  guarda em `historico_jobs.rateio_regional` (objeto) e
  `historico_jobs.imposto_teorico_percentual` (fração). Das 3.586 linhas de
  job, 3.274 têm divisão e 3.153 têm alíquota; nenhuma divisão foge de 100%.
- A função divide pela soma das partes. O benefício do trimestre é o imposto
  teórico menos o custo tributário pago (Tipo CT), rateado pelo faturamento de
  cada regional no trimestre, inclusive "Sem regional". Sem faturamento no
  trimestre, o benefício fica em "Sem regional". O ano é a soma dos
  trimestres, como a planilha.
- **O job que a planilha não divide e não é projeto proprietário fica na
  regional do lançamento,** como a regra da Copa desta decisão. A tela diz
  quanto do faturamento ficou assim. Na 1ª carga não há nenhum: os jobs sem
  divisão são os projetos proprietários (abaixo).

#### Os projetos proprietários (A4, 26/10/2026)

**Decidido (Tiago, 26/10/2026):** "Siga o Fechamento: tire os projetos
proprietários (a Copa e os da CCH) das linhas de cima e mostre-os num bloco
abaixo do resultado, com a Copa metade NE e metade SP e os da CCH na Doca,
somados só no lucro após investimento." O motivo, como o Tiago ouviu da
equipe: com eles nas linhas de cima, a rentabilidade dos outros jobs fica
mascarada.

**Onde está no Fechamento:**

| Aba | Linhas | O que faz |
|---|---|---|
| DRE Califa + CCH + Hit + Vet (bloco de 2026, da linha 127) | 182 a 186; 187; 194 a 197 | "Projeto Proprietários" (receita, impostos, custo operacional e benefício dos projetos), puxado das abas regionais; o lucro líquido após investimentos (linha 179 + 181 + 182); o resultado de cada projeto da CCH no 1T 2026. As notas de N194 a P201 tratam a Copa Arena N1 como projeto proprietário. O faturamento da linha 133 já vem sem os projetos. |
| DRE Califa Regional (bloco de 2026, da linha 252) | 299 a 303; 304 | "Resultado Proprietários": as fórmulas de K300 a K302 e M300 a M302 somam os jobs com "COPA" na coluna AC (REGIONAL) da Res. Jobs 2026, no 2T, e dividem por 2 (NE e SP); o benefício (I303, R$ 1.520.000,00) está digitado. |
| DRE CMH Regional (bloco de 2026, da linha 206) | 249 a 253; 254 | "Projetos": as fórmulas de E250 a E252 somam os jobs com "CMH" na coluna AC da Res. Jobs CMH 2026, no 1T, tudo na coluna E (a Doca); o benefício fica em zero. |

**O que o histórico faz:**

- O projeto proprietário é o job sem divisão com "COPA" (na California) ou
  "CMH" (na CCH) na coluna REGIONAL das abas Res. Jobs. Na 1ª carga são os 25
  jobs da Copa (projeto Arena N1) e os seis da aba Res. Jobs CMH 2026 (Palco
  Arara, Academy, Festival de Gastronomia, Programa Youtube Capitão e os dois
  do M&M - Depois do Like). A função devolve esse texto
  (`regional_do_job`); a regra e a divisão ficam em
  `lib/historico-financeiro/regional.ts` (`EMPRESAS_DO_REGIONAL`, `projetos`).
- O faturamento, o imposto teórico e o custo operacional dos projetos saem das
  linhas de cima e entram no bloco "Projetos proprietários", abaixo da
  participação nos lucros: a Copa metade no NE e metade no SP, os da CCH na
  Doca. O bloco entra só no lucro após investimento, que continua fechando com
  a DRE do histórico. Sem projeto no período, o bloco não aparece.
- O benefício do trimestre se rateia pelo faturamento das regionais e dos
  projetos; a parte dos projetos vai para "Benefício tributário dos projetos".
  O imposto e o benefício, com os dos projetos, fecham o imposto pago no
  centavo (a linha do benefício da operação leva o centavo que sobra).
- Projeto novo (outra marca na coluna REGIONAL, ou outra divisão) precisa
  entrar em `projetos`, com a divisão que o Fechamento usar.

**Onde a planilha não segue a regra (documentado, não se reproduz):**

| Onde | O que a planilha faz |
|---|---|
| California, 2T 2024, 2T a 4T 2025 e 4T 2026 | O benefício job a job, e não pelo faturamento (o total é o mesmo) |
| California, 2T 2026 | O benefício soma o de todos os jobs do trimestre, inclusive os da Copa, que ficam fora das regionais: R$ 1,68 milhão a mais que o imposto teórico das regionais menos o custo tributário da DRE |
| CCH, 1T e 2T 2023 | Faturamento, imposto, custo e benefício todos na Agency, sem olhar a divisão dos jobs |
| CCH, 3T 2023 | O benefício job a job |
| CCH, 4T 2023 | O custo tributário que a DRE da planilha lança no crédito (R$ 58.426,48, uma das quatro células da E3) e dois jobs da Doca sem o imposto teórico (R$ 484,35) |
| California, 2T 2026, projetos | O imposto teórico da Copa digitado: na linha 85 da Res. Jobs 2026, R$ 777.334,87 ("777312.87+22") em vez de 19,53% de R$ 15.715.411,29, e o mesmo valor na linha 91, sem receita (R$ 1.514.550,08 a menos); o benefício da Copa digitado (R$ 1.520.000,00), e por isso o benefício das regionais também difere |
| CCH, 1T 2026, projetos | O imposto real dos projetos (a coluna IMPOSTO, R$ 61.906,05), e não o teórico, e o benefício deles em zero; o benefício das regionais é o teórico delas menos todo o imposto pago, e a aba conta o imposto dos projetos duas vezes (a DRE consolidada, não: a linha 184 fica em zero no 1T) |

### A rentabilidade dos jobs em Relatórios (A4, 26/10/2026)

**Decidido (Tiago, 26/10/2026, na sessão bifurcada):** "Vamos fazer os dois
[...] faremos assim com esses dados historicos que estamos importando, com os
novos jobs continuaremos utilizando os dados de suas respectivas planilhas
internas." O relatório mostra as duas contas das abas Res. Jobs:

| Coluna | Na aba Res. Jobs | No histórico |
|---|---|---|
| Receita | TOTAL RECEITA: o que o job recebeu nas contas | Tipo REC do job, crédito − débito |
| Imposto | IMPOSTO: os impostos das notas do job | as notas emitidas do job |
| Custo | TOTAL CO | Tipo CO do job, débito − crédito |
| Resultado | RESULTADO = receita − imposto − custo | igual; é o Result. Op da Rentabilidade de Jobs |
| Fee (planilha) | FEE LÍQUIDO = (receita − imposto) × fee ÷ (1 + fee) | igual, com o percentual de cada job |
| Rentabilidade | RENTABILIDADE = resultado − fee líquido | igual |
| Período | a aba do ano e a coluna T | o ano e o trimestre do job |

- **Onde:** Relatórios › "Rentabilidade dos jobs do histórico"
  (`/relatorios/rentabilidade-historico`), cartão só para admin e
  financeiro. Escolhe-se a empresa (Agência California, CCH, Hitlab ou
  Ventura), o ano, o período (o ano ou um trimestre, pela coluna T) e a
  visão (cliente, marca ou job). O cliente e a marca são os do cadastro
  quando o de-para achou; senão, o texto da planilha. O job sem cliente ou sem
  marca entra num grupo próprio, para o total ser o mesmo nas três visões.
- **O fee é o da planilha, por dentro:** ela supõe que a receita menos o
  imposto já traz o fee e o separa com o percentual de cada job, que a carga
  traz da coluna logo depois de "FEE LÍQUIDO" (`historico_jobs.fee_percentual`):
  12% na California e na Go Crazy, 15% na CCH, na Hitlab e na Ventura, e 13% em
  alguns jobs de 2021 a 2023. Não é o honorário orçado: as planilhas internas
  somam o honorário por fora (custo de 100 com 12% dá 112), e a planilha
  financeira aplica o fee sobre toda a receita líquida, que pode incluir margem.
  Na tela, a coluna se chama "Fee (planilha)", com essa dica. Vale só para o
  histórico.
- **Cada job soma tudo o que é dele no histórico, em qualquer data,** como as
  colunas das abas Res. Jobs. O job que aparece em mais de uma aba fica na mais
  nova (a do ano em que a planilha o lista por último). Só o realizado: as
  previsões e as notas a emitir, que a planilha soma, não entram.
- **O custo do job é o Tipo CO,** como na DRE. A aba Res. Jobs CMH lista também
  investimentos como se fossem jobs e soma os débitos deles como custo: sete
  linhas de 2023 e 2024 com Tipo CMH DOC (R$ 2.201.119,99, o Investimento
  Doca) e CMH MK (R$ 344.768,28, a Makkna). No histórico eles ficam com custo
  zero no relatório dos jobs, e o valor aparece na DRE como "Investimento Doca"
  e "Makkna". **Decidido (Tiago, 26/10/2026):** "São investimentos internos
  mesmo, vamos fazer Fora (como está hoje), com esta na DRE."
- **Onde as abas fogem da regra (documentado, não se reproduz):** a CCH de 2025
  calcula o resultado sem o imposto e o fee sobre a receita contada duas vezes
  (a soma das contas mais o TOTAL RECEITA); a CCH de 2026 também conta a
  receita duas vezes no fee; as abas da Hitlab fazem o resultado só com
  algumas contas, e não com o TOTAL RECEITA e o TOTAL CO; e duas linhas da
  California estão em branco (a rentabilidade da linha 30 de 2024; o fee e a
  rentabilidade da linha 457 de 2025).
- A leitura é a função `historico_rentabilidade_jobs` (migration
  `20261026100011_historico_rentabilidade_dos_jobs.sql`), que confere admin e
  financeiro uma vez. A conta fica em
  `lib/historico-financeiro/rentabilidade.ts`.

### O faturamento dos jobs em Relatórios (A4, 26/10/2026)

**Decidido (Tiago, 26/10/2026):** a planilha usa "faturamento" em dois
sentidos — o valor das notas e o que entrou no banco (a aba "Fat por cliente"
soma o TOTAL RECEITA das abas Res. Jobs, a receita da rentabilidade). Entre
três leituras (as notas do job; a aba "Fat por cliente"; as notas pela data de
emissão), o Tiago escolheu a das notas do job, o par do Faturamento de Jobs do
sistema. O histórico não tem o valor contratado do job, então a comparação é o
faturado com o recebido:

| Coluna | De onde vem |
|---|---|
| Notas | as notas emitidas do job nas abas de Faturamento (as canceladas e as previsões não entram no histórico) |
| Faturado | o valor dessas notas, em qualquer data |
| Recebido | as notas com data de recebimento na planilha |
| A receber | as notas sem essa data |
| Situação (só na visão por job) | Recebido, Parcial, A receber ou Sem nota |
| Período | o ano e o trimestre do job (a aba Res. Jobs e a coluna T) |

- **Onde:** Relatórios › "Faturamento dos jobs do histórico"
  (`/relatorios/faturamento-historico`), cartão só para admin e financeiro,
  com os filtros da rentabilidade (empresa, ano, período e visão por cliente,
  marca ou job), que agora moram em `app/(app)/relatorios/_historico/jobs.ts`.
- **O job sem nota entra com zero e a situação "Sem nota",** para o total de
  jobs ser o mesmo da rentabilidade: 51 dos 634 jobs da California em 2025,
  36 deles sem receita nem custo no histórico.
- **O recebimento é o que a planilha registra,** na versão da carga
  (25/10/2026): a nota emitida até 30/06/2026 e recebida depois aparece como
  recebida (R$ 282.715,12 nos jobs da California de 2025). Não é o banco: nos
  jobs da California de 2025, as notas recebidas até 30/06/2026 somam
  R$ 89.989.740,52 e a receita do Tipo REC, R$ 86.063.648,05. Os dois batem em
  544 dos 634 jobs; em 82, a nota está recebida e o banco do job tem
  R$ 4.024.261,90 a menos, e em 8 o banco tem R$ 98.169,97 a mais (o Tiago
  viu a diferença antes de escolher).
- A leitura é a função `historico_faturamento_jobs` (migration
  `20261026100012_historico_faturamento_dos_jobs.sql`), que confere admin e
  financeiro uma vez e leva cerca de 30 ms. A situação e as somas ficam em
  `lib/historico-financeiro/faturamento.ts`.

#### A visão por CNPJ, padrão do relatório (26/10/2026)

**Decidido (Tiago, 26/10/2026):** "Quero os dois. E quero que a visão padrão
seja a de relatório por CNPJ de forma equivalente à planilha." As visões por
job agrupam pela empresa do job, não pelo CNPJ que emitiu a nota. A CCH e a
Hitlab emitem também pelo CNPJ da California, e a CCH pela Go Crazy. Por isso
o relatório ganhou:
- **A visão "CNPJ", padrão:** uma linha por emissor, que é uma aba de
  Faturamento da planilha: California Salvador, Fortaleza e SP; Go Crazy,
  Santo André e SP; Hitlab Salvador. Cada linha traz o valor emitido em cada
  mês, o faturado, o recebido e o a receber do ano. As respostas do Tiago:
  - a nota cai no mês da **data de emissão**;
  - as notas **sem job e de distribuição de lucro entram no total**, com o
    valor marcado à parte; as canceladas ficam fora;
  - o CNPJ abre a **lista das notas** dele no ano, como a aba (NF, job,
    cliente, emissão, vencimento, recebimento, valor e impostos).
- **O filtro "Emissor"** nas visões por cliente, marca e job: só os jobs com
  nota daquele CNPJ, e só as notas dele.
- A leitura é a função `historico_faturamento_notas`, e
  `historico_faturamento_jobs` passou a trazer as somas de cada job por
  emissor (migration `20261026100013_historico_faturamento_por_cnpj.sql`). A
  conta fica em `montarPorCnpj` e `jobsDoEmissor`, em
  `lib/historico-financeiro/faturamento.ts`.

### A DRE consolidada em Relatórios (30/11/2026)

- **Onde:** Relatórios › "DRE consolidada do histórico"
  (`/relatorios/consolidada-historico`), cartão só para admin e financeiro.
  Escolhe-se o ano, o período (o ano ou um trimestre) e "Só realizado / Com
  previsões"; o fechamento lê com previsões.
- **O que é:** a soma das DREs das empresas (Tiago, 23/11/2026: "nada mais do
  que a soma das partes"). Cada coluna é a DRE do histórico da California, da
  CCH, da Hitlab e da Ventura, linha a linha, e o Total soma as quatro. A
  linha que só uma empresa tem (o Doca e a Makkna da CCH) fica vazia nas
  outras.
- **Até onde vai (Tiago, 30/11/2026, a versão híbrida):** o total vai até o
  lucro líquido, o corte da consolidada do Fechamento (aba "DRE Califa + CCH
  + Hit + Vet", linha 187, "LUCRO LÍQUIDO APÓS INVESTIMENTOS"). Um botão
  expande o que vem abaixo do lucro líquido em cada DRE, até o reinvestimento
  no caixa (distribuição de lucro, empréstimos às outras empresas, mútuo e
  provisão), **sem total**: o empréstimo de uma empresa à outra repete o
  resultado da outra, e a soma contaria o mesmo dinheiro duas vezes (no 3T de
  2026, o "Empréstimo à Ventura" da California, −R$ 161.017,15, é o lucro
  líquido da Ventura). Somar o reinvestimento pediria eliminar os empréstimos
  entre as empresas, uma regra que nem a planilha nem o sistema têm.
- **De onde sai:** as mesmas somas da DRE do histórico (`historico_dre`, uma
  leitura por ano); a conta fica em `montarConsolidada`, em
  `lib/historico-financeiro/consolidada.ts`, sobre `montarDre`. Sem migration.
- **Conferido em 30/11/2026 (3T de 2026, com previsões, a produção pela
  tela):** lucro líquido de R$ 2.944.073,96 na California, R$ 648.015,44 na
  CCH, R$ 1.972.464,99 na Hitlab e −R$ 161.017,15 na Ventura, iguais à DRE do
  histórico de cada empresa; total de R$ 5.403.537,24. A linha 187 do
  Fechamento de 30/11 dá R$ 5.635.280,40: os R$ 231.743,16 de diferença são
  a DIV-054 (a consolidada da planilha monta a CCH e a California pelo
  regional, e inverte a receita da Ventura), com a DIV-055, a DIV-056, a
  DIV-057 e a DIV-058 dentro dela. Por empresa: California −R$ 945,15, CCH
  +R$ 266.388,30, Hitlab igual, Ventura −R$ 33.700,00 (somadas, um centavo
  abaixo do total, de frações das células da planilha).

### Os relatórios do Fechamento em Relatórios (30/11/2026)

> **Desde 08/12/2026 (decisão 303):** estes relatórios, a DRE do histórico, a consolidada e o Resultado por regional viraram abas de uma tela só, a DRE; o Faturamento dos jobs do histórico virou a aba Notas por CNPJ do Faturamento; e a Rentabilidade dos jobs do histórico entrou na Rentabilidade, junto com os jobs do sistema.

Pedido: os relatórios que a planilha de Fechamento usa para fechar o
trimestre. O Tiago aprovou o protótipo (página privada "Relatórios do
Fechamento", 30/11/2026) com as opções recomendadas: "Seguir as
recomendadas". São cinco cartões em Relatórios, depois da DRE consolidada,
nesta ordem, só para admin e financeiro, com ano, período e "Só realizado /
Com previsões":

| Relatório | Endereço | O que mostra (como o Fechamento) |
|---|---|---|
| Consolidada por regional | `/relatorios/consolidada-regional-historico` | As linhas do Resultado por regional com as colunas NE, NO, SP, SS, RJ, Agency, Doca, Hitlab, Ventura e o Total (aba "DRE Califa + CCH + Hit + Vet", linhas 130 a 187) |
| Faturamento por serviço | `/relatorios/servicos-historico` | Faturamento, imposto sem o benefício, custo, resultado e margem de Ativação/Conteúdo, Mídia, Always On e Fee, por regional (linhas 133 a 155) |
| Imposto e benefício por regional | `/relatorios/imposto-historico` | Faturamento, imposto teórico, benefício do ISS e do PERSE e imposto pago, com o percentual (linhas 138 e 174) |
| SG&A por regional | `/relatorios/sga-historico` | Gastos fixos próprios da regional e gerais rateados (linhas 156 a 170) |
| Projetos proprietários | `/relatorios/projetos-historico` | Um projeto por linha: a Copa inteira, cada job da CCH, com o trimestre, a divisão e o resultado (linhas 182 a 186 e 194 a 197) |

**As regras escolhidas:**

- **Colunas como o Fechamento.** A Hitlab e a Ventura não têm regional: cada
  uma é uma coluna, com as mesmas linhas, e o Total fecha com a DRE
  consolidada no lucro após investimento.
- **Rateio da California como o Fechamento:** a despesa de marketing, a
  administrativa, a comercial, a receita financeira e os juros vão pelo
  percentual do ano, mesmo com regional (`peloPercentual` em
  `EMPRESAS_DO_REGIONAL`). Vale também para o Resultado por regional (acima).
- **Imposto da Hitlab e da Ventura como o Fechamento:** a Hitlab pela
  alíquota de cada job na planilha (a coluna IMPOSTO ÷ a TOTAL RECEITA das
  abas Res. Jobs HTLB, que as linhas 139 a 142 de 2025 e 2026 somam); a
  Ventura pelo imposto pago. O benefício é o teórico menos o pago, e o lucro
  não muda. Em 2024, o Fechamento usa o imposto pago também na Hitlab; o
  sistema usa a alíquota da planilha em todos os anos.
- **Serviço:** a coluna SERV. das abas Res. Jobs, com o texto de cada empresa
  num serviço só (Atv/Cont e CONT; Mídia e MÍDIA; AON; Fee e FEE). Outro
  texto, ou lançamento sem job, fica em "Sem serviço". Os serviços fecham no
  centavo com as linhas de cima, coluna a coluna.
- **SG&A:** próprio é o lançamento com a regional; rateado, o TD. Com a regra
  acima, a California não tem marketing, administrativa nem comercial
  próprios.
- **Um agrupamento só (Tiago, 08/12/2026):** a consolidada por regional (e o
  Resultado por regional) mostrava "Gastos fixos da regional" só com o custo
  fixo e o pessoal, e o SG&A, com o marketing, a administrativa e a comercial
  próprios também: a mesma linha com dois valores (Agency em 2025:
  R$ 2.938.801,18 × R$ 3.014.839,31). A planilha agrupa como o SG&A: na
  consolidada do Fechamento, `L79 = SUM(L80:L81)+L93+L94+L95` (o mesmo nas
  linhas 157 a 162 de 2026), e na DRE CMH Regional, a linha 155 soma a
  "DESPESA ADM REGIONAL". Agora o marketing, a administrativa e a comercial
  com regional entram nos gastos fixos da regional, e o TD deles nos gerais,
  com "(rateio)" no rótulo; o SG&A lê as mesmas linhas
  (`MODELOS_DO_REGIONAL` em `lib/historico-financeiro/regional.ts`). O lucro
  não muda. Conferido em 08/12 com o Fechamento de 05/12 (2025, 1T e 2T): os
  gastos fixos da regional batem em NE, SP, Doca e Hitlab do 1T; na Agency,
  R$ 0,05 de frações. A Hitlab do 2T ao 4T de 2025 difere pela DIV-081.
- **Projetos:** o imposto é o teórico, e o benefício, a parte do benefício do
  trimestre que cabe ao faturamento do projeto (a mesma do bloco de projetos
  do Resultado por regional).

**De onde sai:** a função `historico_fechamento` (migration
`20261130980005_historico_fechamento.sql`), igual a `historico_regional`
com o serviço e o nome do job que a planilha não divide, e o imposto pela
alíquota da planilha; a coluna nova `historico_jobs.imposto_planilha_percentual`
(migration `20261130980004_historico_imposto_da_planilha_por_job.sql`, que a
preenche nas cargas ativas pelos jobs das abas Res. Jobs HTLB da planilha de
29/11 e passa a gravá-la nas próximas cargas). A conta fica em
`lib/historico-financeiro/fechamento.ts`, sobre `montarRegional`.

**Conferido em 30/11/2026 (3T de 2026, com previsões, a produção pela
tela):** o lucro após investimento é R$ 72.651,78 no NE, R$ 906.743,38 no
NO, R$ 141.970,74 no SP, R$ 954.588,50 no SS, R$ 868.119,56 no RJ,
−R$ 337.295,88 na Agency, R$ 985.311,32 na Doca, R$ 1.972.464,99 na Hitlab e
−R$ 161.017,15 na Ventura; Total R$ 5.403.537,24. Contra a linha 187 do
Fechamento de 30/11: NE igual; NO, SP e SS a menos de R$ 0,03 (frações de
centavo da planilha); RJ +R$ 945,13 no sistema (DIV-057); Agency e Doca, as
diferenças da CCH da DIV-054 (DIV-055, DIV-058 e a receita financeira);
Hitlab igual; Ventura +R$ 33.700,00 (DIV-054). O imposto teórico da Hitlab é
R$ 1.230.261,12, igual ao Fechamento. O SG&A bate com a linha 156 em todas
as colunas, menos a Agency e a Doca (DIV-058). Os projetos do 1T (CCH) e do
2T (Copa) diferem pelo imposto e o benefício digitados na planilha (tabela
"Onde a planilha não segue a regra", acima).

## O pipeline (E1, E2 e E3)

Código em `lib/historico-financeiro/` (regras puras, com teste) e
`scripts/historico-financeiro/` (como rodar está no `README.md` da pasta).

- **E1 — extração** (`extrair.ts`): o .xlsx vira um CSV por aba, com o valor
  que a planilha mostrava e a linha de origem, mais um manifesto com o SHA-256
  do arquivo e as contagens. Leitura em fluxo, sem dependência nova: as 82 abas
  saem em cerca de 10 segundos.
- **E2 — padronização** (`padronizar.ts`): movimentos, previsões, notas e jobs
  num formato único, a carga de cada linha, a lista de pendências das cargas
  que vão ao banco (a primeira e o 3T), com a carga de cada pendência, e as
  propostas de de-para (plano de contas, cliente, marca, serviço e regional).
- **Revisão** (`revisao.ts`): um .xlsx com uma aba por assunto e a coluna "Sua
  decisão"; vazia, vale a proposta.
- **Aprovação do de-para** (`aprovar-depara.ts`): leva as propostas para a
  pasta do de-para aprovado; a padronização usa essa pasta quando ela é
  passada como terceiro argumento.
- **E3 — validação** (`validar.ts`): refaz cada SUMIFS das abas DRE, DRE CMH,
  DRE HIT, DRE Ventura, DRE Doca e das Gerencial sobre o bruto e sobre o
  padronizado (`lib/historico-financeiro/formulas.ts`, com o critério como o
  Google Sheets aplica: sem diferença de maiúscula, com curinga, espaço
  contando, célula vazia valendo zero) e compara com o valor da planilha. No
  rateio, a soma do TD vezes o percentual da célula da aba também se refaz. As
  linhas de receita das Gerencial somam as abas de resultado e ficam fora (regra
  9). A E3 também confere o movimento e o saldo de cada conta mês a mês e o
  faturamento por aba e mês. Diferença entre o bruto e o padronizado só passa
  se for explicada: conta fora (D2), linha separada pela padronização ou espaço
  sobrando no texto.

A planilha tem dado pessoal. Planilha, CSVs e revisão ficam em
`tmp/historico-planilha/`, fora do git; o código e esta decisão não têm dado
da planilha, só contagens.

## Conferido em 25/10/2026

- **E1:** as 82 abas saíram com as mesmas linhas, colunas e fórmulas do
  conversor usado na análise, e 4,6 milhões de células iguais (só as caixas de
  seleção passaram de 1/0 para TRUE/FALSE).
- **E2:** em todas as abas de conta, as linhas lidas fecham com as
  classificadas; nove células da aba DRE de 2026 (receita, custo operacional e
  pessoal, em três contas) saem iguais até o centavo do padronizado; das linhas
  de job da primeira carga, só 3 ficaram sem job.
- **Contagens:** cerca de 110 mil movimentos realizados (56,7 mil na primeira
  carga), 3 mil previsões, 6,8 mil notas (3,2 mil emitidas na primeira carga),
  3,6 mil jobs nas abas de 2021 a 2027. Com o de-para aprovado e as respostas
  da noite, sobram 20 pendências na primeira carga: 12 notas cujo job não está
  em nenhuma aba de resultado, 3 lançamentos de job antigo, 2 datas inválidas,
  2 jobs repetidos com dados diferentes e 1 Tipo sem grupo.
- **E3, DRE de 2023 a 2026:** 8.808 células com SUMIFS. 8.783 batem nas três
  fontes (planilha, bruto e padronizado). 3 diferem no padronizado por linhas
  que a padronização separou (a data "0204" do Fundo Fixo e um lançamento de
  valor que não fecha), 6 por espaço sobrando no Tipo ou no Jobs — a DRE da
  planilha deixa esses lançamentos de fora e o histórico os soma —, e 16 são
  fórmulas quebradas (`#REF!`) na própria DRE da CMH.
- **E3, Gerencial de 2023 a 2026:** 1.954 células com SUMIFS. 1.783 batem nas
  três fontes, rateio incluído. 166 somam as abas de resultado (receita por
  job) e ficam fora. 4 somam outra célula da aba (o imobilizado do 1T 2025) e
  não se refazem. 1 difere por espaço sobrando no Tipo. Foi a Gerencial que
  mostrou a regional das contas XP na coluna "Int." (regra 12), que a
  padronização não lia.
- **E3, saldos e faturamento:** de janeiro de 2023 a setembro de 2026, nenhum
  mês de nenhuma conta tem movimento diferente entre planilha e padronizado, o
  saldo da planilha encadeia mês a mês com o movimento padronizado, e nenhum
  mês de faturamento difere.

## Conferido em 26/10/2026 (A1)

- **Carga pequena:** a BB California de janeiro de 2023 (510 movimentos, 14
  notas, 90 jobs, 40 linhas de rateio e 2 saldos) entrou pela tela com as
  somas do pacote. Toda ligação que o pacote propõe virou id: nos movimentos,
  450 com empresa e plano de contas e 279 com regional; nos jobs, 74
  clientes, 60 marcas, 89 serviços e 67 regionais. A Urbia ficou como texto.
- **Refeita e desfeita:** carregada de novo, substituiu a anterior, que ficou
  sem linhas. Desfeita, as linhas saíram e o registro ficou.
- **Recusa e descarte:** uma parte com movimento fora do período foi recusada
  pelo banco, e a carga incompleta foi descartada pela tela.
- **Acesso:** um usuário GP não vê as cargas e não consegue começar uma.
- As três cargas de teste ficaram registradas (substituída, desfeita e
  descartada), e as tabelas do histórico estão vazias.
- O saldo da planilha no fim de janeiro de 2023 (2.837.431,76) fica 1
  centavo abaixo do de abertura somado ao movimento (2.837.431,77): é
  arredondamento da planilha. A A3 parte do saldo de abertura e soma os
  movimentos.

## Conferido em 26/10/2026 (A2)

- **As contas novas**, criadas pela tela de cadastro, como as outras: saldo
  inicial 0 em 01/10/2026, porque o saldo de 30/09 entra na virada (B3), e
  empresa contábil California.
  - **Fundo Fixo California:** tipo caixa, com "Fundo fixo" no lugar do banco.
  - **BB Americas:** conta corrente do Banco do Brasil Americas. A planilha a
    soma na DRE da California e na da CMH, e as duas são do CNPJ da
    California.
- **A carga:** a 1ª carga entrou pela tela em 44 segundos, pela sessão do
  Tiago: 56.713 movimentos (soma −3.445.279,56) em 11 contas, 3.222 notas
  (soma 306.317.111,97), 3.586 jobs, 40 linhas de rateio e 331 saldos. As
  somas e as contagens são as do pacote, conferidas pelo banco ao concluir.
- **Mês a mês, igual ao pacote:** o movimento de cada conta em cada mês (312
  grupos) e o faturamento de cada aba em cada mês (122 grupos) saem do banco
  iguais aos do pacote, conferidos por soma de verificação.
- **Ligações com o cadastro:** toda ligação que o pacote propõe virou id —
  nos movimentos, 55.610 com empresa e plano de contas e 45.494 com
  regional; nos jobs, 2.961 clientes, 2.102 marcas, 3.567 serviços, 3.257
  regionais e os 80 jobs que existem no sistema.
- **Frações de centavo:** 1.358 linhas da planilha guardam frações de
  centavo (como 9.333,333333, um terço de 28 mil). O histórico guarda
  centavos, como o banco. O saldo de 30/06/2026 sai igual ao da planilha em 8
  das 11 contas. Na California Santander fica R$ 2,33 abaixo, e esse é
  exatamente o efeito das frações. Na Santander GoCrazy e na Paypal a
  diferença é de alguns centavos. É também por isso que o movimento mensal
  difere da E3 em centavos (no máximo R$ 0,11) em 59 dos 325 meses.
- **Rateio:** o custo fixo geral TD do 1T 2026 refeito do banco, com a tabela
  de rateio, dá −389.081,82; a planilha mostra −389.199,82. A diferença é
  R$ 118,02 pagos em julho com competência 1T 2026, que entram com a carga do
  3T, e 2 centavos de arredondamento. O relatório por competência de 2026 só
  fica completo com o 3T carregado.

## Conferido em 26/10/2026 (A3)

- **California Santander, março de 2024:** os cartões (saldo anterior
  154.514,54, créditos 6.587.639,25, débitos 4.283.324,54, saldo final
  2.458.829,25) são os da função, e o saldo da última das 1.273 linhas é o
  saldo final. A planilha mostra 154.515,25 e 2.458.830,07: a diferença são as
  frações de centavo (A2).
- **Fundo Fixo California, maio de 2025:** saldo anterior 6.350,33 e final
  7.385,50, iguais aos da planilha no fim de abril e de maio.
- **Junho de 2026:** 1.708 linhas e saldo final 123.667,81. A consulta leva
  0,19 s no servidor.
- **De junho a agosto de 2026:** o histórico vai até 31/07, com a nota de que a
  carga termina em 30/06 e a do saldo inicial de 01/08; os lançamentos de
  agosto vêm embaixo.
- **Antes do histórico** (BB GoCrazy em 2023): a faixa com os atalhos.
- **Filtro de período:** as setas levaram de outubro a junho de 2026 mês a
  mês, até o histórico. O voltar do navegador e os atalhos do histórico deixam
  as datas certas. A data escolhida no calendário aparece na hora. O seletor de
  data sem `value` (o do cadastro de conta) segue como antes.
- As abas Títulos e Conciliação automática não leem o histórico e seguem como
  estavam.

## Conferido em 26/10/2026 (A4, DRE do histórico)

`scripts/historico-financeiro/conferir-dre.ts` monta a DRE como a tela monta
e compara, linha a linha e trimestre a trimestre, com o total das abas DRE da
planilha (saída em `validacao/dre*.csv`).

- **Com tudo o que a planilha tem** (o padronizado inteiro, com as
  previsões), 2023 a 2025 batem nas quatro empresas, menos quatro células,
  todas explicadas pela planilha:
  - California 2024, perda, 3T: −40.000 digitados na fórmula, sem
    lançamento (DIV-010);
  - California 2024, despesa administrativa, 4T: R$ 147,10 de uma linha do
    Fundo Fixo que a padronização deixou de fora (E3) (DIV-011);
  - CMH 2023, custo tributário, 4T: a célula da Santander soma a coluna de
    crédito em vez da de débito; o histórico conta os R$ 58.426,48 (DIV-012);
  - Hitlab 2024, receita financeira, 3T: a planilha só soma o crédito; o
    histórico desconta R$ 389,63 de débito (DIV-013).
  Nos subtotais, além disso, só a posição da bonificação (o resultado líquido
  operacional da California em 2023, da CMH em 2023 e 2025 e da Hitlab em
  2025) (DIV-014) e o reinvestimento do ano da Hitlab, que a planilha deixa em
  zero (DIV-016).
- **2026**, além do que falta carregar, difere pela regra em: crédito
  negativo no custo tributário (R$ 10.250,24, que a planilha ignora) (DIV-006);
  créditos na distribuição de lucro (R$ 630.000 na Santander GoCrazy, que a
  planilha ignora) (DIV-001); a Santander GoCrazy, que a planilha deixa "n/a" no
  empréstimo à Hitlab (na 1ª carga, R$ 1.140.710 de custo da Hitlab pago por
  ela) (DIV-007); o mútuo na BB GoCrazy, que a planilha não soma (±350.000, sem
  efeito no reinvestimento) (DIV-008); e o total do ano da CMH, que na planilha
  não soma os trimestres (DIV-009). Ficam também os espaços sobrando (DIV-015) e
  a linha excluída que a E3 já apontava.

  ⚠️ **Os R$ 630.000 da distribuição de lucro (2026-11-02).** Na planilha de
  01/11, a diferença é de R$ 630.000: as seis entradas de maio a outubro na
  Santander GoCrazy (R$ 540.000, já nas cargas) e a de 01/11 (R$ 90.000, fora
  das cargas). Não são os R$ 630.000 que entraram de abril a outubro nas duas
  contas, porque a entrada de abril foi para a BB GoCrazy, que a planilha soma.
  A explicação e a prova estão na DIV-001 de `docs/divergencias-sistema-planilha.md`.
- **A tela hoje (1ª carga)** fica abaixo da planilha porque a carga vai de
  01/01/2023 a 30/06/2026 e não tem as previsões. Receita e lucro líquido da
  California, em milhões:

  | Ano | Planilha | Tela (1ª carga) | Com o que está fora da janela | E com as previsões |
  |---|---|---|---|---|
  | 2023 | 40,81 · 6,21 | 40,16 · 5,62 | 40,73 · 6,18 | 40,81 · 6,21 |
  | 2024 | 68,81 · 13,57 | 68,54 · 13,43 | 68,54 · 13,43 | 68,81 · 13,57 |
  | 2025 | 89,31 · 12,20 | 86,06 · 9,55 | 87,18 · 10,39 | 89,31 · 12,20 |

  Fora da janela, em 2023, é sobretudo receita recebida antes de 2023 (R$
  0,57 milhão); em 2025, recebida no 3T de 2026 (R$ 1,06 milhão).
- **A tela confere com o script:** todos os valores da California 2025, da
  CCH 2023, da Hitlab 2024 e da Ventura 2026 iguais até o centavo (o script
  arredonda cada linha em centavos, como o banco). A função devolve nulo para
  quem não é admin nem financeiro (testada com um produtor). No celular, a
  tabela rola dentro da própria caixa. Typecheck, lint, build e os 10 testes
  de `dre.test.ts` limpos.

## Conferido em 26/10/2026 (A4, resultado por regional)

`scripts/historico-financeiro/conferir-regional.ts` compara, trimestre a
trimestre e regional a regional, as linhas em que a planilha e o histórico
seguem a mesma fonte (o custo fixo e o pessoal da regional e do TD, o
imobilizado e o PL) com as células das abas Gerencial.

- **California, 2023 a 2025:** com tudo o que a planilha tem, todas as
  células batem ou diferem em centavos (as frações de centavo), menos as das
  exceções já medidas (o TD ÷4).
- **CMH:** 2025 bate, menos duas células com R$ 73,75 cada: a planilha usa a
  coluna "Doc." da aba BB Go Crazy como regional da CMH, e três tarifas TD do
  1T (R$ 147,50) ficaram no histórico como documento, sem regional. Em 2023,
  no 1T e no 2T, a planilha não separa a regional e rateia todo o custo fixo e
  o pessoal; em 2024, o bloco do 1T lê o 2T, e o do 2T lê 2023.
- **2026:** a coluna BH da CMH soma por uma coluna que só existe em 2026 e que
  o histórico não guarda como regional (R$ 96.140,46 de pessoal por
  trimestre, em "Sem regional"); o imobilizado da CMH no 2T sai zerado na
  planilha; o resto é o que falta carregar e os espaços sobrando que a E3 já
  apontava.
- **A tela confere com o cálculo:** a California de 2025 (o ano) igual ao
  script até o centavo, com cada linha somando o total da DRE; a CCH de 2023
  com a Urbia; o 4T 2024 com as linhas próprias da linha 147. A função
  devolve nulo para um produtor. No celular, a tabela rola dentro da caixa.
  Typecheck, lint, build e os 63 testes da pasta limpos.

## Conferido em 26/10/2026 (A4, resultado por regional pelos jobs)

`scripts/historico-financeiro/conferir-regional.ts --fechamento` compara, com
o padronizado e as previsões (a mesma base da planilha), o faturamento, o
imposto teórico, o custo operacional e o benefício de cada regional e
trimestre com as abas "DRE Califa Regional" e "DRE CMH Regional" do
Fechamento. A soma dos movimentos repete a da função do banco.

- **California, 2023 a 2025:** 153 células batem e 54 diferem em centavos;
  as 17 restantes são as do benefício job a job (2T 2024, 2T a 4T 2025).
- **CCH, 2024 e 2025:** 68 batem e 12 em centavos. Em 2023, 18 batem e uma
  em centavos; as 21 restantes são as da tabela acima.
- **2026:** a Copa e os três jobs da CCH na regional do lançamento, o custo
  tributário do 1T que a DRE da planilha conta R$ 10.250,24 a menos, e o que
  o Fechamento traz depois da exportação de 25/10.
- **A carga:** refeita pela tela com o pacote novo (56.713 movimentos, 3.222
  notas, 3.586 jobs, conferidos com o pacote; a carga anterior ficou
  substituída). A tela da California de 2025 e a da CCH de 2024 batem até o
  centavo com o cálculo do script, linha a linha; o lucro após investimento é
  o lucro líquido da DRE do histórico (R$ 9.547.388,95 e −R$ 1.920.945,91), e
  o imposto teórico mais o benefício é o custo tributário. O resultado do 2T
  2026 tem só o que entrou no caixa até 30/06: R$ 35,5 milhões do faturamento
  desse trimestre vêm na carga do 3T (A5).
- A função leva 0,18 s no ano (0,13 s antes da divisão). A primeira versão,
  que abria a divisão uma vez por movimento, levava 0,36 s: a 100009 soma os
  movimentos por job antes, com a mesma resposta nas 1.774 linhas de 2023 a
  2026.
- Typecheck, lint e os 68 testes da pasta limpos.
- **Projetos proprietários** (mesmo dia): de 2023 a 2025 nada muda (não há
  projeto). Em 2026, com as previsões, o faturamento, o imposto e o custo das
  regionais e o faturamento e o custo dos projetos batem com o Fechamento no
  1T e no 2T, nas duas empresas; diferem só o imposto e o benefício digitados
  da tabela acima, e o benefício do 1T, pelo custo tributário que a DRE da
  planilha conta R$ 10.250,24 a menos. Na tela, a California do 2T 2026, a CCH
  do 1T 2026, a California de 2025 e a CCH de 2024 batem linha a linha com o
  cálculo do script, e a última linha fecha com a DRE do histórico em todos os
  trimestres de 2023 a 2026 (a diferença do 1T 2024 é a perda da FitDance, que
  o relatório soma e a DRE põe depois do lucro). 72 testes.
- **"NE" e "SP" da CMH na Doca e na Agency** (mesmo dia): de 2023 a 2025 a
  conferência com a DRE regional do Fechamento não muda. Saem de "Sem
  regional" R$ 122.952,46 de pessoal da CMH marcados SP no 1T 2023 (vão para a
  Agency; nesse trimestre a Gerencial 23 CMH não separa a regional), R$ 65,40
  de despesa administrativa de 2024 (Doca) e, em 2026, o faturamento do
  Festival de Gastronomia (R$ 484.481,70, Doca). A Gerencial 26 deixa fora da
  Agency R$ 7.000,00 de pessoal da CMH marcados SP no 4T 2026; o histórico os
  põe na Agency. 69 testes.

## Conferido em 26/10/2026 (A4, rentabilidade dos jobs)

`scripts/historico-financeiro/conferir-rentabilidade.ts` compara, job a job,
as seis colunas de cada linha das abas Res. Jobs (a da aba mais nova do job)
com a conta do histórico. Com o padronizado, as previsões e as notas a emitir
(a mesma base da planilha), de 2023 a 2025:

| Aba | Receita | Imposto | Custo | Resultado | Rentabilidade |
|---|---|---|---|---|---|
| California 2023 | 364/364 | 362/364 | 364/364 | 362/364 | 362/364 |
| California 2024 | 450/450 | 450/450 | 450/450 | 450/450 | 449/450 |
| California 2025 | 588/588 | 585/588 | 587/588 | 585/588 | 584/588 |
| Go Crazy 2024 e 2025 | 63/63 | 61/63 | 63/63 | 61/63 | 61/63 |
| CCH 2023 e 2024 | 261/261 | 256/261 | 254/261 | 249/261 | 249/261 |

Os jobs que diferem são os da lista acima: as notas que o histórico liga ao job
e a planilha não soma (nome diferente), os investimentos da CCH e as linhas em
branco. A CCH de 2025 bate na receita (108/108), no imposto (98) e no custo
(108), e não no resultado, pela fórmula dela. "Batem" inclui os centavos das
frações da planilha.

## Conferido em 26/10/2026 (A4, faturamento dos jobs)

As abas Res. Jobs não têm coluna de faturado. A coluna IMPOSTO de cada job
soma, por SUMIFS, o Total Impostos das abas de Faturamento cujo JOB é o nome
do job. `scripts/historico-financeiro/conferir-faturamento.ts` refaz esse
SUMIFS em cada linha de job de 2023 a 2026, com as mesmas abas e o mesmo
critério. No lugar do Total Impostos, soma o Valor das notas emitidas no
período da carga (o faturado) e o das que têm data de recebimento (o
recebido), e compara com as notas do pacote:

| Aba | Notas | Faturado | Recebido |
|---|---|---|---|
| California 2023 | 362/364 | 362/364 | 362/364 |
| California 2024 | 450/450 | 450/450 | 450/450 |
| California 2025 | 586/588 | 586/588 | 586/588 |
| California 2026 | 634/635 | 634/635 | 634/635 |
| Go Crazy 2024 a 2026 | 93/94 | 93/94 | 93/94 |
| CCH 2023 a 2026 | 507/524 | 507/524 | 513/524 |
| Hitlab 2024 a 2026 | 54/55 | 54/55 | 54/55 |
| Ventura 2026 | 2/2 | 2/2 | 2/2 |

Os 24 jobs que diferem, de 2.712, são os mesmos motivos do imposto na
rentabilidade:
- **19 jobs:** o histórico liga ao job uma nota de uma aba de Faturamento que
  a fórmula dele não soma. Quase todos são da CCH faturados pelo CNPJ da Go
  Crazy, que a coluna IMPOSTO da CMH não olha.
- **4 jobs:** o JOB da nota tem espaço sobrando ou acento diferente. O SUMIFS
  conta essa diferença; o histórico apara o texto.
- **1 job:** o mesmo nome está na aba da CCH e na da California. A planilha
  soma as mesmas duas notas nas duas linhas; o histórico as liga a um job só.

Uma linha da Hitlab de 2024 não tem a fórmula.

- **Na tela**, os totais são os das notas do pacote. Na California de 2025:
  634 jobs, 865 notas, R$ 92.542.399,09 faturados, R$ 90.272.455,64
  recebidos e R$ 2.269.943,45 a receber, com 570 jobs recebidos, 10 parciais,
  3 a receber e 51 sem nota. Na CCH de 2024: 166 jobs, 184 notas e
  R$ 6.250.984,77 faturados.
- **Somas e acesso:** a soma das linhas fecha com o total nas três visões e
  num trimestre (2T de 2025). Para um usuário produtor, a função devolve nulo.
- **Ambiente:** sem erro no console nem no servidor, e build OK.

## Conferido em 26/10/2026 (A4, faturamento por CNPJ)

- **Por CNPJ e mês:** em 2025, os 41 valores da tela são iguais à soma das
  notas emitidas no banco. O faturamento de cada aba em cada mês já batia
  entre a planilha e o padronizado (E3) e entre o pacote e o banco (A2).
- **Lista e filtro:** a lista da aba Go Crazy de 2025 traz as 85 notas (58 de
  job, 25 de distribuição de lucro e 2 sem job), com os mesmos totais da
  linha. O filtro do emissor Go Crazy na CCH de 2025 dá os 7 jobs, com
  R$ 1.723.000,00 faturados e R$ 1.276.400,00 recebidos, como o banco.
- **Visões por job:** os totais sem filtro não mudaram.
- **Ambiente:** sem erro no console nem no servidor, e build OK.

## Conferido em 26/10/2026 (A5, o 3T na versão de 25/10, sem carga)

- **O limite do Ano Comp.:** em toda a planilha a coluna tem até 6
  caracteres. Só duas linhas do 3T da Conta California BB trazem uma anotação
  de 26 caracteres digitada nela. O contrato do pacote
  (`lib/historico-financeiro/pacote.ts`) aceitava 20 e passa a aceitar 120,
  como a coluna "DRE extra". O banco guarda `text` sem limite, então não houve
  migration. A tela de carga só aceita o pacote do 3T depois do deploy desse
  contrato.
- **E1:** as 82 abas saíram idênticas, byte a byte. Só o manifesto muda, pela
  hora da extração.
- **E2:** movimentos, notas, jobs, previsões e propostas de de-para saíram
  idênticos aos de antes, e os textos sem de-para aprovado são os mesmos 191.
  A lista de pendências ganhou a coluna da carga e passou a cobrir o 3T: 16 da
  1ª carga, 9 do 3T e 4 sem carga (as dos jobs e as de data). As 20 de antes
  são as mesmas (16 + 4).
- **E3:** idêntica à de 25/10, que já cobria 2026 inteiro. Só no 3T:
  - Das 610 células das abas DRE e Gerencial com critério do 3T 2026, 608
    batem. A linha "Empréstimo a CMH" do 3T na DRE da California soma
    R$ 9.759,00 a mais no histórico: é um lançamento com espaço sobrando no
    texto, que o SUMIFS da planilha deixa de fora (DIV-015). A linha FIT do 3T na DRE CMH
    é um `#REF!` da própria planilha.
  - Os saldos de julho a setembro (30 contas × mês) batem e encadeiam.
  - O faturamento (14 abas × mês) bate, com 2 centavos de fração na Go Crazy
    St André em julho.
- **O pacote do 3T** (`cargas/3t-2026.json`, 4,3 MB): 7.325 movimentos (soma
  R$ 9.203.359,58), 385 notas (R$ 44.639.771,23), 3.586 jobs, 40 linhas de
  rateio e 41 saldos. Foi conferido pelo contrato, como a tela e o servidor
  conferem, e não foi carregado.
- **O período já carregado não muda:** o pacote da 1ª carga refeito agora é
  idêntico, tabela por tabela, ao que está no banco.
- **As 9 pendências do 3T são de um job só:** um nome de job do 3T de 2026 que
  não está em nenhuma aba Res. Jobs da versão de 25/10. Ele aparece em 8
  lançamentos da Conta Santander Califórnia (R$ 43.216,48) e em 1 nota da aba
  Faturamento California (R$ 31.876,48). Corrige-se na planilha. Se o 3T for
  carregado assim, os lançamentos e a nota entram sem job.

## Conferido em 27/10/2026 (A5, a carga do 3T)

- **A carga:** o pacote do 3T entrou pela tela, pela sessão do Tiago, a
  pedido dele ("Sim, carregue o 3T pela tela agora"), em 6 segundos:
  7.325 movimentos (R$ 9.203.359,58), 385 notas (R$ 44.639.771,23), 3.586
  jobs, 41 saldos e 40 linhas de rateio. O banco conferiu com o pacote ao
  concluir. A carga "3T 2026" ficou ativa ao lado da 1ª carga, que não mudou.
- **Mês a mês:** os 26 grupos de conta por mês (julho a setembro) saem do
  banco iguais aos do pacote.
- **Telas:** os quatro relatórios do histórico abrem em 2026 sem erro, e a
  cobertura vai até 30/09/2026. Na DRE da California de 2026, o 3º trimestre
  tem R$ 8.647.743,05 de receita. A coluna do 4º trimestre mostra o que já
  tinha competência do 4T e foi lançado até 30/09: R$ 5.364.811,56 de receita
  e R$ 1.542.869,99 de custo operacional. No Extrato da BB California, agosto
  mostra as 136 linhas do histórico.
- **O que ainda não aparece:** o Extrato mostra o histórico só antes da data
  do saldo inicial da conta (01/08 na California Santander, 11/09 em oito
  contas). O fim do 3T aparece quando o saldo inicial passar para 01/10.

## Saldo inicial das contas correntes em 01/10 (A5, 27/10/2026)

- **A aplicação automática é conta à parte.** Os extratos de outubro mostram
  a conta corrente em R$ 0,00 todo dia nas duas contas mais movimentadas: o
  banco aplica o que sobra (Rende Fácil no BB, ContaMax na Santander), e a
  planilha soma a aplicação no saldo da conta. **Decidido (Tiago, 27/10/2026,
  na sessão bifurcada):** "Ok, concordo com a recomendação vamos fazer as duas
  contas para ter as contas de aplicação."
  - Cada aplicação e cada resgate do extrato vira transferência entre a
    corrente e a aplicação, por regra, e o rendimento entra na aplicação como
    receita financeira (RF).
  - A conta corrente começa em 01/10 com R$ 0,00, como o banco.
  - A aplicação começa com o saldo de 30/09, conferido com o extrato dela.
- **Conta bancária e conciliação passaram para o Tiago** ("Eu tomei frente da
  conta bancaria e conciliação, então isso passa por mim mesmo"). Antes eram
  da frente do Antonio.
- **BB California:** a data do saldo inicial foi de 11/09 para 01/10 pela tela
  de contas bancárias, com R$ 0,00.
- **California Santander:** a tela não deixa mudar o saldo inicial de conta
  com lançamento, e esta tem 25 baixas de PP. Por isso a mudança foi pela
  migration `20261027100001`: de R$ 100.000,00 em 01/08 para R$ 0,00 em 01/10.
  Ela é destrutiva e foi confirmada pelo Tiago ("a California Santander
  direto no banco por causa da trava"). As 8 baixas de agosto e setembro
  ficaram antes do início, e estão no histórico. A troca está na auditoria,
  como a edição pela tela.
- **Conferido no Extrato:** em setembro, as duas contas mostram o histórico
  com "A conta começa no sistema em 01/10/2026". O saldo final de setembro dá
  R$ 132.975,94 no BB, igual à planilha, e R$ 14.645,67 na Santander, contra
  R$ 14.648,11 na planilha. Os R$ 2,44 são as frações de centavo que a
  planilha guarda e o histórico arredonda. Outubro começa em R$ 0,00.

### As contas de aplicação e as contas da Hitlab e da Go Crazy (27/10/2026)

Com os extratos das aplicações que o Tiago mandou (PDF da Santander, do BB
e da Hitlab; xlsx da Go Crazy), autorizado por ele: "Pode criar as 4 contas
de aplicação com o saldo do extrato em 01/10, ajustar a Santander GoCrazy e
a BB California pela tela e a Santander Hitlab por migration".

| Conta de investimento (nova, pela tela) | Saldo em 01/10 (extrato de 30/09) | Planilha em 30/09 |
|---|---|---|
| Santander ContaMax California | R$ 14.648,13 | R$ 14.648,11 |
| BB Rende Fácil California | R$ 132.975,94 | R$ 132.975,94 |
| Santander ContaMax Hitlab | R$ 32.827,98 | R$ 32.827,98 |
| Santander ContaMax GoCrazy | R$ 68.516,98 | R$ 68.516,98 |

- A planilha soma a aplicação no saldo da conta, e a conta corrente fecha
  30/09 em R$ 0,00 nas quatro: o saldo da planilha é o da aplicação. Na
  California Santander, o sistema começa R$ 0,02 acima da planilha (vale o
  extrato).
- As contas de investimento ficam sem agência e conta: o extrato OFX é o da
  conta corrente (as linhas "APLICACAO CONTAMAX" e "RESGATE CONTAMAX
  AUTOMATICO" vêm nele), e com o número repetido o arquivo casaria com duas
  contas.
- **Santander GoCrazy:** começa em 01/10 com R$ 0,00 (era 11/09), pela tela,
  com a agência e a conta do extrato.
- **Santander Hitlab:** agência e conta do extrato, pela tela; a data foi
  de 11/09 para 01/10 pela migration `20261027100006` (destrutiva,
  confirmada), porque a conta tem 5 baixas de PP, todas de 14/10, que
  continuam somando.
- **BB California:** agência e conta do extrato, pela tela.
- Conferido: cada extrato OFX que temos casa com uma conta só pela regra da
  importação (`arquivoEhDaConta`), e a Conciliação mostra as quatro contas de
  investimento com o saldo da tabela.
- **Falta o outubro da Hitlab:** vieram só setembro da conta e da aplicação.
  A Go Crazy está completa (extrato de 30/09 a 27/10 e aplicação de setembro
  e outubro, que bate linha a linha com o extrato).

### A regra que vira transferência e os extratos de outubro (28/10/2026)

- **Extratos importados** (pedido do Tiago, 27/10): California Santander
  1.478 linhas, BB California 52, Santander GoCrazy 107. O automático
  conciliou 667 linhas pelo histórico (a cauda), 18 baixas feitas à mão e
  44 tarifas pela regra; nenhum título foi baixado sozinho. As 2 linhas da
  GoCrazy de 30/09 (antes do início da conta) foram ignoradas.
- **Regra de transferência** (migration `20261028100001`; pedido do Tiago
  em 28/10: "Pode fazer a regra que transforma cada aplicação e cada resgate
  do extrato em transferência entre a conta corrente e a conta de
  aplicação"): a regra do extrato ganha a conta de destino
  (`extrato_regras.conta_destino_id`). Com ela, `lancar_pela_regra` cria e
  efetiva uma transferência entre contas (decisão 124), no sentido do sinal
  da linha (saída vai para a aplicação; entrada vem dela), na data e no
  valor do banco; a perna da conta corrente se liga à linha, e o Desfazer
  apaga as duas pernas e a transferência. Na aba Banco, o "Lembrar como
  regra" ganha "Transfere para outra conta", e a linha sem correspondência
  tem o atalho "Criar uma regra para este histórico".
- **As cinco regras, criadas pela tela:** APLICACAO CONTAMAX e RESGATE
  CONTAMAX AUTOMATICO na California Santander (para a Santander ContaMax
  California) e na Santander GoCrazy (para a Santander ContaMax GoCrazy), e
  BB RENDE FACIL no BB California (para a BB Rende Fácil California). 42
  transferências feitas: 16 na Santander, 14 no BB, 12 na GoCrazy.
- **Conferido:** a Santander ContaMax GoCrazy fecha em R$ 71.654,65, o saldo
  da aplicação no extrato do banco em 26/10. As outras duas aplicações ainda
  não têm o extrato de outubro para conferir, e o rendimento delas (receita
  financeira) entra à parte.
- **Correção no motor:** a aplicação de R$ 11.000 da GoCrazy em 06/10 tinha
  se conciliado sozinha "do histórico" com dois pagamentos de um job do 3T
  do mesmo dia que somavam o mesmo valor (a regra ainda não existia). A
  linha foi desfeita e lançada pela regra, e o motor agora não procura a
  cauda para a linha que uma regra do extrato descreve.

### Tarifas, IOF e a regional da regra (28/10/2026)

- **A regra antes do título** (revisão da decisão 199): duas tarifas de
  R$ 250,00 da California Santander recebiam a sugestão de PPs de verba do
  mesmo valor; agora a linha que casa com uma regra vai pela regra.
- **Regras novas, pela tela, com o Tiago:** BB California "TAR" (04.012
  Tarifa bancária) e "COBRANCA DE I.O.F." (07.009 Outros, onde a planilha
  lançou o IOF de outubro, R$ 5.599,01); Santander GoCrazy "TAR" (04.012).
  Todas na gerencial Agência California: GoCrazy é só CNPJ (contábil), não
  empresa gerencial. 18 linhas lançadas.
- **A regional da regra** (migration `20261028300001`): `extrato_regras.regional_id`,
  opcional — vazio é o "TD" da planilha (rateado entre as regionais). O
  "Lembrar como regra" ganhou o campo Regional, e `lancar_pela_regra` grava
  a regional no lançamento. O Tiago primeiro decidiu TD para tudo e depois
  mudou: "Na verdade vamos fazer como a planilha. Colocando as tarifas da
  conta GO CRAZY como SS." A regra "TAR" da GoCrazy recebeu SS, e as 12
  tarifas que ela já tinha lançado também (só o campo vazio foi preenchido,
  com auditoria). As da California Santander e do BB continuam TD, como na
  planilha.

### As devoluções de PIX viram "saiu e voltou" (28/10/2026)

- **A regra** (Tiago): o PIX que sai e volta é um pagamento errado que
  retorna, mesmo quando é custo de job; o custo do job vai na nova
  transação. No sistema, a saída e a volta viram par "saiu e voltou": as
  duas linhas se anulam, fora do resultado, como o estorno da planilha.
- **27 pares na California Santander** (R$ 181.620,40) pelo motor, todos com
  a saída no mesmo dia: 26 "DEVOLUCAO DE PIX" e o "PIX DEVOLVIDO" de R$ 4.200 de 02/10
  (o estorno da planilha; o pagamento refeito em 05/10 está na cauda). Para
  esse último, o motor e `registrar_saiu_e_voltou` passaram a aceitar
  "PIX DEVOLVIDO" (migration `20261028300002`).
- **As duas "DEVOLUCAO DE PIX NAO EFETUADA" de 08/10** (R$ 350 e
  R$ 1.200) também viraram par, a pedido do Tiago, depois de conferir que o
  banco devolveu o dinheiro no mesmo dia. As saídas de mesmo valor daquele
  dia estavam todas ligadas à cauda; uma de cada valor foi desligada
  (Desfazer) e entrou no par. O extrato não diz qual favorecido ficou sem o
  PIX, então a linha da planilha que ficou sem banco é uma das do dia, não
  necessariamente a do favorecido certo. A planilha registra esses
  pagamentos como feitos, sem estorno, e não há saída refeita na Santander:
  em R$ 350, a planilha tem 11 pagamentos em 08/10 e o banco, 9 tentativas.
  Fecham 29 pares, R$ 183.170,40 (todas as devoluções de outubro da conta).
- As três devoluções que a planilha lançou como entrada no custo do job
  (R$ 15.500) já estão conciliadas pela cauda, como a planilha.

### A Santander Hitlab em outubro (28/10/2026)

- **OFX de outubro importado** (20 linhas, 05 a 26/10, soma zero: a ContaMax
  cobre a conta corrente todo dia). Regras criadas: APLICACAO CONTAMAX e
  RESGATE CONTAMAX AUTOMATICO (transferência para a Santander ContaMax
  Hitlab) e "TAR" (04.012 Tarifa bancária, gerencial Hitlab, regional Hitlab,
  como a planilha). 8 linhas lançadas: 7 transferências e a tarifa de R$ 475.
- **Conferido:** a Santander ContaMax Hitlab fecha em R$ 5.621,50, o saldo
  do extrato da aplicação em 27/10 (R$ 32.827,98 em 01/10, + R$ 185.000 de
  aplicação, − R$ 212.206,48 de resgates, sem rendimento no mês).
- **Pendente na corrente** (sistema −R$ 170.445,32 × banco R$ 0,00): o
  mútuo de R$ 185.000 da California (13/10); o imposto de R$ 1.822,41 (05/10,
  competência 3T na planilha), o PIX de R$ 464,72 (09/10, sem classificação
  na planilha), quatro PIX à Receita Federal (R$ 13.198,71, 23 e 26/10) e um
  crédito de R$ 931,16 (23/10), que a planilha de 25/10 ainda não tem.
- **Conciliar em conjunto** (migration `20261028300003`; Tiago, 28/10): os 4
  PIX de 14/10 (R$ 197.176,80) pagaram as 5 PPs do job AMB-1002/26 em
  valores que não batem um a um, mas fecham ao centavo em dois conjuntos
  (R$ 84.990,00 + R$ 5.666,00 = PP-00166 + PP-00114; R$ 100.996,45 +
  R$ 5.524,35 = PP-00116 + PP-00115 + PP-00113). A conciliação ganhou
  `conciliar_em_conjunto`: várias linhas do banco com várias baixas da mesma
  conta, soma ao centavo, ao menos uma baixa por linha; cada baixa se liga a
  uma das linhas e todas ficam com o mesmo `grupo` (`conciliada_como =
  'conjunto'`). O Desfazer solta o conjunto inteiro, e cancelar uma baixa
  dele também. Na aba Banco, "Baixa no sistema, sem linha no banco" tem o
  botão "Conciliar em conjunto com linhas do banco". As PPs e as baixas não
  mudaram. Os dois conjuntos foram ligados pela tela; a Hitlab ficou sem
  baixa sem linha e com 8 linhas do banco pendentes.

## A cauda: outubro dos jobs até o 3T (A6, 27/10/2026; ampliada em 30/10)

Depois do inventário do 4T (planilha de 01 a 25/10 contra os extratos e o
sistema, só leitura, em `tmp/historico-planilha/inventario-4t/`), o grosso
do que faltava no sistema eram pagamentos e recebimentos de jobs do 1T ao
3T que não existem nele. **Decidido (Tiago, 27/10/2026):** "Os movimentos de
outubro dos jobs até o 3T entram no histórico, como uma carga própria, e a
conciliação marca essas linhas do extrato como do histórico. No sistema
ficam só os jobs do 4T." Os jobs do 3T que já existem no sistema (cerca de
15, com PPs) **ficam no sistema** (resposta dele à pergunta).

- **A carga `cauda`** (migration `20261027100007`): o histórico passa a ter
  dois tipos de carga. A de período vai até 30/09, como antes; a cauda
  começa em 01/10 e leva só as linhas dos jobs até o 3T de 2026 (ou de ano
  anterior) que não existem no sistema, escolhidas pelo
  `empacotar.ts --cauda` (`jobDaCauda`). A cauda nova substitui a ativa ao
  concluir, qualquer que seja o período, porque cresce a cada planilha.
- **Carregada pela tela em 27/10/2026:** "Outubro 2026 · jobs até o 3T", de
  01/10 a 25/10, com 1.058 movimentos (995 na California Santander, 32 no
  BB California, 30 na Santander GoCrazy, 1 no Paypal), soma
  R$ 4.418.507,94, 54 notas emitidas em outubro desses jobs e 200 jobs
  citados. Nenhuma linha da cauda é baixa já feita no sistema (as 47
  coincidências de valor eram valores redondos de jobs diferentes).
- **A conciliação marca a linha do extrato como do histórico** (migration
  `20261027100008`): a linha da cauda liga à linha do extrato
  (`historico_movimentos.extrato_linha_id`), sem lançamento, pela
  `conciliar_linha_pelo_historico`; a linha fica conciliada "como
  histórico" e o Desfazer solta. Na aba Banco, o motor procura a cauda em
  dois momentos (`lib/conciliacao/historico.ts`): antes dos títulos, só a
  linha do mesmo dia e do mesmo valor, para um pagamento de job do 3T não
  virar baixa de um título do 4T de mesmo valor (a baixa feita à mão
  continua na frente); depois dos títulos, o que ficou sem par procura até
  5 dias e as somas do dia (as do mesmo job, todas, ou duas a três). O que
  casa se concilia sozinho na importação; o resto fica na seção "Do
  histórico da planilha", com Conciliar.
- **A conta conta a cauda:** o saldo do sistema no fechamento, no resumo
  das contas e no saldo anterior (`calcularSaldoAnterior`) soma os
  movimentos da cauda desde o início da conta, e o fechamento pede a linha
  do banco também para eles. A cauda nova substitui a ativa e solta as
  linhas do extrato ligadas a ela, que voltam a pendentes para a tela ligar
  à cauda nova.
- **O Extrato mostra o trimestre do Tipo (02/11/2026):** a coluna da linha da
  cauda vem de `competencia_trimestre`, como na planilha, e não da data do
  pagamento. Só muda a coluna: saldo, fluxo e DRE ficam iguais.
- **Simulação com os extratos de outubro (27/10/2026, sem gravar):** na
  California Santander, 644 das 1.478 linhas se resolvem pelo histórico e
  sobram 318 linhas da cauda sem linha do banco (R$ 1,66 mi: sobretudo
  recebimentos que a planilha divide por nota e o banco recebe numa TED);
  no BB California, 12 linhas e sobram 7; na Santander GoCrazy, 16 e
  sobram 11.
- **O Extrato e o fluxo de caixa contam a cauda** (migrations
  `20261027100009` e `20261027100010`): no Extrato da conta, depois do
  início dela, as linhas da cauda entram na ordem do dia, só de leitura
  ("Histórico da planilha · job", coluna Job "Histórico"), e o saldo de cada
  linha bate com o do resumo; o histórico antes do início lê só as cargas
  de período. No fluxo de caixa, a `vw_fluxo_caixa` ganha o ramo
  `historico` (movimento realizado na conta, sem job do sistema) e a
  `fc_saldos_por_conta` soma a cauda. Conferido em 27/10/2026: a California
  Santander em outubro tem 1.014 linhas no Extrato (19 lançamentos e 995 da
  cauda) e fecha em R$ 2.493.840,94, o mesmo do resumo das contas; o fluxo
  mostra outubro com R$ 8.465.007 de entradas e R$ 4.626.469 de saídas
  realizadas.
- **O fluxo de caixa lê a view página a página:** com a cauda, a consulta
  passou de mil linhas, o teto do PostgREST, e as previsões dos meses
  seguintes sumiam da tela sem aviso.
- **Falta:** escolher à mão as linhas da cauda de uma linha do banco que o
  motor não casou (as 318 da California Santander, sobretudo recebimentos
  que a planilha divide por nota).

### A cauda ampliada: competência até o 3T (30/10/2026)

- **A regra** (Tiago, 30/10: "Sim, ampliar"): além dos jobs até o 3T que
  não existem no sistema, entra na cauda todo movimento de outubro **sem
  job**, do DRE, com **competência até o 3T** — a folha de setembro, os
  impostos do 3T, os custos fixos e as contas avulsas de setembro e o
  imobilizado pagos em outubro. Ficam de fora o empréstimo (EMP) e o mútuo
  entre as empresas, que esperam decisão própria, a transferência, o estorno
  e o que não tem competência. No sistema fica só o que é de competência 4T.
  `movimentoDaCauda` em `lib/historico-financeiro/empacotar.ts`; a carga se
  chama "Outubro 2026 · competência até o 3T".
- **A troca não solta o que já estava ligado** (migration
  `20261030400001`): na troca de cauda, o movimento novo com a mesma
  digital, conta e valor herda a ligação com o banco do antigo. Antes, a
  troca soltava todas as linhas do banco ligadas à cauda.
- **Carregada pela tela em 30/10:** 1.659 movimentos (os 1.058 dos jobs e
  601 sem job: folha 241, impostos 174, custos fixos 119, despesas
  administrativas 46, imobilizado 5 e outros 16), 54 notas e 200 jobs. As
  721 ligações foram herdadas; as 664 linhas do banco continuaram
  conciliadas. A conciliação passou a casar a cauda nova com 328 linhas da
  California Santander, ligadas pela seção "Do histórico da planilha".

### A varredura, os recebimentos com retenção e a soma do mesmo favorecido (30/10/2026)

- **Varredura** (só leitura, pedido do Tiago): as linhas pendentes do banco
  contra as linhas da cauda sem banco, pelo valor exato. Ligadas com o OK
  dele 25 saídas da California Santander (R$ 305.304,11) pela action
  `conciliarPeloHistorico`; 5 delas (somas de 4 linhas) eram coincidência e
  foram desfeitas.
- **Recebimentos com retenção:** a planilha lança a nota cheia e, no mesmo
  dia, uma linha por imposto retido pelo cliente ("Imposto retido na fonte
  …": IR 1,5%, CSLL 1%, PIS 0,65%, COFINS 3%, ISS 5%), com o cliente como
  favorecido. A nota mais as retenções dão o líquido do banco. 14 ligados à
  mão (R$ 1.275.386,97) e 2 pela regra nova. Os 5 de 14/10 esperam o 4T: as
  retenções desse dia têm competência 4T na planilha.
- **A soma do histórico exige o mesmo favorecido** (Tiago, 30/10: "Sim,
  corrigir"): um PIX paga um favorecido só. 29 ligações do automático
  (27 e 30/10) somavam favorecidos diferentes e foram desfeitas. Em
  `lib/conciliacao/historico.ts`: a soma só junta linhas do mesmo favorecido
  (nome normalizado); a linha sem favorecido só casa sozinha; o imposto
  retido na fonte nunca casa com saída e entra só no recebimento do mesmo
  cliente, junto da nota (`notaComRetencoes`). O "ISS retido" da folha de PJ
  e da PP é pagamento e casa normalmente. A regra nova ligou mais 24 linhas.

### As devoluções de empréstimo e o mútuo (30/10/2026)

- **As devoluções de 20 e 21/10 entram na cauda** (Tiago, 30/10: "pode fazer
  de acordo com a recomendação"). Cada débito do banco é o principal (EMP)
  mais os juros (DJ) da mesma pessoa física, e fecha ao centavo. As duas
  linhas da California Santander foram ligadas às duas linhas da planilha
  cada uma. Carregada pela tela: 1.661 movimentos, 1.222 ligações herdadas.
- **As duas de 25/10 ficam de fora até aparecerem no extrato.** Não estão em
  nenhum extrato importado (até 26/10) e 25/10 foi um domingo. Quando o
  débito aparecer, `EMPRESTIMO_NO_EXTRATO_ATE` anda (em
  `lib/historico-financeiro/empacotar.ts`), o pacote sai de novo e a tela
  troca a carga.
- **O que os números dizem de 25/10:** as quatro devoluções somadas fecham o
  principal que as duas pessoas físicas emprestaram em junho e julho, com
  R$ 65,93 de diferença. As de 25/10 têm o mesmo desenho das de 20 e 21/10,
  principal e juros por pessoa, e nenhuma outra conta traz a contrapartida.
  Isso aponta para o resto da devolução, não para uma transferência entre
  empresas. Falta o comprovante do débito de R$ 3.500.000,00 de 26/10, que o
  extrato não diz para quem foi.
- **Os juros de 25/10 continuam na cauda**, porque têm competência 3T: ficam
  sem linha no banco até o débito aparecer, e o saldo do sistema carrega esses
  R$ 212.957,31 a menos que o banco até lá.
- **O mútuo continua fora.** Entre CNPJs diferentes a transferência é travada
  (decisão 124 D4), e o Tiago pediu um protótipo da função própria antes de
  implementar.

### O 4T até 25/10: pelo histórico, passo a passo (30/10/2026)

- **O ponto que decide:** o único DRE do sistema é o "DRE do histórico", e
  `historico_dre` lê só as cargas ativas. PP ou conta avulsa lançada no sistema
  não aparece nele. O DRE que leia o sistema continua por fazer e será
  necessário depois da virada.
- **Decidido** (Tiago, 30/10): o 4T até 25/10 entra pela cauda, passo a passo.
  Primeiro o que já corresponde ao sistema; depois as PPs que não estão nele e
  as de jobs que não estão nele. Nos recebimentos, por enquanto, só o mapa.
- **Inventário fora da cauda:** 537 linhas de 01 a 25/10. Recebimentos 12
  (R$ 4,23 mi); PP de job que não existe 98 (R$ 1,20 mi); PP de job aberto sem
  PP no sistema 103 (R$ 780 mil); com PP no sistema 43 (R$ 217 mil); já baixada
  19 (R$ 565 mil); sem job 212 (R$ 1,95 mi); outras 50.
- **A descrição da planilha traz o código da PP** ("PP00141"): é o casamento
  exato, sem depender de nome. Mesmo favorecido e mesmo valor não bastam, porque
  os mensalistas recebem igual todo mês: a PP que vence em novembro é o próximo
  pagamento, não o de outubro. A sugestão da conciliação por valor erra nesses
  casos.
- **Feito:** 10 linhas do banco (R$ 35.044,39) baixadas com 13 PPs aprovadas,
  pelo `baixarEConciliar`, com o centro das baixas anteriores (Custo Operacional,
  Geral provisório). Duas têm o código de uma PP cancelada na planilha: PP-00180
  e PP-00391 são as reemitidas, conferidas pelo favorecido, job e valor.
- **Sobrou do que já está no sistema:** 17 linhas (R$ 423.551,20) com PP em
  avaliação. Aprovadas e baixadas no mesmo dia, com autorização do Tiago: 19 PPs,
  pela aprovação de sempre (`aprovarPPComData` / `aprovarPPComNotaFiscal`), e
  depois `baixarEConciliar`. Só a conta de teste e a PP-00290, de 26/10, seguem
  sem linha do banco.
  - **As 10 PPs com NF** usaram o que o GP digitou na PP (número, emissão, valor e
    tomador). A soma bate com a PP e com o banco, e o tomador é o CNPJ da PP; os
    PDFs não foram abertos. O crédito de PIS/COFINS ficou na regra automática.
  - **Sem retenção:** todas foram pagas pelo valor cheio. Quatro são de fornecedor
    do regime normal (R$ 267.236,00: PP-00205, 00398, 00401 e 00403): se devia ter
    retenção, ela não foi feita no pagamento. Nada foi registrado que o banco não
    mostre.
  - **Data da aprovação:** a data da linha do banco. Nas três PPs com duas parcelas
    (00216, 00264 e 00325), a do 1º vencimento, para a segunda não andar.
  - **PP-00264:** marcada como pagamento fora do cadastro (boleto). Os valores das
    parcelas estão trocados no sistema: a planilha paga 01/02 de R$ 1.241,20 em
    05/10 e 02/02 de R$ 1.241,60 em 23/10. A linha de 05/10 baixou a parcela 2, que
    fecha ao centavo. Os R$ 1.241,60 de 23/10 não têm linha própria no extrato e
    a parcela 1 segue em aberto.
  - **Linha que mudou:** a PP-00194 foi para a linha de 21/10, e não a de 20/10.
    Com valores iguais, o inventário pareava a primeira linha livre com a primeira
    da planilha, e a planilha diz 21/10. Conferidas as 27 linhas: foi o único caso
    com data diferente. A linha de R$ 7.000 de 20/10 (ordem 1282) segue pendente;
    a linha da planilha que sobra é de pessoal, sem job, de 23/10.
- **Três jobs têm código diferente** na planilha e no sistema: AMB-1002 × AMB-1001,
  DEE-1002 × DEE-1001 e ANI-1013 × ANI-1012. O Realizado do job segue o sistema.
- **Recebimentos, só o mapa:** nada pronto para baixa (o sistema tem 2 títulos em
  aberto, sem linha de mesmo valor no banco). Dos 108 jobs do 4T: 26 no sistema e
  já faturados na planilha, 37 no sistema sem nota, 20 fora do sistema e
  faturados, 25 fora do sistema sem nota. A decisão de como entram fica para depois.

### A carga só DRE: o que já foi pago pelo sistema (30/10/2026)

- **O problema:** a linha de outubro paga pelo sistema tem o caixa no lançamento e
  não aparece no DRE, que só lê as cargas. Na cauda, contaria duas vezes no saldo.
- **Decidido** (Tiago, 30/10: "Sim, as 85 linhas"): essas linhas contam no
  resultado e não no saldo. A ordem do 4T ficou: primeiro o que já está no sistema;
  depois, pela cauda, as PPs fora do sistema e as de jobs fora do sistema.
- **Como:** um terceiro tipo de carga, `so_dre` (migrations `20261030500001` e
  `20261030500002`). O DRE, o regional e a rentabilidade somam todas as cargas
  ativas; o saldo, o extrato e a conciliação leem só as de tipo `cauda`, e nenhum
  deles mudou. A nova substitui a ativa do tipo, como a cauda.
- **A mesma linha não pode estar nas duas:** contaria duas vezes no resultado. O
  empacotador (`movimentosSoDre`) e o banco (`historico_concluir_carga`, pela
  `digital`) recusam. A trava do banco não foi exercida com uma sobreposição real;
  a do empacotador tem teste.
- **A lista vem da conferência com o banco**, e não de uma regra da planilha, em
  `<versão>/so-dre/linhas.json`, fora do git. A planilha nova pede lista nova.
- **Carregada pela tela em 30/10:** "Outubro 2026 · só DRE", 85 movimentos, soma
  −R$ 1.043.805,56, 18 jobs (o regional divide o custo pelo job da mesma carga).
  - 55 linhas de PP baixada, R$ 1.034.529,75. Uma delas (PP-00163, R$ 750,20) não
    tem classificação na planilha e não muda o DRE.
  - 30 linhas de tarifa e taxa lançadas pela regra, R$ 9.275,81.
- **Efeito no lucro líquido de 2026:**

  | Empresa | 3T antes | 3T depois | 4T antes | 4T depois |
  |---|---:|---:|---:|---:|
  | Agência California | −9.574.590,90 | −9.604.492,59 | 3.028.895,29 | 2.855.852,57 |
  | CCH | −204.327,37 | −204.327,37 | 116.250,90 | −168.388,25 |
  | Hitlab | 781.742,62 | 232.445,82 | 195.000,00 | 188.825,00 |

  O 4T ainda é parcial: faltam as PPs fora do sistema e os recebimentos. A Hitlab
  perde R$ 549 mil no 3T porque as PPs de jobs do 3T pagas em outubro estavam fora.
- **Conferido:** a tela do DRE bate ao centavo com a simulação. Saldo, diferença,
  pendentes e linhas sem banco das contas ficaram iguais. A cauda segue com 1.661
  linhas e 1.226 ligações, e nenhuma linha está nas duas cargas.
- **Ficam para as pendências, fora das duas cargas por enquanto:** 16 linhas com PP
  no sistema e sem baixa (R$ 39.889,53) e a de R$ 6.500 (PP25594, 20/10), que o
  inventário dava como já no sistema e não casa com nenhuma baixa.
- **Dois casos novos:** a tarifa de R$ 10 da GoCrazy de 01/10 conta duas vezes no
  saldo (na cauda e na regra). A PP-00406 (R$ 6.000) está na linha de 20/10, a
  planilha diz 23/10 e o total fecha.

### A ordem do resto de outubro e as transferências com a XP (31/10/2026)

- **Decidido** (Tiago, 31/10): a conciliação dos jobs do 4T que estão na planilha
  e não no sistema, custos e recebimentos, fica por último. Ele vai lançar esses
  jobs no sistema, e o que não conseguir vai para o histórico. Nada deles entrou
  nas cargas: a PP-00276, que parecia ser, é do QPC-1001/26, que existe no sistema
  e só não tem a ligação no de-para.
- **Ordem:** transferências com XP e Paypal; mútuo; linhas sem job, pela cauda;
  linhas soltas; o empréstimo de 25/10, quando houver comprovante ou extrato; e,
  por último, os jobs dentro e fora do sistema, com uma passada final nas linhas.
- **Fica reservado para esses jobs** (106 linhas da planilha): BB California
  +R$ 3.968.769,09, California Santander −R$ 893.344,91 e Santander GoCrazy
  −R$ 266.058,37. Terminadas as outras etapas, a diferença entre banco e sistema
  tem de ser essa.
- **Transferências:** das 24 linhas de outubro fora da cauda, 12 já estavam no
  sistema (BB e Santander). Registradas as 8 linhas do banco que faltavam, de
  TR-00058 a TR-00065 (4 com a XP California, 3 com a XP GoCrazy e 1 com o
  Paypal), na data e no valor do banco. O lado da XP não tem extrato, como o da
  ContaMax.
- **A XP fica negativa até o saldo inicial entrar:** XP California
  −R$ 1.850.964,31 e XP GoCrazy −R$ 2.000.895,65, com saldo inicial zerado. A
  planilha não traz o resgate de R$ 3.000.963,93 na aba da XP nem os três da XP
  GoCrazy: confere-se quando o extrato chegar.
- **As linhas soltas ficam depois** porque dependem do resto: dia a dia, as
  pendentes do banco fecham com o que falta ligar ou carregar. O BB fecha em 7 de 8
  dias; até 22/10, sobram R$ 209.184,03 na California Santander e R$ 2.445,10 na
  GoCrazy. O dia 23/10 não fecha (R$ 850.582,42 e R$ 138.158,50). Como 24 e 25 foram
  fim de semana, a suspeita é que esses pagamentos caíram em 26/10, ainda sem
  conferência.
- **R$ 3,5 mi de 26/10:** a linha tem o mesmo histórico das aplicações de R$ 1,2 mi
  e R$ 500 mil na XP. Pode ser XP, e não devolução de empréstimo. Só o comprovante
  confirma.

### Fechar o histórico até os extratos: as cargas de 02/11/2026

- **Decidido** (Tiago, 02/11): "bater todo o historico até o que foi enviado, para
  depois focarmos na interface e como os usuarios poderão estar lançando os
  proximos e fazendo a conciliação por conta propria". Extratos novos entram na
  fase da interface.
- **Base:** a planilha exportada em 01/11, com cada conta até o seu extrato:
  California Santander e BB até 26/10, GoCrazy até 27/10, Hitlab até 28/10, as
  contas sem extrato até 26/10 (`<versão>/so-dre/cortes.json`). O que veio depois
  fica de fora, como as devoluções de empréstimo e o resgate de R$ 3,3 mi de 28/10.
- **Banco e planilha batem:** sem as varreduras para a ContaMax, a soma do dia bate
  ao centavo em todos os dias até 23/10 na California Santander, na GoCrazy inteira
  e no BB, exceto os R$ 400 mil de 26/10. A planilha de 25/10 não batia: 61 impostos
  de 23/10 (R$ 935 mil) não existem com esses valores na planilha seguinte, e outras
  linhas mudaram de data. Linha recente na planilha pode ser previsão.
- **Cauda (1.752 linhas, −R$ 2.889.880,94):** sem job, passa a levar o DRE do 4T.
  A regra de job não muda: só os até o 3T que não existem no sistema.
- **O só DRE muda de sentido.** Tinha "o caixa já está no sistema". Passa a ter
  também "a planilha diz, o sistema ainda não tem": são 322 linhas, R$ 3.073.714,05.
  - 97 com o caixa no sistema (−R$ 1.047.641,25): as baixas de PP, as tarifas da
    regra e as 7 linhas do mútuo. A linha sai da cauda mesmo quando a planilha a põe
    em outro job: quem manda é a baixa.
  - 225 sem o caixa (R$ 4.121.355,30): todas as linhas de job, dentro e fora do
    sistema, listadas à parte em `<versão>/so-dre/linhas-sem-caixa.json`. Tiago, em
    02/11, depois de ver os riscos: "Sim, carregar tudo".
- **Os cuidados dessas 225:**
  - O job que não for lançado no sistema sai do só DRE e vai para a cauda. Senão, o
    caixa nunca entra no saldo.
  - A futura DRE do sistema precisa de corte, ou as baixas somam com essas linhas.
  - Se a baixa sair com outro valor ou competência, o DRE do histórico segue a
    planilha.
  - Os recebimentos entram sem imposto na rentabilidade do histórico: as notas só
    vêm para os jobs da cauda.
- **Ordem da carga:** primeiro a cauda, depois o só DRE. Uma linha que troca de carga
  (a tarifa de R$ 10 da GoCrazy) trava a conclusão na ordem inversa. A tarifa contava
  duas vezes no saldo, na cauda e na regra, e isso acabou.
- **Índice de carga ativa:** o só DRE tem o mesmo período da cauda, e o índice passou
  a incluir o tipo (migration `20261030500002`).
- **Conferido:** saldos ao centavo antes e depois do só DRE; DRE da tela igual à
  simulação; nenhuma linha nas duas cargas; a guia de R$ 4.426,17 do mútuo segue
  marcada na mesma linha do banco. 1.199 ligações herdadas; das 27 soltas pela troca,
  a tela refez parte sozinha.
- **Lucro líquido de 2026 depois das cargas:**

  | Empresa | 1T | 2T | 3T | 4T |
  |---|---:|---:|---:|---:|
  | Agência California | 5.191.590,51 | −9.178.994,68 | −9.161.246,03 | 4.354.021,82 |
  | CCH | −1.738.836,94 | 1.615.251,44 | 10.298,36 | 1.008.183,02 |
  | Hitlab | −73.420,59 | 695.965,60 | 211.525,89 | 199.918,47 |

- **Ligações e transferências:** 111 linhas de mesma data e valor e 5 somas do mesmo
  dia e favorecido, pela ação do botão Conciliar. 3 sugestões com data diferente não
  foram aceitas: a planilha fecha com o banco no dia, então a linha tende a ser de um
  job de mesmo valor. TR de R$ 3,5 mi para a XP e TR de R$ 400 mil do BB, de 26/10.
- **Diferença entre banco e sistema, no corte:**

  | Conta | Diferença | O que explica |
  |---|---:|---|
  | BB California | 3.968.769,09 | Recebimentos dos jobs fora do sistema |
  | Santander GoCrazy | −290.924,07 | Custos de jobs |
  | Santander Hitlab | −464,72 | 1 linha sem classificação |
  | California Santander | 91.565,69 | Jobs, sem classificação, estorno e o 26/10 parcial |

  Na California Santander: jobs fora do sistema −885.546,98; jobs do sistema
  +1.316.183,79; sem classificação e estorno +29.225,92; 26/10 −368.297,04, porque o
  extrato foi gerado às 15:17.

### As linhas soltas: o favorecido do dia inteiro (02/11/2026)

- **A regra de 30/10 vale e explica tudo.** A linha do banco é a soma das linhas de
  um favorecido no mesmo dia. As somas que pareciam de favorecidos diferentes vinham
  de pares ligados só pelo valor: a linha da planilha ficava presa a outra linha do
  banco, de mesmo valor ou de outro dia. Exemplo: −R$ 171.800,00 de 20/10 fecha com 7
  linhas do mesmo favorecido quando a de R$ 2.000,00, ligada a outro dia, se solta.
- **A prova:** com as 40 ligações de outra data soltas, banco e planilha batem ao
  centavo em cada dia da California Santander. As sobras do dia são as conhecidas:
  o estorno de 02/10, os R$ 500 de 08 para 09/10, as entradas sem classificação, a
  PP-00406 de 20 para 23/10 e o 26/10 parcial. O texto "PAGFOR PIX ... 9999.9999999999"
  não identifica o favorecido: o número é a conta da própria empresa.
- **Refeito:** o pareamento de outubro da California Santander e da GoCrazy, por
  programação inteira: cada linha do banco recebe linhas da planilha de um
  favorecido do mesmo dia, com soma exata, e o par que já existia fica quando serve.
  O que já ligava várias linhas no mesmo dia não foi mexido. 115 linhas desfeitas, 137
  religadas, conferidas no banco. Nenhuma linha segue ligada a outra data.
- **Herança parcial na troca da cauda** (migration `20261102500001`): a linha do
  banco que perdia parte das linhas da planilha voltava a pendente com a outra parte
  presa. A conclusão da cauda agora solta essa parte. Uma linha da GoCrazy (ordem 3,
  R$ 3.004,31) recuperou a ligação de 30/10.
- **O estorno de 02/10 (R$ 4.200,00):** a planilha tem a saída e o estorno; o banco,
  um "saiu e voltou". A cauda levou só a saída, porque o estorno não é DRE, e o saldo
  do sistema fica R$ 4.200,00 abaixo. A saída conta na DRE da planilha. Na próxima
  carga, ela vai para o só DRE.
- **As 210 linhas pendentes, por motivo:**

  | Motivo | California Santander | GoCrazy | BB | Hitlab |
  |---|---:|---:|---:|---:|
  | Par no só DRE: espera o job do 4T | 147 | 20 | 4 | – |
  | Parte no só DRE: espera o job do 4T | 15 | 3 | 1 | – |
  | 1 ou 2 centavos de diferença | 10 | – | – | – |
  | Só fecha em conjunto | 3 | – | 2 | – |
  | Sem classificação | 3 | – | – | 1 |
  | Sem explicação (−R$ 4.200,00 de 26/10) | 1 | – | – | – |

  Os centavos vêm das retenções e dos rateios da planilha. O conjunto: 3 TEDs de
  14/10 (R$ 95.780,30) fecham ao centavo com 3 notas e 14 retenções, mas não nota a
  nota; 2 créditos do BB de 20/10 (R$ 39.901,46) contra 2 linhas de outro valor. A
  conciliação pelo histórico exige soma exata e uma linha do banco por vez.
- **A diferença de saldo não muda:** ligar não mexe no saldo. Ela segue a tabela
  acima, ao centavo.

### A carga até 01/11 (02/11/2026)

- **Decidido** (Tiago, 02/11): "Sim, preparar" e "Sim, carregar". Com o extrato da
  California Santander até 31/10, a cauda e o só DRE vão até 01/11 em todas as contas
  (`so-dre/cortes.json` com o padrão em 01/11). O que a planilha tem depois do extrato
  de cada conta fica "a conciliar" até o extrato chegar: cerca de +R$ 2,75 mi no BB
  California, −R$ 466 mil na Santander GoCrazy e −R$ 347 no Fundo Fixo.
- **Empréstimo:** as duas devoluções que a planilha de 25/10 punha em 25/10 aparecem
  no extrato em 28/10, principal mais juros, e a planilha de 01/11 já as tem em 28/10.
  O empacotador aceita o empréstimo até 28/10 (`EMPRESTIMO_NO_EXTRATO_ATE`).
- **Cauda:** 1.930 linhas, −R$ 4.133.840,82, com 67 notas e 216 jobs. **Só DRE:** 384
  linhas, +R$ 2.918.161,32, com 78 jobs: as 322 de antes, 59 linhas de job fora da
  cauda e 3 tarifas que a regra já paga.
- **Conferido:** antes de carregar, a simulação zerou o "falta carregar" em toda
  célula de 2026. Depois, o banco devolve os mesmos 1.017 agregados da simulação.
  1.632 ligações herdadas.
- **California Santander, 27 a 31/10:** 63 pares de mesma data e valor
  (−R$ 198.079,41) e 5 somas do mesmo dia e fornecedor, pelo botão Conciliar:
  - as duas devoluções de empréstimo, principal mais juros (−R$ 3.221.441,08);
  - três linhas de R$ 12.900,00 numa saída de R$ 38.700,00;
  - duas de imóvel numa de R$ 6.450,00;
  - uma de R$ 500,00, entre três saídas iguais do banco.

  O resgate de R$ 3.300.001,04 da XP, de 28/10, virou a TR-00068, da XP California
  para a California Santander, ligada à linha do banco.
- **As 50 linhas que sobram de 27 a 31/10:**

  | Motivo | Linhas | Soma |
  |---|---:|---:|
  | Par no só DRE: espera o job do 4T | 40 | −182.074,67 |
  | Entradas sem Tipo na planilha (DIV-043) | 2 | 135.520,67 |
  | Entradas sem linha na planilha (DIV-044) | 3 | 76.533,34 |
  | Saídas sem linha na planilha (DIV-044) | 4 | −12.386,97 |
  | Duas linhas da planilha de fornecedores diferentes (DIV-045) | 1 | −350,00 |

  Entre as 40, a saída de R$ 5.000,00 de 30/10 tem três linhas da planilha do mesmo
  dia e valor (DP, CF e o DA da CCH), além de uma de job no só DRE. A de 03/11
  (−R$ 13.000,00) tem a previsão de mesmo valor e dia. Como é custo de job do 4T,
  fica para a PP.
- **Linhas da planilha sem linha no banco, de 27/10 a 01/11 (DIV-045):** 22, que somam
  −R$ 66.923,42:
  - as duas de R$ 350,00 de 28/10, e uma delas é a do banco;
  - uma de 29/10;
  - 12 de 30/10 (−R$ 72.602,31);
  - 7 entradas CT de 01/11 (+R$ 7.378,89).

  O extrato vai até 03/11 e não as tem.
- **A soma fecha no sistema:** o saldo do sistema, mais as pendentes do banco, menos as
  linhas da planilha e os lançamentos sem banco, dá a soma das linhas do extrato, ao
  centavo.
- **O saldo do extrato de 31/10 (R$ 401.229,23)** não sai da soma das linhas, por dois
  motivos:
  - as três linhas de 26/10, ignoradas com o OK do Tiago ("Pode ignorar", 02/11):
    −R$ 3.500.000,00 e −R$ 1.823,33, repetidas pelo extrato novo com outro texto, e
    −R$ 4.200,00, que só o extrato parcial tinha (DIV-042);
  - o formato novo não traz as aplicações e os resgates automáticos da ContaMax.

  Tirando as três, faltam R$ 2.092.475,58, que deve ser a divisão entre a conta
  corrente e a ContaMax. O extrato da ContaMax de outubro confirma.
- **XP California:** fica negativa em 31/10 (−R$ 1.650.965,35), porque o sistema não
  tem o saldo dela em 30/09 (A5).
- **O 3T contra a planilha de fechamento (02/11):** com as previsões, a DRE do 3T bate
  até o lucro líquido na Agência California, na CCH e na Hitlab, com no máximo
  R$ 0,05 de arredondamento por linha. A tela mostra o mesmo lucro do 3T: R$ 2.961.951,88,
  R$ 638.149,93 e R$ 1.653.334,84. Abaixo do
  lucro, só as diferenças já registradas: distribuição de lucro (DIV-001), empréstimo à
  Hitlab (DIV-007) e o texto com espaço do empréstimo à CCH (DIV-015). No regional da
  CCH: os projetos do 3T (DIV-018) e R$ 7.000,01 de custo da Agency (DIV-046). Sem as
  previsões, o 3T mostra só o que já passou pelo banco: o que falta acontecer espera a
  conciliação.

### Recomeçar as contas no último extrato (03/11/2026)

O treinamento da conciliação precisa do saldo do sistema batendo com o banco, e hoje nenhuma
conta principal bate na data do último extrato. A diferença vem de quatro lugares:
- as aplicações e os resgates automáticos que o extrato novo da California Santander não traz;
- as 50 linhas pendentes de 27 a 31/10;
- os jobs do 4T, que ainda vão entrar no sistema;
- as contas sem extrato.

| Conta | Último extrato | Banco | Sistema na mesma data |
|---|---|---|---|
| California Santander | 31/10 | R$ 401.229,23 | −R$ 2.242.953,73 |
| BB California | 26/10 | −R$ 100.000,00 | −R$ 4.068.769,09 |
| Santander GoCrazy | 27/10 | R$ 53.668,60 | R$ 344.592,67 |
| Santander Hitlab | 28/10 | R$ 0,00 | R$ 464,72 |

**Decidido (Tiago, 03/11/2026):** "Faremos o recomendado de recomeçar no ultimo extrato, e
depois vamos preenchendo as lacunas por aqui". O Tiago traz os extratos atualizados em 04/11.

- Cada conta recomeça com o saldo do banco no dia do extrato mais recente, numa data só para
  todas. O que vem antes vira histórico, na seção própria do Extrato, como na California
  Santander em 27/10 (de 01/08 para 01/10).
- A conta corrente e a aplicação recomeçam juntas, porque o banco aplica sozinho o que sobra
  na corrente: California Santander com ContaMax, BB California com Rende Fácil.
- As contas sem extrato (XP California, XP GoCrazy, Paypal, BB GoCrazy, Bradesco e Fundo Fixo)
  precisam do saldo do banco numa data, por extrato ou pelo internet banking.
- A troca do saldo inicial de conta com lançamento é destrutiva, e a tela não deixa. Vai por
  migration, com os valores conferidos pelo Tiago conta a conta antes de aplicar.
- Depois do recomeço, as lacunas e as divergências se resolvem no histórico, sem mexer no
  saldo. Cada conta guarda um número de controle: o histórico somado até o corte menos o
  saldo do banco no corte. Ele chega a zero quando não houver mais lacuna.

**Aplicado em 06/11/2026** (migrations `20261106900001` e `20261106900002`), com a tabela confirmada pelo Tiago ("Sim, aplicar"):

- **Os extratos de 03/11:** California Santander, BB California, Santander GoCrazy e Santander Hitlab, no formato com as aplicações e os resgates automáticos. Os dois arquivos da California Santander eram o mesmo extrato. Em cada conta, a soma das linhas desde 01/10 dá o saldo final do banco: cada corrente começou outubro em R$ 0,00, como no sistema.
- **O recomeço em 03/11, com o saldo do banco no fim de 02/11:**

| Conta | Saldo de 01/10 | Saldo de 03/11 | Lacuna (banco − sistema em 02/11) |
|---|---|---|---|
| California Santander + ContaMax | R$ 0,00 + R$ 14.648,13 | R$ 0,00 + R$ 414.229,23 | R$ 669.701,16 |
| BB California + Rende Fácil | R$ 0,00 + R$ 132.975,94 | R$ 0,00 + R$ 595.978,67 | R$ 1.690.482,00 |
| Santander GoCrazy + ContaMax | R$ 0,00 + R$ 68.516,98 | R$ 0,00 + R$ 103.561,12 | R$ 153.364,22 |
| Santander Hitlab + ContaMax | R$ 0,00 + R$ 32.827,98 | R$ 0,00 + R$ 5.621,50 | −R$ 464,72 |

  As quatro correntes fecham 02/11 em R$ 0,00 porque o banco aplica o que sobra. As aplicações levam o saldo de 30/09 mais as aplicações e os resgates de outubro dos extratos. A planilha de 04/11 bate com esse cálculo até os centavos na California Santander, na GoCrazy e na Hitlab; no BB, ela fica R$ 1,66 mi abaixo do banco, diferença que já vinha de antes de 30/09.
- **A lacuna** soma R$ 2.513.082,66. É o que o histórico até 02/11 ainda precisa explicar, e não pesa mais no saldo.
- **Falta o rendimento de outubro das aplicações:** só aparece no extrato da ContaMax e do Rende Fácil, e entra como receita financeira quando chegar.
- **As contas sem extrato não mudaram:** XP California, XP GoCrazy, Paypal, BB GoCrazy, Bradesco, BB Americas e Fundo Fixo (−R$ 3,66 mi no sistema em 02/11). A planilha não serve de base para elas; na XP GoCrazy, por exemplo, ela não tem o resgate de R$ 500.174,86 de 30/10.
- **A fila do financeiro começa no início da conta** (Tiago: "Sim, a fila começa em 03/11"). A aba Banco deixa de pedir conciliação da linha pendente de antes do início, e as condições do fechamento só contam do início em diante. As 248 linhas de outubro que estavam pendentes ficam no histórico, para as lacunas.

## O que fica para depois
- A4: o imposto teórico e o benefício da Copa que a planilha digita (linhas
  85 e 91 da Res. Jobs 2026; R$ 1.520.000,00 de benefício): o histórico segue a
  alíquota e o faturamento. A carga do 3T trouxe a receita da Copa: falta
  confirmar com o Tiago se o imposto da Copa deve seguir o digitado.
- Revisar o rateio de um ano, mantendo o registro da planilha dos anos
  fechados. O RH tem a própria tabela de rateio
  (`empresas_rateios_regionais`, do Antonio), com percentuais diferentes dos
  da planilha em 2023, 2024 e 2026: um lugar só se decide com ele.
- A5, o que sobrou da carga do 3T:
  - As contas de aplicação (Santander ContaMax e BB Rende Fácil), com o saldo
    de 30/09 do extrato da aplicação, que o Tiago vai mandar.
  - As outras 9 contas: o saldo inicial em 01/10 com o saldo do extrato de
    30/09, comparado com a planilha. É o critério de "3T fechado".
  - Corrigir na planilha o job do 3T que falta nas abas Res. Jobs (as 9
    pendências) e recarregar o 3T. Numa versão nova, E1, E2, E3 e o pacote
    rodam de novo, e o pacote da 1ª carga se compara com o do banco.
- As 20 pendências: as de data e de nome de job se corrigem na planilha e
  entram numa versão nova.
- A trilha do 4T no sistema. **Decidido (Tiago, 26/10/2026):** o corte fica em
  30/09, em duas etapas — "Vamos primeiro até 30/09, e depois vamos tentar
  subir as movimentações no sistema [...] O ideal seria termos 4T inteiro no
  sistema, e acho que vale a tentativa", para o sistema bater com a planilha e
  ela poder ser largada.
  - **Primeiro, um inventário** de tudo do 4T que não está no sistema, sem
    lançar nada, separado pelo jeito de entrar: job a subir, nota a faturar,
    título a receber, PP, avulsa, folha, imposto ou transferência. Inclui o
    que tem competência do 4T e foi lançado até 30/09.
  - **Os extratos até 25/10**, que o Tiago já tem, entram para casar cada
    linha do banco com a da planilha.
  - **A relação de recorrências** que o Tiago vai mandar serve para cadastrar
    os custos fixos no sistema e ajudar a achar o título de cada baixa do OFX
    depois de 30/09.

## O Extrato contínuo e o ajuste de abertura (16/11/2026)

⚠️ **Revê a A3 (o histórico no Extrato) para as contas do recomeço de 03/11.**

- **O problema:** no recomeço de 06/11 (migration `20261106900001`), oito
  contas passaram a começar no sistema em 03/11 com o saldo do banco, e a
  diferença para o histórico ficou só como número de controle, fora da tela.
  O Extrato mostrava dois blocos de cartões que não se ligavam: o histórico,
  parado no saldo da planilha de 30/09 e dizendo "nenhum movimento", e o
  sistema a partir de R$ 0,00. As 1.722 linhas da cauda de outubro e 01/11 da
  California Santander não apareciam em lugar nenhum; em outubro, as baixas
  do sistema com data anterior ao início formavam um saldo próprio (de
  −R$ 5,1 mi a +R$ 5,57 mi) que não existe.
- **Decidido (Tiago, 16/11):** um extrato só, com saldo contínuo, e a
  diferença numa linha que vai sendo consumida. Na conta marcada com
  `saldo_inicial_do_banco`, antes do início entram o histórico que conta no
  saldo (cargas `periodo` e `cauda`, e a previsão já ligada ao banco) e as
  baixas do sistema com data anterior. Na véspera do início, a linha
  **"Ajuste de abertura · diferença a identificar"** (fora do DRE) leva o
  saldo exatamente ao saldo inicial do banco.
- **O ajuste é calculado, nunca gravado:** saldo inicial − (histórico +
  baixas antes do início). Quando um lançamento que falta entra no histórico,
  ou uma baixa antiga entra no sistema, ele diminui sozinho; o saldo a partir
  do início não muda. Uma avulsa de verdade iria ao DRE, ao Fluxo de Caixa,
  ao Contas a Pagar e à fila da conciliação, e teria de ser corrigida à mão.
- **O que conta e o que não conta:** o só DRE continua fora do saldo (ver "A
  carga só DRE"). A baixa do sistema que uma linha do histórico já registra
  (decisão 261, `historico_movimentos.lancamento_id`) não se repete; a ligada
  a uma linha do só DRE conta, porque o só DRE não entra no saldo.
- **Só nas contas marcadas:** as oito do recomeço (California Santander, BB
  California, Santander GoCrazy, Santander Hitlab e as aplicações
  automáticas delas). As contas que começaram com R$ 0,00 sem o saldo do
  banco (Fundo Fixo, BB Americas, Bradesco, Paypal, XP California, BB
  GoCrazy, XP GoCrazy) ficam com os dois blocos de antes: nelas o ajuste
  mediria o saldo que falta, não a lacuna. Entram quando o saldo do extrato
  for informado (migration que troca o saldo inicial e marca a conta).
- **Os números em 16/11** (ajuste por conta; por par corrente + aplicação,
  como a planilha registra): California Santander +R$ 2.378.067,84 e ContaMax
  −R$ 1.676.598,22 (par: R$ 701.469,62); BB California +R$ 1.181.261,23 e
  Rende Fácil +R$ 509.220,77 (R$ 1.690.482,00); Santander GoCrazy
  +R$ 44.847,24 e ContaMax +R$ 100.423,45 (R$ 145.270,69); Santander Hitlab
  −R$ 84.804,18 e ContaMax +R$ 32.827,98 (−R$ 51.976,20). Total:
  **R$ 2.485.246,11**. Dentro do da California Santander, R$ 19.520,00 são 8
  baixas de PP de agosto e setembro (PP-00030, 33 e 35 a 40) ainda sem
  ligação com a linha da planilha: ligadas, saem do ajuste.
- **Como:** migration `20261116980002_ajuste_de_abertura_no_extrato.sql`
  (coluna `contas_bancarias.saldo_inicial_do_banco`, as oito marcadas e a
  função `extrato_antes_do_inicio`). Tela: `extrato-antes-do-inicio.ts`
  (leitura, linhas e a linha do ajuste), `aviso-do-ajuste.tsx` (a faixa, com o
  link para o mês da véspera quando ela não está no período), `page.tsx` (o
  saldo anterior contínuo, os totais da planilha pela função e a grade
  única) e `conciliacao-list.tsx` (a linha do ajuste em âmbar, com a dica
  dos dois números). Acima de 4.000 linhas da planilha no período, a grade
  não sai (os cartões valem para o período inteiro).
- **Conferido (16/11, na produção, só leitura):** novembro da California
  Santander abre com −R$ 2.385.446,73, as 7 linhas da planilha de 01/11, o
  ajuste em 02/11 e R$ 0,00 na virada; saldo final R$ 592.085,79, o mesmo de
  antes. Setembro termina em −R$ 4.874,33, onde outubro começa; outubro
  termina em −R$ 2.385.446,73, onde novembro começa. A ContaMax fecha em
  R$ 414.229,23 na véspera e chega aos R$ 305.266,11 da lista. O Fundo Fixo
  (sem a marca) segue com os dois blocos.

## O fechamento do 3T: as cargas numa versão só (23/11/2026)

Pedido do Tiago (23/11): fechar o 3T como na planilha de fechamento, com a
DRE do sistema igual à dela, e "unificar os lançamentos". Decidido no mesmo
dia: **o fechamento lê a DRE "Com previsões"** (competência: o que o 3T ainda
vai receber e pagar entra no trimestre), e todos os lançamentos do 3T já estão
na planilha.

- **O que separava o sistema da planilha:** as cargas vinham de três versões
  (até 30/09 da de 25/10; outubro da de 01/11; previsões da de 22/11), e a
  planilha seguiu mudando o 3T. Na versão de 23/11 (19:40), as abas DRE da
  planilha financeira e do Fechamento são iguais em todas as linhas do 3T.
- **A unificação:** as cinco cargas (1ª carga, 3T, a cauda e o só DRE de
  outubro, as previsões desde 02/11) saem da mesma versão. A lista do só DRE
  usa o id da linha, que muda entre versões: ela é refeita pela digital (e
  pelo conteúdo: conta, data, valor e grupo, quando é única), e entra também
  toda linha de outubro com efeito no DRE que a cauda não leva, para que
  nada fique de fora do resultado.
- **A troca preserva as ligações** (migration
  `20261123980001_troca_de_carga_preserva_ligacoes.sql`): a ligação da linha
  com a baixa do sistema (`historico_movimento_baixas`, decisão 270) passa para
  a linha nova com a mesma digital, conta e valor, ou para a herdeira pelo
  conteúdo; antes ela era apagada em cascata com a linha antiga. Se uma
  ligação com baixa ficaria sem linha, a troca é recusada. A cauda passa a
  herdar a ligação com o banco também pelo conteúdo, como as previsões
  (20261115850002); a ligada sem herdeira continua a sair, para não contar
  duas vezes.
- **Simulado antes da carga:** com os cinco pacotes novos, a DRE de 2026 do
  sistema (com previsões) é igual à planilha recalculada pela regra em todas
  as células das quatro empresas. No 3T, CCH, Hitlab e Ventura batem com o
  Fechamento ao centavo; a California fica R$ 4.800,00 abaixo (um lançamento
  "CO  3T 2026", com espaço duplo, que a planilha não soma, DIV-015). As
  outras diferenças do 3T ficam abaixo do lucro líquido e já estão no
  registro: distribuição de lucro (DIV-001), empréstimo à Hitlab (DIV-007) e
  o espaço sobrando em "CMH 3T 2026 " (DIV-015).
- **Carregado em 23/11/2026 (20:28 a 20:33, pela tela, sessão do Tiago):**
  1ª carga 56.716 movimentos, 3T 7.339, cauda 1.972, só DRE 409, previsões
  4.524, todas da versão de 23/11 (19:40). As 60 ligações com baixa passaram
  para as linhas novas. Previsões: 737 ligações com o banco herdadas pela
  digital e 2 mantidas. Cauda: 1.598 pela digital e 53 pelo conteúdo; de
  1.695 ligadas, ficam 1.642, e 53 linhas de outubro (antes do início das
  contas, em 03/11) voltam a pendentes. Conferido no banco e na tela
  (Relatórios › DRE do histórico, 2026, com previsões): no 3T, lucro líquido
  de R$ 3.113.278,41 na California, R$ 723.917,99 na CCH, R$ 1.972.490,15 na
  Hitlab e −R$ 161.017,15 na Ventura, iguais à simulação.
- **Fica para o 4T:** as 2 previsões mantidas não estão na planilha de 23/11
  e vêm de trocas anteriores: um crédito de R$ 254.003,51 em despesa
  administrativa (4T, 03/11) e R$ 90,43 de receita da CCH (4T, 09/11, numa
  linha do banco de R$ 2.490,21 que a planilha agora dá como R$ 2.399,78).
  Na DRE do 4T elas tiram R$ 254.003,51 da despesa administrativa e põem
  R$ 90,43 na receita da CCH, até a conciliação decidir.
- **O resultado por regional com previsões (30/11/2026):** como a DRE, o
  Resultado por regional do histórico ganha o seletor "Só realizado / Com
  previsões" (`historico_regional` com `p_previsoes`, migration
  `20261130980001_regional_do_historico_com_previsoes.sql`), para o
  fechamento do trimestre ler por competência, como o Fechamento.
- **Recarregado em 30/11/2026 (02:45 a 02:48, pela tela, sessão do Tiago):**
  as cinco cargas trocadas pela versão de 29/11 da planilha financeira,
  porque o 3T mudou de novo nela.
  1ª carga 56.715 movimentos, 3T 7.342, cauda 2.024, só DRE 419, previsões
  5.166. Antes, a troca passava a ligação com a baixa só pela digital; a
  migration `20261130980002_troca_passa_a_baixa_pelo_conteudo.sql` a passa
  também pelo conteúdo (conta, valor, as 8 primeiras letras do fornecedor e
  até 31 dias), como a ligação com o banco, porque a versão nova mudou a
  digital de linhas com baixa e a troca seria recusada. As 88 ligações com
  baixa passaram. Cauda: as 1.642 ligações com o banco ficaram (1.635 pela
  digital e 7 pelo conteúdo). Previsões: 945 (935 pela digital, 6 pelo
  conteúdo e 4 mantidas). No 3T, com previsões, o lucro líquido é de
  R$ 2.942.201,11 na California (o Fechamento de 30/11 dá R$ 2.947.001,11:
  só a DIV-056), R$ 648.015,44 na CCH (R$ 648.015,49 no Fechamento),
  R$ 1.972.464,99 na Hitlab e −R$ 161.017,15 na Ventura, iguais. O
  resultado por regional da CCH, com previsões, fecha com a DRE. As
  diferenças com o regional e a consolidada do Fechamento estão no registro
  (DIV-020, 054, 055, 057 e 058).
- **As 4 previsões mantidas são do 4T** e não estão na planilha de 29/11: as
  2 de 23/11 (crédito de R$ 254.003,51 em despesa administrativa e
  R$ 90,43 de receita da CCH) e dois custos de 09/11 (R$ 4.830,00 e
  R$ 14.030,57). Ficam até a conciliação decidir.
- **Recarga das previsões leva a cauda e o só DRE junto:** a planilha muda o
  3T e outubro entre versões; trocar só as previsões deixa as cargas em
  versões diferentes, e a DRE do sistema deixa de bater com a da planilha.
- **Competência decidida linha a linha (30/11/2026, DIV-057):** a regra
  continua "vale o Tipo". Quando o Tiago decide outro trimestre para uma
  linha, a exceção entra em `COMPETENCIA_DECIDIDA`, em
  `scripts/historico-financeiro/padronizar.ts`, pela digital da linha, e a
  carga ativa é acertada por migration. Se a planilha mudar a linha, a
  exceção deixa de valer e vira a pendência "Competência decidida sem linha".
  A primeira é a linha 41884 da Conta Santander Califórnia (R$ 1.872,85, Tipo
  `CO 3T 2026` no job de pagamentos atrasados do 4T): vale o 4T, a
  competência do job (migration `20261130980003_custo_da_linha_41884_no_4t.sql`).
  No 3T, com previsões, o lucro líquido da California passa a
  R$ 2.944.073,96. A diferença com o Fechamento de 30/11
  (R$ 2.947.001,11) fica em −R$ 2.927,15: os R$ 4.800,00 da DIV-056 e os
  R$ 1.872,85 que a aba DRE da planilha ainda conta no 3T.

## Outubro no sistema (30/11/2026)

Pedido do Tiago (30/11): "acertar Outubro, trazendo os lançamentos relativos a
esse mês para o sistema". As contas começam no sistema em 03/11 (recomeço):
a linha do banco de antes disso não entra na fila da conciliação, e o Extrato
contínuo mostra o histórico e as baixas antigas até a véspera, com o "Ajuste
de abertura" calculado (16/11). O ajuste é o LÍQUIDO do que falta de outubro:
pagamento que entra o faz subir, recebimento o faz descer, e ele só chega
perto de zero quando tudo entrar.

- **Baixas ligadas à planilha (fases 1 e 2, pela tela e com o login do
  Tiago):** 16 baixas de PP já feitas ligadas às linhas da planilha
  (`ligarBaixaAoHistorico`; 7 do só DRE, 2 da cauda e as 7 do AMB-1003 de
  agosto e setembro, que contavam duas vezes no Extrato) e 8 PPs aprovadas
  baixadas pela linha da planilha (`baixarParcelaPeloHistorico`,
  R$ 141.935,00). A baixa já conciliada com uma linha do banco de antes do
  início não se liga (`ligar_baixa_ao_historico` recusa): ela já conta no
  Extrato, e a linha do só DRE não entra nele.
- **Recebimentos:** NF 5916 e NF 6022 baixadas pela data da planilha e
  ligadas. Três recebimentos contavam duas vezes no Extrato (o título baixado
  e conciliado com a linha do banco de outubro, e a linha da cauda solta): NFs
  5932, 6068 e 6024. A conciliação foi desfeita (era "ligação": a baixa fica)
  e a baixa foi ligada à planilha (a 5932 pelo bruto e pelas cinco retenções
  que citam a nota). As NFs de outubro que faltam no sistema seguem com a
  sessão das NFs da Fin (decisões 276 e 288).
- **Pagamento de job do 4T que o sistema não registra vai para a cauda**
  (Tiago, 30/11: "Sim, levar"): a linha de custo operacional de job do 4T de
  2026 sem PP do sistema, ou de job que só existe na planilha
  (`pagamentoDeJobForaDoSistema` em `lib/historico-financeiro/empacotar.ts`).
  Antes ela ia para o só DRE: contava no resultado e não no saldo, e o ajuste
  de abertura carregava a diferença. O que o sistema já pagou continua no só
  DRE pela lista (a ligada a uma baixa e a que tem lançamento igual no
  sistema: mesma conta, dia e valor). Recarga de 30/11 (15:17, versão de
  29/11): 160 linhas saíram do só DRE para a cauda (−R$ 1.472.752,66: 101 de
  jobs só da planilha, 57 sem PP do sistema e 2 devoluções); cauda 2.024 →
  2.184, só DRE 419 → 259, as ligações herdadas pela digital (24 com baixas e
  1.642 com o banco na cauda; 37 com baixas no só DRE). O DRE não mudou (as
  mesmas linhas, em outra carga). Ajuste de abertura: California Santander
  R$ 3.334.123,89, BB R$ 725.770,83, Santander GoCrazy R$ 890.793,89.
- **Linha duplicada decidida (30/11/2026, DIV-069):** o bloco de tributos e
  distribuição de 30/10 da aba Santander Go Crazy está duas vezes na planilha,
  e o banco pagou uma (R$ 518.825,88). Com o OK do Tiago ("Sim, tirar do
  sistema"), a padronização descarta a cópia pela digital
  (`LINHAS_DUPLICADAS_DECIDIDAS` em `scripts/historico-financeiro/padronizar.ts`;
  sem linha, vira a pendência "Linha duplicada decidida sem linha") e a cauda
  de outubro foi recarregada sem as 24 linhas (2.184 → 2.160). Lucro líquido do
  3T com previsões: California R$ 2.716.612,18, CCH R$ 589.661,00, Hitlab
  R$ 1.926.208,67; o 2T e o 4T sobem pelo custo que sai. Ajuste de abertura da
  Santander GoCrazy: R$ 366.779,75.
- **As 10 transferências de outubro que faltavam (30/11/2026, migration
  `20261130980010`):** no Extrato dia a dia (banco × sistema), a corrente só
  não fechava de 26 a 30/10 pelas varreduras de aplicação e resgate (California
  Santander ↔ ContaMax, 5; BB California ↔ Rende Fácil, 2; Santander GoCrazy ↔
  ContaMax, 2) e pelo resgate da XP GoCrazy de 30/10 (R$ 500.174,86). As outras
  70 de outubro foram lançadas entre 28/10 e 02/11, antes de o início das contas
  passar para 03/11; desde então `_efetivar_transferencia` recusa data anterior
  ao saldo inicial, e a tela não tinha caminho. Decidido pelo Tiago ("Migration
  única"): criar as 10 uma vez, como a regra do banco cria (transferência, duas
  pernas, a perna da conta ligada à linha do banco, linha conciliada pela regra;
  a da XP como "baixa", igual às outras da XP), com a auditoria da tela, sem a
  trava da data. A regra não mudou. TR-00124 a TR-00133. Ajuste de abertura:
  California Santander R$ 1.551.697,80 (ContaMax R$ 14.648,13), BB California
  R$ 1.102.015,66 (Rende Fácil R$ 132.975,94), Santander GoCrazy
  −R$ 101.488,64 (ContaMax R$ 68.516,98); conferido na tela.
- **O que falta de outubro, conta a conta (banco − Extrato, 01/10 a 02/11):**
  California Santander R$ 1.559.093,49 (NF 6354 R$ 1.595.697,28 em 26/10, à
  espera da sessão das NFs; o resto, −R$ 36.603,79, são pagamentos só no DRE,
  como as PPs não baixadas de 28/10, recebimentos de 29/10 só no DRE e resíduos
  pequenos de lote); BB California R$ 1.234.991,60 (NF 6222 R$ 1.234.292,23 em
  23/10 e NF 6233 R$ 720,54; o par BB + Rende Fácil antes de outubro fecha em
  zero); Santander GoCrazy −R$ 24.878,13 (pagamentos pequenos de 01, 08 e
  14/10); Santander Hitlab zero (só a data trocada 23↔26/10). As contas de
  aplicação não têm extrato de outubro: a diferença delas por dia é a das
  próprias transferências.
- **NFs de outubro baixadas pela planilha (30/11/2026):** a sessão das NFs
  registrou a 6354 (DEE-1001, R$ 1.595.697,28), a 6291 (R$ 26.500,00) e a 6349
  (R$ 7.000,00). Baixadas no Contas a Receber nas datas da planilha (26/10,
  30/10 e 23/10, California Santander) e ligadas às linhas dela: a 6354 à do
  só DRE, as outras duas às da cauda. O ajuste da California Santander foi a
  −R$ 43.999,48.
- **O job do sistema de cada chave da planilha, com retrato novo (30/11/2026):**
  o casamento é pelo nome no financeiro, e o retrato dos jobs do sistema era de
  25/10 (85 jobs; hoje 194 abertos ou finalizados): 99 chaves estavam sem job.
  Dois jobs do sistema com o mesmo nome eram casados com o último da lista, sem
  aviso: a chave da Deezer Sessions Pacubra estava no DEE-1002, mas as PPs e as
  receitas (6354 e a previsão das 6409/6410, R$ 3.059.449,73) são do DEE-1001.
  Agora o nome repetido vira a pendência "Job do sistema com nome repetido" e a
  chave fica sem job até a decisão em `JOB_DECIDIDO` (`padronizar.ts`).
  Decidido pelo Tiago: Deezer Sessions Pacubra → DEE-1001; Tako → CHE-1001 (a
  receita prevista é o valor dele); Materiais Ambulantes Extra → AMB-1083
  (idem); Gocase Fee Extra fica no GOC-1001 (a linha da planilha reúne o
  GOC-1001 e o GOC-1003, de mesmo valor). Resultado: 102 chaves ganham job, a da
  Deezer troca, a do AMB-1035 (cancelado) sai. Nas cargas de período e de
  previsões, que só mudam no job ligado, pela migration `20261130980011` (as
  previsões não foram recarregadas: o arquivo novo é de outra data e tiraria as
  ligações de novembro); a cauda e o só DRE, recarregados pela tela. A cauda
  perdeu uma nota (a NF 6390, do AMB-1093, que agora está no sistema e já tem a
  nota registrada nele). DRE e Extrato iguais.
- **NFs 6222 e 6233 na cauda (30/11/2026, Tiago: "Cauda agora, título
  depois"):** NFs de vários jobs, que o sistema ainda não registra (o Novo
  faturamento cobre um job só). A parte do 4T estava no só DRE e faltava no
  Extrato da BB (R$ 1.234.292,23 da 6222 em 23/10 e R$ 720,54 da 6233 em 29/10);
  a do 2T e do 3T já estava na cauda. As 7 linhas vão para a cauda pela digital
  (`LINHAS_NA_CAUDA_DECIDIDAS` em `lib/historico-financeiro/empacotar.ts`; se a
  digital sumir, o empacotamento avisa). Quando a NF entrar como título, a
  baixa se liga à linha da cauda e não conta duas vezes. Ajuste da BB:
  −R$ 132.997,11; par BB + Rende Fácil: −R$ 21,17. Cauda 2.160 → 2.167 linhas,
  só DRE 259 → 252.
- **O que falta de outubro depois disso (banco − Extrato, 01/10 a 02/11):**
  California Santander −R$ 36.603,79, Santander GoCrazy −R$ 24.878,13, BB
  California −R$ 21,17, Santander Hitlab zero. São pagamentos que estão só no
  DRE (PPs não baixadas, incluindo as 6 seguradas) e resíduos pequenos de lote.
- **PPs de outubro pagas por fora, no sistema (30/11/2026, Tiago: "Sim, seguir"):**
  baixadas pela linha da planilha (`baixarParcelaPeloHistorico`, data e conta da
  linha, 02 Custo Operacional / 999 Geral, PIX): PP-00128, 00134 e 00137
  (GoCrazy 08/10, R$ 5.000; o dia fecha com elas). Aprovadas com o login do
  Tiago, com a data da planilha, e baixadas do mesmo jeito: PP-00503, 00509 e
  00518 (NF 000693 do fornecedor, R$ 24.000, registrada antes de aprovar, como a
  tela exige; 26/10) e PP-00161 (verba, R$ 900, 14/10). Ficaram com o Tiago: a
  PP-00259 (uma de quatro PPs da mesma fatura, 251, 252, 259 e 262, R$ 13.100;
  o banco pagou quatro boletos em 28/10, R$ 10.821,14, que não batem PP a PP) e
  as PP-00388 e 00136, "geradas" (falta o envio pelo GP do job).
- **3T sem PP na cauda (30/11/2026, Tiago: "Levar para a cauda"):** pagamentos do
  3T sem PP do sistema, pagos por fora em outubro, de jobs que passaram a existir
  no sistema depois. Só as 16 linhas que o banco prova dia a dia (GoCrazy,
  WSL Challenger, R$ 18.678,14; California Santander, R$ 32.741,12), pela digital
  em `LINHAS_NA_CAUDA_DECIDIDAS`; não por uma regra do Tipo, porque há dia que já
  fecha com a linha fora do Extrato (20/10: R$ 60,7 mil do 3T sem PP). Cauda
  2.167 → 2.183, só DRE 252 → 236. Ajustes: California Santander R$ 13.641,64,
  Santander GoCrazy −R$ 77.810,50.
- **O que falta de outubro (banco − Extrato):** Santander GoCrazy −R$ 1.199,99
  (PP-00136); California Santander +R$ 21.037,33 líquido: recebimentos só no DRE
  de 29/10 (ANI-1002, 1003 e 1008) e 27/10, com a sessão das NFs; a fatura dos
  quatro boletos de 28/10; a PP-00388 (06/10); duas linhas de R$ 4.000 de 08/10
  com PP da numeração antiga; baixas do sistema com data trocada (PP-00303,
  00571, 00636) e resíduos de lote. BB −R$ 21,17; Hitlab zero.
- **Retenção de NF do sistema fica no só DRE com o bruto (30/11/2026, NF 6307):**
  a planilha lança o recebimento bruto (REC) e o imposto retido (CT) em linhas
  separadas. A do REC de job do sistema fica no só DRE; a do CT, sem job, caía
  na cauda. Ligada a baixa às duas, o recebimento sumiria do Extrato (a baixa
  ligada a linha da cauda não se repete). Pela regra do só DRE (o que o sistema
  registra, ligado a uma baixa, fica no só DRE), a linha do imposto retido entra
  na lista do só DRE junto com o bruto (`so-dre/linhas.json`). NF 6307 (ANI-1008):
  baixada em 29/10, R$ 38.094,39 com ISS de R$ 761,89, ligada às duas linhas;
  ajuste da California Santander −R$ 24.452,75. Antes de ligar uma NF com
  retenção, conferir a carga das linhas de imposto.
- **Pagamento por fatura, não PP a PP (30/11/2026, Tiago: "Sim, aplicar"):**
  quando o financeiro não acha a correspondência, a planilha acha: a observação
  das linhas traz o número das faturas e a descrição avisa quando o valor foi
  ajustado ao boleto. Quatro faturas de locação do BOC-1003 (6806, 6807, 6825 e
  6824, R$ 19.309,14) = dez parcelas de oito PPs (251, 252, 259, 262, 264, 726,
  727, 728) no centavo; o banco pagou R$ 19.323,43 (os R$ 14,29 a mais são juros,
  anotados na planilha). Baixadas por dia, na conta e data do banco, e ligadas às
  linhas da planilha do mesmo dia (soma igual): 02/10 R$ 7.261,09 (PP-252 e
  R$ 1.261,09 da PP-728, baixa parcial — a duplicata não segue a divisão das
  PPs) e 28/10 R$ 10.821,14 (o resto da 728, 251, 259, 262, a 1ª parcela da 264
  e as 726 e 727, com juros de R$ 9,76, R$ 1,77 e R$ 2,76 na própria baixa).
  PPs 259, 726 e 727 aprovadas com o login do Tiago (boleto fora do cadastro,
  data 28/10). A baixa da 1ª parcela da PP-264 lançada pelo financeiro em 05/10
  sem banco foi cancelada (com motivo) e refeita em 28/10. Avulso fica só para o
  pagamento sem PP nenhuma. Ajuste da California Santander −R$ 7.612,12.
- **NFs de Fortaleza 146 a 151 e a 6382 (30/11/2026):** registradas pela sessão
  das NFs pelo XML; baixadas aqui. As seis de Fortaleza (Agência California, ISS
  de 5% retido, R$ 103.355,97 bruto) em 27/10 na California Santander, com o ISS
  do XML; o banco recebeu um PIX só, de R$ 98.188,17, igual ao líquido. As
  baixas ficaram ligadas às 14 linhas da planilha do dia (7 de bruto e 7 de
  ISS, soma igual). As linhas são de jobs do 3T só da planilha e estão na
  cauda; a metade do 4T da 147 (R$ 9.025,01) estava no só DRE e foi à cauda pela
  digital (`LINHAS_NA_CAUDA_DECIDIDAS`), para a nota ficar inteira num lugar só.
  A NF 6382 (Hitlab, R$ 340,00) em 05/10, ligada à linha do só DRE (o banco tem
  o PIX nesse dia). Ajuste da California Santander: diferença de outubro
  −R$ 9.581,44 líquido; 27/10 fica com R$ 2.224,16 (baixa do sistema com data
  trocada e centavos).
- **NFs 6303 e 6307 reemitidas pelo XML (30/11–01/12/2026, Tiago: "Sim,
  desfazer" e "Baixar 50.026,41"):** as baixas foram desfeitas pela tela (com
  motivo) para a sessão das NFs reemitir as notas, e refeitas. A 6307 voltou
  em 29/10 com ISS de R$ 761,89, ligada às mesmas duas linhas. Na 6303, o banco
  recebeu R$ 50.026,41 (o valor da nota) e só a linha 58201 da planilha tem
  R$ 50.026,42 (erro da planilha, DIV-060). A baixa de recebimento não passa do
  título, e a ligação exige soma igual; por isso a baixa é de R$ 50.026,41, sem
  ligação, e a linha 58201 foi da cauda para o só DRE (lista do só DRE). O
  Extrato de 30/10 passou a bater com o banco no centavo; o R$ 0,01 fica só no
  DRE até a planilha ser corrigida.
- **NF 6233 e NF 6539 baixadas; PP-642 aprovada e a linha de R$ 688,19 na
  cauda (01/12/2026):** a 6233 (R$ 175.771,55, BB 29/10) foi baixada e ligada
  às três linhas da cauda que a registram (44261, 44262 e 44263); o ajuste do BB
  não mudou. A 6539, recebida pelo Paypal em três parcelas: a de 07/07 e a de
  24/08 ligadas às linhas 51 e 53 da carga do 3T; a de 16/09 fica sem ligação,
  por ser depois do início da conta (como a 6393), à espera do extrato. Na
  Santander California de 05/10, a PP-642 (R$ 1.092,00, NF 635) foi aprovada
  com a data da planilha e baixada pelo histórico; a outra linha do dia
  (56555, R$ 688,19, PP de código antigo de job do 3T) não tem PP no sistema e
  foi do só DRE para a cauda, pela mesma regra dos pagamentos do 3T sem PP
  (Tiago: "Sim, fazer"). Recarregado o só DRE primeiro e a cauda depois; as
  ligações da cauda continuaram de pé.
- **Outubro na California Santander, dia a dia (01/12/2026, Tiago: "Sim, as 4",
  "Sim, todas", "Linha vai p/ só DRE", "Linha para a cauda" e "Sim, seguir"):**
  quatro baixas do financeiro estavam em dia diferente do banco e foram
  canceladas com motivo e refeitas pelo histórico, na data do banco: PP-636 em
  30/10 (saiu com a PP-635 num PIX só; a baixa de 29/10 estava conciliada com o
  PIX de outra despesa), PP-267 em 21/10 (lote de R$ 8.600,00), PP-76 em 09/10 e
  PP-34 em 09/10, esta ligada à linha da cauda que a registra (antes contava duas
  vezes). Foram para a cauda, pela digital, 35 linhas do só DRE que o banco
  pagou e o sistema não tem como PP: três PPs de código antigo de jobs do 4T
  (08/10), duas despesas do Bees Bootcamp (08/10), uma verba do Deezer Sessions
  (19/10), a PP-157 cancelada no sistema e paga no lote de 21/10 e os 28
  recebimentos de centavos do mês. O IOF do mútuo de 15/10 estava duas vezes (o
  lançamento do sistema, conciliado pela regra do banco, e a linha da cauda): a
  linha foi para o só DRE. Recarga em duas fases (primeiro o só DRE e a cauda
  com as 35 linhas; depois a cauda e o só DRE com o IOF), porque a linha que
  troca de lado não pode estar nas duas cargas ao mesmo tempo.
- **PP-557 e PP-571 (01/12/2026, Tiago: "Cancelar a baixa" e "Cauda, como pago
  em dobro"):** a baixa da PP-557 (R$ 2.210,00), registrada em 03/11 com data de
  27/10, não tem pagamento no banco em nenhuma conta em outubro nem em novembro,
  nem linha na planilha; foi cancelada com motivo, e a PP voltou para a fila de
  pagamento. A PP-571 (R$ 75,00) foi paga duas vezes pelo banco, em 28/10 e em
  11/11, pelos mesmos galões; o sistema tem a baixa de 11/11, e a linha de 28/10
  foi do só DRE para a cauda como saída real. Fecharam 27 e 28/10.
- **PP-77, PIX para a chave errada (01/12/2026, Tiago: "Como a planilha"):** em
  08/10 o PIX da PP-77 foi para a chave de outro fornecedor, que devolveu em
  15/10; a PP foi paga de novo em 20/10, na chave certa. A baixa foi cancelada e
  refeita em 20/10, ligada à linha da planilha; a saída de 08/10 e a volta de
  15/10 (linhas 56731 e 57355) foram do só DRE para a cauda, e se anulam no DRE.
  O "saiu e voltou" da conciliação não serve aqui, porque exige saída e volta no
  mesmo dia. Fechou 15/10; 20/10 fica para o acerto do lote do dia. Os PIX de
  08/10 e 15/10 (e o de 29/10 da PP-636) ficam pendentes na conciliação: a tela
  não concilia pela cauda essas linhas de antes do início da conta.
- **Lote de 20/10 (01/12/2026, Tiago: "Sim, duas metades", "Sim, as 9" e
  "Cauda e segurar a PP-1167"):** a PP-103 (R$ 75.000,00) tinha uma baixa única
  em 20/10 sem banco; o banco pagou R$ 37.500,00 em 20/10 e R$ 37.500,00 em
  09/11. A baixa foi cancelada e refeita nas duas datas: a primeira pela linha
  da planilha de 20/10, a segunda pelo PIX de 09/11 (que estava conciliado com a
  previsão da planilha) e ligada à previsão. Com isso, o dia fecha no centavo
  com uma única combinação: dez linhas do só DRE pagas pelo banco sem PP no
  sistema foram para a cauda (influenciadores e despesas de jobs do 3T, PPs de
  código antigo do 4T e os insumos do Trident Festa Debut, R$ 36.669,53). Os
  leques, a diária e uma tarifa da planilha não saíram nesse dia e ficam no só
  DRE. A PP-1167 (R$ 2.000,00, Trident Festa Debut) fica segurada até o GP
  explicar as PPs do job: a PP-246 está cancelada e o banco pagou três PIX de
  R$ 6.000,00 do job em outubro.
- **01/10, 22/10, 30/10 e o BB (01/12/2026, Tiago: "Sim, os três", "Pelas PPs",
  "Sim, cancelar e refazer", "Sim, as duas", "Sim, só DRE"):** em 01/10, a
  baixa da NF 5903 (R$ 100.000,00) estava ligada às quatro linhas da nota, mas
  uma delas ficava no só DRE e faltava no Extrato: a baixa foi cancelada e
  refeita igual (o sistema só desfaz a ligação cancelando), e a nota inteira
  foi para a cauda; a restituição de ISS da NF 6120 (R$ 2.600,00), já no sistema
  e conciliada com o TED, saiu da cauda para o só DRE; a PP-294 teve a parte em
  aberto (R$ 4.104,00) baixada pelo histórico; as PPs do Trident Festa Debut
  criadas pelo GP em 12/11 foram aprovadas e baixadas nas datas do banco
  (PP-1170, carrinho, em 01/10; PP-1166, chaveiros, em 01/10 e 20/10, a segunda
  metade ligada à linha que já estava na cauda). PP-1167 e PP-1174 seguem em
  aberto para o GP confirmar. Em 22/10, a PP-241 foi refeita em 20/10, ligada à
  linha da cauda em que o banco a pagou, e a PP-234 foi aprovada e baixada em
  22/10. A tarifa de 30/10 (R$ 35,64) e o rendimento de 31/10 do BB (R$ 21,17)
  não estão nos extratos e foram para o só DRE (DIV-078 e DIV-079); o carrinho do Trident está no job errado na Fin (DIV-077). Outubro
  fecha dia a dia nas quatro contas, menos a PP-388 (06/10) e a PP-136 (08/10,
  GoCrazy), que esperam o GP enviar.
- **Saldo de abertura das contas (01/12/2026, Tiago: "Sim, corrigir", "Sim,
  refazer em 09/09" e "Sim, registrar DIV"):** a conferência do saldo na véspera
  do início (02/11), lida em par conta corrente + aplicação, achou um erro de
  regra: numa conta cujo histórico começa do zero dentro da 1ª carga, a
  abertura somada era a do 3T (o saldo de 30/06/2026), contada duas vezes
  (Santander GoCrazy R$ 8.093,42, Santander Hitlab R$ 51.511,48, BB GoCrazy
  R$ 47.918,59 e BB Americas R$ 215.026,86). As migrations 20261201980001 e
  20261201980002 passam a abertura para a da carga mais antiga em que a conta
  aparece (zero se ela começa do zero nessa carga). A baixa da parcela 1 da
  PP-40 estava em 08/09 e a planilha a registra em 09/09: refeita em 09/09,
  ligada à linha. O saldo de setembro da própria Fin para a Santander
  California não bate com o movimento dela (DIV-080). Com isso, os pares fecham
  na véspera do início: BB + Rende Fácil e Hitlab + ContaMax em zero; Santander
  California + ContaMax em −R$ 11.063,54 (a PP-388, mais R$ 2,46 de centavos) e
  GoCrazy + ContaMax em −R$ 1.200,10 (a PP-136), as duas à espera do GP.
- **As sete contas sem saldo do banco começam em 03/11 (01/12/2026, Tiago: "Sim,
  com a planilha"):** XP California, XP GoCrazy, Bradesco California, Paypal
  California, BB GoCrazy, BB Americas e Fundo Fixo California tinham saldo
  inicial R$ 0,00 sem conferir o banco, início em 11/09 ou 01/10 e nenhum
  extrato no sistema; o saldo delas saía errado (XP California −R$ 1,65 mi, XP
  GoCrazy −R$ 2,50 mi). Em 02/11, o saldo da própria planilha (Fin de 01/12)
  bate no centavo com o do sistema em seis delas, e a migration 20261201980003
  passa as sete a começar em 03/11 com esse saldo, como as outras oito. O valor
  é da planilha; o extrato, quando chegar, confirma. No Paypal, a baixa da
  parcela 3 da NF 6539 (16/09) contava junto com a linha da planilha do mesmo
  dia; com o início em 03/11, ela foi ligada à linha pela tela, e o Paypal
  fecha em R$ 0,01 (centavo da planilha). As quinze contas fecham na véspera do
  início, menos a PP-388 e a PP-136, à espera do GP.
- **PP-388 e PP-136 regularizadas (01–02/12/2026, Tiago: "Pode enviar e aprovar
  diretamente pelo sistema com o meu usuário" e "Sim, aprovar fora do
  cadastro, mas depois da aprovação coloque como o método de pagamento pix"):**
  as duas tinham sido pagas pelo banco e estavam "geradas". A PP-136 (frete,
  R$ 1.200,00) foi enviada, aprovada com a NF 102 e baixada pelo histórico em
  08/10; o PIX de R$ 2.400,00 do dia ficou conciliado com ela e a PP-137. A
  PP-388 (ingressos do Baile MASP, R$ 11.066,00) teve o vencimento atualizado
  para passar no prazo de envio, foi enviada, aprovada fora do cadastro com a
  NF 01, forma de pagamento PIX, e baixada em 06/10 pelas duas linhas da
  planilha (dois PIX, de R$ 9.054,00 e R$ 2.012,00). Os dois PIX seguem
  pendentes na conciliação: a tela não concilia duas linhas do banco com uma
  baixa só. Com isso, as quinze contas fecham na véspera do início (centavos
  na Santander California, R$ 2,46, e na GoCrazy, R$ 0,10). Daqui em diante,
  todo pagamento passa pelo sistema (Tiago).
