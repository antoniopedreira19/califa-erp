"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Search,
  UserRound,
  HeartPulse,
  Smile,
  CircleSlash,
  ArrowLeft,
  Check,
  AlertTriangle,
  Loader2,
  CalendarDays,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { BeneficioCompleto } from "@/lib/queries/beneficios";
import type { BeneficioModoCusteio } from "@/lib/types";
import {
  calcularPreviewVinculo,
  modosDisponiveisParaBeneficio,
} from "@/lib/beneficios/calcular-preview";
import { criarVinculo } from "@/lib/actions/beneficios/vinculos";
import { obterDadosColaboradorParaVinculo } from "@/lib/actions/beneficios/adicionar-wizard";

const TIPO_LABEL: Record<string, string> = {
  pj: "PJ",
  mei: "MEI",
  clt_recibo: "CLT + Recibo",
  clt: "CLT",
  estagio: "Estagiário",
  socio: "Sócio",
};

const MODO_LABEL: Record<BeneficioModoCusteio, string> = {
  rateado: "Rateado",
  integral_empresa: "100% empresa",
  integral_empresa_com_upgrade: "Upgrade (empresa cobre base)",
};

const NOMES_MES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

export type ColaboradorPicker = {
  id: string;
  nome: string;
  tipo_contratacao: string;
  qtde_saude: number;
  qtde_dental: number;
};

type Aba = "sem" | "com" | "todos";

const formatarBrl = (n: number) =>
  n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });

