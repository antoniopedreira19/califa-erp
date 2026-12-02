import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/**
 * Foto de perfil da PRÓPRIA pessoa logada (cabeçalho do /perfil e avatar da
 * barra lateral). Sem parâmetro de quem: não dá para pedir a foto de outra
 * pessoa por aqui.
 *
 * A URL carrega `?v=<nome do arquivo>` (lib/perfil/foto-de-perfil.ts). Como
 * o nome muda a cada envio, a resposta pode ficar em cache por um ano: o
 * navegador só busca de novo quando a foto muda.
 *
 * As fotos antigas do cadastro de boas-vindas são o arquivo original (até
 * 8 MB). Pedimos ao Storage a versão reduzida (192 px); se a transformação
 * não estiver disponível, vai o original (uma vez, depois fica em cache).
 */
export const dynamic = "force-dynamic";

const BUCKET = "colaboradores-documentos";
const LADO = 192;

export async function GET() {
  const session = await requireSession();
  const supabase = createClient();

  const { data: colab } = await supabase
    .from("colaboradores")
    .select("foto_path")
    .eq("user_id", session.profile.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  const path = (colab as { foto_path: string | null } | null)?.foto_path;
  if (!path) return new NextResponse(null, { status: 404 });

  const reduzida = await supabase.storage.from(BUCKET).download(path, {
    transform: { width: LADO, height: LADO, resize: "cover" },
  });
  const arquivo = reduzida.data
    ? reduzida
    : await supabase.storage.from(BUCKET).download(path);

  if (!arquivo.data) return new NextResponse(null, { status: 404 });

  return new NextResponse(arquivo.data, {
    headers: {
      "Content-Type": arquivo.data.type || "image/jpeg",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
