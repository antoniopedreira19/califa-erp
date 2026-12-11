"use client";

// Diálogo de edição de escopo de membro do Comitê (decisão 306).
// Carrega o estado atual sob demanda (ao abrir), renderiza o EditorEscopoMembro
// com estado local e salva via Server Action.
import * as React from "react";
import { useRouter } from "next/navigation";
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

  // Carrega ao abrir o diálogo (cancel-flag anti-stale: mesma lógica de dialog-adicionar-membro)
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

  return (
    <Dialog open={aberto} onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <DialogContent className="flex h-[640px] max-h-[85vh] w-full max-w-lg flex-col gap-0 overflow-hidden">
        <DialogHeader className="flex-none pb-4">
          <DialogTitle>Escopo de {membroNome}</DialogTitle>
          <DialogDescription>
            Escolha em quais projetos este membro pode ver e decidir pedidos de Aprovações.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {estado === "carregando" && (
            <p className="text-sm text-muted-foreground">Carregando…</p>
          )}
          {estado === "erro" && !dados && (
            <p className="text-sm text-california-red">{erroMsg ?? "Erro ao carregar dados."}</p>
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
            <p className="mt-3 flex-none text-sm text-california-red">{erroMsg}</p>
          )}
        </div>

        <div className="flex flex-none justify-end gap-2 border-t border-border/50 pt-4">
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
            disabled={!dados || estado === "carregando" || estado === "salvando"}
            className="rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red-hover disabled:opacity-50"
          >
            {estado === "salvando" ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
