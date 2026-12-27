"use client";

/**
 * O formulário de faturamento da NF (Tela 3.3), redesenhado na decisão 184
 * (protótipo aprovado em 16/10/2026, "C · Drawer que abre a nota"):
 *
 * - `origem` com uma linha  → "Faturar JOB-XXXX"
 * - `origem` com N linhas   → "Faturamento agrupado" (uma NF, vários jobs)
 * - `avulso`                → NF que não consome saldo de faturamento de job
 * - `leitura`               → nota já emitida (`nota-emitida-drawer.tsx`,
 *                             como era antes do redesenho)
 *
 * A nota já foi emitida no portal da prefeitura; aqui ela é registrada —
 * por isso o botão é "Faturar". Sem anexo, é o drawer de sempre; ao anexar
 * o PDF (área de arrastar no fim da seção Nota fiscal), o MESMO conteúdo se
 * alarga e a nota abre à esquerda para conferir. O formulário não é
 * remontado: rolagem e campos ficam onde estavam.
 *
 * Seções na ordem do fluxo: 1 Cliente e job (ou Jobs nesta NF) · 2 Valor e
 * classificação (só a avulsa) · Nota fiscal · Parcelas do recebimento.
 * Empresa (gerencial), regional e cliente vêm do job e não se escolhem. O
 * "+ Faturamento" (decisão 265) abre com o vínculo em cima: Job (o Novo
 * faturamento, decisão 256), Save avulso ou "Sem job" (cliente, empresa e
 * rateio como antes); a avulsa "referente a um job" saiu. O CNPJ do
 * tomador é campo nas duas notas, com
 * "Tomador no exterior, sem CNPJ". A competência é o mês da emissão: não é
 * campo.
 *
 * Recebimento antes da NF (decisão 130): o que o cliente já pagou pelas
 * notas (ou pelo BV) desta NF vira a parcela 1, travada e já quitada.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { format, addDays } from "date-fns";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  AlertCircle,
  CheckCircle2,
  CornerDownLeft,
  FileCheck2,
  FileText,
  HandCoins,
  Info,
  Layers,
  Lock,
  Paperclip,
  Plus,
  Scale,
  Send,
  Sheet,
  Trash2,
  Upload,
  X,
  XCircle,
  Split,
  Undo2,
} from "lucide-react";
import { ALIQUOTAS_IMPOSTO, ALIQUOTA_IMPOSTO_PADRAO } from "@/lib/impostos";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
} from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox, COMBOBOX_COMO_SELECT } from "@/components/ui/combobox";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { MaskedInput } from "@/components/ui/masked-input";
import { CnpjDaNota } from "@/components/clientes/cnpj-da-nota";
import type { CnpjDoCliente } from "@/lib/clientes/cnpjs";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PainelDocumento, enderecoParaVisualizar } from "@/components/documentos/painel-documento";
import { cn, formatCnpj, isValidCnpj } from "@/lib/utils";
import { formatDataAsHoraBr } from "@/lib/formatar-data-hora";
import { repartirEmJobESave, rotuloDaQuebra } from "@/lib/calculos/save-faturamento";
import {
  BotaoInfo,
  InfoFaturamentoModal,
  type InfoFaturamento,
} from "@/components/financeiro/info-faturamento-modal";
import type { ContatoCobranca } from "@/lib/data/contatos-cobranca";
import type { PlanoContaTipo, PlanoContaSubtipo, RateioLinhaInput } from "@/lib/types";
import { IMPOSTOS_RETIDOS_PELO_CLIENTE, type ImpostoRetido } from "@/lib/types";
import { RateioRegionalEditor } from "../contas-a-pagar/rateio-regional-editor";
import { carregarMesesDoNovoFaturamento, emitirFaturamento, uploadNfPdf, uploadPoPdf } from "./actions";
import type { FaturamentoPendenteRow, FaturadoRow } from "./faturamento-list";
import { chaveDoRecebidoAntes, chaveDoRecebidoDoJob, chaveInfoDoEnvio } from "./chave-info";
import type { MesDoNovoFaturamento } from "./meses-do-novo-faturamento";
import { somaDosRecebidos, type RecebidoAntesDaNf } from "./recebimento-antes-nf-dialog";
import type { AnexoDaPo } from "@/components/envio/anexos-da-po";
import { rotuloMes } from "@/lib/calculos/meses-trimestre";
import { aliquotasDaReforma, cnaeDoCalculo, cnaesVigentes, estabelecimentoDoCalculo, feriadosDoCalculo } from "@/lib/fiscal/cadastro";
import { codigoDoCnae, rotuloDoCnae } from "@/lib/fiscal/calculos";
import {
  avisoDaApuracao,
  cnaesQueBatemComASugestao,
  diaDoPisCofins,
  rotuloDoEstabelecimento,
  sugestaoDoCnpj,
  type FiscalDoFaturar,
} from "@/lib/fiscal/faturar";
import { ImpostosDestaNota } from "./impostos-desta-nota";
import { NotaEmitidaDrawer } from "./nota-emitida-drawer";
import { ehNotasDeSocio } from "@/lib/financeiro/notas-de-socio";
import { RejeitarEnvioDialog } from "./rejeitar-envio-dialog";
import { enviosParaDevolver, type EnvioParaDevolver } from "./envios-para-devolver";

export type DrawerState =
  /** `doNovo` (decisão 288): o Faturar do envio aberto pelo Novo faturamento,
   *  porque o job escolhido já tinha envio — guarda por onde a pessoa entrou. */
  | { modo: "origem"; linhas: FaturamentoPendenteRow[]; doNovo?: "avulso" | "adicional" }
  /** Decisão 265: o "+ Faturamento" — Job (o Novo faturamento), Save avulso ou Sem job. */
  | { modo: "avulso"; jobInicial?: string; vinculoInicial?: "job" | "save" | "sem_job" }
  /** Decisão 256: o financeiro fatura o job direto, no lugar do envio da produção. */
  | { modo: "adicional"; jobInicial?: string; valorInicial?: number; mesInicial?: string }
  | { modo: "leitura"; nota: FaturadoRow };

/** O que o botão `i` mostra sobre um job. */
export interface InfoJob {
  po: string | null;
  descricaoNf: string | null;
  contatos: ContatoCobranca[];
  /** Arquivos da PO anexados no envio (decisão 123). */
  anexos: AnexoDaPo[];
}

/**
 * Decisão 184: um job no que o Faturar precisa dele — a nota de job sai na
 * empresa, na regional e para o cliente do job (no envio e no Novo
 * faturamento).
 */
export interface JobDoFaturar {
  id: string;
  codigo: string;
  nome: string;
  /** Encerrado ou finalizado: aparece marcado na lista da avulsa. */
  encerrado: boolean;
  empresa_id: string | null;
  regional_id: string | null;
  cliente_id: string | null;
  /** O que o GP enviou para faturamento e ainda espera nota. */
  a_faturar_no_envio: number;
  faturamento_previsto: number;
  /** Notas de job emitidas (pelo envio ou pelo financeiro). */
  ja_faturado: number;
  /** Quanto do faturamento previsto é saldo em save (crédito do cliente). */
  save_previsto: number;
  /** Quanto das notas emitidas já foi item de save. */
  ja_faturado_save: number;
  /** O custo AR (repasse) do job: passa pela California e não é base de imposto. */
  repasse_ar: number;
  /** Job mensal (Fee, Always On) e Mídia Off: o Novo faturamento fatura um
   *  mês, e os meses se leem quando o job é escolhido
   *  (`carregarMesesDoNovoFaturamento`). */
  mensal: boolean;
}

/** Os CNPJs de um cliente: os do cadastro e os já usados em nota ou envio. */
export interface CnpjsDoCliente {
  /** O principal. */
  cadastro: string | null;
  /** O principal e os outros, inclusive os inativos (decisão 362). */
  todos: CnpjDoCliente[];
  usados: string[];
}

type Parcela = { valor: number; data_vencimento: string };

interface Props {
  state: DrawerState;
  onClose: () => void;
  /**
   * A nota saiu. `mensagem`: a NF, o CNPJ emissor, o valor e o job.
   * `apuracao`: em que Apuração os impostos dela entraram (módulo fiscal);
   * nulo quando o registro fiscal da nota falhou.
   */
  onEmitida: (mensagem: string, apuracao: string | null) => void;
  tipos: PlanoContaTipo[];
  subtipos: PlanoContaSubtipo[];
  empresas: Array<{ id: string; nome: string }>;
  clientes: Array<{ id: string; nome: string }>;
  fornecedores: Array<{ id: string; nome: string }>;
  /** Todas as regionais do tenant. O rateio da avulsa "Sem job" só oferece
   *  as da empresa (decisão 086). */
  regionais: Array<{ id: string; nome: string; ativo: boolean; empresa_id: string }>;
  proximoNf: string;
  /** PO, instrução do GP e contatos, por job — o conteúdo do botão `i`. */
  infoPorJob: Record<string, InfoJob>;
  /** O recebido antes da NF que espera a nota, pela chave da linha
   *  (`nota:<id>` ou `bv:<id>`) — decisão 130. */
  recebidosAntes: Record<string, RecebidoAntesDaNf[]>;
  /** Módulo fiscal (02/10/2026): o cadastro de impostos e as sugestões. */
  fiscal: FiscalDoFaturar;
  /** Decisão 184: empresa, regional e cliente de cada job. */
  jobs: JobDoFaturar[];
  /** Decisão 184: os CNPJs de cada cliente, para o CNPJ do tomador. */
  cnpjsPorCliente: Record<string, CnpjsDoCliente>;
  /** Decisão 247: os honorários padrão de cada cliente, de onde nascem os
   *  honorários do save avulso. */
  honorariosPorCliente: Record<string, number>;
  /** Decisão 288: o Novo faturamento troca de forma — o job escolhido com
   *  envio da produção vira o Faturar do envio; de lá, outro job (ou outro
   *  vínculo) volta ao Novo. */
  onTrocarNovo: (d: {
    jobId?: string;
    mes?: string | null;
    vinculo?: "job" | "save" | "sem_job";
    de: "avulso" | "adicional";
  }) => void;
  /** Decisão 288: abre a Planilha Interna do job, editável, por cima do
   *  Faturar. Sem a permissão, nulo (o botão some). */
  onVerPlanilha?: (job: { jobId: string; codigo: string; nome: string; valorAtual: number; mes: string | null }) => void;
  /** Decisão 288: o que cada job (e mês, no mensal) ainda tem a faturar no
   *  envio, somando todas as notas abertas — chave `jobId|AAAA-MM` (ou
   *  `jobId|` fora do mensal). O "Ajustar valor" só aparece na nota que
   *  encerra esse saldo. */
  saldoNoEnvio?: Record<string, number>;
  /** Decisão 288: o "Ajustar valor" — o valor certo da nota, e a planilha. */
  onAjustarValor?: (alvo: { jobId: string; codigo: string; nome: string; valorAtual: number; mes: string | null }) => void;
  /** Decisão 256: a última retenção de cada cliente (a mesma da baixa). */
  ultimasRetencoes: Record<string, { referencia: string; data: string; aliquotas: Record<string, number> }>;
  /** ADR 295: admin ou financeiro pode rejeitar envios pendentes. */
  podeRejeitar?: boolean;
  /** ADR 295: por job, true quando há NF do Novo Faturamento aberta sobre
   *  ele — muda o texto de aviso do RejeitarEnvioDialog. */
  novoFaturamentoAbertoPorJob?: Record<string, boolean>;
  /** ADR 295: ID do jobs_envio_faturamento por chave do envio
   *  (chaveInfoDoEnvio), para passar ao Server Action de rejeição. */
  envioIdPorChave?: Record<string, string>;
  /** A fila inteira: o envio devolvido sai também das outras notas dele. */
  pendentes?: FaturamentoPendenteRow[];
  /** ADR 295: chamado quando um envio é rejeitado — o pai exibe toast e
   *  atualiza a lista. */
  onRejeitadoEnvio?: (codigoJob: string) => void;
}

export function FaturarDrawer(props: Props) {
  if (props.state.modo === "leitura") {
    return (
      <NotaEmitidaDrawer
        nota={props.state.nota}
        onClose={props.onClose}
        empresas={props.empresas}
        infoPorJob={props.infoPorJob}
        fiscal={props.fiscal}
      />
    );
  }
  return <FormularioDeFaturar {...props} state={props.state} />;
}

/** O recebido antes da NF das notas (ou do BV) destas linhas, do mais
 *  antigo para o mais novo. Cada nota conta uma vez. */
function recebidosDasLinhas(
  linhas: FaturamentoPendenteRow[],
  recebidosAntes: Record<string, RecebidoAntesDaNf[]>,
): RecebidoAntesDaNf[] {
  const chaves = new Set(
    linhas
      .map((l) => chaveDoRecebidoAntes(l.envio_nota_id, l.origem_tipo === "bv" ? l.origem_id : null))
      .filter((k): k is string => k !== null),
  );
  return [...chaves].flatMap((k) => recebidosAntes[k] ?? []).sort((a, b) => a.data.localeCompare(b.data));
}

function centavos(n: number): number {
  return Math.round(n * 100) / 100;
}

/** O crédito do save avulso (decisão 247): o principal da nota, a mesma
 *  conta do saldo de save de um job — NF × (1 − imposto) ÷ (1 + honorários).
 *  O banco grava o mesmo número (`saves_avulsos.credito`). */
function creditoDoSaveAvulso(valorNf: number, honorarios: number, imposto: number): number {
  return Math.round(((valorNf * (1 - imposto / 100)) / (1 + honorarios / 100)) * 100) / 100;
}

