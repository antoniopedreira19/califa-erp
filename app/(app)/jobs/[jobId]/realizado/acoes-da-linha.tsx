"use client";

/**
 * As ações da linha com o "Editar planilha" aberto (decisão 359), na calha à
 * direita dela: o "⋯", com fechar saldo e definir save, e o ícone de
 * cancelar (ou remover, na linha criada nesta edição). Ocupam o lugar do
 * antigo botão "Cancelar", então a planilha não perde largura.
 */

import * as React from "react";
import { Ban, MoreHorizontal, PiggyBank, Scale, Trash2, Undo2, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const ICONE =
  "inline-flex h-[26px] w-[26px] flex-none items-center justify-center rounded-lg border border-border bg-white text-muted-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-40";

function ItemDoMenu({
  icone: Icone,
  titulo,
  texto,
  travadoPor = null,
  onClick,
}: {
  icone: LucideIcon;
  titulo: string;
  texto: string;
  /** Por que não dá agora: toma o lugar do texto. */
  travadoPor?: string | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={travadoPor !== null}
      onClick={onClick}
      className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors enabled:hover:bg-accent disabled:cursor-not-allowed"
    >
      <Icone className={cn("mt-0.5 h-4 w-4 shrink-0 text-muted-foreground", travadoPor && "opacity-40")} />
      <span className="min-w-0">
        <span className={cn("block text-[13px] font-semibold", travadoPor && "opacity-45")}>{titulo}</span>
        <span className="block text-[11.5px] leading-snug text-muted-foreground">{travadoPor ?? texto}</span>
      </span>
    </button>
  );
}

export function AcoesDaLinha({
  nome,
  nova,
  cancelada,
  cancelarTravadoPor,
  fecharSaldo,
  save,
  onRemover,
  onReativar,
}: {
  nome: string;
  /** Criada nesta edição: ainda não existe no job, então sai de vez. */
  nova: boolean;
  /** Cancelada nesta edição: só volta atrás. */
  cancelada: boolean;
  cancelarTravadoPor: string | null;
  /** `null` = a planilha não fecha saldo (Interno, pagamentos). */
  fecharSaldo: { travadoPor: string | null; onAbrir: () => void } | null;
  /** O mesmo pop-up da coluna Save. `null` = quem edita não mexe no save. */
  save: { definido: boolean; onAbrir: () => void } | null;
  onRemover: () => void;
  onReativar: () => void;
}) {
  const [aberto, setAberto] = React.useState(false);
  const curto = nome.split("\n")[0].trim();

  if (cancelada) {
    return (
      <button
        type="button"
        aria-label={`Reativar ${curto}`}
        title="Reativar linha"
        onClick={onReativar}
        className={cn(ICONE, "hover:text-foreground")}
      >
        <Undo2 className="h-3.5 w-3.5" />
      </button>
    );
  }

  const escolher = (fazer: () => void) => () => {
    setAberto(false);
    fazer();
  };

  return (
    <div className="flex items-center gap-1">
      {(fecharSaldo || save) && (
        <Popover open={aberto} onOpenChange={setAberto}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Ações da linha ${curto}`}
              title="Ações da linha"
              className={cn(ICONE, "hover:bg-accent hover:text-foreground", aberto && "bg-accent text-foreground")}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </PopoverTrigger>
          {aberto && (
            <PopoverContent
              align="end"
              role="menu"
              className="w-[272px] p-1"
              // As teclas do menu não sobem para a navegação da planilha.
              onKeyDown={(e) => e.stopPropagation()}
            >
              {fecharSaldo && (
                <ItemDoMenu
                  icone={Scale}
                  titulo="Fechar saldo nesta linha"
                  texto="Ajusta o valor dela para o faturamento fechar"
                  travadoPor={fecharSaldo.travadoPor}
                  onClick={escolher(fecharSaldo.onAbrir)}
                />
              )}
              {save && (
                <ItemDoMenu
                  icone={PiggyBank}
                  titulo={save.definido ? "Ver save desta linha" : "Definir save desta linha"}
                  texto={save.definido ? "Situação do save e retirada" : "Gerar save ou consumir saldo"}
                  onClick={escolher(save.onAbrir)}
                />
              )}
            </PopoverContent>
          )}
        </Popover>
      )}
      <button
        type="button"
        aria-label={`${nova ? "Remover" : "Cancelar"} ${curto}`}
        title={cancelarTravadoPor ?? (nova ? "Remover linha" : "Cancelar linha")}
        disabled={cancelarTravadoPor !== null}
        onClick={onRemover}
        className={cn(ICONE, "enabled:hover:border-california-red/40 enabled:hover:text-california-red")}
      >
        {nova ? <Trash2 className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}
