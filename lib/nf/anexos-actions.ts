"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { pode } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import type { NfAnexoEscopo } from "@/lib/nf/anexos-escopo";
// escopoParaFkTabela não é usada aqui — os resolvers em anexos-validators.ts
// encapsulam a complexidade. O helper continua disponível para consumers
// externos via "@/lib/nf/anexos-escopo".
import { resolverEscopo, validarAcessoAnexo } from "@/lib/nf/anexos-validators";
import { conferirEmissorNoEnvio, validarArquivoDaNf } from "@/lib/nf/emissor-da-nf";
import { lerEmissorDoArquivo } from "@/lib/nf/leitura-da-nf";

type ActionResult<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

const BUCKET = "colaboradores-nf";

/**
 * Dono do recurso OU papel com alçada (rh.nf.anexar_qualquer).
 * Faz 1 query extra para resolver o user_id vinculado ao colaborador.
 */
async function podeMexerNaNf(
  session: Awaited<ReturnType<typeof requireSession>>,
  colaboradorId: string,
): Promise<boolean> {
  const temAlcada = pode(session.activeRole, "rh.nf.anexar_qualquer");

  const supabase = createClient();
  const { data } = await supabase
    .from("colaboradores")
    .select("user_id")
    .eq("id", colaboradorId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  return validarAcessoAnexo({
    temAlcada,
    userIdSessao: session.profile.id,
    userIdColaborador: data?.user_id ?? null,
  }).ok;
}

/** Cada arquivo com o seu caminho (decisão 322): o segundo não sobrescreve o
 *  primeiro. Os anexos anteriores seguem em `…/{escopoId}.pdf`. */
function pathNoBucketPorEscopo(
  tenantId: string,
  colaboradorId: string,
  escopoTipo: NfAnexoEscopo,
  escopoId: string,
): string {
  return `${tenantId}/${colaboradorId}/${escopoTipo}/${escopoId}/${randomUUID()}.pdf`;
}

// ---------------------------------------------------------------------------
// API pública principal
// ---------------------------------------------------------------------------

/**
 * Anexa um arquivo a um lançamento (folha mensal, férias, 13º, rescisão), ao
 * lado dos que já estão lá: sem teto de quantidade (decisão 322). A NF
 * precisa ser do CNPJ do cadastro do colaborador, conferido pela leitura do
 * arquivo antes de guardar; emissor não lido entra, e o financeiro confere.
 */
export async function anexarNfPorEscopo(input: {
  escopoTipo: NfAnexoEscopo;
  escopoId: string;
  file: File;
}): Promise<ActionResult<{ nfId: string }>> {
  const session = await requireSession();
  const supabase = createClient();

  // 1. Resolve colaborador_id e competência a partir do escopo.
  const resolvido = await resolverEscopo(
    supabase,
    session.activeTenant.id,
    input.escopoTipo,
    input.escopoId,
  );
  if (!resolvido) {
    return { ok: false, message: "Escopo não encontrado." };
  }

  // 2. Valida ownership: colaborador dono do escopo deve ser o usuário logado
  //    (a menos que tenha alçada rh.nf.anexar_qualquer).
  if (!(await podeMexerNaNf(session, resolvido.colaboradorId))) {
    return {
      ok: false,
      message: "Não é o colaborador dono desse escopo.",
    };
  }

  // 3. Valida arquivo.
  const arquivoInvalido = validarArquivoDaNf(input.file);
  if (arquivoInvalido) return { ok: false, message: arquivoInvalido };

  // 4. Confirma colaborador do tenant e tipo compatível com NF.
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id, tipo_contratacao, tenant_id, cnpj")
    .eq("id", resolvido.colaboradorId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();
  if (!colab) {
    return { ok: false, message: "Colaborador não encontrado." };
  }
  // Bônus é fluxo único: California paga direto a qualquer tipo, então o
  // colaborador anexa o comprovante (NF/recibo/doc equivalente) independente
  // do vínculo. Demais escopos (folha, férias, 13º, rescisão) continuam
  // restritos a PJ/MEI/híbrido porque CLT puro vai via contabilidade.
  if (
    input.escopoTipo !== "bonus" &&
    !["pj", "mei", "clt_recibo"].includes(colab.tipo_contratacao)
  ) {
    return {
      ok: false,
      message: `Colaborador do tipo ${colab.tipo_contratacao} não exige NF.`,
    };
  }

  const buffer = Buffer.from(await input.file.arrayBuffer());
  const arquivoHash = createHash("sha256").update(buffer).digest("hex");
  const path = pathNoBucketPorEscopo(
    session.activeTenant.id,
    resolvido.colaboradorId,
    input.escopoTipo,
    input.escopoId,
  );

  // 5. Os arquivos que o lançamento já tem: o mesmo arquivo não entra duas
  //    vezes, e sem CNPJ no cadastro as notas se comparam entre si.
  const { data: existentes, error: existentesErr } = await supabase
    .from("colaboradores_nf_anexos")
    .select("id, arquivo_hash, emissor_cnpj")
    .eq("tenant_id", session.activeTenant.id)
    .eq("colaborador_id", resolvido.colaboradorId)
    .eq("escopo_tipo", input.escopoTipo)
    .eq("escopo_id", input.escopoId);
  if (existentesErr) {
    return { ok: false, message: "Não foi possível conferir os arquivos já anexados. Tente de novo." };
  }
  if ((existentes ?? []).some((e) => e.arquivo_hash === arquivoHash)) {
    return { ok: false, message: "Este arquivo já está anexado." };
  }

  // 6. Quem emitiu a nota, pelo texto do PDF e pela IA (decisão 322).
  const leitura = await lerEmissorDoArquivo(
    supabase,
    session.activeTenant.id,
    buffer,
    arquivoHash,
    colab.cnpj,
  );
  const conferencia = conferirEmissorNoEnvio({
    tipo: leitura.tipo,
    emissor: leitura.emissor,
    cnpjDoCadastro: colab.cnpj,
    emissoresDoLancamento: (existentes ?? []).map((e) => e.emissor_cnpj as string | null),
  });
  if (!conferencia.ok) {
    await logAuditEvent({
      acao: "colaborador.nf_recusada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "colaborador",
      entidadeId: resolvido.colaboradorId,
      metadata: {
        motivo: "emissor_diferente_do_cadastro",
        escopo_tipo: input.escopoTipo,
        escopo_id: input.escopoId,
        arquivo_hash: arquivoHash,
      },
    });
    return conferencia;
  }

  // 7. Upload, num caminho só deste arquivo.
  const upload = await supabase.storage
    .from(BUCKET)
    .upload(path, buffer, { contentType: "application/pdf", upsert: false });
  if (upload.error) {
    return {
      ok: false,
      message: `Falha ao subir arquivo: ${upload.error.message}`,
    };
  }

  const nowIso = new Date().toISOString();

  // 8. Grava o anexo.
  const resposta = await supabase
    .from("colaboradores_nf_anexos")
    .insert({
      arquivo_path: path,
      arquivo_nome: input.file.name,
      arquivo_tamanho_bytes: input.file.size,
      arquivo_hash: arquivoHash,
      documento_tipo: leitura.tipo,
      emissor_cnpj: leitura.emissor,
      emissor_lido_em: nowIso,
      uploaded_by: session.profile.id,
      uploaded_at: nowIso,
      updated_at: nowIso,
      tenant_id: session.activeTenant.id,
      colaborador_id: resolvido.colaboradorId,
      competencia_ano: resolvido.competenciaAno,
      competencia_mes: resolvido.competenciaMes,
      escopo_tipo: input.escopoTipo,
      escopo_id: input.escopoId,
    })
    .select("id")
    .single();

  const anexo = resposta.data;
  const insertError = resposta.error;

  if (insertError || !anexo) {
    // Rollback do upload pra não deixar arquivo órfão.
    await supabase.storage.from(BUCKET).remove([path]);
    // O mesmo arquivo enviado duas vezes ao mesmo tempo.
    if (insertError?.code === "23505") {
      return { ok: false, message: "Este arquivo já está anexado." };
    }
    return {
      ok: false,
      message: `Falha ao gravar metadado: ${insertError?.message ?? "sem detalhe"}.`,
    };
  }

  // 9. Auditoria.
  await logAuditEvent({
    acao: "colaborador.nf_anexada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "colaborador",
    entidadeId: resolvido.colaboradorId,
    metadata: {
      escopo_tipo: input.escopoTipo,
      escopo_id: input.escopoId,
      arquivo_hash: arquivoHash,
      arquivo_nome: input.file.name,
      arquivos_no_lancamento: (existentes ?? []).length + 1,
      documento_tipo: leitura.tipo,
      emissor_lido: leitura.emissor !== null,
    },
  });

  revalidatePath("/perfil");
  revalidatePath(`/rh/colaboradores/${resolvido.colaboradorId}`);
  revalidatePath(
    `/rh/folhas/${resolvido.competenciaAno}-${String(resolvido.competenciaMes).padStart(2, "0")}`,
  );
  revalidatePath("/financeiro/contas-a-pagar");

  return { ok: true, nfId: anexo.id };
}

/**
 * Wrapper client-friendly que recebe FormData. Server Actions do Next.js nao
 * aceitam `File` dentro de objeto plano, so FormData direto ou File como
 * argumento solto. Esta wrapper mantem a API interna (anexarNfPorEscopo com
 * objeto) para chamadas server-to-server e expoe FormData para client.
 */
export async function anexarNfPorEscopoForm(
  formData: FormData,
): Promise<ActionResult<{ nfId: string }>> {
  const escopoTipo = formData.get("escopoTipo");
  const escopoId = formData.get("escopoId");
  const file = formData.get("file");

  if (typeof escopoTipo !== "string" || typeof escopoId !== "string") {
    return { ok: false, message: "Escopo invalido." };
  }
  if (!(file instanceof File)) {
    return { ok: false, message: "Arquivo ausente." };
  }

  return anexarNfPorEscopo({
    escopoTipo: escopoTipo as NfAnexoEscopo,
    escopoId,
    file,
  });
}

/**
 * Remove um arquivo do lançamento. Dono ou RH/admin. Depois da aprovação o
 * dono não remove mais: quem barra é o banco (decisão 322).
 */
export async function removerNfColaborador(
  anexoId: string,
): Promise<ActionResult<Record<string, never>>> {
  const session = await requireSession();
  const supabase = createClient();

  const { data: anexo } = await supabase
    .from("colaboradores_nf_anexos")
    .select("id, colaborador_id, arquivo_path, competencia_ano, competencia_mes, escopo_tipo, escopo_id")
    .eq("id", anexoId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();
  if (!anexo) {
    return { ok: false, message: "Anexo não encontrado." };
  }

  if (!(await podeMexerNaNf(session, anexo.colaborador_id))) {
    return { ok: false, message: "Sem permissão para remover NF." };
  }

  // O registro antes do arquivo: se o banco recusar, o PDF continua lá.
  const { data: removidos, error: delError } = await supabase
    .from("colaboradores_nf_anexos")
    .delete()
    .eq("id", anexoId)
    .select("id");
  if (delError || (removidos ?? []).length === 0) {
    return { ok: false, message: delError?.message ?? "Sem permissão para remover NF." };
  }
  await supabase.storage.from(BUCKET).remove([anexo.arquivo_path]);

  await logAuditEvent({
    acao: "colaborador.nf_removida",
    tenantId: session.activeTenant.id,
    entidadeTipo: "colaborador",
    entidadeId: anexo.colaborador_id,
    metadata: {
      escopo_tipo: anexo.escopo_tipo,
      escopo_id: anexo.escopo_id,
    },
  });

  revalidatePath("/perfil");
  revalidatePath(`/rh/colaboradores/${anexo.colaborador_id}`);
  revalidatePath(
    `/rh/folhas/${anexo.competencia_ano}-${String(anexo.competencia_mes).padStart(2, "0")}`,
  );
  revalidatePath("/financeiro/contas-a-pagar");

  return { ok: true } as { ok: true } & Record<string, never>;
}

/**
 * Devolve uma Signed URL com validade de 10 minutos pra baixar a NF.
 * Permissão: dono OU rh.nf.ver (RH, admin, financeiro).
 */
export async function baixarNfColaborador(
  anexoId: string,
): Promise<ActionResult<{ url: string; arquivo_nome: string }>> {
  const session = await requireSession();
  const supabase = createClient();

  const { data: anexo } = await supabase
    .from("colaboradores_nf_anexos")
    .select(
      "id, colaborador_id, arquivo_path, arquivo_nome, competencia_ano, competencia_mes",
    )
    .eq("id", anexoId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();
  if (!anexo) {
    return { ok: false, message: "Anexo não encontrado." };
  }

  const temAlcada = pode(session.activeRole, "rh.nf.ver");
  const ehDono = !temAlcada && (await podeMexerNaNf(session, anexo.colaborador_id));
  if (!temAlcada && !ehDono) {
    return { ok: false, message: "Sem permissão para baixar NF." };
  }

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(anexo.arquivo_path, 60 * 10);
  if (error || !data) {
    return { ok: false, message: `Falha ao gerar link: ${error?.message}` };
  }

  // Só audita quando quem baixa não é o dono (visualização por RH/financeiro).
  if (temAlcada) {
    await logAuditEvent({
      acao: "colaborador.nf_baixada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "colaborador",
      entidadeId: anexo.colaborador_id,
      metadata: {
        competencia_ano: anexo.competencia_ano,
        competencia_mes: anexo.competencia_mes,
      },
    });
  }

  return { ok: true, url: data.signedUrl, arquivo_nome: anexo.arquivo_nome };
}
