-- =====================================================================
-- O financeiro lê a tabela de rateio regional (TD) — 30/11/2026
-- =====================================================================
--
-- Sintoma: no formulário do lançamento avulso (decisão 285), "Todas (TD)"
-- aparece desabilitada ("sem tabela") para quem entra como financeiro.
--
-- Causa: a policy "rateios select" de `empresas_rateios_regionais` só
-- deixava ler administrador e rh (migration 20260923100001; reescrita sem
-- mudar o alcance pela 20261116990001). O formulário lê a tabela com o
-- cliente do usuário: para o financeiro a leitura volta vazia, sem erro,
-- e o TD some. O mesmo vale para:
--   - a TD das recorrências (decisão 272, actions-recorrentes.ts);
--   - a conferência no servidor ao salvar (lib/financeiro/rateio-da-regional.ts,
--     "Esta empresa não tem a tabela de rateio (TD) completa");
--   - a regional na linha da Conciliação (decisão 280, conciliacao/banco-dados.ts).
-- Os testes foram feitos como administrador (o Sandbox não tem usuário
-- financeiro), por isso passou.
--
-- Mudança aditiva: o SELECT ganha o OR do papel financeiro, no mesmo
-- formato da 20261130999003 (RH visível ao financeiro). INSERT, UPDATE e
-- DELETE continuam de administrador e rh. A tabela só tem percentuais por
-- regional (nada de salário ou dado pessoal).

alter policy "rateios select" on public.empresas_rateios_regionais
  using (
    tenant_id in (select public.current_tenant_ids_com_papel('administrador'::public.app_role))
    or tenant_id in (select public.current_tenant_ids_com_papel('rh'::public.app_role))
    or tenant_id in (select public.current_tenant_ids_com_papel('financeiro'::public.app_role))
  );
