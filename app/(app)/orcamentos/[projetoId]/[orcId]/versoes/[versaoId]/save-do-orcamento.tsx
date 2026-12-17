"use client";

/** O menu "Save" da planilha do orçamento.
 *
 *  ⚠️ Desde a decisão 325 (save em lote, 17/12/2026) o menu abre a SELEÇÃO
 *  de linhas ("Selecionar linhas" / "Selecionar todas") e o save de várias
 *  linhas se define pelo rodapé do lote (`_planilha/save-em-lote.tsx`). Os
 *  dois itens antigos ("Gerar save em todas as linhas" e "Consumir um saldo
 *  do cliente…") saíram: o orçamento inteiro continua possível pelo lote —
 *  todas as linhas marcadas, com a caixa "Orçamento de save" ou "Orçamento
 *  pago por …" no pop-up. O "Retirar todos os saves" ficou no menu (escolha
 *  do Tiago, 17/12/2026). O texto abaixo é o da decisão 154.
 *
 *  O save do ORÇAMENTO INTEIRO (decisão 154).
 *
 *  O botão "Save" da barra da planilha, ao lado do "Exibir", tomou o lugar
 *  da chave "Orçamento de save" (que só marcava a linha nova — decisão 028
 *  §10). Ele dedica a versão inteira a uma de duas coisas, que se excluem:
 *
 *    • gerar save — todas as linhas viram save, e a linha nova já nasce em
 *      save;
 *    • consumir o saldo de UM job — todas as linhas são pagas pelo saldo
 *      dele, e o valor que passaria do saldo não grava.
 *
 *  E "Retirar todos os saves" desfaz tudo num clique. O rótulo do botão diz
 *  o modo ligado, e a faixa sobre a planilha mostra os números — no
 *  consumo, o saldo do job, o que este orçamento usa e o que resta.
 *
 *  As travas moram no banco (`versao_save_*_tudo` e os gatilhos da linha);
 *  a tela confere antes só para mostrar o motivo sem ida ao servidor, e
 *  mostra a recusa do banco quando ela vem.
 *
 *  Desenho aprovado pelo Tiago no protótipo de 07/10/2026 (opção 1, artifact
 *  `2fyxzYA64SdGuLcRVDiS8b`).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ListChecks,
  PiggyBank,
  Trash2,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn, formatCurrency } from "@/lib/utils";
import type { SaldoDeSave } from "@/lib/data/saves";
import type { EstadoSaveDaLinha } from "@/app/(app)/_planilha/save-coluna";
import {
  ItemDoMenuDoSave,
  ItensDaSelecaoNoMenu,
  desligarSaveEmLote,
  ligarSaveEmLote,
  useSaveEmLote,
} from "@/app/(app)/_planilha/save-em-lote";
import { retirarTodosOsSaves } from "./save-actions";

export type ModoDoSave =
  | { tipo: "nenhum" }
  | { tipo: "gera" }
  | { tipo: "consome"; jobId: string };

/** O modo, lido das duas colunas da versão. */
export function modoDoSave(
  savePorPadrao: boolean,
  saveConsumoJobId: string | null,
): ModoDoSave {
  if (saveConsumoJobId) return { tipo: "consome", jobId: saveConsumoJobId };
  if (savePorPadrao) return { tipo: "gera" };
  return { tipo: "nenhum" };
}

/** Tudo o que o menu e a faixa precisam saber da versão INTEIRA. No modelo
 *  mensal a planilha de cada mês monta isto com as linhas de todos os
 *  meses: o modo vale para a versão, não para o mês. */
export interface ResumoDoSave {
  versaoId: string;
  modo: ModoDoSave;
  moeda: string;
  /** Saldos aprovados do cliente (`vw_saves_por_job`). */
  saldos: SaldoDeSave[];
  /** Código do job do modo consome, para quando ele já não está na lista
   *  de saldos (job cancelado depois). */
  codigoDoModo: string | null;
  qtdLinhas: number;
  /** Soma do orçado de todas as linhas — o que o consumo precisa cobrir. */
  totalOrcado: number;
  faturamentoPrevisto: number;
  /** Linhas que geram save hoje. */
  linhasQueGeram: { id: string; rotulo: string; valor: number }[];
  /** Linhas que consomem hoje, e de quais jobs. */
  linhasQueConsomem: {
    id: string;
    rotulo: string;
    origens: { jobId: string; codigo: string; valor: number }[];
  }[];
}

