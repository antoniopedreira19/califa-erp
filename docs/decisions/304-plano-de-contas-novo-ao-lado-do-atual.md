# 304 — Plano de contas novo ao lado do atual: os cadastros (entrega 1)

## Status

Aceita em 2026-12-08. O Tiago aprovou no protótipo "Plano de contas novo" (8qFdckJp, 08/12/2026) e pediu: "não quero que o plano de contas atual seja substituído. Quero que tenhamos ambos no sistema por enquanto". Depois: "Sim, começar" (pela entrega 1 do plano de implementação).

## Contexto

O plano de contas atual tem 16 tipos e 77 subtipos. Ele classifica cada lançamento e é o que se confere com a planilha do financeiro; as divergências documentadas valem sobre ele. Treze tipos só têm o subtipo "Geral (provisório)", e vários códigos da planilha (segurança, manutenção das sedes, transporte administrativo, todo o marketing) não têm subtipo no sistema.

O plano novo foi desenhado para a DRE gerencial pelas linhas decididas em 28/10 (faturamento líquido, lucro bruto, SG&A, EBITDA, resultado financeiro, IR e CSLL, lucro líquido). A virada está prevista para janeiro de 2027. Até lá, os dois planos convivem.

## Decisão

1. **O plano atual não muda.** Continua classificando os lançamentos e sendo o do controle com a planilha.
2. **O plano novo é um cadastro próprio**, ao lado: os códigos de hoje ficam, entram 27 subtipos e os "Geral (provisório)" não existem nele. Cada subtipo guarda a linha da DRE gerencial em que soma e a conta contábil padrão (a ponte).
3. **O de-para do plano atual para o novo** é um cadastro: cada subtipo atual aponta para um ou mais subtipos novos. Com um alvo, o de-para é direto; com mais de um (12 subtipos em 08/12), a escolha será de quem lança.
4. **A escolha do subtipo novo será opcional até a virada**, sem fila de pendência; em janeiro passa a ser obrigatória (Tiago, 08/12). Ela entra na entrega 5.
5. **O plano contábil entra como cadastro de consulta** (240 contas, 157 analíticas, um plano só para todos os CNPJs). O livro em partidas dobradas e as demonstrações por CNPJ são outra frente.
6. **A tela do plano de contas fica em cinco abas:** Atual (a de sempre, sem mudança), Novo (em validação), De-para atual → novo, Contábil e Ponte novo → contábil. As quatro novas são só de leitura. A aba fica no endereço (`?aba=`).

## As entregas seguintes (fora desta)

2. De-para dos códigos da planilha (Grupo + Cod) para o plano novo.
3. DRE por empresa nos dois planos, com o seletor de plano.
4. DRE consolidada e por regional nos dois planos.
5. Bloco "No plano novo (opcional)" nos formulários de lançamento.
6. Lista para reclassificar os lançamentos sem subtipo novo.
7. Virada de janeiro: escolha obrigatória.

A DRE hoje lê só do histórico da planilha. Por isso a DRE no plano novo (entregas 3 e 4) sai do código da planilha, e não da escolha feita no formulário.

## Entrega 2 (08/12/2026): o de-para dos códigos da planilha

Cada par Grupo + Cod do histórico da planilha tem um destino no plano novo (`plano_depara_planilha`). O Cod entra normalizado como a soma vai ler: minúsculo, sem espaço nas pontas, vazio como "". Em 08/12 eram 190 pares e 70.839 linhas, todos cobertos:

| Como chega | Pares | Linhas | O que é |
| --- | --- | --- | --- |
| Direto | 77 | 64.056 | O código tem subtipo próprio no plano novo |
| Sem destino | 19 | 3.598 | Não há subtipo novo que sirva: fica só a linha da DRE. É o custo tributário sem imposto identificado (em Impostos sobre o faturamento, como hoje), o empréstimo sem natureza e o imobilizado sem subcódigo (abaixo da DRE) |
| Cai em Outros | 36 | 2.615 | Sem subcódigo próprio: fica em Outros do grupo até ser reclassificado |
| Outro tipo | 41 | 428 | Lançado num grupo que não é o do subcódigo (CF · Job, DA · Sis): segue o subcódigo e muda de linha na DRE nova |
| A revisar | 17 | 142 | O destino é uma proposta incerta |

