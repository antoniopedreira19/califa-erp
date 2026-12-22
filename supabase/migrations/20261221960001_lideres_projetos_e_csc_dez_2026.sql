-- Dois ajustes de líder depois da hierarquia de dez/2026
-- (20261221950001_hierarquia_n1_n2_n3_dez_2026.sql), pedidos pelo Gustavo em
-- 21/12/2026. Pessoas por id, sem nome.
--
-- 1. Um head de projetos tinha dois líderes: o CEO e um diretor de projetos.
--    Fica só o diretor de projetos. A trigger fn_sync_colaborador_lider_cache
--    passa colaboradores.lider_id para ele.
-- 2. O jurídico respondia ao CEO e passa ao diretor do CSC, a área em que já
--    está cadastrado.
--
-- Remove vínculo existente: cada passo só vale se o vínculo de hoje for o
-- conferido em 21/12/2026, e a trava do fim aborta tudo se o resultado não
-- for o esperado. Nenhum dos dois tem férias aguardando líder.

begin;

-- 1. Head de projetos: sai o CEO, fica o diretor de projetos
delete from public.colaboradores_lideres
 where colaborador_id = '5a602c19-cce9-4597-accd-6c0ff517af10'
   and lider_id = '65c05a05-d023-4b33-8e6c-c958d3ffe4ee'
   and exists (
     select 1 from public.colaboradores_lideres
      where colaborador_id = '5a602c19-cce9-4597-accd-6c0ff517af10'
        and lider_id = '8141c4a9-a6a4-4773-b550-69c84750cecc'
   );

-- 2. Jurídico: do CEO para o diretor do CSC
delete from public.colaboradores_lideres
 where colaborador_id = '8a55ae64-399d-4cb7-84fe-9622b690d0e0'
   and lider_id = '65c05a05-d023-4b33-8e6c-c958d3ffe4ee';

insert into public.colaboradores_lideres (colaborador_id, lider_id)
select '8a55ae64-399d-4cb7-84fe-9622b690d0e0', '93ce308f-3027-4c41-b44b-ec1e3f8dbb52'
 where not exists (
   select 1 from public.colaboradores_lideres
    where colaborador_id = '8a55ae64-399d-4cb7-84fe-9622b690d0e0'
      and lider_id = '93ce308f-3027-4c41-b44b-ec1e3f8dbb52'
 );

-- Trava: cada um com um líder só, o certo, e o lider_id em dia.
do $$
declare
  certos int;
begin
  select count(*) into certos
    from public.colaboradores c
   where (c.id = '5a602c19-cce9-4597-accd-6c0ff517af10' and c.lider_id = '8141c4a9-a6a4-4773-b550-69c84750cecc')
      or (c.id = '8a55ae64-399d-4cb7-84fe-9622b690d0e0' and c.lider_id = '93ce308f-3027-4c41-b44b-ec1e3f8dbb52');
  if certos <> 2 then
    raise exception 'Líderes dez/2026: esperava 2 colaboradores com o líder novo, achou %', certos;
  end if;
  if (select count(*) from public.colaboradores_lideres
       where colaborador_id in ('5a602c19-cce9-4597-accd-6c0ff517af10', '8a55ae64-399d-4cb7-84fe-9622b690d0e0')) <> 2 then
    raise exception 'Líderes dez/2026: algum dos dois ficou com mais de um líder';
  end if;
end $$;

commit;
