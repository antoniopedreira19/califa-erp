-- ===========================================================================
-- PP com condição negociada: os comentários citam a decisão 364
-- ===========================================================================
-- A migration 20261223993001 (aplicada como `pp_condicao_negociada`) cita a
-- "decisão 357": a 357 e a 358 foram publicadas antes por outras frentes, e a
-- decisão desta entrega é a 364
-- (docs/decisions/364-pp-parcelada-com-condicao-negociada.md). Aqui só os
-- comentários mudam: nenhum dado, nenhuma regra, nenhum privilégio.

comment on column public.pedidos_compra.condicao_negociada is
  'Datas e valores das parcelas negociados com o fornecedor, fora das janelas 08/20 (decisão 364). Só em PP com 2+ parcelas; o financeiro aprova parcela a parcela (aprovar_pp_negociada).';

comment on function public.aprovar_pp_negociada(uuid, date[]) is
  'Aprova a PP com condição negociada (decisão 364): uma data por parcela, todas em dia útil e em ordem; a parcela negociada em dia útil fica na data negociada.';
