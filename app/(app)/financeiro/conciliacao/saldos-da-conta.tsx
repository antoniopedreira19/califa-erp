/**
 * Decisão 290, parte 1: a faixa "Saldo no banco · Saldo conciliado ·
 * Diferença", entre a conta e as abas, igual no Extrato, nos Títulos e na
 * Conciliação automática. O "i" da diferença diz de onde ela vem. O "Saldo no
 * sistema hoje" do protótipo saiu (pedido do Tiago: repetia o Extrato).
 */

import { Check, Info } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { cn, formatCurrency } from "@/lib/utils";
import type { SaldosDoBanco } from "./saldos-dados";

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const plural = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`;
const bate = (v: number) => Math.abs(v) < 0.005;

/** O porquê da diferença (o "i"). */
export function PorQueDaDiferenca({ s }: { s: SaldosDoBanco }) {
  if (s.diferenca === null || s.saldoBanco === null) return null;
  return (
    <span className="block space-y-1.5 text-xs leading-snug">
      <span className="block">
        Banco {formatCurrency(s.saldoBanco)} − conciliado {formatCurrency(s.conciliado)}, os dois no fim de {ddmm(s.ate)}.
      </span>
      {bate(s.diferenca) ? (
        <span className="block">Bate: tudo o que o banco mostra até {ddmm(s.ate)} está conciliado.</span>
      ) : (
        <>
          {s.pendentes.n > 0 && (
            <span className="block">
              <b>{formatCurrency(s.pendentes.soma)}</b>: {plural(s.pendentes.n, "linha do banco ainda sem conciliar", "linhas do banco ainda sem conciliar")}.
            </span>
          )}
          {s.ignoradas.n > 0 && (
            <span className="block">
              <b>{formatCurrency(s.ignoradas.soma)}</b>: {plural(s.ignoradas.n, "linha do banco ignorada", "linhas do banco ignoradas")}.
            </span>
          )}
          {!bate(s.outras) && (
            <span className="block">
              <b>{formatCurrency(s.outras)}</b>: o saldo inicial da conta no sistema ou baixas conciliadas com valor diferente do banco.
            </span>
          )}
        </>
      )}
      {s.semLinha.n > 0 && (
        <span className="block border-t border-border pt-1.5 text-muted-foreground">
          Fora do conciliado: {plural(s.semLinha.n, "baixa do sistema ainda sem linha no banco", "baixas do sistema ainda sem linha no banco")} ({formatCurrency(s.semLinha.soma)}). Elas aparecem em “Só no sistema”, na Conciliação automática.
        </span>
      )}
      {s.arquivo && s.saldoInformadoEm && (
        <span className="block border-t border-border pt-1.5 text-muted-foreground">
          O saldo do banco parte do informado em {ddmm(s.saldoInformadoEm)} no arquivo {s.arquivo}.
        </span>
      )}
    </span>
  );
}

function Diferenca({ s }: { s: SaldosDoBanco }) {
  if (s.diferenca === null) return <span className="text-muted-foreground">—</span>;
  return (
    <Dica conteudo={<PorQueDaDiferenca s={s} />} rotulo="De onde vem a diferença" largura={380} className="inline-flex items-center gap-1.5">
      {bate(s.diferenca) ? (
        <span className="inline-flex items-center gap-1 text-base font-semibold text-emerald-700">
          <Check className="h-4 w-4" />
          Bate
        </span>
      ) : (
        <span className="font-mono text-lg font-semibold text-amber-800">{formatCurrency(s.diferenca)}</span>
      )}
      <Info className="h-3.5 w-3.5 text-muted-foreground/70" />
    </Dica>
  );
}

export function FaixaDosSaldos({ s }: { s: SaldosDoBanco | null }) {
  const rotulo = "text-[11px] uppercase tracking-wider text-muted-foreground";
  if (!s)
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-card px-5 py-3 text-sm text-muted-foreground">
        <span className={rotulo}>Saldo no banco</span>
        Nenhum extrato importado nesta conta: o saldo do banco aparece aqui depois do primeiro OFX.
      </div>
    );
  return (
    <div className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-card">
      <div className="min-w-0 px-5 py-3">
        <p className={rotulo}>Saldo no banco · {ddmm(s.ate)}</p>
        <p className="mt-0.5 font-mono text-lg font-semibold">{s.saldoBanco === null ? "—" : formatCurrency(s.saldoBanco)}</p>
        <p className="mt-0.5 truncate text-[11px] text-muted-foreground" title={s.arquivo ?? undefined}>
          {s.saldoBanco === null ? "Os arquivos importados não informam o saldo" : "Fim do último extrato importado"}
        </p>
      </div>
      <div className="min-w-0 px-5 py-3">
        <p className={rotulo}>Saldo conciliado · {ddmm(s.ate)}</p>
        <p className={cn("mt-0.5 font-mono text-lg font-semibold", s.conciliado < 0 && "text-california-red")}>{formatCurrency(s.conciliado)}</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">Só o que está ligado a linhas do banco</p>
      </div>
      <div className="min-w-0 px-5 py-3">
        <p className={rotulo}>Diferença</p>
        <div className="mt-0.5 flex h-7 items-center">
          <Diferenca s={s} />
        </div>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {s.diferenca !== null && !bate(s.diferenca) ? `${plural(s.pendentes.n, "linha do banco", "linhas do banco")} sem conciliar` : "Banco e conciliado iguais"}
        </p>
      </div>
    </div>
  );
}
