-- Correção de dado (22/12/2026, pedido do Tiago: "Corrigir as 5"): a retenção
-- federal prevista de mais cinco cobranças do Mercado Livre.
--
-- Por quê: é a mesma falta da migration 20261222900005. As NFs 6346, 6412, 6413
-- e 6501 e a parte de R$ 25.000,00 da 6445 entraram sem retenção, e o XML delas
-- traz 6,15% retidos. A outra parte da 6445 (R$ 39.166,00) já tem a retenção.
--
-- O que faz: preenche `retencoes_previstas`, que está vazio, com a mesma
-- abertura (IRRF 1,5%, COFINS 3%, CSLL 1% e PIS 0,65%), e registra o evento
-- `faturamento.retencoes_corrigidas` na auditoria. O valor da nota e o do
-- título não mudam. O campo só serve para a baixa abrir com as alíquotas.
--
-- Travas: só roda com as notas emitidas, no valor do diagnóstico, sem retenção
-- e com o título em aberto. As duas 6413 canceladas ficam como estão. Rodar de
-- novo não faz nada.

do $$
declare
  v_ator constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem autorizou
  v_ret  constant jsonb := '[{"imposto":"COFINS","aliquota":3},{"imposto":"CSLL","aliquota":1},{"imposto":"IRRF","aliquota":1.5},{"imposto":"PIS","aliquota":0.65}]';
  v_nota record;
  v_n    int := 0;
begin
  for v_nota in
    select f.id, f.tenant_id, f.numero_nf, f.valor_total
      from (values ('6346', 64166.00), ('6412', 126059.53), ('6413', 3780.00), ('6445', 25000.00), ('6501', 35036.04)) as a(numero, valor)
      join public.tenants t on t.nome = 'Agência California'
      join public.faturamentos f
        on f.tenant_id = t.id and f.numero_nf = a.numero and f.valor_total = a.valor
     where f.status = 'emitido'
       and f.retencoes_previstas = '[]'::jsonb
       and exists (select 1 from public.titulos_receber r where r.faturamento_id = f.id and r.status = 'em_aberto')
       for update of f
  loop
    update public.faturamentos set retencoes_previstas = v_ret where id = v_nota.id;

    insert into public.audit_events (tenant_id, actor_user_id, acao, entidade_tipo, entidade_id, metadata)
    values (v_nota.tenant_id, v_ator, 'faturamento.retencoes_corrigidas', 'faturamento', v_nota.id::text,
            jsonb_build_object('numero_nf', v_nota.numero_nf, 'valor_total', v_nota.valor_total,
                               'de', '[]'::jsonb, 'para', v_ret,
                               'motivo', 'Registrada sem a retenção federal de 6,15% que está no XML',
                               'via', 'migration 20261222900006'));
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise notice 'As cinco cobranças já têm retenção ou mudaram: nada a fazer.';
  elsif v_n <> 5 then
    raise exception 'Só % das 5 cobranças estão como no diagnóstico; nada foi feito.', v_n;
  end if;
end $$;
