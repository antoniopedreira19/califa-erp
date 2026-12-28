import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { PreviewDaAba } from "@/lib/importacao/tipos-da-importacao";

/** Os avisos da leitura de uma aba: o que o importador ajustou e as linhas
 *  que ele ignorou. Some quando não há nenhum. */
export function AvisosDaLeitura({
  avisos,
  total,
}: {
  avisos: PreviewDaAba["warnings"];
  total: PreviewDaAba["avisos_total"];
}) {
  const { ajustes, ignoradas } = total;
  if (ajustes === 0 && ignoradas === 0) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-amber-200 bg-amber-50">
      <div className="flex items-center gap-2 border-b border-amber-200 px-4 py-2 text-xs font-semibold text-amber-800">
        <AlertTriangle className="h-3.5 w-3.5" />
        {ajustes} {ajustes === 1 ? "ajuste" : "ajustes"}
        {ignoradas > 0 && (
          <>
            {" · "}
            {ignoradas} {ignoradas === 1 ? "linha ignorada" : "linhas ignoradas"}
          </>
        )}
      </div>
      <ul className="max-h-52 divide-y divide-amber-200/70 overflow-y-auto">
        {avisos.map((w, i) => (
          <li key={i} className="flex items-start gap-2 px-4 py-2 text-xs text-amber-900">
            <Badge
              className={
                w.severidade === "ignorada"
                  ? "border-amber-300 bg-amber-200 text-amber-900"
                  : "border-amber-200 bg-amber-100 text-amber-800"
              }
            >
              L{w.linha}
              {w.coluna ? `·${w.coluna}` : ""}
            </Badge>
            <span className="flex-1">{w.motivo}</span>
          </li>
        ))}
        {ajustes + ignoradas > avisos.length && (
          <li className="px-4 py-2 text-xs text-amber-800/70">
            + {ajustes + ignoradas - avisos.length} outros avisos omitidos.
          </li>
        )}
      </ul>
    </div>
  );
}
