-- Migration: gerar_folha_da_competencia aceita colabs cujo pacote de alocação
-- vigente só está preenchido no modelo multi-pacote
-- (colaboradores_alocacoes_itens + _itens_regionais), delegando a expansão
-- das linhas de folhas_pagamento_alocacoes pra replicar_alocacao_para_folha.
--
-- Spec: docs/superpowers/specs/2026-11-28-gerar-folha-usa-modelo-alocacao-novo-design.md
--
-- Mudanças:
-- 1. Query principal: "tem alocação" passa a ser
--    (empresa_id not null na linha mãe) OR (tem ao menos 1 item no novo modelo).
-- 2. Check de rateio: dispara se QUALQUER item com usa_rateio_empresa=true
--    tem empresa sem rateio pro ano. Modelo antigo também checado (igual antes).
-- 3. Inserção de folhas_pagamento_alocacoes: delegada pra
--    replicar_alocacao_para_folha(v_folha_id) pós-insert em folhas_pagamento.
--    Fallback: se ela retornar 0, deleta folha recém-criada + pulados_sem_alocacao.
--
-- Aditiva. CREATE OR REPLACE.

begin;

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
  v_primeiro         date := make_date(p_ano, p_mes, 1);
  v_ultimo           date := (make_date(p_ano, p_mes, 1) + interval '1 month - 1 day')::date;
  v_criado_por       uuid := (select auth.uid());
  v_candidatos       integer;
  v_criadas          integer := 0;
  v_sem_sal          text[] := '{}';
  v_sem_aloc         text[] := '{}';
  v_sem_rat          text[] := '{}';
  v_descontados      jsonb := '[]'::jsonb;
  v_folha_id         uuid;
  v_dias_ferias      integer;
  v_dias_trabalhados integer;
  v_dias_pagos       integer;
  v_salario_final    numeric;
  v_alocacoes_inseridas integer;
  r                  record;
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
           a.id as pacote_id,
           a.empresa_id        as leg_empresa_id,
           a.regional_id       as leg_regional_id,
           a.usa_rateio_empresa as leg_usa_rateio,
           (select count(*)
              from colaboradores_alocacoes_itens ai
             where ai.alocacao_id = a.id
               and ai.tenant_id   = p_tenant_id) as qtd_itens_novo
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

    -- Elegibilidade de alocação: tem pacote vigente E
    -- (modelo antigo preenchido OR tem ao menos 1 item no modelo novo).
    if r.pacote_id is null
       or (r.leg_empresa_id is null and coalesce(r.qtd_itens_novo, 0) = 0)
    then
      v_sem_aloc := v_sem_aloc || r.nome;
      continue;
    end if;

    -- Check de rateio: dispara se alguma empresa marcada usa_rateio_empresa=true
    -- (em qualquer um dos dois modelos) não tem rateio configurado pro ano.
    if r.qtd_itens_novo > 0 then
      -- Modelo novo: itens com usa_rateio_empresa=true precisam ter rateio.
      if exists (
        select 1 from colaboradores_alocacoes_itens ai
         where ai.alocacao_id = r.pacote_id
           and ai.tenant_id   = p_tenant_id
           and ai.usa_rateio_empresa = true
           and not exists (
             select 1 from empresas_rateios_regionais er
              where er.tenant_id   = p_tenant_id
                and er.empresa_id  = ai.empresa_id
                and er.ano_vigencia = p_ano
                and er.percentual  > 0
           )
      ) then
        v_sem_rat := v_sem_rat || r.nome;
        continue;
      end if;
    else
      -- Modelo antigo: igual à lógica anterior.
      if r.leg_usa_rateio then
        if not exists (
          select 1 from empresas_rateios_regionais er
           where er.tenant_id   = p_tenant_id
             and er.empresa_id  = r.leg_empresa_id
             and er.ano_vigencia = p_ano
             and er.percentual  > 0
        ) then
          v_sem_rat := v_sem_rat || r.nome;
          continue;
        end if;
      elsif r.leg_regional_id is null then
        -- Regional não definida e não usa rateio → sem alocação válida.
        v_sem_aloc := v_sem_aloc || r.nome;
        continue;
      end if;
    end if;

    v_dias_ferias      := public.fn_dias_ferias_na_competencia(r.id, p_ano, p_mes);
    v_dias_trabalhados := public.fn_dias_trabalhados_na_competencia(r.id, p_ano, p_mes);
    v_dias_pagos       := greatest(0, v_dias_trabalhados - v_dias_ferias);

    if v_dias_pagos >= 30 then
      v_salario_final := r.salario;
    else
      v_salario_final := round(r.salario * v_dias_pagos / 30.0, 2);
      if v_dias_ferias > 0 then
        v_descontados := v_descontados || jsonb_build_object(
          'nome', r.nome,
          'dias_ferias', v_dias_ferias,
          'salario_original', r.salario,
          'salario_ajustado', v_salario_final
        );
      end if;
    end if;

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

    -- Delega expansão em folhas_pagamento_alocacoes (modelo novo ou antigo).
    v_alocacoes_inseridas := public.replicar_alocacao_para_folha(v_folha_id);

    -- Blindagem: se não inseriu nenhuma alocação (edge case: concorrência,
    -- pacote mudou entre o SELECT e o INSERT), rollback da folha e marca
    -- o colab como sem alocação. Soma=100 é enforçada por constraint trigger.
    if v_alocacoes_inseridas = 0 then
      delete from folhas_pagamento where id = v_folha_id;
      v_sem_aloc := v_sem_aloc || r.nome;
      continue;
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

commit;
