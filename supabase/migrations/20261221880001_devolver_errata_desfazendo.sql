-- =====================================================================
-- Devolver a errata desfazendo (decisão 338, sobre a 333)
--
-- Na 333 o financeiro devolve a errata com motivo e os números dela
-- continuam valendo. Agora ele escolhe: continuam valendo (a 333, sem
-- mudança) ou voltam ao que eram. Na volta (Tiago, 20 e 21/12/2026):
--   * tudo o que as erratas da revisão mudaram volta: valores, tipo,
--     linhas novas e canceladas, organização (nomes, agrupamentos, item
--     movido), parâmetros do job e mês incluído. A ORDEM das linhas não
--     volta: o sistema não guarda a de antes;
--   * linha nova com PP vira linha vermelha (só realizado); sem PP, sai;
--   * linha que já existia e tem PP acima do orçado de antes volta assim
--     mesmo (fica acima do orçado);
--   * item renomeado com PP já no financeiro fica com o nome novo (252);
--   * mês incluído com linha vermelha fica; sem linha, sai da versão
--     aprovada (confirmado pelo Tiago em 21/12/2026);
--   * a errata volta PRONTA para a Produção (decisão 159), com o efeito
--     líquido das desfeitas; a pronta segura o faturamento como toda pronta;
--   * o job sai da revisão, se não sobrou errata a revisar.
-- A faixa da devolução no job ganha "Tirar do destaque" (para todos; quem
-- tirou fica registrado).
--
-- O plano do que volta é montado pela action (`lib/calculos/desfazer-
-- errata.ts`), que também faz a conta dos espelhos do job e da pronta. A
-- função confere o plano contra o histórico das erratas: o que volta em
-- cada linha ela mesma lê de `jobs_erratas_itens`; os conjuntos (linhas que
-- saem, que viram vermelhas, que voltam) precisam bater com os dela.
--
-- Aditiva: colunas novas, funções novas, um gatilho novo e a função da 333
-- reescrita só para pular a errata desfeita. `registrar_errata_do_job` não
-- muda: a errata nova feita do zero com uma pronta parada passa por
-- `registrar_errata_substituindo_pronta`, que descarta a pronta e chama a de
-- sempre na mesma transação.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colunas
-- ---------------------------------------------------------------------
alter table public.jobs_erratas_devolucoes
  add column if not exists desfez boolean not null default false,
  add column if not exists pronta_id uuid references public.jobs_erratas_prontas(id) on delete set null,
  add column if not exists tirada_do_destaque_em timestamptz,
  add column if not exists tirada_do_destaque_por uuid references public.profiles(id);

comment on column public.jobs_erratas_devolucoes.desfez is
  'Decisão 338: a devolução desfez as erratas da revisão (os números voltaram ao que eram).';
comment on column public.jobs_erratas_devolucoes.pronta_id is
  'Decisão 338: a errata pronta que voltou para a Produção com o conteúdo das desfeitas.';
comment on column public.jobs_erratas_devolucoes.tirada_do_destaque_em is
  'Decisão 338: a faixa da devolução saiu do destaque na página do job (o motivo segue no card de Erratas).';

create index if not exists idx_jobs_erratas_devolucoes_pronta
  on public.jobs_erratas_devolucoes (pronta_id) where pronta_id is not null;
create index if not exists idx_jobs_erratas_devolucoes_tirada_por
  on public.jobs_erratas_devolucoes (tirada_do_destaque_por) where tirada_do_destaque_por is not null;

alter table public.jobs_erratas
  add column if not exists desfeita_em timestamptz,
  add column if not exists desfeita_por uuid references public.profiles(id),
  add column if not exists desfeita_na_devolucao_id uuid references public.jobs_erratas_devolucoes(id) on delete set null,
  -- Decisão 219: as datas do job antes de a errata incluir mês. Gravadas
  -- pelo gatilho do mês novo a partir de 21/12/2026; nas antigas, nulas.
  add column if not exists data_inicio_antes date,
  add column if not exists data_fim_antes date,
  add column if not exists datas_antes_gravadas boolean not null default false;

comment on column public.jobs_erratas.desfeita_em is
  'Decisão 338: a errata foi desfeita pelo financeiro na devolução. Não vale mais no job; fica no histórico.';

create index if not exists idx_jobs_erratas_desfeita_por
  on public.jobs_erratas (desfeita_por) where desfeita_por is not null;
