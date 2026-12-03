-- Decisão 295: RPC que rejeita envio para faturamento. As pré-condições e mensagens vêm do spec §2.
--
-- Adaptações feitas após inspeção do banco (pré-flight MCP):
--   - profiles não tem coluna 'papel'; a coluna de perfil é 'role' (enum app_role)
--   - tenant_members também tem 'role' (mesmo enum app_role); usamos tenant_members.role
--     para autorização tenant-scoped (mais correto que profiles.role global)
--   - Valores aceitos: 'administrador' e 'financeiro' ('admin' não existe no enum)
--   - recebimentos_antes_nf.envio_nota_id confirmado (FK para jobs_envio_faturamento_notas.id)
--   - log_audit_event assinatura confirmada: (p_acao, p_tenant_id, p_entidade_tipo, p_entidade_id, p_metadata)

create or replace function public.rejeitar_envio_faturamento(
  p_envio_id uuid,
  p_motivo text
) returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_envio public.jobs_envio_faturamento%rowtype;
  v_role  text;
  v_tem_nf boolean;
  v_tem_recebimento boolean;
  v_job_codigo text;
begin
  -- pré-cond. 5 (motivo) primeiro, antes de qualquer select:
  if coalesce(length(trim(p_motivo)), 0) < 10 then
    raise exception 'O motivo é obrigatório (mínimo 10 letras).';
  end if;

  select * into v_envio
  from public.jobs_envio_faturamento
  where id = p_envio_id;

  -- pré-cond. 2
  if not found or v_envio.rejeitado_em is not null then
    raise exception 'Este envio já foi rejeitado ou não existe mais.';
  end if;

  -- pré-cond. 1: role administrador/financeiro no mesmo tenant
  -- Usamos tenant_members.role (tenant-scoped) em vez de profiles.role (global)
  select tm.role::text into v_role
  from public.tenant_members tm
  where tm.user_id = auth.uid()
    and tm.tenant_id = v_envio.tenant_id
    and tm.status = 'ativo';

  if coalesce(v_role, '') not in ('administrador', 'financeiro') then
    raise exception 'Apenas financeiro e admin podem rejeitar envios para faturamento.';
  end if;

  -- pré-cond. 3: nenhuma parcela gerou faturamento_itens
  select exists(
    select 1 from public.faturamento_itens fi
    join public.jobs_envio_faturamento_parcelas par on par.id = fi.envio_parcela_id
    where par.envio_id = p_envio_id
  ) into v_tem_nf;
  if v_tem_nf then
    raise exception 'Não dá pra rejeitar: a NF deste envio já foi emitida. Cancele a NF pela esteira.';
  end if;

  -- pré-cond. 4: nenhum recebimento antes da NF conciliado contra parcela deste envio
  -- recebimentos_antes_nf.envio_nota_id aponta para jobs_envio_faturamento_notas.id (confirmado)
  select exists(
    select 1 from public.recebimentos_antes_nf r
    join public.jobs_envio_faturamento_notas n on n.id = r.envio_nota_id
    where n.envio_id = p_envio_id
  ) into v_tem_recebimento;
  if v_tem_recebimento then
    raise exception 'Não dá pra rejeitar: este envio já recebeu adiantamento. Reverta o recebimento antes.';
  end if;

  -- gravação
  update public.jobs_envio_faturamento
     set rejeitado_em    = now(),
         rejeitado_por   = auth.uid(),
         motivo_rejeicao = trim(p_motivo)
   where id = p_envio_id;

  select codigo into v_job_codigo
  from public.jobs where id = v_envio.job_id;

  perform public.log_audit_event(
    p_acao          => 'envio_faturamento.rejeitado',
    p_tenant_id     => v_envio.tenant_id,
    p_entidade_tipo => 'jobs_envio_faturamento',
    p_entidade_id   => p_envio_id::text,
    p_metadata      => jsonb_build_object(
      'job_id',         v_envio.job_id,
      'codigo_job',     v_job_codigo,
      'valor_faturado', v_envio.valor_faturado,
      'mes',            v_envio.mes,
      'motivo',         trim(p_motivo)
    )
  );
end;
$function$;

revoke all on function public.rejeitar_envio_faturamento(uuid, text) from public;
grant execute on function public.rejeitar_envio_faturamento(uuid, text) to authenticated;
