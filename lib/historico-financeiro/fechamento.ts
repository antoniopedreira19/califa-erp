/**
 * Os relatórios do Fechamento (decisão 211; Tiago, 30/11/2026: "Seguir as
 * recomendadas"): a consolidada por regional, o faturamento por serviço, o
 * imposto e o benefício, o SG&A e os projetos proprietários, como a aba "DRE
 * Califa + CCH + Hit + Vet" do Fechamento.
 *
 * As colunas são as regionais da California e da CCH, pelo Resultado por
 * regional (`montarRegional`), e a Hitlab e a Ventura, que não têm regional:
 * cada uma é uma coluna, com as mesmas linhas. O Total soma tudo e fecha com a
 * DRE consolidada no lucro após investimento.
 *
 * O imposto sem o benefício da Hitlab e da Ventura segue o Fechamento: a
 * Hitlab pela alíquota do job na planilha (a coluna IMPOSTO ÷ a TOTAL RECEITA
 * das abas Res. Jobs HTLB), a Ventura pelo imposto pago. O benefício é o
 * teórico menos o pago, como nas outras.
 */
import { CONTAS_PROPRIAS } from "./dre";
import {
  EMPRESAS_DO_REGIONAL,
  SERVICOS,
  arredondarComTotal,
  montarRegional,
  servicoDoTexto,
  type AgregadoRegional,
  type AgregadoRegionalJobs,
  type ChaveDoServico,
  type EmpresaDoRegional,
  type LinhaDoRegional,
  type PercentualDoRateio,
  type ProjetoDoPeriodo,
  type ResultadoPorRegional,
} from "./regional";

export type EmpresaDoFechamento = EmpresaDoRegional | "Hitlab" | "Ventura";

/** As empresas sem regional: uma coluna cada, e de onde sai o imposto sem o benefício. */
export const EMPRESAS_SEM_REGIONAL: readonly { empresa: "Hitlab" | "Ventura"; sigla: string; imposto: "planilha" | "pago" }[] = [
  { empresa: "Hitlab", sigla: "HIT", imposto: "planilha" },
  { empresa: "Ventura", sigla: "VT", imposto: "pago" },
];

/** A ordem das regionais na consolidada do Fechamento (NE, NO, SP, SS, RJ; CCH SE e CCH DOCA). */
const ORDEM = ["NE", "NO", "SP", "SS", "RJ", "BH", "Agency", "Doca", "Urbia"];

/** As linhas da consolidada por regional, na ordem do Resultado por regional (a Perda é da California; a Doca e a Makkna, da CCH). */
const CHAVES = [
  "REC", "IMP", "CO", "RO", "GFR", "CFR", "DPR", "GFG", "CFG", "DPG", "DM", "DA", "DC", "DT", "OUT", "PERDA", "LL",
  "BEN", "RF", "RAB", "IMOB", "DOC", "MK", "PL", "PROJ", "PREC", "PIMP", "PCO", "PBEN", "LLI",
];
const CHAVES_DOS_PROJETOS = ["PROJ", "PREC", "PIMP", "PCO", "PBEN"];

export type ColunaDoFechamento = {
  chave: string;
  rotulo: string;
  /** A empresa da coluna; nula no Total. */
  empresa: EmpresaDoFechamento | null;
};

export type LinhaDoFechamento = Pick<LinhaDoRegional, "chave" | "rotulo" | "tipo" | "nivel" | "origem"> & {
  /** Um valor por coluna, na ordem de `colunas` (o Total por último). */
  valores: number[];
};

/** As partes do SG&A: o próprio (lançamento com regional) e o rateado (TD), por coluna. */
export type ChaveDoSga = "CFR" | "DPR" | "DMP" | "DAP" | "DCP" | "CFG" | "DPG" | "DMG" | "DAG" | "DCG" | "DT";

export type ResultadoDoFechamento = {
  colunas: ColunaDoFechamento[];
  linhas: LinhaDoFechamento[];
  /** O faturamento, o imposto sem o benefício e o custo operacional de cada serviço, sem os projetos. */
  servicos: { chave: ChaveDoServico; rotulo: string; faturamento: number[]; imposto: number[]; custo: number[] }[];
  sga: Record<ChaveDoSga, number[]>;
  projetos: (ProjetoDoPeriodo & { empresa: EmpresaDoRegional })[];
  temProjetos: boolean;
  /** O imposto pago que fica com os projetos (o imposto teórico e o benefício deles). */
  impostoDosProjetos: number;
};

const centavos = (v: number) => Math.round(v * 100);
const reais = (c: number) => c / 100;

type ValoresSemRegional = {
  linhas: Record<string, number>;
  servicos: Map<ChaveDoServico, { fat: number; imp: number; co: number }>;
  sga: Partial<Record<ChaveDoSga, number>>;
};

/**
 * A Hitlab ou a Ventura numa coluna só, com as linhas do Resultado por
 * regional. Tudo é da empresa: não há rateio. Fecha com a DRE dela no lucro
 * após investimento.
 */
