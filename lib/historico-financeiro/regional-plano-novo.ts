/**
 * O Resultado por regional pelo plano de contas NOVO (decisão 304, entrega 4):
 * as mesmas linhas do Resultado por regional de hoje (`regional.ts`) e da
 * consolidada por regional (`fechamento.ts`), reagrupadas nas linhas da DRE
 * gerencial, que no plano novo são os tipos.
 *
 * Nada é rateado de novo: cada linha de hoje já vem dividida pelas regionais
 * com a regra do grupo dela, e aqui só muda de lugar.
 *   - o faturamento, o imposto (o teórico) e o benefício do ISS e do PERSE
 *     abrem a DRE; o benefício sobe de depois do lucro para logo depois do
 *     imposto, como no modelo novo;
 *   - o SG&A soma os tipos 05, 06 e 07, cada um com as linhas de hoje: o
 *     próprio da regional e o rateado. A bonificação entra em pessoal;
 *   - os juros saem de "Juros e empréstimos" e sobem para o resultado
 *     financeiro; os empréstimos ficam abaixo da DRE;
 *   - o código que o de-para leva para OUTRO tipo (a tarifa bancária, que vai
 *     para o resultado financeiro; o que foi lançado num grupo com o código
 *     de outro) sai da linha de origem e entra no tipo de destino, com a
 *     mesma divisão por regional que a linha de origem deu a ele. Essas
 *     linhas vêm de `historico_regional_plano_novo`.
 * O que não remaneja: o faturamento, o custo operacional e o imposto (REC, CO
 * e CT), que a regional divide pelo job e pelo imposto teórico.
 *
 * O "Lucro após investimento" de cada coluna é o mesmo dos dois planos: tudo
 * o que sai de uma linha entra em outra.
 */
import { CONTAS_PROPRIAS } from "./dre";
import { EMPRESAS_SEM_REGIONAL, montarFechamento, montarSemRegional, type ResultadoDoFechamento } from "./fechamento";
import type { NoEmColunas } from "./no-em-colunas";
import {
  EMPRESAS_DO_REGIONAL,
  montarRegional,
  type AgregadoRegional,
  type AgregadoRegionalJobs,
  type EmpresaDoRegional,
  type PercentualDoRateio,
  type ResultadoPorRegional,
} from "./regional";

/** Uma soma do histórico que o de-para leva para um tipo diferente do tipo do grupo dela. */
export type RemanejoRegional = {
  sigla: string;
  grupo: string;
  trimestre: number;
  aba: string;
  regional: string | null;
  todas: boolean;
  /** O código do tipo de destino no plano novo. */
  tipo: string;
  /** O código e o nome do subtipo de destino; nulos quando o destino é só o total do tipo. */
  subtipo: string | null;
  nome: string | null;
  credito: number;
  debito: number;
};

export type TipoDoPlano = { codigo: string; nome: string };

/** Um valor por coluna, em centavos. */
type Vetor = number[];
type Movimento = { deLinha: string; grupo: string; tipo: string; subtipo: string | null; nome: string | null; v: Vetor };
type Fonte = {
  largura: number;
  /** O valor de uma linha de hoje, pela chave; nulo quando a empresa não tem a linha. */
  linha: (chave: string) => Vetor | null;
  rotulo: (chave: string) => string | null;
  /** A parte dos juros (grupo DJ) dentro de "Juros e empréstimos". */
  juros: Vetor;
  movimentos: Movimento[];
  temProjetos: boolean;
};
type NoV = { chave: string; rotulo: string; v: Vetor; estilo: NoEmColunas["estilo"]; filhos: NoV[]; dica: string | null };
type Parte = { chave: string; rotulo: string; v: Vetor; dica?: string; opcional?: true };

const centavos = (n: number) => Math.round(n * 100);
const somar = (a: Vetor, b: Vetor): Vetor => a.map((x, i) => x + (b[i] ?? 0));
const menos = (a: Vetor, b: Vetor): Vetor => a.map((x, i) => x - (b[i] ?? 0));
const nulo = (v: Vetor) => v.every((x) => x === 0);

