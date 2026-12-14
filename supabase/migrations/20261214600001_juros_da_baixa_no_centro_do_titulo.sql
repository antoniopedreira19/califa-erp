-- =============================================================================
-- Os juros e a multa de uma baixa ficam no centro de custo do título (decisão 309)
-- =============================================================================
-- Tiago, 13 e 14/12/2026: "essas despesas com juros devem manter o mesmo tipo
-- e subtipo para que não percam a sua classificação, e acompanhem a baixa e a
-- conciliação do título de origem". A PP é operação: os juros dela são custo
-- operacional do job, não resultado financeiro. Vale para PP, avulsa e
-- recorrência (todas passam por `_lancar_juros_da_baixa`).
--
-- Revê o item 6 da decisão 196, que mandava os juros sempre para
-- 11 · Despesa com Juros · 999. A planilha do financeiro já lançava esses juros
-- junto do principal, no centro do título (os 7 de PP até 13/12 estão em
-- CO · Job), então o sistema passa a bater com ela.
--
-- O que muda:
-- 1. `_lancar_juros_da_baixa`: o lançamento dos juros copia o tipo e o subtipo
--    da baixa (que já vêm do título). 11 · 999 fica só como reserva, se a baixa
--    vier sem centro (em 14/12, nenhuma das 1.918 baixas está assim).
-- 2. `trocar_centro_dos_lancamentos` (Conciliação dia a dia): os juros
--    acompanham a baixa. Trocar o centro de uma baixa troca o dos juros dela; e
--    os juros escolhidos sozinhos levam a baixa junto (antes eram ignorados e a
--    tela dizia "ok" sem mudar nada). Baixa e juros saem do banco numa linha só.
-- 3. `_desfazer_pagamento_a_maior_da_linha`: ao desfazer os "juros
--    reclassificados como pagamento a maior", os juros voltam com o centro da
--    baixa, e não com o que tinham antes (que podia ser o 11 da regra antiga).
--
-- Fica igual: a multa e os juros do imposto (`baixar_imposto`, 11 · Despesa
-- com Juros); os juros nunca quitam o título; cancelar a baixa apaga os juros.
--
-- Os juros que já existem NÃO são reclassificados aqui (isso sobrescreve dado
-- e espera o OK do Tiago, numa migration à parte).
--
-- Mudança ADITIVA: três funções recriadas, mesma assinatura, mesmos GRANTs.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Os juros de uma baixa: no centro da baixa
-- -----------------------------------------------------------------------------
create or replace function public._lancar_juros_da_baixa(
  p_baixa_id  uuid,
  p_juros     numeric,
  p_uid       uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_baixa  lancamentos_financeiros%rowtype;
  v_tipo   uuid;
  v_sub    uuid;
  v_id     uuid;
begin
  select * into v_baixa from public.lancamentos_financeiros where id = p_baixa_id;
  if not found then raise exception 'Baixa não encontrada.'; end if;
  if v_baixa.origem not in ('pp_baixa', 'avulsa_baixa') then
    raise exception 'Juros e multa só na baixa de PP ou de avulsa (origem %).', v_baixa.origem;
  end if;

  -- O centro do título (decisão 309): o mesmo tipo e subtipo da baixa.
  v_tipo := v_baixa.plano_conta_tipo_id;
  v_sub  := v_baixa.plano_conta_subtipo_id;

  -- Reserva: baixa sem centro vai para 11 · 999, como antes.
  if v_tipo is null or v_sub is null then
    select t.id, s.id into v_tipo, v_sub
      from public.plano_contas_tipos t
      join public.plano_contas_subtipos s on s.tipo_id = t.id
     where t.tenant_id = v_baixa.tenant_id and t.codigo = '11' and s.codigo = '999';
    if v_sub is null then
      raise exception 'O centro de custo dos juros e da multa (11 · 999) não está no plano de contas.';
    end if;
  end if;

  insert into public.lancamentos_financeiros (
    tenant_id, empresa_id, regional_id, conta_bancaria_id, data_movimento, valor,
    natureza, descricao, plano_conta_tipo_id, plano_conta_subtipo_id,
    fornecedor_id, cliente_id, job_id,
    pedido_compra_id, pedido_compra_parcela_id, conta_avulsa_id,
    forma_pagamento, origem, juros_de_lancamento_id, criado_por
  ) values (
    v_baixa.tenant_id, v_baixa.empresa_id, v_baixa.regional_id, v_baixa.conta_bancaria_id,
    v_baixa.data_movimento, p_juros,
    'saida', substring('Juros e multa · ' || v_baixa.descricao, 1, 240), v_tipo, v_sub,
    v_baixa.fornecedor_id, v_baixa.cliente_id, v_baixa.job_id,
    v_baixa.pedido_compra_id, v_baixa.pedido_compra_parcela_id, v_baixa.conta_avulsa_id,
    v_baixa.forma_pagamento, 'juros_baixa', v_baixa.id, p_uid
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public._lancar_juros_da_baixa(uuid, numeric, uuid) is
  'Uso interno das baixas de PP e de avulsa: grava os juros e a multa (origem juros_baixa) ligados à baixa, no mesmo tipo e subtipo dela (decisão 309; antes, 11 · 999 pela decisão 196).';

revoke all on function public._lancar_juros_da_baixa(uuid, numeric, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Trocar o centro na conciliação: os juros acompanham a baixa
-- -----------------------------------------------------------------------------
create or replace function public.trocar_centro_dos_lancamentos(
  p_lancamento_ids  uuid[],
  p_tipo_id         uuid,
  p_subtipo_id      uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid;
  v_ids     uuid[];
  v_todos   uuid[];
  v_n       integer;
  v_tenant  uuid;
  v_de      jsonb;
begin
  if p_tipo_id is null or p_subtipo_id is null or coalesce(cardinality(p_lancamento_ids), 0) = 0 then
    raise exception 'Escolha o tipo e o subtipo do centro de custo.';
  end if;
  select array_agg(distinct x) into v_ids from unnest(p_lancamento_ids) x;
  perform 1 from public.lancamentos_financeiros where id = any (v_ids) for update;
  select count(*)::int, (min(l.tenant_id::text))::uuid into v_n, v_tenant
    from public.lancamentos_financeiros l where l.id = any (v_ids);
  if v_n <> cardinality(v_ids) then
    raise exception 'Algum lançamento não existe mais: recarregue a página.';
  end if;
  if exists (select 1 from public.lancamentos_financeiros l where l.id = any (v_ids) and l.tenant_id <> v_tenant) then
    raise exception 'Os lançamentos são de cadastros diferentes.';
  end if;
  v_uid := public._exige_financeiro_conciliacao(v_tenant);
  if not exists (select 1 from public.plano_contas_subtipos s join public.plano_contas_tipos t on t.id = s.tipo_id
                  where s.id = p_subtipo_id and t.id = p_tipo_id and t.tenant_id = v_tenant) then
    raise exception 'O subtipo não é deste tipo.';
  end if;

  -- Decisão 309: a baixa e os juros dela andam juntos.
  select array_agg(distinct x) into v_todos
    from (
      select unnest(v_ids) as x
      union
      select j.id from public.lancamentos_financeiros j
       where j.origem = 'juros_baixa' and j.juros_de_lancamento_id = any (v_ids)
      union
      select j.juros_de_lancamento_id from public.lancamentos_financeiros j
       where j.id = any (v_ids) and j.origem = 'juros_baixa'
    ) s;
  perform 1 from public.lancamentos_financeiros where id = any (v_todos) for update;

  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'tipo', l.plano_conta_tipo_id, 'subtipo', l.plano_conta_subtipo_id)), '[]'::jsonb)
    into v_de
    from public.lancamentos_financeiros l
   where l.id = any (v_todos);
  update public.lancamentos_financeiros l
     set plano_conta_tipo_id = p_tipo_id, plano_conta_subtipo_id = p_subtipo_id
   where l.id = any (v_todos);

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_tenant, 'lancamento_financeiro', (v_ids[1])::text, 'lancamento.centro_alterado', v_uid,
          jsonb_build_object('de', v_de, 'para', jsonb_build_object('tipo', p_tipo_id, 'subtipo', p_subtipo_id),
                             'origem', 'conciliacao_dia_a_dia'));
  return jsonb_build_object('lancamentos', jsonb_array_length(v_de));
