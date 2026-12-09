-- Corrige a descrição de UM título de folha (AV-00704), sem mexer na regra.
--
-- Por quê: o título vem de uma folha de férias do tipo abono
-- (folhas_pagamento.tipo = 'ferias', tipo_folha_ferias = 'abono'), mas a
-- descrição foi gerada no padrão da folha mensal ("Folha 12/2026 · ..."),
-- porque `aprovarFolha` só tem texto próprio para o adiantamento de 13º.
-- O lançamento é o abono 2025/2026 (10 dias). Valor, data, conta e
-- colaborador estão certos; muda só o início do texto.
--
-- Título de folha não se edita pela tela (decisão 132), por isso a correção
-- vem por migration. Decidido caso a caso: novos casos serão revistos um a
-- um, sem mudar o código da folha por enquanto.
--
-- Segura: só altera se o título ainda tiver exatamente o prefixo antigo e
-- estiver em aberto; o nome do colaborador não aparece aqui (repo público),
-- é preservado pelo regexp. Registra a mudança no histórico do título.

with alvo as (
  select id, tenant_id, descricao as antes,
         regexp_replace(descricao, '^Folha 12/2026 · ', 'Abono 2025/2026 (10 dias) · ') as depois
    from public.contas_avulsas
   where id = 'f6d2dace-8e6a-4961-ba35-25a088087892'
     and codigo = 'AV-00704'
     and folha_id = 'd2b3a6bb-4d77-4ade-9004-c3f9150ea468'
     and status = 'aprovada'
     and descricao like 'Folha 12/2026 · %'
),
atualizado as (
  update public.contas_avulsas ca
     set descricao = alvo.depois
    from alvo
   where ca.id = alvo.id
  returning ca.id
)
insert into public.contas_avulsas_historico
  (tenant_id, conta_avulsa_id, campo_alterado, valor_anterior, valor_novo, alterado_por)
select alvo.tenant_id, alvo.id, 'descricao', alvo.antes, alvo.depois,
       '1545b5db-fefc-48d8-b906-41f18268cb08'
  from alvo
  join atualizado on atualizado.id = alvo.id;
