"use client";

/**
 * A aba Movimentação da conta: o realizado e o previsto da conta no
 * período, com o saldo linha a linha, como no planilhão.
 *
 * Tudo que filtra vai ao SERVIDOR (situação, entrada/saída, busca, página):
 * a tela recebe só a página aberta, nunca a conta inteira.
 *
 * O previsto sem conta cai na conta padrão (entrada na BB California, saída
 * na California Santander). O Financeiro troca a conta de um previsto aqui;
 * a baixa continua escolhendo a conta real.
 */

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeftRight, CheckCheck, ChevronLeft, ChevronRight, Eye, Loader2, Pencil, Search, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BotaoDetalhes } from "@/components/financeiro/detalhes-do-titulo/botao-detalhes";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Valor } from "@/components/valores-ocultos";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { MenuNovoLancamento } from "./menu-novo-lancamento";
import { conciliarNaMao, lerBaixaDaLinha, trocarContaPrevista } from "./actions-movimentacao";
import { BaixaDaLinhaDialogos, CancelarBaixaDaLinhaDialog, type BaixaAberta } from "./baixa-da-linha";
import { BarraDaConta, Caixa, TrocarContaEmLoteDialog, useLinhasMarcadas } from "./conta-em-lote";
import { AlterarDataEmLoteDialog } from "./data-em-lote";
import { BotaoImportar, ImportarPlanilhaDialog } from "./importar-planilha";
import { motivoDaSugestao, semCifrao } from "./leitura-da-comparacao";
import { carregarDocumentoDaLinha, DocumentoDaLinha, type DocumentoAberto } from "./documento-da-linha";
import {
  OPCOES_POR_PAGINA,
  POR_PAGINA,
  type FiltroDeSituacao,
  type FiltroDeTipo,
  type FiltrosDaMovimentacao,
  type LinhaDaMovimentacao,
  type ResumoDaMovimentacao,
  type SituacaoDaLinha,
} from "./movimentacao-tipos";

/** A grade do Extrato (decisão 195), como no Omie: um Valor só (a saída
 *  em vermelho, com o sinal), o Saldo (só o realizado) e o Saldo previsto
 *  (realizado + previsto). */
const GRADE: Array<[string, number | null]> = [
  ["data", 104],
  ["situacao", 132],
  ["valor", 120],
  ["saldo", 128],
  ["saldo_previsto", 128],
  ["descricao", null],
  ["contraparte", 180],
  ["job", 104],
  ["centro", 150],
  ["tri", 50],
  ["empresa", 134],
  ["reg", 52],
  // "Baixar" e ⓘ: a troca da conta fica na Situação (decisão 368).
  ["acao", 116],
];

/** Um número da tabela, sem o "R$" (também quando oculto). */
function Num({ v }: { v: number }) {
  return <Valor texto={semCifrao(v)} mascara="••••••" />;
}

const SITUACAO: Record<SituacaoDaLinha, { rotulo: string; filtro: string; selo: string; linha: string }> = {
  conciliado: {
    rotulo: "Conciliado",
    filtro: "Conciliados",
    selo: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    linha: "",
  },
  a_conciliar: {
    rotulo: "A conciliar",
    filtro: "A conciliar",
    selo: "bg-amber-50 text-amber-800 ring-amber-200",
    linha: "",
  },
  previsto: {
    rotulo: "Previsto",
    filtro: "Previstos",
    selo: "bg-violet-100 text-violet-700 ring-violet-200",
    linha: "bg-violet-50/40",
  },
  atrasado: {
    rotulo: "Atrasado",
    filtro: "Atrasados",
    selo: "bg-red-50 text-california-red ring-red-200",
    linha: "bg-red-50/30",
  },
};

