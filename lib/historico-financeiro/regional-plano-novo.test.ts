/**
 * Testes do Resultado por regional pelo plano de contas novo (decisão 304,
 * entrega 4): as linhas de hoje reagrupadas nos tipos, os juros no resultado
 * financeiro, o que o de-para leva para outro tipo, e o lucro após
 * investimento, que é o mesmo dos dois planos. Os valores são fictícios.
 *
 * Rode com:  node --import tsx --test lib/historico-financeiro/regional-plano-novo.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { NoEmColunas } from "./no-em-colunas";
import type { AgregadoRegional, PercentualDoRateio } from "./regional";
import { montarFechamentoPlanoNovo, montarRegionalPlanoNovo, type RemanejoRegional, type TipoDoPlano } from "./regional-plano-novo";

const TIPOS: TipoDoPlano[] = [
  ["01", "Faturamento"], ["02", "Impostos sobre o faturamento"], ["03", "Benefícios fiscais"], ["04", "Custo operacional"],
  ["05", "Despesa com pessoal"], ["06", "Despesas gerais e administrativas"], ["07", "Despesas comerciais e marketing"],
  ["08", "Depreciação e amortização"], ["09", "Resultado financeiro"], ["10", "IR e CSLL"],
  ["11", "Distribuição de lucros"], ["12", "Imobilizado"], ["13", "Empréstimos e mútuos"],
].map(([codigo, nome]) => ({ codigo, nome }));

const g = (sigla: string, grupo: string, trimestre: number, regional: string | null, credito: number, debito: number, extra: Partial<AgregadoRegional> = {}): AgregadoRegional => ({
  sigla, grupo, trimestre, aba: "Conta Exemplo", regional, todas: false, peloJob: false, regionalDoJob: null, credito, debito, teorico: 0,
  servico: null, job: null, teoricoPlanilha: 0, ...extra,
});
const rem = (sigla: string, grupo: string, regional: string | null, debito: number, tipo: string, subtipo: string | null, nome: string | null, extra: Partial<RemanejoRegional> = {}): RemanejoRegional => ({
  sigla, grupo, trimestre: 3, aba: "Conta Exemplo", regional, todas: false, tipo, subtipo, nome, credito: 0, debito, ...extra,
});
const pct = (empresa: string, r: Record<string, number>): PercentualDoRateio[] =>
  Object.entries(r).map(([regional, percentual]) => ({ ano: 2026, trimestre: null, empresa, grupo: null, regional, percentual, origem: "exemplo" }));
const RATEIO = [...pct("Agência California", { NE: 25, SP: 75 }), ...pct("CCH", { Agency: 50, Doca: 50 })];

const SOMAS: AgregadoRegional[] = [
  g("", "REC", 3, "SP", 1000, 0, { peloJob: true, teorico: 200 }),
  g("", "REC", 3, "NE", 600, 0, { peloJob: true, teorico: 120 }),
  g("", "CO", 3, "SP", 0, 400, { peloJob: true }),
  g("", "CT", 3, null, 0, 100),
  g("", "CF", 3, "SP", 0, 90), // 10 são tarifa bancária, 20 são custo de job lançado como custo fixo
  g("", "CF", 3, null, 0, 40, { todas: true }), // 40 de TD, todo tarifa bancária
  g("", "DP", 3, "NE", 0, 50),
  g("", "PL", 3, "SP", 0, 30),
  g("", "DA", 3, "SP", 0, 80), // a administrativa da California vai toda pelo percentual
  g("", "RF", 3, null, 16, 0),
  g("", "DJ", 3, null, 0, 20),
  g("", "EMP", 3, null, 200, 0),
  g("", "IMOB", 3, "SP", 0, 60),
  g("CMH", "REC", 3, "DOC", 800, 0, { peloJob: true, teorico: 160 }),
  g("CMH", "CT", 3, null, 0, 60),
  g("CMH", "DA", 3, "Doca", 0, 10),
  g("CMH", "MK", 3, "Doca", 0, 7),
  g("HIT", "REC", 3, "Hitlab", 300, 0, { regionalDoJob: "HIT", job: "Job da Hitlab", teoricoPlanilha: 45 }),
  g("HIT", "CT", 3, null, 0, 15),
  g("HIT", "CF", 3, null, 0, 12), // 2 são tarifa bancária
  g("HIT", "DJ", 3, null, 0, 5),
  g("VT", "REC", 3, null, 20, 0),
  g("VT", "DP", 3, null, 0, 50),
];
const REMANEJOS: RemanejoRegional[] = [
  rem("", "CF", "SP", 10, "09", "005", "Tarifa bancária"),
  rem("", "CF", null, 40, "09", "005", "Tarifa bancária", { todas: true }),
  rem("", "CF", "SP", 20, "04", "001", "Custo de produção do job"),
  rem("HIT", "CF", null, 2, "09", "005", "Tarifa bancária"),
];

function achar(nos: NoEmColunas[], chave: string): NoEmColunas {
  for (const n of nos) {
    if (n.chave === chave) return n;
    try {
      return achar(n.filhos, chave);
    } catch {
      /* segue */
    }
  }
  throw new Error(`nó ${chave} não encontrado`);
}

