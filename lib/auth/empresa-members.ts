import type { SupabaseClient } from "@supabase/supabase-js";

export type EntradaEscopo = {
  empresa_id: string;
  regionais: "all" | string[];
};

export type EmpresaMemberRow = {
  tenant_id: string;
  user_id: string;
  empresa_id: string;
  regional_id: string | null;
  status: "ativo";
  created_by: string;
};

/**
 * Função pura que converte a lista de entradas vinda do editor em linhas
 * prontas pra INSERT em empresa_members. Uma linha por empresa quando
 * regionais='all' (regional_id=null = acesso amplo); uma linha por regional
 * quando regionais=string[].
 */
export function expandirEntradasParaInsert(opts: {
  tenantId: string;
  userId: string;
  actorId: string;
  entradas: EntradaEscopo[];
}): EmpresaMemberRow[] {
  const rows: EmpresaMemberRow[] = [];
  for (const e of opts.entradas) {
    if (e.regionais === "all") {
      rows.push({
        tenant_id: opts.tenantId,
        user_id: opts.userId,
        empresa_id: e.empresa_id,
        regional_id: null,
        status: "ativo",
        created_by: opts.actorId,
      });
    } else {
      for (const r of e.regionais) {
        rows.push({
          tenant_id: opts.tenantId,
          user_id: opts.userId,
          empresa_id: e.empresa_id,
          regional_id: r,
          status: "ativo",
          created_by: opts.actorId,
        });
      }
    }
  }
  return rows;
}

/**
 * Substitui o escopo de empresas/regionais de um usuário no tenant. Faz
 * delete + insert em série (Supabase não expõe transação a partir do
 * cliente). Se o insert falhar depois do delete, o caller precisa alertar.
 *
 * Guard-rail: escopo='personalizado' com lista vazia retorna erro sem
 * tocar no banco — colaborador sem empresa visível é estado inviável.
 *
 * Audit/revalidate ficam a cargo do caller (admin ou RH).
 */
export async function substituirEscopoEmpresaDoUsuario(opts: {
  service: SupabaseClient;
  tenantId: string;
  userId: string;
  actorId: string;
  escopo: "todas" | "personalizado";
  entradas: EntradaEscopo[];
}): Promise<{ ok: true } | { ok: false; message: string }> {
  if (opts.escopo === "personalizado" && opts.entradas.length === 0) {
    return {
      ok: false,
      message: "Escolha pelo menos uma empresa ou mude para 'todas'.",
    };
  }

  let entradas = opts.entradas;

  if (opts.escopo === "todas") {
    const { data: empresasTenant, error: empErr } = await opts.service
      .from("empresas")
      .select("id")
      .eq("tenant_id", opts.tenantId)
      .eq("ativo", true);
    if (empErr) {
      console.error(
        "[substituirEscopoEmpresaDoUsuario.list-empresas]",
        empErr.message,
      );
      return { ok: false, message: "Não foi possível carregar empresas." };
    }
    entradas = (empresasTenant ?? []).map((e) => ({
      empresa_id: e.id as string,
      regionais: "all" as const,
    }));
  }

  const { error: delErr } = await opts.service
    .from("empresa_members")
    .delete()
    .eq("user_id", opts.userId)
    .eq("tenant_id", opts.tenantId);
  if (delErr) {
    console.error(
      "[substituirEscopoEmpresaDoUsuario.delete]",
      delErr.message,
    );
    return { ok: false, message: "Falha ao limpar permissões anteriores." };
  }

  const toInsert = expandirEntradasParaInsert({
    tenantId: opts.tenantId,
    userId: opts.userId,
    actorId: opts.actorId,
    entradas,
  });

  if (toInsert.length > 0) {
    const { error: insErr } = await opts.service
      .from("empresa_members")
      .insert(toInsert);
    if (insErr) {
      console.error(
        "[substituirEscopoEmpresaDoUsuario.insert]",
        insErr.message,
      );
      return { ok: false, message: "Falha ao salvar permissões." };
    }
  }

  return { ok: true };
}
