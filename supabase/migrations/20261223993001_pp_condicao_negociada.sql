-- ===========================================================================
-- PP parcelada com condição negociada com o fornecedor (decisão 357)
-- ===========================================================================
-- Pedido do Gustavo em 23/12/2026, com o OK do Tiago (dono do módulo de PP).
--
-- Na PP com 2 ou mais parcelas, a produção pode lançar as datas e os valores
-- que o fornecedor aceitou, fora das janelas 08/20 (decisões 077 e 172). A
-- PP leva a justificativa e o comprovante da negociação, e o financeiro
-- aprova a condição na aprovação de sempre.
--
-- 1. Colunas na PP, no molde da urgência (20260914170001): a marca, a
--    justificativa (mín. 20 caracteres), quem marcou e quando. A constraint
--    garante o que nenhuma tela deve conseguir produzir — negociada sem
--    justificativa —, porque o banco tem mais de uma porta (gerar, editar,
--    reenviar). As 2+ parcelas são conferidas pelas Server Actions, que
--    gravam as parcelas em outra tabela.
--
-- 2. Tipo de anexo `negociacao`: o comprovante (proposta, e-mail ou mensagem
--    do fornecedor). Vale na PP a emitir e na PP gerada, que usam o mesmo
--    enum. Não entra na lista de tipos que a produção escolhe nos anexos:
--    ele nasce só pelo campo próprio da condição negociada.
--
-- 3. `aprovar_pp_negociada(pp, datas[])`: aprova com uma data por parcela.
--    A `aprovar_pp_com_data` desloca todas as parcelas pelo mesmo número de
--    dias, o que desfaria as datas negociadas. Regras, aqui e não só na
--    tela (regra crítica):
--      - uma data por parcela, em ordem crescente;
--      - toda data é dia útil (nem sábado, nem domingo, nem feriado
--        nacional do cadastro do Fiscal);
--      - a parcela negociada num dia útil fica na data negociada: o
--        financeiro só ajusta a que caiu em dia não útil.
--
-- 4. `aprovar_pp_com_data` passa a recusar a PP negociada (inclusive pela
--    aprovação em lote, que a chama): só a função nova aprova essa PP. O
--    resto do corpo é o mesmo, copiado do banco em 23/12/2026.
--
-- Aditivo: as PPs existentes nascem sem a marca (default false) e nenhum dado
-- muda. RLS e GRANT da tabela cobrem as colunas novas. A função nova recebe
-- GRANT só para `authenticated`.

-- 1. Colunas -----------------------------------------------------------------
alter table public.pedidos_compra
  add column if not exists condicao_negociada boolean not null default false,
  add column if not exists condicao_negociada_justificativa text,
  add column if not exists condicao_negociada_por uuid references public.profiles(id),
  add column if not exists condicao_negociada_em timestamptz;

alter table public.pedidos_compra
  drop constraint if exists pedidos_compra_condicao_negociada_justificada;

alter table public.pedidos_compra
  add constraint pedidos_compra_condicao_negociada_justificada
  check (
    not condicao_negociada
    or (
      condicao_negociada_justificativa is not null
      and char_length(btrim(condicao_negociada_justificativa)) >= 20
    )
  );

create index if not exists idx_pedidos_compra_condicao_negociada_por
  on public.pedidos_compra (condicao_negociada_por);

comment on column public.pedidos_compra.condicao_negociada is
  'Datas e valores das parcelas negociados com o fornecedor, fora das janelas 08/20 (decisão 357). Só em PP com 2+ parcelas; o financeiro aprova parcela a parcela (aprovar_pp_negociada).';
comment on column public.pedidos_compra.condicao_negociada_justificativa is
  'O que foi combinado com o fornecedor, e por quê. Obrigatória (mín. 20 caracteres) quando condicao_negociada.';
comment on column public.pedidos_compra.condicao_negociada_por is
  'Quem marcou a condição negociada. Editar a justificativa não troca o autor.';
comment on column public.pedidos_compra.condicao_negociada_em is
  'Quando a condição negociada foi marcada.';

-- 2. Tipo de anexo -----------------------------------------------------------
alter type public.documento_tipo add value if not exists 'negociacao';

-- 3. Aprovação parcela a parcela ----------------------------------------------
create or replace function public.aprovar_pp_negociada(p_pp_id uuid, p_datas date[])
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_pp       pedidos_compra%rowtype;
  v_user_id  uuid := (select auth.uid());
  v_parcela  record;
  v_data     date;
  v_anterior date;
  v_n        integer;
  v_i        integer := 0;