/** Monta o resumo a partir das linhas e do estado de save de cada uma. */
export function resumoDoSave(args: {
  versaoId: string;
  modo: ModoDoSave;
  moeda: string;
  saldos: SaldoDeSave[];
  itens: {
    id: string;
    item: string;
    grupo_id: string;
    total_orcado: number;
  }[];
  nomeDoGrupo: Record<string, string>;
  savePorItem: Record<string, EstadoSaveDaLinha>;
  faturamentoPrevisto: number;
}): ResumoDoSave {
  const { itens, savePorItem, nomeDoGrupo } = args;
  const rotulo = (i: { item: string; grupo_id: string }) =>
    `${nomeDoGrupo[i.grupo_id] ?? "—"} · ${i.item}`;
  const linhasQueGeram = itens
    .filter((i) => savePorItem[i.id]?.emSave)
    .map((i) => ({ id: i.id, rotulo: rotulo(i), valor: Number(i.total_orcado ?? 0) }));
  const linhasQueConsomem = itens
    .filter((i) => (savePorItem[i.id]?.origens.length ?? 0) > 0)
    .map((i) => ({
      id: i.id,
      rotulo: rotulo(i),
      origens: savePorItem[i.id].origens.map((o) => ({
        jobId: o.jobId,
        codigo: o.codigo,
        valor: o.valor,
      })),
    }));
  const jobDoModo = args.modo.tipo === "consome" ? args.modo.jobId : null;
  const codigoDoModo = jobDoModo
    ? (args.saldos.find((s) => s.jobId === jobDoModo)?.codigo ??
      linhasQueConsomem
        .flatMap((l) => l.origens)
        .find((o) => o.jobId === jobDoModo)?.codigo ??
      null)
    : null;
  return {
    versaoId: args.versaoId,
    modo: args.modo,
    moeda: args.moeda,
    saldos: args.saldos,
    codigoDoModo,
    qtdLinhas: itens.length,
    totalOrcado: itens.reduce((s, i) => s + Number(i.total_orcado ?? 0), 0),
    faturamentoPrevisto: args.faturamentoPrevisto,
    linhasQueGeram,
    linhasQueConsomem,
  };
}

function saldoDoModo(r: ResumoDoSave): SaldoDeSave | null {
  return r.modo.tipo === "consome"
    ? (r.saldos.find((s) => s.jobId === (r.modo as { jobId: string }).jobId) ?? null)
    : null;
}

/** "do TES-1003/26", ou "do save “Verba PDV 2027”" quando o saldo do modo é
 *  um save avulso (decisão 247). */
function doSaldo(r: ResumoDoSave): string {
  const s = saldoDoModo(r);
  return s?.avulso ? `do save “${s.codigo}”` : `do ${r.codigoDoModo ?? "job"}`;
}

function brl(r: ResumoDoSave, v: number) {
  return formatCurrency(v, r.moeda);
}

function temAlgumSave(r: ResumoDoSave) {
  return (
    r.modo.tipo !== "nenhum" ||
    r.linhasQueGeram.length > 0 ||
    r.linhasQueConsomem.length > 0
  );
}

function textoDoRetirar(r: ResumoDoSave): string {
  if (r.modo.tipo === "gera") {
    return `As ${r.qtdLinhas} linhas deixam de gerar save e voltam ao valor do job, com o planejado que tinham antes. O orçamento deixa de ser um orçamento de save.`;
  }
  if (r.modo.tipo === "consome") {
    return `As ${r.qtdLinhas} linhas deixam de consumir o saldo ${doSaldo(r)}: os ${brl(r, r.totalOrcado)} voltam ao saldo do job, e o orçamento volta a ser faturado inteiro.`;
  }
  const gera = r.linhasQueGeram.length;
  const consome = r.linhasQueConsomem.length;
  const consumido = r.linhasQueConsomem
    .flatMap((l) => l.origens)
    .reduce((s, o) => s + o.valor, 0);
  const partes: string[] = [];
  if (gera) partes.push(`${gera} ${gera === 1 ? "linha deixa" : "linhas deixam"} de gerar save`);
  if (consome)
    partes.push(
      `${consome} ${consome === 1 ? "linha deixa" : "linhas deixam"} de consumir ${brl(r, consumido)} de saldo`,
    );
  return `${partes.join(" e ")}. As linhas voltam ao normal.`;
}

// ---------------------------------------------------------------------------
// O botão e o menu — mesmo desenho do "Exibir"
// ---------------------------------------------------------------------------

