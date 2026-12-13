-- Plano de contas novo, revisão 2 (decisão 304, revisada em 12/12/2026).
--
-- Por quê: a versão de 08/12 repetia os 16 tipos do plano atual e guardava a
-- linha da DRE só no subtipo. O Tiago pediu que o plano novo se aproximasse
-- do modelo de DRE gerencial do documento do plano de contas:
--
--   - o TIPO passa a ser a linha da DRE gerencial; continuam só dois níveis
--     (tipo e subtipo), e o SG&A é só o total dos tipos 05, 06 e 07;
--   - a receita de job se abre por serviço (Ativação, Conteúdo, Mídia, Fee,
--     Always On), antes do Save e de Outras receitas;
--   - o custo tributário se divide em Impostos sobre o faturamento e IR e
--     CSLL; entram os tipos Benefícios fiscais e Depreciação e amortização;
--   - "Outros impostos" vira "Impostos e taxas", em gerais e administrativas;
--   - três pares de subtipos se juntam (os "Outros" de custo fixo e de
--     administrativa; os "Outros" de marketing e de comercial; as "Mídia").
--
-- De 15 tipos e 91 subtipos, o plano novo vai para 13 tipos e 98 subtipos.
-- O plano ATUAL (plano_contas_tipos e plano_contas_subtipos) não é tocado.
--
-- O que muda de estrutura (aditivo):
--   plano_novo_tipos        + linha_dre, nota
--   plano_novo_subtipos     + nota, codigo_anterior (o código de 08/12);
--                             linha_dre aceita beneficios_fiscais e
--                             depreciacao_amortizacao
--   plano_depara_planilha   + tipo_novo_id (o tipo em que o par soma, mesmo
--                             sem subtipo); `como` aceita 'servico' (a receita
--                             de job, que sai do serviço do job da linha)
--
-- O que muda de dado: as linhas já gravadas de plano_novo_tipos,
-- plano_novo_subtipos, plano_depara_atual e plano_depara_planilha são
-- recodificadas no lugar (o id de cada subtipo é mantido, menos o dos três
-- que se juntam a outro). Sobrescrita confirmada pelo Tiago em 12/12/2026:
-- nada ainda lê essas tabelas além da tela de cadastro.
--
-- Idempotente: o tenant que já tem o tipo 01 = Faturamento é pulado.

-- ---------------------------------------------------------------------------
-- 1. Estrutura
-- ---------------------------------------------------------------------------

alter table public.plano_novo_tipos add column if not exists linha_dre text;
alter table public.plano_novo_tipos add column if not exists nota text;
comment on column public.plano_novo_tipos.linha_dre is 'A linha da DRE gerencial que este tipo é. Os tipos 11, 12 e 13 ficam abaixo da DRE.';

alter table public.plano_novo_subtipos add column if not exists nota text;
alter table public.plano_novo_subtipos add column if not exists codigo_anterior text;
comment on column public.plano_novo_subtipos.codigo_anterior is 'O código deste subtipo na versão de 08/12/2026 do plano novo. Só para a validação: sai na virada.';

alter table public.plano_novo_subtipos drop constraint if exists plano_novo_subtipos_linha_dre_check;
alter table public.plano_novo_subtipos add constraint plano_novo_subtipos_linha_dre_check check (linha_dre in (
  'faturamento', 'impostos_faturamento', 'beneficios_fiscais', 'custo_operacional',
  'sga_pessoal', 'sga_gerais', 'sga_comercial', 'depreciacao_amortizacao',
  'resultado_financeiro', 'ir_csll', 'abaixo_da_dre'
));
alter table public.plano_novo_tipos drop constraint if exists plano_novo_tipos_linha_dre_check;
alter table public.plano_novo_tipos add constraint plano_novo_tipos_linha_dre_check check (linha_dre in (
  'faturamento', 'impostos_faturamento', 'beneficios_fiscais', 'custo_operacional',
  'sga_pessoal', 'sga_gerais', 'sga_comercial', 'depreciacao_amortizacao',
  'resultado_financeiro', 'ir_csll', 'abaixo_da_dre'
));

alter table public.plano_depara_planilha add column if not exists tipo_novo_id uuid references public.plano_novo_tipos(id);
create index if not exists plano_depara_planilha_tipo_idx on public.plano_depara_planilha (tipo_novo_id);
comment on column public.plano_depara_planilha.tipo_novo_id is 'O tipo do plano novo em que o par soma: o do subtipo ou, sem subtipo, o do grupo da planilha.';

