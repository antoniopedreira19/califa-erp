-- As duas transferências manuais de R$ 180,00 entre a BB California e o BB
-- Rende Fácil, lançadas em 16/12/2026 no sentido errado.
--
-- O que houve: o extrato da BB California tem um só movimento de R$ 180,00
-- do Rende Fácil, o RESGATE de 04/12 (entrada na corrente). Em 16/12, antes
-- de conciliá-lo pela regra, foram criadas à mão duas transferências no
-- sentido contrário (BB California -> Rende Fácil), com data de 16/12:
--   * TR-00153, só criada ("a transferir", sem pernas);
--   * TR-00154, criada com baixa (duas pernas, nenhuma ligada ao banco).
-- Em seguida a linha foi conciliada pela regra e gerou a certa, a TR-00155,
-- que fica como está. Efeito da TR-00154: -180,00 na BB California e
-- +180,00 no Rende Fácil, no sistema.
--
-- APAGA dado (as duas transferências e as duas pernas da TR-00154): com o OK
-- explícito do Tiago em 22/12/2026.
--
-- Igual à tela: `cancelar_baixa_transferencia` na TR-00154 (pernas apagadas
-- por `_apagar_lancamento_de_baixa`, `transferencia.baixa_cancelada`) e
-- `excluir_transferencia` nas duas (`transferencia.excluida`). As funções da
-- tela exigem a sessão do usuário, por isso os passos vêm escritos aqui.
--
-- Travas: só roda se as três transferências estiverem como no diagnóstico e
-- o período das pernas estiver aberto. Rodar de novo não faz nada.

do $$
declare
  v_ator   constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem autorizou
  v_153    constant uuid := '48d8f24a-5be0-4d46-a271-74e1c98c099b'; -- a transferir
  v_154    constant uuid := '75b2d23e-cefa-4b85-a6df-70bbb22adc96'; -- efetivada
  v_155    constant uuid := 'a50f9807-89fd-4204-b471-a3fdf05e48c0'; -- a certa, pela regra
  v_motivo constant text := 'Lançada à mão no sentido errado; o resgate de 04/12 é a TR-00155';
  v_certa  transferencias_contas%rowtype;
  v_tr     transferencias_contas%rowtype;
  v_perna  record;
  v_ids    uuid[] := '{}';
begin
  if not exists (select 1 from public.transferencias_contas where id in (v_153, v_154)) then
    raise notice 'As transferências já não existem: nada a fazer.';
    return;
  end if;

  -- A certa: resgate de 04/12, com a perna da corrente ligada ao banco.
  select * into v_certa from public.transferencias_contas where id = v_155;
  if not found or v_certa.codigo <> 'TR-00155' or v_certa.status <> 'transferida' or v_certa.valor <> 180
     or not exists (
       select 1 from public.lancamentos_financeiros f
         join public.extrato_linhas x on x.id = f.extrato_linha_id
        where f.transferencia_id = v_155 and x.data = date '2026-12-04' and x.valor = 180
     ) then
    raise exception 'A TR-00155 não está como no diagnóstico; nada foi feito.';
  end if;

  -- As duas erradas: mesmo valor e contas trocadas em relação à certa.
  if (
    select count(*) from public.transferencias_contas t
     where ((t.id = v_153 and t.codigo = 'TR-00153' and t.status = 'a_transferir')
         or (t.id = v_154 and t.codigo = 'TR-00154' and t.status = 'transferida'))
       and t.valor = 180
       and t.tenant_id = v_certa.tenant_id
       and t.conta_origem_id = v_certa.conta_destino_id
       and t.conta_destino_id = v_certa.conta_origem_id
  ) <> 2 then
    raise exception 'A TR-00153 ou a TR-00154 mudou desde o diagnóstico; nada foi feito.';
  end if;
  if exists (select 1 from public.lancamentos_financeiros where transferencia_id = v_153)
     or (select count(*) from public.lancamentos_financeiros where transferencia_id = v_154) <> 2
     or exists (select 1 from public.lancamentos_financeiros
                 where transferencia_id = v_154 and extrato_linha_id is not null) then
    raise exception 'As pernas não estão como no diagnóstico; nada foi feito.';
  end if;

  perform public._exige_periodo_aberto(f.conta_bancaria_id, f.data_movimento)
     from public.lancamentos_financeiros f where f.transferencia_id = v_154;

  -- 1. Cancelar a baixa da TR-00154.
  select * into v_tr from public.transferencias_contas where id = v_154 for update;
  for v_perna in
    select l.id from public.lancamentos_financeiros l where l.transferencia_id = v_154 for update
  loop
    perform public._apagar_lancamento_de_baixa(v_perna.id);
    v_ids := v_ids || v_perna.id;
  end loop;
  update public.transferencias_contas
     set status = 'a_transferir', transferida_em = null, transferida_por = null
   where id = v_154;
  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_tr.tenant_id, 'transferencia_contas', v_tr.id::text, 'transferencia.baixa_cancelada', v_ator,
          jsonb_build_object('codigo', v_tr.codigo, 'motivo', v_motivo, 'valor', v_tr.valor,
                             'data', v_tr.transferida_em, 'lancamentos_apagados', to_jsonb(v_ids),
                             'via', 'migration'));

  -- 2. Excluir as duas.
  for v_tr in
    select * from public.transferencias_contas where id in (v_153, v_154) order by codigo for update
  loop
    delete from public.transferencias_contas where id = v_tr.id;
    insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
    values (v_tr.tenant_id, 'transferencia_contas', v_tr.id::text, 'transferencia.excluida', v_ator,
            jsonb_build_object('codigo', v_tr.codigo, 'valor', v_tr.valor, 'data_prevista', v_tr.data_prevista,
                               'conta_origem_id', v_tr.conta_origem_id, 'conta_destino_id', v_tr.conta_destino_id,
                               'descricao', v_tr.descricao, 'motivo', v_motivo, 'via', 'migration'));
  end loop;
end $$;
