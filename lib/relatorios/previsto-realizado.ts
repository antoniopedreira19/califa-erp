/**
 * As contas do Previsto x Realizado (decisão 317), sem React e sem banco.
 *
 * O banco entrega o ano já somado por mês, categoria, empresa e regional; aqui
 * ele vira a grade que a tela mostra, com o filtro de empresa e regional e as
 * somas de grupo, acumulado e resultado.
 */
import type { PlanoNovoSubtipo, PlanoNovoTipo } from "@/lib/types";

export type Natureza = "receita" | "despesa";
export type Lado = "entrada" | "saida";

export type Categoria = {
  /** `<subtipo>|<lado>`; a "A classificar" é `<tipo>|<lado>|ac`. */
  id: string;
  subtipoId: string | null;
  tipoId: string;
  lado: Lado;
  nome: string;
  natureza: Natureza;
  /** A abertura dentro do grupo ("Faturamento de jobs"); nula quando a categoria fica direto no grupo. */
  subgrupo: string | null;
};
export type Grupo = { id: string; nome: string; natureza: Natureza; categorias: Categoria[] };
export type Plano = Grupo[];

export type Celula = { previsto: number; realizado: number; realizar: number; atraso: number };
export const VAZIA: Celula = { previsto: 0, realizado: 0, realizar: 0, atraso: 0 };

/** Uma linha que o banco devolve (`previsto_realizado_do_ano`). */
export type LinhaDoAno = {
  mes: string;
  subtipo_id: string | null;
  tipo_id: string | null;
  lado: Lado;
  empresa_id: string | null;
  regional_id: string | null;
  realizado: number;
  realizar: number;
  atraso: number;
};
export type ValorDoOrcamento = {
  mes: string;
  subtipo_id: string;
  lado: Lado;
  empresa_id: string | null;
  regional_id: string | null;
  valor: number;
};

export const SEM_CATEGORIA = "sem";
/** Mútuo interno: fica fora do relatório. */
const MUTUO_INTERNO = { tipo: "13", subtipo: "998" };

