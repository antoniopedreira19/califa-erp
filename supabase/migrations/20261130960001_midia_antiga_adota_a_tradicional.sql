-- Decisão 287, revisão de 30/11/2026: o orçamento de Mídia On de antes da
-- escolha da planilha, ainda sem aprovação, segue a regra dos novos.
--
-- Até aqui, o orçamento de Mídia On criado antes da 287 (sem
-- `planilha_midia`) ficava com o planejado livre, e o "Editar" recusava
-- passá-lo para a Mídia Off: gravar "tradicional" nele faria o gatilho
-- `planejado_espelha_orcado` espelhar só as linhas editadas dali em diante,
-- misturando as duas regras. O Tiago decidiu (30/11/2026): os que ainda não
-- foram aprovados usam a regra dos novos, inclusive a troca.
--
-- `adotar_planilha_tradicional_da_midia(orcamento)` grava "tradicional" e
-- faz o planejado de todas as linhas (fora as de save) espelhar o orçado,
-- pelo próprio gatilho. Só age no orçamento de Mídia On sem planilha
-- gravada, sem versão aprovada e sem job vivo (o cancelado não conta);
-- fora disso devolve nulo e não mexe em nada. Os aprovados e os com job
-- ficam como estão (decisão 3 do Tiago, 29/11).
--
-- Quem chama: esta migration, para os que existem hoje (na produção, 5
-- orçamentos, 6 linhas, todas com o planejado em R$ 0,00), e o "Cancelar
-- aprovação" da versão, quando o orçamento volta a não ter aprovação.
--
-- Sobrescreve o planejado das linhas (0 → orçado): confirmado pelo Tiago
-- em 30/11/2026 ("Quanto a 3, eu concordo").

create or replace function public.adotar_planilha_tradicional_da_midia(p_orcamento_id uuid)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_planilha text;
  v_modelo text;
  v_servico uuid;
  v_linhas integer;
begin
  select o.planilha_midia, c.modelo_planilha, o.servico_id
    into v_planilha, v_modelo, v_servico
    from orcamentos o
    join categorias_dominio c on c.id = o.categoria_id
   where o.id = p_orcamento_id
     for update of o;

  if not found or v_planilha is not null or v_modelo is distinct from 'nacional' then
    return null;
  end if;
  -- Só no serviço Mídia (o que tem a categoria da planilha de mídia).
  if not exists (
    select 1 from categorias_dominio c2
     where c2.servico_exclusivo_id = v_servico and c2.modelo_planilha = 'midia_off'
  ) then
    return null;
  end if;
  if exists (
    select 1 from versoes_orcamento
     where orcamento_id = p_orcamento_id and status = 'aprovada'
  ) then
    return null;
  end if;
  if exists (
    select 1 from jobs
     where orcamento_id = p_orcamento_id and status::text <> 'cancelado'
  ) then
    return null;
  end if;

  if exists (
    select 1
      from versoes_orcamento_itens i
      join versoes_orcamento v on v.id = i.versao_orcamento_id
     where v.orcamento_id = p_orcamento_id
       and i.tipo_custo::text not in ('A', 'AR', 'B', 'D')
  ) then
    raise exception 'Na planilha tradicional da mídia, o tipo é A · Direto, A · Repasse, B ou D. Troque o tipo das linhas antes.'
      using errcode = 'check_violation';
  end if;

  update orcamentos set planilha_midia = 'tradicional' where id = p_orcamento_id;

  -- O gatilho `planejado_espelha_orcado` (ramo da tradicional) copia o
  -- orçado para o planejado; a linha em save fica como está.
  update versoes_orcamento_itens i
     set valor_unitario_orcado = i.valor_unitario_orcado
    from versoes_orcamento v
   where v.id = i.versao_orcamento_id
     and v.orcamento_id = p_orcamento_id
     and not i.em_save;
  get diagnostics v_linhas = row_count;
  return v_linhas;
end;
$$;

comment on function public.adotar_planilha_tradicional_da_midia(uuid) is
  'Decisão 287 (revisão de 30/11/2026): o orçamento de Mídia On de antes da escolha da planilha, sem versão aprovada e sem job vivo, passa à planilha tradicional (planejado = orçado). Devolve as linhas espelhadas, ou nulo quando o orçamento não se encaixa.';

revoke all on function public.adotar_planilha_tradicional_da_midia(uuid) from public, anon;
grant execute on function public.adotar_planilha_tradicional_da_midia(uuid) to authenticated;

-- Os que existem hoje.
do $$
declare
  r record;
begin
  for r in
    select o.id
      from orcamentos o
      join categorias_dominio c on c.id = o.categoria_id
     where o.planilha_midia is null
       and c.modelo_planilha = 'nacional'
       and exists (
         select 1 from categorias_dominio c2
          where c2.servico_exclusivo_id = o.servico_id and c2.modelo_planilha = 'midia_off'
       )
  loop
    perform public.adotar_planilha_tradicional_da_midia(r.id);
  end loop;
end;
$$;
