-- =====================================================================
-- Um cartão de crédito de teste no Sandbox — 12/12/2026
-- =====================================================================
--
-- O Sandbox não tinha nenhum cartão de crédito, e por isso nada do avulso no
-- cartão podia ser testado lá: a data prevista mantida ao editar e a NF da
-- compra parcelada (decisão 285, achados de 30/11, migration 20261130993002).
-- Regra do CLAUDE.local.md: o cadastro que faltar no Sandbox é copiado da
-- produção por migration aditiva, só para o tenant do Sandbox.
--
-- O que se copia é a CONFIGURAÇÃO do cartão ativo mais antigo da produção:
-- banco, bandeira, dia de fechamento e de vencimento, e a empresa (a do
-- Sandbox com o mesmo CNPJ). Nome, dono e final do cartão são fictícios: os
-- da produção são de pessoas reais e não vão ao Sandbox (nem a este arquivo,
-- que fica no repositório público).
--
-- Mesmo insert que o cadastro da tela faz (`criarCartao`). Idempotente: não
-- cria de novo se o cartão de teste já existe.

insert into public.cartoes_credito
  (tenant_id, nome, banco, bandeira, ultimos_4_digitos, dono,
   dia_vencimento_fatura, dia_fechamento_fatura, empresa_id, ativo)
select sb.id, 'Cartão Teste Sandbox', c.banco, c.bandeira, '0000', 'COLABORADOR 001 EXEMPLO',
       c.dia_vencimento_fatura, c.dia_fechamento_fatura, esb.id, true
  from public.tenants sb
  join public.tenants prod on prod.slug = 'agencia-california'
  join lateral (
    select * from public.cartoes_credito c
     where c.tenant_id = prod.id and c.ativo
     order by c.created_at, c.id
     limit 1
  ) c on true
  join public.empresas eprod on eprod.id = c.empresa_id
  join public.empresas esb on esb.tenant_id = sb.id and esb.cnpj = eprod.cnpj
 where sb.slug = 'california-sandbox'
   and not exists (
     select 1 from public.cartoes_credito x
      where x.tenant_id = sb.id and x.nome = 'Cartão Teste Sandbox'
   );
