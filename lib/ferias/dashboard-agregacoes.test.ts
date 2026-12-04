import { test } from "node:test";
import assert from "node:assert/strict";
import {
  regionalDominante,
  agruparPorMes,
  agruparPorRegional,
  agruparPorLider,
  filtrarLancamentosElegiveis,
  type LancamentoAgregado,
} from "./dashboard-agregacoes";

function l(partial: Partial<LancamentoAgregado>): LancamentoAgregado {
  return {
    id: "lanc-1",
    colaborador_id: "c-1",
    tipo: "usufruto",
    data_inicio: "2026-03-10",
    data_fim: "2026-03-20",
    dias: 10,
    status: "aprovado",
    ...partial,
  };
}

test("regionalDominante — maior percentual vence", () => {
  const r = regionalDominante([
    { regional_id: "r-sp", regional_nome: "SP", percentual: 70 },
    { regional_id: "r-rj", regional_nome: "RJ", percentual: 30 },
  ]);
  assert.deepEqual(r, { id: "r-sp", nome: "SP" });
});

test("regionalDominante — empate 50/50 vence por nome ASC", () => {
  const r = regionalDominante([
    { regional_id: "r-sp", regional_nome: "SP", percentual: 50 },
    { regional_id: "r-rj", regional_nome: "RJ", percentual: 50 },
  ]);
  assert.deepEqual(r, { id: "r-rj", nome: "RJ" });
});

test("regionalDominante — lista vazia → null", () => {
  assert.equal(regionalDominante([]), null);
});

test("filtrarLancamentosElegiveis — ignora reprovado e cancelado", () => {
  const entrada: LancamentoAgregado[] = [
    l({ id: "a", status: "aprovado" }),
    l({ id: "b", status: "cancelado" }),
    l({ id: "c", status: "reprovado" }),
    l({ id: "d", status: "concluido" }),
  ];
  const r = filtrarLancamentosElegiveis(entrada, 2026);
  assert.deepEqual(r.map((x) => x.id), ["a", "d"]);
});

test("filtrarLancamentosElegiveis — fora do ano vigente sai", () => {
  const entrada: LancamentoAgregado[] = [
    l({ id: "a", data_inicio: "2025-12-31" }),
    l({ id: "b", data_inicio: "2026-01-01" }),
    l({ id: "c", data_inicio: "2026-12-31" }),
    l({ id: "d", data_inicio: "2027-01-01" }),
  ];
  const r = filtrarLancamentosElegiveis(entrada, 2026);
  assert.deepEqual(r.map((x) => x.id), ["b", "c"]);
});

test("agruparPorMes — retorna 12 posições, lançamento conta pelo mês de data_inicio", () => {
  const lanc = [
    l({ id: "a", data_inicio: "2026-03-10", data_fim: "2026-03-20" }),
    l({ id: "b", data_inicio: "2026-07-28", data_fim: "2026-08-10" }),
    l({ id: "c", data_inicio: "2026-07-01", data_fim: "2026-07-15" }),
  ];
  const r = agruparPorMes(lanc, 2026);
  assert.equal(r.length, 12);
  assert.equal(r[2].total, 1);
  assert.equal(r[6].total, 2);
  assert.equal(r[7].total, 0);
});

test("agruparPorMes — separa concluídos de programados", () => {
  const lanc = [
    l({ id: "a", data_inicio: "2026-04-01", status: "concluido" }),
    l({ id: "b", data_inicio: "2026-04-10", status: "aprovado" }),
    l({ id: "c", data_inicio: "2026-04-20", status: "pendente_aprovacao" }),
  ];
  const r = agruparPorMes(lanc, 2026);
  assert.equal(r[3].concluidos, 1);
  assert.equal(r[3].programados, 2);
});

test("agruparPorRegional — colaborador sem alocação cai em Sem regional", () => {
  const lanc = [l({ colaborador_id: "c-1" }), l({ id: "l-2", colaborador_id: "c-2" })];
  const mapa = new Map<string, { id: string; nome: string } | null>([
    ["c-1", { id: "r-sp", nome: "SP" }],
    ["c-2", null],
  ]);
  const r = agruparPorRegional(lanc, mapa);
  const semRegional = r.find((x) => x.regional_id === null);
  assert.ok(semRegional);
  assert.equal(semRegional!.regional_nome, "Sem regional");
  assert.equal(semRegional!.colaboradores, 1);
});

test("agruparPorRegional — dedup de colaborador com dois lançamentos", () => {
  const lanc = [
    l({ id: "l1", colaborador_id: "c-1", data_inicio: "2026-03-01" }),
    l({ id: "l2", colaborador_id: "c-1", data_inicio: "2026-08-01" }),
  ];
  const mapa = new Map([["c-1", { id: "r-sp", nome: "SP" }]]);
  const r = agruparPorRegional(lanc, mapa);
  assert.equal(r[0].colaboradores, 1);
});

test("agruparPorLider — colaborador sem líder cai em Sem líder", () => {
  const lanc = [l({ colaborador_id: "c-1" })];
  const mapa = new Map<
    string,
    { id: string; nome: string; funcao: string | null } | null
  >([["c-1", null]]);
  const r = agruparPorLider(lanc, mapa);
  assert.equal(r[0].lider_id, null);
  assert.equal(r[0].lider_nome, "Sem líder");
});

test("agruparPorLider — ordenação por quantidade desc", () => {
  const lanc = [
    l({ id: "l1", colaborador_id: "c-1" }),
    l({ id: "l2", colaborador_id: "c-2" }),
    l({ id: "l3", colaborador_id: "c-3" }),
  ];
  const mapa = new Map<
    string,
    { id: string; nome: string; funcao: string | null } | null
  >([
    ["c-1", { id: "p-a", nome: "Alice", funcao: "Diretora" }],
    ["c-2", { id: "p-a", nome: "Alice", funcao: "Diretora" }],
    ["c-3", { id: "p-b", nome: "Bob", funcao: "Gerente" }],
  ]);
  const r = agruparPorLider(lanc, mapa);
  assert.equal(r[0].lider_nome, "Alice");
  assert.equal(r[0].colaboradores, 2);
  assert.equal(r[1].lider_nome, "Bob");
});
