/**
 * Retenção na fonte na folha de PJ (decisão 311, 14/12/2026): as regras
 * puras da aprovação da linha da folha, testadas em
 * `retencao-da-folha.test.ts`.
 *
 * - Só a linha California de PJ, MEI e a parte PJ do Híbrido tem NF e
 *   retenção; CLT e a linha da contabilidade, não.
 * - A retenção vem da NF: sem NF anexada, não há retenção.
 * - Destrinchada pela NF (os impostos que o regime deixa) ou, para os casos
 *   passados, sem destrinchar (um valor só, com motivo, fora do fiscal).
 *
 * Aqui moram também a data e o centro de custo do título da folha, que a
 * aprovação e a conferência usam (antes privados de `actions-folhas.ts`).
 */
import type { FolhaOrigem, ImpostoRetido, TipoContratacao } from "@/lib/types";

const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10000) / 10000;

/** Data do título da linha (decisão 218): a data prevista de pagamento da
 *  linha; vazia, o dia 03 do mês seguinte à competência, como a planilha
 *  paga o pessoal. É a mesma data da "Folha prevista" do fluxo de caixa
 *  (`vw_fluxo_caixa`), para a previsão virar o título sem mudar de dia. */
export function dataDePagamentoDaFolha(ano: number, mes: number, dataPrevista: string | null): string {
  if (dataPrevista) return dataPrevista;
  const anoSeguinte = mes === 12 ? ano + 1 : ano;
  const mesSeguinte = mes === 12 ? 1 : mes + 1;
  return `${anoSeguinte}-${String(mesSeguinte).padStart(2, "0")}-03`;
}

/** Mapeia (tipo de contratação, origem da linha, tipo da folha) → código do
 *  subtipo de "Despesa com Pessoal" (categoria 05).
 *
 *  Prioridade: se tipoFolha é 13º (1ª ou 2ª parcela ou adiantamento), vai
 *  sempre pra 05.004 "13° Salário", independente de tipo_contratacao ou
 *  origem.
 *
 *  Fluxo mensal: linhas de origem='california' (fluxo PJ gerado pela
 *  California) vão para 05.015 Serviços de Terceiros (PJ) — pj, mei e a
 *  parte Recibo do híbrido. Linhas de origem='contabilidade' (fluxo CLT
 *  importado do PDF) vão para 05.001 Salário (clt / parte CLT do híbrido),
 *  05.005 Estagiário, 05.011 ProLabore (sócio).
 *
 *  Spec D6 + Fase A da integração do 13º (21/10/2026). */
export function subtipoCodigoParaContratacao(tipo: TipoContratacao, origem: FolhaOrigem, tipoFolha?: string): string {
  if (
    tipoFolha === "decimo_terceiro_1a_parcela" ||
    tipoFolha === "decimo_terceiro_2a_parcela" ||
    tipoFolha === "decimo_terceiro_adiantamento"
  ) {
    return "004"; // 13° Salário
  }

  if (origem === "california") {
    switch (tipo) {
      case "pj":
      case "mei":
      case "clt_recibo":
        return "015"; // Serviços de Terceiros (PJ) — inclui RPA
      default:
        throw new Error(`tipo_contratacao '${tipo}' não é compatível com origem 'california'`);
    }
  }
  // origem === "contabilidade"
  switch (tipo) {
    case "clt":
    case "clt_recibo":
      return "001"; // Salário
    case "estagio":
      return "005"; // Estagiário
    case "socio":
      return "011"; // ProLabore
    default:
      throw new Error(`tipo_contratacao '${tipo}' não é compatível com origem 'contabilidade'`);
  }
}

/** A linha tem NF e pode ter retenção: a linha California de PJ, MEI e a
 *  parte PJ do Híbrido. */
export function linhaComNfDePj(origem: FolhaOrigem, tipo: TipoContratacao): boolean {
  return origem === "california" && (tipo === "pj" || tipo === "mei" || tipo === "clt_recibo");
}

/** A NF da linha como a coluna da direita mostra: lida pela IA do anexo e
 *  conferida pelo financeiro. */
export interface NfDaFolha {
  numero: string;
  /** "AAAA-MM-DD" ou vazio. */
  emissao: string;
  valor: number | null;
  /** O id do CNPJ tomador (`fiscal_estabelecimentos`) ou vazio. */
  tomador: string;
  /** As alíquotas que a NF destaca como retidas (em %). */
  retidas: Partial<Record<ImpostoRetido, number>>;
  /** Veio da leitura da IA (e não só do que o financeiro digitou). */
  lida: boolean;
}

