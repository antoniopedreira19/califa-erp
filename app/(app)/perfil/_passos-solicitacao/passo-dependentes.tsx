"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { formatCpf } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Tipos públicos compartilhados entre modais de solicitação
// ---------------------------------------------------------------------------

export type DependenteExistente = {
  id: string;
  nome: string;
  parentesco: string | null;
  data_nascimento: string | null;
  ativo: boolean;
  data_fim: string | null;
  /**
   * Ids de `colaborador_beneficio` em que o dep já está incluído ativo.
   * Usado pelo modal "adicionar dependente" pra filtrar da lista os deps
   * que já estão no vínculo-alvo. Opcional por backwards-compat; quando
   * omitido, o modal trata como "não está em nenhum plano".
   */
  planos_incluidos_ids?: string[];
};

export type DependenteNovoForm = {
  _key: string;
  nome: string;
  cpf: string;
  data_nascimento: string;
  parentesco: string;
};

// ---------------------------------------------------------------------------
// Helpers exportados (usados também em pontos de validação dos modais)
// ---------------------------------------------------------------------------

const PARENTESCOS = [
  { value: "conjuge", label: "Cônjuge" },
  { value: "filho_a", label: "Filho(a)" },
  { value: "pai_mae", label: "Pai/Mãe" },
  { value: "outro", label: "Outro" },
];

export function calcularIdade(dataNasc: string | null): string {
  if (!dataNasc) return "—";
  const nasc = new Date(dataNasc + "T00:00:00");
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) {
    idade--;
  }
  return `${idade} anos`;
}

export function formatarParentesco(parentesco: string | null): string {
  if (!parentesco) return "—";
  const mapa: Record<string, string> = {
    conjuge: "Cônjuge",
    filho: "Filho",
    filha: "Filha",
    filho_a: "Filho(a)",
    pai: "Pai",
    mae: "Mãe",
    pai_mae: "Pai/Mãe",
    irmao: "Irmão",
    irma: "Irmã",
    outro: "Outro",
  };
  return mapa[parentesco] ?? parentesco;
}

export function gerarKey(): string {
  return Math.random().toString(36).slice(2, 9);
}

// ---------------------------------------------------------------------------
// PassoDependentes
// ---------------------------------------------------------------------------
//
// Reusado por dois modais:
// 1) solicitar-beneficio-modal (plano novo): usuário escolhe "Só eu" ou
//    "Incluir dependentes" via radio. `esconderRadioSoTitular=false`.
// 2) adicionar-dependente-modal (plano existente): incluir dep é o motivo
//    do fluxo — radio é omitido e a seção de deps aparece sempre.
//    `esconderRadioSoTitular=true`.

