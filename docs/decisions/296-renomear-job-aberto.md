# 296 — Renomear o job aberto pelo "⋯" do cabeçalho

**Data:** 2026-12-04
**Status:** aceita e implementada em 04/12/2026.
**Quem decidiu:** Tiago, em 04/12/2026, sobre o protótipo "Renomear job"
(https://claude.ai/artifact/5FQg3uwvgQ3HkRgw2ALLyi), a pedido da produção.
**Revisa:** a [174](174-equipe-do-job-e-envio-de-pp-pelo-produtor.md) ("depois
da abertura, o job não muda"): o nome da produção passa a mudar.
**Relacionadas:** [057](057-rejeicao-e-cancelamento-do-envio-a-abertura.md) (o nome
nasce no envio para abertura) · [169](169-cancelamento-de-job-aberto.md) (o
menu "⋯") · [176](176-trocar-gp-e-produtor-do-job-aberto.md) (os mesmos papéis) ·
[243](243-conciliacao-automatica-fila-por-acao.md) (o nome do financeiro) ·
[266](266-job-de-pagamentos.md) (o job de pagamentos fica fora).

## O pedido

A produção pediu para mudar o nome do job depois da abertura, no módulo de
Jobs. É o nome da PRODUÇÃO (`jobs.nome`), não o que o financeiro deu na
abertura (`jobs.nome_financeiro`). Até aqui o nome só mudava no formulário
de envio para abertura, no orçamento (057); a 174 tinha tirado o "Editar" do
job.

## A regra

1. **Onde:** "Renomear job" no menu "⋯" ao lado da Equipe, acima do
   "Solicitar cancelamento". O pop-up tem só o campo "Nome do job" (2 a 200
   caracteres, o limite do formulário de abertura), Cancelar e "Salvar nome".
   Espaços repetidos viram um só; nome igual ao atual não salva.
2. **Só o nome da produção:** o nome do financeiro não muda. O financeiro e
   os relatórios continuam lendo `nomeDoJobNoFinanceiro` (decisão 243). Em
   04/12/2026 os 206 jobs abertos da produção tinham `nome_financeiro`
   preenchido, então nenhum deles mudou de nome no financeiro.
3. **O orçamento de origem muda junto** (opção "Muda junto" do protótipo): o
   `orcamentos.nome` ganha o nome novo, e com ele o "Orçamento aprovado" da
   ficha do job e a lista de Orçamentos. Em 04/12/2026 nenhum orçamento tinha
   dois jobs vivos.
4. **Quem:** GP e administrador (`jobs.renomear`, os papéis da troca de
   responsáveis, 176). O Produtor não vê o item.
5. **Quando:** só com o job aberto (`aberto`, `em_producao`), inclusive em
   faturamento e com pedido de cancelamento no ar (opção "Não renomeia" para
   encerrado e finalizado). Antes da abertura o nome muda pelo próprio
   formulário de envio. O "⋯" aparece para quem pode renomear mesmo quando
   o "Solicitar cancelamento" não aparece; cada item tem a sua porta.
6. **Job de pagamentos (266):** fica fora. É do financeiro e não tem orçamento
   à vista.
7. **Registro:** auditoria `job.renomeado` com o nome de antes e o novo. Sem
   mensagem na Comunicação.

## Onde mora

- **Migration** `20261204980001_renomear_job.sql`: função `renomear_job(job,
  nome)` SECURITY DEFINER, que confere papel, status, job de pagamentos e
  tamanho, e grava `jobs.nome` e `orcamentos.nome`. Execução só para
  `authenticated`.
- **Server Action** `app/(app)/jobs/[jobId]/actions-renomear.ts`
  (`renomearJob`): portão `jobs.renomear`, a função, a auditoria e o
  refresh das telas de Jobs e Orçamentos.
- **Menu e pop-up** `app/(app)/jobs/[jobId]/cancelamento/menu-do-job.tsx`
  (props `podeCancelar` e `renomear`); a página do job decide as duas portas.
- **Permissão** `jobs.renomear` em `lib/permissoes.ts`, com teste.
