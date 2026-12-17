# 332 — A Home do GP e do produtor

**Data:** 2026-12-17
**Status:** aceita e implementada em 17/12/2026.
**Quem decidiu:** Gustavo, pelo protótipo "Home do GP e do produtor"
(https://claude.ai/artifact/VtH1Q9wJJUfLK2QT4HSg1m, duas rodadas).
**Relaciona-se com:** [320](320-home-do-financeiro.md) (a Home do Financeiro e do administrador),
[036](036-filtro-meus-e-produto-regional-nas-listas.md) (o "Meus" das listas),
[081](081-a-producao-presta-contas-da-verba-e-o-financeiro-aprova.md) (a prestação da verba),
[105](105-servico-interno-e-job-sem-faturamento.md) (os cards antigos),
[160](160-pp-pronta-para-envio-e-envio-pela-aba.md) (a PP pronta para envio),
[319](319-produtores-da-equipe-enviam-pp.md) (a chave de enviar PP).
**Migration:** nenhuma.

## O que é

A Home antiga dizia quantos; a nova diz **quais**. Três partes:

1. **Seus jobs:** quantos em andamento, os orçamentos abertos (GP) ou as PPs emitidas no mês
   (produtor), onde estão as PPs, e a tabela dos jobs (Acontecendo, Próximos, Já terminaram) com o
   prazo, as PPs em curso e o que espera pela pessoa em cada um.
2. **Precisa de você:** um card por tipo de pendência. O card escolhido abre, ao lado, a lista com o
   item, o job, o motivo, o valor e o link. A etiqueta de um job na tabela filtra a lista para ele.
3. **Atalhos.**

| | GP | Produtor |
|---|---|---|
| Cards | PPs rejeitadas, jobs devolvidos, verbas a prestar contas, PPs para enviar, versões para aprovar, jobs a faturar | PPs rejeitadas, verbas a prestar contas, PPs para enviar, mensagens novas |
| Etiquetas | Mensagens novas, jobs prontos para encerrar, férias para aprovar | |

## As regras

1. **Job da pessoa** é aquele em que ela é o GP ou o produtor responsável, emitiu ou enviou PP,
   escreveu no chat ou tem a chave de enviar PP. É mais estreito que o "Meus" das listas (036), que
   é a equipe do projeto. **Por isso o atalho "Meus jobs" pode abrir mais jobs que os da Home.**
2. **A pendência é de quem responde pelo job ou de quem fez a PP.** Quem só comentou vê o job, e não
   as PPs dos outros.
3. **A verba a prestar contas aparece para o GP e para o produtor** (e para o responsável da verba).
   É a verba paga sem prestação enviada, ou com a prestação reprovada (`verbaAguardaProducao`). O
   reembolso não presta contas.
4. **A PP gerada é de quem a emitiu até ficar pronta**; pronta, passa a quem envia: o GP do job ou
   quem tem a chave.
5. **Faturamento, devolução do financeiro e encerramento são do GP responsável.** Antes contavam a
   equipe inteira.
6. **Mensagem nova** é a que chegou depois da última leitura daquele chat (o geral ou o de PPs). A
   Home antiga contava todas as mensagens. Errata, alteração do financeiro e recusa de save, que o
   selo da página do job soma, não entram aqui.
7. **"Onde estão as PPs"** conta todas as PPs dos jobs da pessoa, emitidas por ela ou não. A próxima
   data de pagamento ignora as atrasadas.
8. **Job sem data** fica em Acontecendo. O encerrado sai da tabela, mas ainda conta em "a faturar".
9. **Se uma leitura falha, o painel inteiro avisa**: uma lista vazia por erro diria "Tudo em dia".

## O que saiu

**"Realizado a preencher"** do produtor nunca aparecia: conta `total_realizado` nulo, e a coluna
nasce com zero (5.254 linhas, nenhuma nula em 16/12/2026). **O freelancer ainda tem esse card e a
contagem antiga de mensagens.**

## Números da decisão (produção, 17/12/2026)

- 212 verbas pagas sem prestação enviada, R$ 213.272,28; 103 pagas há mais de 30 dias.
- Média de jobs por pessoa: GP, 8,8 na equipe e 7,4 nos dela; produtor, 11,8 e 9,3.
- O carregador foi rodado, só em leitura, para os 47 GPs e 30 produtores: as contagens de verbas,
  rejeitadas, devolvidos e faturamento bateram com o SQL, sem erro.

## Onde está

- `lib/home/producao.ts`: as regras, sem banco, com testes ao lado.
- `app/(app)/home/_producao/`: `carregar.ts` (duas ondas de consultas, o número delas não cresce com
  o de jobs), `painel.tsx` e `home-da-producao.tsx`.
- `app/(app)/home/_comum/leitura.ts`: a leitura que lança o erro, comum às Homes novas.
- `lib/home/carregar.ts` ficou só com o freelancer; `lib/home/escopo-meus.ts` saiu.
