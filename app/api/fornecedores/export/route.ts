import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import type { Fornecedor } from "@/lib/types";
import {
  montarPlanilhaDeFornecedores,
  nomeDoArquivoDeFornecedores,
} from "@/lib/exportacao/planilha-de-fornecedores";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Limites para evitar abuso da busca. O cadastro de hoje tem ~3.400
 *  fornecedores; 50.000 cobre crescimento com folga. */
const LIMITE_DE_LINHAS = 50_000;
const LIMITE_DO_TERMO = 200;

/** Monta o `.or(...)` do PostgREST para a busca — mesma lógica da página. */
function filtroDeBuscaDoPostgrest(q: string): string | null {
  const limpo = q.replace(/[,()*]/g, " ").trim();
  if (!limpo) return null;
  const digitos = limpo.replace(/\D/g, "");
  const partes = [
    `nome.ilike.%${limpo}%`,
    `razao_social.ilike.%${limpo}%`,
    `email.ilike.%${limpo}%`,
  ];
  if (digitos.length >= 2) partes.push(`cpf_cnpj.ilike.%${digitos}%`);
  return partes.join(",");
}

/**
 * POST /api/fornecedores/export  { busca?: string, inativos?: boolean, filtrado?: boolean }
 *
 * O "Exportar Excel" da tela de Fornecedores (12/11/2026, revisto 30/11/2026
 * com a paginação server-side e 04/12/2026 com a abertura para GP/Produtor):
 * a rota aplica os mesmos filtros da tela (busca por nome/documento/e-mail e
 * "mostrar inativos") e devolve o .xlsx com todos os que batem — não só os da
 * página corrente. `cadastros.fornecedores.exportar` acompanha `.ver`
 * (Admin, Financeiro, GP e Produtor): quem tem `.inline` já edita conta e
 * PIX de qualquer fornecedor pelo lápis, então o export só adiciona
 * conveniência. Cada download fica auditado em `fornecedores.exportados`.
 */
export async function POST(request: Request) {
  let session;
  try {
    session = await requireSession();
  } catch {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!pode(session.activeRole, "cadastros.fornecedores.exportar")) {
    return NextResponse.json({ error: "Sem permissão para exportar os fornecedores." }, { status: 403 });
  }

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const { busca, inativos, filtrado } = (corpo ?? {}) as {
    busca?: unknown;
    inativos?: unknown;
    filtrado?: unknown;
  };
  const termo =
    typeof busca === "string" ? busca.slice(0, LIMITE_DO_TERMO).trim() : "";
  const mostrarInativos = inativos === true;
  const filtroBusca = filtroDeBuscaDoPostgrest(termo);

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const [{ data: cadastro, error }, veiculosRes] = await Promise.all([
    // O cadastro inteiro que bate com os filtros, página a página (o PostgREST
    // corta em 1.000). Sem busca e com inativos marcado, lê tudo.
    todasAsLinhas((de, ate) => {
      let q = supabase
        .from("fornecedores")
        .select("*")
        .eq("tenant_id", tenantId);
      if (!mostrarInativos) q = q.eq("status", "ativo");
      if (filtroBusca) q = q.or(filtroBusca);
      return q.order("nome", { ascending: true }).order("id").range(de, ate).returns<Fornecedor[]>();
    }),
    supabase
      .from("veiculos_midia")
      .select("fornecedor_id")
      .eq("tenant_id", tenantId)
      .returns<{ fornecedor_id: string }[]>(),
  ]);
  if (error || veiculosRes.error) {
    console.error("[fornecedores.export]", error?.message ?? veiculosRes.error?.message);
    return NextResponse.json({ error: "Não foi possível ler os fornecedores." }, { status: 500 });
  }

  const linhas = cadastro ?? [];
  if (linhas.length === 0) {
    return NextResponse.json({ error: "Nenhum fornecedor para exportar." }, { status: 400 });
  }
  if (linhas.length > LIMITE_DE_LINHAS) {
    return NextResponse.json(
      { error: "Busca com muitos resultados. Refine o filtro antes de exportar." },
      { status: 400 },
    );
  }

  const veiculoIds = new Set((veiculosRes.data ?? []).map((v) => v.fornecedor_id));
  const buffer = await montarPlanilhaDeFornecedores(linhas, veiculoIds).xlsx.writeBuffer();
  const nome = nomeDoArquivoDeFornecedores(filtrado === true);

  // A planilha leva conta e PIX: quem exportou, quantos e se estava filtrado.
  await logAuditEvent({
    acao: "fornecedores.exportados",
    tenantId,
    entidadeTipo: "fornecedor",
    metadata: {
      quantidade: linhas.length,
      ativos: linhas.filter((f) => f.status === "ativo").length,
      filtrado: filtrado === true,
      busca: termo || null,
      inativos: mostrarInativos,
    },
  });

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      // O nome tem espaço e parênteses: vai também codificado (RFC 5987).
      "Content-Disposition": `attachment; filename="fornecedores.xlsx"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "no-store",
    },
  });
}
