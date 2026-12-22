-- A baixa da NF 6125 (R$ 18.485,82, recebida em 22/09/2026) ligada às 4 linhas
-- da planilha que registram o mesmo recebimento.
--
-- A baixa foi dada pela tela em 22/12/2026, a pedido do Tiago, com a data real.
-- Como é anterior ao início da BB California no sistema (03/11/2026), não muda
-- o saldo nem a conciliação (decisão 270). A ligação evita que o recebimento
-- conte duas vezes no Extrato antes do início e não tem botão na tela: usa a
-- função do sistema (`ligar_baixa_ao_historico`), em nome de quem autorizou.
--
-- O cliente pagou a nota duas vezes: a repetição de 23/09 foi devolvida em
-- 17/11, e essas linhas ficam só no histórico, sem relação com o título.
--
-- Só acrescenta. Rodar de novo não faz nada.

do $$
declare
  v_ator   constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem autorizou
  v_titulo constant uuid := 'c4140b66-d2dd-4abd-879e-4d8ec42d81ed'; -- o título da NF 6125
  v_linhas constant uuid[] := array[
    'f191dbd7-bf37-4b8d-9a4a-bd3bed4e06d7', 'f6939754-4514-4d99-9cfa-203bef933603',
    'a5efae17-87a9-4c4c-a81e-268ee470ef60', '8334b5ac-c726-42de-954b-d6f575b6090f']::uuid[];
  v_l      lancamentos_financeiros%rowtype;
begin
  select * into v_l from public.lancamentos_financeiros
   where titulo_receber_id = v_titulo and estorno_de_lancamento_id is null
     and data_movimento = date '2026-09-22' and valor = 18485.82;
  if not found then
    raise notice 'A baixa da NF 6125 não está neste banco: nada a fazer.';
    return;
  end if;
  if exists (select 1 from public.historico_movimento_baixas where lancamento_id = v_l.id) then
    raise notice 'A baixa já está ligada à planilha: nada a fazer.';
    return;
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', v_ator, 'role', 'authenticated')::text, true);
  perform public.ligar_baixa_ao_historico(array[v_l.id], v_linhas);
  perform set_config('request.jwt.claims', '', true);

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_l.tenant_id, 'lancamento_financeiro', v_l.id::text, 'lancamento_financeiro.ligado_ao_historico', v_ator,
          jsonb_build_object('lancamento_ids', jsonb_build_array(v_l.id), 'movimento_ids', to_jsonb(v_linhas), 'via', 'migration'));
end $$;