Regras aplicadas, da proposta que o Tiago aprovou em 08/12: o código lançado no grupo errado segue o subcódigo no grupo certo; os códigos de despesa administrativa e comercial que repetem um custo fixo (assinaturas, sistemas, aluguel, limpeza, manutenção das sedes) vão para o subtipo de custo fixo; CF · Man e CF · Sed vão para Manutenção fixa das sedes; PL (bonificação) vai para 05.003; MK (Makkna) vai para marketing, a revisar.

A tela ganhou a aba **De-para planilha → novo**, de leitura, com o número de linhas de cada par (função `plano_depara_planilha_uso`, que roda com a permissão de quem chama) e o filtro por caso.

Nada muda em `historico_movimentos` nem nos relatórios: a soma pelo plano novo entra na entrega 3.

## Revisão 2 do plano novo (12/12/2026)

O Tiago conferiu o plano novo contra o modelo de DRE gerencial do documento do plano de contas e pediu que ele se aproximasse do modelo. A revisão passou pelo protótipo (8qFdckJp, versão de 12/12) e foi aprovada com sete decisões, todas pela recomendação ("Concordo com todas"; depois "Sim, aplicar").

**O tipo passa a ser a linha da DRE gerencial.** Continuam só dois níveis, tipo e subtipo. O SG&A não é tipo: é o total dos tipos 05, 06 e 07. O plano novo vai de 15 tipos e 91 subtipos para **13 tipos e 98 subtipos**:

| Tipo | Linha da DRE | Subtipos | De onde vem |
| --- | --- | --- | --- |
| 01 Faturamento | 1 | 7 | Receita de job por serviço (Ativação, Conteúdo, Mídia, Fee, Always On), Save e Outras receitas, nessa ordem |
| 02 Impostos sobre o faturamento | 2 | 3 | ISS, PIS e COFINS (eram do Custo tributário) |
| 03 Benefícios fiscais | 3 | 4 | Novo. Os três créditos de PIS e COFINS do documento e o benefício de ISS e PERSE que a DRE por regional já calcula. Calculado, não recebe lançamento |
| 04 Custo operacional | 4 | 3 | Custo de produção, BV e Pagamento a maior (transição: sai na virada) |
| 05 Despesa com pessoal | 5.1 (SG&A) | 17 | Os mesmos subtipos e códigos |
| 06 Despesas gerais e administrativas | 5.2 (SG&A) | 30 | Custo fixo (sem a tarifa bancária), Despesa administrativa e Despesa trabalhista, mais "Impostos e taxas" |
| 07 Despesas comerciais e marketing | 5.3 (SG&A) | 12 | Despesa de marketing e Despesa comercial |
| 08 Depreciação e amortização | 6 | 2 | Novo. Zerado até existir inventário |
| 09 Resultado financeiro | 7 | 8 | Receita financeira, juros, câmbio, tarifa bancária e IOF do mútuo |
| 10 IR e CSLL | 8 | 2 | IRPJ e CSLL (eram do Custo tributário) |
| 11 Distribuição de lucros | abaixo da DRE | 2 | |
| 12 Imobilizado | abaixo da DRE | 4 | |
| 13 Empréstimos e mútuos | abaixo da DRE | 4 | |

As sete decisões:

1. **SG&A em três tipos**, como o documento, e não os seis tipos de hoje somados.
2. **Custo tributário do histórico:** não se abre. Todo ele fica no total de Impostos sobre o faturamento; IR e CSLL fica vazio no histórico. O lucro líquido não muda; faturamento líquido, lucro bruto e EBITDA do histórico saem menores do que seriam. Em 2025–26 são 1.970 linhas e R$ 22,3 milhões.
3. **Benefícios fiscais com quatro subtipos**, todos calculados: os créditos de PIS e COFINS (documento) e o benefício de ISS e PERSE (o cálculo de hoje).
4. **Receita histórica por serviço já na entrega 3.** O histórico guarda o serviço de cada job (`historico_jobs.servico_id`) e cobre 99,97% da receita de 2025–26. Save e BV não têm marca no histórico: ficam vazios nele.
5. **Conteúdo fica vazio** enquanto o cadastro de projetos não tiver o serviço "Conteúdo". Criar o serviço é do módulo de projetos, e fica para depois.
6. **"Outros impostos" vira "Impostos e taxas"** (06.028), em gerais e administrativas, como no documento.
7. **Três junções:** os "Outros" de custo fixo e de administrativa (06.030); os "Outros" de marketing e de comercial (07.012); as duas "Mídia" (07.002).

