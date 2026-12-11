-- Duas páginas de termo de quitação para rescisões CLT/estágio.
--
-- Em CLT e estágio não há distrato nem NF: o encerramento é um termo
-- de quitação que o escritório emite em duas páginas assinadas. A UI
-- antiga mostrava um único slot de distrato (reusado agora pra "termo
-- página 1") e o slot de NF. Pros tipos CLT/estágio não faz sentido
-- pedir NF — no lugar, pedimos a segunda página do termo.
--
-- Mudanças:
--  1) Colunas adicionais em `rescisoes` pra o anexo da página 2 (mesmo
--     shape das colunas de distrato: path/nome/tamanho/uploaded_at/by).
--  2) Trigger `fn_valida_pagamento_rescisao` passa a exigir as duas
--     páginas quando tipo='clt'|'estagio'; continua exigindo termo + NF
--     pros outros tipos.
--  3) Limpa o anexo lançado por engano na rescisão do Eduardo Lara
--     (c86e3353…): RH subiu o termo em cima do slot de distrato antes da
--     separação; zera metadados pra que ele reanexe como página 1 agora.

alter table rescisoes
  add column if not exists termo_quitacao_pagina2_path text,
  add column if not exists termo_quitacao_pagina2_nome text,
  add column if not exists termo_quitacao_pagina2_tamanho_bytes bigint,
  add column if not exists termo_quitacao_pagina2_uploaded_at timestamptz,
  add column if not exists termo_quitacao_pagina2_uploaded_by uuid references profiles(id);

create or replace function fn_valida_pagamento_rescisao()
returns trigger
language plpgsql
as $$
declare
  v_termo text;
  v_termo_p2 text;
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
         r.colaborador_id,
         c.tipo_contratacao
    into v_termo, v_termo_p2, v_colab, v_tipo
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

-- Limpa o anexo atual da rescisão do Eduardo (foi lançado em slot errado
-- antes da separação entre distrato e termo de quitação). O arquivo
-- original fica órfão no bucket; RH reanexa como página 1 pela tela.
update rescisoes
   set termo_quitacao_path = null,
       termo_quitacao_nome = null,
       termo_quitacao_tamanho_bytes = null,
       termo_quitacao_uploaded_at = null,
       termo_quitacao_uploaded_by = null
 where id = 'c86e3353-204a-4559-9f25-8081f0db3e00';
