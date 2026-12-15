-- Coelba como fornecedor nos lançamentos que faltavam (pedido do Gustavo, 15/12/2026)
--
-- As recorrências ativas da Coelba já foram ligadas ao fornecedor pela tela.
-- Faltam as 10 inativas, os 27 títulos em aberto delas e 1 título já baixado
-- de uma recorrência ativa. A tela não edita recorrência inativa, não edita
-- título baixado e não salva título sem forma de pagamento (24 dos 27).
--
-- Só PREENCHE fornecedor_id vazio: nada que já tenha fornecedor é tocado, e
-- nenhum outro campo muda (valor, forma, vencimento, status e rateio ficam).
-- Cada título ganha a linha no histórico, como a edição pela tela faz.
-- O autor do histórico é quem cadastrou o fornecedor.
--
-- As contagens são conferidas: se o banco mudou desde o levantamento, a
-- migration falha inteira e não grava nada.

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
   where tenant_id = v_tenant and nome = 'NEOENERGIA COELBA' and status = 'ativo';

  if v_autor is null then
    raise exception 'O cadastro da Coelba não tem autor para o histórico.';
  end if;

  with alvo as (
    select a.id, a.status
      from public.contas_avulsas a
      join public.contas_avulsas_recorrentes r on r.id = a.recorrente_id
     where a.tenant_id = v_tenant
       and r.tenant_id = v_tenant
       and r.descricao ilike '%coelba%'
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
     and descricao ilike '%coelba%'
     and fornecedor_id is null;
  get diagnostics v_recs = row_count;

  if v_recs <> 10 or v_abertos <> 27 or v_baixados <> 1 then
    raise exception 'Contagem inesperada: % recorrências, % em aberto, % baixados (esperado 10, 27 e 1).',
      v_recs, v_abertos, v_baixados;
  end if;
end $$;
