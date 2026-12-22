-- =============================================================================
-- 20261222980002 — Os totais e as datas do caixa de cada job numa leitura só
-- =============================================================================
-- A lista de jobs do financeiro (`listarJobsDoFinanceiro`) lia em paralelo a
-- `vw_fluxo_caixa_job_totais` (recebimentos e custos) e a
-- `vw_fluxo_caixa_job_datas` (decisão 248). Cada uma agrega a `vw_fluxo_caixa`
-- inteira (9.673 linhas na produção em 22/12/2026), ~1,5 s sozinha. Juntas, e
-- com as outras leituras da tela, encostavam no limite de 8 s: em 22/12, 21 de
-- 34 aberturas falharam por statement timeout (mediana de 8,6 s), e as colunas
-- de caixa e de datas vieram em branco.
--
-- Esta view devolve as colunas das duas, com o MESMO recorte (`job_id` não
-- nulo; título de avulsa, recorrente e desembolso só depois da baixa) e as
-- MESMAS expressões, calculando o fluxo uma vez.
--
-- Ensaio em transação desfeita, antes de aplicar: comparada com as duas views
-- atuais (`except all` nos dois sentidos) como quatro usuários — administrador
-- e financeiro da produção (265 jobs), outro papel da produção (0 linhas, como
-- hoje) e o administrador do Sandbox (37 jobs): zero divergências. Uma leitura:
-- 1,5 a 1,8 s.
--
-- `security_invoker = on`, como as duas (migration 20261207400001): quem lê
-- passa pelo filtro de papel da `vw_fluxo_caixa`. GRANT de select para
-- `authenticated`, nada para `anon`.
--
-- Mudança ADITIVA: só uma view nova. As duas views antigas continuam no banco,
-- sem leitor no código; removê-las é mudança destrutiva e fica para depois.
-- =============================================================================

create view public.vw_fluxo_caixa_job_resumo
with (security_invoker = on) as
select
  v.tenant_id,
  v.job_id,
  -- Os totais (`vw_fluxo_caixa_job_totais`).
  coalesce(sum(v.valor) filter (where v.natureza = 'entrada'::natureza_lancamento), 0)::numeric(14,2)
    as recebimentos_total,
  coalesce(sum(v.valor) filter (where v.natureza = 'entrada'::natureza_lancamento
                                  and v.classe = 'movimento'), 0)::numeric(14,2)
    as recebimentos_realizado,
  coalesce(sum(v.valor) filter (where v.natureza = 'saida'::natureza_lancamento), 0)::numeric(14,2)
    as custos_total,
  coalesce(sum(v.valor) filter (where v.natureza = 'saida'::natureza_lancamento
                                  and v.classe = 'movimento'), 0)::numeric(14,2)
    as custos_realizado,
  -- As datas (`vw_fluxo_caixa_job_datas`, decisão 248).
  (date '2000-01-01' + round(
      sum(abs(v.valor) * (v.data_evento - date '2000-01-01'))
        filter (where v.natureza = 'saida'::natureza_lancamento
                  and coalesce(v.origem_lancamento, '') <> 'titulo_estorno')
      / nullif(sum(abs(v.valor))
        filter (where v.natureza = 'saida'::natureza_lancamento
                  and coalesce(v.origem_lancamento, '') <> 'titulo_estorno'), 0)
  )::int) as pagamento_data_media,
  min(v.data_evento) filter (
    where v.natureza = 'entrada'::natureza_lancamento
      and v.classe in ('titulo', 'previsao')
      and v.origem_tipo not like '%save_consumido'
  ) as recebimento_proximo,
  max(v.data_evento) filter (
    where v.natureza = 'entrada'::natureza_lancamento
      and v.classe = 'movimento'
      and v.origem_lancamento in ('titulo_baixa', 'recebimento_antes_nf')
  ) as recebimento_ultimo
from public.vw_fluxo_caixa v
where v.job_id is not null
  and not (v.classe = 'titulo' and v.origem_tipo = any (array['avulsa', 'recorrente', 'desembolso']))
group by v.tenant_id, v.job_id;

comment on view public.vw_fluxo_caixa_job_resumo is
  'Os totais (recebimentos e custos) e as datas (decisão 248) do fluxo de caixa de cada job, numa leitura só. Uma linha por job, com o recorte e as expressões da vw_fluxo_caixa_job_totais e da vw_fluxo_caixa_job_datas.';

revoke all on public.vw_fluxo_caixa_job_resumo from public, anon, authenticated;
grant select on public.vw_fluxo_caixa_job_resumo to authenticated;
