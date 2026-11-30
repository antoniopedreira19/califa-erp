-- =============================================================================
-- Decisão 287, entrega A (Tiago, 25 a 29/11/2026): no serviço Mídia, a
-- planilha é escolhida no orçamento — a de mídia ou a tradicional —, para a
-- Mídia On e para a Mídia Off.
--
-- Até aqui o modelo da planilha vinha só da CATEGORIA (decisão 072): Mídia
-- Off = `midia_off`, Mídia On = `nacional`. Agora:
--
--   orcamentos.planilha_midia = 'midia'       → planilha de mídia (`midia_off`)
--   orcamentos.planilha_midia = 'tradicional' → planilha tradicional (`nacional`)
--   orcamentos.planilha_midia = null          → a da categoria, como sempre
--
-- O nulo é o orçamento de antes e o de outro serviço: nada existente muda
-- (o Tiago, 29/11: "aplicar só aos novos"). Os 10 orçamentos de Mídia On de
-- hoje seguem na tradicional com o planejado livre, e os de Mídia Off na de
-- mídia. A coluna só é gravada pelo formulário do orçamento (escolha no
-- novo; troca na edição).
--
-- O que esta migration faz:
--   1. a coluna, com o CHECK dos dois valores;
--   2. `modelo_efetivo_da_planilha`, a regra acima numa função SQL
--      imutável (inlinável), para o banco e para quem lê pelo SQL;
--   3. as três funções e a view que decidiam "é de mídia?" pela categoria
--      passam a decidir pelo modelo efetivo: `versao_limites`,
--      `versoes_orcamento_meses_mesmo_trimestre`,
--      `registrar_alteracao_da_midia` e `vw_job_rentabilidade` (trocas
--      pontuais no texto atual, cada trecho uma vez só — senão a migration
--      para sem mudar nada; as colunas da view não mudam);
--   4. decisão 3 do Tiago: na planilha TRADICIONAL da mídia o planejado é
--      o orçado, travado, como no Interno — no orçamento e no job —, e os
--      tipos são só A, A · Repasse, B e D. O trigger
--      `planejado_espelha_orcado` (o do Interno) ganha esse ramo; linha em
--      save segue sem custo (decisão 028 §9);
--   5. `trocar_planilha_da_midia`: a troca na edição (decisão 4 do Tiago:
--      só sem versão aprovada e sem job). Apaga itens, agrupamentos e meses
--      de TODAS as versões e grava a planilha nova; na de mídia, as versões
--      ganham os meses do período. A tela pede a confirmação quando há
--      itens.
--
-- Fica de fora (entregas B e C): a conta do digital (plataformas e
-- programática) na planilha de mídia e no job.
-- =============================================================================

-- 1. A coluna ------------------------------------------------------------------
alter table public.orcamentos
  add column if not exists planilha_midia text;

alter table public.orcamentos
  drop constraint if exists orcamentos_planilha_midia_check;
alter table public.orcamentos
  add constraint orcamentos_planilha_midia_check
  check (planilha_midia is null or planilha_midia in ('midia', 'tradicional'));

comment on column public.orcamentos.planilha_midia is
  'Decisão 287: no serviço Mídia, a planilha escolhida — ''midia'' (planilha de mídia, modelo midia_off) ou ''tradicional'' (modelo nacional). Nulo: o modelo da categoria (orçamentos de antes e de outros serviços).';

-- 2. O modelo efetivo -----------------------------------------------------------
create or replace function public.modelo_efetivo_da_planilha(
  p_planilha_midia text,
  p_modelo_categoria public.categoria_modelo_planilha
)
returns public.categoria_modelo_planilha
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_planilha_midia
           when 'midia' then 'midia_off'::public.categoria_modelo_planilha
           when 'tradicional' then 'nacional'::public.categoria_modelo_planilha
           else p_modelo_categoria
         end
$$;

comment on function public.modelo_efetivo_da_planilha(text, public.categoria_modelo_planilha) is
  'Decisão 287: o modelo da planilha de um orçamento — a escolha do serviço Mídia (orcamentos.planilha_midia) e, sem ela, o da categoria.';

revoke all on function public.modelo_efetivo_da_planilha(text, public.categoria_modelo_planilha) from public, anon;
grant execute on function public.modelo_efetivo_da_planilha(text, public.categoria_modelo_planilha) to authenticated;

