-- O PIX de R$ 500.000,00 de 15/12/2026, da BB California para a California
-- Santander: uma transferência entre contas, ligada às duas linhas do banco.
--
-- As duas linhas (saída no BB, entrada na Santander, mesmo dia e valor, com o
-- CNPJ da própria California no histórico) estavam pendentes desde a
-- importação de 16/12, e não havia transferência nenhuma para elas. Mesmo
-- caminho da TR-00139 (03/12) e da TR-00109 (27/11).
--
-- Pelas funções da tela (`criar_transferencia` com baixa e `conciliar_linha`
-- em cada ponta), com as validações e a auditoria delas, em nome do Tiago,
-- que autorizou em 22/12/2026. Aditiva: desfaz-se pelo "Desfazer" da
-- conciliação e pelo cancelamento da baixa.
--
-- Travas: só roda com as duas linhas pendentes e sem transferência igual nos
-- mesmos dias. Rodar de novo não faz nada.

do $$
declare
  c_usuario constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem autorizou
  c_bb      constant uuid := '2106c129-3aa7-4994-90cd-22f81821b1af'; -- BB California
  c_cs      constant uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae'; -- California Santander
  c_saida   constant uuid := '81174dfc-d624-4544-a7cc-dac3355bd158'; -- linha do BB, -500.000,00
  c_entrada constant uuid := '933c69a3-a6d6-4eb1-90c9-ea9f47d8ad6c'; -- linha da Santander, +500.000,00
  v_tr      uuid;
  v_perna_s uuid;
  v_perna_e uuid;
begin
  perform 1 from public.extrato_linhas where id in (c_saida, c_entrada) for update;

  if (select count(*) from public.extrato_linhas
       where data = date '2026-12-15' and ignorada_em is null and conciliada_como is null
         and ((id = c_saida and conta_bancaria_id = c_bb and valor = -500000)
           or (id = c_entrada and conta_bancaria_id = c_cs and valor = 500000))) <> 2 then
    raise notice 'As linhas não estão mais pendentes: nada a fazer.';
    return;
  end if;
  if exists (select 1 from public.transferencias_contas
              where conta_origem_id = c_bb and conta_destino_id = c_cs and valor = 500000
                and coalesce(transferida_em, data_prevista) between date '2026-12-10' and date '2026-12-22') then
    raise exception 'Já existe transferência de 500 mil do BB para a Santander nesses dias; nada foi feito.';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', c_usuario, 'role', 'authenticated')::text, true);

  v_tr := public.criar_transferencia(
    jsonb_build_object('conta_origem_id', c_bb, 'conta_destino_id', c_cs, 'valor', 500000,
                       'data_prevista', '2026-12-15', 'descricao', 'BB → Santander, PIX de 15/12'),
    true);

  select id into strict v_perna_s from public.lancamentos_financeiros
   where transferencia_id = v_tr and origem = 'transferencia_saida';
  select id into strict v_perna_e from public.lancamentos_financeiros
   where transferencia_id = v_tr and origem = 'transferencia_entrada';

  perform public.conciliar_linha(c_saida, array[v_perna_s]);
  perform public.conciliar_linha(c_entrada, array[v_perna_e]);

  perform set_config('request.jwt.claims', '', true);
end $$;
