-- Decisão 358 (ajuste do mesmo dia): a leitura da faixa da Movimentação
-- devolve também 'fechavel', o dia mais recente que dá para fechar: o saldo
-- informado depois do fechamento ativo que bate ao centavo com o sistema e
-- sem nada a conciliar até o dia. Sem isso, um saldo mais novo que ainda não
-- bate escondia um dia anterior que já podia fechar. Olha os 30 saldos
-- informados mais recentes. Só leitura; `fechar_conciliacao_pelo_saldo` não
-- muda (confere tudo de novo ao fechar).

create or replace function public.conferencia_da_conta(p_conta_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_c       contas_bancarias%rowtype;
  v_s       saldos_informados%rowtype;
  v_r       record;
  v_ate     date;
  v_hoje    date := (now() at time zone 'America/Sao_Paulo')::date;
  v_sistema numeric;
  v_falta   jsonb;
  v_fechavel jsonb;
begin
  select * into v_c from public.contas_bancarias where id = p_conta_id;
  if not found then return null; end if;
  perform public._exige_financeiro_conciliacao(v_c.tenant_id);

  select f.ate into v_ate from public.conciliacao_fechamentos f where f.conta_bancaria_id = v_c.id and f.ativo;

  -- O último saldo informado (o mais recente do dia mais recente).
  select * into v_s from public.saldos_informados s
   where s.conta_bancaria_id = v_c.id
   order by s.data desc, s.informado_em desc
   limit 1;

  if v_s.id is not null then
    v_sistema := public._saldo_da_conta_no_dia(v_c.id, v_s.data);
    v_falta := public._a_conciliar_ate(v_c.id, v_s.data);
  end if;

  -- O dia mais recente que fecha: o último saldo de cada dia, depois do
  -- fechamento, que bate e não tem nada a conciliar até ele.
  for v_r in
    select distinct on (s.data) s.data, s.valor
      from public.saldos_informados s
     where s.conta_bancaria_id = v_c.id
       and (v_ate is null or s.data > v_ate)
     order by s.data desc, s.informado_em desc
     limit 30
  loop
    if abs(v_r.valor - public._saldo_da_conta_no_dia(v_c.id, v_r.data)) < 0.005
       and (public._a_conciliar_ate(v_c.id, v_r.data)->>'n')::int = 0 then
      v_fechavel := jsonb_build_object('data', v_r.data, 'valor', v_r.valor);
      exit;
    end if;
  end loop;

  return jsonb_build_object(
    'hoje', v_hoje,
    'fechado_ate', v_ate,
    'a_conciliar_hoje', public._a_conciliar_ate(v_c.id, v_hoje),
    'fechavel', v_fechavel,
    'ultimo', case when v_s.id is null then null else jsonb_build_object(
      'data', v_s.data,
      'valor', v_s.valor,
      'sistema', v_sistema,
      'diferenca', round(v_s.valor - v_sistema, 2),
      'a_conciliar', v_falta,
      'comprovante_path', v_s.comprovante_path,
      'comprovante_nome', v_s.comprovante_nome,
      'informado_em', v_s.informado_em,
      'informado_por', (select p.nome from public.profiles p where p.id = v_s.informado_por)
    ) end
  );
end;
$$;

revoke all on function public.conferencia_da_conta(uuid) from public, anon;
grant execute on function public.conferencia_da_conta(uuid) to authenticated;
