-- Decisão 290: o subtipo "02 · Pagamento a maior" fica INATIVO até o código que
-- o tira da regra do subtipo único (decisão 251) estar no ar. Ativo antes
-- disso, o código de hoje deixaria as PPs sem o subtipo "Geral (provisório)"
-- automático na conciliação. A ativação vem numa migration depois do deploy.
update public.plano_contas_subtipos set ativo = false where uso_especifico = 'pagamento_a_maior';