/** A linha de hoje de onde sai cada grupo, quando a empresa não tem regional (Hitlab e Ventura). */
const LINHA_DO_GRUPO_SEM_REGIONAL: Readonly<Record<string, string>> = {
  CF: "CFR", DP: "DPR", DM: "DMP", DA: "DAP", DC: "DCP", DT: "DT", DJ: "OUT", EMP: "OUT", RF: "RF", IMOB: "IMOB", PL: "PL",
};

/** O nome do tipo quando o cadastro do plano novo não o traz. */
const NOME_PADRAO: Readonly<Record<string, string>> = {
  "05": "Despesa com pessoal",
  "06": "Despesas gerais e administrativas",
  "07": "Despesas comerciais e marketing",
  "11": "Distribuição de lucros",
  "12": "Imobilizado",
  "13": "Empréstimos e mútuos",
};

/** As linhas da DRE nova de uma fonte (uma empresa, com as colunas dela). */
function nosDaFonte(f: Fonte, tipos: readonly TipoDoPlano[]): { nos: NoV[]; final: Vetor } {
  const zeros = (): Vetor => Array.from({ length: f.largura }, () => 0);
  const L = (chave: string) => f.linha(chave) ?? zeros();
  const nome = (codigo: string, padrao: string) => tipos.find((t) => t.codigo === codigo)?.nome ?? NOME_PADRAO[codigo] ?? padrao;
  const parte = (chave: string, rotulo: string, extra: Partial<Parte> = {}): Parte => ({ chave, rotulo, v: L(chave), ...extra });

  // As partes de cada tipo, pelas linhas de hoje.
  const partes: Record<string, Parte[]> = {
    "01": [parte("REC", "Faturamento")],
    "02": [parte("IMP", "Imposto sem o benefício")],
    "03": [
      parte("BEN", "Benefício de ISS e PERSE", { dica: "Imposto teórico menos o imposto pago, rateado pelo faturamento de cada regional no trimestre." }),
      { chave: "CRED", rotulo: "Créditos de PIS e COFINS", v: zeros(), dica: "Ainda sem valor: a regra de distribuição será definida com a contabilidade." },
    ],
    "04": [parte("CO", "Custo operacional dos jobs")],
    "05": [parte("DPR", "Próprio da regional"), parte("DPG", "Rateado"), parte("PL", "Bonificação", { dica: "Hoje fica depois do lucro, em participação nos lucros." })],
    "06": [
      parte("CFR", "Custo fixo próprio da regional"),
      parte("CFG", "Custo fixo rateado"),
      parte("DAP", "Administrativa própria da regional"),
      parte("DAG", "Administrativa rateada"),
      parte("DT", "Trabalhista"),
    ],
    "07": [
      parte("DMP", "Marketing próprio da regional"),
      parte("DMG", "Marketing rateado"),
      parte("DCP", "Comercial próprio da regional"),
      parte("DCG", "Comercial rateado"),
      ...(f.linha("MK") ? [parte("MK", f.rotulo("MK") ?? "Makkna", { opcional: true })] : []),
    ],
    "08": [],
    "09": [parte("RF", "Receita financeira"), { chave: "JUROS", rotulo: "Juros", v: f.juros, dica: "Hoje ficam junto dos empréstimos, antes do lucro líquido." }],
    "10": [],
    "11": [],
    "12": [parte("IMOB", "Imobilizado"), ...(f.linha("DOC") ? [parte("DOC", f.rotulo("DOC") ?? "Investimento Doca", { opcional: true })] : [])],
    "13": [{ chave: "EMP", rotulo: "Empréstimos", v: menos(L("OUT"), f.juros) }],
  };

  // O que o de-para leva para outro tipo sai da linha de origem e entra no destino.
  const chegou: Record<string, Parte[]> = {};
  for (const m of f.movimentos) {
    const origemChave = m.deLinha === "OUT" ? (m.grupo === "DJ" ? "JUROS" : "EMP") : m.deLinha;
    const origem = Object.values(partes).flat().find((p) => p.chave === origemChave);
    const destino = partes[m.tipo];
    if (!origem || !destino || nulo(m.v)) continue;
    origem.v = menos(origem.v, m.v);
    const chave = `${m.tipo}.${m.subtipo ?? "sem"}`;
    const lista = (chegou[m.tipo] ??= []);
    const ja = lista.find((p) => p.chave === chave);
    if (ja) ja.v = somar(ja.v, m.v);
    else {
      lista.push({
        chave,
        rotulo: m.subtipo && m.nome ? `${m.tipo}.${m.subtipo} · ${m.nome}` : "Sem abertura no histórico",
        v: m.v,
        dica: "Lançado na planilha em outro grupo: no plano novo segue o código, com a divisão por regional da linha de origem.",
        opcional: true,
      });
    }
  }

  const total = (codigo: string) => [...partes[codigo], ...(chegou[codigo] ?? [])].reduce((s, p) => somar(s, p.v), zeros());
  const noDoTipo = (codigo: string, rotulo: string, dica: string | null = null): NoV => {
    const vindas = (chegou[codigo] ?? []).filter((p) => !nulo(p.v)).sort((a, b) => a.chave.localeCompare(b.chave));
    const proprias = partes[codigo].filter((p) => !p.opcional || !nulo(p.v));
    // Com uma parte só e nada vindo de fora, a linha não abre.
    const abre = proprias.length > 1 || vindas.length > 0;
    const filhos = abre ? [...proprias, ...vindas].map((p) => ({ chave: p.chave, rotulo: p.rotulo, v: p.v, estilo: "linha" as const, filhos: [], dica: p.dica ?? null })) : [];
    return { chave: `T${codigo}`, rotulo, v: total(codigo), estilo: "linha", filhos, dica };
  };
  const subtotal = (chave: string, rotulo: string, v: Vetor, estilo: NoV["estilo"] = "subtotal"): NoV => ({ chave, rotulo, v, estilo, filhos: [], dica: null });

  const nos: NoV[] = [];
  let acumulado = zeros();
  const entra = (n: NoV) => {
    acumulado = somar(acumulado, n.v);
    nos.push(n);
  };
  entra(noDoTipo("01", nome("01", "Faturamento")));
  entra(noDoTipo("02", nome("02", "Impostos sobre o faturamento"), "O imposto teórico de cada regional, pela alíquota do job, como hoje."));
  entra(noDoTipo("03", nome("03", "Benefícios fiscais"), "Hoje entra depois do lucro líquido; no plano novo, logo depois dos impostos."));
  nos.push(subtotal("FL", "Faturamento líquido", acumulado));
  entra(noDoTipo("04", nome("04", "Custo operacional")));
  nos.push(subtotal("LB", "Lucro bruto", acumulado));
  const sga = ["05", "06", "07"].map((c) => noDoTipo(c, `${c} · ${nome(c, c)}`));
  entra({ chave: "SGA", rotulo: "SG&A", v: sga.reduce((s, n) => somar(s, n.v), zeros()), estilo: "linha", filhos: sga, dica: "Não é tipo: é o total dos tipos 05, 06 e 07." });
  nos.push(subtotal("EBITDA", "EBITDA", acumulado));
  entra(noDoTipo("08", nome("08", "Depreciação e amortização"), "Sem valor até existir o inventário dos bens."));
  nos.push(subtotal("EBIT", "Resultado operacional (EBIT)", acumulado));
  entra(noDoTipo("09", nome("09", "Resultado financeiro")));
  nos.push(subtotal("LAIR", "Resultado antes do IR e da CSLL", acumulado));
  entra(noDoTipo("10", nome("10", "IR e CSLL"), "Vazio no histórico: o imposto pago da planilha fica todo em impostos sobre o faturamento."));
  nos.push(subtotal("LL", "Lucro líquido", acumulado));

  nos.push({ chave: "ABAIXO", rotulo: "Abaixo da DRE", v: zeros(), estilo: "titulo", filhos: [], dica: null });
  for (const codigo of ["11", "12", "13"]) {
    const n = noDoTipo(codigo, `${codigo} · ${nome(codigo, codigo)}`);
    // A distribuição de lucros não tem linha na visão por regional: só aparece se algo chegar nela.
    if (codigo === "11" && nulo(n.v) && n.filhos.length === 0) continue;
    entra(n);
  }
  if (f.linha("PERDA")) entra({ chave: "PERDA", rotulo: f.rotulo("PERDA") ?? "Perda", v: L("PERDA"), estilo: "linha", filhos: [], dica: null });
  if (f.temProjetos) {
    const filhos = ["PREC", "PIMP", "PCO", "PBEN"].map((c) => ({ chave: c, rotulo: f.rotulo(c) ?? c, v: L(c), estilo: "linha" as const, filhos: [], dica: null }));
    entra({ chave: "PROJ", rotulo: f.rotulo("PROJ") ?? "Projetos proprietários", v: L("PROJ"), estilo: "linha", filhos, dica: null });
  }
  nos.push(subtotal("LLI", "Lucro após investimento", acumulado, "final"));
  return { nos, final: acumulado };
}

