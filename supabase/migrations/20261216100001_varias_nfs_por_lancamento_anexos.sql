-- 322 — Várias NFs por lançamento de People (parte 1: os anexos).
--
-- O lançamento (folha mensal, férias, abono, 13º, rescisão) aceitava um
-- arquivo só: o índice único uniq_nf_anexos_escopo recusava o segundo. O
-- Financeiro pediu mais de um, sem teto, para o 13º e a folha de
-- dezembro/2026. Toda NF precisa ser do CNPJ do cadastro do colaborador; a
-- leitura que confere isso, no envio, fica guardada no anexo.
--
-- O que muda:
--   1. colaboradores_nf_anexos ganha o hash do arquivo, o tipo do documento e
--      o CNPJ de quem emitiu (lido pela IA). Tudo nulável: os anexos que já
--      existem ficam como estão.
--   2. SAI o índice único por lançamento (remoção; passou por confirmação).
--      ENTRAM o índice comum de busca e o único por arquivo, que barra só o
--      mesmo arquivo duas vezes no mesmo lançamento.
--   3. As duas views do quadro e da aba People continuam com UMA linha por
--      lançamento e ganham a lista nf_anexos no fim. As colunas nf_* antigas
--      seguem com o primeiro arquivo, e a versão do app que está no ar
--      continua funcionando.
--   4. _nf_anexo_da_folha passa a devolver sempre o primeiro anexo (antes,
--      "limit 1" sem ordem).
--   5. Depois da aprovação, o colaborador não remove mais o arquivo.
--
-- De fora, de propósito: a retenção por nota, o registro de todas as NFs na
-- aprovação e a Apuração (parte 2, depende da revisão da decisão 311).
-- Nenhum dado existente é alterado.

-- 1) Colunas ---------------------------------------------------------------
alter table public.colaboradores_nf_anexos
  add column if not exists arquivo_hash text,
  add column if not exists documento_tipo public.documento_tipo,
  add column if not exists emissor_cnpj text,
  add column if not exists emissor_lido_em timestamptz;

comment on column public.colaboradores_nf_anexos.arquivo_hash is
  '322: SHA-256 do arquivo; barra o mesmo arquivo duas vezes no lançamento. Nulo nos anexos anteriores.';
comment on column public.colaboradores_nf_anexos.documento_tipo is
  '322: o tipo lido pela IA no envio. Nulo = não lido.';
comment on column public.colaboradores_nf_anexos.emissor_cnpj is
  '322: CNPJ (14 dígitos) de quem emitiu, lido pela IA. Nulo com emissor_lido_em preenchido = a IA não conseguiu ler: o financeiro confere.';
comment on column public.colaboradores_nf_anexos.emissor_lido_em is
  '322: quando a leitura do emissor foi tentada. Nulo = anexo anterior à conferência.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'nf_anexos_emissor_cnpj_14_digitos') then
    alter table public.colaboradores_nf_anexos
      add constraint nf_anexos_emissor_cnpj_14_digitos
      check (emissor_cnpj is null or emissor_cnpj ~ '^[0-9]{14}$');
  end if;
end $$;

-- 2) Índices: o comum entra antes de o único sair ---------------------------
create index if not exists idx_nf_anexos_escopo
  on public.colaboradores_nf_anexos (tenant_id, colaborador_id, escopo_tipo, escopo_id);

create unique index if not exists uniq_nf_anexos_arquivo_no_escopo
  on public.colaboradores_nf_anexos (tenant_id, colaborador_id, escopo_tipo, escopo_id, arquivo_hash)
  where arquivo_hash is not null;

drop index if exists public.uniq_nf_anexos_escopo;

-- 3) As views, com uma linha por lançamento ---------------------------------
create or replace view public.vw_nf_pendentes_colaborador
  with (security_invoker = on) AS
