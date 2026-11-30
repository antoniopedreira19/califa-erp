"use client";

/**
 * O pop-up com a Planilha Interna de um job, em leitura (revisão da decisão
 * 155, 19/10/2026). Serve aos três atalhos da abertura: a planilha do
 * próprio job, a do job de origem de um consumo e a de cada job que consome
 * o crédito deste. A planilha só é lida quando o pop-up abre
 * (`lerPlanilhaEmLeitura`), e abre com o Resultado dos Totais em
 * "Planejada" (Tiago, 08/10/2026).
 *
 * Decisão 288 (30/11/2026): aberta pelo Faturamento do Contas a Receber
 * (`paraFaturar`), a planilha vem com o "Editar planilha" do financeiro e,
 * no topo, a faixa "Ajustar ao valor a faturar": o financeiro digita o
 * valor certo da nota e o botão põe a diferença, no rascunho, na linha de
 * maior rentabilidade. Quem grava é a confirmação de sempre.
 */

import * as React from "react";
import { Loader2, Scale, Table2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MoneyInput } from "@/components/ui/money-input";
import { formatCurrency } from "@/lib/utils";
import { JobRealizadoSection } from "@/app/(app)/jobs/[jobId]/realizado/job-realizado-section";
import {
  lerPlanilhaEmLeitura,
  lerPlanilhaParaFaturar,
  sugerirAjusteAoValor,
  type PlanilhaEmLeitura as PropsDaPlanilha,
} from "../planilha-em-leitura-actions";

type AjusteNoRascunho = { linhaId: string; unitario: number; pedido: number };

/**
 * Decisão 288: a faixa "Ajustar ao valor a faturar", no topo da planilha
 * aberta pelo Faturamento. Chega com o valor que o pop-up "Ajustar valor"
 * do Faturar recebeu (ou com o de hoje); o botão acha a linha e o R$
 * unitário no servidor e os põe no rascunho do "Editar planilha".
 */
function FaixaDoAjuste({
  jobId,
  valorAtual,
  valorInicial,
  mes,
  onAjustar,
}: {
  jobId: string;
  /** O que a nota fatura deste job hoje (ou do mês, no mensal). */
  valorAtual: number;
  valorInicial: number | null;
  mes: string | null;
  onAjustar: (linhaId: string, unitario: number) => void;
}) {
  const [valor, setValor] = React.useState(valorInicial ?? valorAtual);
  const [ocupado, setOcupado] = React.useState(false);
  const [aviso, setAviso] = React.useState<{ ok: boolean; texto: string } | null>(null);
  // O valor que já está no rascunho: o botão só liga de novo quando muda.
  const [ajustado, setAjustado] = React.useState<number | null>(null);
  const brl = (n: number) => formatCurrency(n, "BRL");
  const diferenca = Math.round((valor - valorAtual) * 100) / 100;

  async function ajustar() {
    setOcupado(true);
    setAviso(null);
    const r = await sugerirAjusteAoValor(jobId, diferenca, mes);
    setOcupado(false);
    if (!r.ok) {
      setAviso({ ok: false, texto: r.message });
      return;
    }
    const a = r.ajuste;
    onAjustar(a.linha.id, a.unitarioPara);
    setAjustado(valor);
    setAviso({
      ok: true,
      texto: `${a.linha.item} (${a.linha.grupo}, a de maior rentabilidade): ${brl(a.linha.total)} → ${brl(a.totalPara)}. Rentabilidade da linha ${brl(a.linha.rentabilidade)} → ${brl(a.rentabilidadePara)}.${
        Math.abs(a.sobra) >= 0.01 ? ` Fica ${brl(Math.abs(a.sobra))} de diferença pelo arredondamento do R$ unitário.` : ""
      } Para usar outra linha, desfaça e edite à mão.`,
    });
  }

  return (
    <div className="mb-3 rounded-xl border border-california-red/25 bg-california-red/[0.03] px-4 py-3">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex items-center gap-2 self-center text-[13px] font-semibold text-foreground">
          <Scale className="h-4 w-4 text-california-red" /> Ajustar ao valor a faturar
        </div>
        <div className="w-[180px]">
          <MoneyInput
            id="faixa-ajuste-valor"
            aria-label="Valor certo a faturar"
            value={valor}
            onValueChange={(v) => setValor(v)}
          />
        </div>
        <div className="self-center text-[12px] text-muted-foreground">
          na planilha hoje <span className="font-mono font-semibold text-foreground">{brl(valorAtual)}</span> · diferença{" "}
          <span className="font-mono font-bold text-foreground">
            {diferenca > 0 ? "+" : diferenca < 0 ? "−" : ""}
            {brl(Math.abs(diferenca))}
          </span>
        </div>
        <button
          type="button"
          disabled={ocupado || Math.abs(diferenca) < 0.005 || ajustado === valor}
          onClick={() => void ajustar()}
          className="ml-auto inline-flex items-center gap-2 rounded-lg bg-california-red px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-45"
        >
          {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scale className="h-3.5 w-3.5" />}
          {ajustado === valor ? "Ajustado na linha mais rentável" : "Ajustar na linha mais rentável"}
        </button>
      </div>
      {aviso && (
        <p className={"mt-2 text-[12px] " + (aviso.ok ? "text-foreground" : "text-california-red")}>{aviso.texto}</p>
      )}
    </div>
  );
}

