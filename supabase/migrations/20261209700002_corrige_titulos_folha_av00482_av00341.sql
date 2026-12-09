-- Corrige dois títulos de folha do mesmo colaborador, a pedido do Financeiro
-- (2026-12-09), conferidos contra a planilha de controle de pagamentos.
--
-- AV-00482 (folha de férias): descrição no padrão da folha mensal
--   ("Folha 12/2026 · ...") e valor 22.488,89. Passa a "Férias 23 dias
--   (01/12/2026 a 23/12/2026) · ..." e 21.895,18.
-- AV-00341 (13º, 1ª parcela): valor 11.000,00 passa a 10.709,60.
--
-- Os dois estão em aberto (status 'aprovada', sem baixa: as baixas foram
-- canceladas pela tela em 08 e 09/12). Título de folha não se edita pela
-- tela (decisão 132); a correção direta no título foi decidida pelo
-- Financeiro, ciente de que a linha da folha de origem continua com o valor
-- antigo. O rateio é por percentual (50/50) e não muda. O item da remessa
-- CNAB de 30/11 (AV-00341) é histórico do arquivo enviado e fica como está.
--
-- Segura: só altera se o título ainda estiver em aberto, com o valor e o
-- prefixo antigos. O nome do colaborador não aparece aqui (repo público):
-- é preservado pelo regexp. Cada campo alterado vai ao histórico do título.

with alvo as (
  select ca.id, ca.tenant_id,
         ca.descricao as desc_antes,
         case ca.codigo
           when 'AV-00482' then regexp_replace(ca.descricao, '^Folha 12/2026 · ',
                                 'Férias 23 dias (01/12/2026 a 23/12/2026) · ')
           else ca.descricao
         end as desc_depois,
         ca.valor as valor_antes,
         case ca.codigo when 'AV-00482' then 21895.18 else 10709.60 end::numeric as valor_depois
    from public.contas_avulsas ca
   where (   (ca.id = '47cfd1a5-881c-4c23-b890-c2d859f22005' and ca.codigo = 'AV-00482'
              and ca.valor = 22488.89 and ca.descricao like 'Folha 12/2026 · %')
          or (ca.id = '65ddd7a3-8d2c-462c-a472-dc5213fe0376' and ca.codigo = 'AV-00341'
              and ca.valor = 11000.00))
     and ca.status = 'aprovada'
     and not exists (select 1 from public.lancamentos_financeiros lf where lf.conta_avulsa_id = ca.id)
),
atualizado as (
  update public.contas_avulsas ca
     set descricao = alvo.desc_depois,
         valor = alvo.valor_depois
    from alvo
   where ca.id = alvo.id
  returning ca.id
),
mudancas as (
  select alvo.tenant_id, alvo.id, 'valor' as campo,
         alvo.valor_antes::text as antes, alvo.valor_depois::text as depois
    from alvo
  union all
  select alvo.tenant_id, alvo.id, 'descricao', alvo.desc_antes, alvo.desc_depois
    from alvo
   where alvo.desc_antes is distinct from alvo.desc_depois
)
insert into public.contas_avulsas_historico
  (tenant_id, conta_avulsa_id, campo_alterado, valor_anterior, valor_novo, alterado_por)
select m.tenant_id, m.id, m.campo, m.antes, m.depois,
       '1545b5db-fefc-48d8-b906-41f18268cb08'
  from mudancas m
  join atualizado on atualizado.id = m.id;
