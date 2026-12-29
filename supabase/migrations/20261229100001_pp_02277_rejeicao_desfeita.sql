-- Correção de dado (29/12/2026, pedido do Gustavo): a rejeição da PP-02277 é
-- desfeita e a PP volta para "Em avaliação". EXCEÇÃO, só esta PP.
--
-- A PP-02277 (R$ 6.200,00, job AMB-1046/26) foi rejeitada pelo financeiro em
-- 14/12/2026, sem querer: o pagamento já tinha seguido. O financeiro precisa
-- que ela volte para "Em avaliação" para aprovar e dar a baixa pelo fluxo
-- normal.
--
-- Não existe tela que desfaça uma rejeição: a rejeitada só se reemite
-- (decisão 153) ou se cancela. A reversão de aprovação (decisão 253) não
-- vale para a rejeição. Até hoje nenhuma PP rejeitada voltou a andar, por
-- isso a correção vem por migration, como a 20260908180001.
--
-- É o inverso EXATO da `rejeitarPedidoCompraFinanceiro`: as quatro colunas
-- que ela grava, e só elas.
--   status           rejeitada -> em_avaliacao
--   rejeitada_em     -> null
--   rejeitada_por    -> null
--   motivo_rejeicao  -> null
--
-- O histórico não se perde: o evento `rejeitada` (com o motivo) continua em
-- `pedidos_compra_eventos`. Limpar as colunas tira o aviso vermelho de
-- "rejeitada" que o painel da PP mostra sempre que `motivo_rejeicao` existe.
--
-- Efeitos dos gatilhos:
--   · `pp_registra_evento` grava o evento `reenviada` (rejeitada ->
--     em_avaliacao; a lista de eventos não tem "rejeição desfeita"). Sem
--     usuário logado, ele sai sem autor: a migration põe quem pediu e o motivo.
--   · `pp_recalcula_realizado`: o realizado não muda (só a PP cancelada sai
--     da soma). A migration confere.
--   · `guarda_job_com_cancelamento_pendente`: o job não tem pedido de
--     cancelamento pendente (conferido em 29/12/2026).
--
-- Tudo ou nada, e rodar de novo não faz nada.

do $$
declare
  v_pp_id     constant uuid := '62761396-e185-47d8-8611-fa657371ac71';
  v_item_id   constant uuid := 'b59c5fb5-8521-42de-b422-6399d4607b7a';
  v_ator      constant uuid := '1545b5db-fefc-48d8-b906-41f18268cb08'; -- Gustavo, quem pediu
  v_via       constant text := 'migration 20261229100001';
  v_motivo    constant text := 'Rejeição desfeita a pedido do financeiro: a PP foi rejeitada sem querer e o pagamento já tinha seguido.';
  v_pp        public.pedidos_compra%rowtype;
  v_antes     text;
  v_depois    text;
  v_realizado numeric;
  v_evento    uuid;
begin
  set local lock_timeout = '5s';

  select * into v_pp from public.pedidos_compra where id = v_pp_id for update;
  if not found then
    raise notice 'PP-02277 não existe neste banco: nada a fazer.';
    return;
  end if;
  if v_pp.status = 'em_avaliacao' and v_pp.rejeitada_em is null then
    raise notice 'PP-02277 já está em avaliação: nada a fazer.';
    return;
  end if;
  if v_pp.codigo <> 'PP-02277' or v_pp.status <> 'rejeitada' or v_pp.valor <> 6200
     or v_pp.aprovada_em is not null or v_pp.pago_em is not null
     or v_pp.rejeitada_em <> '2026-12-14 14:55:00.8+00' then
    raise exception 'A PP-02277 não está no estado esperado (status %, rejeitada em %): nada foi feito.',
      v_pp.status, v_pp.rejeitada_em;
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