/** A fonte de uma empresa com regional: as colunas são as regionais de hoje e, por último, "Sem regional". */
function fonteComRegional(
  empresa: EmpresaDoRegional,
  ano: number,
  trimestre: number | null,
  porGrupo: readonly AgregadoRegional[],
  porJobs: readonly AgregadoRegionalJobs[],
  rateio: readonly PercentualDoRateio[],
  remanejos: readonly RemanejoRegional[],
): { hoje: ResultadoPorRegional; fonte: Fonte } {
  const { sigla } = EMPRESAS_DO_REGIONAL.find((e) => e.empresa === empresa)!;
  const doRateio = rateio.filter((r) => r.empresa === empresa);
  const hoje = montarRegional(empresa, ano, trimestre, porGrupo, porJobs, doRateio);
  const largura = hoje.colunas.length + 1;
  /** Uma linha de um resultado (o de hoje ou o de um recorte) nas colunas de hoje. */
  const projetar = (r: ResultadoPorRegional, chave: string): Vetor | null => {
    const l = r.linhas.find((x) => x.chave === chave);
    if (!l) return null;
    const v: Vetor = Array.from({ length: largura }, () => 0);
    r.colunas.forEach((c, i) => {
      const k = hoje.colunas.indexOf(c);
      v[k >= 0 ? k : largura - 1] += centavos(l.regionais[i]);
    });
    v[largura - 1] += centavos(l.semRegional);
    return v;
  };
  /** O Resultado por regional só de um recorte das somas: a mesma regra de rateio, linha a linha. */
  const recorte = (linhas: readonly AgregadoRegional[]) => montarRegional(empresa, ano, trimestre, linhas, [], doRateio);

  const juros = projetar(recorte(porGrupo.filter((a) => a.grupo === "DJ")), "OUT") ?? Array.from({ length: largura }, () => 0);

  const porDestino = new Map<string, RemanejoRegional[]>();
  for (const r of remanejos) {
    if (r.sigla !== sigla) continue;
    const k = `${r.grupo}|${r.tipo}|${r.subtipo ?? ""}`;
    porDestino.set(k, [...(porDestino.get(k) ?? []), r]);
  }
  const movimentos: Movimento[] = [];
  for (const linhas of porDestino.values()) {
    const { grupo, tipo, subtipo, nome } = linhas[0];
    const r = recorte(
      linhas.map((x) => ({
        sigla: x.sigla, grupo: x.grupo, trimestre: x.trimestre, aba: x.aba, regional: x.regional, todas: x.todas,
        peloJob: false, regionalDoJob: null, credito: x.credito, debito: x.debito, teorico: 0,
      })),
    );
    for (const l of r.linhas) {
      if (l.tipo !== "linha") continue;
      const v = projetar(r, l.chave);
      if (v && !nulo(v)) movimentos.push({ deLinha: l.chave, grupo, tipo, subtipo, nome, v });
    }
  }

  return {
    hoje,
    fonte: {
      largura,
      linha: (chave) => projetar(hoje, chave),
      rotulo: (chave) => hoje.linhas.find((l) => l.chave === chave)?.rotulo ?? null,
      juros,
      movimentos,
      temProjetos: hoje.temProjetos,
    },
  };
}

