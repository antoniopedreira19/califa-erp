-- Corrige o valor de dois títulos de 13º da folha 11/2026, a pedido do
-- Financeiro (2026-12-09), pelo valor que o banco pagou (Santander):
--
-- AV-00590: 3.500,00 passa a 3.430,00 (PIX de 02/12/2026, -3.430,00).
-- AV-00484: 4.583,34 passa a 4.583,33 (PIX de 01/12/2026, -4.583,33).
--
-- As duas linhas do banco estão conciliadas só com a planilha, que tem o
-- mesmo valor e o nome do colaborador. Com o título no valor pago, a baixa
-- dada pela tela ganha o "Trocar pela baixa" da Conciliação (decisão 301),
-- que exige o mesmo valor. As baixas anteriores, no valor antigo, foram
-- canceladas pela tela em 09/12.
--
-- Título de folha não se edita pela tela (decisão 132); a correção direta no
-- título segue a de 20261209700002 (AV-00482, AV-00341): a linha da folha de
-- origem continua com o valor antigo. O rateio é por percentual (100%) e não
-- muda; os dois não têm retenção nem adiantamento de 13º ligado.
--
-- Segura: só altera se o título ainda estiver em aberto ('aprovada', sem
-- lançamento) e com o valor antigo. O nome do colaborador não aparece aqui
-- (repo público). A mudança vai ao histórico do título.

with alvo as (
  select ca.id, ca.tenant_id,
         ca.valor as valor_antes,
         case ca.codigo when 'AV-00590' then 3430.00 else 4583.33 end::numeric as valor_depois
    from public.contas_avulsas ca
   where (   (ca.id = 'c37fc445-9063-439b-bed5-f85999b9c072' and ca.codigo = 'AV-00590' and ca.valor = 3500.00)
          or (ca.id = 'e7548ab7-7824-43ff-abf5-207ba6956052' and ca.codigo = 'AV-00484' and ca.valor = 4583.34))
     and ca.status = 'aprovada'
     and not exists (select 1 from public.lancamentos_financeiros lf where lf.conta_avulsa_id = ca.id)
),
atualizado as (
  update public.contas_avulsas ca
     set valor = alvo.valor_depois
    from alvo
   where ca.id = alvo.id
  returning ca.id
)
insert into public.contas_avulsas_historico
  (tenant_id, conta_avulsa_id, campo_alterado, valor_anterior, valor_novo, alterado_por)
select alvo.tenant_id, alvo.id, 'valor', alvo.valor_antes::text, alvo.valor_depois::text,
       '1545b5db-fefc-48d8-b906-41f18268cb08'
  from alvo
  join atualizado on atualizado.id = alvo.id;
