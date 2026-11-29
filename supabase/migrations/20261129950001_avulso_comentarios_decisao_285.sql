-- ============================================================================
-- Decisão 285 (29/11/2026): só os comentários.
--
-- O lançamento avulso novo (pop-up, regional ou TD, documentos com tipo e a
-- retenção no lançamento) nasceu como decisão 278 e a migration
-- 20261123990001 foi aplicada com esse número. Antes do envio ao main, a 278
-- a 284 já estavam em uso por outras frentes, e ela virou 285.
--
-- Aqui só se trocam os comentários das colunas e da tabela, que aparecem para
-- quem lê o banco. Os comentários dentro das funções ficam como foram
-- aplicados (recriar as funções só para isso não vale o risco).
--
-- Aditiva: nenhuma linha, coluna, função, GRANT ou policy muda.
-- ============================================================================

comment on column public.contas_avulsas_anexos.nota_fiscal_id is
  'Decisão 285: a nota do cadastro único que este anexo do tipo NF é. Gravada só por salvar_documentos_da_conta_avulsa.';

comment on column public.contas_avulsas_anexos.nf_valor_na_conta is
  'Decisão 285: a parte da NF nesta conta, quando a nota também cobre outro documento. Nula = a nota inteira.';

comment on column public.notas_fiscais_fornecedor.registrada_na_avulsa_id is
  'Decisão 285: o lançamento avulso que registrou a nota (o avulso nasce aprovado).';

comment on table public.contas_avulsas_retencoes is
  'Decisão 285: as retenções na fonte decididas no lançamento avulso (como pedidos_compra_retencoes na aprovação da PP). A baixa abre com elas. Só se grava por salvar_documentos_da_conta_avulsa.';
