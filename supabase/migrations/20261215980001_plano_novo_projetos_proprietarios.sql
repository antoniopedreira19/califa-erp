-- Plano de contas novo: a referência dos projetos proprietários (decisão 304).
--
-- Por quê: os projetos proprietários (hoje a Copa, na California, e os
-- projetos da CCH) precisam de linha própria na DRE gerencial e no relatório
-- Previsto x Realizado, separados do faturamento e do custo dos jobs de
-- cliente. Pedido do Gustavo em 15/12/2026: "Só crie a referência [...] e
-- também na estrutura da DRE"; o custo também ganha linha própria. Em 2027 a
-- perspectiva é haver outros projetos, a definir: por isso a linha é da
-- unidade de negócio, e não de cada projeto.
--
-- O que muda (só acrescenta):
--   plano_novo_subtipos  + subgrupo: a abertura dentro do tipo ("Faturamento
--                          de jobs", "Custo de jobs"). Nulo: direto no tipo.
--   plano_novo_subtipos  + 01.008 Faturamento de projetos proprietários
--                        + 04.003 Custo de projetos proprietários
--   plano_depara_atual   + 01.999 -> 01.008 e 02.999 -> 04.003, como mais uma
--                          opção: os dois já abriam em vários subtipos.
-- O subgrupo preenche só a coluna nova; nenhum valor existente é trocado.
--
-- O que fica de fora, de propósito:
--   - a marca de projeto proprietário no projeto, no job ou na nota: a
--     solução completa da unidade de negócio será pensada depois;
--   - o de-para da planilha: ele é por Grupo + Cod, e quem marca esses
--     projetos é o job (historico_jobs.regional_planilha = COPA ou CMH);
--   - qualquer lançamento: as duas linhas nascem sem valor.
--
-- O plano ATUAL não é tocado. Vale para os dois tenants. Idempotente.

alter table public.plano_novo_subtipos add column if not exists subgrupo text;
comment on column public.plano_novo_subtipos.subgrupo is
  'A abertura dentro do tipo ("Faturamento de jobs"). Nulo: o subtipo fica direto no tipo.';

insert into public.plano_novo_subtipos
  (tenant_id, tipo_id, codigo, nome, linha_dre, ponte_contabil, origem_planilha, novo, nota)
select t.tenant_id, t.id, v.codigo, v.nome, t.linha_dre, 'a decidir', v.origem, true,
       'Copa e projetos da CCH. Sem marca nos jobs do sistema por enquanto'
  from (values
    ('01', '008', 'Faturamento de projetos proprietários', 'REC · Job (COPA, CMH)'),
    ('04', '003', 'Custo de projetos proprietários', 'CO · Job (COPA, CMH)')
  ) as v(tipo, codigo, nome, origem)
  join public.plano_novo_tipos t on t.codigo = v.tipo
on conflict (tipo_id, codigo) do nothing;

update public.plano_novo_subtipos s
   set subgrupo = case t.codigo when '01' then 'Faturamento de jobs' else 'Custo de jobs' end
  from public.plano_novo_tipos t
 where t.id = s.tipo_id
   and s.subgrupo is null
   and ((t.codigo = '01' and s.codigo in ('001', '002', '003', '004', '005', '006'))
     or (t.codigo = '04' and s.codigo in ('001', '002', '998')));

insert into public.plano_depara_atual (tenant_id, subtipo_atual_id, subtipo_novo_id, ordem)
select ta.tenant_id, sa.id, sn.id, v.ordem
  from (values ('01', '999', '01', '008', 8), ('02', '999', '04', '003', 3))
       as v(a_tipo, a_sub, n_tipo, n_sub, ordem)
  join public.plano_contas_tipos ta on ta.codigo = v.a_tipo
  join public.plano_contas_subtipos sa on sa.tipo_id = ta.id and sa.codigo = v.a_sub
  join public.plano_novo_tipos tn on tn.tenant_id = ta.tenant_id and tn.codigo = v.n_tipo
  join public.plano_novo_subtipos sn on sn.tipo_id = tn.id and sn.codigo = v.n_sub
on conflict (subtipo_atual_id, subtipo_novo_id) do nothing;
