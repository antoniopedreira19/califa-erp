/**
 * A DRE do histórico pelo plano de contas NOVO (decisão 304, entrega 3): os
 * mesmos lançamentos da DRE por empresa (`dre.ts`), levados ao plano novo pelo
 * de-para da planilha (Grupo + Cod → tipo e subtipo).
 *
 * No plano novo o tipo é a linha da DRE gerencial, então a DRE sai direto do
 * cadastro: cada tipo é uma linha, que abre nos subtipos; o SG&A é o total dos
 * três tipos `sga_*`; os tipos `abaixo_da_dre` ficam depois do lucro líquido.
 *
 * As regras:
 *   - entram as mesmas linhas da DRE de hoje: a sigla da empresa, os grupos
 *     que a DRE da empresa tem e as contas que não são próprias de outra;
 *   - o efeito de cada linha no resultado é crédito − débito, que é o que a
 *     DRE de hoje soma em todos os grupos (a receita positiva, o custo
 *     negativo). A despesa aparece positiva na linha e subtrai no subtotal;
 *   - o destino vem do de-para: o subtipo; ou, na receita de job, o subtipo
 *     do serviço do job; ou só o total do tipo, quando não há subtipo que
 *     sirva (o custo tributário do histórico, que não diz qual é o imposto).
 *     O que fica só no total aparece numa linha "Sem abertura no histórico";
 *   - o par que a planilha passe a usar e ainda não esteja no de-para entra
 *     no total do tipo do grupo dele e é devolvido em `semDePara`;
 *   - as linhas da coluna Jobs (empréstimos entre empresas, perda) e os
 *     grupos sem tipo no plano novo ficam abaixo da DRE, como hoje.
 * Por construção, o "Reinvestimento no caixa" é o mesmo nos dois planos; a
 * conferência compara com a DRE de hoje, lida pela função de sempre.
 */
import type { LinhaDreDoPlanoNovo, PlanoDeparaPlanilha, PlanoNovoSubtipo, PlanoNovoTipo } from "@/lib/types";
import { TIPO_NOVO_DO_GRUPO } from "../financeiro/plano-novo";
import { CONTAS_PROPRIAS, EMPRESAS_DA_DRE, MODELOS_DA_DRE, type EmpresaDaDre, type LinhaDaDre } from "./dre";

/** A soma de crédito e débito por sigla, grupo, Cod normalizado, serviço do job, trimestre e conta, num ano. */
export type AgregadoPorSubcodigo = {
  sigla: string;
  grupo: string;
  /** Minúsculo, sem espaço nas pontas; vazio é "". */
  cod: string;
  /** O serviço do job da linha (só no grupo REC); nulo sem job ou sem serviço. */
  servico: string | null;
  trimestre: number;
  aba: string;
  credito: number;
  debito: number;
};

type Q = [number, number, number, number];

export type NoDaDreNova = {
  chave: string;
  rotulo: string;
  /** Do 1º ao 4º trimestre, em reais. */
  trimestres: Q;
  ano: number;
  estilo: "linha" | "subtotal" | "titulo" | "final";
  filhos: NoDaDreNova[];
  dica: string | null;
  /** Subtipo que não existe no plano atual. */
  novo: boolean;
  /** O que soma no tipo sem cair em nenhum subtipo. */
  semAbertura: boolean;
};

export type LinhaDaConferencia = { rotulo: string; trimestres: Q; ano: number; forte: boolean };

export type DreDoPlanoNovo = {
  nos: NoDaDreNova[];
  /** Do lucro líquido de hoje ao do plano novo, e o reinvestimento no caixa dos dois. Vazia sem a DRE de hoje. */
  conferencia: LinhaDaConferencia[];
  /** O reinvestimento no caixa é o mesmo nos dois planos, trimestre a trimestre. */
  fecha: boolean;
  /** Os pares Grupo + Cod com valor no ano e sem linha no de-para. */
  semDePara: { grupo: string; cod: string; valor: number }[];
};

export type PlanoParaADre = {
  tipos: Pick<PlanoNovoTipo, "id" | "codigo" | "nome" | "linha_dre" | "nota">[];
  subtipos: Pick<PlanoNovoSubtipo, "id" | "tipo_id" | "codigo" | "nome" | "novo" | "nota">[];
  depara: Pick<PlanoDeparaPlanilha, "grupo" | "cod" | "subtipo_novo_id" | "tipo_novo_id" | "como">[];
};

