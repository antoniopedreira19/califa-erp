import { test } from "node:test";
import assert from "node:assert/strict";
import { montarArvore, type PessoaOrg } from "./organograma";
import { CARTAO, desenhar, type CaixaOrg } from "./organograma-desenho";

const pessoa = (id: string, lideres: string[] = []): PessoaOrg => ({
  id, nome: `COLABORADOR ${id} EXEMPLO`, funcao: "Função", area: null, empresa: null, regional: null, fotoUrl: null, nivel: null, lideres,
});
const equipe = (lider: string, n: number) => Array.from({ length: n }, (_, i) => pessoa(`${lider}.${i}`, [lider]));
const nenhum = () => 0;
const desenho = (ps: PessoaOrg[], abertos: string[], tambem: (id: string) => number = nenhum) =>
  desenhar(montarArvore(ps).raizes, new Set(abertos), tambem);

function semSobreposicao(caixas: CaixaOrg[]) {
  for (const [i, a] of caixas.entries()) {
    for (const b of caixas.slice(i + 1)) {
      const cruza = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      assert.ok(!cruza, `${a.tipo} em ${a.x},${a.y} cruza ${b.tipo} em ${b.x},${b.y}`);
    }
  }
}
const ids = (caixas: CaixaOrg[]) =>
  caixas.flatMap((c) => (c.tipo === "pessoa" ? [c.no.pessoa.id] : c.tipo === "quadro" ? c.nos.map((n) => n.pessoa.id) : []));

// Um líder com 13 pessoas, 7 delas com equipe: o formato do cadastro real.
const TIMES = [37, 31, 14, 14, 14, 12, 1];
const AGENCIA = [pessoa("topo"), ...equipe("topo", 13), ...TIMES.flatMap((n, i) => equipe(`topo.${i}`, n))];

test("fechada, a árvore mostra só o topo", () => {
  const d = desenho(AGENCIA, []);
  assert.deepEqual(ids(d.caixas), ["topo"]);
  assert.equal(d.largura, CARTAO.largura);
  assert.equal(d.linhas.length, 0);
});

test("com tudo aberto, todos aparecem uma vez e nada se sobrepõe", () => {
  const d = desenho(AGENCIA, AGENCIA.map((p) => p.id));
  assert.deepEqual(ids(d.caixas).sort(), AGENCIA.map((p) => p.id).sort());
  semSobreposicao(d.caixas);
});

test("a equipe aberta usa o espaço embaixo dos vizinhos", () => {
  const base = desenho(AGENCIA, ["topo"]).largura;
  for (const i of TIMES.keys()) {
    const d = desenho(AGENCIA, ["topo", `topo.${i}`]);
    semSobreposicao(d.caixas);
    // 1.566 px é a largura útil na tela de referência; 80% é a escala mínima.
    assert.ok(d.largura * 0.8 <= 1566, `equipe ${i}: ${base} → ${d.largura}`);
  }
});

test("nada sai pela esquerda nem passa da medida do desenho", () => {
  const d = desenho(AGENCIA, AGENCIA.map((p) => p.id));
  for (const r of [...d.caixas, ...d.linhas]) {
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= d.largura && r.y + r.h <= d.altura);
  }
});

test("quem só é segundo líder abre a caixa Também lidera", () => {
  const ps = [pessoa("1"), pessoa("2"), pessoa("3", ["1", "2"])];
  const d = desenho(ps, ["1", "2"], (id) => (id === "2" ? 1 : 0));
  assert.deepEqual(d.caixas.filter((c) => c.tipo === "tambem").map((c) => (c.tipo === "tambem" ? c.id : "")), ["2"]);
  semSobreposicao(d.caixas);
});
