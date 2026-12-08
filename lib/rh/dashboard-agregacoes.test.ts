import { test } from "node:test";
import assert from "node:assert/strict";
import {
  agregarMovimentoMensal,
  agregarComposicao,
  agregarDiversidade,
  reconstruirHeadcountAtivoAoFimDe,
  calcularTurnoverAnualizado,
  montarFatiasDeGenero,
  type ColaboradorMinimo,
  type RescisaoMinima,
} from "./dashboard-agregacoes";

function colab(partial: Partial<ColaboradorMinimo>): ColaboradorMinimo {
  return {
    id: partial.id ?? "c",
    status: partial.status ?? "ativo",
    data_admissao: partial.data_admissao ?? "2026-01-01",
    data_encerramento: partial.data_encerramento ?? null,
    empresa_id: partial.empresa_id ?? null,
    regional_id: partial.regional_id ?? null,
    area: partial.area ?? null,
    genero_identidade: partial.genero_identidade ?? null,
    etnia: partial.etnia ?? null,
    orientacao_sexual: partial.orientacao_sexual ?? null,
    pcd: partial.pcd ?? null,
    possui_filhos: partial.possui_filhos ?? null,
  };
}

test("movimento: contratações agrupam por mês de data_admissao", () => {
  const colaboradores = [
    colab({ id: "a", data_admissao: "2026-01-05" }),
    colab({ id: "b", data_admissao: "2026-01-20" }),
    colab({ id: "c", data_admissao: "2026-03-10" }),
    colab({ id: "d", data_admissao: "2025-11-01" }), // ano anterior, ignora
  ];
  const r = agregarMovimentoMensal({
    ano: 2026,
    colaboradores,
    rescisoes: [],
    empresaFiltrada: null,
  });
  assert.equal(r.length, 12);
  assert.equal(r[0].contratacoes, 2);
  assert.equal(r[2].contratacoes, 1);
  assert.equal(r[6].contratacoes, 0);
});

test("movimento: rescisões agrupam por mês de data_rescisao", () => {
  const r = agregarMovimentoMensal({
    ano: 2026,
    colaboradores: [],
    rescisoes: [
      { colaborador_id: "x", data_rescisao: "2026-02-15", empresa_id: null },
      { colaborador_id: "y", data_rescisao: "2026-02-28", empresa_id: null },
      { colaborador_id: "z", data_rescisao: "2027-01-02", empresa_id: null },
    ],
    empresaFiltrada: null,
  });
  assert.equal(r[1].rescisoes, 2);
  assert.equal(r[0].rescisoes, 0);
});

test("movimento: filtro de empresa restringe os dois lados", () => {
  const r = agregarMovimentoMensal({
    ano: 2026,
    colaboradores: [
      colab({ id: "a", data_admissao: "2026-01-10", empresa_id: "E1" }),
      colab({ id: "b", data_admissao: "2026-01-20", empresa_id: "E2" }),
    ],
    rescisoes: [
      { colaborador_id: "a", data_rescisao: "2026-02-01", empresa_id: "E1" },
      { colaborador_id: "b", data_rescisao: "2026-02-01", empresa_id: "E2" },
    ],
    empresaFiltrada: "E1",
  });
  assert.equal(r[0].contratacoes, 1);
  assert.equal(r[1].rescisoes, 1);
});

test("composição: colaborador sem empresa_id cai em 'Sem empresa'", () => {
  const r = agregarComposicao(
    [
      colab({ id: "a", empresa_id: "E1", regional_id: "R1", area: "Social" }),
      colab({ id: "b", empresa_id: null, regional_id: null, area: null }),
    ],
    { empresas: new Map([["E1", "Empresa A"]]), regionais: new Map([["R1", "Regional X"]]) },
    null,
  );
  const semEmpresa = r.porEmpresa.find((i) => i.label === "Sem empresa");
  assert.ok(semEmpresa, "faltou 'Sem empresa'");
  assert.equal(semEmpresa!.total, 1);
  const semRegional = r.porRegional.find((i) => i.label === "Sem regional");
  assert.equal(semRegional!.total, 1);
  const semArea = r.porArea.find((i) => i.label === "Sem área");
  assert.equal(semArea!.total, 1);
});