alter table public.plano_depara_planilha drop constraint if exists plano_depara_planilha_linha_dre_check;
alter table public.plano_depara_planilha add constraint plano_depara_planilha_linha_dre_check check (linha_dre in (
  'faturamento', 'impostos_faturamento', 'beneficios_fiscais', 'custo_operacional',
  'sga_pessoal', 'sga_gerais', 'sga_comercial', 'depreciacao_amortizacao',
  'resultado_financeiro', 'ir_csll', 'abaixo_da_dre'
));
alter table public.plano_depara_planilha drop constraint if exists plano_depara_planilha_como_check;
alter table public.plano_depara_planilha add constraint plano_depara_planilha_como_check
  check (como in ('direto', 'servico', 'outro_tipo', 'outros', 'a_revisar', 'sem_destino'));
alter table public.plano_depara_planilha drop constraint if exists plano_depara_planilha_check;
alter table public.plano_depara_planilha drop constraint if exists plano_depara_planilha_destino_check;
alter table public.plano_depara_planilha add constraint plano_depara_planilha_destino_check
  check (como in ('sem_destino', 'servico') or subtipo_novo_id is not null);

-- ---------------------------------------------------------------------------
-- 2. As tabelas de apoio da recodificação (temporárias, apagadas no fim)
-- ---------------------------------------------------------------------------

drop table if exists _rev2_tipos, _rev2_mapa, _rev2_juncao, _rev2_novos, _rev2_grupo, _rev2_sub;

-- Os tipos da revisão 2.
create temporary table _rev2_tipos (codigo text, nome text, linha_dre text, nota text);
insert into _rev2_tipos values
  ('01', 'Faturamento', 'faturamento', null),
  ('02', 'Impostos sobre o faturamento', 'impostos_faturamento', null),
  ('03', 'Benefícios fiscais', 'beneficios_fiscais', 'Calculado, não recebe lançamento'),
  ('04', 'Custo operacional', 'custo_operacional', null),
  ('05', 'Despesa com pessoal', 'sga_pessoal', 'Soma no SG&A'),
  ('06', 'Despesas gerais e administrativas', 'sga_gerais', 'Soma no SG&A'),
  ('07', 'Despesas comerciais e marketing', 'sga_comercial', 'Soma no SG&A'),
  ('08', 'Depreciação e amortização', 'depreciacao_amortizacao', 'Zerado até existir inventário'),
  ('09', 'Resultado financeiro', 'resultado_financeiro', null),
  ('10', 'IR e CSLL', 'ir_csll', null),
  ('11', 'Distribuição de lucros', 'abaixo_da_dre', 'Abaixo da DRE'),
  ('12', 'Imobilizado', 'abaixo_da_dre', 'Abaixo da DRE'),
  ('13', 'Empréstimos e mútuos', 'abaixo_da_dre', 'Abaixo da DRE');

