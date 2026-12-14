/**
 * Decisão 312: o cadastro de fornecedor só pelo CNPJ, da recorrência.
 * Rodar: node --import tsx --test lib/validations/fornecedor-pelo-cnpj.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fornecedorPeloCnpjSchema, fornecedorSchema } from "./fornecedores";
import { respostaDoCnpjWs } from "@/lib/consulta-cnpj";

const CNPJ = "11222333000181";

/** O que o pop-up manda: pessoa jurídica, o que a Receita trouxe, sem
 *  contato nem pagamento. */
const PELO_CNPJ = {
  tipo_pessoa: "juridica",
  nome: "FORNECEDOR 001 EXEMPLO",
  razao_social: "FORNECEDOR 001 EXEMPLO LTDA",
  cpf_cnpj: CNPJ,
  email: "",
  telefone: "",
  cep: "00000000",
  logradouro: "RUA EXEMPLO",
  numero: "1",
  complemento: "",
  bairro: "CENTRO",
  cidade: "SAO PAULO",
  uf: "SP",
  regime_tributario: "normal",
  regime_consulta: "normal",
  regime_desde: "",
  regime_consultado_em: "2026-12-14",
  cnae: "6110801",
  declaracao_simples_recebida: "false",
};

test("passa sem e-mail, sem telefone e sem conta, que vão vazios ao banco", () => {
  const r = fornecedorPeloCnpjSchema.safeParse(PELO_CNPJ);
  assert.ok(r.success, JSON.stringify(!r.success && r.error.flatten().fieldErrors));
  assert.equal(r.data.email, null);
  assert.equal(r.data.telefone, null);
  // Ausente no FormData (`null`) ou no objeto (`undefined`): nada de conta.
  assert.ok(r.data.banco_codigo == null);
  assert.ok(r.data.pix_chave == null);
  assert.equal(r.data.regime_tributario, "normal");
  assert.equal(r.data.regime_consulta, "normal");
});

test("o contato que vier preenchido é conferido e gravado", () => {
  const ok = fornecedorPeloCnpjSchema.safeParse({
    ...PELO_CNPJ,
    email: " financeiro_001@exemplo.com ",
    telefone: "(11) 0000-0000",
  });
  assert.ok(ok.success);
  assert.equal(ok.data.email, "financeiro_001@exemplo.com");
  assert.equal(ok.data.telefone, "1100000000");

  const ruim = fornecedorPeloCnpjSchema.safeParse({ ...PELO_CNPJ, email: "sem-arroba", telefone: "123" });
  assert.ok(!ruim.success);
  const erros = ruim.error.flatten().fieldErrors;
  assert.deepEqual(erros.email, ["E-mail inválido."]);
  assert.deepEqual(erros.telefone, ["Telefone deve ter 10 ou 11 dígitos."]);
});

test("regime, CNAE e CNPJ válido continuam obrigatórios", () => {
  const r = fornecedorPeloCnpjSchema.safeParse({
    ...PELO_CNPJ,
    regime_tributario: "",
    cnae: "",
    cpf_cnpj: "11222333000182",
  });
  assert.ok(!r.success);
  const erros = r.error.flatten().fieldErrors;
  assert.ok(erros.regime_tributario);
  assert.ok(erros.cnae);
  assert.deepEqual(erros.cpf_cnpj, ["CNPJ inválido."]);
});

test("pessoa física não entra pelo cadastro do CNPJ", () => {
  const r = fornecedorPeloCnpjSchema.safeParse({ ...PELO_CNPJ, tipo_pessoa: "fisica", cpf_cnpj: "11144477735" });
  assert.ok(!r.success);
  assert.deepEqual(r.error.flatten().fieldErrors.tipo_pessoa, ["O cadastro pelo CNPJ é só de pessoa jurídica."]);
});

test("o cadastro completo segue exigindo e-mail, telefone e pagamento", () => {
  const r = fornecedorSchema.safeParse(PELO_CNPJ);
  assert.ok(!r.success);
  const erros = r.error.flatten().fieldErrors as Record<string, string[] | undefined>;
  assert.ok(erros.email?.includes("E-mail obrigatório."));
  assert.ok(erros.telefone?.includes("Telefone obrigatório."));
  assert.ok(erros.pagamento);
});

test("CNPJ.ws: e-mail e telefone chegam nos campos da BrasilAPI, com o DDD junto", () => {
  const dados = respostaDoCnpjWs({
    razao_social: "FORNECEDOR 001 EXEMPLO LTDA",
    simples: null,
    estabelecimento: {
      nome_fantasia: "FORNECEDOR 001 EXEMPLO",
      situacao_cadastral: "Ativa",
      email: "financeiro_001@exemplo.com",
      ddd1: "11",
      telefone1: "00000000",
    },
  });
  assert.equal(dados?.email, "financeiro_001@exemplo.com");
  assert.equal(dados?.ddd_telefone_1, "1100000000");

  const semContato = respostaDoCnpjWs({ razao_social: "X", simples: null, estabelecimento: {} });
  assert.equal(semContato?.email, "");
  assert.equal(semContato?.ddd_telefone_1, "");
});
