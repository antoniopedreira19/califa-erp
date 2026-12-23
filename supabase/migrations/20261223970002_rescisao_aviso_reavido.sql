-- Rescisão: aviso prévio reavido (pedido de demissão não cumprido)
--
-- Em pedido de demissão, a CLT prevê 30 dias de aviso do colaborador
-- pro empregador (Lei 12.506/2011 + art. 487 §2º CLT). Quando ele sai
-- antes, o empregador desconta os dias não cumpridos na rescisão.
-- Hoje o sistema só modela aviso que a empresa paga ao colaborador
-- (indenizado); o inverso não existia e caía no campo de ajuste manual.
--
-- Caso de referência: colaboradora 66 da folha, pedido de demissão com
-- aviso dado em 04/12/2026, saída em 23/12/2026, projeção legal até
-- 03/01/2027 — 11 dias de aviso reavido × R$ 300/dia = R$ 3.300,00 no
-- TRCT emitido pelo escritório (rubrica 49 AVISO PREVIO REAVIDO).
--
-- Modelagem: duas colunas aditivas em `rescisoes`. `dias_aviso_cumpridos`
-- registra o efetivamente trabalhado do aviso; `valor_aviso_reavido`
-- é o desconto resultante — somado em `total_descontos` pelo motor em
-- TS. Quais causas comportam aviso reavido vive em `regrasPorCausa` no
-- TS. Por ora só `pedido_demissao`.

alter table rescisoes
  add column if not exists dias_aviso_cumpridos smallint,
  add column if not exists valor_aviso_reavido numeric(14,2);

comment on column rescisoes.dias_aviso_cumpridos is
  'Dias do aviso prévio efetivamente trabalhados pelo colaborador. Em pedido de demissão, se < dias_aviso_previo gera desconto em valor_aviso_reavido.';
comment on column rescisoes.valor_aviso_reavido is
  'Desconto quando o colaborador em pedido de demissão não cumpre o aviso completo. Fórmula: (dias_aviso_previo − dias_aviso_cumpridos) × (salário/30). Entra em total_descontos.';

-- `dias_aviso_previo` passa a carregar também "dias devidos" em PD +
-- aviso trabalhado (base do cálculo de reavido). Atualiza comentário
-- pra refletir os dois usos.
comment on column rescisoes.dias_aviso_previo is
  'Dias de aviso prévio aplicáveis. Em aviso indenizado (SJ2/SJ3/acordo) = dias que a empresa indeniza (projeta avos). Em pedido de demissão com aviso trabalhado = dias devidos pelo colaborador (base do aviso reavido). Lei 12.506/2011: 30 + 3/ano completo, teto 90.';
