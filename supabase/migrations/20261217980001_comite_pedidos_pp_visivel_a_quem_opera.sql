-- Comitê de aprovações: leitura de pedidos de PP para quem opera a PP.
--
-- Contexto (incidente 17/12/2026, CAL-1004/26, PP do LEVY PEIXOTO MOURA):
-- a PP teve dois pedidos no comitê:
--   1) enviado por Anne/Gabi em 03/12, aprovado pelo Berber em 14/12
--   2) enviado por Elódia em 15/12, pendente até hoje
--
-- A policy antiga de SELECT em comite_pedidos só liberava a leitura para:
--   - admin do tenant
--   - membro do comitê (escopo 'todos' ou do projeto)
--   - quem enviou o próprio pedido (enviado_por = auth.uid())
--
-- Com isso, a Elódia (que enviou o 2) via só o pedido 2 (pendente) e
-- achava que a PP nunca tinha ido pro comitê — por isso clicou "Solicitar
-- aprovação" e acabou duplicando o envio. A Anne/Gabi (que enviou o 1) via
-- só o pedido 1 (aprovado) e tentava gerar a PP; o servidor bloqueava
-- porque a RPC pp_a_emitir_tem_comite_pendente (SECURITY DEFINER) enxerga
-- os dois pedidos e acha o pendente.
--
-- Fix cirúrgico: pedidos do comitê do tipo 'pp' passam a ser visíveis a
-- qualquer usuário do tenant que tenha papel capaz de operar PP
-- (administrador, gerente_producao, produtor). Essa é a mesma lista de
-- lib/permissoes.ts para "jobs.emitir_pp", menos freelancer (que a UI
-- já exclui do fluxo de gerar/cancelar PP).
--
-- Pedidos de outros tipos (versao, etc.) seguem com a regra anterior —
-- ninguém reclamou lá e o fluxo é diferente (o GP envia, o Comitê decide).
-- Se aparecer caso parecido lá, resolvemos em migration separada.
--
-- Freelancer segue barrado (mesma restrição da policy antiga).
-- Multi-tenant preservado: tenant_id in current_tenant_ids().

drop policy if exists comite_pedidos_select on public.comite_pedidos;

create policy comite_pedidos_select on public.comite_pedidos
  for select
  using (
    tenant_id in (select current_tenant_ids())
    and (select session_role()) <> 'freelancer'::app_role
    and (
      is_tenant_admin(tenant_id)
      or exists (
        select 1 from comite_membros m
        where m.tenant_id = comite_pedidos.tenant_id
          and m.user_id = (select auth.uid())
          and m.escopo = 'todos'
      )
      or exists (
        select 1
        from comite_membros m
        join comite_membros_projetos cmp on cmp.membro_id = m.id
        where m.tenant_id = comite_pedidos.tenant_id
          and m.user_id = (select auth.uid())
          and m.escopo = 'projetos'
          and cmp.projeto_id = comite_pedidos.projeto_id
      )
      or enviado_por = (select auth.uid())
      -- novo: pedidos de PP visíveis a quem opera a PP no tenant.
      or (
        tipo = 'pp'
        and (select session_role()) in (
          'administrador'::app_role,
          'gerente_producao'::app_role,
          'produtor'::app_role
        )
      )
    )
  );
