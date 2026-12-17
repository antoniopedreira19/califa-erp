-- =============================================================================
-- SAVE EM LOTE (decisão 325, 17/12/2026)
-- =============================================================================
--
-- Pedido do Tiago: na planilha do orçamento e na Planilha Interna do job
-- aberto, marcar várias linhas na coluna Save e definir o save de todas de
-- uma vez — gerar, consumir saldo (de um ou mais saldos, com o valor de
-- cada um) ou retirar. Desenho aprovado no protótipo "Save em lote"
-- (artifact CfipbrVheWQcFCCD3c94fv, v8).
--
-- O que esta migration cria:
--
-- 1. `saves_aprovacoes.lote_id` — os pedidos de um ENVIO EM LOTE do job
--    aberto. O Tiago decidiu (17/12): o lote vai ao financeiro num envio
--    só, como a errata, e o financeiro aprova ou recusa o envio INTEIRO.
--    Cada linha continua com o pedido dela (os índices de "um pedido
--    aguardando por linha" seguem valendo, e a tela da linha continua
--    lendo o pedido dela); o lote só os amarra. Pedido de uma linha só
--    (o pop-up de sempre) fica com `lote_id` nulo.
--
-- 2. `save_registrar_errata_lote` — UMA errata (`jobs_erratas`) com uma
--    linha por pedido (`jobs_erratas_itens`), como a errata comum com várias
--    linhas. A errata de um pedido só continua por `save_registrar_errata`.
--
-- 3. `save_pedir_lote` — o envio em lote do job aberto, numa transação:
--    cada linha passa pelas mesmas conferências de `save_pedir`, a errata é
--    uma só e os pedidos nascem `aguardando`, com o mesmo `lote_id`. Os
--    números do job (antes → depois) são os do lote inteiro e vão iguais em
--    todos os pedidos dele, só para exibição, como em `save_pedir`.
--
-- 4. `decidir_lote_save` — o financeiro aprova ou recusa o lote inteiro,
--    numa transação. Cada pedido passa pelas mesmas conferências de
--    `decidir_pedido_save`; os totais e a revisão da abertura são gravados
--    uma vez só. Pedido do lote que a produção cancelou antes (o pop-up da
--    linha continua cancelando um pedido só) fica de fora; o resto segue
--    junto.
--
-- 5. `decidir_pedido_save` passa a recusar o pedido que é de um lote: o
--    lote se decide inteiro.
--
-- 6. `versao_save_lote` — o lote no ORÇAMENTO. Lá o save não tem envio
--    próprio: ele vai com o job no "Enviar para abertura" e é aprovado ou
--    reprovado na abertura (decisão 155). Então a função só grava as linhas
--    na versão, numa transação, como as ações de uma linha fazem hoje uma a
--    uma. SECURITY INVOKER, como as `versao_save_*_tudo`: RLS e gatilhos de
--    sempre (`save_consumo_valida`, teto do orçado, BV) valem por linha.
--
-- Fica de fora, de propósito:
--   - nada muda no save de uma linha (pop-up) nem no save do orçamento
--     inteiro (decisão 154), que continuam como estão;
--   - retirar não vai à aprovação (como hoje): `save_retirar_lote` faz numa
--     transação o que `cancelar_pedido_save`, `save_retirar` e
--     `save_retirar_nao_enviado` fazem linha a linha, com UMA errata para as
--     linhas cuja retirada é errata.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. O lote no pedido
-- ---------------------------------------------------------------------------

alter table public.saves_aprovacoes
  add column if not exists lote_id uuid;

comment on column public.saves_aprovacoes.lote_id is
  'Envio de save em lote (decisão 325): os pedidos com o mesmo lote_id foram enviados juntos pelo job aberto e o financeiro os aprova ou recusa juntos. Nulo no pedido de uma linha só.';

create index if not exists idx_save_aprov_lote
  on public.saves_aprovacoes (lote_id)
  where lote_id is not null;