begin
  select * into v_pp from public.pedidos_compra where id = p_pp_id;
  if not found then raise exception 'PP não encontrada.'; end if;

  if not public.is_tenant_member(v_pp.tenant_id) then
    raise exception 'Sem acesso a esta PP.';
  end if;

  if v_pp.status <> 'em_avaliacao' then
    raise exception 'PP precisa estar em avaliação (status atual: %).', v_pp.status;
  end if;

  if not v_pp.condicao_negociada then
    raise exception 'Esta PP não tem condição negociada: aprove com a data de pagamento.';
  end if;

  select count(*) into v_n
    from public.pedidos_compra_parcelas
   where pedido_compra_id = p_pp_id;

  if p_datas is null or coalesce(array_length(p_datas, 1), 0) <> v_n then
    raise exception 'Informe uma data de pagamento para cada uma das % parcelas.', v_n;
  end if;

  for v_parcela in
    select id, numero, data_vencimento
      from public.pedidos_compra_parcelas
     where pedido_compra_id = p_pp_id
     order by numero
  loop
    v_i := v_i + 1;
    v_data := p_datas[v_i];

    if v_data is null then
      raise exception 'Informe a data de pagamento da %ª parcela.', v_parcela.numero;
    end if;

    if extract(isodow from v_data) in (6, 7)
       or exists (
         select 1 from public.fiscal_feriados f
          where f.tenant_id = v_pp.tenant_id
            and f.municipio is null
            and f.data = v_data
       ) then
      raise exception 'A %ª parcela (%) não cai em dia útil.', v_parcela.numero, to_char(v_data, 'DD/MM/YYYY');
    end if;

    -- A data negociada num dia útil não se mexe.
    if v_data <> v_parcela.data_vencimento
       and extract(isodow from v_parcela.data_vencimento) not in (6, 7)
       and not exists (
         select 1 from public.fiscal_feriados f
          where f.tenant_id = v_pp.tenant_id
            and f.municipio is null
            and f.data = v_parcela.data_vencimento
       ) then
      raise exception 'A %ª parcela fica na data negociada (%): só a que cai em dia não útil se ajusta.',
        v_parcela.numero, to_char(v_parcela.data_vencimento, 'DD/MM/YYYY');
    end if;

    if v_anterior is not null and v_data <= v_anterior then
      raise exception 'A %ª parcela precisa vir depois da anterior.', v_parcela.numero;
    end if;
    v_anterior := v_data;

    update public.pedidos_compra_parcelas
       set data_pagamento          = v_data,
           data_pagamento_primeira = coalesce(data_pagamento_primeira, v_data)
     where id = v_parcela.id;
  end loop;

  update public.pedidos_compra
     set status                     = 'aprovada',
         aprovada_em                = now(),
         aprovada_por               = v_user_id,
         -- Espelho legado: a data da 1ª parcela, como na aprovar_pp_com_data.
         prazo_pagamento_financeiro = p_datas[1]
   where id = p_pp_id;
end;
$function$;

revoke all on function public.aprovar_pp_negociada(uuid, date[]) from public, anon;
grant execute on function public.aprovar_pp_negociada(uuid, date[]) to authenticated;

comment on function public.aprovar_pp_negociada(uuid, date[]) is
  'Aprova a PP com condição negociada (decisão 357): uma data por parcela, todas em dia útil e em ordem; a parcela negociada em dia útil fica na data negociada.';

-- 4. A aprovação de data única recusa a PP negociada -------------------------
create or replace function public.aprovar_pp_com_data(p_pp_id uuid, p_data_pagamento date)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_pp             pedidos_compra%rowtype;
  v_user_id        uuid := auth.uid();
  v_venc_primeira  date;
  v_delta          integer;
begin
  select * into v_pp from public.pedidos_compra where id = p_pp_id;
  if not found then raise exception 'PP não encontrada.'; end if;

  if not public.is_tenant_member(v_pp.tenant_id) then
    raise exception 'Sem acesso a esta PP.';
  end if;

  if v_pp.status <> 'em_avaliacao' then
    raise exception 'PP precisa estar em avaliação (status atual: %).', v_pp.status;
  end if;

  -- Decisão 357: deslocar todas as parcelas desfaria as datas negociadas.
  if v_pp.condicao_negociada then
    raise exception 'A % tem condição negociada com o fornecedor: aprove pela tela da PP, parcela a parcela.', v_pp.codigo;
  end if;

  if p_data_pagamento is null then
    raise exception 'Escolha a data de pagamento antes de aprovar.';
  end if;

  -- Âncora do deslocamento: o vencimento da 1ª parcela.
  select data_vencimento into v_venc_primeira
    from public.pedidos_compra_parcelas
   where pedido_compra_id = p_pp_id
   order by numero
   limit 1;

  if v_venc_primeira is null then
    raise exception 'PP sem parcelas — não é possível aprovar.';
  end if;

  v_delta := p_data_pagamento - v_venc_primeira;

  update public.pedidos_compra_parcelas
     set data_pagamento          = data_vencimento + v_delta,
         data_pagamento_primeira = coalesce(data_pagamento_primeira,
                                            data_vencimento + v_delta)
   where pedido_compra_id = p_pp_id;

  update public.pedidos_compra
     set status                     = 'aprovada',
         aprovada_em                = now(),
         aprovada_por               = v_user_id,
         -- Espelho legado: a data da 1ª parcela. Ver comentário da coluna.
         prazo_pagamento_financeiro = p_data_pagamento
   where id = p_pp_id;
end;
$function$;