export function montarSemRegional(
  empresa: "Hitlab" | "Ventura",
  trimestre: number | null,
  porGrupo: readonly AgregadoRegional[],
): ValoresSemRegional {
  const { sigla, imposto } = EMPRESAS_SEM_REGIONAL.find((e) => e.empresa === empresa)!;
  const deOutraEmpresa = new Set(Object.entries(CONTAS_PROPRIAS).flatMap(([dona, abas]) => (dona === empresa ? [] : abas ?? [])));
  const doPeriodo = porGrupo.filter(
    (a) => a.sigla === sigla && !deOutraEmpresa.has(a.aba) && (trimestre === null || a.trimestre === trimestre),
  );
  // Em centavos: crédito − débito de cada grupo.
  const soma = (grupos: readonly string[], f: (a: AgregadoRegional) => number = (a) => a.credito - a.debito) =>
    doPeriodo.filter((a) => grupos.includes(a.grupo)).reduce((s, a) => s + centavos(f(a)), 0);
  const pago = -soma(["CT"]);
  const teorico = imposto === "planilha" ? soma(["REC"], (a) => a.teoricoPlanilha ?? 0) : pago;
  const l: Record<string, number> = {
    REC: soma(["REC"]), IMP: -teorico, CO: soma(["CO"]),
    CFR: soma(["CF"]), DPR: soma(["DP"]), CFG: 0, DPG: 0,
    DM: soma(["DM"]), DA: soma(["DA"]), DC: soma(["DC"]), DT: soma(["DT"]),
    OUT: soma(["DJ", "EMP"]), PERDA: 0, BEN: teorico - pago, RF: soma(["RF"]),
    IMOB: soma(["IMOB"]), DOC: 0, MK: 0, PL: soma(["PL"]),
    PROJ: 0, PREC: 0, PIMP: 0, PCO: 0, PBEN: 0,
  };
  l.RO = l.REC + l.IMP + l.CO;
  l.GFR = l.CFR + l.DPR;
  l.GFG = l.CFG + l.DPG + l.DM + l.DA + l.DC + l.DT;
  l.LL = l.RO + l.GFR + l.GFG + l.OUT + l.PERDA;
  l.RAB = l.LL + l.BEN + l.RF;
  l.LLI = l.RAB + l.IMOB + l.DOC + l.MK + l.PL + l.PROJ;

  // Os serviços: o imposto da Ventura (o pago) se divide pelo faturamento de cada serviço.
  const servicos = new Map<ChaveDoServico, { fat: number; imp: number; co: number }>();
  for (const a of doPeriodo) {
    if (a.grupo !== "REC" && a.grupo !== "CO") continue;
    const s = servicos.get(servicoDoTexto(a.servico)) ?? { fat: 0, imp: 0, co: 0 };
    if (a.grupo === "REC") {
      s.fat += centavos(a.credito - a.debito);
      if (imposto === "planilha") s.imp -= centavos(a.teoricoPlanilha ?? 0);
    } else s.co += centavos(a.credito - a.debito);
    servicos.set(servicoDoTexto(a.servico), s);
  }
  if (imposto === "pago" && teorico !== 0) {
    const chaves = [...servicos.keys()];
    if (!chaves.length) servicos.set("SEM", { fat: 0, imp: 0, co: 0 });
    const lista = [...servicos.entries()];
    const fatTotal = lista.reduce((s, [, v]) => s + v.fat, 0);
    const partes = arredondarComTotal(
      lista.map(([, v]) => (fatTotal ? (-teorico * v.fat) / fatTotal : -teorico / lista.length) / 100),
      -teorico,
    );
    lista.forEach(([, v], i) => (v.imp = centavos(partes[i])));
  }
  return {
    linhas: Object.fromEntries(Object.entries(l).map(([k, v]) => [k, reais(v)])),
    servicos: new Map([...servicos].map(([k, v]) => [k, { fat: reais(v.fat), imp: reais(v.imp), co: reais(v.co) }])),
    sga: { CFR: reais(l.CFR), DPR: reais(l.DPR), DMP: reais(l.DM), DAP: reais(l.DA), DCP: reais(l.DC), DT: reais(l.DT) },
  };
}

