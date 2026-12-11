"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { solicitarAdicaoDependente } from "@/app/(app)/rh/beneficios/solicitacoes/actions";
import type { BeneficioTipo, DpsPessoaPayload } from "@/lib/types";
import { onlyDigits, isValidCpf } from "@/lib/utils";
import { useRascunhoDps } from "./_dps/use-rascunho-dps";
import { type PessoaDps } from "./_dps/painel-dps";
import { validarDpsPessoa } from "./_dps/accordion-pessoa-dps";
import {
  PassoDependentes,
  type DependenteExistente,
  type DependenteNovoForm,
  gerarKey,
} from "./_passos-solicitacao/passo-dependentes";
import { PassoDps } from "./_passos-solicitacao/passo-dps";

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type VinculoAlvo = {
  id: string;
  beneficio_id: string;
  beneficio_nome: string;
  beneficio_operadora: string;
  beneficio_tipo: BeneficioTipo;
  exige_dps: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
  vinculo: VinculoAlvo;
  dependentesExistentes: DependenteExistente[];
  colaboradorId: string;
};

// ---------------------------------------------------------------------------
// Helper interno (mesma shape do solicitar-beneficio-modal)
// ---------------------------------------------------------------------------

function defaultDpsPessoa(
  tipo: "titular" | "dependente",
  sbdIndex: number | null,
): DpsPessoaPayload {
  return {
    pessoa_tipo: tipo,
    sbd_index: sbdIndex,
    altura_cm: 0,
    peso_kg: 0,
    respondeu_tudo_nao: true,
    respostas: {},
    detalhes: {},
    veracidade_aceita: false,
  };
}

// ---------------------------------------------------------------------------
// AdicionarDependenteModal
// ---------------------------------------------------------------------------

