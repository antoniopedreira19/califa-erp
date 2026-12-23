# 354 — Duas aprovações nas PPs dos jobs de Pagamentos Atrasados

**Data:** 2026-12-23
**Status:** aceita e implementada em 23/12/2026.
**Quem decidiu:** o financeiro (pedido ao Gustavo em 23/12/2026), com o protótipo aprovado pelo Gustavo no mesmo dia. Liberado com o Antonio e o Tiago, porque mexe no Comitê.
**Protótipo:** https://claude.ai/artifact/5993Ukx3G448UhQ62PUhVm
**Revê:** a [223](223-comite-de-aprovacoes.md) ("basta um") e a [306](306-escopo-por-projetos-no-membro-do-comite.md), só nos jobs de Pagamentos Atrasados.
**Migrations:** `20261223980001_comite_duas_aprovacoes_pagamentos_atrasados.sql` e `20261223980002_comite_pedidos_da_dupla.sql`.

## O problema

Os jobs de Pagamentos Atrasados pagam fornecedores de PPs retroativas: períodos já fechados, cujo lançamento ou pagamento veio depois do fechamento. O ideal é que eles nem existam, porque atrapalham o controle real de despesas do período. Cada linha do job se refere a um job específico, com o que ficou em aberto nele. Há um job por BU e por trimestre, todos no projeto unificado "Pagamentos Atrasados" (F-0131/26). Os jobs são de pagamentos (decisão [266](266-job-de-pagamentos.md)).

Até aqui, uma aprovação bastava, de qualquer membro de Aprovações ou de um administrador. O financeiro pediu que toda PP desses jobs tivesse duas aprovações: uma sempre do mesmo aprovador e outra de um entre outros dois.

## Decisão

1. **Só nos jobs de Pagamentos Atrasados:** os jobs de pagamentos do projeto unificado escolhido na regra. Os outros jobs, inclusive os outros jobs de pagamentos, seguem com uma aprovação.
2. **Duas aprovações em cada PP, em qualquer ordem:** a do aprovador obrigatório e a de mais um entre os outros escolhidos (basta um deles).
3. **Ninguém aprova sozinho:** nem outro membro de Aprovações, nem o administrador. Quem está fora da dupla vê o pedido, mas não aprova nem devolve.
4. **Devolver:** basta um dos escolhidos que ainda não aprovou. A devolução encerra o pedido; a aprovação que já havia deixa de valer, e o reenvio pede as duas de novo.
5. **Toda PP desses jobs vai a Aprovações,** inclusive a da linha vermelha. Não valem a tolerância, a chave "Realizado acima do orçado" nem o "administrador aprova direto".
6. **A regra é configurável** em Aprovações › Configurações, seção "Pagamentos Atrasados": a chave, o projeto unificado, quem aprova obrigatoriamente e os outros. Os escolhidos precisam ser membros de Aprovações. Os nomes ficam no banco, não no código.
7. **A regra vale viva:** ligada, o pedido pendente de um job do projeto passa a pedir as duas. As aprovações dadas ficam registradas com a vaga que ocuparam e não mudam se a configuração mudar depois.

## Telas

- **Caixa de PPs:** a Situação mostra "Aguardando · 1 de 2" e, embaixo, quem aprovou (✓) e quem falta (○), pelo primeiro nome; a dica tem os nomes inteiros e as datas. A coluna Situação passa de 8% para 10% e o Motivo de 13% para 11%.
- **PP aberta pela caixa:** a barra de decisão ganha a linha "Duas aprovações", com as duas vagas. Quem ainda pode aprovar vê Devolver e Aprovar. Quem já aprovou lê "Você já aprovou. Falta …". Quem está fora lê "Esta PP precisa de … e de …". A primeira aprovação avisa que a PP continua aguardando; a segunda a libera para gerar.
- **Aba PPs do job (produção):** embaixo do selo "Em Aprovações", "1 de 2 · falta …".
- **Configurações:** a seção "Pagamentos Atrasados", entre PPs e Membros; o texto de Membros diz "Basta um membro, fora os Pagamentos Atrasados".

