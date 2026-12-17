"use client";

/**
 * O histórico dos cartões (decisão 316), dentro da aba Cartão: os lançamentos
 * da planilha "CARTÃO DE CRÉDITO", carregada em Financeiro › Cadastros.
 *
 * Fora da DRE, do fluxo de caixa e da conciliação, que já têm o pagamento
 * dessas faturas. A única ação é classificar: o clique na linha (ou a seleção
 * de várias) define o Tipo e o Subtipo do plano de contas. Valor, data e
 * textos não mudam.
 *
 * - Por fatura: um cartão e o mês do vencimento, com setas e calendário.
 * - Todos os lançamentos: o período inteiro, com busca e filtro por coluna.
 *
 * Os ~10 mil lançamentos chegam de uma vez (`/api/financeiro/cartao/historico`)
 * só quando a pessoa abre o Histórico; a tabela desenha 100 por vez.
 */

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  History,
  Info,
  Search,
  Tags,
  Upload,
} from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
import { Dica } from "@/components/ui/dica";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BarraDosFiltrosDeColuna,
  celulaData,
  celulaTexto,
  celulaValor,
  useFiltrosDeColuna,
  type ColunaFiltravel,
} from "@/components/ui/filtro-de-coluna";
import {
  MESES_CURTOS_LISTA,
  chaveCompetencia,
  lerCompetencia,
  rotuloCompetencia,
  rotuloCurto,
  somarMeses,
} from "@/lib/cartoes/competencia";
import { formatDiaBr } from "@/lib/formatar-data-hora";
import type { CargaDoHistorico } from "@/lib/historico-cartoes/buscar";
import {
  chaveDoCartao,
  faltaClassificar,
  limitesDaData,
  somarLancamentos,
  type CartaoDoHistorico,
  type LancamentoDoHistorico,
  type SubtipoDoHistorico,
  type TipoDoHistorico,
  type TipoDoLancamento,
} from "@/lib/historico-cartoes/lancamento";

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

const TIPO: Record<TipoDoLancamento, [string, string]> = {
  a_vista: ["À vista", "border-slate-200 bg-slate-50 text-slate-600"],
  parcelada: ["Parcelada", "border-sky-200 bg-sky-50 text-sky-700"],
  estorno: ["Estorno", "border-emerald-200 bg-emerald-50 text-emerald-700"],
  iof: ["IOF", "border-amber-200 bg-amber-50 text-amber-800"],
  tarifa: ["Tarifa", "border-violet-200 bg-violet-50 text-violet-700"],
};

// ---------------------------------------------------------------------------
// Colunas
// ---------------------------------------------------------------------------

function nomeDoCartao(c: CartaoDoHistorico | undefined): string {
  if (!c) return "—";
  return `${c.titular} · ${c.final ? `•••• ${c.final}` : "sem final"}`;
}

function colunasDe(cartoes: Map<string, CartaoDoHistorico>, nomes: NomesDaConta): ColunaFiltravel<LancamentoDoHistorico>[] {
  return [
    { chave: "data", rotulo: "Data", tipo: "data", celula: (l) => celulaData(l.data) },
    {
      chave: "cartao",
      rotulo: "Cartão",
      tipo: "texto",
      celula: (l) => celulaTexto(nomeDoCartao(cartoes.get(chaveDoCartao(l)))),
    },
    {
      chave: "fatura",
      rotulo: "Fatura",
      tipo: "data",
      alinhar: "center",
      celula: (l) => ({ valor: l.vencimento, rotulo: rotuloDaCompetencia(l.vencimento), ordem: l.vencimento }),
    },
    {
      chave: "estabelecimento",
      rotulo: "Estabelecimento",
      tipo: "texto",
      celula: (l) => ({ ...celulaTexto(l.estabelecimento), busca: `${l.estabelecimento} ${l.original}` }),
    },
    {
      chave: "tipo",
      rotulo: "Lançamento",
      tipo: "texto",
      alinhar: "center",
      celula: (l) => celulaTexto(TIPO[l.tipo][0]),
    },
    {
      chave: "contaTipo",
      rotulo: "Tipo",
      tipo: "texto",
      celula: (l) => celulaTexto(nomes.tipo(l)?.completo ?? "Verificar"),
    },
    { chave: "contaSubtipo", rotulo: "Subtipo", tipo: "texto", celula: (l) => celulaTexto(nomes.subtipo(l) ?? "Verificar") },
    {
      chave: "parcela",
      rotulo: "Parcela",
      tipo: "texto",
      alinhar: "center",
      celula: (l) =>
        l.parcelaTotal
          ? { valor: `${l.parcelaAtual}/${l.parcelaTotal}`, rotulo: `${l.parcelaAtual}/${l.parcelaTotal}`, ordem: (l.parcelaAtual ?? 0) / 100 + l.parcelaTotal }
          : { valor: "", rotulo: "(sem parcela)", ordem: -1 },
    },
    { chave: "centro", rotulo: "Centro de custo / Job", tipo: "texto", celula: (l) => celulaTexto(l.centro) },
    { chave: "classificacao", rotulo: "Observação", tipo: "texto", celula: (l) => celulaTexto(l.observacao?.replace(/\n/g, " ")) },
    { chave: "valor", rotulo: "Valor", tipo: "valor", faixa: true, alinhar: "right", celula: (l) => celulaValor(l.valor, formatCurrency) },
  ];
}

/** Os nomes do tipo e do subtipo, pelos códigos que o banco manda. */
interface NomesDaConta {
  tipo: (l: LancamentoDoHistorico) => { sigla: string; completo: string; codigo: string } | null;
  subtipo: (l: LancamentoDoHistorico) => string | null;
}

