-- O título da NF 6695 (Ventura - Sesc Marília 4T 2026, SES-1001) nasceu com o
-- vencimento da nota anterior do mesmo job (6628, de 10/12, vencendo em
-- 10/01/2027). A nota foi trocada pela 6695, de 21/12, que vence em
-- 21/01/2027 (planilha do financeiro de 22/12/2026). A migration
-- 20261222900011 acertou o número, a emissão e a previsão de recebimento; o
-- vencimento ficou preso pelo gatilho `trg_congela_previsao_receb`, que
-- congela a data em todo UPDATE.
--
-- Aqui o gatilho é desligado só durante este comando, na mesma transação, e
-- religado em seguida. O comando só age se o título ainda estiver em aberto e
-- com o vencimento antigo; rodar de novo não muda nada. A primeira previsão
-- (10/01/2027) não é tocada.
-- Autorizado pelo Tiago em 22/12/2026.

alter table public.titulos_receber disable trigger trg_congela_previsao_receb;

update public.titulos_receber
   set data_vencimento = date '2027-01-21'
 where id = 'd5ff2da9-3d83-4e56-b195-0533a85a078b'
   and status = 'em_aberto'
   and data_vencimento = date '2027-01-10';

alter table public.titulos_receber enable trigger trg_congela_previsao_receb;
