/**
 * Encolhe pra 400×400 todas as fotos de colaborador que estão no bucket
 * `colaboradores-documentos` e sobrescreve o arquivo original pelo encolhido.
 *
 * Contexto:
 *   Em 22/12/2026 o ERP caiu porque o contador de "Storage Image
 *   Transformations" do Supabase estourou em UMA imagem (101/100). As rotas
 *   `/api/perfil/foto` e `/api/rh/colaboradores/[id]/foto` pediam ao Storage
 *   a versão 192×192 on-the-fly; cada imagem-origem única no ciclo somava 1
 *   no contador. A correção foi parar de pedir transformação (as rotas agora
 *   servem o arquivo direto) e encolher no upload (cliente do boas-vindas
 *   gera 400×400 antes de subir). Este script resolve o passivo: as ~100
 *   fotos legadas que já estão no bucket em tamanho original (até 8 MB).
 *
 * Idempotente: só encolhe quem tem lado maior que 400 px. Quem já está
 * pequeno é pulado.
 *
 * Preserva: o path no bucket (não renomeia o arquivo), o content-type do
 * resultado (image/jpeg), e a linha em `colaboradores_documentos`
 * (tamanho_bytes e mime_type são atualizados).
 *
 * Uso:
 *   # Dry-run (padrão): mostra o que faria, sem baixar nem subir nada.
 *   npm run encolher:fotos-legadas
 *
 *   # Vale: aplica de verdade.
 *   npm run encolher:fotos-legadas -- --vale
 *
 *   # Um colaborador só (para testar).
 *   npm run encolher:fotos-legadas -- --vale --colaborador=<id>
 *
 * Env vars (via --env-file=.env.local, já no npm script):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY   — precisa pra escrever em qualquer pasta
 *                                 do bucket (RLS normalmente só deixa o
 *                                 dono escrever na própria).
 *
 * Observação: HEIC/HEIF ficam de fora. A UI já mostra iniciais pra esses
 * formatos (navegador não decodifica), então não compensa rodar o resize.
 */

import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const BUCKET = "colaboradores-documentos";
const LADO = 400;

type Argv = { vale: boolean; colaboradorId: string | null };

function parseArgs(): Argv {
  const argv = process.argv.slice(2);
  const vale = argv.includes("--vale");
  const flagColab = argv.find((a) => a.startsWith("--colaborador="));
  const colaboradorId = flagColab?.split("=")[1] ?? null;
  return { vale, colaboradorId };
}

async function main() {
  const { vale, colaboradorId } = parseArgs();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error(
      "❌ Faltam NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY em .env.local.",
    );
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false },
  });

  console.log(
    `🔎 Buscando colaboradores com foto${
      colaboradorId ? ` (filtrado: ${colaboradorId})` : ""
    }…`,
  );

  let query = supabase
    .from("colaboradores")
    .select("id, tenant_id, nome, foto_path")
    .not("foto_path", "is", null);
  if (colaboradorId) query = query.eq("id", colaboradorId);

  const { data: colabs, error: qErr } = await query;
  if (qErr) {
    console.error("❌ Falha ao ler colaboradores:", qErr.message);
    process.exit(1);
  }
  const lista = (colabs ?? []) as Array<{
    id: string;
    tenant_id: string;
    nome: string;
    foto_path: string;
  }>;

  console.log(`📋 ${lista.length} colaboradores com foto_path.`);
  if (!vale) {
    console.log(
      "ℹ️  Dry-run — rode de novo com --vale para aplicar as mudanças.",
    );
  }

  let encolhidos = 0;
  let pulados = 0;
  let heic = 0;
  let falhas = 0;

  for (const colab of lista) {
    const path = colab.foto_path;

    if (/\.(heic|heif)$/i.test(path)) {
      heic += 1;
      continue;
    }

    try {
      const { data: blob, error: dlErr } = await supabase.storage
        .from(BUCKET)
        .download(path);
      if (dlErr || !blob) {
        console.warn(
          `⚠️  ${colab.id} (${colab.nome}): download falhou — ${dlErr?.message ?? "sem corpo"}`,
        );
        falhas += 1;
        continue;
      }

      const original = Buffer.from(await blob.arrayBuffer());
      const meta = await sharp(original).metadata();
      const maior = Math.max(meta.width ?? 0, meta.height ?? 0);

      if (maior <= LADO) {
        pulados += 1;
        continue;
      }

      const encolhida = await sharp(original)
        .rotate() // respeita EXIF orientation
        .resize(LADO, LADO, { fit: "cover", position: "centre" })
        .jpeg({ quality: 88, mozjpeg: true })
        .toBuffer();

      const reducao = Math.round((1 - encolhida.length / original.length) * 100);
      console.log(
        `✂️  ${colab.id} (${colab.nome}): ${formatarKB(original.length)} → ${formatarKB(encolhida.length)} (-${reducao}%)`,
      );

      if (vale) {
        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(path, encolhida, {
            contentType: "image/jpeg",
            upsert: true,
          });
        if (upErr) {
          console.warn(
            `⚠️  ${colab.id}: upload falhou — ${upErr.message}`,
          );
          falhas += 1;
          continue;
        }

        // Atualiza a linha em colaboradores_documentos para refletir o
        // novo tamanho e MIME. O arquivo_path não muda, então a UI
        // continua funcionando sem invalidar cache.
        const { error: updDocErr } = await supabase
          .from("colaboradores_documentos")
          .update({
            arquivo_tamanho_bytes: encolhida.length,
            mime_type: "image/jpeg",
          })
          .eq("colaborador_id", colab.id)
          .eq("arquivo_path", path);
        if (updDocErr) {
          console.warn(
            `⚠️  ${colab.id}: UPDATE colaboradores_documentos falhou — ${updDocErr.message}`,
          );
        }
      }

      encolhidos += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`⚠️  ${colab.id} (${colab.nome}): exceção — ${msg}`);
      falhas += 1;
    }
  }

  console.log("");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`✅ Encolhidos:   ${encolhidos}`);
  console.log(`⏭️  Já pequenos:  ${pulados}`);
  console.log(`🚫 HEIC/HEIF:    ${heic}`);
  console.log(`❌ Falhas:       ${falhas}`);
  console.log(`📦 Total:        ${lista.length}`);
  if (!vale && encolhidos > 0) {
    console.log("");
    console.log("Dry-run terminou. Rode com --vale pra aplicar.");
  }
}

function formatarKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(0)} KB`;
}

main().catch((err) => {
  console.error("💥 Erro fatal:", err);
  process.exit(1);
});
