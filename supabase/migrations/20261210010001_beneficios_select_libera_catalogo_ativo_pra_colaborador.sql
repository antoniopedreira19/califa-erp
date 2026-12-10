-- ---------------------------------------------------------------------------
-- Libera leitura do catálogo de benefícios ATIVOS para qualquer membro do tenant.
--
-- Contexto:
-- A policy anterior `beneficios_select` só deixava o colaborador ler linhas de
-- `beneficios` em que ele já fosse titular (via `colaborador_beneficio`). Isso
-- cria um deadlock no fluxo "Solicitar benefício" do perfil:
--   - Pra solicitar plano novo, o colaborador precisa ver o catálogo.
--   - Mas a RLS só mostra plano em que ele JÁ TEM vínculo.
--   - Resultado: colaborador sem benefício nunca enxerga catálogo nenhum,
--     `listarBeneficiosDisponiveisParaSolicitacao` devolve [], o modal exibe
--     "Todos os planos disponíveis já estão ativos" e o fluxo trava.
--
-- Correção:
-- - Admin/RH/financeiro continuam vendo TUDO (ativo + inativo), como antes.
-- - Qualquer membro do tenant passa a enxergar o catálogo ATIVO (ativo=true),
--   que é só {nome, operadora, tipo} — não há dado pessoal aqui.
-- - O `EXISTS` de `colaborador_beneficio` é mantido pra planos desativados em
--   que o colaborador ainda tem vínculo histórico (evita perder leitura em
--   telas de histórico/resumo de benefícios).
-- ---------------------------------------------------------------------------

drop policy if exists beneficios_select on beneficios;

create policy beneficios_select on beneficios
for select to authenticated
using (
  is_tenant_admin(tenant_id)
  or is_tenant_rh(tenant_id)
  or is_tenant_financeiro(tenant_id)
  or (
    is_tenant_member(tenant_id)
    and (
      ativo = true
      or exists (
        select 1 from colaborador_beneficio cb
        where cb.beneficio_id = beneficios.id
          and is_colaborador_proprio(cb.colaborador_id)
      )
    )
  )
);