-- O conteúdo do pedido não se edita (`saves_aprovacoes_guarda`): o lote
-- entra na lista do que não muda depois do INSERT.
create or replace function public.saves_aprovacoes_guarda()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  -- O conteúdo do pedido não muda. A troca para nulo de uma FK é o ON DELETE
  -- SET NULL (linha, errata ou perfil removidos) e passa.
  if new.tenant_id <> old.tenant_id
     or new.job_id <> old.job_id
     or new.tipo <> old.tipo
     or new.momento <> old.momento
     or new.valor <> old.valor
     or new.origens <> old.origens
     or new.origens_antes <> old.origens_antes
     or new.item_descricao <> old.item_descricao
     or new.grupo_nome is distinct from old.grupo_nome
     or new.valor_job_antes is distinct from old.valor_job_antes
     or new.valor_job_depois is distinct from old.valor_job_depois
     or new.faturamento_previsto_antes is distinct from old.faturamento_previsto_antes
     or new.faturamento_previsto_depois is distinct from old.faturamento_previsto_depois
     or new.enviado_em <> old.enviado_em
     or new.lote_id is distinct from old.lote_id
     or (new.job_item_orcado_id is distinct from old.job_item_orcado_id and new.job_item_orcado_id is not null)
     or (new.substitui_id is distinct from old.substitui_id and new.substitui_id is not null)
     or (new.errata_id is distinct from old.errata_id and new.errata_id is not null)
     or (new.enviado_por is distinct from old.enviado_por and new.enviado_por is not null) then
    raise exception 'O pedido de save não se edita: retire e faça outro.';
  end if;

  if new.situacao is distinct from old.situacao then
    if old.situacao in ('retirado', 'substituido') then
      raise exception 'Este pedido de save já foi encerrado e não muda mais de situação.';
    end if;
    if new.situacao = 'aguardando' then
      raise exception 'Um pedido de save não volta a aguardar: faça um pedido novo.';
    end if;
    if old.situacao = 'aprovado' and new.situacao not in ('retirado', 'substituido') then
      raise exception 'Save aprovado só pode ser retirado ou substituído por uma edição aprovada.';
    end if;
    if old.situacao = 'recusado' and new.situacao <> 'retirado' then
      raise exception 'Save recusado só pode ser retirado.';
    end if;
    if new.situacao in ('aprovado', 'recusado', 'substituido')
       and not (public.is_tenant_admin(new.tenant_id) or public.is_tenant_financeiro(new.tenant_id)) then
      raise exception 'Só o administrador ou o financeiro aprova ou recusa save.';
    end if;

    if new.situacao in ('aprovado', 'recusado') then
      new.decidido_por := (select auth.uid());
      new.decidido_em := now();
      new.retirado_por := old.retirado_por;
      new.retirado_em := old.retirado_em;
      if new.situacao = 'aprovado' then
        new.justificativa := null;
      end if;
    else
      new.retirado_por := (select auth.uid());
      new.retirado_em := now();
      new.decidido_por := old.decidido_por;
      new.decidido_em := old.decidido_em;
      new.justificativa := old.justificativa;
    end if;
  elsif new.decidido_em is distinct from old.decidido_em
     or new.retirado_em is distinct from old.retirado_em
     or new.justificativa is distinct from old.justificativa
     or (new.decidido_por is distinct from old.decidido_por and new.decidido_por is not null)
     or (new.retirado_por is distinct from old.retirado_por and new.retirado_por is not null) then
    raise exception 'O histórico do pedido de save não se edita.';
  end if;

  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 2. Uma errata para o lote
-- ---------------------------------------------------------------------------
-- p_itens: [{ "linha": uuid, "efeito_valor_job": num, "efeito_faturamento_previsto": num }]
-- Os efeitos por linha vêm do TypeScript (cada linha sozinha, como o pedido
-- de uma linha calcula); o cabeçalho leva os números do lote inteiro.

create or replace function public.save_registrar_errata_lote(
  p_job_id uuid,
  p_itens  jsonb,
  p_errata jsonb
)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_tenant uuid;
  v_id     uuid;
  e        jsonb;
  o        public.jobs_itens_orcado%rowtype;
  v_grupo  text;
