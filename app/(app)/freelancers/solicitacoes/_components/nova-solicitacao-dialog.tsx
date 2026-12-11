"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { addDays, addMonths, format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Plus,
  Loader2,
  AlertCircle,
  UserPlus,
  X,
  Lock,
  UserX,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MaskedInput } from "@/components/ui/masked-input";
import { MoneyInput } from "@/components/ui/money-input";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox, COMBOBOX_COMO_SELECT } from "@/components/ui/combobox";
import { cn, formatCurrency, onlyDigits, isValidCpf } from "@/lib/utils";
import type {
  FreelancerCargo,
  TipoFreelancerContrato,
} from "@/lib/types";
import { JobPicker, type JobItem } from "../../_components/job-picker";
import { CargoPicker } from "../../_components/cargo-picker";
import { HistoricoContratosFreela } from "../../_components/historico-contratos-freela";
import { criarSolicitacao } from "../actions";

interface FreelancerPreTravado {
  id: string;
  nome: string;
  cpf: string | null;
}

interface Props {
  jobs: JobItem[];
  cargos: FreelancerCargo[];
  freelancer?: FreelancerPreTravado | null;
  defaultOpen?: boolean;
  iniciarRevisandoHistorico?: boolean;
  onClose?: () => void;
  trigger?: React.ReactNode;
}

type FieldErrors = Record<string, string[]>;
type Modo = "preenchendo" | "revisando_historico";
type DuracaoUnidade = "meses" | "dias";

const TIPO_OPCOES = [
  { value: "mensal", label: "Mensal" },
  { value: "diarias", label: "Diárias" },
];

const DURACAO_UNIDADE_OPCOES = [
  { value: "meses", label: "meses" },
  { value: "dias", label: "dias" },
];

function isoDate(d: Date | null): string {
  if (!d) return "";
  return format(d, "yyyy-MM-dd");
}

/**
 * Calcula data_termino a partir de data_inicio + duração (N meses ou N dias).
 * Ex.: 21/10/2026 + 2 meses → 21/12/2026. Retorna "" quando entrada inválida.
 */
function calcularDataTermino(
  dataInicio: string,
  qtd: string,
  unidade: DuracaoUnidade,
): string {
  const n = Number(qtd);
  if (!dataInicio || !Number.isFinite(n) || n <= 0) return "";
  try {
    const base = parseISO(dataInicio);
    const fim = unidade === "meses" ? addMonths(base, n) : addDays(base, n);
    return format(fim, "yyyy-MM-dd");
  } catch {
    return "";
  }
}

/** Separa um "Nome completo" (que pode vir pré-travado) em primeiro + resto. */
function splitNome(nome: string): { primeiro: string; resto: string } {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return { primeiro: "", resto: "" };
  if (partes.length === 1) return { primeiro: partes[0], resto: "" };
  return { primeiro: partes[0], resto: partes.slice(1).join(" ") };
}

