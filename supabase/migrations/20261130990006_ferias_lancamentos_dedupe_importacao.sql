-- Dedupe de lançamentos de férias vindos das importações do histórico do RH
-- antigo + barreira futura.
--
-- Contexto: entre 2026-11-13 e 2026-11-14 foram importados 4 arquivos de
-- controle de férias diferentes (FériasAtt, 21.22.23.xlsx, FeriasPendencias,
-- ControleFerias) que mantinham controle paralelo do mesmo histórico de
-- gozo. O importador não deduplica entre arquivos distintos, então 6
-- períodos de gozo acabaram registrados duas vezes — uma por cada planilha.
--
-- Efeito: saldo disponível inflado pra baixo (ex.: 1 colaboradora PJ do
-- Social Media aparecia com 5 dias no aquisitivo 2025/2026 quando o correto
-- são 15, por causa de um bloco de 10 dias de 31/08/2026→09/09/2026
-- contado em dobro).
--
-- Passo 1: deleta a cópia mais recente de cada par (mantém a 1ª importada,
-- que foi a canônica). Nenhum dos 6 alvos tem folha, NF, recibo ou conta
-- avulsa vinculada — checagem feita antes de escrever esta migration.
--
-- Passo 2: índice único parcial impede que o mesmo lançamento (concluído,
-- lançado direto pelo RH) seja gravado duas vezes pra mesmo colaborador,
-- período aquisitivo, tipo, datas e dias. Escopo restrito ao caso da
-- importação pra não quebrar o fluxo normal de solicitação/cancelamento.

BEGIN;

-- Passo 1: dedupe pontual (6 lançamentos duplicados)
DELETE FROM colaboradores_ferias_lancamentos
WHERE id IN (
  '266a9d83-f2b5-4ef9-b1b5-21e5fcd87676', -- a7f67460 2023-03-01→15 (21.22.23.xlsx)
  '288c6a0f-fab9-4c95-ab53-b51399330876', -- f4b9d5af 2023-07-10→24 (21.22.23.xlsx)
  '86084e11-380d-4445-9c86-f0fc379a6f45', -- 8a55ae64 2024-07-01→10 (FeriasPendencias)
  'ece4e17a-a09c-4d1c-b7dc-ac4869ad2464', -- c7e9e7e8 2024-08-31→09/09 (ControleFerias)
  '15d6d095-843f-441b-9fbd-9519ee20afff', -- 6435a9c6 2025-07-10→24 (FeriasPendencias)
  '52fef325-a27b-4bb4-92eb-f616d7ffe4bb'  -- 8655396a 2026-08-31→09/09 (ControleFerias)
);

-- Passo 2: barreira contra reimportação. Índice único parcial — só para
-- lançamentos concluídos lançados direto pelo RH (caso típico da
-- importação de histórico). O fluxo normal (pendente→aprovado→concluído
-- pela própria colaboradora) fica livre.
CREATE UNIQUE INDEX IF NOT EXISTS
  colaboradores_ferias_lancamentos_dedupe_importacao
  ON colaboradores_ferias_lancamentos
    (tenant_id, colaborador_id, periodo_id, tipo, data_inicio, data_fim, dias)
  WHERE status = 'concluido' AND lancado_direto_por_rh = true;

COMMIT;