export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const MES3 = MESES.map((m) => m.slice(0, 3));
/** "2026-12-01", como o banco guarda o mês. */
export const chaveMes = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, "0")}-01`;

export const idDaCategoria = (l: { subtipo_id: string | null; tipo_id: string | null; lado: Lado }) =>
  l.subtipo_id ? `${l.subtipo_id}|${l.lado}` : l.tipo_id ? `${l.tipo_id}|${l.lado}|ac` : SEM_CATEGORIA;

/** Os grupos dos dois lados, na ordem do plano. O subtipo "ambos" aparece em Receitas e em Despesas. */
export function montarPlano(
  tipos: Pick<PlanoNovoTipo, "id" | "codigo" | "nome">[],
  subtipos: Pick<PlanoNovoSubtipo, "id" | "tipo_id" | "codigo" | "nome" | "subgrupo" | "natureza">[],
): Plano {
  const ordenados = [...tipos].sort((a, b) => a.codigo.localeCompare(b.codigo));
  const plano: Plano = [];
  for (const lado of ["entrada", "saida"] as const) {
    const natureza: Natureza = lado === "entrada" ? "receita" : "despesa";
    for (const t of ordenados) {
      const doLado = subtipos
        .filter((s) => s.tipo_id === t.id && (s.natureza === lado || s.natureza === "ambos"))
        .filter((s) => !(t.codigo === MUTUO_INTERNO.tipo && s.codigo === MUTUO_INTERNO.subtipo));
      if (!doLado.length) continue;
      const temSubgrupo = doLado.some((s) => s.subgrupo);
      // Primeiro o subgrupo; depois os projetos proprietários; por fim o resto.
      const ordem = (s: (typeof doLado)[number]) => (s.subgrupo ? 0 : temSubgrupo && /propriet/i.test(s.nome) ? 1 : 2);
      doLado.sort((a, b) => ordem(a) - ordem(b) || a.codigo.localeCompare(b.codigo));
      plano.push({
        id: `${t.id}|${lado}`,
        nome: t.nome,
        natureza,
        categorias: [
          ...doLado.map((s) => ({
            id: `${s.id}|${lado}`,
            subtipoId: s.id,
            tipoId: t.id,
            lado,
            nome: s.subgrupo ? s.nome.replace(/^Receita de job · /, "") : s.nome,
            natureza,
            subgrupo: s.subgrupo,
          })),
          { id: `${t.id}|${lado}|ac`, subtipoId: null, tipoId: t.id, lado, nome: "A classificar", natureza, subgrupo: null },
        ],
      });
    }
  }
  return plano;
}

// ---------------------------------------------------------------------------
// O filtro de empresa e regional
// ---------------------------------------------------------------------------

/** Vazio é "todas". */
export type Filtro = { empresas: string[]; regionais: string[] };
/** Por empresa, a fração de cada regional dela no ano. */
export type Rateio = Record<string, Record<string, number>>;

/**
 * Quanto do valor cabe no filtro, de 0 a 1. O que é da empresa inteira (sem
 * regional) entra na regional pelo rateio do ano; o que é do grupo todo (sem
 * empresa) só aparece sem filtro.
 */
export function parteNoFiltro(empresaId: string | null, regionalId: string | null, f: Filtro, rateio: Rateio): number {
  if (f.empresas.length && (!empresaId || !f.empresas.includes(empresaId))) return 0;
  if (!f.regionais.length) return 1;
  if (regionalId) return f.regionais.includes(regionalId) ? 1 : 0;
  if (!empresaId) return 0;
  const partes = rateio[empresaId] ?? {};
  return f.regionais.reduce((s, r) => s + (partes[r] ?? 0), 0);
}

/**
 * O rateio do ano; sem o do ano, o do último ano anterior. A empresa sem
 * rateio nenhum e com uma regional só (Hitlab, Ventura) vai toda para ela.
 */
export function montarRateio(
  linhas: { empresa_id: string; regional_id: string; ano_vigencia: number; percentual: number }[],
  regionais: { id: string; empresa_id: string | null }[],
  ano: number,
): Rateio {
  const r: Rateio = {};
  for (const empresa of new Set(regionais.map((x) => x.empresa_id).filter((e): e is string => e !== null))) {
    const delas = linhas.filter((l) => l.empresa_id === empresa && l.ano_vigencia <= ano);
    const vigente = Math.max(...delas.map((l) => l.ano_vigencia));
    const doAno = delas.filter((l) => l.ano_vigencia === vigente);
    const unicas = regionais.filter((x) => x.empresa_id === empresa);
    if (doAno.length) r[empresa] = Object.fromEntries(doAno.map((l) => [l.regional_id, l.percentual / 100]));
    else if (unicas.length === 1) r[empresa] = { [unicas[0].id]: 1 };
  }
  return r;
}

// ---------------------------------------------------------------------------
// A grade
// ---------------------------------------------------------------------------

export type Tabela = Map<string, Map<string, Celula>>;

export function montarTabela(linhas: LinhaDoAno[], orcamento: ValorDoOrcamento[], filtro: Filtro, rateio: Rateio): Tabela {
  const t: Tabela = new Map();
  const em = (cat: string, mes: string) => {
    let porMes = t.get(cat);
    if (!porMes) t.set(cat, (porMes = new Map()));
    let c = porMes.get(mes);
    if (!c) porMes.set(mes, (c = { ...VAZIA }));
    return c;
  };
  for (const l of linhas) {
    const p = parteNoFiltro(l.empresa_id, l.regional_id, filtro, rateio);
    if (!p) continue;
    const cat = idDaCategoria(l);
    // Sem categoria, o dinheiro entra com o sinal dele: soma direto no resultado.
    const s = cat === SEM_CATEGORIA && l.lado === "saida" ? -p : p;
    const c = em(cat, l.mes);
    c.realizado += s * l.realizado;
    c.realizar += s * l.realizar;
    c.atraso += s * l.atraso;
  }
  for (const v of orcamento) {
    const p = parteNoFiltro(v.empresa_id, v.regional_id, filtro, rateio);
    if (p) em(`${v.subtipo_id}|${v.lado}`, v.mes).previsto += p * v.valor;
  }
  // Centavos só no fim: arredondar cada pedaço perderia dinheiro no rateio.
  for (const porMes of t.values())
    for (const c of porMes.values()) for (const k of Object.keys(c) as (keyof Celula)[]) c[k] = Math.round(c[k] * 100) / 100;
  return t;
}

export const somar = (a: Celula, b: Celula, sinal = 1): Celula => ({
  previsto: a.previsto + sinal * b.previsto,
  realizado: a.realizado + sinal * b.realizado,
  realizar: a.realizar + sinal * b.realizar,
  atraso: a.atraso + sinal * b.atraso,
});
export function celula(t: Tabela, categoria: string, meses: string[]): Celula {
  const porMes = t.get(categoria);
  return porMes ? meses.reduce((r, m) => (porMes.has(m) ? somar(r, porMes.get(m)!) : r), VAZIA) : VAZIA;
}
export const celulaDe = (t: Tabela, categorias: Categoria[], meses: string[]): Celula =>
  categorias.reduce((r, c) => somar(r, celula(t, c.id, meses)), VAZIA);

/** Receitas menos despesas, mais o que está sem categoria (que já vem com o sinal). */
export const resultado = (t: Tabela, plano: Plano, meses: string[]): Celula =>
  plano.reduce((r, g) => somar(r, celulaDe(t, g.categorias, meses), g.natureza === "receita" ? 1 : -1), celula(t, SEM_CATEGORIA, meses));

export const tendencia = (c: Celula) => c.realizado + c.realizar;
export const diferenca = (c: Celula) => tendencia(c) - c.previsto;
export const percentual = (c: Celula) => (Math.abs(c.previsto) < 0.005 ? null : (diferenca(c) / Math.abs(c.previsto)) * 100);
export const temMovimento = (c: Celula) => [c.realizado, c.realizar, c.atraso].some((v) => Math.abs(v) >= 0.005);

export const formatar = (n: number, casas = 2) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }).replace("-", "−");
/** Azul ajuda o caixa; vermelho prejudica. */
export function corDaDiferenca(d: number, natureza: Natureza): string {
  if (Math.abs(d) < 0.005) return "text-muted-foreground";
  return d > 0 === (natureza === "receita") ? "text-[#1d4ed8]" : "text-red-600";
}

/** Um título do painel (`previsto_realizado_titulos`). */
export type TituloDoPainel = {
  situacao: "realizado" | "aberto";
  origem: string;
  origem_id: string;
  data: string | null;
  vencimento: string | null;
  atrasado: boolean | null;
  dinheiro: Lado;
  valor: number;
  partes: { empresa_id: string | null; regional_id: string | null; valor: number }[];
  documento: string;
  parte: string | null;
  job: string | null;
  titulo_id: string | null;
  vencimento_original: string | null;
  titulo_valor: number | null;
  retido: number | null;
  juros_de_baixa: boolean | null;
};
/** O cliente em atraso só avisa: aparece no painel, fora da soma. */
export const foraDaConta = (t: Pick<TituloDoPainel, "situacao" | "atrasado" | "dinheiro">) =>
  t.situacao === "aberto" && t.atrasado === true && t.dinheiro === "entrada";
