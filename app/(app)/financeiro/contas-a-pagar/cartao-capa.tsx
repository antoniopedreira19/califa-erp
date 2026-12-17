"use client";

/**
 * A capa da aba Cartão (decisão 093, entrega 2): um cartão por card, com a
 * fatura em curso. Até cinco cartões, grade; de seis em diante, lista com
 * busca — a tela decide sozinha, pelo número de cartões. Oito cartões em
 * cards ocupam duas linhas e ~430px; com doze, a planilha some sem rolar.
 */

import * as React from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, CreditCard, Search } from "lucide-react";
import { MarcaDoCartao, nomeDaBandeira } from "@/components/financeiro/marca-do-cartao";
import type { CartaoSemCadastro, FaturaNoCartao } from "@/lib/historico-cartoes/no-cartao";
import { Input } from "@/components/ui/input";
import { cn, formatCurrency } from "@/lib/utils";
import { lerCompetencia, rotuloCurto } from "@/lib/cartoes/competencia";
import type { CartaoDaCapa } from "./cartao-tab";
import {
  BarraDosFiltrosDeColuna,
  celulaTexto,
  celulaValor,
  useFiltrosDeColuna,
  type ColunaFiltravel,
} from "@/components/ui/filtro-de-coluna";

const LIMITE_GRADE = 5;

const ORDEM_DO_STATUS = ["aberta", "fechada", "sem fatura"];

/**
 * As colunas da lista (seis cartões ou mais) que filtram e ordenam pelo
 * título, como no Excel (pedido do Tiago, 09/10/2026, decisão 165 — o mesmo filtro da
 * aba PPs do job). A grade de cards (até cinco) não tem título: fica como
 * está. Fica sem filtro a Ação (o mesmo "Abrir" em toda linha).
 */
const COLUNAS: ColunaFiltravel<CartaoDaCapa>[] = [
  {
    // A busca da coluna acha pelo banco e pelos dígitos também, como a
    // busca de cima.
    chave: "cartao",
    rotulo: "Cartão",
    tipo: "texto",
    celula: (c) => ({
      ...celulaTexto(c.cartao.nome),
      busca: `${c.cartao.nome} ${c.cartao.banco} ${c.cartao.ultimos_4_digitos}`,
    }),
  },
  {
    // A competência é um mês: a lista em ordem de calendário.
    chave: "competencia",
    rotulo: "Competência",
    tipo: "data",
    alinhar: "center",
    celula: (c) =>
      c.emCurso
        ? { valor: c.emCurso.competencia, rotulo: rotuloDaCompetencia(c.emCurso.competencia), ordem: c.emCurso.competencia }
        : { valor: "", rotulo: "(sem fatura)", ordem: "9999-99" },
  },
  {
    chave: "status",
    rotulo: "Status",
    tipo: "texto",
    alinhar: "center",
    celula: (c) => {
      const s = c.emCurso?.status ?? "sem fatura";
      return { ...celulaTexto(s), ordemNaLista: ORDEM_DO_STATUS.indexOf(s) };
    },
  },
  {
    chave: "itens",
    rotulo: "Itens",
    tipo: "valor",
    alinhar: "right",
    celula: (c) =>
      c.emCurso
        ? {
            valor: String(c.emCurso.qtd_itens),
            rotulo: `${c.emCurso.qtd_itens} ${c.emCurso.qtd_itens === 1 ? "item" : "itens"}`,
            ordem: c.emCurso.qtd_itens,
          }
        : { valor: "", rotulo: "(sem fatura)", ordem: -1 },
  },
  {
    chave: "total",
    rotulo: "Fatura em curso",
    tipo: "valor",
    faixa: true,
    alinhar: "right",
    celula: (c) => celulaValor(c.emCurso?.total ?? 0, formatCurrency),
  },
];

/** Os títulos desta tabela não têm o espaçamento largo do botão do filtro. */
const TITULO = "tracking-normal";

export interface FiltroDaCapa {
  busca: string;
  soAbertas: boolean;
}
export const FILTRO_DA_CAPA_VAZIO: FiltroDaCapa = { busca: "", soAbertas: false };

