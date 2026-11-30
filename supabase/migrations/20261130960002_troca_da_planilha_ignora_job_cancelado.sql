-- Decisão 287, revisão de 30/11/2026: o job cancelado não barra a troca da
-- planilha.
--
-- `trocar_planilha_da_midia` recusava o orçamento com qualquer job, mesmo
-- cancelado. O Tiago decidiu (30/11/2026): "Se o job foi cancelado, ele
-- não importa." A troca passa a olhar só o job vivo (status diferente de
-- 'cancelado'), como já faz `adotar_planilha_tradicional_da_midia`. A versão
-- aprovada continua barrando.
--
-- O job cancelado não entra nos relatórios (`vw_job_rentabilidade` o
-- exclui), e o próximo envio cria um job novo: a troca não mexe em nada
-- dele. Só a função muda; nenhum dado é tocado.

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

  -- Decisão 4 do Tiago: só enquanto não houver versão aprovada nem job
  -- vivo; o job cancelado não conta (revisão de 30/11/2026).
  if exists (
    select 1 from jobs
     where orcamento_id = p_orcamento_id and status::text <> 'cancelado'
  ) then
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
  'Decisão 287: troca a planilha do orçamento de Mídia (de mídia ↔ tradicional). Só sem versão aprovada e sem job vivo (o cancelado não conta, revisão de 30/11/2026). Apaga itens, agrupamentos e meses de todas as versões; na de mídia, cria os meses do período.';

revoke all on function public.trocar_planilha_da_midia(uuid, text, date[]) from public, anon;
grant execute on function public.trocar_planilha_da_midia(uuid, text, date[]) to authenticated;
