-- Terceiro anexo exigido no fluxo CLT/estágio: guia dos encargos
-- (FGTS). O escritório gera a guia referente à rescisão e o RH precisa
-- anexar junto do termo de quitação antes do financeiro liberar o
-- pagamento.
--
-- Mudanças:
--  1) Colunas `guia_encargos_*` em `rescisoes` (mesmo shape dos outros
--     anexos: path/nome/tamanho/uploaded_at/by).
--  2) Trigger `fn_valida_pagamento_rescisao` passa a exigir a guia além
--     das duas páginas do termo pro fluxo CLT/estágio; fluxo
--     PJ/MEI/Híbrido/Sócio segue como está.

alter table rescisoes
  add column if not exists guia_encargos_path text,
  add column if not exists guia_encargos_nome text,
  add column if not exists guia_encargos_tamanho_bytes bigint,
  add column if not exists guia_encargos_uploaded_at timestamptz,
  add column if not exists guia_encargos_uploaded_by uuid references profiles(id);

create or replace function fn_valida_pagamento_rescisao()
returns trigger
language plpgsql
as $$
declare
  v_termo text;
  v_termo_p2 text;
  v_guia text;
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

  select r.termo_quitacao_path,
         r.termo_quitacao_pagina2_path,
         r.guia_encargos_path,
         r.colaborador_id,
         c.tipo_contratacao
    into v_termo, v_termo_p2, v_guia, v_colab, v_tipo
    from rescisoes r
    join colaboradores c on c.id = r.colaborador_id
   where r.id = new.rescisao_id;

  if v_tipo in ('clt', 'estagio') then
    if v_termo is null then
      raise exception 'Rescisão % sem a página 1 do termo de quitação — RH precisa anexar antes do pagamento', new.rescisao_id;
    end if;
    if v_termo_p2 is null then
      raise exception 'Rescisão % sem a página 2 do termo de quitação — RH precisa anexar antes do pagamento', new.rescisao_id;
    end if;
    if v_guia is null then
      raise exception 'Rescisão % sem a guia dos encargos anexada — RH precisa anexar antes do pagamento', new.rescisao_id;
    end if;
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
