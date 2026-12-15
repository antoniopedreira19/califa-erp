-- EDP SP como fornecedor no título já baixado (pedido do Gustavo, 15/12/2026)
--
-- A recorrência REC-00128 e os 2 títulos em aberto foram ligados pela tela.
-- Falta o AV-00133, já baixado, que a tela não edita.
--
-- Só PREENCHE fornecedor_id vazio, com o fornecedor que a própria recorrência
-- já tem; nenhum outro campo muda. O título ganha a linha no histórico, em nome
-- de quem cadastrou o fornecedor. Se não for exatamente 1 título, a migration
-- falha inteira e não grava nada.

do $$
declare
  v_tenant uuid;
  v_baixados int;
begin
  select id into strict v_tenant from public.tenants where nome = 'Agência California';

  with alvo as (
    select a.id, f.id as fornecedor_id, f.created_by
      from public.contas_avulsas a
      join public.contas_avulsas_recorrentes r on r.id = a.recorrente_id
      join public.fornecedores f on f.id = r.fornecedor_id
     where a.tenant_id = v_tenant
       and r.tenant_id = v_tenant
       and f.tenant_id = v_tenant
       and r.codigo = 'REC-00128'
       and f.nome = 'EDP SP'
       and a.fornecedor_id is null
       and a.status = 'baixada'
  ), preenchidos as (
    update public.contas_avulsas a
       set fornecedor_id = alvo.fornecedor_id
      from alvo
     where a.id = alvo.id and a.fornecedor_id is null
    returning a.id, alvo.fornecedor_id, alvo.created_by
  ), historico as (
    insert into public.contas_avulsas_historico
      (tenant_id, conta_avulsa_id, campo_alterado, valor_anterior, valor_novo, alterado_por)
    select v_tenant, p.id, 'fornecedor_id', null, p.fornecedor_id::text, p.created_by
      from preenchidos p
    returning 1
  )
  select count(*) into v_baixados from preenchidos;

  if v_baixados <> 1 then
    raise exception 'Contagem inesperada: % título(s) baixado(s) da EDP (esperado 1).', v_baixados;
  end if;
end $$;
