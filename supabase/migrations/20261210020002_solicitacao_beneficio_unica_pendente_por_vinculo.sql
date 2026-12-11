-- ---------------------------------------------------------------------------
-- Impede 2 solicitações pendentes no mesmo vínculo via índice único parcial.
--
-- Contexto:
-- A action `solicitarAdicaoDependente` já valida antes de inserir ("já existe
-- solicitação pendente pra este plano"), mas o check não é atomic — duas
-- sessions concorrentes podem passar e criar 2 pendentes, resultando em
-- duplicação de histórico.
--
-- O índice único parcial resolve no nível do banco: sobre
-- `colaborador_beneficio_id` quando `status='pendente'` e `colaborador_beneficio_id
-- IS NOT NULL` (só se aplica ao fluxo "adicionar_dependente", onde a coluna é
-- preenchida).
-- ---------------------------------------------------------------------------

create unique index idx_sb_pendente_unica_por_vinculo
  on solicitacao_beneficio(colaborador_beneficio_id)
  where status = 'pendente' and colaborador_beneficio_id is not null;
