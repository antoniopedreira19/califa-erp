-- Publiweb como fornecedor nos lançamentos que a tela não edita (pedido do Gustavo, 15/12/2026)
--
-- Depois de ligar pela tela as 2 recorrências ativas do sistema Publi Web e
-- os títulos em aberto delas, faltam: as 2 inativas, os 2 títulos em aberto
-- dessas inativas e os 8 já baixados das quatro.
--
-- Só PREENCHE fornecedor_id vazio; nenhum outro campo muda. Cada título ganha
-- a linha no histórico, em nome de quem cadastrou o fornecedor. Se as
-- contagens não baterem, a migration falha inteira e não grava nada.
-- Mesmo desenho da 20261215900001 (Coelba).

do $$
declare
  v_tenant uuid;
  v_fornecedor uuid;
  v_autor uuid;
  v_recs int;
  v_abertos int;
  v_baixados int;
begin
  select id into strict v_tenant from public.tenants where nome = 'Agência California';

  select id, created_by into strict v_fornecedor, v_autor
    from public.fornecedores
   where tenant_id = v_tenant and nome = 'PUBLIWEB' and status = 'ativo';

  if v_autor is null then
    raise exception 'O cadastro da Publiweb não tem autor para o histórico.';
  end if;

  with alvo as (
    select a.id, a.status
      from public.contas_avulsas a
      join public.contas_avulsas_recorrentes r on r.id = a.recorrente_id
     where a.tenant_id = v_tenant
       and r.tenant_id = v_tenant
       and r.descricao ilike '%publi web%'
       and a.fornecedor_id is null
       and a.status in ('aprovada', 'baixada')
  ), preenchidos as (
    update public.contas_avulsas a
       set fornecedor_id = v_fornecedor
      from alvo
     where a.id = alvo.id and a.fornecedor_id is null
    returning a.id, alvo.status
  ), historico as (
    insert into public.contas_avulsas_historico
      (tenant_id, conta_avulsa_id, campo_alterado, valor_anterior, valor_novo, alterado_por)
    select v_tenant, p.id, 'fornecedor_id', null, v_fornecedor::text, v_autor
      from preenchidos p
    returning 1
  )
  select count(*) filter (where status = 'aprovada'),
         count(*) filter (where status = 'baixada')
    into v_abertos, v_baixados
    from preenchidos;

  update public.contas_avulsas_recorrentes
     set fornecedor_id = v_fornecedor
   where tenant_id = v_tenant
     and descricao ilike '%publi web%'
     and fornecedor_id is null;
  get diagnostics v_recs = row_count;

  if v_recs <> 2 or v_abertos <> 2 or v_baixados <> 8 then
    raise exception 'Contagem inesperada: % recorrências, % em aberto, % baixados (esperado 2, 2 e 8).',
      v_recs, v_abertos, v_baixados;
  end if;
end $$;
