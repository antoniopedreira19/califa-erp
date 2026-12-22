"use client";

/**
 * Helper client-side pra enviar um documento do perfil pro bucket
 * `colaboradores-documentos` e registrar o metadado via server action.
 *
 * O upload acontece direto no browser (RLS do bucket garante que a
 * pessoa só escreve na própria pasta). Depois chamamos a server action
 * `registrarDocumentoDoMeuPerfil` pra inserir a linha + audit.
 *
 * Path do arquivo: {tenant_id}/{colaborador_id}/{tipo}/{uuid}-{nome}
 *   O prefixo tenant/colaborador é o que a RLS do bucket espera. O
 *   UUID evita colisão quando a pessoa sobe dois com o mesmo nome.
 */

import { createClient } from "@/lib/supabase/client";
import { registrarDocumentoDoMeuPerfil } from "@/app/(app)/_boas-vindas/actions";
import type { ColaboradorDocumentoTipo } from "@/lib/types";
import {
  MIME_TYPES_ACEITOS,
  TAMANHO_MAX_BYTES,
} from "./documentos-obrigatorios";
import { FOTO_LADO_SAIDA } from "./foto-de-perfil";

const BUCKET = "colaboradores-documentos";

/** MIMEs que o browser consegue decodificar e redimensionar no canvas.
 *  HEIC/HEIF ficam de fora: nem canvas abre, e a UI já mostra iniciais. */
const MIMES_REDIMENSIONAVEIS = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export interface UploadResult {
  ok: boolean;
  id?: string;
  path?: string;
  message?: string;
}

export async function uploadDocumentoDoMeuPerfil(params: {
  tenant_id: string;
  colaborador_id: string;
  tipo: ColaboradorDocumentoTipo;
  arquivo: File;
}): Promise<UploadResult> {
  const { tenant_id, colaborador_id, tipo } = params;
  let arquivo = params.arquivo;

  // Validações locais antes de gastar upload.
  if (arquivo.size > TAMANHO_MAX_BYTES) {
    return {
      ok: false,
      message: `Arquivo muito grande (máx ${Math.round(TAMANHO_MAX_BYTES / 1024 / 1024)} MB).`,
    };
  }
  let mime = arquivo.type || inferirMime(arquivo.name);
  if (!MIME_TYPES_ACEITOS.includes(mime)) {
    return {
      ok: false,
      message: "Formato não aceito. Use PDF, JPG, PNG ou HEIC.",
    };
  }

  // Foto do perfil: encolhe no navegador antes de subir. O servidor
  // devolve essa mesma imagem pro avatar sem pedir transformação ao
  // Storage — evita entrar no contador de Storage Image Transformations
  // (que já derrubou o sistema inteiro em 22/12/2026). HEIC não passa
  // pelo canvas: sobe como está e a UI mostra iniciais.
  if (tipo === "foto" && MIMES_REDIMENSIONAVEIS.has(mime)) {
    const encolhida = await encolherFotoParaAvatar(arquivo);
    if (encolhida) {
      arquivo = encolhida;
      mime = encolhida.type;
    }
  }

  const supabase = createClient();
  const nomeSeguro = sanitizarNomeArquivo(arquivo.name);
  const path = `${tenant_id}/${colaborador_id}/${tipo}/${crypto.randomUUID()}-${nomeSeguro}`;

  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, arquivo, {
      contentType: mime,
      upsert: false,
    });

  if (upErr) {
    return {
      ok: false,
      message: "Falha no upload: " + upErr.message,
    };
  }

  const result = await registrarDocumentoDoMeuPerfil({
    tipo,
    arquivo_path: path,
    arquivo_nome: arquivo.name,
    arquivo_tamanho_bytes: arquivo.size,
    mime_type: mime,
  });

  if (!result.ok) {
    // Server action falhou — ela já tenta remover o arquivo, mas
    // garantimos aqui também.
    await supabase.storage.from(BUCKET).remove([path]);
    return { ok: false, message: result.message };
  }

  return { ok: true, id: result.id, path };
}

/**
 * Carrega a foto num canvas, redimensiona pra FOTO_LADO_SAIDA (400 px) no
 * modo "cover" (centraliza e preenche o quadrado), e devolve um JPEG. Volta
 * `null` se não conseguir decodificar — aí o chamador segue com o original.
 */
async function encolherFotoParaAvatar(arquivo: File): Promise<File | null> {
  try {
    const bitmap = await criarBitmap(arquivo);
    const lado = FOTO_LADO_SAIDA;
    // Se a foto já é menor em ambos os lados, não ganha nada encolhendo.
    if (bitmap.width <= lado && bitmap.height <= lado) {
      bitmap.close?.();
      return null;
    }
    const canvas = document.createElement("canvas");
    canvas.width = lado;
    canvas.height = lado;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close?.();
      return null;
    }
    // Cover: a menor dimensão da origem vira `lado`, o excedente é cortado.
    const esc = lado / Math.min(bitmap.width, bitmap.height);
    const w = bitmap.width * esc;
    const h = bitmap.height * esc;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, lado, lado);
    ctx.drawImage(bitmap, (lado - w) / 2, (lado - h) / 2, w, h);
    bitmap.close?.();
    const blob: Blob | null = await new Promise((r) =>
      canvas.toBlob(r, "image/jpeg", 0.88),
    );
    if (!blob) return null;
    const nomeBase = arquivo.name.replace(/\.(jpe?g|png|webp)$/i, "");
    return new File([blob], `${nomeBase}.jpg`, { type: "image/jpeg" });
  } catch {
    return null;
  }
}

async function criarBitmap(arquivo: File): Promise<ImageBitmap> {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(arquivo);
  }
  // Fallback: carrega via <img>. Alguns browsers antigos não têm
  // createImageBitmap para alguns formatos.
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("decode"));
      i.src = url;
    });
    return (await createImageBitmap(img)) as ImageBitmap;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** URL assinada temporária pro cliente visualizar/baixar o próprio
 *  documento. Vale por 1 minuto. */
export async function urlAssinadaDoDocumento(
  path: string,
): Promise<string | null> {
  const supabase = createClient();
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 60);
  if (error) return null;
  return data.signedUrl;
}

// ---------- helpers ----------------------------------------------------

function sanitizarNomeArquivo(nome: string): string {
  // Tira acentos, troca espaço/caractere especial por _ e corta em 80.
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9.\-_]+/g, "_")
    .slice(0, 80);
}

function inferirMime(nome: string): string {
  const ext = nome.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") return "application/pdf";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "heic") return "image/heic";
  if (ext === "heif") return "image/heif";
  return "application/octet-stream";
}
