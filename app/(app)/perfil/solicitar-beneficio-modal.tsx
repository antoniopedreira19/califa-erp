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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { solicitarBeneficio } from "@/app/(app)/rh/beneficios/solicitacoes/actions";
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

export type { DependenteExistente } from "./_passos-solicitacao/passo-dependentes";

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type BeneficioDisponivel = {
  id: string;
  nome: string;
  operadora: string;
  tipo: BeneficioTipo;
  exige_dps?: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
  beneficiosDisponiveis: BeneficioDisponivel[];
  dependentesExistentes: DependenteExistente[];
  colaboradorNome: string;
  colaboradorId: string;
};

// ---------------------------------------------------------------------------
// Helpers locais
// ---------------------------------------------------------------------------

const TIPO_LABEL: Record<BeneficioTipo, string> = {
  saude: "Saúde",
  dental: "Odontológico",
};

// ---------------------------------------------------------------------------
// Componente principal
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

export function SolicitarBeneficioModal({
  open,
  onClose,
  beneficiosDisponiveis,
  dependentesExistentes,
  colaboradorNome,
  colaboradorId,
}: Props) {
  const router = useRouter();

  // --- Estado do wizard ---
  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [beneficioId, setBeneficioId] = React.useState<string | null>(null);
  const [observacao, setObservacao] = React.useState("");
  const [incluirDependentes, setIncluirDependentes] = React.useState(false);
  const [dependentesExistentesSelecionados, setDependentesExistentesSelecionados] =
    React.useState<Set<string>>(new Set());
  const [dependentesNovos, setDependentesNovos] = React.useState<DependenteNovoForm[]>([]);
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  // --- Estado DPS ---
  const [dpsState, setDpsState] = React.useState<Record<string, DpsPessoaPayload>>({});
  const rascunho = useRascunhoDps({ beneficioId, colaboradorId });

  // Flag: plano escolhido exige DPS?
  const beneficioExigeDps = React.useMemo(
    () => beneficiosDisponiveis.find((b) => b.id === beneficioId)?.exige_dps ?? false,
    [beneficioId, beneficiosDisponiveis],
  );

  const totalPassos = beneficioExigeDps ? 3 : 2;

  // Reset ao fechar/abrir
  React.useEffect(() => {
    if (open) {
      setStep(1);
      setBeneficioId(null);
      setObservacao("");
      setIncluirDependentes(false);
      setDependentesExistentesSelecionados(new Set());
      setDependentesNovos([]);
      setEnviando(false);
      setErro(null);
      setDpsState({});
    }
  }, [open]);

  // Carregar rascunho ao trocar benefício
  React.useEffect(() => {
    rascunho.cancelarDebounce(); // cancela timer pendente que capturaria state do plano anterior
    if (!beneficioId) {
      setDpsState({});
      return;
    }
    const salvo = rascunho.carregar();
    if (salvo) {
      setDpsState(salvo);
    } else {
      setDpsState({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beneficioId]);

  // Salvar rascunho com debounce ao mudar dpsState
  React.useEffect(() => {
    if (Object.keys(dpsState).length > 0) {
      rascunho.salvar(dpsState);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dpsState]);

  // Cancelar debounce pendente ao desmontar o modal.
  // Captura cancelarDebounce na montagem (mount-only) para não disparar
  // cleanup em cada render (cancelarDebounce referencia timerRef via closure,
  // então a referência capturada na montagem é suficiente).
  React.useEffect(() => {
    const cancel = rascunho.cancelarDebounce;
    return () => { cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Agrupamento por tipo ---
  const grupos = React.useMemo(() => {
    const mapa = new Map<BeneficioTipo, BeneficioDisponivel[]>();
    for (const b of beneficiosDisponiveis) {
      const lista = mapa.get(b.tipo) ?? [];
      lista.push(b);
      mapa.set(b.tipo, lista);
    }
    return mapa;
  }, [beneficiosDisponiveis]);

  // --- Validações ---
  const podeAvancar = beneficioId !== null;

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

  const erroValidacaoNovos = incluirDependentes ? validarDependentesNovos() : null;

  const podeEnviar =
    !enviando &&
    (!incluirDependentes ||
      (temPeloMenosUmDependente && erroValidacaoNovos === null));

  // --- Handlers de dependentes existentes ---
  function toggleDependenteExistente(id: string) {
    setDependentesExistentesSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // --- Handlers de dependentes novos ---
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

  // --- Pessoas para o passo 3 de DPS ---
  // Pessoas pro painel DPS. Ordem CRÍTICA: titular primeiro, depois deps existentes na ordem do Set,
  // depois deps novos na ordem do array. Mesmo pattern que `dependentesPayload` (abaixo) usa pra INSERT.
  const pessoasDps: PessoaDps[] = React.useMemo(() => {
    if (!beneficioExigeDps) return [];

    const lista: PessoaDps[] = [
      { chave: "titular", tipo: "titular", nome: colaboradorNome, sbd_index: null },
    ];

    if (incluirDependentes) {
      let idx = 0;
      // Deps existentes primeiro (mesma ordem usada no payload da action)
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
      // Deps novos depois
      dependentesNovos.forEach((dep, i) => {
        lista.push({
          chave: `dep-novo-${i}`,
          tipo: "dependente",
          nome: dep.nome.trim() || `Dependente ${i + 1}`,
          sbd_index: idx,
        });
        idx++;
      });
    }

    return lista;
  }, [
    beneficioExigeDps,
    colaboradorNome,
    incluirDependentes,
    dependentesExistentesSelecionados,
    dependentesExistentes,
    dependentesNovos,
  ]);

  // Garantir que pessoasDps tem entradas em dpsState quando o passo 3 estiver ativo
  React.useEffect(() => {
    if (!beneficioExigeDps || pessoasDps.length === 0) return;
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
  }, [pessoasDps, beneficioExigeDps]);

  // Botão "Enviar" do passo 3 só habilita quando todas as pessoas estão completas
  const todasDpsCompletas = React.useMemo(() => {
    if (!beneficioExigeDps) return true;
    return pessoasDps.every((p) => {
      const v = dpsState[p.chave];
      return v ? validarDpsPessoa(v) : false;
    });
  }, [pessoasDps, dpsState, beneficioExigeDps]);

  // --- Submit ---
  async function handleEnviar() {
    if (!beneficioId) return;
    setErro(null);

    if (incluirDependentes) {
      if (!temPeloMenosUmDependente) {
        setErro("Selecione ou cadastre pelo menos um dependente.");
        return;
      }
      const errValidacao = validarDependentesNovos();
      if (errValidacao) {
        setErro(errValidacao);
        return;
      }
    }

    setEnviando(true);
    try {
      // IMPORTANTE: `Array.from(dependentesExistentesSelecionados)` deve produzir a MESMA ordem usada
      // em `pessoasDps` (acima), pois a action backend usa essa ordem para mapear sbd_index → sbdIds[i].
      // O Set do React preserva insertion order, então ambas as iterações batem desde que o Set não seja
      // reconstruído em outra ordem (ex: hidratação de rascunho precisa preservar).
      const dependentesPayload = incluirDependentes
        ? [
            ...Array.from(dependentesExistentesSelecionados).map((id) => ({
              dependente_id: id,
            })),
            ...dependentesNovos.map((d) => ({
              nome: d.nome.trim(),
              cpf: onlyDigits(d.cpf),
              data_nascimento: d.data_nascimento,
              parentesco: d.parentesco,
            })),
          ]
        : [];

      // Montar payload DPS ordenado (titular primeiro, deps na ordem de sbd_index)
      let dpsPayload: DpsPessoaPayload[] | undefined;
      if (beneficioExigeDps) {
        const ordenadas = [...pessoasDps].sort((a, b) => {
          if (a.tipo === "titular") return -1;
          if (b.tipo === "titular") return 1;
          return (a.sbd_index ?? 0) - (b.sbd_index ?? 0);
        });
        dpsPayload = ordenadas.map((p) => dpsState[p.chave]);
      }

      const payload = {
        beneficio_id: beneficioId,
        observacao: observacao.trim() || undefined,
        dependentes: dependentesPayload,
        ...(dpsPayload ? { dps: dpsPayload } : {}),
      };

      const res = await solicitarBeneficio(payload);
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
          {/* Cabeçalho */}
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-border shrink-0">
            <DialogTitle>Solicitar benefício</DialogTitle>
            <DialogDescription>
              {totalPassos === 3
                ? "Escolha o plano, inclua dependentes e preencha a Declaração de Saúde."
                : "Escolha o plano e, se quiser, inclua dependentes."}
            </DialogDescription>
            {/* Indicador de passos */}
            <nav aria-label="Passos da solicitação" className="mt-3 flex items-center gap-2">
              <StepChip
                label="Plano"
                numero={1}
                atual={step === 1}
                concluido={step > 1}
              />
              <div className="h-px flex-1 bg-border" />
              <StepChip
                label="Dependentes"
                numero={2}
                atual={step === 2}
                concluido={step > 2}
              />
              {totalPassos === 3 && (
                <>
                  <div className="h-px flex-1 bg-border" />
                  <StepChip
                    label="Saúde"
                    numero={3}
                    atual={step === 3}
                    concluido={false}
                  />
                </>
              )}
            </nav>
          </DialogHeader>

          {/* Corpo com scroll */}
          <div className="flex-1 overflow-auto px-6 py-4">
            {step === 1 ? (
              <Passo1
                grupos={grupos}
                beneficioId={beneficioId}
                onBeneficioChange={setBeneficioId}
                observacao={observacao}
                onObservacaoChange={setObservacao}
              />
            ) : step === 2 ? (
              <PassoDependentes
                dependentesExistentes={dependentesExistentes}
                incluirDependentes={incluirDependentes}
                onIncluirChange={setIncluirDependentes}
                dependentesExistentesSelecionados={dependentesExistentesSelecionados}
                onToggleDependenteExistente={toggleDependenteExistente}
                dependentesNovos={dependentesNovos}
                onAdicionarNovo={adicionarNovo}
                onRemoverNovo={removerNovo}
                onAtualizarNovo={atualizarNovo}
              />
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

          {/* Rodapé fixo */}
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
                <button
                  type="button"
                  disabled={!podeAvancar}
                  onClick={() => setStep(2)}
                  className="rounded-md bg-california-red px-4 py-2 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Próximo
                </button>
              </>
            ) : step === 2 ? (
              <>
                <button
                  type="button"
                  onClick={() => { setErro(null); setStep(1); }}
                  className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted"
                >
                  Voltar
                </button>
                {beneficioExigeDps ? (
                  <button
                    type="button"
                    disabled={!podeEnviar}
                    onClick={() => { setErro(null); setStep(3); }}
                    className="rounded-md bg-california-red px-4 py-2 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Próximo
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!podeEnviar}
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
                  onClick={() => { setErro(null); setStep(2); }}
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
// Chip de passo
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

// ---------------------------------------------------------------------------
// Passo 1 — Escolha do plano
// ---------------------------------------------------------------------------

function Passo1({
  grupos,
  beneficioId,
  onBeneficioChange,
  observacao,
  onObservacaoChange,
}: {
  grupos: Map<BeneficioTipo, BeneficioDisponivel[]>;
  beneficioId: string | null;
  onBeneficioChange: (id: string | null) => void;
  observacao: string;
  onObservacaoChange: (v: string) => void;
}) {
  const nenhum = grupos.size === 0;

  if (nenhum) {
    return (
      <div className="rounded-md border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
        Todos os planos disponíveis já estão ativos. Fale com o RH se quiser
        trocar de plano.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <label className="mb-1.5 block text-sm font-medium text-foreground">
          Plano <span className="text-destructive">*</span>
        </label>
        <Select
          value={beneficioId ?? ""}
          onValueChange={(v) => onBeneficioChange(v || null)}
        >
          <SelectTrigger className="h-10">
            <SelectValue placeholder="Selecione um plano" />
          </SelectTrigger>
          <SelectContent>
            {Array.from(grupos.entries()).map(([tipo, planos]) => (
              <SelectGroup key={tipo}>
                <SelectLabel>{TIPO_LABEL[tipo]}</SelectLabel>
                {planos.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.operadora} — {b.nome}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-medium text-foreground">
          Observação para o RH{" "}
          <span className="font-normal text-muted-foreground">(opcional)</span>
        </label>
        <textarea
          value={observacao}
          onChange={(e) => onObservacaoChange(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder="Alguma informação extra para o RH sobre esta solicitação…"
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20 resize-none"
        />
        <p className="mt-1 text-right text-[11px] text-muted-foreground">
          {observacao.length}/500
        </p>
      </div>
    </div>
  );
}
