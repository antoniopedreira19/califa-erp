-- =============================================================================
-- 20261229100003 — Desfazer a rejeição da PP (decisão 365)
-- =============================================================================
-- O financeiro (ou um administrador) desfaz a rejeição de uma PP feita sem
-- querer: a PP volta para "Em avaliação", para aprovar ou rejeitar de novo.
-- Até aqui não havia tela para isso, e as PP-02277 e PP-02481 voltaram por
-- migration (20261229100001 e 20261229100002).
--
-- Regras (decisão 365):
--   • Quem: papel administrador ou financeiro no tenant da PP, conferido aqui.
--   • O quê: PP `rejeitada`, seja a rejeitada na avaliação, seja a reprovada
--     depois de aprovada (a `reprovar_pp_aprovada` já desfez a aprovação).
--   • Até quando: enquanto a produção não agiu. O "Reemitir PP" (decisão 153)
--     cancela a rejeitada na mesma hora, e o cancelamento também tira a PP de
--     `rejeitada`: a checagem do status basta. A trava da PP a emitir que
--     refaz esta PP fica por segurança (a reemissão cria a PP a emitir antes
--     de cancelar a rejeitada).
--   • Motivo obrigatório, de 10 a 500 caracteres.
--
-- O que muda na PP: o inverso exato da rejeição (`status`, `rejeitada_em`,
-- `rejeitada_por` e `motivo_rejeicao`). Na reprovada, a marcação "aprovar
-- pagamento fora do cadastro" também é desfeita, como no "Voltar para
-- avaliação" da decisão 253, para ser marcada de novo na próxima aprovação.
-- A rejeição continua no histórico (`pedidos_compra_eventos`).
--
-- O evento novo `rejeicao_desfeita`: o gatilho `pp_registra_evento` grava
-- `reenviada` na passagem rejeitada -> em_avaliacao (o reenvio antigo da
-- produção). A função troca esse evento, gravado agora, por
-- `rejeicao_desfeita` com o motivo, sem mexer no gatilho.
--
-- O realizado não muda: só a PP cancelada sai da soma.
-- =============================================================================

alter table public.pedidos_compra_eventos
  drop constraint pedidos_compra_eventos_evento_check;
alter table public.pedidos_compra_eventos
  add constraint pedidos_compra_eventos_evento_check check (evento = any (array[
    'emitida', 'urgente', 'urgencia_retirada', 'fora_do_cadastro', 'enviada',
    'envio_desfeito', 'rejeitada', 'reenviada', 'aprovada', 'aprovacao_desfeita',
    'reprovada', 'paga', 'baixa_desfeita', 'cancelada', 'prestacao_enviada',
    'prestacao_reenviada', 'prestacao_reprovada', 'prestacao_aprovada',
    'nf_corrigida', 'editada', 'emissora_trocada', 'nota_anexada',
    'nota_conferida', 'prestacao_envio_cancelado',
    'rejeicao_desfeita'
  ]::text[]));

create or replace function public.desfazer_rejeicao_pp(p_pp_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_pp     pedidos_compra%rowtype;
  v_papel  text;
  v_evento uuid;
begin
  if p_motivo is null or char_length(btrim(p_motivo)) < 10 then
    raise exception 'Motivo precisa ter pelo menos 10 caracteres.';
  end if;
  if char_length(btrim(p_motivo)) > 500 then
    raise exception 'Motivo passa de 500 caracteres.';
  end if;

  select * into v_pp from public.pedidos_compra where id = p_pp_id for update;
  if not found then raise exception 'PP não encontrada.'; end if;

  select tm.role::text into v_papel
    from public.tenant_members tm
    join public.profiles p on p.id = tm.user_id
   where tm.user_id = v_uid
     and tm.tenant_id = v_pp.tenant_id
     and tm.status = 'ativo'
     and p.ativo = true;
  if v_papel is null then raise exception 'Sem acesso a esta PP.'; end if;
  if v_papel not in ('administrador', 'financeiro') then
    raise exception 'Só o financeiro ou um administrador desfaz a rejeição de uma PP.';
  end if;

  if v_pp.status <> 'rejeitada' then
    raise exception 'Só PP rejeitada pode ter a rejeição desfeita (status atual: %).', v_pp.status;
  end if;

  if exists (
    select 1 from public.pedidos_compra_a_emitir a
     where a.refaz_pp_id = p_pp_id and a.excluida_em is null
  ) then
    raise exception 'A produção já está refazendo esta PP: a rejeição não se desfaz mais.';
  end if;

  update public.pedidos_compra
     set status                                  = 'em_avaliacao',
         rejeitada_em                            = null,
         rejeitada_por                           = null,
         motivo_rejeicao                         = null,
         pagamento_fora_do_cadastro_aprovado_por = null,
         pagamento_fora_do_cadastro_aprovado_em  = null
   where id = p_pp_id;

  -- O gatilho acabou de gravar `reenviada`: vira `rejeicao_desfeita`.
  select id into v_evento
    from public.pedidos_compra_eventos
   where pedido_compra_id = p_pp_id
     and evento = 'reenviada'
     and em = now()
   order by seq desc
   limit 1;
  if v_evento is null then
    raise exception 'O histórico da PP não registrou a volta para avaliação.';
  end if;
  update public.pedidos_compra_eventos
     set evento = 'rejeicao_desfeita',
         motivo = btrim(p_motivo)
   where id = v_evento;
end;
$$;

revoke all on function public.desfazer_rejeicao_pp(uuid, text) from public, anon;
grant execute on function public.desfazer_rejeicao_pp(uuid, text) to authenticated;