WITH
folha_mensal_ferias AS (
  SELECT
    f.tenant_id,
    f.colaborador_id,
    CASE f.tipo
      WHEN 'salario'::folha_tipo  THEN 'folha_mensal'::nf_anexo_escopo
      WHEN 'ferias'::folha_tipo   THEN
        CASE f.tipo_folha_ferias
          WHEN 'usufruto' THEN 'ferias_usufruto'::nf_anexo_escopo
          WHEN 'abono'    THEN 'ferias_abono'::nf_anexo_escopo
          ELSE                 'ferias_usufruto'::nf_anexo_escopo
        END
    END AS escopo_tipo,
    CASE f.tipo
      WHEN 'salario'::folha_tipo THEN f.id
      WHEN 'ferias'::folha_tipo  THEN f.lancamento_ferias_id
    END AS escopo_id,
    CASE f.tipo
      WHEN 'salario'::folha_tipo THEN
        'Folha mensal · '
        || public.mes_pt_br(f.competencia_mes::int)
        || '/' || f.competencia_ano::text
      WHEN 'ferias'::folha_tipo  THEN
        CASE f.tipo_folha_ferias
          WHEN 'usufruto' THEN
            'Férias · ' || to_char(fl.data_inicio::timestamptz, 'DD/MM')
            || ' a ' || to_char(fl.data_fim::timestamptz, 'DD/MM')
          WHEN 'abono' THEN
            'Abono de férias · ' || COALESCE(
              CASE fl.tipo
                WHEN 'abono_combinado'::ferias_lancamento_tipo THEN fl.dias_abono::text
                ELSE fl.dias::text
              END, '?'
            ) || ' dias'
          ELSE
            'Férias · ' || to_char(fl.data_inicio::timestamptz, 'DD/MM')
            || ' a ' || to_char(fl.data_fim::timestamptz, 'DD/MM')
        END
    END AS label,
    f.competencia_ano::int AS competencia_ano,
    f.competencia_mes::int AS competencia_mes,
    f.salario_base::numeric AS valor,
    -- NOVO: bruto = líquido + desconto_beneficios. Para ferias (tipo='ferias' em
    -- folhas_pagamento) o desconto_beneficios é 0, então valor_bruto = valor.
    (f.salario_base + COALESCE(f.desconto_beneficios, 0))::numeric AS valor_bruto,
    COALESCE(f.desconto_beneficios, 0)::numeric AS desconto_beneficios,
    CASE f.tipo
      WHEN 'salario'::folha_tipo THEN
        (make_date(f.competencia_ano::int, f.competencia_mes::int, 1) + interval '1 month 2 days')::date
      WHEN 'ferias'::folha_tipo  THEN
        (fl.data_inicio - interval '2 days')::date
    END AS prazo_anexo,
    f.tipo_folha_ferias,
    f.status::text AS _folha_status
  FROM folhas_pagamento f
  LEFT JOIN colaboradores_ferias_lancamentos fl ON fl.id = f.lancamento_ferias_id
  WHERE f.tipo IN ('salario'::folha_tipo, 'ferias'::folha_tipo)
    AND f.status <> 'paga'::folha_linha_status
    AND (f.competencia_ano * 100 + f.competencia_mes) >= 202610
    AND f.origem = 'california'::folha_origem
),
decimo_parcelas AS (
  SELECT
    fp.tenant_id,
    fp.colaborador_id,
    CASE fp.tipo
      WHEN 'decimo_terceiro_1a_parcela'::folha_tipo THEN 'decimo_terceiro_p1'::nf_anexo_escopo
      ELSE                                               'decimo_terceiro_p2'::nf_anexo_escopo
    END AS escopo_tipo,
    dtl.id AS escopo_id,
    CASE fp.tipo
      WHEN 'decimo_terceiro_1a_parcela'::folha_tipo THEN
        '13º ' || fp.competencia_ano::text || ' — 1ª parcela'
      ELSE
        '13º ' || fp.competencia_ano::text || ' — 2ª parcela'
    END AS label,
    fp.competencia_ano::int AS competencia_ano,
    fp.competencia_mes::int AS competencia_mes,
    fp.salario_base::numeric AS valor,
    -- 13° não tem desconto de benefícios aplicado → bruto = líquido.
    (fp.salario_base + COALESCE(fp.desconto_beneficios, 0))::numeric AS valor_bruto,
    COALESCE(fp.desconto_beneficios, 0)::numeric AS desconto_beneficios,
    COALESCE(
      fp.data_pagamento_prevista,
      CASE fp.tipo
        WHEN 'decimo_terceiro_1a_parcela'::folha_tipo THEN
          make_date(fp.competencia_ano::int, 11, 30)
        ELSE
          make_date(fp.competencia_ano::int, 12, 20)
      END
    ) AS prazo_anexo,
    NULL::text AS tipo_folha_ferias,
    fp.status::text AS _folha_status
  FROM folhas_pagamento fp
  JOIN decimo_terceiro_linhas dtl ON dtl.id = fp.decimo_terceiro_linha_id
  JOIN colaboradores c ON c.id = fp.colaborador_id
  WHERE fp.tipo IN ('decimo_terceiro_1a_parcela'::folha_tipo, 'decimo_terceiro_2a_parcela'::folha_tipo)
    AND fp.origem = 'california'::folha_origem
    AND fp.status <> 'paga'::folha_linha_status
    AND c.tipo_contratacao IN ('pj', 'mei', 'clt_recibo')
    AND (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
decimo_adiantamento AS (
  SELECT
    fp.tenant_id,
    fp.colaborador_id,
    'decimo_terceiro_adiantamento'::nf_anexo_escopo AS escopo_tipo,
    dta.id AS escopo_id,
    '13º ' || dta.ano::text || ' — Adiantamento' AS label,
    fp.competencia_ano::int AS competencia_ano,
    fp.competencia_mes::int AS competencia_mes,
    fp.salario_base::numeric AS valor,
    (fp.salario_base + COALESCE(fp.desconto_beneficios, 0))::numeric AS valor_bruto,
    COALESCE(fp.desconto_beneficios, 0)::numeric AS desconto_beneficios,
    COALESCE(fp.data_pagamento_prevista, dta.data) AS prazo_anexo,
    NULL::text AS tipo_folha_ferias,
    fp.status::text AS _folha_status
  FROM folhas_pagamento fp
  JOIN decimo_terceiro_adiantamentos dta ON dta.id = fp.decimo_terceiro_adiantamento_id
  JOIN colaboradores c ON c.id = fp.colaborador_id
  WHERE fp.tipo = 'decimo_terceiro_adiantamento'::folha_tipo
    AND fp.origem = 'california'::folha_origem
    AND fp.status <> 'paga'::folha_linha_status
    AND c.tipo_contratacao IN ('pj', 'mei', 'clt_recibo')
    AND (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
todas_folhas AS (
  SELECT * FROM folha_mensal_ferias
  UNION ALL
  SELECT * FROM decimo_parcelas
  UNION ALL
  SELECT * FROM decimo_adiantamento
)
SELECT
  tf.tenant_id,
  tf.colaborador_id,
  tf.escopo_tipo,
  tf.escopo_id,
  tf.label,
  tf.competencia_ano,
  tf.competencia_mes,
  tf.valor,
  tf.prazo_anexo,
  n.id IS NOT NULL                     AS nf_anexada,
  n.id                                 AS nf_anexo_id,
  n.arquivo_nome                       AS nf_arquivo_nome,
  n.uploaded_at                        AS nf_uploaded_at,
  tf.tipo_folha_ferias,
  -- Novas colunas (acrescentadas no fim para que CREATE OR REPLACE VIEW aceite).
  tf.valor_bruto,
  tf.desconto_beneficios,
  -- 322: todos os arquivos do lançamento, do mais antigo ao mais novo.
  coalesce(n.anexos, '[]'::jsonb)      AS nf_anexos,
  tf._folha_status                     AS folha_status
FROM todas_folhas tf
left join lateral (
    select (array_agg(x.id order by x.uploaded_at, x.id))[1]           as id,
           (array_agg(x.arquivo_nome order by x.uploaded_at, x.id))[1] as arquivo_nome,
           min(x.uploaded_at)                                          as uploaded_at,
           jsonb_agg(
             jsonb_build_object(
               'id', x.id,
               'arquivo_nome', x.arquivo_nome,
               'arquivo_tamanho_bytes', x.arquivo_tamanho_bytes,
               'uploaded_at', x.uploaded_at,
               'documento_tipo', x.documento_tipo,
               'emissor_cnpj', x.emissor_cnpj,
               'emissor_lido_em', x.emissor_lido_em
             ) order by x.uploaded_at, x.id
           )                                                           as anexos
      from colaboradores_nf_anexos x
     where x.tenant_id      = tf.tenant_id
       and x.colaborador_id = tf.colaborador_id
       and x.escopo_tipo    = tf.escopo_tipo
       and x.escopo_id      = tf.escopo_id
  ) n on true
WHERE tf._folha_status <> 'paga';

create or replace view public.vw_people_aprovar_financeiro
  with (security_invoker = on) as
with folha_mensal_ferias as (
  select f.tenant_id,
         f.colaborador_id,
         f.id as linha_id,
         case f.tipo
           when 'salario'::folha_tipo then 'folha_mensal'::nf_anexo_escopo
           when 'ferias'::folha_tipo then case f.tipo_folha_ferias
             when 'usufruto' then 'ferias_usufruto'::nf_anexo_escopo
             when 'abono'    then 'ferias_abono'::nf_anexo_escopo
             else                 'ferias_usufruto'::nf_anexo_escopo
           end
         end as escopo_tipo,
         case f.tipo
           when 'salario'::folha_tipo then f.id
           when 'ferias'::folha_tipo  then f.lancamento_ferias_id
         end as escopo_id,
         case f.tipo
           when 'salario'::folha_tipo then
             'Folha mensal · ' || to_char(
               make_date(f.competencia_ano::integer, f.competencia_mes::integer, 1)::timestamptz,
               'TMMonth/YYYY'
             )
           when 'ferias'::folha_tipo then case f.tipo_folha_ferias
             when 'usufruto' then
               'Férias · ' || to_char(fl.data_inicio::timestamptz, 'DD/MM')
               || ' a ' || to_char(fl.data_fim::timestamptz, 'DD/MM')
             when 'abono' then
               'Abono de férias · ' || coalesce(fl.dias::text, '?') || ' dias'
             else
               'Férias · ' || to_char(fl.data_inicio::timestamptz, 'DD/MM')
               || ' a ' || to_char(fl.data_fim::timestamptz, 'DD/MM')
           end
         end as label,
         f.competencia_ano::integer as competencia_ano,
         f.competencia_mes::integer as competencia_mes,
         f.salario_base::numeric    as valor,
         case f.tipo
           when 'salario'::folha_tipo then
             (make_date(f.competencia_ano::integer, f.competencia_mes::integer, 1)
              + interval '1 mon 2 days')::date
           when 'ferias'::folha_tipo then
             (fl.data_inicio - interval '2 days')::date
         end as prazo_anexo,
         f.tipo_folha_ferias,
         f.origem,
         f.anexo_url as folha_anexo_url
    from folhas_pagamento f
    left join colaboradores_ferias_lancamentos fl on fl.id = f.lancamento_ferias_id
   where f.tipo in ('salario'::folha_tipo, 'ferias'::folha_tipo)
     and f.status = 'enviada'::folha_linha_status
     and (f.competencia_ano * 100 + f.competencia_mes) >= 202610
),
decimo_parcelas as (
  select fp.tenant_id,
         fp.colaborador_id,
         fp.id as linha_id,
         case fp.tipo
           when 'decimo_terceiro_1a_parcela'::folha_tipo then 'decimo_terceiro_p1'::nf_anexo_escopo
           else                                               'decimo_terceiro_p2'::nf_anexo_escopo
         end as escopo_tipo,
         dtl.id as escopo_id,
         case fp.tipo
           when 'decimo_terceiro_1a_parcela'::folha_tipo then
             '13° — 1ª parcela · ' || fp.competencia_ano::text
           else
             '13° — 2ª parcela · ' || fp.competencia_ano::text
         end as label,
         fp.competencia_ano::integer as competencia_ano,
         fp.competencia_mes::integer as competencia_mes,
         fp.salario_base::numeric    as valor,
         coalesce(
           fp.data_pagamento_prevista,
           case fp.tipo
             when 'decimo_terceiro_1a_parcela'::folha_tipo then
               make_date(fp.competencia_ano::integer, 11, 30)
             else
               make_date(fp.competencia_ano::integer, 12, 20)
           end
         ) as prazo_anexo,
         null::text as tipo_folha_ferias,
         fp.origem,
         null::text as folha_anexo_url
    from folhas_pagamento fp
    join decimo_terceiro_linhas dtl on dtl.id = fp.decimo_terceiro_linha_id
   where fp.tipo in ('decimo_terceiro_1a_parcela'::folha_tipo, 'decimo_terceiro_2a_parcela'::folha_tipo)
     and fp.status = 'enviada'::folha_linha_status
     and (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
decimo_adiantamento as (
  select fp.tenant_id,
         fp.colaborador_id,
         fp.id as linha_id,
         'decimo_terceiro_adiantamento'::nf_anexo_escopo as escopo_tipo,
         dta.id as escopo_id,
         '13° — Adiantamento · ' || dta.ano::text as label,
         fp.competencia_ano::integer as competencia_ano,
         fp.competencia_mes::integer as competencia_mes,
         fp.salario_base::numeric    as valor,
         coalesce(fp.data_pagamento_prevista, dta.data) as prazo_anexo,
         null::text as tipo_folha_ferias,
         fp.origem,
         null::text as folha_anexo_url
    from folhas_pagamento fp
    join decimo_terceiro_adiantamentos dta on dta.id = fp.decimo_terceiro_adiantamento_id
   where fp.tipo = 'decimo_terceiro_adiantamento'::folha_tipo
     and fp.status = 'enviada'::folha_linha_status
     and (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
),
rescisoes_pend as (
  select fp.tenant_id,
         fp.colaborador_id,
         fp.id as linha_id,
         'rescisao'::nf_anexo_escopo as escopo_tipo,
         r.id as escopo_id,
         'Rescisão · ' || to_char(r.data_rescisao, 'DD/MM/YYYY') as label,
         fp.competencia_ano::integer as competencia_ano,
         fp.competencia_mes::integer as competencia_mes,
         fp.salario_base::numeric    as valor,
         coalesce(
           fp.data_pagamento_prevista,
           (r.data_rescisao + interval '10 days')::date
         ) as prazo_anexo,
         null::text as tipo_folha_ferias,
         fp.origem,
         null::text as folha_anexo_url
    from folhas_pagamento fp
    join rescisoes r on r.id = fp.rescisao_id
   where fp.tipo = 'rescisao'::folha_tipo
     and fp.status = 'enviada'::folha_linha_status
),
todas_folhas_pend as (
  select * from folha_mensal_ferias
  union all
  select * from decimo_parcelas
  union all
  select * from decimo_adiantamento
  union all
  select * from rescisoes_pend
)
select tf.tenant_id,
       tf.colaborador_id,
       tf.escopo_tipo,
       tf.escopo_id,
       tf.linha_id,
       tf.label,
       tf.competencia_ano,
       tf.competencia_mes,
       tf.valor,
       tf.prazo_anexo,
       n.id is not null     as nf_anexada,
       n.id                  as nf_anexo_id,
       n.arquivo_nome        as nf_arquivo_nome,
       n.uploaded_at         as nf_uploaded_at,
       c.tipo_contratacao,
       c.funcao,
       tf.origem,
       ( select string_agg(a.percentual::text || '%', ' / ' order by a.percentual desc)
           from folhas_pagamento_alocacoes a
          where a.folha_id = tf.linha_id
            and tf.escopo_tipo = 'folha_mensal'::nf_anexo_escopo
       ) as alocacao_resumo,
       tf.tipo_folha_ferias,
       tf.folha_anexo_url,
       -- 322: todos os arquivos da linha, e o desconto de benefícios (as NFs
       -- somam o bruto, e não o valor a pagar).
       coalesce(n.anexos, '[]'::jsonb) as nf_anexos,
       ( select coalesce(fd.desconto_beneficios, 0)::numeric
           from folhas_pagamento fd
          where fd.id = tf.linha_id
       ) as desconto_beneficios
  from todas_folhas_pend tf
  left join lateral (
    select (array_agg(x.id order by x.uploaded_at, x.id))[1]           as id,
           (array_agg(x.arquivo_nome order by x.uploaded_at, x.id))[1] as arquivo_nome,
           min(x.uploaded_at)                                          as uploaded_at,
           jsonb_agg(
             jsonb_build_object(
               'id', x.id,
               'arquivo_nome', x.arquivo_nome,
               'arquivo_tamanho_bytes', x.arquivo_tamanho_bytes,
               'uploaded_at', x.uploaded_at,
               'documento_tipo', x.documento_tipo,
               'emissor_cnpj', x.emissor_cnpj,
               'emissor_lido_em', x.emissor_lido_em
             ) order by x.uploaded_at, x.id
           )                                                           as anexos
      from colaboradores_nf_anexos x
     where x.tenant_id      = tf.tenant_id
       and x.colaborador_id = tf.colaborador_id
       and x.escopo_tipo    = tf.escopo_tipo
       and x.escopo_id      = tf.escopo_id
  ) n on true
  left join colaboradores c on c.id = tf.colaborador_id;

grant select on public.vw_nf_pendentes_colaborador to authenticated;
grant select on public.vw_people_aprovar_financeiro to authenticated;

-- 4) O anexo da folha, sempre o primeiro -----------------------------------
create or replace function public._nf_anexo_da_folha(p_folha_id uuid)
returns uuid
language sql
stable security definer
set search_path to 'public'
as $function$
  select n.id
    from public.folhas_pagamento f
    join public.colaboradores_nf_anexos n
      on n.tenant_id = f.tenant_id
     and n.colaborador_id = f.colaborador_id
     and (
          (f.tipo = 'salario' and n.escopo_tipo = 'folha_mensal' and n.escopo_id = f.id)
       or (f.tipo = 'ferias' and coalesce(f.tipo_folha_ferias, 'usufruto') = 'usufruto'
           and n.escopo_tipo = 'ferias_usufruto' and n.escopo_id = f.lancamento_ferias_id)
       or (f.tipo = 'ferias' and f.tipo_folha_ferias = 'abono'
           and n.escopo_tipo = 'ferias_abono' and n.escopo_id = f.lancamento_ferias_id)
       or (f.tipo = 'decimo_terceiro_1a_parcela' and n.escopo_tipo = 'decimo_terceiro_p1'
           and n.escopo_id = f.decimo_terceiro_linha_id)
       or (f.tipo = 'decimo_terceiro_2a_parcela' and n.escopo_tipo = 'decimo_terceiro_p2'
           and n.escopo_id = f.decimo_terceiro_linha_id)
       or (f.tipo = 'decimo_terceiro_adiantamento' and n.escopo_tipo = 'decimo_terceiro_adiantamento'
           and n.escopo_id = f.decimo_terceiro_adiantamento_id)
       or (f.tipo = 'rescisao' and n.escopo_tipo = 'rescisao' and n.escopo_id = f.rescisao_id)
     )
   where f.id = p_folha_id
   order by n.uploaded_at, n.id
   limit 1;
$function$;

-- 5) Depois da aprovação, o colaborador não remove -------------------------
-- A RLS deixa o dono apagar o próprio anexo. RH, financeiro e administrador
-- continuam podendo; sem sessão (service role), também.
create or replace function public.fn_barra_remover_nf_aprovada()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if auth.uid() is null
     or public.is_tenant_admin(old.tenant_id)
     or public.is_tenant_rh(old.tenant_id)
     or public.is_tenant_financeiro(old.tenant_id) then
    return old;
  end if;
  if exists (
    select 1
      from public.folhas_pagamento f
     where f.tenant_id = old.tenant_id
       and f.colaborador_id = old.colaborador_id
       and f.origem = 'california'
       and f.status in ('aprovada', 'paga')
       and case old.escopo_tipo
             when 'folha_mensal' then f.id = old.escopo_id
             when 'ferias_usufruto' then f.tipo = 'ferias' and coalesce(f.tipo_folha_ferias, 'usufruto') = 'usufruto'
                                         and f.lancamento_ferias_id = old.escopo_id
             when 'ferias_abono' then f.tipo = 'ferias' and f.tipo_folha_ferias = 'abono'
                                      and f.lancamento_ferias_id = old.escopo_id
             when 'decimo_terceiro_p1' then f.tipo = 'decimo_terceiro_1a_parcela' and f.decimo_terceiro_linha_id = old.escopo_id
             when 'decimo_terceiro_p2' then f.tipo = 'decimo_terceiro_2a_parcela' and f.decimo_terceiro_linha_id = old.escopo_id
             when 'decimo_terceiro_adiantamento' then f.decimo_terceiro_adiantamento_id = old.escopo_id
             when 'rescisao' then f.rescisao_id = old.escopo_id
             else false
           end
  ) then
    raise exception 'O pagamento já foi aprovado: o arquivo não pode mais ser removido. Fale com o Financeiro.';
  end if;
  return old;
end;
$function$;

revoke all on function public.fn_barra_remover_nf_aprovada() from public, anon, authenticated;

drop trigger if exists trg_barra_remover_nf_aprovada on public.colaboradores_nf_anexos;
create trigger trg_barra_remover_nf_aprovada
  before delete on public.colaboradores_nf_anexos
  for each row execute function public.fn_barra_remover_nf_aprovada();
