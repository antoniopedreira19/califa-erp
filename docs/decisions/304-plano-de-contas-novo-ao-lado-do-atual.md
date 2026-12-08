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

## Em aberto

- Os 17 pares "a revisar" e os 19 "sem destino" do de-para da planilha, e a edição do destino pela tela (hoje a tabela só se altera por migration).

- Oito pontes "a decidir": pagamento a maior, segurança e vigilância, aluguel de moradia, empréstimo de sócios, terreno, notas de sócio e as duas despesas de câmbio.
- O custo tributário do histórico não diz qual é o imposto (1.704 linhas em 2025–26).
- Repasse e custo A dentro ou fora da receita e do custo; Arquiteto e Artista Hitlab como subtipos próprios.

## Arquivos

`app/(app)/financeiro/cadastros/plano-de-contas/`: `page.tsx` e `abas-do-plano.tsx` (novo). `lib/financeiro/plano-novo.ts` (novo). `lib/types.ts` (`PlanoNovoTipo`, `PlanoNovoSubtipo`, `PlanoDeparaAtual`, `PlanoContabilConta`, `LinhaDreDoPlanoNovo`). Migration `supabase/migrations/20261208600001_plano_novo_cadastros.sql` (tabelas `plano_novo_tipos`, `plano_novo_subtipos`, `plano_depara_atual`, `plano_contabil_contas`, com RLS, GRANT e a semente para os dois tenants). Entrega 2: migration `20261208700001_plano_depara_planilha.sql` (tabela `plano_depara_planilha` e função `plano_depara_planilha_uso`), tipos `PlanoDeparaPlanilha`, `UsoDoParDaPlanilha` e `ComoChegaDaPlanilha`.
