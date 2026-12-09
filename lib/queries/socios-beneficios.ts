import { createClient } from "@/lib/supabase/server";
import type {
  SociosFamilia,
  SociosBeneficiario,
  SociosBeneficioMensal,
  SociosBeneficiarioComLancamentos,
  SociosFamiliaComBeneficiarios,
} from "@/lib/types";

/**
 * Primeiro dia da competência, no formato YYYY-MM-DD, pronto pra WHERE em date.
 */
function primeiroDiaCompetencia(ano: number, mes: number): string {
  const mm = String(mes).padStart(2, "0");
  return `${ano}-${mm}-01`;
}

/**
 * Último dia da competência (fim do mês), pra filtrar vigência de beneficiário.
 */
function ultimoDiaCompetencia(ano: number, mes: number): string {
  // Primeiro dia do próximo mês, menos 1 dia.
  const dt = new Date(Date.UTC(ano, mes, 0));
  return dt.toISOString().slice(0, 10);
}

/**
 * Idade em anos completos na data de referência (fim da competência).
 */
function calcularIdade(dataNascimentoISO: string, refISO: string): number {
  const nasc = new Date(dataNascimentoISO + "T00:00:00Z");
  const ref = new Date(refISO + "T00:00:00Z");
  let anos = ref.getUTCFullYear() - nasc.getUTCFullYear();
  const mesDiff = ref.getUTCMonth() - nasc.getUTCMonth();
  if (mesDiff < 0 || (mesDiff === 0 && ref.getUTCDate() < nasc.getUTCDate())) {
    anos -= 1;
  }
  return Math.max(0, anos);
}

/**
 * Lista todas as famílias de sócios ativas do tenant, com seus beneficiários
 * ativos na competência e os lançamentos da competência pedida.
 *
 * - Famílias ordenadas por titular_label (nome do colaborador ou nome externo).
 * - Beneficiários filtrados por `ativo=true` e vigência cobrindo a competência.
 * - Lançamentos filtrados pela `competencia = YYYY-MM-01`.
 * - `idade` e totais calculados no server.
 */
export async function listarFamiliasComBeneficiarios(args: {
  tenantId: string;
  ano: number;
  mes: number;
}): Promise<SociosFamiliaComBeneficiarios[]> {
  const supabase = createClient();
  const competenciaISO = primeiroDiaCompetencia(args.ano, args.mes);
  const fimCompetenciaISO = ultimoDiaCompetencia(args.ano, args.mes);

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
      .lte("inicio_vigencia", competenciaISO)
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

  const beneficiariosFiltrados = (benefRes.data ?? []).filter(
    (b) => b.fim_vigencia === null || b.fim_vigencia >= competenciaISO,
  );

  const beneficiarioIds = beneficiariosFiltrados.map((b) => b.id);

  const { data: lancamentos, error: errLancamentos } = beneficiarioIds.length
    ? await supabase
        .from("socios_beneficios_mensais")
        .select("*")
        .eq("tenant_id", args.tenantId)
        .in("beneficiario_id", beneficiarioIds)
        .eq("competencia", competenciaISO)
    : { data: [] as SociosBeneficioMensal[], error: null };
  if (errLancamentos) {
    throw new Error(`Erro ao listar lançamentos mensais: ${errLancamentos.message}`);
  }

  const nomesColab = new Map<string, string>(
    (colabRes.data ?? []).map((c) => [c.id, c.nome]),
  );

  const lancPorBenef = new Map<string, SociosBeneficioMensal[]>();
  for (const l of lancamentos ?? []) {
    const atual = lancPorBenef.get(l.beneficiario_id) ?? [];
    atual.push(l as SociosBeneficioMensal);
    lancPorBenef.set(l.beneficiario_id, atual);
  }

  const benefPorFamilia = new Map<string, SociosBeneficiarioComLancamentos[]>();
  for (const b of beneficiariosFiltrados) {
    const lanc = lancPorBenef.get(b.id) ?? [];
    const totalPremio = lanc.reduce((acc, x) => acc + Number(x.premio_base), 0);
    const totalCobrado = lanc.reduce((acc, x) => acc + Number(x.valor_cobrado), 0);
    const enriched: SociosBeneficiarioComLancamentos = {
      ...(b as SociosBeneficiario),
      idade: calcularIdade(b.data_nascimento, fimCompetenciaISO),
      lancamentos: lanc,
      total_premio: totalPremio,
      total_cobrado: totalCobrado,
    };
    const atual = benefPorFamilia.get(b.familia_id) ?? [];
    atual.push(enriched);
    benefPorFamilia.set(b.familia_id, atual);
  }

  const resultado: SociosFamiliaComBeneficiarios[] = familias.map((f) => {
    const benefs = benefPorFamilia.get(f.id) ?? [];
    const totalPremio = benefs.reduce((acc, b) => acc + b.total_premio, 0);
    const totalCobrado = benefs.reduce((acc, b) => acc + b.total_cobrado, 0);
    const titularEhColaborador = f.titular_colaborador_id !== null;
    const titularLabel = titularEhColaborador
      ? nomesColab.get(f.titular_colaborador_id as string) ?? "(sócio sem nome)"
      : f.titular_nome_externo ?? "(externo sem nome)";
    return {
      ...(f as SociosFamilia),
      titular_label: titularLabel,
      titular_eh_colaborador: titularEhColaborador,
      beneficiarios: benefs,
      qtde_pessoas: benefs.length,
      total_familia_premio: totalPremio,
      total_familia_cobrado: totalCobrado,
    };
  });

  resultado.sort((a, b) => a.titular_label.localeCompare(b.titular_label, "pt-BR"));
  return resultado;
}

/**
 * Soma de valor_cobrado de todos os lançamentos do tenant na competência.
 * Agregação em query separada — não embed — pra não puxar linhas à toa.
 */
export async function somaValorCobradoCompetencia(args: {
  tenantId: string;
  ano: number;
  mes: number;
}): Promise<number> {
  const supabase = createClient();
  const competenciaISO = primeiroDiaCompetencia(args.ano, args.mes);
  const { data, error } = await supabase
    .from("socios_beneficios_mensais")
    .select("valor_cobrado")
    .eq("tenant_id", args.tenantId)
    .eq("competencia", competenciaISO);
  if (error) {
    throw new Error(`Erro ao somar valor_cobrado: ${error.message}`);
  }
  return (data ?? []).reduce((acc, row) => acc + Number(row.valor_cobrado), 0);
}

/**
 * Lista os colaboradores com tipo_contratacao='socio' do tenant.
 * Usado pelo formulário de "Nova família" (Caminho A: titular é sócio cadastrado).
 */
export async function listarSociosDisponiveis(args: {
  tenantId: string;
}): Promise<{ id: string; nome: string }[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("colaboradores")
    .select("id, nome")
    .eq("tenant_id", args.tenantId)
    .eq("tipo_contratacao", "socio")
    .eq("status", "ativo")
    .order("nome", { ascending: true });
  if (error) {
    throw new Error(`Erro ao listar sócios: ${error.message}`);
  }
  return (data ?? []) as { id: string; nome: string }[];
}
