-- =============================================================================
-- Histórico dos cartões: a data da compra se corrige na tela (decisão 316)
-- =============================================================================
-- A planilha tem datas impossíveis ("27/05/0205"), que entram sem data. Até
-- aqui só uma carga nova corrigia. Agora a pessoa corrige no lançamento, e a
-- data da tela prevalece sobre a planilha, como já acontece com a conta.
--
-- • `historico_cartoes_datas`: a data corrigida, pela chave `codigo` (o
--   ID_LANCAMENTO), fora da carga: trocar ou desfazer a planilha não a apaga.
--   Tabela própria, e não uma coluna em `historico_cartoes_classificacoes`,
--   porque lá a existência da linha quer dizer "a conta foi definida na tela":
--   corrigir só a data não pode confirmar a sugestão de tipo.
-- • `vw_historico_cartoes`: `data_compra` passa a ser a que vale; entram, no
--   fim, `data_da_planilha` e `data_na_tela`.
-- • `historico_cartoes_lista`: as mesmas duas no fim do array. O código que já
--   está no ar lê pela posição e segue funcionando.
-- • `historico_cartoes_salvar`: salva a conta e a data de UM lançamento, as
--   duas ou nenhuma. O lote continua em `historico_cartoes_classificar`.
--
-- A data vai de 01/01/2015 ao fim do mês em que a fatura vence: depois disso a
-- compra não poderia estar nela. Nenhum valor, fatura ou total muda.
--
-- Migration aditiva: uma tabela e uma função novas; a view e a lista são
-- recriadas com as mesmas colunas e duas a mais. Nenhum dado é alterado.
-- =============================================================================

set local lock_timeout = '5s';

create table public.historico_cartoes_datas (
  tenant_id      uuid not null references public.tenants(id) on delete restrict,
  codigo         text not null check (length(btrim(codigo)) between 1 and 40),
  data_compra    date not null check (data_compra >= date '2015-01-01'),
  corrigida_por  uuid not null references public.profiles(id),
  corrigida_em   timestamptz not null default now(),
  primary key (tenant_id, codigo)
);
comment on table public.historico_cartoes_datas is
  'A data da compra corrigida na tela para um lançamento do histórico dos cartões (decisão 316). Prevalece sobre a planilha e sobrevive à troca de carga.';
create index idx_hist_cartoes_datas_por on public.historico_cartoes_datas (corrigida_por);

alter table public.historico_cartoes_datas enable row level security;
create policy historico_cartoes_datas_select on public.historico_cartoes_datas
  for select to authenticated
  using (tenant_id in (select public.current_tenant_ids_com_papel('administrador'))
      or tenant_id in (select public.current_tenant_ids_com_papel('financeiro')));
revoke all on public.historico_cartoes_datas from public, anon, authenticated;
grant select on public.historico_cartoes_datas to authenticated;

create or replace view public.vw_historico_cartoes with (security_invoker = true) as
select
  l.id, l.tenant_id, l.carga_id, l.codigo,
  l.cartao_final, l.titular, l.banco, l.bandeira, l.cartao_em_uso,
  l.fatura_fechamento, l.fatura_vencimento, coalesce(d.data_compra, l.data_compra) as data_compra,
  l.descricao_original, l.estabelecimento, l.parcela_atual, l.parcela_total,
  l.valor, l.tipo_lancamento, l.centro_custo, l.observacao,
  case when k.codigo is not null then k.plano_conta_tipo_id else l.plano_conta_tipo_id end as plano_conta_tipo_id,
  case when k.codigo is not null then k.plano_conta_subtipo_id else l.plano_conta_subtipo_id end as plano_conta_subtipo_id,
  (k.codigo is null and l.tipo_sugerido) as tipo_sugerido,
  (k.codigo is not null) as classificado_na_tela,
  l.aba_origem, l.linha_origem, l.cartao_titulo, l.alerta,
  l.data_compra as data_da_planilha,
  (d.codigo is not null) as data_na_tela
