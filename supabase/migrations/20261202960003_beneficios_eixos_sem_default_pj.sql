-- Bug: colaborador CLT criava vinculo de beneficio com eixos pj/pj.
--
-- A migration 20261130999002_beneficios_desconto_2eixos deixou duas defesas em
-- rota de colisao:
--   1. Default da coluna = 'pj' em desconto_titular_em e desconto_deps_em.
--   2. Trigger fn_cb_desconto_eixos_default, que herda os eixos de
--      colaboradores.beneficios_descontam_em, mas so atua "if new.X is null".
--
-- Em Postgres o DEFAULT da coluna e aplicado antes do BEFORE trigger. Quando o
-- trigger roda, new.desconto_titular_em ja vale 'pj' (nunca e NULL) e o trigger
-- desiste. Resultado: todo vinculo criado pelo action lib/actions/beneficios/
-- vinculos.ts (que nao envia os dois eixos, confiando no trigger) nasce pj/pj,
-- mesmo para colaborador CLT. Reproduzido com um colaborador CLT criado em
-- 01/12/2026 com beneficios_descontam_em='clt' e vinculo com um plano de saude
-- gravado pj/pj.
--
-- Fix: dropar o default das duas colunas. O trigger passa a ser a unica fonte
-- da verdade na criacao. Quem quiser passar valor explicito continua podendo.
--
-- Backfill: corrige unicamente o vinculo acima (colab CLT, vinculo pj/pj,
-- criado DEPOIS da migration de 30/11, portanto vitima deste bug). Os outros
-- 2 casos divergentes do banco sao de um mesmo colaborador em um plano
-- dental, migrados do legado em 06/10/2026 (ANTES da migration dos 2 eixos):
-- la o backfill de 30/11 fixou clt/clt corretamente para o estado da epoca, e
-- a configuracao do colaborador mudou para 'split_titular_clt_deps_pj' depois.
-- Vinculos historicos nao sao sincronizados com mudanca de regime do colab,
-- entao esses 2 ficam como estao.

begin;

alter table public.colaborador_beneficio
  alter column desconto_titular_em drop default,
  alter column desconto_deps_em    drop default;

update public.colaborador_beneficio
   set desconto_titular_em = 'clt',
       desconto_deps_em    = 'clt'
 where id = '22c10229-cc72-4f79-9993-bfd308dff45b';

commit;