-- De cada subtipo de 08/12 (a_) para o da revisão 2 (n_). Nulo = fica como está.
create temporary table _rev2_mapa (
  a_tipo text, a_sub text, n_tipo text, n_sub text,
  nome text, novo boolean, nota text, ponte text, origem text, anterior text
);
insert into _rev2_mapa (a_tipo, a_sub, n_tipo, n_sub, nome, novo, nota, ponte, origem, anterior) values
  -- 01 · Faturamento
  ('01', '002', '01', '001', 'Receita de job · Ativação', true, 'O sistema escolhe pelo serviço do job', '3.01.01.01.01', 'REC · Job', null),
  ('01', '001', '01', '006', null, null, 'Sem marca no histórico', null, null, null),
  ('01', '003', '01', '007', null, null, null, null, 'REC · vazio, Out', null),
  -- 02 · Impostos sobre o faturamento
  ('03', '001', '02', '001', null, null, null, null, null, null),
  ('03', '002', '02', '002', null, null, null, null, null, null),
  ('03', '003', '02', '003', null, null, null, null, null, null),
  -- 04 · Custo operacional
  ('02', '001', '04', '001', null, null, null, null, null, null),
  ('02', '002', '04', '002', null, null, 'Sem marca no histórico', null, null, null),
  ('02', '998', '04', '998', null, null, 'Transição: sai na virada', null, null, null),
  -- 05 · Despesa com pessoal (os mesmos códigos)
  ('05', '001', '05', '001', null, null, null, null, null, null),
  ('05', '002', '05', '002', null, null, null, null, null, null),
  ('05', '003', '05', '003', null, null, null, null, null, null),
  ('05', '004', '05', '004', null, null, null, null, null, null),
  ('05', '005', '05', '005', null, null, null, null, null, null),
  ('05', '006', '05', '006', null, null, null, null, null, null),
  ('05', '007', '05', '007', null, null, null, null, null, null),
  ('05', '008', '05', '008', null, null, null, null, null, null),
  ('05', '009', '05', '009', null, null, null, null, null, null),
  ('05', '010', '05', '010', null, null, null, null, null, null),
  ('05', '011', '05', '011', null, null, null, null, null, null),
  ('05', '012', '05', '012', null, null, null, null, null, null),
  ('05', '013', '05', '013', null, null, null, null, null, null),
  ('05', '014', '05', '014', null, null, null, null, null, null),
  ('05', '015', '05', '015', null, null, null, null, null, null),
  ('05', '016', '05', '016', null, null, null, null, null, null),
  ('05', '017', '05', '017', null, null, null, null, null, null),
  -- 06 · Despesas gerais e administrativas
  ('04', '001', '06', '001', null, null, null, null, null, null),
  ('04', '007', '06', '002', null, null, null, null, null, null),
  ('04', '003', '06', '003', null, null, null, null, null, null),
  ('04', '008', '06', '004', null, null, null, null, null, null),
  ('04', '005', '06', '005', null, null, null, null, null, null),
  ('04', '013', '06', '006', null, null, null, null, null, null),
  ('04', '015', '06', '007', null, null, null, null, null, null),
  ('04', '009', '06', '008', 'Material de limpeza', null, null, null, null, null),
  ('04', '014', '06', '009', null, null, null, null, null, null),
  ('07', '006', '06', '010', 'Manutenção e conserto de equipamentos', null, null, null, null, null),
  ('04', '002', '06', '011', null, null, null, null, null, null),
  ('04', '006', '06', '012', null, null, null, null, null, null),
  ('04', '016', '06', '013', null, null, null, null, null, null),
  ('04', '017', '06', '014', null, null, null, null, null, null),
  ('04', '004', '06', '015', null, null, null, null, null, null),
  ('04', '011', '06', '016', null, null, null, null, null, null),
  ('07', '007', '06', '017', 'Material de escritório', null, null, null, null, null),
  ('07', '002', '06', '018', null, null, null, null, null, null),
  ('07', '004', '06', '019', null, null, null, null, null, null),
  ('07', '008', '06', '020', null, null, null, null, null, null),
  ('07', '001', '06', '021', null, null, null, null, null, null),
  ('07', '005', '06', '022', null, null, null, null, null, null),
  ('07', '010', '06', '023', null, null, null, null, null, null),
  ('07', '012', '06', '024', null, null, null, null, null, null),
  ('07', '003', '06', '025', null, null, null, null, null, null),
  ('07', '013', '06', '026', null, null, null, null, null, null),
  ('07', '011', '06', '027', 'Tarifas (judiciais e recálculo de imposto)', null, null, null, null, null),
  ('03', '006', '06', '028', 'Impostos e taxas', null, 'Era “Outros impostos”, no custo tributário', null, null, null),
  ('09', '001', '06', '029', null, null, null, null, null, null),
  ('04', '010', '06', '030', null, null, 'Junta os “Outros” de custo fixo e de administrativa', null, 'CF · Out, vazio; DA · Out, vazio', '04.010 e 07.009'),
  -- 07 · Despesas comerciais e marketing
  ('06', '001', '07', '001', null, null, null, null, null, null),
  ('06', '002', '07', '002', null, false, 'Junta a mídia de marketing e a de comercial', null, 'DM · Mid; DC · Mid', '06.002 e 08.005'),
  ('06', '003', '07', '003', null, null, null, null, null, null),
  ('08', '008', '07', '004', null, null, null, null, null, null),
  ('08', '010', '07', '005', null, null, null, null, null, null),
  ('08', '001', '07', '006', null, null, null, null, null, null),
  ('08', '004', '07', '007', null, null, null, null, null, null),
  ('08', '007', '07', '008', null, null, null, null, null, null),
  ('08', '009', '07', '009', null, null, null, null, null, null),
  ('08', '002', '07', '010', null, null, null, null, null, null),
  ('08', '003', '07', '011', null, null, null, null, null, null),
  ('06', '004', '07', '012', null, false, 'Junta os “Outros” de marketing e de comercial', '3.04.01.99', 'DM · Out, vazio; DC · Out, vazio', '06.004 e 08.006'),
  -- 09 · Resultado financeiro
  ('10', '001', '09', '001', null, null, null, null, null, null),
  ('10', '002', '09', '002', null, null, null, null, null, null),
  ('11', '001', '09', '003', null, null, null, null, null, null),
  ('11', '002', '09', '004', null, null, null, null, null, null),
  ('04', '012', '09', '005', null, null, 'Era custo fixo', null, null, null),
  ('03', '007', '09', '006', null, null, 'Era custo tributário', null, null, null),
  ('16', '001', '09', '007', 'IOF de câmbio', null, null, null, null, null),
  ('16', '002', '09', '008', null, null, null, null, null, null),
  -- 10 · IR e CSLL
  ('03', '004', '10', '001', null, null, null, null, null, null),
  ('03', '005', '10', '002', null, null, null, null, null, null),
  -- 11, 12 e 13 · Abaixo da DRE
  ('15', '002', '11', '001', null, null, null, null, null, null),
  ('15', '001', '11', '002', null, null, null, null, null, null),
  ('13', '001', '12', '001', null, null, null, null, null, null),
  ('13', '002', '12', '002', null, null, null, null, null, null),
  ('13', '004', '12', '003', null, null, null, null, null, null),
  ('13', '005', '12', '004', null, null, null, null, null, null),
  ('12', '001', '13', '001', null, null, null, null, null, null),
  ('12', '002', '13', '002', null, null, null, null, null, null),
  ('12', '003', '13', '003', null, null, null, null, null, null),
  ('12', '998', '13', '998', null, null, null, null, null, null);

