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
 * Servimos o arquivo direto do Storage — sem `transform`. Foto nova vem do
 * Editar já em 400x400 (recortada no canvas); foto nova do boas-vindas vem
 * encolhida no cliente (lib/perfil/upload-documento-cliente.ts). Fotos
 * legadas (até 8 MB) continuam grandes até o backfill rodar
 * (scripts/encolher-fotos-legadas.ts) — o cache do navegador por 1 ano
 * segura o impacto.
 */
export const dynamic = "force-dynamic";

const BUCKET = "colaboradores-documentos";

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

  const arquivo = await supabase.storage.from(BUCKET).download(path);

  if (!arquivo.data) return new NextResponse(null, { status: 404 });

  return new NextResponse(arquivo.data, {
    headers: {
      "Content-Type": arquivo.data.type || "image/jpeg",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