/** A fonte da Hitlab ou da Ventura: uma coluna só, sem rateio. Nula quando a empresa não tem valor no período. */
function fonteSemRegional(
  empresa: "Hitlab" | "Ventura",
  trimestre: number | null,
  porGrupo: readonly AgregadoRegional[],
  remanejos: readonly RemanejoRegional[],
): Fonte | null {
  const { sigla } = EMPRESAS_SEM_REGIONAL.find((e) => e.empresa === empresa)!;
  const hoje = montarSemRegional(empresa, trimestre, porGrupo);
  if (!Object.values(hoje.linhas).some((x) => x !== 0) && hoje.servicos.size === 0) return null;
  const deOutraEmpresa = new Set(Object.entries(CONTAS_PROPRIAS).flatMap(([dona, abas]) => (dona === empresa ? [] : (abas ?? []))));
  const doPeriodo = <T extends { sigla: string; aba: string; trimestre: number }>(a: T) =>
    a.sigla === sigla && !deOutraEmpresa.has(a.aba) && (trimestre === null || a.trimestre === trimestre);
  const juros = porGrupo.filter((a) => doPeriodo(a) && a.grupo === "DJ").reduce((s, a) => s + centavos(a.credito - a.debito), 0);
  const porDestino = new Map<string, Movimento>();
  for (const r of remanejos) {
    const deLinha = LINHA_DO_GRUPO_SEM_REGIONAL[r.grupo];
    if (!doPeriodo(r) || !deLinha) continue;
    const k = `${r.grupo}|${r.tipo}|${r.subtipo ?? ""}`;
    const m = porDestino.get(k) ?? { deLinha, grupo: r.grupo, tipo: r.tipo, subtipo: r.subtipo, nome: r.nome, v: [0] };
    m.v = [m.v[0] + centavos(r.credito - r.debito)];
    porDestino.set(k, m);
  }
  const ROTULOS: Readonly<Record<string, string>> = { PERDA: "Perda (FitDance)", DOC: "Investimento Doca", MK: "Makkna" };
  return {
    largura: 1,
    // A Hitlab e a Ventura não têm perda, Doca nem Makkna: essas linhas não existem na fonte.
    linha: (chave) => (chave in ROTULOS || !(chave in hoje.linhas) ? null : [centavos(hoje.linhas[chave])]),
    rotulo: () => null,
    juros: [juros],
    movimentos: [...porDestino.values()],
    temProjetos: false,
  };
}

