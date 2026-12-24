-- =====================================================================
-- A errata e o save da mesma edição, gravados juntos (decisão 359)
--
-- Com o "Editar planilha" aberto, a pessoa passa a definir também o save
-- das linhas (até aqui ele ficava travado: decisão 099 §15). Ao confirmar,
-- a errata e os pedidos de save entram NUMA TRANSAÇÃO SÓ: se um saldo não
-- cobre, ou a linha tem PP, nada é gravado e a tela mostra o motivo.
--
-- Continuam sendo dois registros, com as aprovações de hoje: a errata, que
-- o financeiro revisa, e o pedido de save em lote (decisão 325), que ele
-- aprova. Juntar as duas liberações numa só fica para a próxima entrega.
--
-- Aditiva:
--   1. `registrar_errata_do_job` devolve também o id das linhas novas (a
--      chave `novas`, além das duas de hoje). O corpo não muda em mais nada:
--      a troca é feita sobre a definição viva, e a migration para se o
--      trecho esperado não estiver lá.
--   2. `registrar_errata_com_saves`, nova: registra a errata e, com os ids
--      das linhas, pede os saves por `save_pedir_lote`. Roda como o usuário;
--      as duas funções que chama têm as travas de sempre.
-- =====================================================================

do $$
declare
  v_def  text := pg_get_functiondef('public.registrar_errata_do_job(uuid, jsonb)'::regprocedure);
  v_de   text := 'return jsonb_build_object(''errata_id'', v_errata_id, ''bvs_cancelados'', v_bvs);';
  v_para text := 'return jsonb_build_object(''errata_id'', v_errata_id, ''bvs_cancelados'', v_bvs, ''novas'', v_novas);';
begin
  if position(v_para in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_de, ''))) <> length(v_de) then
    raise exception 'registrar_errata_do_job mudou: confira o retorno antes de aplicar.';
  end if;
  execute replace(v_def, v_de, v_para);
end;
$$;

create or replace function public.registrar_errata_com_saves(
  p_job_id uuid,
  p jsonb,
  p_saves jsonb,
  p_substitui_pronta boolean default false
)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_res     jsonb;
  v_novas   jsonb;
  s         jsonb;
  v_pedidos jsonb;
  v_lotes   jsonb := '[]'::jsonb;
begin
  if p_substitui_pronta then
    v_res := public.registrar_errata_substituindo_pronta(p_job_id, p);
  else
    v_res := public.registrar_errata_do_job(p_job_id, p);
  end if;
  v_novas := coalesce(v_res->'novas', '{}'::jsonb);

  -- Um pedido por tipo (gerar, consumir). A linha criada nesta errata vem
  -- pela chave dela e vira o id que acabou de nascer.
  for s in select * from jsonb_array_elements(coalesce(p_saves, '[]'::jsonb))
  loop
    select jsonb_agg(
             case when v_novas ? (x->>'linha')
                  then jsonb_set(x, '{linha}', v_novas->(x->>'linha'))
                  else x end
             order by n)
      into v_pedidos
      from jsonb_array_elements(coalesce(s->'pedidos', '[]'::jsonb)) with ordinality as t(x, n);
    v_lotes := v_lotes || to_jsonb(public.save_pedir_lote(p_job_id, v_pedidos, s->'numeros', s->'errata'));
  end loop;

  return v_res || jsonb_build_object('lotes', v_lotes);
end;
$function$;

comment on function public.registrar_errata_com_saves(uuid, jsonb, jsonb, boolean) is
  'Decisão 359: registra a errata e os pedidos de save definidos na mesma edição, numa transação.';

revoke all on function public.registrar_errata_com_saves(uuid, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.registrar_errata_com_saves(uuid, jsonb, jsonb, boolean) to authenticated, service_role;