test("as linhas de hoje reagrupadas: benefício depois do imposto, bonificação em pessoal, juros no financeiro", () => {
  const r = montarRegionalPlanoNovo("Agência California", 2026, 3, SOMAS, [], RATEIO, [], TIPOS);
  assert.deepEqual(r.colunas, ["NE", "SP", "Total"]);
  const total = (chave: string) => achar(r.nos, chave).valores.at(-1);
  assert.equal(total("T01"), 1600);
  assert.equal(total("T02"), -320);
  assert.equal(total("T03"), 220); // teórico 320 − pago 100
  assert.equal(total("FL"), 1500);
  assert.equal(total("T04"), -400);
  assert.equal(total("T05"), -80); // pessoal 50 + bonificação 30
  assert.equal(total("PL"), -30);
  assert.equal(total("T06"), -210); // custo fixo 130 + administrativa 80
  assert.equal(total("SGA"), -290);
  assert.equal(total("EBITDA"), 1500 - 400 - 290);
  assert.equal(total("T09"), -4); // receita financeira 16 − juros 20
  assert.equal(total("JUROS"), -20);
  assert.equal(total("T13"), 200); // só os empréstimos
  assert.equal(total("T12"), -60);
  assert.equal(r.fecha, true);
  assert.equal(total("LLI"), r.hoje.linhas.find((l) => l.chave === "LLI")!.total);
});

test("a tarifa bancária e o custo lançado como custo fixo mudam de tipo, com a divisão da linha de origem", () => {
  const sem = montarRegionalPlanoNovo("Agência California", 2026, 3, SOMAS, [], RATEIO, [], TIPOS);
  const com = montarRegionalPlanoNovo("Agência California", 2026, 3, SOMAS, [], RATEIO, REMANEJOS, TIPOS);
  const v = (r: typeof com, chave: string) => achar(r.nos, chave).valores;
  // A tarifa: 10 da SP mais 40 de TD (25% no NE e 75% na SP).
  assert.deepEqual(v(com, "09.005"), [-10, -40, -50]);
  assert.deepEqual(v(com, "04.001"), [0, -20, -20]);
  assert.equal(v(com, "T06").at(-1), v(sem, "T06").at(-1)! + 70);
  assert.equal(v(com, "T09").at(-1), v(sem, "T09").at(-1)! - 50);
  assert.equal(v(com, "T04").at(-1), v(sem, "T04").at(-1)! - 20);
  // O que saiu do custo fixo próprio e do rateado.
  assert.deepEqual(v(com, "CFR"), [0, -60, -60]);
  assert.deepEqual(v(com, "CFG"), [0, 0, 0]);
  assert.equal(com.fecha, true);
  assert.deepEqual(v(com, "LLI"), v(sem, "LLI"));
});

test("a consolidada por regional: as colunas de hoje, a Makkna em comercial e marketing, e o total que fecha", () => {
  const r = montarFechamentoPlanoNovo(2026, 3, SOMAS, [], RATEIO, REMANEJOS, TIPOS);
  const rotulos = r.hoje.colunas.map((c) => c.rotulo);
  assert.deepEqual(rotulos, ["NE", "SP", "Agency", "Doca", "Hitlab", "Ventura", "Total"]);
  const v = (chave: string) => achar(r.nos, chave).valores;
  const de = (chave: string, coluna: string) => v(chave)[rotulos.indexOf(coluna)];
  assert.equal(de("MK", "Doca"), -7);
  assert.equal(de("T07", "Doca"), -7);
  assert.equal(de("09.005", "Hitlab"), -2);
  assert.equal(de("JUROS", "Hitlab"), -5);
  assert.equal(de("T06", "Hitlab"), -10);
  assert.equal(de("T05", "Ventura"), -50);
  assert.equal(r.fecha, true);
  assert.deepEqual(v("LLI"), r.hoje.linhas.find((l) => l.chave === "LLI")!.valores);
});
