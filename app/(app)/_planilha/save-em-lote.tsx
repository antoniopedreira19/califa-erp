"use client";

/** SAVE EM LOTE (decisão 325) — a seleção de linhas na coluna Save, igual
 *  na planilha do orçamento e na Planilha Interna do job.
 *
 *  Desenho aprovado no protótipo "Save em lote" (v8, 17/12/2026):
 *
 *   - O botão "Save" da barra da planilha (no orçamento já existia, com o
 *     orçamento inteiro da decisão 154; no job é novo) abre a seleção:
 *     "Selecionar linhas" ou "Selecionar todas as linhas".
 *   - Primeiro se marcam as linhas, depois se escolhe a ação (o Tiago
 *     preferiu marcar antes). As caixas entram na coluna Save, na linha de
 *     cada agrupamento (o grupo inteiro) e no cabeçalho (todas). Shift +
 *     clique marca um intervalo. Esc cancela.
 *   - A barra da seleção vai para o RODAPÉ, do mesmo tipo da barra da
 *     errata, e toma o lugar do rodapé da página enquanto a seleção está
 *     ligada (o rodapé do job e o do orçamento leem `useSaveEmLoteAtivo`).
 *   - "Definir save de N linhas" abre o pop-up no molde do pop-up de uma
 *     linha: abas Gerar / Consumir / Retirar; no consumo, os saldos entram
 *     um por vez ("Selecionar saldo", com busca), cada um com o valor a
 *     usar; as linhas são pagas na ordem da planilha. Faltou ou sobrou
 *     valor, bloqueia.
 *   - No job aberto o lote vai ao financeiro num envio só, como a errata,
 *     e é aprovado ou recusado inteiro. No orçamento não há envio: grava na
 *     planilha, e o save vai com o job no "Enviar para abertura".
 *
 *  O estado da seleção é um store de módulo, como o `modo-errata.tsx` — e
 *  pela mesma razão: quem precisa saber dele (o rodapé da página) mora fora
 *  da árvore da planilha. Só existe uma tela por vez; o `escopo` separa as
 *  planilhas da mesma tela (os meses empilhados do mensal).
 */

import * as React from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  Info,
  ListChecks,
  Lock,
  PiggyBank,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, formatCurrency } from "@/lib/utils";
import type { SaldoDeSave } from "@/lib/data/saves";
import {
  distribuirConsumo,
  faixaDaSelecao,
  lerValorEmReais,
  separarDoLote,
  sugestaoParaOSaldo,
  type AcaoDoLote,
  type LinhaDoLote,
  type MudancaDoLote,
  type PedidoDoLote,
  type ResultadoDoLote,
} from "@/lib/calculos/save-em-lote";

// ---------------------------------------------------------------------------
// O estado da seleção
// ---------------------------------------------------------------------------

interface EstadoDaSelecao {
  /** Qual planilha está selecionando. `null` = seleção desligada. */
  escopo: string | null;
  /** As linhas da planilha, na ordem da tela, e o grupo de cada uma. */
  ordem: string[];
  grupoDe: Record<string, string>;
  ids: string[];
  ancora: string | null;
}

const DESLIGADA: EstadoDaSelecao = { escopo: null, ordem: [], grupoDe: {}, ids: [], ancora: null };

let estado: EstadoDaSelecao = DESLIGADA;
const inscritos = new Set<() => void>();

function mudar(novo: EstadoDaSelecao) {
  estado = novo;
  for (const f of inscritos) f();
}
function inscrever(f: () => void) {
  inscritos.add(f);
  return () => {
    inscritos.delete(f);
  };
}

export function ligarSaveEmLote(
  escopo: string,
  linhas: Array<{ id: string; grupoId: string }>,
  todas: boolean,
): void {
  mudar({
    escopo,
    ordem: linhas.map((l) => l.id),
    grupoDe: Object.fromEntries(linhas.map((l) => [l.id, l.grupoId])),
    ids: todas ? linhas.map((l) => l.id) : [],
    ancora: null,
  });
}

export function desligarSaveEmLote(): void {
  if (estado.escopo !== null) mudar(DESLIGADA);
}

/** A planilha mudou durante a seleção (uma linha nova, um refresh): segue
 *  a ordem nova e esquece o que sumiu. */
function acompanharLinhas(escopo: string, linhas: Array<{ id: string; grupoId: string }>) {
  if (estado.escopo !== escopo) return;
  const ordem = linhas.map((l) => l.id);
  if (ordem.length === estado.ordem.length && ordem.every((id, i) => id === estado.ordem[i])) return;
  const existe = new Set(ordem);
  mudar({
    ...estado,
    ordem,
    grupoDe: Object.fromEntries(linhas.map((l) => [l.id, l.grupoId])),
    ids: estado.ids.filter((id) => existe.has(id)),
    ancora: estado.ancora && existe.has(estado.ancora) ? estado.ancora : null,
  });
}

function alternarLinha(id: string, faixa: boolean) {
  const ids = new Set(estado.ids);
  if (faixa && estado.ancora) {
    const trecho = faixaDaSelecao(estado.ordem, estado.ancora, id);
    const marcar = !ids.has(id);
    for (const x of trecho) {
      if (marcar) ids.add(x);
      else ids.delete(x);
    }
  } else if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  mudar({ ...estado, ids: estado.ordem.filter((x) => ids.has(x)), ancora: id });
}

function alternarGrupo(grupoId: string) {
  const doGrupo = estado.ordem.filter((id) => estado.grupoDe[id] === grupoId);
  const todas = doGrupo.length > 0 && doGrupo.every((id) => estado.ids.includes(id));
  const ids = new Set(estado.ids);
  for (const id of doGrupo) {
    if (todas) ids.delete(id);
    else ids.add(id);
  }
  mudar({ ...estado, ids: estado.ordem.filter((x) => ids.has(x)) });
}

function alternarTodas() {
  const todas = estado.ordem.length > 0 && estado.ids.length === estado.ordem.length;
  mudar({ ...estado, ids: todas ? [] : [...estado.ordem] });
}

const lerNoServidor = () => DESLIGADA;

function useEstado(): EstadoDaSelecao {
  return React.useSyncExternalStore(inscrever, () => estado, lerNoServidor);
}

/** A seleção desta planilha (nula quando é de outra, ou está desligada). */
export function useSaveEmLote(escopo: string | undefined): EstadoDaSelecao | null {
  const e = useEstado();
  return escopo && e.escopo === escopo ? e : null;
}

/** Há uma seleção de save ligada na tela — o rodapé da página dá lugar à
 *  barra do lote, como dá à barra da errata. */
