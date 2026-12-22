-- Duas notas com o número errado no sistema, corrigidas pela planilha do
-- financeiro (Fin de 22/12/2026, aba "Faturamento California").
--
-- 1) Pátria - Live RH 4T 2026 (PAT-1007): digitada como 6694, mas o PDF
--    anexado à própria nota e a planilha dizem 6696. A 6694 é da Deezer
--    (Pacaembu & Praça Artes) e já está registrada à parte. Só o número muda.
--
-- 2) Ventura - Sesc Marília 4T 2026 (SES-1001): registrada pela planilha
--    anterior como 6628, de 10/12, vencendo em 10/01/2027. Na planilha atual a
--    6628 não existe mais: a nota do job é a 6695, de 21/12, vencendo em
--    21/01/2027, no mesmo valor (R$ 12.970,00). O título está em aberto, sem
--    baixa, e segue a data nova.
--
-- Não há tela que troque o número de uma nota emitida (a nota só muda pelas
-- funções do banco), por isso a correção vem por aqui. Cada comando só age
-- se a linha ainda estiver como foi lida; rodar de novo não muda nada.
-- Autorizado pelo Tiago em 22/12/2026.

update public.faturamentos
   set numero_nf = '6696'
 where id = '99c39c9b-527c-4eec-a17d-856ba275f656'
   and numero_nf = '6694'
   and status = 'emitido';

update public.faturamentos
   set numero_nf = '6695',
       data_emissao = date '2026-12-21'
 where id = 'fc4878ee-935b-4b9a-a3c2-9b230158e9a1'
   and numero_nf = '6628'
   and status = 'emitido';

-- O vencimento e a primeira previsão do título são congelados pelo gatilho
-- `trg_congela_previsao_receb` e ficam em 10/01/2027: só a previsão de
-- recebimento passa para 21/01/2027, como numa repactuação. O gatilho não é
-- desligado aqui.
update public.titulos_receber
   set data_previsao_recebimento = date '2027-01-21'
 where id = 'd5ff2da9-3d83-4e56-b195-0533a85a078b'
   and status = 'em_aberto'
   and data_vencimento = date '2027-01-10';
