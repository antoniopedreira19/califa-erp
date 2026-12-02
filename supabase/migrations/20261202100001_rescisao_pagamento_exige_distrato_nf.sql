-- Trava no pagamento da rescisão: o financeiro só marca a linha como
-- `paga` se a rescisão correspondente já tiver distrato (termo de
-- quitação) e NF anexados. Isso espelha a regra manual que o RH e o
-- financeiro já praticam — mas agora o banco bloqueia o descompasso
-- ("paguei antes do RH anexar os documentos").
--
-- Mecanismo: trigger BEFORE UPDATE em `folhas_pagamento` só pra linhas
-- tipo='rescisao' indo pra status='paga'. Rescisão correspondente tem
-- que ter `termo_quitacao_path IS NOT NULL` + anexo em
-- `colaboradores_nf_anexos` com escopo='rescisao' e escopo_id=rescisao.id.

create or replace function fn_valida_pagamento_rescisao()
returns trigger
language plpgsql
as $$
declare
  v_termo text;
  v_colab uuid;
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

  select termo_quitacao_path, colaborador_id
    into v_termo, v_colab
    from rescisoes
   where id = new.rescisao_id;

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

drop trigger if exists trg_valida_pagamento_rescisao on folhas_pagamento;
create trigger trg_valida_pagamento_rescisao
  before update of status on folhas_pagamento
  for each row execute function fn_valida_pagamento_rescisao();