begin
  if p_errata is null
     or nullif(btrim(coalesce(p_errata->>'titulo', '')), '') is null
     or (p_errata->>'custo_orcado_antes') is null
     or (p_errata->>'custo_orcado_depois') is null
     or (p_errata->>'valor_job_antes') is null
     or (p_errata->>'valor_job_depois') is null then
    raise exception 'Errata de save incompleta.';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Errata de save sem linhas.';
  end if;

  select j.tenant_id into v_tenant from public.jobs j where j.id = p_job_id;
  if v_tenant is null then
    raise exception 'Job não encontrado.';
  end if;
  -- Chamada também direto pelo PostgREST: confere acesso e papel por conta
  -- própria, e não só por quem a chama.
  if not public.save_job_visivel(p_job_id) then
    raise exception 'Sem acesso a este job.';
  end if;
  if not public.save_pode_mexer_no_job(p_job_id) then
    raise exception 'Apenas o administrador ou um GP muda o save deste job.';
  end if;

  insert into public.jobs_erratas (
    tenant_id, job_id, titulo,
    custo_orcado_antes, custo_orcado_depois,
    valor_job_antes, valor_job_depois,
    faturamento_previsto_antes, faturamento_previsto_depois,
    created_by
  ) values (
    v_tenant, p_job_id, btrim(p_errata->>'titulo'),
    (p_errata->>'custo_orcado_antes')::numeric, (p_errata->>'custo_orcado_depois')::numeric,
    (p_errata->>'valor_job_antes')::numeric, (p_errata->>'valor_job_depois')::numeric,
    (p_errata->>'faturamento_previsto_antes')::numeric, (p_errata->>'faturamento_previsto_depois')::numeric,
    (select auth.uid())
  )
  returning id into v_id;

  for e in select * from jsonb_array_elements(p_itens) loop
    select * into o from public.jobs_itens_orcado
     where id = (e->>'linha')::uuid and job_id = p_job_id;
    if not found then
      raise exception 'Linha da errata de save não encontrada neste job.';
    end if;
    select g.nome into v_grupo from public.jobs_grupos g where g.id = o.job_grupo_id;

    insert into public.jobs_erratas_itens (
      tenant_id, errata_id, job_item_orcado_id, item_nome, grupo_nome, grupo_id,
      tipo_custo_de, tipo_custo_para,
      valor_unitario_de, valor_unitario_para,
      total_de, total_para,
      efeito_valor_job, efeito_faturamento_previsto
    ) values (
      o.tenant_id, v_id, o.id, o.item, coalesce(v_grupo, '—'), o.grupo_id,
      o.tipo_custo, o.tipo_custo,
      coalesce(o.valor_unitario_orcado, 0), coalesce(o.valor_unitario_orcado, 0),
      coalesce(o.total_orcado, 0), coalesce(o.total_orcado, 0),
      coalesce((e->>'efeito_valor_job')::numeric, 0),
      coalesce((e->>'efeito_faturamento_previsto')::numeric, 0)
    );
  end loop;

  update public.jobs
     set abertura_em_revisao = true,
         abertura_revisao_desde = case when abertura_em_revisao then abertura_revisao_desde else now() end,
         abertura_revisao_errata_id = v_id
   where id = p_job_id
     and data_abertura_financeiro is not null;

  return v_id;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. O envio em lote do job aberto
-- ---------------------------------------------------------------------------
-- p_pedidos: [{ "linha": uuid, "tipo": "gera"|"consome", "origens": [...],
--               "efeito_valor_job": num, "efeito_faturamento_previsto": num }]
-- Devolve o lote_id.

create or replace function public.save_pedir_lote(
  p_job_id  uuid,
  p_pedidos jsonb,
  p_numeros jsonb,
  p_errata  jsonb
)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_status    public.job_status;
  v_lote      uuid := gen_random_uuid();
  v_errata    uuid;
  p           jsonb;
  e           jsonb;
  o           public.jobs_itens_orcado%rowtype;
  v_tipo      public.save_aprovacao_tipo;
  v_grupo     text;
  v_origens   jsonb;
  v_antes     jsonb;
  v_valor     numeric(14,2);
  v_substitui uuid;
  v_linhas    uuid[] := '{}';
  v_itens     jsonb := '[]'::jsonb;
  v_registro  jsonb := '[]'::jsonb;
