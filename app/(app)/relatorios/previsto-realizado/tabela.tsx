"use client";

import * as React from "react";
import { AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import {
  celula, celulaDe, chaveMes, MES3, MESES, resultado, SEM_CATEGORIA, temMovimento, tendencia,
  type Categoria, type Celula, type Natureza, type Plano, type Tabela,
} from "@/lib/relatorios/previsto-realizado";
import { Diferenca, Percentual, TD, Valor, ValorAbre } from "./celulas";
import type { Alvo } from "./titulos-drawer";

export type Visao = "mes" | "trimestre" | "ano";
export type Medida = "previsto" | "tendencia" | "diferenca" | "percentual";

type Linha = {
  chave: string;
  tipo: "sem" | "natureza" | "grupo" | "subgrupo" | "categoria";
  rotulo: string;
  natureza: Natureza;
  categorias: Categoria[];
};

const COLUNA_CURTA = "px-1.5 text-[12.5px]";
const BORDA = "border-l border-l-border";
const CABECALHO = "bg-muted px-2.5 py-2 text-right text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
const FAIXA = "bg-muted px-2.5 pt-2.5 text-left text-xs font-semibold text-foreground";
const RECUO: Record<Linha["tipo"], string> = { sem: "pl-4", natureza: "pl-4", grupo: "pl-4", subgrupo: "pl-7", categoria: "pl-12" };

/** As linhas visíveis, na ordem do plano: alerta, natureza, grupo, abertura, categoria. */
function montarLinhas(tabela: Tabela, plano: Plano, meses: string[], soComMovimento: boolean, fechados: Set<string>): Linha[] {
  const linhas: Linha[] = [];
  if (temMovimento(celula(tabela, SEM_CATEGORIA, meses))) linhas.push({ chave: SEM_CATEGORIA, tipo: "sem", rotulo: "Sem categoria", natureza: "receita", categorias: [] });
  for (const natureza of ["receita", "despesa"] as const) {
    const grupos = plano.filter((g) => g.natureza === natureza);
    linhas.push({ chave: natureza, tipo: "natureza", rotulo: natureza === "receita" ? "Receitas" : "Despesas", natureza, categorias: grupos.flatMap((g) => g.categorias) });
    for (const g of grupos) {
      // "A classificar" não é categoria do plano: só aparece quando tem valor.
      const visiveis = g.categorias.filter((c) => temMovimento(celula(tabela, c.id, meses)) || (c.subtipoId !== null && !soComMovimento));
      if (!visiveis.length) continue;
      linhas.push({ chave: g.id, tipo: "grupo", rotulo: g.nome, natureza, categorias: g.categorias });
      if (fechados.has(g.id)) continue;
      let aberto: string | null = null;
      for (const c of visiveis) {
        const sub = c.subgrupo && `${g.id}|${c.subgrupo}`;
        if (sub && sub !== aberto) linhas.push({ chave: sub, tipo: "subgrupo", rotulo: c.subgrupo!, natureza, categorias: g.categorias.filter((x) => x.subgrupo === c.subgrupo) });
        aberto = sub;
        if (!sub || !fechados.has(sub)) linhas.push({ chave: c.id, tipo: "categoria", rotulo: c.nome, natureza, categorias: [c] });
      }
    }
  }
  return linhas;
}

export function TabelaPrevistoRealizado({
  tabela, plano, ano, mes, visao, medida, soComMovimento, mesCorrente, justificativas, onAbrir,
}: {
  tabela: Tabela;
  plano: Plano;
  ano: number;
  mes: number;
  visao: Visao;
  medida: Medida;
  soComMovimento: boolean;
  mesCorrente: string;
  justificativas: Record<string, string>;
  onAbrir: (a: Alvo) => void;
}) {
  const [fechados, setFechados] = React.useState<Set<string>>(new Set());
  const alternar = (chave: string) =>
    setFechados((s) => {
      const n = new Set(s);
      if (!n.delete(chave)) n.add(chave);
      return n;
    });

  const doAno = React.useMemo(() => Array.from({ length: 12 }, (_, i) => chaveMes(ano, i + 1)), [ano]);
  const tri = [0, 1, 2].map((i) => Math.floor((mes - 1) / 3) * 3 + 1 + i);
  const ateOMes = doAno.slice(0, mes);
  const ateOTri = doAno.slice(0, tri[2]);
  // O acumulado também está na tela: a categoria só some quando não tem número em coluna nenhuma.
  const naTela = visao === "mes" ? ateOMes : visao === "trimestre" ? ateOTri : doAno;
  const linhas = montarLinhas(tabela, plano, naTela, soComMovimento, fechados);

  const valorDe = (l: Linha, meses: string[]) => (l.tipo === "sem" ? celula(tabela, SEM_CATEGORIA, meses) : celulaDe(tabela, l.categorias, meses));
  const abrir = (l: Linha, meses: string[], situacao: Alvo["situacao"], c: Celula) =>
    onAbrir({
      titulo: l.rotulo,
      lado: l.natureza === "receita" ? "entrada" : "saida",
      subtipos: l.categorias.flatMap((x) => (x.subtipoId ? [x.subtipoId] : [])),
      tipos: l.categorias.flatMap((x) => (x.subtipoId ? [] : [x.tipoId])),
      semCategoria: l.tipo === "sem",
      meses,
      situacao,
      celula: c,
    });

  const larguras =
    visao === "mes" ? [330, 128, 128, 144, 128, 78, 0, 132, 136, 128, 78]
      : visao === "trimestre" ? [280, ...Array<number>(9).fill(0), 124, 124, 116]
        : [290, ...Array<number>(13).fill(0)];

  const cabecalho =
    visao === "mes" ? (
      <>
        <tr>
          <th className="bg-muted" />
          <th colSpan={6} className={cn(FAIXA, BORDA)}>{MESES[mes - 1]} de {ano}</th>
          <th colSpan={4} className={cn(FAIXA, BORDA)}>Acumulado {mes === 1 ? "jan" : `jan–${MES3[mes - 1].toLowerCase()}`}</th>
        </tr>
        <tr>
          <th className={cn(CABECALHO, "px-4 text-left")}>Categoria</th>
          {["Previsto", "Realizado", "Realizar", "Diferença", "%"].map((t, i) => <th key={t} className={cn(CABECALHO, i === 0 && BORDA)}>{t}</th>)}
          <th className={cn(CABECALHO, "text-left")}>Justificativa</th>
          {["Previsto", "Real. + Realizar", "Diferença", "%"].map((t, i) => <th key={t} className={cn(CABECALHO, i === 0 && BORDA)}>{t}</th>)}
        </tr>
      </>
    ) : visao === "trimestre" ? (
      <>
        <tr>
          <th className="bg-muted" />
          {[...tri.map((m) => MESES[m - 1]), `Acumulado jan–${MES3[tri[2] - 1].toLowerCase()}`].map((t) => <th key={t} colSpan={3} className={cn(FAIXA, BORDA)}>{t}</th>)}
        </tr>
        <tr>
          <th className={cn(CABECALHO, "px-4 text-left")}>Categoria</th>
          {[0, 1, 2, 3].flatMap((b) => ["Previsto", "Real.+Realizar", "Diferença"].map((t, i) => <th key={`${b}${t}`} className={cn(CABECALHO, "px-1.5 text-[10.5px] tracking-normal", i === 0 && BORDA)}>{t}</th>))}
        </tr>
      </>
    ) : (
      <tr>
        <th className={cn(CABECALHO, "px-4 text-left")}>Categoria</th>
        {doAno.map((m, i) => <th key={m} className={cn(CABECALHO, m === mesCorrente && "text-california-red")}>{MES3[i]}</th>)}
        <th className={cn(CABECALHO, BORDA)}>Ano</th>
      </tr>
    );

  /** As células de uma linha; no rodapé não há título para abrir. */
  const celulas = (valor: (meses: string[]) => Celula, natureza: Natureza, l: Linha | null) => {
    const numero = (v: number, c: Celula, meses: string[], situacao: Alvo["situacao"], casas = 2) =>
      l ? (
        <ValorAbre
          valor={v}
          casas={casas}
          atraso={visao === "mes" && situacao === "aberto" ? c.atraso : 0}
          atrasoFora={natureza === "receita"}
          rotulo={`${situacao === "realizado" ? "Realizado" : situacao === "aberto" ? "Realizar" : "Realizado + Realizar"} de ${l.rotulo}`}
          onAbrir={() => abrir(l, meses, situacao, c)}
        />
      ) : (
        <Valor v={v} casas={casas} />
      );

    if (visao === "mes") {
      const m = [doAno[mes - 1]], c = valor(m), y = valor(ateOMes);
      const cat = l?.tipo === "categoria" ? l.categorias[0] : null;
      const texto = cat?.subtipoId ? justificativas[`${cat.subtipoId}|${cat.lado}|${m[0]}`] : undefined;
      return (
        <>
          <td className={cn(TD, BORDA)}><Valor v={c.previsto} /></td>
          <td className={TD}>{numero(c.realizado, c, m, "realizado")}</td>
          <td className={TD}>{numero(c.realizar, c, m, "aberto")}</td>
          <td className={TD}><Diferenca c={c} natureza={natureza} /></td>
          <td className={TD}><Percentual c={c} natureza={natureza} /></td>
          <td className="px-2.5 py-1.5 text-xs leading-snug">{texto && <TruncateTooltip linhas={2} text={texto} />}</td>
          <td className={cn(TD, BORDA)}><Valor v={y.previsto} /></td>
          <td className={TD}>{numero(tendencia(y), y, ateOMes, "ambos")}</td>
          <td className={TD}><Diferenca c={y} natureza={natureza} /></td>
          <td className={TD}><Percentual c={y} natureza={natureza} /></td>
        </>
      );
    }
    if (visao === "trimestre") {
      return [...tri.map((m) => [doAno[m - 1]]), ateOTri].map((meses, i) => {
        const c = valor(meses);
        return (
          <React.Fragment key={i}>
            <td className={cn(TD, COLUNA_CURTA, BORDA)}><Valor v={c.previsto} /></td>
            <td className={cn(TD, COLUNA_CURTA)}>{numero(tendencia(c), c, meses, "ambos")}</td>
            <td className={cn(TD, COLUNA_CURTA)}><Diferenca c={c} natureza={natureza} /></td>
          </React.Fragment>
        );
      });
    }
    return [...doAno.map((m) => [m]), doAno].map((meses, i) => {
      const c = valor(meses);
      return (
        <td key={i} className={cn(TD, COLUNA_CURTA, i === 12 && BORDA, i === 12 && "font-semibold")}>
          {medida === "previsto" ? <Valor v={c.previsto} casas={0} />
            : medida === "tendencia" ? numero(tendencia(c), c, meses, "ambos", 0)
              : medida === "diferenca" ? <Diferenca c={c} natureza={natureza} casas={0} />
                : <Percentual c={c} natureza={natureza} />}
        </td>
      );
    });
  };

  return (
    <div className="relative max-h-[calc(100vh-120px)] overflow-auto rounded-2xl border border-border bg-card shadow-soft" tabIndex={0} role="region" aria-label="Previsto x Realizado por categoria">
      <table className="w-full table-fixed border-separate border-spacing-0 text-[13px]" style={{ minWidth: 1560 }}>
        <colgroup>{larguras.map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
        <thead className="sticky top-0 z-20">{cabecalho}</thead>
        <tbody className="[&_td]:border-b [&_td]:border-b-border">
          {linhas.map((l) => (
            <tr
              key={l.chave}
              className={cn(
                l.tipo === "natureza" ? "bg-[#f1f1f1]" : l.tipo === "sem" ? "bg-amber-50" : "bg-card",
                (l.tipo === "natureza" || l.tipo === "grupo") && "font-semibold",
                l.tipo === "subgrupo" && "font-medium",
                l.tipo === "categoria" && "hover:bg-accent/60",
              )}
            >
              <td className={cn("py-2 pr-2", RECUO[l.tipo], l.tipo === "categoria" && l.categorias[0].subgrupo && "pl-[68px]")}>
                {l.tipo === "grupo" || l.tipo === "subgrupo" ? (
                  <button type="button" aria-expanded={!fechados.has(l.chave)} onClick={() => alternar(l.chave)} className="flex w-full items-center gap-1.5 text-left hover:text-california-red">
                    {fechados.has(l.chave) ? <ChevronRight className="h-3.5 w-3.5 shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0" />}
                    <span className="truncate">{l.rotulo}</span>
                  </button>
                ) : l.tipo === "sem" ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800"><AlertTriangle className="h-3.5 w-3.5" />{l.rotulo}</span>
                ) : l.tipo === "natureza" ? (
                  <span className="uppercase tracking-wide">{l.rotulo}</span>
                ) : (
                  <TruncateTooltip linhas={2} text={l.rotulo} className={cn(l.categorias[0].subtipoId === null && "italic text-amber-700")} />
                )}
              </td>
              {celulas((meses) => valorDe(l, meses), l.natureza, l)}
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky bottom-0 z-20">
          <tr className="bg-california-dark font-semibold text-white [&_.text-\[\#1d4ed8\]]:text-[#9cc2ff] [&_.text-red-600]:text-[#ff9a9a] [&_td]:border-l-white/15 [&_td]:py-3">
            <td className="pl-4">Resultado (receitas − despesas)</td>
            {celulas((meses) => resultado(tabela, plano, meses), "receita", null)}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