## Implementação

- **Banco** (`20261223980001`, aditiva):
  - `comite_dupla_config` (uma linha por tenant: ligada, projeto unificado, obrigatório) e `comite_dupla_outros`; só leitura para `authenticated`, escrita por `salvar_dupla_do_comite`, que confere quem decide, os membros e as escolhas.
  - `comite_pedidos_aprovacoes`: cada aprovação dada, com a vaga (`obrigatoria` ou `outra`), única por pedido e vaga e por pedido e pessoa.
  - `comite_dupla_do_job(tenant, job)`: o obrigatório e os outros quando a regra vale para o job; é a única régua da regra no banco.
  - `aprovar_pedido_do_comite_na_dupla(pedido, comentario)`: grava a aprovação na vaga de quem aprova e, com as duas, aprova o pedido em nome de quem deu a segunda.
  - Gatilho `trg_comite_pedidos_zz_dupla` (depois do `comite_pedido_guarda`, que não muda): o pedido só fica aprovado com as duas vagas, também pelo service role; aprovar e devolver só pelos escolhidos; quem já aprovou não devolve.
  - `pp_confere_orcado_na_geracao`: no job com a regra, não valem o "administrador aprova direto", a chave da regra de PP, a linha vermelha nem a tolerância.
- **Banco** (`20261223980002`, aditiva): `comite_pedidos_da_dupla(tenant, pedidos)` diz quais pedidos pedem duas, sem depender da RLS de `jobs` de quem lê (o membro com papel de produtor não lê o job e via o pedido como se bastasse uma).
- **Código:** `lib/comite-dupla.ts` (tipos e contas das telas, com testes); `lib/data/comite.ts` (`carregarRegraDaDupla`, `pedidosNaDupla`, `jobNaDupla`, `duplaDoPedido`, `carregarRegrasDoComiteDoJob`); a ação `aprovarPedidoDoComite` chama `aprovar_pedido_do_comite_na_dupla` quando o pedido pede duas; `salvarDuplaDoComite` grava a regra. As três checagens de `actions-pp.ts` leem as regras do job.
- **Auditoria:** `comite.pedido_aprovado_parcial` (a primeira das duas), `comite.pedido_aprovado` (a segunda, com `duas_aprovacoes: true`) e `comite.dupla_alterada`.
- **O pedido decidido antes da regra** (sem linhas em `comite_pedidos_aprovacoes`) continua aparecendo como sempre: "Aprovado" ou "Devolvido", sem "de 2".

## Conferido no Sandbox (23/12/2026)

Regra ligada no projeto do TES-1041/26 (GP obrigatório; outros: colaborador e admin). A produtora pediu a aprovação de uma PP de R$ 300: a aba PPs mostrou "0 de 2 · falta GP e COLABORADOR" e a caixa "Aguardando · 0 de 2". O admin, ainda fora da regra, não teve Aprovar nem Devolver ("Esta PP precisa de …"). O GP aprovou ("É a primeira das duas aprovações"), a caixa passou a "1 de 2 · ✓ GP" e o GP leu "Você já aprovou". O admin, posto entre os outros, deu a segunda ("É a segunda aprovação"); o pedido ficou aprovado em nome dele e a PP-00973 foi gerada. Numa segunda PP, o GP aprovou e o admin devolveu ("A aprovação de GP Sandbox deixa de valer"): pedido devolvido, a aprovação do GP fica no histórico. Os pedidos antigos do TES-1041 continuam "Aprovado" sem "de 2".

## Fica de fora

- **O membro de Aprovações com papel de produtor** que não está na equipe do job não abre a planilha do pedido (404) e vê Job e Fornecedor vazios na caixa — já era assim; em produção os escolhidos são GP e administradores.
- **A barra de decisão coberta pelo painel da PP** quando a planilha do job é curta: a barra fica no meio da tela e o painel "PP em Aprovações" a cobre. Vale para qualquer PP no Comitê, não só para esta regra.
