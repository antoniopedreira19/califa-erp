-- Refinamento do code review da Task 1 (SHA aed999be).
--
-- Finding 1: fn_bonus_linhas_imutabilidade_pos_envio — faltava comentario
--   explicando que o trigger NAO congela o campo status, apenas os tres campos
--   criticos de negocio (multiplicador, valor_bruto, colaborador_id). O status
--   transita via fn_folha_bonus_propaga_pagamento e fn_folha_bonus_propaga_devolucao.
--
-- Finding 2: fn_folha_bonus_propaga_devolucao — WHERE bloqueava apenas linhas
--   em status='enviada'. Se uma linha atingir status='aprovada' (fluxo previsto
--   na Task 8) e o Financeiro devolver a folha, o trigger silenciosamente ignorava
--   a linha. Corrigido para IN ('enviada', 'aprovada').
--
-- Esta migration NAO recria os triggers — apenas substitui as duas funcoes.

-- ===========================================================================
-- 1. Imutabilidade pos-envio em bonus_linhas — adiciona comentario de escopo
-- ===========================================================================

create or replace function public.fn_bonus_linhas_imutabilidade_pos_envio()
returns trigger language plpgsql as $$
-- Escopo deste trigger:
--   Congela APENAS tres campos de negocio — multiplicador, valor_bruto,
--   colaborador_id — quando o status da linha NAO e 'rascunho'.
--
--   O campo status em si NAO e congelado aqui: as transicoes de status sao
--   responsabilidade de outros triggers disparados por mudancas em
--   folhas_pagamento:
--     - trg_folha_bonus_propaga_pagamento  (paga)
--     - trg_folha_bonus_propaga_devolucao  (pendente_correcao → rascunho)
--
--   Atualizar diretamente bonus_linhas.status (ex.: para 'aprovada') e
--   permitido desde que nenhum dos tres campos acima mude junto.
begin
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

-- ===========================================================================
-- 2. Propagacao de devolucao — reverte enviada OU aprovada para rascunho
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
       -- Reverte enviada OU aprovada para rascunho.
       -- Future-proof para o fluxo de propagacao de aprovacao previsto na Task 8:
       -- quando uma linha atingir status='aprovada' via trigger e o Financeiro
       -- devolver a folha, esta clausula garante que a linha tambem volta para
       -- rascunho (antes so revertia 'enviada', deixando 'aprovada' presa).
       and status in ('enviada', 'aprovada');
  end if;
  return new;
end;
$$;
