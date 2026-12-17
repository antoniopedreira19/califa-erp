import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { EstadoLinha } from "./estado-da-linha";

// Re-exporta os tipos e a função para conveniência dos consumidores
export type { EstadoLinha, FolhaResumida } from "./estado-da-linha";
export { estadoDaLinha, linhaTemPendente } from "./estado-da-linha";

// ---------------------------------------------------------------------------
// Mapeamento estado → aparência visual
// ---------------------------------------------------------------------------

interface EstadoConfig {
  label: string;
  className: string;
}

const ESTADO_CONFIG: Record<EstadoLinha, EstadoConfig> = {
  "1a_pendente": {
    label: "1ª pendente",
    className: "border-border bg-muted text-muted-foreground",
  },
  "1a_enviada": {
    label: "1ª enviada",
    className: "border-blue-200 bg-blue-50 text-blue-700",
  },
  "1a_aprovada": {
    label: "1ª aprovada",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  "1a_devolvida": {
    label: "1ª devolvida",
    className: "border-amber-200 bg-amber-50 text-amber-700",
  },
  "2a_pendente": {
    label: "2ª pendente",
    className: "border-border bg-muted text-muted-foreground",
  },
  "2a_enviada": {
    label: "2ª enviada",
    className: "border-blue-200 bg-blue-50 text-blue-700",
  },
  "2a_aprovada": {
    label: "2ª aprovada",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  "2a_devolvida": {
    label: "2ª devolvida",
    className: "border-amber-200 bg-amber-50 text-amber-700",
  },
  concluido: {
    label: "✓ concluído",
    className: "border-border bg-muted/60 text-muted-foreground/70",
  },
  sem_direito: {
    label: "sem direito",
    className: "border-border bg-muted/60 text-muted-foreground/70",
  },
};

// ---------------------------------------------------------------------------
// Componente visual
// ---------------------------------------------------------------------------

export function BadgeEstadoLinha({ estado }: { estado: EstadoLinha }) {
  const config = ESTADO_CONFIG[estado];
  return (
    <Badge
      variant="outline"
      className={cn("whitespace-nowrap text-[10px]", config.className)}
    >
      {config.label}
    </Badge>
  );
}
