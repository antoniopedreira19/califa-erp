-- Migration: 20261208020002_drop_upd_dps_admin_rh
-- Design doc §Non-goals: "Edição do DPS depois de aprovado. Se precisar corrigir, RH recusa e colaborador refaz."
-- A policy `upd_dps_admin_rh` criada em 20261208020001 abria superfície de escrita não autorizada
-- no conteúdo de DPS do colaborador por RH/admin, contradizendo o princípio "próprio punho" e expondo risco LGPD.

drop policy if exists "upd_dps_admin_rh" on public.solicitacao_beneficio_dps_pessoa;