from public.historico_cartoes_lancamentos l
join public.historico_cartoes_cargas c on c.id = l.carga_id and c.situacao = 'ativa'
left join public.historico_cartoes_classificacoes k on k.tenant_id = l.tenant_id and k.codigo = l.codigo
left join public.historico_cartoes_datas d on d.tenant_id = l.tenant_id and d.codigo = l.codigo;

create or replace function public.historico_cartoes_lista(p_tenant_id uuid, p_vencimento date default null)
returns json
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(json_agg(json_build_array(
           v.codigo, v.cartao_final, v.titular, v.fatura_fechamento, v.fatura_vencimento, v.data_compra,
           v.estabelecimento, nullif(v.descricao_original, v.estabelecimento), v.parcela_atual, v.parcela_total,
           v.valor, v.tipo_lancamento, v.centro_custo, v.observacao,
           t.codigo, s.codigo, v.tipo_sugerido, v.classificado_na_tela,
           v.aba_origem, v.linha_origem, v.cartao_titulo, v.alerta,
           v.data_da_planilha, v.data_na_tela
         ) order by v.data_compra desc nulls last, v.linha_origem, v.codigo), '[]'::json)
    from public.vw_historico_cartoes v
    left join public.plano_contas_tipos t on t.id = v.plano_conta_tipo_id
    left join public.plano_contas_subtipos s on s.id = v.plano_conta_subtipo_id
   where v.tenant_id = p_tenant_id
     and (p_vencimento is null or v.fatura_vencimento = p_vencimento);
$$;

-- `p_mudanca` leva só o que muda: {"conta": {"tipo_id", "subtipo_id"}, "data"}.
-- "data": null tira a correção e volta à data da planilha.
create function public.historico_cartoes_salvar(p_tenant_id uuid, p_codigo text, p_mudanca jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := public._exige_financeiro_historico_cartoes(p_tenant_id);
  v_atual record;
  v_nova  date;
begin
  if jsonb_typeof(p_mudanca) is distinct from 'object' or not (p_mudanca ? 'conta' or p_mudanca ? 'data') then
    raise exception 'Nada mudou neste lançamento.';
  end if;
  select data_compra, data_da_planilha, data_na_tela, fatura_vencimento into v_atual
    from public.vw_historico_cartoes
   where tenant_id = p_tenant_id and codigo = p_codigo;
  if not found then
    raise exception 'A planilha foi trocada enquanto você editava. Atualize a página e tente de novo.';
  end if;

  if p_mudanca ? 'conta' then
    perform public.historico_cartoes_classificar(
      p_tenant_id, array[p_codigo],
      (p_mudanca->'conta'->>'tipo_id')::uuid, (p_mudanca->'conta'->>'subtipo_id')::uuid
    );
  end if;

  if p_mudanca ? 'data' then
    v_nova := (p_mudanca->>'data')::date;
    if v_nova is null or v_nova is not distinct from v_atual.data_da_planilha then
      delete from public.historico_cartoes_datas where tenant_id = p_tenant_id and codigo = p_codigo;
      v_nova := v_atual.data_da_planilha;
    else
      if v_nova < date '2015-01-01' or v_nova >= (v_atual.fatura_vencimento + interval '1 month')::date then
        raise exception 'A data da compra vai até o fim do mês em que a fatura vence (%).', to_char(v_atual.fatura_vencimento, 'MM/YYYY');
      end if;
      insert into public.historico_cartoes_datas as d (tenant_id, codigo, data_compra, corrigida_por)
      values (p_tenant_id, p_codigo, v_nova, v_uid)
      on conflict (tenant_id, codigo) do update
        set data_compra = excluded.data_compra, corrigida_por = excluded.corrigida_por, corrigida_em = now();
    end if;
    insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
    values (p_tenant_id, 'historico_cartoes_lancamento', p_codigo, 'historico_cartoes.data_corrigida', v_uid,
            jsonb_build_object('antes', v_atual.data_compra, 'depois', v_nova, 'na_planilha', v_atual.data_da_planilha));
  end if;
end;
$$;
revoke all on function public.historico_cartoes_salvar(uuid, text, jsonb) from public, anon;
grant execute on function public.historico_cartoes_salvar(uuid, text, jsonb) to authenticated;
