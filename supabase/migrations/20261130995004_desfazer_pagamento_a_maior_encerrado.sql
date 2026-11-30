-- Decisão 290: o Desfazer da linha com pagamento a maior ENCERRADO sem nada
-- ter voltado desfaz igual (o título a recuperar já saiu no encerramento). O
-- que prende a linha é só o que voltou: devolução ou abatimento.
create or replace function public._desfazer_pagamento_a_maior_da_linha(p_linha_id uuid)
returns void
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_pm    pagamentos_a_maior%rowtype;
  v_lanc  uuid;
  v_j     jsonb;
begin
  for v_pm in select * from public.pagamentos_a_maior where extrato_linha_id = p_linha_id for update loop
    -- Encerrado sem nada voltar, o título a recuperar já saiu: desfaz igual.
    -- O que já voltou (devolução ou abatimento) prende a linha.
    if v_pm.recuperar_avulsa_id is not null and public._bruto_baixado('avulsa_baixa', v_pm.recuperar_avulsa_id) > 0.004 then
      raise exception 'O valor a recuperar % já teve devolução ou abatimento: desfaça aquela linha antes.',
        (select codigo from public.contas_avulsas where id = v_pm.recuperar_avulsa_id);
    end if;

    if v_pm.origem = 'juros_reclassificados' then
      v_j := v_pm.juros_antes;
      update public.lancamentos_financeiros
         set origem = 'juros_baixa', conta_avulsa_id = (v_j->>'conta_avulsa_id')::uuid,
             juros_de_lancamento_id = (v_j->>'juros_de_lancamento_id')::uuid,
             pedido_compra_id = (v_j->>'pedido_compra_id')::uuid, pedido_compra_parcela_id = (v_j->>'pedido_compra_parcela_id')::uuid,
             job_id = (v_j->>'job_id')::uuid,
             plano_conta_tipo_id = (v_j->>'plano_conta_tipo_id')::uuid, plano_conta_subtipo_id = (v_j->>'plano_conta_subtipo_id')::uuid,
             descricao = v_j->>'descricao'
       where id = (v_j->>'lancamento_id')::uuid;
    else
      for v_lanc in select l.id from public.lancamentos_financeiros l where l.conta_avulsa_id = v_pm.saida_avulsa_id loop
        perform public._apagar_lancamento_de_baixa(v_lanc);
      end loop;
    end if;

    delete from public.pagamentos_a_maior where id = v_pm.id;
    if v_pm.recuperar_avulsa_id is not null then
      delete from public.contas_avulsas_regionais where conta_avulsa_id = v_pm.recuperar_avulsa_id;
      delete from public.contas_avulsas where id = v_pm.recuperar_avulsa_id;
    end if;
    delete from public.contas_avulsas_regionais where conta_avulsa_id = v_pm.saida_avulsa_id;
    delete from public.contas_avulsas where id = v_pm.saida_avulsa_id;
  end loop;
end;
$$;
revoke all on function public._desfazer_pagamento_a_maior_da_linha(uuid) from public, anon, authenticated;
