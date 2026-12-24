/**
 * Testes da montagem das NFs de fornecedor para a Apuração (decisão 152,
 * 07/10/2026): a nota é do cadastro, conta UMA vez pelo total mesmo
 * cobrindo mais de uma PP, e os pagamentos de cada PP vão na primeira nota
 * dela, com o código e o job da PP que pagou.
 * Rodar: node --import tsx --test lib/fiscal/apuracao-fatos.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { montarFatos } from "./apuracao-fatos";

type Entrada = Parameters<typeof montarFatos>[0];
type NotaDoBanco = Entrada["notasFornecedor"][number];

const CADASTRO: Entrada["cadastro"] = {
  regimes: [],
  estabelecimentos: [],
  cnaes: [],
  feriados: [],
  parametros: [],
  receitasAnteriores: [],
};

const job = (id: string) => ({
  id,
  codigo: id.toUpperCase(),
  nome: `Job ${id}`,
  empresa_id: "emp",
  regional_id: null,
  empresa: { nome_fantasia: "California", razao_social: null },
  regional: null,
});

const pp = (id: string, codigo: string, status: string, j = "j1") => ({ id, codigo, status, job: job(j) });

function nota(parcial: Partial<NotaDoBanco> & Pick<NotaDoBanco, "id" | "anexos">): NotaDoBanco {
  return {
    numero: parcial.id.toUpperCase(),
    data_emissao: "2026-10-05",
    valor: "10000.00",
    tomador_estabelecimento_id: "ssa",
    iss_retido_aliquota: null,
    credito_pis_cofins_retirado: false,
    credito_pis_cofins_motivo: null,
    registrada_na_pp_id: null,
    registrada_em: null,
    fornecedor: { nome: "Produtora Alfa", razao_social: null },
    pp_que_registrou: null,
    ...parcial,
  };
}

const montar = (notasFornecedor: NotaDoBanco[], pagamentos: Entrada["pagamentos"] = []) =>
  montarFatos({
    cadastro: CADASTRO,
    notas: [],
    jobs: [],
    recebimentos: [],
    notasFornecedor, mutuos: [],
    pagamentos,
    aprovacoes: [],
  }).fatos.notasFornecedor;

test("a nota que cobre duas PPs conta uma vez, pelo total, com o ISS retido guardado nela", () => {
  const [n] = montar([
    nota({
      id: "n1",
      iss_retido_aliquota: "5.0000",
      registrada_na_pp_id: "a",
      anexos: [
        { created_at: "2026-10-05T10:00:00Z", pp: pp("a", "PP-00139", "aprovada") },
        { created_at: "2026-10-09T10:00:00Z", pp: pp("b", "PP-00140", "pago", "j2") },
      ],
    }),
  ]);
  assert.equal(n.id, "n1");
  assert.equal(n.valor, 10000);
  assert.equal(n.pp, "PP-00139, PP-00140");
  assert.deepEqual(n.pp_ids, ["a", "b"]);
  assert.deepEqual(n.aliquotas_aprovacao, { ISS: 5 });
  // O job é o da PP que registrou a nota.
  assert.equal(n.job.job_id, "j1");
});

test("só conta a nota com ao menos uma PP aprovada ou paga", () => {
  const notas = montar([
    nota({ id: "em-avaliacao", anexos: [{ created_at: "2026-10-05T10:00:00Z", pp: pp("a", "PP-1", "em_avaliacao") }] }),
    nota({ id: "cancelada", anexos: [{ created_at: "2026-10-05T10:00:00Z", pp: pp("b", "PP-2", "cancelada") }] }),
    nota({
      id: "reprovada-e-outra",
      registrada_na_pp_id: "c",
      anexos: [
        { created_at: "2026-10-05T10:00:00Z", pp: pp("c", "PP-3", "rejeitada") },
        { created_at: "2026-10-06T10:00:00Z", pp: pp("d", "PP-4", "aprovada", "j9") },
      ],
    }),
  ]);
  assert.deepEqual(notas.map((n) => n.id), ["reprovada-e-outra"]);
  // A PP que registrou foi reprovada: o job passa a ser o da que conta.
  assert.equal(notas[0].pp, "PP-4");
  assert.equal(notas[0].job.job_id, "j9");
});

test("os pagamentos de cada PP vão na primeira nota dela, com o código e o job da PP", () => {
  const notas = montar(
    [
      // A PP "a" tem duas notas: a n1 (anexada antes) leva os pagamentos.
      nota({
        id: "n1",
        anexos: [{ created_at: "2026-10-05T10:00:00Z", pp: pp("a", "PP-00139", "pago") }],
      }),
      nota({
        id: "n2",
        anexos: [
          { created_at: "2026-10-05T11:00:00Z", pp: pp("a", "PP-00139", "pago") },
          // A n2 também cobre a PP "b", de outro job, e é a primeira dela.
          { created_at: "2026-10-09T10:00:00Z", pp: pp("b", "PP-00140", "aprovada", "j2") },
        ],
      }),
    ],
    [
      { id: "pg-a", valor: "9000", data_movimento: "2026-11-10", pedido_compra_id: "a", retencoes: [{ imposto: "IRRF", valor: "150" }] },
      { id: "pg-b", valor: "3900", data_movimento: "2026-11-20", pedido_compra_id: "b", retencoes: [{ imposto: "PIS", valor: "26" }] },
    ],
  );
  const n1 = notas.find((n) => n.id === "n1")!;
  const n2 = notas.find((n) => n.id === "n2")!;
  assert.deepEqual(n1.pagamentos.map((p) => [p.id, p.pp, p.job?.job_id, p.bruto]), [["pg-a", "PP-00139", "j1", 9150]]);
  assert.deepEqual(n2.pagamentos.map((p) => [p.id, p.pp, p.job?.job_id, p.bruto]), [["pg-b", "PP-00140", "j2", 3926]]);
});

// ---------------------------------------------------------------------------
// Decisão 182: o adiantamento conta na emissão da nota
// ---------------------------------------------------------------------------

const notaDeSaida = (id: string, emissao: string) => ({
  id,
  numero_nf: id.toUpperCase(),
  data_emissao: emissao,
  valor_total: "10000.00",
  valor_deducoes: "0.00",
  estabelecimento_id: "ssa",
  fiscal_cnae_id: "cnae",
  emitido_em: `${emissao}T12:00:00-03:00`,
  empresa_id: "emp",
  descricao: null,
  empresa: { nome_fantasia: "Hitlab", razao_social: null },
  itens: [],
  regionais: null as Array<{ regional_id: string; percentual: string; regional: { nome: string } | null }> | null,
});

const recebimento = (id: string, nota: string, data: string, retido: Array<{ imposto: string; valor: string }> = []) => ({
  id,
  valor: "10000.00",
  data_movimento: data,
  titulo: { faturamento_id: nota },
  retencoes: retido,
});

test("o adiantamento conta na emissão da nota, com a retenção junto; o recebimento depois da nota fica no dia dele", () => {
  const { fatos } = montarFatos({
    cadastro: CADASTRO,
    notas: [notaDeSaida("nf1", "2026-10-05")],
    jobs: [],
    recebimentos: [
      recebimento("adiantado", "nf1", "2026-09-20", [{ imposto: "IRRF", valor: "150.00" }]),
      recebimento("depois", "nf1", "2026-11-03"),
    ],
    notasFornecedor: [],
    mutuos: [],
    pagamentos: [],
    aprovacoes: [],
  });
  const porId = new Map(fatos.recebimentos.map((r) => [r.id, r]));
  assert.equal(porId.get("adiantado")?.data, "2026-10-05");
  assert.equal(porId.get("adiantado")?.adiantado_em, "2026-09-20");
  assert.equal(porId.get("adiantado")?.bruto, 10150);
  assert.equal(porId.get("adiantado")?.retido.IRRF, 150);
  assert.equal(porId.get("depois")?.data, "2026-11-03");
  assert.equal(porId.get("depois")?.adiantado_em, undefined);
});

test("a NF da prestação da verba entra pela verba que a registrou, sem os pagamentos dela (decisão 189)", () => {
  const verba = { ...pp("v", "PP-00300", "pago"), verba_producao: true };
  const [n] = montar(
    [
      nota({
        id: "nv",
        valor: "1180.00",
        registrada_na_pp_id: "v",
        registrada_em: "2026-10-19T15:00:00Z",
        pp_que_registrou: verba,
        anexos: [],
      }),
    ],
    [{ id: "pg", valor: "3000.00", data_movimento: "2026-10-14", pedido_compra_id: "v", retencoes: [] }],
  );
  assert.ok(n, "a nota da verba entra na apuração");
  assert.equal(n.valor, 1180);
  assert.equal(n.pp, "PP-00300");
  assert.deepEqual(n.pp_ids, ["v"]);
  assert.equal(n.pagamentos.length, 0);
});

test("a nota registrada por PP que não é verba, sem anexo que conte, continua fora", () => {
  const normal = { ...pp("x", "PP-00301", "pago"), verba_producao: false };
  const notas = montar([
    nota({ id: "nx", registrada_na_pp_id: "x", pp_que_registrou: normal, anexos: [] }),
  ]);
  assert.equal(notas.length, 0);
});

// ---------------------------------------------------------------------------
// Decisão 277: a nota avulsa entra pelo rateio de regionais dela
// ---------------------------------------------------------------------------

test("a nota avulsa se divide pelas regionais do rateio dela; sem rateio, fica sem regional", () => {
  const comRateio = {
    ...notaDeSaida("av1", "2026-10-10"),
    regionais: [
      { regional_id: "ne", percentual: "60.00", regional: { nome: "NE" } },
      { regional_id: "sp", percentual: "40.00", regional: { nome: "SP" } },
    ],
  };
  const semRateio = notaDeSaida("av2", "2026-10-11");
  const { fatos } = montarFatos({
    cadastro: CADASTRO,
    notas: [comRateio, semRateio],
    jobs: [],
    recebimentos: [],
    notasFornecedor: [],
    mutuos: [],
    pagamentos: [],
    aprovacoes: [],
  });
  const av1 = fatos.notas.find((n) => n.id === "av1")!;
  assert.deepEqual(
    av1.jobs.map((j) => [j.regional_id, j.regional_nome, j.valor]),
    [
      ["ne", "NE", 6000],
      ["sp", "SP", 4000],
    ],
  );
  const av2 = fatos.notas.find((n) => n.id === "av2")!;
  assert.deepEqual(
    av2.jobs.map((j) => [j.regional_id, j.valor]),
    [[null, 10000]],
  );
});

// ---------------------------------------------------------------------------
// Decisão 285: a NF do lançamento avulso
// ---------------------------------------------------------------------------

const avulsa = (id: string, codigo: string, regional: string | null = "rj") => ({
  id,
  codigo,
  descricao: `Consultoria ${codigo}`,
  empresa_id: "emp",
  regional_id: regional,
  empresa: { nome_fantasia: "California", razao_social: null },
  regional: regional ? { nome: regional.toUpperCase() } : null,
});

const montarComAvulsas = (notasFornecedor: NotaDoBanco[], pagamentosAvulsos: NonNullable<Entrada["pagamentosAvulsos"]>, pagamentos: Entrada["pagamentos"] = []) =>
  montarFatos({
    cadastro: CADASTRO,
    notas: [],
    jobs: [],
    recebimentos: [],
    notasFornecedor,
    mutuos: [],
    pagamentos,
    pagamentosAvulsos,
    aprovacoes: [],
  }).fatos.notasFornecedor;

test("a nota só do avulso entra pela retenção: ISS da nota, retido das baixas e sem crédito", () => {
  const [n] = montarComAvulsas(
    [
      nota({
        id: "n9",
        iss_retido_aliquota: "2.0000",
        anexos: [],
        avulsas: [{ created_at: "2026-11-23T10:00:00Z", conta: avulsa("av1", "AV-00544"), nf_valor_na_conta: null, nf_retencoes: null }],
      }),
    ],
    [
      {
        id: "l1",
        valor: "7038.75",
        data_movimento: "2026-12-05",
        conta_avulsa_id: "av1",
        retencoes: [
          { imposto: "IRRF", valor: "112.50" },
          { imposto: "PIS", valor: "48.75" },
          { imposto: "COFINS", valor: "225.00" },
          { imposto: "CSLL", valor: "75.00" },
        ],
      },
    ],
  );
  assert.equal(n.avulsa, true);
  assert.equal(n.pp, "AV-00544");
  assert.equal(n.sem_credito, true);
  assert.deepEqual(n.aliquotas_aprovacao, { ISS: 2 });
  assert.equal(n.job.codigo, "AV-00544");
  assert.equal(n.job.regional_nome, "RJ");
  assert.equal(n.pagamentos.length, 1);
  assert.equal(n.pagamentos[0].bruto, 7500);
  assert.equal(n.pagamentos[0].pp, "AV-00544");
  assert.deepEqual(n.pagamentos[0].retido, { IRRF: 112.5, PIS: 48.75, COFINS: 225, CSLL: 75 });
});

test("a nota de PP que um avulso também usa leva as baixas do avulso, e continua da PP", () => {
  const [n] = montarComAvulsas(
    [
      nota({
        id: "n10",
        anexos: [{ created_at: "2026-10-05T10:00:00Z", pp: pp("a", "PP-00139", "aprovada") }],
        avulsas: [{ created_at: "2026-11-01T10:00:00Z", conta: avulsa("av2", "AV-00600", null), nf_valor_na_conta: null, nf_retencoes: null }],
      }),
    ],
    [{ id: "l2", valor: "1000.00", data_movimento: "2026-11-10", conta_avulsa_id: "av2", retencoes: [{ imposto: "IRRF", valor: "15.00" }] }],
  );
  assert.equal(n.avulsa, undefined);
  assert.equal(n.pp, "PP-00139");
  assert.deepEqual(
    n.pagamentos.map((p) => [p.id, p.pp, p.bruto]),
    [["l2", "AV-00600", 1015]],
  );
});

test("sem avulso nem PP que conte, a nota fica fora (como antes)", () => {
  assert.equal(montarComAvulsas([nota({ id: "n11", anexos: [], avulsas: [] })], []).length, 0);
});

test("322: o título da folha com várias NFs dá a cada nota a retenção dela", () => {
  const conta = avulsa("av9", "AV-00900");
  const notas = montarComAvulsas(
    [
      nota({
        id: "na",
        numero: "1021",
        valor: "6000.00",
        iss_retido_aliquota: "2.0000",
        anexos: [],
        avulsas: [{ created_at: "2026-12-16T10:00:00Z", conta, nf_valor_na_conta: null, nf_retencoes: [{ imposto: "ISS", valor: 120 }] }],
      }),
      nota({
        id: "nb",
        numero: "1022",
        valor: "4000.00",
        anexos: [],
        avulsas: [{ created_at: "2026-12-16T10:00:00Z", conta, nf_valor_na_conta: null, nf_retencoes: [{ imposto: "IRRF", valor: 60 }] }],
      }),
    ],
    [
      {
        id: "l9",
        valor: "9820.00",
        data_movimento: "2026-12-18",
        conta_avulsa_id: "av9",
        retencoes: [
          { imposto: "ISS", valor: "120.00" },
          { imposto: "IRRF", valor: "60.00" },
        ],
      },
    ],
  );
  assert.deepEqual(
    notas.map((n) => [n.id, n.pagamentos.map((p) => [p.bruto, p.retido])]),
    [
      ["na", [[6000, { ISS: 120 }]]],
      ["nb", [[4000, { IRRF: 60 }]]],
    ],
  );
});

// ---------------------------------------------------------------------------
// Decisão 361: o INSS retido de fornecedores (Lei 8.212/1991, art. 31)
// ---------------------------------------------------------------------------

test("361: o INSS da aprovação vale sobre a parte da nota em cada PP, antes de qualquer pagamento", () => {
  // A NF de 9.274,00 em quatro PPs, todas aprovadas com 11% de INSS.
  const partes: Array<[string, string, string]> = [
    ["a", "PP-01225", "2318.50"],
    ["b", "PP-01226", "3152.75"],
    ["c", "PP-01228", "3152.75"],
    ["d", "PP-01229", "650.00"],
  ];
  const [n] = montarFatos({
    cadastro: CADASTRO,
    notas: [],
    jobs: [],
    recebimentos: [],
    mutuos: [],
    pagamentos: [],
    aprovacoes: [],
    notasFornecedor: [
      nota({
        id: "n1",
        valor: "9274.00",
        data_emissao: "2026-11-09",
        anexos: partes.map(([id, codigo, parte], k) => ({
          created_at: `2026-11-1${k}T10:00:00Z`,
          nf_valor_na_pp: parte,
          pp: pp(id, codigo, "aprovada"),
        })),
      }),
    ],
    inssDasPPs: partes.map(([id]) => ({ pedido_compra_id: id, aliquota: "11.0000" })),
  }).fatos.notasFornecedor;
  assert.deepEqual(
    n.inss?.map((i) => [i.pp, i.pp_id, i.base, i.valor, i.origem]),
    [
      ["PP-01225", "a", 2318.5, 255.04, "aprovacao"],
      ["PP-01226", "b", 3152.75, 346.8, "aprovacao"],
      ["PP-01228", "c", 3152.75, 346.8, "aprovacao"],
      ["PP-01229", "d", 650, 71.5, "aprovacao"],
    ],
  );
  // A soma das partes fecha com os 11% da nota (1.020,14).
  assert.equal(Math.round(n.inss!.reduce((s, i) => s + i.valor, 0) * 100) / 100, 1020.14);
});

test("361: a PP aprovada sem INSS que reteve no pagamento entra pelo que as baixas retiveram", () => {
  // Como ficou a NF 14002 na prática: a retenção inteira saiu de UMA das PPs, em duas parcelas.
  const [n] = montar(
    [
      nota({
        id: "n1",
        valor: "9274.00",
        data_emissao: "2026-11-09",
        anexos: [
          { created_at: "2026-11-10T10:00:00Z", nf_valor_na_pp: "3152.75", pp: pp("b", "PP-01226", "pago") },
          { created_at: "2026-11-11T10:00:00Z", nf_valor_na_pp: "3152.75", pp: pp("c", "PP-01228", "pago") },
        ],
      }),
    ],
    [
      { id: "pg-b", valor: "3152.75", data_movimento: "2026-11-23", pedido_compra_id: "b", retencoes: [] },
      {
        id: "pg-c1",
        valor: "804.31",
        data_movimento: "2026-11-23",
        pedido_compra_id: "c",
        retencoes: [
          { imposto: "INSS", valor: "510.07" },
          { imposto: "IRRF", valor: "46.37" },
          { imposto: "CSLL", valor: "46.37" },
          { imposto: "COFINS", valor: "139.11" },
          { imposto: "PIS", valor: "30.14" },
        ],
      },
      {
        id: "pg-c2",
        valor: "804.32",
        data_movimento: "2026-12-21",
        pedido_compra_id: "c",
        retencoes: [
          { imposto: "INSS", valor: "510.07" },
          { imposto: "IRRF", valor: "46.37" },
          { imposto: "CSLL", valor: "46.37" },
          { imposto: "COFINS", valor: "139.11" },
          { imposto: "PIS", valor: "30.14" },
        ],
      },
    ],
  );
  assert.deepEqual(n.inss?.map((i) => [i.pp, i.base, i.valor, i.origem]), [["PP-01228", 3152.75, 1020.14, "baixa"]]);
  // O bruto do pagamento inclui o INSS retido (a base da CSRF e do IRRF não muda).
  assert.deepEqual(n.pagamentos.filter((p) => p.pp === "PP-01228").map((p) => [p.bruto, p.retido.INSS]), [
    [1576.37, 510.07],
    [1576.38, 510.07],
  ]);
});

test("361: sem INSS na aprovação nem na baixa, a nota não tem INSS; a alíquota da aprovação vale sobre a baixa", () => {
  const semInss = montar([nota({ id: "n1", anexos: [{ created_at: "2026-10-05T10:00:00Z", pp: pp("a", "PP-1", "aprovada") }] })]);
  assert.equal(semInss[0].inss, undefined);

  // Aprovada com 11% e paga retendo outro valor: a guia segue a aprovação (a parte da nota).
  const [n] = montarFatos({
    cadastro: CADASTRO,
    notas: [],
    jobs: [],
    recebimentos: [],
    mutuos: [],
    aprovacoes: [],
    notasFornecedor: [nota({ id: "n1", anexos: [{ created_at: "2026-10-05T10:00:00Z", pp: pp("a", "PP-1", "pago") }] })],
    pagamentos: [{ id: "pg", valor: "8950", data_movimento: "2026-11-10", pedido_compra_id: "a", retencoes: [{ imposto: "INSS", valor: "1050" }] }],
    inssDasPPs: [{ pedido_compra_id: "a", aliquota: 11 }],
  }).fatos.notasFornecedor;
  assert.deepEqual(n.inss?.map((i) => [i.base, i.valor, i.origem]), [[10000, 1100, "aprovacao"]]);
});