begin
  if p_pedidos is null or jsonb_typeof(p_pedidos) <> 'array' or jsonb_array_length(p_pedidos) = 0 then
    raise exception 'Marque ao menos uma linha para o envio de save.';
  end if;
  if not public.save_job_visivel(p_job_id) then
    raise exception 'Sem acesso a este job.';
  end if;
  if not public.save_pode_mexer_no_job(p_job_id) then
    raise exception 'Apenas o administrador ou um GP muda o save deste job.';
  end if;
  select j.status into v_status from public.jobs j where j.id = p_job_id for no key update;
  if v_status is null then
    raise exception 'Job não encontrado.';
  end if;
  if v_status not in ('aberto', 'em_producao') then
    raise exception 'Só um job aberto recebe pedido de save.';
  end if;

  perform set_config('app.save_fluxo', 'on', true);

  for p in select * from jsonb_array_elements(p_pedidos) loop
    select * into o from public.jobs_itens_orcado
     where id = (p->>'linha')::uuid
       and job_id = p_job_id
     for update;
    if not found then
      raise exception 'Uma das linhas marcadas não é deste job.';
    end if;
    if o.id = any(v_linhas) then
      raise exception 'A linha "%" aparece duas vezes no envio.', o.item;
    end if;
    v_linhas := v_linhas || o.id;
    v_tipo := (p->>'tipo')::public.save_aprovacao_tipo;

    if exists (select 1 from public.saves_aprovacoes a
                where a.job_item_orcado_id = o.id and a.situacao = 'aguardando') then
      raise exception '"%" já tem pedido de save aguardando aprovação: cancele o pedido antes de mudar.', o.item;
    end if;
    if exists (select 1 from public.saves_aprovacoes a
                where a.job_item_orcado_id = o.id and a.situacao = 'recusado') then
      raise exception 'O save de "%" foi recusado: retire a recusa antes de fazer um pedido novo.', o.item;
    end if;

    select g.nome into v_grupo from public.jobs_grupos g where g.id = o.job_grupo_id;
    v_substitui := null;

    if v_tipo = 'gera' then
      if o.em_save then
        raise exception '"%" já é save.', o.item;
      end if;
      -- O gatilho da linha confere PP, BV e consumo (decisão 099 §16).
      update public.jobs_itens_orcado set em_save = true where id = o.id;
      v_origens := '[]'::jsonb;
      v_antes := '[]'::jsonb;
      v_valor := coalesce(o.total_orcado, 0);
    else
      if o.em_save then
        raise exception '"%" gera save e por isso não consome saldo.', o.item;
      end if;
      if p->'origens' is null or jsonb_typeof(p->'origens') <> 'array' then
        raise exception 'Informe de qual saldo sai o consumo de "%".', o.item;
      end if;
      v_origens := public.save_normalizar_origens(p->'origens');
      if jsonb_array_length(v_origens) = 0 then
        raise exception 'Informe o valor consumido de ao menos um saldo em "%".', o.item;
      end if;
      v_antes := public.save_origens_da_linha(o.id);
      if v_antes = v_origens then
        raise exception 'O consumo de "%" não mudou.', o.item;
      end if;
      select a.id into v_substitui
        from public.saves_aprovacoes a
       where a.job_item_orcado_id = o.id and a.tipo = 'consome' and a.situacao = 'aprovado';

      -- O gatilho `save_consumo_valida` confere teto da linha, saldo de
      -- cada origem e cliente — linha a linha, na ordem do lote.
      delete from public.saves_consumos where job_item_orcado_id = o.id;
      for e in select * from jsonb_array_elements(v_origens) loop
        insert into public.saves_consumos (tenant_id, job_origem_id, save_avulso_id, job_item_orcado_id, valor, created_by)
        values (o.tenant_id, nullif(e->>'job_origem_id', '')::uuid, nullif(e->>'save_avulso_id', '')::uuid,
                o.id, (e->>'valor')::numeric, (select auth.uid()));
      end loop;
      select coalesce(sum((x->>'valor')::numeric), 0) into v_valor from jsonb_array_elements(v_origens) x;
    end if;

    v_itens := v_itens || jsonb_build_object(
      'linha', o.id,
      'efeito_valor_job', coalesce((p->>'efeito_valor_job')::numeric, 0),
      'efeito_faturamento_previsto', coalesce((p->>'efeito_faturamento_previsto')::numeric, 0)
    );
    v_registro := v_registro || jsonb_build_object(
      'linha', o.id, 'item', o.item, 'grupo', v_grupo, 'tipo', v_tipo,
      'valor', v_valor, 'origens', v_origens, 'antes', v_antes, 'substitui', v_substitui
    );
  end loop;

  v_errata := public.save_registrar_errata_lote(p_job_id, v_itens, p_errata);

  insert into public.saves_aprovacoes (
    tenant_id, job_id, job_item_orcado_id, item_descricao, grupo_nome,
    tipo, situacao, momento, valor, origens, origens_antes,
    valor_job_antes, valor_job_depois, faturamento_previsto_antes, faturamento_previsto_depois,
    substitui_id, errata_id, enviado_por, lote_id
  )
  select j.tenant_id, p_job_id, (r->>'linha')::uuid, r->>'item', r->>'grupo',
         (r->>'tipo')::public.save_aprovacao_tipo, 'aguardando', 'job_aberto',
         (r->>'valor')::numeric, r->'origens', r->'antes',
         (p_numeros->>'valor_job_antes')::numeric, (p_numeros->>'valor_job_depois')::numeric,
         (p_numeros->>'faturamento_previsto_antes')::numeric, (p_numeros->>'faturamento_previsto_depois')::numeric,
         nullif(r->>'substitui', '')::uuid, v_errata, (select auth.uid()), v_lote
    from jsonb_array_elements(v_registro) r
    join public.jobs j on j.id = p_job_id;

  perform set_config('app.save_fluxo', '', true);
  return v_lote;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. O financeiro decide o lote inteiro
-- ---------------------------------------------------------------------------
-- Devolve quantos pedidos foram decididos.

create or replace function public.decidir_lote_save(
  p_lote_id       uuid,
  p_decisao       text,
  p_justificativa text,
  p_totais        jsonb,
  p_revisao       text
)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  a        public.saves_aprovacoes%rowtype;
  v_job    uuid;
  v_tenant uuid;
  v_n      integer := 0;
