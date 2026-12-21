-- Rescisão: causa do afastamento, aviso prévio e deduções
--
-- A rescisão nascia com 4 verbas fixas (saldo, férias prop., 1/3, 13º
-- prop.) e um `ajuste_valor` genérico. Pra cálculo correto por causa
-- (SJ2, SJ3, JC, PD, acordo, fim contrato, morte) faltava:
--   - Causa do afastamento (define regras: aviso, férias, 13º, multa).
--   - Aviso prévio: tipo (trabalhado/indenizado/dispensado) + dias.
--   - Projeção do aviso indenizado nos avos de férias.
--   - Deduções obrigatórias calculadas (INSS, IRRF, adiantamento 13º).
--
-- Caso de referência: COLABORADOR 015 EXEMPLO (SJ2, afastada 15/12/2026).
-- TRCT R$ 18.541,66 bruto / R$ 15.438,86 líquido. Sistema calculava
-- R$ 10.208,33 e o Financeiro tinha que entrar com ~R$ 8 mil de ajuste
-- manual positivo (que o campo nem suportava — ele só subtrai).
--
-- Decisão: campos aditivos, defaults seguros nos nullable. Backfill só
-- da Liz (resolução do /rh/rescisoes/<id>). Rescisões antigas continuam
-- com causa NULL — a UI vai pedir preenchimento antes de recalcular.

------------------------------------------------------------
-- 1. Enum causa_afastamento
------------------------------------------------------------
-- Rótulos oficiais SEFIP/eSocial entre parênteses:
--   sem_justa_causa     SJ2  (empregador)        aviso + férias + 13º + multa 40%
--   rescisao_indireta   SJ3  (iniciativa colab)  aviso + férias + 13º + multa 40%
--   pedido_demissao     PD                       sem aviso pelo empregador
--   acordo_mutuo        AM   (art. 484-A)        50% aviso + férias + 13º + 20% multa
--   justa_causa         JC                       só saldo + férias vencidas
--   fim_contrato_exp    FC                       férias + 13º, sem aviso, sem multa
--   morte               MO                       sem aviso, com férias + 13º
create type causa_afastamento as enum (
  'sem_justa_causa',
  'rescisao_indireta',
  'pedido_demissao',
  'acordo_mutuo',
  'justa_causa',
  'fim_contrato_exp',
  'morte'
);

------------------------------------------------------------
-- 2. Enum tipo_aviso_previo
------------------------------------------------------------
create type tipo_aviso_previo as enum (
  'trabalhado',
  'indenizado',
  'dispensado',
  'nao_aplicavel'
);

------------------------------------------------------------
-- 3. Colunas em rescisoes (todas nullable pra ser aditiva segura)
------------------------------------------------------------
alter table rescisoes
  add column if not exists causa_afastamento causa_afastamento,
  add column if not exists tipo_aviso_previo tipo_aviso_previo,
  add column if not exists dias_aviso_previo smallint,
  add column if not exists data_inicio_aviso_previo date,
  -- Verbas novas (brutas)
  add column if not exists valor_aviso_indenizado numeric(14,2),
  add column if not exists avos_ferias_aviso smallint,
  add column if not exists valor_ferias_sobre_aviso numeric(14,2),
  -- Deduções calculadas (positivas = desconto)
  add column if not exists desconto_adiantamento_13 numeric(14,2),
  add column if not exists desconto_inss numeric(14,2),
  add column if not exists desconto_inss_decimo numeric(14,2),
  add column if not exists desconto_irrf numeric(14,2),
  add column if not exists total_descontos numeric(14,2);

comment on column rescisoes.causa_afastamento is
  'Código da causa (SJ2/SJ3/PD/AM/JC/FC/MO). Determina quais verbas e deduções entram no cálculo.';
comment on column rescisoes.tipo_aviso_previo is
  'Como o aviso prévio foi tratado. indenizado = empresa paga; trabalhado = colaborador cumpre; dispensado = acordado sem pagamento.';
comment on column rescisoes.dias_aviso_previo is
  'Lei 12.506/2011: 30 + 3/ano completo, teto 90. Editável pra edge cases.';
comment on column rescisoes.data_inicio_aviso_previo is
  'Quando o aviso começa. Pra indenizado é a data_rescisao; pra trabalhado é anterior.';
comment on column rescisoes.valor_aviso_indenizado is
  'Salário × dias_aviso/30, quando tipo_aviso_previo=indenizado. Isento de INSS/IRRF (Súmula 125 TST).';
comment on column rescisoes.avos_ferias_aviso is
  'Avos de férias adicionais ganhos pela projeção do aviso indenizado. TRCT verba 71.';
comment on column rescisoes.valor_ferias_sobre_aviso is
  'Férias proporcionais sobre o período projetado do aviso. 1/3 incide sobre isso também.';
comment on column rescisoes.desconto_inss is
  'INSS progressivo sobre saldo + férias proporcionais (aviso indenizado isento).';
comment on column rescisoes.desconto_inss_decimo is
  'INSS progressivo sobre o 13º proporcional, lançado separado (base diferente).';
comment on column rescisoes.desconto_irrf is
  'IRRF progressivo sobre (bruto − INSS − adiantamento 13º) conforme Instrução Normativa RFB.';
comment on column rescisoes.desconto_adiantamento_13 is
  '50% do 13º proporcional já pago como 1ª parcela (típico). Editável.';

------------------------------------------------------------
-- 4. Backfill da rescisão da COLABORADOR 015 EXEMPLO
------------------------------------------------------------
-- Dados do TRCT físico (dez/2026): SJ2, afastamento 15/12/2026, aviso
-- indenizado 30 dias, projeção até 14/01/2027. Valores conferidos com
-- o PDF emitido pelo escritório contábil.
update rescisoes
   set causa_afastamento = 'sem_justa_causa',
       tipo_aviso_previo = 'indenizado',
       dias_aviso_previo = 30,
       data_inicio_aviso_previo = '2026-12-15',
       valor_aviso_indenizado = 7500.00,
       avos_ferias_aviso = 1,
       valor_ferias_sobre_aviso = 625.00
 where id = 'ebd4f76d-8935-4f0f-a12b-197faab45f92'
   and status = 'rascunho';
-- Totais (bruto/líquido/descontos) ficam NULL aqui: o recálculo da
-- próxima visita à tela consolida com as fórmulas do motor, pra garantir
-- que backfill e cálculo vivo nunca divirjam.
