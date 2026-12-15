"use server";

/**
 * Aprovar e reverter PPs em lote (decisão 313). Cada PP passa pela mesma
 * action da tela dela (`aprovarPPComNotaFiscal`/`aprovarPPComData`,
 * `reverterAprovacao`): as travas, a auditoria e o histórico são os de
 * sempre. Uma falha não interrompe as outras.
 *
 * Nada aqui revalida: a lista manda o lote em partes e relê a página uma vez,
 * no fim (`semRevalidar`, docs/PERFORMANCE.md).
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { semRevalidar } from "@/lib/releitura";
import { motivoForaDoLote, notasParaAprovarEmLote } from "@/lib/financeiro/aprovacao-em-lote";
import { SELECT_ANEXOS_COM_NOTA, notasFiscaisDaLinhaPP, type ColunasDaNfNaPP } from "@/lib/fiscal/nf-da-pp";
import { aprovarPPComData, aprovarPPComNotaFiscal } from "./actions-titulos";
import { reverterAprovacao } from "./actions-reverter";

export interface ResultadoDoLote {
  feitas: string[];
  falhas: Array<{ pp_id: string; message: string }>;
}
type Resultado = ({ ok: true } & ResultadoDoLote) | { ok: false; message: string };

const MAXIMO = 50;

async function checarFinanceiro(acaoTentada: string) {
  const session = await requireSession();
  if (session.activeRole === "administrador" || session.activeRole === "financeiro") return session;
  await logAuditEvent({
    acao: "acao_negada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "pedido_compra",
    entidadeId: null,
    metadata: { acao_tentada: acaoTentada, motivo: "sem_permissao_financeira" },
  });
  return null;
}

const aprovarSchema = z.object({
  itens: z
    .array(
      z.object({
        pp_id: z.string().uuid(),
        data_pagamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha a data de pagamento."),
      }),
    )
    .min(1, "Nenhuma PP selecionada.")
    .max(MAXIMO, "PPs demais numa chamada só."),
});

type LinhaDoLote = ColunasDaNfNaPP & {
  codigo: string;
  valor: string | number;
  cartao_corporativo: boolean;
  pagamento_fora_do_cadastro_meio: string | null;
  estabelecimento_id: string | null;
};

export async function aprovarPPsEmLote(input: {
  itens: Array<{ pp_id: string; data_pagamento: string }>;
}): Promise<Resultado> {
  const parsed = aprovarSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  const session = await checarFinanceiro("pedido_compra.aprovada");
  if (!session) return { ok: false, message: "Apenas admin ou financeiro pode aprovar PPs." };

  const itens = [...new Map(parsed.data.itens.map((i) => [i.pp_id, i])).values()];
  const { data, error } = await createClient()
    .from("pedidos_compra")
    .select(
      `id, codigo, valor, verba_producao, nf_registrada_em, cartao_corporativo,
       pagamento_fora_do_cadastro_meio, estabelecimento_id, ${SELECT_ANEXOS_COM_NOTA}`,
    )
    .in("id", itens.map((i) => i.pp_id))
    .eq("tenant_id", session.activeTenant.id);
  if (error) {
    console.error("[pps_em_lote.aprovar]", error.message);
    return { ok: false, message: "Não foi possível ler as PPs. Tente de novo." };
  }
  const porId = new Map(((data ?? []) as unknown as LinhaDoLote[]).map((r) => [r.id, r]));

  return semRevalidar(async () => {
    const feitas: string[] = [];
    const falhas: ResultadoDoLote["falhas"] = [];
    // Uma de cada vez: duas PPs do lote podem dividir a mesma nota.
    for (const { pp_id, data_pagamento } of itens) {
      const linha = porId.get(pp_id);
      if (!linha) {
        falhas.push({ pp_id, message: "PP não encontrada." });
        continue;
      }
      const pp = {
        codigo: linha.codigo,
        valor: Number(linha.valor),
        cartao_corporativo: linha.cartao_corporativo,
        pagamento_fora_do_cadastro: linha.pagamento_fora_do_cadastro_meio ? {} : null,
        estabelecimento_id: linha.estabelecimento_id,
        notas_fiscais: notasFiscaisDaLinhaPP(linha),
      };
      const fora = motivoForaDoLote(pp);
      if (fora) {
        falhas.push({ pp_id, message: fora });
        continue;
      }
      try {
        const nf = notasParaAprovarEmLote(pp);
        const res = nf
          ? await aprovarPPComNotaFiscal({ pp_id, data_pagamento, nf })
          : await aprovarPPComData({ pp_id, data_pagamento });
        if (res.ok) feitas.push(pp_id);
        else falhas.push({ pp_id, message: res.message });
      } catch (e) {
        console.error("[pps_em_lote.aprovar]", pp_id, e);
        falhas.push({ pp_id, message: "Não foi possível confirmar. Confira na lista antes de tentar de novo." });
      }
    }
    return { ok: true as const, feitas, falhas };
  });
}

const reverterSchema = z.object({
  pp_ids: z.array(z.string().uuid()).min(1, "Nenhuma PP selecionada.").max(MAXIMO, "PPs demais numa chamada só."),
  motivo: z
    .string()
    .trim()
    .min(10, "Motivo precisa ter pelo menos 10 caracteres.")
    .max(500, "Motivo passa de 500 caracteres."),
});

/** Todas voltam para "Em avaliação"; rejeitar continua uma a uma. */
export async function reverterPPsEmLote(input: { pp_ids: string[]; motivo: string }): Promise<Resultado> {
  const parsed = reverterSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  const session = await checarFinanceiro("pedido_compra.aprovacao_revertida");
  if (!session) return { ok: false, message: "Apenas admin ou financeiro pode reverter aprovações." };

  return semRevalidar(async () => {
    const feitas: string[] = [];
    const falhas: ResultadoDoLote["falhas"] = [];
    for (const pp_id of new Set(parsed.data.pp_ids)) {
      try {
        const res = await reverterAprovacao({ origem: "pp", id: pp_id, destino: "avaliacao", motivo: parsed.data.motivo });
        if (res.ok) feitas.push(pp_id);
        else falhas.push({ pp_id, message: res.message });
      } catch (e) {
        console.error("[pps_em_lote.reverter]", pp_id, e);
        falhas.push({ pp_id, message: "Não foi possível confirmar. Confira na lista antes de tentar de novo." });
      }
    }
    return { ok: true as const, feitas, falhas };
  });
}
