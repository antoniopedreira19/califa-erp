"use client";

/**
 * Baixa em lote: selecionar vários títulos e dar baixa de uma vez (pedido
 * do Tiago em 02/10/2026 — "selecionando vários e dando baixa de vez";
 * desenho aprovado no protótipo do módulo fiscal).
 *
 * O mesmo desenho em toda lista de títulos — Títulos a Pagar, Títulos a
 * Receber e a aba Títulos da conciliação:
 *   • uma coluna de seleção, igual à da remessa CNAB (caixa nativa com a cor
 *     da California). O título que não entra no lote fica com a caixa
 *     desligada e o motivo no `title`;
 *   • a barra escura que aparece com a seleção, com os totais;
 *   • o diálogo, com a data e a conta UMA vez e uma baixa por título.
 *
 * Quem usa: cada lista monta os seus títulos como `TituloParaLote` (a chave
 * é também o id da seleção), passa os que aceitam baixa em lote para
 * `useSelecao` (com a origem, `elegivelDoLote`: um lote leva uma origem só)
 * e entrega ao diálogo os selecionados. O diálogo chama a
 * Server Action `darBaixaEmLote`, que baixa um por um pela action da baixa
 * individual — as regras moram em `lib/financeiro/baixa-em-lote.ts`.
 *
 * Impostos a Pagar (módulo fiscal, entrega 2) entram também, como no
 * protótipo aprovado: o imposto em aberto, pelo valor inteiro, com a multa e
 * os juros e o comprovante de cada guia na linha (a guia é a da aprovação;
 * o imposto sem guia pede a dele ali). O centro de custo vem do imposto.
 *
 * No lote não entra baixa parcial: cada título é baixado pelo que falta,
 * inteiro, pela conta escolhida — ou, no cartão (decisão 197), como item da
 * fatura escolhida, a mesma para todos. A parcela de PP sai com as
 * retenções na fonte que o financeiro decidiu na APROVAÇÃO da PP (módulo
 * fiscal): o diálogo as busca ao abrir e mostra na coluna Ajuste, e o
 * servidor relê na hora de baixar. Retenção diferente da aprovação, só na
 * baixa de um título sozinho.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { AlertCircle, AlertTriangle, ArrowRightLeft, CreditCard, Download, Eye, FileSpreadsheet, Info, Landmark, Loader2, CalendarClock, Undo2, Wallet } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox } from "@/components/ui/combobox";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { contaInicialDaBaixa, contasDaBaixa } from "@/lib/financeiro/contas-da-baixa";
import { cn } from "@/lib/utils";
import type { ContaBancaria, PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";
import type { CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import {
  competenciaParaOBanco,
  faturaDestino,
  opcoesDeFatura,
  rotuloDaCompetencia,
  type FaturaDoCartaoNaBaixa,
} from "@/lib/financeiro/fatura-do-cartao";
import {
  origemDoLote,
  retencoesPelaAprovacao,
  selecaoPorOrigem,
  type AliquotasDaAprovacao,
  type AlvoDaBaixaEmLote,
  type CentroDeCusto,
  type ElegivelDoLote,
  type EntradaDaBaixaEmLote,
} from "@/lib/financeiro/baixa-em-lote";
import {
  darBaixaEmLote,
  lerRetencoesDoLote,
} from "@/app/(app)/financeiro/actions-baixa-em-lote";
import { darBaixaNaCarteira, lerCarteiraFlash } from "@/app/(app)/financeiro/contas-a-pagar/actions-carga-flash";
import { cargaSugerida, hojeEmSaoPaulo, type CargaDaCarteira } from "@/lib/financeiro/carteira-flash";
import { AnexoCompacto, descartarAnexoImposto, nomeDoAnexo } from "@/components/financeiro/anexo-de-imposto";
import { NoFiscalDoLote } from "@/components/financeiro/no-fiscal";
import {
  AvisoAntesDoInicio,
  AvisoDoPeriodoFechado,
  antesDoInicioDaConta,
  erroDoPeriodoFechado,
  inicioDaConta,
  usePeriodoFechado,
} from "@/components/financeiro/periodo-fechado";

// ---------------------------------------------------------------------------
// O título, no formato do lote
// ---------------------------------------------------------------------------

/** O que cada lista entrega ao lote, um por título. */
interface TituloParaLoteBase {
  /**
   * Única entre as listas: `pagar|pp|<id>`, `receber|nf|<id>`,
   * `imposto|<id>`… É também o id da seleção (`useSelecao`) e o que a
   * Server Action devolve em `feitas`.
   */
  chave: string;
  /** O nome do título, como a lista mostra. */
  titulo: string;
  /** A referência curta: "PP-00127 · 1/2", "NF 2054", "AV-00012". */
  referencia: string;
  /** Fornecedor ou cliente. */
  contraparte: string;
  /** ISO. Vermelho no diálogo quando passou da data do movimento. */
  vencimento: string | null;
  /** O que falta: o valor menos as baixas já feitas (decisão 125). É por
   *  ele que o título é baixado. */
  aberto: number;
  /** Por que o título não vai para o cartão no lote (decisão 197): a folha,
   *  a parcial, o que não é a pagar. `null`: vai. */
  semCartao: string | null;
  /** Por que o título SÓ vai pelo cartão: a compra no cartão (avulso ou
   *  recorrência com cartão previsto) só se paga pela fatura (20/12/2026).
   *  `null`: qualquer forma. */
  soCartao: string | null;
  /** O centro de custo que o título já tem — o par completo, tipo e
   *  subtipo. `null`: usa o do lote (o imposto usa o dele, do banco). */
  centroDeCusto: CentroDeCusto | null;
}

/** O que só o imposto a pagar leva ao lote. */
export interface ImpostoNoLote {
  /** A guia anexada na aprovação (ou no avulso); nula pede a guia no lote. */
  guiaPath: string | null;
  /** A PJ da guia — o aviso "guia da X, conta da Y". */
  empresaContabilId: string;
  pj: string;
}

export type TituloParaLote =
  | (TituloParaLoteBase & {
      tipo: "pagar" | "receber";
      /** Por onde a Server Action baixa o título: a origem e o id que a
       *  baixa de um por um recebe. */
      alvo: Exclude<AlvoDaBaixaEmLote, { modulo: "imposto" }>;
      imposto?: undefined;
    })
  | (TituloParaLoteBase & {
      tipo: "imposto";
      alvo: Extract<AlvoDaBaixaEmLote, { modulo: "imposto" }>;
      imposto: ImpostoNoLote;
    });