begin
  select job_id, tenant_id into v_job, v_tenant
    from public.saves_aprovacoes
   where lote_id = p_lote_id
   limit 1;
  if v_job is null then
    raise exception 'Envio de save não encontrado.';
  end if;
  if not (public.is_tenant_admin(v_tenant) or public.is_tenant_financeiro(v_tenant)) then
    raise exception 'Só o administrador ou o financeiro aprova ou recusa save.';
  end if;
  if not public.save_job_visivel(v_job) then
    raise exception 'Sem acesso ao job deste envio de save.';
  end if;
  if p_decisao not in ('aprovar', 'recusar') then
    raise exception 'Decisão inválida.';
  end if;
  if p_decisao = 'recusar' and char_length(btrim(coalesce(p_justificativa, ''))) < 10 then
    raise exception 'Escreva a justificativa da recusa com pelo menos 10 caracteres.';
  end if;
  if p_decisao = 'aprovar' and p_totais is null then
    raise exception 'Totais do job ausentes na aprovação do save.';
  end if;

  perform set_config('app.save_fluxo', 'on', true);

  for a in
    select * from public.saves_aprovacoes
     where lote_id = p_lote_id and situacao = 'aguardando'
     order by enviado_em, id
     for update
  loop
    if a.job_item_orcado_id is null then
      raise exception 'Uma linha deste envio de save foi removida: ele não pode ser decidido.';
    end if;
    perform 1 from public.jobs_itens_orcado where id = a.job_item_orcado_id for update;

    if p_decisao = 'aprovar' then
      if a.tipo = 'gera' and not exists (
           select 1 from public.jobs_itens_orcado o
            where o.id = a.job_item_orcado_id
              and o.em_save
              and abs(coalesce(o.total_orcado, 0) - a.valor) < 0.005) then
        raise exception '"%" mudou depois do envio de save: peça à produção para cancelar e enviar de novo.', a.item_descricao;
      end if;
      if a.tipo = 'consome'
         and public.save_origens_da_linha(a.job_item_orcado_id) <> public.save_normalizar_origens(a.origens) then
        raise exception 'O consumo de "%" mudou depois do envio: peça à produção para cancelar e enviar de novo.', a.item_descricao;
      end if;
      if a.substitui_id is not null then
        update public.saves_aprovacoes
           set situacao = 'substituido'
         where id = a.substitui_id
           and situacao = 'aprovado'
           and tipo = 'consome'
           and job_item_orcado_id = a.job_item_orcado_id;
        if not found then
          raise exception 'O consumo aprovado que esta edição substitui não é desta linha.';
        end if;
      end if;
      update public.saves_aprovacoes set situacao = 'aprovado' where id = a.id;
    else
      update public.saves_aprovacoes
         set situacao = 'recusado', justificativa = btrim(p_justificativa)
       where id = a.id;
      perform public.save_reverter_pedido(a.id);
    end if;
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise exception 'Este envio de save já foi decidido.';
  end if;

  perform public.save_gravar_totais(v_job, p_totais);
  perform public.save_revisao(v_job, p_revisao);
  perform set_config('app.save_fluxo', '', true);
  return v_n;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4b. A retirada em lote do job aberto
-- ---------------------------------------------------------------------------
-- p_itens: [{ "linha": uuid, "efeito_valor_job": num, "efeito_faturamento_previsto": num }]
-- Cada linha, pelo que ela tem no banco (a mesma ordem de prioridade do
-- pop-up da linha):
--   • pedido aguardando do job aberto → cancelado (`retirado`), a linha volta
--     ao que era; não é errata (o financeiro ainda não contava o pedido);
--   • pedido aguardando de outro momento (abertura, reenvio, legado) →
--     cancelado e é errata (o financeiro já contava);
--   • recusa ainda não arquivada → arquivada (`retirado`); não mexe em número;
--   • save ou consumo aprovado → retirado; é errata;
--   • save ou consumo nunca enviado (legado) → retirado; é errata.
-- As linhas que são errata entram numa errata só, com os totais do job
-- (obrigatórios nesse caso). Sem nenhuma, os totais vêm nulos e a revisão
-- da abertura segue `p_revisao`, como no cancelamento de um pedido.
-- Devolve quantas linhas mudaram.

create or replace function public.save_retirar_lote(
  p_job_id  uuid,
  p_itens   jsonb,
  p_totais  jsonb,
  p_errata  jsonb,
  p_revisao text
)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_status  public.job_status;
  p         jsonb;
  o         public.jobs_itens_orcado%rowtype;
  a         public.saves_aprovacoes%rowtype;
  v_linhas  uuid[] := '{}';
  v_errata  jsonb := '[]'::jsonb;
  v_e_errata boolean;
  v_n       integer := 0;
