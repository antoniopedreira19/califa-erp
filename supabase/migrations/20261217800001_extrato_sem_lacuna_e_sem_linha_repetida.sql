-- O extrato sem lacuna e sem linha repetida (decisão 327, 17/12/2026).
--
-- Pedido do Tiago (15 e 16/12, depois do resgate do BB de 03/12 que entrou
-- em dobro e pôs R$ 100 mil a mais no saldo): poder importar um OFX que
-- repete dias passados sem nada entrar em dobro, e travar o arquivo que pula
-- dia. Protótipo aprovado em 17/12 (artifact "Extrato sem lacuna e sem linha
-- repetida").
--
-- 1. Sem lacuna (trava dura, sem exceção). "Completo até D" é o maior
--    `_dia_completo_da_importacao` da conta (o arquivo gerado no próprio dia
--    em que termina traz esse dia pela metade). O arquivo que traz algum dia
--    depois de D tem de começar até o próximo dia útil bancário depois de D:
--    segunda a sexta, menos os feriados nacionais (`fiscal_feriados` com
--    `municipio is null`). O feriado municipal conta como dia útil: o banco
--    lança nele (o 08/12 de Salvador teve 244 linhas). Reimportar dias já
--    completos passa sempre. Recusado, nada é gravado: a exceção leva a
--    mensagem pronta (a tela de antes da decisão já a mostra) e, no DETAIL,
--    o que falta em JSON, para a tela nova explicar de que dia baixar.
--    Simulado em todas as importações da produção até 15/12: barraria só 3,
--    e as 3 eram buraco real (CS 17/11 com o 16/11 pela metade; CS 03/12 sem 01 e 02/12;
--    GoCrazy 08–09/12 sem 04 e 07/12).
--    A primeira importação de uma conta não tem trava (decidido 17/12: há
--    contas de investimento sem OFX, a conciliar de outro jeito).
--
-- 2. Sem linha repetida: em cada dia e valor, entra só o que o arquivo tem a
--    mais que o sistema. Primeiro a mesma linha (a mesma digital); o que
--    sobra dos dois lados se pareia uma para uma, como a mesma linha com o
--    histórico reescrito pelo banco (o Santander, do extrato do dia para o
--    definitivo; o BB, no texto do resgate). Isso generaliza e substitui as
--    duas exceções que a action fazia (`reescritasPeloBanco`, do Santander,
--    e `mesmoFitid`, do BB, decisão 198): o FITID do BB é data + sinal +
--    centavos e não identifica a linha.
--    O que o sistema tem a mais que o extrato completo de um dia só AVISA
--    (`sobras`): nada se apaga, e não há botão de apagar (decidido 17/12: o
--    usuário poderia apagar a linha certa sem querer). A linha repetida de
--    antes da regra sai por migration, com o OK do Tiago.
--
-- 3. O arquivo sem movimento vale: registra a importação e cobre os dias do
--    período (antes, "O arquivo não tem movimentos." deixava o dia sem
--    extrato, e o arquivo seguinte cairia na trava). Sem o período no
--    arquivo, ele é recusado.
--
-- 4. Uma importação por vez em cada conta (`pg_advisory_xact_lock`): duas
--    abas importando ao mesmo tempo contariam as mesmas linhas como novas.
--
-- 5. O fechamento (decisão 205) usa o mesmo "completo até": a checagem
--    "lançamento sem linha no banco" vale de o primeiro extrato da conta até
--    o último dia completo, e não só dentro do período de cada arquivo. Antes,
--    um dia sem extrato nenhum ficava de fora dela, e o fechamento passava por
--    cima do buraco.
--
-- 6. O Sandbox não tinha feriado nenhum: os nacionais são copiados da
--    produção para ele (só os que faltam), para a trava se comportar lá como
--    aqui.
--
-- Fora por agora (pendência do Tiago): a rede do "dia que não fecha em zero"
-- nas contas com aplicação automática.

-- ---------------------------------------------------------------------------
-- O próximo dia útil bancário e o último dia completo da conta
-- ---------------------------------------------------------------------------
create or replace function public._proximo_dia_util_bancario(p_tenant_id uuid, p_dia date)
returns date
language sql
stable
set search_path = public
as $$
  select min(d::date)
    from generate_series(p_dia + 1, p_dia + 30, interval '1 day') d
   where extract(isodow from d) < 6
     and not exists (
       select 1 from public.fiscal_feriados f
        where f.tenant_id = p_tenant_id and f.municipio is null and f.data = d::date
     );
$$;
revoke all on function public._proximo_dia_util_bancario(uuid, date) from public, anon, authenticated;

create or replace function public._extrato_completo_ate(p_conta_id uuid)
returns date
language sql
stable
set search_path = public
as $$
  select max(public._dia_completo_da_importacao(i.periodo_fim, i.gerado_em))
    from public.extrato_importacoes i
   where i.conta_bancaria_id = p_conta_id
     and i.periodo_fim is not null;
$$;
revoke all on function public._extrato_completo_ate(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- A importação
-- ---------------------------------------------------------------------------
create or replace function public.importar_extrato(p_conta_bancaria_id uuid, p_arquivo jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_uid          uuid;
  v_conta        contas_bancarias%rowtype;
  v_acct         text := regexp_replace(coalesce(p_arquivo->>'conta', ''), '\D', '', 'g');
  v_cadastro     text;
  v_numero       text;
  v_linhas       jsonb := coalesce(p_arquivo->'linhas', '[]'::jsonb);
  v_total        integer;
  v_novos        integer;
  v_imp_id       uuid;
  v_gerado       timestamptz := nullif(p_arquivo->>'gerado_em', '')::timestamptz;
  v_inicio       date;
  v_fim          date;
  v_fim_completo date;
  v_completo     date;
  v_precisa      date;
  v_faltam       jsonb;
  v_metade_em    timestamptz;
  v_rotulos      text[];
  v_a_inserir    jsonb;
  v_reconhecidas jsonb;
  v_sobras       jsonb;
begin
  select * into v_conta from public.contas_bancarias where id = p_conta_bancaria_id;
  if not found then raise exception 'Conta bancária não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_conta.tenant_id);

  if v_conta.cartao_credito_id is not null or v_conta.tipo = 'cartao_credito' then
    raise exception 'A fatura do cartão não se importa por aqui: o extrato é de conta bancária.';
  end if;
  if not v_conta.ativo then raise exception 'A conta % está inativa.', v_conta.nome; end if;

  v_numero := regexp_replace(coalesce(v_conta.numero_conta, '') || coalesce(v_conta.numero_conta_dv, ''), '\D', '', 'g');
  v_cadastro := regexp_replace(coalesce(v_conta.agencia, ''), '\D', '', 'g') || v_numero;
  if length(v_numero) < 4 then
    raise exception 'Cadastre a agência e o número da conta % para importar o extrato dela.', v_conta.nome;
  end if;
  if v_acct = '' or not (v_acct = v_cadastro or right(v_acct, length(v_numero)) = v_numero) then
    raise exception 'Este extrato é de outra conta (final %): abra a conta dele para importar.',
      coalesce(nullif(right(v_acct, 4), ''), '?');
  end if;

  if jsonb_typeof(v_linhas) <> 'array' then raise exception 'O arquivo não parece um extrato OFX válido.'; end if;
  v_total := jsonb_array_length(v_linhas);
  if v_total > 5000 then
    raise exception 'O arquivo tem % movimentos: importe um período menor (até 5.000).', v_total;
  end if;

  -- Uma importação por vez nesta conta (4).
  perform pg_advisory_xact_lock(hashtextextended('importar_extrato:' || v_conta.id::text, 0));

  -- O período do arquivo: o que ele declara, alargado pelas linhas que caem fora dele.
  select least(nullif(p_arquivo->>'inicio', '')::date, min((l->>'data')::date)),
         greatest(nullif(p_arquivo->>'fim', '')::date, max((l->>'data')::date))
    into v_inicio, v_fim
    from jsonb_array_elements(v_linhas) l;
  if v_inicio is null or v_fim is null then
    raise exception 'O arquivo não informa o período do extrato: baixe o OFX de novo no internet banking.';
  end if;
  v_fim_completo := public._dia_completo_da_importacao(v_fim, v_gerado);

  -- (1) Sem lacuna.
  v_completo := public._extrato_completo_ate(v_conta.id);
  if v_completo is not null and v_fim > v_completo then
    v_precisa := public._proximo_dia_util_bancario(v_conta.tenant_id, v_completo);
    if v_inicio > v_precisa then
      -- O dia que já entrou pela metade (o arquivo gerado no próprio dia).
      select i.gerado_em into v_metade_em
        from public.extrato_importacoes i
       where i.conta_bancaria_id = v_conta.id
         and i.periodo_fim = v_precisa
         and i.gerado_em is not null
         and (i.gerado_em at time zone 'America/Sao_Paulo')::date = v_precisa
       order by i.gerado_em desc
       limit 1;
      select coalesce(jsonb_agg(d::date order by d), '[]'::jsonb),
             array_agg(case when d::date = v_precisa and v_metade_em is not null
                            then 'o resto de ' || to_char(d, 'DD/MM') else to_char(d, 'DD/MM') end order by d)
        into v_faltam, v_rotulos
        from generate_series(v_precisa, v_inicio - 1, interval '1 day') d
       where extract(isodow from d) < 6
         and not exists (
           select 1 from public.fiscal_feriados f
            where f.tenant_id = v_conta.tenant_id and f.municipio is null and f.data = d::date
         );
      -- Recusado com exceção (nada é gravado): a mensagem vai pronta, e o
      -- detalhe (JSON) leva o que a tela usa para explicar.
      raise exception using
        errcode = 'P0001',
        message = case when cardinality(v_rotulos) = 1 then 'Falta ' else 'Faltam ' end
          || case when cardinality(v_rotulos) = 1 then v_rotulos[1]
                  else array_to_string(v_rotulos[1:cardinality(v_rotulos) - 1], ', ') || ' e ' || v_rotulos[cardinality(v_rotulos)] end
          || ' na ' || v_conta.nome || ': baixe o extrato a partir de ' || to_char(v_precisa, 'DD/MM') || '.',
        detail = jsonb_build_object(
          'motivo', 'lacuna',
          'faltam', v_faltam,
          'a_partir_de', v_precisa,
          'completo_ate', v_completo,
          'inicio_do_arquivo', v_inicio,
          'metade_hora', case when v_metade_em is null then null
                              else to_char(v_metade_em at time zone 'America/Sao_Paulo', 'HH24:MI') end
        )::text;
    end if;
  end if;

  -- (2) Sem linha repetida: dia e valor, contados.
  with arq as (
    select t.ord, (t.l->>'data')::date as data, round((t.l->>'valor')::numeric, 2) as valor,
           t.l->>'digital' as digital, coalesce(t.l->>'historico', '') as historico, t.l
      from jsonb_array_elements(v_linhas) with ordinality as t(l, ord)
  ),
  sis as (
    select e.id, e.data, e.valor, e.digital, e.historico, e.ordem
      from public.extrato_linhas e
     where e.tenant_id = v_conta.tenant_id
       and e.conta_bancaria_id = v_conta.id
       and e.data between v_inicio and v_fim
  ),
  -- A mesma linha: a mesma digital (que já leva o dia e o valor).
  exatas as (
    select a.ord, s.id from arq a join sis s on s.digital = a.digital
  ),
  arq_livre as (
    select a.*, row_number() over (partition by a.data, a.valor order by a.ord) as rn
      from arq a
     where not exists (select 1 from exatas x where x.ord = a.ord)
  ),
  sis_livre as (
    select s.*, row_number() over (partition by s.data, s.valor order by s.ordem, s.id) as rn
      from sis s
     where not exists (select 1 from exatas x where x.id = s.id)
  ),
  -- O que sobra dos dois lados, uma para uma: a mesma linha com outro histórico.
  pares as (
    select a.data, a.valor, a.historico as hist_arq, s.historico as hist_sis
      from arq_livre a
      join sis_livre s on s.data = a.data and s.valor = a.valor and s.rn = a.rn
  ),
  novas as (
    select a.l
      from arq_livre a
     where not exists (select 1 from sis_livre s where s.data = a.data and s.valor = a.valor and s.rn = a.rn)
  ),
  -- O que o sistema tem a mais que o extrato completo do dia: só aviso.
  sobra_grupo as (
    select s.data, s.valor
      from sis_livre s
     where s.data <= v_fim_completo
       and not exists (select 1 from arq_livre a where a.data = s.data and a.valor = s.valor and a.rn = s.rn)
     group by s.data, s.valor
  )
  select
    coalesce((select jsonb_agg(n.l) from novas n), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object(
                'data', p.data, 'valor', p.valor,
                'historicoNoSistema', p.hist_sis, 'historicoNoArquivo', p.hist_arq) order by p.data, p.valor)
                from pares p where p.hist_arq is distinct from p.hist_sis), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object(
                'data', g.data, 'valor', g.valor,
                'noArquivo', (select count(*) from arq a where a.data = g.data and a.valor = g.valor),
                'noSistema', (select count(*) from sis s where s.data = g.data and s.valor = g.valor),
                'historicos', (select jsonb_agg(s.historico order by s.ordem, s.id) from sis s where s.data = g.data and s.valor = g.valor))
                order by g.data, g.valor)
                from sobra_grupo g), '[]'::jsonb)
    into v_a_inserir, v_reconhecidas, v_sobras;

  insert into public.extrato_importacoes (
    tenant_id, conta_bancaria_id, arquivo_nome, banco_id, conta_no_arquivo,
    periodo_inicio, periodo_fim, gerado_em, saldo_banco, saldo_em, qtd_movimentos, importado_por
  ) values (
    v_conta.tenant_id, v_conta.id, substring(coalesce(nullif(btrim(p_arquivo->>'nome'), ''), 'extrato.ofx'), 1, 255),
    nullif(p_arquivo->>'banco_id', ''), v_acct,
    v_inicio, v_fim, v_gerado,
    nullif(p_arquivo->>'saldo', '')::numeric, nullif(p_arquivo->>'saldo_em', '')::date,
    v_total, v_uid
  )
  returning id into v_imp_id;

  with novas as (
    insert into public.extrato_linhas (
      tenant_id, conta_bancaria_id, importacao_id, digital, data, valor,
      tipo, historico, documento, fitid, ordem
    )
    select v_conta.tenant_id, v_conta.id, v_imp_id, l->>'digital', (l->>'data')::date,
           round((l->>'valor')::numeric, 2),
           nullif(l->>'tipo', ''), coalesce(l->>'historico', ''), nullif(l->>'documento', ''),
           nullif(l->>'fitid', ''), coalesce((l->>'ordem')::integer, 0)
      from jsonb_array_elements(v_a_inserir) l
    on conflict (tenant_id, conta_bancaria_id, digital) do nothing
    returning 1
  )
  select count(*)::int into v_novos from novas;

  update public.extrato_importacoes set qtd_novos = v_novos where id = v_imp_id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_conta.tenant_id, 'extrato_importacao', v_imp_id::text, 'extrato.importado', v_uid,
          jsonb_build_object('conta_bancaria_id', v_conta.id, 'arquivo', p_arquivo->>'nome',
                             'periodo_inicio', v_inicio, 'periodo_fim', v_fim,
                             'movimentos', v_total, 'novos', v_novos,
                             'reconhecidas', jsonb_array_length(v_reconhecidas),
                             'sobras', v_sobras));

  return jsonb_build_object(
    'ok', true,
    'importacao_id', v_imp_id,
    'movimentos', v_total,
    'novos', v_novos,
    'reconhecidas', v_reconhecidas,
    'sobras', v_sobras
  );