export function useSaveEmLoteAtivo(): boolean {
  return useEstado().escopo !== null;
}

// ---------------------------------------------------------------------------
// As caixas da coluna Save
// ---------------------------------------------------------------------------

/** A caixa do sistema (`Checkbox`) com o vermelho da marca e o traço do
 *  "parte marcada" — o Radix desenha o mesmo ✓ nos dois estados. */
const CAIXA =
  "h-[15px] w-[15px] rounded-[4px] border-[#8a8880] bg-white inline-flex items-center justify-center " +
  "data-[state=checked]:border-california-red data-[state=checked]:bg-california-red " +
  "data-[state=indeterminate]:border-california-red data-[state=indeterminate]:bg-california-red " +
  "[&_svg]:h-3 [&_svg]:w-3 [&[data-state=indeterminate]_svg]:hidden " +
  "data-[state=indeterminate]:after:block data-[state=indeterminate]:after:h-[2px] data-[state=indeterminate]:after:w-[7px] " +
  "data-[state=indeterminate]:after:rounded data-[state=indeterminate]:after:bg-white data-[state=indeterminate]:after:content-['']";

function estadoDaCaixa(ids: string[], marcadas: string[]): boolean | "indeterminate" {
  const n = ids.filter((id) => marcadas.includes(id)).length;
  return n === 0 ? false : n === ids.length ? true : "indeterminate";
}

/** A célula da coluna Save com a seleção ligada: a caixa no lugar do botão.
 *  A textura da linha (gera, consome) continua — quem chama passa as
 *  classes da célula. */
export function CelulaDaSelecaoDoSave({
  linhaId,
  className,
}: {
  linhaId: string;
  className: string;
}) {
  const e = useEstado();
  return (
    <td className={className}>
      <span className="inline-flex items-center justify-center">
        <Checkbox
          checked={e.ids.includes(linhaId)}
          aria-label="Selecionar a linha"
          className={CAIXA}
          onClick={(ev) => {
            ev.preventDefault();
            alternarLinha(linhaId, ev.shiftKey);
          }}
        />
      </span>
    </td>
  );
}

/** A caixa do agrupamento — marca e desmarca o grupo inteiro. Some fora da
 *  seleção. */
export function CaixaDoGrupoDoSave({
  escopo,
  grupoId,
}: {
  escopo: string | undefined;
  grupoId: string;
}) {
  const e = useSaveEmLote(escopo);
  if (!e) return null;
  const doGrupo = e.ordem.filter((id) => e.grupoDe[id] === grupoId);
  if (doGrupo.length === 0) return null;
  return (
    <span className="inline-flex" onClick={(ev) => ev.stopPropagation()}>
      <Checkbox
        checked={estadoDaCaixa(doGrupo, e.ids)}
        aria-label="Selecionar o agrupamento inteiro"
        title="Selecionar o agrupamento inteiro"
        className={CAIXA}
        onClick={(ev) => {
          ev.preventDefault();
          alternarGrupo(grupoId);
        }}
      />
    </span>
  );
}

/** O sub-cabeçalho da coluna Save com a seleção ligada: a caixa de todas. */
export function CabecalhoDaSelecaoDoSave({ className }: { className: string }) {
  const e = useEstado();
  return (
    <th className={className}>
      <span className="inline-flex items-center justify-center">
        <Checkbox
          checked={estadoDaCaixa(e.ordem, e.ids)}
          aria-label="Selecionar todas as linhas"
          title="Selecionar todas as linhas"
          className={CAIXA}
          onClick={(ev) => {
            ev.preventDefault();
            alternarTodas();
          }}
        />
      </span>
    </th>
  );
}

/** O "+" de uma linha em que o save não abre agora: cinza, com cadeado e o
 *  motivo no tooltip. Antes ele ficava vermelho e o clique não fazia nada
 *  (o caso que o Tiago achou em 17/12/2026: o "Editar planilha" aberto). */
export function CelulaSaveTravada({ className, motivo }: { className: string; motivo: string }) {
  return (
    <td className={className}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            aria-label={motivo}
            className="inline-flex h-[18px] w-[18px] cursor-not-allowed items-center justify-center rounded-[5px] border border-dashed border-[#c9c6bf] bg-[#f3f2ee] text-[#a8a59e]"
          >
            <Lock className="h-[10px] w-[10px]" />
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-[320px]">{motivo}</TooltipContent>
      </Tooltip>
    </td>
  );
}

// ---------------------------------------------------------------------------
// O botão "Save" da barra da planilha do job
// ---------------------------------------------------------------------------

/** O item de menu, no desenho do menu "Save" do orçamento. */
export function ItemDoMenuDoSave({
  icone,
  titulo,
  sub,
  onClick,
  perigo = false,
  desligadoPor,
}: {
  icone: React.ReactNode;
  titulo: string;
  sub: string;
  onClick: () => void;
  perigo?: boolean;
  desligadoPor?: string | null;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!!desligadoPor}
      title={desligadoPor ?? undefined}
      className="flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
    >
      <span
        className={cn(
          "mt-px flex h-[18px] w-[18px] flex-none items-center justify-center rounded-[5px] [&_svg]:h-3 [&_svg]:w-3",
          perigo ? "text-california-red [&_svg]:h-3.5 [&_svg]:w-3.5" : "border border-[#d7d5cf] bg-card text-[#5f5d57]",
        )}
      >
        {icone}
      </span>
      <span className="min-w-0">
        <span
          className={cn(
            "flex items-center gap-1.5 text-[12.5px] font-semibold",
            perigo ? "text-california-red" : "text-foreground",
          )}
        >
          {titulo}
        </span>
        <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
          {desligadoPor ?? sub}
        </span>
      </span>
    </button>
  );
}

/** Os dois itens que abrem a seleção — iguais no orçamento e no job. */
export function ItensDaSelecaoNoMenu({
  qtdLinhas,
  textoDeTodas,
  onSelecionar,
  desligadoPor,
}: {
  qtdLinhas: number;
  textoDeTodas: string;
  onSelecionar: (todas: boolean) => void;
  desligadoPor?: string | null;
}) {
  return (
    <>
      <ItemDoMenuDoSave
        icone={<ListChecks />}
        titulo="Selecionar linhas"
        sub="Marque as linhas na coluna Save e defina o save de todas de uma vez, pelo rodapé."
        onClick={() => onSelecionar(false)}
        desligadoPor={desligadoPor}
      />
      <ItemDoMenuDoSave
        icone={<ListChecks />}
        titulo={qtdLinhas === 1 ? "Selecionar a linha" : `Selecionar todas as ${qtdLinhas} linhas`}
        sub={textoDeTodas}
        onClick={() => onSelecionar(true)}
        desligadoPor={desligadoPor}
      />
    </>
  );
}