**Os de-para depois da revisão.** Atual → novo: 110 pares; os 77 subtipos atuais continuam cobertos e 12 pedem escolha (Receita › Geral agora abre nos sete subtipos de Faturamento). Planilha → novo, os mesmos 190 pares e 70.839 linhas:

| Como chega | Pares | Linhas | O que mudou |
| --- | --- | --- | --- |
| Direto | 91 | 59.609 | Ganhou o que era "outro tipo" entre grupos que agora são o mesmo tipo (CF, DA e DT; DM e DC; RF e DJ) |
| Pelo serviço do job | 1 | 4.645 | Novo caso: REC · Job não tem mais um destino só, sai do serviço do job da linha |
| Outro tipo | 26 | 230 | |
| Cai em Outros | 36 | 2.615 | |
| A revisar | 17 | 142 | |
| Só o total (era "Sem destino") | 19 | 3.598 | O valor entra só no total do tipo |

**Estrutura.** `plano_novo_tipos` ganhou `linha_dre` e `nota`; `plano_novo_subtipos` ganhou `nota` e `codigo_anterior` (o código de 08/12, só para a validação) e a `linha_dre` do subtipo passou a ser sempre a do tipo; `plano_depara_planilha` ganhou `tipo_novo_id` (o tipo em que o par soma, mesmo sem subtipo) e o caso `servico`. As linhas já gravadas foram recodificadas no lugar, nos dois tenants: o id de cada subtipo foi mantido, menos o dos três que se juntaram a outro. Nada além da tela de cadastro lia essas tabelas.

Os itens 2 e 6 da Decisão acima ("os códigos de hoje ficam, entram 27 subtipos"; "a linha da DRE no subtipo") valem como estavam em 08/12; a revisão 2 os substitui.

## ⚠️ **Projetos proprietários na estrutura (2026-12-15).**

O Gustavo pediu a referência dos projetos proprietários na estrutura da DRE e no Previsto x Realizado (relatório ainda em protótipo), com faturamento e custo em linhas próprias. O Tiago aprovou a inclusão, segundo o Gustavo. O plano novo passa de 98 para **100 subtipos**:

| Subtipo | Tipo | De-para do plano atual |
| --- | --- | --- |
| 01.008 Faturamento de projetos proprietários | 01 Faturamento | 01.999, como 8ª opção |
| 04.003 Custo de projetos proprietários | 04 Custo operacional | 02.999, como 3ª opção |

- Hoje são a Copa (California) e os projetos da CCH; em 2027 devem entrar outros. A linha é da unidade de negócio, não de cada projeto.
- `plano_novo_subtipos` ganhou `subgrupo`, a abertura dentro do tipo: "Faturamento de jobs" em 01.001 a 01.006 e "Custo de jobs" em 04.001, 04.002 e 04.998. Nenhuma tela a mostra ainda.
- **É só a referência:** as linhas nascem sem valor. A marca no projeto, no job ou na nota fica para a solução completa da unidade de negócio. No histórico, quem marca é o job (`historico_jobs.regional_planilha`: COPA ou CMH), e não o par Grupo + Cod; por isso o de-para da planilha não mudou. A entrega 3 precisa ler essa marca para dar valor às duas linhas.
- A ponte contábil das duas fica "a decidir".

Os números da revisão 2 acima (98 subtipos, 110 pares, oito pontes a decidir) valem como estavam em 12/12.

Migration `supabase/migrations/20261215980001_plano_novo_projetos_proprietarios.sql`.

## ⚠️ **A natureza de cada subtipo (2026-12-15).**