end;
$$;

comment on function public.trocar_centro_dos_lancamentos(uuid[], uuid, uuid) is
  'Conciliação dia a dia: troca o tipo e o subtipo de baixas já feitas. Os juros da baixa (origem juros_baixa) acompanham a baixa, nos dois sentidos (decisão 309).';

revoke all on function public.trocar_centro_dos_lancamentos(uuid[], uuid, uuid) from public, anon;
grant execute on function public.trocar_centro_dos_lancamentos(uuid[], uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Desfazer os juros reclassificados: voltam com o centro da baixa
-- -----------------------------------------------------------------------------
-- Recriada a partir da definição atual, lida do próprio banco, trocando só as
-- duas atribuições do centro (como fez a migration 20261021600002 com as travas).
do $$
declare
  v_def   text;
  v_velho text := 'plano_conta_tipo_id = (v_j->>''plano_conta_tipo_id'')::uuid, plano_conta_subtipo_id = (v_j->>''plano_conta_subtipo_id'')::uuid,';
  v_novo  text := 'plano_conta_tipo_id = coalesce((select b.plano_conta_tipo_id from public.lancamentos_financeiros b where b.id = (v_j->>''juros_de_lancamento_id'')::uuid), (v_j->>''plano_conta_tipo_id'')::uuid),'
               || ' plano_conta_subtipo_id = coalesce((select b.plano_conta_subtipo_id from public.lancamentos_financeiros b where b.id = (v_j->>''juros_de_lancamento_id'')::uuid), (v_j->>''plano_conta_subtipo_id'')::uuid),';
begin
  v_def := pg_get_functiondef('public._desfazer_pagamento_a_maior_da_linha(uuid)'::regprocedure);
  if (length(v_def) - length(replace(v_def, v_velho, ''))) / length(v_velho) <> 1 then
    raise exception 'Definição inesperada de _desfazer_pagamento_a_maior_da_linha: o trecho do centro não aparece uma vez só.';
  end if;
  execute replace(v_def, v_velho, v_novo);
end;
$$;
