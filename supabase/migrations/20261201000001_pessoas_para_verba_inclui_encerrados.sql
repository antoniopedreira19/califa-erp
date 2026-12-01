-- Decisão (01/12/2026): o freela "Encerrado" no módulo de Freelancers volta a
-- aparecer na lista "Titular da verba/reembolso", num grupo próprio no fim.
--
-- O que motivou: reemitir PP de reembolso para um freela que trabalhou em
-- jobs recentes mas o contrato foi encerrado no módulo. A lista omitia esse
-- freela e o "Terceiro (fornecedor)" não resolve (reembolso só vai para
-- colaborador ou freela — decisão 187). A mesma situação vai se repetir com
-- outros encerrados ao longo do tempo.
--
-- Isso reverte, em parte, a migration `titular_da_verba_sem_freela_encerrado`
-- (19/10/2026). O risco de selecionar um encerrado por engano — que levou
-- aquela decisão — fica mitigado de outro jeito: o encerrado entra num grupo
-- próprio ("Freelas encerrados"), separado dos ativos no fim da lista. Um
-- novo campo `encerrado boolean` no retorno da função deixa a UI escolher o
-- grupo sem consultar o banco de novo.
--
-- Colaboradores não mudam: continuam só os ativos do RH (nenhum colaborador
-- inativo entra). O filtro de dedup por CPF contra colaboradores ativos também
-- não muda.

drop function if exists public.pessoas_para_verba(uuid);

create function public.pessoas_para_verba(p_tenant_id uuid)
returns table(
  id uuid,
  origem text,
  nome text,
  funcao text,
  detalhe text,
  busca text,
  paga_pelo_cadastro boolean,
  encerrado boolean
)
language sql stable security definer set search_path to 'public'
as $function$
  with quem as (
    select tm.role::text as papel
      from public.tenant_members tm
      join public.profiles p on p.id = tm.user_id
     where tm.user_id = (select auth.uid())
       and tm.tenant_id = p_tenant_id
       and tm.status = 'ativo'
       and p.ativo
  ),
  nome_pecas as (
    select
      f.id, f.cpf, f.cidade,
      coalesce(nullif(trim(f.nome_completo), ''), f.nome_social) as nome_cheio,
      (
        select array_agg(parte order by ord)
          from unnest(regexp_split_to_array(
            trim(coalesce(nullif(f.nome_completo, ''), f.nome_social, '')), '\s+'
          )) with ordinality as t(parte, ord)
         where parte <> ''
           and upper(parte) not in (
             'DE','DA','DO','DOS','DAS','E',
             'FILHO','FILHA','JUNIOR','JR','NETO','NETA','SOBRINHO','SOBRINHA'
           )
      ) as pecas,
      -- O status do módulo entra como campo, não como filtro.
      exists (
        select 1 from public.freelancers_com_status s
         where s.id = f.id
           and s.status_calculado = 'encerrado'
      ) as encerrado
    from public.freelancers f
    where f.tenant_id = p_tenant_id
  )
  select c.id, 'colaborador'::text, c.nome, c.funcao, c.tipo_contratacao::text, null::text,
         (nullif(btrim(c.conta), '') is not null or nullif(btrim(c.pix_chave), '') is not null),
         false
    from public.colaboradores c
   where c.tenant_id = p_tenant_id
     and c.status = 'ativo'
     and exists (select 1 from quem where papel in ('administrador','gerente_producao','produtor','freelancer'))
  union all
  select
    np.id,
    'freela'::text,
    case
      when np.pecas is null or array_length(np.pecas, 1) is null then np.nome_cheio
      when array_length(np.pecas, 1) = 1 then np.pecas[1]
      else np.pecas[1] || ' ' || np.pecas[array_length(np.pecas, 1)]
    end as nome,
    (
      select c.cargo
        from public.freelancer_contratos c
       where c.freelancer_id = np.id and c.tenant_id = p_tenant_id
       order by
         case
           when c.status_real and c.data_inicio <= current_date and c.data_termino >= current_date then 1
           when c.status_real and c.data_inicio > current_date then 2
           else 3
         end,
         c.data_inicio desc nulls last,
         c.created_at desc
       limit 1
    ) as funcao,
    np.cidade as detalhe,
    np.nome_cheio as busca,
    exists (select 1 from public.pix_do_cadastro_do_freelancer(np.id)),
    np.encerrado
    from nome_pecas np
   where exists (select 1 from quem where papel in ('administrador','gerente_producao','produtor','freelancer'))
     and not exists (
       select 1 from public.colaboradores c
        where c.tenant_id = p_tenant_id
          and c.status = 'ativo'
          and np.cpf is not null
          and regexp_replace(coalesce(c.cpf, ''), '\D', '', 'g') = np.cpf
     );
$function$;

revoke all on function public.pessoas_para_verba(uuid) from public, anon;
grant execute on function public.pessoas_para_verba(uuid) to authenticated;
