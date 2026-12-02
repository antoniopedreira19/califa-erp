-- fn_calcular_meses_rescisao: descontar férias já gozadas do período
-- aquisitivo EM CURSO na data da demissão.
--
-- Bug anterior: para períodos aquisitivos JÁ FECHADOS a função já
-- descontava dias usados; mas para o período em curso, só somava os
-- meses proporcionais (regra do dia 15), sem descontar os lançamentos
-- adiantados atribuídos àquele período. O resultado inflava os avos
-- quando o colaborador tinha tirado férias antecipadas.
--
-- Caso Larissa (admissão 03/02/2025, demissão 27/11/2026, salário
-- R$ 9.000): período em curso = 9 meses proporcionais; 15 dias
-- adiantados registrados no período 2 = 6 avos; saldo correto =
-- 9 - 6 = 3 avos. Antes retornava 9.
--
-- Fórmula: avos adiantados = round(dias_usados / 30 * 12). Mesma
-- proporção usada em `fn_dias_ferias_na_competencia` e no cálculo
-- dos períodos fechados — só agora aplicada também ao em-curso.

create or replace function public.fn_calcular_meses_rescisao(
  p_colaborador_id uuid,
  p_data_demissao date
)
returns integer
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_total_meses int := 0;
  v_periodo public.colaboradores_ferias_periodos%rowtype;
  v_dias_usados int;
  v_dias_pendentes int;
  v_dia_demissao int;
  v_inicio_mes_demissao date;
  v_meses_curso int;
  v_meses_adiantados int;
  v_admissao date;
begin
  select data_admissao into v_admissao
    from public.colaboradores where id = p_colaborador_id;
  if not found then
    raise exception 'Colaborador % não encontrado', p_colaborador_id;
  end if;
  if v_admissao is null then
    return 0;
  end if;
  if p_data_demissao < v_admissao then
    raise exception 'Data de demissão % anterior à admissão %', p_data_demissao, v_admissao;
  end if;

  -- 1) Períodos JÁ FECHADOS antes da demissão com saldo pendente.
  for v_periodo in
    select *
      from public.colaboradores_ferias_periodos
     where colaborador_id = p_colaborador_id
       and aquisitivo_fim < p_data_demissao
  loop
    select coalesce(sum(dias), 0) into v_dias_usados
      from public.colaboradores_ferias_lancamentos
     where periodo_id = v_periodo.id
       and status in ('aprovado', 'concluido');

    v_dias_pendentes := greatest(v_periodo.dias_direito - v_dias_usados, 0);
    v_total_meses := v_total_meses + round(v_dias_pendentes::numeric / 30 * 12)::int;
  end loop;

  -- 2) Período EM CURSO na data da demissão: meses do início até o mês
  --    da demissão (regra do dia 15), descontando avos correspondentes
  --    a dias já gozados por adiantamento sobre este período.
  select *
    into v_periodo
    from public.colaboradores_ferias_periodos
   where colaborador_id = p_colaborador_id
     and p_data_demissao between aquisitivo_inicio and aquisitivo_fim
   limit 1;

  if found then
    v_inicio_mes_demissao := date_trunc('month', p_data_demissao)::date;
    v_meses_curso :=
      (extract(year from age(v_inicio_mes_demissao, v_periodo.aquisitivo_inicio))::int) * 12
      + (extract(month from age(v_inicio_mes_demissao, v_periodo.aquisitivo_inicio))::int);

    v_dia_demissao := extract(day from p_data_demissao)::int;
    if v_dia_demissao >= 15 then
      v_meses_curso := v_meses_curso + 1;
    end if;

    -- Dias já gozados do período em curso (adiantamentos).
    select coalesce(sum(dias), 0) into v_dias_usados
      from public.colaboradores_ferias_lancamentos
     where periodo_id = v_periodo.id
       and status in ('aprovado', 'concluido');

    v_meses_adiantados := round(v_dias_usados::numeric / 30 * 12)::int;

    v_total_meses := v_total_meses + greatest(v_meses_curso - v_meses_adiantados, 0);
  end if;

  return v_total_meses;
end;
$function$;
