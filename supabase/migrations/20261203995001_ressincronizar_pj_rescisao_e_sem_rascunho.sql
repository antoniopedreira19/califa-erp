-- Migration: ressincronizar_salarios_pj ganha 2 passos novos
--
-- Contrato novo ditado pelo RH em 2026-12-03:
--   "Enquanto a folha estiver aberta (tem rascunho), clicar em Atualizar
--    deve refletir TODAS as mudanças de cadastro: salário, benefícios (na
--    linha do colab), férias, admissão pro-rata, E rescisão (excluir da
--    folha salarial). Se não tiver mais rascunho, não atualiza nenhuma e
--    mostra 0 folhas atualizadas, todas estão enviadas."
--
-- Mudanças desta migration:
--
-- 1. Checagem "sem rascunho" no início. Se a competência não tem NENHUMA
--    linha PJ em status='rascunho', a RPC retorna imediatamente
--    { sem_rascunho: true } sem iterar nada. UI mostra o aviso específico.
--
-- 2. Passo 0 (NOVO, antes do loop): cancela linhas rascunho cujo
--    colaborador tem data_encerramento <= último dia da competência.
--    Regra agressiva (A) escolhida pelo RH: se o cadastro diz que o
--    colaborador foi rescindido dentro ou antes da competência, a linha
--    mensal dele vira `cancelada_rescisao`. Se existe folha com
--    tipo='rescisao' do colab, ela paga o que for devido. Se ainda não
--    existe, a linha cancelada força o RH a lembrar de abrir o TRCT.
--
-- 3. Novo contador no retorno: `canceladas_rescisao`.
--
-- 4. Novo campo no retorno: `sem_rascunho` (bool) — permite a UI diferenciar
--    "rodou e tudo já estava igual" (sem_rascunho=false, atualizadas=0) de
--    "não há mais o que atualizar porque tudo já foi enviado" (sem_rascunho=true).
--
-- O que NÃO muda:
--   - Loop de atualização existente (salário, férias, admissão, benefícios,
--     ajustes) continua exatamente igual.
--   - Linhas fora de rascunho continuam imutáveis.
--   - Ajustes avulsos continuam preservados.
--   - Snapshot beneficio_fechamento_linha continua congelado (fora do
--     escopo desta RPC — foto do mês é regenerada via desaplicar/aplicar
--     em /rh/beneficios → Foto do mês quando permitido).
--
-- Aditiva ao esquema (CREATE OR REPLACE). SECURITY INVOKER.

begin;

