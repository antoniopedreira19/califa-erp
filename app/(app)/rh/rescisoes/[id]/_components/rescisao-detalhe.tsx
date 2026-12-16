"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Loader2,
  Upload,
  Send,
  RefreshCw,
  AlertCircle,
  FileText,
  Receipt,
  Info,
  Download,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  rescisaoStatusLabel,
  tipoContratacaoLabel,
  type NfAnexoDoLancamento,
  type RescisaoStatus,
  type TipoContratacao,
} from "@/lib/types";
import {
  atualizarAjusteRescisao,
  recalcularRescisao,
  enviarRescisaoAoFinanceiro,
} from "../../actions";
import {
  anexarTermoQuitacao,
  removerTermoQuitacao,
  baixarTermoQuitacao,
} from "@/lib/rescisao/termo-quitacao-actions";
import {
  anexarGuiaEncargos,
  removerGuiaEncargos,
  baixarGuiaEncargos,
} from "@/lib/rescisao/guia-encargos-actions";
import { ArquivosDaNf, useEnvioDeNfs } from "@/components/nf/arquivos-da-nf";
import { CardAnexo, type AnexoInfo } from "./card-anexo";

export type Rescisao = {
  id: string;
  status: RescisaoStatus;
  data_rescisao: string;
  salario_vigente: number | null;
  saldo_salario_dias: number | null;
  saldo_salario_valor: number | null;
  avos_ferias: number | null;
  valor_ferias: number | null;
  valor_um_terco_ferias: number | null;
  avos_decimo: number | null;
  valor_decimo_terceiro: number | null;
  ajuste_valor: number;
  ajuste_motivo: string | null;
  total_bruto: number | null;
  total_liquido: number | null;
  enviada_em: string | null;
  paga_em: string | null;
  distrato: AnexoInfo;
  distrato_pagina2: AnexoInfo;
  guia_encargos: AnexoInfo;
  nfs: NfDaRescisao[];
  colaborador: {
    id: string;
    nome: string;
    cpf: string | null;
    tipo_contratacao: TipoContratacao;
    data_admissao: string;
  };
};

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function RescisaoDetalhe({ rescisao }: { rescisao: Rescisao }) {
  const router = useRouter();
  const [salvando, startSalvar] = React.useTransition();
  const [recalculando, startRecalcular] = React.useTransition();
  const [enviando, startEnviar] = React.useTransition();
  const [erro, setErro] = React.useState<string | null>(null);
  const [ajusteValor, setAjusteValor] = React.useState(
    rescisao.ajuste_valor > 0 ? rescisao.ajuste_valor.toFixed(2) : "",
  );
  const [ajusteMotivo, setAjusteMotivo] = React.useState(
    rescisao.ajuste_motivo ?? "",
  );

  const podeEditar = rescisao.status === "rascunho";
  // Anexar distrato/NF/termo é permitido enquanto a rescisão não foi
  // paga nem cancelada.
  const podeAnexar =
    rescisao.status === "rascunho" ||
    rescisao.status === "enviada_financeiro";
  // Dois fluxos de documentação pra rescisão:
  //  - PJ/MEI/Híbrido/Sócio: distrato (1 PDF) + NF do colaborador
  //  - CLT/estágio: termo de quitação em duas páginas (2 PDFs); sem NF
  const tipo = rescisao.colaborador.tipo_contratacao;
  const fluxoTermoDuasPaginas = tipo === "clt" || tipo === "estagio";
  // Gerar distrato (download do .docx preenchido) é só do fluxo PJ.
  const podeGerarDistrato =
    !fluxoTermoDuasPaginas &&
    rescisao.status !== "cancelada" &&
    rescisao.salario_vigente != null;
  const temSnapshot = rescisao.salario_vigente != null;
  const ajusteNum = Number(ajusteValor.replace(",", ".") || "0");
  const liquidoCalc =
    (rescisao.total_bruto ?? 0) -
    (Number.isFinite(ajusteNum) ? ajusteNum : 0);

  const temDistrato = !!rescisao.distrato;
  const temDistratoP2 = !!rescisao.distrato_pagina2;
  const temGuia = !!rescisao.guia_encargos;
  const temNf = rescisao.nfs.length > 0;
  const documentosOk = fluxoTermoDuasPaginas
    ? temDistrato && temDistratoP2 && temGuia
    : temDistrato && temNf;
  const prontoPraEnviar = temSnapshot && liquidoCalc > 0 && documentosOk;

  function salvarAjuste() {
    setErro(null);
    startSalvar(async () => {
      const r = await atualizarAjusteRescisao({
        rescisao_id: rescisao.id,
        ajuste_valor: Number.isFinite(ajusteNum) ? ajusteNum : 0,
        ajuste_motivo: ajusteMotivo.trim() || null,
      });
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      router.refresh();
    });
  }

  function recalcular() {
    setErro(null);
    startRecalcular(async () => {
      const r = await recalcularRescisao(rescisao.id);
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      router.refresh();
    });
  }

  function enviar() {
    setErro(null);
    const ajusteMudou =
      Number(rescisao.ajuste_valor ?? 0) !==
        (Number.isFinite(ajusteNum) ? ajusteNum : 0) ||
      (rescisao.ajuste_motivo ?? "") !== ajusteMotivo.trim();
    startEnviar(async () => {
      if (ajusteMudou) {
        const upd = await atualizarAjusteRescisao({
          rescisao_id: rescisao.id,
          ajuste_valor: Number.isFinite(ajusteNum) ? ajusteNum : 0,
          ajuste_motivo: ajusteMotivo.trim() || null,
        });
        if (!upd.ok) {
          setErro(upd.message);
          return;
        }
      }
      const r = await enviarRescisaoAoFinanceiro(rescisao.id);
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      router.refresh();
    });
  }

  const busy = salvando || recalculando || enviando;

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      {/* COLUNA ESQUERDA — breakdown + ajuste + botões */}
      <div className="space-y-5">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              {tipoContratacaoLabel(rescisao.colaborador.tipo_contratacao)} ·
              Salário vigente
            </p>
            <StatusBadge status={rescisao.status} />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {brl.format(rescisao.salario_vigente ?? 0)}
          </p>
        </div>

        {!temSnapshot ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex gap-3">
            <AlertCircle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-amber-900">
                Cálculo pendente
              </p>
              <p className="text-sm text-amber-800 mt-1">
                Esta rescisão nasceu sem salário vigente registrado. Cadastre
                o salário do colaborador e clique em Recalcular pra montar o
                cálculo.
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-card shadow-soft overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-5 py-3 text-left">Verba</th>
                  <th className="px-5 py-3 text-center">Quantidade</th>
                  <th className="px-5 py-3 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <LinhaVerba
                  rotulo="Saldo de salário"
                  qtd={`${rescisao.saldo_salario_dias ?? 0} dias`}
                  valor={rescisao.saldo_salario_valor ?? 0}
                  dica={(() => {
                    const dem = new Date(
                      rescisao.data_rescisao + "T00:00:00",
                    );
                    const diaDem = dem.getDate();
                    const desconto =
                      diaDem - (rescisao.saldo_salario_dias ?? 0);
                    return desconto > 0
                      ? `${desconto} dia(s) descontado(s) por férias no mês da rescisão`
                      : undefined;
                  })()}
                />
                <LinhaVerba
                  rotulo="Férias"
                  qtd={`${rescisao.avos_ferias ?? 0} avos`}
                  valor={rescisao.valor_ferias ?? 0}
                  dica="Regra dos avos: 12 por período + proporcional do atual (≥ 15 dias)."
                />
                {tipo !== "estagio" && (
                  <LinhaVerba
                    rotulo="1/3 férias"
                    qtd=""
                    valor={rescisao.valor_um_terco_ferias ?? 0}
                  />
                )}
                <LinhaVerba
                  rotulo="13º proporcional"
                  qtd={`${rescisao.avos_decimo ?? 0} meses`}
                  valor={rescisao.valor_decimo_terceiro ?? 0}
                />
              </tbody>
              <tfoot>
                <tr className="bg-muted/30 font-medium">
                  <td className="px-5 py-3" colSpan={2}>
                    Subtotal bruto
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums">
                    {brl.format(rescisao.total_bruto ?? 0)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-3">
          <div className="flex items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Ajuste manual (desconto)
            </p>
            {!podeEditar && (
              <span className="text-xs text-muted-foreground">
                · bloqueado
              </span>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-[180px_1fr]">
            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Valor a deduzir
              </label>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={ajusteValor}
                onChange={(e) => setAjusteValor(e.target.value)}
                disabled={!podeEditar || busy}
              />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Motivo
              </label>
              <Input
                placeholder="ex: plano de saúde, TotalPass, adiantamento..."
                value={ajusteMotivo}
                onChange={(e) => setAjusteMotivo(e.target.value)}
                disabled={!podeEditar || busy}
                maxLength={180}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5" />
            Entra como subtração no líquido. Benefícios recorrentes ainda
            viram tema do subsistema de Benefícios — por enquanto é manual.
          </p>
        </div>

        <div className="rounded-2xl border border-california-red/30 bg-california-red/5 p-5">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold uppercase">Total líquido</p>
            <p className="text-3xl font-bold tabular-nums text-california-red">
              {brl.format(liquidoCalc)}
            </p>
          </div>
        </div>

        {erro && (
          <div className="rounded-lg border border-california-red/30 bg-california-red/5 p-3 text-sm text-california-red flex gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            {erro}
          </div>
        )}

        {podeEditar && (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <Button
              type="button"
              variant="outline"
              onClick={recalcular}
              disabled={busy}
              className="gap-1.5"
            >
              {recalculando ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Recalcular
            </Button>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                type="button"
                variant="outline"
                onClick={salvarAjuste}
                disabled={busy || !temSnapshot}
              >
                {salvando ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  "Salvar rascunho"
                )}
              </Button>
              <Button
                type="button"
                onClick={enviar}
                disabled={busy || !prontoPraEnviar}
                className="gap-1.5 bg-california-red hover:bg-california-red/90"
                title={
                  !prontoPraEnviar
                    ? fluxoTermoDuasPaginas
                      ? "Anexe as duas páginas do termo e a guia dos encargos antes de enviar"
                      : "Anexe distrato e NF antes de enviar"
                    : undefined
                }
              >
                {enviando ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Enviar ao financeiro
              </Button>
            </div>
          </div>
        )}

        {podeEditar && !documentosOk && (
          <p className="text-xs text-muted-foreground">
            {fluxoTermoDuasPaginas
              ? "O botão “Enviar ao financeiro” só libera com as duas páginas do termo de quitação e a guia dos encargos anexadas."
              : "O botão “Enviar ao financeiro” só libera com distrato e NF anexados — o financeiro precisa dos dois pra aprovar o pagamento."}
          </p>
        )}

        {rescisao.status === "enviada_financeiro" && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            Enviada ao financeiro
            {rescisao.enviada_em && (
              <>
                {" "}em{" "}
                <span className="tabular-nums">
                  {formatarDataHora(rescisao.enviada_em)}
                </span>
              </>
            )}
            .
          </div>
        )}
        {rescisao.status === "paga" && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            Rescisão paga
            {rescisao.paga_em && (
              <>
                {" "}em{" "}
                <span className="tabular-nums">
                  {formatarDataHora(rescisao.paga_em)}
                </span>
              </>
            )}
            .
          </div>
        )}
        {rescisao.status === "cancelada" && (
          <div className="rounded-lg border border-muted bg-muted/30 p-3 text-sm text-muted-foreground">
            Cancelada — colaborador foi reativado antes do envio.
          </div>
        )}
      </div>

      {/* COLUNA DIREITA — anexos. Fluxo depende do tipo de contratação:
            - CLT/estágio: termo de quitação em duas páginas
            - PJ/MEI/Híbrido/Sócio: distrato + NF */}
      <div className="space-y-5">
        {fluxoTermoDuasPaginas ? (
          <>
            <CardAnexo
              titulo="Termo de Quitação"
              icone={<FileText className="h-4 w-4 text-california-red" />}
              descricao="TQRCT assinado pelas duas partes."
              anexo={rescisao.distrato}
              podeEditar={podeAnexar}
              onUpload={async (file) => {
                const fd = new FormData();
                fd.set("rescisaoId", rescisao.id);
                fd.set("pagina", "1");
                fd.set("file", file);
                return anexarTermoQuitacao(fd);
              }}
              onDownload={async () => {
                const r = await baixarTermoQuitacao({
                  rescisaoId: rescisao.id,
                  pagina: 1,
                });
                if (!r.ok) return r;
                return { ok: true, url: r.url, nome: r.arquivo_nome };
              }}
              onRemover={async () =>
                removerTermoQuitacao({ rescisaoId: rescisao.id, pagina: 1 })
              }
            />

            <CardAnexo
              titulo="Termo de Rescisão"
              icone={<FileText className="h-4 w-4 text-california-red" />}
              descricao="TRCT assinado pelas duas partes."
              anexo={rescisao.distrato_pagina2}
              podeEditar={podeAnexar}
              onUpload={async (file) => {
                const fd = new FormData();
                fd.set("rescisaoId", rescisao.id);
                fd.set("pagina", "2");
                fd.set("file", file);
                return anexarTermoQuitacao(fd);
              }}
              onDownload={async () => {
                const r = await baixarTermoQuitacao({
                  rescisaoId: rescisao.id,
                  pagina: 2,
                });
                if (!r.ok) return r;
                return { ok: true, url: r.url, nome: r.arquivo_nome };
              }}
              onRemover={async () =>
                removerTermoQuitacao({ rescisaoId: rescisao.id, pagina: 2 })
              }
            />

            <CardAnexo
              titulo="Guia dos encargos (FGTS)"
              icone={<Receipt className="h-4 w-4 text-california-red" />}
              descricao="Guia de recolhimento dos encargos emitida pelo escritório."
              anexo={rescisao.guia_encargos}
              podeEditar={podeAnexar}
              onUpload={async (file) => {
                const fd = new FormData();
                fd.set("rescisaoId", rescisao.id);
                fd.set("file", file);
                return anexarGuiaEncargos(fd);
              }}
              onDownload={async () => {
                const r = await baixarGuiaEncargos({ rescisaoId: rescisao.id });
                if (!r.ok) return r;
                return { ok: true, url: r.url, nome: r.arquivo_nome };
              }}
              onRemover={async () =>
                removerGuiaEncargos({ rescisaoId: rescisao.id })
              }
            />
          </>
        ) : (
          <>
            <CardAnexo
              titulo="Distrato assinado"
              icone={<FileText className="h-4 w-4 text-california-red" />}
              descricao="Termo de encerramento assinado pelas duas partes. Gere o modelo preenchido e anexe aqui depois da assinatura."
              anexo={rescisao.distrato}
              podeEditar={podeAnexar}
              onUpload={async (file) => {
                const fd = new FormData();
                fd.set("rescisaoId", rescisao.id);
                fd.set("file", file);
                return anexarTermoQuitacao(fd);
              }}
              onDownload={async () => {
                const r = await baixarTermoQuitacao({ rescisaoId: rescisao.id });
                if (!r.ok) return r;
                return { ok: true, url: r.url, nome: r.arquivo_nome };
              }}
              onRemover={async () =>
                removerTermoQuitacao({ rescisaoId: rescisao.id })
              }
              acaoExtra={
                podeGerarDistrato ? (
                  <a
                    href={`/api/rescisao/${rescisao.id}/distrato`}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-muted"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Gerar distrato (.docx)
                  </a>
                ) : null
              }
            />

            <CardNfsDaRescisao rescisaoId={rescisao.id} nfs={rescisao.nfs} podeEditar={podeAnexar} />
          </>
        )}
      </div>
    </div>
  );
}

type NfDaRescisao = Pick<NfAnexoDoLancamento, "id" | "arquivo_nome" | "arquivo_tamanho_bytes" | "uploaded_at">;

/** As NFs da rescisão (decisão 322: várias), no desenho do `CardAnexo`. */
function CardNfsDaRescisao({
  rescisaoId,
  nfs,
  podeEditar,
}: {
  rescisaoId: string;
  nfs: NfDaRescisao[];
  podeEditar: boolean;
}) {
  const envio = useEnvioDeNfs("rescisao", rescisaoId);
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-california-red/10 p-2 shrink-0">
          <Receipt className="h-4 w-4 text-california-red" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold">Nota fiscal</h3>
            {nfs.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                <Check className="h-3 w-3" /> {nfs.length === 1 ? "anexado" : `${nfs.length} arquivos`}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            NF emitida pelo colaborador referente ao total líquido da rescisão. Pode ser mais de uma.
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {nfs.length === 0 && envio.fila.length === 0 && (
          <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center text-xs text-muted-foreground">
            {podeEditar ? "PDF, até 4 MB por arquivo" : "Nenhum arquivo anexado."}
          </div>
        )}
        <ArquivosDaNf arquivos={nfs} envio={envio} podeRemover={podeEditar} />
        {podeEditar && (
          <>
            {envio.campo}
            <Button
              type="button"
              size="sm"
              onClick={envio.escolher}
              disabled={envio.enviando}
              className="gap-1.5 bg-california-red hover:bg-california-red/90"
            >
              {envio.enviando ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {envio.enviando ? "Enviando…" : nfs.length > 0 ? "Adicionar arquivos" : "Anexar NF"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: RescisaoStatus }) {
  const cores: Record<RescisaoStatus, string> = {
    rascunho: "bg-muted text-muted-foreground",
    enviada_financeiro: "bg-blue-50 text-blue-700",
    paga: "bg-emerald-600 text-white",
    cancelada: "bg-muted text-muted-foreground line-through",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cores[status]}`}
    >
      {rescisaoStatusLabel(status)}
    </span>
  );
}

function LinhaVerba({
  rotulo,
  qtd,
  valor,
  dica,
}: {
  rotulo: string;
  qtd: string;
  valor: number;
  dica?: string;
}) {
  return (
    <tr>
      <td className="px-5 py-3">
        <p>{rotulo}</p>
        {dica && <p className="text-xs text-muted-foreground mt-0.5">{dica}</p>}
      </td>
      <td className="px-5 py-3 text-center text-muted-foreground">{qtd}</td>
      <td className="px-5 py-3 text-right font-medium tabular-nums">
        {brl.format(valor)}
      </td>
    </tr>
  );
}

function formatarDataHora(iso: string): string {
  const d = new Date(iso);
  return (
    d.toLocaleDateString("pt-BR") +
    " às " +
    d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
  );
}
