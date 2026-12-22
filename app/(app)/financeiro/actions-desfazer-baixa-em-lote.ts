"use server";

/**
 * Desfazer a baixa em lote, em Títulos a Pagar e em Títulos a Receber
 * (decisão 348). Cada baixa passa pela mesma action do pop-up do olho
 * (`cancelarBaixa`): a permissão, as travas do banco (fechamento da
 * conciliação, fatura de cartão) e a auditoria são as de sempre. O título
 * pago em várias baixas perde todas. A falha de um título não interrompe os
 * outros.
 *
 * Nada aqui revalida: a tela manda o lote em partes e relê a página uma vez,
 * no fim (`semRevalidar`, docs/PERFORMANCE.md).
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { semRevalidar } from "@/lib/releitura";
import { cancelarBaixa, type TipoDeBaixa } from "./actions-baixa-registrada";

const SEM_PERMISSAO = "Apenas admin ou financeiro pode desfazer uma baixa.";

async function exigirFinanceiro() {
  const session = await requireSession();
  return session.activeRole === "administrador" || session.activeRole === "financeiro" ? session : null;
}

// ---------------------------------------------------------------------
// O que o pop-up lê ao abrir
// ---------------------------------------------------------------------

const UUID = z.string().uuid();

export interface BaixasParaDesfazer {
  /** As baixas ligadas a uma linha do extrato: ela volta a pendente. */
  conciliadas: string[];
  /** Até quando a conciliação de cada conta está fechada (id da conta → data). */
  fechadoAte: Record<string, string>;
}

/** Quais das baixas estão conciliadas, e os fechamentos das contas delas. */
export async function lerBaixasParaDesfazer(
  input: { lancamento_ids: string[]; conta_ids: string[] },
): Promise<({ ok: true } & BaixasParaDesfazer) | { ok: false; message: string }> {
  const falha = { ok: false as const, message: "Não foi possível conferir as baixas. Feche e tente de novo." };
  const parsed = z
    .object({ lancamento_ids: z.array(UUID).max(2000), conta_ids: z.array(UUID).max(200) })
    .safeParse(input);
  if (!parsed.success) return falha;
  const session = await exigirFinanceiro();
  if (!session) return { ok: false, message: SEM_PERMISSAO };
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // De 150 em 150: a lista vai na URL da consulta.
  const partes: string[][] = [];
  for (let i = 0; i < parsed.data.lancamento_ids.length; i += 150) partes.push(parsed.data.lancamento_ids.slice(i, i + 150));
  const [lidas, fechamentos] = await Promise.all([
    Promise.all(
      partes.map((p) =>
        supabase
          .from("lancamentos_financeiros")
          .select("id")
          .eq("tenant_id", tenantId)
          .in("id", p)
          .not("extrato_linha_id", "is", null),
      ),
    ),
    parsed.data.conta_ids.length
      ? supabase
          .from("conciliacao_fechamentos")
          .select("conta_bancaria_id, ate")
          .eq("tenant_id", tenantId)
          .eq("ativo", true)
          .in("conta_bancaria_id", parsed.data.conta_ids)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (lidas.some((l) => l.error) || fechamentos.error) {
    console.error("[desfazer_baixa_em_lote.ler]", lidas.find((l) => l.error)?.error?.message ?? fechamentos.error?.message);
    return falha;
  }
  return {
    ok: true,
    conciliadas: lidas.flatMap((l) => ((l.data ?? []) as Array<{ id: string }>).map((x) => x.id)),
    fechadoAte: Object.fromEntries(
      ((fechamentos.data ?? []) as Array<{ conta_bancaria_id: string; ate: string }>).map((f) => [f.conta_bancaria_id, f.ate.slice(0, 10)]),
    ),
  };
}

// ---------------------------------------------------------------------
// Desfazer
// ---------------------------------------------------------------------

/** Os tipos que o lote cancela: a baixa pelo lançamento (PP, avulso,
 *  recorrência, folha, nota e recebimento avulso) e o desembolso e a
 *  devolução de verba pelo documento, como o pop-up do olho. */
const TIPOS_DO_LOTE = ["baixa", "desembolso", "pp_devolucao_verba"] as const satisfies readonly TipoDeBaixa[];

export type CancelamentoDoLote = { tipo: (typeof TIPOS_DO_LOTE)[number]; id: string };

const loteSchema = z.object({
  motivo: z.string().trim().min(10, "Escreva o motivo (mínimo 10 caracteres).").max(500, "O motivo passa de 500 caracteres."),
  titulos: z
    .array(
      z.object({
        chave: z.string().min(1).max(120),
        cancelamentos: z
          .array(z.object({ tipo: z.enum(TIPOS_DO_LOTE), id: UUID }))
          .min(1, "Há um título sem baixa para desfazer. Recarregue a página.")
          .max(20),
      }),
    )
    .min(1, "Nenhum título selecionado.")
    .max(20, "Títulos demais numa chamada só."),
});

type Resultado =
  | { ok: true; feitas: string[]; falhas: Array<{ chave: string; message: string }> }
  | { ok: false; message: string };

export async function cancelarBaixasEmLote(input: {
  motivo: string;
  titulos: Array<{ chave: string; cancelamentos: CancelamentoDoLote[] }>;
}): Promise<Resultado> {
  const parsed = loteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  if (!(await exigirFinanceiro())) return { ok: false, message: SEM_PERMISSAO };
  const { motivo, titulos } = parsed.data;

  return semRevalidar(async () => {
    const feitas: string[] = [];
    const falhas: Array<{ chave: string; message: string }> = [];
    // Um título de cada vez, e as baixas dele em ordem: duas baixas do mesmo
    // título travam o mesmo documento no banco.
    for (const t of titulos) {
      let desfeitas = 0;
      let erro: string | null = null;
      for (const c of t.cancelamentos) {
        try {
          const res = await cancelarBaixa({ tipo: c.tipo, id: c.id, motivo });
          if (!res.ok) {
            erro = res.message;
            break;
          }
          desfeitas++;
        } catch (e) {
          console.error("[desfazer_baixa_em_lote]", t.chave, e);
          erro = "Não foi possível confirmar. Confira na lista antes de tentar de novo.";
          break;
        }
      }
      if (!erro) feitas.push(t.chave);
      else
        falhas.push({
          chave: t.chave,
          message: desfeitas > 0 ? `${desfeitas} de ${t.cancelamentos.length} baixas desfeitas; a seguinte não: ${erro}` : erro,
        });
    }
    return { ok: true as const, feitas, falhas };
  });
}
