/**
 * O valor a dar baixa e os impostos retidos que as actions de baixa
 * recebem (decisão 125). A regra de verdade mora no banco
 * (`_valor_da_baixa`, `_retencoes_total`): não passa do que falta, os
 * retidos ficam abaixo do valor, e cada imposto aparece uma vez. Aqui só
 * se barra a entrada malformada antes da ida ao servidor.
 */

import { z } from "zod";

export const retencaoDaBaixaSchema = z
  .object({
    // Decisão 286: NAO_DESTRINCHADO é o ajuste sem NF do lançamento avulso
    // (só o valor; a action da baixa a pagar só o aceita no avulso).
    // Decisão 361: INSS só na baixa a pagar (a action do recebimento recusa).
    imposto: z.enum(["ISS", "PIS", "COFINS", "CSLL", "IRRF", "INSS", "NAO_DESTRINCHADO"]),
    aliquota: z.number().positive().lt(100).nullable(),
    valor: z.number().positive("Informe o valor retido."),
    // Decisão 311: o porquê da retenção sem destrinchar na baixa da folha.
    motivo: z.string().trim().max(500).optional(),
  })
  .refine((r) => r.imposto !== "NAO_DESTRINCHADO" || r.aliquota === null, {
    message: "O ajuste sem NF vai só pelo valor, sem alíquota.",
  });

/** Decisão 361: o INSS retido só existe na baixa a pagar (a retenção feita
 *  ao pagar fornecedor). O recebimento usa esta conferência antes do banco. */
export const MSG_INSS_SO_NO_PAGAMENTO =
  "O INSS retido só se registra no pagamento a fornecedor, não no recebimento.";
export const temInssRetido = (retencoes: ReadonlyArray<{ imposto: string }>) =>
  retencoes.some((r) => r.imposto === "INSS");

export const valorDaBaixaSchema = {
  /** Líquido + retidos. Omitido, o banco baixa tudo o que falta. */
  valor_baixa: z.number().positive("Informe o valor a dar baixa.").optional(),
  retencoes: z
    .array(retencaoDaBaixaSchema)
    .max(7)
    .refine((lista) => new Set(lista.map((r) => r.imposto)).size === lista.length, {
      message: "Cada imposto aparece uma vez só.",
    })
    .default([]),
};
