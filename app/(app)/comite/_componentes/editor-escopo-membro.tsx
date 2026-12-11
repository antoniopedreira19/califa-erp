"use client";

// Componente controlado de edição de escopo de membro do Comitê (decisão 306).
// Sem chamadas ao banco, sem router — apenas props e onChange. O pai decide o
// que fazer com os valores emitidos (adicionar ou editar).
import * as React from "react";
import { Check, FolderOpen, Globe, Search, Users } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { EscopoComite } from "@/lib/types";
import type { ProjetoDoEscopo } from "@/app/(app)/comite/tipos";

export interface EditorEscopoMembroProps {
  escopo: EscopoComite;
  projetoIds: string[];
  daEquipe: ProjetoDoEscopo[];
  outros: ProjetoDoEscopo[];
  onChange: (escopo: EscopoComite, projetoIds: string[]) => void;
}

/** Deduplicação sem Set spread, compatível com target es2015. */
function unique(ids: string[]): string[] {
  const seen = new Set<string>();
  return ids.filter((id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** Remove acentos para comparação case-insensitive. */
function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function useDebounce(value: string, ms: number): string {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

/** Tile clicável para a escolha de escopo — substitui o radio raso. */
function TileEscopo({
  icon: Icon,
  titulo,
  descricao,
  ativo,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  titulo: string;
  descricao: string;
  ativo: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={cn(
        "group relative flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-all",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-california-red/40",
        ativo
          ? "border-california-red bg-california-red/5 shadow-sm"
          : "border-border bg-white hover:border-border/60 hover:bg-muted/40",
      )}
    >
      <div className="flex w-full items-center justify-between">
        <div
          className={cn(
            "rounded-lg p-1.5 transition-colors",
            ativo ? "bg-california-red/10 text-california-red" : "bg-muted text-muted-foreground",
          )}
        >
          <Icon className="h-4 w-4" />
        </div>
        {ativo && (
          <div className="flex h-5 w-5 items-center justify-center rounded-full bg-california-red text-white">
            <Check className="h-3 w-3" />
          </div>
        )}
      </div>
      <p className={cn("text-sm font-semibold leading-tight", ativo ? "text-foreground" : "text-foreground/90")}>
        {titulo}
      </p>
      <p className="text-[11.5px] leading-snug text-muted-foreground">{descricao}</p>
    </button>
  );
}

function LinhaComCheckbox({
  id,
  texto,
  marcado,
  onToggle,
}: {
  id: string;
  texto: string;
  marcado: boolean;
  onToggle: (marcado: boolean) => void;
}) {
  const checkId = `escopo-projeto-${id}`;
  return (
    <li
      className={cn(
        "flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors",
        marcado ? "bg-california-red/5" : "hover:bg-muted/50",
      )}
    >
      <Checkbox
        id={checkId}
        checked={marcado}
        onCheckedChange={(v) => onToggle(Boolean(v))}
        className="rounded"
        aria-label={texto}
      />
      <Label htmlFor={checkId} className="flex-1 cursor-pointer text-sm font-normal leading-snug">
        {texto}
      </Label>
    </li>
  );
}

export function EditorEscopoMembro({ escopo, projetoIds, daEquipe, outros, onChange }: EditorEscopoMembroProps) {
  const [busca, setBusca] = React.useState("");
  const buscaDebounced = useDebounce(busca, 250);

  const daEquipeIds = React.useMemo(() => new Set(daEquipe.map((p) => p.id)), [daEquipe]);
  const projetoIdsDeOutros = React.useMemo(
    () => projetoIds.filter((id) => !daEquipeIds.has(id)),
    [projetoIds, daEquipeIds],
  );
  const marcadosDaEquipe = React.useMemo(
    () => projetoIds.filter((id) => daEquipeIds.has(id)).length,
    [projetoIds, daEquipeIds],
  );

  const outrosFiltrados = React.useMemo(() => {
    if (!buscaDebounced.trim()) return outros;
    const termo = normalizar(buscaDebounced);
    return outros.filter((p) => normalizar(p.nome).includes(termo) || normalizar(p.codigo).includes(termo));
  }, [outros, buscaDebounced]);

  function trocarEscopo(valor: EscopoComite) {
    if (valor === "todos") {
      onChange("todos", []);
    } else {
      // Pré-marca a Equipe quando muda para 'projetos'
      onChange("projetos", daEquipe.map((p) => p.id));
    }
  }

  function toggleProjeto(id: string, marcado: boolean) {
    if (marcado) {
      onChange("projetos", unique([...projetoIds, id]));
    } else {
      onChange("projetos", projetoIds.filter((x) => x !== id));
    }
  }

  function marcarTodosEquipe() {
    onChange("projetos", unique([...daEquipe.map((p) => p.id), ...projetoIdsDeOutros]));
  }

  function desmarcarTodosEquipe() {
    onChange("projetos", projetoIds.filter((id) => !daEquipeIds.has(id)));
  }

  const totalEscopo = escopo === "projetos" && projetoIds.length > 0
    ? `${projetoIds.length} escolhido${projetoIds.length > 1 ? "s" : ""}`
    : "Escolha uma lista de projetos.";

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-hidden">
      {/* Escopo como tiles clicáveis */}
      <div className="flex-none">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Onde decide
        </p>
        <div
          role="radiogroup"
          aria-label="Escopo de decisão do membro"
          className="grid grid-cols-2 gap-2"
        >
          <TileEscopo
            icon={Globe}
            titulo="Em todos os projetos"
            descricao="Vê e decide pedidos de qualquer projeto do tenant."
            ativo={escopo === "todos"}
            onClick={() => trocarEscopo("todos")}
          />
          <TileEscopo
            icon={FolderOpen}
            titulo="Em projetos específicos"
            descricao={totalEscopo}
            ativo={escopo === "projetos"}
            onClick={() => trocarEscopo("projetos")}
          />
        </div>
      </div>

      {/* Painel de resumo quando 'todos' */}
      {escopo === "todos" && (
        <div className="flex-none rounded-xl border border-border/60 bg-muted/30 p-4">
          <div className="flex items-start gap-3">
            <div className="flex-none rounded-lg bg-california-red/10 p-2">
              <Globe className="h-4 w-4 text-california-red" />
            </div>
            <div>
              <p className="text-sm font-semibold">Sem restrição de projeto</p>
              <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                Este membro verá a caixa inteira do Comitê e poderá decidir qualquer pedido,
                de qualquer projeto do tenant.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Seções de projetos — só visíveis quando escopo === 'projetos' */}
      {escopo === "projetos" && (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
          {/* Da Equipe dele */}
          <div className="flex min-h-0 flex-none flex-col">
            <div className="mb-2 flex flex-none items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Da equipe dele
                </span>
                <span className="rounded-full bg-muted px-1.5 text-[10px] font-semibold text-muted-foreground">
                  {marcadosDaEquipe}/{daEquipe.length}
                </span>
              </div>
              {daEquipe.length > 0 && (
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={marcarTodosEquipe}
                    className="font-semibold text-california-red hover:underline focus:outline-none"
                    aria-label="Marcar todos os projetos da Equipe"
                  >
                    Marcar todos
                  </button>
                  <span className="text-muted-foreground/40">·</span>
                  <button
                    type="button"
                    onClick={desmarcarTodosEquipe}
                    className="font-medium text-muted-foreground hover:text-foreground hover:underline focus:outline-none"
                    aria-label="Desmarcar todos os projetos da Equipe"
                  >
                    Limpar
                  </button>
                </div>
              )}
            </div>

            {daEquipe.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
                Este usuário ainda não está na Equipe de nenhum projeto.
                Escolha projetos em &ldquo;Outros projetos&rdquo; abaixo.
              </p>
            ) : (
              <ul className="max-h-40 space-y-0.5 overflow-y-auto rounded-lg border border-border/60 bg-white/60 p-1">
                {daEquipe.map((p) => (
                  <LinhaComCheckbox
                    key={p.id}
                    id={p.id}
                    texto={`${p.codigo} — ${p.nome}`}
                    marcado={projetoIds.includes(p.id)}
                    onToggle={(marcado) => toggleProjeto(p.id, marcado)}
                  />
                ))}
              </ul>
            )}
          </div>

          {/* Outros projetos */}
          {outros.length > 0 && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="mb-2 flex flex-none items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <FolderOpen className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Outros projetos
                  </span>
                </div>
                {projetoIdsDeOutros.length > 0 && (
                  <span className="rounded-full bg-california-red/10 px-2 text-[10px] font-semibold text-california-red">
                    {projetoIdsDeOutros.length} escolhido{projetoIdsDeOutros.length > 1 ? "s" : ""}
                  </span>
                )}
              </div>
              <div className="relative mb-2 flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por nome ou código…"
                  aria-label="Buscar projeto"
                  className="h-9 w-full rounded-lg border border-border bg-white pl-9 pr-3 text-sm placeholder:text-muted-foreground focus:border-california-red focus:outline-none focus:ring-2 focus:ring-california-red/20"
                />
              </div>
              {outrosFiltrados.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border/60 bg-muted/20 p-4">
                  <p className="text-xs text-muted-foreground">Nenhum projeto encontrado.</p>
                </div>
              ) : (
                <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto rounded-lg border border-border/60 bg-white/60 p-1">
                  {outrosFiltrados.map((p) => (
                    <LinhaComCheckbox
                      key={p.id}
                      id={p.id}
                      texto={`${p.codigo} — ${p.nome}`}
                      marcado={projetoIds.includes(p.id)}
                      onToggle={(marcado) => toggleProjeto(p.id, marcado)}
                    />
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
