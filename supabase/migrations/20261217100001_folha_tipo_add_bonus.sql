-- Motivo: adiciona o valor 'bonus' ao enum folha_tipo para permitir que
-- linhas de bonus_linhas gerem entradas em folhas_pagamento com tipo='bonus'.
-- Isolada conforme regra do FLUXO-BANCO: ALTER TYPE ADD VALUE nao pode ser
-- usada na mesma transacao em que o novo valor e referenciado.
--
-- Esta migration e NAO-DESTRUTIVA: apenas adiciona valor novo ao enum.

alter type public.folha_tipo add value if not exists 'bonus';
