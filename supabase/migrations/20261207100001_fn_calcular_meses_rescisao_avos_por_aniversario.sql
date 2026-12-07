-- fn_calcular_meses_rescisao: contar avos de férias pela "regra dos avós"
-- a partir do aniversário da admissão (aquisitivo_inicio), não do dia 1 do
-- mês da demissão.
--
-- Bug detectado em 07/12/2026 na rescisão da Maria (adm 09/03/2026, dem
-- 04/12/2026): sistema devolvia 8/12 quando o correto é 9/12. A fração do
-- período em curso ia de 09/11 a 04/12 = 26 dias, >= 15 pela CLT, mas a
-- lógica antiga comparava apenas o dia da demissão (4) com 15.
--
-- Mudança: no bloco do período em curso, substituir
--   v_inicio_mes_demissao := date_trunc('month', dem);
--   age(v_inicio_mes_demissao, aquisitivo_inicio) + (v_dia_demissao >= 15 ? +1 : 0)
-- por
--   age(dem, aquisitivo_inicio) + (dias_fracao >= 15 ? +1 : 0)
--
-- Regra equivalente nos casos em que admissão cai no dia 01; corrige nos
-- demais. Períodos aquisitivos anteriores com saldo pendente continuam
-- somando igual.
--
-- Backfill: recalcula só rescisões em status 'rascunho' (já é o limite
-- natural de edição). Rescisões enviadas/pagas/canceladas ficam intactas.

CREATE OR REPLACE FUNCTION public.fn_calcular_meses_rescisao(
  p_colaborador_id uuid,
  p_data_demissao  date
)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_total_meses int := 0;
  v_periodo public.colaboradores_ferias_periodos%rowtype;
  v_dias_usados int;
  v_dias_pendentes int;
  v_meses_curso int;
  v_dias_fracao int;
  v_meses_adiantados int;
  v_admissao date;
begin
  select data_admissao into v_admissao
    from public.colaboradores where id = p_colaborador_id;
  if not found then
    raise exception 'Colaborador % nao encontrado', p_colaborador_id;
  end if;
  if v_admissao is null then
    return 0;
  end if;
  if p_data_demissao < v_admissao then
    raise exception 'Data de demissao % anterior a admissao %', p_data_demissao, v_admissao;
  end if;

  -- Períodos aquisitivos JÁ VENCIDOS: somar avos proporcionais ao saldo
  -- que o colaborador ainda tinha direito (dias_direito - dias usados).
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

  -- Período aquisitivo EM CURSO: contar meses completos desde o
  -- aniversário da admissão e somar 1 se a fração em dias >= 15.
  select *
    into v_periodo
    from public.colaboradores_ferias_periodos
   where colaborador_id = p_colaborador_id
     and p_data_demissao between aquisitivo_inicio and aquisitivo_fim
   limit 1;

  if found then
    v_meses_curso :=
      (extract(year  from age(p_data_demissao, v_periodo.aquisitivo_inicio))::int) * 12
      + (extract(month from age(p_data_demissao, v_periodo.aquisitivo_inicio))::int);

    v_dias_fracao := extract(day from age(p_data_demissao, v_periodo.aquisitivo_inicio))::int;
    if v_dias_fracao >= 15 then
      v_meses_curso := v_meses_curso + 1;
    end if;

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

-- Backfill: recalcula rescisões em rascunho usando o novo cálculo da RPC.
-- Mantém ajuste_valor/ajuste_motivo intactos; recalcula total_liquido
-- preservando o desconto manual já existente.
with alvo as (
  select r.id, r.colaborador_id, r.data_rescisao, c.data_admissao,
         r.ajuste_valor, r.salario_vigente, r.saldo_salario_dias
    from public.rescisoes r
    join public.colaboradores c on c.id = r.colaborador_id
   where r.status = 'rascunho'
),
novos as (
  select
    a.id,
    a.salario_vigente,
    a.saldo_salario_dias,
    public.fn_calcular_meses_rescisao(a.colaborador_id, a.data_rescisao) AS avos_ferias_novo
  from alvo a
),
calc as (
  select
    n.id,
    n.avos_ferias_novo,
    round( n.salario_vigente::numeric / 12 * n.avos_ferias_novo, 2) AS valor_ferias_novo,
    round( n.salario_vigente::numeric / 12 * n.avos_ferias_novo / 3, 2) AS valor_um_terco_novo
  from novos n
)
update public.rescisoes r
   set avos_ferias = c.avos_ferias_novo,
       valor_ferias = c.valor_ferias_novo,
       valor_um_terco_ferias = c.valor_um_terco_novo,
       total_bruto = round(
         r.saldo_salario_valor + c.valor_ferias_novo + c.valor_um_terco_novo + r.valor_decimo_terceiro,
         2
       ),
       total_liquido = round(
         (r.saldo_salario_valor + c.valor_ferias_novo + c.valor_um_terco_novo + r.valor_decimo_terceiro)
         - coalesce(r.ajuste_valor, 0),
         2
       )
  from calc c
 where r.id = c.id
   and r.avos_ferias is distinct from c.avos_ferias_novo;
