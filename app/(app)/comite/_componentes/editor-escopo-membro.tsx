"use client";

// Componente controlado de edição de escopo de membro do Comitê (decisão 306).
// Sem chamadas ao banco, sem router — apenas props e onChange. O pai decide o
// que fazer com os valores emitidos (adicionar ou editar).
import * as React from "react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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
    <li className="flex items-center gap-2.5 py-1.5">
      <Checkbox
        id={checkId}
        checked={marcado}
        onCheckedChange={(v) => onToggle(Boolean(v))}
        className="rounded"
        aria-label={texto}
      />
      <Label htmlFor={checkId} className="cursor-pointer text-sm font-normal leading-snug">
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

  const outrosFiltrados = React.useMemo(() => {
    if (!buscaDebounced.trim()) return outros;
    const termo = normalizar(buscaDebounced);
    return outros.filter((p) => normalizar(p.nome).includes(termo) || normalizar(p.codigo).includes(termo));
  }, [outros, buscaDebounced]);

  function trocarEscopo(valor: string) {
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

  return (
    <div className="space-y-4">
      {/* Radio: escopo */}
      <RadioGroup
        value={escopo}
        onValueChange={trocarEscopo}
        aria-label="Escopo de decisão do membro"
        className="gap-2"
      >
        <div className="flex items-center gap-2.5">
          <RadioGroupItem value="todos" id="escopo-todos" />
          <Label htmlFor="escopo-todos" className="cursor-pointer text-sm font-medium">
            Em todos os projetos
          </Label>
        </div>
        <div className="flex items-center gap-2.5">
          <RadioGroupItem value="projetos" id="escopo-projetos" />
          <Label htmlFor="escopo-projetos" className="cursor-pointer text-sm font-medium">
            Em projetos específicos
          </Label>
        </div>
      </RadioGroup>

      {/* Seções de projetos — só visíveis quando escopo === 'projetos' */}
      {escopo === "projetos" && (
        <div className="space-y-5 border-t border-border/70 pt-4">
          {/* Da Equipe dele */}
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Da Equipe dele ({daEquipe.length})
              </span>
              {daEquipe.length > 0 && (
                <span className="flex items-center gap-1 text-xs">
                  <button
                    type="button"
                    onClick={marcarTodosEquipe}
                    className="font-medium text-california-red hover:underline"
                    aria-label="Marcar todos os projetos da Equipe"
                  >
                    [todos]
                  </button>
                  <button
                    type="button"
                    onClick={desmarcarTodosEquipe}
                    className="font-medium text-california-red hover:underline"
                    aria-label="Desmarcar todos os projetos da Equipe"
                  >
                    [nenhum]
                  </button>
                </span>
              )}
            </div>

            {daEquipe.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Esse usuário não faz parte da Equipe de nenhum projeto ainda.
              </p>
            ) : (
              <ul className={cn("space-y-0 pl-0.5")}>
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

          {/* Outros projetos — oculta quando vazio */}
          {outros.length > 0 && (
            <div>
              <div className="mb-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Outros projetos
                </span>
              </div>
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar projeto…"
                aria-label="Buscar projeto"
                className="mb-3 h-8 w-full rounded-lg border border-border bg-white px-3 text-sm placeholder:text-muted-foreground focus:border-california-red focus:outline-none"
              />
              {outrosFiltrados.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum projeto encontrado.</p>
              ) : (
                <ul className="space-y-0 pl-0.5">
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
