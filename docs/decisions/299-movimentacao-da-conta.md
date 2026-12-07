# 299 — Movimentação da conta: realizado e previsto, conta padrão do previsto e conciliação na mão

**Data:** 2026-12-07
**Status:** aceita e implementada em 07/12/2026 (protótipo aprovado, versão 5), na branch `feat/conciliacao-movimentacao-conta`. Conferida no Sandbox; a integração com a Conciliação automática segue pendente com o Tiago.
**Quem decidiu:** Gustavo, em 07/12/2026, combinado com o Tiago (a Conciliação é da frente dele).

## O problema

A Conciliação mostra o extrato da conta (Extrato) e o que aguarda baixa (Títulos), mas não a movimentação da conta como no planilhão ou no Omie: o que já passou na conta e o que vai passar, linha a linha, com o saldo de cada dia. O previsto não sabe por qual conta vai sair ou entrar: das 886 contas em aberto na produção em 07/12/2026 (206 avulsas, 417 parcelas de PP, 263 títulos a receber), nenhuma tinha conta prevista.

A tela da Conciliação também é lenta: lê os títulos da empresa inteira e roda o motor de correspondência no navegador. A Movimentação nasce lendo no banco só a página aberta.

## Decisão

1. **Aba nova "Movimentação"** na conta da Conciliação, entre Extrato e Títulos. O Extrato fica como está.
2. **Realizado:** os lançamentos da conta no período e a cauda da planilha (a mesma do Extrato). Situação **Conciliado** (ligado a uma linha do extrato, ou na mão) ou **A conciliar**.
3. **Previsto: só os títulos**, a parte `classe = 'titulo'` da `vw_fluxo_caixa` (parcela de PP, avulsa e recorrência lançada, desembolso, título a receber, fatura de cartão, devolução de verba). As previsões do planejamento (cronograma, previsão de recebimento, faturamento previsto, folha, planilha) ficam só no Fluxo de Caixa. A mesma fonte garante que a Movimentação e o Fluxo de Caixa dizem o mesmo.
4. **Conta padrão do previsto, por ora:** entrada na **BB California**, saída na **California Santander**, para todas as empresas do grupo (as outras contas movimentam bem menos). Fica numa tabela por tenant (`movimentacao_contas_padrao`); no Sandbox, entrada em "Teste" e saída em "Conta Teste". A avulsa com conta prevista (o rendimento da aplicação) usa a dela.
5. **O Financeiro troca a conta do previsto antes da baixa**, pela Movimentação (botão ⇄ na linha). A escolha fica numa tabela só do Financeiro (`movimentacao_conta_prevista`), sem campo novo na PP, no título ou em qualquer tela de fora do Financeiro. "Voltar ao padrão" apaga a escolha. A baixa continua escolhendo a conta real.
6. **Atrasado** (venceu e não foi pago) fica na data original, no mês em que venceu. O que ficou em aberto antes do período entra no **saldo anterior** do cartão ("Inclui R$ X em atrasados"), para o saldo previsto dizer quanto vai sobrar.
7. **Conciliar na mão, sem extrato (duplo clique, como no Omie):** o duplo clique no lançamento "A conciliar" o marca conciliado, com quem e quando ("na mão"); de novo, desfaz. O ligado ao extrato só se desfaz na Conciliação automática; o previsto pede a baixa antes. Período fechado não muda. Fica em `conciliacoes_manuais`, auditado.
8. **Filtros no banco:** situação (Todas, Conciliados, A conciliar, Previstos, Atrasados, com contagem), entrada/saída, busca (descrição, fornecedor/cliente, job, centro, empresa, valor) e página de 10, 25, 50 ou 100 (padrão 50). A tela recebe só a página aberta.

9. **A grade, como no Omie (ajuste de 07/12/2026):** um **Valor** só no lugar de Crédito e Débito (a saída em vermelho, com o sinal), o **Saldo** (só o realizado: o previsto não o muda) e o **Saldo previsto** (realizado + previsto). O fim da linha ganha o botão do documento: **lápis** onde há tela de edição (a avulsa, também a de recorrência, e o desembolso), **ⓘ** (o detalhe do Extrato, em preto nesta aba) onde não há (PP, NF a receber, fatura de cartão, devolução de verba, baixa sem documento). A linha da planilha antiga não tem botão. Ligar a PP e o título a receber à tela deles pela URL mexe no Contas a Pagar e no Contas a Receber, de outras frentes: fica para combinar.

## Pendente com o Tiago (não implementado nesta entrega)

- O extrato importado DEPOIS de uma conciliação na mão: a linha do banco deve entrar em "Prontos para conciliar" apontando para o lançamento (nada se liga sozinho, decisão 244); ao conciliar, o "na mão" vira "com o extrato".
- O "Saldo conciliado" da faixa de cima passa a contar também o conciliado na mão.

## Desempenho

No Sandbox, `movimentacao_da_conta` levou em média 0,44 s (máximo 0,73 s) por página. Quase tudo é a `vw_fluxo_caixa`, que a mesma tela de Fluxo de Caixa lê em 0,9 a 1,5 s na produção. Se a produção ficar lenta, o próximo passo é ler os títulos em aberto direto das tabelas (sem a view), mantendo o mesmo valor em aberto.

## Como fica no código

- Migration `20261207400001_movimentacao_da_conta.sql`: as três tabelas, `movimentacao_da_conta` (leitura, paginada), `trocar_conta_prevista` e `conciliar_na_mao` (admin e financeiro, auditadas).
- Migration `20261207400002_movimentacao_saldo_realizado.sql`: a leitura devolve também `saldo_realizado`, `avulsa_id` e `desembolso_id` por linha.
- `app/(app)/financeiro/conciliacao/`: `movimentacao.tsx` (a aba), `movimentacao-dados.ts` (a leitura), `actions-movimentacao.ts`; `abas-da-conta.tsx` e `page.tsx` ganham a aba.
