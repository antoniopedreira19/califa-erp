-- De-para dos códigos da planilha para o plano de contas novo (decisão 304, entrega 2).
--
-- Por quê: a DRE lê só do histórico da planilha do financeiro
-- (historico_movimentos), e cada linha traz o Grupo (CF, DP, DA…) e o Cod
-- (Alu, Sal, Seg…) como foram digitados. Para a DRE sair também pelo plano
-- novo (entregas 3 e 4), cada par Grupo + Cod precisa de um destino nele.
--
--   plano_depara_planilha       um par Grupo + Cod → um subtipo do plano novo
--                               e a linha da DRE gerencial em que ele soma;
--   plano_depara_planilha_uso   quantas linhas do histórico cada par tem,
--                               para a tela de revisão.
--
-- O Cod entra normalizado como a soma vai ler: lower(btrim(coalesce(cod, ''))).
-- Cod vazio é ''.
--
-- A coluna `como` diz de onde o destino vem:
--   direto        o código tem subtipo próprio no plano novo;
--   outro_tipo    lançado num grupo que não é o do subcódigo (CF · Job,
--                 DA · Sis): segue o subcódigo, e muda de linha na DRE nova;
--   outros        sem subcódigo próprio: cai em "Outros" do grupo, até
--                 alguém reclassificar;
--   a_revisar     o destino é uma proposta incerta;
--   sem_destino   não há subtipo novo que sirva (imposto não identificado,
--                 empréstimo sem natureza, imobilizado sem subcódigo): fica
--                 só a linha da DRE, e subtipo_novo_id é nulo.
--
-- O que ficou de fora: a soma da DRE por subtipo e o seletor de plano
-- (entregas 3 e 4). Nada muda em historico_movimentos nem nos relatórios.
-- Tudo aditivo e idempotente.

