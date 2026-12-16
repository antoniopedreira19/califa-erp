-- O resgate do BB Rende Fácil de 03/12/2026 (R$ 100.000,00) que entrou duas
-- vezes no extrato da BB California.
--
-- O que houve (16/12/2026): o OFX baixado em 04/12 trazia o resgate com o
-- histórico "BB RENDE FÁCIL"; o baixado em 16/12 trouxe o MESMO movimento
-- (mesmo FITID, 20261203010000000) como "BB RENDE FÁCIL - RENDE FACIL". A
-- impressão digital tem o histórico, então a linha entrou de novo, e a regra
-- da aplicação a conciliou como a transferência TR-00156, repetindo a
-- TR-00141 (05/12). Efeito: +100 mil na BB California e −100 mil no Rende
-- Fácil, no sistema; e, como o saldo do banco dos dias se calcula para trás
-- a partir do saldo do último arquivo, −100 mil de diferença em TODOS os
-- dias desde o início da conta (03/11).
--
-- APAGA dado (a TR-00156, as duas pernas dela e a linha repetida): com o OK
-- explícito do Tiago em 16/12/2026.
--
-- Igual ao "Desfazer" da conciliação pela regra (`desfazer_conciliacao`):
-- um uso a menos na regra, as pernas apagadas por `_apagar_lancamento_de_baixa`,
-- a transferência apagada e `transferencia.excluida` na auditoria. Depois, a
-- linha repetida sai do extrato (não basta ignorá-la: linha ignorada continua
-- na soma do saldo do banco), com `extrato.linha_repetida_apagada` na
-- auditoria. A importação de 16/12 continua dizendo 22 linhas novas: é o
-- registro do que aconteceu naquela hora.
--
-- Trava: só roda se a linha, a transferência e a linha original (com a
-- TR-00141) estiverem como estavam no diagnóstico. Rodar de novo não faz nada.

do $$
declare
  v_ator     constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem autorizou
  v_linha_id constant uuid := 'e41c850c-7f34-4de0-a0d1-645277f5a5de';  -- a cópia, de 16/12
  v_orig_id  constant uuid := '7ae2b688-8190-47da-92ae-b3c69e06fab2';  -- a original, de 04/12
  v_tr_id    constant uuid := '8da4c202-f925-4048-b386-2fcc89883f65';  -- TR-00156
  v_linha    extrato_linhas%rowtype;
  v_tr       transferencias_contas%rowtype;
  v_perna    record;
begin
  select * into v_linha from public.extrato_linhas where id = v_linha_id for update;
  if not found then
    raise notice 'A linha repetida já não existe: nada a fazer.';
    return;
  end if;

  if v_linha.data <> date '2026-12-03' or v_linha.valor <> 100000.00
     or v_linha.fitid is distinct from '20261203010000000'
     or v_linha.conciliada_como is distinct from 'regra'
     or v_linha.desfazer->>'transferencia_id' is distinct from v_tr_id::text then
    raise exception 'A linha % mudou desde o diagnóstico; nada foi feito.', v_linha_id;
  end if;

  if not exists (
    select 1 from public.extrato_linhas o
      join public.lancamentos_financeiros f on f.extrato_linha_id = o.id
      join public.transferencias_contas t on t.id = f.transferencia_id
     where o.id = v_orig_id and o.conta_bancaria_id = v_linha.conta_bancaria_id
       and o.data = v_linha.data and o.valor = v_linha.valor and o.fitid = v_linha.fitid
       and t.codigo = 'TR-00141'
  ) then
    raise exception 'A linha original (TR-00141) não está como no diagnóstico; nada foi feito.';
  end if;

  select * into v_tr from public.transferencias_contas where id = v_tr_id for update;
  if not found or v_tr.codigo <> 'TR-00156' or v_tr.valor <> 100000 then
    raise exception 'A TR-00156 não está como no diagnóstico; nada foi feito.';
  end if;
  if (select count(*) from public.lancamentos_financeiros where transferencia_id = v_tr_id) <> 2 then
    raise exception 'A TR-00156 não tem as duas pernas esperadas; nada foi feito.';
  end if;

  perform public._exige_periodo_aberto(f.conta_bancaria_id, f.data_movimento)
     from public.lancamentos_financeiros f where f.transferencia_id = v_tr_id;

  -- 1. Desfazer a conciliação pela regra (o mesmo caminho da tela).
  if v_linha.desfazer ? 'regra_id' then
    update public.extrato_regras set usos = greatest(usos - 1, 0)
     where id = (v_linha.desfazer->>'regra_id')::uuid;
  end if;
  for v_perna in
    select l.id from public.lancamentos_financeiros l where l.transferencia_id = v_tr_id for update
  loop
    perform public._apagar_lancamento_de_baixa(v_perna.id);
  end loop;
  delete from public.transferencias_contas where id = v_tr_id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_tr.tenant_id, 'transferencia_contas', v_tr.id::text, 'transferencia.excluida', v_ator,
          jsonb_build_object('codigo', v_tr.codigo, 'valor', v_tr.valor, 'data_prevista', v_tr.data_prevista,
                             'conta_origem_id', v_tr.conta_origem_id, 'conta_destino_id', v_tr.conta_destino_id,
                             'motivo', 'Resgate de 03/12 importado duas vezes (repete a TR-00141)',
                             'extrato_linha_id', v_linha.id, 'via', 'migration'));

  -- 2. Tirar a linha repetida do extrato.
  if exists (select 1 from public.lancamentos_financeiros where extrato_linha_id = v_linha_id) then
    raise exception 'Ainda há lançamento ligado à linha repetida; nada foi feito.';
  end if;
  delete from public.extrato_linhas where id = v_linha_id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_linha.tenant_id, 'extrato_linha', v_linha.id::text, 'extrato.linha_repetida_apagada', v_ator,
          jsonb_build_object('conta_bancaria_id', v_linha.conta_bancaria_id, 'data', v_linha.data,
                             'valor', v_linha.valor, 'historico', v_linha.historico, 'fitid', v_linha.fitid,
                             'importacao_id', v_linha.importacao_id, 'repete', v_orig_id, 'via', 'migration'));
end $$;
