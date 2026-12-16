"use client";

/**
 * Decisão 311: a conferência da aprovação da linha da folha, o pop-up
 * "Aprovar PP-…" da PP: data de pagamento (a da folha, editável), como vai
 * ser pago (PIX já escolhido), o centro de custo e as retenções na fonte
 * (só com NF; já ligadas quando a NF destaca a retenção).
 */
import * as React from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Dica } from "./dica";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrency } from "@/lib/utils";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import type { RegimeTributarioFornecedor } from "@/lib/types";
import {
  retencoesDaNota,
  retencoesParaGravar,
  totalRetido,
  type EscolhaDaRetencao,
  type NfDaFolha,
} from "@/lib/financeiro/retencao-da-folha";
import type { ColaboradorPagamento } from "@/lib/financeiro/colaboradores-pagamento";
import type { AprovacaoDaFolhaInput, DocumentoDaAprovacao } from "../actions-folhas";
import { RetencaoDaFolha } from "./retencao-da-folha";
import type { DocumentoDaFolha } from "./nfs-da-folha";
import { RetencaoPorNota, baseDaNota, retencoesIniciais, retidoDaNota } from "./retencao-por-nota";
import type { SituacaoDoEmissor } from "@/lib/nf/emissor-da-nf";
import type { TomadorDaNf } from "../actions-aprovacao-da-folha";

const brl = (n: number) => formatCurrency(n, "BRL");
const dataBr = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const isoDe = (d: Date | null) =>
  d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";

