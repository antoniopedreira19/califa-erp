-- =====================================================================
-- A errata que usou "Importar planilha" (decisão 363)
--
-- Com o "Editar planilha" do job aberto, a pessoa passa a poder importar
-- uma planilha: escolhe as linhas do job que saem e as da planilha que
-- entram. Quem grava continua sendo a errata, linha a linha, como sempre.
-- Aqui só se guarda que ela usou a importação; nenhuma tela mostra isso
-- ainda (o selo para o financeiro passa antes por protótipo).
--
-- Aditiva:
--   1. `jobs_erratas.com_importacao`, falsa em tudo o que já existe (a
--      importação não existia).
--   2. `registrar_errata_do_job` grava a marca que vem em
--      `p.errata.com_importacao`; sem ela, falso. O corpo não muda em mais
--      nada: a troca é feita sobre a definição viva, e a migration para se
--      os trechos esperados não estiverem lá.
-- RLS, policies, grants e índices de `jobs_erratas` não mudam: a coluna só é
-- lida junto da errata.
-- =====================================================================

alter table public.jobs_erratas
  add column if not exists com_importacao boolean not null default false;

comment on column public.jobs_erratas.com_importacao is
  'A errata usou "Importar planilha" na edição do job (decisão 363).';

do $$
declare
  v_def   text := pg_get_functiondef('public.registrar_errata_do_job(uuid, jsonb)'::regprocedure);
  v_de1   text := 'created_by, preparada_por, estrutura, parametros' || chr(10) || '  ) values (';
  v_para1 text := 'created_by, preparada_por, estrutura, parametros, com_importacao' || chr(10) || '  ) values (';
  v_de2   text := 'case when jsonb_typeof(p->''parametros'') = ''object'' then p->''parametros'' end' || chr(10) || '  )' || chr(10) || '  returning id into v_errata_id;';
  v_para2 text := 'case when jsonb_typeof(p->''parametros'') = ''object'' then p->''parametros'' end,' || chr(10)
    || '    -- Decisão 363: a errata usou "Importar planilha".' || chr(10)
    || '    coalesce((e->>''com_importacao'')::boolean, false)' || chr(10) || '  )' || chr(10) || '  returning id into v_errata_id;';
begin
  if position('com_importacao' in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_de1, ''))) <> length(v_de1)
     or (length(v_def) - length(replace(v_def, v_de2, ''))) <> length(v_de2) then
    raise exception 'registrar_errata_do_job mudou: confira o insert da errata antes de aplicar.';
  end if;
  execute replace(replace(v_def, v_de1, v_para1), v_de2, v_para2);
end;
$$;

notify pgrst, 'reload schema';
