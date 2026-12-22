-- Áreas fora da lista fixa (decisão 330) passam para a grafia da lista.
--
-- Pedido do Gustavo em 21/12/2026: quem cadastra só consegue usar a grafia
-- certa. As telas já oferecem só a lista e o servidor recusa o resto; a
-- efetivação deixou de gravar área fora da lista no mesmo commit desta
-- migration. Faltavam os registros antigos, todos da Agência California:
--   - 2 colaboradores ativos: "CONTEUDO" e "CRIACAO";
--   - 3 contratações em "dados_completos": "CSC" (vira "CSC (adm/rh/jur)",
--     a única área do CSC na lista) e "Projetos" duas vezes.
--
-- A decisão 330 (item 5) diz que a grafia antiga não é reescrita sozinha, ao
-- salvar outro dado. Esta é a correção pedida, uma vez, só destes cinco.
--
-- Fica de fora: o tenant California Sandbox e as contratações de teste
-- ("TESTE"), expiradas ou em rascunho.
--
-- Sobrescreve valor existente: cada update só vale se a área de hoje for a
-- conferida, e a trava do fim aborta tudo se o resultado não for o esperado.

begin;

update public.colaboradores set area = 'CONTEÚDO'
 where id = '19381aa3-98ea-4892-9f6b-d3b713c68771'
   and tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
   and area = 'CONTEUDO';

update public.colaboradores set area = 'CRIAÇÃO'
 where id = 'b36b8d48-4a28-4ca7-843a-bff1eb2ce2e8'
   and tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
   and area = 'CRIACAO';

update public.contratacoes set area = 'CSC (adm/rh/jur)'
 where id = 'ea0eb350-5dfa-45a7-840b-4decabab6fed'
   and tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
   and area = 'CSC';

update public.contratacoes set area = 'PROJETOS'
 where id in ('dedc487b-004e-4fed-b0e4-9d7ea35782cb', '29e6497c-8cfc-4c3c-beca-e2b43c2c5e2d')
   and tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
   and area = 'Projetos';

do $$
begin
  if (select count(*) from public.colaboradores
       where (id = '19381aa3-98ea-4892-9f6b-d3b713c68771' and area = 'CONTEÚDO')
          or (id = 'b36b8d48-4a28-4ca7-843a-bff1eb2ce2e8' and area = 'CRIAÇÃO')) <> 2
  or (select count(*) from public.contratacoes
       where (id = 'ea0eb350-5dfa-45a7-840b-4decabab6fed' and area = 'CSC (adm/rh/jur)')
          or (id in ('dedc487b-004e-4fed-b0e4-9d7ea35782cb', '29e6497c-8cfc-4c3c-beca-e2b43c2c5e2d')
              and area = 'PROJETOS')) <> 3 then
    raise exception 'Áreas da lista: esperava 2 colaboradores e 3 contratações com a grafia da lista';
  end if;
end $$;

commit;
