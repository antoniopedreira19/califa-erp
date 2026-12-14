-- Decisão 311 (14/12/2026): o regime dos PJ que já são fornecedor.
--
-- O Tiago pediu o regime dos PJ preenchido de uma vez. 77 dos 168 PJ
-- ativos (com CNPJ) já são fornecedor com o mesmo CNPJ, e o cadastro de
-- fornecedor já consultou o regime deles na Receita (entre 13/10 e
-- 01/12/2026). Esta migration copia essa consulta para o colaborador.
-- Os demais são consultados pela tela (o botão "Consultar" no cartão da
-- revisão da linha, na aba People), no navegador, como o cadastro de
-- fornecedor faz.
--
-- Backfill que só preenche vazio (regime_tributario is null): não
-- sobrescreve nada.
update public.colaboradores c
   set regime_tributario = f.regime_consulta,
       regime_desde = f.regime_desde,
       regime_consultado_em = f.regime_consultado_em
  from public.fornecedores f
 where f.tenant_id = c.tenant_id
   and f.cpf_cnpj = regexp_replace(coalesce(c.cnpj, ''), '\D', '', 'g')
   and f.regime_consulta is not null
   and c.regime_tributario is null
   and c.tipo_contratacao in ('pj', 'mei', 'clt_recibo');
