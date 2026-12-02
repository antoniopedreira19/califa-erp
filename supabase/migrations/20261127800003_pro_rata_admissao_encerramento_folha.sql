-- Migration: pro-rata de admissão/encerramento na geração e ressincronização
-- da folha PJ.
--
-- Comportamento antigo:
--   • gerar_folha_da_competencia: pagava salário cheio mesmo pra admitido
--     no meio do mês. Só aplicava pro-rata se houvesse férias.
--   • ressincronizar_salarios_pj: idem. Só férias.
--
-- Comportamento novo:
--   • Nova função `fn_dias_trabalhados_na_competencia(colab, ano, mes)`:
--     considera data_admissao (se dentro do mês) e data_encerramento
--     (se dentro do mês); retorna dias calendário efetivos.
--     Regra CLT: se admissao antes do mês E (sem encerramento OU
--     encerramento >= último dia do mês) → mês cheio = 30 (divisor fixo,
--     ignora se Fev tem 28, mês cheio sempre vale 30).
--   • gerar_folha_da_competencia: fórmula vira
--     salario × GREATEST(0, dias_trabalhados - dias_ferias) / 30
--   • ressincronizar_salarios_pj: idem.
--
-- Caso Ana Beatriz (admissão 03/11/2026, salário R$ 16.000):
--   dias_trabalhados = 30 - 3 + 1 = 28
--   salário_final = 16000 × 28/30 = R$ 14.933,33 ✓
--
-- 100% aditiva. CREATE OR REPLACE das 2 RPCs + 1 função nova.
-- Não quebra colabs mês inteiro (dias_trabalhados = 30 → fórmula = salário).

begin;

-- =============================================================================
-- 1. Função auxiliar: dias trabalhados na competência
-- =============================================================================

create or replace function public.fn_dias_trabalhados_na_competencia(
  p_colaborador_id uuid,
  p_ano int,
  p_mes int
)
returns int
language plpgsql
stable
set search_path = public
as $$
declare
  v_primeiro date := make_date(p_ano, p_mes, 1);
  v_ultimo   date := (make_date(p_ano, p_mes, 1) + interval '1 month - 1 day')::date;
  v_ultimo_dia int := extract(day from v_ultimo)::int;
  v_admissao date;
  v_encerramento date;
  v_dia_inicio int;
  v_dia_fim int;
begin
  select data_admissao, data_encerramento
    into v_admissao, v_encerramento
    from public.colaboradores
   where id = p_colaborador_id;

  if v_admissao is null then
    return 30;  -- sem admissão cadastrada: assume mês cheio
  end if;

  -- Mês inteiro (admissão antes do mês E sem encerramento ou encerramento
  -- igual/depois do último dia do mês) → mês cheio de 30 dias (convenção CLT).
  if v_admissao <= v_primeiro
     and (v_encerramento is null or v_encerramento >= v_ultimo)
  then
    return 30;
  end if;

  -- Admissão posterior ao mês: colaborador não existia no mês.
  if v_admissao > v_ultimo then
    return 0;
  end if;

  -- Encerramento anterior ao mês: colaborador já havia saído.
  if v_encerramento is not null and v_encerramento < v_primeiro then
    return 0;
  end if;

  -- Caso pro-rata: calcula dias calendário efetivos no mês.
  v_dia_inicio := case
    when v_admissao > v_primeiro then extract(day from v_admissao)::int
    else 1
  end;

  v_dia_fim := case
    when v_encerramento is not null and v_encerramento <= v_ultimo
      then extract(day from v_encerramento)::int
    else v_ultimo_dia
  end;

  return greatest(0, v_dia_fim - v_dia_inicio + 1);
end;
$$;

grant execute on function public.fn_dias_trabalhados_na_competencia(uuid, int, int) to authenticated;

-- =============================================================================
-- 2. gerar_folha_da_competencia: usa dias_trabalhados - dias_ferias
-- =============================================================================

