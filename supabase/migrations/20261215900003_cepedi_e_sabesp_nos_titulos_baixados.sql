-- CEPEDI e Sabesp como fornecedor nos títulos já baixados (pedido do Gustavo, 15/12/2026)
--
-- As 5 recorrências (todas ativas) e os 11 títulos em aberto foram ligados
-- pela tela. Faltam 3 títulos baixados, que a tela não edita.
--
-- Só PREENCHE fornecedor_id vazio, com o fornecedor que a própria recorrência
-- do título já tem; nenhum outro campo muda. Cada título ganha a linha no
-- histórico, em nome de quem cadastrou o fornecedor. Se as contagens não
-- baterem, a migration falha inteira e não grava nada.

do $$
declare
  v_tenant uuid;
  v_cepedi int;
  v_sabesp int;
begin
  select id into strict v_tenant from public.tenants where nome = 'Agência California';

  with alvo as (
    select a.id, f.id as fornecedor_id, f.nome, f.created_by
      from public.contas_avulsas a
      join public.contas_avulsas_recorrentes r on r.id = a.recorrente_id
      join public.fornecedores f on f.id = r.fornecedor_id
     where a.tenant_id = v_tenant
       and r.tenant_id = v_tenant
       and f.tenant_id = v_tenant
       and a.fornecedor_id is null
       and a.status = 'baixada'
       and ((f.nome = 'CEPEDI' and r.descricao ilike '%cepedi%')
         or (f.nome = 'SABESP' and r.descricao ilike '%sabesp%'))
  ), preenchidos as (
    update public.contas_avulsas a
       set fornecedor_id = alvo.fornecedor_id
      from alvo
     where a.id = alvo.id and a.fornecedor_id is null
    returning a.id, alvo.fornecedor_id, alvo.nome, alvo.created_by
  ), historico as (
    insert into public.contas_avulsas_historico
      (tenant_id, conta_avulsa_id, campo_alterado, valor_anterior, valor_novo, alterado_por)
    select v_tenant, p.id, 'fornecedor_id', null, p.fornecedor_id::text, p.created_by
      from preenchidos p
    returning 1
  )
  select count(*) filter (where nome = 'CEPEDI'),
         count(*) filter (where nome = 'SABESP')
    into v_cepedi, v_sabesp
    from preenchidos;

  if v_cepedi <> 2 or v_sabesp <> 1 then
    raise exception 'Contagem inesperada: % do CEPEDI e % da Sabesp (esperado 2 e 1).', v_cepedi, v_sabesp;
  end if;
end $$;
