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
 *  origem. Se é bônus, vai pra 05.003 "Bonificação" (migration
 *  20261217100009), mesmo padrão: o tipo da folha domina o plano de contas.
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
  if (tipoFolha === "bonus") {
    return "003"; // Bonificação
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

const IMPOSTOS: ImpostoRetido[] = ["ISS", "PIS", "COFINS", "CSLL", "IRRF", "INSS"];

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

/** A retenção de uma NF, na linha com várias (decisão 322). */
export type RetencaoDaNota = { imposto: ImpostoRetido; aliquota: number; valor: number };

/**
 * Decisão 322: a retenção de uma das NFs da linha, sobre `base` (o valor da
 * nota). Leva também o valor em reais: o título soma os reais das notas, e não
 * as alíquotas. Não existe "sem destrinchar" por nota.
 */
export function retencoesDaNota(
  escolha: EscolhaDaRetencao | null,
  base: number,
): { ok: true; retencoes: RetencaoDaNota[] } | { ok: false; message: string } {
  const r = retencoesParaGravar(escolha ? { ...escolha, modo: "destrinchada" } : null, base);
  if (!r.ok || !escolha) return r.ok ? { ok: true, retencoes: [] } : r;
  const valores = valoresDaRetencao(escolha, base);
  return {
    ok: true,
    retencoes: r.retencoes.map((x) => {
      const imposto = x.imposto as ImpostoRetido;
      return { imposto, aliquota: x.aliquota, valor: r2(valores[imposto] ?? 0) };
    }),
  };
}

// ---------------------------------------------------------------------------
// descricaoDoTituloDeFolha — o texto gravado em contas_avulsas.descricao
// ---------------------------------------------------------------------------
//
// Decisão 14/12/2026: o título único "Folha {MM/AAAA} · {nome} · {subtipo}"
// virou sete templates distintos, um por `folhas_pagamento.tipo` (+ variante
// de `tipo_folha_ferias`). Rescisão, 13° e abono deixam de parecer salário
// mensal na lista de Contas a Pagar.
//
// Função pura: a MESMA regra roda no `aprovarFolha` (grava título novo) e
// é espelhada em plpgsql pelo backfill (migration 20261214990001), que
// reescreve a descrição dos títulos em aberto. Mudança aqui exige espelhar
// no SQL — se divergirem, os títulos nascem com um texto e são backfilled
// com outro.

/** Tipo da folha como o backfill e a aprovação precisam ver: literais do
 *  enum `folhas_pagamento.tipo` + "rescisao" (adicionado pela migration
 *  20261124100003, ainda não refletido em `FolhaPagamento` no lib/types). */
export type FolhaTipoParaDescricao =
  | "salario"
  | "ferias"
  | "rescisao"
  | "decimo_terceiro_1a_parcela"
  | "decimo_terceiro_2a_parcela"
  | "decimo_terceiro_adiantamento"
  | "bonus";

export interface DadosDaDescricaoDaFolha {
  tipo: FolhaTipoParaDescricao;
  /** Só não-null quando `tipo === "ferias"`. Vem de `folhas_pagamento`. */
  tipo_folha_ferias: "usufruto" | "abono" | null;
  competencia_ano: number;
  competencia_mes: number;
  colaborador_nome: string;
  colaborador_tipo_contratacao: TipoContratacao;
  origem: FolhaOrigem;
  /** Dias do usufruto (`colaboradores_ferias_lancamentos.dias`) ou do abono
   *  (`.dias_abono`), conforme `tipo_folha_ferias`. */
  dias_ferias: number | null;
  /** "YYYY/YYYY" — derivado de `colaboradores_ferias_periodos.aquisitivo_inicio/fim`. */
  periodo_aquisitivo: string | null;
  /** "YYYY-MM-DD" — só adiantamento 13°. */
  data_adiantamento: string | null;
  /** "YYYY-MM-DD" — só rescisão. */
  data_rescisao: string | null;
  /** Mais de um título criado para a mesma folha (uma empresa por título): o
   *  sufixo " · {empresa}" ajuda a distingui-los na lista. */
  rateio_tem_multiplas_empresas: boolean;
  nome_fantasia_empresa: string | null;
}

/** O rótulo do vínculo que aparece no título. MEI colapsa em PJ (não há
 *  distinção útil pro financeiro). CLT (recibo) é PJ quando a origem é
 *  california e CLT quando contabilidade — os dois lados do híbrido geram
 *  títulos separados, cada um pelo lado certo. */
export function vinculoLabel(tipo: TipoContratacao, origem: FolhaOrigem): string {
  if (origem === "california") {
    if (tipo === "pj" || tipo === "mei" || tipo === "clt_recibo") return "PJ";
    throw new Error(`tipo_contratacao '${tipo}' não é compatível com origem 'california'`);
  }
  // origem === "contabilidade"
  switch (tipo) {
    case "clt":
    case "clt_recibo":
      return "CLT";
    case "estagio":
      return "ESTÁGIO";
    case "socio":
      return "SÓCIO";
    default:
      throw new Error(`tipo_contratacao '${tipo}' não é compatível com origem 'contabilidade'`);
  }
}

/** Competência em `MM/AAAA` (quatro dígitos no ano, para casar com "Folha
 *  prevista 11/2026" do fluxo de caixa). */
function competenciaMMYYYY(ano: number, mes: number): string {
  return `${String(mes).padStart(2, "0")}/${ano}`;
}

/** Data `YYYY-MM-DD` → `DD/MM/AAAA`. */
function dataDDMMYYYY(iso: string): string {
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
}

/**
 * Descrição do título de folha, a partir dos dados do servidor. Sempre
 * retorna uma string útil: fallbacks graciosos quando um dado opcional
 * (data de rescisão, dias de férias, nome da empresa) vier null.
 */
export function descricaoDoTituloDeFolha(d: DadosDaDescricaoDaFolha): string {
  const vinculo = vinculoLabel(d.colaborador_tipo_contratacao, d.origem);
  const comp = competenciaMMYYYY(d.competencia_ano, d.competencia_mes);
  const nome = d.colaborador_nome;

  let base: string;
  switch (d.tipo) {
    case "salario":
      base = `Salário ${comp} · ${vinculo} · ${nome}`;
      break;
    case "decimo_terceiro_1a_parcela":
      base = `1ª parcela 13° · ${vinculo} · ${nome}`;
      break;
    case "decimo_terceiro_2a_parcela":
      base = `2ª parcela 13° · ${vinculo} · ${nome}`;
      break;
    case "decimo_terceiro_adiantamento":
      base = d.data_adiantamento
        ? `Adiantamento 13° · ${vinculo} · ${nome} · ${dataDDMMYYYY(d.data_adiantamento)}`
        : `Adiantamento 13° ${comp} · ${vinculo} · ${nome}`;
      break;
    case "ferias": {
      const rotulo = d.tipo_folha_ferias === "abono" ? "Abono" : "Férias";
      const dias = d.dias_ferias && d.dias_ferias > 0 ? `${d.dias_ferias}d ` : "";
      const periodo = d.periodo_aquisitivo ? `${d.periodo_aquisitivo} ` : "";
      const contexto = `${dias}${periodo}`.trim();
      base = contexto
        ? `${rotulo} ${contexto} · ${vinculo} · ${nome}`
        : `${rotulo} · ${vinculo} · ${nome}`;
      break;
    }
    case "rescisao":
      base = d.data_rescisao
        ? `Rescisão · ${dataDDMMYYYY(d.data_rescisao)} · ${vinculo} · ${nome}`
        : `Rescisão · ${comp} · ${vinculo} · ${nome}`;
      break;
    case "bonus":
      base = `Bônus ${comp} · ${vinculo} · ${nome}`;
      break;
  }

  if (d.rateio_tem_multiplas_empresas && d.nome_fantasia_empresa) {
    base += ` · ${d.nome_fantasia_empresa}`;
  }
  return base;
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
    case "bonus":
      return `Bônus · ${comp}`;
    default:
      return `Folha mensal · ${comp}`;
  }
}