/** As linhas em que o valor aparece positivo e subtrai no subtotal. */
const DESPESA: ReadonlySet<LinhaDreDoPlanoNovo> = new Set<LinhaDreDoPlanoNovo>([
  "impostos_faturamento",
  "custo_operacional",
  "sga_pessoal",
  "sga_gerais",
  "sga_comercial",
  "depreciacao_amortizacao",
  "ir_csll",
]);

const SINAL_NO_ROTULO: Partial<Record<LinhaDreDoPlanoNovo, string>> = {
  faturamento: "(+) ",
  impostos_faturamento: "(−) ",
  beneficios_fiscais: "(+) ",
  custo_operacional: "(−) ",
  depreciacao_amortizacao: "(−) ",
  resultado_financeiro: "(±) ",
  ir_csll: "(−) ",
};

/** Os blocos da DRE nova, na ordem: as linhas de cada um e o subtotal que fecha o bloco. */
const BLOCOS: readonly { linhas: readonly LinhaDreDoPlanoNovo[]; sga?: true; subtotal: [chave: string, rotulo: string] }[] = [
  { linhas: ["faturamento", "impostos_faturamento", "beneficios_fiscais"], subtotal: ["FL", "Faturamento líquido"] },
  { linhas: ["custo_operacional"], subtotal: ["LB", "Lucro bruto"] },
  { linhas: ["sga_pessoal", "sga_gerais", "sga_comercial"], sga: true, subtotal: ["EBITDA", "EBITDA"] },
  { linhas: ["depreciacao_amortizacao"], subtotal: ["EBIT", "Resultado operacional (EBIT)"] },
  { linhas: ["resultado_financeiro"], subtotal: ["LAIR", "Resultado antes do IR e da CSLL"] },
  { linhas: ["ir_csll"], subtotal: ["LL", "Lucro líquido"] },
];

const zero = (): Q => [0, 0, 0, 0];
const mais = (a: Q, b: Q): Q => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
const vezes = (a: Q, k: number): Q => [a[0] * k || 0, a[1] * k || 0, a[2] * k || 0, a[3] * k || 0];
const nulo = (a: Q) => a.every((v) => v === 0);
const reais = (c: Q): Q => [c[0] / 100, c[1] / 100, c[2] / 100, c[3] / 100];
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const porCodigo = <T extends { codigo: string }>(a: T, b: T) => a.codigo.localeCompare(b.codigo);

function no(chave: string, rotulo: string, centavos: Q, extra: Partial<Omit<NoDaDreNova, "chave" | "rotulo" | "trimestres" | "ano">> = {}): NoDaDreNova {
  return {
    chave,
    rotulo,
    trimestres: reais(centavos),
    ano: centavos.reduce((s, v) => s + v, 0) / 100,
    estilo: "linha",
    filhos: [],
    dica: null,
    novo: false,
    semAbertura: false,
    ...extra,
  };
}

/**
 * A DRE de uma empresa num ano pelo plano novo. `linhasDeHoje` é a DRE do
 * plano atual da mesma empresa e do mesmo ano (`montarDre`): dela vêm as
 * linhas da coluna Jobs e os números da conferência.
 */
