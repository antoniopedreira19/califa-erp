-- Hierarquia N1 / N2 / N3 de dezembro de 2026, no cadastro de colaboradores.
--
-- Por quê: o RH mandou a hierarquia nova (CEO no N1, sete diretores no N2,
-- gerentes no N3). O organograma (decisão 323) sai do cadastro, e o cadastro
-- ainda tinha 9 pessoas fora dela. O Gustavo pediu o ajuste por migration
-- desta vez (21/12/2026); daqui em diante o RH faz pelo "Editar" do
-- colaborador.
--
-- O que muda (só no tenant Agência California; pessoas por id, sem nome):
--   1. CEO: sem nível → N1.
--   2. Diretor de criação: sem nível → N2, função "CCO e Diretor de Criação",
--      e passa a ter o CEO como líder. Hoje ele não tem líder e a equipe dele
--      aparece fora da árvore do CEO.
--   3. Funções de três diretores: "Diretor de Produção", "Diretor de
--      Conteúdo" e "Diretor de Digital e Mídia".
--   4. Quatro pessoas de N4 → N3 (gerentes).
--
-- Fica de fora, de propósito:
--   - Sênior e Pleno dentro do N3: o cadastro só tem N1 a N5.
--   - A quem cada gerente responde: a hierarquia recebida não diz.
--
-- Sobrescreve valor existente (nível e função): cada update só vale se o
-- valor atual for o que foi conferido em 21/12/2026. Se alguém mudou antes,
-- a trava do fim aborta tudo.

begin;

-- 1 e 2. Níveis N1 e N2 de quem estava sem nível
update public.colaboradores set nivel_id = '9e44274a-82b6-498d-b4b9-13b9d633346d'  -- N1
 where id = '77a2a690-60ae-4592-a9aa-9e8109defc19' and nivel_id is null and funcao = 'CEO';

update public.colaboradores
   set nivel_id = 'c5cd8eb2-daca-4767-bbe3-8e0399a97ed7',  -- N2
       funcao = 'CCO e Diretor de Criação'
 where id = '190a18f6-6be7-4503-ab04-5a6c5e9daf20' and nivel_id is null and funcao = 'Diretor Criação';

-- 2. O CEO como líder do diretor de criação. A trigger
--    fn_sync_colaborador_lider_cache preenche colaboradores.lider_id.
insert into public.colaboradores_lideres (colaborador_id, lider_id)
select '190a18f6-6be7-4503-ab04-5a6c5e9daf20', '65c05a05-d023-4b33-8e6c-c958d3ffe4ee'
 where not exists (
   select 1 from public.colaboradores_lideres
    where colaborador_id = '190a18f6-6be7-4503-ab04-5a6c5e9daf20'
 );

-- 3. Funções dos diretores
update public.colaboradores set funcao = 'Diretor de Produção'
 where id = '5da77d22-a285-4e4d-b552-f7ea4a311ec6' and funcao = 'Gerente de Produção';
update public.colaboradores set funcao = 'Diretor de Conteúdo'
 where id = '437589d9-d825-4cdc-b0b9-babd771c1ff4' and funcao = 'Head de Conteúdo';
update public.colaboradores set funcao = 'Diretor de Digital e Mídia'
 where id = 'cc6309d5-11e2-4559-a0d2-f15ff63e28b4' and funcao = 'Diretor de Digital';

-- 4. N4 → N3
update public.colaboradores set nivel_id = 'e2b331e1-6290-4a40-8fa6-3f8445d1599f'  -- N3
 where nivel_id = '7f2fdfe1-05cd-4c76-8bc6-7cee5c7400c7'  -- N4
   and id in (
     '320f0a19-eccc-4114-a48c-05878e26ed7f',
     'f959d2a6-c4ba-4fbf-9c9e-03d90ad71d99',
     '642e1dbf-3551-4fac-8481-127297aaf969',
     '31901f47-b904-4b46-ad62-e7cb895ad0e0'
   );

-- Trava: tudo tem de estar no estado novo; senão, nada fica.
do $$
declare
  certos int;
begin
  select count(*) into certos
    from public.colaboradores c
   where c.tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
     and c.status = 'ativo'
     and (
          (c.id = '77a2a690-60ae-4592-a9aa-9e8109defc19' and c.nivel_id = '9e44274a-82b6-498d-b4b9-13b9d633346d')
       or (c.id = '190a18f6-6be7-4503-ab04-5a6c5e9daf20' and c.nivel_id = 'c5cd8eb2-daca-4767-bbe3-8e0399a97ed7'
             and c.funcao = 'CCO e Diretor de Criação' and c.lider_id = '65c05a05-d023-4b33-8e6c-c958d3ffe4ee')
       or (c.id = '5da77d22-a285-4e4d-b552-f7ea4a311ec6' and c.funcao = 'Diretor de Produção')
       or (c.id = '437589d9-d825-4cdc-b0b9-babd771c1ff4' and c.funcao = 'Diretor de Conteúdo')
       or (c.id = 'cc6309d5-11e2-4559-a0d2-f15ff63e28b4' and c.funcao = 'Diretor de Digital e Mídia')
       or (c.id in ('320f0a19-eccc-4114-a48c-05878e26ed7f', 'f959d2a6-c4ba-4fbf-9c9e-03d90ad71d99',
                    '642e1dbf-3551-4fac-8481-127297aaf969', '31901f47-b904-4b46-ad62-e7cb895ad0e0')
             and c.nivel_id = 'e2b331e1-6290-4a40-8fa6-3f8445d1599f')
     );
  if certos <> 9 then
    raise exception 'Hierarquia dez/2026: esperava 9 colaboradores no estado novo, achou %', certos;
  end if;
end $$;

commit;
