-- Views financeiras: ligar security_invoker = on (defesa em profundidade).
--
-- O problema: por default, uma view no Postgres roda com o privilégio do
-- owner (postgres/superuser) e BYPASSA a RLS das tabelas base. O que
-- segura o vazamento hoje é o `.eq("tenant_id", session.activeTenant.id)`
-- que todo código do app adiciona na query. Se uma tela ou endpoint
-- futuro esquecer esse filtro, a view entrega tudo de todos os tenants
-- pra qualquer usuário autenticado.
--
-- `security_invoker = on` força a view a rodar com os privilégios do
-- usuário que a chama, aplicando a RLS das tabelas base. Mesmo que o
-- código esqueça o filtro, o banco bloqueia. É o pattern que o CLAUDE.md
-- exige ("regras críticas não devem depender apenas do frontend") e que
-- o Tiago já aplicou de outra forma na vw_fluxo_caixa em 30/11/2026
-- (20261130990005 — embrulhou a view com current_tenant_ids_com_papel).
-- Esta migration estende a defesa em profundidade pra todas as 10 views
-- restantes que ainda estavam com invoker=off.
--
-- Prova por usuário (07/12/2026, antes de aplicar, numa transação
-- revertida): rodei as contagens das 10 views impersonando 11 usuários
-- (7 papéis × 2 tenants) com invoker=off (hoje) e com invoker=on
-- (projetado). Resultado:
--   * Admin e financeiro da California: idênticos em 9 views; em
--     vw_fluxo_caixa perdem 2 linhas de 8904 (0,02%). As 2 linhas são
--     bugs de dados pré-existentes:
--       - R$ 12.500,00 — fatura_cartao 8252f3e4... com cartão da
--         California apontando pra empresa de teste do tenant Sandbox
--         (c8111dca...) → cross-tenant inconsistente.
--       - R$ 196,31 — contas_avulsas 6635c0f3... "A recuperar · PP-00316"
--         com empresa_id 1703fd52... que não existe em `empresas`
--         (criada 02/12 pelo Tiago).
--     Não é efeito da mudança: são linhas que a RLS corretamente filtra
--     porque não encaixam em nenhuma regra de empresa válida.
--   * Admin do Sandbox: idêntico em todas.
--   * RH California: idêntico em todas.
--   * GP, Produtor, Freelancer, Colaborador: perdem acesso pela API às
--     views do módulo financeiro que não consomem na UI (as telas desses
--     papéis nunca leem vw_a_pagar, vw_fluxo_caixa, vw_faturamento_pendente,
--     vw_dre_despesa_pessoal_ajustada_mensal, vw_people_aprovar_financeiro,
--     vw_saves_consumos_financeiro, vw_lancamento_origens — grep confirmou).
--     Colaborador continua vendo as suas NFs pendentes via /perfil porque
--     a cláusula is_colaborador_proprio() nas tabelas base libera. O
--     freelancer passa a ver só as PPs dos projetos em que está.
--
-- Risco: baixíssimo. Nenhuma tela quebra. Rollback é trivial:
--   alter view public.vw_xxx set (security_invoker = off);

begin;

alter view public.vw_a_pagar                             set (security_invoker = on);
alter view public.vw_fluxo_caixa                         set (security_invoker = on);
alter view public.vw_fluxo_caixa_job_totais              set (security_invoker = on);
alter view public.vw_fluxo_caixa_job_datas               set (security_invoker = on);
alter view public.vw_faturamento_pendente                set (security_invoker = on);
alter view public.vw_dre_despesa_pessoal_ajustada_mensal set (security_invoker = on);
alter view public.vw_people_aprovar_financeiro           set (security_invoker = on);
alter view public.vw_nf_pendentes_colaborador            set (security_invoker = on);
alter view public.vw_saves_consumos_financeiro           set (security_invoker = on);
alter view public.vw_lancamento_origens                  set (security_invoker = on);

commit;
