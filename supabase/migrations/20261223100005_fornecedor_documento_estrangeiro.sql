-- Fornecedor estrangeiro: afrouxa o CHECK do documento para aceitar formato livre
-- quando tipo_pessoa = 'estrangeira'. Fisica continua exigindo 11 digitos e
-- juridica 14 digitos; o documento segue opcional (NULL permitido em todos os
-- tipos). Para estrangeira aceita de 1 a 50 caracteres livres (Tax ID, VAT,
-- EIN, etc.).

ALTER TABLE public.fornecedores
  DROP CONSTRAINT fornecedores_documento_formato;

ALTER TABLE public.fornecedores
  ADD CONSTRAINT fornecedores_documento_formato CHECK (
    cpf_cnpj IS NULL
    OR (tipo_pessoa = 'fisica'::public.tipo_pessoa     AND cpf_cnpj ~ '^[0-9]{11}$')
    OR (tipo_pessoa = 'juridica'::public.tipo_pessoa   AND cpf_cnpj ~ '^[0-9]{14}$')
    OR (tipo_pessoa = 'estrangeira'::public.tipo_pessoa AND char_length(cpf_cnpj) BETWEEN 1 AND 50)
  );