const r2 = (v: number) => Math.round(v * 100) / 100;

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function br(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** Hoje em ISO local — `toISOString` volta em UTC e erra o dia à noite. */
function hojeIso(): string {
  return format(new Date(), "yyyy-MM-dd");
}

// ---------------------------------------------------------------------------
// Seleção
// ---------------------------------------------------------------------------

/** O título que aceita baixa em lote, com a origem (para a seleção). */
export function elegivelDoLote(t: TituloParaLote): ElegivelDoLote {
  return { chave: t.chave, origem: origemDoLote(t.alvo) };
}

/** A seleção de uma lista. `elegiveis` são os títulos que aceitam baixa em
 *  lote, na lista como ela está na tela (filtros valendo), com a origem de
 *  cada um: a seleção leva uma origem só (revisão da decisão 140,
 *  05/10/2026). */
export function useSelecao(
  elegiveis: readonly ElegivelDoLote[],
  opts?: {
    /** Universo estável: todos os títulos que podem ser marcados na base
     *  (independente dos filtros da tela). Quando vem, o effect que
     *  limpa a seleção só tira o que sumiu desse universo — baixado,
     *  por exemplo —, preservando quem só sumiu por um filtro de busca.
     *  Sem ele, o comportamento histórico fica: filtro tira da seleção. */
    universoEstavel?: readonly ElegivelDoLote[];
  },
) {
  const [sel, setSel] = React.useState<Set<string>>(() => new Set());
  const aceitosDoEffect = opts?.universoEstavel ?? elegiveis;
  const chave = aceitosDoEffect.map((e) => e.chave).join("|");
  // Título que saiu do universo (baixado, deletado) sai da seleção. Quando
  // `universoEstavel` não é passado, cai no comportamento histórico: o
  // filtro visual também remove da seleção.
  React.useEffect(() => {
    const aceitos = new Set(aceitosDoEffect.map((e) => e.chave));
    setSel((prev) => {
      const n = new Set([...prev].filter((id) => aceitos.has(id)));
      return n.size === prev.size ? prev : n;
    });
    // `chave` resume `aceitosDoEffect`, que é um array novo a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  // Uma origem por lote (revisão da decisão 140, 05/10/2026).
  const regra = selecaoPorOrigem(elegiveis, sel);
  return {
    sel,
    marcado: (id: string) => sel.has(id),
    /** Por que a caixa fica desligada por causa da origem; `null` entra. A
     *  lista junta isto ao motivo dela (pago, cartão…). */
    foraDaOrigem: regra.foraDaOrigem,
    alternar: (id: string) => {
      // A caixa de outra origem já vem desligada; isto só segura o clique
      // na linha.
      if (!sel.has(id) && regra.foraDaOrigem(id)) return;
      setSel((prev) => {
        const n = new Set(prev);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      });
    },
    /** A caixa do cabeçalho, pronta para `CaixaDoCabecalho`. */
    cabecalho: {
      todos: regra.cabecalho.todos,
      alguns: regra.cabecalho.alguns,
      disponivel: regra.cabecalho.disponivel,
      motivo: regra.cabecalho.motivo ?? undefined,
      origem: regra.cabecalho.origem ?? undefined,
      onAlternar: () =>
        setSel(regra.cabecalho.todos ? new Set() : new Set(regra.cabecalho.chaves)),
    },
    limpar: () => setSel(new Set()),
    quantos: regra.marcados.length,
  };
}

/** A caixa de uma linha. Sem `disponivel`, fica desligada com o motivo no
 *  título. */
export function CaixaDaLinha({
  marcado,
  onAlternar,
  disponivel = true,
  motivo,
}: {
  marcado: boolean;
  onAlternar: () => void;
  disponivel?: boolean;
  motivo?: string;
}) {
  return (
    <input
      type="checkbox"
      checked={marcado}
      disabled={!disponivel}
      title={
        disponivel ? (marcado ? "Tirar da seleção" : "Selecionar para dar baixa em lote") : motivo
      }
      aria-label={disponivel ? "Selecionar para dar baixa em lote" : motivo}
      onChange={onAlternar}
      onClick={(e) => e.stopPropagation()}
      className="h-4 w-4 cursor-pointer accent-california-red disabled:cursor-not-allowed disabled:opacity-40"
    />
  );
}

/** A caixa do cabeçalho: marca todos os títulos visíveis que aceitam baixa
 *  — da origem já marcada, quando a lista mostra mais de uma (uma origem
 *  por lote). As props vêm prontas de `useSelecao().cabecalho`. */
export function CaixaDoCabecalho({
  todos,
  alguns,
  onAlternar,
  disponivel = true,
  motivo,
  origem,
}: {
  todos: boolean;
  alguns: boolean;
  onAlternar: () => void;
  disponivel?: boolean;
  /** Por que fica desligada. */
  motivo?: string;
  /** A origem que ela marca, quando a lista mostra mais de uma. */
  origem?: string;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (ref.current) ref.current.indeterminate = alguns;
  }, [alguns]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={todos}
      disabled={!disponivel}
      title={
        !disponivel && motivo
          ? motivo
          : todos
            ? "Tirar todos da seleção"
            : origem
              ? `Selecionar todos os títulos de ${origem}`
              : "Selecionar todos os que aceitam baixa"
      }
      aria-label="Selecionar todos"
      onChange={onAlternar}
      className="h-4 w-4 cursor-pointer accent-california-red disabled:cursor-not-allowed disabled:opacity-40"
    />
  );
}

/** A barra que aparece com a seleção: quantos, quanto entra e sai, e a
 *  ação. Fica logo abaixo da tabela e gruda no pé da tela enquanto a lista
 *  rola. */
export function BarraDeSelecao({
  itens,
  onLimpar,
  onBaixar,
  totais,
  saldoDepois,
  onVerNoExtrato,
  onRemessa,
  remessaDesabilitada,
  remessaTitle,
  onExportar,
  exportando,
  onBaixarNfs,
  baixandoNfs,
  onAlterarData,
  onCarregarFlash,
  carregarFlashTitle,
  desfazer,
}: {
  itens: TituloParaLote[];
  onLimpar: () => void;
  onBaixar: () => void;
  /** O que sai e o que entra na conta, quando a tela já sabe (a planilha
   *  de títulos conta pelo líquido, com a retenção da aprovação). */
  totais?: { saem: number; entram: number };
  /** Conciliação › Títulos (decisão 195): como a conta fica se o lote for
   *  baixado nela. */
  saldoDepois?: { nomeDaConta: string; valor: number };
  /** "Ver no Extrato antes": os marcados aparecem no Extrato como
   *  previstos, sem gravar nada (decisão 195). */
  onVerNoExtrato?: () => void;
  /** "Remessa Santander" ao lado de "Dar baixa": abre a exportação CNAB
   *  apenas com os títulos marcados. Hoje só a lista de Contas a Pagar ›
   *  Títulos a Pagar passa essa prop. */
  onRemessa?: () => void;
  /** Quando `onRemessa` é fornecido mas a ação não pode ser executada
   *  (sem conta Santander, sem permissão, seleção mista com título que
   *  não gera remessa). Mostra o botão em disabled com o `remessaTitle`
   *  explicando o porquê. */
  remessaDesabilitada?: boolean;
  remessaTitle?: string;
  /** "Exportar planilha": baixa Excel com os marcados. Hoje só a aba
   *  Títulos a Pagar passa; a de People tem sticky próprio. */
  onExportar?: () => void;
  exportando?: boolean;
  /** "Baixar NFs": baixa um zip com as NFs anexadas aos marcados (PP e
   *  avulsas via `contas_avulsas_anexos`). Mesma observação de escopo. */
  onBaixarNfs?: () => void;
  baixandoNfs?: boolean;
  /** "Alterar data": uma data prevista para todos os marcados (decisão
   *  329). Só a aba Títulos a Pagar passa. */
  onAlterarData?: () => void;
  /** "Carregar no Flash" (decisão 344): abre a carga com os marcados. Com
   *  `carregarFlashTitle` e sem a ação, o botão fica desligado com o motivo. */
  onCarregarFlash?: () => void;
  carregarFlashTitle?: string;
  /** Decisão 348: os marcados já foram baixados, e a barra só oferece
   *  desfazer a baixa. Sem títulos baixados marcados, a barra de sempre. */
  desfazer?: { quantos: number; total: number; sentido: "pagar" | "receber"; onDesfazer: () => void };
}) {
  if (desfazer && desfazer.quantos > 0) {
    const receber = desfazer.sentido === "receber";
    return (
      <div className="pointer-events-none sticky bottom-4 z-20 flex justify-center">
        <div className="pointer-events-auto flex items-center gap-4 rounded-2xl bg-[#282828] py-2.5 pl-5 pr-2.5 text-sm text-white shadow-elevated">
          <span className="font-semibold">
            {desfazer.quantos}{" "}
            {desfazer.quantos === 1
              ? receber ? "título recebido selecionado" : "título pago selecionado"
              : receber ? "títulos recebidos selecionados" : "títulos pagos selecionados"}
          </span>
          <span className="h-4 w-px bg-white/20" />
          <span className="text-white/75">
            {receber ? "Entraram" : "Saíram"} <strong className="font-mono font-semibold text-white">{moeda(desfazer.total)}</strong>
          </span>
          <button
            type="button"
            onClick={onLimpar}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white"
          >
            Limpar seleção
          </button>
          <button
            type="button"
            onClick={desfazer.onDesfazer}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-california-red px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-california-red/90"
          >
            <Undo2 className="h-3.5 w-3.5" />
            {desfazer.quantos === 1 ? "Desfazer baixa" : `Desfazer baixa em ${desfazer.quantos}`}
          </button>
        </div>
      </div>
    );
  }
  if (itens.length === 0) return null;
  // Sai o que se paga (títulos a pagar e impostos); entra o que se recebe.
  const saidas =
    totais?.saem ?? r2(itens.filter((t) => t.tipo !== "receber").reduce((s, t) => s + t.aberto, 0));
  const entradas =
    totais?.entram ?? r2(itens.filter((t) => t.tipo === "receber").reduce((s, t) => s + t.aberto, 0));
  return (
    <div className="pointer-events-none sticky bottom-4 z-20 flex justify-center">
      <div className="pointer-events-auto flex items-center gap-4 rounded-2xl bg-[#282828] py-2.5 pl-5 pr-2.5 text-sm text-white shadow-elevated">
        <span className="font-semibold">
          {itens.length} {itens.length === 1 ? "título selecionado" : "títulos selecionados"}
        </span>
        <span className="h-4 w-px bg-white/20" />
        {saidas > 0 && (
          <span className="text-white/75">
            Saem <strong className="font-mono font-semibold text-white">{moeda(saidas)}</strong>
          </span>
        )}
        {entradas > 0 && (
          <span className="text-white/75">
            Entram{" "}
            <strong className="font-mono font-semibold text-emerald-300">{moeda(entradas)}</strong>
          </span>
        )}
        {saldoDepois && (
          <span className="text-white/75">
            {saldoDepois.nomeDaConta} fica com{" "}
            <strong className={cn("font-mono font-semibold", saldoDepois.valor < 0 ? "text-red-300" : "text-white")}>
              {moeda(saldoDepois.valor)}
            </strong>
          </span>
        )}
        <button
          type="button"
          onClick={onLimpar}
          className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white"
        >
          Limpar seleção
        </button>
        {onVerNoExtrato && (
          <button
            type="button"
            onClick={onVerNoExtrato}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
          >
            <Eye className="h-3.5 w-3.5" />
            Ver no Extrato antes
          </button>
        )}
        {onAlterarData && (
          <button
            type="button"
            onClick={onAlterarData}
            title="Alterar a data prevista dos títulos marcados"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/10"
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Alterar data
          </button>
        )}
        {carregarFlashTitle !== undefined && (
          <button
            type="button"
            onClick={onCarregarFlash}
            disabled={!onCarregarFlash}
            title={carregarFlashTitle}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Wallet className="h-3.5 w-3.5" />
            Carregar no Flash
          </button>
        )}
        {onExportar && (
          <button
            type="button"
            onClick={onExportar}
            disabled={exportando}
            title="Exportar planilha com os títulos marcados"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {exportando ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5" />
            )}
            {exportando ? "Exportando…" : "Exportar planilha"}
          </button>
        )}
        {onBaixarNfs && (
          <button
            type="button"
            onClick={onBaixarNfs}
            disabled={baixandoNfs}
            title="Baixar um zip com as NFs anexadas aos títulos marcados"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {baixandoNfs ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {baixandoNfs ? "Baixando NFs…" : "Baixar NFs"}
          </button>
        )}
        <button
          type="button"
          onClick={onBaixar}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
        >
          <CreditCard className="h-3.5 w-3.5" />
          {itens.length === 1 ? "Dar baixa" : `Dar baixa em ${itens.length}`}
        </button>
        {onRemessa && (
          <button
            type="button"
            onClick={onRemessa}
            disabled={remessaDesabilitada}
            title={remessaTitle ?? "Gerar remessa Santander com os títulos marcados"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white/5"
          >
            <Landmark className="h-3.5 w-3.5" />
            Remessa Santander
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// O diálogo
// ---------------------------------------------------------------------------

// As formas reais (`FormaPagamento`). O cartão entra só quando todos os
// títulos vão para a fatura (decisão 197): cada um vira um item dela.
const FORMAS = [
  ["pix", "PIX"],
  ["transferencia", "Transferência"],
  ["boleto", "Boleto"],
] as const;
const FORMA_CARTAO = ["cartao_credito", "Cartão de crédito"] as const;
type FormaDoLote = (typeof FORMAS)[number][0] | (typeof FORMA_CARTAO)[0];

/**
 * O tipo do centro de custo de quem não tem um, como no protótipo aprovado:
 * os pagamentos entram em "02 · Custo Operacional" — onde toda PP nasce
 * (decisão 068) — e os recebimentos em "01 · Receita". O lote escolhe só o
 * subtipo; quem já tem centro de custo usa o seu.
 */
const CODIGO_TIPO_PAGAR = "02";
const CODIGO_TIPO_RECEBER = "01";

const ROTULO_TIPO: Record<TituloParaLote["tipo"], string> = {
  pagar: "A pagar",
  receber: "A receber",
  imposto: "Imposto",
};

const CHIP_TIPO: Record<TituloParaLote["tipo"], string> = {
  pagar: "bg-rose-50 text-rose-700",
  receber: "bg-emerald-50 text-emerald-700",
  imposto: "bg-amber-50 text-amber-800",
};

/** O chip "A pagar"/"A receber"/"Imposto" da coluna Tipo, quando o lote
 *  mistura os tipos. */
export function ChipTipo({ tipo }: { tipo: TituloParaLote["tipo"] }) {
  return (
    <span
      className={cn(
        "inline-block whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold",
        CHIP_TIPO[tipo],
      )}
    >
      {ROTULO_TIPO[tipo]}
    </span>
  );
}

const COMBO = "h-9 w-full rounded-lg border-border px-3 text-sm";

/** A parcela de PP: a única que retém na fonte no lote (as alíquotas da
 *  aprovação da PP). */
function ehParcelaDePP(t: TituloParaLote): boolean {
  return t.alvo.modulo === "pagar" && t.alvo.origem === "pp";
}

/** Decisão 286: o que retém na fonte no lote — a parcela de PP (as alíquotas
 *  da aprovação) e o avulso (as do lançamento, com o ajuste sem NF). */
function retemNoLote(t: TituloParaLote): boolean {
  return t.alvo.modulo === "pagar" && (t.alvo.origem === "pp" || t.alvo.origem === "avulso");
}

const ERRO_DAS_RETENCOES =
  "Não foi possível buscar as retenções informadas na aprovação das PPs e no lançamento dos avulsos. Feche e abra o lote de novo, ou dê baixa neles um a um.";

type RetencoesDoLote =
  | { estado: "buscando" }
  | { estado: "pronto"; aliquotas: Record<string, AliquotasDaAprovacao | null> }
  | { estado: "erro"; mensagem: string };

// `saldo_inicial_data`: o início da conta no sistema (decisão 270, o aviso da
// data antes do início).
type ContaDoLote = Pick<ContaBancaria, "id" | "nome" | "banco" | "ativo" | "saldo_inicial_data" | "controla_por_carga" | "conta_corrente_id"> & {
  /** A PJ dona da conta — o aviso da guia de imposto de outra PJ. */
  empresa_contabil_id?: string | null;
};
type TipoDoLote = Pick<PlanoContaTipo, "id" | "codigo" | "nome" | "ativo">;
type SubtipoDoLote = Pick<PlanoContaSubtipo, "id" | "tipo_id" | "nome" | "ativo">;

export function BaixaEmLoteDialog({
  open,
  onOpenChange,
  itens,
  contas,
  tipos,
  subtipos,
  contaPadrao,
  tenantId,
  nomesDasPJs,
  cartoes,
  faturas,
  onConcluido,
}: {
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
  /** Os selecionados. O diálogo guarda a lista de quando abriu: a baixa
   *  tira os títulos da tela no mesmo instante, e ele não pode esvaziar
   *  enquanto fecha. */
  itens: TituloParaLote[];
  /** Todas as contas ativas, de qualquer empresa (decisão 064). */
  contas: ContaDoLote[];
  tipos: TipoDoLote[];
  subtipos: SubtipoDoLote[];
  /** Id da conta já escolhida (a da conciliação aberta). */
  contaPadrao?: string | null;
  /** Só com imposto no lote: o tenant (o caminho do comprovante no bucket). */
  tenantId?: string | null;
  /** Só com imposto no lote: PJ → nome, para o aviso de conta de outra PJ. */
  nomesDasPJs?: Record<string, string>;
  /** Os cartões e as faturas recentes deles, para o lote no cartão
   *  (decisão 197). Onde o lote nunca é a pagar, listas vazias. */
  cartoes: CartaoOption[];
  faturas: FaturaDoCartaoNaBaixa[];
  /** Todas as baixas feitas: recebe a mensagem do toast. A lista limpa a
   *  seleção e mostra o toast; a página já foi atualizada. */
  onConcluido?: (mensagem: string) => void;
}) {
  // Enquanto o lote grava, o diálogo não fecha (X, Esc ou clique fora): é
  // nele que aparece onde o lote parou, se parar.
  const ocupado = React.useRef(false);
  const marcarOcupado = React.useCallback((sim: boolean) => {
    ocupado.current = sim;
  }, []);
  return (
    <Dialog
      open={open}
      onOpenChange={(aberto) => {
        if (!aberto && ocupado.current) return;
        onOpenChange(aberto);
      }}
    >
      <DialogContent className="sm:max-w-[960px]">
        {/* O conteúdo do Radix desmonta ao fechar (depois da animação): o
            formulário remonta a cada abertura, com o estado do zero e a
            lista de títulos da seleção daquele momento. */}
        <FormularioDoLote
          itensIniciais={itens}
          contas={contas}
          tipos={tipos}
          subtipos={subtipos}
          contaPadrao={contaPadrao ?? null}
          tenantId={tenantId ?? null}
          nomesDasPJs={nomesDasPJs ?? {}}
          cartoes={cartoes}
          faturas={faturas}
          onOcupado={marcarOcupado}
          onCancelar={() => onOpenChange(false)}
          onConcluido={(mensagem) => {
            ocupado.current = false;
            onOpenChange(false);
            onConcluido?.(mensagem);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function FormularioDoLote({
  itensIniciais,
  contas,
  tipos,
  subtipos,
  contaPadrao,
  tenantId,
  nomesDasPJs,
  cartoes,
  faturas,
  onOcupado,
  onCancelar,
  onConcluido,
}: {
  itensIniciais: TituloParaLote[];
  contas: ContaDoLote[];
  tipos: TipoDoLote[];
  subtipos: SubtipoDoLote[];
  contaPadrao: string | null;
  tenantId: string | null;
  nomesDasPJs: Record<string, string>;
  cartoes: CartaoOption[];
  faturas: FaturaDoCartaoNaBaixa[];
  onOcupado: (ocupado: boolean) => void;
  onCancelar: () => void;
  onConcluido: (mensagem: string) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  React.useEffect(() => {
    onOcupado(pending);
  }, [pending, onOcupado]);
  // Desmontou (fechou): nada mais segura o diálogo.
  React.useEffect(() => () => onOcupado(false), [onOcupado]);
  const [lista] = React.useState(itensIniciais);
  /** As que já viraram baixa num envio que parou no meio: saem da tabela
   *  e não vão de novo. */
  const [concluidas, setConcluidas] = React.useState<Set<string>>(() => new Set());
  const [data, setData] = React.useState<string>(hojeIso);
  const [conta, setConta] = React.useState<string>(() => contaInicialDaBaixa(contas, contaPadrao) ?? "");
  const [forma, setForma] = React.useState<FormaDoLote>("pix");
  // O cartão e a fatura de todos (decisão 197).
  const [cartaoId, setCartaoId] = React.useState<string | null>(null);
  const [competenciaEscolhida, setCompetenciaEscolhida] = React.useState<string | null>(null);
  const [subtipoSaida, setSubtipoSaida] = React.useState<string>("");
  const [subtipoEntrada, setSubtipoEntrada] = React.useState<string>("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [faltando, setFaltando] = React.useState<Set<string>>(new Set());

  const itens = lista.filter((t) => !concluidas.has(t.chave));
  // Carteira Flash (decisão 344): na conta marcada, a baixa diz de qual carga
  // sai. As cargas são lidas quando essa conta é escolhida.
  const naCarteira = Boolean(contas.find((c) => c.id === conta)?.controla_por_carga);
  const totalDoLote = r2(itens.reduce((s, t) => s + t.aberto, 0));
  const [cargas, setCargas] = React.useState<CargaDaCarteira[] | null>(null);
  const [erroCargas, setErroCargas] = React.useState<string | null>(null);
  const [cargaId, setCargaId] = React.useState<string>("");
  React.useEffect(() => {
    if (!naCarteira || cargas !== null) return;
    let vivo = true;
    lerCarteiraFlash()
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setCargas((r.carteira?.cargas ?? []).filter((c) => c.sobra > 0));
        else setErroCargas(r.message);
      })
      .catch(() => vivo && setErroCargas("Não foi possível ler as cargas do Flash."));
    return () => {
      vivo = false;
    };
  }, [naCarteira, cargas]);
  const carga = naCarteira && cargas ? (cargas.find((c) => c.id === cargaId) ?? cargaSugerida(cargas, totalDoLote)) : null;
  const pagar = itens.filter((t) => t.tipo === "pagar");
  const receber = itens.filter((t) => t.tipo === "receber");
  const impostos = itens.filter((t) => t.tipo === "imposto");
  const misto = new Set(itens.map((t) => t.tipo)).size > 1;

  // O cartão só quando todos vão para a fatura (decisão 197): só títulos a
  // pagar, nenhum com `semCartao`.
  const podeCartao =
    cartoes.length > 0 && pagar.length > 0 && pagar.length === itens.length && pagar.every((t) => t.semCartao === null);
  const motivoSemCartao =
    pagar.length > 0 && !podeCartao ? (pagar.find((t) => t.semCartao !== null)?.semCartao ?? null) : null;
  // A compra no cartão só vai pela fatura (20/12/2026): com ela no lote, a
  // forma fica no cartão; misturada com quem não vai ao cartão, não dá.
  const motivoSoCartao = pagar.find((t) => t.soCartao !== null)?.soCartao ?? null;
  React.useEffect(() => {
    if (!motivoSoCartao || !podeCartao) return;
    setForma("cartao_credito");
    setCartaoId((atual) => atual ?? (cartoes.length === 1 ? cartoes[0].id : null));
  }, [motivoSoCartao, podeCartao, cartoes]);
  const noCartao = podeCartao && forma === "cartao_credito";
  const cartaoEscolhido = noCartao ? cartoes.find((c) => c.id === cartaoId) ?? null : null;
  // Decisão 270: a data antes do início da conta no sistema vale. As baixas
  // vão para o período antes do início (fora do saldo e da conciliação).
  const inicio = noCartao ? null : inicioDaConta(contas, conta);
  const antesDoInicio = antesDoInicioDaConta(data, inicio);
  // O fechamento da conciliação (decisão 205): no cartão nada sai da conta;
  // antes do início da conta, a trava também não vale.
  const fechadoAte = usePeriodoFechado(noCartao ? null : conta, data, inicio);
  const cartaoDaFatura = cartaoEscolhido
    ? {
        id: cartaoEscolhido.id,
        dia_vencimento_fatura: cartaoEscolhido.dia_vencimento_fatura,
        dia_fechamento_fatura: cartaoEscolhido.dia_fechamento_fatura ?? null,
      }
    : null;
  const destino = cartaoDaFatura && data ? faturaDestino(cartaoDaFatura, data, faturas) : null;
  const opcoesFatura = cartaoDaFatura ? opcoesDeFatura(cartaoDaFatura, faturas, destino) : [];
  const faturaAlvo =
    opcoesFatura.find((o) => o.competencia === competenciaEscolhida) ??
    opcoesFatura.find((o) => o.padrao) ??
    destino;

  // Impostos (módulo fiscal): a multa e os juros, o comprovante e — no
  // imposto sem guia — a guia, um por linha. O arquivo sobe na hora; o que
  // subiu e não virou baixa sai do bucket quando o diálogo fecha.
  const [multa, setMulta] = React.useState<Record<string, number>>({});
  const [comprovante, setComprovante] = React.useState<Record<string, string | null>>({});
  const [guia, setGuia] = React.useState<Record<string, string | null>>({});
  const enviados = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    const doDialogo = enviados.current;
    return () => {
      for (const p of doDialogo) descartarAnexoImposto(p);
      doDialogo.clear();
    };
  }, []);
  function trocarAnexo(
    set: React.Dispatch<React.SetStateAction<Record<string, string | null>>>,
    atual: Record<string, string | null>,
    chave: string,
    novo: string | null,
    enviadoAgora: boolean,
  ) {
    const antigo = atual[chave];
    if (antigo && antigo !== novo && enviados.current.has(antigo)) {
      enviados.current.delete(antigo);
      descartarAnexoImposto(antigo);
    }
    if (novo && enviadoAgora) enviados.current.add(novo);
    set((m) => ({ ...m, [chave]: novo }));
    setErro(null);
  }
  /** A guia que vai na baixa: a do imposto, ou a anexada aqui. */
  const guiaDe = (t: TituloParaLote) => (t.tipo === "imposto" ? t.imposto.guiaPath ?? guia[t.chave] ?? null : null);

  // Retenção na fonte (módulo fiscal, 02/10/2026): as parcelas de PP saem
  // com as alíquotas da aprovação. Buscadas uma vez, ao abrir; enquanto não
  // chegam, a confirmação espera — o lote não pode pagar o bruto.
  const parcelasDePP = React.useMemo(
    () => lista.flatMap((t) => (retemNoLote(t) ? [t.alvo.id] : [])),
    [lista],
  );
  const [aprovacao, setAprovacao] = React.useState<RetencoesDoLote>(() =>
    parcelasDePP.length > 0 ? { estado: "buscando" } : { estado: "pronto", aliquotas: {} },
  );
  React.useEffect(() => {
    if (parcelasDePP.length === 0) return;
    let vivo = true;
    lerRetencoesDoLote(parcelasDePP)
      .then((res) => {
        if (!vivo) return;
        if (!res.ok) {
          setAprovacao({ estado: "erro", mensagem: res.message });
          return;
        }
        // Parcela que não voltou (PP cancelada com a tela aberta): sem
        // saber a retenção dela, o lote não confirma.
        const faltou = parcelasDePP.some((id) => !(id in res.aliquotas));
        setAprovacao(
          faltou
            ? { estado: "erro", mensagem: ERRO_DAS_RETENCOES }
            : { estado: "pronto", aliquotas: res.aliquotas },
        );
      })
      .catch(() => {
        if (vivo) setAprovacao({ estado: "erro", mensagem: ERRO_DAS_RETENCOES });
      });
    return () => {
      vivo = false;
    };
  }, [parcelasDePP]);
  const comPP = pagar.some(retemNoLote);
  const buscandoRetencoes = comPP && aprovacao.estado === "buscando";
  const erroDasRetencoes = comPP && aprovacao.estado === "erro" ? aprovacao.mensagem : null;

  /** O que sai da conta (ou entra) por título; `null` enquanto a retenção
   *  da PP não chegou. */
  function naContaDe(t: TituloParaLote): { retido: number; liquido: number } | null {
    if (t.tipo === "imposto") return { retido: 0, liquido: r2(t.aberto + (multa[t.chave] ?? 0)) };
    // No cartão, o item entra inteiro na fatura, sem retenção.
    if (noCartao) return { retido: 0, liquido: r2(t.aberto) };
    if (!retemNoLote(t)) return { retido: 0, liquido: r2(t.aberto) };
    if (aprovacao.estado !== "pronto") return null;
    const r = retencoesPelaAprovacao(r2(t.aberto), aprovacao.aliquotas[t.alvo.id] ?? null);
    return { retido: r.retido, liquido: r.liquido };
  }

  const contasAtivas = contasDaBaixa(contas).filter((c) => c.ativo);
  const contaEscolhida = contasAtivas.find((c) => c.id === conta) ?? null;

  // O centro de custo de quem não tem um (protótipo: uma linha para os
  // pagamentos, outra para os recebimentos).
  const tipoPagar = tipos.find((t) => t.ativo && t.codigo === CODIGO_TIPO_PAGAR) ?? null;
  const tipoReceber = tipos.find((t) => t.ativo && t.codigo === CODIGO_TIPO_RECEBER) ?? null;
  const subtiposPagar = tipoPagar
    ? subtipos.filter((s) => s.ativo && s.tipo_id === tipoPagar.id)
    : [];
  const subtiposReceber = tipoReceber
    ? subtipos.filter((s) => s.ativo && s.tipo_id === tipoReceber.id)
    : [];
  const pagarSemCentro = pagar.filter((t) => !t.centroDeCusto);
  const receberSemCentro = receber.filter((t) => !t.centroDeCusto);

  // "Saem da conta" é o líquido: o retido fica para recolher. O imposto sai
  // com a multa e os juros.
  const saidas = buscandoRetencoes || erroDasRetencoes
    ? null
    : r2([...pagar, ...impostos].reduce((s, t) => s + (naContaDe(t)?.liquido ?? 0), 0));
  const entradas = r2(receber.reduce((s, t) => s + t.aberto, 0));

  function confirmar() {
    // O período fechado vem antes de tudo (protótipo, `confirmar`).
    if (fechadoAte) {
      setErro(erroDoPeriodoFechado(fechadoAte));
      return;
    }
    if (buscandoRetencoes) {
      setErro("Aguarde: buscando as retenções informadas na aprovação das PPs.");
      return;
    }
    if (erroDasRetencoes) {
      setErro(erroDasRetencoes);
      return;
    }
    if (motivoSoCartao && !podeCartao) {
      setErro(`${motivoSoCartao} Ela não vai no mesmo lote que ${motivoSemCartao ? motivoSemCartao.charAt(0).toLowerCase() + motivoSemCartao.slice(1) : "títulos que não vão para o cartão"} Dê baixa nela à parte.`);
      return;
    }
    if (motivoSoCartao && !noCartao) {
      setErro(`${motivoSoCartao} Escolha o cartão.`);
      return;
    }
    const falta = new Set<string>();
    if (!data) falta.add("data");
    if (!noCartao && !contaEscolhida) falta.add("conta");
    if (noCartao && !cartaoEscolhido) falta.add("cartao");
    if (noCartao && !faturaAlvo) falta.add("fatura");
    if (pagar.length > 0 && !forma) falta.add("forma");
    if (pagarSemCentro.length > 0 && !subtipoSaida) falta.add("subtipo-saida");
    if (receberSemCentro.length > 0 && !subtipoEntrada) falta.add("subtipo-entrada");
    for (const t of impostos) {
      if (!comprovante[t.chave]) falta.add(`comprovante|${t.chave}`);
      if (!guiaDe(t)) falta.add(`guia|${t.chave}`);
    }
    setFaltando(falta);
    if (falta.size) {
      const semComprovante = impostos.filter((t) => falta.has(`comprovante|${t.chave}`)).length;
      const semGuia = impostos.filter((t) => falta.has(`guia|${t.chave}`)).length;
      setErro(
        falta.has("data") || falta.has("conta")
          ? "Escolha a data e a conta do movimento."
          : falta.has("cartao") || falta.has("fatura")
            ? "Escolha a data, o cartão e a fatura."
          : falta.has("forma")
            ? "Escolha a forma de pagamento e o subtipo do centro de custo."
            : falta.has("subtipo-saida") || falta.has("subtipo-entrada")
              ? "Escolha o subtipo do centro de custo."
              : semComprovante > 0
                ? `Anexe o comprovante de ${semComprovante === 1 ? "1 guia" : `${semComprovante} guias`}.`
                : `Anexe a guia (DARF ou guia municipal) de ${semGuia === 1 ? "1 imposto" : `${semGuia} impostos`}.`,
      );
      return;
    }
    if (impostos.length > 0 && !tenantId) {
      setErro("Não foi possível anexar os comprovantes aqui. Dê baixa nos impostos um a um.");
      return;
    }
    if (
      (pagarSemCentro.length > 0 && !tipoPagar) ||
      (receberSemCentro.length > 0 && !tipoReceber)
    ) {
      setErro(
        `O tipo ${pagarSemCentro.length > 0 && !tipoPagar ? "02 · Custo Operacional" : "01 · Receita"} não está ativo no plano de contas. Dê baixa nos títulos sem centro de custo um a um.`,
      );
      return;
    }
    if (naCarteira) {
      if (!carga) return setErro(erroCargas ?? "Não há carga com sobra no Flash. Carregue o Flash antes de dar baixa nesta conta.");
      if (totalDoLote > carga.sobra) return setErro(`A sobra da ${carga.codigo} (${moeda(carga.sobra)}) não cobre o lote de ${moeda(totalDoLote)}.`);
      if (data > hojeEmSaoPaulo()) return setErro("A data do pagamento pelo Flash não pode ser futura.");
      if (itens.some((t) => t.alvo.modulo !== "pagar" || (t.alvo.origem !== "pp" && t.alvo.origem !== "avulso"))) {
        return setErro("Pelo Flash só se pagam verba de PP e avulso.");
      }
    }
    setErro(null);

    const entrada: EntradaDaBaixaEmLote = {
      pago_em: data,
      conta_bancaria_id: noCartao ? null : conta,
      forma_pagamento: pagar.length > 0 ? (noCartao ? "cartao_credito" : forma === "cartao_credito" ? "pix" : forma) : null,
      cartao_credito_id: noCartao ? cartaoId : null,
      fatura_competencia: noCartao && faturaAlvo ? competenciaParaOBanco(faturaAlvo.competencia) : null,
      centro_pagar:
        pagarSemCentro.length > 0 && tipoPagar
          ? { tipoId: tipoPagar.id, subtipoId: subtipoSaida }
          : null,
      centro_receber:
        receberSemCentro.length > 0 && tipoReceber
          ? { tipoId: tipoReceber.id, subtipoId: subtipoEntrada }
          : null,
      itens: itens.map((t) => ({
        chave: t.chave,
        // Só para a mensagem de erro: o nome inteiro não precisa ir.
        rotulo: t.titulo.slice(0, 200),
        alvo: t.alvo,
        aberto: r2(t.aberto),
        centro: t.centroDeCusto,
        imposto:
          t.tipo === "imposto"
            ? {
                multa_juros: r2(multa[t.chave] ?? 0),
                // A da aprovação vai nula: o banco usa a que o imposto tem.
                guia_path: t.imposto.guiaPath ? null : guia[t.chave] ?? null,
                comprovante_path: comprovante[t.chave] ?? "",
              }
            : null,
      })),
    };
    const nomeDaConta = contaEscolhida?.nome ?? "";
    const naFatura = noCartao && faturaAlvo
      ? `na fatura ${faturaAlvo.existente?.codigo ?? "nova"} de ${rotuloDaCompetencia(faturaAlvo.competencia)}${cartaoEscolhido ? ` do ${cartaoEscolhido.nome}` : ""}`
      : null;
    const total = itens.length;

    startTransition(async () => {
      let res: Awaited<ReturnType<typeof darBaixaEmLote>>;
      try {
        res = naCarteira && carga
          ? await darBaixaNaCarteira({
              conta_id: conta,
              carga_id: carga.id,
              pago_em: data,
              centro_pagar: entrada.centro_pagar,
              itens: itens.map((t) => ({
                chave: t.chave,
                rotulo: t.titulo.slice(0, 200),
                origem: t.alvo.modulo === "pagar" && t.alvo.origem === "pp" ? "pp" : "avulso",
                id: t.alvo.id,
              })),
            })
          : await darBaixaEmLote(entrada);
      } catch (e) {
        // A resposta não chegou (conexão, tempo do servidor): parte do lote
        // pode ter sido baixada. A tela é recarregada para mostrar o que
        // ficou, e nada é reenviado sozinho.
        console.error("[baixa_em_lote]", e);
        router.refresh();
        setErro(
          "Não foi possível confirmar o lote até o fim. Feche esta janela e confira na lista o que já foi baixado antes de tentar de novo.",
        );
        return;
      }
      if (res.feitas.length > 0) router.refresh();
      // Os anexos das baixas feitas passam a ser dos impostos: ficam.
      for (const chave of res.feitas) {
        const c = comprovante[chave];
        const g = guia[chave];
        if (c) enviados.current.delete(c);
        if (g) enviados.current.delete(g);
      }
      if (res.ok) {
        const n = res.feitas.length;
        onConcluido(
          naFatura
            ? `${n} ${n === 1 ? "item entrou" : "itens entraram"} ${naFatura}. Nada sai da conta bancária agora.`
            : antesDoInicio
              ? `${n} ${n === 1 ? "baixa registrada" : "baixas registradas"} em ${br(data)}, na conta ${nomeDaConta}, antes do início da conta: ${n === 1 ? "fica" : "ficam"} a conciliar com o histórico da planilha.`
              : naCarteira && carga
                ? `${n} ${n === 1 ? "baixa registrada" : "baixas registradas"} em ${br(data)}, na conta ${nomeDaConta}, saindo da ${carga.codigo}. Não ${n === 1 ? "entra" : "entram"} na conciliação do banco.`
                : `${n} ${n === 1 ? "baixa registrada" : "baixas registradas"} em ${br(data)}, na conta ${nomeDaConta}. Cada uma vira um movimento na Conciliação.`,
        );
        return;
      }
      // Parou no meio: as feitas continuam valendo e saem da tabela; a que
      // falhou e as seguintes ficam, para corrigir e confirmar de novo.
      if (res.feitas.length > 0) {
        setConcluidas((prev) => new Set([...prev, ...res.feitas]));
      }
      const n = res.feitas.length;
      setErro(
        res.falha.chave === null
          ? res.falha.mensagem
          : `${n === 0 ? "Nenhuma baixa registrada" : `${n} de ${total} ${n === 1 ? "baixa registrada" : "baixas registradas"}`}. A baixa de “${res.falha.rotulo ?? "um título"}” não foi feita: ${res.falha.mensagem}${n > 0 ? " Os títulos que ficaram abaixo continuam em aberto." : ""}`,
      );
    });
  }

  const vencido = (t: TituloParaLote) => Boolean(data && t.vencimento && t.vencimento < data);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CreditCard className="h-5 w-5 text-emerald-600" />
          {itens.length === 1 ? "Dar baixa em 1 título" : `Dar baixa em ${itens.length} títulos`}
        </DialogTitle>
        <DialogDescription>
          {noCartao
            ? "Uma data, um cartão e uma fatura para todos; cada título vira um item da fatura, pelo valor em aberto."
            : "Uma data e uma conta para todos; cada título vira uma baixa própria, pelo valor em aberto."}
        </DialogDescription>
      </DialogHeader>

      {erroDasRetencoes && erro !== erroDasRetencoes && (
        <div className="flex items-start gap-2 rounded-lg border border-california-red/40 bg-california-red/5 p-3 text-sm text-california-red">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{erroDasRetencoes}</span>
        </div>
      )}

      {erro && (
        <div className="flex items-start gap-2 rounded-lg border border-california-red/40 bg-california-red/5 p-3 text-sm text-california-red">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      {fechadoAte && <AvisoDoPeriodoFechado ate={fechadoAte} contaNome={contaEscolhida?.nome ?? null} />}
      {antesDoInicio && inicio && <AvisoAntesDoInicio inicio={inicio} />}

      <div className="space-y-4">
        <div className={cn("grid gap-3", pagar.length ? "grid-cols-3" : "grid-cols-2")}>
          <div className="space-y-1">
            <label className="text-xs font-semibold">
              Data do{" "}
              {pagar.length + impostos.length
                ? receber.length
                  ? "movimento"
                  : "pagamento"
                : "recebimento"}{" "}
              <span className="text-california-red">*</span>
            </label>
            <DatePicker
              name="lote_data"
              defaultValue={data}
              onDateChange={(d) => {
                setData(d ? format(d, "yyyy-MM-dd") : "");
                setErro(null);
              }}
            />
          </div>
          {!noCartao && (
          <div className="space-y-1">
            <label className="text-xs font-semibold">
              Conta bancária <span className="text-california-red">*</span>
            </label>
            <Select
              value={conta || undefined}
              onValueChange={(v) => {
                setConta(v);
                setErro(null);
              }}
            >
              <SelectTrigger
                className={cn(faltando.has("conta") && !contaEscolhida && "border-california-red")}
              >
                <SelectValue placeholder="Selecione a conta..." />
              </SelectTrigger>
              <SelectContent>
                {contasAtivas.length === 0 ? (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                    Nenhuma conta bancária ativa. Cadastre em
                    /financeiro/cadastros/contas-bancarias.
                  </div>
                ) : (
                  contasAtivas.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome} · {c.banco}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          )}
          {naCarteira && (
            <div className="space-y-1">
              <label className="text-xs font-semibold">
                Carga do Flash <span className="text-california-red">*</span>
              </label>
              <Select value={carga?.id} onValueChange={(v) => { setCargaId(v); setErro(null); }} disabled={!cargas || cargas.length === 0}>
                <SelectTrigger className={cn(carga && totalDoLote > carga.sobra && "border-california-red")}>
                  <SelectValue placeholder={cargas === null ? "Lendo as cargas…" : "Nenhuma carga com sobra"} />
                </SelectTrigger>
                <SelectContent>
                  {(cargas ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.codigo} · {br(c.data)} · sobra {moeda(c.sobra)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {carga && (
                <p className={cn("text-[11.5px]", totalDoLote > carga.sobra ? "text-red-700" : "text-muted-foreground")}>
                  {totalDoLote > carga.sobra
                    ? `Faltam ${moeda(r2(totalDoLote - carga.sobra))}: carregue mais no Flash.`
                    : `Fica ${moeda(r2(carga.sobra - totalDoLote))} na carga. Não entra na conciliação do banco.`}
                </p>
              )}
              {erroCargas && <p className="text-[11.5px] text-red-700">{erroCargas}</p>}
            </div>
          )}
          {pagar.length > 0 && (
            <div className="space-y-1">
              <label className="text-xs font-semibold">
                Forma de pagamento <span className="text-california-red">*</span>
              </label>
              <Select
                value={!podeCartao && forma === "cartao_credito" ? "pix" : forma}
                disabled={!!motivoSoCartao && podeCartao}
                onValueChange={(v) => {
                  setForma(v as FormaDoLote);
                  setErro(null);
                  if (v === "cartao_credito" && !cartaoId && cartoes.length === 1) setCartaoId(cartoes[0].id);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(podeCartao ? [...FORMAS, FORMA_CARTAO] : FORMAS).map(([v, r]) => (
                    <SelectItem key={v} value={v}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {motivoSoCartao && podeCartao ? (
                <p className="text-[11px] text-muted-foreground">{motivoSoCartao}</p>
              ) : (
                motivoSemCartao && itens.length > 1 && (
                  <p className="text-[11px] text-muted-foreground">{motivoSemCartao}</p>
                )
              )}
            </div>
          )}
          {noCartao && (
            <div className="space-y-1">
              <label className="text-xs font-semibold">
                Cartão <span className="text-california-red">*</span>
              </label>
              <Select
                value={cartaoId ?? undefined}
                onValueChange={(id) => {
                  setCartaoId(id);
                  setCompetenciaEscolhida(null);
                  setErro(null);
                }}
              >
                <SelectTrigger className={cn(faltando.has("cartao") && !cartaoEscolhido && "border-california-red")}>
                  <SelectValue placeholder="Selecione o cartão" />
                </SelectTrigger>
                <SelectContent>
                  {cartoes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome} · ••••{c.ultimos_4_digitos}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {noCartao && opcoesFatura.length > 0 && (
          <div className="space-y-1">
            <label className="text-xs font-semibold">
              Fatura <span className="text-california-red">*</span>
            </label>
            <Select
              value={faturaAlvo?.competencia}
              onValueChange={(c) => {
                setCompetenciaEscolhida(c);
                setErro(null);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Selecione a fatura" />
              </SelectTrigger>
              <SelectContent>
                {opcoesFatura.map((o) => (
                  <SelectItem key={o.competencia} value={o.competencia}>
                    {o.existente ? o.existente.codigo : "Nova fatura"} · {rotuloDaCompetencia(o.competencia)} · fecha {br(o.fecha)} ·
                    vence {br(o.vence)}
                    {o.padrao ? " · pela data do pagamento" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              Vem pela data do pagamento. Troque se o banco lançou as compras em outra fatura. Fatura fechada não
              recebe item: reabra-a na aba Cartão.
            </p>
          </div>
        )}
        {noCartao && faturaAlvo && (
          <div className="flex items-start gap-2 rounded-lg border border-violet-200 bg-violet-50 p-3 text-xs text-violet-900">
            <CreditCard className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Entram na fatura {faturaAlvo.existente?.codigo ?? "nova"} de{" "}
              <strong className="font-semibold">{rotuloDaCompetencia(faturaAlvo.competencia)}</strong> — fecha{" "}
              {br(faturaAlvo.fecha)}, vence {br(faturaAlvo.vence)}. Nada sai da conta bancária agora: o dinheiro sai na
              baixa da fatura.
            </span>
          </div>
        )}

        <div className="overflow-hidden rounded-xl border border-border">
          <div className="max-h-[300px] overflow-y-auto">
            <table className="w-full table-fixed text-[12.5px]">
              <thead className="sticky top-0 z-[1] bg-muted text-[10.5px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  {misto && <th className="w-[84px] px-3 py-2 text-left font-semibold">Tipo</th>}
                  <th className="px-3 py-2 text-left font-semibold">Título</th>
                  <th className="w-[92px] px-2 py-2 text-center font-semibold">Vencimento</th>
                  <th className="w-[112px] px-3 py-2 text-right font-semibold">Em aberto</th>
                  <th className="w-[150px] px-3 py-2 text-right font-semibold">Ajuste</th>
                  <th className="w-[132px] px-3 py-2 text-right font-semibold">{noCartao ? "Na fatura" : "Na conta"}</th>
                  {impostos.length > 0 && (
                    <th className="w-[170px] px-3 py-2 text-left font-semibold">Comprovante</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {itens.map((t) => {
                  const naConta = naContaDe(t);
                  const pjDaConta = contaEscolhida?.empresa_contabil_id ?? null;
                  const outraPJ =
                    t.tipo === "imposto" && pjDaConta && pjDaConta !== t.imposto.empresaContabilId;
                  return (
                  <tr key={t.chave} className="border-t border-border/70 align-top">
                    {misto && (
                      <td className="px-3 py-2">
                        <ChipTipo tipo={t.tipo} />
                      </td>
                    )}
                    <td className="px-3 py-2">
                      <span className="block truncate font-semibold" title={t.titulo}>
                        {t.titulo}
                      </span>
                      <span
                        className="block truncate text-[11px] text-muted-foreground"
                        title={`${t.referencia} · ${t.contraparte}`}
                      >
                        {t.referencia} · {t.contraparte}
                      </span>
                      {outraPJ && t.tipo === "imposto" && (
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-amber-700">
                          <AlertTriangle className="h-3 w-3 flex-none" />
                          Guia da {t.imposto.pj}, conta da {nomesDasPJs[pjDaConta ?? ""] ?? "outra empresa"}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-center">
                      <span
                        className={cn(
                          "font-mono text-[11.5px]",
                          vencido(t) && "font-semibold text-california-red",
                        )}
                      >
                        {br(t.vencimento)}
                      </span>
                      {vencido(t) && (
                        <span className="block text-[10.5px] text-california-red">vencido</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {moeda(t.aberto)}
                    </td>
                    {/* A retenção na fonte da aprovação da PP. Nos outros
                        títulos o lote não tem ajuste. */}
                    <td className="px-3 py-2 text-right">
                      {t.tipo === "imposto" ? (
                        <div className="ml-auto w-[128px]">
                          <MoneyInput
                            value={multa[t.chave] ?? 0}
                            onValueChange={(v) => setMulta((m) => ({ ...m, [t.chave]: v }))}
                            className="h-8 text-right text-[12px]"
                            aria-label="Multa e juros"
                          />
                          <span className="block text-[10.5px] text-muted-foreground">multa e juros</span>
                        </div>
                      ) : naConta === null ? (
                        <span className="text-[11px] text-muted-foreground">
                          {buscandoRetencoes ? "buscando…" : "—"}
                        </span>
                      ) : naConta.retido > 0 ? (
                        <span
                          className="font-mono text-[11.5px] text-california-red"
                          title="Retenções informadas na aprovação da PP"
                        >
                          − {moeda(naConta.retido)}
                          <span className="block font-sans text-[10.5px] text-muted-foreground">
                            retido na fonte
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td
                      className={cn(
                        "whitespace-nowrap px-3 py-2 text-right font-mono font-semibold tabular-nums",
                        t.tipo === "receber" ? "text-emerald-700" : "text-foreground",
                      )}
                    >
                      {naConta === null ? (
                        <span className="font-sans text-[11px] font-normal text-muted-foreground">…</span>
                      ) : (
                        <>
                          {t.tipo === "receber" ? "+ " : "− "}
                          {moeda(naConta.liquido)}
                        </>
                      )}
                    </td>
                    {impostos.length > 0 && (
                      <td className="px-3 py-2">
                        {t.tipo === "imposto" ? (
                          <div className="space-y-1">
                            <AnexoCompacto
                              rotulo="Anexar comprovante"
                              path={comprovante[t.chave] ?? null}
                              onChange={(novo, agora) =>
                                trocarAnexo(setComprovante, comprovante, t.chave, novo, agora)
                              }
                              tenantId={tenantId ?? ""}
                              pasta="comprovantes"
                              destacar={faltando.has(`comprovante|${t.chave}`) && !comprovante[t.chave]}
                            />
                            {t.imposto.guiaPath ? (
                              <span
                                className="block truncate text-[10.5px] text-muted-foreground"
                                title={nomeDoAnexo(t.imposto.guiaPath)}
                              >
                                guia: {nomeDoAnexo(t.imposto.guiaPath)}
                              </span>
                            ) : (
                              <AnexoCompacto
                                rotulo="Anexar guia"
                                path={guia[t.chave] ?? null}
                                onChange={(novo, agora) => trocarAnexo(setGuia, guia, t.chave, novo, agora)}
                                tenantId={tenantId ?? ""}
                                pasta="guias"
                                destacar={faltando.has(`guia|${t.chave}`) && !guia[t.chave]}
                              />
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 border-t border-border bg-muted/30 px-3 py-2 text-[12.5px]">
            {pagar.length + impostos.length > 0 && (saidas === null || saidas > 0) && (
              <span className="text-muted-foreground">
                {noCartao ? "Entram na fatura" : "Saem da conta"}{" "}
                <strong className="font-mono font-semibold text-foreground">
                  {saidas === null ? "…" : moeda(saidas)}
                </strong>
              </span>
            )}
            {entradas > 0 && (
              <span className="text-muted-foreground">
                Entram na conta{" "}
                <strong className="font-mono font-semibold text-emerald-700">
                  {moeda(entradas)}
                </strong>
              </span>
            )}
          </div>
        </div>

        {(pagar.length > 0 || receber.length > 0) && (
          <div
            className={cn(
              "grid gap-3",
              pagar.length && receber.length ? "grid-cols-2" : "grid-cols-1",
            )}
          >
            {pagar.length > 0 &&
              (pagarSemCentro.length > 0 ? (
                <div className="space-y-1">
                  <label className="text-xs font-semibold">
                    Centro de custo dos pagamentos <span className="text-california-red">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex h-9 items-center rounded-lg border border-border bg-muted/40 px-3 text-sm text-muted-foreground">
                      {tipoPagar ? `${tipoPagar.codigo} · ${tipoPagar.nome}` : "—"}
                    </div>
                    <Combobox
                      items={subtiposPagar.map((s) => ({ value: s.id, label: s.nome }))}
                      value={subtipoSaida || null}
                      onChange={(v) => {
                        setSubtipoSaida(v ?? "");
                        setErro(null);
                      }}
                      placeholder="Subtipo..."
                      buscaPlaceholder="Escreva o nome do subtipo"
                      disabled={subtiposPagar.length === 0}
                      className={cn(
                        COMBO,
                        faltando.has("subtipo-saida") && !subtipoSaida && "border-california-red",
                      )}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {pagarSemCentro.length === pagar.length
                      ? `O mesmo subtipo para ${pagar.length === 1 ? "o pagamento" : `os ${pagar.length} pagamentos`}.`
                      : `O mesmo subtipo para ${pagarSemCentro.length === 1 ? "o pagamento" : `os ${pagarSemCentro.length} pagamentos`} sem centro de custo; ${pagar.length - pagarSemCentro.length === 1 ? "o outro usa o que já tem" : `os outros ${pagar.length - pagarSemCentro.length} usam o que já têm`}.`}{" "}
                    Subtipos diferentes: um lote para cada.
                  </p>
                </div>
              ) : (
                <p className="self-end text-[11px] text-muted-foreground">
                  {pagar.length === 1
                    ? "O pagamento usa o centro de custo que já tem."
                    : `Os ${pagar.length} pagamentos usam o centro de custo que já têm.`}
                </p>
              ))}
            {receber.length > 0 &&
              (receberSemCentro.length > 0 ? (
                <div className="space-y-1">
                  <label className="text-xs font-semibold">
                    Centro de custo dos recebimentos <span className="text-california-red">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex h-9 items-center rounded-lg border border-border bg-muted/40 px-3 text-sm text-muted-foreground">
                      {tipoReceber ? `${tipoReceber.codigo} · ${tipoReceber.nome}` : "—"}
                    </div>
                    <Combobox
                      items={subtiposReceber.map((s) => ({ value: s.id, label: s.nome }))}
                      value={subtipoEntrada || null}
                      onChange={(v) => {
                        setSubtipoEntrada(v ?? "");
                        setErro(null);
                      }}
                      placeholder="Subtipo..."
                      buscaPlaceholder="Escreva o nome do subtipo"
                      disabled={subtiposReceber.length === 0}
                      className={cn(
                        COMBO,
                        faltando.has("subtipo-entrada") && !subtipoEntrada && "border-california-red",
                      )}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Define onde a receita entra no DRE.
                    {receberSemCentro.length < receber.length &&
                      ` Vale para ${receberSemCentro.length === 1 ? "o recebimento" : `os ${receberSemCentro.length} recebimentos`} sem centro de custo; ${receber.length - receberSemCentro.length === 1 ? "o outro usa o que já tem" : `os outros ${receber.length - receberSemCentro.length} usam o que já têm`}.`}
                  </p>
                </div>
              ) : (
                <p className="self-end text-[11px] text-muted-foreground">
                  {receber.length === 1
                    ? "O recebimento usa o centro de custo que já tem."
                    : `Os ${receber.length} recebimentos usam o centro de custo que já têm.`}
                </p>
              ))}
          </div>
        )}

        {impostos.length > 0 && (
          <p className="flex items-start gap-2 text-[11.5px] text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 flex-none" />
            <span>
              Os impostos entram no centro de custo do próprio imposto (03 · Custo Tributário, ou o repasse da
              retenção em Custo Operacional), rateados entre as empresas e regionais como na baixa de um por um.
            </span>
          </p>
        )}

        {receber.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
            <span>
              Recebimento com imposto retido pelo cliente não entra no lote: dê baixa nele sozinho,
              para informar a retenção imposto a imposto. Baixa parcial também é só uma por vez.
            </span>
          </div>
        )}

        {/* Módulo fiscal (entrega 2): o efeito do lote na apuração — as
            guias de retenção das PPs e o que os recebimentos mudam. Busca
            os dados sozinho, depois da leitura das retenções. */}
        <NoFiscalDoLote
          data={data}
          pagamentos={(noCartao ? [] : pagar.filter(ehParcelaDePP)).map((t) => ({
            parcelaId: t.alvo.id,
            retencoes:
              aprovacao.estado === "pronto"
                ? retencoesPelaAprovacao(r2(t.aberto), aprovacao.aliquotas[t.alvo.id] ?? null).retencoes.flatMap((r) =>
                    // O ajuste sem NF não vai ao fiscal (decisão 286).
                    r.imposto === "NAO_DESTRINCHADO" ? [] : [{ imposto: r.imposto, valor: r.valor }],
                  )
                : [],
          }))}
          titulosDeNota={receber.flatMap((t) => (t.alvo.modulo === "receber" && t.alvo.origem === "nf" ? [t.alvo.id] : []))}
        />

        <div className="flex items-start gap-2 rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
          <ArrowRightLeft className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
          {noCartao ? (
            <span>
              Ao confirmar, cada título vira um item da fatura do cartão e aparece no extrato dele, na aba{" "}
              <strong className="font-semibold text-foreground">Cartão</strong>.
            </span>
          ) : naCarteira ? (
            <span>
              Ao confirmar, cada baixa fica na conta {contaEscolhida?.nome ?? "do Flash"}{carga ? `, saindo da ${carga.codigo}` : ""}.{" "}
              <strong className="font-semibold text-foreground">Não entra na conciliação do banco</strong>: lá, só a transferência para o Flash é conciliada.
            </span>
          ) : antesDoInicio ? (
            <span>
              Ao confirmar, cada baixa é registrada e fica a conciliar com o{" "}
              <strong className="font-semibold text-foreground">histórico da planilha</strong>.
            </span>
          ) : (
            <span>
              Ao confirmar, cada baixa é registrada e enviada para a{" "}
              <strong className="font-semibold text-foreground">Conciliação</strong>
              {contaEscolhida ? ` da conta ${contaEscolhida.nome}` : ""}, em linhas separadas, como se
              tivessem sido feitas uma a uma.
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
        <button
          type="button"
          onClick={onCancelar}
          disabled={pending}
          className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={confirmar}
          disabled={pending || itens.length === 0 || buscandoRetencoes || erroDasRetencoes !== null}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <CreditCard className="h-4 w-4" />
          {pending
            ? "Confirmando..."
            : buscandoRetencoes
              ? "Buscando as retenções…"
              : itens.length === 1
              ? "Confirmar baixa"
              : `Confirmar ${itens.length} baixas`}
        </button>
      </div>
    </>
  );
}
