-- Migration: pro-rata de admissão/encerramento com mês FIXO de 30 dias.
--
-- Problema:
--   A versão anterior (20261127800003) usava calendário real para `v_dia_fim`
--   (último dia do mês = 28/29/30/31). Com divisor fixo de 30 no denominador,
--   isso causava distorção:
--     • Dezembro/Janeiro (31 dias): mês cheio OK (v_encerramento >= v_ultimo
--       dispara o atalho), mas admissão no meio do mês pagava 1 dia a mais.
--       Ex: Rodrigo admitido 07/12 → 31−7+1 = 25 dias, mas pela convenção
--       30-dias devia ser 30−7+1 = 24.
--     • Fevereiro curto já estava coberto pelo atalho de mês cheio; pro-rata
--       de meio-de-mês ficava com 1-2 dias a menos que a convenção.
--
-- Comportamento novo (convenção CLT clássica):
--   • Mês vale SEMPRE 30 dias, tanto no divisor quanto no numerador.
--   • Admissão no meio do mês: dias = 30 - dia_admissao + 1
--   • Encerramento no meio do mês: dias = min(dia_encerramento, 30)
--   • Dia 31 não existe: admissão/encerramento em 31 é tratada como dia 30.
--
-- Caso Rodrigo (admissão 07/12/2026, salário R$ 14.000):
--   dias_trabalhados = 30 - 7 + 1 = 24
--   salário_final = 14000 × 24/30 = R$ 11.200,00 ✓
--
-- Caso Ana Beatriz (admissão 03/11/2026, salário R$ 16.000):
--   dias_trabalhados = 30 - 3 + 1 = 28
--   salário_final = 16000 × 28/30 = R$ 14.933,33 ✓ (continua igual)
--
-- Migration 100% aditiva (CREATE OR REPLACE da função stable).
-- Linhas de folha em `rascunho` da competência vigente são reconciliadas pelo
-- próximo `ressincronizar_salarios_pj`. Linhas já enviadas/aprovadas/pagas
-- permanecem com o valor que foi enviado — regra de imutabilidade pós-envio.

begin;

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
  -- igual/depois do último dia do mês real) → mês cheio = 30 dias.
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

  -- Pro-rata com mês fixo de 30 dias.
  -- Dia 31 é tratado como dia 30 (não existe na convenção 30-dias).
  v_dia_inicio := case
    when v_admissao > v_primeiro then least(extract(day from v_admissao)::int, 30)
    else 1
  end;

  v_dia_fim := case
    when v_encerramento is not null and v_encerramento <= v_ultimo
      then least(extract(day from v_encerramento)::int, 30)
    else 30
  end;

  return greatest(0, v_dia_fim - v_dia_inicio + 1);
end;
$$;

grant execute on function public.fn_dias_trabalhados_na_competencia(uuid, int, int) to authenticated;

commit;