export function montarDrePlanoNovo(
  empresa: EmpresaDaDre,
  porSubcodigo: readonly AgregadoPorSubcodigo[],
  plano: PlanoParaADre,
  linhasDeHoje: readonly LinhaDaDre[],
): DreDoPlanoNovo {
  const sigla = EMPRESAS_DA_DRE.find((e) => e.empresa === empresa)!.sigla;
  const deOutraEmpresa = new Set(Object.entries(CONTAS_PROPRIAS).flatMap(([dona, abas]) => (dona === empresa ? [] : (abas ?? []))));

  // Os grupos que a DRE de hoje desta empresa soma, e se a linha fica antes do lucro líquido.
  const gruposDeHoje = new Map<string, { rotulo: string; acima: boolean }>();
  let passouDoLL = false;
  for (const item of MODELOS_DA_DRE[empresa]) {
    if (item.tipo === "subtotal") {
      if (item.chave === "LL") passouDoLL = true;
      continue;
    }
    if ("grupo" in item.origem && !gruposDeHoje.has(item.origem.grupo)) {
      gruposDeHoje.set(item.origem.grupo, { rotulo: item.rotulo.replace(/^\([+−]\)\s*/, ""), acima: !passouDoLL });
    }
  }

  const tipoPorId = new Map(plano.tipos.map((t) => [t.id, t]));
  const tipoPorCodigo = new Map(plano.tipos.map((t) => [t.codigo, t]));
  const subPorId = new Map(plano.subtipos.map((s) => [s.id, s]));
  const parDoDePara = new Map(plano.depara.map((p) => [`${p.grupo}|${p.cod}`, p]));
  const subtipoDoServico = (tipoId: string, servico: string) => {
    const fim = `· ${semAcento(servico)}`;
    return plano.subtipos.find((s) => s.tipo_id === tipoId && semAcento(s.nome).endsWith(fim)) ?? null;
  };

  // O efeito (crédito − débito, em centavos) por tipo, por subtipo e por grupo sem tipo.
  const doTipo = new Map<string, Q>();
  const doSubtipo = new Map<string, Q>();
  const semTipo = new Map<string, Q>();
  const desce = new Map<string, Q>(); // hoje no resultado, no plano novo abaixo da DRE (pela chave do destino)
  const sobe = new Map<string, Q>(); // hoje abaixo do lucro líquido, no plano novo no resultado (pelo grupo)
  const semDePara = new Map<string, { grupo: string; cod: string; centavos: number }>();
  const somar = (mapa: Map<string, Q>, chave: string, t: number, v: number) => {
    const q = mapa.get(chave) ?? zero();
    q[t] += v;
    mapa.set(chave, q);
  };

  for (const a of porSubcodigo) {
    const hoje = gruposDeHoje.get(a.grupo);
    if (a.sigla !== sigla || !hoje || deOutraEmpresa.has(a.aba) || a.trimestre < 1 || a.trimestre > 4) continue;
    const t = a.trimestre - 1;
    const efeito = Math.round(a.credito * 100) - Math.round(a.debito * 100);
    if (efeito === 0) continue;

    const par = parDoDePara.get(`${a.grupo}|${a.cod}`);
    const tipo = par ? tipoPorId.get(par.tipo_novo_id) : tipoPorCodigo.get(TIPO_NOVO_DO_GRUPO[a.grupo] ?? "");
    let subtipoId: string | null = null;
    if (par && tipo) {
      if (par.como === "servico") subtipoId = a.servico ? (subtipoDoServico(tipo.id, a.servico)?.id ?? null) : null;
      else subtipoId = par.subtipo_novo_id && subPorId.has(par.subtipo_novo_id) ? par.subtipo_novo_id : null;
    }
    if (!par) {
      const k = `${a.grupo}|${a.cod}`;
      const s = semDePara.get(k) ?? { grupo: a.grupo, cod: a.cod, centavos: 0 };
      s.centavos += efeito;
      semDePara.set(k, s);
    }

    if (tipo) {
      somar(doTipo, tipo.id, t, efeito);
      if (subtipoId) somar(doSubtipo, subtipoId, t, efeito);
    } else {
      somar(semTipo, a.grupo, t, efeito);
    }
    const novoAcima = !!tipo && tipo.linha_dre !== "abaixo_da_dre";
    if (hoje.acima && !novoAcima) somar(desce, tipo ? `T${tipo.codigo}` : `G${a.grupo}`, t, efeito);
    if (!hoje.acima && novoAcima) somar(sobe, a.grupo, t, efeito);
  }

  const noDoTipo = (tipo: PlanoParaADre["tipos"][number], rotulo: string): NoDaDreNova => {
    const sinal = DESPESA.has(tipo.linha_dre) ? -1 : 1;
    const total = doTipo.get(tipo.id) ?? zero();
    let abertos = zero();
    const filhos = plano.subtipos
      .filter((s) => s.tipo_id === tipo.id)
      .sort(porCodigo)
      .map((s) => {
        const v = doSubtipo.get(s.id) ?? zero();
        abertos = mais(abertos, v);
        return no(`${tipo.codigo}.${s.codigo}`, `${tipo.codigo}.${s.codigo} · ${s.nome}`, vezes(v, sinal), { novo: s.novo, dica: s.nota });
      });
    const resto = mais(total, vezes(abertos, -1));
    if (!nulo(resto)) {
      filhos.push(
        no(`${tipo.codigo}.sem`, "Sem abertura no histórico", vezes(resto, sinal), {
          semAbertura: true,
          dica: "O que a planilha lançou neste tipo sem dizer o subtipo. Soma no total, sem abrir.",
        }),
      );
    }
    return no(`T${tipo.codigo}`, rotulo, vezes(total, sinal), { filhos, dica: tipo.nota });
  };

  const tipos = [...plano.tipos].sort(porCodigo);
  const nos: NoDaDreNova[] = [];
  let acumulado = zero();
  for (const bloco of BLOCOS) {
    const doBloco = tipos.filter((t) => bloco.linhas.includes(t.linha_dre));
    for (const t of doBloco) acumulado = mais(acumulado, doTipo.get(t.id) ?? zero());
    if (bloco.sga) {
      const filhos = doBloco.map((t) => noDoTipo(t, `${t.codigo} · ${t.nome}`));
      const total = doBloco.reduce((s, t) => mais(s, doTipo.get(t.id) ?? zero()), zero());
      nos.push(
        no("SGA", "(−) SG&A", vezes(total, -1), {
          filhos,
          dica: `Não é tipo: é o total dos tipos ${doBloco.map((t) => t.codigo).join(", ")}.`,
        }),
      );
    } else {
      for (const t of doBloco) nos.push(noDoTipo(t, `${SINAL_NO_ROTULO[t.linha_dre] ?? ""}${t.nome}`));
    }
    nos.push(no(bloco.subtotal[0], bloco.subtotal[1], acumulado, { estilo: "subtotal" }));
  }
  const lucroLiquido = acumulado;

  nos.push(no("ABAIXO", "Abaixo da DRE", zero(), { estilo: "titulo" }));
  for (const t of tipos.filter((x) => x.linha_dre === "abaixo_da_dre")) {
    acumulado = mais(acumulado, doTipo.get(t.id) ?? zero());
    nos.push(noDoTipo(t, `${t.codigo} · ${t.nome}`));
  }
  // As linhas da coluna Jobs, como hoje.
  for (const l of linhasDeHoje) {
    if (l.subtotal || !l.chave.startsWith("J-")) continue;
    const c = l.trimestres.map((v) => Math.round(v * 100)) as Q;
    acumulado = mais(acumulado, c);
    nos.push(no(l.chave, l.rotulo, c, { dica: l.origem }));
  }
  // Os grupos sem tipo no plano novo, com o nome de hoje.
  for (const [grupo, q] of semTipo) {
    acumulado = mais(acumulado, q);
    nos.push(no(`G${grupo}`, gruposDeHoje.get(grupo)!.rotulo, q, { dica: "Grupo da planilha sem tipo no plano novo: fica como na DRE de hoje." }));
  }
  nos.push(no("CAIXA", "Reinvestimento no caixa", acumulado, { estilo: "final" }));

  // A conferência com a DRE de hoje.
  const deHoje = (chave: string) => {
    const l = linhasDeHoje.find((x) => x.chave === chave);
    return l ? (l.trimestres.map((v) => Math.round(v * 100)) as Q) : null;
  };
  const llHoje = deHoje("LL");
  const reinvHoje = deHoje("REINV");
  const conferencia: LinhaDaConferencia[] = [];
  const linha = (rotulo: string, q: Q, forte = false) => {
    const n = no("", rotulo, q);
    conferencia.push({ rotulo, trimestres: n.trimestres, ano: n.ano, forte });
  };
  if (llHoje && reinvHoje) {
    linha("Lucro líquido na DRE de hoje", llHoje);
    for (const [chave, q] of [...desce].sort(([a], [b]) => a.localeCompare(b))) {
      const nome = chave.startsWith("T") ? (tipoPorCodigo.get(chave.slice(1))?.nome ?? chave) : gruposDeHoje.get(chave.slice(1))!.rotulo;
      linha(`${nome}: sai do resultado e fica abaixo da DRE`, vezes(q, -1));
    }
    for (const [grupo, q] of sobe) linha(`${gruposDeHoje.get(grupo)!.rotulo}: entra no resultado`, q);
    linha("Lucro líquido na DRE nova", lucroLiquido, true);
    linha("Reinvestimento no caixa na DRE de hoje", reinvHoje);
    linha("Reinvestimento no caixa na DRE nova", acumulado, true);
  }

  return {
    nos,
    conferencia,
    fecha: !!reinvHoje && reinvHoje.every((v, i) => v === acumulado[i]),
    semDePara: [...semDePara.values()]
      .filter((s) => s.centavos !== 0)
      .map((s) => ({ grupo: s.grupo, cod: s.cod, valor: s.centavos / 100 }))
      .sort((a, b) => a.grupo.localeCompare(b.grupo) || a.cod.localeCompare(b.cod)),
  };
}