begin
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Marque ao menos uma linha.';
  end if;
  if not public.save_job_visivel(p_job_id) then
    raise exception 'Sem acesso a este job.';
  end if;
  if not public.save_pode_mexer_no_job(p_job_id) then
    raise exception 'Apenas o administrador ou um GP muda o save deste job.';
  end if;
  select j.status into v_status from public.jobs j where j.id = p_job_id for no key update;
  if v_status is null then
    raise exception 'Job não encontrado.';
  end if;
  if v_status not in ('aberto', 'em_producao') then
    raise exception 'Job encerrado não muda o save: os números dele estão congelados.';
  end if;

  perform set_config('app.save_fluxo', 'on', true);

  for p in select * from jsonb_array_elements(p_itens) loop
    select * into o from public.jobs_itens_orcado
     where id = (p->>'linha')::uuid and job_id = p_job_id
     for update;
    if not found then
      raise exception 'Uma das linhas marcadas não é deste job.';
    end if;
    if o.id = any(v_linhas) then
      raise exception 'A linha "%" aparece duas vezes.', o.item;
    end if;
    v_linhas := v_linhas || o.id;
    v_e_errata := false;

    select * into a from public.saves_aprovacoes
     where job_item_orcado_id = o.id and situacao = 'aguardando'
     for update;
    if found then
      update public.saves_aprovacoes set situacao = 'retirado' where id = a.id;
      perform public.save_reverter_pedido(a.id);
      v_e_errata := a.momento <> 'job_aberto';
    else
      select * into a from public.saves_aprovacoes
       where job_item_orcado_id = o.id and situacao = 'recusado'
       for update;
      if found then
        update public.saves_aprovacoes set situacao = 'retirado' where id = a.id;
      else
        select * into a from public.saves_aprovacoes
         where job_item_orcado_id = o.id and situacao = 'aprovado'
         for update;
        if found then
          if a.tipo = 'gera' then
            -- O gatilho da linha confere o uso do saldo e passa o pedido a
            -- 'retirado' (o mesmo de `save_retirar`).
            update public.jobs_itens_orcado set em_save = false where id = o.id and em_save;
            if exists (select 1 from public.saves_aprovacoes where id = a.id and situacao = 'aprovado') then
              update public.saves_aprovacoes set situacao = 'retirado' where id = a.id;
            end if;
          else
            delete from public.saves_consumos where job_item_orcado_id = o.id;
            update public.saves_aprovacoes set situacao = 'retirado' where id = a.id;
          end if;
          v_e_errata := true;
        elsif o.em_save then
          update public.jobs_itens_orcado set em_save = false where id = o.id;
          v_e_errata := true;
        elsif exists (select 1 from public.saves_consumos where job_item_orcado_id = o.id) then
          delete from public.saves_consumos where job_item_orcado_id = o.id;
          v_e_errata := true;
        else
          raise exception '"%" não tem save para retirar.', o.item;
        end if;
      end if;
    end if;

    if v_e_errata then
      v_errata := v_errata || jsonb_build_object(
        'linha', o.id,
        'efeito_valor_job', coalesce((p->>'efeito_valor_job')::numeric, 0),
        'efeito_faturamento_previsto', coalesce((p->>'efeito_faturamento_previsto')::numeric, 0)
      );
    end if;
    v_n := v_n + 1;
  end loop;

  if jsonb_array_length(v_errata) > 0 then
    if p_totais is null or p_errata is null then
      raise exception 'A planilha mudou enquanto a retirada era preparada: recarregue a página e tente de novo.';
    end if;
    perform public.save_registrar_errata_lote(p_job_id, v_errata, p_errata);
    perform public.save_gravar_totais(p_job_id, p_totais);
  else
    if p_totais is not null or p_errata is not null then
      raise exception 'A planilha mudou enquanto a retirada era preparada: recarregue a página e tente de novo.';
    end if;
    perform public.save_revisao(p_job_id, p_revisao);
  end if;

  perform set_config('app.save_fluxo', '', true);
  return v_n;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. O pedido de um lote não se decide sozinho
-- ---------------------------------------------------------------------------

