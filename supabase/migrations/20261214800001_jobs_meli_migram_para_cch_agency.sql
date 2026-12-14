-- Correção manual: 8 jobs MELI/Mercado Pago foram abertos com
-- empresa=Agência California + regional=SP e deveriam estar em
-- empresa=CCH + regional=Agency, que é a estrutura real do contrato.
-- Os outros 2 jobs MER (MER-1001/26 e MER-1002/26) já estavam
-- corretos em CCH/Agency.
--
-- Mudança destrutiva (sobrescreve valor existente em 8 linhas de prod).
-- Autorizada por: Antonio em 2026-12-14.
--
-- Não reemite PPs (CNPJ delas congela na emissão — decisão 156) nem
-- regrava jobs_aberturas (foto imutável — decisão 059). Relatórios de
-- rentabilidade e DRE acompanham a troca imediatamente, como esperado.

update public.jobs
   set empresa_id  = '1703fd52-a36c-4701-816c-a0bcc868351d',  -- CCH
       regional_id = 'be58f1de-d2ff-4cd2-aca6-434e696bfba1',  -- Agency
       updated_at  = now()
 where codigo in (
   'MEL-1001/26','MEL-1002/26','MEL-1003/26','MEL-1004/26',
   'MEL-1005/26','MEL-1006/26','MEL-1007/26','MER-1003/26'
 );
