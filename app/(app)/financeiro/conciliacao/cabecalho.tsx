"use client";

/** Decisões 370 e 375: o topo das telas da Conciliação: Contas, OFX (a
 *  principal) e Movimentação (o plano B, à mão). */
import * as React from "react";
import Link from "next/link";
import { ArrowLeftRight, FileUp, Landmark } from "lucide-react";
import { BotaoValoresOcultos } from "@/components/valores-ocultos";
import { cn } from "@/lib/utils";

export type TelaDaConciliacao = "contas" | "ofx" | "movimentacao";

const DESCRICAO: Record<TelaDaConciliacao, string> = {
  contas: "As contas de cada empresa e o saldo de hoje. Selecione uma conta para conciliar.",
  ofx: "Importe o extrato do banco e concilie linha a linha.",
  movimentacao: "Confira cada lançamento com o banco. Duplo clique na linha concilia ou desfaz.",
};

export function CabecalhoDaConciliacao({
  tela,
  conta,
  pendencias,
  pendentesNoBanco = 0,
  hrefDoOfx,
  hrefDaMovimentacao,
  direita,
}: {
  tela: TelaDaConciliacao;
  /** A conta que o OFX e a Movimentação mostram (ou vão abrir). */
  conta: { nome: string } | null;
  /** Com a aplicação automática junto, quando a conta tem. */
  pendencias: number;
  /** As linhas do extrato importado ainda sem solução. */
  pendentesNoBanco?: number;
  hrefDoOfx: string | null;
  hrefDaMovimentacao: string | null;
  direita?: React.ReactNode;
}) {
  const aba = (ativa: boolean) =>
    cn(
      "-mb-px inline-flex h-11 items-center gap-2 border-b-2 px-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/40",
      ativa ? "border-california-red font-semibold text-foreground" : "border-transparent font-medium text-muted-foreground hover:text-foreground",
    );
  return (
    <header className="space-y-4">
      <div className="flex items-end justify-between gap-6">
        <div className="min-w-0">
          <nav aria-label="Onde você está" className="text-xs uppercase tracking-wide text-muted-foreground">
            <Link href="/financeiro" prefetch={false} className="hover:text-california-red">
              Financeiro
            </Link>
            <span className="mx-2" aria-hidden>
              /
            </span>
            Conciliação Bancária
          </nav>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-foreground">Conciliação Bancária</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {DESCRICAO[tela]}
          </p>
        </div>
        {direita}
      </div>
      <div className="flex items-center justify-between border-b border-border">
        <nav aria-label="Telas da conciliação" className="flex items-center gap-5">
          <Link href="/financeiro/conciliacao" prefetch={false} aria-current={tela === "contas" ? "page" : undefined} className={aba(tela === "contas")}>
            <Landmark className="h-4 w-4" aria-hidden />
            Contas
          </Link>
          {conta && hrefDoOfx && hrefDaMovimentacao && (
          <>
          <span className="h-5 w-px bg-border" aria-hidden />
          <Link href={hrefDoOfx} prefetch={false} aria-current={tela === "ofx" ? "page" : undefined} className={aba(tela === "ofx")}>
            <FileUp className="h-4 w-4" aria-hidden />
            OFX
            {tela !== "movimentacao" && <span className="font-normal text-muted-foreground">{conta.nome}</span>}
            {pendentesNoBanco > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{pendentesNoBanco} no extrato</span>}
          </Link>
          <span className="h-5 w-px bg-border" aria-hidden />
          <Link href={hrefDaMovimentacao} prefetch={false} aria-current={tela === "movimentacao" ? "page" : undefined} className={aba(tela === "movimentacao")}>
            <ArrowLeftRight className="h-4 w-4" aria-hidden />
            Movimentação
            {tela === "movimentacao" && <span className="font-normal text-muted-foreground">{conta.nome}</span>}
            {pendencias > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{pendencias} a conciliar</span>}
          </Link>
          </>
          )}
        </nav>
        {/* O OFX mostra sempre os valores: lá o olho não teria efeito. */}
        {tela !== "ofx" && <BotaoValoresOcultos soIcone className="mb-1.5 shadow-none" />}
      </div>
    </header>
  );
}
