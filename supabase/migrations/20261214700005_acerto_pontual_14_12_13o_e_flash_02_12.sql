-- Correção pontual de 14/12/2026, aprovada pelo Tiago em 14/12 ("Sim, aplique os 4").
-- Mesmo modelo da 20261214700001: função de uso único, com auditoria e motivo,
-- testada numa transação desfeita, chamada uma vez e removida pela 20261214700006.
--
-- 1. 13º de 30/11 na California Santander (13 pessoas). Cada 13º saiu do RH
--    como avulso da folha, com baixa pelo valor cheio e sem linha do banco; a
--    linha do banco ficou conciliada só com a planilha, que registra o líquido
--    pago. A tela não fecha o caso: a baixa da folha só aceita o valor inteiro,
--    sem retenção ("Folha só aceita a baixa do valor inteiro, sem retenção").
--    Critério do Tiago (14/12): lançar como está na planilha e no banco.
--    a. 9 pessoas com o ISS de ~2% retido pelo tomador: a baixa vira o líquido
--       do banco, com a diferença como retenção não destrinchada (ajuste sem
--       NF, decisão 286), registrada no lançamento e na baixa.
--    b. Guilherme e Nathalia: a diferença não é o ISS; a baixa vira o valor
--       pago, com a diferença como desconto (decisão 307).
--    c. Yohana: 0,01 a menos, arredondamento (decisão 307).
--    d. Fabia: pago em duas vezes (458,33 em 30/11 e 114,59 em 01/12), uma
--       baixa para cada linha do banco.
--    Em todos: a baixa antiga é cancelada (cancelar_baixa_lancamento), a nova
--    é feita como a baixar_conta_avulsa faz (o mesmo insert, sem a trava da
--    folha), e a linha do banco troca a planilha pela baixa (desfazer_conciliacao,
--    conciliar_linha 'ligacao', ligar_baixa_ao_historico), como a
--    20261209700004 e o "Trocar pela baixa" da tela.
--
-- 2. Flash de 02/12 (linha do banco de −4.500): em 05/12, 4 linhas da planilha
--    (PP-01673, 01787, 01792 e 01793) foram presas em bloco às 6 baixas da
--    linha, e as da PP-01914 e PP-01915 ficaram soltas. Cada linha da planilha
--    passa a ficar presa só à baixa da sua PP. O banco não muda.
--
-- Trava: para tudo (exceção, nada fica pela metade) se uma linha do banco não
-- estiver mais ligada só à planilha esperada, no valor esperado, ou se a baixa
-- antiga não for a esperada.

create or replace function public.acerto_pontual_14_12_13o_e_flash()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c_tenant   constant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  c_cs       constant uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae';
  c_motivo   constant text := 'Correção pontual aprovada pelo Tiago em 14/12: 13º de 30/11 lançado como na planilha e no banco';
  v_uid      uuid;
  v_out      jsonb := '{}'::jsonb;
  r          record;
  p          record;
  v_av       contas_avulsas%rowtype;
  v_old      lancamentos_financeiros%rowtype;
  v_new      uuid;
  v_total    numeric;
