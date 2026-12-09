-- "Trocar pela baixa" (decisão 301) feito por migration em dois pagamentos
-- PJ da folha 11/2026 na Santander, a pedido do Financeiro (2026-12-09):
--
--   AV-00606 · 14.000,00 · linha do banco de 03/12 (411371e0)
--   AV-00546 ·  5.500,00 · linha do banco de 03/12 (8bdda3d6)
--
-- As duas linhas do banco estão conciliadas só com a planilha (previsão da
-- Fin). A tela não oferece a troca porque o favorecido foi digitado na
-- planilha com outro sobrenome, e a regra pede dois nomes em comum. O
-- Financeiro confirmou que é a mesma pessoa e pediu para não alterar a
-- planilha.
--
-- Faz o mesmo que `trocarPlanilhaPelaBaixa` (actions-conciliacao.ts), com as
-- mesmas funções do banco e as travas delas:
--   1. desfazer_conciliacao: tira a linha da planilha;
--   2. conciliar_linha (ligacao): liga a baixa à linha;
--   3. ligar_baixa_ao_historico: prende a previsão da planilha à baixa.
-- As funções exigem sessão de admin/financeiro: a migration roda com a
-- identidade de quem conduziu a correção (só nesta transação), e a
-- auditoria registra essa pessoa.
--
-- Segura: para tudo (exceção, nada fica pela metade) se a linha não estiver
-- mais ligada só àquela previsão, ou se o título não tiver exatamente uma
-- baixa sem linha, na Santander, no valor da linha.

do $$
declare
  c_conta constant uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae';
  c_quem  constant uuid := '1545b5db-fefc-48d8-b906-41f18268cb08';
  par     record;
  v_lanc  uuid;
  v_n     integer;
  v_tenant uuid;
begin
  perform set_config('request.jwt.claims',
                     json_build_object('sub', c_quem, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', c_quem::text, true);

  for par in
    select * from (values
      ('f8c1aad3-ddad-4137-b7d1-ac695c8fd6ac'::uuid, 'AV-00606', '411371e0-1a87-4834-95fa-912e2c8e3098'::uuid, '696d6730-8231-4b3d-9211-6452c5c9513b'::uuid, -14000.00::numeric),
      ('4385a359-7a3b-4c31-9286-575b325ee413'::uuid, 'AV-00546', '8bdda3d6-1d08-4f30-886a-c2bd111da006'::uuid, '37ba2f60-9902-4488-9bd9-91924bcb7f73'::uuid,  -5500.00::numeric)
    ) as t(avulsa_id, codigo, linha_id, mov_id, valor)
  loop
    -- A linha: ligada só à previsão esperada, sozinha, no valor.
    if not exists (
         select 1 from public.extrato_linhas l
          where l.id = par.linha_id and l.conta_bancaria_id = c_conta
            and l.conciliada_como = 'historico' and l.grupo is null and l.valor = par.valor)
       or (select array_agg(h.id) from public.historico_movimentos h where h.extrato_linha_id = par.linha_id)
          is distinct from array[par.mov_id]
       or exists (select 1 from public.lancamentos_financeiros f where f.extrato_linha_id = par.linha_id) then
      raise exception '%: a linha do banco não está mais ligada só à planilha esperada.', par.codigo;
    end if;

    -- A baixa: uma só, sem linha, na Santander, no valor da linha.
    select count(*)::int, (array_agg(f.id))[1], (array_agg(f.tenant_id))[1]
      into v_n, v_lanc, v_tenant
      from public.lancamentos_financeiros f
     where f.conta_avulsa_id = par.avulsa_id
       and f.estorno_de_lancamento_id is null
       and f.origem <> 'juros_baixa';
    if v_n <> 1 or not exists (
         select 1 from public.lancamentos_financeiros f
          where f.id = v_lanc and f.conta_bancaria_id = c_conta and f.extrato_linha_id is null
            and f.natureza = 'saida' and -f.valor = par.valor) then
      raise exception '%: o título precisa de uma baixa só, sem linha, na Santander, de %.', par.codigo, -par.valor;
    end if;

    perform public.desfazer_conciliacao(par.linha_id);
    perform public.conciliar_linha(par.linha_id, array[v_lanc], 'ligacao');
    perform public.ligar_baixa_ao_historico(array[v_lanc], array[par.mov_id]);

    insert into public.audit_events (tenant_id, actor_user_id, acao, entidade_tipo, entidade_id, metadata)
    values (v_tenant, c_quem, 'lancamento_financeiro.ligado_ao_historico', 'lancamento_financeiro', v_lanc::text,
            jsonb_build_object('lancamento_ids', jsonb_build_array(v_lanc),
                               'movimento_ids', jsonb_build_array(par.mov_id),
                               'motivo', 'Trocar pela baixa por migration (nome do favorecido diferente na planilha)',
                               'avulsa_codigo', par.codigo,
                               'extrato_linha_id', par.linha_id));
  end loop;
end
$$;
