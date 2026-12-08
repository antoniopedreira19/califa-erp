-- Fix round 1: revoga DELETE de solicitacao_beneficio_dependente para authenticated
-- O grant DELETE foi incluído na migration 20261208010001 por engano.
-- O plano (task-1-brief) especifica apenas SELECT, INSERT, UPDATE para authenticated.
-- A policy del_sbd_admin_rh permanece — operacionalmente necessária; só o grant é excessivo.

revoke delete on public.solicitacao_beneficio_dependente from authenticated;
