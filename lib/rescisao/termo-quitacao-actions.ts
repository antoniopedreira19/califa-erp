"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { pode } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";

// O termo de quitação da rescisão reusa o bucket de NF de colaborador —
// a policy do bucket já libera leitura/escrita pra qualquer membro do
// tenant, com `is_tenant_member` casando no primeiro segmento do path.
// Path: `<tenant>/<colab>/rescisao-termo/<rescisao_id>[-p2].pdf` — sem
// sufixo pra página 1 (compat com arquivos anteriores à separação).
const BUCKET = "colaboradores-nf";
const MAX_BYTES = 10 * 1024 * 1024;

type Pagina = 1 | 2;

type ActionResult<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

type CamposTermo = {
  path: "termo_quitacao_path" | "termo_quitacao_pagina2_path";
  nome: "termo_quitacao_nome" | "termo_quitacao_pagina2_nome";
  tamanho:
    | "termo_quitacao_tamanho_bytes"
    | "termo_quitacao_pagina2_tamanho_bytes";
  uploadedAt:
    | "termo_quitacao_uploaded_at"
    | "termo_quitacao_pagina2_uploaded_at";
  uploadedBy:
    | "termo_quitacao_uploaded_by"
    | "termo_quitacao_pagina2_uploaded_by";
};

function camposPorPagina(pagina: Pagina): CamposTermo {
  if (pagina === 2) {
    return {
      path: "termo_quitacao_pagina2_path",
      nome: "termo_quitacao_pagina2_nome",
      tamanho: "termo_quitacao_pagina2_tamanho_bytes",
      uploadedAt: "termo_quitacao_pagina2_uploaded_at",
      uploadedBy: "termo_quitacao_pagina2_uploaded_by",
    };
  }
  return {
    path: "termo_quitacao_path",
    nome: "termo_quitacao_nome",
    tamanho: "termo_quitacao_tamanho_bytes",
    uploadedAt: "termo_quitacao_uploaded_at",
    uploadedBy: "termo_quitacao_uploaded_by",
  };
}

function pathDoTermo(
  tenantId: string,
  colaboradorId: string,
  rescisaoId: string,
  pagina: Pagina,
): string {
  const sufixo = pagina === 2 ? "-p2" : "";
  return `${tenantId}/${colaboradorId}/rescisao-termo/${rescisaoId}${sufixo}.pdf`;
}

function parsePagina(raw: unknown): Pagina {
  if (raw === "2" || raw === 2) return 2;
  return 1;
}

async function carregarRescisao(
  rescisaoId: string,
  tenantId: string,
  pagina: Pagina,
) {
  const supabase = createClient();
  const campos = camposPorPagina(pagina);
  const { data } = await supabase
    .from("rescisoes")
    .select(
      `id, colaborador_id, tenant_id, ${campos.path}, ${campos.nome}`,
    )
    .eq("id", rescisaoId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  return data;
}

/**
 * Anexa (ou substitui) uma página do termo de quitação da rescisão.
 * Pra PJ/MEI/Híbrido/Sócio, só a página 1 é usada (slot do distrato).
 * Pra CLT/estágio, as duas páginas do termo de quitação são exigidas.
 */
export async function anexarTermoQuitacao(
  formData: FormData,
): Promise<ActionResult<{ rescisaoId: string }>> {
  const session = await requireSession();

  if (!pode(session.activeRole, "rh.nf.anexar_qualquer")) {
    return { ok: false, message: "Sem permissão para anexar o termo." };
  }

  const rescisaoId = formData.get("rescisaoId");
  const file = formData.get("file");
  const pagina = parsePagina(formData.get("pagina"));

  if (typeof rescisaoId !== "string" || !rescisaoId) {
    return { ok: false, message: "Rescisão inválida." };
  }
  if (!(file instanceof File)) {
    return { ok: false, message: "Arquivo ausente." };
  }
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return { ok: false, message: "Só aceita arquivo PDF." };
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return {
      ok: false,
      message: `Arquivo precisa ter entre 1 byte e ${MAX_BYTES / 1024 / 1024} MB.`,
    };
  }

  const resc = await carregarRescisao(
    rescisaoId,
    session.activeTenant.id,
    pagina,
  );
  if (!resc) {
    return { ok: false, message: "Rescisão não encontrada." };
  }

  const supabase = createClient();
  const campos = camposPorPagina(pagina);
  const buffer = Buffer.from(await file.arrayBuffer());
  const arquivoHash = createHash("sha256").update(buffer).digest("hex");
  const path = pathDoTermo(
    session.activeTenant.id,
    resc.colaborador_id as string,
    resc.id as string,
    pagina,
  );

  const pathAntigo = (resc as Record<string, unknown>)[campos.path] as
    | string
    | null;
  if (pathAntigo && pathAntigo !== path) {
    await supabase.storage.from(BUCKET).remove([pathAntigo]);
  }

  const upload = await supabase.storage
    .from(BUCKET)
    .upload(path, buffer, { contentType: "application/pdf", upsert: true });
  if (upload.error) {
    return {
      ok: false,
      message: `Falha ao subir arquivo: ${upload.error.message}`,
    };
  }

  const nowIso = new Date().toISOString();
  const { error: updError } = await supabase
    .from("rescisoes")
    .update({
      [campos.path]: path,
      [campos.nome]: file.name,
      [campos.tamanho]: file.size,
      [campos.uploadedAt]: nowIso,
      [campos.uploadedBy]: session.profile.id,
      updated_by: session.profile.id,
    })
    .eq("id", resc.id);

  if (updError) {
    await supabase.storage.from(BUCKET).remove([path]);
    return {
      ok: false,
      message: `Falha ao gravar metadado: ${updError.message}`,
    };
  }

  await logAuditEvent({
    acao: "rescisao.termo_quitacao_anexado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "rescisao",
    entidadeId: resc.id as string,
    metadata: {
      colaborador_id: resc.colaborador_id,
      pagina,
      arquivo_hash: arquivoHash,
      arquivo_nome: file.name,
      substituiu_anterior: !!pathAntigo,
    },
  });

  revalidatePath(`/rh/colaboradores/${resc.colaborador_id}`);
  revalidatePath("/rh/rescisoes");

  return { ok: true, rescisaoId: resc.id as string };
}

