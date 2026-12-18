-- =============================================================================
-- Save parcial em duas linhas (decisão 325, item 14 — Tiago, 18/12/2026)
-- =============================================================================
-- No pop-up do save em lote, a aba "Gerar save" passa a dizer quanto de cada
-- linha vira crédito (coluna "Vira crédito"). Quando é só uma parte, a linha
-- se DIVIDE na planilha (opção "duas linhas", escolhida no protótipo):
--   • a original fica com o que sobra — o planejado cai na mesma proporção;
--   • logo abaixo nasce "<item> · em save", com o valor do crédito, em save.
-- Como as duas são linhas de verdade, toda conta que já existe (Totais,
-- espelhos do financeiro, saldo, mensal, exportação) segue certa sem regra
-- nova.
--
-- Quando a linha "· em save" sai do save pelo lote (pedido cancelado, recusa
-- arquivada, save aprovado retirado; no orçamento, Retirar), ela volta para
-- a original: a nova é apagada e a original retoma o valor de antes da
-- divisão. Se a original mudou no meio (errata), a nova soma ao total dela.
-- No job, a divisão e a junção entram na errata do lote como "alterada" e
-- "nova" / "removida".
--
-- O que muda:
--   1. `save_divisao` (jsonb) nas linhas do job e da versão — na linha nova:
--      { de: id da original, antes: {...}, depois: {...} }.
--   2. `save_partes_do_total` — unitário, QT e D/M de um total novo.
--   3. `save_dividir_linha_job` / `save_juntar_linha_job` (job).
--   4. `versao_dividir_linha` / `versao_juntar_linha` (versão).
--   5. `save_registrar_errata_lote`, `save_pedir_lote`, `save_retirar_lote` e
--      `versao_save_lote` aceitam o valor parcial e a junção.
-- Tudo aditivo: colunas novas nulas e funções com a mesma assinatura.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. A marca da linha que nasceu de uma divisão
-- ---------------------------------------------------------------------------

alter table public.jobs_itens_orcado add column if not exists save_divisao jsonb;
alter table public.versoes_orcamento_itens add column if not exists save_divisao jsonb;

comment on column public.jobs_itens_orcado.save_divisao is
  'Save parcial (decisão 325, item 14): na linha "· em save" nascida da divisão, { de: linha original, antes, depois } — os números da original antes e depois da divisão, para voltar a ela quando sair do save.';
comment on column public.versoes_orcamento_itens.save_divisao is
  'Save parcial (decisão 325, item 14): na linha "· em save" nascida da divisão, { de: linha original, antes, depois } — os números da original antes e depois da divisão, para voltar a ela quando sair do save.';

-- ---------------------------------------------------------------------------
-- 2. O valor de uma linha que muda de total sem mudar o jeito de contar
-- ---------------------------------------------------------------------------
-- O total é calculado (unitário × QT × D/M). A parte que fica mantém QT e
-- D/M quando o unitário novo fecha no centavo; senão vira 1 × 1 com o
-- unitário igual ao total, para o total sair exato.

create or replace function public.save_partes_do_total(
  p_total numeric,
  p_qtd   numeric,
  p_dm    numeric
)
 returns jsonb
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  select case
    when coalesce(p_total, 0) = 0
      then jsonb_build_object('u', 0, 'q', coalesce(p_qtd, 1), 'd', coalesce(p_dm, 1))
    when coalesce(p_qtd, 0) * coalesce(p_dm, 0) > 0
         and round(p_total / (p_qtd * p_dm), 2) * p_qtd * p_dm = p_total
      then jsonb_build_object('u', round(p_total / (p_qtd * p_dm), 2), 'q', p_qtd, 'd', p_dm)
    else jsonb_build_object('u', p_total, 'q', 1, 'd', 1)
  end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Dividir a linha do job (save parcial)
-- ---------------------------------------------------------------------------
-- A linha original fica com o que sobra — o planejado cai na mesma
-- proporção (Tiago, 18/12/2026) — e uma linha nova, "<item> · em save",
-- nasce logo abaixo com o valor do crédito, já em save. A nova guarda em
-- `save_divisao` de onde veio e os números da original antes e depois, para
-- voltar a ela quando sair do save. Só por dentro de `save_pedir_lote`.
-- Devolve { nova, item, original (retrato), retrato_nova }.

create or replace function public.save_dividir_linha_job(
  p_linha uuid,
  p_valor numeric
)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  o        public.jobs_itens_orcado%rowtype;
  v_valor  numeric(14,2);
  v_resto  numeric(14,2);
  v_plan   numeric(14,2);
  v_orc    jsonb;
  v_pla    jsonb;
  v_antes  jsonb;
  v_depois jsonb;
  v_nova   uuid;
  v_item   text;
  v_grupo  text;
