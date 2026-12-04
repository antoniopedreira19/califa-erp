import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { Contratacao } from "@/lib/types";

/**
 * Gera e baixa o DOCX do contrato PJ on-the-fly. Mesmo texto do PDF, mas
 * editável — RH pode ajustar cláusulas antes de subir pra ZapSign.
 * Nada é salvo no Storage: a fonte-verdade do contrato é o PDF gerado.
 */
export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "rh") {
    return NextResponse.json({ error: "sem_permissao" }, { status: 403 });
  }

  const supabase = createClient();
  const { data: c, error } = await supabase
    .from("contratacoes")
    .select("*")
    .eq("id", params.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();
  if (error || !c) {
    return NextResponse.json({ error: "nao_encontrada" }, { status: 404 });
  }
  const contratacao = c as unknown as Contratacao;

  if (
    contratacao.tipo_contratacao !== "pj" &&
    contratacao.tipo_contratacao !== "clt_recibo"
  ) {
    return NextResponse.json({ error: "so_pj" }, { status: 400 });
  }

  let buffer: Buffer;
  try {
    const { gerarContratoPJDocx } = await import(
      "@/lib/rh/gerar-contrato-pj-docx"
    );
    buffer = await gerarContratoPJDocx(contratacao);
  } catch (e: any) {
    console.error("[rh.contratacao.docx]", e?.message);
    return NextResponse.json(
      { error: "falha_geracao", detalhe: e?.message },
      { status: 500 },
    );
  }

  const nomeSanitizado = contratacao.nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase();
  const filename = `contrato-${nomeSanitizado || params.id.slice(0, 8)}.docx`;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-cache",
    },
  });
}
