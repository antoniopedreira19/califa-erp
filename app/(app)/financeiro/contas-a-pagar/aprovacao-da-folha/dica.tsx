"use client";

/** O ⓘ com tooltip da conferência da aprovação, como o da PP
 *  (`aprovar-pp-dialog.tsx`): `z-[70]`, acima do pop-up em `z-[60]`. */
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function Dica({ texto, className }: { texto: string; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-dica=""
          aria-label={texto}
          className={cn(
            "inline-flex h-4 w-4 flex-none items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/30",
            className,
          )}
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="z-[70] max-w-[300px] text-[11.5px] leading-relaxed">
        {texto}
      </TooltipContent>
    </Tooltip>
  );
}
