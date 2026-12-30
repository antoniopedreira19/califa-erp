"use client";

/**
 * As abas da conciliação de uma conta (pedido do Tiago em 02/10/2026):
 * **Extrato** — os cartões de saldo e o extrato de sempre —, **Títulos** —
 * tudo que aguarda baixa no financeiro, igual para todas as contas — e
 * **OFX** (a Conciliação automática) — o extrato importado do banco, linha a linha,
 * com o que o sistema tem para cada uma (task 029, fase 3).
 *
 * A aba vive na URL (`&aba=extrato`, `&aba=titulos`, `&aba=banco`; a
 * Movimentação é a URL sem `aba`, decisão 369) e cada
 * uma é lida no servidor só quando está aberta: o Extrato não paga pela
 * leitura dos títulos. Por isso trocar de aba vai ao servidor; a aba
 * clicada acende na hora e o conteúdo fica esmaecido até ele responder,
 * como nos filtros da conta. `replace`, e não `push`: trocar de aba não
 * empilha o "voltar" do navegador, como nas abas de Contas a Pagar.
 *
 * O desenho é o das abas de Contas a Pagar.
 */

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

export type AbaDaConta = "extrato" | "movimentacao" | "titulos" | "banco";

/** A barra das abas e, embaixo, o conteúdo da aba aberta (que a página
 *  monta no servidor). A página lê `?aba=` por conta própria: função de
 *  módulo cliente não roda no servidor. */
export function AbasDaConta({
  aba,
  totalTitulos,
  pendentesNoBanco,
  children,
}: {
  aba: AbaDaConta;
  /** Quantos títulos aguardam baixa — só se sabe com a aba Títulos aberta
   *  (no Extrato eles nem são lidos), e por isso no Extrato não há número. */
  totalTitulos: number | null;
  /** As linhas do banco ainda sem solução, ou "novo" sem extrato nenhum.
   *  O extrato do banco é lido nas três abas desde a decisão 202 (as marcas
   *  do Extrato e o sinal dos Títulos), então o número aparece em todas. */
  pendentesNoBanco: number | "novo" | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = React.useTransition();
  // A aba clicada acende antes de o servidor responder.
  const [pedida, setPedida] = React.useState<AbaDaConta>(aba);
  React.useEffect(() => setPedida(aba), [aba]);

  function irPara(proxima: AbaDaConta) {
    if (proxima === pedida) return;
    setPedida(proxima);
    const params = new URLSearchParams(searchParams.toString());
    if (proxima === "movimentacao") params.delete("aba");
    else params.set("aba", proxima);
    // O destaque é de uma linha do extrato: não atravessa a troca de aba.
    params.delete("highlight");
    startTransition(() => {
      router.replace(`/financeiro/conciliacao?${params.toString()}`, { scroll: false });
    });
  }

  // Decisões 369 e 375: o OFX e a Movimentação se trocam no cabeçalho, sem
  // esta barra. O Extrato e os Títulos seguem no código, e a barra só volta em
  // quem os abrir pelo endereço.
  if (aba === "movimentacao" || aba === "banco") return <div className="space-y-6">{children}</div>;

  return (
    <>
      <div
        role="tablist"
        aria-label="Seções da conciliação"
        className="flex items-center gap-1 border-b border-border"
      >
        <TabButton active={pedida === "extrato"} onClick={() => irPara("extrato")}>
          Extrato
        </TabButton>
        {/* A movimentação da conta: realizado e previsto, como no planilhão. */}
        <TabButton active={pedida === "movimentacao"} onClick={() => irPara("movimentacao")}>
          Movimentação
        </TabButton>
        <TabButton
          active={pedida === "titulos"}
          onClick={() => irPara("titulos")}
          count={totalTitulos ?? undefined}
        >
          Títulos
        </TabButton>
        <TabButton
          active={pedida === "banco"}
          onClick={() => irPara("banco")}
          count={typeof pendentesNoBanco === "number" ? pendentesNoBanco : undefined}
        >
          OFX
          {pendentesNoBanco === "novo" && (
            <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-violet-700">
              novo
            </span>
          )}
        </TabButton>
      </div>

      <div
        role="tabpanel"
        aria-busy={isPending || undefined}
        className={cn("space-y-6 transition-opacity", isPending && "opacity-60")}
      >
        {children}
      </div>
    </>
  );
}

/** O botão de aba de Contas a Pagar (`contas-pagar-tabs.tsx`), sem o
 *  contador de chats. */
function TabButton({
  active,
  onClick,
  count,
  children,
}: {
  active: boolean;
  onClick: () => void;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-2 whitespace-nowrap px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors focus-visible:outline-none focus-visible:text-california-red",
        active
          ? "border-california-red text-california-red"
          : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
      {count !== undefined && count > 0 && (
        <span
          className={cn(
            "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold",
            active ? "bg-california-red text-white" : "bg-muted text-muted-foreground",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}
