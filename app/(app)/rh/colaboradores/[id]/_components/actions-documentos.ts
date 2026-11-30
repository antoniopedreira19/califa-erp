"use server";

/**
 * Server actions pra o RH/admin gerenciar documentos do colaborador.
 * O próprio colaborador usa as actions de `_boas-vindas/actions.ts`.
 *
 * RLS: colaboradores_documentos já libera SELECT/DELETE pra RH/admin
 * do tenant e para o próprio colaborador. Aqui a action só confirma a
 * autorização "é RH/admin?" antes de deletar + loga auditoria.
 */

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import type {
  ColaboradorDocumento,
  ColaboradorDocumentoTipo,
} from "@/lib/types";

type ActionResult = { ok: true } | { ok: false; message: string };
type RegistrarResult =
  | { ok: true; id: string }
  | { ok: false; message: string };

export async function removerDocumentoDoColaboradorRh(
  documentoId: string,
): Promise<ActionResult> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "rh") {
    return { ok: false, message: "Sem permissão." };
  }

  const supabase = createClient();

  const { data: doc } = await supabase
    .from("colaboradores_documentos")
    .select("id, tenant_id, colaborador_id, arquivo_path, tipo")
    .eq("id", documentoId)
    .maybeSingle();

  if (!doc) return { ok: false, message: "Documento não encontrado." };

  const d = doc as Pick<
    ColaboradorDocumento,
    "id" | "tenant_id" | "colaborador_id" | "arquivo_path" | "tipo"
  >;

  // Apaga arquivo primeiro (ignora erro de "não existe"), depois a linha.
  await supabase.storage
    .from("colaboradores-documentos")
    .remove([d.arquivo_path]);

  const { error } = await supabase
    .from("colaboradores_documentos")
    .delete()
    .eq("id", documentoId);

  if (error) {
    return { ok: false, message: "Falha ao remover: " + error.message };
  }

  await logAuditEvent({
    acao: "perfil.documento_removido",
    tenantId: d.tenant_id,
    entidadeTipo: "colaborador_documento",
    entidadeId: documentoId,
    metadata: {
      colaborador_id: d.colaborador_id,
      tipo: d.tipo,
      removido_por: "rh",
    },
  });

  revalidatePath(`/rh/colaboradores/${d.colaborador_id}`);
  return { ok: true };
}

/**
 * Registra o metadado de um documento que o RH acabou de subir pro bucket
 * `colaboradores-documentos` em nome do colaborador. O upload físico roda no
 * cliente (RLS do bucket já libera RH/admin); aqui a action confirma papel,
 * checa o prefixo do path e insere em `colaboradores_documentos`.
 *
 * Usado hoje pela seção "Contrato" do CardDocumentos — o RH anexa o
 * contrato assinado do colaborador. A função aceita qualquer tipo pra não
 * ficar engessada se amanhã surgir outro documento que o RH precise anexar.
 */
export async function registrarDocumentoDoColaboradorRh(input: {
  colaborador_id: string;
  tipo: ColaboradorDocumentoTipo;
  arquivo_path: string;
  arquivo_nome: string;
  arquivo_tamanho_bytes: number;
  mime_type: string;
}): Promise<RegistrarResult> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "rh") {
    return { ok: false, message: "Sem permissão." };
  }

  const supabase = createClient();

  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id, tenant_id")
    .eq("id", input.colaborador_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!colab) {
    return { ok: false, message: "Colaborador não encontrado." };
  }

  // Path tem que começar com {tenant_id}/{colaborador_id}/ — mesmo
  // prefixo que a RLS do bucket espera.
  const prefixoEsperado = `${colab.tenant_id}/${colab.id}/`;
  if (!input.arquivo_path.startsWith(prefixoEsperado)) {
    return { ok: false, message: "Caminho do arquivo inválido." };
  }

  const { data: doc, error } = await supabase
    .from("colaboradores_documentos")
    .insert({
      tenant_id: colab.tenant_id,
      colaborador_id: colab.id,
      tipo: input.tipo,
      arquivo_path: input.arquivo_path,
      arquivo_nome: input.arquivo_nome,
      arquivo_tamanho_bytes: input.arquivo_tamanho_bytes,
      mime_type: input.mime_type,
      uploaded_by: session.profile.id,
    })
    .select("id")
    .single();

  if (error || !doc) {
    // Tenta limpar o arquivo pra não ficar órfão.
    await supabase.storage
      .from("colaboradores-documentos")
      .remove([input.arquivo_path]);
    return {
      ok: false,
      message: "Não foi possível registrar o arquivo: " + (error?.message ?? ""),
    };
  }

  await logAuditEvent({
    acao: "perfil.documento_anexado",
    tenantId: colab.tenant_id,
    entidadeTipo: "colaborador_documento",
    entidadeId: doc.id,
    metadata: {
      colaborador_id: colab.id,
      tipo: input.tipo,
      nome: input.arquivo_nome,
      tamanho_bytes: input.arquivo_tamanho_bytes,
      anexado_por: "rh",
    },
  });

  revalidatePath(`/rh/colaboradores/${colab.id}`);
  return { ok: true, id: doc.id };
}
