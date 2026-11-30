/**
 * O "Editar planilha" do financeiro (decisão 115 e revisões): quando abre,
 * o que trava e o que acompanha. Uma conta só para os dois lugares que
 * abrem a planilha editável no financeiro — a aba Planilha Interna da
 * página do job e o pop-up da planilha no Faturamento do Contas a Receber
 * (decisão 288). Até 30/11/2026 a conta morava só na página.
 */

import type { DetalheDoJob } from "@/app/(app)/jobs/[jobId]/carregar-detalhe";
import type { EdicaoDoFinanceiro } from "@/app/(app)/jobs/[jobId]/realizado/job-realizado-section";
import type { SituacaoFaturamento } from "@/lib/calculos/esteira-faturamento";
import type { JobStatus } from "@/lib/types";

type Detalhe = Pick<DetalheDoJob, "faturamentoEnvioUnico" | "faturamentoMensal" | "modeloPlanilha">;

/** O job já tem nota emitida — mesmo parcial. É a trava dos PARÂMETROS
 *  (honorários, impostos e taxas), que mexem em todas as linhas. */
export function jobTemNotaEmitida(situacao: SituacaoFaturamento, detalhe: Detalhe): boolean {
  return (
    situacao === "faturado" ||
    situacao === "parcial" ||
    situacao === "inadimplente" ||
    situacao === "recebido" ||
    (detalhe.faturamentoEnvioUnico?.faturado ?? 0) > 0.004 ||
    detalhe.faturamentoMensal.some((m) => m.faturado > 0.004)
  );
}

/**
 * Administrador e financeiro, do job aberto até a primeira nota — mesmo
 * parcial — ou o encerramento, o que vier antes (Tiago, 28/09/2026). O
 * encerrado e o finalizado mostram o botão travado, com o motivo. No
 * mensal a trava da nota é por mês: só o mês com nota fica de fora, e o
 * botão só trava quando todos os meses têm nota (a seção decide).
 *
 * Decisão 279: a trava DURA do orçado é só a do envio da produção que
 * virou NF. A nota do Novo faturamento (`peloFinanceiro !== null`) vira
 * trava POR VALOR no servidor (`actions-alteracao-financeiro.ts`): a edição
 * grava desde que o valor do job não caia abaixo do já emitido em NF.
 */
export function edicaoDoFinanceiroDoJob(args: {
  podeEditar: boolean;
  status: JobStatus;
  detalhe: Detalhe;
  /** A previsão de recebimento gravada (`previsoesGravadas`). */
  recebimento: Array<{ data: string; valor: number; mes: string | null }>;
}): EdicaoDoFinanceiro | null {
  const { podeEditar, status, detalhe, recebimento } = args;
  if (!podeEditar || !["aberto", "em_producao", "encerrado", "finalizado"].includes(status)) return null;
  const jobEncerrado = status === "encerrado" || status === "finalizado";
  const envioUnico = detalhe.faturamentoEnvioUnico;
  const envioComNf =
    envioUnico?.envio !== undefined &&
    envioUnico.envio !== null &&
    envioUnico.peloFinanceiro === null &&
    (envioUnico?.faturado ?? 0) > 0.004;
  return {
    travadoPor: jobEncerrado
      ? "O job já foi encerrado: o orçado não muda mais pelo financeiro."
      : detalhe.modeloPlanilha !== "mensal" && envioComNf
        ? "O job já foi enviado para faturamento e virou nota emitida: o valor da nota está congelado e o orçado não muda mais pelo financeiro."
        : null,
    mesesComNota: detalhe.faturamentoMensal.filter((m) => m.faturado > 0.004).map((m) => m.mesId),
    recebimento: recebimento.map((r) => ({ data: r.data, valor: r.valor, mes: r.mes })),
    // Os envios ainda sem nota: as parcelas deles acompanham.
    envios: [
      ...(envioUnico?.envio && envioUnico.faturado <= 0.004 ? [envioUnico.envio] : []),
      ...detalhe.faturamentoMensal.flatMap((m) => (m.envio && m.faturado <= 0.004 ? [m.envio] : [])),
    ].map((e) => ({
      id: e.id,
      mes: e.mes,
      parcelas: e.parcelas.map((p) => ({
        id: p.id,
        data_vencimento: p.data_vencimento,
        valor: p.valor,
      })),
    })),
  };
}

/**
 * Os parâmetros do job (decisão 224): com o job aberto, como o "Editar
 * orçado" — até a primeira nota (em qualquer mês, no mensal) ou o
 * encerramento. O câmbio segue até o encerramento.
 */
export function edicaoDosParametrosDoJob(args: {
  podeEditar: boolean;
  status: JobStatus;
  temNotaEmitida: boolean;
}): { naFila: false; travaDosParametros: string | null; cambioDepoisDaTrava: true } | null {
  const { podeEditar, status, temNotaEmitida } = args;
  if (!podeEditar || (status !== "aberto" && status !== "em_producao")) return null;
  return {
    naFila: false,
    travaDosParametros: temNotaEmitida
      ? "O job já tem nota emitida: honorários, impostos e taxas não mudam mais pelo financeiro."
      : null,
    cambioDepoisDaTrava: true,
  };
}
