-- =============================================================================
-- Cartões: os finais que o cartão substituiu (decisão 334)
-- =============================================================================
-- O histórico dos cartões (decisão 316) identifica a fatura pelo final do
-- cartão da época. Um cartão reemitido troca de final, e as faturas antigas
-- ficavam soltas do cartão cadastrado. A coluna guarda os finais que o cartão
-- substituiu: as faturas deles aparecem dentro dele, na aba Cartão.
--
-- É preenchida na tela (Cadastros › Cartões de Crédito › "Cartões que este
-- substituiu"). Nasce vazia em todos: sem ela, o cartão mostra só as faturas do
-- próprio final.
--
-- Que um final não esteja em dois cartões é conferido na gravação, pela Server
-- Action: o CHECK não enxerga outras linhas.
--
-- Migration aditiva: uma coluna com valor padrão. Nenhum dado é alterado, e
-- GRANT, RLS e gatilhos da tabela continuam os mesmos. Sem índice: a tabela tem
-- poucas linhas e a coluna não é filtro de consulta.
-- =============================================================================

set local lock_timeout = '5s';

alter table public.cartoes_credito
  add column finais_anteriores text[] not null default '{}'::text[],
  add constraint chk_cartao_finais_anteriores check (
    array_to_string(finais_anteriores, ',') ~ '^(\d{4}(,\d{4})*)?$'
    -- Um final por posição: recusa nulo, vazio e dois finais no mesmo texto.
    and length(array_to_string(finais_anteriores, ',')) = greatest(cardinality(finais_anteriores) * 5 - 1, 0)
    and not (ultimos_4_digitos = any (finais_anteriores))
  );

comment on column public.cartoes_credito.finais_anteriores is
  'Finais dos cartões que este substituiu: as faturas deles no histórico aparecem dentro deste cartão (decisão 334).';
