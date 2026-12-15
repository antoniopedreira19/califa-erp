-- Decisão 314 (15/12/2026): o cronograma de recolhimento de impostos da
-- abertura do job nasce destrinchado por tributo.
--
-- Pedido do financeiro (áudio de 14/12/2026): depois de lançar a receita, eles
-- digitavam à mão cinco linhas por job (ISS, PIS/COFINS e IRPJ/CSLL em 3
-- cotas), sem o tributo gravado e com datas inconsistentes. Agora o sistema
-- reparte o imposto de cada nota prevista pela composição dos 19,53% das abas
-- de faturamento da Planilha Fin (ISS 5 · PIS 0,65 · COFINS 3 · CSLL 2,88 ·
-- IR 4,8 + Ad. IR 3,2) e dá o vencimento de cada um.
--
-- O dado continua uma linha por recolhimento (cada cota é uma linha); a tela
-- agrupa as cotas do IRPJ e da CSLL. Quatro colunas novas, todas opcionais:
-- as linhas gravadas antes desta data ficam com as quatro nulas e continuam
-- valendo como estão. Nada é sobrescrito.
--
-- Não há CNPJ aqui de propósito (Tiago, 15/12/2026): é só uma previsão de
-- fluxo de caixa. O CNPJ emissor é decidido no Faturar, e o faturamento
-- sempre prevalece.

alter table public.jobs_previsao_impostos
  add column if not exists tributo text,
  add column if not exists cota smallint,
  add column if not exists nota smallint,
  add column if not exists mes_faturamento date;

alter table public.jobs_previsao_impostos
  drop constraint if exists chk_jobs_previsao_impostos_tributo,
  add constraint chk_jobs_previsao_impostos_tributo
    check (tributo is null or tributo in ('ISS', 'PIS', 'COFINS', 'IRPJ', 'CSLL', 'IR_INT', 'IOF')),
  drop constraint if exists chk_jobs_previsao_impostos_cota,
  add constraint chk_jobs_previsao_impostos_cota
    check (cota is null or cota between 1 and 3),
  drop constraint if exists chk_jobs_previsao_impostos_nota,
  add constraint chk_jobs_previsao_impostos_nota
    check (nota is null or nota between 1 and 60),
  drop constraint if exists chk_jobs_previsao_impostos_mes,
  add constraint chk_jobs_previsao_impostos_mes
    check (mes_faturamento is null or extract(day from mes_faturamento) = 1);

comment on column public.jobs_previsao_impostos.tributo is
  'Decisão 314: o tributo da linha (ISS, PIS, COFINS, IRPJ, CSLL; no internacional, IR_INT e IOF das int. taxes). Nulo nas linhas anteriores a 15/12/2026.';
comment on column public.jobs_previsao_impostos.cota is
  'Decisão 314: a cota (1 a 3) do IRPJ e da CSLL do trimestre. Nulo nos outros tributos.';
comment on column public.jobs_previsao_impostos.nota is
  'Decisão 314: de qual parcela de recebimento (nota prevista) a linha nasceu, 1 = R01.';
comment on column public.jobs_previsao_impostos.mes_faturamento is
  'Decisão 314: o mês de faturamento previsto da nota (dia 1), base dos vencimentos. Só previsão: o Faturar prevalece.';

-- A tabela já tem RLS por tenant e GRANT para authenticated (20260923160001);
-- colunas novas herdam os dois. Nenhum índice: a leitura é sempre por job_id.