create or replace function public.decidir_pedido_save(
  p_id uuid,
  p_decisao text,
  p_justificativa text,
  p_totais jsonb,
  p_revisao text,
  p_errata jsonb default null::jsonb
)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  a public.saves_aprovacoes%rowtype;
begin
  select * into a from public.saves_aprovacoes where id = p_id for update;
  if not found then
    raise exception 'Pedido de save não encontrado.';
  end if;
  if not (public.is_tenant_admin(a.tenant_id) or public.is_tenant_financeiro(a.tenant_id)) then
    raise exception 'Só o administrador ou o financeiro aprova ou recusa save.';
  end if;
  if not public.save_job_visivel(a.job_id) then
    raise exception 'Sem acesso ao job deste pedido de save.';
  end if;
  if a.situacao <> 'aguardando' then
    raise exception 'Este pedido de save já foi decidido.';
  end if;
  -- Decisão 325: o envio em lote se aprova ou recusa inteiro.
  if a.lote_id is not null then
    raise exception 'Este pedido faz parte de um envio de save em lote: aprove ou recuse o envio inteiro.';
  end if;
  if a.job_item_orcado_id is null then
    raise exception 'A linha deste pedido de save foi removida: ele não pode ser decidido.';
  end if;
  perform 1 from public.jobs_itens_orcado where id = a.job_item_orcado_id for update;

  perform set_config('app.save_fluxo', 'on', true);

  if p_decisao = 'aprovar' then
    if p_errata is not null then
      raise exception 'Aprovar save não grava errata: a revisão da abertura é o registro.';
    end if;
    if a.tipo = 'gera' and not exists (
         select 1 from public.jobs_itens_orcado o
          where o.id = a.job_item_orcado_id
            and o.em_save
            and abs(coalesce(o.total_orcado, 0) - a.valor) < 0.005) then
      raise exception 'A linha mudou depois do pedido de save: peça à produção para cancelar e enviar de novo.';
    end if;
    if a.tipo = 'consome'
       and public.save_origens_da_linha(a.job_item_orcado_id) <> public.save_normalizar_origens(a.origens) then
      raise exception 'O consumo da linha mudou depois do pedido: peça à produção para cancelar e enviar de novo.';
    end if;
    if a.momento = 'job_aberto' and p_totais is null then
      raise exception 'Totais do job ausentes na aprovação do save.';
    end if;

    if a.substitui_id is not null then
      update public.saves_aprovacoes
         set situacao = 'substituido'
       where id = a.substitui_id
         and situacao = 'aprovado'
         and tipo = 'consome'
         and job_item_orcado_id = a.job_item_orcado_id;
      if not found then
        raise exception 'O consumo aprovado que esta edição substitui não é desta linha.';
      end if;
    end if;
    update public.saves_aprovacoes set situacao = 'aprovado' where id = p_id;
  elsif p_decisao = 'recusar' then
    if char_length(btrim(coalesce(p_justificativa, ''))) < 10 then
      raise exception 'Escreva a justificativa da recusa com pelo menos 10 caracteres.';
    end if;
    if a.momento <> 'job_aberto' and (p_totais is null or p_errata is null) then
      raise exception 'Este pedido já contava para o financeiro: recusar é errata de save e precisa dos números do job.';
    end if;
    if a.momento = 'job_aberto' and p_errata is not null then
      raise exception 'Este pedido ainda não contava para o financeiro: recusar não grava errata.';
    end if;
    update public.saves_aprovacoes
       set situacao = 'recusado', justificativa = btrim(p_justificativa)
     where id = p_id;
    perform public.save_reverter_pedido(p_id);
    if p_errata is not null then
      perform public.save_registrar_errata(a.job_item_orcado_id, p_errata);
    end if;
  else
    raise exception 'Decisão inválida.';
  end if;

  perform public.save_gravar_totais(a.job_id, p_totais);
  perform public.save_revisao(a.job_id, p_revisao);
  perform set_config('app.save_fluxo', '', true);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 6. O lote no orçamento
-- ---------------------------------------------------------------------------
-- p_acao: 'gera' | 'consome' | 'retira'
-- p_itens: gera e retira → [{ "linha": uuid }]
--          consome       → [{ "linha": uuid, "origens": [{job_origem_id|save_avulso_id, valor}] }]
-- Devolve quantas linhas mudaram.

create or replace function public.versao_save_lote(
  p_versao_id uuid,
  p_acao      text,
  p_itens     jsonb
)
 returns integer
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_status      text;
  v_orcamento   uuid;
  v_por_padrao  boolean;
  v_consumo_job uuid;
  v_tenant      uuid;
  p             jsonb;
  e             jsonb;
  i             public.versoes_orcamento_itens%rowtype;
  v_origens     jsonb;
  v_linhas      uuid[] := '{}';
  v_n           integer := 0;
