-- Ajusta a trava de pagamento da rescisão: só exige distrato + NF
-- anexados pros tipos de contratação que de fato precisam dos dois
-- documentos (PJ, MEI, Híbrido, Sócio). CLT e estágio encerram pela
-- contabilidade e não emitem RPA; exigir distrato/NF nesses casos trava
-- pagamento à toa.
--
-- Também faz backfill da única rescisão estagiária em aberto: zera o
-- 1/3 de férias (Lei do Estágio 11.788/2008 não prevê o adicional
-- constitucional de 1/3) e recalcula o total bruto/líquido, pra tela
-- bater com a nova regra sem exigir recalcular manual.

create or replace function fn_valida_pagamento_rescisao()
returns trigger
language plpgsql
as $$
declare
  v_termo text;
  v_colab uuid;
  v_tipo text;
  v_tem_nf boolean;
begin
  if new.tipo <> 'rescisao' then
    return new;
  end if;
  if new.status <> 'paga' then
    return new;
  end if;
  if old.status = 'paga' then
    return new;
  end if;
  if new.rescisao_id is null then
    raise exception 'folha_pagamento tipo=rescisao sem rescisao_id (id=%)', new.id;
  end if;

  select r.termo_quitacao_path, r.colaborador_id, c.tipo_contratacao
    into v_termo, v_colab, v_tipo
    from rescisoes r
    join colaboradores c on c.id = r.colaborador_id
   where r.id = new.rescisao_id;

  -- CLT e estágio não geram RPA e não exigem distrato; o fluxo é com a
  -- contabilidade. Libera o pagamento sem checar anexos.
  if v_tipo in ('clt', 'estagio') then
    return new;
  end if;

  if v_termo is null then
    raise exception 'Rescisão % sem distrato anexado — RH precisa anexar antes do pagamento', new.rescisao_id;
  end if;

  select exists (
    select 1 from colaboradores_nf_anexos
     where colaborador_id = v_colab
       and escopo_tipo = 'rescisao'
       and escopo_id = new.rescisao_id
  ) into v_tem_nf;

  if not v_tem_nf then
    raise exception 'Rescisão % sem NF anexada — RH precisa anexar antes do pagamento', new.rescisao_id;
  end if;

  return new;
end;
$$;

-- Backfill: zera 1/3 férias de rescisões em rascunho pra estagiários
-- (recalcula total_bruto e total_liquido, preservando ajuste_valor).
update rescisoes r
   set valor_um_terco_ferias = 0,
       total_bruto = coalesce(r.saldo_salario_valor, 0)
                   + coalesce(r.valor_ferias, 0)
                   + coalesce(r.valor_decimo_terceiro, 0),
       total_liquido = (coalesce(r.saldo_salario_valor, 0)
                     + coalesce(r.valor_ferias, 0)
                     + coalesce(r.valor_decimo_terceiro, 0))
                     - coalesce(r.ajuste_valor, 0)
  from colaboradores c
 where c.id = r.colaborador_id
   and c.tipo_contratacao = 'estagio'
   and r.status = 'rascunho'
   and coalesce(r.valor_um_terco_ferias, 0) > 0;
