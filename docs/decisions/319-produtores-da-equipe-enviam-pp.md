# 319 — Produtores da equipe enviam PP no job comum

**Data:** 2026-12-15
**Status:** aceita e implementada em 15/12/2026 (protótipo aprovado pelo Tiago em 14/12/2026).
**Quem decidiu:** Tiago, em 14/12/2026 ("Chave desligada") e 15/12/2026 ("Pode implementar"; tabela nova e nada novo na visão agregada).
**Revê:** a decisão 174 (equipe do job e envio de PP pelo produtor), item da chave. Estende ao job comum o que a 282 fez no job de pagamentos.

## O problema

A produção acrescentou uma produtora à Equipe do projeto "para ela poder lançar PPs", mas ela não era a Produtora Responsável do job. Gerar a PP ela já podia; enviar ao financeiro, não. Num job comum, além dos GPs (pelo papel), só **uma** pessoa enviava: o Produtor Responsável com a chave "Envia PPs ao financeiro" (decisão 174). A saída até aqui era trocar o Produtor Responsável — foi o que se fez no caso do print (o job passou para a produtora em 03/12).

No job de pagamentos isso já era diferente: cada produtor da equipe tem a sua chave (decisão 282).

## Decisão

1. **A chave "Envia PPs" em cada produtor da equipe do projeto**, no pop-up **Equipe** da página do job, na coluna Produtores. Ligada, o produtor envia as PPs daquele job como o GP: a mesma tela do Produtor Responsável com a chave (enviar, reenviar a rejeitada, cancelar a em avaliação, prestar contas da verba, corrigir a NF em avaliação).
2. **Vale só para aquele job.** O mesmo produtor pode enviar num job do projeto e não no outro.
3. **Só o GP ou o administrador liga e desliga**, como a chave do Produtor Responsável. O produtor vê as chaves, mas não mexe (a dica diz "Só o GP ou o administrador muda.").
4. **Quem entra na equipe começa com a chave desligada** (Tiago, 14/12), seja quem for que o pôs. Nenhum produtor já presente nas equipes passou a enviar: eram 127 em 98 projetos no dia.
5. **Quem sai da equipe perde a chave.** O Produtor Responsável não ganha a chave de membro (tem a dele); o GP e o administrador enviam sempre; o freelancer gera e não envia.
6. **A visão agregada não muda** (Tiago, 15/12): a chave se liga e se vê no Equipe de cada job.
7. **Job encerrado, finalizado ou cancelado:** a chave fica parada, como a do Produtor Responsável.

## Implementação

- **Banco** (migration `20261215995001_produtores_da_equipe_enviam_pp.sql`, tudo aditivo):
  - tabela `jobs_produtores_que_enviam_pp` (job, produtor, quem ligou, quando), RLS de leitura para o tenant, sem escrita direta. A do job de pagamentos (`jobs_equipe_de_pagamentos`) ficou como estava (Tiago, 15/12: "tabela nova");
  - `definir_envio_de_pp_do_membro(job, pessoa, liga)`: GP ou administrador; job comum e vivo; pessoa produtora ativa, da equipe do projeto e que não é o Produtor Responsável do job;
  - `produtor_envia_pp_do_job` ganhou o terceiro caminho. Todas as policies e funções que já a chamam (PP, anexos, prestação da verba, correção da NF) tratam esse produtor como o Produtor Responsável com a chave;
  - gatilho em `projeto_responsaveis`: quem sai da equipe (e não continua nela por outro motivo) perde as chaves dos jobs do projeto.
- **Código:** `JobNaEquipe.enviamPelaEquipe` (obrigatório) em `lib/data/equipe-do-projeto.ts`; `quemEnviaPelaEquipe` em `lib/data/equipe-do-job-de-pagamentos.ts` monta o `enviam_pela_equipe` de `JobParaEnvioDePP` nos dois tipos de job (página do job, ações da PP, cancelamento, correção da NF); `salvarEquipeDoProjeto` grava as chaves que mudaram, com a porta `jobs.liberar_envio_pp_produtor`.
- **Auditoria:** `job.envio_de_pp_do_membro_ligado` e `job.envio_de_pp_do_membro_desligado`, com o produtor.

## Fica de fora

- O aviso "PPs já prontas seguem na fila do GP" (22/10/2026) continua só sob a chave do Produtor Responsável.
- A visão agregada não mostra quem da equipe envia em cada job.
