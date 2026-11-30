-- O Fluxo de caixa lê a view uma vez só (30/11/2026; segunda parte do
-- diagnóstico da lentidão de /financeiro/fluxo-caixa, ver a 20261130990001).
--
-- A página lia a vw_fluxo_caixa em páginas de 1.000 linhas (o teto do
-- PostgREST), uma depois da outra: com 7.495 linhas na janela, 8 leituras.
-- Como a view é ordenada por colunas calculadas (a data do evento sai de CASE,
-- da janela de pagamento, da fatura do cartão), cada página recalcula a view
-- INTEIRA e só então corta as suas mil linhas: 8 × ~5 s na produção em 30/11.
-- Mesmo com a view em ~1,3 s (990001), seriam 8 × 1,3 s.
--
-- Esta função devolve a janela inteira numa leitura só, como um JSON (um valor
-- só, que o teto de 1.000 linhas não corta): as mesmas colunas, os mesmos
-- filtros e a mesma ordem que a página pedia ao PostgREST — tenant, data do
-- evento entre o início e o fim, fora as transferências entre contas (decisão
-- 124) e, quando a tela filtra, só as empresas escolhidas. Ensaio na produção
-- (desfeito), como o Tiago: 1,5 s e 3 MB, as 7.495 linhas com o mesmo md5 das
-- 8 páginas; o filtro de uma empresa dá as mesmas linhas da view (5.683).
--
-- Segurança: SECURITY INVOKER, e só devolve linhas do tenant de quem chama
-- (`current_tenant_ids()`). É mais estrito que a view hoje: a vw_fluxo_caixa
-- não tem security_invoker e é do `postgres`, que ignora RLS — quem está logado
-- lê pelo PostgREST as linhas de qualquer tenant (levado ao Tiago em 30/11).
-- `anon` não executa.

create or replace function public.fluxo_caixa_do_periodo(
  p_tenant_id uuid,
  p_inicio date,
  p_fim date,
  p_empresas uuid[] default null
)
 returns json
 language sql
 stable
 set search_path to 'public'
as $function$
  select coalesce(
           json_agg(t order by t.data_evento, t.origem_tipo, t.origem_id,
                               t.regional_id nulls first, t.conta_bancaria_id nulls first),
           '[]'::json)
    from (
      select v.classe, v.situacao, v.origem_tipo, v.origem_id, v.conta_bancaria_id, v.regional_id,
             v.data_evento, v.valor, v.natureza, v.descricao, v.job_id, v.origem_lancamento
        from public.vw_fluxo_caixa v
       where v.tenant_id = p_tenant_id
         and p_tenant_id in (select public.current_tenant_ids())
         and v.data_evento >= p_inicio
         and v.data_evento <= p_fim
         and (v.origem_lancamento is null
              or v.origem_lancamento not in ('transferencia_saida', 'transferencia_entrada'))
         and (coalesce(cardinality(p_empresas), 0) = 0 or v.empresa_id = any (p_empresas))
    ) t
$function$;

revoke all on function public.fluxo_caixa_do_periodo(uuid, date, date, uuid[]) from public, anon;
grant execute on function public.fluxo_caixa_do_periodo(uuid, date, date, uuid[]) to authenticated;

comment on function public.fluxo_caixa_do_periodo(uuid, date, date, uuid[]) is
  'A janela da vw_fluxo_caixa que o Fluxo de caixa mostra, numa leitura só (JSON, na ordem da tela): o tenant de quem chama, data do evento entre p_inicio e p_fim, sem transferência entre contas e, se p_empresas vier preenchido, só essas empresas (20261130990002).';
