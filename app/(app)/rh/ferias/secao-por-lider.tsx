import Link from "next/link";
import { ChevronRight, UserCircle2 } from "lucide-react";
import type { AgregacaoLider } from "@/lib/ferias/dashboard-agregacoes";

const TETO = 15;

export function SecaoPorLider({
  agregacoes,
}: {
  agregacoes: AgregacaoLider[];
}) {
  const totalColabs = agregacoes.reduce((s, x) => s + x.colaboradores, 0);
  const visiveis = agregacoes.slice(0, TETO);
  const ocultas = agregacoes.length - visiveis.length;
  const maxColabs = visiveis[0]?.colaboradores ?? 0;

  return (
    <section className="space-y-3">
      <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground flex items-center gap-2">
        <span className="inline-block h-4 w-1 rounded-full bg-muted-foreground/40" />
        Por líder
      </h2>

      {agregacoes.length === 0 ? (
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">
            Nenhuma férias registrada no ano vigente.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border bg-card divide-y">
          {visiveis.map((l) => {
            const pct = maxColabs > 0 ? (l.colaboradores / maxColabs) * 100 : 0;
            const href =
              l.lider_id === null
                ? "/rh/ferias?tab=colaboradores&filtro=sem_lider"
                : `/rh/ferias?tab=colaboradores&filtro=lider:${l.lider_id}`;
            return (
              <Link
                key={l.lider_id ?? "__sem__"}
                href={href}
                prefetch={false}
                className="grid grid-cols-[1fr_minmax(0,220px)_60px_16px] items-center gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <UserCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {l.lider_nome}
                    </p>
                    {l.lider_funcao && (
                      <p className="text-xs text-muted-foreground truncate">
                        {l.lider_funcao}
                      </p>
                    )}
                  </div>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-california-red/70"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="text-sm tabular-nums text-right">
                  {l.colaboradores}
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            );
          })}
          {ocultas > 0 && (
            <div className="px-4 py-2.5 text-xs text-muted-foreground">
              + {ocultas} outros líderes
            </div>
          )}
          <div className="px-4 py-2 text-[11px] uppercase tracking-wide text-muted-foreground bg-muted/20">
            Total: {totalColabs} colaboradores
          </div>
        </div>
      )}
    </section>
  );
}
