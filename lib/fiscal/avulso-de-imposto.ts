/**
 * O lançamento avulso de imposto (Impostos a Pagar), a porta única para a
 * guia que a Apuração não calcula (decisão 277 §12, 05/12/2026: a "Guia da
 * contabilidade" da Apuração saiu, e o avulso ficou com o que só ela tinha).
 *
 * - **Rateio do sistema** nos impostos sobre a receita (ISS, PIS, COFINS,
 *   IRPJ e CSLL): pela receita de cada regional no período da guia, "TDs
 *   (REC)" (§10); no IOF do mútuo, a empresa gerencial do CNPJ. Sem valor
 *   digitado. Nas retenções e no "Outro", o rateio continua manual: segue o
 *   documento de origem, que só quem lança conhece.
 * - **Trava**: a guia que a Apuração já calcula (mesmo CNPJ, competência e
 *   código; no ISS, o município) não entra como avulso — aprova-se por ela.
 *
 * Só servidor: lê o banco. As Server Actions ficam em
 * `app/(app)/financeiro/fiscal/impostos/actions.ts`.
 */
import type { createClient } from "@/lib/supabase/server";
import { carregarFatosFiscais, type FatosDoBanco } from "./apuracao-fatos";
import { PRIMEIRA_COMPETENCIA, calcularApuracao, type RateioDaGuia } from "./apuracao";
import { baseDaReceita, carregarNotasDoHistorico, periodoDe, receitaDasNotas, receitaDoHistorico } from "./receita-do-periodo";
import { rateioAutomatico, type ResultadoDoRateio } from "./rateio-gerencial";
import { carregarRegrasDoRateio, regrasDoCnpj } from "./rateio-gerencial-dados";

type Supabase = ReturnType<typeof createClient>;

/** Os impostos do avulso que o sistema rateia sozinho. */
export const RATEIO_DO_SISTEMA: ReadonlySet<string> = new Set(["ISS", "PIS", "COFINS", "IRPJ", "CSLL", "IOF"]);

/** Os impostos que a Apuração pode já ter calculado (a trava só olha estes). */
const DA_APURACAO: ReadonlySet<string> = new Set(["ISS", "ISS_RET", "PIS", "COFINS", "IRPJ", "CSLL", "CSRF", "IRRF", "IOF", "INSS_RET"]);
/** Decisão 361: o avulso de INSS retido não tem código sugerido (o financeiro
 *  digita o da guia): a trava dele compara pelo imposto, não pelo código. */
const PELO_IMPOSTO: ReadonlySet<string> = new Set(["INSS_RET"]);

const MUNICIPAIS: ReadonlySet<string> = new Set(["ISS", "ISS_RET"]);

const hojeEmSaoPaulo = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/**
 * A receita do CNPJ no período, por empresa e regional: as notas do sistema
 * de outubro/2026 em diante; antes, as do histórico da planilha. No ISS, a
 * receita é a do CNPJ do município da guia (decisão 277 §10).
 */
export async function receitaDoPeriodo(
  supabase: Supabase,
  tenantId: string,
  pjId: string,
  competencia: string,
  estabelecimentoId: string | null = null,
  fatosProntos: FatosDoBanco | null = null,
): Promise<{ base: RateioDaGuia[]; fonte: "sistema" | "historico" }> {
  const { inicio, fim } = periodoDe(competencia);
  if (inicio >= `${PRIMEIRA_COMPETENCIA}-01`) {
    const fatos = fatosProntos ?? (await carregarFatosFiscais(supabase, tenantId));
    const estabs = new Set(
      fatos.cadastro.estabelecimentos
        .filter((e) => e.empresa_contabil_id === pjId && (!estabelecimentoId || e.id === estabelecimentoId))
        .map((e) => e.id),
    );
    return { base: baseDaReceita(receitaDasNotas(fatos.fatos.notas, estabs, inicio, fim)), fonte: "sistema" };
  }
  let consultaEstabs = supabase.from("fiscal_estabelecimentos").select("nome").eq("tenant_id", tenantId).eq("empresa_contabil_id", pjId);
  if (estabelecimentoId) consultaEstabs = consultaEstabs.eq("id", estabelecimentoId);
  const [estabsRes, regras] = await Promise.all([consultaEstabs, carregarRegrasDoRateio(supabase, tenantId)]);
  if (estabsRes.error) throw new Error(`[fiscal.receita.estabelecimentos] ${estabsRes.error.message}`);
  const nomes = ((estabsRes.data ?? []) as Array<{ nome: string }>).map((e) => e.nome);
  const notas = await carregarNotasDoHistorico(supabase, tenantId, nomes, inicio, fim);
  const regionaisPorEmpresa = new Map(regras.empresas.map((e) => [e.id, e.regionais]));
  return { base: baseDaReceita(receitaDoHistorico(notas, regionaisPorEmpresa)), fonte: "historico" };
}

