-- Tira um segundo líder da direção de arte (pedido do Gustavo, 21/12/2026).
--
-- Em 11/12/2026, 17 colaboradores ativos da direção de arte ganharam como
-- segundo líder um login cujo cadastro de colaborador está inativo. Ele não
-- aparece na hierarquia de dez/2026 nem no organograma, mas ainda podia
-- aprovar as férias dessas pessoas. Todas têm o diretor de criação como outro
-- líder, que continua; ninguém fica sem líder.
--
-- Conferido antes: o login nunca aprovou férias, e os 2 pedidos que aguardam
-- líder nesse grupo seguem com o diretor de criação.
--
-- Fica de fora, de propósito: 1 vínculo do mesmo login com um colaborador já
-- inativo. Não aparece em tela nenhuma.
--
-- Remove linhas: só as de colaborador ativo do tenant Agência California que
-- tenham outro líder. A trava do fim exige exatamente 17.

begin;

do $$
declare
  removidos int;
begin
  with apagados as (
    delete from public.colaboradores_lideres l
     using public.colaboradores c
     where c.id = l.colaborador_id
       and c.tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
       and c.status = 'ativo'
       and l.lider_id = 'ba2e2ba1-1ba0-4e3d-99de-5d9d89877381'
       and exists (
         select 1 from public.colaboradores_lideres o
          where o.colaborador_id = l.colaborador_id
            and o.lider_id <> l.lider_id
       )
    returning 1
  )
  select count(*) into removidos from apagados;

  if removidos <> 17 then
    raise exception 'Segundo líder da direção de arte: esperava remover 17 vínculos, removeu %', removidos;
  end if;
end $$;

commit;