export function PassoDependentes({
  dependentesExistentes,
  incluirDependentes,
  onIncluirChange,
  dependentesExistentesSelecionados,
  onToggleDependenteExistente,
  dependentesNovos,
  onAdicionarNovo,
  onRemoverNovo,
  onAtualizarNovo,
  esconderRadioSoTitular = false,
}: {
  dependentesExistentes: DependenteExistente[];
  incluirDependentes: boolean;
  onIncluirChange: (v: boolean) => void;
  dependentesExistentesSelecionados: Set<string>;
  onToggleDependenteExistente: (id: string) => void;
  dependentesNovos: DependenteNovoForm[];
  onAdicionarNovo: () => void;
  onRemoverNovo: (key: string) => void;
  onAtualizarNovo: (
    key: string,
    campo: Partial<Omit<DependenteNovoForm, "_key">>,
  ) => void;
  esconderRadioSoTitular?: boolean;
}) {
  // No fluxo "adicionar dependente em plano existente" a UI sempre renderiza
  // a seção de deps, independente do estado do pai. No fluxo original, só
  // quando `incluirDependentes=true`.
  const mostrarSecaoDeps = esconderRadioSoTitular ? true : incluirDependentes;

  return (
    <div className="space-y-5">
      {!esconderRadioSoTitular && (
        <div>
          <p className="mb-2 text-sm font-medium text-foreground">
            Quem entrará no plano?
          </p>
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-md border border-border px-4 py-3 hover:bg-muted/30 transition-colors">
              <input
                type="radio"
                name="incluir_dependentes"
                checked={!incluirDependentes}
                onChange={() => onIncluirChange(false)}
                className="accent-california-red"
              />
              <div>
                <p className="text-sm font-medium text-foreground">
                  Só eu (titular)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Apenas você será incluído no plano.
                </p>
              </div>
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-md border border-border px-4 py-3 hover:bg-muted/30 transition-colors">
              <input
                type="radio"
                name="incluir_dependentes"
                checked={incluirDependentes}
                onChange={() => onIncluirChange(true)}
                className="accent-california-red"
              />
              <div>
                <p className="text-sm font-medium text-foreground">
                  Incluir dependentes
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Adicionar cônjuge, filhos ou outros dependentes ao plano.
                </p>
              </div>
            </label>
          </div>
        </div>
      )}

      {mostrarSecaoDeps && (
        <div className="space-y-4">
          {dependentesExistentes.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Dependentes cadastrados
              </p>
              <div className="space-y-2 rounded-md border border-border bg-background p-3">
                {dependentesExistentes.map((dep) => {
                  const inativo = !dep.ativo || dep.data_fim !== null;
                  const marcado = dependentesExistentesSelecionados.has(dep.id);
                  return (
                    <label
                      key={dep.id}
                      className="flex cursor-pointer items-start gap-3 rounded px-2 py-1.5 hover:bg-muted/30 transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={marcado}
                        onChange={() => onToggleDependenteExistente(dep.id)}
                        className="mt-0.5 h-4 w-4 accent-california-red shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {dep.nome}
                          </span>
                          {inativo && (
                            <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Inativo — será reincluído
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {formatarParentesco(dep.parentesco)} ·{" "}
                          {calcularIdade(dep.data_nascimento)}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {dependentesNovos.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Novos dependentes
              </p>
              {dependentesNovos.map((dep) => (
                <FormNovoDependente
                  key={dep._key}
                  dep={dep}
                  onAtualizar={(campo) => onAtualizarNovo(dep._key, campo)}
                  onRemover={() => onRemoverNovo(dep._key)}
                />
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={onAdicionarNovo}
            className="flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground hover:border-california-red/40 hover:text-california-red transition-colors"
          >
            <Plus className="h-4 w-4" />
            Cadastrar novo dependente
          </button>

          {mostrarSecaoDeps &&
            !dependentesExistentesSelecionados.size &&
            !dependentesNovos.length && (
              <p className="text-xs text-destructive">
                {esconderRadioSoTitular
                  ? "Selecione ou cadastre pelo menos um dependente para prosseguir."
                  : "Selecione ou cadastre pelo menos um dependente, ou escolha \"Só eu (titular)\"."}
              </p>
            )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mini-form de dependente novo (interno)
// ---------------------------------------------------------------------------

function FormNovoDependente({
  dep,
  onAtualizar,
  onRemover,
}: {
  dep: DependenteNovoForm;
  onAtualizar: (campo: Partial<Omit<DependenteNovoForm, "_key">>) => void;
  onRemover: () => void;
}) {
  return (
    <div className="rounded-md border border-border bg-muted/10 p-3 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-foreground">
          Novo dependente
        </p>
        <button
          type="button"
          onClick={onRemover}
          aria-label="Remover dependente"
          className="rounded p-1 text-muted-foreground hover:text-destructive hover:bg-muted transition-colors"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">
            Nome completo <span className="text-destructive">*</span>
          </label>
          <input
            type="text"
            value={dep.nome}
            onChange={(e) => onAtualizar({ nome: e.target.value })}
            maxLength={200}
            placeholder="Nome do dependente"
            className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">
            CPF <span className="text-destructive">*</span>
          </label>
          <input
            type="text"
            inputMode="numeric"
            value={dep.cpf}
            onChange={(e) => onAtualizar({ cpf: formatCpf(e.target.value) })}
            placeholder="000.000.000-00"
            className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">
            Parentesco <span className="text-destructive">*</span>
          </label>
          <Select
            value={dep.parentesco}
            onValueChange={(v) => onAtualizar({ parentesco: v })}
          >
            <SelectTrigger className="h-9">
              <SelectValue placeholder="Parentesco" />
            </SelectTrigger>
            <SelectContent>
              {PARENTESCOS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">
            Data de nascimento <span className="text-destructive">*</span>
          </label>
          <DatePicker
            name={`data_nasc_${dep._key}`}
            value={dep.data_nascimento}
            placeholder="dd/mm/aaaa"
            comSeletorAnoMes
            fromYear={1920}
            toYear={new Date().getFullYear()}
            dateDisabled={(d) => d > new Date()}
            onDateChange={(d) =>
              onAtualizar({
                data_nascimento: d ? d.toISOString().slice(0, 10) : "",
              })
            }
          />
        </div>
      </div>
    </div>
  );
}