begin
  v_uid := public._exige_financeiro_para_baixar(c_tenant);

  for r in
    select * from (values
      -- codigo, avulsa, baixa antiga, tipo, retido/diferença
      ('AV-00346', '684d81e5-6a71-4e9d-87f2-3881714c3dc9'::uuid, 'ret', 130.65),
      ('AV-00351', '04904446-37af-4637-b51b-d4eb62b6e782'::uuid, 'ret', 141.35),
      ('AV-00357', 'bd85d6fb-b5f3-4963-88c5-4816ef5b1cc9'::uuid, 'ret', 120.60),
      ('AV-00366', '4b0f3f2c-b7c7-4d6d-90b4-a4460b22eb5d'::uuid, 'ret', 120.60),
      ('AV-00373', '7b27ae0f-d5f7-42ef-90ec-262e19d6b1bb'::uuid, 'ret', 100.00),
      ('AV-00401', '4592a402-c1ae-438b-bbc8-a92d03a0b8bb'::uuid, 'ret', 140.00),
      ('AV-00407', 'f1eee446-e8eb-4782-ba22-16a866ea23f1'::uuid, 'ret', 110.55),
      ('AV-00408', 'e0fd7fe8-1102-4b0b-aaa6-1715e2e334a8'::uuid, 'ret', 220.00),
      ('AV-00433', '13f0acae-831c-4a2a-ba2c-ead2fbf807f8'::uuid, 'ret',  85.42),
      ('AV-00315', 'ac7e053b-5d72-4e11-98bd-fe3b7813c220'::uuid, 'desc', 346.77),
      ('AV-00324', 'e769cd79-2800-40bf-9d49-c43629e86de6'::uuid, 'desc', 903.75),
      ('AV-00331', '1c87a767-1e9e-4c58-aeca-fb53d7568951'::uuid, 'arred',  0.01),
      ('AV-00312', '961f30b6-925e-4501-acbe-7a234a1b7e2a'::uuid, 'partes', 0.00)
    ) as t(codigo, lanc_antigo, tipo, dif)
  loop
    select * into v_old from public.lancamentos_financeiros where id = r.lanc_antigo;
    select * into v_av from public.contas_avulsas where id = v_old.conta_avulsa_id;
    if v_av.codigo is distinct from r.codigo or v_av.folha_id is null
       or v_old.valor <> v_av.valor or v_old.extrato_linha_id is not null
       or v_old.conta_bancaria_id <> c_cs or v_old.data_movimento <> '2026-11-30' then
      raise exception '%: a baixa antiga não é a esperada.', r.codigo;
    end if;

    perform public.cancelar_baixa_lancamento(v_old.id, c_motivo);

    if r.tipo = 'ret' then
      insert into public.contas_avulsas_retencoes (tenant_id, conta_avulsa_id, imposto, aliquota, criado_por, motivo)
      select c_tenant, v_av.id, 'NAO_DESTRINCHADO', round(r.dif / v_av.valor * 100, 4), v_uid,
             'ISS retido pelo tomador no 13º (o banco pagou o líquido), sem NF destrinchada. ' || c_motivo
       where not exists (select 1 from public.contas_avulsas_retencoes
                          where conta_avulsa_id = v_av.id and imposto = 'NAO_DESTRINCHADO');
    end if;

    v_total := 0;
    for p in
      select h.id as mov_id, h.extrato_linha_id as linha_id, h.data, -h.valor as pago
        from public.historico_movimentos h
       where h.carga_id = '8921c6e6-319b-459a-ac64-643742586816'
         and h.id = any (case r.codigo
           when 'AV-00346' then array['8bb33c48-aaad-4ef5-b96f-f6104ad17224']
           when 'AV-00351' then array['5879f874-a442-4bd5-8fcf-4c0f367702f4']
           when 'AV-00357' then array['d816cbbc-2e17-40a0-81ac-72dc94127998']
           when 'AV-00366' then array['23c748ec-6f57-4956-8065-5a16013304be']
           when 'AV-00373' then array['06731295-c570-4c88-ab75-863e74979e85']
           when 'AV-00401' then array['34bc9fce-cb0c-4a61-a232-95a9ba3cdbfe']
           when 'AV-00407' then array['4d728f22-8823-4b22-9624-644056d6e309']
           when 'AV-00408' then array['4427b1f5-6e8f-401d-98a3-ce58465a10cc']
           when 'AV-00433' then array['1ceabe69-536f-4420-88e0-56e86d04ca08']
           when 'AV-00315' then array['9a8e4e50-2ac9-47b2-9e39-acd8347e3423']
           when 'AV-00324' then array['9b10dfa3-e89c-4b98-8f28-e015b35363c7']
           when 'AV-00331' then array['06272b11-3b20-49ee-a8a2-414d7672ae63']
           when 'AV-00312' then array['2431ac3a-8664-427e-a56b-bc18e2348e31', 'b2bc0c58-08fe-4117-be9e-5fbfd1ab96a3']
         end::uuid[])
       order by h.data
    loop
      if not exists (
           select 1 from public.extrato_linhas l
            where l.id = p.linha_id and l.conta_bancaria_id = c_cs
              and l.conciliada_como = 'historico' and l.grupo is null and -l.valor = p.pago)
         or (select array_agg(h.id) from public.historico_movimentos h where h.extrato_linha_id = p.linha_id)
            is distinct from array[p.mov_id]
         or exists (select 1 from public.lancamentos_financeiros f where f.extrato_linha_id = p.linha_id) then
        raise exception '%: a linha do banco de % não está mais ligada só à planilha esperada.', r.codigo, p.data;
      end if;

      -- A baixa, como a baixar_conta_avulsa grava (sem a trava da folha).
      insert into public.lancamentos_financeiros (
        tenant_id, empresa_id, conta_bancaria_id, data_movimento, valor,
        natureza, descricao, plano_conta_tipo_id, plano_conta_subtipo_id,
        fornecedor_id, cliente_id, job_id, conta_avulsa_id,
        forma_pagamento, cartao_credito_id, origem, criado_por
      ) values (
        v_av.tenant_id, v_av.empresa_id, c_cs, p.data, p.pago,
        v_av.natureza, 'Avulsa · ' || substring(v_av.descricao, 1, 180),
        v_old.plano_conta_tipo_id, v_old.plano_conta_subtipo_id,
        v_av.fornecedor_id, v_av.cliente_id, v_av.job_id, v_av.id,
        v_old.forma_pagamento, null, 'avulsa_baixa', v_uid
      )
      returning id into v_new;

      if r.tipo = 'ret' then
        perform public._retencoes_gravar(v_new, c_tenant,
          jsonb_build_array(jsonb_build_object('imposto', 'NAO_DESTRINCHADO', 'valor', r.dif)), v_uid);
      elsif r.tipo = 'desc' then
        perform public._registrar_diferenca_na_baixa(v_new, 'desconto',
          '13º pago conforme a planilha do financeiro (' || translate(to_char(p.pago, 'FM999,999,990.00'), ',.', '.,')
          || ' em 30/11). ' || c_motivo, null, v_uid);
      elsif r.tipo = 'arred' then
        perform public._registrar_diferenca_na_baixa(v_new, 'arredondamento', null, r.dif, v_uid);
      end if;

      perform public.desfazer_conciliacao(p.linha_id);
      perform public.conciliar_linha(p.linha_id, array[v_new], 'ligacao');
      perform public.ligar_baixa_ao_historico(array[v_new], array[p.mov_id]);
      v_total := v_total + p.pago;
      v_out := v_out || jsonb_build_object(r.codigo || ' ' || p.data, v_new);
    end loop;

    if r.tipo in ('ret', 'partes') then
      if abs(v_total + r.dif - v_av.valor) >= 0.005 then
        raise exception '%: o pago (%) mais a retenção (%) não fecha o avulso (%).', r.codigo, v_total, r.dif, v_av.valor;
      end if;
      update public.contas_avulsas
         set status = 'baixada', pago_em = (select max(data_movimento) from public.lancamentos_financeiros
                                             where conta_avulsa_id = v_av.id and origem = 'avulsa_baixa'),
             pago_por = v_uid, conta_bancaria_baixa_id = c_cs
       where id = v_av.id;
    end if;

    if (select status from public.contas_avulsas where id = v_av.id) <> 'baixada'
       or abs(public._bruto_baixado('avulsa_baixa', v_av.id) - v_av.valor) >= 0.005 then
      raise exception '%: o avulso não ficou quitado pelo valor cheio.', r.codigo;
    end if;
  end loop;

  -- 2. Flash de 02/12: cada linha da planilha presa só à baixa da sua PP.
  delete from public.historico_movimento_baixas
   where historico_movimento_id in ('e23e3a02-470a-484a-8fd0-c6d73cb395ec', 'b285958d-ad2e-4407-82a2-de59a7f3f084',
                                    'bd843f5b-4697-46db-aaa7-8dc170aa62a9', '078e2591-14ca-4fa2-8c42-c2533e33237b');
  if exists (select 1 from public.historico_movimento_baixas
              where historico_movimento_id in ('24a6b59d-2304-4478-964c-7fa97269b6b1', 'c62cbfcd-a599-42dc-ba62-b47264744b03'))
     or exists (select 1 from public.historico_movimento_baixas
                 where lancamento_id in ('d67dc381-6d71-4272-ad39-1b09a5f5b00b', '65cb3f79-1de4-4397-9294-819d9ac4bdb9',
                                         '94dda3a9-a30f-4b84-aaa2-b235081c23d3', '2ba48e49-516c-4860-9cb8-f3e64d1b0b3d',
                                         '39671dd3-fc0e-40e7-aada-33be335cea51', '981b4d2a-52a8-4087-af96-b512e72b8393')) then
    raise exception 'Flash 02/12: as baixas ou as linhas da planilha estão presas em outro lugar.';
  end if;
  perform public.ligar_baixa_ao_historico(array['d67dc381-6d71-4272-ad39-1b09a5f5b00b']::uuid[], array['e23e3a02-470a-484a-8fd0-c6d73cb395ec']::uuid[]);
  perform public.ligar_baixa_ao_historico(array['65cb3f79-1de4-4397-9294-819d9ac4bdb9']::uuid[], array['b285958d-ad2e-4407-82a2-de59a7f3f084']::uuid[]);
  perform public.ligar_baixa_ao_historico(array['94dda3a9-a30f-4b84-aaa2-b235081c23d3']::uuid[], array['bd843f5b-4697-46db-aaa7-8dc170aa62a9']::uuid[]);
  perform public.ligar_baixa_ao_historico(array['2ba48e49-516c-4860-9cb8-f3e64d1b0b3d']::uuid[], array['078e2591-14ca-4fa2-8c42-c2533e33237b']::uuid[]);
  perform public.ligar_baixa_ao_historico(array['39671dd3-fc0e-40e7-aada-33be335cea51']::uuid[], array['24a6b59d-2304-4478-964c-7fa97269b6b1']::uuid[]);
  perform public.ligar_baixa_ao_historico(array['981b4d2a-52a8-4087-af96-b512e72b8393']::uuid[], array['c62cbfcd-a599-42dc-ba62-b47264744b03']::uuid[]);
  v_out := v_out || jsonb_build_object('flash_02_12', 'religado 1:1');

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (c_tenant, 'correcao_pontual', 'acerto_pontual_14_12_13o_e_flash', 'financeiro.correcao_pontual', v_uid,
          v_out || jsonb_build_object('motivo', c_motivo, 'correcao_pontual', true));

  return v_out;
end;
$function$;

revoke all on function public.acerto_pontual_14_12_13o_e_flash() from public, anon;
grant execute on function public.acerto_pontual_14_12_13o_e_flash() to authenticated;
