import { test } from "node:test";
import assert from "node:assert/strict";
import { inferirEscopoDeSnapshot } from "./escopo-default-colaborador";
import type {
  AlocacaoVigenteSnapshot,
  ColaboradorAlocacao,
  ColaboradorAlocacaoItem,
  ColaboradorAlocacaoItemRegional,
} from "../types";

function pacote(overrides: Partial<ColaboradorAlocacao> = {}): ColaboradorAlocacao {
  return {
    id: "pac-001",
    tenant_id: "t1",
    colaborador_id: "c1",
    empresa_id: null,
    regional_id: null,
    usa_rateio_empresa: null,
    data_inicio: "2026-10-01",
    data_fim: null,
    motivo: null,
    created_by: null,
    created_at: "2026-10-01T00:00:00Z",
    ...overrides,
  };
}

type ItemComRegionais = ColaboradorAlocacaoItem & {
  empresa_nome: string;
  regionais: (ColaboradorAlocacaoItemRegional & { regional_nome: string })[];
};

function item(overrides: Partial<ItemComRegionais> & { id: string; empresa_id: string }): ItemComRegionais {
  return {
    tenant_id: "t1",
    alocacao_id: "pac-001",
    percentual_empresa: 100,
    usa_rateio_empresa: false,
    created_at: "2026-10-01T00:00:00Z",
    empresa_nome: "",
    regionais: [],
    ...overrides,
  };
}

function regional(
  alocacaoItemId: string,
  regionalId: string,
): ColaboradorAlocacaoItemRegional & { regional_nome: string } {
  return {
    id: `r-${regionalId}`,
    tenant_id: "t1",
    alocacao_item_id: alocacaoItemId,
    regional_id: regionalId,
    percentual_regional: 100,
    created_at: "2026-10-01T00:00:00Z",
    regional_nome: regionalId,
  };
}

test("inferirEscopoDeSnapshot: snapshot null → escopo 'todas'", () => {
  const r = inferirEscopoDeSnapshot(null);
  assert.deepEqual(r, { escopo: "todas", empresas: [] });
});

test("inferirEscopoDeSnapshot: item com usa_rateio_empresa=true vira regionais 'all'", () => {
  const snapshot: AlocacaoVigenteSnapshot = {
    pacote: pacote(),
    itens: [item({ id: "i1", empresa_id: "e1", usa_rateio_empresa: true })],
  };
  const r = inferirEscopoDeSnapshot(snapshot);
  assert.deepEqual(r, {
    escopo: "personalizado",
    empresas: [{ empresaId: "e1", regionais: "all" }],
  });
});

test("inferirEscopoDeSnapshot: item com usa_rateio_empresa=false lista as regionais explícitas", () => {
  const snapshot: AlocacaoVigenteSnapshot = {
    pacote: pacote(),
    itens: [
      item({
        id: "i1",
        empresa_id: "e1",
        usa_rateio_empresa: false,
        regionais: [regional("i1", "r1"), regional("i1", "r2")],
      }),
    ],
  };
  const r = inferirEscopoDeSnapshot(snapshot);
  assert.equal(r.escopo, "personalizado");
  assert.deepEqual(r.empresas, [{ empresaId: "e1", regionais: ["r1", "r2"] }]);
});

test("inferirEscopoDeSnapshot: alocação mista (rateio padrão + regionais explícitas)", () => {
  const snapshot: AlocacaoVigenteSnapshot = {
    pacote: pacote(),
    itens: [
      item({ id: "i1", empresa_id: "e1", usa_rateio_empresa: true }),
      item({
        id: "i2",
        empresa_id: "e2",
        usa_rateio_empresa: false,
        regionais: [regional("i2", "r1")],
      }),
    ],
  };
  const r = inferirEscopoDeSnapshot(snapshot);
  assert.deepEqual(r.empresas, [
    { empresaId: "e1", regionais: "all" },
    { empresaId: "e2", regionais: ["r1"] },
  ]);
});

test("inferirEscopoDeSnapshot: item sem rateio e sem regionais (defensivo) cai em regionais 'all'", () => {
  const snapshot: AlocacaoVigenteSnapshot = {
    pacote: pacote(),
    itens: [
      item({
        id: "i1",
        empresa_id: "e1",
        usa_rateio_empresa: false,
        regionais: [],
      }),
    ],
  };
  const r = inferirEscopoDeSnapshot(snapshot);
  assert.deepEqual(r.empresas, [{ empresaId: "e1", regionais: "all" }]);
});
