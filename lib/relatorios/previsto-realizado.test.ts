import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  celula, celulaDe, diferenca, foraDaConta, montarPlano, montarRateio, montarTabela, parteNoFiltro, percentual, resultado, SEM_CATEGORIA,
  type LinhaDoAno,
} from "./previsto-realizado";

const tipos = [
  { id: "t04", codigo: "04", nome: "Custo operacional" },
  { id: "t01", codigo: "01", nome: "Faturamento" },
  { id: "t13", codigo: "13", nome: "Empréstimos e mútuos" },
  { id: "t08", codigo: "08", nome: "Depreciação e amortização" },
];
const s = (id: string, tipo_id: string, codigo: string, nome: string, natureza: "entrada" | "saida" | "ambos" | null, subgrupo: string | null = null) =>
  ({ id, tipo_id, codigo, nome, natureza, subgrupo });
const subtipos = [
  s("outras", "t01", "007", "Outras receitas", "entrada"),
  s("prop", "t01", "008", "Faturamento de projetos proprietários", "entrada"),
  s("fee", "t01", "004", "Receita de job · Fee", "entrada", "Faturamento de jobs"),
  s("prod", "t04", "001", "Custo de produção do job", "saida", "Custo de jobs"),
  s("emp", "t13", "001", "Empréstimo bancário", "ambos"),
  s("mutuo", "t13", "998", "Mútuo interno", "ambos"),
  s("dep", "t08", "001", "Depreciação", null),
];
const plano = montarPlano(tipos, subtipos);
const M = "2026-12-01";
const l = (o: Partial<LinhaDoAno>): LinhaDoAno => ({
  mes: M, subtipo_id: "prod", tipo_id: "t04", lado: "saida", empresa_id: "cal", regional_id: null, realizado: 0, realizar: 0, atraso: 0, ...o,
});
const tudo = { empresas: [], regionais: [] };
const rateio = { cal: { SP: 0.3, NE: 0.7 } };

describe("montarPlano", () => {
  it("separa os lados, põe os projetos proprietários depois do subgrupo e tira o mútuo e o que não é caixa", () => {
    assert.deepEqual(plano.map((g) => [g.natureza, g.nome]), [
      ["receita", "Faturamento"], ["receita", "Empréstimos e mútuos"], ["despesa", "Custo operacional"], ["despesa", "Empréstimos e mútuos"],
    ]);
    assert.deepEqual(plano[0].categorias.map((c) => c.nome), ["Fee", "Faturamento de projetos proprietários", "Outras receitas", "A classificar"]);
    assert.ok(!plano.some((g) => g.categorias.some((c) => c.nome === "Mútuo interno")));
  });
});

describe("o filtro", () => {
  it("a regional certa entra inteira, a empresa inteira entra pelo rateio, o grupo todo só sem filtro", () => {
    assert.equal(parteNoFiltro("cal", "SP", { empresas: [], regionais: ["SP"] }, rateio), 1);
    assert.equal(parteNoFiltro("cal", "NE", { empresas: [], regionais: ["SP"] }, rateio), 0);
    assert.equal(parteNoFiltro("cal", null, { empresas: [], regionais: ["SP"] }, rateio), 0.3);
    assert.equal(parteNoFiltro("cch", "X", { empresas: ["cal"], regionais: [] }, rateio), 0);
    assert.equal(parteNoFiltro(null, null, tudo, rateio), 1);
    assert.equal(parteNoFiltro(null, null, { empresas: ["cal"], regionais: [] }, rateio), 0);
  });
  it("o rateio usa o último ano cadastrado e dá tudo à regional única", () => {
    const r = montarRateio(
      [{ empresa_id: "cal", regional_id: "SP", ano_vigencia: 2025, percentual: 40 }, { empresa_id: "cal", regional_id: "SP", ano_vigencia: 2026, percentual: 30 }],
      [{ id: "SP", empresa_id: "cal" }, { id: "NE", empresa_id: "cal" }, { id: "H", empresa_id: "hit" }],
      2027,
    );
    assert.deepEqual(r, { cal: { SP: 0.3 }, hit: { H: 1 } });
  });
});

describe("a grade", () => {
  it("soma, aplica o rateio e só arredonda no fim", () => {
    const linhas = [l({ realizado: 100.01, realizar: 50 }), l({ realizado: 0.01, regional_id: "NE" })];
    assert.deepEqual(celula(montarTabela(linhas, [], tudo, rateio), "prod|saida", [M]), { previsto: 0, realizado: 100.02, realizar: 50, atraso: 0 });
    assert.equal(celula(montarTabela(linhas, [], { empresas: [], regionais: ["SP"] }, rateio), "prod|saida", [M]).realizado, 30);
  });
  it("a diferença compara o orçamento com o fechamento do mês", () => {
    const t = montarTabela([l({ realizado: 60, realizar: 60 })], [{ mes: M, subtipo_id: "prod", lado: "saida", empresa_id: null, regional_id: null, valor: 100 }], tudo, rateio);
    const c = celula(t, "prod|saida", [M]);
    assert.equal(diferenca(c), 20);
    assert.equal(percentual(c), 20);
    assert.equal(percentual({ ...c, previsto: 0 }), null);
  });
  it("o resultado junta receita, despesa e o que está sem categoria, com sinal", () => {
    const t = montarTabela(
      [l({ subtipo_id: "fee", tipo_id: "t01", lado: "entrada", realizado: 1000 }), l({ realizado: 300 }), l({ subtipo_id: null, tipo_id: null, realizado: 50 })],
      [], tudo, rateio,
    );
    assert.equal(celula(t, SEM_CATEGORIA, [M]).realizado, -50);
    assert.equal(resultado(t, plano, [M]).realizado, 650);
  });
  it("sem subtipo, o valor fica em A classificar do tipo", () => {
    const t = montarTabela([l({ subtipo_id: null, realizado: 7 })], [], tudo, rateio);
    assert.equal(celula(t, "t04|saida|ac", [M]).realizado, 7);
    assert.equal(celulaDe(t, plano.find((g) => g.nome === "Custo operacional")!.categorias, [M]).realizado, 7);
  });
});

it("só o cliente em atraso fica fora da conta", () => {
  assert.equal(foraDaConta({ situacao: "aberto", atrasado: true, dinheiro: "entrada" }), true);
  assert.equal(foraDaConta({ situacao: "aberto", atrasado: true, dinheiro: "saida" }), false);
  assert.equal(foraDaConta({ situacao: "aberto", atrasado: false, dinheiro: "entrada" }), false);
});