export interface EntradaDoAvulso {
  tributo: string;
  empresa_contabil_id: string;
  /** Só nos municipais (ISS, ISS retido). */
  estabelecimento_id: string | null;
  /** "2026-10" ou "2026-T4". */
  competencia: string;
  /** O código da guia (o digitado ou o sugerido). */
  codigo_receita: string | null;
  valor: number;
}

export interface PreviaDoAvulso {
  /** A guia que a Apuração já calcula: o avulso não entra. */
  calculada: { titulo: string; rotulo_competencia: string } | null;
  /** Só nos impostos de `RATEIO_DO_SISTEMA`; nulo nos de rateio manual. */
  rateio: ResultadoDoRateio | null;
  fonte: "sistema" | "historico" | null;
}

/** A guia que a Apuração já calcula, no mesmo CNPJ, competência e código (no ISS, o município). */
function guiaCalculada(fatos: FatosDoBanco, e: EntradaDoAvulso): PreviaDoAvulso["calculada"] {
  if (!DA_APURACAO.has(e.tributo)) return null;
  const municipal = MUNICIPAIS.has(e.tributo);
  const peloImposto = PELO_IMPOSTO.has(e.tributo);
  if (!municipal && !peloImposto && !e.codigo_receita) return null;
  const guias = calcularApuracao(fatos.cadastro, fatos.fatos, hojeEmSaoPaulo(), fatos.aprovacoes);
  const g = guias.find(
    (x) =>
      x.empresa_contabil_id === e.empresa_contabil_id &&
      x.competencia === e.competencia &&
      (municipal
        ? x.tributo === e.tributo && x.estabelecimento_id === e.estabelecimento_id
        : peloImposto
          ? x.tributo === e.tributo
          : x.codigo === e.codigo_receita),
  );
  return g ? { titulo: g.titulo, rotulo_competencia: g.rotulo_competencia } : null;
}

/** A trava e, nos impostos sobre a receita e no IOF, o rateio do sistema. */
export async function previaDoAvulso(supabase: Supabase, tenantId: string, e: EntradaDoAvulso): Promise<PreviaDoAvulso> {
  const doSistema = RATEIO_DO_SISTEMA.has(e.tributo);
  const daApuracao = DA_APURACAO.has(e.tributo) && periodoDe(e.competencia).fim >= `${PRIMEIRA_COMPETENCIA}-01`;
  if (!doSistema && !daApuracao) return { calculada: null, rateio: null, fonte: null };
  const fatos = await carregarFatosFiscais(supabase, tenantId);
  const calculada = daApuracao ? guiaCalculada(fatos, e) : null;
  if (!doSistema) return { calculada, rateio: null, fonte: null };
  const [receita, regras] = await Promise.all([
    receitaDoPeriodo(supabase, tenantId, e.empresa_contabil_id, e.competencia, e.tributo === "ISS" ? e.estabelecimento_id : null, fatos),
    carregarRegrasDoRateio(supabase, tenantId),
  ]);
  const rateio = rateioAutomatico({
    tributo: e.tributo,
    base: receita.base,
    regras: regrasDoCnpj(regras, e.empresa_contabil_id, e.tributo),
    gerencialDoCnpj: regras.gerencialDoCnpj[e.empresa_contabil_id] ?? null,
    total: e.valor,
  });
  return { calculada, rateio, fonte: receita.fonte };
}
