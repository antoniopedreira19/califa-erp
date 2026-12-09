-- Migration: valor do plano direto no beneficiário (snapshot)
-- Spec: docs/modulos/rh/16-beneficios-socios.md
--
-- Simplifica o fluxo dos sócios: valor do plano por pessoa vira coluna direta
-- em socios_beneficiarios, sem a camada de lançamento mensal. É snapshot fixo
-- pra visualização (não há CRUD pelo app).
-- socios_beneficios_mensais fica ociosa no banco; se precisar tracking mensal
-- no futuro, é só reativar.
-- Zero mudança destrutiva: 3 colunas novas, nullable, + 1 check constraint.

begin;

alter table public.socios_beneficiarios
  add column if not exists plano_nome    text,
  add column if not exists premio_base   numeric(12,2),
  add column if not exists valor_cobrado numeric(12,2);

alter table public.socios_beneficiarios
  add constraint sb_valores_nao_negativos
  check (
    (premio_base is null or premio_base >= 0)
    and (valor_cobrado is null or valor_cobrado >= 0)
  );

comment on column public.socios_beneficiarios.plano_nome is
  'Nome livre do plano (ex: SulAmerica 50618-EXECUTIVO). Snapshot pra exibição.';
comment on column public.socios_beneficiarios.premio_base is
  'Valor base do plano, em reais. Snapshot pra exibição. Nullable enquanto não lançado.';
comment on column public.socios_beneficiarios.valor_cobrado is
  'Valor efetivamente faturado pela operadora. É o número que vira total a abater. Nullable.';

commit;
