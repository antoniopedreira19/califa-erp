-- Decisão 290: ativa o subtipo "02 · Pagamento a maior" nos dois tenants.
--
-- APLICAR SÓ DEPOIS DO DEPLOY do código que tira o subtipo da regra do
-- subtipo único (decisão 251, `lib/financeiro/subtipo-unico.ts`). Ativo antes
-- disso, o código antigo deixaria as PPs sem o "Geral (provisório)"
-- automático na conciliação (ver 20261130995003).
update public.plano_contas_subtipos set ativo = true where uso_especifico = 'pagamento_a_maior';
