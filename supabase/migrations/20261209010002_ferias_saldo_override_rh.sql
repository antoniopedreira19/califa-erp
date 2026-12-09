-- Migration: 20261209010002_ferias_saldo_override_rh.sql
--
-- Permite que o RH grave lançamento de férias que estoure o saldo do período
-- aquisitivo quando marcado como retroativo. Antes dessa mudança, a UI do
-- "Lançamento retroativo" dizia pro RH "lance assim mesmo" mas o trigger
-- fn_valida_saldo_periodo barrava incondicionalmente — resultado: erro
-- vermelho sem saída, documentado em 2026-12-09.
--
-- Decisão (Jeito A, ver conversa 2026-12-09): coluna explícita por linha,
-- não variável de sessão nem bypass genérico. Mantém a rede de segurança
-- do trigger nos lançamentos normais e deixa rastro auditável dos casos
-- em que o RH forçou override.
--
-- Mudança aditiva: coluna com default false, trigger ganha branch no topo
-- antes do check de saldo. Lançamentos existentes nascem com
-- saldo_override_rh = false — o comportamento deles é idêntico ao anterior.

-- 1) Coluna de override no lançamento
alter table public.colaboradores_ferias_lancamentos
  add column if not exists saldo_override_rh boolean not null default false;

comment on column public.colaboradores_ferias_lancamentos.saldo_override_rh is
  'Quando true, o trigger fn_valida_saldo_periodo libera o insert/update mesmo que o período aquisitivo estoure dias_direito. Reservado pro RH ao lançar retroativo em período regularizado/nao_habilitado ou antecipação combinada com o colaborador. Setado apenas via lancarDiretoPeloRh quando `saldo_override=true` é enviado pela tela (checkbox "Lançamento retroativo").';

-- 2) Trigger ganha branch de bypass
create or replace function public.fn_valida_saldo_periodo()
returns trigger
language plpgsql
as $$
declare
  v_dias_direito int;
  v_dias_usados int;
begin
  -- Só valida pra lançamentos vinculados a período (não abono_avulso)
  if new.periodo_id is null then
    return new;
  end if;

  -- Só valida quando status é aprovado ou concluido
  if new.status not in ('aprovado', 'concluido') then
    return new;
  end if;

  -- RH autorizou override explícito (ex: lançamento retroativo em período
  -- regularizado/nao_habilitado, antecipação combinada). Pula o check.
  if coalesce(new.saldo_override_rh, false) then
    return new;
  end if;

  select dias_direito into v_dias_direito
    from public.colaboradores_ferias_periodos
   where id = new.periodo_id;

  if not found then
    raise exception 'Período aquisitivo % não encontrado', new.periodo_id;
  end if;

  select coalesce(sum(dias), 0) into v_dias_usados
    from public.colaboradores_ferias_lancamentos
   where periodo_id = new.periodo_id
     and status in ('aprovado', 'concluido')
     and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

  if v_dias_usados + new.dias > v_dias_direito then
    raise exception
      'Saldo insuficiente no período aquisitivo: % dias já usados + % novos > % de direito',
      v_dias_usados, new.dias, v_dias_direito;
  end if;

  return new;
end;
$$;

comment on function public.fn_valida_saldo_periodo is
  'Impede aprovar lançamento que estoure o saldo do período aquisitivo (soma de dias aprovados/concluídos nunca pode passar de dias_direito). Bypassado quando saldo_override_rh=true (ver coluna).';
