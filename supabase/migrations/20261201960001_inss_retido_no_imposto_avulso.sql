-- =============================================================================
-- 20261201960001 — INSS retido de fornecedores no imposto avulso (revê a 141)
-- =============================================================================
-- O imposto avulso (Fiscal › Impostos a Pagar e Conciliação › Novo lançamento ›
-- Imposto avulso) é a guia que não passou pela apuração: a retenção de uma NF
-- que a PP não registrou, ou que foi paga por fora do sistema na implantação.
-- Ele já aceitava ISS retido, PIS/COFINS/CSLL retidos (CSRF) e IRRF retido, que
-- a baixa grava em 02 · Custo Operacional (repasse da retenção do fornecedor).
-- Faltava o INSS retido (cessão de mão de obra): lançado como "Outro", caía em
-- 03 · Custo Tributário, como se fosse imposto da própria empresa.
--
-- Pedido do Tiago em 01/12/2026 ("Sim, inclua"). Mudança aditiva:
--   1. a trava de `impostos_a_pagar.tributo` passa a aceitar 'INSS_RET';
--   2. `baixar_imposto` grava o INSS retido em 02 · 999, como os outros retidos.
-- O resto da função é o que está no banco hoje (com o ramo do IOF).
-- =============================================================================

alter table public.impostos_a_pagar drop constraint if exists impostos_a_pagar_tributo_check;
alter table public.impostos_a_pagar add constraint impostos_a_pagar_tributo_check
  check (tributo = any (array['ISS', 'PIS', 'COFINS', 'IRPJ', 'CSLL', 'ISS_RET', 'CSRF', 'IRRF', 'OUTRO', 'IOF', 'INSS_RET']));

