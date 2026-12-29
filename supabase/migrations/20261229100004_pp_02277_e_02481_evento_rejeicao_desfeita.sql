-- Correção de dado (29/12/2026, pedido do Gustavo): nas PP-02277 e PP-02481,
-- o evento da volta para avaliação passa de `reenviada` para
-- `rejeicao_desfeita` (decisão 365).
--
-- As duas tiveram a rejeição desfeita por migration (20261229100001 e
-- 20261229100002) antes de o evento `rejeicao_desfeita` existir: o gatilho
-- gravou `reenviada`, e a linha do tempo mostra "Reenviada ao financeiro",
-- como se a produção tivesse reenviado. A 20261229100003 criou o evento.
--
-- O que muda: só `pedidos_compra_eventos.evento` dessas duas linhas,
-- achadas pelo motivo que as migrations gravaram. Autor, data e motivo
-- ficam. Rodar de novo não faz nada.

do $$
declare
  v_ids uuid[];
begin
  select array_agg(e.id) into v_ids
    from public.pedidos_compra_eventos e
    join public.pedidos_compra p on p.id = e.pedido_compra_id
   where p.codigo in ('PP-02277', 'PP-02481')
     and e.evento = 'reenviada'
     and e.motivo like 'Rejeição desfeita a pedido do financeiro%';
  if v_ids is null then
    raise notice 'Os eventos já estão como rejeicao_desfeita ou não existem neste banco: nada a fazer.';
    return;
  end if;
  if cardinality(v_ids) <> 2 then
    raise exception 'Esperava 2 eventos e achei %: nada foi feito.', cardinality(v_ids);
  end if;

  update public.pedidos_compra_eventos
     set evento = 'rejeicao_desfeita'
   where id = any(v_ids);
end $$;