end;
$function$;

revoke all on function public.importar_extrato(uuid, jsonb) from public, anon;
grant execute on function public.importar_extrato(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- (5) O fechamento usa o mesmo "completo até"
-- ---------------------------------------------------------------------------
create or replace function public._condicoes_do_fechamento(p_conta_id uuid, p_ate date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_conta       contas_bancarias%rowtype;
  v_pendentes   integer;
  v_sem_linha   integer;
  v_saldo_banco numeric;
  v_saldo_em    date;
  v_banco       numeric;
  v_sistema     numeric;
  v_primeiro    date;
  v_completo    date;
begin
  select * into v_conta from public.contas_bancarias where id = p_conta_id;
  if not found or p_ate is null then
    return null;
  end if;

  select count(*)::int into v_pendentes
    from public.extrato_linhas l
   where l.conta_bancaria_id = p_conta_id
     and l.data >= v_conta.saldo_inicial_data
     and l.data <= p_ate
     and l.ignorada_em is null
     and not exists (select 1 from public.lancamentos_financeiros f where f.extrato_linha_id = l.id)
     and not exists (select 1 from public.historico_movimentos h where h.extrato_linha_id = l.id);

  -- De o primeiro extrato da conta até o último dia completo: um dia sem
  -- extrato no meio não fica de fora (decisão 327).
  select min(i.periodo_inicio) into v_primeiro
    from public.extrato_importacoes i
   where i.conta_bancaria_id = p_conta_id;
  v_completo := public._extrato_completo_ate(p_conta_id);

  select count(*)::int into v_sem_linha
    from (
      select f.data_movimento as data
        from public.lancamentos_financeiros f
       where f.conta_bancaria_id = p_conta_id
         and f.extrato_linha_id is null
         and f.data_movimento >= v_conta.saldo_inicial_data
         and f.data_movimento <= p_ate
      union all
      select h.data
        from public._historico_cauda_da_conta(p_conta_id, null, p_ate) h
       where h.extrato_linha_id is null
    ) s
   where v_primeiro is not null
     and s.data >= v_primeiro
     and s.data <= v_completo;

  select i.saldo_banco, i.saldo_em into v_saldo_banco, v_saldo_em
    from public.extrato_importacoes i
   where i.conta_bancaria_id = p_conta_id and i.saldo_banco is not null and i.saldo_em is not null
   order by i.saldo_em desc, i.created_at desc
   limit 1;
  if v_saldo_banco is not null then
    v_banco := v_saldo_banco
      - coalesce((select sum(valor) from public.extrato_linhas
                   where conta_bancaria_id = p_conta_id and data > p_ate and data <= v_saldo_em), 0)
      + coalesce((select sum(valor) from public.extrato_linhas
                   where conta_bancaria_id = p_conta_id and data > v_saldo_em and data <= p_ate), 0);
  end if;

  v_sistema := v_conta.saldo_inicial;
  if p_ate >= v_conta.saldo_inicial_data then
    v_sistema := v_sistema + coalesce((
      select sum(case when natureza = 'entrada' then valor else -valor end)
        from public.lancamentos_financeiros
       where conta_bancaria_id = p_conta_id
         and data_movimento >= v_conta.saldo_inicial_data
         and data_movimento <= p_ate), 0)
      + coalesce((select sum(h.valor) from public._historico_cauda_da_conta(p_conta_id, null, p_ate) h), 0);
  end if;

  return jsonb_build_object(
    'ate', p_ate,
    'linhas_pendentes', v_pendentes,
    'sem_linha', v_sem_linha,
    'saldo_banco', round(v_banco, 2),
    'saldo_sistema', round(v_sistema, 2),
    'diferenca', case when v_banco is null then null else round(v_banco - v_sistema, 2) end
  );
end;
$function$;
revoke all on function public._condicoes_do_fechamento(uuid, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- (6) Os feriados nacionais no Sandbox
-- ---------------------------------------------------------------------------
insert into public.fiscal_feriados (tenant_id, data, nome, municipio)
select sb.id, f.data, f.nome, null
  from public.fiscal_feriados f
  join public.tenants pr on pr.id = f.tenant_id and pr.nome = 'Agência California'
  cross join public.tenants sb
 where sb.nome = 'California Sandbox'
   and f.municipio is null
   and not exists (
     select 1 from public.fiscal_feriados x
      where x.tenant_id = sb.id and x.data = f.data and x.municipio is null
   );