-- Os três subtipos que se juntam a outro: o que sai (a_) e o que fica (f_), pelos códigos de 08/12.
create temporary table _rev2_juncao (a_tipo text, a_sub text, f_tipo text, f_sub text);
insert into _rev2_juncao values
  ('07', '009', '04', '010'),
  ('08', '005', '06', '002'),
  ('08', '006', '06', '004');

-- Os subtipos que entram.
create temporary table _rev2_novos (n_tipo text, n_sub text, nome text, ponte text, origem text, nota text, anterior text);
insert into _rev2_novos values
  ('01', '002', 'Receita de job · Conteúdo', '3.01.01.01.02', null, 'Sem origem: o cadastro de projetos não tem o serviço Conteúdo', '01.002'),
  ('01', '003', 'Receita de job · Mídia', '3.01.01.01.03', 'REC · Job', 'O sistema escolhe pelo serviço do job', '01.002'),
  ('01', '004', 'Receita de job · Fee', '3.01.01.01.04', 'REC · Job', 'O sistema escolhe pelo serviço do job', '01.002'),
  ('01', '005', 'Receita de job · Always On', '3.01.01.01.04', 'REC · Job', 'O sistema escolhe pelo serviço do job', '01.002'),
  ('03', '001', 'Créditos de PIS e COFINS sobre custos dos jobs', '3.02.04.01', null, null, null),
  ('03', '002', 'Créditos de PIS e COFINS sobre aluguéis', '3.04.02.17', null, null, null),
  ('03', '003', 'Créditos de PIS e COFINS sobre energia elétrica', '3.04.02.18', null, null, null),
  ('03', '004', 'Benefício de ISS e PERSE', 'sem conta: cálculo gerencial', null, 'O cálculo que a DRE por regional já faz: imposto teórico menos o pago', null),
  ('08', '001', 'Depreciação', '3.02.03.01 ou 3.04.02.15', null, null, null),
  ('08', '002', 'Amortização', '3.04.02.16', null, null, null);

-- O tipo novo em que cada grupo da planilha cai por natureza.
create temporary table _rev2_grupo (grupo text, n_tipo text);
insert into _rev2_grupo values
  ('REC', '01'), ('CT', '02'), ('CO', '04'), ('DP', '05'), ('PL', '05'),
  ('CF', '06'), ('DA', '06'), ('DT', '06'), ('DM', '07'), ('DMR', '07'), ('DC', '07'), ('MK', '07'),
  ('RF', '09'), ('DJ', '09'), ('DL', '11'), ('IMOB', '12'), ('DOC', '12'), ('EMP', '13'), ('MÚTUO INT', '13');

