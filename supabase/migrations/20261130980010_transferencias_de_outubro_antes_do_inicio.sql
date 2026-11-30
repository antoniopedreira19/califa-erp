-- =============================================================================
-- 20261130980010 — As 10 transferências de outubro que faltavam
-- (acerto de outubro, decisão 211; 30/11/2026)
-- =============================================================================
-- No acerto de outubro, o Extrato dia a dia (banco × sistema) só não fecha
-- nos dias em que falta uma transferência entre contas do próprio grupo:
--   - California Santander ↔ ContaMax: 26/10 resgate 1.542.167,17;
--     27/10 aplicação 63.579,02; 28/10 resgate 268.834,77;
--     29/10 aplicação 23.060,29; 30/10 aplicação 33.116,28.
--   - BB California ↔ Rende Fácil: 26/10 resgate 100.000,00;
--     29/10 aplicação 476.244,83.
--   - Santander GoCrazy ↔ ContaMax: 27/10 aplicação 53.668,60;
--     30/10 resgate 21.762,13.
--   - XP GoCrazy → Santander GoCrazy: 30/10, 500.174,86 (resgate da XP).
--
-- As outras 70 transferências de outubro foram lançadas entre 28/10 e 02/11,
-- pela regra do banco e pela tela de Transferências, antes de o início das
-- contas passar para 03/11. Desde então `_efetivar_transferencia` recusa data
-- anterior ao saldo inicial, e estas 10 ficaram sem caminho pela tela.
--
-- Decidido pelo Tiago em 30/11/2026 ("Migration única"): criar as 10 uma vez,
-- do mesmo jeito que a regra do banco (`lancar_pela_regra`) e a conciliação
-- criam, só sem a trava da data. A regra não muda.
--
-- Para cada linha do banco (pelo id, com conta, data e valor conferidos):
--   1. transferência (`transferencias_contas`), sentido pelo sinal da linha;
--   2. as duas pernas em `lancamentos_financeiros` (saída e entrada), como
--      `_efetivar_transferencia`;
--   3. a perna da conta da linha ligada à linha do banco;
--   4. a linha marcada como conciliada (pela regra; a da XP, como as outras
--      da XP de outubro: "baixa" do lançamento da transferência);
--   5. auditoria igual à da tela, com a marca desta migration.
-- Autor: o usuário do Tiago (quem decidiu). Trava: se a linha não estiver
-- pendente ou não bater conta/data/valor/regra, nada é feito (a migration
-- inteira volta).
--
-- Efeito esperado no "Ajuste de abertura" (Extrato antes do início):
--   California Santander −1.691.246,35 e ContaMax California +1.691.246,35;
--   BB California +376.244,83 e Rende Fácil −376.244,83;
--   Santander GoCrazy −468.268,39 e ContaMax GoCrazy −31.906,47.
-- =============================================================================

do $$
declare
  c_uid       constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2';
  c_migration constant text := '20261130980010_transferencias_de_outubro_antes_do_inicio';
  v_tenant  uuid;
  v_linha   public.extrato_linhas%rowtype;
  v_regra   public.extrato_regras%rowtype;
  v_origem  public.contas_bancarias%rowtype;
  v_destino public.contas_bancarias%rowtype;
  v_outra   uuid;
  v_codigo  text;
  v_desc    text;
  v_tr      uuid;
  v_saida   uuid;
  v_entrada uuid;
  v_perna   uuid;
  v_feitas  integer := 0;
  r record;