begin
  select * into o from public.jobs_itens_orcado where id = p_linha for update;
  if not found then
    raise exception 'Linha não encontrada.';
  end if;
  v_valor := round(coalesce(p_valor, 0), 2);
  if v_valor <= 0 then
    raise exception 'Defina quanto de "%" vira crédito.', o.item;
  end if;
  if v_valor >= coalesce(o.total_orcado, 0) - 0.005 then
    raise exception 'O crédito de "%" não pode passar do orçado da linha.', o.item;
  end if;
  if o.em_save or o.cancelada_em is not null or o.linha_vermelha then
    raise exception '"%" não gera save em parte.', o.item;
  end if;
  if coalesce(o.save_consumido, 0) > 0
     or exists (select 1 from public.saves_consumos c where c.job_item_orcado_id = o.id) then
    raise exception '"%" é paga por saldo de save: desfaça o consumo antes de transformá-la em save.', o.item;
  end if;
  -- A mesma regra da linha inteira (decisão 099 §16): PP e BV ativos travam.
  if exists (
       select 1
         from public.jobs_itens_realizado r
         join public.pedidos_compra pc on pc.item_realizado_id = r.id
        where r.job_item_orcado_id = o.id
          and pc.status <> 'cancelada') then
    raise exception 'Esta linha tem Pedido de Produção: o save só pode ser gerado depois que a PP for cancelada.';
  end if;
  if exists (
       select 1 from public.itens_bv b
        where b.situacao <> 'cancelado'
          and (b.job_item_orcado_id = o.id
               or (b.job_item_orcado_id is null
                   and o.item_versao_id is not null
                   and b.item_versao_id = o.item_versao_id))) then
    raise exception 'Esta linha tem BV: o save só pode ser gerado depois que o BV for cancelado.';
  end if;

  v_resto := coalesce(o.total_orcado, 0) - v_valor;
  v_plan := round(coalesce(o.total_planejado, 0) * v_resto / o.total_orcado, 2);
  v_orc := public.save_partes_do_total(v_resto, o.quantidade_orcada, o.dias_meses_orcado);
  v_pla := public.save_partes_do_total(v_plan, o.quantidade_planejada, o.dias_meses_planejado);
  v_antes := jsonb_build_object(
    'valor_unitario_orcado', o.valor_unitario_orcado,
    'quantidade_orcada', o.quantidade_orcada,
    'dias_meses_orcado', o.dias_meses_orcado,
    'valor_unitario_planejado', o.valor_unitario_planejado,
    'quantidade_planejada', o.quantidade_planejada,
    'dias_meses_planejado', o.dias_meses_planejado
  );
  v_depois := jsonb_build_object(
    'valor_unitario_orcado', (v_orc->>'u')::numeric,
    'quantidade_orcada', (v_orc->>'q')::numeric,
    'dias_meses_orcado', (v_orc->>'d')::numeric,
    'valor_unitario_planejado', (v_pla->>'u')::numeric,
    'quantidade_planejada', (v_pla->>'q')::numeric,
    'dias_meses_planejado', (v_pla->>'d')::numeric
  );
  v_item := o.item || ' · em save';
  select g.nome into v_grupo from public.jobs_grupos g where g.id = o.job_grupo_id;

  update public.jobs_itens_orcado
     set ordem = ordem + 1
   where job_id = o.job_id and ordem > o.ordem;

  update public.jobs_itens_orcado
     set valor_unitario_orcado = (v_orc->>'u')::numeric,
         quantidade_orcada = (v_orc->>'q')::numeric,
         dias_meses_orcado = (v_orc->>'d')::numeric,
         valor_unitario_planejado = (v_pla->>'u')::numeric,
         quantidade_planejada = (v_pla->>'q')::numeric,
         dias_meses_planejado = (v_pla->>'d')::numeric
   where id = o.id;

  insert into public.jobs_itens_orcado (
    tenant_id, job_id, item_versao_id, errata_origem_id, linha_vermelha,
    job_grupo_id, grupo_id, ordem, item, tipo_custo, categoria_id,
    valor_unitario_orcado, quantidade_orcada, dias_meses_orcado,
    valor_unitario_planejado, quantidade_planejada, dias_meses_planejado,
    conta_midia, percentual_retido, criada_por, save_divisao
  ) values (
    o.tenant_id, o.job_id, null, null, false,
    o.job_grupo_id, o.grupo_id, o.ordem + 1, v_item, o.tipo_custo, o.categoria_id,
    v_valor, 1, 1,
    0, 0, 0,
    o.conta_midia, o.percentual_retido, (select auth.uid()),
    jsonb_build_object('de', o.id, 'antes', v_antes, 'depois', v_depois)
  )
  returning id into v_nova;

  -- Como toda linha nova do job (ver `registrar_errata_do_job`).
  insert into public.jobs_itens_realizado (
    tenant_id, job_id, item_id, job_item_orcado_id,
    valor_unitario_realizado, quantidade_realizada, dias_meses_realizado,
    created_by
  ) values (
    o.tenant_id, o.job_id, null, v_nova, 0, 0, 0, (select auth.uid())
  );

  -- O save passa pelos gatilhos de sempre (quem chama liga o fluxo do save).
  update public.jobs_itens_orcado set em_save = true where id = v_nova;

  return jsonb_build_object(
    'nova', v_nova,
    'item', v_item,
    'original', jsonb_build_object(
      'acao', 'alterada', 'item_nome', o.item, 'grupo_nome', v_grupo,
      'grupo_id', o.grupo_id, 'tipo_custo', o.tipo_custo,
      'de', v_antes, 'para', v_depois
    ),
    'retrato_nova', jsonb_build_object(
      'acao', 'nova', 'item_nome', v_item, 'grupo_nome', v_grupo,
      'grupo_id', o.grupo_id, 'tipo_custo', o.tipo_custo,
      'de', jsonb_build_object(
        'valor_unitario_orcado', 0, 'quantidade_orcada', 0, 'dias_meses_orcado', 0,
        'valor_unitario_planejado', 0, 'quantidade_planejada', 0, 'dias_meses_planejado', 0),
      'para', jsonb_build_object(
        'valor_unitario_orcado', v_valor, 'quantidade_orcada', 1, 'dias_meses_orcado', 1,
        'valor_unitario_planejado', 0, 'quantidade_planejada', 0, 'dias_meses_planejado', 0)
    )
  );
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Juntar de volta (a linha "· em save" saiu do save)
-- ---------------------------------------------------------------------------
-- Só quando nada prende as duas linhas: a nova sem save, sem pedido em
-- aberto, sem consumo e sem PP; a original sem save, consumo ou pedido. Se
-- a original não mudou desde a divisão, volta exatamente ao que era; se
-- mudou (errata no meio), soma o valor da nova ao total dela (QT e D/M 1) e
-- o planejado fica como está (a comparação é só do orçado). Nos outros
-- casos devolve nulo e as duas linhas ficam como estão. Devolve { original_id, original (retrato), nova (retrato) }.

