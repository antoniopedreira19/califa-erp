-- Correção de dado (22/12/2026, pedido do Tiago: "Corrigir as retenções do
-- Mercado Livre"): a retenção federal prevista de quatro notas.
--
-- Por quê: as NFs 6633, 6634, 6667 e 6670 da California entraram pelo
-- Faturar em 21/12/2026 sem retenção. O XML das quatro traz 6,15% retidos, num
-- campo só. A abertura (IRRF 1,5%, COFINS 3%, CSLL 1% e PIS 0,65%) é a que a
-- planilha do financeiro mostra nos recebimentos das NFs 5320 e 5988, da mesma
-- cliente, e a que já está nas NFs 6500 e 6632.
--
-- O que faz: preenche `retencoes_previstas`, que está vazio, e registra o
-- evento `faturamento.retencoes_corrigidas` na auditoria. O valor da nota e o
-- do título não mudam. O campo só serve para a baixa abrir com as alíquotas.
--
-- Não há tela para mudar a retenção de uma NF emitida; o outro caminho seria
-- cancelar e registrar de novo.
--
-- Travas: só roda com as notas emitidas, no valor do diagnóstico, sem retenção
-- e com o título em aberto. Rodar de novo não faz nada.

do $$
declare
  v_ator constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem autorizou
  v_ret  constant jsonb := '[{"imposto":"COFINS","aliquota":3},{"imposto":"CSLL","aliquota":1},{"imposto":"IRRF","aliquota":1.5},{"imposto":"PIS","aliquota":0.65}]';
  v_nota record;
  v_n    int := 0;
begin
  for v_nota in
    select f.id, f.tenant_id, f.numero_nf, f.valor_total
      from (values ('6633', 39754.32), ('6634', 28676.07), ('6667', 8211.76), ('6670', 30462.58)) as a(numero, valor)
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
                               'via', 'migration 20261222900005'));
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise notice 'As quatro notas já têm retenção ou mudaram: nada a fazer.';
  elsif v_n <> 4 then
    raise exception 'Só % das 4 notas estão como no diagnóstico; nada foi feito.', v_n;
  end if;
end $$;