export function AbaMovimentacao({
  contaId,
  contaNome,
  linhas,
  resumo,
  filtros,
  dataAte,
  contas,
  erro,
  comoLivroCaixa = false,
  aplicacao = null,
}: {
  contaId: string;
  contaNome: string;
  linhas: LinhaDaMovimentacao[];
  resumo: ResumoDaMovimentacao;
  filtros: FiltrosDaMovimentacao;
  dataAte: string;
  /** As contas correntes ativas, para onde o previsto pode ir. */
  contas: Array<{ id: string; nome: string }>;
  /** A leitura falhou: a tela diz, em vez de parecer vazia. */
  erro: string | null;
  /** Os saldos vão para o rodapé, e a tabela abre com o saldo anterior e
   *  fecha cada dia com o saldo dele. */
  comoLivroCaixa?: boolean;
  /** A aplicação automática desta corrente (decisão 370): as duas são uma
   *  conta só, e o movimento entre elas só aparece a pedido. */
  aplicacao?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = React.useTransition();
  const [busca, setBusca] = React.useState(filtros.busca);
  React.useEffect(() => setBusca(filtros.busca), [filtros.busca]);
  const [trocando, setTrocando] = React.useState<LinhaDaMovimentacao | null>(null);
  // Trocar a conta de vários previstos de uma vez (decisão 371).
  const marcadas = useLinhasMarcadas(linhas);
  const [trocandoLote, setTrocandoLote] = React.useState(false);
  const [datando, setDatando] = React.useState(false);
  // Importar a planilha de movimentações (decisão 374).
  const [importando, setImportando] = React.useState(false);
  // Sem previsto na página não há o que marcar: a coluna some.
  const comCaixa = marcadas.possiveis > 0;
  const colunas = GRADE.length + (comCaixa ? 1 : 0);
  const [marcando, setMarcando] = React.useState<string | null>(null);
  const [aviso, setAviso] = React.useState<string | null>(null);
  // A baixa e o cancelamento na própria linha (propostas B5 e B8).
  const [feito, setFeito] = React.useState<string | null>(null);
  const [abrindoBaixa, setAbrindoBaixa] = React.useState<string | null>(null);
  const [baixa, setBaixa] = React.useState<BaixaAberta | null>(null);
  const [cancelando, setCancelando] = React.useState<LinhaDaMovimentacao | null>(null);
  // O lápis: a edição direto, sem sair da tela (decisão 356).
  const [documento, setDocumento] = React.useState<DocumentoAberto | null>(null);
  const [abrindoDocumento, setAbrindoDocumento] = React.useState<string | null>(null);

  async function abrirDocumento(l: LinhaDaMovimentacao) {
    const e = l.editar;
    if (abrindoDocumento || (e?.tipo !== "avulsa" && e?.tipo !== "desembolso")) return;
    setAbrindoDocumento(l.chave);
    setAviso(null);
    setFeito(null);
    const r = await carregarDocumentoDaLinha(e.tipo, e.id);
    setAbrindoDocumento(null);
    if (!r.ok) return setAviso(r.erro);
    setDocumento(r.aberto);
  }

  /** "Baixar": lê o título no formato da lista real e abre a mesma baixa
   *  da aba Títulos, com esta conta escolhida. */
  async function abrirBaixa(l: { chave: string }) {
    if (abrindoBaixa) return;
    setAbrindoBaixa(l.chave);
    setAviso(null);
    setFeito(null);
    const r = await lerBaixaDaLinha(l.chave);
    setAbrindoBaixa(null);
    if (!r.ok) return setAviso(r.erro);
    setBaixa(r);
  }

  /** "Novo lançamento": o aviso, e a baixa no "Criar e dar baixa". A guia
   *  de imposto se paga na tela dela. */
  async function criado(mensagem: string, paraBaixar: { lado: "pagar" | "receber" | "imposto"; id: string } | null) {
    if (paraBaixar && paraBaixar.lado !== "imposto") {
      await abrirBaixa({ chave: `avulsa:${paraBaixar.id}` });
    }
    setFeito(paraBaixar?.lado === "imposto" ? `${mensagem} Dê a baixa em Fiscal › Impostos a Pagar.` : mensagem);
    router.refresh();
  }

  function concluido(mensagem: string) {
    marcadas.limpar();
    setBaixa(null);
    setCancelando(null);
    setAviso(null);
    setFeito(mensagem);
    router.refresh();
  }

  // Duplo clique no lançamento realizado: concilia na mão, ou desfaz a
  // conciliação feita na mão. A ligada ao extrato se desfaz na Conciliação
  // automática (oculta, decisão 369); o previsto ainda não passou na conta.
  async function alternarConciliado(l: LinhaDaMovimentacao) {
    if (marcando) return;
    if (l.situacao === "previsto" || l.situacao === "atrasado") {
      setAviso("O previsto ainda não passou na conta: dê a baixa antes de conciliar.");
      return;
    }
    if (l.conciliadoComo === "extrato") {
      setAviso("Este lançamento foi conciliado com o extrato importado do banco: a conciliação dele não se desfaz por aqui.");
      return;
    }
    if (!l.chave.startsWith("lancamento:")) {
      setAviso("Esta linha é da planilha antiga e não se concilia por aqui.");
      return;
    }
    setMarcando(l.chave);
    setAviso(null);
    const r = await conciliarNaMao({ documento: l.chave, conciliar: l.situacao === "a_conciliar" });
    setMarcando(null);
    if (!r.ok) return setAviso(r.erro);
    router.refresh();
  }

  function filtrar(patch: Partial<Record<"mov_sit" | "mov_tipo" | "q" | "pag" | "por" | "internas", string | null>>) {
    const params = new URLSearchParams(searchParams.toString());
    // Trocar o filtro volta à primeira página.
    if (!("pag" in patch)) params.delete("pag");
    Object.entries(patch).forEach(([k, v]) => {
      if (v === null || v === "") params.delete(k);
      else params.set(k, v);
    });
    startTransition(() => {
      router.replace(`/financeiro/conciliacao?${params.toString()}`, { scroll: false });
    });
  }

  // A busca vai ao servidor 400 ms depois da última tecla.
  React.useEffect(() => {
    if (busca === filtros.busca) return;
    const t = setTimeout(() => filtrar({ q: busca.trim() || null }), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);

  const emAbertoAntes = resumo.atrasadosAntes + resumo.previstosAntes;
  const saldoRealizado = resumo.saldoAnterior + resumo.entradasRealizadas - resumo.saidasRealizadas;
  const saldoPrevisto = saldoRealizado + emAbertoAntes + resumo.entradasPrevistas - resumo.saidasPrevistas;
  const detalheDoAnterior = [
    resumo.atrasadosAntes !== 0 && `${formatCurrency(resumo.atrasadosAntes)} em atrasados`,
    resumo.previstosAntes !== 0 && `${formatCurrency(resumo.previstosAntes)} em previstos`,
  ].filter(Boolean);
  const paginas = Math.max(1, Math.ceil(resumo.total / filtros.porPagina));
  // Com filtro ou busca, o saldo do dia não fecha com as linhas à vista.
  const semFiltro = filtros.situacao === "todas" && filtros.tipo === "todos" && !filtros.busca;
  const comSaldos = comoLivroCaixa && semFiltro;
  // Dia de um lançamento só: a linha dele já mostra o saldo.
  const fechaODia = (i: number) =>
    comSaldos && linhas[i - 1]?.data === linhas[i].data && (linhas[i + 1] ? linhas[i + 1].data !== linhas[i].data : filtros.pagina >= paginas);
  const inicio = resumo.total === 0 ? 0 : (filtros.pagina - 1) * filtros.porPagina + 1;
  const fim = Math.min(resumo.total, filtros.pagina * filtros.porPagina);

  return (
    <div className="space-y-4">
      {!comoLivroCaixa && (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Cartao
          rotulo="Saldo anterior"
          valor={resumo.saldoAnterior + emAbertoAntes}
          tom="neutro"
          detalhe={detalheDoAnterior.length ? `Inclui ${detalheDoAnterior.join(" e ")}` : undefined}
          dica={
            detalheDoAnterior.length
              ? `Realizado até a véspera: ${formatCurrency(resumo.saldoAnterior)}. O que venceu antes do período e não foi pago entra aqui, para o saldo previsto dizer quanto vai sobrar.`
              : undefined
          }
        />
        <Cartao
          rotulo="Entradas no período"
          valor={resumo.entradasRealizadas + resumo.entradasPrevistas}
          tom="entrada"
          detalhe={`${formatCurrency(resumo.entradasPrevistas)} previstos`}
        />
        <Cartao
          rotulo="Saídas no período"
          valor={resumo.saidasRealizadas + resumo.saidasPrevistas}
          tom="saida"
          detalhe={`${formatCurrency(resumo.saidasPrevistas)} previstos`}
        />
        <Cartao rotulo="Saldo realizado" valor={saldoRealizado} tom="saldo" detalhe="Só o que já passou na conta" />
        <Cartao
          rotulo={`Saldo previsto · ${formatDate(dataAte).slice(0, 5)}`}
          valor={saldoPrevisto}
          tom="previsto"
          detalhe="Realizado + previsto até o fim do período"
        />
      </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(["todas", "conciliado", "a_conciliar", "previsto", "atrasado"] as FiltroDeSituacao[]).map((k) => (
          <Chip
            key={k}
            ativo={filtros.situacao === k}
            onClick={() => filtrar({ mov_sit: k === "todas" ? null : k })}
          >
            {k === "todas" ? "Todas" : SITUACAO[k].filtro} · {resumo.contagem[k].toLocaleString("pt-BR")}
          </Chip>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {(
          [
            ["todos", "Entradas e saídas"],
            ["entradas", "Entradas"],
            ["saidas", "Saídas"],
          ] as Array<[FiltroDeTipo, string]>
        ).map(([k, rotulo]) => (
          <Chip key={k} ativo={filtros.tipo === k} onClick={() => filtrar({ mov_tipo: k === "todos" ? null : k })}>
            {rotulo}
          </Chip>
        ))}
        {aplicacao && resumo.internas > 0 && (
          <button
            type="button"
            aria-pressed={filtros.internas}
            onClick={() => filtrar({ internas: filtros.internas ? null : "1" })}
            className="inline-flex h-8 items-center gap-1.5 rounded px-1.5 text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            {filtros.internas ? "Esconder" : "Mostrar"} {resumo.internas}{" "}
            {resumo.internas === 1 ? "movimento automático" : "movimentos automáticos"} com a {aplicacao}
          </button>
        )}
        <span className="ml-auto text-[11px] text-muted-foreground">
          Valores em reais · Duplo clique concilia ou desfaz
        </span>
        <BotaoImportar onClick={() => { setAviso(null); setFeito(null); setImportando(true); }} />
        <MenuNovoLancamento onCriado={criado} />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar descrição, fornecedor, job ou valor"
            aria-label="Buscar na movimentação"
            className="h-8 w-full rounded-full border border-border bg-white pl-8 pr-8 text-xs outline-none focus:border-california-red/40"
          />
          {busca && (
            <button
              type="button"
              aria-label="Limpar a busca"
              onClick={() => {
                setBusca("");
                filtrar({ q: null });
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {erro && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-california-red" role="alert">
          {erro}
        </div>
      )}

      {aviso && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status">
          {aviso}
          <button type="button" aria-label="Fechar o aviso" onClick={() => setAviso(null)} className="text-amber-700 hover:text-amber-900">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {feito && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900" role="status">
          {feito}
          <button type="button" aria-label="Fechar o aviso" onClick={() => setFeito(null)} className="text-emerald-700 hover:text-emerald-900">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div
        className={cn(
          "relative overflow-x-auto rounded-xl border border-border bg-card transition-opacity",
          isPending && "opacity-60",
        )}
        aria-busy={isPending || undefined}
      >
        <table className="w-full min-w-[1584px] table-fixed text-sm">
          <colgroup>
            {comCaixa && <col style={{ width: 40 }} />}
            {GRADE.map(([k, w]) => (
              <col key={k} style={w ? { width: w } : undefined} />
            ))}
          </colgroup>
          <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              {comCaixa && (
                <th className="px-0 py-0.5">
                  <Caixa marcada={marcadas.todas} parcial={marcadas.algumas} rotulo={marcadas.todas ? "Tirar os desta página da seleção" : "Selecionar todos os em aberto desta página"} onAlternar={marcadas.alternarTodas} />
                </th>
              )}
              <th className="px-3 py-3 text-left font-semibold">Data</th>
              <th className="px-3 py-3 text-left font-semibold">Situação</th>
              <th className="px-3 py-3 text-right font-semibold">Valor</th>
              <th
                className="px-3 py-3 text-right font-semibold"
                title="Só o que já passou na conta, depois da linha. Não muda com o filtro."
              >
                Saldo
              </th>
              <th
                className="px-3 py-3 text-right font-semibold"
                title="Realizado + previsto, depois da linha. Não muda com o filtro."
              >
                Saldo previsto
              </th>
              <th className="px-3 py-3 text-left font-semibold">Descrição</th>
              <th className="px-3 py-3 text-left font-semibold">Fornecedor / Cliente</th>
              <th className="px-3 py-3 text-left font-semibold">Job</th>
              <th className="px-3 py-3 text-left font-semibold">Centro de custo</th>
              <th className="px-3 py-3 text-center font-semibold">TRI</th>
              <th className="px-3 py-3 text-left font-semibold">Empresa</th>
              <th className="px-3 py-3 text-left font-semibold">REG</th>
              <th className="px-3 py-3" aria-label="Ação" />
            </tr>
          </thead>
          <tbody>
            {linhas.length === 0 && (
              <tr>
                <td colSpan={colunas} className="px-3 py-10 text-center text-sm text-muted-foreground">
                  {filtros.situacao === "todas" && filtros.tipo === "todos" && !filtros.busca
                    ? "Nenhuma movimentação nesta conta no período."
                    : "Nenhuma movimentação com esse filtro."}
                </td>
              </tr>
            )}
            {comSaldos && filtros.pagina === 1 && (
              <LinhaDeSaldo
                comCaixa={comCaixa}
                rotulo="Saldo anterior"
                saldo={resumo.saldoAnterior}
                previsto={resumo.saldoAnterior + emAbertoAntes}
                nota={detalheDoAnterior.length ? "O previsto inclui o que venceu antes do período e não foi pago" : undefined}
              />
            )}
            {linhas.map((l, i) => {
              if (l.interna) {
                return (
                  <React.Fragment key={l.chave}>
                    <LinhaInterna l={l} comCaixa={comCaixa} />
                    {fechaODia(i) && <LinhaDeSaldo comCaixa={comCaixa} rotulo={`Saldo em ${formatDate(l.data).slice(0, 5)}`} saldo={l.saldoRealizado} previsto={l.saldo} />}
                  </React.Fragment>
                );
              }
              const s = SITUACAO[l.situacao];
              const prevista = l.situacao === "previsto" || l.situacao === "atrasado";
              // Só o lançamento do sistema concilia na mão (a linha da
              // planilha antiga, não).
              const naMao = !prevista && l.conciliadoComo !== "extrato" && l.chave.startsWith("lancamento:");
              return (
                <React.Fragment key={l.chave}>
                <tr
                  onDoubleClick={() => alternarConciliado(l)}
                  // O duplo clique não seleciona o texto da linha.
                  onMouseDown={(e) => e.detail > 1 && e.preventDefault()}
                  title={
                    !naMao
                      ? undefined
                      : l.situacao === "a_conciliar"
                        ? "Duplo clique para conciliar"
                        : "Duplo clique para desfazer a conciliação"
                  }
                  className={cn(
                    "border-b border-border/60 align-top last:border-0",
                    s.linha,
                    naMao && "cursor-pointer hover:bg-muted/40",
                    l.estornada && "text-muted-foreground line-through",
                    marcando === l.chave && "opacity-50",
                    marcadas.tem(l.chave) && "bg-california-red/[0.07]",
                  )}
                >
                  {comCaixa && (
                    <td className="p-0">
                      {prevista && <Caixa marcada={marcadas.tem(l.chave)} rotulo={marcadas.tem(l.chave) ? "Tirar da seleção" : "Selecionar"} onAlternar={() => marcadas.alternar(l)} />}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{formatDate(l.data)}</td>
                  <td className="px-3 py-2">
                    {/* Toda conciliação é feita na mão, por ora (decisão
                        356): o selo diz só "Conciliado", e quem e quando
                        ficam na dica. */}
                    <Dica
                      conteudo={l.conciliadoComo === "manual" && l.conciliadoPor ? `Conciliado por ${l.conciliadoPor}` : null}
                      largura={240}
                    >
                      <span className={cn("inline-flex rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset", s.selo)}>
                        {s.rotulo}
                      </span>
                    </Dica>
                    {prevista && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            aria-label={`Conta prevista: ${contaNome}. Trocar`}
                            onClick={() => {
                              setFeito(null);
                              setTrocando(l);
                            }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            className="mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded text-left text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                          >
                            <ArrowLeftRight className="h-3 w-3 shrink-0" />
                            {l.contaDoPrevisto === "financeiro" ? <span className="font-semibold text-foreground">conta escolhida</span> : "conta sugerida"}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-[260px]">{dicaDaConta(l, contaNome)}</TooltipContent>
                      </Tooltip>
                    )}
                  </td>
                  <td
                    className={cn(
                      "whitespace-nowrap px-3 py-2 text-right font-mono text-xs",
                      l.credito > 0 ? "text-emerald-700" : "text-california-red",
                    )}
                  >
                    <Num v={l.credito > 0 ? l.credito : -l.debito} />
                  </td>
                  <td className={cn("whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-semibold", l.saldoRealizado < 0 && "text-california-red")}>
                    <Num v={l.saldoRealizado} />
                  </td>
                  <td
                    className={cn(
                      "whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-semibold",
                      l.saldo < 0 ? "text-california-red" : "text-violet-700",
                    )}
                  >
                    <Num v={l.saldo} />
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <TruncateTooltip text={l.descricao} linhas={2} />
                    {l.naAplicacao && aplicacao && <span className="mt-0.5 block text-[10.5px] text-muted-foreground">na {aplicacao}</span>}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <TruncateTooltip text={l.contraparte ?? "—"} linhas={2} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{l.job ?? "—"}</td>
                  <td className="px-3 py-2 text-xs">
                    <TruncateTooltip text={l.centroCompleto} linhas={2}>
                      {l.centro}
                    </TruncateTooltip>
                  </td>
                  <td className="px-3 py-2 text-center font-mono text-xs">{l.tri}</td>
                  <td className="px-3 py-2 text-xs">
                    <TruncateTooltip text={l.empresa ?? "—"} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{l.reg ?? "—"}</td>
                  <td className="px-2 py-1.5">
                    {/* O duplo clique da linha não vale nos botões. */}
                    <div className="flex items-center justify-end gap-1" onDoubleClick={(e) => e.stopPropagation()}>
                      {l.cancelavel && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-label="Cancelar a baixa"
                              onClick={() => {
                                setFeito(null);
                                setCancelando(l);
                              }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-california-red"
                            >
                              <Undo2 className="h-3.5 w-3.5" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>Cancelar a baixa: o título volta a aberto</TooltipContent>
                        </Tooltip>
                      )}
                      {prevista && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-label="Dar baixa nesta conta"
                              disabled={abrindoBaixa !== null}
                              onClick={() => abrirBaixa(l)}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-1.5 text-[11px] font-semibold text-foreground hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-60"
                            >
                              {abrindoBaixa === l.chave ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCheck className="h-3.5 w-3.5" />
                              )}
                              Baixar
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>Dar baixa: o dinheiro sai ou entra nesta conta</TooltipContent>
                        </Tooltip>
                      )}
                      {(l.editar?.tipo === "avulsa" || l.editar?.tipo === "desembolso") && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-label={l.editar.tipo === "avulsa" ? "Editar o lançamento" : "Ver o desembolso"}
                              disabled={abrindoDocumento !== null}
                              onClick={() => abrirDocumento(l)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-california-red disabled:opacity-60"
                            >
                              {abrindoDocumento === l.chave ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : l.editar.tipo === "avulsa" ? (
                                <Pencil className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>{l.editar.tipo === "avulsa" ? "Editar o lançamento" : "Ver o desembolso"}</TooltipContent>
                        </Tooltip>
                      )}
                      {l.editar?.tipo === "detalhe" && (
                        // O ⓘ em preto só aqui: o componente (do Extrato) fica
                        // vermelho nas outras telas.
                        <span className="contents [&>button]:border-foreground/30 [&>button]:text-foreground [&>button:hover]:bg-muted [&>button[aria-expanded=true]]:border-foreground [&>button[aria-expanded=true]]:bg-foreground [&>button[aria-expanded=true]]:text-white">
                        <BotaoDetalhes
                          chave={l.editar.chave}
                          titulo={l.descricao}
                          rotulo="Ver detalhes do lançamento"
                          recebimento={l.editar.recebimento}
                          job={null}
                          vencimentoDiferente={null}
                          retencoes={[]}
                          rateio={[]}
                          acoes={[]}
                        />
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
                {fechaODia(i) && <LinhaDeSaldo comCaixa={comCaixa} rotulo={`Saldo em ${formatDate(l.data).slice(0, 5)}`} saldo={l.saldoRealizado} previsto={l.saldo} />}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {resumo.total === 0
            ? ""
            : `${inicio.toLocaleString("pt-BR")}–${fim.toLocaleString("pt-BR")} de ${resumo.total.toLocaleString("pt-BR")} lançamentos`}
        </span>
        <div className="flex items-center gap-4">
        {/* Quantos por página: trocar volta à primeira página. */}
        <div className="flex items-center gap-2">
          <span>Mostrar</span>
          <Select
            value={String(filtros.porPagina)}
            onValueChange={(v) => filtrar({ por: v === String(POR_PAGINA) ? null : v })}
          >
            <SelectTrigger className="h-8 w-[72px] text-xs" aria-label="Lançamentos por página">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OPCOES_POR_PAGINA.map((n) => (
                <SelectItem key={n} value={String(n)} className="text-xs">
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span>por página</span>
        </div>
        {paginas > 1 && (
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              disabled={filtros.pagina <= 1}
              onClick={() => filtrar({ pag: filtros.pagina - 1 > 1 ? String(filtros.pagina - 1) : null })}
              aria-label="Página anterior"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="px-2">
              Página {filtros.pagina} de {paginas}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={filtros.pagina >= paginas}
              onClick={() => filtrar({ pag: String(filtros.pagina + 1) })}
              aria-label="Próxima página"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
        </div>
      </div>

      <BarraDaConta linhas={marcadas.linhas} onLimpar={marcadas.limpar} onTrocar={() => { setFeito(null); setTrocandoLote(true); }} onAlterarData={() => { setFeito(null); setDatando(true); }} />
      {importando && (
        <ImportarPlanilhaDialog
          contaId={contaId}
          contaNome={contaNome}
          onFechar={() => setImportando(false)}
          onImportou={(mensagem) => {
            setImportando(false);
            concluido(mensagem);
          }}
        />
      )}
      {datando && (
        <AlterarDataEmLoteDialog
          linhas={marcadas.linhas}
          onFechar={() => setDatando(false)}
          onAlterou={(chaves, data, todos) => {
            if (chaves.length === 0) return;
            // Quem falhou continua marcado, no pop-up, com o motivo.
            if (todos) {
              setDatando(false);
              concluido(`Data prevista de ${chaves.length} ${chaves.length === 1 ? "lançamento alterada" : "lançamentos alterada"} para ${formatDate(data)}.${data > dataAte ? " Fora do período da tela." : ""}`);
            } else {
              marcadas.tirar(chaves);
              router.refresh();
            }
          }}
        />
      )}
      {trocandoLote && (
        <TrocarContaEmLoteDialog
          linhas={marcadas.linhas}
          contaId={contaId}
          contaNome={contaNome}
          contas={contas}
          onFechar={() => setTrocandoLote(false)}
          onTrocou={(mensagem) => {
            setTrocandoLote(false);
            concluido(mensagem);
          }}
        />
      )}

      <TrocarContaDialog
        linha={trocando}
        contaId={contaId}
        contaNome={contaNome}
        contas={contas}
        onFechar={() => setTrocando(null)}
        onTrocou={(nome) => {
          setTrocando(null);
          concluido(`Conta prevista trocada: o título agora aparece em ${nome}.`);
        }}
      />

      <BaixaDaLinhaDialogos aberta={baixa} contaId={contaId} onFechar={() => setBaixa(null)} onConcluido={concluido} />
      <CancelarBaixaDaLinhaDialog linha={cancelando} onFechar={() => setCancelando(null)} onConcluido={concluido} />
      <DocumentoDaLinha
        aberto={documento}
        onFechar={() => {
          setDocumento(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function TrocarContaDialog({
  linha,
  contaId,
  contaNome,
  contas,
  onFechar,
  onTrocou,
}: {
  linha: LinhaDaMovimentacao | null;
  contaId: string;
  contaNome: string;
  contas: Array<{ id: string; nome: string }>;
  onFechar: () => void;
  onTrocou: (contaNova: string) => void;
}) {
  const [escolhida, setEscolhida] = React.useState<string>(contaId);
  const [erro, setErro] = React.useState<string | null>(null);
  const [salvando, setSalvando] = React.useState(false);
  React.useEffect(() => {
    setEscolhida(contaId);
    setErro(null);
  }, [linha, contaId]);
  if (!linha) return null;
  const entrada = linha.credito > 0;
  const nomeDoPadrao = linha.contaSugerida;

  async function salvar() {
    if (!linha) return;
    setSalvando(true);
    setErro(null);
    const r = await trocarContaPrevista({ documento: linha.chave, contaId: escolhida });
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    onTrocou(contas.find((c) => c.id === escolhida)?.nome ?? "");
  }

  async function voltarAoPadrao() {
    if (!linha) return;
    setSalvando(true);
    setErro(null);
    const r = await trocarContaPrevista({ documento: linha.chave, contaId: null });
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    onTrocou(nomeDoPadrao ?? "");
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !salvando && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Conta prevista</DialogTitle>
          <DialogDescription>
            Em qual conta {entrada ? "este recebimento deve entrar" : "este pagamento deve sair"}. A baixa continua
            escolhendo a conta real.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
            <p className="font-semibold">
              {formatDate(linha.data)} · {formatCurrency(entrada ? linha.credito : linha.debito)}
            </p>
            <p className="mt-0.5 line-clamp-2 text-muted-foreground">{linha.descricao}</p>
          </div>
          <Select value={escolhida} onValueChange={setEscolhida}>
            <SelectTrigger aria-label="Conta prevista">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {contas.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nome}
                  {c.nome === nomeDoPadrao ? " (sugerida)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {linha.contaDoPrevisto === "padrao" && (
            <p className="text-xs text-muted-foreground">{motivoDaSugestao(linha)}</p>
          )}
          {linha.contaDoPrevisto === "financeiro" && (
            <p className="text-xs text-muted-foreground">
              Hoje em {contaNome}, escolhida pelo Financeiro.{nomeDoPadrao ? ` A sugestão do sistema é ${nomeDoPadrao}.` : ""}
            </p>
          )}
          {erro && <p className="text-xs font-medium text-california-red">{erro}</p>}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {linha.contaDoPrevisto === "financeiro" ? (
            <Button variant="ghost" size="sm" onClick={voltarAoPadrao} disabled={salvando}>
              Voltar à sugerida
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onFechar} disabled={salvando}>
              Cancelar
            </Button>
            <Button size="sm" onClick={salvar} disabled={salvando || escolhida === contaId}>
              {salvando ? "Salvando…" : "Salvar"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Chip({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        "h-8 rounded-full border px-3 text-xs font-semibold",
        ativo ? "border-foreground bg-foreground text-white" : "border-border bg-white text-foreground hover:bg-muted/50",
      )}
    >
      {children}
    </button>
  );
}

function Cartao({
  rotulo,
  valor,
  tom,
  detalhe,
  dica,
}: {
  rotulo: string;
  valor: number;
  tom: "neutro" | "entrada" | "saida" | "saldo" | "previsto";
  detalhe?: string;
  dica?: string;
}) {
  const cor =
    tom === "entrada"
      ? "text-emerald-700"
      : tom === "saida"
        ? "text-california-red"
        : tom === "neutro"
          ? "text-muted-foreground"
          : valor < 0
            ? "text-california-red"
            : tom === "previsto"
              ? "text-violet-700"
              : "text-foreground";
  return (
    <div className={cn("rounded-xl border bg-card p-4", tom === "previsto" ? "border-violet-200" : "border-border")}>
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{rotulo}</p>
      <p className={cn("mt-1 font-mono text-lg font-semibold", cor)}><Valor texto={formatCurrency(valor)} /></p>
      {detalhe && (
        // A Dica é um botão: dentro dele, só texto (span), nunca <p>.
        <Dica conteudo={dica ?? null} largura={280} className="mt-0.5 block">
          <span
            className={cn(
              "block truncate text-[11px] text-muted-foreground",
              dica && "cursor-help underline decoration-dotted underline-offset-2",
            )}
          >
            {detalhe}
          </span>
        </Dica>
      )}
    </div>
  );
}

function dicaDaConta(l: LinhaDaMovimentacao, contaNome: string) {
  if (l.contaDoPrevisto !== "financeiro") return `${contaNome}. ${motivoDaSugestao(l)} Clique para trocar.`;
  return `${contaNome}. Escolhida pelo Financeiro.${l.contaSugerida ? ` A sugestão do sistema era ${l.contaSugerida}.` : ""} Clique para trocar.`;
}

/** Da corrente para a aplicação, ou de volta: aparece, mas o saldo é o mesmo. */
function LinhaInterna({ l, comCaixa }: { l: LinhaDaMovimentacao; comCaixa: boolean }) {
  const celula = "whitespace-nowrap px-3 py-2 text-right font-mono text-xs";
  return (
    <tr className="border-b border-border/60 bg-muted/20 text-muted-foreground">
      {comCaixa && <td />}
      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{formatDate(l.data)}</td>
      <td className="px-3 py-2 text-[11px]">Automático</td>
      <td className={celula}>
        <Num v={l.credito || l.debito} />
      </td>
      <td className={celula}>
        <Num v={l.saldoRealizado} />
      </td>
      <td className={celula}>
        <Num v={l.saldo} />
      </td>
      <td colSpan={8} className="truncate px-3 py-2 text-xs" title={l.descricao}>
        {l.descricao} <span className="ml-2 text-[11px]">não muda o saldo da conta</span>
      </td>
    </tr>
  );
}

/** O saldo anterior e o saldo de cada dia, no meio dos lançamentos. */
function LinhaDeSaldo({ rotulo, saldo, previsto, nota, comCaixa }: { comCaixa: boolean; rotulo: string; saldo: number; previsto: number; nota?: string }) {
  const celula = "whitespace-nowrap px-3 py-2 text-right font-mono text-xs font-bold";
  return (
    <tr className="border-b border-border bg-[#f3f2ee]">
      <td colSpan={comCaixa ? 4 : 3} className="px-3 py-2 text-xs font-bold">
        {rotulo}
      </td>
      <td className={cn(celula, saldo < 0 && "text-california-red")}>
        <Num v={saldo} />
      </td>
      <td className={cn(celula, previsto < 0 ? "text-california-red" : "text-violet-700")}>
        <Num v={previsto} />
      </td>
      <td colSpan={8} className="truncate px-3 py-2 text-[11px] text-muted-foreground">
        {nota}
      </td>
    </tr>
  );
}