create or replace function public.save_juntar_linha_job(p_nova uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  n       public.jobs_itens_orcado%rowtype;
  o       public.jobs_itens_orcado%rowtype;
  v_atual jsonb;
  v_para  jsonb;
  v_ret_n jsonb;
  v_grupo text;
begin
  select * into n from public.jobs_itens_orcado where id = p_nova for update;
  if not found or n.save_divisao is null or n.em_save or n.cancelada_em is not null then
    return null;
  end if;
  if coalesce(n.save_consumido, 0) > 0
     or exists (select 1 from public.saves_consumos c where c.job_item_orcado_id = n.id)
     or exists (select 1 from public.saves_aprovacoes a
                 where a.job_item_orcado_id = n.id and a.situacao in ('aguardando', 'recusado'))
     or exists (select 1 from public.jobs_itens_realizado r
                  join public.pedidos_compra pc on pc.item_realizado_id = r.id
                 where r.job_item_orcado_id = n.id and pc.status <> 'cancelada')
     or exists (select 1 from public.itens_bv b
                 where b.job_item_orcado_id = n.id and b.situacao <> 'cancelado') then
    return null;
  end if;

  select * into o from public.jobs_itens_orcado
   where id = (n.save_divisao->>'de')::uuid and job_id = n.job_id
   for update;
  if not found or o.em_save or o.cancelada_em is not null
     or coalesce(o.save_consumido, 0) > 0
     or exists (select 1 from public.saves_consumos c where c.job_item_orcado_id = o.id)
     or exists (select 1 from public.saves_aprovacoes a
                 where a.job_item_orcado_id = o.id and a.situacao in ('aguardando', 'recusado')) then
    return null;
  end if;

  v_atual := jsonb_build_object(
    'valor_unitario_orcado', o.valor_unitario_orcado,
    'quantidade_orcada', o.quantidade_orcada,
    'dias_meses_orcado', o.dias_meses_orcado,
    'valor_unitario_planejado', o.valor_unitario_planejado,
    'quantidade_planejada', o.quantidade_planejada,
    'dias_meses_planejado', o.dias_meses_planejado
  );
  -- Só o orçado decide: nas linhas em que o planejado espelha o orçado
  -- (gatilho `planejado_espelha_orcado`), o planejado gravado não é o da conta.
  if (v_atual - array['valor_unitario_planejado', 'quantidade_planejada', 'dias_meses_planejado'])
     = ((n.save_divisao->'depois') - array['valor_unitario_planejado', 'quantidade_planejada', 'dias_meses_planejado']) then
    v_para := n.save_divisao->'antes';
  else
    v_para := v_atual || jsonb_build_object(
      'valor_unitario_orcado', coalesce(o.total_orcado, 0) + coalesce(n.total_orcado, 0),
      'quantidade_orcada', 1,
      'dias_meses_orcado', 1
    );
  end if;
  select g.nome into v_grupo from public.jobs_grupos g where g.id = n.job_grupo_id;
  v_ret_n := jsonb_build_object(
    'acao', 'removida', 'item_nome', n.item, 'grupo_nome', v_grupo,
    'grupo_id', n.grupo_id, 'tipo_custo', n.tipo_custo,
    'de', jsonb_build_object(
      'valor_unitario_orcado', n.valor_unitario_orcado, 'quantidade_orcada', n.quantidade_orcada,
      'dias_meses_orcado', n.dias_meses_orcado,
      'valor_unitario_planejado', n.valor_unitario_planejado, 'quantidade_planejada', n.quantidade_planejada,
      'dias_meses_planejado', n.dias_meses_planejado),
    'para', jsonb_build_object(
      'valor_unitario_orcado', 0, 'quantidade_orcada', 0, 'dias_meses_orcado', 0,
      'valor_unitario_planejado', 0, 'quantidade_planejada', 0, 'dias_meses_planejado', 0)
  );

  -- O histórico (erratas e pedidos) guarda o nome e os números; a ligação
  -- com a linha apagada fica nula, como em toda linha removida.
  delete from public.jobs_itens_orcado where id = n.id;
  update public.jobs_itens_orcado
     set ordem = ordem - 1
   where job_id = n.job_id and ordem > n.ordem;

  update public.jobs_itens_orcado
     set valor_unitario_orcado = (v_para->>'valor_unitario_orcado')::numeric,
         quantidade_orcada = (v_para->>'quantidade_orcada')::numeric,
         dias_meses_orcado = (v_para->>'dias_meses_orcado')::numeric,
         valor_unitario_planejado = (v_para->>'valor_unitario_planejado')::numeric,
         quantidade_planejada = (v_para->>'quantidade_planejada')::numeric,
         dias_meses_planejado = (v_para->>'dias_meses_planejado')::numeric
   where id = o.id;

  select g.nome into v_grupo from public.jobs_grupos g where g.id = o.job_grupo_id;
  return jsonb_build_object(
    'original_id', o.id,
    'original', jsonb_build_object(
      'acao', 'alterada', 'item_nome', o.item, 'grupo_nome', v_grupo,
      'grupo_id', o.grupo_id, 'tipo_custo', o.tipo_custo,
      'de', v_atual, 'para', v_para
    ),
    'nova', v_ret_n
  );
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Dividir e juntar na versão do orçamento
-- ---------------------------------------------------------------------------
-- O mesmo, sem errata nem aprovação (o rascunho grava direto). SECURITY
-- INVOKER, como `versao_save_lote`: o RLS e os gatilhos da versão valem.

create or replace function public.versao_dividir_linha(
  p_linha uuid,
  p_valor numeric
)
 returns uuid
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  i        public.versoes_orcamento_itens%rowtype;
  v_valor  numeric(14,2);
  v_resto  numeric(14,2);
  v_plan   numeric(14,2);
  v_orc    jsonb;
  v_pla    jsonb;
  v_antes  jsonb;
  v_depois jsonb;
  v_nova   uuid;
begin
  select * into i from public.versoes_orcamento_itens where id = p_linha for update;
  if not found then
    raise exception 'Linha não encontrada.';
  end if;
  v_valor := round(coalesce(p_valor, 0), 2);
  if v_valor <= 0 then
    raise exception 'Defina quanto de "%" vira crédito.', i.item;
  end if;
  if v_valor >= coalesce(i.total_orcado, 0) - 0.005 then
    raise exception 'O crédito de "%" não pode passar do orçado da linha.', i.item;
  end if;
  if i.em_save then
    raise exception '"%" já é save.', i.item;
  end if;
  if exists (select 1 from public.saves_consumos c
              where c.item_versao_id = i.id and c.substituido_em is null) then
    raise exception '"%" é paga por saldo de save: desfaça o consumo antes de transformá-la em save.', i.item;
  end if;
  if exists (select 1 from public.itens_bv b
              where b.item_versao_id = i.id and b.situacao <> 'cancelado') then
    raise exception 'Esta linha tem BV: o save só pode ser gerado depois que o BV for cancelado.';
  end if;

  v_resto := coalesce(i.total_orcado, 0) - v_valor;
  v_plan := round(coalesce(i.total_planejado, 0) * v_resto / i.total_orcado, 2);
  v_orc := public.save_partes_do_total(v_resto, i.quantidade_orcada, i.dias_meses_orcado);
  v_pla := public.save_partes_do_total(v_plan, i.quantidade_planejada, i.dias_meses_planejado);
  v_antes := jsonb_build_object(
    'valor_unitario_orcado', i.valor_unitario_orcado,
    'quantidade_orcada', i.quantidade_orcada,
    'dias_meses_orcado', i.dias_meses_orcado,
    'valor_unitario_planejado', i.valor_unitario_planejado,
    'quantidade_planejada', i.quantidade_planejada,
    'dias_meses_planejado', i.dias_meses_planejado
  );
  v_depois := jsonb_build_object(
    'valor_unitario_orcado', (v_orc->>'u')::numeric,
    'quantidade_orcada', (v_orc->>'q')::numeric,
    'dias_meses_orcado', (v_orc->>'d')::numeric,
    'valor_unitario_planejado', (v_pla->>'u')::numeric,
    'quantidade_planejada', (v_pla->>'q')::numeric,
    'dias_meses_planejado', (v_pla->>'d')::numeric
  );

  update public.versoes_orcamento_itens
     set ordem = ordem + 1
   where versao_orcamento_id = i.versao_orcamento_id and ordem > i.ordem;

  update public.versoes_orcamento_itens
     set valor_unitario_orcado = (v_orc->>'u')::numeric,
         quantidade_orcada = (v_orc->>'q')::numeric,
         dias_meses_orcado = (v_orc->>'d')::numeric,
         valor_unitario_planejado = (v_pla->>'u')::numeric,
         quantidade_planejada = (v_pla->>'q')::numeric,
         dias_meses_planejado = (v_pla->>'d')::numeric
   where id = i.id;

  insert into public.versoes_orcamento_itens (
    tenant_id, versao_orcamento_id, ordem, planilha_origem, item, tipo_custo,
    valor_unitario_orcado, quantidade_orcada, dias_meses_orcado,
    grupo_id, categoria_id,
    valor_unitario_planejado, quantidade_planejada, dias_meses_planejado,
    em_save, conta_midia, percentual_retido, save_divisao
  ) values (
    i.tenant_id, i.versao_orcamento_id, i.ordem + 1, i.planilha_origem, i.item || ' · em save', i.tipo_custo,
    v_valor, 1, 1,
    i.grupo_id, i.categoria_id,
    0, 0, 0,
    true, i.conta_midia, i.percentual_retido,
    jsonb_build_object('de', i.id, 'antes', v_antes, 'depois', v_depois)
  )
  returning id into v_nova;
  return v_nova;
end;
$function$;

create or replace function public.versao_juntar_linha(p_nova uuid)
 returns boolean
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  n       public.versoes_orcamento_itens%rowtype;
  o       public.versoes_orcamento_itens%rowtype;
  v_atual jsonb;
  v_para  jsonb;
begin
  select * into n from public.versoes_orcamento_itens where id = p_nova for update;
  if not found or n.save_divisao is null or n.em_save
     or exists (select 1 from public.saves_consumos c where c.item_versao_id = n.id)
     or exists (select 1 from public.itens_bv b where b.item_versao_id = n.id and b.situacao <> 'cancelado') then
    return false;
  end if;
  select * into o from public.versoes_orcamento_itens
   where id = (n.save_divisao->>'de')::uuid and versao_orcamento_id = n.versao_orcamento_id
   for update;
  if not found or o.em_save
     or exists (select 1 from public.saves_consumos c where c.item_versao_id = o.id) then
    return false;
  end if;

  v_atual := jsonb_build_object(
    'valor_unitario_orcado', o.valor_unitario_orcado,
    'quantidade_orcada', o.quantidade_orcada,
    'dias_meses_orcado', o.dias_meses_orcado,
    'valor_unitario_planejado', o.valor_unitario_planejado,
    'quantidade_planejada', o.quantidade_planejada,
    'dias_meses_planejado', o.dias_meses_planejado
  );
  -- Só o orçado decide: nas linhas em que o planejado espelha o orçado
  -- (gatilho `planejado_espelha_orcado`), o planejado gravado não é o da conta.
  if (v_atual - array['valor_unitario_planejado', 'quantidade_planejada', 'dias_meses_planejado'])
     = ((n.save_divisao->'depois') - array['valor_unitario_planejado', 'quantidade_planejada', 'dias_meses_planejado']) then
    v_para := n.save_divisao->'antes';
  else
    v_para := v_atual || jsonb_build_object(
      'valor_unitario_orcado', coalesce(o.total_orcado, 0) + coalesce(n.total_orcado, 0),
      'quantidade_orcada', 1,
      'dias_meses_orcado', 1
    );
  end if;

  delete from public.versoes_orcamento_itens where id = n.id;
  update public.versoes_orcamento_itens
     set ordem = ordem - 1
   where versao_orcamento_id = n.versao_orcamento_id and ordem > n.ordem;
  update public.versoes_orcamento_itens
     set valor_unitario_orcado = (v_para->>'valor_unitario_orcado')::numeric,
         quantidade_orcada = (v_para->>'quantidade_orcada')::numeric,
         dias_meses_orcado = (v_para->>'dias_meses_orcado')::numeric,
         valor_unitario_planejado = (v_para->>'valor_unitario_planejado')::numeric,
         quantidade_planejada = (v_para->>'quantidade_planejada')::numeric,
         dias_meses_planejado = (v_para->>'dias_meses_planejado')::numeric
   where id = o.id;
  return true;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 6. As funções do lote, com o valor parcial e a junção
-- ---------------------------------------------------------------------------

create or replace function public.save_registrar_errata_lote(
  p_job_id uuid,
  p_itens  jsonb,
  p_errata jsonb
)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_tenant uuid;
  v_id     uuid;
  e        jsonb;
  o        public.jobs_itens_orcado%rowtype;
  v_grupo  text;
begin
  if p_errata is null
     or nullif(btrim(coalesce(p_errata->>'titulo', '')), '') is null
     or (p_errata->>'custo_orcado_antes') is null
     or (p_errata->>'custo_orcado_depois') is null
     or (p_errata->>'valor_job_antes') is null
     or (p_errata->>'valor_job_depois') is null then
    raise exception 'Errata de save incompleta.';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Errata de save sem linhas.';
  end if;

  select j.tenant_id into v_tenant from public.jobs j where j.id = p_job_id;
  if v_tenant is null then
    raise exception 'Job não encontrado.';
  end if;
  -- Chamada também direto pelo PostgREST: confere acesso e papel por conta
  -- própria, e não só por quem a chama.
  if not public.save_job_visivel(p_job_id) then
    raise exception 'Sem acesso a este job.';
  end if;
  if not public.save_pode_mexer_no_job(p_job_id) then
    raise exception 'Apenas o administrador ou um GP muda o save deste job.';
  end if;

  insert into public.jobs_erratas (
    tenant_id, job_id, titulo,
    custo_orcado_antes, custo_orcado_depois,
    valor_job_antes, valor_job_depois,
    faturamento_previsto_antes, faturamento_previsto_depois,
    created_by
  ) values (
    v_tenant, p_job_id, btrim(p_errata->>'titulo'),
    (p_errata->>'custo_orcado_antes')::numeric, (p_errata->>'custo_orcado_depois')::numeric,
    (p_errata->>'valor_job_antes')::numeric, (p_errata->>'valor_job_depois')::numeric,
    (p_errata->>'faturamento_previsto_antes')::numeric, (p_errata->>'faturamento_previsto_depois')::numeric,
    (select auth.uid())
  )
  returning id into v_id;

  for e in select * from jsonb_array_elements(p_itens) loop
    -- Save parcial (decisão 325, item 14): a divisão e a junção da linha
    -- mandam o antes e o depois prontos — a linha "· em save" da junção já
    -- foi apagada quando a errata é gravada.
    if e ? 'retrato' then
      insert into public.jobs_erratas_itens (
        tenant_id, errata_id, job_item_orcado_id, acao, linha_vermelha,
        item_nome, grupo_nome, grupo_id,
        tipo_custo_de, tipo_custo_para,
        valor_unitario_de, valor_unitario_para,
        quantidade_de, quantidade_para,
        dias_meses_de, dias_meses_para,
        total_de, total_para,
        valor_unitario_planejado_de, valor_unitario_planejado_para,
        quantidade_planejada_de, quantidade_planejada_para,
        dias_meses_planejado_de, dias_meses_planejado_para,
        total_planejado_de, total_planejado_para,
        efeito_valor_job, efeito_faturamento_previsto
      )
      select v_tenant, v_id,
             (select x.id from public.jobs_itens_orcado x
               where x.id = nullif(e->>'linha', '')::uuid and x.job_id = p_job_id),
             (r->>'acao')::public.errata_acao, false,
             r->>'item_nome', coalesce(r->>'grupo_nome', '—'), nullif(r->>'grupo_id', '')::uuid,
             (r->>'tipo_custo')::public.tipo_custo, (r->>'tipo_custo')::public.tipo_custo,
             (r->'de'->>'valor_unitario_orcado')::numeric, (r->'para'->>'valor_unitario_orcado')::numeric,
             (r->'de'->>'quantidade_orcada')::numeric, (r->'para'->>'quantidade_orcada')::numeric,
             (r->'de'->>'dias_meses_orcado')::numeric, (r->'para'->>'dias_meses_orcado')::numeric,
             (r->'de'->>'valor_unitario_orcado')::numeric * (r->'de'->>'quantidade_orcada')::numeric * (r->'de'->>'dias_meses_orcado')::numeric,
             (r->'para'->>'valor_unitario_orcado')::numeric * (r->'para'->>'quantidade_orcada')::numeric * (r->'para'->>'dias_meses_orcado')::numeric,
             (r->'de'->>'valor_unitario_planejado')::numeric, (r->'para'->>'valor_unitario_planejado')::numeric,
             (r->'de'->>'quantidade_planejada')::numeric, (r->'para'->>'quantidade_planejada')::numeric,
             (r->'de'->>'dias_meses_planejado')::numeric, (r->'para'->>'dias_meses_planejado')::numeric,
             (r->'de'->>'valor_unitario_planejado')::numeric * (r->'de'->>'quantidade_planejada')::numeric * (r->'de'->>'dias_meses_planejado')::numeric,
             (r->'para'->>'valor_unitario_planejado')::numeric * (r->'para'->>'quantidade_planejada')::numeric * (r->'para'->>'dias_meses_planejado')::numeric,
             coalesce((e->>'efeito_valor_job')::numeric, 0),
             coalesce((e->>'efeito_faturamento_previsto')::numeric, 0)
        from (select e->'retrato' as r) x;
      continue;
    end if;

    select * into o from public.jobs_itens_orcado
     where id = (e->>'linha')::uuid and job_id = p_job_id;
    if not found then
      raise exception 'Linha da errata de save não encontrada neste job.';
    end if;
    select g.nome into v_grupo from public.jobs_grupos g where g.id = o.job_grupo_id;

    insert into public.jobs_erratas_itens (
      tenant_id, errata_id, job_item_orcado_id, item_nome, grupo_nome, grupo_id,
      tipo_custo_de, tipo_custo_para,
      valor_unitario_de, valor_unitario_para,
      total_de, total_para,
      efeito_valor_job, efeito_faturamento_previsto
    ) values (
      o.tenant_id, v_id, o.id, o.item, coalesce(v_grupo, '—'), o.grupo_id,
      o.tipo_custo, o.tipo_custo,
      coalesce(o.valor_unitario_orcado, 0), coalesce(o.valor_unitario_orcado, 0),
      coalesce(o.total_orcado, 0), coalesce(o.total_orcado, 0),
      coalesce((e->>'efeito_valor_job')::numeric, 0),
      coalesce((e->>'efeito_faturamento_previsto')::numeric, 0)
    );
  end loop;

  update public.jobs
     set abertura_em_revisao = true,
         abertura_revisao_desde = case when abertura_em_revisao then abertura_revisao_desde else now() end,
         abertura_revisao_errata_id = v_id
   where id = p_job_id
     and data_abertura_financeiro is not null;

  return v_id;
end;
$function$;

create or replace function public.save_pedir_lote(
  p_job_id  uuid,
  p_pedidos jsonb,
  p_numeros jsonb,
  p_errata  jsonb
)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_status    public.job_status;
  v_lote      uuid := gen_random_uuid();
  v_errata    uuid;
  p           jsonb;
  e           jsonb;
  o           public.jobs_itens_orcado%rowtype;
  v_tipo      public.save_aprovacao_tipo;
  v_grupo     text;
  v_origens   jsonb;
  v_antes     jsonb;
  v_valor     numeric(14,2);
  v_substitui uuid;
  v_linhas    uuid[] := '{}';
  v_itens     jsonb := '[]'::jsonb;
  v_registro  jsonb := '[]'::jsonb;
  v_parcial   numeric;
  v_div       jsonb;
  v_novas     uuid[] := '{}';
begin
  if p_pedidos is null or jsonb_typeof(p_pedidos) <> 'array' or jsonb_array_length(p_pedidos) = 0 then
    raise exception 'Marque ao menos uma linha para o envio de save.';
  end if;
  if not public.save_job_visivel(p_job_id) then
    raise exception 'Sem acesso a este job.';
  end if;
  if not public.save_pode_mexer_no_job(p_job_id) then
    raise exception 'Apenas o administrador ou um GP muda o save deste job.';
  end if;
  select j.status into v_status from public.jobs j where j.id = p_job_id for no key update;
  if v_status is null then
    raise exception 'Job não encontrado.';
  end if;
  if v_status not in ('aberto', 'em_producao') then
    raise exception 'Só um job aberto recebe pedido de save.';
  end if;

  perform set_config('app.save_fluxo', 'on', true);

  for p in select * from jsonb_array_elements(p_pedidos) loop
    select * into o from public.jobs_itens_orcado
     where id = (p->>'linha')::uuid
       and job_id = p_job_id
     for update;
    if not found then
      raise exception 'Uma das linhas marcadas não é deste job.';
    end if;
    if o.id = any(v_linhas) then
      raise exception 'A linha "%" aparece duas vezes no envio.', o.item;
    end if;
    v_linhas := v_linhas || o.id;
    v_tipo := (p->>'tipo')::public.save_aprovacao_tipo;

    if exists (select 1 from public.saves_aprovacoes a
                where a.job_item_orcado_id = o.id and a.situacao = 'aguardando') then
      raise exception '"%" já tem pedido de save aguardando aprovação: cancele o pedido antes de mudar.', o.item;
    end if;
    if exists (select 1 from public.saves_aprovacoes a
                where a.job_item_orcado_id = o.id and a.situacao = 'recusado') then
      raise exception 'O save de "%" foi recusado: retire a recusa antes de fazer um pedido novo.', o.item;
    end if;

    select g.nome into v_grupo from public.jobs_grupos g where g.id = o.job_grupo_id;
    v_substitui := null;

    v_div := null;
    if v_tipo = 'gera' then
      if o.em_save then
        raise exception '"%" já é save.', o.item;
      end if;
      v_parcial := nullif(p->>'valor', '')::numeric;
      if v_parcial is not null and v_parcial < coalesce(o.total_orcado, 0) - 0.005 then
        -- Save parcial (decisão 325, item 14): a linha se divide em duas e
        -- a nova, "· em save", é a que vira save.
        v_div := public.save_dividir_linha_job(o.id, v_parcial);
        v_valor := round(v_parcial, 2);
        v_novas := v_novas || (v_div->>'nova')::uuid;
      else
        -- O gatilho da linha confere PP, BV e consumo (decisão 099 §16).
        update public.jobs_itens_orcado set em_save = true where id = o.id;
        v_valor := coalesce(o.total_orcado, 0);
      end if;
      v_origens := '[]'::jsonb;
      v_antes := '[]'::jsonb;
    else
      if o.em_save then
        raise exception '"%" gera save e por isso não consome saldo.', o.item;
      end if;
      if p->'origens' is null or jsonb_typeof(p->'origens') <> 'array' then
        raise exception 'Informe de qual saldo sai o consumo de "%".', o.item;
      end if;
      v_origens := public.save_normalizar_origens(p->'origens');
      if jsonb_array_length(v_origens) = 0 then
        raise exception 'Informe o valor consumido de ao menos um saldo em "%".', o.item;
      end if;
      v_antes := public.save_origens_da_linha(o.id);
      if v_antes = v_origens then
        raise exception 'O consumo de "%" não mudou.', o.item;
      end if;
      select a.id into v_substitui
        from public.saves_aprovacoes a
       where a.job_item_orcado_id = o.id and a.tipo = 'consome' and a.situacao = 'aprovado';

      -- O gatilho `save_consumo_valida` confere teto da linha, saldo de
      -- cada origem e cliente — linha a linha, na ordem do lote.
      delete from public.saves_consumos where job_item_orcado_id = o.id;
      for e in select * from jsonb_array_elements(v_origens) loop
        insert into public.saves_consumos (tenant_id, job_origem_id, save_avulso_id, job_item_orcado_id, valor, created_by)
        values (o.tenant_id, nullif(e->>'job_origem_id', '')::uuid, nullif(e->>'save_avulso_id', '')::uuid,
                o.id, (e->>'valor')::numeric, (select auth.uid()));
      end loop;
      select coalesce(sum((x->>'valor')::numeric), 0) into v_valor from jsonb_array_elements(v_origens) x;
    end if;

    if v_div is not null then
      -- A errata conta as duas mudanças: a linha que diminui e a nova.
      v_itens := v_itens
        || jsonb_build_object('linha', o.id, 'retrato', v_div->'original')
        || jsonb_build_object(
             'linha', v_div->>'nova', 'retrato', v_div->'retrato_nova',
             'efeito_valor_job', coalesce((p->>'efeito_valor_job')::numeric, 0),
             'efeito_faturamento_previsto', coalesce((p->>'efeito_faturamento_previsto')::numeric, 0)
           );
      v_registro := v_registro || jsonb_build_object(
        'linha', v_div->>'nova', 'item', v_div->>'item', 'grupo', v_grupo, 'tipo', v_tipo,
        'valor', v_valor, 'origens', v_origens, 'antes', v_antes, 'substitui', v_substitui
      );
    else
      v_itens := v_itens || jsonb_build_object(
        'linha', o.id,
        'efeito_valor_job', coalesce((p->>'efeito_valor_job')::numeric, 0),
        'efeito_faturamento_previsto', coalesce((p->>'efeito_faturamento_previsto')::numeric, 0)
      );
      v_registro := v_registro || jsonb_build_object(
        'linha', o.id, 'item', o.item, 'grupo', v_grupo, 'tipo', v_tipo,
        'valor', v_valor, 'origens', v_origens, 'antes', v_antes, 'substitui', v_substitui
      );
    end if;
  end loop;

  v_errata := public.save_registrar_errata_lote(p_job_id, v_itens, p_errata);
  -- A linha "· em save" nasce desta errata, como toda linha nova de errata.
  if cardinality(v_novas) > 0 then
    update public.jobs_itens_orcado set errata_origem_id = v_errata where id = any(v_novas);
  end if;

  insert into public.saves_aprovacoes (
    tenant_id, job_id, job_item_orcado_id, item_descricao, grupo_nome,
    tipo, situacao, momento, valor, origens, origens_antes,
    valor_job_antes, valor_job_depois, faturamento_previsto_antes, faturamento_previsto_depois,
    substitui_id, errata_id, enviado_por, lote_id
  )
  select j.tenant_id, p_job_id, (r->>'linha')::uuid, r->>'item', r->>'grupo',
         (r->>'tipo')::public.save_aprovacao_tipo, 'aguardando', 'job_aberto',
         (r->>'valor')::numeric, r->'origens', r->'antes',
         (p_numeros->>'valor_job_antes')::numeric, (p_numeros->>'valor_job_depois')::numeric,
         (p_numeros->>'faturamento_previsto_antes')::numeric, (p_numeros->>'faturamento_previsto_depois')::numeric,
         nullif(r->>'substitui', '')::uuid, v_errata, (select auth.uid()), v_lote
    from jsonb_array_elements(v_registro) r
    join public.jobs j on j.id = p_job_id;

  perform set_config('app.save_fluxo', '', true);
  return v_lote;
end;
$function$;

create or replace function public.save_retirar_lote(
  p_job_id  uuid,
  p_itens   jsonb,
  p_totais  jsonb,
  p_errata  jsonb,
  p_revisao text
)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_status  public.job_status;
  p         jsonb;
  o         public.jobs_itens_orcado%rowtype;
  a         public.saves_aprovacoes%rowtype;
  v_linhas  uuid[] := '{}';
  v_errata  jsonb := '[]'::jsonb;
  v_e_errata boolean;
  v_n       integer := 0;
  v_junta   jsonb;
begin
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Marque ao menos uma linha.';
  end if;
  if not public.save_job_visivel(p_job_id) then
    raise exception 'Sem acesso a este job.';
  end if;
  if not public.save_pode_mexer_no_job(p_job_id) then
    raise exception 'Apenas o administrador ou um GP muda o save deste job.';
  end if;
  select j.status into v_status from public.jobs j where j.id = p_job_id for no key update;
  if v_status is null then
    raise exception 'Job não encontrado.';
  end if;
  if v_status not in ('aberto', 'em_producao') then
    raise exception 'Job encerrado não muda o save: os números dele estão congelados.';
  end if;

  perform set_config('app.save_fluxo', 'on', true);

  for p in select * from jsonb_array_elements(p_itens) loop
    select * into o from public.jobs_itens_orcado
     where id = (p->>'linha')::uuid and job_id = p_job_id
     for update;
    if not found then
      raise exception 'Uma das linhas marcadas não é deste job.';
    end if;
    if o.id = any(v_linhas) then
      raise exception 'A linha "%" aparece duas vezes.', o.item;
    end if;
    v_linhas := v_linhas || o.id;
    v_e_errata := false;

    select * into a from public.saves_aprovacoes
     where job_item_orcado_id = o.id and situacao = 'aguardando'
     for update;
    if found then
      update public.saves_aprovacoes set situacao = 'retirado' where id = a.id;
      perform public.save_reverter_pedido(a.id);
      v_e_errata := a.momento <> 'job_aberto';
    else
      select * into a from public.saves_aprovacoes
       where job_item_orcado_id = o.id and situacao = 'recusado'
       for update;
      if found then
        update public.saves_aprovacoes set situacao = 'retirado' where id = a.id;
      else
        select * into a from public.saves_aprovacoes
         where job_item_orcado_id = o.id and situacao = 'aprovado'
         for update;
        if found then
          if a.tipo = 'gera' then
            -- O gatilho da linha confere o uso do saldo e passa o pedido a
            -- 'retirado' (o mesmo de `save_retirar`).
            update public.jobs_itens_orcado set em_save = false where id = o.id and em_save;
            if exists (select 1 from public.saves_aprovacoes where id = a.id and situacao = 'aprovado') then
              update public.saves_aprovacoes set situacao = 'retirado' where id = a.id;
            end if;
          else
            delete from public.saves_consumos where job_item_orcado_id = o.id;
            update public.saves_aprovacoes set situacao = 'retirado' where id = a.id;
          end if;
          v_e_errata := true;
        elsif o.em_save then
          update public.jobs_itens_orcado set em_save = false where id = o.id;
          v_e_errata := true;
        elsif exists (select 1 from public.saves_consumos where job_item_orcado_id = o.id) then
          delete from public.saves_consumos where job_item_orcado_id = o.id;
          v_e_errata := true;
        else
          raise exception '"%" não tem save para retirar.', o.item;
        end if;
      end if;
    end if;

    -- Save parcial (decisão 325, item 14): a linha "· em save" que saiu do
    -- save volta para a original, que retoma o valor de antes da divisão.
    v_junta := null;
    if o.save_divisao is not null then
      v_junta := public.save_juntar_linha_job(o.id);
    end if;

    if v_e_errata then
      if v_junta is not null then
        v_errata := v_errata
          || jsonb_build_object('linha', v_junta->>'original_id', 'retrato', v_junta->'original')
          || jsonb_build_object(
               'linha', null, 'retrato', v_junta->'nova',
               'efeito_valor_job', coalesce((p->>'efeito_valor_job')::numeric, 0),
               'efeito_faturamento_previsto', coalesce((p->>'efeito_faturamento_previsto')::numeric, 0)
             );
      else
        v_errata := v_errata || jsonb_build_object(
          'linha', o.id,
          'efeito_valor_job', coalesce((p->>'efeito_valor_job')::numeric, 0),
          'efeito_faturamento_previsto', coalesce((p->>'efeito_faturamento_previsto')::numeric, 0)
        );
      end if;
    end if;
    v_n := v_n + 1;
  end loop;

  if jsonb_array_length(v_errata) > 0 then
    if p_totais is null or p_errata is null then
      raise exception 'A planilha mudou enquanto a retirada era preparada: recarregue a página e tente de novo.';
    end if;
    perform public.save_registrar_errata_lote(p_job_id, v_errata, p_errata);
    perform public.save_gravar_totais(p_job_id, p_totais);
  else
    if p_totais is not null or p_errata is not null then
      raise exception 'A planilha mudou enquanto a retirada era preparada: recarregue a página e tente de novo.';
    end if;
    perform public.save_revisao(p_job_id, p_revisao);
  end if;

  perform set_config('app.save_fluxo', '', true);
  return v_n;
end;
$function$;

create or replace function public.versao_save_lote(
  p_versao_id uuid,
  p_acao      text,
  p_itens     jsonb
)
 returns integer
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_status      text;
  v_orcamento   uuid;
  v_por_padrao  boolean;
  v_consumo_job uuid;
  v_tenant      uuid;
  p             jsonb;
  e             jsonb;
  i             public.versoes_orcamento_itens%rowtype;
  v_origens     jsonb;
  v_linhas      uuid[] := '{}';
  v_n           integer := 0;
  v_parcial     numeric;
begin
  if p_acao not in ('gera', 'consome', 'retira') then
    raise exception 'Ação de save inválida.';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Marque ao menos uma linha.';
  end if;

  select v.status::text, v.orcamento_id, v.save_por_padrao, v.save_consumo_job_id, v.tenant_id
    into v_status, v_orcamento, v_por_padrao, v_consumo_job, v_tenant
    from public.versoes_orcamento v
   where v.id = p_versao_id
   for update;
  if not found then
    raise exception 'Versão não encontrada.';
  end if;
  if v_status = 'aprovada' then
    raise exception 'Versão aprovada não permite alterar o save aqui. Use a Errata na Planilha Interna do job.';
  end if;
  if coalesce((select s.investimento_interno
                 from public.orcamentos o
                 join public.categorias_dominio s on s.id = o.servico_id
                where o.id = v_orcamento), false) then
    raise exception 'O serviço Interno não usa save.';
  end if;
  -- Com o orçamento inteiro dedicado (decisão 154), o save não se mexe
  -- linha a linha — nem em lote.
  if v_por_padrao then
    raise exception 'Este orçamento inteiro gera save: o save não se mexe por linha. Para mudar linhas, retire antes todos os saves, no menu Save.';
  end if;
  if v_consumo_job is not null then
    raise exception 'Este orçamento inteiro consome o saldo de um job: o save não se mexe por linha. Para mudar linhas, retire antes todos os saves, no menu Save.';
  end if;

  for p in select * from jsonb_array_elements(p_itens) loop
    select * into i from public.versoes_orcamento_itens
     where id = (p->>'linha')::uuid
       and versao_orcamento_id = p_versao_id
     for update;
    if not found then
      raise exception 'Uma das linhas marcadas não é desta versão.';
    end if;
    if i.id = any(v_linhas) then
      raise exception 'A linha "%" aparece duas vezes.', i.item;
    end if;
    v_linhas := v_linhas || i.id;

    if p_acao = 'gera' then
      if exists (select 1 from public.saves_consumos c
                  where c.item_versao_id = i.id and c.substituido_em is null) then
        raise exception '"%" é paga por saldo de save: desfaça o consumo antes de transformá-la em save.', i.item;
      end if;
      if not i.em_save then
        v_parcial := nullif(p->>'valor', '')::numeric;
        if v_parcial is not null and v_parcial < coalesce(i.total_orcado, 0) - 0.005 then
          -- Save parcial (decisão 325, item 14): divide a linha.
          perform public.versao_dividir_linha(i.id, v_parcial);
        else
          update public.versoes_orcamento_itens set em_save = true where id = i.id;
        end if;
        v_n := v_n + 1;
      end if;
    elsif p_acao = 'consome' then
      if i.em_save then
        raise exception '"%" gera save e por isso não consome saldo.', i.item;
      end if;
      if p->'origens' is null or jsonb_typeof(p->'origens') <> 'array' then
        raise exception 'Informe de qual saldo sai o consumo de "%".', i.item;
      end if;
      v_origens := public.save_normalizar_origens(p->'origens');
      if jsonb_array_length(v_origens) = 0 then
        raise exception 'Informe o valor consumido de ao menos um saldo em "%".', i.item;
      end if;
      delete from public.saves_consumos where item_versao_id = i.id;
      for e in select * from jsonb_array_elements(v_origens) loop
        insert into public.saves_consumos (tenant_id, job_origem_id, save_avulso_id, item_versao_id, valor, created_by)
        values (i.tenant_id, nullif(e->>'job_origem_id', '')::uuid, nullif(e->>'save_avulso_id', '')::uuid,
                i.id, (e->>'valor')::numeric, (select auth.uid()));
      end loop;
      v_n := v_n + 1;
    else
      if i.em_save then
        update public.versoes_orcamento_itens set em_save = false where id = i.id;
        v_n := v_n + 1;
      end if;
      if exists (select 1 from public.saves_consumos c where c.item_versao_id = i.id) then
        delete from public.saves_consumos where item_versao_id = i.id;
        v_n := v_n + 1;
      end if;
      -- A linha "· em save" que saiu do save volta para a original.
      if i.save_divisao is not null then
        perform public.versao_juntar_linha(i.id);
      end if;
    end if;
  end loop;

  return v_n;
end;
$function$;
-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
-- Dividir e juntar no job só por dentro das funções do lote (SECURITY
-- DEFINER, que rodam como dono). Na versão, as funções são SECURITY INVOKER
-- e quem está logado as executa — o RLS e os gatilhos da versão valem.

revoke all on function public.save_partes_do_total(numeric, numeric, numeric) from public, anon;
grant execute on function public.save_partes_do_total(numeric, numeric, numeric) to authenticated, service_role;

revoke all on function public.save_dividir_linha_job(uuid, numeric) from public, anon, authenticated;
revoke all on function public.save_juntar_linha_job(uuid) from public, anon, authenticated;
grant execute on function public.save_dividir_linha_job(uuid, numeric) to service_role;
grant execute on function public.save_juntar_linha_job(uuid) to service_role;

revoke all on function public.versao_dividir_linha(uuid, numeric) from public, anon;
revoke all on function public.versao_juntar_linha(uuid) from public, anon;
grant execute on function public.versao_dividir_linha(uuid, numeric) to authenticated, service_role;
grant execute on function public.versao_juntar_linha(uuid) to authenticated, service_role;
