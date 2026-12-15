"use client";

import * as React from "react";
import Link from "next/link";
import { ExternalLink, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogTitle, DrawerContent } from "@/components/ui/dialog";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { linkDoRecorte } from "@/lib/financeiro/resumo";
import {
  foraDaConta, formatar, MES3, parteNoFiltro, tendencia,
  type Celula, type Filtro, type Lado, type Rateio, type TituloDoPainel,
} from "@/lib/relatorios/previsto-realizado";
import { titulosDoNumero } from "./actions";

export type Alvo = {
  titulo: string;
  lado: Lado;
  subtipos: string[];
  tipos: string[];
  semCategoria: boolean;
  meses: string[];
  situacao: "realizado" | "aberto" | "ambos";
  /** O número clicado: os totais do painel saem dele. */
  celula: Celula;
};

const br = (d: string | null) => (d ? d.split("-").reverse().join("/") : "Sem data");
const brCurto = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
const nomeDoMes = (m: string) => `${MES3[Number(m.slice(5, 7)) - 1].toLowerCase()}/${m.slice(0, 4)}`;

/** O que o título tem de particular: atraso, prorrogação, parcial, retenção, juros. */
function marcasDe(t: TituloDoPainel): string[] {
  const m: string[] = [];
  if (t.situacao === "aberto" && t.vencimento && t.vencimento_original && t.vencimento_original < t.vencimento)
    m.push(`Prorrogado de ${brCurto(t.vencimento_original)} para ${brCurto(t.vencimento)}`);
  const valor = Math.abs(t.valor) + (t.retido ?? 0);
  if (t.titulo_valor && valor < t.titulo_valor - 0.01 && t.origem !== "historico" && !t.juros_de_baixa)
    m.push(t.situacao === "aberto" ? `Saldo de ${formatar(t.titulo_valor)}` : `Parte de ${formatar(t.titulo_valor)}`);
  if (t.retido) m.push(`Retido na fonte: ${formatar(t.retido)}`);
  if (t.juros_de_baixa) m.push("Juros e multa");
  if (t.origem === "devolucao") m.push("Devolução de verba");
  return m;
}

function linkDoTitulo(t: TituloDoPainel): string | null {
  if (t.situacao !== "aberto" || !t.titulo_id || !["pp", "avulsa", "desembolso", "titulo"].includes(t.origem)) return null;
  return linkDoRecorte(t.dinheiro === "entrada" ? "receber" : "pagar", { titulo: t.titulo_id });
}

