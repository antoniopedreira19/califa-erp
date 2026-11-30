"use client";

/**
 * Helper client-side pro RH subir um documento DO colaborador (hoje o
 * contrato assinado) direto pro bucket `colaboradores-documentos`, e em
 * seguida registrar o metadado chamando `registrarDocumentoDoColaboradorRh`.
 *
 * Mesmo padrão do upload do próprio colaborador (`uploadDocumentoDoMeuPerfil`
 * em `lib/perfil/upload-documento-cliente.ts`), mas o path aponta pro
 * colaborador alvo e a action valida papel admin/rh.
 *
 * Path do arquivo: {tenant_id}/{colaborador_id}/{tipo}/{uuid}-{nome}
 */

import { createClient } from "@/lib/supabase/client";
import {
  MIME_TYPES_ACEITOS,
  TAMANHO_MAX_BYTES,
} from "@/lib/perfil/documentos-obrigatorios";
import type { ColaboradorDocumentoTipo } from "@/lib/types";
import { registrarDocumentoDoColaboradorRh } from "./actions-documentos";

const BUCKET = "colaboradores-documentos";

export interface UploadRhResult {
  ok: boolean;
  id?: string;
  path?: string;
  message?: string;
}

export async function uploadDocumentoColaboradorRh(params: {
  tenant_id: string;
  colaborador_id: string;
  tipo: ColaboradorDocumentoTipo;
  arquivo: File;
}): Promise<UploadRhResult> {
  const { tenant_id, colaborador_id, tipo, arquivo } = params;

  if (arquivo.size > TAMANHO_MAX_BYTES) {
    return {
      ok: false,
      message: `Arquivo muito grande (máx ${Math.round(TAMANHO_MAX_BYTES / 1024 / 1024)} MB).`,
    };
  }
  const mime = arquivo.type || inferirMime(arquivo.name);
  if (!MIME_TYPES_ACEITOS.includes(mime)) {
    return {
      ok: false,
      message: "Formato não aceito. Use PDF, JPG, PNG ou HEIC.",
    };
  }

  const supabase = createClient();
  const nomeSeguro = sanitizarNomeArquivo(arquivo.name);
  const path = `${tenant_id}/${colaborador_id}/${tipo}/${crypto.randomUUID()}-${nomeSeguro}`;

  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, arquivo, { contentType: mime, upsert: false });

  if (upErr) {
    return { ok: false, message: "Falha no upload: " + upErr.message };
  }

  const result = await registrarDocumentoDoColaboradorRh({
    colaborador_id,
    tipo,
    arquivo_path: path,
    arquivo_nome: arquivo.name,
    arquivo_tamanho_bytes: arquivo.size,
    mime_type: mime,
  });

  if (!result.ok) {
    await supabase.storage.from(BUCKET).remove([path]);
    return { ok: false, message: result.message };
  }

  return { ok: true, id: result.id, path };
}

// ---------- helpers ----------------------------------------------------

function sanitizarNomeArquivo(nome: string): string {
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
