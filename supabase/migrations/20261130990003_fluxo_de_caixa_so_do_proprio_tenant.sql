-- A vw_fluxo_caixa só mostra o próprio tenant a quem entra pela API
-- (30/11/2026; achado no diagnóstico da lentidão do Fluxo de caixa, 990001).
--
-- O problema: a vw_fluxo_caixa não tem security_invoker e é do `postgres`, que
-- ignora RLS. As tabelas dela nunca filtravam por quem lê: qualquer usuário
-- logado, de qualquer papel, lia pelo PostgREST o fluxo de caixa de QUALQUER
-- tenant (valores, descrições, fornecedores, jobs). Medido em 30/11: os
-- usuários do Sandbox viam ~7.450 linhas da California; os da California, as
-- 163 do Sandbox; os 7 vínculos inativos e o perfil sem vínculo, tudo. As
-- vw_fluxo_caixa_job_totais e _job_datas, que leem esta view, tinham o mesmo
-- vazamento.
--
-- A correção: a view passa a ser a mesma consulta, embrulhada num filtro de
-- tenant — `tenant_id in (select current_tenant_ids())` (vínculo ativo e perfil
-- ativo) para quem chega como `authenticated` ou `anon`. `service_role` e a
-- conexão direta ao banco (sem JWT: migrations, MCP, editor SQL) continuam
-- vendo tudo, como em qualquer tabela. As duas views do job herdam o filtro.
--
-- Por que não `security_invoker`: faria valer o RLS de cada tabela, linha a
-- linha, e mudaria o que cada papel vê DENTRO do próprio tenant (ex.: a
-- previsão da folha para quem não lê folhas). Isso é regra de negócio, não o
-- vazamento. Aqui, dentro do tenant, nada muda.
--
-- Atenção: dentro do tenant a view JÁ varia por usuário, e continua variando
-- igual. Ela usa duas views com security_invoker (vw_itens_orcado_financeiro e
-- vw_titulo_partes), onde vale o RLS de quem lê: em 30/11, colaborador via
-- 7.459 linhas da California, GP e produtor 7.724, administrador, financeiro e
-- freelancer 7.725.
--
-- Prova antes de aplicar (30/11, transações desfeitas, cada lote numa foto só
-- — REPEATABLE READ): as 226 identidades (os 224 vínculos dos dois tenants, o
-- perfil sem vínculo e um usuário logado inventado), cada uma lendo a view
-- atual e a nova como ela mesma. Zero divergências: nos tenants de cada um, as
-- mesmas linhas (contagem e md5 por tenant); fora deles, nada. Como o Tiago, a
-- RPC do Fluxo de caixa e as duas views do job deram o mesmo resultado antes e
-- depois, no mesmo tempo (RPC 1,7 → 1,6 s; views do job ~0,3 s); o admin do
-- Sandbox passou a ver só o Sandbox nas três.
--
-- A troca é feita sobre a definição viva (pg_get_viewdef), que fica inteira
-- dentro do embrulho: as trocas por trecho das migrations anteriores (950001,
-- 950007, 990001) continuam valendo. Se o filtro já estiver lá, nada é feito.
-- Quem reescrever a view inteira depois precisa manter o embrulho, senão o
-- vazamento volta.

do $migration$
declare
  v_def text := regexp_replace(pg_get_viewdef('public.vw_fluxo_caixa'::regclass), ';\s*$', '');
begin
  if position('current_tenant_ids()' in v_def) > 0 then
    raise notice 'A vw_fluxo_caixa já filtra pelo tenant de quem lê; nada a fazer.';
    return;
  end if;
  execute 'create or replace view public.vw_fluxo_caixa as '
       || 'select * from (' || v_def || ') fluxo '
       || 'where fluxo.tenant_id in (select public.current_tenant_ids()) '
       || 'or coalesce((select auth.role()), '''') not in (''authenticated'', ''anon'')';
end
$migration$;

-- A view continua só de leitura para quem entra no sistema (create or replace mantém os grants).
grant select on public.vw_fluxo_caixa to authenticated;
revoke all on public.vw_fluxo_caixa from anon;

-- O comentário de antes fica; só se acrescenta o acesso.
comment on view public.vw_fluxo_caixa is
  'Fluxo de caixa: realizado (lançamentos) + previsto (títulos, previsões da abertura, recorrências e, desde a decisão 093, a fatura de cartão aberta/fechada no vencimento dela). PP e avulsa com intenção de cartão são projetadas pela fatura (proxima_fatura_cartao), não pela data do título. Quem entra pela API (authenticated/anon) vê só os tenants em que tem vínculo ativo (20261130990003); service_role e a conexão direta veem tudo.';