create or replace function public.ressincronizar_salarios_pj(
  p_tenant_id uuid,
  p_ano int,
  p_mes int
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_atualizadas int := 0;
  v_inalteradas int := 0;
  v_puladas text[] := '{}';
  v_recalculadas_ferias int := 0;
  v_recalculadas_admissao int := 0;
  v_recalculadas_beneficios int := 0;
  v_canceladas_rescisao int := 0;
  v_total_rascunho int;
  v_primeiro_dia date;
  v_ultimo_dia date;
  r record;
  v_salario_contratual numeric;
  v_dias_ferias int;
  v_dias_trabalhados int;
  v_dias_pagos int;
  v_bruto_mes numeric;
  v_desc_ajustes numeric;
  v_acr_ajustes numeric;
  v_desc_beneficios_atual numeric;
  v_alvo numeric;
begin
  v_primeiro_dia := make_date(p_ano, p_mes, 1);
  v_ultimo_dia   := (v_primeiro_dia + interval '1 month - 1 day')::date;

  -- --------------------------------------------------------------------
  -- Checagem "sem rascunho" — curto-circuito se folha já está fechada
  -- --------------------------------------------------------------------
  select count(*) into v_total_rascunho
    from public.folhas_pagamento
   where tenant_id = p_tenant_id
     and competencia_ano = p_ano
     and competencia_mes = p_mes
     and tipo = 'salario'
     and origem = 'california'
     and status = 'rascunho';

  if v_total_rascunho = 0 then
    return jsonb_build_object(
      'atualizadas', 0,
      'inalteradas', 0,
      'puladas_sem_vigente', '[]'::jsonb,
      'recalculadas_ferias', 0,
      'recalculadas_admissao', 0,
      'recalculadas_beneficios', 0,
      'canceladas_rescisao', 0,
      'sem_rascunho', true
    );
  end if;

  -- --------------------------------------------------------------------
  -- Passo 0: cancelar linhas rascunho de colab rescindido (regra A)
  -- --------------------------------------------------------------------
  with resc as (
    update public.folhas_pagamento fp
       set status = 'cancelada_rescisao'
      from public.colaboradores c
     where c.id = fp.colaborador_id
       and fp.tenant_id = p_tenant_id
       and fp.competencia_ano = p_ano
       and fp.competencia_mes = p_mes
       and fp.tipo = 'salario'
       and fp.origem = 'california'
       and fp.status = 'rascunho'
       and c.data_encerramento is not null
       and c.data_encerramento <= v_ultimo_dia
    returning fp.id
  )
  select count(*) into v_canceladas_rescisao from resc;

  -- --------------------------------------------------------------------
  -- Loop principal: atualiza rascunhos remanescentes com o estado vigente
  -- --------------------------------------------------------------------
  for r in
    select f.id,
           f.colaborador_id,
           f.salario_base,
           f.desconto_beneficios,
           c.nome,
           c.tipo_contratacao,
           s.valor,
           s.valor_recibo
      from public.folhas_pagamento f
      join public.colaboradores c on c.id = f.colaborador_id
      left join public.colaboradores_salarios s
        on s.colaborador_id = f.colaborador_id
       and s.tenant_id = f.tenant_id
       and s.data_fim is null
     where f.tenant_id = p_tenant_id
       and f.competencia_ano = p_ano
       and f.competencia_mes = p_mes
       and f.tipo = 'salario'
       and f.origem = 'california'
       and f.status = 'rascunho'
  loop
    if r.valor is null then
      v_puladas := v_puladas || r.nome;
      continue;
    end if;

    v_salario_contratual := case
      when r.tipo_contratacao = 'clt_recibo'
        then coalesce(r.valor_recibo, r.valor / 2)
      else r.valor
    end;

    v_dias_ferias      := public.fn_dias_ferias_na_competencia(r.colaborador_id, p_ano, p_mes);
    v_dias_trabalhados := public.fn_dias_trabalhados_na_competencia(r.colaborador_id, p_ano, p_mes);
    v_dias_pagos       := greatest(0, v_dias_trabalhados - v_dias_ferias);

    if v_dias_pagos >= 30 then
      v_bruto_mes := v_salario_contratual;
    else
      v_bruto_mes := round(v_salario_contratual * v_dias_pagos / 30.0, 2);
      if v_dias_ferias > 0 then
        v_recalculadas_ferias := v_recalculadas_ferias + 1;
      end if;
      if v_dias_trabalhados < 30 then
        v_recalculadas_admissao := v_recalculadas_admissao + 1;
      end if;
    end if;

    select coalesce(sum(valor_colaborador_folha_pj), 0)
      into v_desc_beneficios_atual
      from public.fn_beneficios_custo_mensal(p_ano, p_mes, r.colaborador_id);

    if v_desc_beneficios_atual <> r.desconto_beneficios then
      v_recalculadas_beneficios := v_recalculadas_beneficios + 1;
    end if;

    select coalesce(sum(case when tipo = 'desconto' then valor else 0 end), 0),
           coalesce(sum(case when tipo = 'acrescimo' then valor else 0 end), 0)
      into v_desc_ajustes, v_acr_ajustes
      from public.folhas_pagamento_ajustes
     where folha_pagamento_id = r.id;

    v_alvo := v_bruto_mes - v_desc_beneficios_atual - v_desc_ajustes + v_acr_ajustes;

    if v_alvo <= 0 then
      continue;
    end if;

    if v_alvo = r.salario_base
       and v_desc_beneficios_atual = r.desconto_beneficios then
      v_inalteradas := v_inalteradas + 1;
    else
      update public.folhas_pagamento
         set salario_base = v_alvo,
             desconto_beneficios = v_desc_beneficios_atual
       where id = r.id;
      v_atualizadas := v_atualizadas + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'atualizadas', v_atualizadas,
    'inalteradas', v_inalteradas,
    'puladas_sem_vigente', to_jsonb(v_puladas),
    'recalculadas_ferias', v_recalculadas_ferias,
    'recalculadas_admissao', v_recalculadas_admissao,
    'recalculadas_beneficios', v_recalculadas_beneficios,
    'canceladas_rescisao', v_canceladas_rescisao,
    'sem_rascunho', false
  );
end;
$$;

grant execute on function public.ressincronizar_salarios_pj(uuid, int, int) to authenticated;

commit;
