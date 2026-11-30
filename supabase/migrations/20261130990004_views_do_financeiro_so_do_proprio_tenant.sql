-- Três views do financeiro só mostram o próprio tenant a quem entra pela API
-- (30/11/2026; continuação da 20261130990003, a vw_fluxo_caixa).
--
-- O problema: vw_a_pagar, vw_faturamento_pendente e vw_saves_consumos_financeiro
-- são do `postgres`, sem security_invoker, e não filtram por quem lê. Qualquer
-- usuário logado — de qualquer papel, inativo, ou sem vínculo — lia pelo
-- PostgREST as linhas dos DOIS tenants. Medido em 30/11: as 419 contas a pagar
-- (California e Sandbox), os 43 envios esperando nota e os 6 consumos de save do
-- Sandbox, iguais para o Tiago, um colaborador, o admin do Sandbox, um vínculo
-- inativo e um usuário inventado.
--
-- A correção é a mesma da 990003: cada view vira a mesma consulta, embrulhada em
-- `tenant_id in (select current_tenant_ids())` (vínculo e perfil ativos) para
-- quem chega como `authenticated` ou `anon`; `service_role` e a conexão direta
-- (sem JWT) seguem vendo tudo. A troca é sobre a definição viva, inteira dentro
-- do embrulho; se o filtro já estiver lá, nada é feito.
--
-- Quem lê essas views e continua igual:
--   - as telas (Contas a pagar, Conciliação/remessa, Home, Central financeira,
--     Contas a receber), todas com o cliente do usuário;
--   - cinco funções SECURITY DEFINER que leem a vw_faturamento_pendente como quem
--     chama (registrar_recebimento_antes_nf, _cambio, _do_job,
--     emitir_faturamento, passar_nf_da_planilha_ao_job): no tenant de quem
--     chama, as mesmas linhas; para outro tenant, a linha deixa de aparecer;
--   - a vw_fluxo_caixa (de dono) e a vw_job_rentabilidade (security_invoker), que
--     leem a vw_saves_consumos_financeiro por dentro.
--
-- Prova antes de aplicar (30/11, transações desfeitas, cada lote numa foto só —
-- REPEATABLE READ): as 226 identidades (224 vínculos dos dois tenants, o perfil
-- sem vínculo e um usuário logado inventado), cada uma lendo, como ela mesma, a
-- versão atual e a nova das CINCO views (as três daqui e as duas que leem a de
-- saves). Zero divergências: nos tenants de cada um, as mesmas linhas
-- (contagem e md5 por tenant); fora deles, nada. A vw_fluxo_caixa e a
-- vw_job_rentabilidade não mudam para ninguém.
--
-- Ficaram de fora, por serem da frente do Antonio (levado ao Tiago), embora
-- vazem do mesmo jeito: vw_nf_pendentes_colaborador, vw_dre_despesa_pessoal_
-- ajustada_mensal e freelancers_lookup. As vw_lancamento_origens e
-- vw_equipe_do_lider, do mesmo alerta do Supabase, já não vazavam.

do $migration$
declare
  v text;
  v_def text;
  v_coment text;
begin
  foreach v in array array['vw_a_pagar', 'vw_faturamento_pendente', 'vw_saves_consumos_financeiro'] loop
    v_def := regexp_replace(pg_get_viewdef(('public.' || v)::regclass), ';\s*$', '');
    if position('current_tenant_ids()' in v_def) > 0 then
      raise notice 'A % já filtra pelo tenant de quem lê; nada a fazer.', v;
      continue;
    end if;
    execute format(
      'create or replace view public.%I as select * from (%s) x '
      'where x.tenant_id in (select public.current_tenant_ids()) '
      'or coalesce((select auth.role()), '''') not in (''authenticated'', ''anon'')',
      v, v_def);
    execute format('grant select on public.%I to authenticated', v);
    execute format('revoke all on public.%I from anon', v);
    -- O comentário de antes fica; só se acrescenta o acesso.
    v_coment := obj_description(('public.' || v)::regclass, 'pg_class');
    execute format('comment on view public.%I is %L', v,
      coalesce(v_coment || ' ', '')
      || 'Quem entra pela API (authenticated/anon) vê só os tenants em que tem vínculo ativo (20261130990004); service_role e a conexão direta veem tudo.');
  end loop;
end
$migration$;