/** Os relatórios do Fechamento num ano (`trimestre` nulo) ou num trimestre. */
export function montarFechamento(
  ano: number,
  trimestre: number | null,
  porGrupo: readonly AgregadoRegional[],
  porJobs: readonly AgregadoRegionalJobs[],
  rateio: readonly PercentualDoRateio[],
): ResultadoDoFechamento {
  // As empresas com regional, e as colunas de cada uma na ordem do Fechamento (e "Sem regional", se houver).
  type Fonte = { empresa: EmpresaDoFechamento; valor: (chave: string) => number; sga: (chave: ChaveDoSga) => number; servico: (s: ChaveDoServico) => { fat: number; imp: number; co: number } | undefined };
  const colunas: ColunaDoFechamento[] = [];
  const fontes: Fonte[] = [];
  const regionais = new Map<EmpresaDoRegional, ResultadoPorRegional>();
  for (const { empresa } of EMPRESAS_DO_REGIONAL) {
    const r = montarRegional(empresa, ano, trimestre, porGrupo, porJobs, rateio.filter((x) => x.empresa === empresa));
    regionais.set(empresa, r);
    const linha = (chave: string) => r.linhas.find((l) => l.chave === chave);
    const indices = [...r.colunas.keys()].sort((a, b) => ORDEM.indexOf(r.colunas[a]) - ORDEM.indexOf(r.colunas[b]));
    const parte = (i: number | null) => (c: { regionais: number[]; semRegional: number }) => (i === null ? c.semRegional : c.regionais[i]);
    const comColuna = (i: number | null, rotulo: string) => {
      const pegar = parte(i);
      colunas.push({ chave: `${empresa}|${rotulo}`, rotulo, empresa });
      fontes.push({
        empresa,
        valor: (chave) => {
          const l = linha(chave);
          return l ? pegar(l) : 0;
        },
        sga: (chave) => {
          if (chave === "DMP" || chave === "DAP" || chave === "DCP") return pegar(r.partes[chave.slice(0, 2) as "DM"].proprio);
          if (chave === "DMG" || chave === "DAG" || chave === "DCG") return pegar(r.partes[chave.slice(0, 2) as "DM"].rateio);
          const l = linha(chave);
          return l ? pegar(l) : 0;
        },
        servico: (s) => {
          const sv = r.servicos.find((x) => x.chave === s);
          return sv && { fat: pegar(sv.faturamento), imp: pegar(sv.imposto), co: pegar(sv.custo) };
        },
      });
    };
    indices.forEach((i) => comColuna(i, r.colunas[i]));
    if (r.temSemRegional) comColuna(null, empresa === "CCH" ? "Sem regional (CCH)" : "Sem regional");
  }
  for (const { empresa } of EMPRESAS_SEM_REGIONAL) {
    const v = montarSemRegional(empresa, trimestre, porGrupo);
    const temValor = Object.values(v.linhas).some((x) => x !== 0) || v.servicos.size > 0;
    if (!temValor) continue;
    colunas.push({ chave: empresa, rotulo: empresa, empresa });
    fontes.push({
      empresa,
      valor: (chave) => v.linhas[chave] ?? 0,
      sga: (chave) => v.sga[chave] ?? 0,
      servico: (s) => v.servicos.get(s),
    });
  }
  colunas.push({ chave: "Total", rotulo: "Total", empresa: null });
  const comTotal = (valores: number[]) => [...valores, reais(valores.reduce((s, x) => s + centavos(x), 0))];

  // As linhas: rótulo, tipo e dica do Resultado por regional (a California primeiro; a Doca e a Makkna, da CCH).
  const temProjetos = [...regionais.values()].some((r) => r.temProjetos);
  const modelos = [...regionais.values()].flatMap((r) => r.linhas);
  const linhas: LinhaDoFechamento[] = CHAVES.filter((c) => temProjetos || !CHAVES_DOS_PROJETOS.includes(c)).flatMap((chave) => {
    const m = modelos.find((l) => l.chave === chave);
    if (!m) return [];
    return [{ chave, rotulo: m.rotulo, tipo: m.tipo, nivel: m.nivel, origem: m.origem, valores: comTotal(fontes.map((f) => f.valor(chave))) }];
  });

  const servicos = SERVICOS.flatMap((sv) => {
    const porColuna = fontes.map((f) => f.servico(sv.chave));
    if (porColuna.every((x) => x === undefined)) return [];
    const de = (campo: "fat" | "imp" | "co") => comTotal(porColuna.map((x) => x?.[campo] ?? 0));
    return [{ chave: sv.chave, rotulo: sv.rotulo, faturamento: de("fat"), imposto: de("imp"), custo: de("co") }];
  });

  const chavesDoSga: ChaveDoSga[] = ["CFR", "DPR", "DMP", "DAP", "DCP", "CFG", "DPG", "DMG", "DAG", "DCG", "DT"];
  const sga = Object.fromEntries(chavesDoSga.map((c) => [c, comTotal(fontes.map((f) => f.sga(c)))])) as Record<ChaveDoSga, number[]>;

  const projetos = [...regionais.entries()]
    .flatMap(([empresa, r]) => r.projetos.map((p) => ({ ...p, empresa })))
    .sort((x, y) => x.trimestre - y.trimestre || x.empresa.localeCompare(y.empresa) || x.nome.localeCompare(y.nome, "pt-BR"));
  const impostoDosProjetos = reais(
    [...regionais.values()].reduce(
      (s, r) => s + ["PIMP", "PBEN"].reduce((t, c) => t + centavos(r.linhas.find((l) => l.chave === c)?.total ?? 0), 0),
      0,
    ),
  );

  return { colunas, linhas, servicos, sga, projetos, temProjetos, impostoDosProjetos };
}
