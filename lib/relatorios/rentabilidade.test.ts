/**
 * Testes da Rentabilidade com os honorários (08/12/2026).
 *
 * Rode com:  node --import tsx --test lib/relatorios/rentabilidade.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { LinhaJobRentabilidade } from "@/lib/types";
import { agregarBases, agruparEComputar, rentabilidadeSemHonorarios } from "./rentabilidade";

function linha(p: Partial<LinhaJobRentabilidade>): LinhaJobRentabilidade {
  return {
    job_id: "j1",
    tenant_id: "t",
    empresa_id: "e",
    regional_id: null,
    cliente_id: "c1",
    marca_id: null,
    job_codigo: "AMB-1001/26",
    job_nome: "Job",
    data_abertura_financeiro: "2026-10-01",
    faturamento_previsto: 1000,
    imposto_previsto: 100,
    faturamento_realizado: 800,
    imposto_realizado: 80,
    custo_realizado: 500,
    bv_realizado: 0,
    resultado_sem_custo: false,
    save_a_consumir_previsto: 0,
    save_a_consumir_realizado: 0,
    faturamento_previsto_bruto: 1000,
    faturamento_realizado_bruto: 800,
    honorarios_previstos: 120,
    origem: "sistema",
    ...p,
  };
}

test("os honorários somam no grupo, e o job sem honorário (Mídia Off) conta zero", () => {
  const b = agregarBases([linha({}), linha({ job_id: "j2", honorarios_previstos: null })], "previsto");
  assert.equal(b.honorarios, 120);
  assert.equal(b.resultadoOperacional, 2000 - 200 - 1000);
});

test("a rentabilidade sem honorários é o resultado menos os honorários, sobre a receita", () => {
  const r = rentabilidadeSemHonorarios({ faturamento: 1000, honorarios: 120, resultadoOperacional: 400 });
  assert.equal(r.valor, 280);
  assert.equal(Math.round(r.pct! * 100) / 100, 28);
  assert.deepEqual(rentabilidadeSemHonorarios({ faturamento: 1000, honorarios: 120, resultadoOperacional: null }), { valor: null, pct: null });
  assert.equal(rentabilidadeSemHonorarios({ faturamento: 0, honorarios: 0, resultadoOperacional: 10 }).pct, null);
});

test("o job do histórico tem resultado mesmo sem custo, e entra no grupo do mesmo cliente", () => {
  const hist = linha({
    job_id: "historico:CHAVE",
    job_codigo: "",
    faturamento_previsto: 300,
    faturamento_realizado: 300,
    imposto_previsto: 30,
    imposto_realizado: 30,
    custo_realizado: 0,
    resultado_sem_custo: true,
    honorarios_previstos: 28.93,
    origem: "historico",
  });
  const sozinho = agregarBases([hist], "realizado");
  assert.equal(sozinho.resultadoOperacional, 270);
  const grupos = agruparEComputar([linha({}), hist], "cliente", "previsto", () => "Cliente");
  assert.equal(grupos.length, 1);
  assert.equal(grupos[0].jobs.length, 2);
  assert.equal(Math.round(grupos[0].bases.honorarios * 100) / 100, 148.93);
});