export function AdicionarDependenteModal({
  open,
  onClose,
  vinculo,
  dependentesExistentes,
  colaboradorId,
}: Props) {
  const router = useRouter();

  const totalPassos = vinculo.exige_dps ? 2 : 1;

  const [step, setStep] = React.useState<1 | 2>(1);
  const [observacao, setObservacao] = React.useState("");
  const [dependentesExistentesSelecionados, setDependentesExistentesSelecionados] =
    React.useState<Set<string>>(new Set());
  const [dependentesNovos, setDependentesNovos] = React.useState<DependenteNovoForm[]>([]);
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  const [dpsState, setDpsState] = React.useState<Record<string, DpsPessoaPayload>>({});
  const rascunho = useRascunhoDps({ beneficioId: vinculo.beneficio_id, colaboradorId });

  // Reset ao abrir
  React.useEffect(() => {
    if (open) {
      setStep(1);
      setObservacao("");
      setDependentesExistentesSelecionados(new Set());
      setDependentesNovos([]);
      setEnviando(false);
      setErro(null);
      // Carrega rascunho de DPS salvo
      if (vinculo.exige_dps) {
        const salvo = rascunho.carregar();
        setDpsState(salvo ?? {});
      } else {
        setDpsState({});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Debounce salvar rascunho
  React.useEffect(() => {
    if (Object.keys(dpsState).length > 0) {
      rascunho.salvar(dpsState);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dpsState]);

  React.useEffect(() => {
    const cancel = rascunho.cancelarDebounce;
    return () => { cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Handlers ---
  function toggleDependenteExistente(id: string) {
    setDependentesExistentesSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function adicionarNovo() {
    setDependentesNovos((prev) => [
      ...prev,
      { _key: gerarKey(), nome: "", cpf: "", data_nascimento: "", parentesco: "filho_a" },
    ]);
  }

  function removerNovo(key: string) {
    setDependentesNovos((prev) => prev.filter((d) => d._key !== key));
  }

  function atualizarNovo(key: string, campo: Partial<Omit<DependenteNovoForm, "_key">>) {
    setDependentesNovos((prev) =>
      prev.map((d) => (d._key === key ? { ...d, ...campo } : d)),
    );
  }

  // --- Validações dos novos ---
  function validarDependentesNovos(): string | null {
    for (const dep of dependentesNovos) {
      if (!dep.nome.trim() || dep.nome.trim().length < 2) {
        return "Nome do dependente deve ter pelo menos 2 caracteres.";
      }
      if (!dep.data_nascimento) {
        return "Data de nascimento é obrigatória para cada dependente novo.";
      }
      if (!dep.parentesco) {
        return "Parentesco é obrigatório para cada dependente novo.";
      }
      const cpfLimpo = onlyDigits(dep.cpf);
      if (cpfLimpo.length !== 11) {
        return "CPF do dependente deve ter 11 dígitos.";
      }
      if (!isValidCpf(cpfLimpo)) {
        return "CPF inválido: verifique os dígitos verificadores.";
      }
    }
    return null;
  }

  const temPeloMenosUmDependente =
    dependentesExistentesSelecionados.size > 0 || dependentesNovos.length > 0;

  const erroValidacaoNovos = validarDependentesNovos();
  const podeAvancarDeps = temPeloMenosUmDependente && erroValidacaoNovos === null;

  // --- Pessoas pro passo DPS ---
  // Nesse fluxo o titular NÃO entra — só os deps que vão entrar no plano.
  const pessoasDps: PessoaDps[] = React.useMemo(() => {
    if (!vinculo.exige_dps) return [];
    const lista: PessoaDps[] = [];
    let idx = 0;
    for (const id of Array.from(dependentesExistentesSelecionados)) {
      const dep = dependentesExistentes.find((d) => d.id === id);
      if (dep) {
        lista.push({
          chave: `dep-existente-${id}`,
          tipo: "dependente",
          nome: dep.nome,
          sbd_index: idx,
        });
        idx++;
      }
    }
    dependentesNovos.forEach((dep, i) => {
      lista.push({
        chave: `dep-novo-${i}`,
        tipo: "dependente",
        nome: dep.nome.trim() || `Dependente ${i + 1}`,
        sbd_index: idx,
      });
      idx++;
    });
    return lista;
  }, [
    vinculo.exige_dps,
    dependentesExistentesSelecionados,
    dependentesExistentes,
    dependentesNovos,
  ]);

  // Garantir entradas default em dpsState
  React.useEffect(() => {
    if (!vinculo.exige_dps || pessoasDps.length === 0) return;
    setDpsState((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const p of pessoasDps) {
        if (!next[p.chave]) {
          next[p.chave] = defaultDpsPessoa(p.tipo, p.sbd_index);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [pessoasDps, vinculo.exige_dps]);

  const todasDpsCompletas = React.useMemo(() => {
    if (!vinculo.exige_dps) return true;
    return pessoasDps.every((p) => {
      const v = dpsState[p.chave];
      return v ? validarDpsPessoa(v) : false;
    });
  }, [pessoasDps, dpsState, vinculo.exige_dps]);

  // --- Submit ---
  async function handleEnviar() {
    setErro(null);
    if (!temPeloMenosUmDependente) {
      setErro("Selecione ou cadastre pelo menos um dependente.");
      return;
    }
    const errValidacao = validarDependentesNovos();
    if (errValidacao) {
      setErro(errValidacao);
      return;
    }

    setEnviando(true);
    try {
      const dependentesPayload = [
        ...Array.from(dependentesExistentesSelecionados).map((id) => ({
          dependente_id: id,
        })),
        ...dependentesNovos.map((d) => ({
          nome: d.nome.trim(),
          cpf: onlyDigits(d.cpf),
          data_nascimento: d.data_nascimento,
          parentesco: d.parentesco,
        })),
      ];

      let dpsPayload: DpsPessoaPayload[] | undefined;
      if (vinculo.exige_dps) {
        // Titular não entra; só os deps, na ordem de sbd_index
        const ordenadas = [...pessoasDps].sort(
          (a, b) => (a.sbd_index ?? 0) - (b.sbd_index ?? 0),
        );
        dpsPayload = ordenadas.map((p) => dpsState[p.chave]);
      }

      const res = await solicitarAdicaoDependente({
        colaborador_beneficio_id: vinculo.id,
        observacao: observacao.trim() || undefined,
        dependentes: dependentesPayload,
        ...(dpsPayload ? { dps: dpsPayload } : {}),
      });

      if (res.ok) {
        rascunho.limpar();
        onClose();
        router.refresh();
      } else {
        setErro(res.message);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-hidden p-0">
        <div className="flex flex-col h-[640px]">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-border shrink-0">
            <DialogTitle>Adicionar dependente</DialogTitle>
            <DialogDescription>
              Plano:{" "}
              <span className="font-medium text-foreground">
                {vinculo.beneficio_operadora} — {vinculo.beneficio_nome}
              </span>
              {vinculo.exige_dps &&
                " · Preencha a Declaração de Saúde de cada dependente."}
            </DialogDescription>
            <nav aria-label="Passos" className="mt-3 flex items-center gap-2">
              <StepChip
                label="Dependentes"
                numero={1}
                atual={step === 1}
                concluido={step > 1}
              />
              {totalPassos === 2 && (
                <>
                  <div className="h-px flex-1 bg-border" />
                  <StepChip
                    label="Saúde"
                    numero={2}
                    atual={step === 2}
                    concluido={false}
                  />
                </>
              )}
            </nav>
          </DialogHeader>

          <div className="flex-1 overflow-auto px-6 py-4">
            {step === 1 ? (
              <div className="space-y-5">
                <PassoDependentes
                  dependentesExistentes={dependentesExistentes}
                  incluirDependentes={true}
                  onIncluirChange={() => {
                    /* fluxo adicionar-dependente: sempre true, não muda */
                  }}
                  dependentesExistentesSelecionados={dependentesExistentesSelecionados}
                  onToggleDependenteExistente={toggleDependenteExistente}
                  dependentesNovos={dependentesNovos}
                  onAdicionarNovo={adicionarNovo}
                  onRemoverNovo={removerNovo}
                  onAtualizarNovo={atualizarNovo}
                  esconderRadioSoTitular
                />
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-foreground">
                    Observação para o RH{" "}
                    <span className="font-normal text-muted-foreground">
                      (opcional)
                    </span>
                  </label>
                  <textarea
                    value={observacao}
                    onChange={(e) => setObservacao(e.target.value)}
                    maxLength={500}
                    rows={2}
                    placeholder="Alguma informação extra sobre esta inclusão…"
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20 resize-none"
                  />
                  <p className="mt-1 text-right text-[11px] text-muted-foreground">
                    {observacao.length}/500
                  </p>
                </div>
              </div>
            ) : (
              <PassoDps
                pessoasDps={pessoasDps}
                dpsState={dpsState}
                onDpsChange={setDpsState}
              />
            )}

            {erro && (
              <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {erro}
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-border px-6 py-4 flex justify-between gap-2">
            {step === 1 ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted"
                >
                  Cancelar
                </button>
                {vinculo.exige_dps ? (
                  <button
                    type="button"
                    disabled={!podeAvancarDeps || enviando}
                    onClick={() => { setErro(null); setStep(2); }}
                    className="rounded-md bg-california-red px-4 py-2 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Próximo
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!podeAvancarDeps || enviando}
                    onClick={handleEnviar}
                    className="rounded-md bg-california-red px-4 py-2 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {enviando ? "Enviando…" : "Enviar solicitação"}
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => { setErro(null); setStep(1); }}
                  className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={enviando || !todasDpsCompletas}
                  onClick={handleEnviar}
                  className="rounded-md bg-california-red px-4 py-2 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {enviando ? "Enviando…" : "Enviar solicitação"}
                </button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// StepChip (duplicado do solicitar-beneficio-modal — refatorar em futuro)
// ---------------------------------------------------------------------------

function StepChip({
  label,
  numero,
  atual,
  concluido,
}: {
  label: string;
  numero: number;
  atual: boolean;
  concluido: boolean;
}) {
  return (
    <div
      aria-current={atual ? "step" : undefined}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
        atual
          ? "bg-california-red/10 text-california-red ring-1 ring-california-red/30"
          : concluido
          ? "bg-emerald-50 text-emerald-700"
          : "text-muted-foreground"
      }`}
    >
      <span
        className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
          atual
            ? "bg-california-red text-white"
            : concluido
            ? "bg-emerald-500 text-white"
            : "bg-muted text-muted-foreground"
        }`}
      >
        {numero}
      </span>
      {label}
    </div>
  );
}
