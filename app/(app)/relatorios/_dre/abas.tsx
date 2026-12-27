import Link from "next/link";
import { cn } from "@/lib/utils";
import { Filtro, Opcao } from "../_historico/filtros";

/**
 * As abas da tela DRE (08/12/2026): os relatórios do histórico que eram
 * cartões separados viram uma tela só. Consolidada (abre por padrão), Por
 * empresa e Por regional; dentro de Por regional, o detalhe: o resultado
 * (com o filtro de empresa), o serviço, o imposto, o SG&A e os projetos.
 * Cada aba continua sendo a página dela; a troca leva o ano, o período e as
 * previsões junto.
 */
export type AbaDaDre = "consolidada" | "empresa" | "regional";
export type DetalheDaRegional = "resultado" | "servico" | "imposto" | "sga" | "projetos";

/**
 * O plano de contas em que a DRE é mostrada (decisão 304): o atual, que é o do
 * controle com a planilha, ou o novo, em validação. Vai no endereço
 * (`?plano=novo`) e acompanha a troca de aba.
 */
export type PlanoDaDre = "atual" | "novo";

export type FiltrosDaDre = { ano: number; periodo: string; previsoes: boolean; plano: PlanoDaDre };

/** O plano pedido no endereço; sem `plano=novo`, o atual. */
export function planoDoEndereco(params: Record<string, string | string[] | undefined>): PlanoDaDre {
  return params.plano === "novo" ? "novo" : "atual";
}

const DETALHES: readonly { chave: DetalheDaRegional; rotulo: string; caminho: string }[] = [
  { chave: "resultado", rotulo: "Resultado", caminho: "/relatorios/consolidada-regional-historico" },
  { chave: "servico", rotulo: "Serviço", caminho: "/relatorios/servicos-historico" },
  { chave: "imposto", rotulo: "Imposto", caminho: "/relatorios/imposto-historico" },
  { chave: "sga", rotulo: "SG&A", caminho: "/relatorios/sga-historico" },
  { chave: "projetos", rotulo: "Projetos", caminho: "/relatorios/projetos-historico" },
];

/** O endereço de uma página da DRE com os filtros de agora. */
export function hrefDaDre(caminho: string, f: FiltrosDaDre, extra?: Record<string, string>): string {
  const p = new URLSearchParams(extra);
  p.set("ano", String(f.ano));
  // A DRE por empresa mostra os quatro trimestres e ignora o período, mas o
  // guarda no endereço para a volta às outras abas.
  p.set("periodo", f.periodo);
  if (f.previsoes) p.set("previsoes", "1");
  if (f.plano === "novo") p.set("plano", "novo");
  return `${caminho}?${p.toString()}`;
}

export function AbasDaDre({
  aba,
  detalhe,
  filtros,
}: {
  aba: AbaDaDre;
  detalhe?: DetalheDaRegional;
  filtros: FiltrosDaDre;
}) {
  const abas: { chave: AbaDaDre; rotulo: string; href: string }[] = [
    { chave: "consolidada", rotulo: "Consolidada", href: hrefDaDre("/relatorios/consolidada-historico", filtros) },
    { chave: "empresa", rotulo: "Por empresa", href: hrefDaDre("/relatorios/dre-historico", filtros) },
    { chave: "regional", rotulo: "Por regional", href: hrefDaDre("/relatorios/consolidada-regional-historico", filtros) },
  ];
  return (
    <div className="space-y-3">
      <nav aria-label="DRE" className="inline-flex h-10 items-center gap-0.5 rounded-lg bg-muted p-1">
        {abas.map((a) => (
          <Link
            key={a.chave}
            href={a.href}
            prefetch={false}
            aria-current={a.chave === aba ? "page" : undefined}
            className={cn(
              "inline-flex h-8 items-center whitespace-nowrap rounded-md px-3.5 text-sm font-medium transition-colors",
              a.chave === aba ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {a.rotulo}
          </Link>
        ))}
      </nav>
      {aba === "regional" && (
        <nav aria-label="Detalhe da regional" className="flex gap-6 border-b border-border">
          {DETALHES.map((d) => (
            <Link
              key={d.chave}
              href={hrefDaDre(d.caminho, filtros)}
              prefetch={false}
              aria-current={d.chave === detalhe ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 px-0.5 pb-2.5 text-sm font-medium transition-colors",
                d.chave === detalhe
                  ? "border-california-red text-california-red"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {d.rotulo}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

/** O filtro "Plano de contas" das telas da DRE que saem nos dois planos. */
export function FiltroDoPlano({ plano, href }: { plano: PlanoDaDre; href: (plano: PlanoDaDre) => string }) {
  return (
    <Filtro rotulo="Plano de contas">
      <Opcao href={href("atual")} ativa={plano === "atual"}>
        Atual
      </Opcao>
      <Opcao href={href("novo")} ativa={plano === "novo"}>
        Novo (em validação)
      </Opcao>
    </Filtro>
  );
}

/** O título da tela: "DRE", com o período quando há. */
export function tituloDaDre(ano: number | null, trimestre: number | null): string {
  if (ano === null) return "DRE";
  return `DRE ${trimestre ? `${trimestre}T ` : ""}${ano}`;
}
