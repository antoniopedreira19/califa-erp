-- O fluxo de caixa só para quem tem o módulo financeiro (30/11/2026).
--
-- Tiago, 30/11: "O fluxo de caixa fica no módulo financeiro, então só deve
-- poder ser lido àqueles que têm acesso a ele."
--
-- Até aqui (20261130990003) a vw_fluxo_caixa mostrava o próprio tenant a
-- qualquer vínculo ativo: GP, produtor, colaborador, RH e freelancer liam pelo
-- PostgREST o fluxo de caixa da empresa inteira, embora nenhuma tela deles o
-- mostre. O acesso ao financeiro no sistema é o papel: `financeiro.fluxo_caixa`,
-- `sidebar.financeiro` e todas as páginas que leem o fluxo (Fluxo de caixa,
-- financeiro do job, do projeto, Abertura de job, Resultado de job) são de
-- administrador e financeiro (`lib/permissoes.ts`; cada página redireciona os
-- outros papéis). Nenhum leitor do fluxo fica fora de /financeiro.
--
-- A regra: no embrulho da 990003, `current_tenant_ids()` (qualquer vínculo
-- ativo) vira os tenants em que quem lê é administrador ou financeiro, com
-- vínculo e perfil ativos (`current_tenant_ids_com_papel`). `service_role` e a
-- conexão direta seguem vendo tudo. As vw_fluxo_caixa_job_totais e _job_datas
-- leem esta view e herdam a regra. A RPC fluxo_caixa_do_periodo (990002) passa
-- a checar o mesmo, para a trava dela dizer o que a view já garante.
--
-- Prova antes de aplicar (30/11, transações desfeitas, cada lote numa foto só
-- — REPEATABLE READ): as 226 identidades (224 vínculos, o perfil sem vínculo e
-- um usuário logado inventado), cada uma lendo como ela mesma a view atual e a
-- nova. Zero divergências: os 12 administradores e os 3 do financeiro ativos
-- seguem com as mesmas linhas (contagem e md5 por tenant) nos tenants em que
-- têm o papel; os outros 207 vínculos ativos, os inativos e quem não tem
-- vínculo passam a ler 0. Como nenhuma tela do fluxo abre para esses papéis,
-- nada muda na tela de ninguém.
--
-- A troca é feita sobre a definição viva, só no filtro da 990003; se ele não
-- estiver como esperado, a migration falha sem mudar nada. Quem reescrever a
-- view inteira depois precisa manter este filtro.

do $migration$
declare
  v_def   text := regexp_replace(pg_get_viewdef('public.vw_fluxo_caixa'::regclass), ';\s*$', '');
  v_velho text := '(tenant_id IN ( SELECT current_tenant_ids() AS current_tenant_ids))';
  v_novo  text := '(tenant_id IN ( SELECT current_tenant_ids_com_papel(''administrador''::app_role) AS current_tenant_ids_com_papel '
               || 'UNION SELECT current_tenant_ids_com_papel(''financeiro''::app_role) AS current_tenant_ids_com_papel))';
begin
  if position('current_tenant_ids_com_papel(''financeiro''' in v_def) > 0 then
    raise notice 'A vw_fluxo_caixa já filtra por administrador e financeiro; nada a fazer.';
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_velho, ''))) / length(v_velho) <> 1 then
    raise exception 'O filtro da 20261130990003 não está como esperado na vw_fluxo_caixa.';
  end if;
  execute 'create or replace view public.vw_fluxo_caixa as ' || replace(v_def, v_velho, v_novo);
end
$migration$;

-- A view continua só de leitura para quem entra no sistema (create or replace mantém os grants).
grant select on public.vw_fluxo_caixa to authenticated;
revoke all on public.vw_fluxo_caixa from anon;

do $comentario$
declare
  v_coment text := obj_description('public.vw_fluxo_caixa'::regclass, 'pg_class');
begin
  execute format('comment on view public.vw_fluxo_caixa is %L', replace(v_coment,
    'Quem entra pela API (authenticated/anon) vê só os tenants em que tem vínculo ativo (20261130990003)',
    'Quem entra pela API (authenticated/anon) vê só os tenants em que é administrador ou financeiro, com vínculo ativo (20261130990003 e 990005)'));
end
$comentario$;

-- A RPC do Fluxo de caixa: a mesma regra na trava.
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
         and p_tenant_id in (select public.current_tenant_ids_com_papel('administrador')
                             union select public.current_tenant_ids_com_papel('financeiro'))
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
  'A janela da vw_fluxo_caixa que o Fluxo de caixa mostra, numa leitura só (JSON, na ordem da tela): o tenant pedido, se quem chama é administrador ou financeiro nele (990005); data do evento entre p_inicio e p_fim, sem transferência entre contas e, se p_empresas vier preenchido, só essas empresas (20261130990002).';
