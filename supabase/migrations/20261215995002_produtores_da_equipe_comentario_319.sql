-- Decisão 319 — só o número no comentário da tabela (15/12/2026)
--
-- A migration 20261215995001 foi aplicada pelo MCP quando a decisão ainda
-- se chamava 315 e o arquivo tinha o prefixo 20261215970001. Antes do push,
-- o main já tinha a 315 (Resumo da Central Financeira) e o prefixo 970001
-- (histórico dos cartões): esta entrega virou a 319 e o arquivo,
-- 20261215995001. O banco guarda o comentário com "315"; aqui ele passa a
-- dizer "319", como o arquivo. Nada mais muda.

comment on table public.jobs_produtores_que_enviam_pp is
  'Decisão 319: os produtores da equipe do projeto que enviam PP deste job comum (a chave "Envia PPs" do pop-up Equipe). Escreve-se só por definir_envio_de_pp_do_membro; o gatilho de projeto_responsaveis tira quem sai da equipe.';