create or replace function public.gerar_folha_da_competencia(
  p_tenant_id uuid,
  p_ano int,
  p_mes int
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_primeiro       date := make_date(p_ano, p_mes, 1);
  v_ultimo         date := (make_date(p_ano, p_mes, 1) + interval '1 month - 1 day')::date;
  v_criado_por     uuid := (select auth.uid());
  v_candidatos     integer;
  v_criadas        integer := 0;
  v_sem_sal        text[] := '{}';
  v_sem_aloc       text[] := '{}';
  v_sem_rat        text[] := '{}';
  v_descontados    jsonb := '[]'::jsonb;
  v_folha_id       uuid;
  v_dias_ferias    integer;
  v_dias_trabalhados integer;
  v_dias_pagos     integer;
  v_salario_final  numeric;
  r                record;
begin
  select count(*) into v_candidatos
    from colaboradores c
   where c.tenant_id = p_tenant_id
     and c.tipo_contratacao in ('pj', 'mei', 'clt_recibo')
     and c.data_admissao <= v_ultimo
     and c.status = 'ativo';

  for r in
    select c.id,
           c.nome,
           s.colaborador_id is not null as tem_salario,
           case when c.tipo_contratacao = 'clt_recibo' then s.valor_recibo else s.valor end as salario,
           a.colaborador_id is not null as tem_alocacao,
           a.empresa_id,
           a.regional_id,
           a.usa_rateio_empresa
      from colaboradores c
      left join colaboradores_salarios s
        on s.colaborador_id = c.id and s.tenant_id = p_tenant_id and s.data_fim is null
      left join colaboradores_alocacoes a
        on a.colaborador_id = c.id and a.tenant_id = p_tenant_id and a.data_fim is null
     where c.tenant_id = p_tenant_id
       and c.tipo_contratacao in ('pj', 'mei', 'clt_recibo')
       and c.data_admissao <= v_ultimo
       and c.status = 'ativo'
       and not exists (
         select 1 from folhas_pagamento f
          where f.tenant_id = p_tenant_id
            and f.colaborador_id = c.id
            and f.competencia_ano = p_ano
            and f.competencia_mes = p_mes
            and f.origem = 'california'
            and f.tipo = 'salario'
       )
  loop
    if not r.tem_salario or r.salario is null or r.salario <= 0 then
      v_sem_sal := v_sem_sal || r.nome;
      continue;
    end if;

    if not r.tem_alocacao then
      v_sem_aloc := v_sem_aloc || r.nome;
      continue;
    end if;

    if r.usa_rateio_empresa then
      if not exists (
        select 1 from empresas_rateios_regionais er
         where er.tenant_id = p_tenant_id
           and er.empresa_id = r.empresa_id
           and er.ano_vigencia = p_ano
           and er.percentual > 0
      ) then
        v_sem_rat := v_sem_rat || r.nome;
        continue;
      end if;
    elsif r.regional_id is null then
      v_sem_aloc := v_sem_aloc || r.nome;
      continue;
    end if;

    v_dias_ferias      := public.fn_dias_ferias_na_competencia(r.id, p_ano, p_mes);
    v_dias_trabalhados := public.fn_dias_trabalhados_na_competencia(r.id, p_ano, p_mes);
    v_dias_pagos       := greatest(0, v_dias_trabalhados - v_dias_ferias);

    -- Salário cheio se trabalhou mês inteiro sem férias (fast path).
    if v_dias_pagos >= 30 then
      v_salario_final := r.salario;
    else
      v_salario_final := round(r.salario * v_dias_pagos / 30.0, 2);
      -- Só reporta em `descontados` quando houve desconto de férias (cálculo
      -- original). Admissão/encerramento pro-rata é silencioso.
      if v_dias_ferias > 0 then
        v_descontados := v_descontados || jsonb_build_object(
          'nome', r.nome,
          'dias_ferias', v_dias_ferias,
          'salario_original', r.salario,
          'salario_ajustado', v_salario_final
        );
      end if;
    end if;

    -- `chk_folhas_salario_positivo` exige salario_base > 0. Pula colab com
    -- 0 dias pagos (pro-rata zero: admissão fora do mês, encerramento
    -- anterior ao mês, ou férias cobrindo o período todo).
    if v_salario_final <= 0 then
      continue;
    end if;

    insert into folhas_pagamento (
      tenant_id, colaborador_id, competencia_ano, competencia_mes,
      salario_base, status, origem, created_by
    ) values (
      p_tenant_id, r.id, p_ano, p_mes,
      v_salario_final, 'rascunho', 'california', v_criado_por
    )
    returning id into v_folha_id;

    if r.usa_rateio_empresa then
      insert into folhas_pagamento_alocacoes (tenant_id, folha_id, empresa_id, regional_id, percentual)
      select p_tenant_id, v_folha_id, r.empresa_id, er.regional_id, er.percentual
        from empresas_rateios_regionais er
       where er.tenant_id = p_tenant_id
         and er.empresa_id = r.empresa_id
         and er.ano_vigencia = p_ano
         and er.percentual > 0;
    else
      insert into folhas_pagamento_alocacoes (tenant_id, folha_id, empresa_id, regional_id, percentual)
      values (p_tenant_id, v_folha_id, r.empresa_id, r.regional_id, 100);
    end if;

    v_criadas := v_criadas + 1;
  end loop;

  return jsonb_build_object(
    'criadas', v_criadas,
    'ja_existiam', v_candidatos - (v_criadas + cardinality(v_sem_sal) + cardinality(v_sem_aloc) + cardinality(v_sem_rat)),
    'pulados_sem_salario', to_jsonb(v_sem_sal),
    'pulados_sem_alocacao', to_jsonb(v_sem_aloc),
    'pulados_sem_rateio', to_jsonb(v_sem_rat),
    'descontados', v_descontados
  );
end;
$$;

-- =============================================================================
-- 3. ressincronizar_salarios_pj: idem (preservando desconto_beneficios)
-- =============================================================================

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
  r record;
  v_salario_contratual numeric;
  v_dias_ferias int;
  v_dias_trabalhados int;
  v_dias_pagos int;
  v_bruto_mes numeric;
  v_alvo numeric;
begin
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

    -- Preserva o desconto de benefícios já aplicado.
    v_alvo := v_bruto_mes - r.desconto_beneficios;

    -- Pula se cairia negativo ou zero (rare: férias/admissão > salário bruto).
    -- Deixa linha com valor atual; Kika decide editar manualmente.
    if v_alvo <= 0 then
      continue;
    end if;

    if v_alvo = r.salario_base then
      v_inalteradas := v_inalteradas + 1;
    else
      update public.folhas_pagamento
         set salario_base = v_alvo
       where id = r.id;
      v_atualizadas := v_atualizadas + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'atualizadas', v_atualizadas,
    'inalteradas', v_inalteradas,
    'puladas_sem_vigente', to_jsonb(v_puladas),
    'recalculadas_ferias', v_recalculadas_ferias,
    'recalculadas_admissao', v_recalculadas_admissao
  );
end;
$$;

grant execute on function public.ressincronizar_salarios_pj(uuid, int, int) to authenticated;

commit;
