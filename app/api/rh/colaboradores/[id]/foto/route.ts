import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/**
 * Foto do colaborador para a página de detalhes em RH. Espelha
 * /api/perfil/foto, mas por `colaborador.id` em vez do próprio usuário
 * logado — e só para admin/rh/financeiro, que já leem os demais dados
 * pessoais do colaborador nessa tela.
 *
 * A URL carrega `?v=<nome do arquivo>` (lib/perfil/foto-de-perfil.ts).
 * Como o nome muda a cada envio, a resposta pode ficar em cache por um
 * ano: o navegador só busca de novo quando a foto muda.
 *
 * Servimos o arquivo direto do Storage — sem `transform`. Veja o
 * comentário de /api/perfil/foto para o racional completo (evita o
 * contador de Storage Image Transformations; fotos já nascem pequenas
 * tanto pelo Editar quanto pelo boas-vindas).
 */
export const dynamic = "force-dynamic";

const BUCKET = "colaboradores-documentos";

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "rh" &&
    session.activeRole !== "financeiro"
  ) {
    return new NextResponse(null, { status: 403 });
  }

  const supabase = createClient();
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("foto_path")
    .eq("id", params.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  const path = (colab as { foto_path: string | null } | null)?.foto_path;
  if (!path) return new NextResponse(null, { status: 404 });

  const arquivo = await supabase.storage.from(BUCKET).download(path);

  if (!arquivo.data) return new NextResponse(null, { status: 404 });

  return new NextResponse(arquivo.data, {
    headers: {
      "Content-Type": arquivo.data.type || "image/jpeg",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
