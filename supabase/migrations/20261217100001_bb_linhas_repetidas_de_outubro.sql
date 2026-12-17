-- As duas linhas repetidas de outubro na BB California (decisão 198).
--
-- O extrato do BB importado em 06/11 trouxe de novo dois movimentos que já
-- tinham entrado na importação de 27/10, com outro texto do banco e o mesmo
-- FITID:
--   * 23/10, -36.755,00, "BB RENDE FÁCIL - RENDE FACIL" (a original,
--     "BB RENDE FÁCIL", está conciliada pela regra);
--   * 26/10, +300.000,00, "TED-PAG FORNECEDORES - ..." (a original,
--     "TED TRANSF.ELETR.DISPONÍV - ...", está conciliada pelo histórico).
-- Na época as cópias foram só ignoradas (06/11). Ignorar não tira a linha do
-- extrato: ela continua na lista de ignoradas e no saldo do banco. São
-- anteriores ao início da conta (03/11), por isso não mexiam nos dias.
--
-- Apagadas a pedido do Tiago (17/12/2026), com as mesmas travas da limpeza de
-- 03/12: cada cópia tem de estar ignorada, sem conciliação e sem nada ligado,
-- e a original de mesmo FITID tem de estar conciliada. Fica um evento de
-- auditoria por linha.

do $$
declare
  v_conta uuid := '2106c129-3aa7-4994-90cd-22f81821b1af';
  v_ator uuid := '3a933b18-156d-48b3-b100-a8099292b1c2';
  r record;
begin
  for r in
    select l.*, o.id as original_id, o.conciliada_como as original_como
    from extrato_linhas l
    join extrato_linhas o
      on o.conta_bancaria_id = l.conta_bancaria_id
     and o.fitid = l.fitid
     and o.id <> l.id
    where l.id in ('608a0a40-2853-4353-a6ee-668e4de9022b',
                   '23bf093e-ce36-4601-92fd-dd81265cbf81')
  loop
    if r.conta_bancaria_id <> v_conta
       or r.ignorada_em is null
       or r.conciliada_como is not null
       or r.desfazer is not null
       or r.original_como is null then
      raise exception 'linha % fora do estado esperado', r.id;
    end if;

    if exists (select 1 from lancamentos_financeiros where extrato_linha_id = r.id)
       or exists (select 1 from baixa_correcoes where extrato_linha_id = r.id)
       or exists (select 1 from conciliacao_acertos where extrato_linha_id = r.id)
       or exists (select 1 from pagamentos_a_maior where extrato_linha_id = r.id)
       or exists (select 1 from historico_movimentos where extrato_linha_id = r.id)
       or exists (select 1 from mutuos_iof_historico where extrato_linha_id = r.id) then
      raise exception 'linha % tem registro ligado', r.id;
    end if;

    delete from public.extrato_linhas where id = r.id;

    insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
    values (r.tenant_id, 'extrato_linha', r.id::text, 'extrato.linha_repetida_apagada', v_ator,
            jsonb_build_object('conta_bancaria_id', r.conta_bancaria_id, 'data', r.data,
                               'valor', r.valor, 'historico', r.historico, 'fitid', r.fitid,
                               'importacao_id', r.importacao_id, 'repete', r.original_id,
                               'motivo', 'Repetida pelo FITID; estava só ignorada desde 06/11.',
                               'via', 'migration'));
  end loop;

  if (select count(*) from extrato_linhas
      where id in ('608a0a40-2853-4353-a6ee-668e4de9022b',
                   '23bf093e-ce36-4601-92fd-dd81265cbf81')) <> 0 then
    raise exception 'nem todas as linhas foram apagadas';
  end if;
end $$;
