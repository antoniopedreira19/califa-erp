"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { pode } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";

// Guia dos encargos (FGTS) emitida pelo escritório como parte da
// documentação da rescisão no fluxo CLT/estágio. Reusa o bucket de NF
// do colaborador. Path: `<tenant>/<colab>/rescisao-guia/<rescisao>.pdf`.
const BUCKET = "colaboradores-nf";
const MAX_BYTES = 10 * 1024 * 1024;

type ActionResult<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

function pathDaGuia(
  tenantId: string,
  colaboradorId: string,
  rescisaoId: string,
): string {
  return `${tenantId}/${colaboradorId}/rescisao-guia/${rescisaoId}.pdf`;
}

async function carregarRescisao(rescisaoId: string, tenantId: string) {
  const supabase = createClient();
  const { data } = await supabase
    .from("rescisoes")
    .select(
      "id, colaborador_id, tenant_id, guia_encargos_path, guia_encargos_nome",
    )
    .eq("id", rescisaoId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  return data;
}

export async function anexarGuiaEncargos(
  formData: FormData,
): Promise<ActionResult<{ rescisaoId: string }>> {
  const session = await requireSession();

  if (!pode(session.activeRole, "rh.nf.anexar_qualquer")) {
    return { ok: false, message: "Sem permissão para anexar a guia." };
  }

  const rescisaoId = formData.get("rescisaoId");
  const file = formData.get("file");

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

  const resc = await carregarRescisao(rescisaoId, session.activeTenant.id);
  if (!resc) {
    return { ok: false, message: "Rescisão não encontrada." };
  }

  const supabase = createClient();
  const buffer = Buffer.from(await file.arrayBuffer());
  const arquivoHash = createHash("sha256").update(buffer).digest("hex");
  const path = pathDaGuia(
    session.activeTenant.id,
    resc.colaborador_id as string,
    resc.id as string,
  );

  const pathAntigo = resc.guia_encargos_path as string | null;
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
      guia_encargos_path: path,
      guia_encargos_nome: file.name,
      guia_encargos_tamanho_bytes: file.size,
      guia_encargos_uploaded_at: nowIso,
      guia_encargos_uploaded_by: session.profile.id,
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
    acao: "rescisao.guia_encargos_anexada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "rescisao",
    entidadeId: resc.id as string,
    metadata: {
      colaborador_id: resc.colaborador_id,
      arquivo_hash: arquivoHash,
      arquivo_nome: file.name,
      substituiu_anterior: !!pathAntigo,
    },
  });

  revalidatePath(`/rh/colaboradores/${resc.colaborador_id}`);
  revalidatePath("/rh/rescisoes");

  return { ok: true, rescisaoId: resc.id as string };
}

export async function removerGuiaEncargos(input: {
  rescisaoId: string;
}): Promise<ActionResult> {
  const session = await requireSession();

  if (!pode(session.activeRole, "rh.nf.anexar_qualquer")) {
    return { ok: false, message: "Sem permissão para remover a guia." };
  }

  const resc = await carregarRescisao(input.rescisaoId, session.activeTenant.id);
  if (!resc) {
    return { ok: false, message: "Rescisão não encontrada." };
  }
  if (!resc.guia_encargos_path) {
    return { ok: false, message: "Nenhuma guia anexada." };
  }

  const supabase = createClient();
  await supabase.storage
    .from(BUCKET)
    .remove([resc.guia_encargos_path as string]);

  const { error: updError } = await supabase
    .from("rescisoes")
    .update({
      guia_encargos_path: null,
      guia_encargos_nome: null,
      guia_encargos_tamanho_bytes: null,
      guia_encargos_uploaded_at: null,
      guia_encargos_uploaded_by: null,
      updated_by: session.profile.id,
    })
    .eq("id", resc.id);

  if (updError) {
    return { ok: false, message: updError.message };
  }

  await logAuditEvent({
    acao: "rescisao.guia_encargos_removida",
    tenantId: session.activeTenant.id,
    entidadeTipo: "rescisao",
    entidadeId: resc.id as string,
    metadata: { colaborador_id: resc.colaborador_id },
  });

  revalidatePath(`/rh/colaboradores/${resc.colaborador_id}`);
  revalidatePath("/rh/rescisoes");

  return { ok: true } as { ok: true } & Record<string, never>;
}

export async function baixarGuiaEncargos(input: {
  rescisaoId: string;
}): Promise<ActionResult<{ url: string; arquivo_nome: string }>> {
  const session = await requireSession();

  if (!pode(session.activeRole, "rh.nf.ver")) {
    return { ok: false, message: "Sem permissão para baixar a guia." };
  }

  const resc = await carregarRescisao(input.rescisaoId, session.activeTenant.id);
  if (!resc || !resc.guia_encargos_path) {
    return { ok: false, message: "Guia não encontrada." };
  }

  const supabase = createClient();
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(resc.guia_encargos_path as string, 60 * 10);
  if (error || !data) {
    return { ok: false, message: `Falha ao gerar link: ${error?.message}` };
  }

  await logAuditEvent({
    acao: "rescisao.guia_encargos_baixada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "rescisao",
    entidadeId: resc.id as string,
    metadata: { colaborador_id: resc.colaborador_id },
  });

  return {
    ok: true,
    url: data.signedUrl,
    arquivo_nome:
      (resc.guia_encargos_nome as string) ?? "guia-encargos.pdf",
  };
}