create or replace function public.baixar_imposto(p_imposto_id uuid, p_pago_em date, p_conta_bancaria_id uuid, p_multa_juros numeric, p_guia_path text, p_comprovante_path text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid          uuid;
  v_imp          impostos_a_pagar%rowtype;
  v_conta        contas_bancarias%rowtype;
  v_tipo         uuid;
  v_subtipo      uuid;
  v_tipo_juros   uuid;
  v_sub_juros    uuid;
  v_cod_tipo     text;
  v_cod_subtipo  text;
  v_descricao    text;
  v_r            record;
  v_primeiro     uuid;
  v_id           uuid;
  v_multa        numeric := round(coalesce(p_multa_juros, 0), 2);
  v_guia         text;
  v_maior        record;
begin
  if p_pago_em is null then raise exception 'Informe a data do pagamento.'; end if;

  select * into v_imp from public.impostos_a_pagar where id = p_imposto_id for update;
  if not found then raise exception 'Imposto não encontrado.'; end if;
  v_uid := public._exige_financeiro_para_baixar(v_imp.tenant_id);

  if v_imp.status <> 'a_pagar' then
    raise exception 'Este imposto já está pago.';
  end if;
  if v_multa < 0 then raise exception 'Multa e juros não podem ser negativos.'; end if;
  v_guia := coalesce(nullif(btrim(coalesce(p_guia_path, '')), ''), v_imp.guia_path);
  if v_guia is null then raise exception 'Anexe a guia (DARF ou guia municipal).'; end if;
  if nullif(btrim(coalesce(p_comprovante_path, '')), '') is null then
    raise exception 'Anexe o comprovante de pagamento.';
  end if;

  v_conta := public._conta_da_baixa(p_conta_bancaria_id, v_imp.tenant_id, p_pago_em, 'pagamento');

  if v_imp.tributo = 'IOF' then
    select case when ec.iof_do_mutuo_abaixo_do_lucro then '12' else '03' end,
           case when ec.iof_do_mutuo_abaixo_do_lucro then '998' else '007' end
      into v_cod_tipo, v_cod_subtipo
      from public.empresas_contabeis ec
     where ec.id = v_imp.empresa_contabil_id;
  elsif v_imp.tributo in ('ISS_RET', 'CSRF', 'IRRF', 'INSS_RET') then
    v_cod_tipo := '02'; v_cod_subtipo := '999';
  else
    v_cod_tipo := '03';
    v_cod_subtipo := case v_imp.tributo
                       when 'ISS' then '001' when 'PIS' then '002' when 'COFINS' then '003'
                       when 'IRPJ' then '004' when 'CSLL' then '005' else '006' end;
  end if;
  select t.id, s.id into v_tipo, v_subtipo
    from public.plano_contas_tipos t
    join public.plano_contas_subtipos s on s.tipo_id = t.id
   where t.tenant_id = v_imp.tenant_id and t.codigo = v_cod_tipo and s.codigo = v_cod_subtipo;
  if v_subtipo is null then
    raise exception 'O centro de custo do imposto (% · %) não está no plano de contas.', v_cod_tipo, v_cod_subtipo;
  end if;

  v_descricao := coalesce('DARF ' || v_imp.codigo_receita, 'Guia municipal')
                 || ' · ' || v_imp.titulo || ' · ' || v_imp.rotulo_competencia
                 || coalesce(' · cota ' || v_imp.cota_numero || '/' || v_imp.cota_total, '');

  for v_r in
    select * from public.impostos_a_pagar_rateio
     where imposto_a_pagar_id = v_imp.id order by ordem
  loop
    insert into public.lancamentos_financeiros (
      tenant_id, empresa_id, regional_id, conta_bancaria_id, data_movimento, valor,
      natureza, descricao, plano_conta_tipo_id, plano_conta_subtipo_id,
      origem, imposto_a_pagar_id, criado_por
    ) values (
      v_imp.tenant_id, v_r.empresa_id, v_r.regional_id, p_conta_bancaria_id, p_pago_em, v_r.valor,
      'saida', substring(v_descricao, 1, 240), v_tipo, v_subtipo,
      'imposto_baixa', v_imp.id, v_uid
    )
    returning id into v_id;
    v_primeiro := coalesce(v_primeiro, v_id);
  end loop;
  if v_primeiro is null then
    raise exception 'Este imposto não tem rateio: corrija-o antes de dar baixa.';
  end if;

  if v_multa > 0 then
    select t.id, s.id into v_tipo_juros, v_sub_juros
      from public.plano_contas_tipos t
      join public.plano_contas_subtipos s on s.tipo_id = t.id
     where t.tenant_id = v_imp.tenant_id and t.codigo = '11' and s.codigo = '999';
    if v_sub_juros is null then
      raise exception 'O centro de custo da multa e dos juros (11 · 999) não está no plano de contas.';
    end if;
    -- A multa e os juros são deste pagamento: entram na maior parte do rateio.
    select empresa_id, regional_id into v_maior
      from public.impostos_a_pagar_rateio
     where imposto_a_pagar_id = v_imp.id
     order by valor desc, ordem
     limit 1;
    insert into public.lancamentos_financeiros (
      tenant_id, empresa_id, regional_id, conta_bancaria_id, data_movimento, valor,
      natureza, descricao, plano_conta_tipo_id, plano_conta_subtipo_id,
      origem, imposto_a_pagar_id, criado_por
    ) values (
      v_imp.tenant_id, v_maior.empresa_id, v_maior.regional_id, p_conta_bancaria_id, p_pago_em, v_multa,
      'saida', substring('Multa e juros · ' || v_descricao, 1, 240), v_tipo_juros, v_sub_juros,
      'imposto_baixa', v_imp.id, v_uid
    );
  end if;

  update public.impostos_a_pagar
     set status = 'pago',
         pago_em = p_pago_em,
         conta_bancaria_id = p_conta_bancaria_id,
         multa_juros = v_multa,
         guia_path = v_guia,
         comprovante_path = btrim(p_comprovante_path),
         baixado_por = v_uid,
         baixado_em = now()
   where id = v_imp.id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_imp.tenant_id, 'imposto_a_pagar', v_imp.id::text, 'fiscal.imposto_baixado', v_uid,
          jsonb_build_object('pago_em', p_pago_em, 'conta_bancaria_id', p_conta_bancaria_id,
                             'valor', v_imp.valor, 'multa_juros', v_multa));
  return v_primeiro;
end;
$function$;