/** O botão "Save" do JOB, ao lado de "Colunas". Só abre a seleção — o job
 *  não tem o "orçamento inteiro" da decisão 154. */
export function MenuSaveDoJob({
  escopo,
  linhas,
  travadoPor,
  onSelecionar,
}: {
  escopo: string;
  linhas: Array<{ id: string; grupoId: string }>;
  /** Por que o save não se mexe agora (o "Editar planilha" aberto). */
  travadoPor: string | null;
  /** Antes de ligar: a coluna Save precisa estar à vista. */
  onSelecionar: () => void;
}) {
  const [aberto, setAberto] = React.useState(false);
  const caixa = React.useRef<HTMLDivElement>(null);
  const selecionando = useSaveEmLote(escopo) !== null;

  React.useEffect(() => {
    if (!aberto) return;
    const fora = (ev: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(ev.target as Node)) setAberto(false);
    };
    const esc = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setAberto(false);
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  const botao = (
    <button
      type="button"
      aria-disabled={travadoPor ? true : undefined}
      onClick={() => {
        if (travadoPor) return;
        if (selecionando) {
          desligarSaveEmLote();
          return;
        }
        setAberto((v) => !v);
      }}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
        travadoPor
          ? "cursor-not-allowed border-border bg-card text-muted-foreground/60"
          : selecionando
            ? "border-[#3f3d39] bg-[#3f3d39] text-white"
            : "border-border bg-card text-foreground hover:bg-muted",
      )}
    >
      {selecionando ? (
        <ListChecks className="h-3.5 w-3.5" />
      ) : travadoPor ? (
        <Lock className="h-3.5 w-3.5" />
      ) : (
        <PiggyBank className="h-3.5 w-3.5 text-muted-foreground" />
      )}
      {selecionando ? "Save · marcando linhas" : "Save"}
      {selecionando ? (
        <X className="h-3.5 w-3.5" />
      ) : (
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      )}
    </button>
  );

  return (
    <div className="relative" ref={caixa}>
      {travadoPor ? (
        <Tooltip>
          <TooltipTrigger asChild>{botao}</TooltipTrigger>
          <TooltipContent className="max-w-[320px]">{travadoPor}</TooltipContent>
        </Tooltip>
      ) : (
        botao
      )}
      {aberto && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[330px] overflow-hidden rounded-xl border border-[#d7d5cf] bg-card text-left shadow-[0_14px_30px_-12px_rgba(0,0,0,.28)]">
          <p className="border-b border-border px-3 pb-1.5 pt-2.5 text-[9.5px] font-bold uppercase tracking-[0.07em] text-muted-foreground">
            Save em várias linhas
          </p>
          <div className="p-1.5">
            <ItensDaSelecaoNoMenu
              qtdLinhas={linhas.length}
              textoDeTodas="O job inteiro: vai ao financeiro num envio só, como a errata."
              onSelecionar={(todas) => {
                setAberto(false);
                onSelecionar();
                ligarSaveEmLote(escopo, linhas, todas);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// O rodapé do lote e o pop-up
// ---------------------------------------------------------------------------

export interface NumerosDoLote {
  valorJob: number;
  faturamentoPrevisto: number;
}

export interface PropsDoLote {
  escopo: string;
  contexto: "orcamento" | "job";
  /** Job aberto: o lote vai ao financeiro ("pedido"). Job devolvido: grava
   *  direto na cópia, como o pop-up da linha ("direto"). */
  modoNoJob?: "pedido" | "direto" | "edicao";
  /** Todas as linhas da planilha, na ordem da tela. */
  linhas: LinhaDoLote[];
  saldos: SaldoDeSave[];
  moeda: string;
  /** Os números do job antes e depois das mudanças, pela conta da tela. */
  simular: (mudancas: Record<string, MudancaDoLote>) => {
    antes: NumerosDoLote;
    depois: NumerosDoLote;
  };
  aplicar: (pedido: PedidoDoLote) => Promise<ResultadoDoLote>;
  /** Orçamento: quantas linhas a VERSÃO tem (no mensal, todos os meses). Só
   *  com todas elas marcadas o lote pode ligar o "orçamento inteiro" (154). */
  linhasDaVersao?: number;
}

function Bloco({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{rotulo}</span>
      <span className="font-mono text-[13px] font-bold text-foreground">{valor}</span>
    </div>
  );
}

/** O rodapé da seleção: o mesmo tipo de barra da errata (cartão branco,
 *  borda vermelha, botão vermelho), preso ao pé da janela. A página tira o
 *  próprio rodapé enquanto ele aparece (`useSaveEmLoteAtivo`). */
export function RodapeDoSaveEmLote(props: PropsDoLote) {
  const { escopo, contexto, linhas, moeda } = props;
  const sel = useSaveEmLote(escopo);
  const [aberto, setAberto] = React.useState(false);

  // As linhas mudam (refresh depois de gravar): a seleção acompanha.
  React.useEffect(() => {
    acompanharLinhas(
      escopo,
      linhas.map((l) => ({ id: l.id, grupoId: l.grupoId })),
    );
  }, [escopo, linhas]);

  // Esc cancela (fora do pop-up, que tem o Esc dele).
  React.useEffect(() => {
    if (!sel) return;
    const esc = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !aberto) desligarSaveEmLote();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [sel, aberto]);

  // A seleção desligou com o pop-up aberto (o Esc, outra tela): ele fecha
  // junto, para não reabrir sozinho na próxima seleção.
  const ligada = sel !== null;
  React.useEffect(() => {
    if (!ligada) setAberto(false);
  }, [ligada]);

  // Saiu da tela com a seleção ligada: desliga, para o rodapé da página
  // voltar.
  React.useEffect(
    () => () => {
      if (estado.escopo === escopo) desligarSaveEmLote();
    },
    [escopo],
  );

  if (!sel) return null;
  const marcadas = linhas.filter((l) => sel.ids.includes(l.id));
  const n = marcadas.length;
  const total = marcadas.reduce((t, l) => t + l.orcado, 0);
  const comSave = marcadas.filter(
    (l) => l.emSave || l.origens.length > 0 || l.situacaoGera !== "sem_save" || l.situacaoConsumo !== "sem_save",
  ).length;
  const todasMarcadas = n > 0 && n === sel.ordem.length;

  return (
    <>
      <div className="sticky bottom-0 z-30 -mx-1 mt-2 rounded-2xl border border-california-red/30 bg-card px-4 py-3 shadow-elevated">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 basis-[440px] items-start gap-2.5">
            <div className="mt-0.5 rounded-lg bg-california-red/10 p-1.5">
              <PiggyBank className="h-4 w-4 text-california-red" />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-foreground">
                Save em várias linhas ·{" "}
                {n === 0 ? "nenhuma linha marcada" : `${n} ${n === 1 ? "linha marcada" : "linhas marcadas"}`}
              </p>
              <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                Marque na coluna Save (Shift + clique marca um intervalo; a caixa do agrupamento, o grupo inteiro) e
                defina o save de todas de uma vez: gerar, consumir saldo ou retirar.
                {contexto === "orcamento"
                  ? " O save fica na planilha do orçamento e vai ao financeiro só com o envio do job para abertura."
                  : props.modoNoJob === "direto"
                    ? " O job foi devolvido: grava direto na planilha do job."
                    : props.modoNoJob === "edicao"
                      ? " Vai ao financeiro junto com a errata, quando você confirmar a edição."
                    : " Vai ao financeiro num envio só, como a errata."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Bloco rotulo="Orçado marcado" valor={formatCurrency(total, moeda)} />
            <Bloco rotulo="Já têm save" valor={n === 0 ? "—" : `${comSave} de ${n}`} />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => alternarTodas()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-[#d7d7d7] hover:text-foreground"
              >
                <ListChecks className="h-3.5 w-3.5" />
                {todasMarcadas ? "Desmarcar todas" : "Marcar todas"}
              </button>
              <button
                type="button"
                onClick={() => desligarSaveEmLote()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-[#d7d7d7] hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
                Cancelar
              </button>
              <button
                type="button"
                disabled={n === 0}
                onClick={() => setAberto(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-45"
              >
                <PiggyBank className="h-3.5 w-3.5" />
                {n === 0 ? "Definir save" : `Definir save de ${n} ${n === 1 ? "linha" : "linhas"}`}
              </button>
            </div>
          </div>
        </div>
      </div>
      {aberto && (
        <DialogoDoSaveEmLote
          {...props}
          marcadas={marcadas}
          onFechar={() => setAberto(false)}
          onGravou={() => {
            setAberto(false);
            desligarSaveEmLote();
          }}
        />
      )}
    </>
  );
}

const ROTULO_DA_ABA: Record<AcaoDoLote, string> = {
  gera: "Gerar save nestas linhas",
  consome: "Consumir save",
  retira: "Retirar save",
};

function Pastilha({ children, destaque }: { children: React.ReactNode; destaque?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px]",
        destaque
          ? "border-[#c9c6bf] bg-[#f3f2ee] font-mono font-semibold text-foreground"
          : "border-border bg-muted/40 text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

function ChipSaveAvulso() {
  return (
    <span className="rounded-full border border-[#5f5d57]/30 bg-[#5f5d57]/10 px-2 py-[1px] text-[10.5px] font-semibold text-[#3f3d39]">
      Save avulso
    </span>
  );
}

function Par({
  rotulo,
  antes,
  depois,
  moeda,
  forte,
}: {
  rotulo: string;
  antes: number;
  depois: number;
  moeda: string;
  forte?: boolean;
}) {
  const mudou = Math.abs(antes - depois) > 0.004;
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span className={cn("text-[12.5px]", forte ? "font-semibold text-foreground" : "text-muted-foreground")}>
        {rotulo}
      </span>
      <span className="font-mono text-[12.5px] tabular-nums">
        <span className={mudou ? "text-muted-foreground line-through decoration-muted-foreground/40" : "text-foreground"}>
          {formatCurrency(antes, moeda)}
        </span>
        {mudou && (
          <>
            <span className="mx-1.5 text-muted-foreground">→</span>
            <span className="font-semibold text-foreground">{formatCurrency(depois, moeda)}</span>
          </>
        )}
      </span>
    </div>
  );
}

const linhasTexto = (k: number) => `${k} ${k === 1 ? "linha" : "linhas"}`;
/** "a linha" / "as 3 linhas", para o meio da frase. */
const asLinhas = (k: number) => (k === 1 ? "a linha" : `as ${k} linhas`);

function DialogoDoSaveEmLote(
  props: PropsDoLote & {
    marcadas: LinhaDoLote[];
    onFechar: () => void;
    onGravou: () => void;
  },
) {
  const { contexto, marcadas, saldos, moeda, simular, aplicar, onFechar, onGravou } = props;
  const noJob = contexto === "job";
  // Na edição (decisão 359) fica no rascunho: quem envia é a errata.
  const pedeEnvio = noJob && props.modoNoJob !== "direto" && props.modoNoJob !== "edicao";
  const fmt = (v: number) => formatCurrency(v, moeda);

  const serve = (a: AcaoDoLote) => separarDoLote(marcadas, a, contexto).entram.length > 0;
  // Quando nenhuma ação serve, abre onde o motivo interessa: na retirada se
  // alguma linha já tem save (ex.: crédito já consumido por outro job), senão
  // no gerar. As abas ficam clicáveis e a lista "Ficam de fora" diz o porquê
  // de cada linha (Tiago, 18/12/2026).
  const [aba, setAba] = React.useState<AcaoDoLote>(
    () =>
      (["gera", "consome", "retira"] as AcaoDoLote[]).find(serve) ??
      (marcadas.some((l) => l.emSave || l.origens.length > 0) ? "retira" : "gera"),
  );
  const [passo, setPasso] = React.useState<"conferir" | "enviar">("conferir");
  // Os saldos entram UM POR VEZ, cada um com o valor a usar (17/12/2026).
  const [escolhidos, setEscolhidos] = React.useState<Array<{ id: string; valor: number }>>([]);
  const [adicionando, setAdicionando] = React.useState(false);
  const [busca, setBusca] = React.useState("");
  const [dedicar, setDedicar] = React.useState(true);
  // Save parcial (decisão 325, item 14): quanto de cada linha vira crédito.
  // Entra com a linha inteira e se edita; o resto segue no custo da linha.
  const [gerado, setGerado] = React.useState<Record<string, number>>({});
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  const { entram, fora } = separarDoLote(marcadas, aba, contexto);
  const geradoDe = (l: LinhaDoLote) => gerado[l.id] ?? l.orcado;
  const totalEntra = entram.reduce((t, l) => t + (aba === "gera" ? geradoDe(l) : l.orcado), 0);
  const geraPassou = aba === "gera" ? entram.filter((l) => geradoDe(l) > l.orcado + 0.004) : [];
  const geraZerada = aba === "gera" ? entram.filter((l) => geradoDe(l) <= 0.004) : [];
  const parciais = aba === "gera" ? entram.filter((l) => geradoDe(l) < l.orcado - 0.004 && geradoDe(l) > 0.004) : [];

  const saldoDe = (id: string) => saldos.find((s) => s.jobId === id) ?? null;
  const livreDe = (id: string) => Math.max(0, saldoDe(id)?.disponivel ?? 0);
  const dist =
    aba === "consome"
      ? distribuirConsumo(
          entram,
          escolhidos.map((x) => {
            const s = saldoDe(x.id);
            return { id: x.id, codigo: s?.codigo ?? "—", avulso: s?.avulso ?? false, valor: x.valor };
          }),
        )
      : null;
  const somaDefinida = escolhidos.reduce((t, x) => t + x.valor, 0);
  const passaDoLivre = escolhidos.filter((x) => x.valor > livreDe(x.id) + 0.004);
  const semValor = escolhidos.filter((x) => x.valor <= 0.004);

  const mudancas: Record<string, MudancaDoLote> = Object.fromEntries(
    entram.map((l) => [
      l.id,
      aba === "gera"
        ? { emSave: true, consumido: 0, gerado: Math.min(geradoDe(l), l.orcado) }
        : aba === "consome"
          ? { emSave: false, consumido: (dist?.porLinha[l.id] ?? []).reduce((t, o) => t + o.valor, 0) }
          : { emSave: false, consumido: 0 },
    ]),
  );
  const { antes, depois } = simular(mudancas);

  // O "orçamento inteiro" (decisão 154) continua possível pelo lote: todas as
  // linhas da versão marcadas e todas entram. No consumo, só com um saldo
  // que paga tudo — é o modo "consome o saldo de UM job" de hoje.
  // O orçamento inteiro (decisão 154): todas as linhas da versão marcadas.
  // A linha de orçado zero (e, ao gerar, a que já gera save) fica de fora
  // do lote, mas não impede o modo — como no menu antigo, que só barrava
  // conflito de save.
  const todasDaVersao =
    contexto === "orcamento" &&
    props.linhasDaVersao !== undefined &&
    marcadas.length === props.linhasDaVersao &&
    entram.length > 0 &&
    fora.every((f) => f.linha.orcado <= 0.004 || (aba === "gera" && f.linha.emSave));
  const podeDedicar =
    todasDaVersao &&
    // O orçamento inteiro é a linha inteira em save: com parcial, não.
    ((aba === "gera" && parciais.length === 0) ||
      (aba === "consome" &&
        escolhidos.length === 1 &&
        (dist?.falta ?? 1) <= 0.004 &&
        (dist?.sobra ?? 1) <= 0.004));

  const bloqueioDoConsumo =
    aba !== "consome"
      ? null
      : escolhidos.length === 0
        ? "Selecione ao menos um saldo."
        : passaDoLivre.length > 0
          ? `O valor de ${passaDoLivre.map((x) => saldoDe(x.id)?.codigo ?? "—").join(", ")} passa do saldo livre.`
          : semValor.length > 0
            ? `Defina quanto usar de ${semValor.map((x) => saldoDe(x.id)?.codigo ?? "—").join(", ")}, ou tire o saldo.`
            : (dist?.falta ?? 0) > 0.004
              ? `Faltam ${fmt(dist!.falta)} para pagar ${asLinhas(entram.length)}: aumente um valor, selecione mais um saldo ou tire linhas da seleção.`
              : (dist?.sobra ?? 0) > 0.004
                ? `Os saldos somam ${fmt(dist!.sobra)} a mais do que ${asLinhas(entram.length)} ${entram.length === 1 ? "consome" : "consomem"}: reduza um valor.`
                : null;
  const bloqueioDoGerar =
    aba !== "gera"
      ? null
      : geraPassou.length > 0
        ? `O crédito de ${geraPassou.map((l) => `“${l.nome}”`).join(", ")} passa do orçado da linha.`
        : geraZerada.length > 0
          ? `Defina quanto de ${geraZerada.map((l) => `“${l.nome}”`).join(", ")} vira crédito, ou tire a linha da seleção.`
          : null;
  const bloqueado = salvando || entram.length === 0 || bloqueioDoConsumo !== null || bloqueioDoGerar !== null;

  async function confirmar() {
    if (pedeEnvio && passo === "conferir") {
      setErro(null);
      setPasso("enviar");
      return;
    }
    setSalvando(true);
    setErro(null);
    const ids = entram.map((l) => l.id);
    const pedido: PedidoDoLote =
      aba === "gera"
        ? {
            acao: "gera",
            linhas: ids,
            dedicar: podeDedicar && dedicar,
            parciais: Object.fromEntries(parciais.map((l) => [l.id, Math.round(geradoDe(l) * 100) / 100])),
          }
        : aba === "consome"
          ? {
              acao: "consome",
              linhas: entram.map((l) => ({
                id: l.id,
                origens: (dist?.porLinha[l.id] ?? []).map((o) => ({ jobOrigemId: o.id, valor: o.valor })),
              })),
              dedicarA: podeDedicar && dedicar ? escolhidos[0].id : null,
            }
          : { acao: "retira", linhas: ids };
    const r = await aplicar(pedido);
    setSalvando(false);
    if (!r.ok) {
      setErro(r.message);
      setPasso("conferir");
      return;
    }
    onGravou();
  }

  const naoEscolhidos = saldos.filter((s) => !escolhidos.some((x) => x.id === s.jobId));
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const filtrados = naoEscolhidos.filter(
    (s) =>
      !termo ||
      s.codigo.toLocaleLowerCase("pt-BR").includes(termo) ||
      s.nome.toLocaleLowerCase("pt-BR").includes(termo),
  );
  const listaDoSeletor = [...filtrados.filter((s) => !s.avulso), ...filtrados.filter((s) => s.avulso)];

  const qtdGera = marcadas.filter((l) => l.emSave).length;
  const qtdConsome = marcadas.filter((l) => l.origens.length > 0).length;
  const qtdSem = marcadas.length - qtdGera - qtdConsome;
  const grupos = new Set(marcadas.map((l) => l.grupoId)).size;

  const pagoPor = (l: LinhaDoLote) => {
    if (escolhidos.length === 0) return <span className="text-muted-foreground">selecione o saldo acima</span>;
    const p = dist?.porLinha[l.id] ?? [];
    const pago = p.reduce((t, o) => t + o.valor, 0);
    if (p.length === 0) return <span className="text-california-red">sem saldo</span>;
    return (
      <span>
        {p.map((o, i) => (
          <span key={o.id}>
            {i > 0 && " + "}
            <span className={cn("font-semibold", !o.avulso && "font-mono")}>{o.codigo}</span>
            {p.length > 1 && <span className="text-muted-foreground"> {fmt(o.valor)}</span>}
          </span>
        ))}
        {pago < l.orcado - 0.004 && <span className="text-california-red"> · faltam {fmt(l.orcado - pago)}</span>}
      </span>
    );
  };

  const situacaoNoJob = (l: LinhaDoLote) => {
    if (!noJob || aba !== "retira") return null;
    if (l.situacaoGera === "aguardando" || l.situacaoConsumo === "aguardando") return "cancela o pedido";
    if (l.situacaoGera === "recusado" || l.situacaoConsumo === "recusado") return "arquiva a recusa";
    return pedeEnvio ? "errata de save" : null;
  };

  // A retirada só vira errata nas linhas que já contavam para o financeiro:
  // pedido aguardando se cancela e recusa se arquiva, sem errata.
  const textoDaRetirada = () => {
    const nada = (l: LinhaDoLote) =>
      l.situacaoGera === "aguardando" ||
      l.situacaoConsumo === "aguardando" ||
      l.situacaoGera === "recusado" ||
      l.situacaoConsumo === "recusado";
    const comErrata = entram.filter((l) => !nada(l)).length;
    const soPedido = entram.length - comErrata;
    const resto = soPedido > 0 ? " Pedido aguardando é cancelado e recusa é arquivada, sem errata." : "";
    if (comErrata === 0) {
      return `${entram.length === 1 ? "A linha sai" : `As ${linhasTexto(entram.length)} saem`} do save agora.${resto} Nada vai ao financeiro.`;
    }
    return `${entram.length === 1 ? "A linha sai" : `As ${linhasTexto(entram.length)} saem`} do save agora. ${
      comErrata === 1 ? "A que já contava" : `As ${comErrata} que já contavam`
    } para o financeiro ${comErrata === 1 ? "vira uma errata" : "viram uma errata só"}, e o job volta para a revisão da abertura.${resto}`;
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !salvando && onFechar()}>
      <DialogContent className="max-w-3xl gap-0 overflow-hidden p-0">
        <div className="border-b border-border px-5 py-4">
          <DialogTitle className="text-[15px] font-bold">
            {passo === "enviar"
              ? aba === "retira"
                ? "Retirar o save?"
                : "Prosseguir com o envio?"
              : `Save · ${linhasTexto(marcadas.length)} ${marcadas.length === 1 ? "marcada" : "marcadas"}`}
          </DialogTitle>
          <DialogDescription className="sr-only">Definir o save das linhas marcadas de uma vez.</DialogDescription>
          {passo === "conferir" ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Pastilha>
                {grupos} {grupos === 1 ? "agrupamento" : "agrupamentos"}
              </Pastilha>
              <Pastilha destaque>{fmt(marcadas.reduce((t, l) => t + l.orcado, 0))} orçados</Pastilha>
              <Pastilha>
                {[
                  qtdSem > 0 && `${qtdSem} sem save`,
                  qtdGera > 0 && `${qtdGera} ${qtdGera === 1 ? "gera" : "geram"} crédito`,
                  qtdConsome > 0 && `${qtdConsome} ${qtdConsome === 1 ? "consome" : "consomem"} saldo`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Pastilha>
            </div>
          ) : (
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {aba === "retira"
                ? textoDaRetirada()
                : `Vai ao financeiro num envio só, como a errata: um pedido de save com ${asLinhas(entram.length)}, na faixa Saves da fila de abertura. Até a aprovação, cada linha mostra “aguardando” e fica travada para a errata.`}
            </p>
          )}
        </div>

        {passo === "conferir" && (
          <>
            <div className="px-5 pt-3.5">
              <div className="inline-flex rounded-[10px] border border-border bg-muted/60 p-[3px]">
                {(["gera", "consome", "retira"] as AcaoDoLote[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setAba(m);
                      setErro(null);
                    }}
                    disabled={salvando}
                    title={!serve(m) ? "Nenhuma das linhas marcadas aceita esta ação: clique para ver o motivo de cada uma." : undefined}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                      aba === m
                        ? "bg-card text-foreground shadow-sm"
                        : serve(m)
                          ? "text-muted-foreground hover:text-foreground"
                          : "text-muted-foreground/50 hover:text-muted-foreground",
                    )}
                  >
                    {ROTULO_DA_ABA[m]}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[56vh] space-y-4 overflow-auto px-5 pb-2 pt-4">
              {entram.length === 0 && (
                <p className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[12.5px] text-muted-foreground">
                  <Info className="h-3.5 w-3.5 flex-none" />
                  {marcadas.length === 1
                    ? "A linha marcada não aceita esta ação. O motivo está abaixo."
                    : "Nenhuma das linhas marcadas aceita esta ação. O motivo de cada uma está abaixo."}
                </p>
              )}

              {aba === "consome" && entram.length > 0 && (
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    Saldos usados nestas linhas
                  </p>
                  <p className="mb-2.5 text-[12px] text-muted-foreground">
                    Defina quanto usar de cada um. As linhas são pagas na ordem da planilha: o valor do 1º saldo
                    primeiro, depois o do 2º.
                  </p>
                  <div className="flex flex-col gap-2">
                    {escolhidos.map((x, i) => {
                      const s = saldoDe(x.id);
                      const livre = livreDe(x.id);
                      const passou = x.valor > livre + 0.004;
                      return (
                        <div
                          key={x.id}
                          className="grid grid-cols-[22px_1fr_auto_auto] items-center gap-x-3.5 rounded-xl border border-[#d7d5cf] bg-muted/20 px-3 py-2.5"
                        >
                          <span
                            title={i === 0 ? "Usado primeiro" : `Usado depois do ${i}º`}
                            className="flex h-[20px] w-[20px] items-center justify-center rounded-[5px] bg-[#5f5d57] text-[11px] font-bold text-white"
                          >
                            {i + 1}
                          </span>
                          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                            <span className={cn("text-xs font-bold", !s?.avulso && "font-mono")}>{s?.codigo ?? "—"}</span>
                            {s?.avulso && <ChipSaveAvulso />}
                            {s?.nome && <span className="text-[13px]">{s.nome}</span>}
                            <span
                              className={cn(
                                "text-[11.5px]",
                                passou ? "font-semibold text-california-red" : "text-muted-foreground",
                              )}
                            >
                              livre {fmt(livre)} · sobra {fmt(livre - x.valor)}
                            </span>
                          </span>
                          <input
                            key={`${x.id}-${x.valor}`}
                            inputMode="decimal"
                            aria-label={`Quanto usar de ${s?.codigo ?? "este saldo"}`}
                            defaultValue={x.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                            disabled={salvando}
                            onBlur={(ev) => {
                              const v = lerValorEmReais(ev.target.value);
                              setEscolhidos((lista) => lista.map((y) => (y.id === x.id ? { ...y, valor: v } : y)));
                            }}
                            onKeyDown={(ev) => {
                              if (ev.key === "Enter") (ev.target as HTMLInputElement).blur();
                            }}
                            className={cn(
                              "h-[34px] w-[150px] rounded-lg border px-2.5 text-right font-mono text-[13.5px] font-bold outline-none focus:border-california-red disabled:opacity-60",
                              passou ? "border-california-red text-california-red" : "border-[#c9c6bf]",
                            )}
                          />
                          <button
                            type="button"
                            title="Remover este saldo"
                            disabled={salvando}
                            onClick={() => setEscolhidos((lista) => lista.filter((y) => y.id !== x.id))}
                            className="ml-1 rounded-md p-1 text-muted-foreground hover:text-foreground"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}

                    {saldos.length === 0 && (
                      <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-[12.5px] text-muted-foreground">
                        Este cliente ainda não tem saldo de save aprovado. O crédito nasce quando o financeiro aprova um
                        save de outro job dele ou fatura um save avulso.
                      </p>
                    )}

                    {!adicionando && naoEscolhidos.length > 0 && (
                      <button
                        type="button"
                        disabled={salvando}
                        onClick={() => {
                          setBusca("");
                          setAdicionando(true);
                        }}
                        className="inline-flex items-center gap-1.5 self-start rounded-[10px] border border-dashed border-[#c9c6bf] bg-card px-3 py-2 text-xs font-semibold text-[#5f5d57] hover:border-[#5f5d57]"
                      >
                        {escolhidos.length > 0 && <Plus className="h-3 w-3" />}
                        {escolhidos.length === 0 ? "Selecionar saldo" : "Selecionar outro saldo"}
                      </button>
                    )}

                    {adicionando && (
                      <div className="rounded-xl border border-dashed border-[#c9c6bf] p-2">
                        <div className="flex items-center justify-between gap-2 px-1 pb-1.5">
                          <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                            Saldos disponíveis deste cliente · {naoEscolhidos.length}
                          </p>
                          <button
                            type="button"
                            onClick={() => setAdicionando(false)}
                            className="rounded-md p-0.5 text-muted-foreground hover:text-foreground"
                            title="Fechar a lista"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="relative mb-1.5 px-1">
                          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            autoFocus
                            value={busca}
                            onChange={(ev) => setBusca(ev.target.value)}
                            placeholder="Buscar por código do job, nome ou save avulso"
                            className="h-8 pl-8 text-[12.5px]"
                          />
                        </div>
                        <div className="flex max-h-[220px] flex-col overflow-y-auto">
                          {listaDoSeletor.length === 0 && (
                            <p className="px-2 py-3 text-center text-[12px] text-muted-foreground">Nenhum saldo encontrado.</p>
                          )}
                          {listaDoSeletor.map((s, i, todos) => {
                            const livre = livreDe(s.jobId);
                            return (
                              <React.Fragment key={s.jobId}>
                                {i === 0 && !s.avulso && (
                                  <p className="px-1 pb-1 pt-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                                    Jobs com save aprovado
                                  </p>
                                )}
                                {s.avulso && (i === 0 || !todos[i - 1].avulso) && (
                                  <p className="mt-1.5 border-t border-dashed border-[#d7d5cf] px-1 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                                    Save avulso · faturado sem job, pelo financeiro
                                  </p>
                                )}
                                <button
                                  type="button"
                                  disabled={livre <= 0.004}
                                  title={livre <= 0.004 ? "Sem saldo livre." : undefined}
                                  onClick={() => {
                                    setEscolhidos((lista) => [
                                      ...lista,
                                      { id: s.jobId, valor: sugestaoParaOSaldo(totalEntra, somaDefinida, livre) },
                                    ]);
                                    setAdicionando(false);
                                  }}
                                  className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  <span className="flex items-baseline gap-2">
                                    <span className={cn("text-xs font-bold", !s.avulso && "font-mono")}>{s.codigo}</span>
                                    <span className="text-[13px]">{s.nome}</span>
                                  </span>
                                  <span className="font-mono text-xs text-muted-foreground">{fmt(livre)}</span>
                                </button>
                              </React.Fragment>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {entram.length > 0 && (
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  {aba === "retira" ? "Saem do save" : "Entram"} · {entram.length}
                </p>
                <div className="overflow-hidden rounded-lg border border-border">
                  <table className="w-full table-fixed text-[12.5px]">
                    <colgroup>
                      <col className="w-[22%]" />
                      <col />
                      <col className="w-[120px]" />
                      {aba === "consome" && <col className="w-[34%]" />}
                      {aba === "gera" && <col className="w-[150px]" />}
                    </colgroup>
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-left text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                        <th className="px-3 py-1.5">Agrupamento</th>
                        <th className="px-3 py-1.5">Item</th>
                        <th className="px-3 py-1.5 text-right">Orçado</th>
                        {aba === "consome" && <th className="px-3 py-1.5">Pago por</th>}
                        {aba === "gera" && <th className="px-3 py-1.5 text-right">Vira crédito</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {entram.map((l) => (
                        <tr key={l.id} className="border-b border-border last:border-b-0">
                          <td className="truncate px-3 py-1.5 text-muted-foreground">{l.grupoNome}</td>
                          <td className="truncate px-3 py-1.5 text-foreground">
                            {l.nome}
                            {situacaoNoJob(l) && (
                              <span className="ml-2 text-[11px] text-muted-foreground">· {situacaoNoJob(l)}</span>
                            )}
                            {aba === "gera" && geradoDe(l) > 0.004 && geradoDe(l) < l.orcado - 0.004 && (
                              <span className="block text-[11px] text-muted-foreground">
                                {fmt(l.orcado - geradoDe(l))} seguem no custo da linha
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums">{fmt(l.orcado)}</td>
                          {aba === "consome" && <td className="px-3 py-1.5 text-[12px] leading-snug">{pagoPor(l)}</td>}
                          {aba === "gera" && (
                            <td className="px-2 py-1 text-right">
                              <input
                                key={`${l.id}-${geradoDe(l)}`}
                                inputMode="decimal"
                                aria-label={`Quanto de ${l.nome} vira crédito`}
                                defaultValue={geradoDe(l).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                                disabled={salvando}
                                onBlur={(ev) => {
                                  const v = lerValorEmReais(ev.target.value);
                                  setGerado((x) => ({ ...x, [l.id]: v }));
                                }}
                                onKeyDown={(ev) => {
                                  if (ev.key === "Enter") (ev.target as HTMLInputElement).blur();
                                }}
                                className={cn(
                                  "h-[30px] w-[130px] rounded-lg border px-2 text-right font-mono text-[12.5px] font-bold outline-none focus:border-california-red disabled:opacity-60",
                                  geradoDe(l) > l.orcado + 0.004 || geradoDe(l) <= 0.004
                                    ? "border-california-red text-california-red"
                                    : "border-[#c9c6bf]",
                                )}
                              />
                            </td>
                          )}
                        </tr>
                      ))}
                      <tr className="bg-muted/40">
                        <td className="px-3 py-1.5 font-semibold" colSpan={2}>
                          {aba === "gera" ? "Total · crédito a ser gerado" : aba === "consome" ? "Consumo do saldo" : "Total"}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono font-semibold tabular-nums">
                          {fmt(aba === "gera" ? entram.reduce((t, l) => t + l.orcado, 0) : totalEntra)}
                        </td>
                        {aba === "consome" && <td />}
                        {aba === "gera" && (
                          <td className="px-3 py-1.5 text-right font-mono font-semibold tabular-nums">{fmt(totalEntra)}</td>
                        )}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
              )}

              {fora.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    Ficam de fora · {fora.length}
                  </p>
                  <ul className="space-y-1 rounded-lg border border-dashed border-border px-3 py-2">
                    {fora.map(({ linha, motivo }) => (
                      <li key={linha.id} className="text-[12px] text-muted-foreground">
                        <span className="text-muted-foreground">{linha.grupoNome} · </span>
                        <span className="font-medium text-foreground">{linha.nome}</span> — {motivo}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {aba === "gera" && entram.length > 0 && (
                bloqueioDoGerar ? (
                  <p className="flex items-center gap-1.5 rounded-lg border border-california-red/30 bg-california-red/[0.05] px-3 py-2 text-[12.5px] text-california-red">
                    <AlertCircle className="h-3.5 w-3.5 flex-none" />
                    {bloqueioDoGerar}
                  </p>
                ) : (
                  <p className="flex items-start gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[12.5px] text-muted-foreground">
                    <Info className="mt-px h-3.5 w-3.5 flex-none" />
                    <span>
                      {parciais.length === 0
                        ? "Cada linha entra inteira. Para gerar só uma parte, mude o valor em “Vira crédito”: o resto segue no custo da linha."
                        : `${parciais.length === 1 ? "1 linha vira crédito só em parte" : `${parciais.length} linhas viram crédito só em parte`}: na planilha ela se divide em duas — a original com o resto e, logo abaixo, “· em save” com o crédito.`}
                    </span>
                  </p>
                )
              )}

              {aba === "consome" && escolhidos.length > 0 && bloqueioDoConsumo && (
                <p className="flex items-center gap-1.5 rounded-lg border border-california-red/30 bg-california-red/[0.05] px-3 py-2 text-[12.5px] text-california-red">
                  <AlertCircle className="h-3.5 w-3.5 flex-none" />
                  {bloqueioDoConsumo}
                </p>
              )}

              <div className="rounded-lg border border-border px-3 py-1.5">
                <Par rotulo="Valor do job" antes={antes.valorJob} depois={depois.valorJob} moeda={moeda} forte />
                <Par
                  rotulo="Faturamento previsto"
                  antes={antes.faturamentoPrevisto}
                  depois={depois.faturamentoPrevisto}
                  moeda={moeda}
                />
              </div>

              {podeDedicar && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg bg-muted/40 px-3 py-2.5">
                  <Checkbox
                    checked={dedicar}
                    onCheckedChange={(v) => setDedicar(v === true)}
                    className={cn(CAIXA, "mt-0.5")}
                  />
                  <span className="text-[12.5px] leading-snug">
                    {aba === "gera" ? (
                      <>
                        <span className="font-semibold text-foreground">Orçamento de save</span>
                        <span className="block text-muted-foreground">
                          A linha nova já nasce em save, e o botão fica “Orçamento de save”.
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="font-semibold text-foreground">
                          Orçamento pago por {saldoDe(escolhidos[0].id)?.codigo ?? "este saldo"}
                        </span>
                        <span className="block text-muted-foreground">
                          A linha nova também consome deste saldo, e o valor que passar dele não grava.
                        </span>
                      </>
                    )}
                  </span>
                </label>
              )}
            </div>
          </>
        )}

        {passo === "enviar" && (
          <div className="space-y-3 px-5 py-4">
            <div className="rounded-lg border border-border px-3 py-1.5">
              <Par rotulo="Valor do job" antes={antes.valorJob} depois={depois.valorJob} moeda={moeda} forte />
              <Par
                rotulo="Faturamento previsto"
                antes={antes.faturamentoPrevisto}
                depois={depois.faturamentoPrevisto}
                moeda={moeda}
              />
            </div>
            {aba !== "retira" && (
              <p className="text-[12.5px] text-muted-foreground">
                O financeiro aprova ou recusa o envio inteiro, como faz com a errata. Recusado, as linhas voltam ao que
                eram antes.
              </p>
            )}
          </div>
        )}

        {erro && (
          <p className="mx-5 mb-1 rounded-lg border border-california-red/30 bg-california-red/5 px-3 py-2 text-xs text-california-red">
            {erro}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3.5">
          {contexto === "orcamento" ? (
            <p className="flex max-w-[420px] items-start gap-1.5 text-[11.5px] leading-snug text-muted-foreground">
              <Info className="mt-px h-3.5 w-3.5 flex-none" />
              Grava só na planilha do orçamento. O save vai ao financeiro com o job, no “Enviar para abertura”, e é
              aprovado ou reprovado na abertura.
            </p>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={salvando}
              onClick={() => (passo === "enviar" ? setPasso("conferir") : onFechar())}
            >
              {passo === "enviar" ? "Voltar" : "Cancelar"}
            </Button>
            <Button type="button" disabled={bloqueado} onClick={() => void confirmar()} className="gap-1.5">
              {salvando ? (
                "Gravando…"
              ) : pedeEnvio ? (
                passo === "enviar" ? (
                  aba === "retira" ? (
                    <>
                      <Trash2 className="h-3.5 w-3.5" />
                      Retirar save
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Enviar ao financeiro
                    </>
                  )
                ) : aba === "retira" ? (
                  "Prosseguir"
                ) : (
                  "Prosseguir com envio"
                )
              ) : (
                <>
                  {aba === "gera" ? (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  ) : aba === "consome" ? (
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  Aplicar
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