begin
  if p_acao not in ('gera', 'consome', 'retira') then
    raise exception 'Ação de save inválida.';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Marque ao menos uma linha.';
  end if;

  select v.status::text, v.orcamento_id, v.save_por_padrao, v.save_consumo_job_id, v.tenant_id
    into v_status, v_orcamento, v_por_padrao, v_consumo_job, v_tenant
    from public.versoes_orcamento v
   where v.id = p_versao_id
   for update;
  if not found then
    raise exception 'Versão não encontrada.';
  end if;
  if v_status = 'aprovada' then
    raise exception 'Versão aprovada não permite alterar o save aqui. Use a Errata na Planilha Interna do job.';
  end if;
  if coalesce((select s.investimento_interno
                 from public.orcamentos o
                 join public.categorias_dominio s on s.id = o.servico_id
                where o.id = v_orcamento), false) then
    raise exception 'O serviço Interno não usa save.';
  end if;
  -- Com o orçamento inteiro dedicado (decisão 154), o save não se mexe
  -- linha a linha — nem em lote.
  if v_por_padrao then
    raise exception 'Este orçamento inteiro gera save: o save não se mexe por linha. Para mudar linhas, retire antes todos os saves, no menu Save.';
  end if;
  if v_consumo_job is not null then
    raise exception 'Este orçamento inteiro consome o saldo de um job: o save não se mexe por linha. Para mudar linhas, retire antes todos os saves, no menu Save.';
  end if;

  for p in select * from jsonb_array_elements(p_itens) loop
    select * into i from public.versoes_orcamento_itens
     where id = (p->>'linha')::uuid
       and versao_orcamento_id = p_versao_id
     for update;
    if not found then
      raise exception 'Uma das linhas marcadas não é desta versão.';
    end if;
    if i.id = any(v_linhas) then
      raise exception 'A linha "%" aparece duas vezes.', i.item;
    end if;
    v_linhas := v_linhas || i.id;

    if p_acao = 'gera' then
      if exists (select 1 from public.saves_consumos c
                  where c.item_versao_id = i.id and c.substituido_em is null) then
        raise exception '"%" é paga por saldo de save: desfaça o consumo antes de transformá-la em save.', i.item;
      end if;
      if not i.em_save then
        update public.versoes_orcamento_itens set em_save = true where id = i.id;
        v_n := v_n + 1;
      end if;
    elsif p_acao = 'consome' then
      if i.em_save then
        raise exception '"%" gera save e por isso não consome saldo.', i.item;
      end if;
      if p->'origens' is null or jsonb_typeof(p->'origens') <> 'array' then
        raise exception 'Informe de qual saldo sai o consumo de "%".', i.item;
      end if;
      v_origens := public.save_normalizar_origens(p->'origens');
      if jsonb_array_length(v_origens) = 0 then
        raise exception 'Informe o valor consumido de ao menos um saldo em "%".', i.item;
      end if;
      delete from public.saves_consumos where item_versao_id = i.id;
      for e in select * from jsonb_array_elements(v_origens) loop
        insert into public.saves_consumos (tenant_id, job_origem_id, save_avulso_id, item_versao_id, valor, created_by)
        values (i.tenant_id, nullif(e->>'job_origem_id', '')::uuid, nullif(e->>'save_avulso_id', '')::uuid,
                i.id, (e->>'valor')::numeric, (select auth.uid()));
      end loop;
      v_n := v_n + 1;
    else
      if i.em_save then
        update public.versoes_orcamento_itens set em_save = false where id = i.id;
        v_n := v_n + 1;
      end if;
      if exists (select 1 from public.saves_consumos c where c.item_versao_id = i.id) then
        delete from public.saves_consumos where item_versao_id = i.id;
        v_n := v_n + 1;
      end if;
    end if;
  end loop;

  return v_n;
end;
$function$;

-- ---------------------------------------------------------------------------
-- Permissões: o mesmo padrão das funções de save (execução para quem está
-- logado; as conferências de papel estão dentro de cada uma).
-- ---------------------------------------------------------------------------

revoke all on function public.save_registrar_errata_lote(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.save_pedir_lote(uuid, jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.decidir_lote_save(uuid, text, text, jsonb, text) from public, anon;
revoke all on function public.versao_save_lote(uuid, text, jsonb) from public, anon;
revoke all on function public.save_retirar_lote(uuid, jsonb, jsonb, jsonb, text) from public, anon;

grant execute on function public.save_registrar_errata_lote(uuid, jsonb, jsonb) to authenticated, service_role;
grant execute on function public.save_pedir_lote(uuid, jsonb, jsonb, jsonb) to authenticated, service_role;
grant execute on function public.decidir_lote_save(uuid, text, text, jsonb, text) to authenticated, service_role;
grant execute on function public.versao_save_lote(uuid, text, jsonb) to authenticated, service_role;
grant execute on function public.save_retirar_lote(uuid, jsonb, jsonb, jsonb, text) to authenticated, service_role;
