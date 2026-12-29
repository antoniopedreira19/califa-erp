-- Correção de dado (29/12/2026, pedido do Gustavo): a rejeição da PP-02481 é
-- desfeita e a PP volta para "Em avaliação". EXCEÇÃO, só esta PP.
--
-- A PP-02481 (R$ 1.200,00, job AMB-1042/26) foi rejeitada pelo financeiro em
-- 15/12/2026. O financeiro precisa que ela volte para "Em avaliação" para
-- seguir com o processo pelo fluxo normal.
--
-- Mesmo caminho da 20261229100001 (PP-02277): não existe tela que desfaça
-- uma rejeição (a rejeitada só se reemite, decisão 153, ou se cancela).
--
-- É o inverso EXATO da `rejeitarPedidoCompraFinanceiro`: as quatro colunas
-- que ela grava, e só elas.
--   status           rejeitada -> em_avaliacao
--   rejeitada_em     -> null
--   rejeitada_por    -> null
--   motivo_rejeicao  -> null
--
-- O histórico não se perde: o evento `rejeitada` (com o motivo) continua em
-- `pedidos_compra_eventos`, e o valor antigo das colunas vai para a auditoria.
--
-- Conferido em 29/12/2026: não há reemissão desta PP em
-- `pedidos_compra_a_emitir` (refaz_pp_id), o job não tem pedido de
-- cancelamento pendente, e a outra PP ativa da mesma linha (PP-02026) é de
-- outro fornecedor, não é reemissão.
--
-- Efeitos dos gatilhos:
--   · `pp_registra_evento` grava o evento `reenviada`; sem usuário logado,
--     sai sem autor: a migration põe quem pediu e o motivo.
--   · `pp_recalcula_realizado`: o realizado não muda (só a PP cancelada sai
--     da soma). A migration confere.
--
-- Tudo ou nada, e rodar de novo não faz nada.

do $$
declare
  v_pp_id     constant uuid := 'b09a1974-438f-4e6c-b1b3-fea8949b84c0';
  v_item_id   constant uuid := '9749697e-bf05-456c-9fee-b8c70bac9920';
  v_ator      constant uuid := '1545b5db-fefc-48d8-b906-41f18268cb08'; -- Gustavo, quem pediu
  v_via       constant text := 'migration 20261229100002';
  v_motivo    constant text := 'Rejeição desfeita a pedido do financeiro, para seguir com o processo.';
  v_pp        public.pedidos_compra%rowtype;
  v_antes     text;
  v_depois    text;
  v_realizado numeric;
  v_evento    uuid;
begin
  set local lock_timeout = '5s';

  select * into v_pp from public.pedidos_compra where id = v_pp_id for update;
  if not found then
    raise notice 'PP-02481 não existe neste banco: nada a fazer.';
    return;
  end if;
  if v_pp.status = 'em_avaliacao' and v_pp.rejeitada_em is null then
    raise notice 'PP-02481 já está em avaliação: nada a fazer.';
    return;
  end if;
  if v_pp.codigo <> 'PP-02481' or v_pp.status <> 'rejeitada' or v_pp.valor <> 1200
     or v_pp.aprovada_em is not null or v_pp.pago_em is not null
     or v_pp.rejeitada_em <> '2026-12-15 18:22:46.264+00' then
    raise exception 'A PP-02481 não está no estado esperado (status %, rejeitada em %): nada foi feito.',
      v_pp.status, v_pp.rejeitada_em;
  end if;
  if exists (select 1 from public.pedidos_compra_a_emitir where refaz_pp_id = v_pp_id) then
    raise exception 'A PP-02481 já tem reemissão em andamento: nada foi feito.';
  end if;

  select to_jsonb(p) - '{status,rejeitada_em,rejeitada_por,motivo_rejeicao,updated_at}'::text[]
    into v_antes from public.pedidos_compra p where p.id = v_pp_id;
  select total_realizado into v_realizado from public.jobs_itens_realizado where id = v_item_id;

  update public.pedidos_compra
     set status          = 'em_avaliacao',
         rejeitada_em    = null,
         rejeitada_por   = null,
         motivo_rejeicao = null
   where id = v_pp_id;

  -- O evento que o gatilho acabou de gravar ganha autor e motivo.
  select id into v_evento from public.pedidos_compra_eventos
   where pedido_compra_id = v_pp_id and evento = 'reenviada' and por is null
   order by seq desc limit 1;
  if v_evento is null then
    raise exception 'O gatilho não gravou o evento da volta para avaliação: nada foi feito.';
  end if;
  update public.pedidos_compra_eventos set por = v_ator, motivo = v_motivo where id = v_evento;

  -- Só as quatro colunas mudaram, e o realizado ficou igual.
  select to_jsonb(p) - '{status,rejeitada_em,rejeitada_por,motivo_rejeicao,updated_at}'::text[]
    into v_depois from public.pedidos_compra p where p.id = v_pp_id;
  if v_antes is distinct from v_depois then
    raise exception 'Mudou algo além das colunas da rejeição: nada foi feito.';
  end if;
  if (select total_realizado from public.jobs_itens_realizado where id = v_item_id) is distinct from v_realizado then
    raise exception 'O realizado da linha mudou: nada foi feito.';
  end if;

  insert into public.audit_events (tenant_id, actor_user_id, acao, entidade_tipo, entidade_id, metadata)
  values (v_pp.tenant_id, v_ator, 'pedido_compra.rejeicao_desfeita', 'pedido_compra', v_pp_id::text,
    jsonb_build_object(
      'pp_codigo', v_pp.codigo, 'job_id', v_pp.job_id,
      'rejeitada_em', v_pp.rejeitada_em, 'rejeitada_por', v_pp.rejeitada_por,
      'motivo_rejeicao', v_pp.motivo_rejeicao,
      'motivo', v_motivo, 'via', v_via));
end $$;
