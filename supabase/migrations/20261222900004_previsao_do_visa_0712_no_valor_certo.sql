-- A previsão do cartão Visa (Cartao 0386) de 07/12/2026 na BB California, no
-- valor certo: R$ 43.912,74, e não R$ 49.912,74.
--
-- A planilha de 13/12, de onde vieram as previsões ativas, tinha o valor
-- digitado errado. O banco mostra R$ 43.912,74, e as planilhas de 05/12, 20/12
-- e 22/12 também. Com o valor errado, a linha do banco não achava o par, e a
-- tela não edita o valor de uma previsão.
--
-- SOBRESCREVE dado: com o OK explícito do Tiago em 22/12/2026. Depois dela, a
-- linha foi conciliada pela tela. A próxima carga de previsões passa a
-- ligação para a linha nova pelo conteúdo (conta, valor e fornecedor), por
-- isso a digital fica como está.
--
-- Travas: só roda com a previsão e a linha do banco como no diagnóstico.
-- Rodar de novo não faz nada.

do $$
declare
  v_ator constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem autorizou
  v_id   constant uuid := '6104448f-161f-468a-9231-09eb5979ac13'; -- a previsão
  v_h    historico_movimentos%rowtype;
begin
  select * into v_h from public.historico_movimentos where id = v_id for update;
  if not found or v_h.valor = -43912.74 then
    raise notice 'A previsão já está certa ou já foi trocada por outra carga: nada a fazer.';
    return;
  end if;
  if v_h.valor <> -49912.74 or v_h.debito_planilha is distinct from 49912.74
     or v_h.data <> date '2026-12-07' or v_h.extrato_linha_id is not null or v_h.lancamento_id is not null
     or exists (select 1 from public.historico_movimento_baixas b where b.historico_movimento_id = v_id) then
    raise exception 'A previsão mudou desde o diagnóstico; nada foi feito.';
  end if;
  if not exists (select 1 from public.extrato_linhas x
                  where x.id = 'a5e0dbf3-bba9-428c-bdd7-d54a32c32bd8' and x.conta_bancaria_id = v_h.conta_bancaria_id
                    and x.data = date '2026-12-07' and x.valor = -43912.74 and x.conciliada_como is null) then
    raise exception 'A linha do banco não está como no diagnóstico; nada foi feito.';
  end if;

  update public.historico_movimentos set valor = -43912.74, debito_planilha = 43912.74 where id = v_id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_h.tenant_id, 'historico_movimento', v_id::text, 'historico.previsao_valor_corrigido', v_ator,
          jsonb_build_object('aba', v_h.aba, 'linha', v_h.linha, 'data', v_h.data, 'de', v_h.valor, 'para', -43912.74,
                             'motivo', 'Erro de digitação da planilha de 13/12; o banco e a planilha de 22/12 têm 43.912,74',
                             'via', 'migration'));
end $$;
