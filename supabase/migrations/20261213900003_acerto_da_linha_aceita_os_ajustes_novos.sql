-- Decisão 307, achado no teste do Sandbox (13/12/2026): o acerto guardado da
-- linha do banco (`conciliacao_acertos.ajuste`, decisão 262) só aceitava os
-- ajustes de antes da 290 (juros, retenção, parcial, correção, valor). Escolher
-- "Arredondamento" ou "Desconto do fornecedor" na linha — e, desde a 290,
-- "Pago a mais" e "Abater do valor a recuperar" — mostrava "Entrada inválida."
-- e o acerto não ficava salvo. Aditiva: a lista só cresce.
alter table public.conciliacao_acertos drop constraint if exists conciliacao_acertos_ajuste_check;
alter table public.conciliacao_acertos
  add constraint conciliacao_acertos_ajuste_check
  check (ajuste is null or ajuste in ('juros', 'retencao', 'parcial', 'correcao', 'valor', 'amais', 'abater', 'desconto', 'arredondamento'));