export function MenuSaveDoOrcamento({
  resumo,
  escopo,
  linhas,
  podeMarcarSave,
  onSelecionar,
  mesDaSelecao,
}: {
  resumo: ResumoDoSave;
  /** A planilha desta barra na seleção de linhas (decisão 325). */
  escopo: string;
  /** As linhas da seleção, na ordem da tela: no mensal, os meses todos na
   *  vista Total e só o mês na tela de um mês. */
  linhas: Array<{ id: string; grupoId: string }>;
  /** Tela de um mês do mensal: a seleção é só dele, e o orçamento inteiro
   *  se marca no Total. `null` nas outras. */
  mesDaSelecao: string | null;
  /** Save por linha é do administrador e do GP (`orcamentos.marcar_em_save`,
   *  24/09/2026); o produtor só tem o "Retirar todos" (decisão 154). */
  podeMarcarSave: boolean;
  /** Antes de ligar a seleção: a coluna Save precisa estar à vista. */
  onSelecionar: () => void;
}) {
  const router = useRouter();
  const [aberto, setAberto] = React.useState(false);
  const [retirando, setRetirando] = React.useState(false);
  const caixa = React.useRef<HTMLDivElement>(null);
  const r = resumo;
  const ligado = r.modo.tipo !== "nenhum";
  const selecionando = useSaveEmLote(escopo) !== null;

  // Clique fora e Esc fecham: o menu é flutuante e não tem overlay.
  React.useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAberto(false);
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  // Com o orçamento inteiro ligado (154), o save não se mexe por linha —
  // nem em lote. O banco recusa; o menu avisa antes.
  const travaDaSelecao = !podeMarcarSave
    ? "Só o administrador e os GPs mexem no save das linhas."
    : r.modo.tipo === "gera"
      ? "Este orçamento inteiro gera save. Para mudar linhas, retire antes todos os saves."
      : r.modo.tipo === "consome"
        ? `Este orçamento inteiro consome o saldo ${doSaldo(r)}. Para mudar linhas, retire antes todos os saves.`
        : null;

  return (
    <>
      <div className="relative" ref={caixa}>
        <button
          type="button"
          onClick={() => {
            if (selecionando) {
              desligarSaveEmLote();
              return;
            }
            setAberto((v) => !v);
          }}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
            selecionando
              ? "border-[#3f3d39] bg-[#3f3d39] text-white"
              : ligado
                ? "border-[#5f5d57] bg-[#5f5d57] text-white hover:bg-[#4d4b46]"
                : "border-border bg-card text-foreground hover:bg-muted",
          )}
        >
          {selecionando ? (
            <ListChecks className="h-3.5 w-3.5" />
          ) : r.modo.tipo === "gera" ? (
            <ArrowUpRight className="h-3.5 w-3.5" />
          ) : r.modo.tipo === "consome" ? (
            <ArrowDownLeft className="h-3.5 w-3.5" />
          ) : (
            <PiggyBank className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          {selecionando
            ? "Save · marcando linhas"
            : r.modo.tipo === "gera"
              ? "Orçamento de save"
              : r.modo.tipo === "consome"
                ? `Consumindo ${r.codigoDoModo ?? "saldo"}`
                : "Save"}
          {selecionando ? (
            <X className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown
              className={cn("h-3.5 w-3.5", ligado ? "text-white/70" : "text-muted-foreground")}
            />
          )}
        </button>

        {aberto && (
          <div className="absolute right-0 top-full z-30 mt-2 w-[330px] overflow-hidden rounded-xl border border-[#d7d5cf] bg-card text-left shadow-[0_14px_30px_-12px_rgba(0,0,0,.28)]">
            <p className="border-b border-border px-3 pb-1.5 pt-2.5 text-[9.5px] font-bold uppercase tracking-[0.07em] text-muted-foreground">
              Save do orçamento
            </p>
            <div className="p-1.5">
              <ItensDaSelecaoNoMenu
                qtdLinhas={linhas.length}
                textoDeTodas={
                  mesDaSelecao
                    ? `Só ${mesDaSelecao}. O orçamento inteiro, com todos os meses, se marca no Total.`
                    : "O orçamento inteiro. Gerando em todas, a linha nova pode já nascer em save."
                }
                desligadoPor={travaDaSelecao}
                onSelecionar={(todas) => {
                  setAberto(false);
                  onSelecionar();
                  ligarSaveEmLote(escopo, linhas, todas);
                }}
              />
            </div>
            {temAlgumSave(r) && (
              <div className="border-t border-border p-1.5">
                <ItemDoMenuDoSave
                  icone={<Trash2 />}
                  titulo="Retirar todos os saves"
                  sub="Desfaz o save de todas as linhas e desliga o modo."
                  perigo
                  onClick={() => {
                    setAberto(false);
                    setRetirando(true);
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <DialogoConfirmarRetirar
        aberto={retirando}
        resumo={r}
        onFechar={() => setRetirando(false)}
        onGravou={() => {
          setRetirando(false);
          router.refresh();
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// A faixa sobre a planilha
// ---------------------------------------------------------------------------

export function FaixaSaveDoOrcamento({ resumo }: { resumo: ResumoDoSave }) {
  const r = resumo;
  if (r.modo.tipo === "gera") {
    return (
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-8 rounded-xl border border-[#d7d5cf] bg-card px-4 py-2.5">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 inline-flex h-[18px] w-[18px] flex-none items-center justify-center rounded-[5px] bg-[#5f5d57] text-white">
            <ArrowUpRight className="h-3 w-3" />
          </span>
          <p className="text-[11.5px] leading-relaxed text-muted-foreground">
            <strong className="text-foreground">Orçamento de save.</strong> As {r.qtdLinhas}{" "}
            linhas geram save: o cliente paga o faturamento inteiro, e o crédito fica no
            saldo dele depois que o financeiro aprovar. Linha nova já nasce em save.
          </p>
        </div>
        <Numero rotulo="Faturamento previsto" valor={brl(r, r.faturamentoPrevisto)} />
        <Numero rotulo="Crédito que vira saldo" valor={brl(r, r.totalOrcado)} forte />
      </div>
    );
  }
  if (r.modo.tipo === "consome") {
    const saldo = saldoDoModo(r);
    const restante = saldo ? saldo.disponivel - r.totalOrcado : null;
    return (
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-8 rounded-xl border border-[#d7d5cf] bg-card px-4 py-2.5">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 inline-flex h-[18px] w-[18px] flex-none items-center justify-center rounded-[5px] bg-[#5f5d57] text-white">
            <ArrowDownLeft className="h-3 w-3" />
          </span>
          <p className="text-[11.5px] leading-relaxed text-muted-foreground">
            <strong className="text-foreground">
              Consumindo o saldo {doSaldo(r)}
              {saldo ? ` · ${saldo.nome}` : ""}.
            </strong>{" "}
            As {r.qtdLinhas} linhas são pagas por esse saldo. O valor que passar do
            restante não é gravado.
          </p>
        </div>
        <Numero
          rotulo={`Saldo ${doSaldo(r)}`}
          valor={saldo ? brl(r, saldo.disponivel) : "—"}
        />
        <Numero rotulo="Este orçamento usa" valor={brl(r, r.totalOrcado)} />
        <Numero
          rotulo="Restante"
          valor={restante === null ? "—" : brl(r, restante)}
          forte
          alerta={restante !== null && restante <= 0.004}
        />
      </div>
    );
  }
  return null;
}

function Numero({
  rotulo,
  valor,
  forte,
  alerta,
}: {
  rotulo: string;
  valor: string;
  forte?: boolean;
  alerta?: boolean;
}) {
  return (
    <div className="text-right">
      <p className="text-[9.5px] font-bold uppercase tracking-[0.07em] text-muted-foreground">
        {rotulo}
      </p>
      <p
        className={cn(
          "whitespace-nowrap font-mono text-[13.5px]",
          forte ? "font-bold" : "font-semibold",
          alerta ? "text-california-red" : "text-foreground",
        )}
      >
        {valor}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// O aviso da linha (com um modo ligado, o pop-up de save da linha não abre)
// ---------------------------------------------------------------------------

export function AvisoSaveDaLinha({
  resumo,
  aberto,
  onFechar,
}: {
  resumo: ResumoDoSave;
  aberto: boolean;
  onFechar: () => void;
}) {
  const r = resumo;
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Save do orçamento inteiro</DialogTitle>
          <DialogDescription>
            {r.modo.tipo === "gera"
              ? "Este orçamento inteiro gera save: o save não se mexe linha a linha."
              : `Este orçamento inteiro consome o saldo ${doSaldo(r)}: cada linha consome o próprio orçado.`}{" "}
            Para mudar uma linha só, retire antes o save do orçamento, no menu Save.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onFechar}>Entendi</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Pop-ups do menu
// ---------------------------------------------------------------------------

function Erro({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-california-red/30 bg-california-red/[0.05] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-california-red">
      {children}
    </div>
  );
}

function DialogoConfirmarRetirar({
  aberto,
  resumo: r,
  onFechar,
  onGravou,
}: {
  aberto: boolean;
  resumo: ResumoDoSave;
  onFechar: () => void;
  onGravou: () => void;
}) {
  const [pending, startTransition] = React.useTransition();
  const [erro, setErro] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (aberto) setErro(null);
  }, [aberto]);

  return (
    <ConfirmDialog
      open={aberto}
      onOpenChange={(o) => !o && !pending && onFechar()}
      title="Retirar todos os saves?"
      description={
        <div className="space-y-2">
          <p>{textoDoRetirar(r)}</p>
          {erro && <Erro>{erro}</Erro>}
        </div>
      }
      confirmLabel="Retirar todos"
      variant="destructive"
      pending={pending}
      onConfirm={() =>
        startTransition(async () => {
          const res = await retirarTodosOsSaves(r.versaoId);
          if (!res.ok) {
            setErro(res.message);
            return;
          }
          onGravou();
        })
      }
    />
  );
}