create index if not exists idx_jobs_erratas_desfeita_na_devolucao
  on public.jobs_erratas (desfeita_na_devolucao_id) where desfeita_na_devolucao_id is not null;

-- ---------------------------------------------------------------------
-- 2. As datas de antes do mês novo (decisão 219)
-- ---------------------------------------------------------------------
-- `registrar_errata_do_job` grava a errata, depois o mês, e só no fim
-- estica as datas do job: no gatilho do mês, o job ainda tem as de antes.
create or replace function public.errata_guarda_datas_antes_do_mes()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.incluido_na_errata_id is null then
    return new;
  end if;
  update public.jobs_erratas e
     set data_inicio_antes = j.data_inicio_prevista,
         data_fim_antes = j.data_fim_prevista,
         datas_antes_gravadas = true
    from public.jobs j
   where e.id = new.incluido_na_errata_id
     and j.id = e.job_id
     and not e.datas_antes_gravadas;
  return new;
end;
$function$;

drop trigger if exists trg_errata_guarda_datas_antes_do_mes on public.versoes_orcamento_meses;
create trigger trg_errata_guarda_datas_antes_do_mes
  after insert on public.versoes_orcamento_meses
  for each row execute function public.errata_guarda_datas_antes_do_mes();

-- ---------------------------------------------------------------------
-- 3. A 333 pula a errata desfeita
-- ---------------------------------------------------------------------
create or replace function public.devolver_errata_do_job(p_job_id uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_job     record;
  v_role    text;
  v_desde   timestamptz;
  v_errata  uuid;
  v_id      uuid;
  v_motivo  text := btrim(coalesce(p_motivo, ''));
begin
  if char_length(v_motivo) not between 10 and 500 then
    raise exception 'Escreva o motivo com 10 a 500 caracteres.';
  end if;

  select id, tenant_id, codigo, status::text as status, abertura_em_revisao, data_abertura_financeiro
    into v_job
    from public.jobs
   where id = p_job_id
     for update;

  if found then
    select tm.role::text into v_role
      from public.tenant_members tm
     where tm.user_id = auth.uid()
       and tm.tenant_id = v_job.tenant_id
       and tm.status = 'ativo';
  end if;
  if v_role is null then
    raise exception 'Job não encontrado.';
  end if;
  if v_role not in ('administrador', 'financeiro') then
    raise exception 'Só administrador ou financeiro pode devolver uma errata.';
  end if;

  if v_job.status not in ('aberto', 'em_producao') or v_job.abertura_em_revisao is not true then
    raise exception 'Este job não tem errata esperando revisão.';
  end if;

  select max(a.registrado_em) into v_desde
    from public.jobs_aberturas a
   where a.job_id = p_job_id;
  v_desde := coalesce(v_desde, v_job.data_abertura_financeiro);

  select e.id into v_errata
    from public.jobs_erratas e
   where e.job_id = p_job_id
     and (v_desde is null or e.created_at > v_desde)
     and e.desfeita_em is null
     and not exists (select 1 from public.saves_aprovacoes s where s.errata_id = e.id)
   order by e.created_at desc, e.id desc
   limit 1;
  if v_errata is null then
    raise exception 'Este job não tem errata esperando revisão.';
  end if;

  insert into public.jobs_erratas_devolucoes (tenant_id, job_id, errata_id, motivo, devolvida_por)
  values (v_job.tenant_id, p_job_id, v_errata, v_motivo, auth.uid())
  on conflict (errata_id) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'Esta errata já foi devolvida e aguarda a correção da produção.';
  end if;

  perform public.log_audit_event(
    p_acao          => 'job.errata_devolvida',
    p_tenant_id     => v_job.tenant_id,
    p_entidade_tipo => 'job',
    p_entidade_id   => p_job_id::text,
    p_metadata      => jsonb_build_object(
      'devolucao_id', v_id,
      'errata_id',    v_errata,
      'codigo_job',   v_job.codigo,
      'motivo',       v_motivo
    )
  );
  return v_id;
end;
$function$;

revoke all on function public.devolver_errata_do_job(uuid, text) from public, anon;
grant execute on function public.devolver_errata_do_job(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Devolver desfazendo
-- ---------------------------------------------------------------------
create or replace function public.desfazer_errata_do_job(
  p_job_id uuid,
  p_motivo text,
  p_ultima_errata_id uuid,
  p_plano jsonb
)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_job       record;
  v_role      text;
  v_uid       uuid := auth.uid();
  v_desde     timestamptz;
  v_erratas   uuid[];
  v_ultima    uuid;
  v_dev       uuid;
  v_pronta    uuid;
  v_par       jsonb;
  v_x         jsonb;
  v_id        uuid;
  v_esperado  uuid[];
  v_recebido  uuid[];
  v_meses     uuid[];
  v_mes_ini   date;
  v_mes_fim   date;
  v_ini_antes date;
  v_fim_antes date;
  v_motivo    text := btrim(coalesce(p_motivo, ''));
  v_resta     boolean;
begin
  if char_length(v_motivo) not between 10 and 500 then
    raise exception 'Escreva o motivo com 10 a 500 caracteres.';
  end if;

  select id, tenant_id, codigo, status::text as status, abertura_em_revisao,
         data_abertura_financeiro, versao_orcamento_aprovada_id,
         data_inicio_prevista, data_fim_prevista
    into v_job
    from public.jobs
   where id = p_job_id
     for update;
  if found then
    select tm.role::text into v_role
      from public.tenant_members tm
     where tm.user_id = v_uid
       and tm.tenant_id = v_job.tenant_id
       and tm.status = 'ativo';
  end if;
  if v_role is null then
    raise exception 'Job não encontrado.';
  end if;
  if v_role not in ('administrador', 'financeiro') then
    raise exception 'Só administrador ou financeiro pode devolver uma errata.';
  end if;
  if v_job.status not in ('aberto', 'em_producao') or v_job.abertura_em_revisao is not true then
    raise exception 'Este job não tem errata esperando revisão.';
  end if;

  -- A janela da revisão, como na 333: as erratas depois da última foto da
  -- abertura, fora as de save e as já desfeitas.
  select max(a.registrado_em) into v_desde from public.jobs_aberturas a where a.job_id = p_job_id;
  v_desde := coalesce(v_desde, v_job.data_abertura_financeiro);
  select array_agg(e.id order by e.created_at, e.id)
    into v_erratas
    from public.jobs_erratas e
   where e.job_id = p_job_id
     and (v_desde is null or e.created_at > v_desde)
     and e.desfeita_em is null
     and not exists (select 1 from public.saves_aprovacoes s where s.errata_id = e.id);
  if v_erratas is null then
    raise exception 'Este job não tem errata esperando revisão.';
  end if;
  v_ultima := v_erratas[array_length(v_erratas, 1)];
  if v_ultima is distinct from p_ultima_errata_id then
    raise exception 'A revisão mudou enquanto o pop-up estava aberto. Recarregue a página.';
  end if;
  if exists (
    select 1 from public.jobs_erratas_itens i
     where i.errata_id = any (v_erratas) and i.acao = 'removida'
  ) then
    raise exception 'Uma das erratas é anterior à decisão 150 e apagou uma linha: ela só pode ser devolvida com os números valendo.';
  end if;
  if exists (select 1 from public.jobs_erratas_prontas ep where ep.job_id = p_job_id and ep.situacao = 'pronta') then
    raise exception 'Este job já tem uma errata pronta para envio. Devolva com os números valendo, ou peça à Produção para enviar ou descartar a pronta.';
  end if;

  -- ---- As linhas que saem e as que viram vermelhas (conferidas) ----
  -- Linha nova de uma das erratas (a vermelha nascida vermelha não volta):
  -- com PP, pedido do comitê, PP a emitir ou custo de sócio, vira vermelha.
  create temporary table _desf_novas on commit drop as
    select o.id,
           exists (
             select 1 from public.jobs_itens_realizado r
              where r.job_item_orcado_id = o.id
                and (exists (select 1 from public.pedidos_compra pc where pc.item_realizado_id = r.id)
                     or exists (select 1 from public.pedidos_compra_a_emitir pa where pa.item_realizado_id = r.id)
                     or exists (select 1 from public.comite_pedidos cp where cp.item_realizado_id = r.id)
                     or exists (select 1 from public.jobs_custos_do_socio cs where cs.item_realizado_id = r.id))
           ) as tem_pp
      from public.jobs_itens_orcado o
     where o.job_id = p_job_id
       and o.errata_origem_id = any (v_erratas)
       and not o.linha_vermelha;

  select coalesce(array_agg(id order by id), '{}') into v_esperado from _desf_novas where not tem_pp;
  select coalesce(array_agg(x::uuid order by x::uuid), '{}') into v_recebido
    from jsonb_array_elements_text(coalesce(p_plano->'apagar', '[]'::jsonb)) x;
  if v_esperado is distinct from v_recebido then
    raise exception 'As linhas do job mudaram enquanto o pop-up estava aberto. Recarregue a página.';
  end if;
  select coalesce(array_agg(id order by id), '{}') into v_esperado from _desf_novas where tem_pp;
  select coalesce(array_agg(x::uuid order by x::uuid), '{}') into v_recebido
    from jsonb_array_elements_text(coalesce(p_plano->'vermelhas', '[]'::jsonb)) x;
  if v_esperado is distinct from v_recebido then
    raise exception 'Uma PP entrou numa linha nova enquanto o pop-up estava aberto. Recarregue a página.';
  end if;

  -- ---- O que volta em cada linha que já existia: o "de" da 1ª errata ----
  create temporary table _desf_volta on commit drop as
    select distinct on (i.job_item_orcado_id)
           i.job_item_orcado_id as id, i.tipo_custo_de,
           i.valor_unitario_de, i.quantidade_de, i.dias_meses_de,
           i.valor_unitario_planejado_de, i.quantidade_planejada_de, i.dias_meses_planejado_de
      from public.jobs_erratas_itens i
      join public.jobs_erratas e on e.id = i.errata_id
      join public.jobs_itens_orcado o on o.id = i.job_item_orcado_id and o.job_id = p_job_id
     where i.errata_id = any (v_erratas)
       and i.acao in ('alterada', 'cancelada')
       and not (o.errata_origem_id is not null and o.errata_origem_id = any (v_erratas))
     order by i.job_item_orcado_id, e.created_at, i.created_at;

  select coalesce(array_agg(id order by id), '{}') into v_esperado from _desf_volta;
  select coalesce(array_agg(x::uuid order by x::uuid), '{}') into v_recebido
    from jsonb_array_elements_text(coalesce(p_plano->'restaurar', '[]'::jsonb)) x;
  if v_esperado is distinct from v_recebido then
    raise exception 'As linhas do job mudaram enquanto o pop-up estava aberto. Recarregue a página.';
  end if;

  -- ---- Organização: agrupamentos removidos voltam primeiro ----
  for v_id in select x::uuid from jsonb_array_elements_text(coalesce(p_plano->'grupos_restaurar', '[]'::jsonb)) x
  loop
    update public.jobs_grupos
       set removido_em = null, removido_na_errata_id = null, updated_at = now()
     where id = v_id and job_id = p_job_id and removido_na_errata_id = any (v_erratas);
    if not found then
      raise exception 'Um dos agrupamentos a voltar não foi removido por estas erratas.';
    end if;
  end loop;

  -- Nomes de agrupamento, em dois passos (dois podem trocar de nome).
  for v_x in select * from jsonb_array_elements(coalesce(p_plano->'grupos_renomear', '[]'::jsonb))
  loop
    if not exists (
      select 1 from public.jobs_erratas e, jsonb_array_elements(coalesce(e.estrutura, '[]'::jsonb)) m
       where e.id = any (v_erratas) and m->>'tipo' = 'grupo_renomeado'
         and m->>'chave' = v_x->>'id' and m->>'de' = v_x->>'nome'
    ) then
      raise exception 'Um dos nomes de agrupamento a voltar não vem destas erratas.';
    end if;
    update public.jobs_grupos set nome = '~' || id::text, updated_at = now()
     where id = (v_x->>'id')::uuid and job_id = p_job_id;
  end loop;
  for v_x in select * from jsonb_array_elements(coalesce(p_plano->'grupos_renomear', '[]'::jsonb))
  loop
    update public.jobs_grupos set nome = btrim(v_x->>'nome'), updated_at = now()
     where id = (v_x->>'id')::uuid and job_id = p_job_id;
  end loop;

  -- ---- Linhas que já existiam: os números de antes; a cancelada volta ----
  update public.jobs_itens_realizado r
     set pps_concluidas_em = null, pps_concluidas_por = null
    from public.jobs_itens_orcado o
   where r.job_item_orcado_id = o.id
     and o.id in (select id from _desf_volta)
     and o.cancelada_errata_id = any (v_erratas)
     and r.pps_concluidas_em = o.cancelada_em;

  update public.jobs_itens_orcado o
     set tipo_custo = coalesce(v.tipo_custo_de, o.tipo_custo),
         valor_unitario_orcado = v.valor_unitario_de,
         quantidade_orcada = v.quantidade_de,
         dias_meses_orcado = v.dias_meses_de,
         valor_unitario_planejado = v.valor_unitario_planejado_de,
         quantidade_planejada = v.quantidade_planejada_de,
         dias_meses_planejado = v.dias_meses_planejado_de,
         cancelada_em = case when o.cancelada_errata_id = any (v_erratas) then null else o.cancelada_em end,
         cancelada_por = case when o.cancelada_errata_id = any (v_erratas) then null else o.cancelada_por end,
         cancelada_errata_id = case when o.cancelada_errata_id = any (v_erratas) then null else o.cancelada_errata_id end,
         updated_at = now()
    from _desf_volta v
   where o.id = v.id;

  -- Nomes de item (a 252: com PP no financeiro, fica o nome novo).
  for v_x in select * from jsonb_array_elements(coalesce(p_plano->'itens_renomear', '[]'::jsonb))
  loop
    if not exists (
      select 1 from public.jobs_erratas e, jsonb_array_elements(coalesce(e.estrutura, '[]'::jsonb)) m
       where e.id = any (v_erratas) and m->>'tipo' = 'item_renomeado'
         and m->>'chave' = v_x->>'id' and m->>'de' = v_x->>'nome'
    ) or exists (
      select 1 from public.pedidos_compra pc
        join public.jobs_itens_realizado r on r.id = pc.item_realizado_id
       where r.job_item_orcado_id = (v_x->>'id')::uuid
         and pc.status not in ('gerada', 'cancelada')
    ) then
      raise exception 'Um dos nomes de item a voltar não vem destas erratas, ou o item já tem PP no financeiro.';
    end if;
    update public.jobs_itens_orcado set item = btrim(v_x->>'nome'), updated_at = now()
     where id = (v_x->>'id')::uuid and job_id = p_job_id;
  end loop;

  -- Item movido volta ao agrupamento de antes (o gatilho confere o mês).
  for v_x in select * from jsonb_array_elements(coalesce(p_plano->'itens_mover', '[]'::jsonb))
  loop
    if not exists (
      select 1 from public.jobs_erratas e, jsonb_array_elements(coalesce(e.estrutura, '[]'::jsonb)) m
       where e.id = any (v_erratas) and m->>'tipo' = 'item_movido' and m->>'chave' = v_x->>'id'
    ) then
      raise exception 'Um dos itens a voltar de agrupamento não foi movido por estas erratas.';
    end if;
    update public.jobs_itens_orcado set job_grupo_id = (v_x->>'job_grupo_id')::uuid, updated_at = now()
     where id = (v_x->>'id')::uuid and job_id = p_job_id;
  end loop;

  -- ---- Linhas novas: com PP viram vermelhas; sem PP saem ----
  update public.jobs_itens_orcado o
     set linha_vermelha = true,
         valor_unitario_orcado = 0, quantidade_orcada = 1, dias_meses_orcado = 1,
         valor_unitario_planejado = 0, quantidade_planejada = 0, dias_meses_planejado = 0,
         updated_at = now()
   where o.id in (select id from _desf_novas where tem_pp);
  delete from public.jobs_itens_orcado o
   where o.id in (select id from _desf_novas where not tem_pp);

  -- ---- Agrupamentos novos que ficaram vazios saem ----
  for v_id in select x::uuid from jsonb_array_elements_text(coalesce(p_plano->'grupos_remover', '[]'::jsonb)) x
  loop
    if exists (select 1 from public.jobs_itens_orcado o where o.job_grupo_id = v_id) then
      raise exception 'Um agrupamento a sair ainda tem linhas. Recarregue a página.';
    end if;
    update public.jobs_grupos
       set removido_em = now(), updated_at = now()
     where id = v_id and job_id = p_job_id and criado_na_errata_id = any (v_erratas) and removido_em is null;
    if not found then
      raise exception 'Um dos agrupamentos a sair não foi criado por estas erratas.';
    end if;
  end loop;

  -- ---- Mês incluído (219): sai da versão aprovada, se ficou vazio ----
  select coalesce(array_agg(x::uuid), '{}') into v_meses
    from jsonb_array_elements_text(coalesce(p_plano->'meses_remover', '[]'::jsonb)) x;
  if array_length(v_meses, 1) > 0 then
    if exists (
      select 1 from unnest(v_meses) m(id)
       where not exists (
         select 1 from public.versoes_orcamento_meses vm
          where vm.id = m.id and vm.versao_orcamento_id = v_job.versao_orcamento_aprovada_id
            and vm.incluido_na_errata_id = any (v_erratas))
    ) then
      raise exception 'Um dos meses a sair não foi incluído por estas erratas.';
    end if;
    if exists (
      select 1 from public.jobs_itens_orcado o
        join public.jobs_grupos g on g.id = o.job_grupo_id
       where o.job_id = p_job_id and g.mes_id = any (v_meses)
    ) then
      raise exception 'Um dos meses a sair ainda tem linhas. Recarregue a página.';
    end if;
    -- Defesa: mês já enviado ou faturado não sai (a trava do envio já
    -- impede o envio com errata em revisão).
    if exists (
      select 1 from public.versoes_orcamento_meses vm
       where vm.id = any (v_meses)
         and (exists (select 1 from public.jobs_envio_faturamento f
                       where f.job_id = p_job_id and f.mes = vm.mes and f.rejeitado_em is null)
              or exists (select 1 from public.faturamentos f
                           join public.faturamento_itens fi on fi.faturamento_id = f.id
                          where f.faturado_pelo_financeiro and f.status = 'emitido'
                            and fi.origem_id = p_job_id and f.mes_novo_faturamento = vm.mes))
    ) then
      raise exception 'Um dos meses incluídos pela errata já foi para faturamento: ela só pode ser devolvida com os números valendo.';
    end if;

    -- O agrupamento-âncora leva junto os agrupamentos do job do mês.
    delete from public.jobs_grupos g where g.job_id = p_job_id and g.mes_id = any (v_meses);
    delete from public.versoes_orcamento_grupos vg
     where vg.mes_id = any (v_meses) and vg.incluido_na_errata_id = any (v_erratas);
    delete from public.versoes_orcamento_meses vm where vm.id = any (v_meses);

    -- As datas do job: as de antes, se a errata as guardou; senão, as
    -- que caíam no mês que saiu encolhem para os meses que ficaram.
    select e.data_inicio_antes, e.data_fim_antes into v_ini_antes, v_fim_antes
      from public.jobs_erratas e
     where e.id = any (v_erratas) and e.datas_antes_gravadas
     order by e.created_at
     limit 1;
    select min(vm.mes), (max(vm.mes) + interval '1 month' - interval '1 day')::date
      into v_mes_ini, v_mes_fim
      from public.versoes_orcamento_meses vm
     where vm.versao_orcamento_id = v_job.versao_orcamento_aprovada_id;
    update public.jobs j
       set data_inicio_prevista = case
             when v_ini_antes is not null then v_ini_antes
             when v_mes_ini is not null and j.data_inicio_prevista < v_mes_ini then v_mes_ini
             else j.data_inicio_prevista end,
           data_fim_prevista = case
             when v_fim_antes is not null then v_fim_antes
             when v_mes_fim is not null and j.data_fim_prevista > v_mes_fim then v_mes_fim
             else j.data_fim_prevista end
     where j.id = p_job_id;
  end if;

  -- Dois agrupamentos de pé com o mesmo nome no mesmo mês (162).
  if exists (
    select 1 from public.jobs_grupos g
     where g.job_id = p_job_id and g.removido_em is null
     group by g.mes_id, lower(btrim(g.nome))
    having count(*) > 1
  ) then
    raise exception 'Desfazer deixaria dois agrupamentos com o mesmo nome neste job. Devolva com os números valendo.';
  end if;

  -- ---- Parâmetros (233): os de antes da primeira errata que os mudou ----
  select e.parametros->'de' into v_par
    from public.jobs_erratas e
   where e.id = any (v_erratas) and jsonb_typeof(e.parametros) = 'object'
   order by e.created_at
   limit 1;
  if v_par is not null then
    insert into public.jobs_parametros (
      job_id, tenant_id,
      percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs,
      moeda_estrangeira, cambio_cotacao, cambio_compra, cambio_venda, cambio_data,
      percentual_veiculo, base_honorarios, updated_by
    ) values (
      p_job_id, v_job.tenant_id,
      (v_par->>'percentual_honorarios')::numeric, (v_par->>'percentual_imposto')::numeric,
      (v_par->>'percentual_int_taxes')::numeric, (v_par->>'int_transaction_costs')::numeric,
      nullif(v_par->>'moeda_estrangeira', ''), (v_par->>'cambio_cotacao')::numeric,
      (v_par->>'cambio_compra')::numeric, (v_par->>'cambio_venda')::numeric,
      nullif(v_par->>'cambio_data', '')::date,
      (v_par->>'percentual_veiculo')::numeric, v_par->>'base_honorarios', v_uid
    )
    on conflict (job_id) do update set
      percentual_honorarios = excluded.percentual_honorarios,
      percentual_imposto    = excluded.percentual_imposto,
      percentual_int_taxes  = excluded.percentual_int_taxes,
      int_transaction_costs = excluded.int_transaction_costs,
      moeda_estrangeira     = excluded.moeda_estrangeira,
      cambio_cotacao        = excluded.cambio_cotacao,
      cambio_compra         = excluded.cambio_compra,
      cambio_venda          = excluded.cambio_venda,
      cambio_data           = excluded.cambio_data,
      percentual_veiculo    = excluded.percentual_veiculo,
      base_honorarios       = excluded.base_honorarios,
      updated_by            = excluded.updated_by,
      updated_at            = now();
  end if;

  -- ---- A devolução, a pronta e as erratas desfeitas ----
  insert into public.jobs_erratas_devolucoes (tenant_id, job_id, errata_id, motivo, devolvida_por, desfez)
  values (v_job.tenant_id, p_job_id, v_ultima, v_motivo, v_uid, true)
  on conflict (errata_id) do nothing
  returning id into v_dev;
  if v_dev is null then
    raise exception 'Esta errata já foi devolvida e aguarda a correção da produção.';
  end if;

  if jsonb_typeof(p_plano->'pronta') = 'object' then
    insert into public.jobs_erratas_prontas (
      tenant_id, job_id, situacao, conteudo, descricao, resumo,
      custo_orcado_antes, custo_orcado_depois, valor_job_antes, valor_job_depois,
      faturamento_previsto_antes, faturamento_previsto_depois,
      preparada_por, created_by
    ) values (
      v_job.tenant_id, p_job_id, 'pronta', p_plano->'pronta'->'conteudo',
      nullif(btrim(coalesce(p_plano->'pronta'->>'descricao', '')), ''),
      coalesce(p_plano->'pronta'->>'resumo', ''),
      (p_plano->'pronta'->>'custo_orcado_antes')::numeric, (p_plano->'pronta'->>'custo_orcado_depois')::numeric,
      (p_plano->'pronta'->>'valor_job_antes')::numeric, (p_plano->'pronta'->>'valor_job_depois')::numeric,
      (p_plano->'pronta'->>'faturamento_previsto_antes')::numeric, (p_plano->'pronta'->>'faturamento_previsto_depois')::numeric,
      -- Quem preparou: o autor da última errata (o GP que a enviou).
      (select e.created_by from public.jobs_erratas e where e.id = v_ultima),
      v_uid
    )
    returning id into v_pronta;
    update public.jobs_erratas_devolucoes set pronta_id = v_pronta where id = v_dev;
  end if;

  update public.jobs_erratas
     set desfeita_em = now(), desfeita_por = v_uid, desfeita_na_devolucao_id = v_dev
   where id = any (v_erratas);

  -- ---- Os números do job e a revisão ----
  -- Sobrou errata a revisar (a de save, que não se desfaz)? A revisão segue.
  select exists (
    select 1 from public.jobs_erratas e
     where e.job_id = p_job_id
       and (v_desde is null or e.created_at > v_desde)
       and e.desfeita_em is null
  ) into v_resta;
  update public.jobs j
     set valor_total = (p_plano->'espelhos'->>'valor_total')::numeric,
         faturamento_previsto = (p_plano->'espelhos'->>'faturamento_previsto')::numeric,
         faturamento_save_previsto = (p_plano->'espelhos'->>'faturamento_save_previsto')::numeric,
         abertura_em_revisao = v_resta,
         abertura_revisao_desde = case when v_resta then j.abertura_revisao_desde end,
         abertura_revisao_errata_id = case
           when v_resta then (select e.id from public.jobs_erratas e
                               where e.job_id = p_job_id and e.desfeita_em is null
                                 and (v_desde is null or e.created_at > v_desde)
                               order by e.created_at desc limit 1)
         end
   where j.id = p_job_id;

  perform public.log_audit_event(
    p_acao          => 'job.errata_desfeita',
    p_tenant_id     => v_job.tenant_id,
    p_entidade_tipo => 'job',
    p_entidade_id   => p_job_id::text,
    p_metadata      => jsonb_build_object(
      'devolucao_id', v_dev,
      'erratas',      to_jsonb(v_erratas),
      'pronta_id',    v_pronta,
      'codigo_job',   v_job.codigo,
      'motivo',       v_motivo,
      'apagadas',     coalesce(p_plano->'apagar', '[]'::jsonb),
      'vermelhas',    coalesce(p_plano->'vermelhas', '[]'::jsonb),
      'meses',        to_jsonb(v_meses)
    )
  );
  return v_dev;
end;
$function$;

revoke all on function public.desfazer_errata_do_job(uuid, text, uuid, jsonb) from public, anon;
grant execute on function public.desfazer_errata_do_job(uuid, text, uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Tirar a faixa da devolução do destaque
-- ---------------------------------------------------------------------
create or replace function public.tirar_devolucao_do_destaque(p_devolucao_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_dev  record;
  v_role text;
begin
  select d.id, d.tenant_id, d.job_id, d.tirada_do_destaque_em
    into v_dev
    from public.jobs_erratas_devolucoes d
   where d.id = p_devolucao_id
     for update;
  if found then
    select tm.role::text into v_role
      from public.tenant_members tm
     where tm.user_id = auth.uid() and tm.tenant_id = v_dev.tenant_id and tm.status = 'ativo';
  end if;
  if v_role is null or v_role in ('freelancer', 'colaborador', 'rh') then
    raise exception 'Devolução não encontrada.';
  end if;
  if v_dev.tirada_do_destaque_em is not null then
    return;
  end if;
  update public.jobs_erratas_devolucoes
     set tirada_do_destaque_em = now(), tirada_do_destaque_por = auth.uid()
   where id = p_devolucao_id;
  perform public.log_audit_event(
    p_acao          => 'job.devolucao_tirada_do_destaque',
    p_tenant_id     => v_dev.tenant_id,
    p_entidade_tipo => 'job',
    p_entidade_id   => v_dev.job_id::text,
    p_metadata      => jsonb_build_object('devolucao_id', p_devolucao_id)
  );
end;
$function$;

revoke all on function public.tirar_devolucao_do_destaque(uuid) from public, anon;
grant execute on function public.tirar_devolucao_do_destaque(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Errata nova feita do zero com uma pronta parada
-- ---------------------------------------------------------------------
-- Decisão 338: a errata feita pelo "Editar planilha" do zero substitui a
-- pronta parada no job (só há uma por job). Descarta e registra na mesma
-- transação: se o registro falhar, a pronta continua lá.
create or replace function public.registrar_errata_substituindo_pronta(p_job_id uuid, p jsonb)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  update public.jobs_erratas_prontas
     set situacao = 'descartada', descartada_por = (select auth.uid()), descartada_em = now()
   where job_id = p_job_id and situacao = 'pronta';
  return public.registrar_errata_do_job(p_job_id, p - 'errata_pronta_id');
end;
$function$;

revoke all on function public.registrar_errata_substituindo_pronta(uuid, jsonb) from public, anon;
grant execute on function public.registrar_errata_substituindo_pronta(uuid, jsonb) to authenticated;

-- A função do gatilho não é para ser chamada direto.
revoke all on function public.errata_guarda_datas_antes_do_mes() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. O Novo faturamento trava como o envio do GP
-- ---------------------------------------------------------------------
-- A conferência precisa ver a errata pronta parada, que o financeiro não lê
-- (a policy de `jobs_erratas_prontas` é da Produção): esta função responde
-- por ele, só com o código do job e o motivo, nos jobs do tenant da sessão.
create or replace function public.jobs_com_errata_ativa(p_jobs uuid[])
returns table (job_id uuid, codigo text, motivo text)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select j.id, j.codigo,
         case when j.abertura_em_revisao then 'revisao' else 'pronta' end
    from public.jobs j
   where j.id = any (p_jobs)
     and j.tenant_id in (select public.current_tenant_ids())
     and (
       j.abertura_em_revisao is true
       or exists (select 1 from public.jobs_erratas_prontas ep
                   where ep.job_id = j.id and ep.situacao = 'pronta')
     );
$function$;

revoke all on function public.jobs_com_errata_ativa(uuid[]) from public, anon;
grant execute on function public.jobs_com_errata_ativa(uuid[]) to authenticated;
