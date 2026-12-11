"use server";

import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { LinhaExportBeneficio } from "@/lib/beneficios/exportar-xlsx";
import type {
  BeneficioTipo,
  BeneficioModoCusteio,
  TipoContratacao,
} from "@/lib/types";

type ActionResult =
  | { ok: true; linhas: LinhaExportBeneficio[] }
  | { ok: false; message: string };

/**
 * Puxa o breakdown "ao vivo" da competência pra alimentar o XLSX da tab
 * Quadro. Usa `fn_beneficios_calcular_fechamento` que é a mesma preview
 * que a tela de aplicar fechamento mostra — logo, a planilha reflete
 * exatamente o que seria lançado se o fechamento fosse aplicado agora.
 *
 * Diferente da página de Fechamento (que usa o snapshot já salvo), essa
 * fonte muda conforme vínculos entram/saem.
 */
export async function obterBreakdownParaExport(
  ano: number,
  mes: number,
): Promise<ActionResult> {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "rh" &&
    session.activeRole !== "financeiro"
  ) {
    return { ok: false, message: "Sem permissão para exportar." };
  }

  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // Linhas do breakdown por vínculo na competência
  const { data: breakdown, error: errBreak } = await supabase.rpc(
    "fn_beneficios_calcular_fechamento",
    { p_tenant_id: tenantId, p_ano: ano, p_mes: mes },
  );

  if (errBreak) {
    return { ok: false, message: "Falha ao calcular breakdown: " + errBreak.message };
  }

  type BreakRow = {
    colaborador_beneficio_id: string;
    colaborador_id: string;
    beneficio_id: string;
    beneficio_nome: string;
    beneficio_operadora: string;
    beneficio_tipo: BeneficioTipo;
    modo_custeio: BeneficioModoCusteio;
    valor_titular: number | string;
    valor_dependentes_total: number | string;
    valor_integral: number | string;
    valor_empresa: number | string;
    valor_colaborador: number | string;
    qtd_dependentes_na_competencia: number;
  };

  const linhas = (breakdown ?? []) as BreakRow[];
  if (linhas.length === 0) {
    return { ok: true, linhas: [] };
  }

  // Resolver nome do colaborador em query separada (nunca embed pesado)
  const colabIds = Array.from(new Set(linhas.map((l) => l.colaborador_id)));
  const { data: colaboradores, error: errColab } = await supabase
    .from("colaboradores")
    .select("id, nome, tipo_contratacao")
    .in("id", colabIds);

  if (errColab) {
    return { ok: false, message: "Falha ao carregar nomes: " + errColab.message };
  }

  type Colab = { id: string; nome: string; tipo_contratacao: TipoContratacao };
  const nomePorId = new Map<string, string>(
    ((colaboradores ?? []) as Colab[]).map((c) => [c.id, c.nome]),
  );

  const resultado: LinhaExportBeneficio[] = linhas.map((l) => ({
    colaborador_nome: nomePorId.get(l.colaborador_id) ?? "—",
    beneficio_operadora: l.beneficio_operadora,
    beneficio_nome: l.beneficio_nome,
    modo_custeio: l.modo_custeio,
    qtd_dependentes: l.qtd_dependentes_na_competencia,
    valor_titular: Number(l.valor_titular),
    valor_dependentes_total: Number(l.valor_dependentes_total),
    valor_integral: Number(l.valor_integral),
    valor_empresa: Number(l.valor_empresa),
    valor_colaborador: Number(l.valor_colaborador),
  }));

  return { ok: true, linhas: resultado };
}
