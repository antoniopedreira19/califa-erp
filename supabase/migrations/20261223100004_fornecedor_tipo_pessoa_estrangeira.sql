-- Fornecedor estrangeiro: adiciona o valor "estrangeira" ao enum tipo_pessoa.
--
-- Contexto: até hoje o cadastro só aceitava fisica (CPF) ou juridica (CNPJ) e o
-- documento era obrigatorio pelo CHECK fornecedores_documento_formato. Fornecedor
-- de fora do Brasil (Tax ID / VAT / EIN) nao cabia. A decisao e aceitar um terceiro
-- tipo de pessoa com documento OPCIONAL em formato livre.
--
-- Esta migration so adiciona o enum; a CHECK que referencia o novo valor entra
-- na migration seguinte (ALTER TYPE ADD VALUE nao pode ser usado no mesmo
-- commit que o referencia, por isso duas migrations).

ALTER TYPE public.tipo_pessoa ADD VALUE IF NOT EXISTS 'estrangeira';