/** O que a conferência escolheu na retenção. */
export interface EscolhaDaRetencao {
  modo: "destrinchada" | "ajuste";
  aliquotas: Partial<Record<ImpostoRetido, number | null>>;
  /** Os valores em reais que o financeiro digitou por cima da alíquota. */
  valoresEditados: Partial<Record<ImpostoRetido, number>>;
  ajusteValor: number | null;
  motivo: string;
}

const IMPOSTOS: ImpostoRetido[] = ["ISS", "PIS", "COFINS", "CSLL", "IRRF"];

/** Os valores retidos imposto a imposto: o digitado vale sobre a alíquota. */
export function valoresDaRetencao(escolha: EscolhaDaRetencao, base: number): Partial<Record<ImpostoRetido, number>> {
  const valores: Partial<Record<ImpostoRetido, number>> = {};
  for (const imposto of IMPOSTOS) {
    const a = escolha.aliquotas[imposto];
    valores[imposto] = escolha.valoresEditados[imposto] ?? (a ? r2((base * a) / 100) : 0);
  }
  return valores;
}

/** O total retido pela escolha. */
export function totalRetido(escolha: EscolhaDaRetencao | null, base: number): number {
  if (!escolha) return 0;
  if (escolha.modo === "ajuste") return r2(escolha.ajusteValor ?? 0);
  return r2(Object.values(valoresDaRetencao(escolha, base)).reduce((s, v) => s + (v ?? 0), 0));
}

export type RetencaoParaGravar = { imposto: ImpostoRetido | "NAO_DESTRINCHADO"; aliquota: number; motivo?: string };

/**
 * O que a aprovação grava em `contas_avulsas_retencoes`: a alíquota de cada
 * imposto (o valor digitado vira alíquota sobre o valor da linha, como no
 * avulso), ou o ajuste sem destrinchar como alíquota equivalente, com o
 * motivo (decisão 286). Devolve a mensagem do que falta quando a escolha
 * não fecha.
 */
export function retencoesParaGravar(
  escolha: EscolhaDaRetencao | null,
  base: number,
): { ok: true; retencoes: RetencaoParaGravar[] } | { ok: false; message: string } {
  if (!escolha) return { ok: true, retencoes: [] };
  if (!(base > 0)) return { ok: false, message: "Informe o valor a pagar antes de reter." };
  if (escolha.modo === "ajuste") {
    const valor = r2(escolha.ajusteValor ?? 0);
    if (valor <= 0) return { ok: false, message: "Informe o valor retido sem destrinchar." };
    if (valor >= base) return { ok: false, message: "A retenção não pode passar do valor a pagar." };
    const motivo = escolha.motivo.trim();
    if (motivo.length < 10) return { ok: false, message: "Registre o motivo da retenção sem destrinchar (pelo menos 10 caracteres)." };
    return { ok: true, retencoes: [{ imposto: "NAO_DESTRINCHADO", aliquota: r4((valor / base) * 100), motivo }] };
  }
  const valores = valoresDaRetencao(escolha, base);
  const retencoes: RetencaoParaGravar[] = [];
  for (const imposto of IMPOSTOS) {
    const v = valores[imposto] ?? 0;
    if (v <= 0) continue;
    const digitado = escolha.valoresEditados[imposto] !== undefined;
    const a = escolha.aliquotas[imposto];
    retencoes.push({ imposto, aliquota: digitado || !a ? r4((v / base) * 100) : r4(a) });
  }
  if (retencoes.length === 0) return { ok: false, message: "Informe a alíquota de ao menos um imposto, ou desligue a retenção." };
  const total = r2(Object.values(valores).reduce((s, v) => s + (v ?? 0), 0));
  if (total >= base) return { ok: false, message: "A retenção não pode passar do valor a pagar." };
  return { ok: true, retencoes };
}

/** O que está sendo pago na linha, para o cartão da aprovação. */
export function oQueEstaSendoPago(tipo: string, ano: number, mes: number, feriasTipo?: string | null): string {
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const comp = `${MESES[mes - 1] ?? mes}/${ano}`;
  switch (tipo) {
    case "decimo_terceiro_1a_parcela":
      return `13° salário · 1ª parcela de ${ano}`;
    case "decimo_terceiro_2a_parcela":
      return `13° salário · 2ª parcela de ${ano}`;
    case "decimo_terceiro_adiantamento":
      return `13° salário · adiantamento de ${ano}`;
    case "ferias":
      return feriasTipo === "abono" ? `Abono de férias · ${comp}` : `Férias · ${comp}`;
    case "rescisao":
      return `Rescisão · ${comp}`;
    default:
      return `Folha mensal · ${comp}`;
  }
}
