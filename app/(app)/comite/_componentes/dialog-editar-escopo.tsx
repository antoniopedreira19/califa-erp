"use client";

// Diálogo de edição de escopo de membro do Comitê (decisão 306).
// Carrega o estado atual sob demanda (ao abrir), renderiza o EditorEscopoMembro
// com estado local e salva via Server Action.
import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EditorEscopoMembro } from "@/app/(app)/comite/_componentes/editor-escopo-membro";
import { carregarEstadoParaEditor, editarEscopoMembroComite } from "@/app/(app)/comite/actions";
import type { EscopoComite } from "@/lib/types";
import type { ProjetoDoEscopo } from "@/app/(app)/comite/tipos";

export interface DialogEditarEscopoProps {
  membroId: string;
  membroNome: string;
  aberto: boolean;
  onFechar: () => void;
}

type Estado = "idle" | "carregando" | "salvando" | "erro";

interface DadosDoEditor {
  escopo: EscopoComite;
  projetoIds: string[];
  daEquipe: ProjetoDoEscopo[];
  outros: ProjetoDoEscopo[];
}

export function DialogEditarEscopo({ membroId, membroNome, aberto, onFechar }: DialogEditarEscopoProps) {
  const router = useRouter();
  const [estado, setEstado] = React.useState<Estado>("idle");
  const [erroMsg, setErroMsg] = React.useState<string | null>(null);
  const [dados, setDados] = React.useState<DadosDoEditor | null>(null);

  // Carrega ao abrir o diálogo (cancel-flag anti-stale)
  React.useEffect(() => {
    if (!aberto) return;
    let cancelado = false;
    setEstado("carregando");
    setErroMsg(null);
    carregarEstadoParaEditor(membroId)
      .then((res) => {
        if (cancelado) return;
        if (!res.ok) {
          setErroMsg(res.message);
          setEstado("erro");
          return;
        }
        setDados({
          escopo: res.escopo,
          projetoIds: res.projetoIds,
          daEquipe: res.daEquipe,
          outros: res.outros,
        });
        setEstado("idle");
      })
      .catch((err) => {
        if (cancelado) return;
        console.error("[dialog-editar-escopo]", err);
        setErroMsg("Erro ao carregar dados.");
        setEstado("erro");
      });
    return () => {
      cancelado = true;
    };
  }, [aberto, membroId]);

  // Reseta ao fechar
  React.useEffect(() => {
    if (!aberto) {
      setDados(null);
      setEstado("idle");
      setErroMsg(null);
    }
  }, [aberto]);

  function handleChange(escopo: EscopoComite, projetoIds: string[]) {
    setDados((d) => (d ? { ...d, escopo, projetoIds } : d));
  }

  async function salvar() {
    if (!dados) return;
    setEstado("salvando");
    setErroMsg(null);
    const res = await editarEscopoMembroComite(membroId, dados.escopo, dados.projetoIds);
    if (!res.ok) {
      setErroMsg(res.message);
      setEstado("erro");
      return;
    }
    router.refresh();
    onFechar();
  }

  const podeSalvar =
    !!dados &&
    estado !== "carregando" &&
    estado !== "salvando" &&
    !(dados.escopo === "projetos" && dados.projetoIds.length === 0);

  // Resumo no rodapé
  const resumoRodape = !dados
    ? null
    : dados.escopo === "todos"
      ? { label: "Verá todos os projetos", tom: "neutro" as const }
      : dados.projetoIds.length === 0
        ? { label: "Escolha ao menos um projeto", tom: "aviso" as const }
        : {
            label: `${dados.projetoIds.length} projeto${dados.projetoIds.length > 1 ? "s" : ""} selecionado${dados.projetoIds.length > 1 ? "s" : ""}`,
            tom: "destaque" as const,
          };

  return (
    <Dialog open={aberto} onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <DialogContent className="flex h-[640px] max-h-[88vh] w-full max-w-lg flex-col gap-0 p-0">
        <DialogHeader className="flex-none border-b border-border/60 px-6 py-4">
          <DialogTitle className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-california-red/10">
              <Pencil className="h-3.5 w-3.5 text-california-red" />
            </span>
            Escopo de {membroNome}
          </DialogTitle>
          <DialogDescription className="pl-[38px]">
            Escolha em quais projetos este membro pode ver e decidir pedidos.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-6 pb-4 pt-4">
          {estado === "carregando" && (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border/60 bg-muted/20 p-6">
              <p className="text-sm text-muted-foreground">Carregando…</p>
            </div>
          )}
          {estado === "erro" && !dados && (
            <div className="rounded-lg border border-california-red/20 bg-california-red/5 p-3">
              <p className="text-sm text-california-red">{erroMsg ?? "Erro ao carregar dados."}</p>
            </div>
          )}
          {dados && (
            <EditorEscopoMembro
              escopo={dados.escopo}
              projetoIds={dados.projetoIds}
              daEquipe={dados.daEquipe}
              outros={dados.outros}
              onChange={handleChange}
            />
          )}
          {estado === "erro" && dados && erroMsg && (
            <div className="mt-3 flex-none rounded-lg border border-california-red/20 bg-california-red/5 px-3 py-2">
              <p className="text-sm text-california-red">{erroMsg}</p>
            </div>
          )}
        </div>

        <div className="flex flex-none items-center justify-between gap-3 border-t border-border/60 bg-muted/20 px-6 py-3">
          <div className="flex-1 text-xs">
            {resumoRodape && (
              <span
                className={
                  resumoRodape.tom === "destaque"
                    ? "inline-flex items-center rounded-full bg-california-red/10 px-2.5 py-1 font-semibold text-california-red"
                    : resumoRodape.tom === "aviso"
                      ? "inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-700"
                      : "inline-flex items-center rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground"
                }
              >
                {resumoRodape.label}
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onFechar}
              disabled={estado === "salvando"}
              className="rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvar}
              disabled={!podeSalvar}
              className="rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red-hover disabled:opacity-50"
            >
              {estado === "salvando" ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
