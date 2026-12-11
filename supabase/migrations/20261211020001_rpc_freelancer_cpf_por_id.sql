-- RPC: devolve o CPF do freelancer dado seu id, dentro de um tenant que o
-- caller é membro. Simétrica à freelancer_buscar_por_cpf (20261111100004).
--
-- Contexto: o modal "Buscar freelancer" no dashboard (/freelancers) lista
-- os freelas via view `freelancers_lookup` (SECURITY DEFINER), que esconde
-- PII (CPF, email, etc) por LGPD. Quando o GP clica numa linha e cai no
-- NovaSolicitacaoDialog em modo "revisando_historico", o freela chega
-- com cpf=null — o header do histórico esconde o CPF, e ao prosseguir
-- pro form o input CPF fica vazio E travado, inviabilizando o submit
-- (schema exige 11 dígitos válidos).
--
-- Essa RPC é o "destravo": o dialog chama-a assim que monta com cpf=null
-- pra popular o state. O guard is_tenant_member mantém a trava multi-tenant:
-- um GP não consegue extrair CPF de freela de outro tenant. Dentro do
-- tenant, o CPF do freela já era acessível via /solicitacoes (digita CPF +
-- debounce), então essa RPC não aumenta a superfície de exposição — só
-- torna o fluxo pill funcional.

create or replace function public.freelancer_cpf_por_id(
  p_tenant_id uuid,
  p_freelancer_id uuid
)
returns table(cpf text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_tenant_member(p_tenant_id) then
    return;
  end if;

  return query
  select f.cpf
  from public.freelancers f
  where f.tenant_id = p_tenant_id
    and f.id = p_freelancer_id
  limit 1;
end;
$$;

revoke all on function public.freelancer_cpf_por_id(uuid, uuid) from public, anon;
grant execute on function public.freelancer_cpf_por_id(uuid, uuid) to authenticated;
