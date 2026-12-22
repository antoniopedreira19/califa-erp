-- O campo calculado `contas_avulsas.folha_com_nf` (decisão 311, migration
-- 20261214980003) deixava a lista de títulos avulsos do Contas a Pagar entre
-- 4 e 8 segundos para todo usuário da produção. Em 22/12/2026 foi a consulta
-- que mais estourou o limite de 8 s (94 de 177 chamadas das 10h às 12h50) no
-- dia em que o banco ficou sem memória e saiu do ar.
--
-- Medido como usuário da produção, 899 títulos de saída (456 de folha):
--   - a lista com as quatro ligações, sem o campo ........... 21 ms
--   - só `_nf_anexo_da_folha` nas 456 linhas de folha ........ 46 ms
--   - o campo nas 443 linhas sem folha ...................... 11 ms
--   - o campo nas 899 linhas ............................. 3.100 ms
-- O custo estava no `c.tenant_id in (select public.current_tenant_ids())`:
-- função SQL chamada de dentro de outra função SQL é planejada de novo a
-- cada chamada, ou seja, a cada título de folha (~7 ms cada). Reescrever em
-- PL/pgSQL mantendo essa chamada não resolve (ensaio: 4.500 ms).
--
-- A função passa a PL/pgSQL (o plano fica guardado na sessão) e confere o
-- vínculo do usuário direto em `tenant_members` + `profiles`, com as MESMAS
-- condições de `current_tenant_ids()` (vínculo `ativo` e perfil ativo). Se
-- aquela função mudar de regra, esta acompanha.
--
-- Ensaio em transação desfeita, antes de aplicar: 3.100 ms -> 79 ms; e o
-- resultado comparado com o da função antiga nas 955 linhas da tabela em
-- quatro situações de usuário (membro ativo da produção, membro inativo,
-- membro do Sandbox, usuário sem vínculo): zero divergências.
--
-- Mesmo nome, mesma assinatura, mesmo resultado: nada muda na tela nem em
-- `lib/types.ts`. Os GRANTs são reafirmados por clareza (o `create or
-- replace` preserva os que já existem).

create or replace function public.folha_com_nf(c public.contas_avulsas)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  -- Só a linha de folha faz trabalho.
  if c.folha_id is null then
    return false;
  end if;

  -- O título precisa ser de um tenant do usuário (as mesmas condições de
  -- `current_tenant_ids()`): a função é security definer e não pode dizer
  -- nada sobre a folha de outro tenant.
  if not exists (
    select 1
      from public.tenant_members tm
      join public.profiles p on p.id = tm.user_id
     where tm.user_id = (select auth.uid())
       and tm.tenant_id = c.tenant_id
       and tm.status = 'ativo'
       and p.ativo = true
  ) then
    return false;
  end if;

  return public._nf_anexo_da_folha(c.folha_id) is not null;
end;
$$;

revoke all on function public.folha_com_nf(public.contas_avulsas) from public, anon;
grant execute on function public.folha_com_nf(public.contas_avulsas) to authenticated, service_role;
