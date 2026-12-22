-- A TR-00074, transferência de R$ 1.000.000,00 da BB California para a
-- California Santander, de 03/11/2026, que ficou "a transferir".
--
-- O PIX dela já está conciliado nas duas contas pelo histórico da planilha
-- (uma linha em cada aba, classe "transferencia"). Dar baixa na TR-00074
-- registraria o mesmo dinheiro outra vez. Ela não tinha pernas, então os
-- saldos não mudam.
--
-- APAGA dado (a transferência): com o OK explícito do Tiago em 22/12/2026.
-- Pela função da tela (`excluir_transferencia`), com a auditoria dela, em
-- nome do Tiago.
--
-- Travas: só roda com a TR-00074 a transferir, sem lançamento, e com o PIX
-- conciliado nas duas pontas. Rodar de novo não faz nada.

do $$
declare
  c_usuario constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem autorizou
  c_tenant  constant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  c_bb      constant uuid := '2106c129-3aa7-4994-90cd-22f81821b1af'; -- BB California
  c_cs      constant uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae'; -- California Santander
  v_tr      transferencias_contas%rowtype;
begin
  select * into v_tr from public.transferencias_contas
   where tenant_id = c_tenant and codigo = 'TR-00074' for update;
  if not found then
    raise notice 'A TR-00074 já não existe: nada a fazer.';
    return;
  end if;

  if v_tr.status <> 'a_transferir' or v_tr.valor <> 1000000 or v_tr.data_prevista <> date '2026-11-03'
     or v_tr.conta_origem_id <> c_bb or v_tr.conta_destino_id <> c_cs
     or exists (select 1 from public.lancamentos_financeiros where transferencia_id = v_tr.id) then
    raise exception 'A TR-00074 mudou desde o diagnóstico; nada foi feito.';
  end if;

  if (select count(*) from public.extrato_linhas x
       where x.data = date '2026-11-03' and x.conciliada_como = 'historico'
         and ((x.conta_bancaria_id = c_bb and x.valor = -1000000)
           or (x.conta_bancaria_id = c_cs and x.valor = 1000000))
         and exists (select 1 from public.historico_movimentos m where m.extrato_linha_id = x.id)) <> 2 then
    raise exception 'O PIX de 03/11 não está conciliado nas duas contas; nada foi feito.';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', c_usuario, 'role', 'authenticated')::text, true);
  perform public.excluir_transferencia(v_tr.id);
  perform set_config('request.jwt.claims', '', true);
end $$;