/** Junta árvores de fontes diferentes, já nas mesmas colunas: soma os nós de mesma chave, na ordem em que aparecem. */
function fundir(arvores: NoV[][]): NoV[] {
  const ordem: NoV[] = [];
  for (const nos of arvores) {
    nos.forEach((n, i) => {
      if (ordem.some((o) => o.chave === n.chave)) return;
      const proxima = nos.slice(i + 1).find((p) => ordem.some((o) => o.chave === p.chave));
      const posicao = proxima ? ordem.findIndex((o) => o.chave === proxima.chave) : ordem.length;
      ordem.splice(posicao, 0, n);
    });
  }
  return ordem.map((modelo) => {
    const iguais = arvores.flatMap((nos) => nos.filter((n) => n.chave === modelo.chave));
    return {
      ...modelo,
      v: iguais.reduce((s, n) => somar(s, n.v), modelo.v.map(() => 0)),
      filhos: fundir(iguais.map((n) => n.filhos)),
    };
  });
}

const emColunas = (nos: NoV[], valores: (v: Vetor) => (number | null)[]): NoEmColunas[] =>
  nos.map((n) => ({
    chave: n.chave,
    rotulo: n.rotulo,
    valores: valores(n.v),
    estilo: n.estilo,
    filhos: emColunas(n.filhos, valores),
    dica: n.dica,
    novo: false,
    semAbertura: n.chave.endsWith(".sem"),
  }));

export type RegionalNoPlanoNovo = {
  /** O Resultado por regional de hoje, da mesma empresa e do mesmo período. */
  hoje: ResultadoPorRegional;
  /** Os nomes das colunas: as regionais, "Sem regional" (se houver) e "Total". */
  colunas: string[];
  nos: NoEmColunas[];
  /** O lucro após investimento de cada coluna é o mesmo do plano atual. */
  fecha: boolean;
};

