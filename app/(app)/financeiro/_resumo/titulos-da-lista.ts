import type { TituloRow as TituloAPagar } from "../contas-a-pagar/titulos-pagar-list";
import type { TituloRow as TituloAReceber } from "../contas-a-receber/titulos-list";
import type { TituloDoResumo } from "@/lib/financeiro/resumo";

/** A fatura de cartão tem vários centros de custo: vira um grupo só. */
export const GRUPO_DA_FATURA = "fatura";
export const SEM_GRUPO = "sem";

type ParaORecorte = Pick<TituloDoResumo, "id" | "grupoId" | "vencimento" | "previsao">;

/** A linha de Títulos a Pagar como o recorte do Resumo a lê. `null` fica
 *  fora: pago ou sem data. */
export function tituloAPagarNoResumo(t: TituloAPagar): ParaORecorte | null {
  if (t.status !== "a_pagar" || !t.data_pagamento) return null;
  return {
    id: t.id,
    grupoId: t.origem === "fatura_cartao" ? GRUPO_DA_FATURA : (t.plano_conta_tipo_id ?? SEM_GRUPO),
    vencimento: t.data_pagamento,
    previsao: t.data_pagamento,
  };
}

/** A de Títulos a Receber. Fora: recebido, sem data e a transferência entre
 *  contas, que não é dinheiro entrando. */
export function tituloAReceberNoResumo(t: TituloAReceber): ParaORecorte | null {
  if (t.status !== "em_aberto" || t.origem === "transferencia" || t.sem_previsao) return null;
  return {
    id: t.id,
    grupoId: t.parte_id ?? SEM_GRUPO,
    vencimento: t.data_vencimento,
    previsao: t.data_previsao_recebimento,
  };
}
