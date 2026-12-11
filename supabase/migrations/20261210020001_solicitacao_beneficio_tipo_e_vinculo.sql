-- ---------------------------------------------------------------------------
-- Adiciona `tipo` e `colaborador_beneficio_id` em solicitacao_beneficio pra
-- suportar o fluxo "adicionar dependente em plano existente" (spec
-- 2026-12-10). Mudança 100% aditiva.
--
-- Por que `tipo` default = 'novo_vinculo':
--   Linhas antigas representam o único fluxo que existia até agora — pedido
--   de plano novo. Default preserva histórico sem backfill.
--
-- Por que `colaborador_beneficio_id` nullable + CHECK de coerência:
--   Quando tipo='novo_vinculo', não há vínculo pré-existente, então o campo
--   fica null. Quando tipo='adicionar_dependente', o vínculo-alvo é parte
--   da identidade da solicitação. O CHECK garante que os dois campos
--   nunca divergem.
--
-- Por que FK sem ON DELETE CASCADE:
--   Se alguém tentar deletar um vínculo que ainda tem solicitação pendente
--   de adição de dep, deve falhar. Força decidir o que fazer com a
--   solicitação antes (recusar ou cancelar).
--
-- Índice parcial em colaborador_beneficio_id:
--   Lookup "quais solicitações pendentes afetam este vínculo" fica rápido.
--   Majoritariamente null nas linhas antigas, parcial economiza espaço.
-- ---------------------------------------------------------------------------

alter table solicitacao_beneficio
  add column tipo text not null default 'novo_vinculo'
    check (tipo in ('novo_vinculo', 'adicionar_dependente'));

alter table solicitacao_beneficio
  add column colaborador_beneficio_id uuid
    references colaborador_beneficio(id);

alter table solicitacao_beneficio
  add constraint sb_tipo_coerencia check (
    (tipo = 'novo_vinculo' and colaborador_beneficio_id is null)
    or
    (tipo = 'adicionar_dependente' and colaborador_beneficio_id is not null)
  );

create index idx_sb_colaborador_beneficio_id
  on solicitacao_beneficio(colaborador_beneficio_id)
  where colaborador_beneficio_id is not null;