/** O Resultado por regional de uma empresa pelo plano novo. */
export function montarRegionalPlanoNovo(
  empresa: EmpresaDoRegional,
  ano: number,
  trimestre: number | null,
  porGrupo: readonly AgregadoRegional[],
  porJobs: readonly AgregadoRegionalJobs[],
  rateio: readonly PercentualDoRateio[],
  remanejos: readonly RemanejoRegional[],
  tipos: readonly TipoDoPlano[],
): RegionalNoPlanoNovo {
  const { hoje, fonte } = fonteComRegional(empresa, ano, trimestre, porGrupo, porJobs, rateio, remanejos);
  const { nos, final } = nosDaFonte(fonte, tipos);
  const n = hoje.colunas.length;
  // "Sem regional" aparece se a tela de hoje mostra, ou se algum remanejo caiu nela.
  const temSem = hoje.temSemRegional || fonte.movimentos.some((m) => m.v[n] !== 0);
  const valores = (v: Vetor) => {
    const regionais = v.slice(0, n).map((c) => c / 100);
    const total = v.reduce((s, c) => s + c, 0) / 100;
    return temSem ? [...regionais, v[n] / 100, total] : [...regionais, total];
  };
  const lli = hoje.linhas.find((l) => l.chave === "LLI");
  const fecha =
    !!lli &&
    hoje.colunas.every((_, i) => centavos(lli.regionais[i]) === final[i]) &&
    centavos(lli.semRegional) === final[n] &&
    centavos(lli.total) === final.reduce((s, c) => s + c, 0);
  return { hoje, colunas: [...hoje.colunas, ...(temSem ? ["Sem regional"] : []), "Total"], nos: emColunas(nos, valores), fecha };
}

export type FechamentoNoPlanoNovo = {
  /** A consolidada por regional de hoje, do mesmo período: dela vêm as colunas. */
  hoje: ResultadoDoFechamento;
  /** Um valor por coluna de `hoje.colunas` (o Total por último). */
  nos: NoEmColunas[];
  fecha: boolean;
};

/** A consolidada por regional (as regionais da California e da CCH, a Hitlab e a Ventura) pelo plano novo. */
export function montarFechamentoPlanoNovo(
  ano: number,
  trimestre: number | null,
  porGrupo: readonly AgregadoRegional[],
  porJobs: readonly AgregadoRegionalJobs[],
  rateio: readonly PercentualDoRateio[],
  remanejos: readonly RemanejoRegional[],
  tipos: readonly TipoDoPlano[],
): FechamentoNoPlanoNovo {
  const hoje = montarFechamento(ano, trimestre, porGrupo, porJobs, rateio);
  const colunas = hoje.colunas.filter((c) => c.empresa !== null);
  const largura = colunas.length;
  const arvores: NoV[][] = [];
  /** Leva as árvores de uma fonte para as colunas da consolidada: `indice(k)` é a coluna da consolidada do k-ésimo valor da fonte. */
  const levar = (nos: NoV[], indice: (k: number) => number): NoV[] =>
    nos.map((n) => {
      const v: Vetor = Array.from({ length: largura }, () => 0);
      n.v.forEach((c, k) => {
        const i = indice(k);
        if (i >= 0) v[i] += c;
      });
      return { ...n, v, filhos: levar(n.filhos, indice) };
    });

  for (const { empresa } of EMPRESAS_DO_REGIONAL) {
    const { hoje: r, fonte } = fonteComRegional(empresa, ano, trimestre, porGrupo, porJobs, rateio, remanejos);
    const { nos } = nosDaFonte(fonte, tipos);
    const sem = colunas.findIndex((c) => c.empresa === empresa && c.rotulo.startsWith("Sem regional"));
    arvores.push(levar(nos, (k) => (k < r.colunas.length ? colunas.findIndex((c) => c.chave === `${empresa}|${r.colunas[k]}`) : sem)));
  }
  for (const { empresa } of EMPRESAS_SEM_REGIONAL) {
    const fonte = fonteSemRegional(empresa, trimestre, porGrupo, remanejos);
    const i = colunas.findIndex((c) => c.empresa === empresa);
    if (!fonte || i < 0) continue;
    arvores.push(levar(nosDaFonte(fonte, tipos).nos, () => i));
  }

  const nos = fundir(arvores);
  const comTotal = (v: Vetor) => [...v.map((c) => c / 100), v.reduce((s, c) => s + c, 0) / 100];
  const lliNova = nos.find((n) => n.chave === "LLI")?.v ?? [];
  const lliHoje = hoje.linhas.find((l) => l.chave === "LLI")?.valores ?? [];
  const fecha = colunas.length > 0 && colunas.every((_, i) => centavos(lliHoje[i] ?? 0) === (lliNova[i] ?? 0));
  return { hoje, nos: emColunas(nos, comTotal), fecha };
}
