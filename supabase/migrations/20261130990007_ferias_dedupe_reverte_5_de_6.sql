-- Reverte 5 dos 6 lançamentos deletados pela migration 20261130990006, e
-- derruba o índice único criado por ela.
--
-- Motivação: a dedupe anterior tratou como "mesma férias" qualquer par de
-- lançamentos com (colaborador, período, tipo, datas, dias) idênticos. A
-- planilha FERIAS-2026 (livro-razão por lançamento) confirma que o caso
-- da Bianca era mesmo duplicata (o período 31/08→09/09/2026 aparece uma
-- única vez na planilha oficial). Para os outros 5, as planilhas de
-- controle do RH antigo não permitem distinguir — os totais por aquisitivo
-- da planilha ATUAL mostram o número cheio (30 ou similar), compatível
-- com dois gozos reais registrados com a mesma data sintética na origem.
--
-- Por segurança, manter o delete da Bianca e reverter os outros 5 ao
-- estado original (mesmos IDs, mesmos campos, mesmo created_at).
--
-- O índice único também sai: a premissa "não pode existir 2 lançamentos
-- com mesma data + dias" é falsa pros dados de 2021–2025. Dedupe futura
-- precisa de critério diferente (ex.: hash de origem da planilha).

BEGIN;

DROP INDEX IF EXISTS colaboradores_ferias_lancamentos_dedupe_importacao;

-- Reinsere os 5 lançamentos que não deveriam ter sido deletados.
-- Todos os campos preservados do estado anterior ao delete.

INSERT INTO colaboradores_ferias_lancamentos (
  id, tenant_id, colaborador_id, periodo_id, tipo, data_inicio, data_fim,
  dias, dias_abono, status, solicitado_por, aprovado_por, aprovado_em,
  observacao, lancado_direto_por_rh, created_at, updated_at
) VALUES
  (
    '266a9d83-f2b5-4ef9-b1b5-21e5fcd87676',
    'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
    'a7f67460-9009-4ef4-8a99-4aa9aa93c5e4',
    '95985ca8-ed6a-41fe-826b-42da2126b131',
    'usufruto', '2023-03-01', '2023-03-15',
    15, 0, 'concluido',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    '2026-11-14 20:15:59.688361+00',
    '[Import 21.22.23.xlsx 2122 r15 · CLT]',
    true,
    '2026-11-14 20:15:59.688361+00',
    '2026-11-14 20:15:59.688361+00'
  ),
  (
    '288c6a0f-fab9-4c95-ab53-b51399330876',
    'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
    'f4b9d5af-f900-4d81-9544-ddc00b601826',
    'f29321ee-02aa-43ef-9acd-930c4b50d2a5',
    'usufruto', '2023-07-10', '2023-07-24',
    15, 0, 'concluido',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    '2026-11-14 20:15:59.688361+00',
    '[Import 21.22.23.xlsx 2223 r74 · PJ]',
    true,
    '2026-11-14 20:15:59.688361+00',
    '2026-11-14 20:15:59.688361+00'
  ),
  (
    '86084e11-380d-4445-9c86-f0fc379a6f45',
    'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
    '8a55ae64-399d-4cb7-84fe-9622b690d0e0',
    '659830b8-d0d5-400e-9731-6e850245325b',
    'usufruto', '2024-07-01', '2024-07-10',
    10, 0, 'concluido',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    '2026-11-14 20:23:21.743021+00',
    '[Import FeriasPendencias.xlsx 2324 r97 · RECIBO]',
    true,
    '2026-11-14 20:23:21.743021+00',
    '2026-11-14 20:23:21.743021+00'
  ),
  (
    'ece4e17a-a09c-4d1c-b7dc-ac4869ad2464',
    'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
    'c7e9e7e8-c779-4e57-9e6e-e8f687d34679',
    '9dabaadd-4cbc-4424-a70c-8e4ee95642a2',
    'abono_excepcional', '2024-08-31', '2024-09-09',
    10, 0, 'concluido',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    '2026-11-14 21:13:39.589145+00',
    '[Import ControleFerias.xlsx 2324 · Abono · aquisitivo 2023/2024]',
    true,
    '2026-11-14 21:13:39.589145+00',
    '2026-11-14 21:13:39.589145+00'
  ),
  (
    '15d6d095-843f-441b-9fbd-9519ee20afff',
    'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
    '6435a9c6-ff93-49f8-9e2c-fae03f0fae21',
    '7defc999-54d7-4d4e-a81a-2ef8d1f7e58c',
    'usufruto', '2025-07-10', '2025-07-24',
    15, 0, 'concluido',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    '2026-11-14 20:23:21.743021+00',
    '[Import FeriasPendencias.xlsx 2324 r100 · PJ]',
    true,
    '2026-11-14 20:23:21.743021+00',
    '2026-11-14 20:23:21.743021+00'
  );

COMMIT;
