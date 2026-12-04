-- =============================================================================
-- 20261204960001 — O Fluxo de caixa não conta duas vezes a NF e a PP que já
-- estão no sistema e que a planilha ainda prevê
-- =============================================================================
-- Achado em 04/12/2026, na conferência "títulos × planilha" pedida pelo Tiago
-- ("Sim, corrija"). O Fluxo de caixa mostrava, para a mesma NF a receber, o
-- título do sistema ("Título NF 6132/1", 46.209,77) E a previsão da planilha
-- ("Previsão da planilha · Recebimento … NF 6132", 46.209,77). Na produção,
-- 233 previsões de recebimento (R$ 22,6 mi, de 02/12/2026 a 06/2027) estavam
-- em dobro, e 2 de pagamento (PP-00876 e PP-00837, R$ 11.200).
--
-- Por quê: a previsão da planilha só saía do fluxo pela NF quando a linha
-- tinha job (`_previsao_de_nf_lancada` pede `job_chave`, decisão 276) ou
-- quando a NF já estava paga (`_historico_previsoes_pagas`, regra c, também
-- com job). As linhas de recebimento SEM job da aba de conta (as das NFs
-- antigas, de BV, de repasse) ficavam; e a PP aprovada citada pela planilha
-- só saía depois de paga e conciliada (regra b).
--
-- A regra nova (`_historico_previsoes_com_titulo`), calculada uma vez por
-- leitura, como a `_historico_previsoes_pagas` (ver o topo da 990001):
--
-- 1. Recebimento (grupo REC, valor > 0): a PRIMEIRA NF que a linha cita
--    (a da própria linha; "NF 1482 (BV da NF 399)" é a 1482, não a 399)
--    existe emitida no sistema, na mesma empresa, e o valor cabe nela: a
--    linha não passa de 101% da NF, nem a soma das linhas da planilha que
--    citam a mesma NF (as parcelas 07/09, 08/09, 09/09 da NF 4695 cabem; a
--    NF 6116 parcial, 511.038 no sistema × 798.610,85 na planilha, não cabe
--    e a previsão fica). A folga de 1% é para os centavos e erros de digitação
--    da planilha (6438: 50.565,91 × 50.562,91; 6439: 33.176,75 × 33.175,76).
-- 2. Pagamento (valor < 0): a PRIMEIRA PP que a linha cita existe no
--    sistema, aprovada ou paga (o que o fluxo já mostra como título ou como
--    realizado), e o valor da linha não passa de 101% da PP.
--
-- Com isso o sistema fica dono do título: vale a data e o valor dele. O que
-- não casa continua como previsão da planilha, como antes.
--
-- Só o Fluxo de caixa usa a regra: DRE, Fechamento, Regional e Rentabilidade
-- seguem com a `_historico_previsoes_pagas` (que é "paga", não "lançada").
--
-- A view tem ~66 mil caracteres; em vez de copiá-la inteira (e arriscar
-- desfazer mudança de outra migration), o bloco abaixo lê a definição que
-- está no banco, acrescenta UMA condição no ramo `previsao_planilha` e recria
-- a view. Recusa se o trecho de referência não aparecer exatamente uma vez.
-- Mudança aditiva: nenhuma linha de tabela muda; a view só deixa de repetir
-- previsões.
-- =============================================================================