test("composição: máximo 8 fatias, resto agregado em 'Outros'", () => {
  const areas = ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "A10"];
  const colabs = areas.flatMap((a, idx) =>
    // qtd crescente pra ter ordem desc previsível
    Array.from({ length: 10 - idx }, (_v, i) => colab({ id: `${a}-${i}`, area: a })),
  );
  const r = agregarComposicao(
    colabs,
    { empresas: new Map(), regionais: new Map() },
    null,
  );
  assert.equal(r.porArea.length, 8);
  const outros = r.porArea.find((i) => i.label === "Outros");
  assert.ok(outros, "faltou 'Outros'");
  // A8 (2) + A9 (1) + A10 (0, mas 10-9=1) = juntos
  assert.ok(outros!.total > 0);
});

test("diversidade: null + 'prefiro_nao_informar' viram naoInformado", () => {
  const blocos = agregarDiversidade([
    colab({ genero_identidade: "mulher_cis" }),
    colab({ genero_identidade: null }),
    colab({ genero_identidade: "prefiro_nao_informar" }),
  ]);
  const genero = blocos.find((b) => b.chave === "genero")!;
  assert.equal(genero.naoInformado, 2);
});

test("diversidade: PCD 'sim' e 'nao' aparecem separados; 'prefiro_nao_informar' é naoInformado", () => {
  const blocos = agregarDiversidade([
    colab({ pcd: "sim" }),
    colab({ pcd: "nao" }),
    colab({ pcd: "nao" }),
    colab({ pcd: "prefiro_nao_informar" }),
    colab({ pcd: null }),
  ]);
  const pcd = blocos.find((b) => b.chave === "pcd")!;
  const sim = pcd.fatias.find((f) => f.chave === "sim")!;
  const nao = pcd.fatias.find((f) => f.chave === "nao")!;
  assert.equal(sim.total, 1);
  assert.equal(nao.total, 2);
  assert.equal(pcd.naoInformado, 2);
});

test("diversidade: possui_filhos true/false mapeia corretamente, null é naoInformado", () => {
  const blocos = agregarDiversidade([
    colab({ possui_filhos: true }),
    colab({ possui_filhos: true }),
    colab({ possui_filhos: false }),
    colab({ possui_filhos: null }),
  ]);
  const pais = blocos.find((b) => b.chave === "pais_maes")!;
  const sim = pais.fatias.find((f) => f.chave === "sim")!;
  const nao = pais.fatias.find((f) => f.chave === "nao")!;
  assert.equal(sim.total, 2);
  assert.equal(nao.total, 1);
  assert.equal(pais.naoInformado, 1);
});

test("headcount ao fim de: contabiliza admitidos até a data e exclui encerrados antes dela", () => {
  const colaboradores = [
    colab({ id: "a", data_admissao: "2026-01-01", data_encerramento: null }),
    colab({ id: "b", data_admissao: "2026-03-15", data_encerramento: null }),
    colab({ id: "c", data_admissao: "2025-12-01", data_encerramento: "2026-02-28" }),
    colab({ id: "d", data_admissao: "2026-06-01", data_encerramento: null }),
  ];
  // fim de fev/26: a(ativo), b(ainda não admitido), c(encerra 28/fev — ainda ativo no 28), d(não)
  const h1 = reconstruirHeadcountAtivoAoFimDe("2026-02-28", colaboradores, null);
  assert.equal(h1, 2);
  // fim de mar/26: a, b (admitido em 15/mar), c encerrou → fora, d não
  const h2 = reconstruirHeadcountAtivoAoFimDe("2026-03-31", colaboradores, null);
  assert.equal(h2, 2);
});

test("headcount ao fim de: colaborador sem alocação ainda conta se empresaFiltrada é null", () => {
  const colaboradores = [
    colab({ id: "a", data_admissao: "2026-01-01", empresa_id: null }),
  ];
  assert.equal(reconstruirHeadcountAtivoAoFimDe("2026-06-30", colaboradores, null), 1);
  assert.equal(reconstruirHeadcountAtivoAoFimDe("2026-06-30", colaboradores, "E1"), 0);
});

test("turnover: 10 rescisões em 6 meses com headcount médio 200 → ~10% anualizado", () => {
  // 200 colaboradores todos admitidos antes de 2026
  const colaboradores: ColaboradorMinimo[] = Array.from({ length: 200 }, (_v, i) =>
    colab({ id: `c${i}`, data_admissao: "2025-01-01", data_encerramento: null }),
  );
  const rescisoes: Array<RescisaoMinima & { empresa_id: string | null }> = Array.from(
    { length: 10 },
    (_v, i) => ({ colaborador_id: `c${i}`, data_rescisao: "2026-06-15", empresa_id: null }),
  );
  const r = calcularTurnoverAnualizado({
    ano: 2026,
    hojeIso: "2026-06-30",
    colaboradores,
    rescisoes,
    empresaFiltrada: null,
  });
  assert.ok(Math.abs(r - 0.1) < 0.02, `turnover ${r} fora do esperado ~0.1`);
});