`plano_novo_subtipos.natureza` diz de que lado do caixa o subtipo fica: 10 de entrada, 78 de saída e 6 dos dois lados (tipos 11 e 13). Nos tipos 03 e 08 ela é nula: não passam pelo caixa. Quem usa é o Previsto x Realizado ([317](317-previsto-x-realizado.md)). O Tiago aprovou, segundo o Gustavo. Migration `20261215990001_plano_novo_natureza.sql`.

## Entrega 3 (26/12/2026): a DRE por empresa nos dois planos

A DRE por empresa (Relatórios › DRE › Por empresa) ganhou o seletor **Plano de contas: Atual × Novo (em validação)**, no endereço (`?plano=novo`). No plano atual a tela é a de sempre, e nada do plano novo é lido.

No plano novo, os mesmos lançamentos chegam pelo de-para da planilha:

- **Cada linha é um tipo** e abre nos subtipos. O SG&A abre nos três tipos dele. Abaixo do lucro líquido ficam os tipos 11, 12 e 13, as linhas da coluna Jobs (empréstimos entre empresas, perda) como hoje, e o "Reinvestimento no caixa".
- **O efeito de cada linha no resultado é crédito − débito**, que é o que a DRE de hoje soma em todos os grupos. A despesa aparece positiva e subtrai no subtotal.
- **A receita de job abre pelo serviço do job** (o da mesma carga do histórico). Sem job, ou job sem serviço, o valor fica só no total do Faturamento.
- **O que não tem subtipo fica numa linha "Sem abertura no histórico"** dentro do tipo: o custo tributário (todo ele), o imobilizado e o empréstimo sem código. Os subtipos ficam vazios e o total, preenchido.
- **O código da planilha que ainda não está no de-para** entra no total do tipo do grupo dele (`TIPO_NOVO_DO_GRUPO`) e é avisado no rodapé da tabela. Em 26/12 eram dois, ambos de 2026: DP · hos (R$ 5.305) e CF · endo (R$ 90).
- **Benefícios fiscais e Depreciação e amortização** aparecem sem valor.

**Conferir com a DRE de hoje** mostra o caminho do lucro líquido de um plano ao outro (o que sai do resultado e fica abaixo da DRE: imobilizado e empréstimos) e o reinvestimento no caixa dos dois, que é igual por construção: entram as mesmas linhas, com a mesma sigla, os mesmos grupos da DRE da empresa e as mesmas contas. Se um dia não fechar, a tela avisa em vermelho.

A soma vem da função `historico_dre_plano_novo` (o mesmo filtro de `historico_dre`, aberta por Grupo, Cod normalizado e serviço do job). O cálculo está em `lib/historico-financeiro/dre-plano-novo.ts`, com testes.

A consolidada e a DRE por regional continuam só no plano atual: são a entrega 4. Ao trocar de aba, o seletor volta para o plano atual.

## Entrega 4 (27/12/2026): a Consolidada e a DRE por regional nos dois planos

O seletor **Plano de contas** passou a existir nas três abas da DRE e acompanha a troca de aba (`plano` entrou nos filtros que as abas levam no endereço). As abas de detalhe da regional (Serviço, Imposto, SG&A e Projetos) ficam como hoje: só levam o plano no endereço, para a volta ao Resultado.

**Consolidada.** As quatro empresas lado a lado, cada uma com a DRE dela no plano novo (a da entrega 3), e o total até o lucro líquido. Abaixo da DRE cada empresa segue até o reinvestimento no caixa, sem total, como hoje. As linhas abrem nos subtipos.

**Por regional (o Resultado de uma empresa e a consolidada por regional).** Nada é rateado de novo: as linhas de hoje, já divididas pelas regionais com a regra do grupo delas, são reagrupadas nos tipos.

| Linha do plano novo | De onde vem, nas linhas de hoje |
| --- | --- |
| Faturamento, Impostos, Custo operacional | As mesmas linhas (o imposto é o teórico) |
| Benefícios fiscais | O benefício de ISS e PERSE, que sobe de depois do lucro para logo depois do imposto |
| 05 Despesa com pessoal | Próprio da regional, rateado e a bonificação (participação nos lucros) |
| 06 Gerais e administrativas | Custo fixo e administrativa (próprios e rateados) e a trabalhista |
| 07 Comerciais e marketing | Marketing e comercial (próprios e rateados) e, na CCH, a Makkna |
| Resultado financeiro | A receita financeira, os juros (que saem de "Juros e empréstimos") e a tarifa bancária |
| Abaixo da DRE | Imobilizado (com a Doca), empréstimos, perda e projetos proprietários |

