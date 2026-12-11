"use client";

// Diálogo de adição de membro ao Comitê de Aprovações com escopo por projetos
// (decisão 306). Seletor de usuário + EditorEscopoMembro + chamada direta a
// adicionarMembroDoComite. Segue o padrão visual de dialog-editar-escopo.tsx.
import * as React from "react";
import { useRouter } from "next/navigation";
import { User, UserPlus } from "lucide-react";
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
  const usuarioEscolhido = userId ? usuariosDisponiveis.find((u) => u.id === userId) : null;

  // Mensagem do rodapé: resumo do que vai acontecer ao salvar.
  const resumoRodape =
    !userId
      ? null
      : escopo === "todos"
        ? { label: "Verá todos os projetos", tom: "neutro" as const }
        : projetoIds.length === 0
          ? { label: "Escolha ao menos um projeto", tom: "aviso" as const }
          : {
              label: `${projetoIds.length} projeto${projetoIds.length > 1 ? "s" : ""} selecionado${projetoIds.length > 1 ? "s" : ""}`,
              tom: "destaque" as const,
            };

  return (
    <Dialog open={aberto} onOpenChange={(open) => { if (!open) onFechar(); }}>
      <DialogContent className="flex h-[640px] max-h-[88vh] w-full max-w-lg flex-col gap-0 p-0">
        <DialogHeader className="flex-none border-b border-border/60 px-6 py-4">
          <DialogTitle className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-california-red/10">
              <UserPlus className="h-3.5 w-3.5 text-california-red" />
            </span>
            Adicionar membro
          </DialogTitle>
          <DialogDescription className="pl-[38px]">
            Escolha quem entra em Aprovações e em quais projetos ele decide.
          </DialogDescription>
        </DialogHeader>

        {/* Seletor de usuário — fica FORA da área de overflow, pra não cortar o ring de foco. */}
        <div className="flex-none px-6 pt-4">
          <label
            htmlFor="combo-usuario"
            className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
          >
            <User className="h-3 w-3" /> Usuário
          </label>
          <Combobox
            id="combo-usuario"
            items={itensCombobox}
            value={userId}
            onChange={setUserId}
            placeholder="Escolha um usuário"
            buscaPlaceholder="Buscar usuário"
            ariaLabel="Usuário para Aprovações"
            className="h-10 w-full"
          />
        </div>

        {/* Área que pode scrollar — padding interno, overflow controlado. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-6 pb-4 pt-4">
          {/* Empty state: usuário ainda não escolhido */}
          {!userId && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border/60 bg-muted/20 p-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-california-red/10">
                <UserPlus className="h-5 w-5 text-california-red/70" />
              </div>
              <div className="max-w-[280px]">
                <p className="text-sm font-semibold">Comece escolhendo um usuário</p>
                <p className="mt-1 text-xs leading-snug text-muted-foreground">
                  Depois, você define se ele decide em todos os projetos do tenant ou
                  só nos projetos que você selecionar.
                </p>
              </div>
            </div>
          )}

          {/* Usuário escolhido: mostra o editor (ou estados de loading/erro) */}
          {userId && (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Faixa de identificação do usuário escolhido */}
              {usuarioEscolhido && (
                <div className="mb-4 flex flex-none items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2">
                  <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-california-red text-xs font-semibold text-white">
                    {usuarioEscolhido.nome
                      .split(" ")
                      .map((p) => p[0])
                      .filter(Boolean)
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()}
                  </span>
                  <span className="truncate text-sm font-medium">{usuarioEscolhido.nome}</span>
                </div>
              )}

              {estado === "carregando" && (
                <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border/60 bg-muted/20 p-6">
                  <p className="text-sm text-muted-foreground">Carregando projetos…</p>
                </div>
              )}
              {estado === "erro" && !projetos && (
                <div className="rounded-lg border border-california-red/20 bg-california-red/5 p-3">
                  <p className="text-sm text-california-red">{erroMsg ?? "Erro ao carregar projetos."}</p>
                </div>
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
            <div className="mt-3 flex-none rounded-lg border border-california-red/20 bg-california-red/5 px-3 py-2">
              <p className="text-sm text-california-red">{erroMsg}</p>
            </div>
          )}
        </div>

        {/* Rodapé: resumo + ações. Grudado embaixo com sombra sutil. */}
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
              onClick={adicionar}
              disabled={!podeSalvar}
              className="rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red-hover disabled:opacity-50"
            >
              {estado === "salvando" ? "Adicionando…" : "Adicionar"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
