-- SAVE EM LOTE — o número da decisão no comentário da coluna (17/12/2026)
--
-- A 20261217400001 foi aplicada citando a "decisão 324", número que a
-- outra frente usou no mesmo dia (transferência e mútuo no avulso a
-- pagar). O save em lote é a decisão 325: o arquivo da 400001 já cita a
-- 325, e aqui o comentário da coluna acompanha. Só metadado; nenhum dado
-- muda. O comentário de dentro de `decidir_pedido_save` segue com "324"
-- no banco até a próxima vez que a função for reescrita.

comment on column public.saves_aprovacoes.lote_id is
  'Envio de save em lote (decisão 325): os pedidos com o mesmo lote_id foram enviados juntos pelo job aberto e o financeiro os aprova ou recusa juntos. Nulo no pedido de uma linha só.';
