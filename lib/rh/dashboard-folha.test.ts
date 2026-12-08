import { test } from "node:test";
import assert from "node:assert/strict";
import {
  tipoFolhaCanonico,
  agregarFolhaMensal,
  somarFolhaPorMes,
  totalDoMes,
  deltaPercentualMesVsMes,
  aplicarAjusteBeneficios,
  type FolhaBrutaLinhaEntrada,
  type FolhaLinhaMensal,
  type TipoFolha,
} from "./dashboard-folha";

function linha(partial: Partial<FolhaBrutaLinhaEntrada>): FolhaBrutaLinhaEntrada {
  return {
    competencia_ano: partial.competencia_ano ?? 2026,
    competencia_mes: partial.competencia_mes ?? 1,
    tipo: partial.tipo ?? "salario",
    salario_base: partial.salario_base ?? 0,
    desconto_beneficios: partial.desconto_beneficios ?? 0,
    colaborador_empresa_id: partial.colaborador_empresa_id ?? null,
  };
}

test("tipoFolhaCanônico: 13º 1ª e 2ª parcela e adiantamento viram 'decimo_terceiro'", () => {
  assert.equal(tipoFolhaCanonico("decimo_terceiro_1a_parcela"), "decimo_terceiro");
  assert.equal(tipoFolhaCanonico("decimo_terceiro_2a_parcela"), "decimo_terceiro");
  assert.equal(tipoFolhaCanonico("decimo_terceiro_adiantamento"), "decimo_terceiro");
});

test("tipoFolhaCanônico: tipo desconhecido retorna null", () => {
  assert.equal(tipoFolhaCanonico("qualquer_coisa"), null);
});

test("tipoFolhaCanônico: salario, ferias, rescisao mapeiam direto", () => {
  assert.equal(tipoFolhaCanonico("salario"), "salario");
  assert.equal(tipoFolhaCanonico("ferias"), "ferias");
  assert.equal(tipoFolhaCanonico("rescisao"), "rescisao");
});

test("agregar: soma salario_base agrupado por (mes, tipo canônico)", () => {
  const linhas = [
    linha({ competencia_mes: 3, tipo: "salario", salario_base: 1000 }),
    linha({ competencia_mes: 3, tipo: "salario", salario_base: 500 }),
    linha({ competencia_mes: 3, tipo: "decimo_terceiro_1a_parcela", salario_base: 300 }),
    linha({ competencia_mes: 3, tipo: "decimo_terceiro_2a_parcela", salario_base: 200 }),
  ];
  const r = agregarFolhaMensal(linhas, 2026, null);
  const sal = r.find((l) => l.mes === 3 && l.tipo === "salario")!;
  assert.equal(sal.bruto, 1500);
  const d13 = r.find((l) => l.mes === 3 && l.tipo === "decimo_terceiro")!;
  assert.equal(d13.bruto, 500);
});

test("agregar: líquido = bruto − desconto_beneficios por linha, somado depois", () => {
  const linhas = [
    linha({ competencia_mes: 1, tipo: "salario", salario_base: 1000, desconto_beneficios: 100 }),
    linha({ competencia_mes: 1, tipo: "salario", salario_base: 2000, desconto_beneficios: 300 }),
  ];
  const r = agregarFolhaMensal(linhas, 2026, null);
  const sal = r.find((l) => l.mes === 1 && l.tipo === "salario")!;
  assert.equal(sal.bruto, 3000);
  assert.equal(sal.liquido, 2600);
});

test("agregar: empresaFiltrada restringe por colaborador_empresa_id", () => {
  const linhas = [
    linha({ competencia_mes: 2, tipo: "salario", salario_base: 1000, colaborador_empresa_id: "E1" }),
    linha({ competencia_mes: 2, tipo: "salario", salario_base: 500, colaborador_empresa_id: "E2" }),
  ];
  const r = agregarFolhaMensal(linhas, 2026, "E1");
  assert.equal(r.length, 1);
  assert.equal(r[0].bruto, 1000);
});

