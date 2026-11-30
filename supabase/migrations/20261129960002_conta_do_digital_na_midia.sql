-- =============================================================================
-- Decisão 287, entrega B (Tiago, 26 a 29/11/2026): os meios digitais da
-- Mídia On na planilha de mídia — "Digital · Plataformas" (Meta, Google,
-- TikTok) e "Digital · Programática" —, com a conta "verba + honorários"
-- dos planos de mídia de referência, no lugar do 80/20 dos outros meios:
--
--   nota da plataforma = a verba, inteira (vai toda para a plataforma)
--   veiculado          = nota × (1 − % retido pela plataforma)
--   honorários         = % × base; a base é a NOTA ou o VEICULADO, conforme
--                        a configuração da versão (`comissao_digital_base`)
--   imposto (por fora) = gross-up b/(1 − t) − b, com b = os honorários (tipo
--                        A), a nota + os honorários (tipo B) ou zero
--                        (programática, sempre sem imposto)
--   total da linha     = nota + honorários + imposto
--
-- O % retido fica no CADASTRO do veículo (`veiculos_midia.percentual_retido`:
-- Meta 12,15%; Google e TikTok 0%). A linha herda ao ganhar o veículo e pode
-- ajustar; sem % no cadastro, a célula nasce vazia e, com a comissão sobre o
-- veiculado, a linha trava a aprovação (como a linha sem veículo). Mudar o
-- cadastro vale só para as linhas novas. CPM e CTR só informam (impressões
-- e cliques estimados).
--
-- Para não fazer cada leitor do fechamento (são ~30, no orçamento e no job)
-- procurar o meio do agrupamento, a LINHA carrega a conta dela:
-- `conta_midia` ('plataforma' | 'programatica' | nulo = o 80/20), mantida
-- por gatilho a partir do meio do agrupamento — nas linhas da versão e nas
-- do job (que apontam para o mesmo agrupamento da versão).
--
-- O que esta migration faz:
--   1. colunas novas (todas aditivas, nulas ou com default): a base na
--      versão; conta, % retido, CPM e CTR nas linhas da versão e do job; o
--      % retido no veículo;
--   2. `conta_midia_do_meio` e o gatilho que mantém `conta_midia`, com a
--      trava dos tipos (plataforma: A ou B; programática: A);
--   3. `versao_limites` com a conta do digital (o valor do job e o
--      resultado da regra do Comitê).
-- Nenhuma linha existente muda: não há meio digital de plataforma ou
-- programática gravado hoje (o "Digital · Portais" segue no 80/20).
-- =============================================================================

-- 1. Colunas --------------------------------------------------------------------
alter table public.versoes_orcamento
  add column if not exists comissao_digital_base text not null default 'nota';
alter table public.versoes_orcamento
  drop constraint if exists versoes_orcamento_comissao_digital_base_check;
alter table public.versoes_orcamento
  add constraint versoes_orcamento_comissao_digital_base_check
  check (comissao_digital_base in ('nota', 'veiculado'));
comment on column public.versoes_orcamento.comissao_digital_base is
  'Decisão 287: a base dos honorários nos meios digitais da planilha de mídia (plataformas e programática) — a nota da plataforma (a verba) ou o veiculado (a nota menos o % retido pela plataforma).';

alter table public.versoes_orcamento_itens
  add column if not exists conta_midia text,
  add column if not exists percentual_retido numeric,
  add column if not exists cpm numeric,
  add column if not exists ctr numeric;
alter table public.jobs_itens_orcado
  add column if not exists conta_midia text,
  add column if not exists percentual_retido numeric,
  add column if not exists cpm numeric,
  add column if not exists ctr numeric;

do $$
declare
  t text;
