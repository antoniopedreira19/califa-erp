-- Visões da Base Completa de Contas a Pagar (decisão 355, 23/12/2026, Gustavo).
--
-- A aba nova "Base Completa" usa o mesmo recurso de visões de Títulos a Pagar
-- (decisão 328), com visões próprias: as de uma aba não aparecem na outra. A
-- coluna `tela` já existia para isso; esta migration só passa a aceitar o
-- valor 'base_completa' nas duas tabelas.
--
-- Não apaga, não muda nem mexe em nenhuma linha: troca a regra do `check` por
-- uma que aceita o valor antigo e o novo. Toda visão salva continua valendo.

alter table public.visoes_grid drop constraint if exists visoes_grid_tela_check;
alter table public.visoes_grid
  add constraint visoes_grid_tela_check check (tela in ('contas_a_pagar', 'base_completa'));

alter table public.visoes_grid_padrao drop constraint if exists visoes_grid_padrao_tela_check;
alter table public.visoes_grid_padrao
  add constraint visoes_grid_padrao_tela_check check (tela in ('contas_a_pagar', 'base_completa'));