export function NovaSolicitacaoDialog({
  jobs,
  cargos,
  freelancer: freelancerInicial = null,
  defaultOpen = false,
  iniciarRevisandoHistorico = false,
  onClose,
  trigger,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = React.useState(defaultOpen);
  const [pending, startTransition] = React.useTransition();
  const [erroGeral, setErroGeral] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});

  const [modo, setModo] = React.useState<Modo>(
    iniciarRevisandoHistorico && freelancerInicial
      ? "revisando_historico"
      : "preenchendo",
  );
  const [freelaSelecionado, setFreelaSelecionado] =
    React.useState<FreelancerPreTravado | null>(freelancerInicial);

  // Form state
  const nomeInicial = React.useMemo(
    () => splitNome(freelancerInicial?.nome ?? ""),
    [freelancerInicial],
  );
  const [nome, setNome] = React.useState(nomeInicial.primeiro);
  const [sobrenome, setSobrenome] = React.useState(nomeInicial.resto);
  const [cpfFreela, setCpfFreela] = React.useState(
    freelancerInicial?.cpf ?? "",
  );
  const [cargo, setCargo] = React.useState<string | null>(null);
  const [jobId, setJobId] = React.useState<string | null>(null);
  const [valor, setValor] = React.useState<number | null>(null);
  const [tipo, setTipo] = React.useState<TipoFreelancerContrato>("mensal");
  const [dataInicio, setDataInicio] = React.useState("");
  const [duracaoQtd, setDuracaoQtd] = React.useState("");
  const [duracaoUnidade, setDuracaoUnidade] =
    React.useState<DuracaoUnidade>("meses");
  const [observacoes, setObservacoes] = React.useState("");

  const dataTerminoCalculada = calcularDataTermino(
    dataInicio,
    duracaoQtd,
    duracaoUnidade,
  );

  const [buscandoCpf, setBuscandoCpf] = React.useState(false);
  const travado = !!freelaSelecionado;

  function reset() {
    const i = splitNome(freelancerInicial?.nome ?? "");
    setNome(i.primeiro);
    setSobrenome(i.resto);
    setCpfFreela(freelancerInicial?.cpf ?? "");
    setJobId(null);
    setCargo(null);
    setTipo("mensal");
    setValor(null);
    setDataInicio("");
    setDuracaoQtd("");
    setDuracaoUnidade("meses");
    setObservacoes("");
    setErroGeral(null);
    setFieldErrors({});
    setFreelaSelecionado(freelancerInicial);
    setModo(
      iniciarRevisandoHistorico && freelancerInicial
        ? "revisando_historico"
        : "preenchendo",
    );
  }

  function fechar() {
    setOpen(false);
    reset();
    onClose?.();
  }

  // Freela pré-travado via modal "Buscar freelancer" chega com cpf=null —
  // a view `freelancers_lookup` esconde PII por LGPD. Busca o CPF pela RPC
  // simétrica (freelancer_cpf_por_id) assim que o dialog abre, pra popular
  // o header do histórico E destravar o submit (schema exige 11 dígitos).
  React.useEffect(() => {
    if (!open) return;
    if (!freelaSelecionado) return;
    if (freelaSelecionado.cpf) return;

    let cancelado = false;
    (async () => {
      try {
        const r = await fetch(
          `/api/freelancers/cpf-por-id?id=${freelaSelecionado.id}`,
        );
        if (!r.ok) return;
        const body = (await r.json()) as { cpf: string | null };
        if (cancelado || !body.cpf) return;
        setFreelaSelecionado((f) => (f ? { ...f, cpf: body.cpf } : f));
        setCpfFreela(body.cpf);
      } catch {
        // silencioso — se falhar, o form abre com CPF vazio igual a antes
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [open, freelaSelecionado]);

  // Debounce CPF: assim que fica válido, consulta backend. Se existe, troca
  // pra modo revisando_historico.
  React.useEffect(() => {
    if (!open) return;
    if (freelaSelecionado) return;
    const digits = onlyDigits(cpfFreela);
    if (digits.length !== 11 || !isValidCpf(digits)) return;

    let cancelado = false;
    setBuscandoCpf(true);
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(
          `/api/freelancers/buscar-por-cpf?cpf=${digits}`,
        );
        if (!r.ok) return;
        const body = (await r.json()) as {
          encontrado: { id: string; nome_social: string } | null;
        };
        if (cancelado) return;
        if (body.encontrado) {
          setFreelaSelecionado({
            id: body.encontrado.id,
            nome: body.encontrado.nome_social,
            cpf: digits,
          });
          setModo("revisando_historico");
        }
      } catch {
        // silencioso
      } finally {
        if (!cancelado) setBuscandoCpf(false);
      }
    }, 400);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [cpfFreela, open, freelaSelecionado]);

  function voltarDoHistorico() {
    if (iniciarRevisandoHistorico) {
      fechar();
      return;
    }
    // Caminho B: solta o freela e volta ao form.
    setFreelaSelecionado(null);
    setCpfFreela("");
    setNome("");
    setSobrenome("");
    setModo("preenchendo");
  }

  function prosseguirDoHistorico() {
    setModo("preenchendo");
  }

  function trocarFreela() {
    setFreelaSelecionado(null);
    setNome("");
    setSobrenome("");
    setCpfFreela("");
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErroGeral(null);
    setFieldErrors({});

    // Validações client-side
    // CPF e sempre obrigatorio — nao tem excecao de "freela travado": se o
    // freela cadastrado nao tem CPF (legado), o GP tem que preencher aqui.
    // Fallback: se o MaskedInput ainda não remontou com o CPF populado
    // pela RPC (race do fluxo pill), usa o do state do freela selecionado.
    const cpfDigits = onlyDigits(cpfFreela || freelaSelecionado?.cpf || "");
    if (cpfDigits.length !== 11 || !isValidCpf(cpfDigits)) {
      setErroGeral("CPF é obrigatório e deve ser válido.");
      return;
    }
    if (!travado) {
      if (!nome.trim() || !sobrenome.trim()) {
        setErroGeral("Preencha nome e sobrenome.");
        return;
      }
    }
    if (!jobId) {
      setErroGeral("Selecione um job.");
      return;
    }
    if (!cargo) {
      setErroGeral("Selecione um cargo.");
      return;
    }
    if (!valor || valor <= 0) {
      setErroGeral("Informe um valor válido.");
      return;
    }
    if (!dataInicio) {
      setErroGeral("Informe a data de início.");
      return;
    }
    if (!dataTerminoCalculada) {
      setErroGeral(
        tipo === "mensal"
          ? "Informe a duração em meses."
          : tipo === "diarias"
            ? "Informe a duração em dias."
            : "Informe a duração.",
      );
      return;
    }

    const nomeFinal = travado
      ? freelaSelecionado!.nome
      : `${nome.trim()} ${sobrenome.trim()}`.trim();

    const fd = new FormData();
    fd.set("nome_freela", nomeFinal);
    fd.set("cpf_freela", cpfDigits);
    // Se o form já identificou um freela cadastrado (via busca por CPF ou
    // pré-travado pelo perfil), envia o id explícito — evita que a
    // solicitação apareça como "contratação" na lista. O trigger do banco
    // cobre o caso de alguém pular essa linha.
    if (freelaSelecionado?.id) {
      fd.set("freelancer_id", freelaSelecionado.id);
    }
    fd.set("job_id", jobId);
    const jobEscolhido = jobs.find((j) => j.id === jobId);
    fd.set(
      "job_origem",
      jobEscolhido?.origem === "interno" ? "interno" : "producao",
    );
    fd.set("cargo", cargo);
    fd.set("tipo", tipo);
    fd.set("valor", String(valor));
    fd.set("data_inicio", dataInicio);
    fd.set("data_termino", dataTerminoCalculada);
    fd.set("observacoes", observacoes);

    startTransition(async () => {
      const r = await criarSolicitacao(fd);
      if (!r.ok) {
        setErroGeral(r.message);
        if (r.fieldErrors) setFieldErrors(r.fieldErrors);
        return;
      }
      fechar();
      router.refresh();
    });
  }

  const dialogTrigger =
    trigger !== undefined
      ? trigger
      : !defaultOpen && (
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-california-red-hover transition-colors"
          >
            <Plus className="h-4 w-4" />
            Nova solicitação
          </button>
        );

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          reset();
          onClose?.();
        }
      }}
    >
      {dialogTrigger && <DialogTrigger asChild>{dialogTrigger}</DialogTrigger>}
      <DialogContent className="max-w-2xl p-0 gap-0 overflow-hidden">
        {modo === "revisando_historico" && freelaSelecionado ? (
          <HistoricoContratosFreela
            freelancer={freelaSelecionado}
            onProsseguir={prosseguirDoHistorico}
            onVoltar={voltarDoHistorico}
            labelProsseguir="Prosseguir pra solicitação"
          />
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-border shrink-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-california-red flex items-center gap-1.5">
                <UserPlus className="h-3.5 w-3.5" />
                Nova solicitação
              </p>
              <h2 className="text-lg font-bold text-foreground mt-0.5">
                Solicitar contratação de freelancer
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {travado
                  ? "Freela já cadastrado — aprovação cria o contrato direto."
                  : "RH/Financeiro aprova antes de o link ser gerado para o freela."}
              </p>
            </div>

            {/* Banner "✓ Freela cadastrado selecionado" só faz sentido no fluxo
                em /solicitacoes com busca interna — ali ajuda a confirmar o que
                o user escolheu, e o botão "Trocar freela" vive junto. Quando o
                dialog vem pré-travado do perfil do próprio freela, o contexto
                já é óbvio e o banner vira ruído. */}
            {travado && freelancerInicial === null && (
              <div className="mx-6 mt-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 shrink-0">
                <p className="text-[11px] font-semibold text-emerald-900">
                  ✓ Freela cadastrado selecionado
                </p>
                <button
                  type="button"
                  onClick={trocarFreela}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:text-emerald-900"
                >
                  <UserX className="h-3 w-3" />
                  Trocar freela
                </button>
              </div>
            )}

            <div className="p-6 space-y-3 flex-1 overflow-y-auto min-h-0">
              {/* CPF obrigatório */}
              <Campo rotulo="CPF *" erro={fieldErrors.cpf_freela}>
                <div className="relative">
                  <MaskedInput
                    // Fluxo pill: dialog monta com cpf=null (LGPD), useEffect
                    // popula depois via RPC. MaskedInput é uncontrolled — só
                    // lê defaultValue na montagem. Força remontagem quando
                    // o CPF do freela travado chega tarde pra o input visual
                    // refletir o valor. Sem travado, a key não muda com o
                    // digitar e o input permanece controlando-se sozinho.
                    key={
                      travado
                        ? `trv-${freelaSelecionado?.cpf ?? ""}`
                        : "edit"
                    }
                    mask="cpf"
                    defaultValue={cpfFreela}
                    onDigitsChange={setCpfFreela}
                    disabled={pending || travado}
                    className={cn(travado && "bg-muted/40 pr-8")}
                  />
                  {travado && (
                    <Lock className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  )}
                  {buscandoCpf && !travado && (
                    <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground animate-spin" />
                  )}
                </div>
              </Campo>

              {/* Nome | Sobrenome */}
              <div className="grid grid-cols-2 gap-3">
                <Campo rotulo="Nome *">
                  <div className="relative">
                    <input
                      value={travado ? freelaSelecionado!.nome : nome}
                      onChange={(e) => setNome(e.target.value)}
                      disabled={pending}
                      readOnly={travado}
                      placeholder="Nome"
                      className={cn(
                        INPUT,
                        travado && "bg-muted/40 cursor-not-allowed pr-8",
                      )}
                    />
                    {travado && (
                      <Lock className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    )}
                  </div>
                </Campo>
                <Campo rotulo="Sobrenome *">
                  <div className="relative">
                    <input
                      value={travado ? "" : sobrenome}
                      onChange={(e) => setSobrenome(e.target.value)}
                      disabled={pending}
                      readOnly={travado}
                      placeholder={travado ? "—" : "Sobrenome"}
                      className={cn(
                        INPUT,
                        travado && "bg-muted/40 cursor-not-allowed pr-8",
                      )}
                    />
                    {travado && (
                      <Lock className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    )}
                  </div>
                </Campo>
              </div>

              {/* Cargo */}
              <Campo rotulo="Cargo *" erro={fieldErrors.cargo}>
                <CargoPicker
                  cargos={cargos}
                  value={cargo}
                  onChange={setCargo}
                  disabled={pending}
                />
              </Campo>

              {/* Linha A — Job | Tipo | Valor (unitário).
                  3 cols fixas e equilibradas. Tipo antes do Valor pro
                  rótulo do valor fazer sentido (diária vs mensal/total). */}
              <div className="grid grid-cols-[2fr_1fr_1fr] gap-3">
                <Campo rotulo="Job *" erro={fieldErrors.job_id}>
                  <JobPicker
                    jobs={jobs}
                    value={jobId}
                    onChange={setJobId}
                    disabled={pending}
                  />
                </Campo>
                <Campo rotulo="Tipo *">
                  <Combobox
                    items={TIPO_OPCOES}
                    value={tipo}
                    onChange={(v) => {
                      const novo = (v ?? "mensal") as TipoFreelancerContrato;
                      setTipo(novo);
                      // Mensal e diária têm unidade fixa (meses/dias) — força
                      // em qualquer troca pra garantir que o cálculo bate.
                      // Período preserva a escolha do usuário.
                      if (novo === "mensal") setDuracaoUnidade("meses");
                      else if (novo === "diarias") setDuracaoUnidade("dias");
                    }}
                    disabled={pending}
                    className={COMBOBOX_COMO_SELECT}
                  />
                </Campo>
                <Campo
                  rotulo={
                    tipo === "diarias"
                      ? "Valor da diária (R$) *"
                      : "Valor (R$) *"
                  }
                  erro={fieldErrors.valor}
                >
                  <MoneyInput
                    value={valor}
                    onValueChange={setValor}
                    disabled={pending}
                  />
                </Campo>
              </div>

              {/* Linha B — Início | Duração [| Valor total].
                  Valor total fica ao lado da Duração (não do valor da
                  diária) porque é o dia digitado aqui que alimenta o
                  cálculo — o usuário vê o total atualizando no mesmo
                  movimento visual. */}
              <div
                className={cn(
                  "grid gap-3",
                  tipo === "diarias" ? "grid-cols-3" : "grid-cols-2",
                )}
              >
                <Campo rotulo="Início *" erro={fieldErrors.data_inicio}>
                  <DatePicker
                    name="data_inicio"
                    defaultValue={dataInicio}
                    onDateChange={(d) => setDataInicio(isoDate(d))}
                    required
                    disabled={pending}
                  />
                </Campo>
                {/* Mensal e diária têm unidade fixa (meses e dias
                    respectivamente) — seletor só aparece em "período",
                    onde a escolha faz sentido. */}
                <Campo
                  rotulo={
                    tipo === "mensal"
                      ? "Duração (meses) *"
                      : tipo === "diarias"
                        ? "Duração (dias) *"
                        : "Duração *"
                  }
                  erro={fieldErrors.data_termino}
                >
                  <div className="flex gap-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      value={duracaoQtd}
                      onChange={(e) =>
                        setDuracaoQtd(e.target.value.replace(/\D/g, ""))
                      }
                      disabled={pending}
                      placeholder={tipo === "diarias" ? "Ex: 10" : "Ex: 2"}
                      className={cn(INPUT, "flex-1 tabular-nums")}
                    />
                    {tipo === "periodo" && (
                      <div className="w-[110px]">
                        <Combobox
                          items={DURACAO_UNIDADE_OPCOES}
                          value={duracaoUnidade}
                          onChange={(v) =>
                            setDuracaoUnidade((v ?? "meses") as DuracaoUnidade)
                          }
                          disabled={pending}
                          className={COMBOBOX_COMO_SELECT}
                        />
                      </div>
                    )}
                  </div>
                  {dataTerminoCalculada && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Término:{" "}
                      {format(parseISO(dataTerminoCalculada), "dd/MM/yyyy", {
                        locale: ptBR,
                      })}
                    </p>
                  )}
                </Campo>
                {tipo === "diarias" && (
                  <Campo rotulo="Valor total (R$)">
                    <div
                      className={cn(
                        INPUT,
                        "bg-muted/30 font-semibold text-foreground tabular-nums cursor-not-allowed select-none",
                      )}
                      aria-readonly="true"
                      title="Calculado automaticamente: valor da diária × quantidade de dias."
                    >
                      {valor &&
                      duracaoUnidade === "dias" &&
                      Number(duracaoQtd) > 0
                        ? formatCurrency(valor * Number(duracaoQtd))
                        : "—"}
                    </div>
                  </Campo>
                )}
              </div>

              {/* Observações */}
              <Campo rotulo="Observações para o RH" erro={fieldErrors.observacoes}>
                <textarea
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  rows={2}
                  disabled={pending}
                  maxLength={1000}
                  placeholder="Opcional"
                  className={cn(INPUT, "resize-none")}
                />
              </Campo>

              {erroGeral && (
                <div className="rounded-lg border border-california-red/30 bg-california-red/5 p-2.5 flex items-start gap-2">
                  <AlertCircle className="h-3.5 w-3.5 text-california-red shrink-0 mt-0.5" />
                  <p className="text-xs text-california-red font-medium">
                    {erroGeral}
                  </p>
                </div>
              )}
            </div>

            <div className="px-6 py-3 border-t border-border flex items-center justify-end gap-2 bg-muted/10 shrink-0">
              <button
                type="button"
                onClick={fechar}
                disabled={pending}
                className="rounded-lg border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted/40 disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-california-red text-white text-xs font-semibold px-4 py-2 hover:bg-california-red-hover transition-colors disabled:opacity-60"
              >
                {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Enviar solicitação
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

const INPUT =
  "w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-california-red/30 disabled:opacity-60";

function Campo({
  rotulo,
  erro,
  children,
}: {
  rotulo: string;
  erro?: string[];
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-foreground mb-1">
        {rotulo}
      </label>
      {children}
      {erro && erro.length > 0 && (
        <p className="text-[11px] text-california-red font-medium mt-1">
          {erro[0]}
        </p>
      )}
    </div>
  );
}