create table if not exists public.plano_depara_planilha (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  grupo text not null,
  cod text not null default '',
  subtipo_novo_id uuid references public.plano_novo_subtipos(id) on delete set null,
  -- A linha da DRE gerencial: a do subtipo, ou a escolhida quando não há subtipo.
  linha_dre text not null check (linha_dre in (
    'faturamento', 'impostos_faturamento', 'custo_operacional',
    'sga_pessoal', 'sga_gerais', 'sga_comercial',
    'resultado_financeiro', 'ir_csll', 'abaixo_da_dre'
  )),
  como text not null check (como in ('direto', 'outro_tipo', 'outros', 'a_revisar', 'sem_destino')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (tenant_id, grupo, cod),
  check (como = 'sem_destino' or subtipo_novo_id is not null)
);
create index if not exists plano_depara_planilha_novo_idx on public.plano_depara_planilha (subtipo_novo_id);

alter table public.plano_depara_planilha enable row level security;
drop policy if exists plano_depara_planilha_select on public.plano_depara_planilha;
create policy plano_depara_planilha_select on public.plano_depara_planilha for select to authenticated
  using (tenant_id in (select public.current_tenant_ids()));
drop policy if exists plano_depara_planilha_insert on public.plano_depara_planilha;
create policy plano_depara_planilha_insert on public.plano_depara_planilha for insert to authenticated
  with check (public.is_tenant_member(tenant_id) and (public.is_tenant_admin(tenant_id) or public.is_tenant_financeiro(tenant_id)));
drop policy if exists plano_depara_planilha_update on public.plano_depara_planilha;
create policy plano_depara_planilha_update on public.plano_depara_planilha for update to authenticated
  using (public.is_tenant_member(tenant_id) and (public.is_tenant_admin(tenant_id) or public.is_tenant_financeiro(tenant_id)))
  with check (public.is_tenant_member(tenant_id) and (public.is_tenant_admin(tenant_id) or public.is_tenant_financeiro(tenant_id)));
revoke all on public.plano_depara_planilha from anon;
grant select, insert, update on public.plano_depara_planilha to authenticated;
comment on table public.plano_depara_planilha is 'De-para do par Grupo + Cod da planilha do financeiro para o plano de contas novo. Decisão 304.';

-- Quantas linhas do histórico (cargas ativas) cada par tem. Roda com a
-- permissão de quem chama: o RLS do histórico vale.
create or replace function public.plano_depara_planilha_uso(p_tenant_id uuid)
returns table (grupo text, cod text, linhas bigint, linhas_recentes bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select m.grupo,
         lower(btrim(coalesce(m.cod, ''))) as cod,
         count(*) as linhas,
         count(*) filter (where m.competencia_ano >= extract(year from now())::int - 1) as linhas_recentes
    from public.historico_movimentos m
    join public.historico_cargas c on c.id = m.carga_id
   where m.tenant_id = p_tenant_id
     and c.situacao = 'ativa'
     and m.classe = 'dre'
     and m.grupo is not null
   group by 1, 2
$$;
revoke all on function public.plano_depara_planilha_uso(uuid) from public, anon;
grant execute on function public.plano_depara_planilha_uso(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Semente: os 190 pares do histórico em 08/12/2026
-- ---------------------------------------------------------------------------

insert into public.plano_depara_planilha (tenant_id, grupo, cod, subtipo_novo_id, linha_dre, como)
select t.id, v.grupo, v.cod, sn.id, coalesce(sn.linha_dre, v.linha_sem_destino), v.como
from public.tenants t
cross join (values
  ('CF', 'tar', '04', '012', null, 'direto'),
  ('CF', 'alu', '04', '001', null, 'direto'),
  ('CF', 'ene', '04', '007', null, 'direto'),
  ('CF', 'int', '04', '008', null, 'direto'),
  ('CF', 'out', '04', '010', null, 'outros'),
  ('CF', 'sis', '04', '011', null, 'direto'),
  ('CF', 'agu', '04', '003', null, 'direto'),
  ('CF', 'con', '04', '006', null, 'direto'),
  ('CF', 'mat', '04', '009', null, 'direto'),
  ('CF', 'ass', '04', '004', null, 'direto'),
  ('CF', 'man', '04', '014', null, 'direto'),
  ('CF', 'cel', '04', '005', null, 'direto'),
  ('CF', '', '04', '010', null, 'outros'),
  ('CF', 'seg', '04', '013', null, 'direto'),
  ('CF', 'sed', '04', '014', null, 'direto'),
  ('CF', 'adv', '04', '002', null, 'direto'),
  ('CF', 'art', '04', '017', null, 'direto'),
  ('CF', 'job', '02', '001', null, 'outro_tipo'),
  ('CF', 'lim', '04', '015', null, 'direto'),
  ('CF', 'mot', '07', '008', null, 'outro_tipo'),
  ('CF', 'arq', '04', '016', null, 'direto'),
  ('CF', 'tra', '07', '012', null, 'outro_tipo'),
  ('CF', 'pro', '05', '011', null, 'outro_tipo'),
  ('CF', 'ali', '07', '001', null, 'outro_tipo'),
  ('CF', 'ins', '05', '008', null, 'outro_tipo'),
  ('CF', 'est', '04', '010', null, 'a_revisar'),
  ('CF', 'fgt', '05', '007', null, 'outro_tipo'),
  ('CF', 'pas', '07', '010', null, 'outro_tipo'),
  ('CF', 'obr', '13', '004', null, 'outro_tipo'),
  ('CF', 'bon', '05', '003', null, 'outro_tipo'),
  ('CF', 'equ', '13', '002', null, 'outro_tipo'),
  ('CF', 'hos', '07', '005', null, 'outro_tipo'),
  ('CF', 'fer', '05', '006', null, 'outro_tipo'),
  ('CF', 'td', '04', '010', null, 'a_revisar'),
  ('CF', 'cf 4t 2024', '04', '010', null, 'a_revisar'),
  ('CO', 'job', '02', '001', null, 'direto'),
  ('CO', '', '02', '001', null, 'outros'),
  ('CO', 'tra', '02', '001', null, 'outros'),
  ('CO', 'sal', '02', '001', null, 'outros'),
  ('CO', 'ass', '02', '001', null, 'outros'),
  ('CO', 'res', '02', '001', null, 'outros'),
  ('CO', 'fre', '02', '001', null, 'outros'),
  ('CO', 'hos', '02', '001', null, 'outros'),
  ('CO', 'alu', '02', '001', null, 'outros'),
  ('CO', 'rel', '02', '001', null, 'outros'),
  ('CO', 'ali', '02', '001', null, 'outros'),
  ('CO', 'out', '02', '001', null, 'outros'),
  ('CO', 'man', '02', '001', null, 'outros'),
  ('CT', '', null, null, 'impostos_faturamento', 'sem_destino'),
  ('CT', 'job', null, null, 'impostos_faturamento', 'sem_destino'),
  ('CT', 'n', null, null, 'impostos_faturamento', 'sem_destino'),
  ('CT', 'out', null, null, 'impostos_faturamento', 'sem_destino'),
  ('CT', 'irr', null, null, 'impostos_faturamento', 'sem_destino'),
  ('CT', 'sal', '05', '001', null, 'outro_tipo'),
  ('CT', 'obr', null, null, 'impostos_faturamento', 'sem_destino'),
  ('DA', 'out', '07', '009', null, 'outros'),
  ('DA', 'eve', '07', '003', null, 'direto'),
  ('DA', 'man', '07', '006', null, 'direto'),
  ('DA', 'ali', '07', '001', null, 'direto'),
  ('DA', 'tra', '07', '012', null, 'direto'),
  ('DA', 'mat', '07', '007', null, 'direto'),
  ('DA', 'pas', '07', '010', null, 'direto'),
  ('DA', 'tar', '07', '011', null, 'direto'),
  ('DA', '', '07', '009', null, 'outros'),
  ('DA', 'job', '02', '001', null, 'outro_tipo'),
  ('DA', 'mot', '07', '008', null, 'direto'),
  ('DA', 'hos', '07', '005', null, 'direto'),
  ('DA', 'sis', '04', '011', null, 'outro_tipo'),
  ('DA', 'obr', '13', '004', null, 'outro_tipo'),
  ('DA', 'ass', '04', '004', null, 'outro_tipo'),
  ('DA', 'alu', '04', '001', null, 'outro_tipo'),
  ('DA', 'endo', '07', '013', null, 'direto'),
  ('DA', 'equ', '13', '002', null, 'outro_tipo'),
  ('DA', 'lim', '04', '015', null, 'outro_tipo'),
  ('DA', 'con', '04', '006', null, 'outro_tipo'),
  ('DA', 'sed', '04', '014', null, 'outro_tipo'),
  ('DA', 'gas', '08', '003', null, 'outro_tipo'),
  ('DA', 'ati', '13', '001', null, 'outro_tipo'),
  ('DA', 'fre', '07', '004', null, 'direto'),
  ('DA', 'est', '07', '009', null, 'a_revisar'),
  ('DA', 'rel', '08', '008', null, 'outro_tipo'),
  ('DA', 'agu', '04', '003', null, 'outro_tipo'),
  ('DA', 'sal', '05', '001', null, 'outro_tipo'),
  ('DA', 'int', '04', '008', null, 'outro_tipo'),
  ('DA', 'adv', '04', '002', null, 'outro_tipo'),
  ('DA', 'cur', '05', '016', null, 'outro_tipo'),
  ('DA', 'ben', '05', '002', null, 'outro_tipo'),
  ('DA', 'pro', '05', '011', null, 'outro_tipo'),
  ('DA', 'emp', '07', '009', null, 'a_revisar'),
  ('DA', 'da', '07', '009', null, 'a_revisar'),
  ('DC', 'out', '08', '006', null, 'outros'),
  ('DC', 'ali', '08', '001', null, 'direto'),
  ('DC', 'tra', '08', '009', null, 'direto'),
  ('DC', 'job', '08', '010', null, 'direto'),
  ('DC', 'pas', '08', '007', null, 'direto'),
  ('DC', 'hos', '08', '004', null, 'direto'),
  ('DC', 'rel', '08', '008', null, 'direto'),
  ('DC', 'est', '08', '002', null, 'direto'),
  ('DC', '', '08', '006', null, 'outros'),
  ('DC', 'fre', '08', '010', null, 'direto'),
  ('DC', 'gas', '08', '003', null, 'direto'),
  ('DC', 'freela', '08', '010', null, 'direto'),
  ('DC', 'eve', '08', '006', null, 'outros'),
  ('DC', 'ass', '04', '004', null, 'outro_tipo'),
  ('DC', 'man', '07', '006', null, 'outro_tipo'),
  ('DC', 'mid', '08', '005', null, 'direto'),
  ('DC', 'alu', '04', '001', null, 'outro_tipo'),
  ('DC', 'ati', '13', '001', null, 'outro_tipo'),
  ('DC', 'mat', '07', '007', null, 'outro_tipo'),
  ('DC', 'tar', '07', '011', null, 'outro_tipo'),
  ('DC', 'pro', '05', '011', null, 'outro_tipo'),
  ('DJ', '', '11', '001', null, 'a_revisar'),
  ('DL', '', '15', '002', null, 'direto'),
  ('DL', 'out', '15', '002', null, 'direto'),
  ('DL', 'sal', '15', '002', null, 'a_revisar'),
  ('DL', 'n', '15', '002', null, 'direto'),
  ('DL', 'int', '15', '002', null, 'a_revisar'),
  ('DL', 'con', '15', '002', null, 'a_revisar'),
  ('DL', 'ass', '15', '002', null, 'a_revisar'),
  ('DL', 'job', '15', '002', null, 'a_revisar'),
  ('DM', '', '06', '004', null, 'outros'),
  ('DM', 'ass', '06', '003', null, 'direto'),
  ('DM', 'out', '06', '004', null, 'outros'),
  ('DM', 'sis', '06', '003', null, 'direto'),
  ('DM', 'tra', '06', '004', null, 'outros'),
  ('DM', 'mid', '06', '002', null, 'direto'),
  ('DM', 'job', '06', '004', null, 'outros'),
  ('DM', 'mat', '06', '004', null, 'outros'),
  ('DMR', '', '06', '004', null, 'a_revisar'),
  ('DOC', 'obr', '13', '004', null, 'direto'),
  ('DOC', 'equ', '13', '002', null, 'direto'),
  ('DOC', 'out', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('DOC', 'ati', '13', '001', null, 'direto'),
  ('DOC', 'job', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('DOC', 'man', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('DOC', 'tra', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('DP', 'sal', '05', '001', null, 'direto'),
  ('DP', 'ben', '05', '002', null, 'direto'),
  ('DP', 'dec', '05', '004', null, 'direto'),
  ('DP', 'fer', '05', '006', null, 'direto'),
  ('DP', 'tra', '05', '014', null, 'direto'),
  ('DP', 'pro', '05', '011', null, 'direto'),
  ('DP', 'res', '05', '013', null, 'direto'),
  ('DP', 'fgt', '05', '007', null, 'direto'),
  ('DP', 'ins', '05', '008', null, 'direto'),
  ('DP', 'alu', '05', '017', null, 'direto'),
  ('DP', '', '05', '010', null, 'outros'),
  ('DP', 'out', '05', '010', null, 'outros'),
  ('DP', 'est', '05', '005', null, 'direto'),
  ('DP', 'cur', '05', '016', null, 'direto'),
  ('DP', 'bon', '05', '003', null, 'direto'),
  ('DP', 'irr', '05', '009', null, 'direto'),
  ('DP', 'job', '05', '010', null, 'outros'),
  ('DP', 'tar', '05', '010', null, 'outros'),
  ('DP', 'con', '05', '010', null, 'outros'),
  ('DP', 'eve', '05', '010', null, 'outros'),
  ('DP', 'equ', '05', '010', null, 'outros'),
  ('DP', 'ali', '05', '010', null, 'outros'),
  ('DP', 'n', '05', '010', null, 'outros'),
  ('DP', 'adv', '05', '010', null, 'outros'),
  ('DP', 'pas', '05', '010', null, 'outros'),
  ('DP', 'exa', '05', '010', null, 'outros'),
  ('DT', '', '09', '001', null, 'direto'),
  ('EMP', '', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('EMP', 'out', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('EMP', 'tar', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('EMP', 'con', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('IMOB', 'out', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('IMOB', 'equ', '13', '002', null, 'direto'),
  ('IMOB', 'ati', '13', '001', null, 'direto'),
  ('IMOB', 'obr', '13', '004', null, 'direto'),
  ('IMOB', '', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('IMOB', 'tai', '13', '005', null, 'direto'),
  ('IMOB', 'man', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('IMOB', 'pas', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('IMOB', 'job', null, null, 'abaixo_da_dre', 'sem_destino'),
  ('MK', 'job', '06', '004', null, 'a_revisar'),
  ('MÚTUO INT', '', '12', '998', null, 'direto'),
  ('MÚTUO INT', 'out', '12', '998', null, 'direto'),
  ('PL', 'bon', '05', '003', null, 'direto'),
  ('PL', '', '05', '003', null, 'direto'),
  ('PL', 'sal', '05', '003', null, 'a_revisar'),
  ('PL', 'job', '05', '003', null, 'a_revisar'),
  ('REC', 'job', '01', '002', null, 'direto'),
  ('REC', '', '01', '003', null, 'direto'),
  ('REC', 'out', '01', '003', null, 'direto'),
  ('RF', '', '10', '001', null, 'direto'),
  ('RF', 'out', '10', '001', null, 'direto'),
  ('RF', 'tar', '04', '012', null, 'outro_tipo'),
  ('RF', 'job', '10', '002', null, 'a_revisar')
) as v(grupo, cod, tipo_novo, sub_novo, linha_sem_destino, como)
left join public.plano_novo_tipos tn on tn.tenant_id = t.id and tn.codigo = v.tipo_novo
left join public.plano_novo_subtipos sn on sn.tipo_id = tn.id and sn.codigo = v.sub_novo
where (v.tipo_novo is null or sn.id is not null)
on conflict (tenant_id, grupo, cod) do nothing;