/** Normaliza string pra busca sem acento (bate "italo" com "Ítalo"). */
function normalizar(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function BotaoAdicionarBeneficiario({
  colaboradores,
  catalogo,
  ano,
  mes,
}: {
  colaboradores: ColaboradorPicker[];
  catalogo: BeneficioCompleto[];
  ano: number;
  mes: number;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [step, setStep] = useState<"picker" | "configurar">("picker");
  const [colabEscolhido, setColabEscolhido] = useState<ColaboradorPicker | null>(
    null,
  );

  function abrir() {
    setStep("picker");
    setColabEscolhido(null);
    setAberto(true);
  }

  function voltar() {
    setStep("picker");
    setColabEscolhido(null);
  }

  function escolherColaborador(c: ColaboradorPicker) {
    setColabEscolhido(c);
    setStep("configurar");
  }

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-california-red px-3 text-sm font-medium text-white hover:bg-california-red/90"
      >
        <Plus className="h-4 w-4" />
        Adicionar Beneficiário
      </button>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="flex h-[720px] max-h-[90vh] w-[min(960px,95vw)] max-w-[960px] flex-col overflow-hidden p-0">
          {step === "picker" ? (
            <StepPicker
              colaboradores={colaboradores}
              ano={ano}
              mes={mes}
              onEscolher={escolherColaborador}
            />
          ) : (
            colabEscolhido && (
              <StepConfigurar
                colaborador={colabEscolhido}
                catalogo={catalogo}
                anoDefault={ano}
                mesDefault={mes}
                onVoltar={voltar}
                onCriado={(compAno, compMes) => {
                  setAberto(false);
                  // Navega pra tela do colaborador: mais rapido que refresh
                  // da lista principal (que faz 4+ queries pesadas).
                  const params = new URLSearchParams();
                  params.set("ano", String(compAno));
                  params.set("mes", String(compMes));
                  router.push(
                    `/rh/beneficios/colaborador/${colabEscolhido.id}?${params.toString()}`,
                  );
                }}
              />
            )
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// =========================================================================
// STEP 1: Picker de colaborador
// =========================================================================

function StepPicker({
  colaboradores,
  ano,
  mes,
  onEscolher,
}: {
  colaboradores: ColaboradorPicker[];
  ano: number;
  mes: number;
  onEscolher: (c: ColaboradorPicker) => void;
}) {
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<Aba>("sem");

  const totais = useMemo(() => {
    let sem = 0;
    let com = 0;
    for (const c of colaboradores) {
      const tem = c.qtde_saude + c.qtde_dental > 0;
      if (tem) com += 1;
      else sem += 1;
    }
    return { sem, com, todos: colaboradores.length };
  }, [colaboradores]);

  const filtrados = useMemo(() => {
    const termo = normalizar(busca.trim());
    return colaboradores.filter((c) => {
      const tem = c.qtde_saude + c.qtde_dental > 0;
      if (aba === "sem" && tem) return false;
      if (aba === "com" && !tem) return false;
      if (termo && !normalizar(c.nome).includes(termo)) return false;
      return true;
    });
  }, [busca, aba, colaboradores]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && filtrados.length > 0) {
      e.preventDefault();
      onEscolher(filtrados[0]);
    }
  }

  return (
    <>
      <DialogHeader className="border-b border-border px-6 py-4">
        <DialogTitle>Adicionar beneficiário</DialogTitle>
        <DialogDescription>
          Escolha um colaborador. Por padrão aparecem os que ainda não têm plano
          ativo na competência.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-1 flex-col gap-3 overflow-hidden px-6 py-4">
        <div className="flex items-center gap-1 rounded-lg bg-muted/40 p-1">
          <AbaBtn ativa={aba === "sem"} onClick={() => setAba("sem")} label="Sem benefícios" count={totais.sem} />
          <AbaBtn ativa={aba === "com"} onClick={() => setAba("com")} label="Com benefícios" count={totais.com} />
          <AbaBtn ativa={aba === "todos"} onClick={() => setAba("todos")} label="Todos" count={totais.todos} />
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            autoFocus
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Buscar por nome (sem acento funciona) — Enter abre o primeiro"
            className="h-10 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20"
          />
        </div>

        <div className="flex-1 overflow-y-auto rounded-md border border-border">
          {filtrados.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-4 py-10 text-center">
              <CircleSlash className="h-6 w-6 text-muted-foreground/50" />
              <p className="text-sm font-medium text-foreground">
                Nenhum colaborador encontrado
              </p>
              <p className="text-xs text-muted-foreground">
                {busca
                  ? "Tente outro termo ou troque a aba."
                  : aba === "sem"
                  ? "Todos os colaboradores ativos já têm plano."
                  : "Nenhum resultado nesta aba."}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {filtrados.map((c) => (
                <LinhaColaborador key={c.id} c={c} onClick={() => onEscolher(c)} />
              ))}
            </ul>
          )}
        </div>

        <p className="px-1 text-[11px] text-muted-foreground">
          {filtrados.length}{" "}
          {filtrados.length === 1 ? "colaborador" : "colaboradores"} ·
          competência {String(mes).padStart(2, "0")}/{ano}
        </p>
      </div>
    </>
  );
}

function AbaBtn({
  ativa, onClick, label, count,
}: {
  ativa: boolean; onClick: () => void; label: string; count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
        ativa ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
      <span
        className={`ml-1.5 inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums ${
          ativa ? "bg-california-red/10 text-california-red" : "bg-muted text-muted-foreground"
        }`}
      >
        {count}
      </span>
    </button>
  );
}

function LinhaColaborador({ c, onClick }: { c: ColaboradorPicker; onClick: () => void }) {
  const semBeneficio = c.qtde_saude + c.qtde_dental === 0;
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-muted/40"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
              semBeneficio ? "bg-muted/60 text-muted-foreground" : "bg-california-red/10 text-california-red"
            }`}
          >
            <UserRound className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium uppercase text-foreground">
              {c.nome}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {TIPO_LABEL[c.tipo_contratacao] ?? c.tipo_contratacao}
            </span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {semBeneficio ? (
            <span className="rounded-md bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Sem plano
            </span>
          ) : (
            <>
              {c.qtde_saude > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                  <HeartPulse className="h-3 w-3" />
                  {c.qtde_saude}
                </span>
              )}
              {c.qtde_dental > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                  <Smile className="h-3 w-3" />
                  {c.qtde_dental}
                </span>
              )}
            </>
          )}
        </span>
      </button>
    </li>
  );
}

// =========================================================================
// STEP 2: Configurar benefícios + competência + prévia
// =========================================================================

type SelecaoBeneficio = {
  beneficioId: string;
  modo: BeneficioModoCusteio;
};

function StepConfigurar({
  colaborador,
  catalogo,
  anoDefault,
  mesDefault,
  onVoltar,
  onCriado,
}: {
  colaborador: ColaboradorPicker;
  catalogo: BeneficioCompleto[];
  anoDefault: number;
  mesDefault: number;
  onVoltar: () => void;
  onCriado: (ano: number, mes: number) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [dataNascimento, setDataNascimento] = useState<string | null>(null);
  const [cpfOk, setCpfOk] = useState(false);
  const [competenciasBloqueadas, setCompetenciasBloqueadas] = useState<string[]>([]);
  const [erroInicial, setErroInicial] = useState<string | null>(null);

  const [selecoes, setSelecoes] = useState<SelecaoBeneficio[]>([]);
  const [compAno, setCompAno] = useState(anoDefault);
  const [compMes, setCompMes] = useState(mesDefault);
  const [erroCriar, setErroCriar] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    obterDadosColaboradorParaVinculo({ colaboradorId: colaborador.id })
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setErroInicial(res.message);
          return;
        }
        setDataNascimento(res.colaborador.data_nascimento);
        setCpfOk(!!res.colaborador.cpf);
        setCompetenciasBloqueadas(res.competencias_bloqueadas);
        if (!res.colaborador.data_nascimento || !res.colaborador.cpf) {
          setErroInicial(
            `Colaborador sem ${
              !res.colaborador.data_nascimento && !res.colaborador.cpf
                ? "CPF e data de nascimento"
                : !res.colaborador.data_nascimento
                ? "data de nascimento"
                : "CPF"
            } cadastrado. Edite o cadastro antes de vincular.`,
          );
        }
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [colaborador.id]);

  const competenciaStr = useMemo(
    () => `${compAno}-${String(compMes).padStart(2, "0")}`,
    [compAno, compMes],
  );
  const competenciaBloqueada = competenciasBloqueadas.includes(competenciaStr);

  function toggleBeneficio(beneficio: BeneficioCompleto) {
    setSelecoes((prev) => {
      const existe = prev.find((s) => s.beneficioId === beneficio.id);
      if (existe) {
        return prev.filter((s) => s.beneficioId !== beneficio.id);
      }
      return [
        ...prev,
        {
          beneficioId: beneficio.id,
          modo: modosDisponiveisParaBeneficio(beneficio)[0],
        },
      ];
    });
  }

  function mudarModo(beneficioId: string, modo: BeneficioModoCusteio) {
    setSelecoes((prev) =>
      prev.map((s) => (s.beneficioId === beneficioId ? { ...s, modo } : s)),
    );
  }

  const linhasPreview = useMemo(() => {
    return selecoes
      .map((s) => {
        const b = catalogo.find((x) => x.id === s.beneficioId);
        if (!b) return null;
        const preview = calcularPreviewVinculo({
          beneficio: b,
          catalogoCompleto: catalogo,
          modo: s.modo,
          dataNascimentoISO: dataNascimento,
          ano: compAno,
          mes: compMes,
        });
        return { beneficio: b, modo: s.modo, preview };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [selecoes, catalogo, dataNascimento, compAno, compMes]);

  const totais = useMemo(() => {
    let integral = 0;
    let empresa = 0;
    let colab = 0;
    let faltaDado = false;
    for (const l of linhasPreview) {
      if (!l.preview || l.preview.valorCheio === null) {
        faltaDado = true;
        continue;
      }
      integral += l.preview.valorCheio;
      empresa += l.preview.valorEmpresa ?? 0;
      colab += l.preview.valorColaborador ?? 0;
    }
    return { integral, empresa, colab, faltaDado };
  }, [linhasPreview]);

  function criar() {
    if (!dataNascimento || !cpfOk) return;
    if (competenciaBloqueada) {
      setErroCriar(
        "A folha PJ dessa competência já foi enviada. Escolha outra.",
      );
      return;
    }
    if (selecoes.length === 0) {
      setErroCriar("Escolha pelo menos um benefício.");
      return;
    }
    setErroCriar(null);
    start(async () => {
      const dataInicio = `${compAno}-${String(compMes).padStart(2, "0")}-01`;
      for (const s of selecoes) {
        const res = await criarVinculo({
          colaboradorId: colaborador.id,
          beneficioId: s.beneficioId,
          modoCusteio: s.modo,
          dataInicio,
          observacao: null,
        });
        if (!res.ok) {
          setErroCriar(res.message);
          return;
        }
      }
      onCriado(compAno, compMes);
    });
  }

  return (
    <>
      <DialogHeader className="border-b border-border px-6 py-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onVoltar}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-muted"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="flex-1 min-w-0">
            <DialogTitle className="truncate text-base">
              Benefícios de {colaborador.nome}
            </DialogTitle>
            <DialogDescription>
              Escolha um ou mais benefícios, o modo de custeio e a competência inicial.
            </DialogDescription>
          </div>
        </div>
      </DialogHeader>

      <div className="flex flex-1 overflow-hidden">
        {loading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Carregando dados do colaborador…
          </div>
        ) : erroInicial && !dataNascimento ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <AlertTriangle className="h-8 w-8 text-amber-500" />
            <p className="max-w-md text-sm text-foreground">{erroInicial}</p>
          </div>
        ) : (
          <>
            {/* Coluna esquerda: lista de benefícios */}
            <div className="flex w-[55%] flex-col gap-3 overflow-y-auto border-r border-border px-6 py-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Benefícios disponíveis
              </h3>
              <ul className="space-y-2">
                {catalogo.map((b) => {
                  const selecionado = selecoes.find((s) => s.beneficioId === b.id);
                  const modos = modosDisponiveisParaBeneficio(b);
                  return (
                    <li key={b.id}>
                      <div
                        className={`rounded-lg border p-3 transition-colors ${
                          selecionado
                            ? "border-california-red bg-california-red/5"
                            : "border-border bg-card hover:border-california-red/40"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleBeneficio(b)}
                          className="flex w-full items-start gap-3 text-left"
                        >
                          <div
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${
                              selecionado
                                ? "border-california-red bg-california-red text-white"
                                : "border-border bg-background"
                            }`}
                          >
                            {selecionado && <Check className="h-3.5 w-3.5" />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              {b.tipo === "saude" ? (
                                <HeartPulse className="h-3.5 w-3.5 text-sky-700" />
                              ) : (
                                <Smile className="h-3.5 w-3.5 text-rose-700" />
                              )}
                              <span className="text-sm font-medium text-foreground">
                                {b.nome}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              {b.operadora} ·{" "}
                              {b.modelo_preco === "flat"
                                ? "Valor único"
                                : "Faixa etária"}
                            </div>
                          </div>
                        </button>

                        {selecionado && modos.length > 1 && (
                          <div className="mt-3 pl-8">
                            <label className="mb-1 block text-[11px] font-medium text-foreground">
                              Modo de custeio
                            </label>
                            <Select
                              value={selecionado.modo}
                              onValueChange={(v) =>
                                mudarModo(b.id, v as BeneficioModoCusteio)
                              }
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {modos.map((m) => (
                                  <SelectItem key={m} value={m}>
                                    {MODO_LABEL[m]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Coluna direita: competência + prévia */}
            <div className="flex w-[45%] flex-col gap-4 overflow-y-auto bg-muted/20 px-6 py-4">
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Vigência inicial
                </h3>
                <SeletorCompetencia
                  ano={compAno}
                  mes={compMes}
                  bloqueadas={competenciasBloqueadas}
                  onChange={(a, m) => {
                    setCompAno(a);
                    setCompMes(m);
                  }}
                />
                {competenciaBloqueada && (
                  <div className="mt-2 flex items-start gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-800">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>Folha PJ dessa competência já foi enviada ao financeiro. Escolha outra.</span>
                  </div>
                )}
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Prévia do custo mensal
                </h3>
                {linhasPreview.length === 0 ? (
                  <div className="rounded-md border border-dashed border-border bg-background px-3 py-6 text-center text-xs text-muted-foreground">
                    Escolha um ou mais benefícios pra ver a prévia.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {linhasPreview.map((l) => (
                      <div
                        key={l.beneficio.id}
                        className="rounded-md border border-border bg-background px-3 py-2 text-xs"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-medium text-foreground">
                            {l.beneficio.nome}
                          </span>
                          <span className="tabular-nums text-foreground">
                            {l.preview?.valorCheio !== null && l.preview?.valorCheio !== undefined
                              ? formatarBrl(l.preview.valorCheio)
                              : "—"}
                          </span>
                        </div>
                        {l.preview?.valorCheio !== null && l.preview?.valorCheio !== undefined ? (
                          <div className="mt-1 flex justify-between gap-2 text-[11px] text-muted-foreground">
                            <span>
                              Empresa:{" "}
                              <span className="tabular-nums text-emerald-700">
                                {formatarBrl(l.preview.valorEmpresa ?? 0)}
                              </span>
                            </span>
                            <span>
                              Colab.:{" "}
                              <span className="tabular-nums text-amber-700">
                                {formatarBrl(l.preview.valorColaborador ?? 0)}
                              </span>
                            </span>
                          </div>
                        ) : (
                          <div className="mt-1 text-[11px] text-red-700">
                            Faixa etária não cadastrada pra idade {l.preview?.idade ?? "?"}.
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {linhasPreview.length > 0 && (
                <div className="mt-auto rounded-lg border border-border bg-card px-4 py-3 shadow-soft">
                  <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Total mensal (titular)
                  </div>
                  <div className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {formatarBrl(totais.integral)}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-md bg-emerald-50 px-2 py-1.5">
                      <div className="text-[10px] uppercase tracking-wide text-emerald-800">
                        Empresa
                      </div>
                      <div className="tabular-nums font-semibold text-emerald-700">
                        {formatarBrl(totais.empresa)}
                      </div>
                    </div>
                    <div className="rounded-md bg-amber-50 px-2 py-1.5">
                      <div className="text-[10px] uppercase tracking-wide text-amber-800">
                        Colaborador
                      </div>
                      <div className="tabular-nums font-semibold text-amber-700">
                        {formatarBrl(totais.colab)}
                      </div>
                    </div>
                  </div>
                  {totais.faltaDado && (
                    <p className="mt-2 text-[11px] text-red-700">
                      Algum benefício ficou sem valor — confira as faixas.
                    </p>
                  )}
                  <p className="mt-2 text-[10px] text-muted-foreground">
                    Prévia sem dependentes. Adicione depois na aba Dependentes do colaborador.
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-border bg-background px-6 py-3">
        {erroCriar ? (
          <div className="flex items-start gap-1.5 text-xs text-red-700">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{erroCriar}</span>
          </div>
        ) : (
          <div className="text-xs text-muted-foreground">
            {selecoes.length === 0
              ? "Nenhum benefício selecionado."
              : `${selecoes.length} benefício${selecoes.length > 1 ? "s" : ""} selecionado${selecoes.length > 1 ? "s" : ""}.`}
          </div>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onVoltar}
            disabled={pending}
            className="h-9 rounded-md border border-border bg-background px-3 text-sm hover:bg-muted disabled:opacity-50"
          >
            Voltar
          </button>
          <button
            type="button"
            onClick={criar}
            disabled={
              pending ||
              loading ||
              !dataNascimento ||
              !cpfOk ||
              competenciaBloqueada ||
              selecoes.length === 0
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-california-red px-4 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50"
          >
            {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {pending ? "Criando..." : "Criar vínculo(s)"}
          </button>
        </div>
      </div>
    </>
  );
}

// =========================================================================
// Seletor de competência (mês/ano) com meses bloqueados
// =========================================================================

function SeletorCompetencia({
  ano,
  mes,
  bloqueadas,
  onChange,
}: {
  ano: number;
  mes: number;
  bloqueadas: string[];
  onChange: (ano: number, mes: number) => void;
}) {
  const anoAtual = new Date().getFullYear();
  const anosOpcoes = [anoAtual - 1, anoAtual, anoAtual + 1];

  function ehBloqueado(a: number, m: number) {
    return bloqueadas.includes(`${a}-${String(m).padStart(2, "0")}`);
  }

  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <div className="mb-3 flex items-center gap-2">
        <CalendarDays className="h-4 w-4 text-muted-foreground" />
        <Select value={String(ano)} onValueChange={(v) => onChange(Number(v), mes)}>
          <SelectTrigger className="h-8 w-[100px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {anosOpcoes.map((a) => (
              <SelectItem key={a} value={String(a)}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {NOMES_MES.map((nome, idx) => {
          const m = idx + 1;
          const bloqueado = ehBloqueado(ano, m);
          const ativo = m === mes;
          return (
            <button
              key={m}
              type="button"
              disabled={bloqueado}
              onClick={() => onChange(ano, m)}
              title={bloqueado ? "Folha PJ já enviada — não pode escolher" : undefined}
              className={`rounded-md border px-2 py-1.5 text-xs transition-colors ${
                ativo
                  ? "border-california-red bg-california-red text-white"
                  : bloqueado
                  ? "cursor-not-allowed border-border bg-muted/40 text-muted-foreground/50 line-through"
                  : "border-border bg-background text-foreground hover:border-california-red/40"
              }`}
            >
              {nome.slice(0, 3)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