export function CartaoCapa({
  capa,
  pending,
  onAbrir,
  lancarPagamento,
  filtro,
  onFiltro,
  historico,
  semCadastro,
  onAbrirHistorico,
}: {
  capa: CartaoDaCapa[];
  /** As faturas da planilha de cada cartão cadastrado, da mais nova para a mais antiga. */
  historico: Record<string, FaturaNoCartao[]>;
  /** Os cartões da planilha que ninguém assumiu: em uso sem cadastro, e encerrados. */
  semCadastro: CartaoSemCadastro[];
  onAbrirHistorico: (chave: string) => void;
  pending: boolean;
  onAbrir: (cartaoId: string) => void;
  lancarPagamento: React.ReactNode;
  /** Busca e "só abertas" moram na aba, e não aqui: a capa desmonta quando
   *  a fatura abre, e o filtro tem de estar lá quando ela volta (decisão
   *  108 — o filtro dura enquanto a pessoa está na página). */
  filtro: FiltroDaCapa;
  onFiltro: (filtro: FiltroDaCapa) => void;
}) {
  const { busca, soAbertas } = filtro;
  const setBusca = (valor: string) => onFiltro({ ...filtro, busca: valor });

  const totalAbertas = capa.reduce(
    (s, c) => s + (c.emCurso?.status === "aberta" ? c.emCurso.total : 0),
    0,
  );

  // A busca e "Só com fatura aberta" vêm antes; os títulos filtram depois.
  // (Calculado antes da saída de "nenhum cartão": gancho não fica atrás de
  // `return`.)
  const q = busca.trim().toLowerCase();
  const doTopo = React.useMemo(
    () =>
      capa.filter((c) => {
        if (soAbertas && c.emCurso?.status !== "aberta") return false;
        if (!q) return true;
        return (
          c.cartao.nome.toLowerCase().includes(q) ||
          c.cartao.banco.toLowerCase().includes(q) ||
          c.cartao.ultimos_4_digitos.includes(q)
        );
      }),
    [capa, soAbertas, q],
  );
  const colunas = useFiltrosDeColuna(doTopo, COLUNAS, { guardarEm: "contas-a-pagar-cartao-capa" });

  if (capa.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end gap-3">{lancarPagamento}</div>
        <div className="rounded-2xl border border-dashed border-border py-16 text-center">
          <CreditCard className="mx-auto h-6 w-6 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">
            Nenhum cartão de crédito ativo. Cadastre um em Configurações para
            as faturas aparecerem aqui.
          </p>
        </div>
      </div>
    );
  }

  const emUsoSemCadastro = semCadastro.filter((c) => c.emUso);
  const encerrados = semCadastro.filter((c) => !c.emUso);
  const lista = capa.length > LIMITE_GRADE;
  // Na grade não há título para filtrar: ela mostra o que passou em cima.
  const visiveis = lista ? colunas.visiveis : doTopo;

  return (
    <div
      className={cn("space-y-4 transition-opacity", pending && "opacity-60")}
      aria-busy={pending || undefined}
    >
      <div className="flex flex-wrap items-center gap-3">
        {lista && (
          <>
            <div className="relative w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar cartão…"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="pl-9"
              />
            </div>
            <button
              type="button"
              onClick={() => onFiltro({ ...filtro, soAbertas: !soAbertas })}
              className={cn(
                "rounded-lg border px-3 py-2 text-xs font-semibold transition-colors",
                soAbertas
                  ? "border-california-red bg-california-red text-white"
                  : "border-border bg-white text-muted-foreground hover:border-california-red/50",
              )}
            >
              Só com fatura aberta
            </button>
          </>
        )}
        <div className="ml-auto flex items-center gap-3">
          <span className="text-xs text-muted-foreground">
            Total em faturas abertas{" "}
            <span className="font-mono text-sm font-semibold text-foreground">
              {formatCurrency(totalAbertas)}
            </span>
          </span>
          {lancarPagamento}
        </div>
      </div>

      {lista && colunas.ativo && (
        <BarraDosFiltrosDeColuna
          visiveis={colunas.visiveis.length}
          total={colunas.total}
          singular="cartão"
          plural="cartões"
          onLimpar={colunas.limpar}
        />
      )}

      <TituloDoGrupo titulo="Ativos" n={capa.length + emUsoSemCadastro.length} />

      {!lista ? (
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          {visiveis.map((c) => (
            <CardCartao
              key={c.cartao.id}
              item={c}
              ultima={historico[c.cartao.id]?.[0] ?? null}
              anteriores={finaisAnteriores(historico[c.cartao.id], c.cartao.ultimos_4_digitos)}
              onAbrir={() => onAbrir(c.cartao.id)}
            />
          ))}
          {emUsoSemCadastro.map((c) => (
            <CardSemCadastro key={c.chave} c={c} onAbrir={() => onAbrirHistorico(c.chave)} />
          ))}
        </div>
      ) : doTopo.length === 0 ? (
        // Vazio da busca e do "Só com fatura aberta". Se foram os títulos,
        // a tabela fica (com eles, para desfazer).
        <div className="rounded-xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
          Nenhum cartão corresponde ao filtro.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-left">{colunas.titulo("cartao", TITULO)}</th>
                <th className="px-3 py-2.5 text-center">{colunas.titulo("competencia", TITULO)}</th>
                <th className="px-3 py-2.5 text-center">{colunas.titulo("status", TITULO)}</th>
                <th className="px-3 py-2.5 text-right">{colunas.titulo("itens", TITULO)}</th>
                <th className="px-3 py-2.5 text-right">{colunas.titulo("total", TITULO)}</th>
                <th className="w-24 px-3 py-2.5 text-center">Ação</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    Nenhum cartão com esse filtro.
                  </td>
                </tr>
              )}
              {visiveis.map((c) => (
                <tr
                  key={c.cartao.id}
                  onClick={() => onAbrir(c.cartao.id)}
                  className="group cursor-pointer border-b border-border last:border-0 transition-colors hover:bg-muted/40"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <MarcaDoCartao banco={c.cartao.banco} bandeira={c.cartao.bandeira} />
                      <div className="min-w-0">
                        <div className="font-semibold">{c.cartao.nome}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {c.cartao.banco} · {subtituloDoCartao(c)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-center font-mono text-xs">
                    {c.emCurso ? rotuloDaCompetencia(c.emCurso.competencia) : "—"}
                  </td>
                  <td className="px-3 py-3 text-center">
                    {c.emCurso ? (
                      <ChipStatus status={c.emCurso.status} />
                    ) : (
                      <span className="text-xs text-muted-foreground">sem fatura</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs text-muted-foreground">
                    {c.emCurso ? `${c.emCurso.qtd_itens} ${c.emCurso.qtd_itens === 1 ? "item" : "itens"}` : "—"}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-semibold">
                    {c.emCurso ? formatCurrency(c.emCurso.total) : "—"}
                  </td>
                  <td className="px-3 py-3 text-center text-xs font-semibold text-california-red">
                    <span className="inline-flex items-center gap-1">
                      Abrir <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        O item entra na fatura quando o pagamento é confirmado em Títulos a
        Pagar com forma &ldquo;cartão&rdquo;; a fatura fechada vira um título
        único lá, e é lá que a baixa dela acontece.
      </p>

      {lista && emUsoSemCadastro.length > 0 && (
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          {emUsoSemCadastro.map((c) => (
            <CardSemCadastro key={c.chave} c={c} onAbrir={() => onAbrirHistorico(c.chave)} />
          ))}
        </div>
      )}

      {encerrados.length > 0 && <Encerrados cartoes={encerrados} onAbrir={onAbrirHistorico} />}
    </div>
  );
}

function TituloDoGrupo({ titulo, n, children }: { titulo: string; n: number; children?: React.ReactNode }) {
  return (
    <div className="flex w-fit items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      {titulo}
      <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums">{n}</span>
      {children}
    </div>
  );
}

/** Os finais que este cartão substituiu e que têm fatura na planilha, do mais novo ao mais antigo. */
function finaisAnteriores(faturas: FaturaNoCartao[] | undefined, atual: string): string[] {
  return [...new Set((faturas ?? []).flatMap((f) => f.finais))].filter((f) => f !== atual);
}

/** Em uso pela planilha, mas fora do cadastro: não recebe lançamento. */
function CardSemCadastro({ c, onAbrir }: { c: CartaoSemCadastro; onAbrir: () => void }) {
  return (
    <div className="flex flex-col rounded-2xl border border-dashed border-border bg-transparent p-4">
      <div className="flex items-start gap-3">
        <MarcaDoCartao banco={c.banco} bandeira={c.bandeira} />
        <div className="min-w-0">
          <p className="truncate text-[14.5px] font-semibold" title={c.titular}>{c.titular}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {[c.final ? `•••• ${c.final}` : "sem final", c.banco].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      <p className="mt-3 text-[12px] text-amber-800">Em uso na planilha, sem cadastro no sistema.</p>
      <div className="mt-auto flex items-center justify-between border-t border-border pt-2 text-[11px] font-semibold">
        <Link href="/financeiro/cadastros/cartoes-credito" prefetch={false} className="text-muted-foreground hover:text-california-red">
          Cadastrar
        </Link>
        <button type="button" onClick={onAbrir} className="inline-flex items-center gap-1 text-california-red hover:underline">
          Ver histórico <ArrowRight className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

/** Os encerrados: só consulta, recolhidos para não disputar com os ativos. */
function Encerrados({ cartoes, onAbrir }: { cartoes: CartaoSemCadastro[]; onAbrir: (chave: string) => void }) {
  const [aberto, setAberto] = React.useState(true);
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <button type="button" aria-expanded={aberto} onClick={() => setAberto((v) => !v)} className="group block">
        <TituloDoGrupo titulo="Encerrados" n={cartoes.length}>
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform group-hover:text-california-red", !aberto && "-rotate-90")} />
        </TituloDoGrupo>
      </button>
      {aberto && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cartoes.map((c) => (
            <button
              key={c.chave}
              type="button"
              onClick={() => onAbrir(c.chave)}
              className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-california-red/60"
            >
              <MarcaDoCartao banco={c.banco} bandeira={c.bandeira} apagado />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-muted-foreground" title={c.titular}>{c.titular}</span>
                <span className="block text-[11px] text-muted-foreground">
                  {[c.final ? `•••• ${c.final}` : "sem final", nomeDaBandeira(c.bandeira)].filter(Boolean).join(" · ")}
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  {rotuloDaCompetencia(c.de)} a {rotuloDaCompetencia(c.ate)} · <span className="font-mono">{formatCurrency(c.total)}</span>
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function CardCartao({
  item,
  ultima,
  anteriores,
  onAbrir,
}: {
  item: CartaoDaCapa;
  /** A última fatura da planilha, quando não há uma em curso no sistema. */
  ultima: FaturaNoCartao | null;
  anteriores: string[];
  onAbrir: () => void;
}) {
  const { cartao, emCurso } = item;
  const valor = emCurso ? emCurso.total : ultima?.total ?? null;
  return (
    <button
      type="button"
      onClick={onAbrir}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card text-left shadow-soft transition-colors hover:border-california-red/60"
    >
      <span className="flex items-start gap-3 p-4 pb-0">
        <MarcaDoCartao banco={cartao.banco} bandeira={cartao.bandeira} />
        <span className="min-w-0">
          <span className="block truncate text-[14.5px] font-semibold" title={cartao.nome}>{cartao.nome}</span>
          <span className="mt-0.5 block text-[11px] text-muted-foreground">
            {cartao.banco} · {nomeDaBandeira(cartao.bandeira)} •••• {cartao.ultimos_4_digitos}
          </span>
        </span>
      </span>
      <span className="flex w-full flex-1 flex-col p-4 pt-3">
        <span className="font-mono text-xl font-semibold">{valor === null ? "—" : formatCurrency(valor)}</span>
        <span className="mt-0.5 text-[11px] text-muted-foreground">
          {emCurso
            ? `fecha dia ${cartao.dia_fechamento_fatura ?? "—"}`
            : ultima
              ? `última fatura, vence ${rotuloDaCompetencia(ultima.vencimento)} · planilha`
              : "nenhuma fatura"}
        </span>
        {anteriores.length > 0 && (
          <span className="mt-0.5 text-[11px] text-muted-foreground">antes: {anteriores.map((f) => `•••• ${f}`).join(", ")}</span>
        )}
        <span aria-hidden className="mt-auto pt-3" />
        <span className="flex items-center justify-between border-t border-border pt-2 text-[11px] text-muted-foreground">
          {emCurso ? (
            <span className="inline-flex items-center gap-1.5">
              {rotuloDaCompetencia(emCurso.competencia)} · <ChipStatus status={emCurso.status} />
            </span>
          ) : (
            <span>sem fatura aberta</span>
          )}
          <span className="inline-flex items-center gap-1 font-semibold text-california-red">
            Abrir <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
          </span>
        </span>
      </span>
    </button>
  );
}

export function ChipStatus({ status }: { status: "aberta" | "fechada" | "paga" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold",
        status === "aberta" && "border-[#fde68a] bg-[#fffbeb] text-[#92400e]",
        status === "fechada" && "border-slate-300 bg-slate-100 text-slate-700",
        status === "paga" && "border-emerald-200 bg-emerald-50 text-emerald-700",
      )}
    >
      {status}
    </span>
  );
}

export function subtituloDoCartao(c: CartaoDaCapa): string {
  const partes = [
    `•••• ${c.cartao.ultimos_4_digitos}`,
    c.cartao.bandeira.toUpperCase(),
  ];
  if (c.cartao.dia_fechamento_fatura) partes.push(`fecha ${c.cartao.dia_fechamento_fatura}`);
  return partes.join(" · ");
}

function rotuloDaCompetencia(chave: string): string {
  const c = lerCompetencia(chave);
  return c ? rotuloCurto(c) : chave;
}