create or replace function public._historico_previsoes_com_titulo(p_tenant_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path to 'public'
as $function$
  with prev as materialized (
    -- As previsões ainda soltas da carga ativa (sem linha do banco e sem
    -- ligação a baixa), com o texto em que a planilha cita NF e PP.
    select m.id, m.tenant_id, m.empresa_id, m.valor, m.grupo,
           concat_ws(' ', m.descricao, m.documento, m.observacao, m.parcela) as texto
      from public.historico_movimentos m
      join public.historico_cargas c on c.id = m.carga_id and c.situacao = 'ativa' and c.tipo = 'previsao'
     where (p_tenant_id is null or m.tenant_id = p_tenant_id)
       and m.extrato_linha_id is null
       and m.valor <> 0
       and not exists (select 1 from public.historico_movimento_baixas hb where hb.historico_movimento_id = m.id)
  ), nf as (
    -- (1) A primeira NF citada (o mesmo token da `_numeros_de_nf`).
    select p.id, p.tenant_id, p.empresa_id, p.valor,
           ltrim((regexp_match(p.texto, '\y(?:NFS?|N\.F\.?|NOTAS?)\s*[:#nº°o.\-]*\s*(\d{2,5})', 'i'))[1], '0') as numero
      from prev p
     where p.grupo = 'REC' and p.valor > 0
  ), nf_sistema as (
    -- As NFs emitidas, por empresa e número (a NF em partes soma as partes).
    select f.tenant_id, f.empresa_id, ltrim(f.numero_nf, '0') as numero, sum(f.valor_total) as total
      from public.faturamentos f
     where f.status = 'emitido'
       and (p_tenant_id is null or f.tenant_id = p_tenant_id)
       and exists (select 1 from public.titulos_receber t where t.faturamento_id = f.id and t.status <> 'cancelado')
     group by 1, 2, 3
  ), nf_casa as (
    select n.id, n.valor, s.total,
           sum(n.valor) over (partition by n.tenant_id, n.empresa_id, n.numero) as soma
      from nf n
      join nf_sistema s on s.tenant_id = n.tenant_id and s.empresa_id = n.empresa_id and s.numero = n.numero
     where n.numero is not null and n.numero <> ''
  ), pp as (
    -- (2) A primeira PP citada, aprovada ou paga no sistema.
    select p.id
      from prev p
      cross join lateral (
        select 'PP-' || lpad(ltrim((regexp_match(p.texto, '(?:^|[^A-Za-z])PP[- ]?0*([0-9]{1,5})', 'i'))[1], '0'), 5, '0') as codigo
      ) x
      join public.pedidos_compra pc on pc.tenant_id = p.tenant_id and pc.codigo = x.codigo
     where p.valor < 0
       and pc.status in ('aprovada', 'pago')
       and abs(p.valor) <= pc.valor * 1.01
  )
  select id from nf_casa where valor <= total * 1.01 and soma <= total * 1.01
  union
  select id from pp
$function$;

revoke all on function public._historico_previsoes_com_titulo(uuid) from public, anon;
grant execute on function public._historico_previsoes_com_titulo(uuid) to authenticated;

comment on function public._historico_previsoes_com_titulo(uuid) is
  'As previsões da planilha (carga ativa) que já têm título no sistema: recebimento cuja primeira NF citada está emitida na mesma empresa e cabe no valor (1%), e pagamento cuja primeira PP citada está aprovada ou paga e cabe no valor (1%). Só o Fluxo de caixa usa (20261204960001).';

do $migration$
declare
  v_def  text := pg_get_viewdef('public.vw_fluxo_caixa'::regclass);
  v_ref  text := '(NOT ((h.grupo = ''REC''::text) AND (h.job_chave IS NOT NULL) AND _previsao_de_nf_lancada(';
  v_novo text := '(NOT (h.id IN ( SELECT y.y FROM _historico_previsoes_com_titulo(NULL::uuid) y(y)))) AND ';
  v_vezes int;
begin
  if position('_historico_previsoes_com_titulo' in v_def) > 0 then
    raise notice 'vw_fluxo_caixa já usa _historico_previsoes_com_titulo; nada a fazer.';
    return;
  end if;
  v_vezes := (length(v_def) - length(replace(v_def, v_ref, ''))) / length(v_ref);
  if v_vezes <> 1 then
    raise exception 'vw_fluxo_caixa: o trecho de referência aparece % vezes (esperado: 1).', v_vezes;
  end if;
  execute 'create or replace view public.vw_fluxo_caixa as ' || replace(v_def, v_ref, v_novo || v_ref);
end
$migration$;