-- ---------------------------------------------------------------------------
-- 3. A recodificação, tenant a tenant
-- ---------------------------------------------------------------------------

do $$
declare
  t uuid;
  n int;
begin
  create temporary table _rev2_sub (id uuid primary key, a_tipo text, a_sub text);

  for t in select distinct tenant_id from public.plano_novo_tipos loop
    if exists (select 1 from public.plano_novo_tipos where tenant_id = t and codigo = '01' and nome = 'Faturamento') then
      continue;
    end if;

    -- 3.1 O retrato dos subtipos pelos códigos de 08/12.
    truncate _rev2_sub;
    insert into _rev2_sub (id, a_tipo, a_sub)
    select s.id, tp.codigo, s.codigo
      from public.plano_novo_subtipos s
      join public.plano_novo_tipos tp on tp.id = s.tipo_id
     where s.tenant_id = t;

    -- 3.2 As junções: os de-para passam para o subtipo que fica, e o outro sai.
    update public.plano_depara_atual d
       set subtipo_novo_id = fica.id
      from _rev2_juncao j
      join _rev2_sub sai on sai.a_tipo = j.a_tipo and sai.a_sub = j.a_sub
      join _rev2_sub fica on fica.a_tipo = j.f_tipo and fica.a_sub = j.f_sub
     where d.subtipo_novo_id = sai.id
       and not exists (select 1 from public.plano_depara_atual x where x.subtipo_atual_id = d.subtipo_atual_id and x.subtipo_novo_id = fica.id);
    update public.plano_depara_planilha p
       set subtipo_novo_id = fica.id, updated_at = now()
      from _rev2_juncao j
      join _rev2_sub sai on sai.a_tipo = j.a_tipo and sai.a_sub = j.a_sub
      join _rev2_sub fica on fica.a_tipo = j.f_tipo and fica.a_sub = j.f_sub
     where p.subtipo_novo_id = sai.id;
    delete from public.plano_novo_subtipos s
     using _rev2_juncao j, _rev2_sub sai
     where sai.a_tipo = j.a_tipo and sai.a_sub = j.a_sub and s.id = sai.id;
    delete from _rev2_sub x using _rev2_juncao j where x.a_tipo = j.a_tipo and x.a_sub = j.a_sub;

    -- 3.3 Todo subtipo que sobrou tem destino na revisão 2?
    select count(*) into n from _rev2_sub x
     where not exists (select 1 from _rev2_mapa m where m.a_tipo = x.a_tipo and m.a_sub = x.a_sub);
    if n > 0 then
      raise exception 'plano novo, revisão 2: % subtipo(s) do tenant % sem destino no mapa', n, t;
    end if;

    -- 3.4 Os tipos antigos saem do caminho (o código tem 2 caracteres) e entram os 13 novos.
    update public.plano_novo_tipos set codigo = 'Z' || chr(64 + codigo::int) where tenant_id = t;
    insert into public.plano_novo_tipos (tenant_id, codigo, nome, linha_dre, nota)
    select t, r.codigo, r.nome, r.linha_dre, r.nota from _rev2_tipos r;

    -- 3.5 Cada subtipo vai para o tipo e o código novos, com o mesmo id.
    update public.plano_novo_subtipos s
       set tipo_id = tn.id,
           codigo = m.n_sub,
           nome = coalesce(m.nome, s.nome),
           novo = coalesce(m.novo, s.novo),
           nota = m.nota,
           ponte_contabil = coalesce(m.ponte, s.ponte_contabil),
           origem_planilha = coalesce(m.origem, s.origem_planilha),
           codigo_anterior = coalesce(m.anterior, m.a_tipo || '.' || m.a_sub),
           linha_dre = tn.linha_dre,
           updated_at = now()
      from _rev2_sub x
      join _rev2_mapa m on m.a_tipo = x.a_tipo and m.a_sub = x.a_sub
      join public.plano_novo_tipos tn on tn.tenant_id = t and tn.codigo = m.n_tipo
     where s.id = x.id;

    -- 3.6 Os tipos antigos têm de estar vazios antes de sair (a FK apagaria os subtipos em cascata).
    select count(*) into n
      from public.plano_novo_subtipos s
      join public.plano_novo_tipos tp on tp.id = s.tipo_id
     where tp.tenant_id = t and tp.codigo like 'Z%';
    if n > 0 then
      raise exception 'plano novo, revisão 2: % subtipo(s) do tenant % ficaram num tipo antigo', n, t;
    end if;
    delete from public.plano_novo_tipos where tenant_id = t and codigo like 'Z%';

    -- 3.7 Os subtipos que entram.
    insert into public.plano_novo_subtipos (tenant_id, tipo_id, codigo, nome, linha_dre, ponte_contabil, origem_planilha, novo, nota, codigo_anterior)
    select t, tn.id, v.n_sub, v.nome, tn.linha_dre, v.ponte, v.origem, true, v.nota, v.anterior
      from _rev2_novos v
      join public.plano_novo_tipos tn on tn.tenant_id = t and tn.codigo = v.n_tipo;

    -- 3.8 De-para atual → novo: quem apontava para "Receita de job" ganha os outros quatro serviços,
    -- e a ordem das opções passa a ser a do código novo.
    insert into public.plano_depara_atual (tenant_id, subtipo_atual_id, subtipo_novo_id, ordem)
    select t, d.subtipo_atual_id, irmao.id, 1
      from public.plano_depara_atual d
      join public.plano_novo_subtipos ativ on ativ.id = d.subtipo_novo_id and ativ.codigo = '001'
      join public.plano_novo_tipos tf on tf.id = ativ.tipo_id and tf.tenant_id = t and tf.codigo = '01'
      join public.plano_novo_subtipos irmao on irmao.tipo_id = tf.id and irmao.codigo in ('002', '003', '004', '005')
    on conflict (subtipo_atual_id, subtipo_novo_id) do nothing;
    update public.plano_depara_atual d
       set ordem = o.ordem
      from (
        select d2.id, row_number() over (partition by d2.subtipo_atual_id order by tp.codigo, s.codigo) as ordem
          from public.plano_depara_atual d2
          join public.plano_novo_subtipos s on s.id = d2.subtipo_novo_id
          join public.plano_novo_tipos tp on tp.id = s.tipo_id
         where d2.tenant_id = t
           and d2.subtipo_atual_id in (
             select d3.subtipo_atual_id
               from public.plano_depara_atual d3
               join public.plano_novo_subtipos s3 on s3.id = d3.subtipo_novo_id
               join public.plano_novo_tipos t3 on t3.id = s3.tipo_id
              where d3.tenant_id = t and t3.codigo = '01' and s3.codigo = '001'
           )
      ) o
     where d.id = o.id;

    -- 3.9 De-para planilha → novo.
    -- A receita de job deixa de ter um destino só: sai do serviço do job da linha.
    update public.plano_depara_planilha p
       set subtipo_novo_id = null, como = 'servico', updated_at = now()
      from public.plano_novo_subtipos s
      join public.plano_novo_tipos tp on tp.id = s.tipo_id
     where p.tenant_id = t and p.subtipo_novo_id = s.id and tp.codigo = '01' and s.codigo = '001';
    -- O tipo em que cada par soma: o do subtipo ou, sem subtipo, o do grupo.
    update public.plano_depara_planilha p
       set tipo_novo_id = tn.id, linha_dre = tn.linha_dre, updated_at = now()
      from public.plano_novo_tipos tn
     where p.tenant_id = t
       and tn.tenant_id = t
       and tn.codigo = coalesce(
             (select tp.codigo from public.plano_novo_subtipos s join public.plano_novo_tipos tp on tp.id = s.tipo_id where s.id = p.subtipo_novo_id),
             (select g.n_tipo from _rev2_grupo g where g.grupo = p.grupo)
           );
    -- Com os tipos juntos, o que era "outro tipo" dentro do mesmo tipo novo passa a ser direto.
    update public.plano_depara_planilha p
       set como = 'direto', updated_at = now()
      from public.plano_novo_tipos tn, _rev2_grupo g
     where p.tenant_id = t and p.como = 'outro_tipo'
       and tn.id = p.tipo_novo_id and g.grupo = p.grupo and g.n_tipo = tn.codigo;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 4. O que passa a ser obrigatório
-- ---------------------------------------------------------------------------

alter table public.plano_novo_tipos alter column linha_dre set not null;
alter table public.plano_depara_planilha alter column tipo_novo_id set not null;

drop table if exists _rev2_tipos, _rev2_mapa, _rev2_juncao, _rev2_novos, _rev2_grupo, _rev2_sub;
