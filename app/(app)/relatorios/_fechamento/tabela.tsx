import { cn } from "@/lib/utils";
import { Valor } from "../_historico/filtros";

export type ColunaDaTabela = { chave: string; rotulo: string; dica?: string };

export type LinhaDaTabela = {
  chave: string;
  rotulo: string;
  tipo: "linha" | "grupo" | "total";
  /** 1: linha dentro de um grupo, recuada. */
  nivel: 0 | 1;
  /** Um valor por coluna; nulo deixa a célula vazia. */
  valores: (number | null)[];
  /** Os valores são frações, mostrados em percentual. */
  percentual?: boolean;
  /** De onde a linha sai, para a dica do rótulo. */
  dica?: string;
};

/** Um percentual com uma casa ("19,5%"), ou "—" sem base. */
function Percentual({ valor }: { valor: number | null }) {
  if (valor === null || !Number.isFinite(valor)) return <span className="text-muted-foreground">—</span>;
  return <>{(valor * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%</>;
}

/**
 * A tabela dos relatórios do Fechamento: as linhas com o rótulo à esquerda e
 * uma coluna por regional ou empresa, em grade fixa (`table-fixed` +
 * `colgroup`). Com muitas colunas (as regionais, a Hitlab, a Ventura e o
 * Total), a grade aperta a fonte e o respiro para caber nos 1.616 px de
 * conteúdo, como a consolidada do Fechamento.
 */
export function TabelaDoFechamento({ colunas, linhas }: { colunas: ColunaDaTabela[]; linhas: LinhaDaTabela[] }) {
  const larga = colunas.length > 7;
  const rotulo = larga ? 236 : 300;
  const celula = larga ? "px-3" : "px-4";
  return (
    <div className="relative overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
      <table
        className={cn("w-full table-fixed", larga ? "text-[13px]" : "text-sm")}
        style={{ minWidth: rotulo + colunas.length * (larga ? 112 : 138) }}
      >
        <colgroup>
          <col style={{ width: rotulo }} />
          {colunas.map((c) => (
            <col key={c.chave} />
          ))}
        </colgroup>
        <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className={cn(celula, "py-3 text-left font-semibold")}>Linha</th>
            {colunas.map((c) => (
              <th key={c.chave} className={cn(celula, "py-3 text-right font-semibold")} title={c.dica}>
                {c.rotulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {linhas.map((l) => (
            <tr key={l.chave} className={cn(l.tipo === "total" && "bg-muted/30 font-semibold", l.tipo === "grupo" && "font-semibold")}>
              <td className={cn(celula, "py-2.5", l.nivel === 1 && (larga ? "pl-7" : "pl-9"), l.nivel === 1 && "text-muted-foreground")} title={l.dica}>
                {l.rotulo}
              </td>
              {l.valores.map((v, i) => (
                <td key={colunas[i]?.chave ?? i} className={cn(celula, "py-2.5 text-right font-mono")}>
                  {v === null ? null : l.percentual ? <Percentual valor={v} /> : <Valor valor={v} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
