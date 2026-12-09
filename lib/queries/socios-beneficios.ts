import { createClient } from "@/lib/supabase/server";
import type {
  SociosBeneficiario,
  SociosFamiliaComBeneficiarios,
} from "@/lib/types";

/**
 * Idade em anos completos na data de hoje.
 */
function calcularIdade(dataNascimentoISO: string): number {
  const nasc = new Date(dataNascimentoISO + "T00:00:00Z");
  const ref = new Date();
  let anos = ref.getUTCFullYear() - nasc.getUTCFullYear();
  const mesDiff = ref.getUTCMonth() - nasc.getUTCMonth();
  if (mesDiff < 0 || (mesDiff === 0 && ref.getUTCDate() < nasc.getUTCDate())) {
    anos -= 1;
  }
  return Math.max(0, anos);
}

/**
 * Snapshot das famílias de sócios. Valores vêm direto da linha do beneficiário —
 * não há dimensão temporal nem lançamento mensal nesta visão. Puramente leitura.
 */
export async function listarFamiliasComBeneficiarios(args: {
  tenantId: string;
}): Promise<SociosFamiliaComBeneficiarios[]> {
  const supabase = createClient();

  const { data: familias, error: errFamilias } = await supabase
    .from("socios_familias")
    .select("*")
    .eq("tenant_id", args.tenantId)
    .eq("ativo", true)
    .order("inicio_vigencia", { ascending: true });
  if (errFamilias) {
    throw new Error(`Erro ao listar famílias de sócios: ${errFamilias.message}`);
  }
  if (!familias || familias.length === 0) {
    return [];
  }

  const familiaIds = familias.map((f) => f.id);
  const colabIds = familias
    .map((f) => f.titular_colaborador_id)
    .filter((id): id is string => id !== null);

  const [benefRes, colabRes] = await Promise.all([
    supabase
      .from("socios_beneficiarios")
      .select("*")
      .eq("tenant_id", args.tenantId)
      .in("familia_id", familiaIds)
      .eq("ativo", true)
      .order("parentesco", { ascending: true })
      .order("data_nascimento", { ascending: true }),
    colabIds.length > 0
      ? supabase
          .from("colaboradores")
          .select("id, nome")
          .in("id", colabIds)
      : Promise.resolve({ data: [] as { id: string; nome: string }[], error: null }),
  ]);
  if (benefRes.error) {
    throw new Error(`Erro ao listar beneficiários dos sócios: ${benefRes.error.message}`);
  }
  if (colabRes.error) {
    throw new Error(`Erro ao buscar nomes de sócios: ${colabRes.error.message}`);
  }

  const nomesColab = new Map<string, string>(
    (colabRes.data ?? []).map((c) => [c.id, c.nome]),
  );

  const benefPorFamilia = new Map<string, (SociosBeneficiario & { idade: number })[]>();
  for (const b of benefRes.data ?? []) {
    const enriched = { ...(b as SociosBeneficiario), idade: calcularIdade(b.data_nascimento) };
    const atual = benefPorFamilia.get(b.familia_id) ?? [];
    atual.push(enriched);
    benefPorFamilia.set(b.familia_id, atual);
  }

  const resultado: SociosFamiliaComBeneficiarios[] = familias.map((f) => {
    const benefs = benefPorFamilia.get(f.id) ?? [];
    const totalPremio = benefs.reduce((acc, b) => acc + Number(b.premio_base ?? 0), 0);
    const totalCobrado = benefs.reduce((acc, b) => acc + Number(b.valor_cobrado ?? 0), 0);
    const titularEhColaborador = f.titular_colaborador_id !== null;
    const titularLabel = titularEhColaborador
      ? nomesColab.get(f.titular_colaborador_id as string) ?? "(sócio sem nome)"
      : f.titular_nome_externo ?? "(externo sem nome)";
    return {
      ...f,
      titular_label: titularLabel,
      titular_eh_colaborador: titularEhColaborador,
      beneficiarios: benefs.map((b) => ({
        ...b,
        lancamentos: [],
        total_premio: Number(b.premio_base ?? 0),
        total_cobrado: Number(b.valor_cobrado ?? 0),
      })),
      qtde_pessoas: benefs.length,
      total_familia_premio: totalPremio,
      total_familia_cobrado: totalCobrado,
    };
  });

  resultado.sort((a, b) => a.titular_label.localeCompare(b.titular_label, "pt-BR"));
  return resultado;
}

/**
 * Soma geral de valor_cobrado das famílias ativas do tenant.
 */
export async function somaValorCobrado(args: { tenantId: string }): Promise<number> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("socios_beneficiarios")
    .select("valor_cobrado")
    .eq("tenant_id", args.tenantId)
    .eq("ativo", true);
  if (error) {
    throw new Error(`Erro ao somar valor_cobrado: ${error.message}`);
  }
  return (data ?? []).reduce((acc, row) => acc + Number(row.valor_cobrado ?? 0), 0);
}
