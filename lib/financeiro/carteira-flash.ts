/**
 * Carteira Flash (decisão 344): as regras puras da carga, sem banco nem tela.
 *
 * - A carga é uma transferência do banco para a conta-carteira; cada título
 *   pago pelo Flash é uma baixa na conta-carteira ligada a uma carga.
 * - Entram verba de PP e avulso (sem folha, recorrência ou benefício), a
 *   pagar, sem baixa parcial nem remessa. Uma carga é de uma empresa só.
 * - A data do PIX é hoje ou passada.
 */

export type AlocacaoDaCarga = {
  lancamentoId: string;
  data: string;
  /** `PP-00931` ou `AV-00431`. */
  titulo: string;
  descricao: string;
  /** O titular da verba ou o fornecedor da avulsa. */
  quem: string;
  /** `SP-1042/26 · Nome do job`; nulo no administrativo. */
  job: string | null;
  valor: number;
};

export type CargaDaCarteira = {
  /** Id da transferência. */
  id: string;
  /** Código da transferência (`TR-00174`). */
  codigo: string;
  data: string;
  contaOrigemNome: string;
  valor: number;
  alocado: number;
  sobra: number;
  /** O PIX da carga já casou com a linha do extrato do banco. */
  conciliada: boolean;
  alocacoes: AlocacaoDaCarga[];
};

export type CarteiraFlash = {
  conta: { id: string; nome: string; empresaContabilId: string };
  /** As contas correntes do mesmo CNPJ, de onde sai o PIX. */
  contasDeOrigem: Array<{ id: string; nome: string }>;
  cargas: CargaDaCarteira[];
};

/** O mínimo de um título para decidir se ele entra numa carga. */
export type TituloParaCarga = {
  origem: string;
  origem_label: string;
  status: string;
  eh_verba: boolean;
  baixado: number;
  em_remessa: boolean;
  empresa_id: string;
};

export const r2 = (v: number) => Math.round(v * 100) / 100;

/** Por que o título não entra numa carga do Flash; `null` entra. */
export function motivoForaDoFlash(t: TituloParaCarga): string | null {
  if (t.status !== "a_pagar") return "já está pago";
  if (!(t.origem === "avulso" || (t.origem === "pp" && t.eh_verba))) return "só verba de PP e avulso entram no Flash";
  if (t.baixado > 0) return "tem baixa parcial";
  if (t.em_remessa) return "está numa remessa";
  return null;
}

/** O botão "Carregar no Flash" da barra da seleção: se abre e o porquê. */
export function botaoDoFlash(marcados: TituloParaCarga[]): { pode: boolean; title: string } {
  const fora = marcados.filter((t) => motivoForaDoFlash(t) !== null);
  if (fora.length > 0) {
    const t = fora[0];
    const mais = fora.length > 1 ? ` (e mais ${fora.length - 1})` : "";
    return { pode: false, title: `${t.origem_label} não entra: ${motivoForaDoFlash(t)}${mais}.` };
  }
  if (new Set(marcados.map((t) => t.empresa_id)).size > 1) {
    return { pode: false, title: "Os títulos de uma carga precisam ser da mesma empresa." };
  }
  return { pode: true, title: "Montar uma carga Flash com os marcados" };
}

/** Hoje no fuso de São Paulo, em ISO. */
export function hojeEmSaoPaulo(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

/** A data do PIX vale: hoje ou passada. */
export function dataDoPixValida(data: string, hoje: string = hojeEmSaoPaulo()): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(data) && data <= hoje;
}

/** A carga com sobra mais antiga que cobre o total; senão a primeira com sobra. */
export function cargaSugerida<T extends { data: string; sobra: number }>(cargas: T[], total: number): T | null {
  const comSobra = cargas.filter((c) => c.sobra > 0).sort((a, b) => a.data.localeCompare(b.data));
  return comSobra.find((c) => c.sobra >= total) ?? comSobra[0] ?? null;
}
