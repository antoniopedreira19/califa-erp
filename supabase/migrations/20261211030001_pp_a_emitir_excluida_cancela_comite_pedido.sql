-- Fecha duas falhas que deixaram três PPs órfãs na caixa do Comitê em
-- dez/2026 (URB-1002/26, GOO-1015/26 e WAR-1001/26): a PP a emitir foi
-- excluída depois que o pedido de aprovação já estava "pendente", e o
-- pedido ficou na caixa sem nada pra decidir.
--
-- 1. A trava de "está aguardando aprovação, cancele o envio antes de
--    excluir" em `excluirPPAEmitir` consultava `comite_pedidos` com a
--    RLS do próprio usuário. Quem excluía a PP (ex.: a Mariane) não é
--    membro do Comitê nem foi quem enviou — então a policy
--    `comite_pedidos_select` escondia a linha, o count voltava zero e a
--    trava passava em branco. Fix: a RPC `pp_a_emitir_tem_comite_pendente`
--    é `security definer` e responde a verdade, independente de quem
--    chama. O app continua chamando a trava; agora ela de fato trava.
--
-- 2. O gatilho de errata (`_errata_exclui_pp_a_emitir`, 20261007300004)
--    apagava a PP a emitir sem olhar o Comitê — era o caminho dos casos
--    GOO e WAR. Como a errata é cirúrgica e cancela a linha na mesma
--    transação, não dá pra bloquear: a resposta correta é cancelar
--    automaticamente qualquer pedido de aprovação pendente ligado àquela
--    PP a emitir, com motivo claro no `comentario`, no mesmo instante.
--    Fica resolvido pelos dois lados: via errata (cancela o pedido do
--    Comitê junto) e via "Excluir" (a trava impede).

-- 1) Função security definer pra trava de "aguardando aprovação"
create or replace function public.pp_a_emitir_tem_comite_pendente(
  p_tenant_id uuid,
  p_pp_a_emitir_id uuid
) returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1
      from public.comite_pedidos
     where tenant_id = p_tenant_id
       and tipo = 'pp'
       and pp_a_emitir_id = p_pp_a_emitir_id
       and status = 'pendente'
  );
$$;

revoke all on function public.pp_a_emitir_tem_comite_pendente(uuid, uuid) from public, anon;
grant execute on function public.pp_a_emitir_tem_comite_pendente(uuid, uuid) to authenticated;

comment on function public.pp_a_emitir_tem_comite_pendente(uuid, uuid) is
  'Decisões 153/223: trava do "excluirPPAEmitir". Security definer: quem exclui pode não enxergar o pedido via RLS, mas a trava precisa enxergar.';

-- 2) Trigger que, quando a PP a emitir é excluída (por qualquer caminho),
-- cancela os pedidos do Comitê pendentes ligados a ela.
create or replace function public._pp_a_emitir_excluida_cancela_comite_pedido()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update public.comite_pedidos
     set status = 'cancelado',
         decidido_por = coalesce(new.excluida_por, enviado_por),
         decidido_em = coalesce(new.excluida_em, now()),
         comentario = 'Cancelado automaticamente: a PP a emitir foi excluída, não há mais o que aprovar.',
         updated_at = now()
   where tenant_id = new.tenant_id
     and tipo = 'pp'
     and pp_a_emitir_id = new.id
     and status = 'pendente';
  return new;
end;
$$;

revoke all on function public._pp_a_emitir_excluida_cancela_comite_pedido() from public, anon, authenticated;

comment on function public._pp_a_emitir_excluida_cancela_comite_pedido() is
  'Decisões 153/223: fecha pedidos do Comitê pendentes ao excluir a PP a emitir (via errata ou botão Excluir).';

drop trigger if exists trg_pp_a_emitir_excluida_cancela_comite on public.pedidos_compra_a_emitir;
create trigger trg_pp_a_emitir_excluida_cancela_comite
  after update of excluida_em on public.pedidos_compra_a_emitir
  for each row
  when (old.excluida_em is null and new.excluida_em is not null)
  execute function public._pp_a_emitir_excluida_cancela_comite_pedido();