begin
  foreach t in array array['versoes_orcamento_itens', 'jobs_itens_orcado'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_conta_midia_check');
    execute format(
      'alter table public.%I add constraint %I check (conta_midia is null or conta_midia in (''plataforma'', ''programatica''))',
      t, t || '_conta_midia_check');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_digital_numeros_check');
    execute format(
      'alter table public.%I add constraint %I check ((percentual_retido is null or percentual_retido between 0 and 100) and (cpm is null or cpm >= 0) and (ctr is null or ctr between 0 and 100))',
      t, t || '_digital_numeros_check');
  end loop;
end $$;

comment on column public.versoes_orcamento_itens.conta_midia is
  'Decisão 287: a conta da linha na planilha de mídia — ''plataforma'' ou ''programatica'' (verba + honorários) e nulo (80/20). Mantida pelo gatilho a partir do meio do agrupamento.';
comment on column public.versoes_orcamento_itens.percentual_retido is
  'Decisão 287: o % que a plataforma retém da verba nesta linha (herdado do cadastro do veículo; nulo = sem %).';
comment on column public.versoes_orcamento_itens.cpm is
  'Decisão 287: CPM da linha digital, em R$ — só informa (impressões estimadas).';
comment on column public.versoes_orcamento_itens.ctr is
  'Decisão 287: CTR da linha digital, em % — só informa (cliques estimados).';
comment on column public.jobs_itens_orcado.conta_midia is
  'Decisão 287: a conta da linha na planilha de mídia (ver versoes_orcamento_itens.conta_midia).';
comment on column public.jobs_itens_orcado.percentual_retido is
  'Decisão 287: o % retido pela plataforma, copiado da versão.';

alter table public.veiculos_midia
  add column if not exists percentual_retido numeric;
alter table public.veiculos_midia
  drop constraint if exists veiculos_midia_percentual_retido_check;
alter table public.veiculos_midia
  add constraint veiculos_midia_percentual_retido_check
  check (percentual_retido is null or percentual_retido between 0 and 100);
comment on column public.veiculos_midia.percentual_retido is
  'Decisão 287: o % que a plataforma digital retém da verba (Meta 12,15%; Google e TikTok 0%). As linhas novas da planilha herdam; nulo = sem %.';

-- 2. A conta da linha pelo meio ------------------------------------------------
create or replace function public.conta_midia_do_meio(p_meio text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_meio
           when 'Digital · Plataformas' then 'plataforma'
           when 'Digital · Programática' then 'programatica'
           else null
         end
$$;

comment on function public.conta_midia_do_meio(text) is
  'Decisão 287: a conta de uma linha da planilha de mídia pelo meio — ''plataforma'', ''programatica'' ou nulo (80/20).';

revoke all on function public.conta_midia_do_meio(text) from public, anon;
grant execute on function public.conta_midia_do_meio(text) to authenticated;

create or replace function public.item_conta_da_midia()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_meio text;
begin
  if new.grupo_id is null then
    new.conta_midia := null;
  else
    select g.meio into v_meio from versoes_orcamento_grupos g where g.id = new.grupo_id;
    new.conta_midia := public.conta_midia_do_meio(v_meio);
  end if;

  if new.conta_midia = 'plataforma' and new.tipo_custo::text not in ('A', 'B') then
    raise exception 'Nas plataformas digitais o tipo é A · Direto ou B.'
      using errcode = 'check_violation';
  end if;
  if new.conta_midia = 'programatica' and new.tipo_custo::text <> 'A' then
    raise exception 'Na programática o tipo é A · Direto.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_item_conta_da_midia on public.versoes_orcamento_itens;
create trigger trg_item_conta_da_midia
  before insert or update of grupo_id, tipo_custo on public.versoes_orcamento_itens
  for each row execute function public.item_conta_da_midia();

drop trigger if exists trg_item_conta_da_midia_job on public.jobs_itens_orcado;
create trigger trg_item_conta_da_midia_job
  before insert or update of grupo_id, tipo_custo on public.jobs_itens_orcado
  for each row execute function public.item_conta_da_midia();

-- 3. versao_limites com a conta do digital ---------------------------------------
create or replace function public.versao_limites(p_versao_id uuid)
returns table(itens_acima integer, resultado_geral numeric, valor_job numeric)
language plpgsql
stable security definer
set search_path = public, pg_temp
as $function$
declare
  v_versao public.versoes_orcamento;
  v_modelo text;
  v_planejado numeric;
  v_principal numeric;
  v_base_honorarios numeric;
  v_base_imposto numeric;
  v_honorarios numeric;
  v_int_taxes numeric := 0;
  v_imposto numeric;
  v_transacao numeric := 0;
  v_valor_job numeric;
  v_negociado numeric;
  v_veiculo numeric;
  v_t numeric;
begin
  select * into v_versao from public.versoes_orcamento where id = p_versao_id;
  if not found then return; end if;

  select public.modelo_efetivo_da_planilha(o.planilha_midia, c.modelo_planilha) into v_modelo
    from public.orcamentos o
    left join public.categorias_dominio c on c.id = o.categoria_id
   where o.id = v_versao.orcamento_id and o.tenant_id = v_versao.tenant_id;

  select coalesce(count(*) filter (where total_planejado - total_orcado > 0.005), 0)::int,
         coalesce(sum(total_planejado), 0),
         coalesce(sum(total_orcado) filter (where not em_save and tipo_custo <> 'D'), 0),
         coalesce(sum(total_orcado) filter (where not em_save and tipo_custo not in ('C', 'FI')), 0),
         coalesce(sum(total_orcado) filter (where not em_save and tipo_custo in ('B', 'C')), 0),
         coalesce(sum(total_orcado), 0)
    into itens_acima, v_planejado, v_principal, v_base_honorarios, v_base_imposto, v_negociado
    from public.versoes_orcamento_itens
   where versao_orcamento_id = v_versao.id and tenant_id = v_versao.tenant_id;

  if v_modelo = 'midia_off' then
    -- Decisão 287: o 80/20 nas linhas de sempre e "verba + honorários" nas
    -- digitais — a mesma conta de `lib/calculos/midia-off.ts`.
    v_t := greatest(0, least(99.99, coalesce(v_versao.percentual_imposto, 0))) / 100;
    select
      coalesce(sum(x.total), 0),
      coalesce(sum(x.imposto), 0),
      coalesce(sum(x.nota), 0)
      into v_valor_job, v_imposto, v_veiculo
      from (
        select
          case when i.conta_midia is null then
            n * coalesce(v_versao.percentual_veiculo, 80) / 100 + h
          else n + h + imp end as total,
          case when i.conta_midia is null then h * v_t else imp end as imposto,
          case when i.conta_midia is null then n * coalesce(v_versao.percentual_veiculo, 80) / 100 else n end as nota
        from public.versoes_orcamento_itens i
        cross join lateral (select coalesce(i.total_orcado, 0) as n) a
        cross join lateral (
          select case
                   when i.conta_midia is null then
                     (case when v_versao.base_honorarios = 'liquido'
                           then n * coalesce(v_versao.percentual_veiculo, 80) / 100
                           else n end) * coalesce(v_versao.percentual_honorarios, 0) / 100
                   else
                     (case when v_versao.comissao_digital_base = 'veiculado' and i.percentual_retido is not null
                           then n * (1 - i.percentual_retido / 100)
                           else n end) * coalesce(v_versao.percentual_honorarios, 0) / 100
                 end as h
        ) b
        cross join lateral (
          select case
                   when i.conta_midia = 'plataforma' and i.tipo_custo = 'B' then (n + h) / (1 - v_t) - (n + h)
                   when i.conta_midia = 'plataforma' then h / (1 - v_t) - h
                   else 0
                 end as imp
        ) c
       where i.versao_orcamento_id = v_versao.id and i.tenant_id = v_versao.tenant_id
      ) x;
    v_planejado := v_veiculo;
  else
    v_honorarios := v_base_honorarios * coalesce(v_versao.percentual_honorarios, 0) / 100;
    if v_modelo = 'internacional' then
      v_int_taxes := (v_base_imposto + v_honorarios) * greatest(0, least(99.99, coalesce(v_versao.percentual_int_taxes, 0)))
             / (100 - greatest(0, least(99.99, coalesce(v_versao.percentual_int_taxes, 0))));
      v_transacao := coalesce(v_versao.int_transaction_costs, 0);
    end if;
    v_imposto := (v_base_imposto + v_honorarios + v_int_taxes) * greatest(0, least(99.99, coalesce(v_versao.percentual_imposto, 0)))
           / (100 - greatest(0, least(99.99, coalesce(v_versao.percentual_imposto, 0))));
    v_valor_job := v_principal + v_honorarios + v_int_taxes + v_imposto + v_transacao;
    v_imposto := v_imposto + v_int_taxes + v_transacao;
  end if;

  valor_job := round(v_valor_job, 2);
  resultado_geral := case
    when v_modelo is distinct from 'midia_off' and v_planejado <= 0 then null
    when v_valor_job > 0 then (v_valor_job - v_imposto - v_planejado) / v_valor_job * 100
    else null end;
  return next;
end;
$function$;
