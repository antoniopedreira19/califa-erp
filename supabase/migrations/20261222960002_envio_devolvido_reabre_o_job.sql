-- Decisão 346: o envio devolvido reabre o job para a produção.
--
-- O gatilho `envio_faturamento_marca_job` carimba o job ("Em faturamento") e
-- finaliza o encerrado quando o envio dele fecha o previsto. A devolução (ADR
-- 295) marca `rejeitado_em`, mas nada desfazia o carimbo: o job devolvido
-- seguia "Em faturamento", fora do envio em lote e dos pendentes da Home,
-- embora o aviso diga que ele volta para a fila do GP.
--
-- Este é o espelho daquele gatilho, com a mesma regra que a
-- `cancelar_faturamento` já usa quando a NF do Novo faturamento cai (256): se
-- nada mais cobre o job, o carimbo sai e o finalizado volta a encerrado. Vale
-- para a devolução por qualquer caminho; `rejeitar_envio_faturamento` não muda.

create or replace function public.envio_devolvido_reabre_job()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_status   public.job_status;
  v_previsto numeric;
  v_tenant   uuid;
begin
  select j.status, j.faturamento_previsto, j.tenant_id
    into v_status, v_previsto, v_tenant
    from public.jobs j
   where j.id = new.job_id
     for update;

  if not found
     or public.job_faturamento_todo_enviado(new.job_id, v_previsto) then
    return null;
  end if;

  update public.jobs
     set faturamento_enviado_em = null,
         status = case when status = 'finalizado' then 'encerrado'::public.job_status else status end,
         finalizado_em = case when status = 'finalizado' then null else finalizado_em end
   where id = new.job_id
     and (faturamento_enviado_em is not null or status = 'finalizado');

  if found and v_status = 'finalizado' and auth.uid() is not null then
    perform public.log_audit_event(
      'job.finalizacao_desfeita', v_tenant, 'job', new.job_id::text,
      jsonb_build_object('momento', 'devolucao_do_envio', 'envio_id', new.id)
    );
  end if;

  return null;
end;
$function$;

revoke all on function public.envio_devolvido_reabre_job() from public, anon, authenticated;

drop trigger if exists trg_envio_devolvido_reabre_job on public.jobs_envio_faturamento;
create trigger trg_envio_devolvido_reabre_job
  after update of rejeitado_em on public.jobs_envio_faturamento
  for each row
  when (old.rejeitado_em is null and new.rejeitado_em is not null)
  execute function public.envio_devolvido_reabre_job();

-- Os já devolvidos que ficaram com o carimbo (em 22/12/2026, só dois jobs de
-- teste do Sandbox; na produção, nenhum).
update public.jobs j
   set faturamento_enviado_em = null
 where j.faturamento_enviado_em is not null
   and j.status <> 'finalizado'
   and exists (select 1 from public.jobs_envio_faturamento e where e.job_id = j.id and e.rejeitado_em is not null)
   and not exists (select 1 from public.jobs_envio_faturamento e where e.job_id = j.id and e.rejeitado_em is null)
   and not public.job_faturamento_todo_enviado(j.id, j.faturamento_previsto);