export function ConferenciaDaAprovacaoDaFolha({
  open,
  onOpenChange,
  colaborador,
  rotulo,
  valor,
  dataPadrao,
  centroDeCusto,
  comRetencao,
  nf,
  documentos,
  tomadores,
  emissores,
  regime,
  erro,
  pendente,
  onAprovar,
}: {
  open: boolean;
  onOpenChange: (x: boolean) => void;
  colaborador: ColaboradorPagamento;
  /** "13° salário · 1ª parcela de 2026". */
  rotulo: string;
  valor: string;
  dataPadrao: string;
  centroDeCusto: string;
  /** Linha da parte PJ com NF anexada: o bloco de retenção aparece. */
  comRetencao: boolean;
  nf: NfDaFolha | null;
  /** Decisão 322: os arquivos da linha com mais de um; null com um só. */
  documentos: DocumentoDaFolha[] | null;
  tomadores: TomadorDaNf[];
  /** As NFs cujo emissor o financeiro precisa conferir. */
  emissores: Array<{ numero: string; situacao: Exclude<SituacaoDoEmissor, "ok"> }>;
  regime: RegimeTributarioFornecedor | null;
  erro: string | null;
  pendente: boolean;
  onAprovar: (aprovacao: AprovacaoDaFolhaInput) => void;
}) {
  const [data, setData] = React.useState(dataPadrao);
  const [forma, setForma] = React.useState<"pix" | "transferencia">("pix");
  const [escolha, setEscolha] = React.useState<EscolhaDaRetencao | null>(null);
  const [aviso, setAviso] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setData(dataPadrao);
      setForma("pix");
      setEscolha(null);
      setAviso(null);
    }
  }, [open, dataPadrao]);

  const base = Number(valor) || 0;
  const regimeDaLinha = colaborador.tipo_contratacao === "mei" ? ("mei" as const) : regime;
  const notas = documentos?.filter((d) => d.tipo === "nota_fiscal") ?? [];
  const [porNota, setPorNota] = React.useState(() => retencoesIniciais(notas, regimeDaLinha));
  const retido = documentos
    ? Math.round(notas.reduce((s, d) => s + retidoDaNota(porNota[d.id], baseDaNota(d, notas, base)), 0) * 100) / 100
    : totalRetido(escolha, base);
  const hoje = hojeEmSaoPauloIso();

  function aprovar() {
    setAviso(null);
    if (!data) {
      setAviso("Informe a data de pagamento.");
      return;
    }
    if (documentos) {
      if (notas.length > 0 && !colaborador.cnpj) {
        setAviso("O colaborador não tem CNPJ no cadastro: a NF entra em Notas Fiscais pelo CNPJ de quem emitiu. Peça ao RH para completar.");
        return;
      }
      const prontos: DocumentoDaAprovacao[] = [];
      for (const d of documentos) {
        if (d.tipo !== "nota_fiscal") {
          prontos.push({ anexo_id: d.id, tipo: d.tipo, nf: null, retencoes: [] });
          continue;
        }
        const x = porNota[d.id];
        const r = retencoesDaNota(x?.ligada ? x.escolha : null, baseDaNota(d, notas, base));
        if (!r.ok) {
          setAviso(`NF ${d.nf.numero}: ${r.message}`);
          return;
        }
        prontos.push({
          anexo_id: d.id,
          tipo: d.tipo,
          nf: {
            numero: d.nf.numero.trim(),
            emissao: d.nf.emissao,
            valor: d.nf.valor as number,
            tomador_estabelecimento_id: d.nf.tomador,
          },
          retencoes: r.retencoes,
        });
      }
      onAprovar({ data_pagamento: data, forma_pagamento: forma, nf: null, retencoes: [], documentos: prontos });
      return;
    }
    const r = retencoesParaGravar(escolha, base);
    if (!r.ok) {
      setAviso(r.message);
      return;
    }
    const destrinchada = r.retencoes.some((x) => x.imposto !== "NAO_DESTRINCHADO");
    // Com NF, ela entra no cadastro fiscal (decisão 311): número, emissão,
    // valor e CNPJ tomador completos. Sem eles, a NF fica como anexo e só a
    // retenção sem destrinchar é possível.
    const nfCompleta =
      comRetencao && colaborador.cnpj && nf && nf.numero.trim() && nf.emissao && (nf.valor ?? 0) > 0 && nf.tomador
        ? nf
        : null;
    if (destrinchada && !colaborador.cnpj) {
      setAviso("O colaborador não tem CNPJ no cadastro: a NF entra em Notas Fiscais pelo CNPJ de quem emitiu. Peça ao RH para completar.");
      return;
    }
    if (destrinchada && !nfCompleta) {
      setAviso("Complete a NF (número, emissão, valor e CNPJ tomador) na coluna da direita para reter destrinchado.");
      return;
    }
    onAprovar({
      data_pagamento: data,
      forma_pagamento: forma,
      nf: nfCompleta
        ? {
            numero: nfCompleta.numero.trim(),
            emissao: nfCompleta.emissao,
            valor: nfCompleta.valor as number,
            tomador_estabelecimento_id: nfCompleta.tomador,
          }
        : null,
      retencoes: r.retencoes,
      documentos: null,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="z-[60] flex max-h-[90vh] max-w-lg flex-col gap-0 overflow-hidden p-0" overlayClassName="z-[60]">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5 pt-6">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-baseline gap-2 pr-8">
              <span>Aprovar</span>
              <span className="text-california-red">{colaborador.nome}</span>
              <span className="ml-auto font-mono text-sm font-semibold text-muted-foreground">{brl(base)}</span>
            </DialogTitle>
            <DialogDescription>
              {rotulo} · enviada pelo RH. Data de pagamento da folha:{" "}
              <strong className="font-semibold text-foreground">{dataBr(dataPadrao)}</strong>.
            </DialogDescription>
          </DialogHeader>

          {(aviso || erro) && (
            <div className="flex items-start gap-2 rounded-lg border border-california-red/40 bg-california-red/5 p-3 text-sm text-california-red">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{aviso ?? erro}</span>
            </div>
          )}

          {emissores.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12.5px] text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                {emissores.map((e, i) => (
                  <p key={i}>
                    <b className="font-semibold">NF {e.numero || "sem número"}:</b>{" "}
                    {e.situacao === "outro"
                      ? "emitida por CNPJ diferente do cadastro."
                      : "confira no documento o CNPJ de quem emitiu antes de aprovar."}
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            <div className="space-y-4 px-4 py-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-bold">
                    Data de pagamento <span className="text-california-red">*</span>
                  </p>
                  <Dica texto="Vem com a data de pagamento da folha; mudar aqui vale só para este título." />
                  <span className="ml-auto text-[11px] text-muted-foreground">
                    Hoje é <strong className="font-semibold text-california-red">{dataBr(hoje)}</strong>
                  </span>
                </div>
                <DatePicker
                  id="aprovar-folha-data"
                  name="aprovar_folha_data"
                  value={data}
                  onDateChange={(d) => setData(isoDe(d))}
                />
                {data && data !== dataPadrao && (
                  <p className="text-[11px] text-muted-foreground">Fora da data da folha ({dataBr(dataPadrao)}).</p>
                )}
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-bold">Como vai ser pago</p>
                <Select value={forma} onValueChange={(v) => setForma(v as "pix" | "transferencia")}>
                  <SelectTrigger aria-label="Como vai ser pago" className="h-10 w-full text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[70]">
                    <SelectItem value="pix">PIX</SelectItem>
                    <SelectItem value="transferencia">Transferência</SelectItem>
                  </SelectContent>
                </Select>
                <div className="flex items-center gap-1.5 pt-0.5 text-xs">
                  <span className="text-muted-foreground">Centro de custo</span>
                  <span className="font-semibold">{centroDeCusto}</span>
                  <Dica texto="O da folha, pelo tipo da linha: 13° Salário no 13°, Serviços de Terceiros (PJ) na folha mensal de PJ. Folha não se paga com cartão." />
                </div>
              </div>
            </div>
            {notas.length > 0 && (
              <RetencaoPorNota
                notas={notas}
                regime={regimeDaLinha}
                quem={colaborador.razao_social || colaborador.nome}
                tomadores={tomadores}
                estado={porNota}
                onEstado={setPorNota}
                valorAPagar={base}
                desligado={pendente}
              />
            )}
            {!documentos && comRetencao && nf && (
              <RetencaoDaFolha
                valor={valor}
                nf={nf}
                quem={colaborador.razao_social || colaborador.nome}
                regime={regimeDaLinha}
                hibrido={colaborador.tipo_contratacao === "clt_recibo"}
                desligado={pendente}
                onChange={setEscolha}
              />
            )}
          </div>
        </div>
        <div className="flex flex-none items-center gap-2.5 border-t border-border bg-card px-6 py-4">
          <span className="text-[11px] text-muted-foreground">
            Cria o título a pagar
            {retido > 0 && (
              <span className="ml-1.5 text-foreground">
                · líquido <b className="font-mono font-semibold">{brl(Math.round((base - retido) * 100) / 100)}</b>
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={pendente}
            className="ml-auto rounded-lg border border-border bg-white px-3.5 py-2 text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={aprovar}
            disabled={pendente}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {pendente ? "Aprovando..." : "Aprovar"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
