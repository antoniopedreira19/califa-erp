/**
 * Decisão 290, parte 1: a faixa "Saldo no banco · Saldo conciliado ·
 * Diferença", entre a conta e as abas, igual no Extrato, nos Títulos e na
 * Conciliação automática. O "i" da diferença diz de onde ela vem. O "Saldo no
 * sistema hoje" do protótipo saiu (pedido do Tiago: repetia o Extrato).
 *
 * Decisão 310 (14/12/2026): "Saldo atual no banco · Saldo atual no sistema ·
 * Diferença", da conta inteira. O sistema é o conciliado mais as baixas ainda
 * sem linha no banco (não só o conciliado), e a conta com aplicação automática
 * (ContaMax, Rende Fácil: decisão 249) soma a aplicação dos dois lados, com a
 * divisão embaixo do valor. A corrente sozinha fechava o dia em R$ 0,00.
 */

import { Check, Info } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { cn, formatCurrency } from "@/lib/utils";
import type { SaldoInformadoDaConta, SaldosDoBanco } from "./saldos-dados";
import { FaixaSaldoInformado } from "./faixa-saldo-informado";

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const plural = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`;
const bate = (v: number) => Math.abs(v) < 0.005;
const r2 = (v: number) => Math.round(v * 100) / 100 || 0;

/** Os saldos da conta inteira (decisão 310): a corrente e a aplicação do par. */
interface DaConta {
  /** Banco: a corrente mais a aplicação; nulo sem saldo informado. */
  banco: number | null;
  /** Sistema: o conciliado, as baixas sem linha no banco e a aplicação. */
  sistema: number;
  diferenca: number | null;
  corrente: { banco: number | null; sistema: number };
  /** O que a aplicação tem de diferente entre banco e sistema (as varreduras). */
  difAplicacao: number;
  /** O que sobra da diferença depois das pendentes, ignoradas, sem linha e aplicação. */
  outras: number;
}
function daConta(s: SaldosDoBanco): DaConta {
  const ap = s.aplicacao;
  const correnteSistema = r2(s.conciliado + s.semLinha.soma);
  const sistema = r2(correnteSistema + (ap?.sistema ?? 0));
  const banco = s.saldoBanco === null ? null : r2(s.saldoBanco + (ap?.banco ?? 0));
  const diferenca = banco === null ? null : r2(banco - sistema);
  const difAplicacao = ap ? r2(ap.banco - ap.sistema) : 0;
  return {
    banco,
    sistema,
    diferenca,
    corrente: { banco: s.saldoBanco, sistema: correnteSistema },
    difAplicacao,
    outras: diferenca === null ? 0 : r2(diferenca - s.pendentes.soma - s.ignoradas.soma + s.semLinha.soma - difAplicacao),
  };
}

/** "Corrente R$ 0,00 + aplicação R$ 1.361.200,02": a divisão do total. */
function Divisao({ corrente, aplicacao, nome }: { corrente: number | null; aplicacao: number; nome: string }) {
  return (
    <span className="block truncate" title={`A aplicação é a ${nome}.`}>
      Corrente <span className="font-mono">{corrente === null ? "—" : formatCurrency(corrente || 0)}</span> + aplicação{" "}
      <span className="font-mono">{formatCurrency(aplicacao)}</span>
    </span>
  );
}

/** O porquê da diferença (o "i"). */
export function PorQueDaDiferenca({ s }: { s: SaldosDoBanco }) {
  const c = daConta(s);
  if (c.diferenca === null || c.banco === null) return null;
  return (
    <span className="block space-y-1.5 text-xs leading-snug">
      <span className="block">
        Banco {formatCurrency(c.banco)} − sistema {formatCurrency(c.sistema)}, os dois no fim de {ddmm(s.ate)}
        {s.aplicacao ? `, a corrente mais a ${s.aplicacao.nome}` : ""}.
      </span>
      {bate(c.diferenca) ? (
        <span className="block">Bate: o saldo do banco e o do sistema são iguais no fim de {ddmm(s.ate)}.</span>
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
          {s.semLinha.n > 0 && (
            <span className="block">
              <b>{formatCurrency(-s.semLinha.soma)}</b>: {plural(s.semLinha.n, "baixa do sistema ainda sem linha no banco", "baixas do sistema ainda sem linha no banco")}. Elas
              aparecem em “Só no sistema”, na Conciliação automática.
            </span>
          )}
          {s.aplicacao && !bate(c.difAplicacao) && (
            <span className="block">
              <b>{formatCurrency(c.difAplicacao)}</b>: aplicações e resgates da {s.aplicacao.nome} que o extrato mostra e o sistema ainda não tem (ou tem com outro valor).
            </span>
          )}
          {!bate(c.outras) && (
            <span className="block">
              <b>{formatCurrency(c.outras)}</b>: o saldo inicial da conta no sistema ou baixas conciliadas com valor diferente do banco.
            </span>
          )}
        </>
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
  const { diferenca } = daConta(s);
  if (diferenca === null) return <span className="text-muted-foreground">—</span>;
  return (
    <Dica conteudo={<PorQueDaDiferenca s={s} />} rotulo="De onde vem a diferença" largura={380} className="inline-flex items-center gap-1.5">
      {bate(diferenca) ? (
        <span className="inline-flex items-center gap-1 text-base font-semibold text-emerald-700">
          <Check className="h-4 w-4" />
          Bate
        </span>
      ) : (
        <span className="font-mono text-lg font-semibold text-amber-800">{formatCurrency(diferenca)}</span>
      )}
      <Info className="h-3.5 w-3.5 text-muted-foreground/70" />
    </Dica>
  );
}

export function FaixaDosSaldos({
  s,
  conta,
  informado,
}: {
  s: SaldosDoBanco | null;
  /** Decisão 336: a conta de aplicação sem extrato mostra o saldo informado pelo banco. */
  conta: { id: string; nome: string; banco: string; tipo: string } | null;
  informado: SaldoInformadoDaConta | null;
}) {
  const rotulo = "text-[11px] uppercase tracking-wider text-muted-foreground";
  if (!s && conta?.tipo === "investimento") return <FaixaSaldoInformado conta={conta} informado={informado} />;
  if (!s)
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-card px-5 py-3 text-sm text-muted-foreground">
        <span className={rotulo}>Saldo no banco</span>
        Nenhum extrato importado nesta conta: o saldo do banco aparece aqui depois do primeiro OFX.
      </div>
    );
  const c = daConta(s);
  return (
    <div className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-card">
      <div className="min-w-0 px-5 py-3">
        <p className={rotulo}>Saldo atual no banco · {ddmm(s.ate)}</p>
        <p className="mt-0.5 font-mono text-lg font-semibold">{c.banco === null ? "—" : formatCurrency(c.banco)}</p>
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground" title={s.arquivo ?? undefined}>
          {s.saldoBanco === null ? (
            "Os arquivos importados não informam o saldo"
          ) : s.aplicacao ? (
            <Divisao corrente={c.corrente.banco} aplicacao={s.aplicacao.banco} nome={s.aplicacao.nome} />
          ) : (
            "Fim do último extrato importado"
          )}
        </div>
      </div>
      <div className="min-w-0 px-5 py-3">
        <p className={rotulo}>Saldo atual no sistema · {ddmm(s.ate)}</p>
        <p className={cn("mt-0.5 font-mono text-lg font-semibold", c.sistema < 0 && "text-california-red")}>{formatCurrency(c.sistema)}</p>
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {s.aplicacao ? (
            <Divisao corrente={c.corrente.sistema} aplicacao={s.aplicacao.sistema} nome={s.aplicacao.nome} />
          ) : (
            "Conciliado mais as baixas ainda sem linha no banco"
          )}
        </div>
      </div>
      <div className="min-w-0 px-5 py-3">
        <p className={rotulo}>Diferença</p>
        <div className="mt-0.5 flex h-7 items-center">
          <Diferenca s={s} />
        </div>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {c.diferenca !== null && !bate(c.diferenca)
            ? [
                s.pendentes.n > 0 && plural(s.pendentes.n, "linha do banco sem conciliar", "linhas do banco sem conciliar"),
                s.semLinha.n > 0 && plural(s.semLinha.n, "baixa sem linha no banco", "baixas sem linha no banco"),
              ]
                .filter(Boolean)
                .join(" · ") || "Veja de onde vem no i"
            : "Banco e sistema iguais"}
        </p>
      </div>
    </div>
  );
}