function nomesDaConta(plano: TipoDoHistorico[]): NomesDaConta {
  const tipos = new Map(plano.map((t) => [t.codigo, t]));
  const subtipos = new Map(plano.flatMap((t) => t.subtipos.map((s) => [`${t.codigo}|${s.codigo}`, s.nome] as const)));
  return {
    tipo: (l) => {
      if (!l.tipoCodigo) return null;
      const t = tipos.get(l.tipoCodigo);
      // Tipo que saiu do plano depois da carga: aparece pelo código.
      return t
        ? { sigla: t.sigla, completo: `${t.sigla} · ${t.nome}`, codigo: `${t.codigo} · ${t.nome}` }
        : { sigla: l.tipoCodigo, completo: l.tipoCodigo, codigo: l.tipoCodigo };
    },
    subtipo: (l) => (l.subtipoCodigo ? subtipos.get(`${l.tipoCodigo}|${l.subtipoCodigo}`) ?? l.subtipoCodigo : null),
  };
}

/** Larguras na referência de 1.616 px de conteúdo. O Estabelecimento fica com
 *  a sobra, e a largura mínima da tabela garante espaço para o título dele. */
const GRADE_FATURA: Array<[string, number | null]> = [
  ["sel", 40], ["data", 104], ["estabelecimento", null], ["tipo", 128], ["parcela", 100], ["contaTipo", 104], ["contaSubtipo", 200],
  ["centro", 270], ["classificacao", 180], ["valor", 130], ["acao", 80],
];
const GRADE_TODOS: Array<[string, number | null]> = [
  ["sel", 40], ["data", 104], ["cartao", 140], ["fatura", 92], ["estabelecimento", null], ["tipo", 128], ["parcela", 100],
  ["contaTipo", 104], ["contaSubtipo", 170], ["centro", 206], ["classificacao", 150], ["valor", 124], ["acao", 80],
];

const TITULO = "tracking-normal";
const PAGINA = 100;

// ---------------------------------------------------------------------------
// A tela
// ---------------------------------------------------------------------------

type ModoDoHistorico = "fatura" | "todos";

/** Salva a conta; `null` quando deu certo, a mensagem de erro quando não. */
export type Classificar = (
  codigos: string[],
  tipo: TipoDoHistorico | null,
  subtipo: SubtipoDoHistorico | null,
) => Promise<string | null>;

/** O que muda num lançamento: só o que veio preenchido. */
export interface MudancaNoLancamento {
  /** `tipo: null` devolve a conta para "Verificar". */
  conta?: { tipo: TipoDoHistorico | null; subtipo: SubtipoDoHistorico | null };
  /** `null` volta à data da planilha. */
  data?: string | null;
}

/** O que falta no lançamento. A data não depende da conta: os dois podem faltar. */
type Pendencia = "tipo" | "subtipo" | "data";
const PENDENCIAS: Array<[Pendencia, string]> = [
  ["tipo", "Sem tipo"],
  ["subtipo", "Sem subtipo"],
  ["data", "Sem data"],
];
function temPendencia(l: LancamentoDoHistorico, p: Pendencia): boolean {
  return p === "data" ? l.data === null : faltaClassificar(l) === p;
}