export function TitulosDrawer({
  alvo, ano, filtro, rateio, regionais, onFechar,
}: {
  alvo: Alvo | null;
  ano: number;
  filtro: Filtro;
  rateio: Rateio;
  regionais: { id: string; nome: string }[];
  onFechar: () => void;
}) {
  // O último alvo segue na tela enquanto o painel desliza para fora.
  const [visivel, setVisivel] = React.useState<Alvo | null>(alvo);
  const [titulos, setTitulos] = React.useState<TituloDoPainel[]>([]);
  const [total, setTotal] = React.useState<number | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [carregando, setCarregando] = React.useState(false);
  const pedido = React.useRef(0);

  const buscar = React.useCallback(
    async (a: Alvo, pular: number) => {
      const meu = ++pedido.current;
      setCarregando(true);
      setErro(null);
      const r = await titulosDoNumero({
        ano, meses: a.meses, lado: a.lado, subtipos: a.subtipos, tipos: a.tipos, situacao: a.situacao, pular,
      }).catch(() => ({ erro: "Não foi possível abrir os títulos. Tente de novo." }));
      // Fechou ou trocou de número enquanto a resposta vinha.
      if (meu !== pedido.current) return;
      setCarregando(false);
      if ("erro" in r) return setErro(r.erro);
      setTotal(r.total);
      setTitulos((antes) => (pular ? [...antes, ...r.titulos] : r.titulos));
    },
    [ano],
  );

  React.useEffect(() => {
    if (!alvo) {
      pedido.current++;
      return;
    }
    setVisivel(alvo);
    setTitulos([]);
    setTotal(null);
    void buscar(alvo, 0);
  }, [alvo, buscar]);

  const a = visivel;
  if (!a) return null;
  const nomeDaRegional = (id: string) => regionais.find((r) => r.id === id)?.nome ?? "—";
  const linhas = titulos
    .map((t) => {
      const v = t.partes.reduce((s, p) => s + p.valor * parteNoFiltro(p.empresa_id, p.regional_id, filtro, rateio), 0);
      const doTitulo = [...new Set(t.partes.map((p) => p.regional_id))];
      return {
        t,
        valor: a.semCategoria && t.dinheiro === "saida" ? -Math.abs(v) : v,
        regional: doTitulo.length > 1 || !doTitulo[0] ? "Todas (rateio)" : nomeDaRegional(doTitulo[0]),
      };
    })
    .filter((x) => Math.abs(x.valor) >= 0.005);
  const blocos = [
    { rotulo: "Realizado", soma: a.celula.realizado, linhas: linhas.filter((x) => x.t.situacao === "realizado") },
    { rotulo: "Realizar", soma: a.celula.realizar, linhas: linhas.filter((x) => x.t.situacao === "aberto" && !foraDaConta(x.t)) },
    { rotulo: "Em atraso, fora da conta", soma: a.celula.atraso, linhas: linhas.filter((x) => foraDaConta(x.t)) },
  ].filter((b) => b.linhas.length);
  const soma = a.situacao === "realizado" ? a.celula.realizado : a.situacao === "aberto" ? a.celula.realizar : tendencia(a.celula);
  const filtrando = filtro.empresas.length > 0 || filtro.regionais.length > 0;
  const periodo = a.meses.length === 1 ? nomeDoMes(a.meses[0]) : `${nomeDoMes(a.meses[0])} a ${nomeDoMes(a.meses[a.meses.length - 1])}`;

  return (
    <Dialog open={alvo !== null} onOpenChange={(v) => !v && onFechar()}>
      <DrawerContent className="sm:max-w-[980px]">
        <header className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="min-w-0">
            <DialogTitle>{a.titulo}</DialogTitle>
            <DialogDescription className="mt-1.5">
              {a.situacao === "realizado" ? "Realizado" : a.situacao === "aberto" ? "Realizar" : "Realizado + Realizar"} · {periodo}
              {total !== null && !filtrando && ` · ${total.toLocaleString("pt-BR")} ${total === 1 ? "título" : "títulos"}`}
            </DialogDescription>
          </div>
          <DialogClose aria-label="Fechar" className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-california-red">
            <X className="h-4 w-4" />
          </DialogClose>
        </header>

        <div className="relative min-h-0 flex-1 overflow-auto px-6 py-4">
          <table className="w-full table-fixed text-[13px]" style={{ minWidth: 880 }}>
            <colgroup>
              <col style={{ width: 92 }} />
              <col style={{ width: 132 }} />
              <col />
              <col style={{ width: 150 }} />
              <col style={{ width: 118 }} />
              <col style={{ width: 126 }} />
              <col style={{ width: 32 }} />
            </colgroup>
            <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                {["Data", "Documento", "Cliente ou fornecedor", "Job", "Regional", "Valor"].map((t) => (
                  <th key={t} className={cn("px-2 pb-2 font-semibold", t === "Valor" ? "text-right" : "text-left")}>{t}</th>
                ))}
                <th><span className="sr-only">Abrir</span></th>
              </tr>
            </thead>
            {blocos.map((b) => (
              <tbody key={b.rotulo}>
                <tr className="bg-muted/60 font-semibold">
                  <td colSpan={5} className="px-2 py-2">{b.rotulo}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatar(b.soma)}</td>
                  <td />
                </tr>
                {b.linhas.map(({ t, valor, regional }) => {
                  const href = linkDoTitulo(t);
                  return (
                    <tr key={`${t.situacao}${t.origem_id}`} className="border-b border-border align-top">
                      <td className="px-2 py-2 tabular-nums">{/* A previsão do cliente em atraso rola sozinha: a data que diz algo é a do vencimento. */ br(t.atrasado ? t.vencimento : t.data)}</td>
                      <td className="px-2 py-2"><TruncateTooltip linhas={2} text={t.documento} /></td>
                      <td className="px-2 py-2">
                        <TruncateTooltip linhas={2} text={t.parte ?? "—"} />
                        <div className="flex flex-wrap gap-1">
                          {t.atrasado && <span className="mt-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">Em atraso</span>}
                          {marcasDe(t).map((m) => (
                            <span key={m} className="mt-1 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{m}</span>
                          ))}
                        </div>
                      </td>
                      <td className="px-2 py-2"><TruncateTooltip linhas={2} text={t.job ?? "—"} /></td>
                      <td className="px-2 py-2">{regional}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{formatar(valor)}</td>
                      <td className="py-1.5">
                        {href && (
                          <Link href={href} prefetch={false} aria-label={`Abrir ${t.documento}`} title="Abrir o título" className="inline-block rounded p-1 text-muted-foreground hover:text-california-red">
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
          {carregando && (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Buscando os títulos…
            </p>
          )}
          {erro && (
            <div role="alert" className="flex flex-col items-center gap-3 py-8 text-sm text-red-600">
              {erro}
              <Button variant="outline" size="sm" onClick={() => void buscar(a, titulos.length)}>Tentar de novo</Button>
            </div>
          )}
          {!carregando && !erro && total !== null && titulos.length < total && (
            <div className="flex justify-center py-4">
              <Button variant="outline" size="sm" onClick={() => void buscar(a, titulos.length)}>
                Mostrar mais ({(total - titulos.length).toLocaleString("pt-BR")})
              </Button>
            </div>
          )}
        </div>

        <footer className="flex justify-between border-t border-border px-6 py-4 text-sm font-semibold">
          <span>Total</span>
          <span className="tabular-nums">R$ {formatar(soma)}</span>
        </footer>
      </DrawerContent>
    </Dialog>
  );
}