begin
  select id into v_tenant from public.tenants where nome = 'Agência California';
  if v_tenant is null then
    raise exception 'tenant Agência California não encontrado';
  end if;

  for r in
    select * from (values
      -- linha do banco, conta, data, valor, regra (null = XP), conta de origem da XP
      ('5f015d5f-0683-4518-b203-cc8295487692'::uuid, '18f505b2-81ad-4076-83d7-6a020b6f79ae'::uuid, date '2026-10-26',  1542167.17::numeric, '70945929-9c3e-458c-80c8-7b5b1b0766ae'::uuid, null::uuid),
      ('08a212c4-8809-4356-a172-c0e23f8ddab5',       '18f505b2-81ad-4076-83d7-6a020b6f79ae',       date '2026-10-27',   -63579.02,          'e4e07429-3545-4c00-923d-064e86ebee0d',       null),
      ('8c6350d5-2c17-4c99-b5cf-a4ba587f90de',       '18f505b2-81ad-4076-83d7-6a020b6f79ae',       date '2026-10-28',   268834.77,          '70945929-9c3e-458c-80c8-7b5b1b0766ae',       null),
      ('603061d2-9bc6-4c44-a475-9ba54858e833',       '18f505b2-81ad-4076-83d7-6a020b6f79ae',       date '2026-10-29',   -23060.29,          'e4e07429-3545-4c00-923d-064e86ebee0d',       null),
      ('ddbc61e3-23a0-489c-8d9f-b123ec8739e7',       '18f505b2-81ad-4076-83d7-6a020b6f79ae',       date '2026-10-30',   -33116.28,          'e4e07429-3545-4c00-923d-064e86ebee0d',       null),
      ('f36f22f5-0e57-45f3-abef-1d16bed1b158',       '2106c129-3aa7-4994-90cd-22f81821b1af',       date '2026-10-26',   100000.00,          '9a7292f5-9aaf-4284-936b-2f47fc7274da',       null),
      ('a243b59b-ec91-4a1e-9ac9-09e088cb70d4',       '2106c129-3aa7-4994-90cd-22f81821b1af',       date '2026-10-29',  -476244.83,          '9a7292f5-9aaf-4284-936b-2f47fc7274da',       null),
      ('61dc9b7c-02d8-420a-929f-8be75ca5df3d',       '6ba5ea71-44bd-4f69-9e16-baa229fde531',       date '2026-10-27',   -53668.60,          '4b08edea-b463-46e5-873f-3f7b053c93bd',       null),
      ('2dd07508-14b5-4af6-bfb1-fd37c1d8250a',       '6ba5ea71-44bd-4f69-9e16-baa229fde531',       date '2026-10-30',    21762.13,          '6bee719c-c7fb-4571-99b5-8f73e77058e6',       null),
      ('7b78be10-f1ef-4ee4-af2b-5820c1790bbb',       '6ba5ea71-44bd-4f69-9e16-baa229fde531',       date '2026-10-30',   500174.86,          null,                                         'b38bc278-8aa4-4169-97d0-da484abcd342')
    ) as t(linha_id, conta_id, data, valor, regra_id, xp_origem_id)
  loop
    -- A linha do banco: a esperada e pendente.
    select * into v_linha from public.extrato_linhas where id = r.linha_id for update;
    if not found or v_linha.tenant_id <> v_tenant or v_linha.conta_bancaria_id <> r.conta_id
       or v_linha.data <> r.data or v_linha.valor <> r.valor then
      raise exception 'linha % não confere (conta, data ou valor)', r.linha_id;
    end if;
    if v_linha.ignorada_em is not null or v_linha.conciliada_como is not null
       or exists (select 1 from public.lancamentos_financeiros where extrato_linha_id = v_linha.id)
       or exists (select 1 from public.historico_movimentos where extrato_linha_id = v_linha.id) then
      raise exception 'linha % não está pendente', r.linha_id;
    end if;

    if r.regra_id is not null then
      select * into v_regra from public.extrato_regras where id = r.regra_id for update;
      if not found or not v_regra.ativa or v_regra.tenant_id <> v_tenant
         or v_regra.conta_bancaria_id <> v_linha.conta_bancaria_id or v_regra.conta_destino_id is null
         or left(public._normalizar_historico(v_linha.historico), length(v_regra.padrao)) <> v_regra.padrao then
        raise exception 'regra % não serve para a linha %', r.regra_id, r.linha_id;
      end if;
      v_outra := v_regra.conta_destino_id;
      v_desc := substring(btrim(v_linha.historico), 1, 240);
      if length(v_desc) < 3 then v_desc := 'Lançamento do extrato do banco'; end if;
    else
      v_outra := r.xp_origem_id;
      v_desc := 'Resgate da XP';
    end if;

    -- 1. A transferência: o sinal da linha diz o sentido.
    select * into v_origem  from public.contas_bancarias
     where id = case when v_linha.valor < 0 then v_linha.conta_bancaria_id else v_outra end;
    select * into v_destino from public.contas_bancarias
     where id = case when v_linha.valor < 0 then v_outra else v_linha.conta_bancaria_id end;
    if v_origem.id is null or v_destino.id is null or not v_origem.ativo or not v_destino.ativo
       or v_origem.tenant_id <> v_tenant or v_destino.tenant_id <> v_tenant then
      raise exception 'contas da transferência da linha % não conferem', r.linha_id;
    end if;

    v_codigo := public.gerar_codigo_transferencia(v_tenant);
    insert into public.transferencias_contas (
      tenant_id, codigo, conta_origem_id, conta_destino_id, valor, data_prevista, descricao, criado_por
    ) values (
      v_tenant, v_codigo, v_origem.id, v_destino.id, abs(v_linha.valor), v_linha.data, v_desc, c_uid
    ) returning id into v_tr;

    insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
    values (v_tenant, 'transferencia_contas', v_tr::text, 'transferencia.criada', c_uid,
            jsonb_build_object('codigo', v_codigo, 'valor', abs(v_linha.valor), 'data_prevista', v_linha.data,
                               'ja_transferida', true, 'pela_regra', r.regra_id, 'extrato_linha_id', v_linha.id,
                               'antes_do_inicio_da_conta', true, 'migration', c_migration));

    -- 2. As duas pernas (como _efetivar_transferencia, sem a trava da data).
    insert into public.lancamentos_financeiros (
      tenant_id, empresa_id, conta_bancaria_id, data_movimento, valor, natureza,
      descricao, plano_conta_tipo_id, plano_conta_subtipo_id, transferencia_id, origem, criado_por
    ) values (
      v_tenant, null, v_origem.id, v_linha.data, abs(v_linha.valor), 'saida',
      substring('Transferência ' || v_codigo || ' · ' || v_origem.nome || ' → ' || v_destino.nome || ' — ' || v_desc, 1, 300),
      null, null, v_tr, 'transferencia_saida', c_uid
    ) returning id into v_saida;

    insert into public.lancamentos_financeiros (
      tenant_id, empresa_id, conta_bancaria_id, data_movimento, valor, natureza,
      descricao, plano_conta_tipo_id, plano_conta_subtipo_id, transferencia_id, origem, criado_por
    ) values (
      v_tenant, null, v_destino.id, v_linha.data, abs(v_linha.valor), 'entrada',
      substring('Transferência ' || v_codigo || ' · ' || v_origem.nome || ' → ' || v_destino.nome || ' — ' || v_desc, 1, 300),
      null, null, v_tr, 'transferencia_entrada', c_uid
    ) returning id into v_entrada;

    update public.transferencias_contas
       set status = 'transferida', transferida_em = v_linha.data, transferida_por = c_uid
     where id = v_tr;

    insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
    values (v_tenant, 'transferencia_contas', v_tr::text, 'transferencia.efetivada', c_uid,
            jsonb_build_object('codigo', v_codigo, 'data', v_linha.data, 'valor', abs(v_linha.valor),
                               'conta_origem_id', v_origem.id, 'conta_destino_id', v_destino.id,
                               'lancamentos', jsonb_build_array(v_saida, v_entrada),
                               'antes_do_inicio_da_conta', true, 'migration', c_migration));

    -- 3. A perna da conta da linha fica ligada à linha do banco.
    v_perna := case when v_linha.valor < 0 then v_saida else v_entrada end;
    update public.lancamentos_financeiros set extrato_linha_id = v_linha.id where id = v_perna;

    -- 4 e 5. A linha conciliada, com a auditoria da tela.
    if r.regra_id is not null then
      update public.extrato_regras set usos = usos + 1 where id = v_regra.id;
      update public.extrato_linhas
         set conciliada_como = 'regra', conciliada_em = now(), conciliada_por = c_uid,
             desfazer = jsonb_build_object('regra_id', v_regra.id, 'transferencia_id', v_tr),
             grupo = null, resolvida_sozinha = null
       where id = v_linha.id;
      perform public._auditar_extrato(v_linha, 'extrato.lancado_pela_regra', c_uid,
        jsonb_build_object('regra_id', v_regra.id, 'padrao', v_regra.padrao, 'lancamento', v_perna, 'sozinha', false,
                           'transferencia_id', v_tr, 'regional_id', v_regra.regional_id, 'migration', c_migration));
    else
      update public.extrato_linhas
         set conciliada_como = 'baixa', conciliada_em = now(), conciliada_por = c_uid,
             desfazer = jsonb_build_object('datas', '[]'::jsonb),
             grupo = null, resolvida_sozinha = null
       where id = v_linha.id;
      perform public._auditar_extrato(v_linha, 'extrato.conciliado', c_uid,
        jsonb_build_object('como', 'baixa', 'sozinha', null, 'lancamentos', jsonb_build_array(v_perna),
                           'datas_trocadas', '[]'::jsonb, 'migration', c_migration));
    end if;

    v_feitas := v_feitas + 1;
  end loop;

  if v_feitas <> 10 then
    raise exception 'esperava 10 transferências, fez %', v_feitas;
  end if;
end;
$$;