-- 3. Quem decidia pela categoria passa a decidir pelo modelo efetivo -----------
create function pg_temp.troca_unica(texto text, antigo text, novo text)
returns text
language plpgsql
as $f$
declare
  n integer := (length(texto) - length(replace(texto, antigo, ''))) / length(antigo);
begin
  if n <> 1 then
    raise exception 'Trecho esperado uma vez, achado % vezes: %', n, left(antigo, 120);
  end if;
  return replace(texto, antigo, novo);
end $f$;

do $$
declare
  f text;
begin
  -- versao_limites (Comitê e limites da aprovação).
  f := pg_get_functiondef('public.versao_limites'::regproc);
  f := pg_temp.troca_unica(f,
    'select c.modelo_planilha into v_modelo',
    'select public.modelo_efetivo_da_planilha(o.planilha_midia, c.modelo_planilha) into v_modelo');
  execute f;

  -- Os meses da mídia não ficam presos ao trimestre.
  f := pg_get_functiondef('public.versoes_orcamento_meses_mesmo_trimestre'::regproc);
  f := pg_temp.troca_unica(f,
    'and c.modelo_planilha = ''midia_off''',
    'and public.modelo_efetivo_da_planilha(o.planilha_midia, c.modelo_planilha) = ''midia_off''');
  execute f;

  -- Encerrar antes e estender: só o job na planilha de mídia.
  f := pg_get_functiondef('public.registrar_alteracao_da_midia'::regproc);
  f := pg_temp.troca_unica(f,
    'j.versao_orcamento_aprovada_id, c.modelo_planilha',
    'j.versao_orcamento_aprovada_id, public.modelo_efetivo_da_planilha(o.planilha_midia, c.modelo_planilha) as modelo_planilha');
  execute f;
end $$;

do $$
declare
  v text := pg_get_viewdef('public.vw_job_rentabilidade'::regclass);
begin
  v := pg_temp.troca_unica(v,
    '(cat.modelo_planilha = ''midia_off''::categoria_modelo_planilha) AS midia,',
    '(modelo_efetivo_da_planilha(orc.planilha_midia, cat.modelo_planilha) = ''midia_off''::categoria_modelo_planilha) AS midia,');
  v := pg_temp.troca_unica(v,
    'COALESCE(((cat.modelo_planilha = ''midia_off''::categoria_modelo_planilha) AND',
    'COALESCE(((modelo_efetivo_da_planilha(orc.planilha_midia, cat.modelo_planilha) = ''midia_off''::categoria_modelo_planilha) AND');
  execute 'create or replace view public.vw_job_rentabilidade with (security_invoker = true) as ' || v;
end $$;

-- 4. Tradicional da mídia: o planejado é o orçado ------------------------------
create or replace function public.planejado_espelha_orcado()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_interno boolean;
  v_planilha text;