export async function removerTermoQuitacao(input: {
  rescisaoId: string;
  pagina?: Pagina;
}): Promise<ActionResult> {
  const session = await requireSession();

  if (!pode(session.activeRole, "rh.nf.anexar_qualquer")) {
    return { ok: false, message: "Sem permissão para remover o termo." };
  }

  const pagina = parsePagina(input.pagina);
  const resc = await carregarRescisao(
    input.rescisaoId,
    session.activeTenant.id,
    pagina,
  );
  if (!resc) {
    return { ok: false, message: "Rescisão não encontrada." };
  }
  const campos = camposPorPagina(pagina);
  const pathAtual = (resc as Record<string, unknown>)[campos.path] as
    | string
    | null;
  if (!pathAtual) {
    return { ok: false, message: "Nenhum termo anexado." };
  }

  const supabase = createClient();
  await supabase.storage.from(BUCKET).remove([pathAtual]);

  const { error: updError } = await supabase
    .from("rescisoes")
    .update({
      [campos.path]: null,
      [campos.nome]: null,
      [campos.tamanho]: null,
      [campos.uploadedAt]: null,
      [campos.uploadedBy]: null,
      updated_by: session.profile.id,
    })
    .eq("id", resc.id);

  if (updError) {
    return { ok: false, message: updError.message };
  }

  await logAuditEvent({
    acao: "rescisao.termo_quitacao_removido",
    tenantId: session.activeTenant.id,
    entidadeTipo: "rescisao",
    entidadeId: resc.id as string,
    metadata: { colaborador_id: resc.colaborador_id, pagina },
  });

  revalidatePath(`/rh/colaboradores/${resc.colaborador_id}`);
  revalidatePath("/rh/rescisoes");

  return { ok: true } as { ok: true } & Record<string, never>;
}

/**
 * Signed URL de 10 min pra baixar uma página do termo. Permissão:
 * `rh.nf.ver` (admin, rh, financeiro).
 */
export async function baixarTermoQuitacao(input: {
  rescisaoId: string;
  pagina?: Pagina;
}): Promise<ActionResult<{ url: string; arquivo_nome: string }>> {
  const session = await requireSession();

  if (!pode(session.activeRole, "rh.nf.ver")) {
    return { ok: false, message: "Sem permissão para baixar o termo." };
  }

  const pagina = parsePagina(input.pagina);
  const resc = await carregarRescisao(
    input.rescisaoId,
    session.activeTenant.id,
    pagina,
  );
  const campos = camposPorPagina(pagina);
  const pathAtual = resc
    ? ((resc as Record<string, unknown>)[campos.path] as string | null)
    : null;
  const nome = resc
    ? ((resc as Record<string, unknown>)[campos.nome] as string | null)
    : null;
  if (!resc || !pathAtual) {
    return { ok: false, message: "Termo não encontrado." };
  }

  const supabase = createClient();
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(pathAtual, 60 * 10);
  if (error || !data) {
    return { ok: false, message: `Falha ao gerar link: ${error?.message}` };
  }

  await logAuditEvent({
    acao: "rescisao.termo_quitacao_baixado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "rescisao",
    entidadeId: resc.id as string,
    metadata: { colaborador_id: resc.colaborador_id, pagina },
  });

  return {
    ok: true,
    url: data.signedUrl,
    arquivo_nome: nome ?? `termo-quitacao${pagina === 2 ? "-p2" : ""}.pdf`,
  };
}