type Estado =
  | { tipo: "carregando" }
  | { tipo: "pronta"; props: PropsDaPlanilha }
  | { tipo: "erro"; message: string };

/** A planilha, lida ao montar — o `DialogContent` só monta aberto. */
function PlanilhaCarregada({
  jobId,
  codigo,
  destacarItens,
  linhasDaRevisao,
  rolarAte,
  paraFaturar,
  doFormulario,
  onAlterou,
  valorAtual,
  valorDoAjuste,
  mes,
}: {
  jobId: string;
  codigo: string;
  destacarItens: string[];
  linhasDaRevisao: string[];
  rolarAte: string | null;
  paraFaturar: boolean;
  doFormulario: boolean;
  onAlterou?: (seguir: boolean) => void;
  valorAtual: number | null;
  valorDoAjuste: number | null;
  mes: string | null;
}) {
  const [estado, setEstado] = React.useState<Estado>({ tipo: "carregando" });
  // Decisão 288: a alteração gravada relê a planilha aqui (quando a pessoa
  // fica nela) e o ajuste da faixa entra no rascunho, com a borda vermelha.
  const [leitura, setLeitura] = React.useState(0);
  const [ajuste, setAjuste] = React.useState<AjusteNoRascunho | null>(null);
  const caixa = React.useRef<HTMLDivElement>(null);

  // Decisão 257: a linha pedida fica à vista quando a planilha abre — como a
  // da PP em decisão no Comitê (decisão 223), pelo `data-calha` da linha.
  React.useEffect(() => {
    if (estado.tipo !== "pronta" || !rolarAte) return;
    const t = setTimeout(() => {
      caixa.current?.querySelector(`tr[data-calha="i:${rolarAte}"]`)?.scrollIntoView({ block: "center" });
    }, 300);
    return () => clearTimeout(t);
  }, [estado.tipo, rolarAte]);

  React.useEffect(() => {
    let vivo = true;
    (paraFaturar ? lerPlanilhaParaFaturar : lerPlanilhaEmLeitura)(jobId)
      .then((r) => {
        if (!vivo) return;
        setEstado(r.ok ? { tipo: "pronta", props: r.props } : { tipo: "erro", message: r.message });
      })
      .catch(() => {
        if (vivo) setEstado({ tipo: "erro", message: "Não foi possível carregar a planilha. Tente de novo." });
      });
    return () => {
      vivo = false;
    };
  }, [jobId, paraFaturar, leitura]);

  if (estado.tipo === "carregando") {
    return (
      <div className="flex items-center gap-2 px-1 py-10 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Carregando a planilha do {codigo}…
      </div>
    );
  }
  if (estado.tipo === "erro") {
    return <p className="px-1 py-10 text-sm text-muted-foreground">{estado.message}</p>;
  }
  const { edicaoDoFinanceiro } = estado.props;
  const editavel = edicaoDoFinanceiro !== null && edicaoDoFinanceiro.travadoPor === null;
  return (
    <div ref={caixa}>
      {paraFaturar && editavel && valorAtual !== null && (
        <FaixaDoAjuste
          jobId={jobId}
          valorAtual={valorAtual}
          valorInicial={valorDoAjuste}
          mes={mes}
          onAjustar={(linhaId, unitario) => setAjuste((a) => ({ linhaId, unitario, pedido: (a?.pedido ?? 0) + 1 }))}
        />
      )}
      <JobRealizadoSection
        {...estado.props}
        destacarItens={destacarItens}
        linhasDaRevisao={ajuste ? [...linhasDaRevisao, ajuste.linhaId] : linhasDaRevisao}
        resultadoInicial="planejada"
        ajusteNoRascunho={ajuste}
        onAlteracaoGravada={
          paraFaturar
            ? (seguir) => {
                setAjuste(null);
                if (!seguir) setLeitura((n) => n + 1);
                onAlterou?.(seguir);
              }
            : undefined
        }
        seguirParaFaturamento={paraFaturar ? { so: doFormulario } : undefined}
      />
    </div>
  );
}

