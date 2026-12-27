/**
 * Testes da DRE consolidada pelo plano de contas novo (decisão 304, entrega
 * 4): as empresas lado a lado, o total até o lucro líquido e as linhas que só
 * uma empresa tem. O plano e os valores são fictícios.
 *
 * Rode com:  node --import tsx --test lib/historico-financeiro/consolidada-plano-novo.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { montarConsolidada } from "./consolidada";
import { montarConsolidadaPlanoNovo, type NoDaConsolidadaNova } from "./consolidada-plano-novo";
import type { AgregadoPorGrupo, AgregadoPorJobs } from "./dre";
import type { AgregadoPorSubcodigo, PlanoParaADre } from "./dre-plano-novo";

const tipo = (codigo: string, nome: string, linha_dre: PlanoParaADre["tipos"][number]["linha_dre"]) => ({ id: `t${codigo}`, codigo, nome, linha_dre, nota: null });
const sub = (t: string, codigo: string, nome: string) => ({ id: `s${t}.${codigo}`, tipo_id: `t${t}`, codigo, nome, novo: false, nota: null });
const par = (grupo: string, cod: string, destino: string | null, t: string, como: PlanoParaADre["depara"][number]["como"] = "direto") => ({
  grupo, cod, subtipo_novo_id: destino ? `s${destino}` : null, tipo_novo_id: `t${t}`, como,
});
const PLANO: PlanoParaADre = {
  tipos: [
    tipo("01", "Faturamento", "faturamento"), tipo("02", "Impostos sobre o faturamento", "impostos_faturamento"), tipo("04", "Custo operacional", "custo_operacional"),
    tipo("05", "Despesa com pessoal", "sga_pessoal"), tipo("07", "Despesas comerciais e marketing", "sga_comercial"), tipo("09", "Resultado financeiro", "resultado_financeiro"),
    tipo("11", "Distribuição de lucros", "abaixo_da_dre"), tipo("12", "Imobilizado", "abaixo_da_dre"), tipo("13", "Empréstimos e mútuos", "abaixo_da_dre"),
  ],
  subtipos: [sub("01", "007", "Outras receitas"), sub("05", "001", "Salário"), sub("07", "012", "Outros"), sub("12", "003", "Obra / Manutenção")],
  depara: [
    par("REC", "", "01.007", "01"), par("CT", "", null, "02", "sem_destino"), par("DP", "sal", "05.001", "05"),
    par("MK", "job", "07.012", "07"), par("DOC", "obr", "12.003", "12"), par("DL", "", null, "11", "sem_destino"),
  ],
};
const a = (sigla: string, grupo: string, cod: string, credito: number, debito: number, trimestre = 1): AgregadoPorSubcodigo => ({
  sigla, grupo, cod, servico: null, trimestre, aba: "Conta Exemplo", credito, debito,
});
const LINHAS = [
  a("", "REC", "", 1000, 0), a("", "CT", "", 0, 100), a("", "DP", "sal", 0, 200), a("", "DL", "", 0, 50, 2),
  a("CMH", "REC", "", 400, 0), a("CMH", "DP", "sal", 0, 80), a("CMH", "MK", "job", 0, 30), a("CMH", "DOC", "obr", 0, 60),
  a("HIT", "REC", "", 70, 0, 2),
];
const POR_GRUPO: AgregadoPorGrupo[] = LINHAS.map((l) => ({ sigla: l.sigla, grupo: l.grupo, trimestre: l.trimestre, aba: l.aba, credito: l.credito, debito: l.debito }));
const JOBS: AgregadoPorJobs[] = [{ prefixo: "CMH", trimestre: 1, aba: "Conta Exemplo", credito: 0, debito: 25 }];

function achar(nos: NoDaConsolidadaNova[], chave: string): NoDaConsolidadaNova {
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

test("as empresas lado a lado, com o total até o lucro líquido", () => {
  const r = montarConsolidadaPlanoNovo(LINHAS, PLANO, POR_GRUPO, JOBS);
  const fat = achar(r.nos, "T01");
  assert.deepEqual(fat.empresas.map((e) => e?.ano), [1000, 400, 70, 0]);
  assert.equal(fat.total?.ano, 1470);
  assert.deepEqual(fat.total?.trimestres, [1400, 70, 0, 0]);
  // O subtipo também soma.
  assert.equal(achar(r.nos, "05.001").total?.ano, 280);
  // O lucro líquido novo: a Doca da CCH sai do resultado, a Makkna fica.
  const ll = achar(r.nos, "LL");
  assert.deepEqual(ll.empresas.map((e) => e?.ano), [700, 290, 70, 0]);
  assert.equal(ll.total?.ano, 1060);
});

test("abaixo da DRE não há total, e a linha que só uma empresa tem fica vazia nas outras", () => {
  const r = montarConsolidadaPlanoNovo(LINHAS, PLANO, POR_GRUPO, JOBS);
  assert.equal(achar(r.nos, "T12").total, null);
  assert.equal(achar(r.nos, "12.003").total, null);
  assert.deepEqual(achar(r.nos, "T12").empresas.map((e) => e?.ano), [0, -60, 0, 0]);
  // O empréstimo à CCH é linha da California e da Hitlab; a CCH e a Ventura não têm.
  const emprestimo = r.nos.find((n) => n.chave === "J-CMH")!;
  assert.deepEqual(emprestimo.empresas.map((e) => (e ? e.ano : null)), [-25, null, 0, null]);
  assert.equal(emprestimo.total, null);
});

test("o reinvestimento no caixa de cada empresa é o da consolidada de hoje", () => {
  const r = montarConsolidadaPlanoNovo(LINHAS, PLANO, POR_GRUPO, JOBS);
  assert.equal(r.fecha, true);
  const hoje = montarConsolidada(POR_GRUPO, JOBS).find((l) => l.chave === "REINV")!;
  assert.deepEqual(
    achar(r.nos, "CAIXA").empresas.map((e) => e?.ano),
    hoje.empresas.map((e) => e?.ano),
  );
});
