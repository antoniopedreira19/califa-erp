-- =============================================================================
-- 20261214880001 — Conciliação na mão das pernas de transferência nas contas
-- de aplicação (pedido do Tiago, 14/12/2026)
-- =============================================================================
-- O financeiro não consegue o OFX da Santander ContaMax (California e
-- GoCrazy) nem da BB Rende Fácil California, nem pelo aplicativo do banco. O
-- Tiago decidiu: essas contas se conciliam na mão (decisão 299, o duplo
-- clique da aba Movimentação), conferindo pela planilha do financeiro
-- ("Fin. Conta Califórnia (12)", carga de 13/12).
--
-- Todo lançamento dessas três contas é perna de transferência entre contas
-- (TR-xxxxx). A planilha não tem aba dessas contas: ela registra cada
-- aplicação e resgate na conta corrente (California Santander, Santander
-- GoCrazy, BB California), e é ali que a outra perna da transferência está
-- ligada à linha do extrato do banco. Critério, perna a perna:
--   * conta = uma das três, e data a partir do início da conta no sistema
--     (03/11/2026; o que é de antes fica fora, como na Movimentação);
--   * a OUTRA perna da mesma transferência está ligada ao extrato;
--   * esta perna não está ligada ao extrato nem já conciliada na mão;
--   * a conta não tem período de conciliação fechado.
-- Na consulta de 14/12 isso deu 66 pernas: 25 da ContaMax California, 24 da
-- ContaMax GoCrazy e 17 da Rende Fácil.
--
-- Grava o mesmo que `conciliar_na_mao` grava (a linha em
-- `conciliacoes_manuais` e o evento `lancamento.conciliado_na_mao`), em nome
-- do Tiago, que pediu. A função não serve aqui porque exige a sessão do
-- usuário (auth.uid()). O metadata marca a origem deste acerto. Desfaz pelo
-- duplo clique na Movimentação, como qualquer conciliação na mão.
--
-- Mudança ADITIVA: só insere. Nenhuma linha existente muda.
-- =============================================================================

do $$
declare
  v_tiago  constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2';
  v_n      int;
begin
  create temporary table _pernas on commit drop as
  select l.id, l.tenant_id, l.conta_bancaria_id
    from public.lancamentos_financeiros l
    join public.contas_bancarias c on c.id = l.conta_bancaria_id
    join public.tenants t on t.id = l.tenant_id
   where t.nome = 'Agência California'
     and c.nome in ('Santander ContaMax California', 'Santander ContaMax GoCrazy', 'BB Rende Fácil California')
     and l.origem in ('transferencia_saida', 'transferencia_entrada')
     and l.data_movimento >= c.saldo_inicial_data
     and l.extrato_linha_id is null
     and exists (
       select 1 from public.lancamentos_financeiros o
        where o.transferencia_id = l.transferencia_id
          and o.id <> l.id
          and o.extrato_linha_id is not null
     )
     and not exists (select 1 from public.conciliacoes_manuais m where m.lancamento_id = l.id)
     and not exists (
       select 1 from public.conciliacao_fechamentos f
        where f.conta_bancaria_id = l.conta_bancaria_id and f.ativo and l.data_movimento <= f.ate
     );

  select count(*) into v_n from _pernas;
  if v_n <> 66 then
    raise exception 'Esperava 66 pernas a conciliar, achei %. Nada gravado: confira antes.', v_n;
  end if;

  insert into public.conciliacoes_manuais (lancamento_id, tenant_id, conta_bancaria_id, conciliado_por, conciliado_em)
  select id, tenant_id, conta_bancaria_id, v_tiago, now() from _pernas;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  select tenant_id, 'lancamento_financeiro', id::text, 'lancamento.conciliado_na_mao', v_tiago,
         jsonb_build_object('conta_bancaria_id', conta_bancaria_id, 'origem', 'acerto_14_12_planilha_do_financeiro')
    from _pernas;
end;
$$;
