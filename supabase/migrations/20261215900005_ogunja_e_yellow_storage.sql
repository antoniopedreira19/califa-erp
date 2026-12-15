-- Ogunjá e Yellow Self Storage no que a tela não edita (pedido do Gustavo, 15/12/2026)
--
-- As recorrências ativas (REC-00007 e REC-00118) e os 2 títulos em aberto foram
-- ligados pela tela. Faltam 3 títulos baixados (2 da Ogunjá, 1 da Yellow) e a
-- REC-00011, inativa e sem títulos, também da Ogunjá.
--
-- Só PREENCHE fornecedor_id vazio; nenhum outro campo muda. Cada título ganha a
-- linha no histórico, em nome de quem cadastrou o fornecedor. Se as contagens
-- não baterem, a migration falha inteira e não grava nada.

do $$
declare
  v_tenant uuid;
  v_ogunja uuid;
  v_tit_ogunja int;
  v_tit_yellow int;
  v_recs int;
begin
  select id into strict v_tenant from public.tenants where nome = 'Agência California';
  select id into strict v_ogunja from public.fornecedores
   where tenant_id = v_tenant and nome = 'OGUNJA SELF STORAGE LTDA';

  with alvo as (
    select a.id, r.codigo, f.id as fornecedor_id, f.created_by
      from public.contas_avulsas a
      join public.contas_avulsas_recorrentes r on r.id = a.recorrente_id
      join public.fornecedores f on f.id = r.fornecedor_id
     where a.tenant_id = v_tenant
       and r.tenant_id = v_tenant
       and f.tenant_id = v_tenant
       and a.fornecedor_id is null
       and a.status = 'baixada'
       and ((r.codigo = 'REC-00007' and f.id = v_ogunja)
         or (r.codigo = 'REC-00118' and f.nome = 'YELLOW SELF STORAGE'))
  ), preenchidos as (
    update public.contas_avulsas a
       set fornecedor_id = alvo.fornecedor_id
      from alvo
     where a.id = alvo.id and a.fornecedor_id is null
    returning a.id, alvo.codigo, alvo.fornecedor_id, alvo.created_by
  ), historico as (
    insert into public.contas_avulsas_historico
      (tenant_id, conta_avulsa_id, campo_alterado, valor_anterior, valor_novo, alterado_por)
    select v_tenant, p.id, 'fornecedor_id', null, p.fornecedor_id::text, p.created_by
      from preenchidos p
    returning 1
  )
  select count(*) filter (where codigo = 'REC-00007'),
         count(*) filter (where codigo = 'REC-00118')
    into v_tit_ogunja, v_tit_yellow
    from preenchidos;

  update public.contas_avulsas_recorrentes
     set fornecedor_id = v_ogunja
   where tenant_id = v_tenant
     and codigo = 'REC-00011'
     and descricao ilike '%ogunja%'
     and fornecedor_id is null;
  get diagnostics v_recs = row_count;

  if v_tit_ogunja <> 2 or v_tit_yellow <> 1 or v_recs <> 1 then
    raise exception 'Contagem inesperada: % título(s) da Ogunjá, % da Yellow e % recorrência(s) (esperado 2, 1 e 1).',
      v_tit_ogunja, v_tit_yellow, v_recs;
  end if;
end $$;