test("agregar: ano diferente é ignorado", () => {
  const linhas = [
    linha({ competencia_ano: 2025, competencia_mes: 1, tipo: "salario", salario_base: 1000 }),
    linha({ competencia_ano: 2026, competencia_mes: 1, tipo: "salario", salario_base: 500 }),
  ];
  const r = agregarFolhaMensal(linhas, 2026, null);
  assert.equal(r.length, 1);
  assert.equal(r[0].bruto, 500);
});

test("somarFolhaPorMes: retorna 12 posições inclusive meses zerados", () => {
  const linhas: FolhaLinhaMensal[] = [
    { mes: 3, tipo: "salario", bruto: 1000, liquido: 900 },
  ];
  const tipos: Set<TipoFolha> = new Set(["salario", "ferias", "decimo_terceiro", "rescisao"]);
  const r = somarFolhaPorMes(linhas, tipos);
  assert.equal(r.length, 12);
  assert.equal(r[0].bruto, 0);
  assert.equal(r[2].bruto, 1000);
});

test("somarFolhaPorMes: desmarcar '13º' zera dezembro quando só havia 13º", () => {
  const linhas: FolhaLinhaMensal[] = [
    { mes: 12, tipo: "decimo_terceiro", bruto: 5000, liquido: 5000 },
  ];
  const tipos: Set<TipoFolha> = new Set(["salario", "ferias", "rescisao"]); // sem 13
  const r = somarFolhaPorMes(linhas, tipos);
  assert.equal(r[11].bruto, 0);
});

test("totalDoMes: filtra por tiposAtivos", () => {
  const linhas: FolhaLinhaMensal[] = [
    { mes: 6, tipo: "salario", bruto: 1000, liquido: 900 },
    { mes: 6, tipo: "ferias", bruto: 500, liquido: 450 },
  ];
  const t = totalDoMes(linhas, 6, new Set(["salario"]));
  assert.equal(t.bruto, 1000);
  assert.equal(t.liquido, 900);
});

test("deltaPercentualMesVsMes: mês 1 compara com anterior=0", () => {
  const linhas: FolhaLinhaMensal[] = [
    { mes: 1, tipo: "salario", bruto: 1000, liquido: 900 },
  ];
  const d = deltaPercentualMesVsMes(linhas, 1);
  assert.equal(d.bruto.atual, 1000);
  assert.equal(d.bruto.anterior, 0);
});

test("aplicarAjusteBeneficios: soma o ajuste no bruto do salário, não no líquido", () => {
  const linhas: FolhaLinhaMensal[] = [
    { mes: 5, tipo: "salario", bruto: 1000, liquido: 900 },
  ];
  const r = aplicarAjusteBeneficios(linhas, [{ ano: 2026, mes: 5, valor_dre_pessoal_ajuste: 200 }]);
  const sal = r.find((l) => l.mes === 5 && l.tipo === "salario")!;
  assert.equal(sal.bruto, 1200);
  assert.equal(sal.liquido, 900);
});

test("review fix #6: ajuste em mês sem salário NÃO cria linha sintética (evita KPI inflado em meses futuros)", () => {
  const linhas: FolhaLinhaMensal[] = [
    { mes: 5, tipo: "salario", bruto: 1000, liquido: 900 },
  ];
  // mês 7 ainda não tem folha enviada; ajuste de benefícios já existe.
  const r = aplicarAjusteBeneficios(linhas, [
    { ano: 2026, mes: 5, valor_dre_pessoal_ajuste: 200 },
    { ano: 2026, mes: 7, valor_dre_pessoal_ajuste: 500 },
  ]);
  const linhaMes7 = r.find((l) => l.mes === 7);
  assert.equal(linhaMes7, undefined, "não deve criar linha sintética em mês sem salário");
  assert.equal(r.filter((l) => l.mes === 5)[0].bruto, 1200);
});

test("review focus #2: dezembro com salario + 13º consolida bruto nos KPIs", () => {
  const linhas: FolhaLinhaMensal[] = [
    { mes: 12, tipo: "salario", bruto: 10000, liquido: 9000 },
    { mes: 12, tipo: "decimo_terceiro", bruto: 5000, liquido: 5000 },
  ];
  const t = totalDoMes(
    linhas,
    12,
    new Set(["salario", "ferias", "decimo_terceiro", "rescisao"]),
  );
  assert.equal(t.bruto, 15000);
  assert.equal(t.liquido, 14000);
});
