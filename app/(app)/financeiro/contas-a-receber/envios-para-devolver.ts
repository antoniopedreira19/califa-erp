import type { FaturamentoPendenteRow } from "./faturamento-list";
import { chaveInfoDoEnvio } from "./chave-info";

/** Um envio da linha (ou do card do Faturar) no diálogo de devolver. */
export interface EnvioParaDevolver {
  chave: string;
  jobId: string;
  /** Nulo quando o banco recusa: alguma nota deste envio já foi emitida. */
  envioId: string | null;
  codigo: string;
  nome: string;
  mes: string | null;
  /** As notas deste envio que esperam na fila; a da linha vem primeiro. */
  notas: Array<{ chave: string; rotulo: string; valor: number; daLinha: boolean }>;
  total: number;
  autor: string;
  enviadoEm: string;
}

/** Os envios das parcelas de uma linha da fila, um por job (e mês). O envio
 *  é devolvido inteiro: por isso entram também as outras notas dele. */
export function enviosParaDevolver(
  daLinha: FaturamentoPendenteRow[],
  pendentes: FaturamentoPendenteRow[],
  envioIdPorChave: Record<string, string>,
): EnvioParaDevolver[] {
  const chaveDe = (p: FaturamentoPendenteRow) => chaveInfoDoEnvio(p.job_id ?? p.origem_id, p.mes_referencia);
  const notasDaLinha = new Set(daLinha.map((p) => p.envio_nota_id));
  const out = new Map<string, EnvioParaDevolver>();
  for (const l of daLinha) {
    if (l.origem_tipo !== "job" || l.envio_parcela_id == null || l.saldo_do_novo_faturamento) continue;
    const chave = chaveDe(l);
    if (out.has(chave)) continue;
    const notas = new Map<string, EnvioParaDevolver["notas"][number]>();
    for (const p of pendentes) {
      if (p.origem_tipo !== "job" || p.envio_parcela_id == null || chaveDe(p) !== chave) continue;
      const k = p.envio_nota_id ?? p.envio_parcela_id;
      const n = p.lote ? { ordem: p.lote.ordem, total: p.lote.total } : { ordem: p.nota_ordem, total: p.nota_total };
      const atual = notas.get(k) ?? {
        chave: k,
        rotulo: n.ordem && n.total ? `nota ${n.ordem}/${n.total}` : "nota",
        valor: 0,
        daLinha: notasDaLinha.has(p.envio_nota_id),
      };
      atual.valor = Math.round((atual.valor + p.saldo) * 100) / 100;
      notas.set(k, atual);
    }
    const lista = [...notas.values()].sort((a, b) => Number(b.daLinha) - Number(a.daLinha));
    out.set(chave, {
      chave,
      jobId: l.job_id ?? l.origem_id,
      envioId: envioIdPorChave[chave] ?? null,
      codigo: l.codigo ?? "",
      nome: l.descricao,
      mes: l.mes_referencia ?? null,
      notas: lista,
      total: Math.round(lista.reduce((t, n) => t + n.valor, 0) * 100) / 100,
      autor: l.autor_nome ?? "—",
      enviadoEm: l.autor_em ?? "",
    });
  }
  return [...out.values()];
}
