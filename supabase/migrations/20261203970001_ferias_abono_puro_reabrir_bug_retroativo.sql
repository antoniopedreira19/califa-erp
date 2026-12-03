-- Migration: 20261203970001_ferias_abono_puro_reabrir_bug_retroativo.sql
--
-- Backfill do bug "abono avulso vai direto pra 'concluido' sem NF nem recibo".
--
-- Causa raiz: em `lib/ferias/criar-folhas-pagamento.ts`, o short-circuit
-- "retroativo → concluido" dispara quando `data_inicio < hoje`, sem
-- distinguir fluxo colab→RH (onde a defasagem entre solicitação e
-- aprovação é esperada) de lançamento direto pelo RH (onde a data
-- passada significa "pago fora do sistema"). O resultado é que, pra
-- abono_avulso/abono_excepcional solicitado pelo colaborador, bastava
-- o RH aprovar 1 dia depois da solicitação pro status pular direto
-- pra 'concluido' sem gerar folha, sem abrir espaço pra anexar NF,
-- sem enviar ao financeiro.
--
-- Fix forward (mesmo commit): o short-circuit agora exige
-- `lancado_direto_por_rh = true`. Fluxo colab→RH passa a seguir o
-- caminho normal `aprovado` → `nf_anexada` → `enviado_financeiro` →
-- `concluido` mesmo com `data_inicio` no passado.
--
-- Este backfill cobre o backlog: lançamentos de abono puro em
-- 'concluido' hoje que caíram nessa armadilha. Critério:
--   - tipo in ('abono_avulso','abono_excepcional')
--   - status = 'concluido'
--   - lancado_direto_por_rh = false  (ou seja, fluxo colab→RH)
--   - sem folha_pagamento tipo='ferias' vinculada (sinal de que o
--     short-circuit disparou e nunca gerou folha)
--
-- Escopo observado em 2026-12-03: 3 lançamentos (abono_avulso, PJ).
-- Nenhum abono_excepcional entra pelo filtro (os existentes foram
-- importados via lancarDiretoPeloRh ou direto por migration, ambos
-- com lancado_direto_por_rh = true ou sem folha por design legacy).
--
-- Ação pra cada lançamento no escopo:
--   1) status volta a 'aprovado'
--   2) insere folha_pagamento 'rascunho' tipo='ferias' origem='california'
--      tipo_folha_ferias='abono', salario_base = valor_abono + valor_um_terco
--      (modelo PJ California: NF cobre abono + 1/3)
--   3) data_pagamento_prevista via fn_calcular_vencimento_ferias
--   4) replica alocação do colaborador pra folha nova (DRE regional)
--
-- Só cobre PJ (modelo onde a folha de abono fica em 'california'). CLT
-- clássico não tem abono_avulso; abono_combinado tem janela de usufruto
-- e continua fora do filtro.

do $$
declare
  r record;
  nova_folha_id uuid;
begin
  for r in
    select
      l.id,
      l.tenant_id,
      l.colaborador_id,
      l.data_inicio,
      l.valor_abono,
      l.valor_um_terco,
      l.aprovado_por,
      c.tipo_contratacao
    from public.colaboradores_ferias_lancamentos l
    join public.colaboradores c on c.id = l.colaborador_id
    where l.tipo in ('abono_avulso','abono_excepcional')
      and l.status = 'concluido'
      and l.lancado_direto_por_rh = false
      and c.tipo_contratacao = 'pj'
      and not exists (
        select 1 from public.folhas_pagamento f
         where f.lancamento_ferias_id = l.id
           and f.tipo = 'ferias'
      )
      and l.valor_abono is not null
      and l.valor_um_terco is not null
      and (l.valor_abono + l.valor_um_terco) > 0
  loop
    update public.colaboradores_ferias_lancamentos
       set status = 'aprovado'::ferias_lancamento_status
     where id = r.id;

    insert into public.folhas_pagamento (
      tenant_id,
      colaborador_id,
      competencia_ano,
      competencia_mes,
      salario_base,
      status,
      origem,
      tipo,
      tipo_folha_ferias,
      lancamento_ferias_id,
      data_pagamento_prevista,
      created_by
    ) values (
      r.tenant_id,
      r.colaborador_id,
      extract(year from r.data_inicio)::smallint,
      extract(month from r.data_inicio)::smallint,
      r.valor_abono + r.valor_um_terco,
      'rascunho'::folha_linha_status,
      'california'::folha_origem,
      'ferias'::folha_tipo,
      'abono',
      r.id,
      public.fn_calcular_vencimento_ferias(r.data_inicio),
      r.aprovado_por
    )
    returning id into nova_folha_id;

    perform public.replicar_alocacao_para_folha(nova_folha_id);
  end loop;
end $$;
