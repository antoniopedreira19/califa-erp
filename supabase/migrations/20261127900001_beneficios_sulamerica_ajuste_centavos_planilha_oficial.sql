-- Ajuste de centavos nas faixas SulAmerica Direto e Especial da Agencia
-- California. A migration 20261127600001 projetou algumas faixas usando
-- ratio 1,0238 — o round(..., 2) devolveu valores 1-3 centavos abaixo do
-- que a planilha oficial 01/11/2026 ("CALIFORNIA FILMES E PUBLICIDADE
-- LTDA - SulAmerica Saude") agora declara explicitamente.
--
-- Substitui pelos valores exatos da planilha:
--   Direto  34-38  736,53 -> 736,54
--   Direto  44-48  1.021,30 -> 1.021,31
--   Direto  54-58  1.425,01 -> 1.425,02
--   Direto  59+    2.400,41 -> 2.400,43
--   Especial 59+   2.892,66 -> 2.892,69
--
-- Fechamentos ja aplicados nao mudam (snapshot imutavel). Vale a partir
-- do proximo fechamento que o RH aplicar.

update public.beneficio_faixas_preco
   set valor = 736.54
 where beneficio_id = 'a3ad607e-a692-4907-9ba1-ac8bfda791d3' and idade_min = 34;

update public.beneficio_faixas_preco
   set valor = 1021.31
 where beneficio_id = 'a3ad607e-a692-4907-9ba1-ac8bfda791d3' and idade_min = 44;

update public.beneficio_faixas_preco
   set valor = 1425.02
 where beneficio_id = 'a3ad607e-a692-4907-9ba1-ac8bfda791d3' and idade_min = 54;

update public.beneficio_faixas_preco
   set valor = 2400.43
 where beneficio_id = 'a3ad607e-a692-4907-9ba1-ac8bfda791d3' and idade_min = 59;

update public.beneficio_faixas_preco
   set valor = 2892.69
 where beneficio_id = 'dfd7ad65-7cc6-475a-87eb-3d84ca262f39' and idade_min = 59;
