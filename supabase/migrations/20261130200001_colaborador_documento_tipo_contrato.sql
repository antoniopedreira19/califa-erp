-- ============================================================================
-- Decisão 30/11/2026: "Contrato" entre os tipos de documento do colaborador.
--
-- Hoje a aba Documentos do colaborador (/rh/colaboradores/[id]) lista só os
-- documentos pessoais (RG/CNH, CNPJ, Foto etc), anexados pelo próprio
-- colaborador no wizard de boas-vindas. Falta um lugar pro RH guardar o
-- CONTRATO assinado do colaborador — PJ (contrato de prestação), CLT (CLT +
-- aditivos), estágio (termo), socio (contrato social/cota).
--
-- Reusa a infraestrutura de `colaboradores_documentos`:
--   - mesma tabela
--   - mesmo bucket `colaboradores-documentos`
--   - mesmas policies (admin/rh já podem inserir e remover)
-- Só falta o valor `contrato` no enum.
--
-- Aditivo: nenhuma linha muda. Não é obrigatório pra fechar o perfil (o
-- colaborador não anexa o próprio contrato), então não entra em
-- lib/perfil/documentos-obrigatorios.ts.
-- ============================================================================

alter type public.colaborador_documento_tipo
  add value if not exists 'contrato' after 'titulo_eleitor';
