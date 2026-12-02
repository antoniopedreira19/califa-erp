"use server";

import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

type Resultado =
  | {
      ok: true;
      colaborador: {
        id: string;
        nome: string;
        tipo_contratacao: string;
        data_nascimento: string | null;
        cpf: string | null;
      };
      /** Competências (YYYY-MM) em que a folha PJ já foi enviada ou aprovada — não podem ser escolhidas como vigência. */
      competencias_bloqueadas: string[];
    }
  | { ok: false; message: string };

/**
 * Pra o modal de Adicionar Beneficiário. Retorna o que o step 2 precisa:
 * - data_nascimento e cpf (preview + validação antes de criar vínculo)
 * - competências onde a folha de salário PJ já saiu do rascunho
 *   (status = enviada ou aprovada). Essas datas ficam bloqueadas no
 *   datepicker de vigência.
 */
export async function obterDadosColaboradorParaVinculo(args: {
  colaboradorId: string;
}): Promise<Resultado> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "rh") {
    return { ok: false, message: "Sem permissão." };
  }

  const supabase = createClient();

  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id, nome, tipo_contratacao, data_nascimento, cpf")
    .eq("tenant_id", session.activeTenant.id)
    .eq("id", args.colaboradorId)
    .maybeSingle();
  if (!colab) return { ok: false, message: "Colaborador não encontrado." };

  const { data: folhas } = await supabase
    .from("folhas_pagamento")
    .select("competencia_ano, competencia_mes, status")
    .eq("tenant_id", session.activeTenant.id)
    .eq("colaborador_id", args.colaboradorId)
    .eq("origem", "california")
    .eq("tipo", "salario")
    .in("status", ["enviada", "aprovada"]);

  const competencias_bloqueadas = Array.from(
    new Set(
      (folhas ?? []).map(
        (f) =>
          `${f.competencia_ano}-${String(f.competencia_mes).padStart(2, "0")}`,
      ),
    ),
  ).sort();

  return {
    ok: true,
    colaborador: colab as {
      id: string;
      nome: string;
      tipo_contratacao: string;
      data_nascimento: string | null;
      cpf: string | null;
    },
    competencias_bloqueadas,
  };
}
