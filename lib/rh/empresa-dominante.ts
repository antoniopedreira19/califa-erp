import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Carrega a empresa dominante de cada colaborador ativo do tenant.
 *
 * Diferente de `carregarRegionalDominantePorColaborador`, aqui itens com
 * `usa_rateio_empresa = true` participam: o `empresa_id` está no próprio
 * item da alocação. Dominância = somatório de `percentual_empresa` por
 * (colaborador, empresa) na alocação vigente. Empate alfabético por
 * nome (razao_social).
 */
export async function carregarEmpresaDominantePorColaborador(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Map<string, { id: string; nome: string } | null>> {
  const { data, error } = await supabase
    .from("colaboradores_alocacoes")
    .select(
      `
      colaborador_id,
      itens:colaboradores_alocacoes_itens!alocacao_id!inner (
        percentual_empresa,
        empresa_id,
        empresa:empresas!empresa_id ( razao_social, nome_fantasia )
      )
      `,
    )
    .eq("tenant_id", tenantId)
    .is("data_fim", null);

  if (error) throw error;

  type ItemRow = {
    percentual_empresa: string | number;
    empresa_id: string;
    empresa: { razao_social: string; nome_fantasia: string | null } | null;
  };
  type PacoteRow = {
    colaborador_id: string;
    itens: ItemRow[] | null;
  };

  // Soma percentual_empresa por (colaborador, empresa)
  const porColab = new Map<string, Map<string, { nome: string; peso: number }>>();
  for (const pacote of (data ?? []) as unknown as PacoteRow[]) {
    for (const item of pacote.itens ?? []) {
      let mapaEmp = porColab.get(pacote.colaborador_id);
      if (!mapaEmp) {
        mapaEmp = new Map();
        porColab.set(pacote.colaborador_id, mapaEmp);
      }
      const nome =
        item.empresa?.nome_fantasia?.trim() || item.empresa?.razao_social?.trim() || "—";
      const peso = Number(item.percentual_empresa);
      const existente = mapaEmp.get(item.empresa_id);
      if (existente) existente.peso += peso;
      else mapaEmp.set(item.empresa_id, { nome, peso });
    }
  }

  const resultado = new Map<string, { id: string; nome: string } | null>();
  for (const [colabId, mapaEmp] of porColab) {
    const ordenado = Array.from(mapaEmp.entries()).sort(([, a], [, b]) => {
      if (b.peso !== a.peso) return b.peso - a.peso;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });
    if (ordenado.length === 0) {
      resultado.set(colabId, null);
    } else {
      const [id, v] = ordenado[0];
      resultado.set(colabId, { id, nome: v.nome });
    }
  }
  return resultado;
}
