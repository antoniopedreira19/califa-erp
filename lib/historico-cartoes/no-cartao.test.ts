import assert from "node:assert/strict";
import { test } from "node:test";
import type { FaturaDoHistorico } from "./lancamento";
import { finaisDoHistorico, historicoPorCartao } from "./no-cartao";

const fatura = (cartao_final: string | null, vencimento: string, total: number, emUso = false, titular = "TITULAR 001 EXEMPLO"): FaturaDoHistorico => ({
  cartao_final,
  titular,
  banco: "Banco do Brasil",
  bandeira: "Visa",
  cartao_em_uso: emUso,
  fatura_vencimento: `${vencimento}-01`,
  itens: 2,
  total,
});
const cartao = (id: string, ultimos_4_digitos: string, finais_anteriores: string[] = []) => ({ id, ultimos_4_digitos, finais_anteriores });

test("o cartão fica com as faturas do próprio final e dos que substituiu", () => {
  const { porCartao, semCadastro } = historicoPorCartao(
    [cartao("a", "1003", ["3001"])],
    [fatura("3001", "2023-01", 10), fatura("1003", "2026-12", 30, true), fatura("2002", "2024-05", 5)],
  );
  assert.deepEqual(porCartao.a.map((f) => [f.vencimento, f.competencia, f.finais, f.total]), [
    ["2026-12", "2026-11", ["1003"], 30],
    // A fatura que vence em janeiro fecha em dezembro do ano anterior.
    ["2023-01", "2022-12", ["3001"], 10],
  ]);
  assert.deepEqual(semCadastro.map((c) => [c.final, c.emUso, c.de, c.ate, c.faturas, c.total]), [["2002", false, "2024-05", "2024-05", 1, 5]]);
});

test("dois finais no mesmo mês somam numa fatura só, e nenhum valor se perde", () => {
  const faturas = [fatura("3001", "2024-03", 0.1), fatura("1003", "2024-03", 0.2), fatura(null, "2024-03", 7)];
  const { porCartao, semCadastro } = historicoPorCartao([cartao("a", "1003", ["3001"])], faturas);
  assert.equal(porCartao.a.length, 1);
  assert.equal(porCartao.a[0].total, 0.3);
  assert.equal(porCartao.a[0].itens, 4);
  assert.equal(porCartao.a[0].chaves.length, 2);
  assert.equal(semCadastro[0].total, 7);
});

test("o final do próprio cartão vence o que outro diz ter substituído", () => {
  const { porCartao } = historicoPorCartao([cartao("a", "1003", ["1004"]), cartao("b", "1004")], [fatura("1004", "2024-03", 1)]);
  assert.deepEqual(Object.keys(porCartao), ["b"]);
});

test("cartão sem fatura na planilha não aparece, e o inativo é encerrado", () => {
  const { porCartao, semCadastro } = historicoPorCartao(
    [cartao("a", "1003")],
    [fatura("1001", "2026-12", 1, true), fatura("1002", "2026-12", 1, true)],
    ["1002"],
  );
  assert.equal(porCartao.a, undefined);
  assert.deepEqual(Object.fromEntries(semCadastro.map((c) => [c.final, c.emUso])), { "1001": true, "1002": false });
});

test("os finais do cadastro vêm do mais recente ao mais antigo, com o período", () => {
  assert.deepEqual(finaisDoHistorico([fatura("3001", "2023-10", 1), fatura("3001", "2023-01", 1), fatura("1003", "2026-12", 1), fatura(null, "2026-12", 1)]), [
    { final: "1003", rotulo: "TITULAR 001 EXEMPLO · Visa · dez/26 a dez/26" },
    { final: "3001", rotulo: "TITULAR 001 EXEMPLO · Visa · jan/23 a out/23" },
  ]);
});
