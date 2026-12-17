import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { EstadoParcela } from "./estado-da-linha";

// Re-exporta os tipos e as funções para conveniência dos consumidores
export type {
  EstadoParcela,
  Parcela,
  FolhaResumida,
  LinhaValores,
} from "./estado-da-linha";
export { estadoDaParcela, parcelaAceitaEnvio } from "./estado-da-linha";

// ---------------------------------------------------------------------------
// Mapeamento estado → aparência visual
// ---------------------------------------------------------------------------

interface EstadoConfig {
  label: string;
  className: string;
}

const ESTADO_CONFIG: Record<EstadoParcela, EstadoConfig> = {
  pendente: {
    label: "pendente",
    className: "border-border bg-muted text-muted-foreground",
  },
  enviada: {
    label: "enviada",
    className: "border-blue-200 bg-blue-50 text-blue-700",
  },
  aprovada: {
    label: "aprovada",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  paga: {
    label: "paga",
    className: "border-emerald-300 bg-emerald-100 text-emerald-800",
  },
  devolvida: {
    label: "devolvida",
    className: "border-amber-200 bg-amber-50 text-amber-700",
  },
  sem_valor: {
    label: "—",
    className: "border-border/40 bg-muted/30 text-muted-foreground/50",
  },
  sem_direito: {
    label: "sem direito",
    className: "border-border bg-muted/60 text-muted-foreground/70",
  },
};

// ---------------------------------------------------------------------------
// Componente visual
// ---------------------------------------------------------------------------

export function BadgeEstadoLinha({ estado }: { estado: EstadoParcela }) {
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