**O que o de-para leva para outro tipo** (a tarifa bancária, CF · Tar, e o código lançado num grupo com o código de outro, como DA · Obr ou CF · Job) sai da linha de origem e entra no tipo de destino, com a mesma divisão por regional que a linha de origem deu a ele. Essas linhas vêm da função `historico_regional_plano_novo`; a divisão é a do próprio `montarRegional`, rodado só sobre elas. Em 2026, na California, são R$ 152 mil de tarifa bancária e R$ 151 mil de códigos em outro grupo; os juros são R$ 731 mil.

**O lucro após investimento de cada coluna é o mesmo nos dois planos**, por construção: tudo o que sai de uma linha entra em outra. A tela avisa em vermelho se não fechar.

Diferenças que ficam entre a visão por regional e a DRE por empresa, no plano novo:

- A regional não abre em subtipos: abre em próprio da regional e rateado, como hoje.
- O faturamento, o custo operacional e o imposto (REC, CO e CT) não remanejam. O salário lançado como tributo (CT · Sal, R$ 23 mil em 2025–26) continua no imposto pago da regional, e vai para pessoal na DRE por empresa.
- Os projetos proprietários ficam abaixo da DRE na regional, como hoje; na DRE por empresa, entram no faturamento e no custo.
- O imposto da regional é o teórico, com o benefício na linha seguinte; a DRE por empresa mostra o imposto pago, e o benefício fica sem valor.

## Em aberto

- A regra de distribuição dos créditos de PIS e COFINS por job e por regional (a definir com a contabilidade) e como o benefício entra na DRE por empresa.
- O serviço "Conteúdo" no cadastro de projetos.

- Os 17 pares "a revisar" e os 19 "sem destino" do de-para da planilha, os dois códigos novos sem de-para (DP · hos e CF · endo), e a edição do destino pela tela (hoje a tabela só se altera por migration).

- Oito pontes "a decidir": pagamento a maior, segurança e vigilância, aluguel de moradia, empréstimo de sócios, terreno, notas de sócio e as duas despesas de câmbio.
- Repasse e custo A dentro ou fora da receita e do custo; Arquiteto e Artista Hitlab como subtipos próprios.

## Arquivos

`app/(app)/financeiro/cadastros/plano-de-contas/`: `page.tsx` e `abas-do-plano.tsx` (novo). `lib/financeiro/plano-novo.ts` (novo). `lib/types.ts` (`PlanoNovoTipo`, `PlanoNovoSubtipo`, `PlanoDeparaAtual`, `PlanoContabilConta`, `LinhaDreDoPlanoNovo`). Migration `supabase/migrations/20261208600001_plano_novo_cadastros.sql` (tabelas `plano_novo_tipos`, `plano_novo_subtipos`, `plano_depara_atual`, `plano_contabil_contas`, com RLS, GRANT e a semente para os dois tenants). Entrega 2: migration `20261208700001_plano_depara_planilha.sql` (tabela `plano_depara_planilha` e função `plano_depara_planilha_uso`), tipos `PlanoDeparaPlanilha`, `UsoDoParDaPlanilha` e `ComoChegaDaPlanilha`. Revisão 2: migration `20261212300001_plano_novo_revisao_2.sql`. Entrega 3: migration `20261226300001_historico_dre_plano_novo.sql`, `lib/historico-financeiro/dre-plano-novo.ts` (e o teste), `app/(app)/relatorios/dre-historico/` (`dados.ts`, `page.tsx`, `tabela-dre-nova.tsx`). Entrega 4: migration `20261227300001_historico_regional_plano_novo.sql`; `lib/historico-financeiro/` (`consolidada-plano-novo.ts`, `regional-plano-novo.ts`, `no-em-colunas.ts` e os testes); `app/(app)/relatorios/_dre/` (`abas.tsx`, `tabela-em-arvore.tsx`, `dados-plano-novo.ts`) e as páginas `consolidada-historico`, `regional-historico`, `consolidada-regional-historico` e `_fechamento/pagina.tsx`.
