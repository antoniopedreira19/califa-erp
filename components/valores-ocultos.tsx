"use client";

/**
 * Ocultar os valores em R$ (o "olhinho"): o estado, o botão e a máscara.
 *
 * Começa oculto toda vez que o sistema é aberto numa aba nova. Dentro da aba,
 * a escolha vale para a Home, a Central e a Conciliação e sobrevive ao recarregar
 * (`sessionStorage`). O valor oculto não vai para a página: nem no texto, nem
 * em `title` ou `aria-label`, e a cópia não o leva.
 *
 * Fora do `ProvedorValoresOcultos` nada se oculta: a tela que não ligou o olho
 * continua como sempre.
 */
import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

const CHAVE = "califa:valores-ocultos";

type Estado = { ocultos: boolean; alternar: () => void };
const Contexto = React.createContext<Estado | null>(null);

export function ProvedorValoresOcultos({ children }: { children: React.ReactNode }) {
  // Oculto até ler a escolha da aba: o valor nunca pisca na tela.
  const [ocultos, setOcultos] = React.useState(true);
  React.useEffect(() => {
    try {
      if (window.sessionStorage.getItem(CHAVE) === "visiveis") setOcultos(false);
    } catch {
      // Sem acesso ao armazenamento: fica oculto.
    }
  }, []);
  const alternar = React.useCallback(() => {
    setOcultos((o) => {
      try {
        window.sessionStorage.setItem(CHAVE, o ? "visiveis" : "ocultos");
      } catch {
        // Vale só até recarregar.
      }
      return !o;
    });
  }, []);
  return <Contexto.Provider value={{ ocultos, alternar }}>{children}</Contexto.Provider>;
}

/** `true` quando os valores estão ocultos. Fora do provedor, nunca. */
export function useValoresOcultos(): boolean {
  return React.useContext(Contexto)?.ocultos ?? false;
}

export const MASCARA = "R$ ••••••";

/** Um valor em R$ já formatado. Oculto, vira a máscara, sem o número no HTML. */
export function Valor({ texto, className, mascara = MASCARA }: { texto: string; className?: string; mascara?: string }) {
  const ocultos = useValoresOcultos();
  if (!ocultos) return <span className={className}>{texto}</span>;
  return (
    <span className={cn("select-none whitespace-nowrap tracking-wider", className)} aria-label="Valor oculto">
      {mascara}
    </span>
  );
}

export function BotaoValoresOcultos({ className, soIcone = false }: { className?: string; soIcone?: boolean }) {
  const estado = React.useContext(Contexto);
  if (!estado) return null;
  const { ocultos, alternar } = estado;
  const Icone = ocultos ? Eye : EyeOff;
  const rotulo = ocultos ? "Mostrar valores" : "Ocultar valores";
  return (
    <button
      type="button"
      onClick={alternar}
      aria-pressed={!ocultos}
      aria-label={rotulo}
      title={rotulo}
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground shadow-soft transition-colors hover:border-california-red/40 hover:text-california-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/40",
        soIcone && "w-9 justify-center px-0",
        className,
      )}
    >
      <Icone className="h-4 w-4" />
      {!soIcone && rotulo}
    </button>
  );
}
