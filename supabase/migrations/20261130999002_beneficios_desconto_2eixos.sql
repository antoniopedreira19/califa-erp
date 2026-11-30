-- Substitui o regime_desconto (enum de 3 valores) por 2 eixos independentes:
--   - desconto_titular_em: pj | clt
--   - desconto_deps_em:    pj | clt
--
-- Vantagem: 4 combinacoes orthogonais em vez de 3 valores hard-coded. O caso
-- novo (titular PJ + deps CLT), raro mas possivel, passa a ser representavel
-- sem migration. A UI fica tambem mais clara: cada eixo e um Select
-- independente ("Titular descontado em X" + "Dependentes em Y").
--
-- Mapeamento do backfill a partir do regime_desconto atual:
--   pj                           -> titular=pj  / deps=pj
--   clt                          -> titular=clt / deps=clt
--   split_titular_clt_deps_pj    -> titular=clt / deps=pj
--
-- Depois do backfill:
--   - regime_desconto e DROPPADA de colaborador_beneficio
--   - trigger fn_cb_regime_desconto_default e DROPPADA (novo trigger copia
--     os 2 eixos com base em colaboradores.beneficios_descontam_em)
--   - fn_beneficios_custo_mensal e fn_beneficios_calcular_fechamento passam
--     a somar valor_colaborador_folha_pj pelos 2 eixos.
--
-- Nao mexe em snapshots historicos: beneficio_fechamento_linha mantem o
-- valor_colaborador_folha_pj ja congelado.

begin;

-- =============================================================================
-- 1. Enum novo (binario pj/clt)
-- =============================================================================
create type public.folha_desconto_lado as enum ('pj','clt');

-- =============================================================================
-- 2. Novas colunas no vinculo
-- =============================================================================
alter table public.colaborador_beneficio
  add column desconto_titular_em public.folha_desconto_lado,
  add column desconto_deps_em    public.folha_desconto_lado;

-- =============================================================================
-- 3. Backfill a partir de regime_desconto
-- =============================================================================
update public.colaborador_beneficio
   set desconto_titular_em = case regime_desconto
         when 'pj'                        then 'pj'::public.folha_desconto_lado
         when 'clt'                       then 'clt'::public.folha_desconto_lado
         when 'split_titular_clt_deps_pj' then 'clt'::public.folha_desconto_lado
       end,
       desconto_deps_em    = case regime_desconto
         when 'pj'                        then 'pj'::public.folha_desconto_lado
         when 'clt'                       then 'clt'::public.folha_desconto_lado
         when 'split_titular_clt_deps_pj' then 'pj'::public.folha_desconto_lado
       end
 where desconto_titular_em is null or desconto_deps_em is null;

alter table public.colaborador_beneficio
  alter column desconto_titular_em set not null,
  alter column desconto_deps_em    set not null,
  alter column desconto_titular_em set default 'pj',
  alter column desconto_deps_em    set default 'pj';

comment on column public.colaborador_beneficio.desconto_titular_em is
  'Em qual folha a parte do TITULAR desconta: pj=folha PJ do sistema; clt=contabilidade externa (sistema nao desconta).';
comment on column public.colaborador_beneficio.desconto_deps_em is
  'Em qual folha a parte dos DEPENDENTES desconta: pj=folha PJ do sistema; clt=contabilidade externa.';

-- =============================================================================
-- 4. Drop do modelo antigo (coluna + trigger)
-- =============================================================================
drop trigger if exists trg_cb_regime_desconto_default on public.colaborador_beneficio;
drop function if exists public.fn_cb_regime_desconto_default();

alter table public.colaborador_beneficio drop column regime_desconto;

-- =============================================================================
-- 5. Novo trigger de default no INSERT: herda do colaborador
--    (colaboradores.beneficios_descontam_em) convertendo para os 2 eixos.
-- =============================================================================
create or replace function public.fn_cb_desconto_eixos_default()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_base public.beneficios_descontam_em;
begin
  if new.desconto_titular_em is null or new.desconto_deps_em is null then
    select c.beneficios_descontam_em into v_base
      from public.colaboradores c where c.id = new.colaborador_id;

    if new.desconto_titular_em is null then
      new.desconto_titular_em := case v_base
        when 'pj'                        then 'pj'::public.folha_desconto_lado
        when 'clt'                       then 'clt'::public.folha_desconto_lado
        when 'split_titular_clt_deps_pj' then 'clt'::public.folha_desconto_lado
        else 'pj'::public.folha_desconto_lado
      end;
    end if;
    if new.desconto_deps_em is null then
      new.desconto_deps_em := case v_base
        when 'pj'                        then 'pj'::public.folha_desconto_lado
        when 'clt'                       then 'clt'::public.folha_desconto_lado
        when 'split_titular_clt_deps_pj' then 'pj'::public.folha_desconto_lado
        else 'pj'::public.folha_desconto_lado
      end;
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_cb_desconto_eixos_default
  before insert on public.colaborador_beneficio
  for each row execute function public.fn_cb_desconto_eixos_default();

commit;