test("review focus #1: colaborador sem alocação cai em 'Sem empresa' e NÃO some do headcount", () => {
  const colabs = [
    colab({ id: "a", empresa_id: null, data_admissao: "2026-01-01" }),
    colab({ id: "b", empresa_id: "E1", data_admissao: "2026-01-01" }),
  ];
  // composição
  const comp = agregarComposicao(colabs, { empresas: new Map([["E1", "Empresa A"]]), regionais: new Map() }, null);
  const totalComp = comp.porEmpresa.reduce((s, i) => s + i.total, 0);
  assert.equal(totalComp, 2);
  // headcount
  const h = reconstruirHeadcountAtivoAoFimDe("2026-12-31", colabs, null);
  assert.equal(h, 2);
});

test("review focus #3: rescisão no mês N reduz headcount do mês N+1 no turnover", () => {
  // 10 colabs, 1 encerra em 2026-02-28. headcount(mar) = 9. Turnover reflete.
  const colaboradores: ColaboradorMinimo[] = Array.from({ length: 10 }, (_v, i) =>
    colab({
      id: `c${i}`,
      data_admissao: "2025-01-01",
      data_encerramento: i === 0 ? "2026-02-28" : null,
    }),
  );
  const hFev = reconstruirHeadcountAtivoAoFimDe("2026-02-28", colaboradores, null);
  const hMar = reconstruirHeadcountAtivoAoFimDe("2026-03-31", colaboradores, null);
  assert.equal(hFev, 10);
  assert.equal(hMar, 9);
});

test("review focus #4: diversidade com 'prefiro_nao_informar' + null agrupam em naoInformado", () => {
  const blocos = agregarDiversidade([
    colab({ etnia: "preta" }),
    colab({ etnia: "parda" }),
    colab({ etnia: null }),
    colab({ etnia: "prefiro_nao_informar" }),
  ]);
  const etnia = blocos.find((b) => b.chave === "etnia")!;
  assert.equal(etnia.naoInformado, 2);
  assert.equal(etnia.fatias.find((f) => f.chave === "preta")!.total, 1);
  assert.equal(etnia.fatias.find((f) => f.chave === "parda")!.total, 1);
});

test("review focus #5: agregarDiversidade NÃO aceita empresaFiltrada (assinatura)", () => {
  // Chama sem o segundo arg — se existisse, TS falharia; aqui garante que a função
  // produz saída estável independente de qualquer filtro contextual de empresa.
  const blocos = agregarDiversidade([colab({ pcd: "sim", empresa_id: "E1" })]);
  const pcd = blocos.find((b) => b.chave === "pcd")!;
  assert.equal(pcd.fatias.find((f) => f.chave === "sim")!.total, 1);
});

test("fatias de gênero: mostra cis e trans separados com labels distintos", () => {
  const fatias = montarFatiasDeGenero({
    mulher_cis: 10,
    mulher_trans: 2,
    homem_cis: 8,
    homem_trans: 1,
    nao_binario: 3,
    outro: 1,
  });
  assert.equal(fatias.find((f) => f.chave === "mulher_cis")!.label, "Mulher cis");
  assert.equal(fatias.find((f) => f.chave === "mulher_cis")!.total, 10);
  assert.equal(fatias.find((f) => f.chave === "mulher_trans")!.label, "Mulher trans");
  assert.equal(fatias.find((f) => f.chave === "mulher_trans")!.total, 2);
  assert.equal(fatias.find((f) => f.chave === "homem_cis")!.total, 8);
  assert.equal(fatias.find((f) => f.chave === "homem_trans")!.total, 1);
  assert.equal(fatias.find((f) => f.chave === "nao_binario")!.total, 3);
  assert.equal(fatias.find((f) => f.chave === "outro")!.total, 1);
});

test("fatias de gênero: fatias com total 0 são removidas", () => {
  const fatias = montarFatiasDeGenero({ mulher_cis: 5, homem_cis: 3 });
  assert.equal(fatias.length, 2);
  assert.ok(!fatias.find((f) => f.chave === "mulher_trans"));
});
