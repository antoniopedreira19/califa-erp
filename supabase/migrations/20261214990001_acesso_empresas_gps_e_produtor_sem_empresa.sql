-- Acesso às 3 empresas padrão para 4 GPs e 1 produtor que estavam sem empresa.
--
-- Por quê: em 14/12/2026 um GP não conseguiu criar projeto ("Não foi
-- possível salvar"). O banco recusou por RLS (`projetos_modify_insert` →
-- `can_access_empresa_regional`): o usuário não tinha nenhuma linha em
-- `empresa_members`. Outros 3 GPs e 1 produtor ativos estavam igual.
--
-- O padrão do tenant Agência California para GP e produtor é acesso amplo
-- (regional_id null) a Agência California, Hitlab e CCH: 58 de 63 GPs e
-- produtores já têm. Ventura não entra (é caso a caso; decidido 14/12/2026).
--
-- Aditiva: só insere. `on conflict do nothing` sobre `uq_empresa_members`
-- e o `not exists` garantem que não toca quem já tem qualquer acesso.
-- Mesma forma de linha que Admin → Usuários grava; `created_by` fica null
-- (não há sessão em migration).

insert into public.empresa_members (tenant_id, user_id, empresa_id, regional_id, status, created_by)
select
  'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'::uuid,
  u.user_id,
  e.empresa_id,
  null,
  'ativo',
  null
from (values
  ('1c664485-99e9-4d89-b411-ff9b9587d0bf'::uuid), -- GP
  ('30fe55b1-d32c-4c54-b33e-034531bab206'::uuid), -- GP
  ('3d7144ae-a8ee-4007-9c2e-87a968c5c65f'::uuid), -- GP
  ('ead68854-38df-4557-9132-fd26e7f52f8c'::uuid), -- GP
  ('cbf0a8f8-582f-4936-bff9-047a6a8db6cc'::uuid)  -- produtor
) as u(user_id)
cross join (values
  ('304039bd-509d-4536-aa26-44e7091ee718'::uuid), -- Agência California
  ('a61067d9-b46b-40b0-8541-4850f13aa47c'::uuid), -- Hitlab
  ('1703fd52-a36c-4701-816c-a0bcc868351d'::uuid)  -- CCH
) as e(empresa_id)
where exists (
    select 1 from public.tenant_members tm
    where tm.user_id = u.user_id
      and tm.tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
      and tm.status = 'ativo'
      and tm.role in ('gerente_producao', 'produtor')
  )
  and not exists (
    select 1 from public.empresa_members em where em.user_id = u.user_id
  )
on conflict do nothing;