export function CartaoHistorico({
  cartoes,
  lancamentos,
  carga,
  plano,
  onClassificar,
  onSalvarLancamento,
  onVoltar,
  embutida = null,
  cartaoInicial = null,
}: {
  /** Dentro do cartão: a fatura vem de fora, e o cabeçalho é o do cartão. */
  embutida?: { chaves: string[]; vencimento: string } | null;
  /** O cartão em que o Histórico abre; sem ele, o primeiro em uso. */
  cartaoInicial?: string | null;
  /** Nunca vazia: sem carga, quem responde é a `CartaoHistoricoTela`. */
  cartoes: CartaoDoHistorico[];
  lancamentos: LancamentoDoHistorico[];
  carga: CargaDoHistorico;
  plano: TipoDoHistorico[];
  /** `null` devolve o campo para "Verificar". Devolve a mensagem quando falha. */
  onClassificar: Classificar;
  /** Salva um lançamento; `null` quando deu certo, a mensagem de erro quando não. */
  onSalvarLancamento: (codigo: string, mudanca: MudancaNoLancamento) => Promise<string | null>;
  onVoltar: () => void;
}) {
  const [marcados, setMarcados] = React.useState<ReadonlySet<string>>(new Set());
  const [loteAberto, setLoteAberto] = React.useState(false);
  const [abertoId, setAbertoId] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);
  const [modo, setModo] = React.useState<ModoDoHistorico>("fatura");
  // Abre no primeiro cartão em uso, na última fatura dele.
  const [cartaoId, setCartaoId] = React.useState(() => cartoes.find((c) => c.chave === cartaoInicial)?.chave ?? cartoes[0].chave);
  const [cartaoDosTodos, setCartaoDosTodos] = React.useState<string>("todos");
  const [mesEscolhido, setCompetencia] = React.useState(() => ultimaFatura(lancamentos, cartaoId));
  const competencia = embutida?.vencimento ?? mesEscolhido;
  const chavesDaFatura = embutida ? embutida.chaves.join("+") : cartaoId;
  const [busca, setBusca] = React.useState("");
  const [verificar, setVerificar] = React.useState<null | Pendencia>(null);
  const [mostrar, setMostrar] = React.useState(PAGINA);

  const porId = React.useMemo(() => new Map(cartoes.map((c) => [c.chave, c])), [cartoes]);
  const nomes = React.useMemo(() => nomesDaConta(plano), [plano]);
  const colunasTodas = React.useMemo(() => colunasDe(porId, nomes), [porId, nomes]);

  // As faturas de cada cartão: o calendário e as setas.
  const faturasDoCartao = React.useMemo(() => {
    const m = new Map<string, { competencia: string; total: number; itens: number }>();
    for (const l of lancamentos) {
      if (chaveDoCartao(l) !== cartaoId) continue;
      const f = m.get(l.vencimento) ?? { competencia: l.vencimento, total: 0, itens: 0 };
      f.total = Math.round((f.total + l.valor) * 100) / 100;
      f.itens += 1;
      m.set(l.vencimento, f);
    }
    return m;
  }, [lancamentos, cartaoId]);

  // O que a tabela recebe, antes dos filtros dos títulos.
  const doPeriodo = React.useMemo(() => {
    if (modo === "fatura") {
      return lancamentos
        .filter((l) => l.vencimento === competencia && chavesDaFatura.split("+").includes(chaveDoCartao(l)))
        .sort((a, b) => (a.data ?? "9999").localeCompare(b.data ?? "9999") || a.linha - b.linha);
    }
    const q = semAcento(busca.trim());
    return lancamentos
      .filter((l) => cartaoDosTodos === "todos" || chaveDoCartao(l) === cartaoDosTodos)
      .filter(
        (l) =>
          !q ||
          semAcento(l.estabelecimento).includes(q) ||
          semAcento(l.original).includes(q) ||
          semAcento(l.centro ?? "").includes(q) ||
          semAcento(l.observacao ?? "").includes(q),
      )
      .sort((a, b) => (b.data ?? "").localeCompare(a.data ?? "") || a.linha - b.linha);
  }, [modo, lancamentos, chavesDaFatura, competencia, cartaoDosTodos, busca]);

  // O que falta classificar, do que está à vista. O lançamento entra na
  // fatura e nos totais do mesmo jeito.
  const pendencias = React.useMemo(() => {
    const p = { tipo: { n: 0, v: 0 }, subtipo: { n: 0, v: 0 }, data: { n: 0, v: 0 } };
    for (const l of doPeriodo) {
      for (const [k] of PENDENCIAS) {
        if (!temPendencia(l, k)) continue;
        p[k].n += 1;
        p[k].v += l.valor;
      }
    }
    return p;
  }, [doPeriodo]);
  const base = React.useMemo(
    () => (verificar ? doPeriodo.filter((l) => temPendencia(l, verificar)) : doPeriodo),
    [doPeriodo, verificar],
  );

  const colunasDoModo = React.useMemo(
    () => (modo === "fatura" ? colunasTodas.filter((c) => c.chave !== "cartao" && c.chave !== "fatura") : colunasTodas),
    [modo, colunasTodas],
  );
  const colunas = useFiltrosDeColuna(base, colunasDoModo, {
    guardarEm: `contas-a-pagar-cartao-historico-${modo}`,
    contexto: modo === "fatura" ? `${chavesDaFatura}|${competencia}` : cartaoDosTodos,
  });

  React.useEffect(() => setMostrar(PAGINA), [modo, chavesDaFatura, competencia, cartaoDosTodos, busca, verificar, colunas.visiveis.length]);

  // A seleção sobrevive à busca e aos filtros (dá para juntar estabelecimentos)
  // e zera ao trocar de fatura, de cartão ou de modo.
  React.useEffect(() => setMarcados(new Set()), [modo, chavesDaFatura, competencia, cartaoDosTodos]);
  const selecionados = React.useMemo(() => lancamentos.filter((l) => marcados.has(l.codigo)), [lancamentos, marcados]);
  const marcadosNaLista = colunas.visiveis.reduce((n, l) => n + (marcados.has(l.codigo) ? 1 : 0), 0);
  const todosMarcados = colunas.visiveis.length > 0 && marcadosNaLista === colunas.visiveis.length;
  function marcar(ids: string[], ligar: boolean) {
    setMarcados((m) => {
      const novo = new Set(m);
      for (const id of ids) {
        if (ligar) novo.add(id);
        else novo.delete(id);
      }
      return novo;
    });
  }

  const cartao = porId.get(cartaoId);
  const comp = lerCompetencia(competencia)!;
  const grade = modo === "fatura" ? GRADE_FATURA : GRADE_TODOS;
  const visiveis = modo === "todos" ? colunas.visiveis.slice(0, mostrar) : colunas.visiveis;
  const numeros = somarLancamentos(modo === "fatura" ? doPeriodo : colunas.visiveis);

  return (
    <div className="space-y-4">
      {/* Cabeçalho de uma linha */}
      {!embutida && (
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onVoltar}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Cartões
        </button>

        <div className="inline-flex rounded-lg border border-border bg-white p-0.5">
          {(
            [
              ["fatura", "Por fatura"],
              ["todos", "Todos os lançamentos"],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setModo(v)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                modo === v ? "bg-california-red text-white" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {l}
            </button>
          ))}
        </div>

        <div className="min-w-[300px]">
          <Select
            value={modo === "fatura" ? cartaoId : cartaoDosTodos}
            onValueChange={(v) => {
              if (modo === "fatura") {
                setCartaoId(v);
                // A competência fica; se o cartão não tiver fatura nela, vai
                // para a última que ele tem.
                if (!lancamentos.some((l) => chaveDoCartao(l) === v && l.vencimento === competencia)) {
                  setCompetencia(ultimaFatura(lancamentos, v));
                }
              } else setCartaoDosTodos(v);
            }}
          >
            <SelectTrigger aria-label="Cartão" className="h-10">
              <span className="inline-flex items-center gap-2 truncate">
                <CreditCard className="h-4 w-4 shrink-0 text-muted-foreground" />
                <SelectValue placeholder="Escolha o cartão…" />
              </span>
            </SelectTrigger>
            <SelectContent>
              {modo === "todos" && (
                <>
                  <SelectItem value="todos">
                    <span className="font-semibold">Todos os cartões</span>
                  </SelectItem>
                  <SelectSeparator />
                </>
              )}
              <SelectGroup>
                <SelectLabel className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Em uso</SelectLabel>
                {cartoes.filter((c) => c.emUso).map((c) => (
                  <ItemDoCartao key={c.chave} c={c} />
                ))}
              </SelectGroup>
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Encerrados</SelectLabel>
                {cartoes.filter((c) => !c.emUso).map((c) => (
                  <ItemDoCartao key={c.chave} c={c} />
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        {modo === "fatura" ? (
          <>
            <div className="flex items-center gap-1.5">
              <BotaoSeta rotulo="Fatura anterior" onClick={() => setCompetencia(chaveCompetencia(somarMeses(comp, -1)))}>
                <ChevronLeft className="h-4 w-4" />
              </BotaoSeta>
              <span className="min-w-[210px] text-center text-[15px] font-semibold">Vence em {rotuloCompetencia(comp).toLowerCase()}</span>
              <BotaoSeta rotulo="Próxima fatura" onClick={() => setCompetencia(chaveCompetencia(somarMeses(comp, 1)))}>
                <ChevronRight className="h-4 w-4" />
              </BotaoSeta>
              <CalendarioDoHistorico faturas={faturasDoCartao} competencia={competencia} onEscolher={setCompetencia} />
            </div>
            <span className="text-xs text-muted-foreground">
              {doPeriodo.length > 0 ? `${doPeriodo.length} ${doPeriodo.length === 1 ? "item" : "itens"}` : "sem fatura neste mês"}
            </span>
          </>
        ) : (
          <div className="relative w-80">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar no histórico…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="pl-9"
            />
          </div>
        )}

        <div className="ml-auto flex items-center gap-2">
          <Link
            href="/financeiro/cadastros/historico-cartoes"
            prefetch={false}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-white px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-california-red hover:text-california-red"
          >
            <Upload className="h-3.5 w-3.5" />
            Carregar planilha
          </Link>
          <Dica
            largura={340}
            conteudo={
              <span className="block space-y-1.5 text-left">
                <span className="block">
                  Faturas que vencem de {rotuloDaCompetencia(carga.de)} a {rotuloDaCompetencia(carga.ate)}, da planilha{" "}
                  &ldquo;{carga.arquivo}&rdquo;, carregadas em {formatDiaBr(carga.carregadaEm)}
                  {carga.quem && ` por ${carga.quem}`}.
                </span>
                <span className="block">Clique no lançamento para mudar o tipo, o subtipo e a data da compra.</span>
                <span className="block">Não entra na DRE, no fluxo de caixa nem na conciliação.</span>
              </span>
            }
          >
            <span className="inline-flex cursor-default items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
              <History className="h-3.5 w-3.5" />
              Histórico da planilha
            </span>
          </Dica>
        </div>
      </div>

      )}

      {/* Números */}
      {(modo === "todos" || doPeriodo.length > 0) && (
        <div className="grid grid-cols-4 gap-3">
          <Kpi label={modo === "fatura" ? "Compras" : "Compras no filtro"} valor={numeros.compras} />
          <Kpi label="Estornos e créditos" valor={numeros.estornos} tone="entrada" />
          <Kpi label="IOF e tarifas" valor={numeros.encargos} />
          <Kpi
            label={modo === "fatura" ? "Total da fatura" : "Total do filtro"}
            valor={numeros.total}
            tone="saida"
            rodape={modo === "todos" ? `${colunas.visiveis.length.toLocaleString("pt-BR")} lançamentos` : undefined}
          />
        </div>
      )}

      {(verificar || PENDENCIAS.some(([k]) => pendencias[k].n > 0)) && (
        <div className="flex w-fit flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">A verificar:</span>
          {PENDENCIAS.filter(([k]) => k !== "data" || pendencias.data.n > 0 || verificar === "data").map(([k, rotulo]) => (
            <button
              key={k}
              type="button"
              aria-pressed={verificar === k}
              onClick={() => setVerificar((v) => (v === k ? null : k))}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                verificar === k
                  ? "border-california-red bg-california-red text-white"
                  : "border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-400",
              )}
            >
              {rotulo}
              <span className="font-mono font-normal">
                {pendencias[k].n.toLocaleString("pt-BR")} · {formatCurrency(pendencias[k].v)}
              </span>
            </button>
          ))}
        </div>
      )}

      {colunas.ativo && (
        <BarraDosFiltrosDeColuna
          visiveis={colunas.visiveis.length}
          total={colunas.total}
          singular="lançamento"
          plural="lançamentos"
          onLimpar={colunas.limpar}
        />
      )}

      {modo === "fatura" && doPeriodo.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border py-16 text-center">
          <p className="text-sm text-muted-foreground">
            {nomeDoCartao(cartao)} não tem fatura de{" "}
            <span className="font-semibold text-foreground">{rotuloCurto(comp)}</span> no histórico.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Use as setas ou o calendário para ver as outras.</p>
        </div>
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-border bg-card">
          <table className={cn("w-full table-fixed text-sm", modo === "fatura" ? "min-w-[1536px]" : "min-w-[1600px]")}>
            <colgroup>
              {grade.map(([k, w]) => (
                <col key={k} style={w ? { width: w } : undefined} />
              ))}
            </colgroup>
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th data-sem-abrir className="px-2 py-3 text-center">
                  <input
                    type="checkbox"
                    aria-label={`Selecionar os ${colunas.visiveis.length} lançamentos da lista`}
                    title={`Selecionar os ${colunas.visiveis.length.toLocaleString("pt-BR")} lançamentos da lista`}
                    checked={todosMarcados}
                    ref={(el) => {
                      if (el) el.indeterminate = marcadosNaLista > 0 && !todosMarcados;
                    }}
                    onChange={() => marcar(colunas.visiveis.map((l) => l.codigo), !todosMarcados)}
                    className="h-4 w-4 cursor-pointer align-middle accent-california-red"
                  />
                </th>
                <th className="px-3 py-3 text-left">{colunas.titulo("data", TITULO)}</th>
                {modo === "todos" && <th className="px-3 py-3 text-left">{colunas.titulo("cartao", TITULO)}</th>}
                {modo === "todos" && <th className="px-3 py-3 text-center">{colunas.titulo("fatura", TITULO)}</th>}
                <th className="px-3 py-3 text-left">{colunas.titulo("estabelecimento", TITULO)}</th>
                <th className="px-3 py-3 text-center">{colunas.titulo("tipo", TITULO)}</th>
                <th className="px-3 py-3 text-center">{colunas.titulo("parcela", TITULO)}</th>
                <th className="px-3 py-3 text-left">{colunas.titulo("contaTipo", TITULO)}</th>
                <th className="px-3 py-3 text-left">{colunas.titulo("contaSubtipo", TITULO)}</th>
                <th className="px-3 py-3 text-left">{colunas.titulo("centro", TITULO)}</th>
                <th className="px-3 py-3 text-left">{colunas.titulo("classificacao", TITULO)}</th>
                <th className="px-3 py-3 text-right">{colunas.titulo("valor", TITULO)}</th>
                <th className="px-3 py-3 text-center font-semibold">Origem</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.length === 0 && (
                <tr>
                  <td colSpan={grade.length} className="px-3 py-10 text-center text-sm text-muted-foreground">
                    Nenhum lançamento com esse filtro.
                  </td>
                </tr>
              )}
              {visiveis.map((l) => (
                <tr
                  key={l.codigo}
                  tabIndex={0}
                  aria-label={`Abrir lançamento ${l.estabelecimento}`}
                  onClick={(e) => {
                    // O link da fatura tem o próprio destino.
                    if ((e.target as HTMLElement).closest("button, a, [data-sem-abrir]")) return;
                    setAbertoId(l.codigo);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && e.target === e.currentTarget) setAbertoId(l.codigo);
                  }}
                  className="cursor-pointer border-b border-border last:border-0 transition-colors hover:bg-muted/40 focus:outline-none focus-visible:bg-muted/60 data-[marcado]:bg-california-red/[0.04]"
                  data-marcado={marcados.has(l.codigo) || undefined}
                >
                  <td data-sem-abrir className="cursor-default px-2 py-2 text-center">
                    <input
                      type="checkbox"
                      aria-label={`Selecionar ${l.estabelecimento}`}
                      checked={marcados.has(l.codigo)}
                      onChange={(e) => marcar([l.codigo], e.target.checked)}
                      className="h-4 w-4 cursor-pointer align-middle accent-california-red"
                    />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">
                    {l.dataNaTela ? (
                      <Dica conteudo={`Corrigida na tela. Na planilha: ${l.dataDaPlanilha ? formatDiaBr(l.dataDaPlanilha) : "sem data válida"}.`}>
                        <span className="underline decoration-dotted underline-offset-2">{l.data ? formatDiaBr(l.data) : "—"}</span>
                      </Dica>
                    ) : l.data ? (
                      formatDiaBr(l.data)
                    ) : (
                      <SeloVerificar />
                    )}
                  </td>
                  {modo === "todos" && (
                    <td className="px-3 py-2 text-xs">
                      <CelulaDoCartao c={porId.get(chaveDoCartao(l))} />
                    </td>
                  )}
                  {modo === "todos" && (
                    <td className="whitespace-nowrap px-3 py-2 text-center font-mono text-xs">
                      <button
                        type="button"
                        title="Abrir esta fatura"
                        onClick={() => {
                          setCartaoId(chaveDoCartao(l));
                          setCompetencia(l.vencimento);
                          setModo("fatura");
                        }}
                        className="text-california-red hover:underline"
                      >
                        {rotuloDaCompetencia(l.vencimento)}
                      </button>
                    </td>
                  )}
                  <td className="px-3 py-2 text-xs">
                    <TruncateTooltip text={l.estabelecimento} linhas={2} />
                  </td>
                  <td className="px-3 py-2 text-center">
                    <span className={cn("inline-block rounded border px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide", TIPO[l.tipo][1])}>
                      {TIPO[l.tipo][0]}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-center font-mono text-xs text-muted-foreground">
                    {l.parcelaTotal ? `${l.parcelaAtual}/${l.parcelaTotal}` : "—"}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {l.tipoCodigo ? (
                      <Dica
                        conteudo={`${nomes.tipo(l)?.codigo}${l.sugerido ? ". Sugerido na carga, a confirmar." : ""}`}
                      >
                        <span className="font-semibold">{nomes.tipo(l)?.sigla}</span>
                        {l.sugerido && <span className="block text-[10.5px] text-muted-foreground">sugerido</span>}
                      </Dica>
                    ) : (
                      <SeloVerificar />
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {l.subtipoCodigo ? <TruncateTooltip text={nomes.subtipo(l) ?? ""} linhas={2} /> : <SeloVerificar />}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {l.centro ? <TruncateTooltip text={l.centro} linhas={2} /> : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {l.observacao ? (
                      <TruncateTooltip text={l.observacao.replace(/\n/g, " · ")} linhas={2} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td
                    className={cn(
                      "whitespace-nowrap px-3 py-2 text-right font-mono text-xs",
                      l.valor < 0 ? "text-emerald-700" : "text-foreground",
                    )}
                  >
                    {formatCurrency(l.valor)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2">
                    <span className="flex items-center justify-center gap-2">
                      {l.alerta && (
                        <Dica conteudo={l.alerta} rotulo="Alerta da planilha">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        </Dica>
                      )}
                      <Dica
                        rotulo="De onde veio"
                        largura={320}
                        conteudo={
                          <span className="block space-y-1 text-left">
                            <span className="block">
                              Aba <span className="font-semibold">&ldquo;{l.aba}&rdquo;</span>, linha {l.linha}
                            </span>
                            {l.bloco && <span className="block">Bloco: {l.bloco}</span>}
                            <span className="block">
                              Texto da planilha: <span className="font-mono">{l.original}</span>
                            </span>
                            <span className="block font-mono text-[10.5px] text-muted-foreground">{l.codigo}</span>
                          </span>
                        }
                      >
                        <Info className="h-3.5 w-3.5 text-muted-foreground" />
                      </Dica>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modo === "todos" && colunas.visiveis.length > mostrar && (
        <div className="flex items-center justify-center gap-3 text-xs text-muted-foreground">
          <span>
            Mostrando {mostrar.toLocaleString("pt-BR")} de {colunas.visiveis.length.toLocaleString("pt-BR")}
          </span>
          <button
            type="button"
            onClick={() => setMostrar((n) => n + PAGINA)}
            className="rounded-lg border border-border bg-white px-3 py-1.5 font-semibold text-muted-foreground transition-colors hover:border-california-red hover:text-california-red"
          >
            Mostrar mais {PAGINA}
          </button>
        </div>
      )}

      {selecionados.length > 0 && (
        <div className="pointer-events-none sticky bottom-4 z-20 flex justify-center">
          <div className="pointer-events-auto flex items-center gap-4 rounded-2xl bg-[#282828] py-2.5 pl-5 pr-2.5 text-sm text-white shadow-elevated">
            <span className="font-semibold">{contagem(selecionados.length)}</span>
            <span className="h-4 w-px bg-white/20" />
            <span className="font-mono font-semibold">{formatCurrency(selecionados.reduce((t, l) => t + l.valor, 0))}</span>
            <button
              type="button"
              onClick={() => setMarcados(new Set())}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white"
            >
              Limpar seleção
            </button>
            <button
              type="button"
              onClick={() => setLoteAberto(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-california-red px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-california-red-hover"
            >
              <Tags className="h-3.5 w-3.5" />
              Classificar
            </button>
          </div>
        </div>
      )}

      <ClassificarEmLoteDialog
        aberto={loteAberto}
        itens={selecionados}
        plano={plano}
        onFechar={() => setLoteAberto(false)}
        onSalvar={async (tipo, subtipo) => {
          const n = selecionados.length;
          const erro = await onClassificar(selecionados.map((l) => l.codigo), tipo, subtipo);
          if (erro) return erro;
          setLoteAberto(false);
          setMarcados(new Set());
          setToast(
            `${n === 1 ? "1 lançamento classificado" : `${n.toLocaleString("pt-BR")} lançamentos classificados`} em ${tipo.nome}${subtipo ? ` › ${subtipo.nome}` : ""}.`,
          );
          return null;
        }}
      />

      <LancamentoDialog
        lancamento={abertoId ? lancamentos.find((l) => l.codigo === abertoId) ?? null : null}
        cartoes={porId}
        plano={plano}
        onFechar={() => setAbertoId(null)}
        onSalvar={async (id, mudanca) => {
          const erro = await onSalvarLancamento(id, mudanca);
          if (erro) return erro;
          setAbertoId(null);
          setToast(resumoDaMudanca(mudanca));
          return null;
        }}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 shadow-elevated"
        >
          <CheckCheck className="h-4 w-4 shrink-0 text-emerald-700" />
          <span className="text-sm font-semibold text-emerald-900">{toast}</span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------

const VERIFICAR = "_verificar";

const contagem = (n: number) =>
  `${n.toLocaleString("pt-BR")} ${n === 1 ? "lançamento selecionado" : "lançamentos selecionados"}`;

function CamposDaConta({
  plano,
  sigla,
  subtipo,
  onSigla,
  onSubtipo,
  semVerificar = false,
}: {
  plano: TipoDoHistorico[];
  sigla: string;
  subtipo: string;
  onSigla: (v: string) => void;
  onSubtipo: (v: string) => void;
  /** No lote o tipo é obrigatório: "Verificar" não é escolha. */
  semVerificar?: boolean;
}) {
  const tipo = plano.find((t) => t.codigo === sigla) ?? null;
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-1.5">
        <Label>Tipo</Label>
        <Select
          value={sigla}
          onValueChange={(v) => {
            onSigla(v);
            // O subtipo é do tipo: trocar um limpa o outro. Com uma opção
            // só, ela já vem escolhida.
            const subs = plano.find((t) => t.codigo === v)?.escolhas ?? [];
            onSubtipo(subs.length === 1 ? subs[0].codigo : VERIFICAR);
          }}
        >
          <SelectTrigger aria-label="Tipo"><SelectValue placeholder="Escolha o tipo…" /></SelectTrigger>
          <SelectContent>
            {!semVerificar && (
              <>
                <SelectItem value={VERIFICAR}>Verificar</SelectItem>
                <SelectSeparator />
              </>
            )}
            {plano.map((t) => (
              <SelectItem key={t.codigo} value={t.codigo}>{t.sigla} · {t.nome}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label>Subtipo</Label>
        <Select value={subtipo} onValueChange={onSubtipo} disabled={!tipo}>
          <SelectTrigger aria-label="Subtipo"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={VERIFICAR}>Verificar</SelectItem>
            <SelectSeparator />
            {(tipo?.escolhas ?? []).map((s) => (
              <SelectItem key={s.codigo} value={s.codigo}>{s.nome}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function ClassificarEmLoteDialog({
  aberto,
  itens,
  plano,
  onFechar,
  onSalvar,
}: {
  aberto: boolean;
  itens: LancamentoDoHistorico[];
  plano: TipoDoHistorico[];
  onFechar: () => void;
  onSalvar: (tipo: TipoDoHistorico, subtipo: SubtipoDoHistorico | null) => Promise<string | null>;
}) {
  const [sigla, setSigla] = React.useState("");
  const [subtipo, setSubtipo] = React.useState(VERIFICAR);
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!aberto) return;
    // Todos do mesmo tipo: falta só o subtipo.
    const siglas = new Set(itens.map((l) => l.tipoCodigo ?? ""));
    const comum = siglas.size === 1 ? [...siglas][0] : "";
    setSigla(comum);
    const subs = plano.find((t) => t.codigo === comum)?.escolhas ?? [];
    setSubtipo(subs.length === 1 ? subs[0].codigo : VERIFICAR);
    setErro(null);
    // Só ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const tipo = plano.find((t) => t.codigo === sigla) ?? null;
  const novoSubtipo = tipo?.escolhas.find((s) => s.codigo === subtipo) ?? null;
  const trocados = tipo
    ? itens.filter(
        (l) =>
          (l.tipoCodigo && l.tipoCodigo !== tipo.codigo) ||
          (l.subtipoCodigo && l.subtipoCodigo !== novoSubtipo?.codigo),
      ).length
    : 0;
  const porEstabelecimento = new Map<string, { n: number; v: number }>();
  for (const l of itens) {
    const e = porEstabelecimento.get(l.estabelecimento) ?? { n: 0, v: 0 };
    e.n += 1;
    e.v += l.valor;
    porEstabelecimento.set(l.estabelecimento, e);
  }
  const grupos = [...porEstabelecimento].sort((a, b) => b[1].n - a[1].n);

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && !salvando && onFechar()}>
      <DialogContent className="max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="text-[19px]">Classificar em lote</DialogTitle>
          <DialogDescription className="pt-1 text-[13px]">
            {contagem(itens.length)} ·{" "}
            <span className="font-mono font-semibold text-foreground">
              {formatCurrency(itens.reduce((t, l) => t + l.valor, 0))}
            </span>
          </DialogDescription>
        </DialogHeader>

        <CamposDaConta plano={plano} sigla={sigla} subtipo={subtipo} onSigla={setSigla} onSubtipo={setSubtipo} semVerificar />

        <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-xl border border-border text-xs">
          {grupos.map(([nome, g]) => (
            <li key={nome} className="flex items-baseline gap-3 px-3.5 py-2">
              <span className="min-w-0 flex-1 break-words">{nome}</span>
              <span className="text-muted-foreground">{g.n}</span>
              <span className="w-28 text-right font-mono">{formatCurrency(g.v)}</span>
            </li>
          ))}
        </ul>

        {trocados > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
            {trocados === 1
              ? "1 lançamento já tem classificação, que será trocada."
              : `${trocados.toLocaleString("pt-BR")} lançamentos já têm classificação, que será trocada.`}
          </div>
        )}

        {erro && <ErroAoSalvar>{erro}</ErroAoSalvar>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onFechar}
            disabled={salvando}
            className="inline-flex items-center rounded-lg border border-border bg-white px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={salvando || !tipo}
            onClick={async () => {
              if (!tipo) return;
              setSalvando(true);
              setErro(await onSalvar(tipo, novoSubtipo));
              setSalvando(false);
            }}
            className="inline-flex items-center rounded-lg bg-california-red px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-45"
          >
            {salvando ? "Salvando…" : `Classificar ${itens.length.toLocaleString("pt-BR")}`}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function resumoDaMudanca({ conta, data }: MudancaNoLancamento): string {
  const partes: string[] = [];
  if (conta) {
    partes.push(
      conta.tipo
        ? `Classificado em ${conta.tipo.nome}${conta.subtipo ? ` › ${conta.subtipo.nome}` : ""}.`
        : "Conta voltou para Verificar.",
    );
  }
  if (data !== undefined) partes.push(data ? `Data da compra: ${formatDiaBr(data)}.` : "Data voltou à da planilha.");
  return partes.join(" ");
}

function LancamentoDialog({
  lancamento: l,
  cartoes,
  plano,
  onFechar,
  onSalvar,
}: {
  lancamento: LancamentoDoHistorico | null;
  cartoes: Map<string, CartaoDoHistorico>;
  plano: TipoDoHistorico[];
  onFechar: () => void;
  onSalvar: (id: string, mudanca: MudancaNoLancamento) => Promise<string | null>;
}) {
  const [sigla, setSigla] = React.useState(VERIFICAR);
  const [subtipo, setSubtipo] = React.useState(VERIFICAR);
  const [data, setData] = React.useState("");
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const id = l?.codigo ?? null;
  React.useEffect(() => {
    if (!l) return;
    setSigla(l.tipoCodigo ?? VERIFICAR);
    setSubtipo(l.subtipoCodigo ?? VERIFICAR);
    setData(l.data ?? "");
    setErro(null);
    // Só ao abrir outro lançamento: o que a pessoa escolheu não se perde.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const tipo = plano.find((t) => t.codigo === sigla) ?? null;
  const mudouConta =
    !!l && (sigla !== (l.tipoCodigo ?? VERIFICAR) || subtipo !== (l.subtipoCodigo ?? VERIFICAR));
  const mudouData = !!l && data !== (l.data ?? "");
  const mudou = mudouConta || mudouData;
  // Só a data: a sugestão de conta continua esperando confirmação.
  const confirma = !!l?.sugerido && !mudou;
  const limites = l ? limitesDaData(l.vencimento) : null;

  return (
    <Dialog open={l !== null} onOpenChange={(o) => !o && !salvando && onFechar()}>
      <DialogContent className="max-w-[560px]">
        {l && (
          <>
            <DialogHeader>
              <DialogTitle className="break-words pr-8 text-[19px]">{l.estabelecimento}</DialogTitle>
              <DialogDescription className="pt-1 text-[13px]">
                <span className={cn("font-mono font-semibold", l.valor < 0 ? "text-emerald-700" : "text-foreground")}>
                  {formatCurrency(l.valor)}
                </span>{" "}
                · {l.data ? formatDiaBr(l.data) : "sem data"} · {TIPO[l.tipo][0]}
                {l.parcelaTotal ? ` ${l.parcelaAtual}/${l.parcelaTotal}` : ""}
              </DialogDescription>
            </DialogHeader>

            <CamposDaConta plano={plano} sigla={sigla} subtipo={subtipo} onSigla={setSigla} onSubtipo={setSubtipo} />

            <div className="space-y-1.5">
              <Label htmlFor="data_da_compra">Data da compra</Label>
              <div className="flex items-center gap-3">
                <DatePicker
                  id="data_da_compra"
                  name="data_da_compra"
                  value={data}
                  placeholder="Sem data"
                  className="w-[248px]"
                  mesInicial={`${l.fechamento}-01`}
                  comSeletorAnoMes
                  fromYear={2015}
                  toYear={Number(l.vencimento.slice(0, 4))}
                  dateDisabled={(dia) => {
                    const iso = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, "0")}-${String(dia.getDate()).padStart(2, "0")}`;
                    return limites !== null && (iso < limites.de || iso > limites.ate);
                  }}
                  onDateChange={(dia) =>
                    // Limpar é voltar ao que a planilha diz: a tela não apaga uma data que existe.
                    setData(
                      dia
                        ? `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, "0")}-${String(dia.getDate()).padStart(2, "0")}`
                        : l.dataDaPlanilha ?? "",
                    )
                  }
                />
                {(l.dataNaTela || mudouData) && data !== (l.dataDaPlanilha ?? "") && (
                  <button
                    type="button"
                    onClick={() => setData(l.dataDaPlanilha ?? "")}
                    className="text-xs font-semibold text-california-red hover:underline"
                  >
                    {l.dataDaPlanilha ? `Voltar para ${formatDiaBr(l.dataDaPlanilha)}, da planilha` : "Tirar a data"}
                  </button>
                )}
              </div>
            </div>

            <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-2 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs">
              <Linha rotulo="Cartão">{nomeDoCartao(cartoes.get(chaveDoCartao(l)))}</Linha>
              <Linha rotulo="Fatura">vence {rotuloDaCompetencia(l.vencimento)}, fechou {rotuloDaCompetencia(l.fechamento)}</Linha>
              <Linha rotulo="Centro de custo / Job">{l.centro ?? "—"}</Linha>
              <Linha rotulo="Observação"><span className="whitespace-pre-line">{l.observacao ?? "—"}</span></Linha>
              <Linha rotulo="Texto da planilha">{l.original}</Linha>
              <Linha rotulo="Origem">Aba “{l.aba}”, linha {l.linha}</Linha>
              {l.alerta && <Linha rotulo="Alerta"><span className="text-amber-800">{l.alerta}</span></Linha>}
            </dl>

            {erro && <ErroAoSalvar>{erro}</ErroAoSalvar>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onFechar}
                disabled={salvando}
                className="inline-flex items-center rounded-lg border border-border bg-white px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={salvando || !(mudou || confirma)}
                onClick={async () => {
                  setSalvando(true);
                  const mudanca: MudancaNoLancamento = {};
                  if (mudouConta || confirma) {
                    mudanca.conta = { tipo, subtipo: tipo?.escolhas.find((s) => s.codigo === subtipo) ?? null };
                  }
                  if (mudouData) mudanca.data = data === (l.dataDaPlanilha ?? "") ? null : data;
                  setErro(await onSalvar(l.codigo, mudanca));
                  setSalvando(false);
                }}
                className="inline-flex items-center rounded-lg bg-california-red px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-45"
              >
                {salvando ? "Salvando…" : confirma ? "Confirmar sugestão" : "Salvar"}
              </button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

function SeloVerificar() {
  return (
    <span className="inline-block rounded border border-amber-200 bg-amber-50 px-1.5 py-px text-[10.5px] font-semibold text-amber-800">
      Verificar
    </span>
  );
}

function ErroAoSalvar({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-california-red/30 bg-california-red/5 px-3 py-2.5 text-[12px]">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-none text-california-red" />
      {children}
    </div>
  );
}

function ultimaFatura(lancamentos: LancamentoDoHistorico[], cartao: string): string {
  let ultima = "";
  for (const l of lancamentos) if (l.vencimento > ultima && chaveDoCartao(l) === cartao) ultima = l.vencimento;
  return ultima;
}

function CelulaDoCartao({ c }: { c: CartaoDoHistorico | undefined }) {
  if (!c) return <span className="text-muted-foreground">—</span>;
  return (
    <>
      <TruncateTooltip text={c.titular} />
      <span className="block font-mono text-[10.5px] text-muted-foreground">
        {c.final ? `•••• ${c.final}` : "sem final"}
        {!c.emUso && " · encerrado"}
      </span>
    </>
  );
}

function ItemDoCartao({ c }: { c: CartaoDoHistorico }) {
  const sub = [c.final ? `•••• ${c.final}` : "sem final", c.bandeira?.toUpperCase(), c.banco].filter(Boolean).join(" · ");
  return (
    <SelectItem value={c.chave}>
      <span className="font-semibold">{c.titular}</span>
      <span className="text-muted-foreground"> · {sub}</span>
    </SelectItem>
  );
}

function BotaoSeta({ rotulo, onClick, children }: { rotulo: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      onClick={onClick}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-white text-muted-foreground transition-colors hover:border-california-red/50 hover:text-california-red"
    >
      {children}
    </button>
  );
}

/** O calendário da fatura do sistema, com as faturas do histórico. */
function CalendarioDoHistorico({
  faturas,
  competencia,
  onEscolher,
}: {
  faturas: Map<string, { competencia: string; total: number; itens: number }>;
  competencia: string;
  onEscolher: (c: string) => void;
}) {
  const atual = lerCompetencia(competencia)!;
  const [ano, setAno] = React.useState(atual.ano);
  const [aberto, setAberto] = React.useState(false);
  React.useEffect(() => setAno(atual.ano), [atual.ano]);

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-california-red/50 hover:text-california-red"
        >
          <CalendarDays className="h-3.5 w-3.5" />
          Faturas
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[330px] p-0">
        <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-2">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">Faturas</span>
          <span className="inline-flex items-center gap-2 text-xs">
            <button type="button" aria-label="Ano anterior" onClick={() => setAno((a) => a - 1)} className="rounded px-1 text-muted-foreground hover:text-foreground">
              ‹
            </button>
            <span className="font-mono font-semibold">{ano}</span>
            <button type="button" aria-label="Próximo ano" onClick={() => setAno((a) => a + 1)} className="rounded px-1 text-muted-foreground hover:text-foreground">
              ›
            </button>
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5 p-3">
          {MESES_CURTOS_LISTA.map((nome, i) => {
            const chave = chaveCompetencia({ ano, mes: i + 1 });
            const f = faturas.get(chave);
            const on = chave === competencia;
            return (
              <button
                key={chave}
                type="button"
                onClick={() => {
                  setAberto(false);
                  onEscolher(chave);
                }}
                title={f ? `${f.itens} itens` : "Sem fatura"}
                className={cn(
                  "rounded-lg border px-1 py-1.5 text-center text-[11.5px] transition-colors",
                  on
                    ? "border-california-red bg-california-red font-semibold text-white"
                    : f
                      ? "border-border bg-white hover:border-california-red/50"
                      : "border-border/60 bg-muted/30 text-muted-foreground/60 hover:border-border",
                )}
              >
                {nome}
                <span className={cn("block font-mono text-[10px]", on ? "text-white/85" : "text-muted-foreground")}>
                  {f ? Math.round(f.total).toLocaleString("pt-BR") : " "}
                </span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Kpi({ label, valor, tone, rodape }: { label: string; valor: number; tone?: "entrada" | "saida"; rodape?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 font-mono text-lg font-semibold",
          tone === "entrada" && "text-emerald-700",
          tone === "saida" && "text-california-red",
        )}
      >
        {formatCurrency(valor)}
      </p>
      {rodape && <p className="mt-1 text-[11px] text-muted-foreground">{rodape}</p>}
    </div>
  );
}

function rotuloDaCompetencia(chave: string): string {
  const c = lerCompetencia(chave);
  return c ? rotuloCurto(c) : chave;
}

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
