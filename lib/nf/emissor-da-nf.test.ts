import { test } from "node:test";
import assert from "node:assert/strict";
import {
  conferirEmissorNoEnvio,
  emissorLido,
  precisaConferirCnpj,
  situacaoDoEmissor,
  validarArquivoDaNf,
} from "./emissor-da-nf";

const A = "11222333000181";
const B = "11444777000161";
const semGrupo = new Set<string>();
const ler = (x: Partial<Parameters<typeof emissorLido>[0]>) =>
  emissorLido({ porTexto: null, porIA: null, tomador: null, proprios: semGrupo, cnpjDoCadastro: A, ...x });

test("emissorLido: qualquer das duas leituras basta, e as duas iguais valem", () => {
  assert.equal(ler({ porIA: "11.222.333/0001-81" }), A);
  assert.equal(ler({ porTexto: A }), A);
  assert.equal(ler({ porTexto: B, porIA: B }), B);
});

test("emissorLido: dígito verificador errado não vale", () => {
  assert.equal(ler({ porIA: "11222333000182" }), null);
});

test("emissorLido: o tomador e as empresas do grupo não são o emissor", () => {
  assert.equal(ler({ porIA: B, tomador: B }), null);
  assert.equal(ler({ porTexto: B, proprios: new Set([B]) }), null);
});

test("emissorLido: leituras discordando, vale a que bate com o cadastro; senão, não lido", () => {
  assert.equal(ler({ porTexto: A, porIA: B }), A);
  assert.equal(ler({ porTexto: B, porIA: A }), A);
  assert.equal(ler({ porTexto: B, porIA: A, cnpjDoCadastro: null }), null);
});

const enviar = (x: Partial<Parameters<typeof conferirEmissorNoEnvio>[0]>) =>
  conferirEmissorNoEnvio({ tipo: "nota_fiscal", emissor: A, cnpjDoCadastro: A, emissoresDoLancamento: [], ...x });

test("envio: do CNPJ do cadastro passa; de outro é recusada, com os dois CNPJs", () => {
  assert.equal(enviar({}).ok, true);
  assert.equal(enviar({ cnpjDoCadastro: "11.222.333/0001-81" }).ok, true);
  const r = enviar({ emissor: B });
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.message, /11\.444\.777\/0001-61.*11\.222\.333\/0001-81/);
});

test("envio: emissor não lido passa, e documento que não é NF também", () => {
  assert.equal(enviar({ emissor: null }).ok, true);
  assert.equal(enviar({ emissor: B, tipo: "recibo" }).ok, true);
  assert.equal(enviar({ emissor: B, tipo: null }).ok, false);
});

test("envio: sem CNPJ no cadastro, as notas do lançamento se comparam entre si", () => {
  assert.equal(enviar({ cnpjDoCadastro: null }).ok, true);
  assert.equal(enviar({ cnpjDoCadastro: null, emissoresDoLancamento: [A, null] }).ok, true);
  assert.equal(enviar({ cnpjDoCadastro: "", emissoresDoLancamento: [B] }).ok, false);
});

test("situacaoDoEmissor: ok, outro e não lido", () => {
  assert.equal(situacaoDoEmissor(A, "11.222.333/0001-81"), "ok");
  assert.equal(situacaoDoEmissor(B, A), "outro");
  assert.equal(situacaoDoEmissor(null, A), "nao_lido");
  assert.equal(situacaoDoEmissor(A, null), "nao_lido");
});

test("precisaConferirCnpj: só com a leitura tentada, sem emissor, e em NF", () => {
  const em = "2026-12-16T12:00:00Z";
  assert.equal(precisaConferirCnpj({ documento_tipo: "nota_fiscal", emissor_cnpj: null, emissor_lido_em: em }), true);
  assert.equal(precisaConferirCnpj({ documento_tipo: "nota_fiscal", emissor_cnpj: A, emissor_lido_em: em }), false);
  assert.equal(precisaConferirCnpj({ documento_tipo: "recibo", emissor_cnpj: null, emissor_lido_em: em }), false);
  assert.equal(precisaConferirCnpj({ documento_tipo: null, emissor_cnpj: null, emissor_lido_em: null }), false);
});

test("validarArquivoDaNf: PDF, com conteúdo, até 4 MB", () => {
  assert.equal(validarArquivoDaNf({ name: "nf.PDF", size: 10 }), null);
  assert.match(validarArquivoDaNf({ name: "nf.jpg", size: 10 }) ?? "", /PDF/);
  assert.match(validarArquivoDaNf({ name: "nf.pdf", size: 0 }) ?? "", /vazio/);
  assert.match(validarArquivoDaNf({ name: "nf.pdf", size: 5 * 1024 * 1024 }) ?? "", /4 MB/);
});
