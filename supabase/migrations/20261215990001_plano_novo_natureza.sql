-- Plano de contas novo: a natureza de cada subtipo (decisões 304 e 317).
--
-- Por quê: o Previsto x Realizado separa Receitas e Despesas, e o plano novo
-- não diz de que lado cada subtipo fica. O tipo não responde: o 09 (Resultado
-- financeiro) mistura rendimento, que entra, com juros e tarifa, que saem.
--
--   entrada  Receitas
--   saida    Despesas (o que entra nela é devolução ou BV: reduz a despesa)
--   ambos    dos dois lados, pelo sentido do dinheiro (empréstimos e sócios,
--            como "ambos" no plano atual)
--   nulo     não passa pelo caixa: 03 Benefícios fiscais (cálculo) e 08
--            Depreciação e amortização. Fica fora do Previsto x Realizado
--
-- Só acrescenta: coluna nova, preenchida onde está vazia. Nenhum valor
-- existente muda e nenhuma tela de hoje lê a coluna. Vale para os dois
-- tenants. Idempotente.

alter table public.plano_novo_subtipos add column if not exists natureza text;
alter table public.plano_novo_subtipos drop constraint if exists plano_novo_subtipos_natureza_check;
alter table public.plano_novo_subtipos add constraint plano_novo_subtipos_natureza_check
  check (natureza in ('entrada', 'saida', 'ambos'));
comment on column public.plano_novo_subtipos.natureza is
  'De que lado do caixa o subtipo fica: entrada, saida ou ambos. Nulo: não passa pelo caixa.';

update public.plano_novo_subtipos s
   set natureza = case
         when t.codigo = '01' then 'entrada'
         when t.codigo = '09' and s.codigo in ('001', '002') then 'entrada'
         when t.codigo in ('11', '13') then 'ambos'
         else 'saida'
       end
  from public.plano_novo_tipos t
 where t.id = s.tipo_id
   and s.natureza is null
   and t.codigo not in ('03', '08');
