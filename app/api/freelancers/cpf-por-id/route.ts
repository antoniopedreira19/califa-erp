import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";

export const dynamic = "force-dynamic";

/**
 * GET /api/freelancers/cpf-por-id?id=<uuid>
 *
 * Simétrica a /api/freelancers/buscar-por-cpf. Devolve o CPF do freela
 * quando o dialog cai no modo "revisando_historico" via modal "Buscar
 * freelancer" — ali o pill passa cpf=null (view `freelancers_lookup`
 * esconde PII por LGPD), e sem essa chamada o input CPF do form ficaria
 * vazio e travado, inviabilizando o submit.
 *
 * Trava multi-tenant feita na RPC (`is_tenant_member`).
 */
export async function GET(request: Request) {
  let session;
  try {
    session = await requireSession();
  } catch {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  if (!pode(session.activeRole, "sidebar.freelancers")) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id") ?? "";

  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc("freelancer_cpf_por_id", {
    p_tenant_id: session.activeTenant.id,
    p_freelancer_id: id,
  });

  if (error) {
    console.error("[api.freelancers.cpf-por-id]", error.message);
    return NextResponse.json({ error: "Erro ao consultar" }, { status: 500 });
  }

  const cpf =
    Array.isArray(data) && data.length > 0 ? (data[0].cpf as string | null) : null;

  return NextResponse.json({ cpf });
}