begin
  -- Dois IFs, e não um com AND: PL/pgSQL prepara a expressão inteira
  -- antes de avaliar o AND, e `new.job_id` não existe em
  -- `versoes_orcamento_itens`.
  if tg_table_name = 'jobs_itens_orcado' then
    if exists (select 1 from jobs j where j.id = new.job_id and j.de_pagamentos) then
      if new.em_save or coalesce(new.save_consumido, 0) > 0 then
        raise exception 'O job de pagamentos não usa save.'
          using errcode = 'check_violation';
      end if;
      new.tipo_custo            := 'FI';
      new.valor_unitario_orcado := 0;
      return new;
    end if;
  end if;

  if tg_table_name = 'versoes_orcamento_itens' then
    select public.orcamento_de_investimento_interno(v.orcamento_id), o.planilha_midia
      into v_interno, v_planilha
      from versoes_orcamento v
      join orcamentos o on o.id = v.orcamento_id
     where v.id = new.versao_orcamento_id;
  else
    select public.orcamento_de_investimento_interno(j.orcamento_id), o.planilha_midia
      into v_interno, v_planilha
      from jobs j
      left join orcamentos o on o.id = j.orcamento_id
     where j.id = new.job_id;
  end if;

  if coalesce(v_interno, false) then
    if new.em_save or coalesce(new.save_consumido, 0) > 0 then
      raise exception 'O serviço Interno não usa save: é investimento da California, sem crédito de cliente a gerar ou consumir.'
        using errcode = 'check_violation';
    end if;
    new.tipo_custo               := 'FI';
    new.valor_unitario_planejado := coalesce(new.valor_unitario_orcado, 0);
    new.quantidade_planejada     := coalesce(new.quantidade_orcada, 0);
    new.dias_meses_planejado     := coalesce(new.dias_meses_orcado, 0);
    return new;
  end if;

  -- Decisão 287 (decisão 3 do Tiago, 29/11/2026): a planilha tradicional
  -- da mídia tem o planejado igual ao orçado, como o Interno, e só os tipos
  -- A, A · Repasse, B e D.
  if v_planilha = 'tradicional' then
    if new.tipo_custo::text not in ('A', 'AR', 'B', 'D') then
      raise exception 'Na planilha tradicional da mídia, o tipo é A · Direto, A · Repasse, B ou D.'
        using errcode = 'check_violation';
    end if;
    if not new.em_save then
      new.valor_unitario_planejado := coalesce(new.valor_unitario_orcado, 0);
      new.quantidade_planejada     := coalesce(new.quantidade_orcada, 0);
      new.dias_meses_planejado     := coalesce(new.dias_meses_orcado, 0);
    end if;
  end if;

  -- Linha em save não tem custo neste projeto: o serviço não acontece
  -- aqui, então não há fornecedor a pagar (decisão 028 §9).
  if new.em_save then
    new.valor_unitario_planejado := 0;
    new.quantidade_planejada     := 0;
    new.dias_meses_planejado     := 0;
  end if;
  return new;
end;
$$;

-- 5. A troca da planilha na edição ---------------------------------------------
create or replace function public.trocar_planilha_da_midia(
  p_orcamento_id uuid,
  p_planilha text,
  p_meses date[]
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_tenant uuid;
  v record;
  m date;
begin
  if p_planilha is null or p_planilha not in ('midia', 'tradicional') then
    raise exception 'Escolha a planilha de mídia ou a tradicional.'
      using errcode = 'check_violation';
  end if;

  select tenant_id into v_tenant from orcamentos where id = p_orcamento_id for update;
  if v_tenant is null then
    raise exception 'Orçamento não encontrado.' using errcode = 'no_data_found';
  end if;

  -- Decisão 4 do Tiago: só enquanto não houver versão aprovada nem job.
  if exists (select 1 from jobs where orcamento_id = p_orcamento_id) then
    raise exception 'Este orçamento já tem job: a planilha não muda mais.'
      using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from versoes_orcamento
     where orcamento_id = p_orcamento_id and status = 'aprovada'
  ) then
    raise exception 'Com versão aprovada, a planilha não muda.'
      using errcode = 'check_violation';
  end if;
  if p_planilha = 'midia' and coalesce(array_length(p_meses, 1), 0) = 0 then
    raise exception 'A planilha de mídia precisa dos meses do período.'
      using errcode = 'check_violation';
  end if;

  -- A planilha nova vale antes dos meses: o trigger do trimestre lê o
  -- modelo efetivo.
  update orcamentos set planilha_midia = p_planilha where id = p_orcamento_id;

  for v in select id from versoes_orcamento where orcamento_id = p_orcamento_id loop
    delete from versoes_orcamento_itens where versao_orcamento_id = v.id;
    delete from versoes_orcamento_grupos where versao_orcamento_id = v.id;
    delete from versoes_orcamento_meses where versao_orcamento_id = v.id;
    if p_planilha = 'midia' then
      for m in select distinct date_trunc('month', x)::date from unnest(p_meses) as x order by 1 loop
        insert into versoes_orcamento_meses (tenant_id, versao_orcamento_id, mes, created_by)
        values (v_tenant, v.id, m, auth.uid());
      end loop;
    end if;
  end loop;
end;
$$;

comment on function public.trocar_planilha_da_midia(uuid, text, date[]) is
  'Decisão 287: troca a planilha do orçamento de Mídia (de mídia ↔ tradicional). Só sem versão aprovada e sem job. Apaga itens, agrupamentos e meses de todas as versões; na de mídia, cria os meses do período.';

revoke all on function public.trocar_planilha_da_midia(uuid, text, date[]) from public, anon;
grant execute on function public.trocar_planilha_da_midia(uuid, text, date[]) to authenticated;
