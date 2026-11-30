-- =============================================================================
-- 20261130980003 — O custo da linha 41884 do histórico vai para o 4T
-- (decisão 211, DIV-057; fechamento do 3T, 30/11/2026)
-- =============================================================================
-- Na planilha financeira, a linha 41884 da Conta Santander Califórnia é uma
-- saída de 03/02/2026 com o Tipo "CO 3T 2026" no job de pagamentos atrasados
-- do 4T. Até a planilha de 01/11 ela era "DA 1T 2026"; entre 01/11 e 16/11
-- passou a custo do job, com o Tipo do 3T. A aba DRE da planilha conta no 3T;
-- a Res. Jobs, o regional e a consolidada do Fechamento, no 4T.
--
-- Decidido pelo Tiago em 30/11/2026: vale o 4T, a competência do job ("Vamos
-- colocar o tipo em 4T, registrando a divergência, assim como registramos as
-- outras. A competência do job prevalecerá."). Só esta linha: as outras com o
-- Tipo num trimestre e o job em outro seguem o Tipo (pagamento atrasado
-- lançado no trimestre em que foi pago, como a aba DRE).
--
-- O que faz: troca `competencia_trimestre` de 3 para 4 nesta linha da carga
-- ativa (sobrescreve um valor existente: confirmado pelo Tiago). A
-- padronização (`scripts/historico-financeiro/padronizar.ts`,
-- COMPETENCIA_DECIDIDA) faz o mesmo pela digital, para a próxima carga não
-- voltar ao 3T. Trava: exatamente uma linha, com a digital, o Tipo, o valor e
-- o trimestre esperados; se não achar, não muda nada.
-- Efeito: lucro líquido do 3T da California +R$ 1.872,85; o do 4T, −R$ 1.872,85.
-- =============================================================================

do $$
declare
  v_tenant uuid;
  v_id     uuid;
  v_n      integer;
begin
  select id into v_tenant from public.tenants where nome = 'Agência California';
  if v_tenant is null then
    raise exception 'tenant Agência California não encontrado';
  end if;

  select count(*), min(m.id::text)::uuid into v_n, v_id
    from public.historico_movimentos m
    join public.historico_cargas c on c.id = m.carga_id
   where m.tenant_id = v_tenant
     and c.situacao = 'ativa'
     and m.digital = '61d5ef3f6821fa0b'
     and m.aba = 'Conta Santander Califórnia'
     and m.tipo_planilha = 'CO 3T 2026'
     and m.grupo = 'CO'
     and m.competencia_ano = 2026
     and coalesce(m.debito_planilha, 0) = 1872.85;

  if v_n <> 1 then
    raise exception 'esperava 1 linha da 41884 nas cargas ativas, achou %', v_n;
  end if;

  update public.historico_movimentos
     set competencia_trimestre = 4
   where id = v_id
     and competencia_trimestre = 3;
  get diagnostics v_n = row_count;

  if v_n = 1 then
    insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
    values (v_tenant, 'historico_movimento', v_id::text, 'historico.competencia_decidida', null,
            jsonb_build_object('aba', 'Conta Santander Califórnia', 'linha_na_planilha_de_29_11', 41884,
                               'digital', '61d5ef3f6821fa0b', 'tipo_planilha', 'CO 3T 2026',
                               'trimestre_antes', 3, 'trimestre_depois', 4, 'ano', 2026,
                               'motivo', 'DIV-057: vale o trimestre do job (decidido pelo Tiago em 30/11/2026)',
                               'migration', '20261130980003_custo_da_linha_41884_no_4t'));
  end if;
end;
$$;
