-- Motivo: adiciona o valor 'bonus' ao enum nf_anexo_escopo para que a view
-- vw_people_aprovar_financeiro possa classificar linhas de bonus com o escopo
-- correto ao exibir para o financeiro.
-- Isolada conforme regra do FLUXO-BANCO: ALTER TYPE ADD VALUE nao pode ser
-- usada na mesma transacao em que o novo valor e referenciado.
--
-- Esta migration e NAO-DESTRUTIVA: apenas adiciona valor novo ao enum.

alter type public.nf_anexo_escopo add value if not exists 'bonus';
