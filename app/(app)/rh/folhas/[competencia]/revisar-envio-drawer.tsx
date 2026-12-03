"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  Send,
  AlertTriangle,
  FileWarning,
  CreditCard,
  Zap,
  FileText,
  ClipboardCheck,
  Loader2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ResumoCardsFolha, TipoContratacao } from "@/lib/types";
import { tipoContratacaoLabel } from "@/lib/types";
import type { PendenciasConferencia } from "@/lib/queries/pendencias-conferencia";
import { enviarFolhaPJ, enviarFolhaCLT } from "../envio-actions";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const NOMES_MES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export interface RevisarEnvioDrawerProps {
  ano: number;
  mes: number;
  resumo: ResumoCardsFolha;
  pendencias: PendenciasConferencia;
  podeEditar: boolean;
}

export function RevisarEnvioDrawer(props: RevisarEnvioDrawerProps) {
  const [open, setOpen] = React.useState(false);
  const router = useRouter();

  const { ano, mes, resumo, pendencias, podeEditar } = props;

  const pj = resumo.pj;
  const clt = resumo.clt;
  const brutoPj = pj.totalLiquido + pj.totalDescontoBeneficios;

  const linhasPjParaEnviar = pj.linhasRascunho + pj.linhasPendenteCorrecao;
  const linhasCltParaEnviar = clt.linhasRascunho + clt.linhasPendenteCorrecao;
  const temPjParaEnviar = linhasPjParaEnviar > 0;
  const temCltParaEnviar = linhasCltParaEnviar > 0;
  const naoHaNada = !temPjParaEnviar && !temCltParaEnviar;

  const totalPendencias =
    pendencias.semNf.qtd +
    pendencias.semDadosPagamento.qtd +
    (pendencias.beneficios.aplicado ? 0 : 1) +
    (pendencias.importacao && Math.abs(pendencias.importacao.delta) > 0.01
      ? 1
      : 0) +
    (resumo.catalogoIncompleto ? 1 : 0);

  // Botões de envio — estado local pra mostrar loading individualmente
  const [enviandoPj, setEnviandoPj] = React.useState(false);
  const [enviandoClt, setEnviandoClt] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const [sucesso, setSucesso] = React.useState<string | null>(null);

  async function handleEnviarPj() {
    setErro(null);
    setSucesso(null);
    setEnviandoPj(true);
    try {
      const res = await enviarFolhaPJ({ ano, mes });
      if (!res.ok) {
        setErro(res.message);
      } else {
        setSucesso(
          `Folha PJ enviada ao financeiro: ${res.linhas_enviadas} linha${res.linhas_enviadas === 1 ? "" : "s"}.`,
        );
        router.refresh();
      }
    } finally {
      setEnviandoPj(false);
    }
  }

  async function handleEnviarClt() {
    setErro(null);
    setSucesso(null);
    setEnviandoClt(true);
    try {
      const res = await enviarFolhaCLT({ ano, mes });
      if (!res.ok) {
        setErro(res.message);
      } else {
        setSucesso(
          `Folha CLT enviada ao financeiro: ${res.linhas_enviadas} linha${res.linhas_enviadas === 1 ? "" : "s"}.`,
        );
        router.refresh();
      }
    } finally {
      setEnviandoClt(false);
    }
  }

  const competenciaLabel = `${NOMES_MES[mes - 1]}/${ano}`;

  if (naoHaNada) return null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-soft">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Pronto para enviar?
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {linhasPjParaEnviar + linhasCltParaEnviar} linha
            {linhasPjParaEnviar + linhasCltParaEnviar === 1 ? "" : "s"} pendente
            {linhasPjParaEnviar + linhasCltParaEnviar === 1 ? "" : "s"} ·{" "}
            {totalPendencias === 0 ? (
              <span className="font-medium text-emerald-700">
                sem pendências
              </span>
            ) : (
              <span className="font-medium text-amber-700">
                {totalPendencias} pendência{totalPendencias === 1 ? "" : "s"}
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={!podeEditar}
          className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red/90 disabled:opacity-50 transition-colors"
        >
          <ClipboardCheck className="h-4 w-4" />
          Revisar antes de enviar
        </button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5" />
              Revisar antes de enviar · {competenciaLabel}
            </DialogTitle>
            <DialogDescription>
              Confira os dois fluxos e as pendências antes de mandar as linhas
              para o financeiro.
            </DialogDescription>
          </DialogHeader>

          {/* ─── Resumo PJ ─── */}
          <section className="rounded-lg border border-border bg-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Folha PJ · California
                </p>
                <p className="mt-0.5 text-sm">
                  {pj.linhasRascunho + pj.linhasPendenteCorrecao} linha
                  {pj.linhasRascunho + pj.linhasPendenteCorrecao === 1
                    ? ""
                    : "s"}{" "}
                  pendente{pj.linhasRascunho + pj.linhasPendenteCorrecao === 1 ? "" : "s"}
                  {" · "}
                  <strong>{brl.format(brutoPj)}</strong> bruto
                  {pj.totalDescontoBeneficios > 0 && (
                    <>
                      {" "}
                      − {brl.format(pj.totalDescontoBeneficios)} benefícios ={" "}
                      <strong>{brl.format(pj.totalLiquido)}</strong> líquido
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {pj.linhasRascunho > 0 && (
                <Pill tone="muted">
                  {pj.linhasRascunho}{" "}
                  {pj.linhasRascunho === 1 ? "rascunho" : "rascunhos"}
                </Pill>
              )}
              {pj.linhasPendenteCorrecao > 0 && (
                <Pill tone="amber">
                  {pj.linhasPendenteCorrecao} pendente
                  {pj.linhasPendenteCorrecao === 1 ? "" : "s"} de correção
                </Pill>
              )}
              {pj.linhasEnviadas > 0 && (
                <Pill tone="sky">{pj.linhasEnviadas} já enviada{pj.linhasEnviadas === 1 ? "" : "s"}</Pill>
              )}
            </div>
          </section>

          {/* ─── Resumo CLT ─── */}
          <section className="rounded-lg border border-border bg-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Folha CLT · Contabilidade
                </p>
                <p className="mt-0.5 text-sm">
                  {clt.linhasRascunho + clt.linhasPendenteCorrecao} linha
                  {clt.linhasRascunho + clt.linhasPendenteCorrecao === 1
                    ? ""
                    : "s"}{" "}
                  pendente
                  {clt.linhasRascunho + clt.linhasPendenteCorrecao === 1
                    ? ""
                    : "s"}{" "}
                  · <strong>{brl.format(clt.totalLiquido)}</strong> líquido
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {clt.linhasRascunho > 0 && (
                <Pill tone="muted">
                  {clt.linhasRascunho}{" "}
                  {clt.linhasRascunho === 1 ? "rascunho" : "rascunhos"}
                </Pill>
              )}
              {clt.linhasPendenteCorrecao > 0 && (
                <Pill tone="amber">
                  {clt.linhasPendenteCorrecao} pendente
                  {clt.linhasPendenteCorrecao === 1 ? "" : "s"} de correção
                </Pill>
              )}
              {clt.linhasEnviadas > 0 && (
                <Pill tone="sky">
                  {clt.linhasEnviadas} já enviada
                  {clt.linhasEnviadas === 1 ? "" : "s"}
                </Pill>
              )}
            </div>

            {pendencias.importacao && (
              <div className="mt-2 text-xs text-muted-foreground border-t border-border pt-2">
                Última importação:{" "}
                <strong>{pendencias.importacao.arquivo_nome}</strong> em{" "}
                {new Date(pendencias.importacao.uploaded_at).toLocaleString(
                  "pt-BR",
                )}
                {" · "}
                PDF {brl.format(pendencias.importacao.totalizador_pdf)} · soma
                importada {brl.format(pendencias.importacao.soma_linhas)}
                {Math.abs(pendencias.importacao.delta) > 0.01 && (
                  <span className="ml-1 font-semibold text-amber-700">
                    (Δ {brl.format(pendencias.importacao.delta)})
                  </span>
                )}
              </div>
            )}
          </section>

          {/* ─── Pendências ─── */}
          <section className="rounded-lg border border-border bg-card p-4 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Pendências
            </p>

            {totalPendencias === 0 ? (
              <div className="flex items-center gap-2 text-sm text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                Nenhuma pendência bloqueante detectada.
              </div>
            ) : (
              <div className="space-y-2.5">
                {resumo.catalogoIncompleto && (
                  <PendenciaBloco
                    icon={AlertTriangle}
                    tone="red"
                    titulo="Catálogo de benefícios incompleto"
                    descricao={
                      <>
                        Benefício <strong>{resumo.catalogoIncompleto}</strong>{" "}
                        sem fornecedor, empresa, regional ou vencimento. Edite
                        em{" "}
                        <Link
                          href="/rh/beneficios"
                          prefetch={false}
                          className="underline"
                        >
                          /rh/beneficios → Catálogo
                        </Link>
                        .
                      </>
                    }
                  />
                )}

                {!pendencias.beneficios.aplicado &&
                  pendencias.beneficios.qtdVinculosAtivosNaoCobertos > 0 && (
                    <PendenciaBloco
                      icon={Zap}
                      tone="amber"
                      titulo="Benefícios ainda não aplicados"
                      descricao={
                        <>
                          Há{" "}
                          {
                            pendencias.beneficios
                              .qtdVinculosAtivosNaoCobertos
                          }{" "}
                          vínculo
                          {pendencias.beneficios
                            .qtdVinculosAtivosNaoCobertos === 1
                            ? ""
                            : "s"}{" "}
                          ativo
                          {pendencias.beneficios
                            .qtdVinculosAtivosNaoCobertos === 1
                            ? ""
                            : "s"}{" "}
                          nesta competência. Aplique pelo passo 2 do card PJ
                          antes de enviar.
                        </>
                      }
                    />
                  )}

                {pendencias.semNf.qtd > 0 && (
                  <PendenciaBloco
                    icon={FileText}
                    tone="amber"
                    titulo={`${pendencias.semNf.qtd} PJ/MEI/Híbrido sem NF anexada`}
                    descricao={
                      <>
                        Não bloqueia envio, mas o financeiro vai cobrar.
                        <ListaExemplos exemplos={pendencias.semNf.exemplos} />
                      </>
                    }
                  />
                )}

                {pendencias.semDadosPagamento.qtd > 0 && (
                  <PendenciaBloco
                    icon={CreditCard}
                    tone="amber"
                    titulo={`${pendencias.semDadosPagamento.qtd} colaborador${pendencias.semDadosPagamento.qtd === 1 ? "" : "es"} sem PIX nem conta bancária`}
                    descricao={
                      <>
                        O financeiro pode preencher no drawer de aprovação, mas
                        melhor cadastrar antes.
                        <ListaExemplos
                          exemplos={pendencias.semDadosPagamento.exemplos}
                        />
                      </>
                    }
                  />
                )}

                {pendencias.importacao &&
                  Math.abs(pendencias.importacao.delta) > 0.01 && (
                    <PendenciaBloco
                      icon={FileWarning}
                      tone="red"
                      titulo="Soma das linhas CLT diverge do totalizador do PDF"
                      descricao={
                        <>
                          Diferença de{" "}
                          <strong>
                            {brl.format(
                              Math.abs(pendencias.importacao.delta),
                            )}
                          </strong>
                          . Confira o PDF e reimporte se preciso.
                        </>
                      }
                    />
                  )}
              </div>
            )}
          </section>

          {/* ─── Ações ─── */}
          <section className="space-y-2">
            {erro && (
              <div className="flex items-start gap-2 rounded-lg border border-california-red/20 bg-california-red/5 px-3 py-2 text-sm text-california-red">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{erro}</span>
              </div>
            )}
            {sucesso && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{sucesso}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2 justify-end border-t border-border pt-3">
              {temPjParaEnviar && (
                <button
                  type="button"
                  onClick={handleEnviarPj}
                  disabled={enviandoPj || !pendencias.beneficios.aplicado || !!resumo.catalogoIncompleto}
                  className="inline-flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50 transition-colors"
                  title={
                    !pendencias.beneficios.aplicado
                      ? "Aplique os benefícios antes de enviar PJ."
                      : resumo.catalogoIncompleto
                        ? "Corrija o catálogo antes de enviar."
                        : undefined
                  }
                >
                  {enviandoPj ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Enviar PJ ({linhasPjParaEnviar})
                </button>
              )}
              {temCltParaEnviar && (
                <button
                  type="button"
                  onClick={handleEnviarClt}
                  disabled={enviandoClt}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 transition-colors"
                >
                  {enviandoClt ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Enviar CLT ({linhasCltParaEnviar})
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-muted transition-colors"
              >
                Fechar
              </button>
            </div>
          </section>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ─── Primitives ─────────────────────────────────────────────────────────────

function Pill({
  tone,
  children,
}: {
  tone: "muted" | "amber" | "sky" | "emerald";
  children: React.ReactNode;
}) {
  const classes = {
    muted: "border-border bg-muted text-muted-foreground",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    sky: "border-sky-200 bg-sky-50 text-sky-800",
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
  }[tone];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${classes}`}
    >
      {children}
    </span>
  );
}

function PendenciaBloco(props: {
  icon: React.ElementType;
  tone: "amber" | "red";
  titulo: string;
  descricao: React.ReactNode;
}) {
  const classes =
    props.tone === "red"
      ? "border-red-200 bg-red-50 text-red-900"
      : "border-amber-200 bg-amber-50 text-amber-900";
  const Icon = props.icon;
  return (
    <div className={`rounded-lg border px-3 py-2 ${classes}`}>
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon className="h-4 w-4" />
        {props.titulo}
      </p>
      <div className="mt-1 text-xs opacity-90">{props.descricao}</div>
    </div>
  );
}

function ListaExemplos({
  exemplos,
}: {
  exemplos: {
    colaborador_id: string;
    nome: string;
    tipo_contratacao: string;
    origem?: string;
  }[];
}) {
  if (exemplos.length === 0) return null;
  return (
    <ul className="mt-1.5 space-y-0.5 opacity-90">
      {exemplos.map((e) => (
        <li key={e.colaborador_id}>
          <strong className="uppercase">{e.nome}</strong>
          {" · "}
          {tipoContratacaoLabel(e.tipo_contratacao as TipoContratacao)}
        </li>
      ))}
    </ul>
  );
}
