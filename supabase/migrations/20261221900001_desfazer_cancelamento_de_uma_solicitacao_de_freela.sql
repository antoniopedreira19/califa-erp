-- Desfaz o cancelamento de UMA solicitação de freelancer (prod Agência
-- California), a pedido de quem cancelou.
--
-- Contexto:
--   - Solicitação 46f88abf-a6b3-4d12-912f-490aa229be95: criada em 02/12/2026,
--     aprovada em 02/12/2026, ainda sem cadastro do freela (freelancer_id e
--     contrato_id nulos). Cancelada por engano em 21/12/2026 às 13:54.
--   - A tela não tem "desfazer cancelamento": cancelarSolicitacao só leva de
--     pendente/aprovada para cancelada.
--
-- Decisão (21/12/2026, Gustavo, a pedido de quem cancelou): voltar a linha
-- para 'aprovada', exatamente como estava antes do cancelamento. Aprovação
-- (aprovado_por, aprovado_em), expira_em e token ficam intactos; o link
-- público volta a valer. Só limpa cancelado_por e cancelado_em.
--
-- Guard: só altera se ainda estiver cancelada e sem cadastro do freela
-- (idempotente). Registra o conserto em audit_events.

update public.freelancer_solicitacoes
   set status = 'aprovada'::freelancer_solicitacao_status,
       cancelado_por = null,
       cancelado_em = null
 where id = '46f88abf-a6b3-4d12-912f-490aa229be95'
   and status = 'cancelada'
   and freelancer_id is null
   and contrato_id is null;

insert into public.audit_events (tenant_id, acao, entidade_tipo, entidade_id, metadata)
select
  s.tenant_id,
  'freelancer_solicitacao.cancelamento_desfeito',
  'freelancer_solicitacao',
  s.id::text,
  jsonb_build_object(
    'conserto_manual', true,
    'cancelado_em_original', '2026-12-21T16:54:09.584Z',
    'motivo', 'Cancelamento feito por engano em 21/12/2026; a tela não tem desfazer. Status volta para aprovada, como estava antes.'
  )
  from public.freelancer_solicitacoes s
 where s.id = '46f88abf-a6b3-4d12-912f-490aa229be95'
   and s.status = 'aprovada'
   and not exists (
     select 1 from public.audit_events a
      where a.entidade_id = s.id::text
        and a.acao = 'freelancer_solicitacao.cancelamento_desfeito'
   );
