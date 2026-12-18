-- Motivo: liga folhas_pagamento ao modulo de bonus, da mesma forma que
-- decimo_terceiro_linha_id liga ao 13o e rescisao_id liga a rescisoes.
-- Quando o RH envia uma linha de bonus, uma entrada em folhas_pagamento e
-- criada com tipo='bonus' e bonus_linha_id apontando para a origem em
-- bonus_linhas. O financeiro ve a linha em /financeiro/contas-a-pagar e
-- aprova/paga normalmente.
--
-- O indice parcial (where bonus_linha_id is not null) garante eficiencia nas
-- queries de lookup inverso (qual folha_pagamento pertence a qual bonus_linha).
--
-- Esta migration e NAO-DESTRUTIVA: apenas adiciona coluna e indice.

alter table public.folhas_pagamento
  add column if not exists bonus_linha_id uuid references public.bonus_linhas(id) on delete set null;

create index if not exists idx_folhas_pagamento_bonus_linha
  on public.folhas_pagamento (bonus_linha_id)
  where bonus_linha_id is not null;