function formatMoney(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarData(iso: string): string {
  if (!iso) return "—";
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
}

// ---------------------------------------------------------------------------
// Peças de layout
// ---------------------------------------------------------------------------

function Secao({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3.5">
      <div className="flex min-h-[28px] items-center gap-2">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-california-red/10 font-mono text-[10.5px] font-bold text-california-red">
          {n}
        </span>
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{titulo}</h3>
      </div>
      {children}
    </section>
  );
}

function Campo({
  rotulo,
  obrigatorio,
  ajuda,
  htmlFor,
  children,
}: {
  rotulo: string;
  obrigatorio?: boolean;
  ajuda?: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={htmlFor}>
        {rotulo} {obrigatorio && <span className="text-california-red">*</span>}
      </Label>
      {children}
      {ajuda && <p className="text-[11.5px] text-muted-foreground text-pretty">{ajuda}</p>}
    </div>
  );
}

/** Um arquivo da PO no formulário (decisão 234): o do envio (`envio_anexo_id`)
 *  ou o anexado aqui, já no bucket (`path`). `url`: só o anexado aqui abre,
 *  pelo arquivo local. */
interface ArquivoDaPo {
  nome: string;
  url: string | null;
  envio_anexo_id: string | null;
  path: string;
  mime_type: "application/pdf" | "image/png" | "image/jpeg";
  tamanho_bytes: number | null;
}

const MIME_DA_PO = new Set(["application/pdf", "image/png", "image/jpeg"]);

/** O Nº e o anexo da PO, opcionais (decisão 234). O mesmo par na avulsa e na
 *  nota de job — nesta, já com o que a produção mandou no envio. */
function CamposDaPo({
  numero,
  onNumero,
  arquivos,
  onArquivos,
  disabled,
}: {
  numero: string;
  onNumero: (v: string) => void;
  arquivos: ArquivoDaPo[];
  onArquivos: (a: ArquivoDaPo[]) => void;
  disabled?: boolean;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  async function anexar(f: File) {
    setErro(null);
    setEnviando(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const res = await uploadPoPdf(fd);
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      onArquivos([
        ...arquivos,
        {
          nome: res.nome_arquivo,
          url: URL.createObjectURL(f),
          envio_anexo_id: null,
          path: res.path,
          mime_type: res.mime_type,
          tamanho_bytes: res.tamanho_bytes,
        },
      ]);
    } catch {
      setErro("Não foi possível anexar agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }
  return (
    <div className="grid grid-cols-2 gap-3.5">
      <Campo rotulo="Nº da PO">
        <Input value={numero} onChange={(e) => onNumero(e.target.value)} placeholder="Opcional" maxLength={120} disabled={disabled} />
      </Campo>
      <Campo rotulo="Anexo da PO">
        <input
          ref={input}
          type="file"
          accept="application/pdf,image/png,image/jpeg"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void anexar(f);
            e.target.value = "";
          }}
        />
        {arquivos.length > 0 ? (
          <div className="space-y-1.5">
            {arquivos.map((a, i) => (
              <div key={a.envio_anexo_id ?? a.path} className="flex h-11 items-center gap-2.5 rounded-lg border border-border bg-muted/50 px-3 text-[12.5px]">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                {a.url ? (
                  <a href={a.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">
                    {a.nome}
                  </a>
                ) : (
                  <span className="min-w-0 flex-1 truncate">{a.nome}</span>
                )}
                {a.envio_anexo_id && <span className="shrink-0 text-[11px] text-muted-foreground">do envio</span>}
                <button
                  type="button"
                  onClick={() => onArquivos(arquivos.filter((_, j) => j !== i))}
                  disabled={disabled}
                  aria-label="Remover anexo da PO"
                  title="Remover anexo da PO"
                  className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-california-red"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => input.current?.click()}
              disabled={disabled || enviando}
              className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-muted-foreground transition-colors hover:text-california-red disabled:cursor-wait disabled:opacity-60"
            >
              <Plus className="h-3 w-3" />
              {enviando ? "Enviando..." : "Anexar outro arquivo"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={disabled || enviando}
            className="flex h-11 w-full items-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-3 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:border-california-red/50 hover:text-foreground disabled:cursor-wait disabled:opacity-60"
          >
            <Paperclip className="h-3.5 w-3.5" />
            {enviando ? "Enviando..." : "Anexar a PO (opcional)"}
          </button>
        )}
        {erro && <p className="text-[11.5px] font-semibold text-california-red">{erro}</p>}
      </Campo>
    </div>
  );
}

/** A PO de cada job na nota de job: a chave do envio (job e mês). */
type PoDoJob = { numero: string; arquivos: ArquivoDaPo[] };

/** O que vem do job e não se edita aqui: cliente, empresa, regional. */
function FaixaDoJob({ itens }: { itens: Array<{ rotulo: string; valor: React.ReactNode }> }) {
  return (
    <div
      className="grid gap-3 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5"
      style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}
    >
      {itens.map((i) => (
        <Tooltip key={i.rotulo}>
          <TooltipTrigger asChild>
            <div className="min-w-0 cursor-default">
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                <Lock className="h-2.5 w-2.5" />
                {i.rotulo}
              </p>
              <p className="truncate text-[13px] font-medium text-foreground">{i.valor}</p>
            </div>
          </TooltipTrigger>
          <TooltipContent>Vem do job — não se escolhe aqui.</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}

function Segmentado<T extends string>({
  valor,
  opcoes,
  onChange,
}: {
  valor: T;
  opcoes: Array<[T, string]>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-center rounded-lg border border-border bg-muted p-0.5">
      {opcoes.map(([v, l]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={cn(
            "whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
            valor === v ? "bg-white text-california-red shadow-sm" : "text-muted-foreground",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/** Decisão 292: Integral × Parcial dentro da linha do job. */
function SegmentadoPequeno({ valor, onChange }: { valor: "total" | "parcial"; onChange: (v: "total" | "parcial") => void }) {
  return (
    <div className="flex shrink-0 items-center rounded-md border border-border bg-muted p-0.5">
      {([["total", "Integral"], ["parcial", "Parcial"]] as const).map(([v, l]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={cn(
            "whitespace-nowrap rounded px-2 py-1 text-[11px] font-semibold transition-colors",
            valor === v ? "bg-white text-california-red shadow-sm" : "text-muted-foreground",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// O formulário
// ---------------------------------------------------------------------------

/**
 * Decisão 288: "Ajustar valor" e "Planilha", ao lado do job na nota. O
 * Ajustar só no Valor integral (no parcial não há o que ajustar); os dois
 * só para quem edita a planilha pelo Faturamento.
 */
function BotoesDaPlanilha({
  job,
  onVerPlanilha,
  onAjustarValor,
}: {
  job: { jobId: string; codigo: string; nome: string; valorAtual: number; mes: string | null };
  onVerPlanilha?: Props["onVerPlanilha"];
  onAjustarValor?: Props["onAjustarValor"];
}) {
  if (!onVerPlanilha && !onAjustarValor) return null;
  const classe =
    "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-border bg-white px-2 text-[11.5px] font-semibold text-muted-foreground transition-colors hover:border-california-red/40 hover:text-foreground";
  return (
    <div className="flex shrink-0 flex-col items-stretch gap-1.5">
      {onAjustarValor && (
        <button
          type="button"
          title="Digitar o valor certo a faturar e ajustar a planilha"
          onClick={() => onAjustarValor(job)}
          className={classe}
        >
          <Scale className="h-3.5 w-3.5" />
          Ajustar valor
        </button>
      )}
      {onVerPlanilha && (
        <button
          type="button"
          title="Ver ou editar a Planilha Interna do job"
          onClick={() => onVerPlanilha(job)}
          className={classe}
        >
          <Sheet className="h-3.5 w-3.5" />
          Planilha
        </button>
      )}
    </div>
  );
}

/** Referência estável: fora do Faturar do envio não há linhas. */
const SEM_LINHAS: FaturamentoPendenteRow[] = [];
const SEM_SALDO: Record<string, number> = {};

function FormularioDeFaturar({
  state,
  onClose,
  onEmitida,
  tipos,
  subtipos,
  empresas,
  clientes,
  regionais,
  proximoNf,
  infoPorJob,
  recebidosAntes,
  fiscal,
  jobs,
  cnpjsPorCliente,
  honorariosPorCliente,
  onTrocarNovo,
  onVerPlanilha,
  onAjustarValor,
  saldoNoEnvio = SEM_SALDO,
  ultimasRetencoes,
  podeRejeitar = false,
  novoFaturamentoAbertoPorJob = {},
  envioIdPorChave = {},
  pendentes = [],
  onRejeitadoEnvio,
}: Props & { state: Exclude<DrawerState, { modo: "leitura" }> }) {
  const router = useRouter();
  const cad = fiscal.cadastro;

  // Decisão 265: o "+ Faturamento" abre um formulário só, com o vínculo em
  // cima — Job (o Novo faturamento da 256: a nota é do job e fecha o envio
  // da produção), Save avulso ou Sem job. A avulsa "referente a um job"
  // (184) saiu: extra de job ganha orçamento próprio. A linha do saldo do
  // Novo faturamento abre direto no Job, sem a escolha.
  // Decisão 247: "Save avulso" é a avulsa sem job cujo valor vira crédito
  // do cliente, consumido depois nos jobs dele.
  const [vinculoEscolhido, setVinculo] = React.useState<"job" | "save" | "sem_job">(
    state.modo === "avulso" ? (state.vinculoInicial ?? "job") : "job",
  );
  const adicional = state.modo === "adicional" || (state.modo === "avulso" && vinculoEscolhido === "job");
  const avulso = state.modo === "avulso" || adicional;
  const linhas = state.modo === "origem" ? state.linhas : SEM_LINHAS;
  // Decisão 288: o Faturar do envio aberto pelo Novo faturamento mantém o
  // título e, em cima, o vínculo e o job, trocáveis.
  const doNovo = state.modo === "origem" ? state.doNovo : undefined;
  const primeira = linhas[0] ?? null;
  // Decisão 188: a nota do envio em lote, quando todas as linhas são dela. É
  // UMA nota pedida pelo cliente, com a parte de cada job: tomador, CNPJ,
  // descritivo e vencimentos vêm dela.
  const loteDaNota =
    primeira?.lote && linhas.every((l) => l.lote?.lote_nota_id === primeira.lote?.lote_nota_id)
      ? primeira.lote
      : null;
  const origemTipo: "job" | "bv" | "avulso" = primeira?.origem_tipo ?? "avulso";
  const ehBv = origemTipo === "bv";

  const [pending, startTransition] = React.useTransition();
  const [erro, setErro] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<InfoFaturamento | null>(null);
  // ADR 295: o envio que está sendo rejeitado — abre o RejeitarEnvioDialog.
  const [devolvendo, setDevolvendo] = React.useState<EnvioParaDevolver[] | null>(null);

  const jobPorId = React.useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs]);
  const nomeDaEmpresa = (id: string | null) => empresas.find((e) => e.id === id)?.nome ?? "—";
  const nomeDaRegional = (id: string | null) => regionais.find((r) => r.id === id)?.nome ?? "—";
  const nomeDoCliente = (id: string | null) => clientes.find((c) => c.id === id)?.nome ?? "—";

  // ---- Avulsa: cliente e job ------------------------------------------------
  const vinculo = state.modo === "adicional" ? ("job" as const) : vinculoEscolhido;
  const ehSave = avulso && vinculo === "save";
  const [jobRefId, setJobRefId] = React.useState(state.modo !== "origem" ? (state.jobInicial ?? "") : "");
  const [mesEscolhido, setMesEscolhido] = React.useState(state.modo === "adicional" ? (state.mesInicial ?? "") : "");
  const jobRef = avulso && vinculo === "job" ? (jobPorId.get(jobRefId) ?? null) : null;
  // Decisão 345: o Faturar do envio de job, aberto pela fila ou
  // pelo Novo (decisão 288), também ganha o Adicionar job. O job de
  // referência (cliente e empresa) é o da primeira linha do envio.
  const envioComExtras = state.modo === "origem" && origemTipo === "job" && !ehBv;
  const jobBase =
    jobRef ?? (envioComExtras && primeira ? (jobPorId.get(primeira.job_id ?? primeira.origem_id) ?? null) : null);
  // Decisão 292: as outras linhas do Novo faturamento. A 1ª continua
  // sendo o job de cima, como antes.
  type LinhaExtra = { chave: string; jobId: string; mes: string; valor: number; modo: "total" | "parcial" };
  const [extras, setExtras] = React.useState<LinhaExtra[]>([]);
  const [escolhendoJob, setEscolhendoJob] = React.useState(false);
  const [mesesExtras, setMesesExtras] = React.useState<Record<string, MesDoNovoFaturamento[] | "erro">>({});
  const idsMensaisExtras = [...new Set(extras.map((x) => x.jobId).filter((id) => jobPorId.get(id)?.mensal))].join(",");
  React.useEffect(() => {
    if (!idsMensaisExtras) return;
    let vivo = true;
    for (const id of idsMensaisExtras.split(",")) {
      if (mesesExtras[id] !== undefined) continue;
      carregarMesesDoNovoFaturamento(id)
        .then((r) => { if (vivo) setMesesExtras((m) => ({ ...m, [id]: r.ok ? r.meses : "erro" })); })
        .catch(() => { if (vivo) setMesesExtras((m) => ({ ...m, [id]: "erro" })); });
    }
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsMensaisExtras]);
  const [clienteSemJob, setClienteSemJob] = React.useState("");
  // A PO da avulsa (decisão 234): opcional, número e arquivos.
  const [numeroPo, setNumeroPo] = React.useState("");
  const [poArquivos, setPoArquivos] = React.useState<ArquivoDaPo[]>([]);
  const [empresaSemJob, setEmpresaSemJob] = React.useState("");
  // O save avulso (decisão 247): o nome que o financeiro dá, e os honorários
  // e o imposto que separam o crédito (o principal) do valor da nota.
  const [nomeSave, setNomeSave] = React.useState("");
  const [honSave, setHonSave] = React.useState("");
  const [impSave, setImpSave] = React.useState(String(ALIQUOTA_IMPOSTO_PADRAO));
  React.useEffect(() => {
    if (clienteSemJob) setHonSave(String(honorariosPorCliente[clienteSemJob] ?? 0).replace(".", ","));
  }, [clienteSemJob]); // eslint-disable-line react-hooks/exhaustive-deps
  const pctSave = Number(honSave.replace(",", ".").trim());
  const honSaveOk = honSave.trim() !== "" && Number.isFinite(pctSave) && pctSave >= 0 && pctSave < 1000;
  // Rateio de regional da avulsa "Sem job" (decisão 086). Nasce com uma
  // linha em branco, como a despesa sem job: não há de onde sugerir.
  const [rateio, setRateio] = React.useState<RateioLinhaInput[]>([{ regional_id: "", percentual: 100 }]);

  // O job da nota de job (no BV, o job de onde o BV saiu).
  const jobDaOrigem = primeira ? (jobPorId.get(primeira.job_id ?? primeira.origem_id) ?? null) : null;
  const clienteId = avulso
    ? vinculo === "job"
      ? (jobRef?.cliente_id ?? "")
      : clienteSemJob
    : (primeira?.cliente_id ?? "");
  const empresaId = avulso
    ? vinculo === "job"
      ? (jobRef?.empresa_id ?? "")
      : empresaSemJob
    : primeira?.empresa_id || (jobDaOrigem?.empresa_id ?? "");
  const clienteNome = avulso ? (clienteId ? nomeDoCliente(clienteId) : "") : (primeira?.contraparte_nome ?? "");

  const regionaisDaEmpresa = React.useMemo(
    () => regionais.filter((r) => r.empresa_id === empresaSemJob),
    [regionais, empresaSemJob],
  );
  // Trocar a empresa limpa as regionais que não são dela: o banco recusaria.
  React.useEffect(() => {
    setRateio((atual) =>
      atual.map((l) =>
        l.regional_id && !regionaisDaEmpresa.some((r) => r.id === l.regional_id) ? { ...l, regional_id: "" } : l,
      ),
    );
  }, [regionaisDaEmpresa]);

  // ---- CNPJ do tomador (decisão 184) ----------------------------------------
  // Campo nas duas notas: na avulsa nasce com o do cadastro do cliente; na de
  // job, com o do envio. Cliente no exterior: a nota sai para a subsidiária
  // brasileira (outro CNPJ) ou sem CNPJ.
  const cnpjDoEnvio = primeira?.cnpj_tomador ?? "";
  const [cnpjTomador, setCnpjTomador] = React.useState(avulso ? "" : cnpjDoEnvio);
  const [exterior, setExterior] = React.useState(!avulso && (primeira?.tomador_exterior ?? false));
  const [naoInformado, setNaoInformado] = React.useState(false);
  // O campo tem máscara e guarda o texto dele: trocar o CNPJ por fora (o
  // cliente mudou, ou clicou num CNPJ já usado) remonta o campo.
  const [cnpjVersao, setCnpjVersao] = React.useState(0);
  function usarCnpj(c: string) {
    setCnpjTomador(c);
    setCnpjVersao((v) => v + 1);
  }
  React.useEffect(() => {
    if (avulso) usarCnpj(clienteId ? (cnpjsPorCliente[clienteId]?.cadastro ?? "") : "");
  }, [clienteId]); // eslint-disable-line react-hooks/exhaustive-deps
  const cnpjDaNota = exterior || naoInformado ? "" : cnpjTomador;

  // ---- Valor e classificação (avulsa) ---------------------------------------
  const [avValor, setAvValor] = React.useState(state.modo === "adicional" ? (state.valorInicial ?? 0) : 0);
  // Decisão 288: no Novo faturamento, Valor integral × Faturamento parcial,
  // como no Faturar do envio.
  const [modoNovo, setModoNovo] = React.useState<"total" | "parcial">("total");
  const [avTipoId, setAvTipoId] = React.useState("");
  const [avSubtipoId, setAvSubtipoId] = React.useState("");
  const ehNotaDeSocio = avulso && vinculo === "sem_job" && ehNotasDeSocio(tipos, subtipos, avSubtipoId);
  // O save avulso sai sempre em 01 · Receita · Save (decisão 247), e o
  // subtipo Save é só dele: não aparece na escolha das outras avulsas.
  const tipoReceita = tipos.find((t) => t.codigo === "01") ?? null;
  const subtipoSave = tipoReceita ? (subtipos.find((s) => s.tipo_id === tipoReceita.id && s.nome === "Save") ?? null) : null;
  const subtiposDoTipo = avTipoId
    ? subtipos.filter((s) => s.tipo_id === avTipoId && s.ativo && s.id !== subtipoSave?.id)
    : [];
  // O crédito do cliente: o principal da nota (como o saldo de save de um job).
  const creditoSave = creditoDoSaveAvulso(avValor, honSaveOk ? pctSave : 0, Number(impSave) || 0);

  // ---- Jobs nesta NF ----------------------------------------------------------
  // Decisão 123: as linhas são PARCELAS (vencimentos); a nota do envio junta
  // as dela. Uma nota só = o Faturar de uma nota do envio.
  const chaveNota = (l: FaturamentoPendenteRow) => l.envio_nota_id ?? l.envio_parcela_id ?? l.origem_id;
  const umaNotaSo = new Set(linhas.map(chaveNota)).size === 1;
  const [removidos, setRemovidos] = React.useState<Set<string>>(new Set());
  const itensAtivos = linhas.filter((l) => !removidos.has(l.envio_parcela_id ?? l.origem_id));
  const [modoValor, setModoValor] = React.useState<"total" | "parcial">("total");
  const [valores, setValores] = React.useState<Record<string, number>>(() =>
    Object.fromEntries(linhas.map((l) => [l.envio_parcela_id ?? l.origem_id, l.saldo])),
  );
  const notasAtivas = new Set(itensAtivos.map(chaveNota)).size;
  // Decisão 288: o "Ajustar valor" leva o job (ou o mês, no mensal) ao
  // valor da nota. Só quando esta nota encerra o que o job ainda tem a
  // faturar no envio — no lote também (aparece na última nota aberta do
  // job). Se sobra saldo do job em outra nota, o ajuste se repartiria por
  // ela: ali fica só o botão Planilha. Fora do job encerrado.
  const notaCobreOJobInteiro = (jobId: string) => {
    const job = jobPorId.get(jobId);
    if (!job || job.encerrado) return false;
    const porMes = new Map<string, number>();
    for (const x of itensAtivos) {
      if ((x.job_id ?? x.origem_id) !== jobId) continue;
      const k = `${jobId}|${x.mes_referencia?.slice(0, 7) ?? ""}`;
      porMes.set(k, (porMes.get(k) ?? 0) + x.saldo);
    }
    if (porMes.size === 0) return false;
    return [...porMes].every(([k, v]) => Math.abs(centavos(v) - centavos(saldoNoEnvio[k] ?? 0)) < 0.01);
  };
  const jobsAtivos = new Set(itensAtivos.map((l) => l.origem_id)).size;
  // A PO da nota de job (decisão 234): uma por job (e mês), já com o que a
  // produção mandou no envio; o financeiro completa ou troca aqui. BV não
  // tem PO.
  const chavePo = (l: FaturamentoPendenteRow) => (l.job_id ? chaveInfoDoEnvio(l.job_id, l.mes_referencia) : l.origem_id);
  const jobsDaPo = React.useMemo(() => {
    if (avulso || ehBv) return [];
    const vistos = new Map<string, { chave: string; jobId: string | null; mes: string | null; rotulo: string }>();
    for (const l of itensAtivos) {
      const k = chavePo(l);
      if (!vistos.has(k)) {
        vistos.set(k, {
          chave: k,
          jobId: l.job_id,
          mes: l.mes_referencia,
          rotulo: `${l.codigo ?? l.descricao}${l.mes_referencia ? ` · ${rotuloMes(l.mes_referencia)}` : ""}`,
        });
      }
    }
    return [...vistos.values()];
    // `chavePo` só lê a linha.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itensAtivos, avulso, ehBv]);
  const [poDosJobs, setPoDosJobs] = React.useState<Record<string, PoDoJob>>(() => {
    const ini: Record<string, PoDoJob> = {};
    if (avulso || ehBv) return ini;
    for (const l of linhas) {
      const k = chavePo(l);
      if (ini[k]) continue;
      const dados = infoPorJob[k] ?? (l.job_id ? infoPorJob[l.job_id] : undefined);
      ini[k] = {
        numero: dados?.po ?? "",
        arquivos: (dados?.anexos ?? []).flatMap((a) =>
          MIME_DA_PO.has(a.mime_type)
            ? [{
                nome: a.nome_arquivo,
                url: null,
                envio_anexo_id: a.id,
                path: a.path,
                mime_type: a.mime_type as ArquivoDaPo["mime_type"],
                tamanho_bytes: a.tamanho_bytes,
              }]
            : [],
        ),
      };
    }
    return ini;
  });
  const mudarPo = (k: string, m: Partial<PoDoJob>) =>
    setPoDosJobs((atual) => ({ ...atual, [k]: { ...(atual[k] ?? { numero: "", arquivos: [] }), ...m } }));
  // Quem mandou cada job ou BV desta nota (decisão 136). Na nota do lote
  // os jobs foram juntos: uma linha só, sem o código.
  const autores = [
    ...new Map(
      linhas
        .filter((l) => l.autor_nome)
        .map((l) => [
          loteDaNota ? `lote:${l.autor_nome}:${l.autor_em}` : `${l.origem_tipo}:${l.codigo ?? l.origem_id}`,
          { codigo: l.codigo, nome: l.autor_nome as string, em: l.autor_em, bv: l.origem_tipo === "bv" },
        ]),
    ).values(),
  ];
  const autorDoDescritivo = linhas.find((l) => l.origem_tipo === "job" && l.autor_nome)?.autor_nome ?? null;

  // Decisão 292: as outras linhas do Novo faturamento, cada uma com o seu
  // mês, o que falta faturar e o seu Integral × Parcial. O job (ou o mês)
  // que o GP enviou entra pela parcela do envio, com o valor do GP.
  const linhasExtras = extras.map((x) => {
    const job = jobPorId.get(x.jobId) ?? null;
    const carregados = mesesExtras[x.jobId];
    const meses = job?.mensal && Array.isArray(carregados) ? carregados : [];
    const mesSelX = job?.mensal ? (meses.find((m) => m.mes === x.mes) ?? null) : null;
    const envio = job?.mensal ? (mesSelX?.a_faturar_no_envio ?? 0) : (job?.a_faturar_no_envio ?? 0);
    const doEnvio = envio > 0.004;
    const previsto = doEnvio ? envio : job?.mensal ? (mesSelX?.faturamento ?? 0) : (job?.faturamento_previsto ?? 0);
    const ja = doEnvio ? 0 : job?.mensal ? (mesSelX?.ja_faturado ?? 0) : (job?.ja_faturado ?? 0);
    const falta = centavos(previsto - ja);
    const modo = x.modo;
    const valor = modo === "total" ? Math.max(0, falta) : x.valor;
    const saldoProprio = job ? centavos(job.faturamento_previsto - job.save_previsto - (job.ja_faturado - job.ja_faturado_save)) : 0;
    const saveRest = job ? Math.max(0, centavos(job.save_previsto - job.ja_faturado_save)) : 0;
    const p = repartirEmJobESave(valor, Math.max(0, saldoProprio));
    const save = doEnvio ? 0 : Math.min(p.save, saveRest);
    return {
      ...x,
      job,
      meses,
      mesSel: mesSelX,
      doEnvio,
      previsto,
      ja,
      falta,
      modo,
      valor,
      parte: { job: centavos(valor - save), save },
      pronta: Boolean(job && (!job.mensal || mesSelX)),
    };
  });
  const totalExtras = adicional || envioComExtras ? centavos(linhasExtras.reduce((t, l) => t + (l.pronta ? l.valor : 0), 0)) : 0;
  const totalNf = adicional
    ? centavos(avValor + totalExtras)
    : avulso
    ? avValor
    : centavos(itensAtivos.reduce((s, l) => s + (valores[l.envio_parcela_id ?? l.origem_id] ?? 0), 0) + totalExtras);
  const saldoTotal = itensAtivos.reduce((s, l) => s + l.saldo, 0);
  const volta = Math.max(saldoTotal - (totalNf - totalExtras), 0);
  const diverge = !avulso && volta > 0.01;

  // Recebido antes da NF (decisão 130): vira a parcela 1, travada. O da
  // nota do envio (ou do BV) entra sozinho. Decisão 256: o recebimento preso
  // só ao job (registrado na conciliação) aparece para associar; só os
  // associados entram na nota. O Faturar não registra recebimento.
  const idsDosJobsDaNota = adicional
    ? jobRef
      ? [...new Set([jobRef.id, ...extras.map((x) => x.jobId)])]
      : []
    : avulso
      ? []
      : [...new Set([...itensAtivos.filter((l) => l.origem_tipo === "job").map((l) => l.job_id ?? l.origem_id), ...extras.map((x) => x.jobId)])];
  const recebidosDoJob = idsDosJobsDaNota.flatMap((id) => recebidosAntes[chaveDoRecebidoDoJob(id)] ?? []);
  const [associados, setAssociados] = React.useState<Set<string>>(new Set());
  const recebidosAssociados = recebidosDoJob.filter((r) => associados.has(r.id));
  const recebidosDaNf = adicional
    ? recebidosAssociados
    : avulso
      ? []
      : [...recebidosDasLinhas(itensAtivos, recebidosAntes), ...recebidosAssociados].sort((a, b) =>
          a.data.localeCompare(b.data),
        );
  const antesTotal = somaDosRecebidos(recebidosDaNf);
  const temAntes = antesTotal > 0;
  const antesData = recebidosDaNf[0]?.data ?? "";
  const restoNf = centavos(totalNf - antesTotal);

  /** O conteúdo do modal `i` para um job desta nota. */
  function montarInfo(
    jobId: string | null,
    referencia: string,
    opcoes: {
      quebra?: { job: number; save: number } | null;
      codigoJob?: string | null;
      ehBv?: boolean;
      descritivoNota?: string | null;
      cnpj?: string | null;
      cnaeSugerido?: string | null;
    } = {},
  ): InfoFaturamento {
    const dados = jobId ? infoPorJob[jobId] : undefined;
    if (opcoes.ehBv) {
      return { referencia, pos: [], descricaoNf: null, contatos: [], quebra: opcoes.quebra ?? null, ehBv: true };
    }
    return {
      referencia,
      pos: [{ job: opcoes.codigoJob ?? "", po: dados?.po ?? null }],
      descricaoNf: opcoes.descritivoNota ?? dados?.descricaoNf ?? null,
      anexosPo: dados?.anexos ?? [],
      cnpj: opcoes.cnpj ?? null,
      cnaeSugerido: opcoes.cnaeSugerido ?? null,
      contatos: dados?.contatos ?? [],
      quebra: opcoes.quebra ?? null,
    };
  }

  // ---- Nota fiscal ------------------------------------------------------------
  const [dataEmissao, setDataEmissao] = React.useState(format(new Date(), "yyyy-MM-dd"));
  const dataDasListas = dataEmissao || format(new Date(), "yyyy-MM-dd");
  // O CNPJ emissor vem pela regra de antes (Hitlab vem com a Hitlab; senão o
  // último usado para o CNPJ do cliente), refeita quando o job ou o cliente
  // da avulsa muda, enquanto ninguém escolheu outro.
  const sugestao = React.useMemo(
    () =>
      sugestaoDoCnpj(
        fiscal,
        empresaId || cnpjDaNota
          ? { cnpj_tomador: cnpjDaNota || null, empresa_id: empresaId, contraparte_nome: clienteNome }
          : null,
      ),
    [fiscal, empresaId, cnpjDaNota, clienteNome],
  );
  const [estabId, setEstabId] = React.useState(sugestao.estabelecimentoId ?? "");
  const [estabTocado, setEstabTocado] = React.useState(false);
  const [numeroNf, setNumeroNf] = React.useState(
    sugestao.estabelecimentoId ? (fiscal.proximaNfPorEstab[sugestao.estabelecimentoId] ?? "") : proximoNf,
  );
  React.useEffect(() => {
    if (estabTocado || !sugestao.estabelecimentoId || sugestao.estabelecimentoId === estabId) return;
    setEstabId(sugestao.estabelecimentoId);
    setNumeroNf(fiscal.proximaNfPorEstab[sugestao.estabelecimentoId] ?? "");
  }, [sugestao.estabelecimentoId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Classificação fiscal da nota: o id de um CNAE da lista do CNPJ emissor.
  const [cnaeId, setCnaeId] = React.useState("");
  const estabsAtivos = cad.estabelecimentos.filter((e) => e.ativo);
  const estabEscolhido = estabsAtivos.find((e) => e.id === estabId) ?? null;
  const estabDoCalculo = estabEscolhido ? estabelecimentoDoCalculo(cad, estabEscolhido, dataDasListas) : null;
  const cnaesDoEstab = estabEscolhido ? cnaesVigentes(cad, estabEscolhido.id, dataDasListas) : [];
  const cnaeEscolhido = cnaesDoEstab.find((c) => c.id === cnaeId) ?? null;
  const cnaeSugerido = (() => {
    const s = new Set(linhas.map((l) => l.cnae_sugerido?.trim()).filter((c): c is string => Boolean(c)));
    return s.size === 1 ? [...s][0] : null;
  })();
  // O 82.30-0-01 aparece duas vezes (12.08 e 17.10); o sugerido pelo GP vem
  // marcado, sem vir escolhido (D3, decisão 123).
  const sugeridos = cnaesQueBatemComASugestao(cnaesDoEstab, cnaeSugerido);
  const itensCnae = cnaesDoEstab.map((c) => {
    const marcas = [
      c.cumulativo && estabDoCalculo?.regime === "lucro_real" ? "alíquota reduzida, sem crédito" : null,
      sugeridos.has(c.id) ? "sugerido pelo GP" : null,
    ].filter((m): m is string => m !== null);
    return { value: c.id, label: rotuloDoCnae(c), descricao: marcas.length ? marcas.join(" · ") : undefined };
  });

  // Trocar o CNPJ refaz a sugestão do Nº NF e procura no CNPJ novo o mesmo
  // CNAE (código e subitem); se ele não tiver, o CNAE volta a ser escolhido.
  function trocarCnpj(novo: string) {
    setEstabTocado(true);
    setEstabId(novo);
    setNumeroNf(fiscal.proximaNfPorEstab[novo] ?? "");
    const codigoAtual = cnaeEscolhido ? codigoDoCnae(cnaeEscolhido) : null;
    const mesmo = codigoAtual
      ? cnaesVigentes(cad, novo, dataDasListas).find((c) => codigoDoCnae(c) === codigoAtual)
      : undefined;
    setCnaeId(mesmo?.id ?? "");
    setErro(null);
  }

  const [descricao, setDescricao] = React.useState(() => {
    // A nota do lote vem com o descritivo que a produção escreveu nela.
    if (loteDaNota) return primeira?.descritivo_nota?.trim() ?? "";
    // NF agrupada e avulsa nascem em BRANCO (decisão do Tiago, 31/08/2026).
    if (avulso || !umaNotaSo) return "";
    if (primeira?.descritivo_nota?.trim()) return primeira.descritivo_nota.trim();
    // Job mensal (decisão 078): a instrução é a do MÊS da linha.
    const i = primeira
      ? (infoPorJob[chaveInfoDoEnvio(primeira.origem_id, primeira.mes_referencia)] ?? infoPorJob[primeira.origem_id])
      : undefined;
    return i?.descricaoNf?.trim() || primeira?.descricao || "";
  });

  // ---- Anexo: arrastar ou escolher; anexado, a nota abre ao lado ------------
  const [anexoPath, setAnexoPath] = React.useState<string | null>(null);
  const [anexoNome, setAnexoNome] = React.useState<string | null>(null);
  // O PDF do próprio computador, para abrir ao lado sem ida ao servidor.
  const [anexoUrl, setAnexoUrl] = React.useState<string | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [arrastando, setArrastando] = React.useState(false);
  // Com a nota aberta ao lado, o botão de ampliar do painel mostra só a nota.
  const [soANota, setSoANota] = React.useState(false);
  const inputArquivo = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    return () => {
      if (anexoUrl) URL.revokeObjectURL(anexoUrl);
    };
  }, [anexoUrl]);

  async function anexar(file: File | undefined) {
    if (!file) return;
    setErro(null);
    if (file.type !== "application/pdf") {
      setErro("Apenas PDF é aceito.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErro("Arquivo maior que 10 MB.");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await uploadNfPdf(fd);
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      setAnexoPath(res.path);
      setAnexoNome(file.name);
      setAnexoUrl(URL.createObjectURL(file));
    } finally {
      setUploading(false);
    }
  }
  function tirarAnexo() {
    setAnexoPath(null);
    setAnexoNome(null);
    setAnexoUrl(null);
    setSoANota(false);
  }

  // A nota saiu, mas o registro do CNPJ emissor e do CNAE falhou: o
  // formulário fica aberto com o aviso, e só fecha — faturar de novo
  // duplicaria a nota.
  const [emitidaComAviso, setEmitidaComAviso] = React.useState<{ aviso: string; mensagem: string } | null>(null);
  function fechar() {
    if (emitidaComAviso) onEmitida(emitidaComAviso.mensagem, null);
    else onClose();
  }

  // ---- Parcelas ---------------------------------------------------------------
  // As parcelas que o usuário edita. Com recebido antes da NF, a parcela 1
  // não está aqui: ela é o recebido, travada, e entra na frente.
  // As parcelas que a nota destas linhas abre. Decisão 288: a mesma conta
  // refaz as parcelas quando a planilha muda com o Faturar aberto.
  function parcelasDasLinhas(ls: FaturamentoPendenteRow[]): Parcela[] {
    const antesInicial = somaDosRecebidos(recebidosDasLinhas(ls, recebidosAntes));
    // A nota do lote (decisão 188): as partes dos jobs vencem juntas — cada
    // data vira uma parcela, com a soma das partes, e o recebido antes
    // abatido em ordem.
    if (loteDaNota) {
      const porData = new Map<string, number>();
      for (const l of ls) {
        const data = l.data_prevista ?? format(addDays(new Date(), 30), "yyyy-MM-dd");
        porData.set(data, centavos((porData.get(data) ?? 0) + l.saldo));
      }
      let resta = antesInicial;
      return [...porData.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([data, valor]) => {
          const usa = Math.min(valor, resta);
          resta = centavos(resta - usa);
          return { valor: centavos(valor - usa), data_vencimento: data };
        })
        .filter((p) => p.valor > 0.004);
    }
    // Uma nota do envio com vários vencimentos (decisão 123): cada
    // vencimento vira uma parcela, com o recebido antes abatido em ordem.
    if (umaNotaSo && ls.length > 1) {
      let resta = antesInicial;
      return ls
        .map((l) => {
          const usa = Math.min(l.saldo, resta);
          resta = centavos(resta - usa);
          return {
            valor: centavos(l.saldo - usa),
            data_vencimento: l.data_prevista ?? format(addDays(new Date(), 30), "yyyy-MM-dd"),
          };
        })
        .filter((p) => p.valor > 0.004);
    }
    const resto = centavos((ls[0]?.saldo ?? 0) - antesInicial);
    if (antesInicial > 0 && resto <= 0.004) return [];
    return [
      {
        valor: resto,
        data_vencimento: ls[0]?.data_prevista ?? format(addDays(new Date(), 30), "yyyy-MM-dd"),
      },
    ];
  }
  const [parcelas, setParcelas] = React.useState<Parcela[]>(() => parcelasDasLinhas(linhas));
  // Enquanto houver UMA parcela, ela espelha o que falta da nota.
  React.useEffect(() => {
    setParcelas((a) => (a.length === 1 ? [{ ...a[0], valor: Math.max(restoNf, 0) }] : a));
  }, [restoNf]);

  // Decisão 288: a planilha mudou com o Faturar aberto (o "Editar planilha"
  // do Faturamento) e as parcelas do envio se refizeram. A linha que estava
  // no valor cheio vai para o valor novo — a parcial fica como a pessoa
  // deixou —, e as parcelas da nota também, quando ninguém as mexeu (com
  // uma parcela só, o efeito acima já cuida). Até a decisão 288 a soma das
  // parcelas ficava no valor antigo.
  const linhasAntes = React.useRef(linhas);
  React.useEffect(() => {
    const anteriores = linhasAntes.current;
    linhasAntes.current = linhas;
    const antes: Record<string, number> = Object.fromEntries(
      anteriores.map((l) => [l.envio_parcela_id ?? l.origem_id, l.saldo]),
    );
    const trocas = linhas
      .map((l) => ({ k: l.envio_parcela_id ?? l.origem_id, l }))
      .filter(
        ({ k, l }) =>
          antes[k] !== undefined &&
          Math.abs(antes[k] - l.saldo) > 0.004 &&
          Math.abs((valores[k] ?? 0) - antes[k]) < 0.005,
      )
      .map(({ k, l }) => ({ k, para: l.saldo }));
    if (trocas.length === 0) return;
    setValores((v) => ({ ...v, ...Object.fromEntries(trocas.map((t) => [t.k, t.para])) }));
    // As parcelas que ninguém mexeu (iguais às que as linhas de antes
    // abriam) passam às das linhas novas; as editadas ficam.
    setParcelas((ps) => {
      if (ps.length < 2) return ps;
      const deAntes = parcelasDasLinhas(anteriores);
      const intactas =
        deAntes.length === ps.length &&
        deAntes.every((p, i) => Math.abs(p.valor - ps[i].valor) < 0.005 && p.data_vencimento === ps[i].data_vencimento);
      return intactas ? parcelasDasLinhas(linhas) : ps;
    });
    // `valores` é lido no momento da troca, não é gatilho.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas]);
  const somaParcelas = antesTotal + parcelas.reduce((s, p) => s + p.valor, 0);
  const somaOk = Math.abs(somaParcelas - totalNf) < 0.01;
  function aplicarParcelamento(n: number) {
    const cents = Math.round(restoNf * 100);
    if (cents <= 0) return;
    const base = Math.floor(cents / n);
    const sobra = cents - base * n;
    setParcelas(
      Array.from({ length: n }, (_, i) => ({
        valor: (i === n - 1 ? base + sobra : base) / 100,
        data_vencimento: format(addDays(new Date(), 30 * (i + 1)), "yyyy-MM-dd"),
      })),
    );
    setErro(null);
  }

  // ---- Deduções (repasse) e formato -------------------------------------------
  const [deducoes, setDeducoes] = React.useState(0);
  // Os jobs desta nota: o da avulsa / do Novo faturamento, ou os das linhas.
  const jobsDaNota = (() => {
    if (avulso)
      return jobRef
        ? [jobRef, ...linhasExtras.map((l) => l.job).filter((j): j is JobDoFaturar => Boolean(j) && j!.id !== jobRef.id)].filter(
            (j, i, a) => a.findIndex((x) => x.id === j.id) === i,
          )
        : [];
    if (ehBv) return [];
    const ids = [...new Set(itensAtivos.map((l) => l.job_id ?? l.origem_id))];
    return ids.map((id) => jobPorId.get(id)).filter((j): j is JobDoFaturar => Boolean(j));
  })();
  // Decisão 256: a sugestão é o custo AR de cada job na proporção desta
  // nota (o valor dela sobre o previsto do job), com a conta à vista. O
  // avulso não fatura o job e não tem sugestão.
  const repasseDaNota = (avulso && !adicional ? [] : jobsDaNota)
    .filter((j) => j.repasse_ar > 0.004)
    .map((j) => {
      const valorDoJob = adicional
        ? (j.id === jobRef?.id ? avValor : 0) + linhasExtras.filter((l) => l.jobId === j.id && l.pronta).reduce((t, l) => t + l.valor, 0)
        : itensAtivos
            .filter((l) => (l.job_id ?? l.origem_id) === j.id)
            .reduce((t, l) => t + (valores[l.envio_parcela_id ?? l.origem_id] ?? 0), 0);
      const proporcao = j.faturamento_previsto > 0.004 ? Math.min(1, Math.max(0, valorDoJob / j.faturamento_previsto)) : 1;
      return { job: j, valorDoJob: centavos(valorDoJob), proporcao, sugerido: centavos(j.repasse_ar * proporcao) };
    });
  const repasseSugerido = centavos(repasseDaNota.reduce((t, x) => t + x.sugerido, 0));

  // ---- Retenções do cliente na fonte (proposta) ---------------------------------
  // Quando já se sabe como o cliente retém, a nota leva as alíquotas: as
  // parcelas mostram o líquido, e a baixa e a conciliação já abrem com elas.
  const [retem, setRetem] = React.useState(false);
  const [aliqRet, setAliqRet] = React.useState<Partial<Record<ImpostoRetido, string>>>({});
  const numeroDe = (t: string | undefined) => {
    const n = Number(String(t ?? "").replace(",", ".").trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  // Decisão 256: IRRF, PIS, COFINS e CSLL retidos sobre o valor total da nota,
  // como a baixa já faz; o ISS retido, sobre a base de cálculo (o total menos
  // o repasse), como no emissor da NFS-e.
  const baseRetencoes = centavos(Math.max(0, totalNf - deducoes));
  const retencoesDaNota = retem
    ? IMPOSTOS_RETIDOS_PELO_CLIENTE.map(({ imposto }) => {
        const base = imposto === "ISS" ? baseRetencoes : centavos(totalNf);
        return {
          imposto,
          aliquota: numeroDe(aliqRet[imposto]),
          base,
          valor: centavos((base * numeroDe(aliqRet[imposto])) / 100),
        };
      }).filter((r) => r.aliquota > 0)
    : [];
  const totalRetido = centavos(retencoesDaNota.reduce((t, r) => t + r.valor, 0));
  const fatorLiquido = totalNf > 0 ? Math.max(0, 1 - totalRetido / totalNf) : 1;

  // ---- Novo faturamento: o envio do GP e o resumo do job ---------------
  // Job mensal: tudo vale para o MÊS escolhido. Os meses se leem quando o
  // job é escolhido (a página não lê os de todos os jobs mensais).
  const [mesesPorJob, setMesesPorJob] = React.useState<Record<string, MesDoNovoFaturamento[] | "erro">>({});
  const mensal = Boolean(adicional && jobRef?.mensal);
  const idDoJobMensal = mensal && jobRef ? jobRef.id : null;
  const mesesCarregados = idDoJobMensal ? mesesPorJob[idDoJobMensal] : undefined;
  React.useEffect(() => {
    if (!idDoJobMensal || mesesCarregados !== undefined) return;
    let vivo = true;
    carregarMesesDoNovoFaturamento(idDoJobMensal)
      .then((r) => {
        if (vivo) setMesesPorJob((m) => ({ ...m, [idDoJobMensal]: r.ok ? r.meses : "erro" }));
      })
      .catch(() => {
        if (vivo) setMesesPorJob((m) => ({ ...m, [idDoJobMensal]: "erro" }));
      });
    return () => {
      vivo = false;
    };
  }, [idDoJobMensal, mesesCarregados]);
  const mesesDoJob = Array.isArray(mesesCarregados) ? mesesCarregados : [];
  const mesSel = mensal ? (mesesDoJob.find((m) => m.mes === mesEscolhido) ?? null) : null;
  const envioDoJob = mensal ? (mesSel?.a_faturar_no_envio ?? 0) : (jobRef?.a_faturar_no_envio ?? 0);
  const temEnvioPendente = Boolean(adicional && jobRef && envioDoJob > 0.004);
  const previstoDoResumo = mensal ? (mesSel?.faturamento ?? 0) : (jobRef?.faturamento_previsto ?? 0);
  const jaFaturadoDoResumo = mensal ? (mesSel?.ja_faturado ?? 0) : (jobRef?.ja_faturado ?? 0);
  const faltaFaturarDoJob = jobRef ? centavos(previstoDoResumo - jaFaturadoDoResumo) : 0;
  // Decisão 288: no Valor integral, a nota é o que falta faturar do job (ou
  // do mês) — como o envio traz o valor do GP —, e segue a planilha quando
  // ela muda com o formulário aberto.
  React.useEffect(() => {
    if (!adicional || !jobRef || modoNovo !== "total") return;
    const alvo = Math.max(0, faltaFaturarDoJob);
    if (Math.abs(avValor - alvo) > 0.004) setAvValor(alvo);
  }, [adicional, jobRef, modoNovo, faltaFaturarDoJob, avValor]);
  // Decisão 288: escolhido um job que a produção já enviou, o formulário
  // vira o Faturar do envio — sem o aviso "fature pelo envio" de antes.
  React.useEffect(() => {
    if (!temEnvioPendente || !jobRef) return;
    onTrocarNovo({
      jobId: jobRef.id,
      mes: mesSel?.mes ?? null,
      de: state.modo === "adicional" ? "adicional" : "avulso",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [temEnvioPendente, jobRef?.id, mesSel?.mes]);
  // O job que gera save: a nota cobre primeiro o faturamento do job, e o que
  // passar disso é saldo em save (como no Faturar do envio, decisão 028).
  const saldoProprioDoJob = jobRef
    ? centavos(
        jobRef.faturamento_previsto - jobRef.save_previsto - (jobRef.ja_faturado - jobRef.ja_faturado_save),
      )
    : 0;
  // O save fica no que está previsto em save: o que passar do previsto é do job.
  const saveRestante = jobRef ? Math.max(0, centavos(jobRef.save_previsto - jobRef.ja_faturado_save)) : 0;
  const parteDaNota = (() => {
    const p = repartirEmJobESave(avValor, Math.max(0, saldoProprioDoJob));
    const save = Math.min(p.save, saveRestante);
    return { job: centavos(avValor - save), save };
  })();

  // ---- O que falta --------------------------------------------------------------
  const somaRateio = rateio.reduce((s, l) => s + l.percentual, 0);
  const pendencias: Array<{ rotulo: string; ok: boolean }> = [
    ...(adicional ? [{ rotulo: "Job", ok: Boolean(jobRef) }] : []),
    ...(mensal ? [{ rotulo: "Mês", ok: Boolean(mesSel) }] : []),
    ...(adicional || envioComExtras ? linhasExtras.filter((l) => !l.pronta).map((l) => ({ rotulo: `Mês do ${l.job?.codigo ?? "job"}`, ok: false })) : []),
    ...(ehSave
      ? [
          { rotulo: "Cliente", ok: Boolean(clienteSemJob) },
          { rotulo: "Empresa (gerencial)", ok: Boolean(empresaSemJob) },
          { rotulo: "Nome do save", ok: Boolean(nomeSave.trim()) },
          { rotulo: "Honorários", ok: honSaveOk },
          { rotulo: "Imposto", ok: Boolean(impSave) },
        ]
      : []),
    ...(avulso && vinculo === "sem_job"
      ? [
          { rotulo: "Cliente", ok: Boolean(clienteSemJob) },
          { rotulo: "Empresa (gerencial)", ok: Boolean(empresaSemJob) },
          {
            rotulo: "Rateio de regional",
            ok: ehNotaDeSocio || (rateio.length > 0 && rateio.every((l) => l.regional_id) && Math.abs(somaRateio - 100) < 0.01),
          },
        ]
      : []),
    ...(!ehBv ? [{ rotulo: "CNPJ do tomador", ok: exterior || naoInformado || isValidCnpj(cnpjTomador) }] : []),
    ...(avulso ? [{ rotulo: "Valor da NF", ok: avValor > 0 }] : []),
    ...(avulso && !ehSave && !adicional ? [{ rotulo: "Centro de custo", ok: Boolean(avTipoId && avSubtipoId) }] : []),
    { rotulo: "CNPJ emissor", ok: Boolean(estabEscolhido) },
    { rotulo: "Nº NF", ok: Boolean(numeroNf.trim()) },
    { rotulo: "Emissão", ok: Boolean(dataEmissao) },
    { rotulo: "CNAE", ok: Boolean(cnaeEscolhido) },
    { rotulo: "Descrição da NF", ok: descricao.trim().length >= 3 },
    // Decisão 292: a nota de sócio pode sair sem PDF (o Tiago: não há PDF dessas notas).
    { rotulo: "Anexo da NF (PDF)", ok: Boolean(anexoPath) || ehNotaDeSocio },
    { rotulo: "Parcelas da NF", ok: totalNf > 0 && somaOk && parcelas.every((p) => p.valor > 0) },
  ];

  function handleFaturar() {
    setErro(null);
    if (emitidaComAviso) return;
    if (retem && retencoesDaNota.length === 0) {
      setErro("Informe a alíquota de ao menos um imposto retido, ou escolha Sem retenção.");
      return;
    }
    if (deducoes > totalNf + 0.004) {
      setErro("As deduções passam do valor total da nota.");
      return;
    }
    if (temEnvioPendente && jobRef) {
      setErro(
        mesSel
          ? `${rotuloMes(mesSel.mes)} do ${jobRef.codigo} tem envio do GP esperando nota: fature pelo envio.`
          : `O ${jobRef.codigo} tem envio do GP esperando nota: fature pelo envio.`,
      );
      return;
    }

    const faltando = pendencias.filter((p) => !p.ok);
    if (faltando.length > 0) {
      setErro(`Falta preencher: ${faltando.map((p) => p.rotulo).join(", ")}.`);
      return;
    }
    if (avulso && vinculo === "job" && jobRef && !jobRef.regional_id) {
      setErro(`O ${jobRef.codigo} não tem regional: escolha "Sem job" e faça o rateio.`);
      return;
    }
    if (!avulso) {
      const excedidos = itensAtivos.filter((l) => (valores[l.envio_parcela_id ?? l.origem_id] ?? 0) > l.saldo + 0.01);
      if (excedidos.length > 0) {
        setErro(
          `${excedidos.map((l) => l.codigo ?? l.descricao).join(", ")}: o valor a ` +
            "faturar não pode ser maior que o saldo a faturar do job.",
        );
        return;
      }
    }
    if (temAntes && antesTotal > totalNf + 0.004) {
      setErro(
        `O recebido antes da NF (${formatMoney(antesTotal)}) passa do valor desta ` +
          `nota (${formatMoney(totalNf)}). Fature ao menos o que já foi recebido.`,
      );
      return;
    }
    if (ehSave && (!tipoReceita || !subtipoSave)) {
      setErro("O subtipo Save do 01 · Receita não está no plano de contas. Avise o administrador do sistema.");
      return;
    }
    if (!estabEscolhido || !cnaeEscolhido || (!anexoPath && !ehNotaDeSocio)) return;

    const itensDasExtras = linhasExtras
      .filter((l) => l.pronta && l.valor > 0.004)
      .flatMap((l) =>
        l.doEnvio
          ? [{ origem_tipo: "job" as const, origem_id: l.jobId, envio_parcela_id: null, valor: l.valor, mes_referencia: l.mesSel?.mes ?? null, do_envio: true }]
          : [
              ...(l.parte.job > 0.004 || l.parte.save <= 0.004
                ? [{ origem_tipo: "job" as const, origem_id: l.jobId, envio_parcela_id: null, valor: l.parte.save > 0.004 ? l.parte.job : l.valor, mes_referencia: l.mesSel?.mes ?? null }]
                : []),
              ...(l.parte.save > 0.004
                ? [{ origem_tipo: "save" as const, origem_id: l.jobId, envio_parcela_id: null, valor: l.parte.save, mes_referencia: l.mesSel?.mes ?? null }]
                : []),
            ],
      );
    const itens = adicional
      ? [
          ...(parteDaNota.job > 0.004 || parteDaNota.save <= 0.004
            ? [{ origem_tipo: "job" as const, origem_id: jobRef?.id ?? null, envio_parcela_id: null, valor: parteDaNota.save > 0.004 ? parteDaNota.job : avValor, mes_referencia: mesSel?.mes ?? null }]
            : []),
          ...(parteDaNota.save > 0.004
            ? [{ origem_tipo: "save" as const, origem_id: jobRef?.id ?? null, envio_parcela_id: null, valor: parteDaNota.save, mes_referencia: mesSel?.mes ?? null }]
            : []),
          // Decisão 292: as outras linhas. A do envio do GP leva a parcela do
          // envio (resolvida no servidor pelo job e pelo mês).
          ...linhasExtras
            .filter((l) => l.pronta && l.valor > 0.004)
            .flatMap((l) =>
              l.doEnvio
                ? [{ origem_tipo: "job" as const, origem_id: l.jobId, envio_parcela_id: null, valor: l.valor, mes_referencia: l.mesSel?.mes ?? null, do_envio: true }]
                : [
                    ...(l.parte.job > 0.004 || l.parte.save <= 0.004
                      ? [{ origem_tipo: "job" as const, origem_id: l.jobId, envio_parcela_id: null, valor: l.parte.save > 0.004 ? l.parte.job : l.valor, mes_referencia: l.mesSel?.mes ?? null }]
                      : []),
                    ...(l.parte.save > 0.004
                      ? [{ origem_tipo: "save" as const, origem_id: l.jobId, envio_parcela_id: null, valor: l.parte.save, mes_referencia: l.mesSel?.mes ?? null }]
                      : []),
                  ],
            ),
        ]
      : avulso
      ? [{ origem_tipo: "avulso" as const, origem_id: null, envio_parcela_id: null, valor: totalNf }]
      : itensAtivos.flatMap((l) => {
          const valor = valores[l.envio_parcela_id ?? l.origem_id] ?? 0;
          // A parcela do envio vale o faturamento previsto inteiro, save
          // incluído — e na nota isso sai em DOIS itens (decisão 028). Job
          // primeiro: o save só começa depois que a parte do job está coberta.
          const parte = repartirEmJobESave(valor, l.saldo_proprio);
          const itensDaLinha: Array<{
            origem_tipo: "job" | "bv" | "save";
            origem_id: string | null;
            envio_parcela_id: string | null;
            valor: number;
          }> = [];
          if (parte.job > 0.004) {
            itensDaLinha.push({
              origem_tipo: l.origem_tipo,
              origem_id: l.origem_id,
              envio_parcela_id: l.envio_parcela_id,
              valor: parte.job,
            });
          }
          if (parte.save > 0.004) {
            itensDaLinha.push({
              origem_tipo: "save",
              origem_id: l.origem_id,
              envio_parcela_id: l.envio_parcela_id,
              valor: parte.save,
            });
          }
          return itensDaLinha;
        }).concat(envioComExtras ? (itensDasExtras as any) : []);

    // Só a avulsa "Sem job" leva rateio: a nota de job fica na regional do
    // job, e o save avulso na do job que consumir (decisões 086 e 247).
    const rateioDaNota = !avulso || ehSave || adicional || ehNotaDeSocio ? [] : rateio;

    startTransition(async () => {
      const res = await emitirFaturamento({
        empresa_id: empresaId,
        origem_tipo: adicional ? "job" : avulso ? "avulso" : origemTipo,
        origem_id: adicional ? (jobRef?.id ?? null) : avulso ? null : (itensAtivos[0]?.origem_id ?? null),
        cliente_id: avulso ? clienteId : ehBv ? null : (primeira?.cliente_id ?? null),
        fornecedor_id: ehBv ? (primeira?.fornecedor_id ?? null) : null,
        numero_nf: numeroNf.trim(),
        data_emissao: dataEmissao,
        valor_total: totalNf,
        descricao: descricao.trim(),
        // O texto da nota continua gravado ("82.30-0-01 · 12.08"), tirado do
        // CNAE da lista; CNPJ emissor e id do CNAE se registram logo depois.
        cnae: codigoDoCnae(cnaeEscolhido),
        estabelecimento_id: estabEscolhido.id,
        fiscal_cnae_id: cnaeEscolhido.id,
        anexo_nf_path: anexoPath ?? "",
        // Decisão 292: a nota de sócio sem PDF entra marcada; o PDF se anexa depois.
        sem_pdf: ehNotaDeSocio && !anexoPath,
        plano_conta_tipo_id: avulso && !adicional ? (ehSave ? (tipoReceita?.id ?? null) : avTipoId) : null,
        plano_conta_subtipo_id: avulso && !adicional ? (ehSave ? (subtipoSave?.id ?? null) : avSubtipoId) : null,
        rateio: rateioDaNota,
        // Decisão 256: a nota de job que o financeiro faturou sem o envio da produção.
        faturado_pelo_financeiro: adicional || (envioComExtras && linhasExtras.some((l) => l.pronta && !l.doEnvio && l.valor > 0.004)),
        recebidos_associados: recebidosAssociados.map((r) => r.id),
        // Decisão 256: o repasse que não entra na base dos impostos (vai ao fiscal).
        valor_deducoes: centavos(deducoes),
        // Decisão 256: as retenções do cliente já sabidas — vão aos títulos.
        retencoes_previstas: retencoesDaNota.map((r) => ({ imposto: r.imposto, aliquota: r.aliquota })),
        mes_referencia: mesSel?.mes ?? null,
        itens,
        // A parcela 1 é o recebido antes da NF, quando houver.
        parcelas: [...(temAntes ? [{ valor: antesTotal, data_vencimento: antesData }] : []), ...parcelas].map(
          (p, i) => ({ numero: i + 1, valor: p.valor, data_vencimento: p.data_vencimento }),
        ),
        cnpj_tomador: ehBv || exterior || naoInformado ? null : cnpjTomador,
        tomador_exterior: !ehBv && exterior,
        tomador_nao_informado: !ehBv && naoInformado,
        // Decisão 265: a avulsa "referente a um job" saiu; a nota do job é a
        // do Novo faturamento.
        job_referencia_id: null,
        save_avulso: ehSave
          ? { nome: nomeSave.trim(), percentual_honorarios: pctSave, percentual_imposto: Number(impSave) }
          : null,
        pos: (avulso
          ? [
              { job_id: adicional ? (jobRef?.id ?? null) : null, mes: null, numero: numeroPo, arquivos: poArquivos },
              ...(adicional
                ? linhasExtras
                    .filter((l) => l.pronta && !l.doEnvio)
                    .map((l) => ({ job_id: l.jobId, mes: l.mesSel?.mes ?? null, ...(poExtras[l.chave] ?? { numero: "", arquivos: [] }) }))
                : []),
            ]
          : [
              ...jobsDaPo.map((j) => ({ job_id: j.jobId, mes: j.mes, ...(poDosJobs[j.chave] ?? { numero: "", arquivos: [] }) })),
              ...(envioComExtras
                ? linhasExtras
                    .filter((l) => l.pronta && !l.doEnvio)
                    .map((l) => ({ job_id: l.jobId as string | null, mes: l.mesSel?.mes ?? null, ...(poExtras[l.chave] ?? { numero: "", arquivos: [] }) }))
                : []),
            ]
        ).map((po) => ({
          job_id: po.job_id,
          mes: po.mes,
          numero_po: po.numero.trim() || null,
          anexos: po.arquivos.map((a) => ({
            envio_anexo_id: a.envio_anexo_id,
            path: a.path,
            nome_arquivo: a.nome,
            mime_type: a.mime_type,
            tamanho_bytes: a.tamanho_bytes,
          })),
        })),
      });

      if (!res.ok) {
        setErro(res.message);
        return;
      }

      const parciais = itensAtivos.filter((l) => (valores[l.envio_parcela_id ?? l.origem_id] ?? 0) < l.saldo - 0.01);
      const detalhe = adicional
        ? extras.length > 0
          ? (() => {
              // O mesmo job em dois meses conta uma vez.
              const codigos = [...new Set([jobRef?.codigo, ...linhasExtras.map((l) => l.job?.codigo)].filter(Boolean))];
              return codigos.length > 1
                ? ` · Novo faturamento de ${codigos.length} jobs (${codigos.join(", ")})`
                : ` · Novo faturamento do ${codigos[0] ?? "job"} em ${1 + extras.length} meses`;
            })()
          : ` · Novo faturamento do ${jobRef?.codigo ?? "job"}${mesSel ? ` (${rotuloMes(mesSel.mes)})` : ""}${
            ficaNoJob > 0.004 ? ` · saldo de ${formatMoney(ficaNoJob)} fica com o financeiro` : ""
          }`
        : avulso
        ? ehSave
          ? ` · save avulso “${nomeSave.trim()}” de ${clienteNome}, crédito de ${formatMoney(creditoSave)}`
          : ` · avulso para ${clienteNome}`
        : envioComExtras && extras.length > 0
          ? (() => {
              // Decisão 345: o envio com os jobs adicionados.
              const codigos = [
                ...new Set([...itensAtivos.map((l) => l.codigo), ...linhasExtras.map((l) => l.job?.codigo)].filter(Boolean)),
              ];
              return ` cobrindo ${codigos.length} jobs (${codigos.join(", ")})`;
            })()
          : jobsAtivos > 1
            ? ` cobrindo ${jobsAtivos} jobs de ${primeira?.contraparte_nome}`
            : ` · ${primeira?.codigo ?? ""}`;
      const sobra = parciais.length > 0 ? ` · ${parciais.length} saldo(s) remanescente(s) de volta em Faturamento` : "";
      const resumo = `${formatMoney(totalNf)}${detalhe}${sobra}`;
      router.refresh();
      if (res.avisoFiscal) {
        setEmitidaComAviso({ aviso: res.avisoFiscal, mensagem: `NF ${numeroNf.trim()} faturada · ${resumo}` });
        return;
      }
      onEmitida(
        `NF ${numeroNf.trim()} faturada · ${estabEscolhido.nome} · ${resumo}`,
        res.apuracao && estabDoCalculo
          ? avisoDaApuracao({
              emissao: dataEmissao,
              presumido: estabDoCalculo.regime === "lucro_presumido",
              apuracao: res.apuracao,
            })
          : null,
      );
    });
  }

  // ---- Textos -----------------------------------------------------------------
  const titulo = doNovo === "avulso"
    ? "Faturamento"
    : doNovo === "adicional"
    ? "Novo faturamento"
    : state.modo === "avulso"
    ? "Faturamento"
    : adicional
    ? "Novo faturamento"
    : loteDaNota
      ? loteDaNota.total > 1
        ? `Faturar a nota ${loteDaNota.ordem} de ${loteDaNota.total} do lote`
        : "Faturar a nota do lote"
      : notasAtivas > 1
        ? "Faturamento agrupado"
        : `Faturar ${primeira?.codigo ?? primeira?.descricao ?? ""}`;
  const subtitulo = state.modo === "avulso"
    ? "Uma nota fiscal de um job, de um save avulso ou de uma receita que não é de job."
    : adicional
    ? "O financeiro fatura o job direto, com o valor negociado, no lugar do envio da produção."
    : avulso
    ? "Nota fiscal que não consome saldo de faturamento de job."
    : loteDaNota
      ? "A nota que a produção montou no envio em lote, com a parte de cada job; o valor por job pode ser total ou parcial."
      : "Uma única nota fiscal; o valor por job pode ser total ou parcial.";
  const rodape = adicional && extras.length > 0
    ? "Ao faturar, cada job desta nota fica Faturado pela parte dele, no lugar do envio da produção; o que ficar abaixo do previsto volta como saldo do job na aba Faturamento."
    : adicional
    ? `Ao faturar, esta nota fatura o ${jobRef?.codigo ?? "job"} no lugar do envio da produção: ele fica Faturado, e o GP não precisa enviar para faturamento o que esta nota cobre.`
    : ehSave
    ? "Ao faturar, as parcelas desta NF entram em Títulos a Receber e o crédito vira save avulso do cliente, para consumir nos jobs dele."
    : avulso
    ? "Ao faturar, as parcelas desta NF entram em Títulos a Receber como faturamento avulso, sem consumir saldo de nenhum job."
    : `Ao faturar, cada job recebe a baixa do valor faturado — o que sobrar do saldo permanece aguardando faturamento — e as parcelas entram em Títulos a Receber vinculadas à mesma nota.${
        temAntes
          ? recebidosDaNf.length === 1
            ? ` A parcela 1 já entra recebida, com a data de ${formatarData(antesData)}; nada entra de novo na conta.`
            : " A parcela 1 já entra recebida, com uma baixa para cada recebimento; nada entra de novo na conta."
          : ""
      }`;

  // ---------------------------------------------------------------------------
  // Blocos
  // ---------------------------------------------------------------------------

  const doCadastro = cnpjsPorCliente[clienteId]?.todos ?? [];
  // Os outros CNPJs do cadastro se escolhem na lista; aqui ficam só os que já
  // receberam nota sem estar nele.
  const conhecidos = (avulso ? (cnpjsPorCliente[clienteId]?.usados ?? []) : []).filter(
    (c) => !doCadastro.some((x) => !x.principal && x.cnpj === c),
  );
  const campoCnpjTomador = (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Label htmlFor="cnpj-tomador">
          CNPJ do tomador <span className="text-california-red">*</span>
        </Label>
          <div className="ml-auto">
            <Segmentado<"cnpj" | "exterior" | "nao">
              valor={exterior ? "exterior" : naoInformado ? "nao" : "cnpj"}
              opcoes={[
                ["cnpj", "CNPJ"],
                ["exterior", "No exterior"],
                ["nao", "Não informado"],
              ]}
              onChange={(v) => {
                setExterior(v === "exterior");
                setNaoInformado(v === "nao");
                setErro(null);
              }}
            />
          </div>
      </div>
      {exterior || naoInformado ? (
        <div className="flex h-11 items-center rounded-lg border border-dashed border-border bg-muted/50 px-3 text-[13px] text-muted-foreground">
          {naoInformado ? "A nota sai com o tomador não informado." : "A nota sai sem CNPJ do tomador."}
        </div>
      ) : (
        <CnpjDaNota
          key={`${clienteId}-${cnpjVersao}`}
          id="cnpj-tomador"
          cnpjs={doCadastro}
          valor={cnpjTomador}
          onChange={setCnpjTomador}
          rotulo="CNPJ do tomador"
        >
          <MaskedInput
            id="cnpj-tomador"
            key={`${clienteId}-${cnpjVersao}`}
            mask="cnpj"
            defaultValue={cnpjTomador}
            onDigitsChange={(d) => setCnpjTomador(d)}
            className={cn("font-mono", cnpjTomador && !isValidCnpj(cnpjTomador) && "border-california-red")}
          />
        </CnpjDaNota>
      )}
      {!exterior && !naoInformado && (
        <p className="text-[11.5px] text-muted-foreground text-pretty">
          {avulso ? (
            conhecidos.length > 1 ? (
              <>
                Já usados:{" "}
                {conhecidos.map((c, i) => (
                  <React.Fragment key={c}>
                    {i > 0 && " · "}
                    <button
                      type="button"
                      onClick={() => usarCnpj(c)}
                      className="font-medium text-foreground underline decoration-border underline-offset-2 hover:text-california-red"
                    >
                      {formatCnpj(c)}
                    </button>
                  </React.Fragment>
                ))}
              </>
            ) : (
              "Vem do cadastro do cliente. Troque se a nota sai para uma filial ou subsidiária."
            )
          ) : cnpjDoEnvio && cnpjTomador && cnpjTomador !== cnpjDoEnvio ? (
            <span className="font-medium text-amber-800">
              Diferente do CNPJ do envio ({formatCnpj(cnpjDoEnvio)}).{" "}
              <button
                type="button"
                onClick={() => usarCnpj(cnpjDoEnvio)}
                className="underline underline-offset-2 hover:text-california-red"
              >
                Voltar ao do envio
              </button>
            </span>
          ) : loteDaNota ? (
            loteDaNota.tomador_nome ? (
              <>
                Tomador: <strong className="font-semibold text-foreground">{loteDaNota.tomador_nome}</strong> · veio do envio
                em lote{autorDoDescritivo ? ` de ${autorDoDescritivo}` : ""}.
              </>
            ) : (
              `Veio do envio em lote${autorDoDescritivo ? ` de ${autorDoDescritivo}` : ""}.`
            )
          ) : (
            `Veio do envio${autorDoDescritivo ? ` de ${autorDoDescritivo}` : ""}. Troque se a nota sai para outra empresa do cliente.`
          )}
        </p>
      )}
    </div>
  );

  // ---- Decisão 292: as linhas extras do Novo faturamento -----------------
  const [poExtras, setPoExtras] = React.useState<Record<string, PoDoJob>>({});
  const mudarExtra = (chave: string, m: Partial<LinhaExtra>) =>
    setExtras((a) => a.map((x) => (x.chave === chave ? { ...x, ...m } : x)));
  // Os jobs que podem entrar: do mesmo cliente e da mesma empresa
  // (gerencial). O mensal pode voltar com outro mês; o job sem mês, uma vez.
  const naNota = new Set([jobBase?.id, ...itensAtivos.filter((l) => !l.mes_referencia).map((l) => l.job_id ?? l.origem_id), ...extras.map((x) => x.jobId)].filter(Boolean) as string[]);
  const doMesmoCliente = jobBase ? jobs.filter((j) => j.cliente_id === jobBase.cliente_id) : [];
  const outraEmpresa = doMesmoCliente.filter((j) => j.empresa_id !== jobBase?.empresa_id);
  const candidatos = doMesmoCliente.filter(
    (j) =>
      j.empresa_id === jobBase?.empresa_id &&
      (j.mensal || !naNota.has(j.id)) &&
      (j.mensal || j.a_faturar_no_envio > 0.004 || j.faturamento_previsto - j.ja_faturado > 0.05),
  );
  const cabecalhoDaLista = jobBase
    ? [
        `Jobs de ${nomeDoCliente(jobBase.cliente_id)} na ${nomeDaEmpresa(jobBase.empresa_id)} (gerencial).`,
        outraEmpresa.length > 0 ? `Fora, por ser de outra empresa: ${outraEmpresa.map((j) => j.codigo).join(", ")}.` : "",
      ].filter(Boolean).join(" ")
    : "";
  const ultimaPronta = (!jobRef || !mensal || Boolean(mesSel)) && linhasExtras.every((l) => l.pronta);
  const adicionarJob = jobBase ? (
    <div className="mt-2.5 flex items-center gap-2">
      {escolhendoJob ? (
        <>
          <div className="w-[560px]">
            <Combobox
              items={candidatos.map((j) => ({
                value: j.id,
                label: `${j.codigo} · ${j.nome}`,
                descricao: `${j.a_faturar_no_envio > 0.004 ? `Envio do GP esperando nota: ${formatMoney(j.a_faturar_no_envio)}` : j.mensal ? "mensal: escolha o mês na linha" : `a faturar ${formatMoney(Math.max(0, j.faturamento_previsto - j.ja_faturado))}`} · ${nomeDaRegional(j.regional_id)}${j.encerrado ? " · encerrado" : ""}`,
                busca: `${j.codigo} ${j.nome}`,
              }))}
              value={null}
              onChange={(v) => {
                if (v) {
                  const j = jobPorId.get(v);
                  const falta = j ? Math.max(0, centavos(j.a_faturar_no_envio > 0.004 ? j.a_faturar_no_envio : j.faturamento_previsto - j.ja_faturado)) : 0;
                  setExtras((a) => [...a, { chave: `${v}:${Date.now()}`, jobId: v, mes: "", valor: falta, modo: "total" }]);
                }
                setEscolhendoJob(false);
                setErro(null);
              }}
              placeholder="Selecione o job que entra nesta nota"
              buscaPlaceholder="Escreva o código ou o nome"
              cabecalhoLista={cabecalhoDaLista}
              larguraLista="w-[560px]"
              className={COMBOBOX_COMO_SELECT}
            />
          </div>
          <button
            type="button"
            onClick={() => setEscolhendoJob(false)}
            className="rounded-md px-2 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            Cancelar
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={!ultimaPronta || candidatos.length === 0}
          title={candidatos.length === 0 ? "Não há outro job deste cliente nesta empresa (gerencial)." : "Outro job do mesmo cliente nesta nota"}
          onClick={() => setEscolhendoJob(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-border bg-white px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-california-red/40 hover:text-foreground disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Adicionar job
        </button>
      )}
    </div>
  ) : null;
  const linhaExtra = (l: (typeof linhasExtras)[number]) => {
    const j = l.job;
    if (!j) return null;
    const fica = centavos(l.falta - l.valor);
    const parcial = l.pronta && l.valor > 0.004 && fica > 0.004;
    const acima = l.pronta && fica < -0.004;
    return (
      <div key={l.chave} className="flex items-center gap-3 border-t border-border px-3.5 py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13px] font-semibold">{j.nome}</span>
            {l.doEnvio && (
              <span className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-sky-800">
                Envio do GP
              </span>
            )}
            {parcial && (
              <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-amber-800">
                Parcial
              </span>
            )}
            {acima && (
              <span className="shrink-0 rounded-full border border-california-red/30 bg-california-red/[0.06] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-california-red">
                Acima do previsto
              </span>
            )}
            {l.parte.save > 0.004 && (
              <span className="shrink-0 rounded-full border border-[#c9c6bf] bg-[#f3f2ee] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#5f5d57]">
                Save
              </span>
            )}
          </div>
          {l.parte.save > 0.004 && (
            <span className="text-[11px] text-[#5f5d57]">
              {formatMoney(l.parte.job)} do job · <strong>{formatMoney(l.parte.save)}</strong> em saldo de save
            </span>
          )}
          <span className="font-mono text-[11px] text-muted-foreground">
            {j.codigo}
            {l.mesSel ? ` · ${rotuloMes(l.mesSel.mes)}` : ""}
            {!l.pronta
              ? " · escolha o mês"
              : l.doEnvio
                ? ` · enviado pelo GP · valor ${formatMoney(l.previsto)}`
                : ` · previsto ${formatMoney(l.previsto)} · já faturado ${formatMoney(l.ja)} · a faturar ${formatMoney(Math.max(0, l.falta))}`}
          </span>
          {parcial && (
            <span className="inline-flex items-center gap-1.5 self-start text-[11px] font-semibold text-blue-700">
              <CornerDownLeft className="h-3 w-3" />
              {formatMoney(fica)} {l.doEnvio ? "volta para a aba Faturamento" : "fica como saldo na aba Faturamento"}
            </span>
          )}
          {j.mensal && (
            <div className="mt-1.5 w-[330px]">
              <Select
                value={l.mes}
                onValueChange={(v) => {
                  const m = l.meses.find((x) => x.mes === v);
                  const falta = m ? Math.max(0, centavos(m.a_faturar_no_envio > 0.004 ? m.a_faturar_no_envio : m.faturamento - m.ja_faturado)) : 0;
                  mudarExtra(l.chave, { mes: v, valor: falta });
                  setErro(null);
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o mês" />
                </SelectTrigger>
                <SelectContent>
                  {l.meses.map((m) => {
                    const falta = centavos(m.faturamento - m.ja_faturado);
                    const usado = linhasExtras.some((o) => o.chave !== l.chave && o.jobId === l.jobId && o.mes === m.mes) || (jobRef?.id === l.jobId && mesSel?.mes === m.mes) || itensAtivos.some((it) => (it.job_id ?? it.origem_id) === l.jobId && it.mes_referencia === m.mes);
                    const comEnvio = m.a_faturar_no_envio > 0.004;
                    const situacao = comEnvio
                      ? `envio do GP · ${formatMoney(m.a_faturar_no_envio)}`
                      : m.tem_envio
                        ? "faturado pelo envio"
                        : falta <= 0.05
                          ? "faturado"
                          : m.ja_faturado > 0.004
                            ? `saldo de ${formatMoney(falta)}`
                            : "sem envio";
                    return (
                      <SelectItem key={m.mes} value={m.mes} disabled={usado || (!comEnvio && falta <= 0.05)}>
                        {rotuloMes(m.mes)} · {formatMoney(m.faturamento)} · {situacao}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        {l.pronta && (
          <SegmentadoPequeno
            valor={l.modo}
            onChange={(m) => mudarExtra(l.chave, { modo: m, valor: m === "total" ? Math.max(0, l.falta) : l.valor })}
          />
        )}
        {l.pronta && (
          <BotoesDaPlanilha
            job={{ jobId: j.id, codigo: j.codigo, nome: j.nome, valorAtual: Math.max(0, l.falta), mes: l.mesSel?.mes ?? null }}
            onVerPlanilha={onVerPlanilha}
            onAjustarValor={l.modo === "total" && !j.encerrado ? onAjustarValor : undefined}
          />
        )}
        <div className="flex w-[148px] shrink-0 flex-col items-end gap-1.5">
          {!l.pronta ? (
            <span className="font-mono text-sm text-muted-foreground">—</span>
          ) : l.modo === "total" ? (
            <span className="whitespace-nowrap font-mono text-sm font-bold">{formatMoney(l.valor)}</span>
          ) : (
            <>
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">Faturar agora</span>
              <div className="w-[148px]">
                <MoneyInput value={l.valor} onValueChange={(v) => { mudarExtra(l.chave, { valor: v }); setErro(null); }} />
              </div>
              <button
                type="button"
                onClick={() => mudarExtra(l.chave, { valor: Math.round(Math.max(0, l.falta) * 50) / 100 })}
                className="rounded-md border border-border bg-white px-2 py-1 text-[10.5px] font-semibold text-muted-foreground transition-colors hover:border-california-red/40 hover:text-foreground"
              >
                50% do valor
              </button>
            </>
          )}
        </div>
        <button
          type="button"
          title="Tirar este job da NF"
          onClick={() => setExtras((a) => a.filter((x) => x.chave !== l.chave))}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-white text-muted-foreground transition-colors hover:text-california-red"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  // Decisão 256: o Novo faturamento usa o mesmo bloco "Jobs nesta NF"
  // do Faturar do envio. Muda só o que não existe sem envio: o job é
  // escolhido (não vem do envio), o valor é digitado na linha (o GP não
  // mandou valor) e a linha mostra previsto, já faturado e a faturar.
  const ficaNoJob = centavos(faltaFaturarDoJob - avValor);
  const parcialNovo = avValor > 0.004 && ficaNoJob > 0.004;
  const acimaDoPrevisto = ficaNoJob < -0.004;
  const blocoJobDoNovo = (
    <div className="space-y-3">
      <div className="grid grid-cols-2 items-end gap-x-5 gap-y-3.5">
        <Campo rotulo="Job" obrigatorio>
          <Combobox
            items={jobs.map((j) => ({
              value: j.id,
              label: `${j.codigo} · ${j.nome}`,
              descricao: `${j.a_faturar_no_envio > 0.004 ? `Envio do GP esperando nota: ${formatMoney(j.a_faturar_no_envio)} · ` : ""}${nomeDoCliente(j.cliente_id)} · ${nomeDaEmpresa(j.empresa_id)} · ${nomeDaRegional(j.regional_id)}${
                j.encerrado ? " · encerrado" : ""
              }`,
              busca: `${j.codigo} ${j.nome} ${nomeDoCliente(j.cliente_id)}`,
            }))}
            value={jobRefId || null}
            onChange={(v) => {
              setJobRefId(v ?? "");
              setMesEscolhido("");
              setExtras([]);
              setAssociados(new Set());
              setErro(null);
            }}
            placeholder="Selecione o job que esta nota fatura"
            buscaPlaceholder="Escreva o código, o nome ou o cliente"
            className={COMBOBOX_COMO_SELECT}
          />
        </Campo>
        {jobRef && mensal && (
          <div>
            <Campo rotulo="Mês" obrigatorio>
              <Select value={mesEscolhido} onValueChange={(v) => { setMesEscolhido(v); setErro(null); }}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o mês que esta nota fatura" />
                </SelectTrigger>
                <SelectContent>
                  {mesesDoJob.map((m) => {
                    const falta = centavos(m.faturamento - m.ja_faturado);
                    const situacao =
                      m.a_faturar_no_envio > 0.004
                        ? "envio do GP esperando nota"
                        : m.tem_envio
                          ? "faturado pelo envio"
                          : falta <= 0.05
                            ? "faturado"
                            : m.ja_faturado > 0.004
                              ? `saldo de ${formatMoney(falta)}`
                              : "sem envio";
                    return (
                      <SelectItem key={m.mes} value={m.mes}>
                        {rotuloMes(m.mes)} · {formatMoney(m.faturamento)} · {situacao}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </Campo>
          </div>
        )}
      </div>
      {/* Decisão 288: o job com envio da produção não para mais num aviso
          "Faturar pelo envio": o formulário vira o Faturar do envio. */}
      {jobRef && (!mensal || mesSel) && !temEnvioPendente && (
        <div>
        <div className="overflow-hidden rounded-xl border border-border">
          <div className="flex items-center gap-3 px-3.5 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-[13px] font-semibold">{jobRef.nome}</span>
                {parcialNovo && (
                  <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-amber-800">
                    Parcial
                  </span>
                )}
                {acimaDoPrevisto && (
                  <span className="shrink-0 rounded-full border border-california-red/30 bg-california-red/[0.06] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-california-red">
                    Acima do previsto
                  </span>
                )}
                {parteDaNota.save > 0.004 && (
                  <span className="shrink-0 rounded-full border border-[#c9c6bf] bg-[#f3f2ee] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#5f5d57]">
                    Save
                  </span>
                )}
              </div>
              {parteDaNota.save > 0.004 && (
                <span className="text-[11px] text-[#5f5d57]">
                  {parteDaNota.job > 0.004 ? (
                    <>
                      {formatMoney(parteDaNota.job)} do job · <strong>{formatMoney(parteDaNota.save)}</strong> em saldo de save
                    </>
                  ) : (
                    <>
                      <strong>{formatMoney(parteDaNota.save)}</strong> inteiros em saldo de save
                    </>
                  )}
                </span>
              )}
              <span className="font-mono text-[11px] text-muted-foreground">
                {jobRef.codigo}
                {mesSel ? ` · ${rotuloMes(mesSel.mes)}` : ""} · previsto {formatMoney(previstoDoResumo)} · já faturado{" "}
                {formatMoney(jaFaturadoDoResumo)} · a faturar {formatMoney(Math.max(0, faltaFaturarDoJob))}
              </span>
              {parcialNovo && (
                <span className="inline-flex items-center gap-1.5 self-start text-[11px] font-semibold text-blue-700">
                  <CornerDownLeft className="h-3 w-3" />
                  {formatMoney(ficaNoJob)} fica como saldo na aba Faturamento
                </span>
              )}
            </div>
            <SegmentadoPequeno
              valor={modoNovo}
              onChange={(m) => {
                setModoNovo(m);
                setErro(null);
                if (m === "total") setAvValor(Math.max(0, faltaFaturarDoJob));
              }}
            />
            <BotoesDaPlanilha
              job={{ jobId: jobRef.id, codigo: jobRef.codigo, nome: jobRef.nome, valorAtual: Math.max(0, faltaFaturarDoJob), mes: mesSel?.mes ?? null }}
              onVerPlanilha={onVerPlanilha}
              onAjustarValor={modoNovo === "total" && !jobRef.encerrado ? onAjustarValor : undefined}
            />
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              {/* Decisão 288: como no Faturar do envio — o valor integral
                  fixo, ou o parcial digitado. */}
              {modoNovo === "total" ? (
                <span className="whitespace-nowrap font-mono text-sm font-bold">{formatMoney(avValor)}</span>
              ) : (
                <>
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">Faturar agora</span>
                  <div className="w-[148px]">
                    <MoneyInput
                      id="av-valor"
                      value={avValor}
                      onValueChange={(v) => {
                        setAvValor(v);
                        setErro(null);
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAvValor(Math.round(Math.max(0, faltaFaturarDoJob) * 50) / 100);
                      setErro(null);
                    }}
                    className="rounded-md border border-border bg-white px-2 py-1 text-[10.5px] font-semibold text-muted-foreground transition-colors hover:border-california-red/40 hover:text-foreground"
                  >
                    50% do valor
                  </button>
                </>
              )}
            </div>
            {extras.length > 0 && <span className="h-7 w-7 shrink-0" />}
          </div>
          {linhasExtras.map((l) => linhaExtra(l))}
                    <div className="flex items-center gap-3 border-t border-border bg-muted/50 px-3.5 py-3">
            <span className="text-xs font-semibold text-muted-foreground">Valor total da NF</span>
            <span className="ml-auto font-mono text-[17px] font-bold tabular-nums">{formatMoney(totalNf)}</span>
          </div>
        </div>
        {adicionarJob}
        </div>
      )}
      {jobRef && !temEnvioPendente && parcialNovo && extras.length === 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-700">
          <CornerDownLeft className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Faturando {formatMoney(avValor)} de {formatMoney(faltaFaturarDoJob)} — o saldo de{" "}
            <strong className="font-bold">{formatMoney(ficaNoJob)}</strong> fica na aba{" "}
            <strong className="font-bold">Faturamento</strong> como saldo do Novo faturamento. O envio da produção
            {mesSel ? " deste mês" : ""} fecha com esta nota.
          </span>
        </div>
      )}
      {jobRef && (
        <FaixaDoJob
          itens={[
            { rotulo: "Cliente", valor: nomeDoCliente(jobRef.cliente_id) },
            { rotulo: "Empresa (gerencial)", valor: nomeDaEmpresa(jobRef.empresa_id) },
            {
              rotulo: extras.length > 0 ? "Regionais" : "Regional",
              valor: [...new Set([jobRef.regional_id, ...linhasExtras.map((l) => l.job?.regional_id ?? null)])].map((r) => nomeDaRegional(r)).join(" · "),
            },
          ]}
        />
      )}
      {jobRef && (
        <div className="grid grid-cols-1 items-start gap-y-3">
          {campoCnpjTomador}
          {extras.length > 0 && <p className="font-mono text-[11px] font-semibold text-muted-foreground">{jobRef.codigo}{mesSel ? ` · ${rotuloMes(mesSel.mes)}` : ""}</p>}
          <CamposDaPo numero={numeroPo} onNumero={setNumeroPo} arquivos={poArquivos} onArquivos={setPoArquivos} disabled={pending} />
          {linhasExtras.filter((l) => l.pronta && !l.doEnvio).map((l) => (
            <div key={l.chave} className="space-y-3">
              <p className="font-mono text-[11px] font-semibold text-muted-foreground">{l.job?.codigo}{l.mesSel ? ` · ${rotuloMes(l.mesSel.mes)}` : ""}</p>
              <CamposDaPo
                numero={poExtras[l.chave]?.numero ?? ""}
                onNumero={(v) => setPoExtras((a) => ({ ...a, [l.chave]: { ...(a[l.chave] ?? { numero: "", arquivos: [] }), numero: v } }))}
                arquivos={poExtras[l.chave]?.arquivos ?? []}
                onArquivos={(v) => setPoExtras((a) => ({ ...a, [l.chave]: { ...(a[l.chave] ?? { numero: "", arquivos: [] }), arquivos: v } }))}
                disabled={pending}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // Decisão 256: o avulso no mesmo molde do Faturar do envio. Em cima,
  // de onde a nota vem (job, cliente); no meio, a caixa com a linha e o
  // valor; embaixo, só o que o avulso exige (centro de custo, rateio de
  // regional ou o cálculo do save).
  // Decisão 265: o bloco do avulso é só do Save avulso e do Sem job; o Job
  // usa o bloco do Novo faturamento.
  const temQuemNoAvulso = Boolean(clienteSemJob);
  const tituloDaLinhaAvulsa =
    vinculo === "save"
      ? nomeSave.trim() || "Save avulso"
      : `Faturamento avulso · ${nomeDoCliente(clienteSemJob || null)}`;
  const detalheDaLinhaAvulsa =
    vinculo === "save"
      ? `crédito do cliente ${avValor > 0 ? formatMoney(creditoSave) : "—"} · a NF sem imposto e sem honorários`
      : ehNotaDeSocio
        ? `sem job · ${empresaSemJob ? nomeDaEmpresa(empresaSemJob) : "escolha a empresa"} · nota de sócio, regional TD`
        : `sem job · ${empresaSemJob ? nomeDaEmpresa(empresaSemJob) : "escolha a empresa"} · receita nas regionais do rateio`;
  const campoCentroDeCusto = (
    <Campo rotulo="Centro de custo" obrigatorio>
      <div className="grid grid-cols-2 gap-2">
        <Combobox
          items={tipos.filter((t) => t.ativo).map((t) => ({ value: t.id, label: `${t.codigo} · ${t.nome}` }))}
          value={avTipoId || null}
          onChange={(v) => {
            const novo = v ?? "";
            setAvTipoId(novo);
            setAvSubtipoId((atual) => (subtipos.find((s) => s.id === atual)?.tipo_id === novo ? atual : ""));
          }}
          placeholder="Tipo..."
          buscaPlaceholder="Escreva o código ou o nome"
          className={COMBOBOX_COMO_SELECT}
        />
        <Combobox
          items={subtiposDoTipo.map((s) => ({ value: s.id, label: s.nome }))}
          value={avSubtipoId || null}
          onChange={(v) => setAvSubtipoId(v ?? "")}
          disabled={!avTipoId}
          placeholder={avTipoId ? "Subtipo..." : "Escolha o tipo"}
          buscaPlaceholder="Escreva o nome do subtipo"
          className={COMBOBOX_COMO_SELECT}
        />
      </div>
    </Campo>
  );
  // Decisão 265: o vínculo da nota, em cima do formulário do "+ Faturamento".
  const seletorDoVinculo = (
    <div className="flex flex-wrap items-center gap-3">
      <Segmentado<"job" | "save" | "sem_job">
        valor={vinculo}
        opcoes={[
          ["job", "Job"],
          ["save", "Save avulso"],
          ["sem_job", "Sem job"],
        ]}
        onChange={(v) => {
          setVinculo(v);
          setErro(null);
        }}
      />
      <span className="text-[11.5px] text-muted-foreground">
        {vinculo === "job"
          ? "O financeiro fatura o job direto, com o valor negociado, no lugar do envio da produção."
          : vinculo === "save"
            ? "Vira crédito do cliente, consumido nos jobs dele."
            : "Receita que não é de job."}
      </span>
    </div>
  );
  const blocoAvulso = (
    <div className="space-y-3">
      <div className={cn("grid items-end gap-x-5 gap-y-3.5", vinculo === "save" ? "grid-cols-3" : "grid-cols-2")}>
        <Campo rotulo="Cliente" obrigatorio>
          <Combobox
            items={clientes.map((c) => ({ value: c.id, label: c.nome }))}
            value={clienteSemJob || null}
            onChange={(v) => setClienteSemJob(v ?? "")}
            placeholder="Selecione o cliente"
            buscaPlaceholder="Escreva o nome do cliente"
            className={COMBOBOX_COMO_SELECT}
          />
        </Campo>
        <Campo rotulo="Empresa (gerencial)" obrigatorio>
          <Select value={empresaSemJob} onValueChange={setEmpresaSemJob}>
            <SelectTrigger>
              <SelectValue placeholder="Selecione a empresa" />
            </SelectTrigger>
            <SelectContent>
              {empresas.map((e) => (
                <SelectItem key={e.id} value={e.id}>
                  {e.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Campo>
        {vinculo === "save" && (
          <Campo
            rotulo="Nome do save"
            obrigatorio
            htmlFor="av-nome-save"
          >
            <Input
              id="av-nome-save"
              value={nomeSave}
              onChange={(e) => setNomeSave(e.target.value)}
              placeholder="Ex.: Verba PDV 2027"
              maxLength={120}
              disabled={pending}
            />
          </Campo>
        )}
      </div>

      {temQuemNoAvulso && (
        <div>
          <div className="overflow-hidden rounded-xl border border-border">
            <div className="flex items-center gap-3 px-3.5 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[13px] font-semibold">{tituloDaLinhaAvulsa}</span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide",
                      vinculo === "save"
                        ? "border-[#c9c6bf] bg-[#f3f2ee] text-[#5f5d57]"
                        : "border-border bg-muted text-muted-foreground",
                    )}
                  >
                    {vinculo === "save" ? "Save avulso" : "Avulso"}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">{detalheDaLinhaAvulsa}</span>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">Faturar agora</span>
                <div className="w-[148px]">
                  <MoneyInput
                    id="av-valor"
                    value={avValor}
                    onValueChange={(v) => {
                      setAvValor(v);
                      setErro(null);
                    }}
                  />
                </div>
              </div>
            </div>
                        <div className="flex items-center gap-3 border-t border-border bg-muted/50 px-3.5 py-3">
              <span className="text-xs font-semibold text-muted-foreground">Valor total da NF</span>
              <span className="ml-auto font-mono text-[17px] font-bold tabular-nums">{formatMoney(avValor)}</span>
            </div>
          </div>
        </div>
      )}

      {/* O que só o avulso pede, embaixo da caixa (no envio, a faixa do job). */}
      {vinculo === "save" && clienteSemJob && (
        <>
          <div className="grid grid-cols-2 items-end gap-x-4 gap-y-3">
            <Campo rotulo="Honorários (%)" obrigatorio htmlFor="av-hon-save">
              <div className="relative">
                <Input
                  id="av-hon-save"
                  inputMode="decimal"
                  value={honSave}
                  onChange={(e) => setHonSave(e.target.value)}
                  className={cn("pr-8", honSave.trim() !== "" && !honSaveOk && "border-california-red")}
                  disabled={pending}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">
                  %
                </span>
              </div>
            </Campo>
            <Campo rotulo="Imposto (%)" obrigatorio>
              <Select value={impSave} onValueChange={setImpSave} disabled={pending}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {ALIQUOTAS_IMPOSTO.map((a) => (
                    <SelectItem key={a} value={String(a)}>
                      {String(a).replace(".", ",")}%
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>
            {(
              [
                ["Centro de custo", tipoReceita ? `${tipoReceita.codigo} · ${tipoReceita.nome}` : "01 · Receita"],
                ["Subtipo", subtipoSave?.nome ?? "Save"],
              ] as const
            ).map(([rotulo, texto]) => (
              <Campo key={rotulo} rotulo={rotulo} obrigatorio>
                <div className="flex h-11 items-center justify-between rounded-lg border border-border bg-muted/50 px-3 text-[13px] text-foreground">
                  {texto}
                  <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
              </Campo>
            ))}
          </div>
          <FaixaDoJob
            itens={[
              { rotulo: "Save de", valor: nomeDoCliente(clienteSemJob) },
              { rotulo: "Valor do crédito", valor: avValor > 0 ? formatMoney(creditoSave) : "O principal da NF" },
              { rotulo: "Regional", valor: "A do job que consumir" },
            ]}
          />
        </>
      )}
      {vinculo !== "save" && temQuemNoAvulso && (
        <div className="grid grid-cols-2 items-start gap-x-5">{campoCentroDeCusto}</div>
      )}
      {vinculo === "sem_job" && clienteSemJob && ehNotaDeSocio && (
        <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-[12px]">
          <span className="text-muted-foreground">Regional</span>
          <span className="font-medium">Todas (TD), como na planilha</span>
        </div>
      )}
      {vinculo === "sem_job" &&
        clienteSemJob &&
        !ehNotaDeSocio &&
        (empresaSemJob ? (
          <RateioRegionalEditor linhas={rateio} onChange={setRateio} regionais={regionaisDaEmpresa} disabled={pending} />
        ) : (
          <div className="space-y-1.5">
            <Label>
              Rateio de regional <span className="text-california-red">*</span>
            </Label>
            <p className="rounded-lg border border-dashed border-border bg-muted/50 px-3 py-2.5 text-[12.5px] text-muted-foreground">
              Escolha a empresa (gerencial) para ver as regionais dela.
            </p>
          </div>
        ))}

      {temQuemNoAvulso && (
        <div className="grid grid-cols-1 items-start gap-y-3">
          {clienteId && campoCnpjTomador}
          <CamposDaPo numero={numeroPo} onNumero={setNumeroPo} arquivos={poArquivos} onArquivos={setPoArquivos} disabled={pending} />
        </div>
      )}
    </div>
  );

  const blocoDoFaturamento = adicional ? blocoJobDoNovo : blocoAvulso;
  const blocoClienteEJob = avulso ? (
    state.modo === "avulso" ? (
      <div className="space-y-3">
        {seletorDoVinculo}
        {blocoDoFaturamento}
      </div>
    ) : (
      blocoDoFaturamento
    )
  ) : (
    <div className="space-y-3">
      {doNovo && (
        <div className="space-y-3">
          {doNovo === "avulso" && (
            <Segmentado<"job" | "save" | "sem_job">
              valor="job"
              opcoes={[
                ["job", "Job"],
                ["save", "Save avulso"],
                ["sem_job", "Sem job"],
              ]}
              onChange={(v) => {
                if (v !== "job") onTrocarNovo({ vinculo: v, de: doNovo });
              }}
            />
          )}
          <div className="grid grid-cols-2 items-end gap-x-5 gap-y-3.5">
            <Campo rotulo="Job" obrigatorio>
              <Combobox
                items={jobs.map((j) => ({
                  value: j.id,
                  label: `${j.codigo} · ${j.nome}`,
                  descricao: `${nomeDoCliente(j.cliente_id)} · ${nomeDaEmpresa(j.empresa_id)} · ${nomeDaRegional(j.regional_id)}${
                    j.encerrado ? " · encerrado" : ""
                  }`,
                  busca: `${j.codigo} ${j.nome} ${nomeDoCliente(j.cliente_id)}`,
                }))}
                value={primeira?.job_id ?? primeira?.origem_id ?? null}
                onChange={(v) => {
                  if (v && v !== (primeira?.job_id ?? primeira?.origem_id)) onTrocarNovo({ jobId: v, de: doNovo });
                }}
                placeholder="Selecione o job que esta nota fatura"
                buscaPlaceholder="Escreva o código, o nome ou o cliente"
                className={COMBOBOX_COMO_SELECT}
              />
            </Campo>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <div className="ml-auto">
          <Segmentado<"total" | "parcial">
            valor={modoValor}
            opcoes={[
              ["total", "Valor integral"],
              ["parcial", "Faturamento parcial"],
            ]}
            onChange={(m) => {
              setModoValor(m);
              setErro(null);
              if (m === "total") {
                setValores(Object.fromEntries(linhas.map((l) => [l.envio_parcela_id ?? l.origem_id, l.saldo])));
              }
            }}
          />
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-border">
        {(() => {
          // Decisão 345: uma linha por job. As parcelas do
          // envio do mesmo job (e mês) viram uma linha só; o detalhe das
          // parcelas fica no item 4. O valor da linha se reparte entre as
          // parcelas na ordem do vencimento.
          const grupos: Array<{ chave: string; itens: typeof itensAtivos }> = [];
          for (const x of itensAtivos) {
            const ch =
              x.origem_tipo === "job"
                ? `job:${x.job_id ?? x.origem_id}:${x.mes_referencia ?? ""}`
                : `${x.origem_tipo}:${x.envio_parcela_id ?? x.origem_id}`;
            const g = grupos.find((y) => y.chave === ch);
            if (g) g.itens.push(x);
            else grupos.push({ chave: ch, itens: [x] });
          }
          return grupos.map(({ chave: gk, itens: doGrupo }, idx) => {
          const l = doGrupo[0];
          const chaves = doGrupo.map((x) => x.envio_parcela_id ?? x.origem_id);
          const saldoG = centavos(doGrupo.reduce((t, x) => t + x.saldo, 0));
          const valor = centavos(doGrupo.reduce((t, x) => t + (valores[x.envio_parcela_id ?? x.origem_id] ?? 0), 0));
          const excede = valor > saldoG + 0.01;
          const parcial = !excede && valor > 0 && valor < saldoG - 0.01;
          const repartir = (v: number) => {
            let resto = centavos(Math.max(0, v));
            const novo: Record<string, number> = {};
            doGrupo.forEach((x, i) => {
              const parte = i === doGrupo.length - 1 ? resto : Math.min(resto, x.saldo);
              novo[x.envio_parcela_id ?? x.origem_id] = centavos(parte);
              resto = centavos(resto - parte);
            });
            setValores((a) => ({ ...a, ...novo }));
            setErro(null);
          };
          const quebra = doGrupo.reduce(
            (t, x) => {
              const q = repartirEmJobESave(valores[x.envio_parcela_id ?? x.origem_id] ?? 0, x.saldo_proprio);
              return { job: centavos(t.job + q.job), save: centavos(t.save + q.save) };
            },
            { job: 0, save: 0 },
          );
          const rotuloQuebra = rotuloDaQuebra(quebra);
          const notas = [...new Set(doGrupo.map((x) => (x.nota_ordem && x.nota_total ? `${x.nota_ordem}/${x.nota_total}` : "")).filter(Boolean))];
          const vencimentos = doGrupo.map((x) => x.data_prevista).filter(Boolean) as string[];
          return (
            <div key={gk} className={cn("flex items-center gap-3 px-3.5 py-3", idx > 0 && "border-t border-border")}>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[13px] font-semibold">{l.descricao}</span>
                  {parcial && (
                    <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-amber-800">
                      Parcial
                    </span>
                  )}
                  {rotuloQuebra && (
                    <span className="shrink-0 rounded-full border border-[#c9c6bf] bg-[#f3f2ee] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#5f5d57]">
                      Save
                    </span>
                  )}
                </div>
                {rotuloQuebra && (
                  <span className="text-[11px] text-[#5f5d57]">
                    {quebra.job > 0.004 ? (
                      <>
                        {formatMoney(quebra.job)} do job · <strong>{formatMoney(quebra.save)}</strong> em saldo de save
                      </>
                    ) : (
                      <>
                        <strong>{formatMoney(quebra.save)}</strong> inteiros em saldo de save
                      </>
                    )}
                  </span>
                )}
                <span className="font-mono text-[11px] text-muted-foreground">
                  {l.codigo}
                  {l.mes_referencia ? ` · ${rotuloMes(l.mes_referencia)}` : ""}
                  {!loteDaNota && notas.length === 1 ? ` · NF ${notas[0]}` : ""}
                  {doGrupo.length > 1
                    ? ` · ${doGrupo.length} parcelas do GP`
                    : vencimentos[0]
                      ? ` · vence ${formatarData(vencimentos[0])}`
                      : ""}{" "}
                  · valor {formatMoney(saldoG)}
                </span>
                {parcial && (
                  <span className="inline-flex items-center gap-1.5 self-start text-[11px] font-semibold text-blue-700">
                    <CornerDownLeft className="h-3 w-3" />
                    {formatMoney(saldoG - valor)} volta para a aba Faturamento
                  </span>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                {modoValor === "parcial" ? (
                  <>
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">
                      Faturar agora
                    </span>
                    <div className="w-[148px]">
                      <MoneyInput value={valor} onValueChange={(v) => repartir(v)} />
                    </div>
                    <button
                      type="button"
                      onClick={() => repartir(Math.round(saldoG * 50) / 100)}
                      className="rounded-md border border-border bg-white px-2 py-1 text-[10.5px] font-semibold text-muted-foreground transition-colors hover:border-california-red/40 hover:text-foreground"
                    >
                      50% do valor
                    </button>
                  </>
                ) : (
                  <span className="whitespace-nowrap font-mono text-sm font-bold">{formatMoney(saldoG)}</span>
                )}
              </div>
              {l.origem_tipo === "job" &&
                itensAtivos.findIndex((x) => (x.job_id ?? x.origem_id) === (l.job_id ?? l.origem_id)) === itensAtivos.indexOf(l) && (
                  <BotoesDaPlanilha
                    job={{
                      jobId: l.job_id ?? l.origem_id,
                      codigo: l.codigo ?? "",
                      nome: l.descricao,
                      valorAtual: centavos(
                        itensAtivos
                          .filter((x) => (x.job_id ?? x.origem_id) === (l.job_id ?? l.origem_id))
                          .reduce((t, x) => t + x.saldo, 0),
                      ),
                      mes: l.mes_referencia ?? null,
                    }}
                    onVerPlanilha={onVerPlanilha}
                    onAjustarValor={
                      modoValor === "total" && notaCobreOJobInteiro(l.job_id ?? l.origem_id)
                        ? onAjustarValor
                        : undefined
                    }
                  />
                )}
              <BotaoInfo
                className="shrink-0"
                onClick={() =>
                  setInfo(
                    montarInfo(
                      l.job_id ? chaveInfoDoEnvio(l.job_id, l.mes_referencia) : null,
                      `${l.codigo ?? l.descricao}${l.mes_referencia ? ` · ${rotuloMes(l.mes_referencia)}` : ""}${
                        notas.length === 1 ? ` · NF ${notas[0]}` : ""
                      }`,
                      {
                        quebra: quebra.save > 0.004 ? quebra : null,
                        codigoJob: l.codigo,
                        ehBv: l.origem_tipo === "bv",
                        descritivoNota: l.descritivo_nota,
                        cnpj: l.cnpj_tomador,
                        cnaeSugerido: l.cnae_sugerido,
                      },
                    ),
                  )
                }
              />
              <button
                type="button"
                title="Remover job desta NF"
                disabled={grupos.length === 1}
                onClick={() => setRemovidos((s) => { const n = new Set(s); chaves.forEach((c) => n.add(c)); return n; })}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-white text-muted-foreground transition-colors hover:text-california-red disabled:opacity-30 disabled:hover:text-muted-foreground"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              {(() => {
                if (!podeRejeitar) return null;
                if (l.origem_tipo !== "job") return null;
                if (l.envio_parcela_id == null) return null;
                if (doGrupo.some((x) => x.saldo_do_novo_faturamento || x.valor_ja_faturado > 0.004)) return null;
                // O envio com nota já emitida ou recebido antes da NF não vem no
                // `envioIdPorChave`: o banco recusa a devolução (decisão 345).
                const envios = enviosParaDevolver(doGrupo, pendentes, envioIdPorChave);
                if (!envios.some((e) => e.envioId)) return null;
                return (
                  <button
                    type="button"
                    title="Devolver envio ao GP"
                    onClick={() => setDevolvendo(envios)}
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-california-red/60 bg-california-red/5 px-2.5 text-[11.5px] font-semibold text-california-red transition-colors hover:border-california-red hover:bg-california-red hover:text-white"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    Devolver envio
                  </button>
                );
              })()}
            </div>
          );
          });
        })()}
        {envioComExtras && linhasExtras.map((l) => linhaExtra(l))}
                <div className="flex items-center gap-3 border-t border-border bg-muted/50 px-3.5 py-3">
          <span className="text-xs font-semibold text-muted-foreground">Valor total da NF</span>
          <span className="ml-auto font-mono text-[17px] font-bold tabular-nums">{formatMoney(totalNf)}</span>
        </div>
      </div>
      {envioComExtras && adicionarJob}
      {diverge && (
        <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-700">
          <CornerDownLeft className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Faturando {formatMoney(centavos(totalNf - totalExtras))} de {formatMoney(saldoTotal)} — o saldo remanescente de{" "}
            <strong className="font-bold">{formatMoney(volta)}</strong> volta para a aba{" "}
            <strong className="font-bold">Faturamento</strong> e pode ser faturado depois em outra NF.
          </span>
        </div>
      )}
      <FaixaDoJob
        itens={[
          { rotulo: ehBv ? "Fornecedor" : "Cliente", valor: primeira?.contraparte_nome ?? "—" },
          { rotulo: "Empresa (gerencial)", valor: nomeDaEmpresa(empresaId || null) },
          { rotulo: "Regional", valor: nomeDaRegional(jobDaOrigem?.regional_id ?? null) },
        ]}
      />
      {/* O CNPJ do tomador ao lado da PO (de cada job, um embaixo do outro). */}
      <div className="grid grid-cols-1 items-start gap-y-3">
        {!ehBv && campoCnpjTomador}
        <div className="space-y-3.5">
          {jobsDaPo.map((j) => (
            <div key={j.chave} className="space-y-1.5">
              {jobsDaPo.length > 1 && <p className="font-mono text-[11px] font-semibold text-muted-foreground">{j.rotulo}</p>}
              <CamposDaPo
                numero={poDosJobs[j.chave]?.numero ?? ""}
                onNumero={(v) => mudarPo(j.chave, { numero: v })}
                arquivos={poDosJobs[j.chave]?.arquivos ?? []}
                onArquivos={(a) => mudarPo(j.chave, { arquivos: a })}
                disabled={pending}
              />
            </div>
          ))}
          {envioComExtras && linhasExtras.filter((l) => l.pronta && !l.doEnvio).map((l) => (
            <div key={l.chave} className="space-y-1.5">
              <p className="font-mono text-[11px] font-semibold text-muted-foreground">{l.job?.codigo}{l.mesSel ? ` · ${rotuloMes(l.mesSel.mes)}` : ""}</p>
              <CamposDaPo
                numero={poExtras[l.chave]?.numero ?? ""}
                onNumero={(v) => setPoExtras((a) => ({ ...a, [l.chave]: { ...(a[l.chave] ?? { numero: "", arquivos: [] }), numero: v } }))}
                arquivos={poExtras[l.chave]?.arquivos ?? []}
                onArquivos={(v) => setPoExtras((a) => ({ ...a, [l.chave]: { ...(a[l.chave] ?? { numero: "", arquivos: [] }), arquivos: v } }))}
                disabled={pending}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  // Os campos da nota, um a um: o drawer e o pop-up os arrumam diferente.
  const campoEstab = (
      <Campo rotulo="CNPJ emissor" obrigatorio ajuda={!estabTocado ? sugestao.ajuda : null}>
        <Select
          value={estabEscolhido?.id ?? ""}
          // O Radix devolve "" quando o valor e a opção se desencontram: não
          // é escolha, e apagaria o Nº NF sugerido.
          onValueChange={(v) => {
            if (v) trocarCnpj(v);
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder="Selecione o CNPJ que emite a nota" />
          </SelectTrigger>
          <SelectContent>
            {estabsAtivos.map((e) => (
              <SelectItem key={e.id} value={e.id}>
                {rotuloDoEstabelecimento(e)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Campo>
  );
  const campoNumero = (
        <Campo rotulo="Nº NF" obrigatorio htmlFor="numero-nf" ajuda="Numeração de cada CNPJ.">
          <Input
            id="numero-nf"
            value={numeroNf}
            onChange={(e) => setNumeroNf(e.target.value)}
            placeholder="Ex: 12345"
            className="font-mono"
          />
        </Campo>
  );
  const campoEmissao = (
        <Campo rotulo="Emissão" obrigatorio>
          <DatePicker
            name="data_emissao"
            defaultValue={dataEmissao}
            onDateChange={(d) => setDataEmissao(d ? format(d, "yyyy-MM-dd") : "")}
          />
        </Campo>
  );
  const campoCnae = (
      <Campo
        rotulo="CNAE a ser utilizado"
        obrigatorio
        htmlFor="cnae-nf"
        ajuda={
          estabEscolhido && cnaeSugerido && sugeridos.size === 0 ? (
            <span className="font-medium text-amber-800">O CNAE sugerido não está cadastrado neste CNPJ.</span>
          ) : null
        }
      >
        <Combobox
          id="cnae-nf"
          items={itensCnae}
          value={cnaeEscolhido?.id ?? null}
          onChange={(v) => {
            setCnaeId(v ?? "");
            setErro(null);
          }}
          disabled={!estabEscolhido}
          // D3 (decisão 123): a sugestão do GP vem de FUNDO, sem preencher.
          placeholder={
            !estabEscolhido
              ? "Escolha o CNPJ emissor primeiro"
              : cnaeSugerido
                ? `Sugerido pelo GP: ${cnaeSugerido}`
                : "Selecione o CNAE"
          }
          buscaPlaceholder="Escreva o código ou a atividade"
          className={COMBOBOX_COMO_SELECT}
        />
      </Campo>
  );
  const campoDescricao = (
      <Campo
        rotulo="Descrição da NF"
        obrigatorio
        htmlFor="descricao-nf"
        ajuda={
          avulso
            ? null
            : loteDaNota
              ? primeira?.descritivo_nota?.trim()
                ? `Vem do descritivo que ${autorDoDescritivo ?? "o gerente de projetos"} escreveu nesta nota do lote.`
                : "O envio em lote não trouxe descritivo para esta nota."
              : !umaNotaSo
                ? "Cada job traz a instrução do seu gerente de projetos — leia uma a uma no botão de informações da linha."
                : `Vem do descritivo que ${autorDoDescritivo ?? "o gerente de projetos"} mandou no envio.`
        }
      >
        <textarea
          id="descricao-nf"
          rows={4}
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          maxLength={2000}
          placeholder="Ex: Serviços prestados em agosto/2026"
          className="w-full resize-y rounded-lg border border-border bg-white px-3 py-2.5 text-[13px] leading-relaxed focus:border-california-red/40 focus:outline-none"
        />
      </Campo>
  );

  // Os impostos que esta nota gera, só leitura. Decisão 256: o quadro
  // aparece desde a abertura, zerado, e se acerta à medida que o CNPJ
  // emissor, o CNAE, a emissão e o valor são preenchidos.
  const faltamNosImpostos = [
    !estabEscolhido && "CNPJ emissor",
    !cnaeEscolhido && "CNAE",
    !dataEmissao && "emissão",
    !(totalNf > 0) && "valor",
  ].filter((x): x is string => Boolean(x));
  const blocoImpostos = (
    <ImpostosDestaNota
      estab={estabEscolhido && estabDoCalculo ? estabDoCalculo : null}
      nomeDaPJ={estabEscolhido ? fiscal.nomeDaPJ[estabEscolhido.empresa_contabil_id] || estabEscolhido.nome : null}
      cnae={cnaeEscolhido ?? null}
      valor={centavos(Math.max(0, totalNf))}
      emissao={dataEmissao || null}
      feriados={feriadosDoCalculo(cad)}
      diaPisCofins={dataEmissao ? diaDoPisCofins(cad, dataEmissao) : 25}
      deducoes={centavos(Math.min(deducoes, Math.max(0, totalNf)))}
      retencoes={retencoesDaNota}
      aliquotasReforma={aliquotasDaReforma(cad, dataDasListas)}
      faltam={faltamNosImpostos}
    />
  );

  // Decisão 256: o valor das deduções, como no emissor da NFS-e. Sugere o
  // custo AR (repasse) dos jobs da nota; quem fatura confirma ou ajusta.
  const pctDaNota = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  // O botão preenche o que cabe na nota: a dedução nunca passa do total.
  const deducaoSugerida = centavos(Math.min(repasseSugerido, totalNf));
  const deducaoLimitada = repasseSugerido > totalNf + 0.004 && totalNf > 0.004;
  const deducoesDaNota = centavos(Math.min(deducoes, Math.max(0, totalNf)));
  const baseDoIss = centavos(Math.max(0, totalNf - deducoesDaNota));
  const aliqIss = cnaeEscolhido ? Number(cnaeDoCalculo(cnaeEscolhido).aliquota_iss ?? 0) : null;
  const valorDoIss = aliqIss !== null ? centavos((baseDoIss * aliqIss) / 100) : null;
  const entradaDeducoes = (
    <MoneyInput
      id="nf-deducoes"
      value={deducoes}
      onValueChange={(v) => {
        setDeducoes(v);
        setErro(null);
      }}
    />
  );
  const valorTravado = (texto: string, forte?: boolean) => (
    <div
      className={cn(
        "flex h-9 items-center justify-end rounded-lg border border-border bg-muted/50 px-3 font-mono text-[13px] tabular-nums",
        forte && "font-bold",
      )}
    >
      {texto}
    </div>
  );

  // Decisão 260 (opção A do protótipo): só a dedução, a base e o ISS, lado a
  // lado como no portal emissor. A conta do custo AR fica no ⓘ, ao lado do
  // "Usar o custo AR".
  const contaDoRepasseEmTexto = [
    ...repasseDaNota.map(
      (x) =>
        `${x.job.codigo}: custo AR ${formatMoney(x.job.repasse_ar)} × ${pctDaNota(x.proporcao)} (esta nota, ${formatMoney(
          x.valorDoJob,
        )} de ${formatMoney(x.job.faturamento_previsto)} previstos) = ${formatMoney(x.sugerido)}`,
    ),
    ...(deducaoLimitada ? [`Limitado ao valor desta nota (${formatMoney(totalNf)}).`] : []),
  ];
  const blocoValoresNfse = (
    <div className="space-y-1.5">
      <div className="grid grid-cols-3 items-end gap-x-4">
        <Campo rotulo="(−) Deduções (repasse)" htmlFor="nf-deducoes">
          {entradaDeducoes}
        </Campo>
        <Campo rotulo="= Base do ISS">{valorTravado(formatMoney(baseDoIss), true)}</Campo>
        <Campo
          rotulo={
            aliqIss !== null ? `ISS (${aliqIss.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%)` : "ISS"
          }
        >
          {valorTravado(valorDoIss !== null ? formatMoney(valorDoIss) : "—", true)}
        </Campo>
      </div>
      {deducaoSugerida > 0.004 && (
        <div className="flex items-center gap-1.5 text-[12px]">
          <button
            type="button"
            onClick={() => {
              setDeducoes(deducaoSugerida);
              setErro(null);
            }}
            className="font-semibold text-california-red underline-offset-2 hover:underline"
          >
            Usar o custo AR: {formatMoney(deducaoSugerida)}
          </button>
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" aria-label="De onde vem o valor" className="text-muted-foreground hover:text-foreground">
                <Info className="h-3.5 w-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent className="max-w-[340px] space-y-1 text-[11.5px] leading-snug">
              {contaDoRepasseEmTexto.map((t) => (
                <p key={t}>{t}</p>
              ))}
            </TooltipContent>
          </Tooltip>
        </div>
      )}
    </div>
  );

  // Decisão 256: as retenções do cliente na fonte, quando já se sabe.
  const ultimaDoCliente = clienteId ? (ultimasRetencoes[clienteId] ?? null) : null;
  const aplicarAliquotas = (al: Partial<Record<ImpostoRetido, number>>) => {
    setRetem(true);
    setAliqRet(
      Object.fromEntries(
        IMPOSTOS_RETIDOS_PELO_CLIENTE.map(({ imposto }) => [imposto, al[imposto] ? String(al[imposto]).replace(".", ",") : ""]),
      ),
    );
    setErro(null);
  };
  const pctBr = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;
  const blocoRetencoes = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Segmentado<"nao" | "sim">
          valor={retem ? "sim" : "nao"}
          opcoes={[
            ["nao", "Sem retenção"],
            ["sim", "O cliente retém"],
          ]}
          onChange={(v) => {
            setRetem(v === "sim");
            setErro(null);
          }}
        />
        <span className="text-[11.5px] text-muted-foreground">
          {retem
            ? "As alíquotas vão para o título: a baixa e a conciliação já abrem com elas."
            : "Se ainda não se sabe, a retenção continua sendo informada na baixa."}
        </span>
      </div>
      {retem && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {ultimaDoCliente && Object.keys(ultimaDoCliente.aliquotas).length > 0 && (
              <button
                type="button"
                onClick={() => aplicarAliquotas(ultimaDoCliente.aliquotas as Partial<Record<ImpostoRetido, number>>)}
                className="rounded-lg border border-border bg-white px-2.5 py-1 text-[11.5px] font-semibold transition-colors hover:border-california-red hover:text-california-red"
              >
                Como na {ultimaDoCliente.referencia} ·{" "}
                {Object.entries(ultimaDoCliente.aliquotas)
                  .map(([k, v]) => `${k} ${pctBr(Number(v))}`)
                  .join(" · ")}
              </button>
            )}
            <button
              type="button"
              onClick={() => aplicarAliquotas({ PIS: 0.65, COFINS: 3, CSLL: 1, IRRF: 1.5, ISS: numeroDe(aliqRet.ISS) || undefined })}
              className="rounded-lg border border-border bg-white px-2.5 py-1 text-[11.5px] font-semibold transition-colors hover:border-california-red hover:text-california-red"
            >
              PIS/COFINS/CSLL 4,65% + IRRF 1,5%
            </button>
            {cnaeEscolhido?.aliquota_iss != null && (
              <button
                type="button"
                onClick={() => setAliqRet((a) => ({ ...a, ISS: String(cnaeEscolhido.aliquota_iss).replace(".", ",") }))}
                className="rounded-lg border border-border bg-white px-2.5 py-1 text-[11.5px] font-semibold transition-colors hover:border-california-red hover:text-california-red"
              >
                ISS retido · {pctBr(Number(cnaeEscolhido.aliquota_iss))} do CNAE
              </button>
            )}
          </div>
          <div className="grid grid-cols-5 gap-3">
            {IMPOSTOS_RETIDOS_PELO_CLIENTE.map(({ imposto, dica }) => {
              const valor = retencoesDaNota.find((r) => r.imposto === imposto)?.valor ?? 0;
              return (
                <div key={imposto} className="min-w-0 space-y-1">
                  <Label htmlFor={`ret-${imposto}`} title={dica} className="text-[12px]">
                    {imposto}
                  </Label>
                  <div className="relative">
                    <Input
                      id={`ret-${imposto}`}
                      inputMode="decimal"
                      value={aliqRet[imposto] ?? ""}
                      onChange={(e) => setAliqRet((a) => ({ ...a, [imposto]: e.target.value }))}
                      placeholder="0"
                      className="pr-7 font-mono"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground">%</span>
                  </div>
                  <p className="font-mono text-[11.5px] tabular-nums text-muted-foreground">{formatMoney(valor)}</p>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3.5 py-2 text-[12.5px]">
            <span className="text-muted-foreground">
              IRRF, PIS, COFINS e CSLL sobre o total da nota; ISS sobre a base de cálculo
            </span>
            <span>
              Retido pelo cliente <strong className="font-mono">{formatMoney(totalRetido)}</strong> · Líquido a receber{" "}
              <strong className="font-mono">{formatMoney(centavos(totalNf - totalRetido))}</strong>
            </span>
          </div>
        </>
      )}
    </div>
  );

  // O anexo é uma área de arrastar dentro do formulário; anexada, a nota
  // abre à esquerda e o drawer vira o lado a lado.
  const campoAnexo = (
    <Campo
      rotulo={ehNotaDeSocio ? "Anexo da NF (PDF, opcional)" : "Anexo da NF (PDF)"}
      obrigatorio={!ehNotaDeSocio}
    >
      <input
        ref={inputArquivo}
        type="file"
        accept="application/pdf"
        className="sr-only"
        onChange={(e) => {
          void anexar(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {anexoNome ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-[12.5px]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span className="min-w-0 flex-1 truncate">{anexoNome}</span>
          <span className="shrink-0 text-[11.5px] text-muted-foreground">aberta ao lado</span>
          <button
            type="button"
            onClick={tirarAnexo}
            aria-label="Remover anexo"
            title="Remover anexo"
            className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-california-red"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputArquivo.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setArrastando(true);
          }}
          onDragLeave={() => setArrastando(false)}
          onDrop={(e) => {
            e.preventDefault();
            setArrastando(false);
            void anexar(e.dataTransfer.files?.[0]);
          }}
          className={cn(
            "flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors disabled:cursor-wait",
            arrastando
              ? "border-california-red bg-california-red/5"
              : "border-border bg-muted/30 hover:border-california-red/50 hover:bg-california-red/[0.03]",
          )}
        >
          <Upload className="h-5 w-5 text-california-red" />
          <span className="text-[13px] font-semibold text-foreground">
            {uploading ? "Enviando..." : "Arraste o PDF da nota ou clique para anexar"}
          </span>
          <span className="text-[11.5px] text-muted-foreground">
            A nota abre ao lado para conferir · apenas PDF, até 10 MB
          </span>
        </button>
      )}
    </Campo>
  );

  const blocoParcelas = (
    <div className="space-y-3">
    {recebidosDoJob.length > 0 && (
      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <HandCoins className="h-4 w-4 shrink-0 text-amber-600" />
          <span className="text-[12.5px] font-semibold text-foreground">
            {jobRef && adicional && extras.length > 0 ? "Recebimentos dos jobs desta nota ainda sem nota" : jobRef && adicional ? `Recebimentos do ${jobRef.codigo} ainda sem nota` : "Recebimentos do job ainda sem nota"}
          </span>
          <span className="basis-full pl-6 text-[11.5px] text-muted-foreground">
            Já registrados e conciliados. Associado a esta nota, o recebimento vira a parcela 1, quitada.
          </span>
        </div>
        {recebidosDoJob.map((r) => {
          const associado = associados.has(r.id);
          return (
            <div key={r.id} className="flex items-center gap-3 rounded-lg border border-border bg-white px-3 py-2 text-[12.5px]">
              <span className="font-mono text-[11.5px]">{formatarData(r.data)}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {r.contaNome} · {r.subtipoNome || r.centroNome}
              </span>
              <span className="font-mono font-semibold tabular-nums">{formatMoney(r.valor)}</span>
              <button
                type="button"
                onClick={() => {
                  setAssociados((a) => {
                    const n = new Set(a);
                    if (n.has(r.id)) n.delete(r.id);
                    else n.add(r.id);
                    return n;
                  });
                  setErro(null);
                }}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-[12px] font-semibold transition-colors",
                  associado
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:border-california-red/40 hover:text-california-red"
                    : "border-border bg-white hover:border-amber-400 hover:text-amber-700",
                )}
              >
                {associado ? "Associado · desfazer" : "Associar a esta nota"}
              </button>
            </div>
          );
        })}
      </div>
    )}
    {envioComExtras && totalExtras > 0.004 && !somaOk && (
      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
        <CornerDownLeft className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          As parcelas vieram do envio do GP e não contam os jobs adicionados ({formatMoney(totalExtras)}).{" "}
          {somaParcelas < totalNf ? (
            <>
              Faltam <strong className="font-bold">{formatMoney(centavos(totalNf - somaParcelas))}</strong>: acerte as parcelas à mão, crie uma em{" "}
              <strong className="font-bold">Nova parcela</strong> ou use <strong className="font-bold">Distribuir</strong>.
            </>
          ) : (
            <>
              As parcelas passam da nota em <strong className="font-bold">{formatMoney(centavos(somaParcelas - totalNf))}</strong>: acerte os valores.
            </>
          )}
        </span>
      </div>
    )}
    <div className="space-y-3 rounded-xl border border-border bg-muted/30 px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11.5px] text-muted-foreground">Cada parcela vira um título em Títulos a Receber.</span>
        {(restoNf > 0.004 || parcelas.length > 1) && (
          <div className="ml-auto flex items-center gap-1.5">
            {/* Decisão 345: com duas parcelas ou mais, ou quando a soma não fecha. */}
            {(parcelas.length > 1 || (parcelas.length > 0 && !somaOk)) && (
              <button
                type="button"
                title="Divide o valor da nota em partes iguais entre as parcelas"
                onClick={() => {
                  const n = parcelas.length;
                  const total = Math.round(Math.max(0, restoNf) * 100);
                  const base = Math.floor(total / n);
                  setParcelas((a) => a.map((p, i) => ({ ...p, valor: (i === n - 1 ? total - base * (n - 1) : base) / 100 })));
                  setErro(null);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-white px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-california-red hover:text-california-red"
              >
                <Split className="h-3 w-3" /> Distribuir
              </button>
            )}
            {(parcelas.length > 1 || (parcelas.length > 0 && !somaOk)) && restoNf > 0.004 && <span className="mx-0.5 h-4 w-px bg-border" />}
            {restoNf > 0.004 && [2, 3, 6].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => aplicarParcelamento(n)}
                className="rounded-md border border-border bg-white px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-california-red hover:text-california-red"
              >
                {n}×
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-[22px_1fr_1fr_30px] gap-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        <span />
        <span className="text-right">Valor</span>
        <span>Vencimento</span>
        <span />
      </div>
      <div className="space-y-2">
        {temAntes && (
          <div>
            <div className="grid grid-cols-[22px_1fr_1fr_30px] items-center gap-2">
              <span className="text-center font-mono text-[11.5px] text-muted-foreground">1</span>
              <div className="flex h-9 items-center justify-end rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 font-mono text-[12.5px] font-semibold text-emerald-800">
                {formatMoney(antesTotal)}
              </div>
              <div className="flex h-9 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 font-mono text-[12.5px] text-emerald-800">
                {formatarData(antesData)}
              </div>
              <span className="flex items-center justify-center text-emerald-700" title="Já recebida">
                <Lock className="h-3.5 w-3.5" />
              </span>
            </div>
            <p className="ml-[30px] mt-1 text-[11px] text-emerald-800 text-pretty">
              {recebidosDaNf.length === 1
                ? `Recebida antes da NF, em ${formatarData(antesData)} (${recebidosDaNf[0].contaNome}). Nasce quitada.`
                : `Recebida antes da NF em ${recebidosDaNf.length} recebimentos, ${
                    antesData === recebidosDaNf[recebidosDaNf.length - 1].data
                      ? `todos em ${formatarData(antesData)}`
                      : `de ${formatarData(antesData)} a ${formatarData(recebidosDaNf[recebidosDaNf.length - 1].data)}`
                  }. Nasce quitada, com uma baixa para cada.`}
            </p>
          </div>
        )}
        {parcelas.map((p, i) => (
          <div
            key={i}
            className={cn(
              "grid items-center gap-2",
              totalRetido > 0.004 ? "grid-cols-[22px_1fr_1fr_150px_30px]" : "grid-cols-[22px_1fr_1fr_30px]",
            )}
          >
            <span className="text-center font-mono text-[11.5px] text-muted-foreground">{i + 1 + (temAntes ? 1 : 0)}</span>
            <MoneyInput
              value={p.valor}
              onValueChange={(v) => {
                setParcelas((a) => a.map((x, j) => (j === i ? { ...x, valor: v } : x)));
                setErro(null);
              }}
            />
            <DatePicker
              // O DatePicker guarda a data dele: sem a chave, o "2×"/"3×"
              // trocava o vencimento e a tela mostrava o antigo.
              key={p.data_vencimento}
              name={`venc-${i}`}
              defaultValue={p.data_vencimento}
              onDateChange={(d) =>
                setParcelas((a) =>
                  a.map((x, j) => (j === i ? { ...x, data_vencimento: d ? format(d, "yyyy-MM-dd") : "" } : x)),
                )
              }
            />
            {totalRetido > 0.004 && (
              <span className="text-right text-[11.5px] text-muted-foreground" title="O que deve entrar no banco, depois das retenções">
                líquido <span className="font-mono font-semibold text-foreground">{formatMoney(centavos(p.valor * fatorLiquido))}</span>
              </span>
            )}
            <button
              type="button"
              // Com a parcela 1 travada, a última editável pode sair.
              disabled={parcelas.length === 1 && !temAntes}
              onClick={() => setParcelas((a) => a.filter((_, j) => j !== i))}
              aria-label="Remover parcela"
              className="flex items-center justify-center rounded-md p-1.5 text-muted-foreground transition-colors hover:text-california-red disabled:opacity-30 disabled:hover:text-muted-foreground"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2.5 border-t border-border pt-3">
        <button
          type="button"
          onClick={() =>
            setParcelas((a) => [
              ...a,
              { valor: 0, data_vencimento: format(addDays(new Date(), 30 * (a.length + 1)), "yyyy-MM-dd") },
            ])
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-border bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-muted-foreground transition-colors hover:border-california-red hover:text-california-red"
        >
          <Plus className="h-3 w-3" /> Nova parcela
        </button>
        <span className={cn("ml-auto text-[11.5px] font-semibold", somaOk ? "text-emerald-700" : "text-california-red")}>
          Soma {formatMoney(somaParcelas)} / NF {formatMoney(totalNf)}
        </span>
      </div>
    </div>
    </div>
  );

  const n = (() => {
    let i = 0;
    return { cliente: ++i, valor: 0, nota: ++i, retencoes: ++i, recebimento: ++i };
  })();
  const comNota = Boolean(anexoUrl);

  return (
    <>
      <Dialog
        open
        onOpenChange={(o) => {
          if (!o) fechar();
        }}
      >
        <DialogPortal>
          <DialogOverlay />
          <DialogPrimitive.Content
            onOpenAutoFocus={(e) => e.preventDefault()}
            className={cn(
              // Decisão 256: o Faturar é um pop-up centralizado, com os
              // impostos numa coluna fixa à direita; com o PDF, a nota abre
              // à esquerda.
              "fixed left-1/2 top-1/2 z-50 flex max-w-full -translate-x-1/2 -translate-y-1/2 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
              comNota
                ? "h-[94%] w-[96%] gap-3 rounded-2xl bg-[#181818]/[0.94] p-5"
                : "h-[92%] w-[1080px] max-w-[96%]",
            )}
          >
            {comNota && anexoUrl && (
              <div className="grid min-h-0 min-w-0 flex-1 duration-300 animate-in fade-in-0 slide-in-from-left-4">
                <PainelDocumento
                  icone={<Paperclip className="h-4 w-4 text-violet-700" />}
                  titulo="Nota fiscal (PDF)"
                  legenda={anexoNome ?? ""}
                  extra={
                    <button
                      type="button"
                      onClick={tirarAnexo}
                      className="ml-1 rounded-md border border-border px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-california-red"
                    >
                      Trocar arquivo
                    </button>
                  }
                  oculto={false}
                  url={anexoUrl}
                  nomeArquivo={anexoNome ?? "nf.pdf"}
                  expandido={soANota}
                  onExpandir={() => setSoANota((v) => !v)}
                  onErro={setErro}
                  semBaixar
                >
                  <iframe
                    src={enderecoParaVisualizar(anexoUrl)}
                    title="PDF da nota fiscal"
                    className="h-full w-full border-0"
                  />
                </PainelDocumento>
              </div>
            )}
            <div
              className={cn(
                "flex min-h-0 max-w-full shrink-0 flex-col bg-card",
                comNota ? "w-[860px]" : "w-full",
                "overflow-hidden rounded-2xl",
                !comNota && "border border-border shadow-elevated",
                comNota && soANota && "hidden",
              )}
            >
              <DialogHeader className="border-b border-border px-5 pb-3.5 pt-5">
                <DialogTitle className="flex flex-wrap items-center gap-2.5">
                  <FileText className="h-4.5 w-4.5 shrink-0 text-california-red" />
                  {titulo}
                  {jobsAtivos > 1 && (
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700">
                      <Layers className="h-3 w-3" />
                      Uma NF · {jobsAtivos} jobs
                    </span>
                  )}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">{subtitulo}</DialogDescription>
                {autores.length > 0 && (
                  <div className="mt-2 flex items-start gap-2.5 rounded-xl border border-california-red/15 bg-california-red/5 px-3.5 py-2.5 text-[12.5px] leading-relaxed">
                    <Send className="mt-0.5 h-4 w-4 shrink-0 text-california-red" />
                    <div className="min-w-0">
                      {autores.map((a) => (
                        <div key={`${a.bv}:${a.codigo}:${a.nome}`}>
                          {autores.length > 1 && a.codigo && (
                            <span className="font-mono text-[11.5px] text-muted-foreground">{a.codigo} · </span>
                          )}
                          <span className="text-muted-foreground">
                            {a.bv
                              ? "BV confirmado por"
                              : loteDaNota
                                ? "Enviado em lote para faturamento por"
                                : "Enviado para faturamento por"}
                          </span>{" "}
                          <strong className="font-semibold text-foreground">{a.nome}</strong>
                          {a.em && <span className="text-muted-foreground"> em {formatDataAsHoraBr(a.em)}</span>}
                        </div>
                      ))}
                      {/* A observação do envio em lote (decisão 188): para o
                          financeiro, não sai na nota. */}
                      {loteDaNota?.observacao && (
                        <p className="mt-1 whitespace-pre-line text-foreground text-pretty">
                          <span className="font-semibold">Observação:</span> {loteDaNota.observacao}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </DialogHeader>
              <div className="flex min-h-0 flex-1">
              <div
                className={cn(
                  "min-h-0 min-w-0 flex-1 divide-y divide-border overflow-y-auto px-5 [&>*]:py-4",
                  // Decisão 260 ("em pé"): os campos baixam de 44 para 36 px, o
                  // texto de 14 para 13 px e os rótulos para 12,5 px.
                  "[&_.h-11]:h-9 [&_.h-10]:h-9 [&_.text-sm]:text-[13px] [&_label.text-sm]:text-[12.5px] [&_.min-h-\[80px\]]:min-h-[64px]",
                )}
              >
                <Secao n={n.cliente} titulo="O que esta nota cobre">
                  {blocoClienteEJob}
                </Secao>
                <Secao n={n.nota} titulo="Nota fiscal">
                  <div className="grid grid-cols-2 items-start gap-x-4 gap-y-3">
                    <div className="col-span-2">{campoEstab}</div>
                    {campoNumero}
                    {campoEmissao}
                    <div className="col-span-2">{campoCnae}</div>
                    <div className="col-span-2">{blocoValoresNfse}</div>
                    <div className="col-span-2">{campoDescricao}</div>
                  </div>
                  {campoAnexo}
                </Secao>
                <Secao n={n.retencoes} titulo="Retenções do cliente">
                  {blocoRetencoes}
                </Secao>
                <Secao n={n.recebimento} titulo="Parcelas do recebimento">
                  {blocoParcelas}
                </Secao>
              </div>
              {/* Os impostos ficam à vista ao lado do formulário, e mudam
                  enquanto o valor, as deduções e o CNAE mudam. */}
              <aside
                className={cn(
                  "w-[360px] shrink-0 overflow-y-auto border-l border-border bg-muted/20 p-4",
                  "[&_.text-\[13px\]]:text-[12px] [&_.text-\[12\.5px\]]:text-[11.5px] [&_.text-\[12px\]]:text-[11px] [&_.text-\[11\.5px\]]:text-[10.5px] [&_.text-sm]:text-[13px]",
                )}
              >
                {blocoImpostos}
              </aside>
              </div>
              <div className="flex flex-col gap-2 border-t border-border px-5 py-3">
                {erro && (
                  <div className="flex items-start gap-2 rounded-lg border border-california-red/35 bg-california-red/[0.06] px-3 py-2.5 text-[12.5px] text-california-red">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{erro}</span>
                  </div>
                )}
                {emitidaComAviso && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-california-red/35 bg-california-red/[0.06] px-3 py-2.5 text-[12.5px] text-california-red"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{emitidaComAviso.aviso}</span>
                  </div>
                )}
                <p className="text-[11.5px] text-muted-foreground text-pretty">{rodape}</p>
                <div className="flex items-center justify-end gap-2.5">
                  {emitidaComAviso ? (
                    <button
                      type="button"
                      onClick={fechar}
                      className="rounded-lg border border-border bg-white px-3.5 py-2 text-sm font-semibold transition-colors hover:bg-muted"
                    >
                      Fechar
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={fechar}
                        className="rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleFaturar}
                        disabled={pending || uploading}
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <FileCheck2 className="h-4 w-4" />
                        {pending ? "Faturando..." : "Faturar"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>

      {/* Fora do <Dialog> do drawer, como o ConfirmDialog de Contas a Pagar:
          o modal abre POR CIMA do drawer sem fechá-lo — quem escreve a
          descrição não pode perder o formulário para ler a instrução do GP. */}
      <InfoFaturamentoModal
        info={info}
        onOpenChange={(aberto) => {
          if (!aberto) setInfo(null);
        }}
      />

      {/* ADR 295: diálogo de rejeição de envio — renderizado uma vez só.
          Ao rejeitar, o envio deixa de existir: fecha o drawer. */}
      {devolvendo && (
        <RejeitarEnvioDialog
          aberto
          onFechar={() => setDevolvendo(null)}
          envios={devolvendo}
          novoFaturamentoAbertoPorJob={novoFaturamentoAbertoPorJob}
          onDevolvidos={(codigos) => {
            setDevolvendo(null);
            // O envio deixou de existir: fecha o drawer e sinaliza o pai.
            onRejeitadoEnvio?.(codigos[0]);
            onClose();
          }}
        />
      )}
    </>
  );
}
