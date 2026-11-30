-- Decisão 290 (correção achada no teste do Sandbox, 30/11/2026): o Desfazer da
-- linha com pagamento a maior cancelava a saída do excesso ANTES de listar as
-- baixas a cancelar. Apagar o lançamento da saída aciona o gatilho
-- `trg_lancamento_desliga_a_linha`, que solta a linha inteira: a baixa do
-- título (a PP paga a mais) deixava de estar ligada, não entrava na lista e
-- ficava baixada, sem linha. Agora as baixas são listadas primeiro (sem a
-- saída do pagamento a maior) e o pagamento a maior sai no fim da linha.

create or replace function public.desfazer_conciliacao(p_linha_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid       uuid;
  v_linha     extrato_linhas%rowtype;
  r_linha     extrato_linhas%rowtype;
  r_l         lancamentos_financeiros%rowtype;
  d           jsonb;
  v_cancelar  jsonb := '[]'::jsonb;
  v_item      jsonb;
  v_linhas    uuid[] := '{}';
  v_cor       baixa_correcoes%rowtype;
  v_ret       numeric;
  v_tr        transferencias_contas%rowtype;
  v_perna     record;
begin
  select * into v_linha from public.extrato_linhas where id = p_linha_id for update;
  if not found then raise exception 'Linha do extrato não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);

  perform public._exige_periodo_aberto(l.conta_bancaria_id, l.data)
     from public.extrato_linhas l
    where l.id = v_linha.id or (v_linha.grupo is not null and l.grupo = v_linha.grupo);
  perform public._exige_periodo_aberto(f.conta_bancaria_id, f.data_movimento)
     from public.lancamentos_financeiros f
     join public.extrato_linhas l on l.id = f.extrato_linha_id
    where l.id = v_linha.id or (v_linha.grupo is not null and l.grupo = v_linha.grupo);

  for r_linha in
    select * from public.extrato_linhas
     where id = v_linha.id or (v_linha.grupo is not null and grupo = v_linha.grupo)
     order by ordem
     for update
  loop
    v_linhas := v_linhas || r_linha.id;

    if r_linha.ignorada_em is not null then
      update public.extrato_linhas
         set ignorada_em = null, ignorada_por = null, motivo_ignorada = null, sem_auto = true
       where id = r_linha.id;
      continue;
    end if;

    -- A linha mista (decisão 281): solta os dois lados, devolve as datas e
    -- apaga os pares baixa × planilha que ela criou. Nada a cancelar.
    if r_linha.conciliada_como = 'misto' then
      delete from public.historico_movimento_baixas b
       using jsonb_array_elements(coalesce(r_linha.desfazer->'pares', '[]'::jsonb)) x
       where b.historico_movimento_id = (x->>'historico_movimento_id')::uuid
         and b.lancamento_id = (x->>'lancamento_id')::uuid;
      update public.historico_movimentos set extrato_linha_id = null where extrato_linha_id = r_linha.id;
      update public.lancamentos_financeiros set extrato_linha_id = null where extrato_linha_id = r_linha.id;
      for d in select value from jsonb_array_elements(coalesce(r_linha.desfazer->'datas', '[]'::jsonb)) loop
        if exists (select 1 from public.lancamentos_financeiros where id = (d->>'id')::uuid) then
          perform public._mudar_data_do_lancamento((d->>'id')::uuid, (d->>'de')::date);
        end if;
      end loop;
      update public.extrato_linhas
         set conciliada_como = null, conciliada_em = null, conciliada_por = null, desfazer = null,
             grupo = null, resolvida_sozinha = null, sem_auto = true
       where id = r_linha.id;
      continue;
    end if;

    -- A linha do histórico (A6): solta a cauda; nada a cancelar.
    if r_linha.conciliada_como = 'historico' then
      update public.historico_movimentos set extrato_linha_id = null where extrato_linha_id = r_linha.id;
      update public.extrato_linhas
         set conciliada_como = null, conciliada_em = null, conciliada_por = null, desfazer = null,
             grupo = null, resolvida_sozinha = null, sem_auto = true
       where id = r_linha.id;
      continue;
    end if;

    if not exists (select 1 from public.lancamentos_financeiros where extrato_linha_id = r_linha.id) then
      continue;
    end if;

    if r_linha.conciliada_como in ('baixa', 'avulso') then
      for r_l in
        select * from public.lancamentos_financeiros f
         where f.extrato_linha_id = r_linha.id and f.origem <> 'juros_baixa'
           -- Decisão 290: a saída do pagamento a maior não se cancela: ela sai
           -- junto com o valor a recuperar, logo abaixo.
           and not exists (select 1 from public.pagamentos_a_maior p
                            where p.extrato_linha_id = r_linha.id and p.saida_avulsa_id = f.conta_avulsa_id)
      loop
        v_item := public._cancelamento_da_baixa(r_l);
        if v_item is not null and not v_cancelar @> jsonb_build_array(v_item) then
          v_cancelar := v_cancelar || jsonb_build_array(v_item);
        end if;
      end loop;
      update public.extrato_linhas set sem_auto = true where id = r_linha.id;
    elsif r_linha.conciliada_como in ('regra', 'par') then
      if r_linha.conciliada_como = 'regra' and r_linha.desfazer ? 'regra_id' then
        update public.extrato_regras set usos = greatest(usos - 1, 0) where id = (r_linha.desfazer->>'regra_id')::uuid;
      end if;
      if r_linha.conciliada_como = 'regra' and r_linha.desfazer ? 'transferencia_id' then
        -- A regra de transferência: as duas pernas e a transferência saem.
        select * into v_tr from public.transferencias_contas
         where id = (r_linha.desfazer->>'transferencia_id')::uuid for update;
        if found then
          perform public._exige_periodo_aberto(f.conta_bancaria_id, f.data_movimento)
             from public.lancamentos_financeiros f where f.transferencia_id = v_tr.id;
          for v_perna in
            select l.id from public.lancamentos_financeiros l where l.transferencia_id = v_tr.id for update
          loop
            perform public._apagar_lancamento_de_baixa(v_perna.id);
          end loop;
          delete from public.transferencias_contas where id = v_tr.id;
          insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
          values (v_tr.tenant_id, 'transferencia_contas', v_tr.id::text, 'transferencia.excluida', v_uid,
                  jsonb_build_object('codigo', v_tr.codigo, 'valor', v_tr.valor, 'data_prevista', v_tr.data_prevista,
                                     'conta_origem_id', v_tr.conta_origem_id, 'conta_destino_id', v_tr.conta_destino_id,
                                     'motivo', 'Conciliação pela regra desfeita', 'extrato_linha_id', r_linha.id));
        end if;
      end if;
      delete from public.lancamentos_financeiros
       where extrato_linha_id = r_linha.id and origem in ('manual', 'devolucao_bancaria');
    elsif r_linha.conciliada_como = 'correcao' then
      select * into v_cor from public.baixa_correcoes where id = (r_linha.desfazer->>'correcao_id')::uuid for update;
      if not found then raise exception 'A correção desta linha não foi achada.'; end if;
      perform public.cancelar_baixa_lancamento(v_cor.lancamento_id, 'Correção pela conciliação com o banco desfeita');
      select coalesce(sum((x->>'valor')::numeric), 0) into v_ret from jsonb_array_elements(v_cor.de->'retencoes') x;
      perform public._refazer_baixa(
        v_cor.documento_origem, v_cor.documento_id, (v_cor.de->>'data')::date, r_linha.conta_bancaria_id,
        (v_cor.de->>'tipo_id')::uuid, (v_cor.de->>'subtipo_id')::uuid, (v_cor.de->>'forma')::forma_pagamento,
        (v_cor.de->>'principal')::numeric + v_ret, v_cor.de->'retencoes', (v_cor.de->>'juros')::numeric);
      update public.baixa_correcoes set desfeita_em = now(), desfeita_por = v_uid where id = v_cor.id;
    else
      update public.lancamentos_financeiros set extrato_linha_id = null where extrato_linha_id = r_linha.id;
      for d in select value from jsonb_array_elements(coalesce(r_linha.desfazer->'datas', '[]'::jsonb)) loop
        if exists (select 1 from public.lancamentos_financeiros where id = (d->>'id')::uuid) then
          perform public._mudar_data_do_lancamento((d->>'id')::uuid, (d->>'de')::date);
        end if;
      end loop;
    end if;

    -- Decisão 290: o pagamento a maior registrado nesta linha sai DEPOIS de
    -- listar as baixas a cancelar (apagar o lançamento da saída solta a linha
    -- pelo gatilho `trg_lancamento_desliga_a_linha`; antes, a baixa do título
    -- não entrava na lista e ficava sem cancelar). Os juros reclassificados
    -- voltam a ser juros e saem com a baixa do título.
    perform public._desfazer_pagamento_a_maior_da_linha(r_linha.id);

    if r_linha.conciliada_como is distinct from 'baixa' and r_linha.conciliada_como is distinct from 'avulso' then
      update public.extrato_linhas
         set conciliada_como = null, conciliada_em = null, conciliada_por = null, desfazer = null,
             grupo = null, resolvida_sozinha = null, sem_auto = true
       where id = r_linha.id;
    end if;
  end loop;

  perform public._auditar_extrato(v_linha, 'extrato.conciliacao_desfeita', v_uid,
    jsonb_build_object('linhas', to_jsonb(v_linhas), 'como', v_linha.conciliada_como,
                       'ignorada', v_linha.ignorada_em is not null, 'cancelar', v_cancelar));
  return jsonb_build_object('linhas', to_jsonb(v_linhas), 'cancelar', v_cancelar);
end;
$function$;