/** O pop-up: título "Planilha interna do {código}", uma linha de apoio e a
 *  planilha. Controlado por quem abre (atalho ou botão de ícone). */
export function PopUpDaPlanilha({
  aberto,
  onOpenChange,
  jobId,
  codigo,
  descricao,
  destacarItens = SEM_DESTAQUE,
  linhasDaRevisao = SEM_DESTAQUE,
  rolarAte = null,
  paraFaturar = false,
  doFormulario = false,
  onAlterou,
  valorAtual = null,
  valorDoAjuste = null,
  mes = null,
}: {
  aberto: boolean;
  onOpenChange: (aberto: boolean) => void;
  jobId: string;
  codigo: string;
  /** A linha de apoio, abaixo do título. */
  descricao: string;
  /** Linhas em destaque (`jobs_itens_orcado.id`) — a do pedido de save em
   *  aprovação, na planilha do próprio job. */
  destacarItens?: string[];
  /** As linhas que uma errata ainda não revisada mudou, com a borda
   *  vermelha (revisão da decisão 185, 19/10/2026) — na planilha do
   *  próprio job, quando a abertura está em revisão. Decisão 257: também a
   *  linha de onde veio a PP, aberta pela lista de PPs do Contas a Pagar. */
  linhasDaRevisao?: string[];
  /** Decisão 257: a linha (`jobs_itens_orcado.id`) que fica à vista quando
   *  a planilha abre. Sem ela, a planilha abre no topo, como sempre. */
  rolarAte?: string | null;
  /** Decisão 288: aberta pelo Faturamento do Contas a Receber — com o
   *  "Editar planilha" do financeiro e a faixa do ajuste ao valor. */
  paraFaturar?: boolean;
  /** Aberta de dentro do Faturar: ao gravar, só "Confirmar e faturar", que
   *  volta ao formulário. */
  doFormulario?: boolean;
  /** A alteração foi gravada; `seguir`: a pessoa escolheu "Confirmar e
   *  faturar". */
  onAlterou?: (seguir: boolean) => void;
  /** O que a nota fatura deste job hoje (ou do mês): a base da faixa. */
  valorAtual?: number | null;
  /** O valor digitado no pop-up "Ajustar valor" do Faturar, que a faixa
   *  traz preenchido. */
  valorDoAjuste?: number | null;
  /** Mensal: o mês da nota (o ajuste fica nas linhas dele). */
  mes?: string | null;
}) {
  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] w-[calc(100%-48px)] max-w-[1660px] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[19px]">Planilha interna do {codigo}</DialogTitle>
          <DialogDescription className="text-[13px]">{descricao}</DialogDescription>
        </DialogHeader>
        {aberto && (
          <PlanilhaCarregada
            jobId={jobId}
            codigo={codigo}
            destacarItens={destacarItens}
            linhasDaRevisao={linhasDaRevisao}
            rolarAte={rolarAte}
            paraFaturar={paraFaturar}
            doFormulario={doFormulario}
            onAlterou={onAlterou}
            valorAtual={valorAtual}
            valorDoAjuste={valorDoAjuste}
            mes={mes}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const SEM_DESTAQUE: string[] = [];

/** O botão de ícone, com dica, que abre a planilha de OUTRO job — a ponta
 *  das linhas do bloco "Saves deste job". */
export function BotaoDaPlanilha({
  jobId,
  codigo,
  descricao,
}: {
  jobId: string;
  codigo: string;
  descricao: string;
}) {
  const [aberto, setAberto] = React.useState(false);
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => setAberto(true)}
            aria-label={`Visualizar planilha do ${codigo}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-white text-california-red transition-colors hover:border-california-red/50 hover:bg-california-red/5"
          >
            <Table2 className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent>Visualizar planilha do {codigo}</TooltipContent>
      </Tooltip>
      <PopUpDaPlanilha
        aberto={aberto}
        onOpenChange={setAberto}
        jobId={jobId}
        codigo={codigo}
        descricao={descricao}
      />
    </>
  );
}
