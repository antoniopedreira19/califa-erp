"use client";

// Diálogo de adição de membro ao Comitê de Aprovações com escopo por projetos
// (decisão 306). Seletor de usuário + EditorEscopoMembro + chamada direta a
// adicionarMembroDoComite. Segue o padrão visual de dialog-editar-escopo.tsx.
import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Combobox } from "@/components/ui/combobox";
import { EditorEscopoMembro } from "@/app/(app)/comite/_componentes/editor-escopo-membro";
import {
  adicionarMembroDoComite,
  carregarProjetosParaEscopoDoUsuario,
} from "@/app/(app)/comite/actions";
import type { EscopoComite } from "@/lib/types";
import type { ProjetoDoEscopo, UsuarioParaComite } from "@/app/(app)/comite/tipos";

export interface DialogAdicionarMembroProps {
  usuariosDisponiveis: UsuarioParaComite[];
  aberto: boolean;
  onFechar: () => void;
}

type Estado = "idle" | "carregando" | "salvando" | "erro";

interface DadosProjetos {
  daEquipe: ProjetoDoEscopo[];
  outros: ProjetoDoEscopo[];
}

export function DialogAdicionarMembro({
  usuariosDisponiveis,
  aberto,
  onFechar,
}: DialogAdicionarMembroProps) {
  const router = useRouter();
  const [estado, setEstado] = React.useState<Estado>("idle");
  const [erroMsg, setErroMsg] = React.useState<string | null>(null);

  // Seleção de usuário
  const [userId, setUserId] = React.useState<string | null>(null);

  // Estado do editor de escopo
  const [escopo, setEscopo] = React.useState<EscopoComite>("todos");
  const [projetoIds, setProjetoIds] = React.useState<string[]>([]);
  const [projetos, setProjetos] = React.useState<DadosProjetos | null>(null);

  // Reseta tudo ao fechar
  React.useEffect(() => {
    if (!aberto) {
      setUserId(null);
      setEscopo("todos");
      setProjetoIds([]);
      setProjetos(null);
      setEstado("idle");
      setErroMsg(null);
    }
  }, [aberto]);

  // Carrega projetos ao escolher usuário (com cancel flag anti-stale)
  React.useEffect(() => {
    if (!userId) {
      setProjetos(null);
      setEscopo("todos");
      setProjetoIds([]);
      return;
    }
    let cancelado = false;
    setEstado("carregando");
    setErroMsg(null);
    setProjetos(null);
    setEscopo("todos");
    setProjetoIds([]);

    carregarProjetosParaEscopoDoUsuario(userId).then((res) => {
      if (cancelado) return;
      if (!res.ok) {
        setErroMsg(res.message);
        setEstado("erro");
        return;
      }
      setProjetos({ daEquipe: res.daEquipe, outros: res.outros });
      setEstado("idle");
    });

    return () => {
      cancelado = true;
    };
  }, [userId]);

  function handleChange(novoEscopo: EscopoComite, novosIds: string[]) {
    setEscopo(novoEscopo);
    setProjetoIds(novosIds);
  }

  const podeSalvar =
    !!userId &&
    estado !== "carregando" &&
    estado !== "salvando" &&
    projetos !== null &&
    !(escopo === "projetos" && projetoIds.length === 0);

  async function adicionar() {
    if (!userId || !podeSalvar) return;
    setEstado("salvando");
    setErroMsg(null);
    const res = await adicionarMembroDoComite(userId, escopo, projetoIds);
    if (!res.ok) {
      setErroMsg(res.message);
      setEstado("erro");
      return;
    }
    router.refresh();
    onFechar();
  }

  const itensCombobox = usuariosDisponiveis.map((u) => ({ value: u.id, label: u.nome }));

  return (
    <Dialog open={aberto} onOpenChange={(open) => { if (!open) onFechar(); }}>
      <DialogContent className="flex h-[640px] max-h-[85vh] w-full max-w-lg flex-col gap-0 overflow-hidden">
        <DialogHeader className="flex-none pb-4">
          <DialogTitle>Adicionar membro</DialogTitle>
          <DialogDescription>
            Escolha quem entra em Aprovações e em quais projetos ele pode ver e decidir pedidos.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
          {/* Seletor de usuário — fixo */}
          <div className="flex-none">
            <label className="mb-1.5 block text-sm font-medium">Usuário</label>
            <Combobox
              items={itensCombobox}
              value={userId}
              onChange={setUserId}
              placeholder="Escolha um usuário"
              buscaPlaceholder="Buscar usuário"
              ariaLabel="Usuário para Aprovações"
              className="h-9 w-full"
            />
          </div>

          {/* Editor de escopo — ocupa o restante; a lista de projetos rola por dentro */}
          {userId && (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {estado === "carregando" && (
                <p className="text-sm text-muted-foreground">Carregando projetos…</p>
              )}
              {estado === "erro" && !projetos && (
                <p className="text-sm text-california-red">{erroMsg ?? "Erro ao carregar projetos."}</p>
              )}
              {projetos && (
                <EditorEscopoMembro
                  escopo={escopo}
                  projetoIds={projetoIds}
                  daEquipe={projetos.daEquipe}
                  outros={projetos.outros}
                  onChange={handleChange}
                />
              )}
            </div>
          )}

          {/* Erro inline após tentativa de salvar */}
          {estado === "erro" && projetos && erroMsg && (
            <p className="flex-none text-sm text-california-red">{erroMsg}</p>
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
            onClick={adicionar}
            disabled={!podeSalvar}
            className="rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red-hover disabled:opacity-50"
          >
            {estado === "salvando" ? "Adicionando…" : "Adicionar"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
