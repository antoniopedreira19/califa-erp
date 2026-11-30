-- Migration: desaplicar_fechamento_beneficios ignora linhas canceladas por rescisao
--
-- Problema: a trava `folha_pj_ja_enviada` (introduzida em 20261127700003
-- junto com o fluxo PJ/CLT independente) bloqueia o desaplicar quando
-- `status <> 'rascunho'` existe. A intencao era impedir rollback de linha
-- **enviada ao financeiro**; na pratica, `cancelada_rescisao` tambem
-- dispara, mesmo nao sendo "enviada" — e uma linha cancelada por
-- rescisao do colaborador, que nao entra no envio.
--
-- Isso veio a tona reaplicando o fechamento 2026-11 da California prod
-- (agencia: d2a02c10) pra regularizar os descontos pela nova regra de
-- regime (migration 20261130120001): 171 linhas rascunho + 2
-- `cancelada_rescisao` paradas, com a trava barrando o ciclo.
--
-- Correcao: filtrar `cancelada_rescisao` do conjunto que dispara a trava.
-- Enviada/aprovada/paga seguem bloqueando (intencao original preservada).
-- Zero impacto em dados: 100% ajuste de precondicao do RPC.
--
-- CREATE OR REPLACE da funcao preserva GRANT.

begin;

create or replace function public.desaplicar_fechamento_beneficios(p_fechamento_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_f public.beneficio_fechamento_mensal%rowtype;
  v_avulsa_paga record;
begin
  select * into v_f from public.beneficio_fechamento_mensal where id = p_fechamento_id;
  if not found then raise exception 'fechamento_nao_encontrado'; end if;
  if not (public.is_tenant_admin(v_f.tenant_id) or public.is_tenant_rh(v_f.tenant_id)) then
    raise exception 'permissao_negada';
  end if;
  if v_f.reaberto_em is not null then raise exception 'ja_reaberto'; end if;

  -- Trava: linha PJ salario desse tenant ja saiu de rascunho pra um estado
  -- de envio (enviada/aprovada/paga). `cancelada_rescisao` nao dispara: e
  -- linha cancelada por rescisao, nao enviada ao financeiro, e
  -- reverter o desconto nela (se houver) e inofensivo (nao vai pagar).
  if exists (
    select 1 from public.folhas_pagamento
     where tenant_id = v_f.tenant_id
       and competencia_ano = v_f.ano
       and competencia_mes = v_f.mes
       and tipo = 'salario'
       and origem = 'california'
       and status not in ('rascunho', 'cancelada_rescisao')
  ) then
    raise exception 'folha_pj_ja_enviada';
  end if;

  select coalesce(codigo, id::text) as ref
    into v_avulsa_paga
    from public.contas_avulsas
    where beneficio_fechamento_id = p_fechamento_id
      and pago_em is not null
    limit 1;
  if found then raise exception 'avulsa_ja_paga: %', v_avulsa_paga.ref; end if;

  update public.folhas_pagamento
     set salario_base = salario_base + desconto_beneficios,
         desconto_beneficios = 0
   where tenant_id = v_f.tenant_id
     and competencia_ano = v_f.ano
     and competencia_mes = v_f.mes
     and tipo = 'salario'
     and origem = 'california'
     and desconto_beneficios > 0;

  delete from public.contas_avulsas where beneficio_fechamento_id = p_fechamento_id;
  delete from public.beneficio_fechamento_linha where fechamento_id = p_fechamento_id;
  update public.beneficio_fechamento_mensal
     set reaberto_em = now(), reaberto_por = auth.uid()
   where id = p_fechamento_id;
end;
$$;

grant execute on function public.desaplicar_fechamento_beneficios(uuid) to authenticated;

commit;
