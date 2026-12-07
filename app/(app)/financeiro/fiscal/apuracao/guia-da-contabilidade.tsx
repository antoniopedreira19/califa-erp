"use client";

/**
 * A linha do lançamento avulso de imposto no bloco do CNPJ da Apuração
 * (decisão 277 §12, 05/12/2026). A "Guia da contabilidade" (entrega 2b), que
 * lançava daqui a guia que a Apuração não calcula, saiu: a porta única é o
 * Lançamento avulso de Impostos a Pagar, com o rateio TDs (REC) e a trava da
 * guia já calculada (`lib/fiscal/avulso-de-imposto.ts`).
 */
import type { GuiaDaContabilidade } from "./dados";
import { NomeDaGuia, moeda } from "./ui";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (c: string) => `${MESES[Number(c.slice(5, 7)) - 1]}/${c.slice(0, 4)}`;
const rotuloTri = (t: string) => `${t.split("-T")[1]}º tri/${t.slice(0, 4)}`;

/** A linha do lançamento avulso, nas mesmas 13 colunas da lista. */
export function LinhaDaContabilidade({ c, local }: { c: GuiaDaContabilidade; local: string }) {
  const dica = `${c.motivo}\nRateio: ${c.rateio.map((r) => `${r.empresa}${r.regional ? ` · ${r.regional}` : ""} ${moeda(r.valor)}`).join("; ")}`;
  const competencia = c.periodo === "mensal" ? rotuloMes(c.competencia) : "—";
  return (
    <tr className="border-b border-border bg-amber-50/30 last:border-0" title={dica}>
      <td className="px-3 py-3">
        <span className="whitespace-nowrap font-mono text-xs font-semibold">{c.vencimento.split("-").reverse().join("/")}</span>
        {c.status === "pago" && c.pago_em && (
          <span className="block text-[10.5px] text-muted-foreground">
            paga em {c.pago_em.split("-").reverse().join("/")}
            {c.pago_no_historico ? " · no histórico" : ""}
          </span>
        )}
      </td>
      <td className="px-3 py-3">
        <NomeDaGuia g={{ titulo: c.titulo, codigo: c.codigo }} />
        <span className="block text-[10.5px] text-amber-800">lançamento avulso</span>
      </td>
      <td className="px-3 py-3">
        <span className="truncate font-medium">{local}</span>
      </td>
      <td className="px-2 py-3 text-center text-xs">{competencia}</td>
      <td className="px-2 py-3 text-center text-xs">{rotuloTri(c.trimestre)}</td>
      <td className="px-3 py-3 text-right text-xs text-muted-foreground">—</td>
      <td className="px-3 py-3 text-right text-xs text-muted-foreground">—</td>
      <td className="px-3 py-3 text-right text-xs text-muted-foreground">—</td>
      <td className="px-3 py-3 text-right text-xs text-muted-foreground">—</td>
      <td className="px-3 py-3 text-right">
        <span className="font-mono text-xs text-muted-foreground">—</span>
        <span className="block text-[10px] leading-tight text-muted-foreground">sem cálculo no sistema</span>
      </td>
      <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-semibold">{moeda(c.valor)}</td>
      <td className="px-2 py-3 text-center">
        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800">
          Aprovada
        </span>
        <span className="block text-[10px] text-muted-foreground">
          {c.status !== "pago" ? "lançamento avulso" : c.pago_no_historico ? "paga no histórico" : "e paga"}
        </span>
      </td>
      <td className="px-2 py-3 text-center text-[10.5px] text-muted-foreground" />
    </tr>
  );
}
