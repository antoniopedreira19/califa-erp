"use client";

import * as React from "react";
import { AlertCircle, Check, Loader2, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import type {
  SolicitacaoBeneficioLista,
  SolicitacaoBeneficioCompleta,
  BeneficioModoCusteio,
} from "@/lib/types";
import {
  carregarDetalhe,
  aprovarSolicitacaoBeneficio,
  recusarSolicitacaoBeneficio,
} from "./actions";
import { baixarPdfDps } from "./_dps/baixar-pdf-dps-action";
import { TabelaDps } from "./_dps/tabela-dps";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

type Props = {
  row: SolicitacaoBeneficioLista;
  onFechar: () => void;
  onSucesso: () => void;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function maskCpf(cpf: string): string {
  // Aceita com ou sem máscara — normaliza pra 11 dígitos antes de mascarar
  const digits = cpf.replace(/\D/g, "");
  if (digits.length !== 11) return cpf; // inesperado — devolve como veio
  return digits.replace(/(\d{3})\d{6}(\d{2})/, "$1.***.***-$2");
}

function calcularIdade(dataNascimento: string): number | null {
  if (!dataNascimento) return null;
  const nasc = new Date(dataNascimento + "T00:00:00");
  if (isNaN(nasc.getTime())) return null;
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade -= 1;
  return idade;
}

function primeiroDiaProximoMes(): string {
  const hoje = new Date();
  const proximo = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1);
  const ano = proximo.getFullYear();
  const mes = String(proximo.getMonth() + 1).padStart(2, "0");
  return `${ano}-${mes}-01`;
}

function ehRetroativo(dataInicio: string): boolean {
  if (!dataInicio) return false;
  const hoje = new Date();
  // Mês atual = primeiro dia do mês corrente
  const inicioMesAtual = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const data = new Date(dataInicio + "T00:00:00");
  return data < inicioMesAtual;
}

function labelModoCusteio(modo: BeneficioModoCusteio): string {
  if (modo === "rateado") return "Rateado";
  if (modo === "integral_empresa") return "Integral empresa";
  if (modo === "integral_empresa_com_upgrade") return "Integral empresa com upgrade";
  return modo;
}

function labelTipo(tipo: string): string {
  if (tipo === "saude") return "Saúde";
  if (tipo === "dental") return "Odontológico";
  return tipo;
}

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------

export function ModalDetalheSolicitacaoBeneficio({
  row,
  onFechar,
  onSucesso,
}: Props) {
  const [carregando, setCarregando] = React.useState(true);
  const [detalhe, setDetalhe] =
    React.useState<SolicitacaoBeneficioCompleta | null>(null);
  const [erroCarregar, setErroCarregar] = React.useState<string | null>(null);

  // Estado de ação inline
  const [modo, setModo] = React.useState<"idle" | "recusando" | "aprovando">(
    "idle",
  );
  const [motivo, setMotivo] = React.useState("");
  const [modoCusteio, setModoCusteio] =
    React.useState<BeneficioModoCusteio>("rateado");
  const [dataInicio, setDataInicio] = React.useState(primeiroDiaProximoMes());
  const [observacaoRh, setObservacaoRh] = React.useState("");
  const [enviando, setEnviando] = React.useState(false);
  const [baixandoPdf, setBaixandoPdf] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  // Carrega detalhe ao montar
  React.useEffect(() => {
    let vivo = true;
    (async () => {
      setCarregando(true);
      setErroCarregar(null);
      try {
        const res = await carregarDetalhe(row.id);
        if (!vivo) return;
        if (!res) {
          setErroCarregar("Solicitação não encontrada ou sem permissão.");
        } else {
          setDetalhe(res);
        }
      } catch (e: unknown) {
        if (!vivo) return;
        setErroCarregar(
          e instanceof Error ? e.message : "Erro ao carregar solicitação.",
        );
      }
      setCarregando(false);
    })();
    return () => {
      vivo = false;
    };
  }, [row.id]);

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  async function handleRecusar() {
    setEnviando(true);
    setErro(null);
    const res = await recusarSolicitacaoBeneficio(row.id, motivo);
    setEnviando(false);
    if (!res.ok) {
      setErro(res.message);
      return;
    }
    onSucesso();
    onFechar();
  }

  async function handleAprovar() {
    setEnviando(true);
    setErro(null);
    const ehAdicaoDep = detalhe?.tipo === "adicionar_dependente";
    const res = await aprovarSolicitacaoBeneficio(
      row.id,
      ehAdicaoDep ? null : modoCusteio,
      ehAdicaoDep ? null : dataInicio,
      observacaoRh.trim() || undefined,
    );
    setEnviando(false);
    if (!res.ok) {
      setErro(res.message);
      return;
    }
    onSucesso();
    onFechar();
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const pendente = row.status === "pendente";
  const ehAdicaoDep = detalhe?.tipo === "adicionar_dependente";
  const retroativo = ehRetroativo(dataInicio);

  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="uppercase">{row.colaborador_nome}</DialogTitle>
          <DialogDescription className="flex items-center gap-2">
            <ChipStatus status={row.status} />
            <span>·</span>
            <span>
              {row.beneficio_nome} — {labelTipo(row.beneficio_tipo)}
            </span>
          </DialogDescription>
        </DialogHeader>

        {/* Corpo */}
        <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
          {carregando ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : erroCarregar ? (
            <div className="flex items-start gap-2 rounded-lg border border-california-red/20 bg-california-red/5 px-3 py-2 text-sm text-california-red">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{erroCarregar}</span>
            </div>
          ) : detalhe ? (
            <>
              {/* Plano solicitado / Vínculo-alvo */}
              <BlocoInfo
                titulo={
                  ehAdicaoDep ? "Adicionar dependente em" : "Plano solicitado"
                }
              >
                <p className="text-sm">
                  <span className="font-medium">{detalhe.beneficio_nome}</span>
                  <span className="text-muted-foreground ml-2 text-xs uppercase tracking-wider">
                    {labelTipo(detalhe.beneficio_tipo)}
                  </span>
                </p>
                {ehAdicaoDep && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Plano em que o colaborador já é titular ativo. A aprovação
                    inclui os dependentes abaixo neste plano a partir de hoje.
                  </p>
                )}
              </BlocoInfo>

              {/* Observação do colaborador */}
              {detalhe.observacao_colaborador && (
                <BlocoInfo titulo="Observação do colaborador">
                  <p className="text-sm text-foreground whitespace-pre-wrap">
                    {detalhe.observacao_colaborador}
                  </p>
                </BlocoInfo>
              )}

              {/* Dependentes */}
              {detalhe.dependentes.length > 0 && (
                <BlocoInfo titulo="Dependentes">
                  <div className="relative overflow-x-auto rounded-lg border border-border">
                    <table className="w-full table-fixed text-xs">
                      <colgroup>
                        <col style={{ width: "36%" }} />
                        <col style={{ width: "16%" }} />
                        <col style={{ width: "10%" }} />
                        <col style={{ width: "24%" }} />
                        <col style={{ width: "14%" }} />
                      </colgroup>
                      <thead className="bg-muted/20 border-b border-border">
                        <tr>
                          <ThDep>Nome</ThDep>
                          <ThDep>Parentesco</ThDep>
                          <ThDep align="center">Idade</ThDep>
                          <ThDep>CPF</ThDep>
                          <ThDep align="center">Situação</ThDep>
                        </tr>
                      </thead>
                      <tbody>
                        {detalhe.dependentes.map((dep, i) => {
                          const idade = calcularIdade(dep.data_nascimento);
                          return (
                            <tr
                              key={i}
                              className="border-b border-border last:border-b-0"
                            >
                              <TdDep>
                                <span className="font-medium">{dep.nome}</span>
                              </TdDep>
                              <TdDep>
                                <span className="capitalize">
                                  {dep.parentesco}
                                </span>
                              </TdDep>
                              <TdDep align="center">
                                {idade !== null ? `${idade} a` : "—"}
                              </TdDep>
                              <TdDep>
                                <span className="font-mono">
                                  {maskCpf(dep.cpf)}
                                </span>
                              </TdDep>
                              <TdDep align="center">
                                {dep.origem === "novo" ? (
                                  <span className="inline-flex items-center rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                                    Novo
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                    Existente
                                  </span>
                                )}
                              </TdDep>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </BlocoInfo>
              )}

              {/* Declarações de saúde (apenas quando o plano exige DPS e há rows) */}
              {detalhe.dps !== null && detalhe.dps.length > 0 && (
                <BlocoInfo titulo="Declarações de saúde">
                  <TabelaDps dps={detalhe.dps} />
                  <div className="mt-3 flex justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={baixandoPdf}
                      onClick={async () => {
                        setBaixandoPdf(true);
                        setErro(null);
                        try {
                          const res = await baixarPdfDps(row.id);
                          if (!res.ok) {
                            setErro(res.message);
                            return;
                          }
                          const binary = atob(res.bytes);
                          const bytes = new Uint8Array(binary.length);
                          for (let i = 0; i < binary.length; i++) {
                            bytes[i] = binary.charCodeAt(i);
                          }
                          const blob = new Blob([bytes], {
                            type: "application/pdf",
                          });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = res.filename;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          URL.revokeObjectURL(url);
                        } catch {
                          setErro("Erro inesperado ao gerar PDF. Tente novamente.");
                        } finally {
                          setBaixandoPdf(false);
                        }
                      }}
                    >
                      {baixandoPdf && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                      )}
                      Baixar DPS em PDF
                    </Button>
                  </div>
                </BlocoInfo>
              )}

              {/* Resolução (status != pendente) */}
              {!pendente && detalhe.resolvido_por_nome && (
                <BlocoInfo titulo="Resolução">
                  <div className="space-y-1.5 text-sm">
                    <p>
                      <span className="text-muted-foreground">Por:</span>{" "}
                      <span className="font-medium">
                        {detalhe.resolvido_por_nome}
                      </span>
                    </p>
                    {detalhe.resolvido_em && (
                      <p>
                        <span className="text-muted-foreground">Em:</span>{" "}
                        {new Date(detalhe.resolvido_em).toLocaleString("pt-BR")}
                      </p>
                    )}
                    {detalhe.status === "aprovada" && (
                      <>
                        {detalhe.modo_custeio_aprovado && (
                          <p>
                            <span className="text-muted-foreground">
                              Modo de custeio:
                            </span>{" "}
                            {labelModoCusteio(detalhe.modo_custeio_aprovado)}
                          </p>
                        )}
                        {detalhe.data_inicio_aprovado && (
                          <p>
                            <span className="text-muted-foreground">
                              Início da cobertura:
                            </span>{" "}
                            {new Date(
                              detalhe.data_inicio_aprovado + "T00:00:00",
                            ).toLocaleDateString("pt-BR")}
                          </p>
                        )}
                      </>
                    )}
                    {detalhe.status === "recusada" && detalhe.motivo_recusa && (
                      <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-foreground">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                          Motivo da recusa
                        </p>
                        <p className="whitespace-pre-wrap">
                          {detalhe.motivo_recusa}
                        </p>
                      </div>
                    )}
                  </div>
                </BlocoInfo>
              )}

              {/* Bloco inline — Recusar */}
              {pendente && modo === "recusando" && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-rose-900">
                    Recusar solicitação
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="motivo-recusa" className="text-xs">
                      Motivo da recusa
                    </Label>
                    <Textarea
                      id="motivo-recusa"
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                      placeholder="Descreva o motivo pelo qual esta solicitação está sendo recusada."
                      rows={3}
                      maxLength={1000}
                      disabled={enviando}
                    />
                  </div>
                </div>
              )}

              {/* Bloco inline — Aprovar */}
              {pendente && modo === "aprovando" && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-900">
                    Aprovar solicitação
                  </p>

                  {!ehAdicaoDep && (
                    <>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="modo-custeio" className="text-xs">
                            Modo de custeio
                          </Label>
                          <Select
                            value={modoCusteio}
                            onValueChange={(v) =>
                              setModoCusteio(v as BeneficioModoCusteio)
                            }
                            disabled={enviando}
                          >
                            <SelectTrigger id="modo-custeio" className="h-11 w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="rateado">Rateado</SelectItem>
                              <SelectItem value="integral_empresa">
                                Integral empresa
                              </SelectItem>
                              <SelectItem value="integral_empresa_com_upgrade">
                                Integral empresa com upgrade
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs">Início da cobertura</Label>
                          <DatePicker
                            name="data_inicio"
                            value={dataInicio}
                            onDateChange={(d) => {
                              if (d) {
                                const ano = d.getFullYear();
                                const mes = String(d.getMonth() + 1).padStart(
                                  2,
                                  "0",
                                );
                                const dia = String(d.getDate()).padStart(2, "0");
                                setDataInicio(`${ano}-${mes}-${dia}`);
                              }
                            }}
                            placeholder="Selecione a data"
                            disabled={enviando}
                          />
                        </div>
                      </div>

                      {/* Aviso retroativo — só pro fluxo de plano novo */}
                      {retroativo && (
                        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                          <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                          <span>
                            Esta data está em uma competência já fechada. A cobrança
                            retroativa será lançada manualmente pelo Financeiro.
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  {ehAdicaoDep && detalhe && (
                    <div className="rounded-lg border border-emerald-300/50 bg-white px-3 py-2 text-xs text-foreground">
                      Ao aprovar,{" "}
                      {detalhe.dependentes.length === 1
                        ? "1 dependente será incluído"
                        : `${detalhe.dependentes.length} dependentes serão incluídos`}{" "}
                      em <strong>{detalhe.beneficio_nome}</strong> com vigência a
                      partir de hoje.
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="obs-rh" className="text-xs">
                      Observação para o histórico{" "}
                      <span className="text-muted-foreground">(opcional)</span>
                    </Label>
                    <Textarea
                      id="obs-rh"
                      value={observacaoRh}
                      onChange={(e) => setObservacaoRh(e.target.value)}
                      placeholder="Alguma observação relevante sobre esta aprovação."
                      rows={2}
                      maxLength={1000}
                      disabled={enviando}
                    />
                  </div>
                </div>
              )}
            </>
          ) : null}

          {/* Erro de ação */}
          {erro && (
            <div className="flex items-start gap-2 rounded-lg border border-california-red/20 bg-california-red/5 px-3 py-2 text-sm text-california-red">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{erro}</span>
            </div>
          )}
        </div>

        {/* Rodapé */}
        {!pendente ? (
          // Visualização: só fechar
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Fechar</Button>
            </DialogClose>
          </DialogFooter>
        ) : modo === "recusando" ? (
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setModo("idle");
                setMotivo("");
                setErro(null);
              }}
              disabled={enviando}
            >
              Cancelar
            </Button>
            <Button
              variant="outline"
              onClick={handleRecusar}
              disabled={enviando || motivo.trim().length < 3}
              className="hover:bg-rose-50 hover:text-rose-900 hover:border-rose-300"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              <X className="h-4 w-4 mr-1" />
              Confirmar recusa
            </Button>
          </DialogFooter>
        ) : modo === "aprovando" ? (
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setModo("idle");
                setErro(null);
              }}
              disabled={enviando}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleAprovar}
              disabled={enviando || (!ehAdicaoDep && !dataInicio)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {enviando ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              ) : (
                <Check className="h-4 w-4 mr-1" />
              )}
              Confirmar aprovação
            </Button>
          </DialogFooter>
        ) : (
          // Idle — pendente
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setModo("recusando");
                setErro(null);
              }}
              disabled={carregando || enviando}
              className="hover:bg-rose-50 hover:text-rose-900 hover:border-rose-300"
            >
              <X className="h-4 w-4 mr-1" />
              Recusar
            </Button>
            <Button
              onClick={() => {
                setModo("aprovando");
                setErro(null);
              }}
              disabled={carregando || enviando}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Check className="h-4 w-4 mr-1" />
              Aprovar
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Helpers visuais
// ---------------------------------------------------------------------------

function BlocoInfo({
  titulo,
  children,
}: {
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border bg-muted/10 p-4 space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {titulo}
      </p>
      {children}
    </div>
  );
}

function ThDep({
  children,
  align = "left",
}: {
  children: React.ReactNode;
  align?: "left" | "center";
}) {
  return (
    <th
      className={`px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground ${align === "center" ? "text-center" : "text-left"}`}
    >
      {children}
    </th>
  );
}

function TdDep({
  children,
  align = "left",
}: {
  children: React.ReactNode;
  align?: "left" | "center";
}) {
  return (
    <td
      className={`px-3 py-2.5 align-middle text-xs ${align === "center" ? "text-center" : "text-left"}`}
    >
      {children}
    </td>
  );
}

function ChipStatus({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string; dot: string }> = {
    pendente: {
      label: "Pendente",
      cls: "bg-amber-100 text-amber-900",
      dot: "bg-amber-500",
    },
    aprovada: {
      label: "Aprovada",
      cls: "bg-emerald-100 text-emerald-800",
      dot: "bg-emerald-500",
    },
    recusada: {
      label: "Recusada",
      cls: "bg-rose-100 text-rose-800",
      dot: "bg-rose-500",
    },
    cancelada: {
      label: "Cancelada",
      cls: "bg-slate-100 text-slate-500",
      dot: "bg-slate-400",
    },
  };
  const info = map[status] ?? {
    label: status,
    cls: "bg-muted text-muted-foreground",
    dot: "bg-muted-foreground",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${info.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${info.dot}`} />
      {info.label}
    </span>
  );
}
