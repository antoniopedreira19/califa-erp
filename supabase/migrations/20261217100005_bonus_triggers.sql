-- Motivo: implementa tres triggers de negocio do modulo de Bonus de Pessoal:
--
--   1. trg_bonus_linhas_imutabilidade_pos_envio (BEFORE UPDATE em bonus_linhas)
--      Impede alteracao de campos criticos (multiplicador, valor_bruto,
--      colaborador_id) quando a linha ja foi enviada (status != 'rascunho').
--      Excecoes levantam exception com o status atual para facilitar debug.
--
--   2. trg_folha_bonus_propaga_pagamento (AFTER UPDATE OF status em folhas_pagamento)
--      Quando uma folha_pagamento de tipo='bonus' transita para status='paga',
--      marca a bonus_linha referenciada como 'paga'.
--
--   3. trg_folha_bonus_propaga_devolucao (AFTER UPDATE OF status em folhas_pagamento)
--      Quando uma folha_pagamento de tipo='bonus' transita para
--      status='pendente_correcao', volta a bonus_linha referenciada para
--      'rascunho' (permite edicao e reenvio pelo RH).
--
-- Esta migration e NAO-DESTRUTIVA: apenas cria/substitui funcoes e triggers.

-- ===========================================================================
-- 1. Imutabilidade pos-envio em bonus_linhas
-- ===========================================================================

create or replace function public.fn_bonus_linhas_imutabilidade_pos_envio()
returns trigger language plpgsql as $$
begin
  -- Se o status atual nao e rascunho, campos criticos sao imutaveis
  if old.status <> 'rascunho' then
    if (new.multiplicador is distinct from old.multiplicador)
       or (new.valor_bruto is distinct from old.valor_bruto)
       or (new.colaborador_id is distinct from old.colaborador_id) then
      raise exception 'Linha de bonus em status % nao pode ser editada', old.status;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bonus_linhas_imutabilidade_pos_envio on public.bonus_linhas;
create trigger trg_bonus_linhas_imutabilidade_pos_envio
  before update on public.bonus_linhas
  for each row execute function public.fn_bonus_linhas_imutabilidade_pos_envio();

-- ===========================================================================
-- 2. Propagacao de pagamento: folhas_pagamento → bonus_linhas
-- ===========================================================================

create or replace function public.fn_folha_bonus_propaga_pagamento()
returns trigger language plpgsql as $$
begin
  if new.tipo = 'bonus'
     and new.status = 'paga'
     and (old.status is distinct from 'paga')
     and new.bonus_linha_id is not null then
    update public.bonus_linhas
       set status = 'paga'
     where id = new.bonus_linha_id
       and status = 'aprovada';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_folha_bonus_propaga_pagamento on public.folhas_pagamento;
create trigger trg_folha_bonus_propaga_pagamento
  after update of status on public.folhas_pagamento
  for each row execute function public.fn_folha_bonus_propaga_pagamento();

-- ===========================================================================
-- 3. Propagacao de devolucao: folhas_pagamento → bonus_linhas
-- ===========================================================================

create or replace function public.fn_folha_bonus_propaga_devolucao()
returns trigger language plpgsql as $$
begin
  if new.tipo = 'bonus'
     and new.status = 'pendente_correcao'
     and (old.status is distinct from 'pendente_correcao')
     and new.bonus_linha_id is not null then
    update public.bonus_linhas
       set status = 'rascunho'
     where id = new.bonus_linha_id
       and status = 'enviada';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_folha_bonus_propaga_devolucao on public.folhas_pagamento;
create trigger trg_folha_bonus_propaga_devolucao
  after update of status on public.folhas_pagamento
  for each row execute function public.fn_folha_bonus_propaga_devolucao();
