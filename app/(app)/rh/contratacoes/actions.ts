"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import {
  criarContratacaoSchema,
  motivoTextoSchema,
  salvarDadosCandidatoSchema,
} from "@/lib/validations/rh-contratacoes";
import { areaDaLista } from "@/lib/rh/areas";
import type { Contratacao } from "@/lib/types";
import { alterarAlocacao } from "@/app/(app)/rh/colaboradores/[id]/actions-alocacao";
import { enviarPropostaContratacao } from "@/lib/email/enviar-proposta-contratacao";

type ActionResult<T = { id: string }> =
  | ({ ok: true } & T)
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

const PRAZO_LINK_DIAS = 14;
const TIPOS_PJ_QUE_GERAM_CONTRATO = ["pj", "clt_recibo"];

function gerarToken(): string {
  // 24 bytes → 32 chars base64url (URL-safe, sem padding).
  return randomBytes(24).toString("base64url");
}

function prazoLink(): string {
  const d = new Date();
  d.setDate(d.getDate() + PRAZO_LINK_DIAS);
  return d.toISOString();
}

function mapDbError(msg: string): string {
  if (msg.includes("chk_contratacoes_cpf_formato")) {
    return "CPF em formato inválido.";
  }
  if (msg.includes("chk_contratacoes_cnpj_formato")) {
    return "CNPJ em formato inválido.";
  }
  if (msg.includes("chk_contratacoes_cep_formato")) {
    return "CEP em formato inválido.";
  }
  if (msg.includes("chk_contratacoes_telefone_formato")) {
    return "Telefone em formato inválido.";
  }
  if (msg.includes("fk_contratacao_regional_pertence_empresa")) {
    return "A regional escolhida não pertence à empresa selecionada.";
  }
  if (msg.includes("chk_contratacoes_efetivada_tem_colaborador")) {
    return "Contratação efetivada precisa ter colaborador vinculado.";
  }
  return "Não foi possível salvar a contratação.";
}

/**
 * Cria contratação em `rascunho`. Gera token opaco e prazo de 14 dias.
 */
export async function criarContratacao(
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.contratacoes.editar");
  if (!gate.ok) return gate;

  const parsed = criarContratacaoSchema.safeParse({
    nome: formData.get("nome")?.toString() ?? "",
    email: formData.get("email")?.toString() ?? "",
    cargo: formData.get("cargo")?.toString() ?? "",
    salario_proposto: formData.get("salario_proposto")?.toString() ?? "",
    data_admissao: formData.get("data_admissao")?.toString() ?? "",
    empresa_id: formData.get("empresa_id")?.toString() ?? "",
    regional_id: formData.get("regional_id")?.toString() ?? "",
    tipo_contratacao: formData.get("tipo_contratacao")?.toString() ?? "",
    nivel_id: formData.get("nivel_id")?.toString() ?? "",
    area: formData.get("area")?.toString() ?? "",
    pj_natureza: formData.get("pj_natureza")?.toString() || undefined,
    lider_id: formData.get("lider_id")?.toString() ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from("contratacoes")
    .insert({
      tenant_id: session.activeTenant.id,
      created_by: session.profile.id,
      nome: parsed.data.nome,
      email: parsed.data.email,
      cargo: parsed.data.cargo,
      salario_proposto: parsed.data.salario_proposto,
      data_admissao: parsed.data.data_admissao,
      empresa_id: parsed.data.empresa_id,
      regional_id: parsed.data.regional_id,
      tipo_contratacao: parsed.data.tipo_contratacao,
      nivel_id: parsed.data.nivel_id,
      area: parsed.data.area,
      pj_natureza: parsed.data.pj_natureza,
      lider_id: parsed.data.lider_id,
      status: "rascunho",
      token: gerarToken(),
      token_expira_em: prazoLink(),
    })
    .select("id")
    .single();

  if (error) {
    console.error("[rh.contratacao.criar]", error.message);
    return { ok: false, message: mapDbError(error.message) };
  }

  await logAuditEvent({
    acao: "contratacao.criada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "contratacao",
    entidadeId: data.id,
    metadata: {
      nome: parsed.data.nome,
      cargo: parsed.data.cargo,
      salario_proposto: parsed.data.salario_proposto,
      tipo_contratacao: parsed.data.tipo_contratacao,
    },
  });

  revalidatePath("/rh");
  revalidatePath("/rh/contratacoes");
  return { ok: true, id: data.id };
}

/**
 * Envia a proposta ao candidato. Dispara o email via Resend ANTES de
 * mudar o status — se o envio falhar, a contratação fica em rascunho e o
 * RH vê o erro na UI. Tudo-ou-nada evita o estado "status diz enviada mas
 * ninguém recebeu".
 */
export async function enviarProposta(id: string): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.contratacoes.editar");
  if (!gate.ok) return gate;

  const supabase = createClient();

  // Lê os dados que o email precisa + confirma que está em rascunho.
  // Evita a situação do update otimista: se já saiu de rascunho, aborta
  // sem tentar o Resend (reduz custo, evita envio duplicado).
  const { data: contratacao, error: readErr } = await supabase
    .from("contratacoes")
    .select("id, nome, email, cargo, token, status")
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .single();

  if (readErr || !contratacao) {
    return {
      ok: false,
      message: "Contratação não encontrada.",
    };
  }

  if (contratacao.status !== "rascunho") {
    return {
      ok: false,
      message:
        "Só dá pra enviar quando a contratação está em rascunho.",
    };
  }

  // Gera token novo + prazo de 14 dias no momento do envio. Isso cobre
  // rascunhos velhos (token já expirou enquanto ficou parado) e invalida
  // qualquer link que tenha vazado entre a criação e o envio.
  const tokenNovo = gerarToken();
  const expiraEmNovo = prazoLink();

  const envio = await enviarPropostaContratacao({
    destinatario: contratacao.email,
    nome: contratacao.nome,
    cargo: contratacao.cargo,
    token: tokenNovo,
  });

  if (!envio.ok) {
    return {
      ok: false,
      message: `Não foi possível enviar o email: ${envio.mensagem}`,
    };
  }

  const { error } = await supabase
    .from("contratacoes")
    .update({
      status: "proposta_enviada",
      proposta_enviada_em: new Date().toISOString(),
      token: tokenNovo,
      token_expira_em: expiraEmNovo,
      email_proposta_message_id: envio.messageId,
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .eq("status", "rascunho");

  if (error) {
    console.error("[rh.contratacao.enviar]", error.message);
    return {
      ok: false,
      message:
        "O email foi enviado, mas não conseguimos atualizar o status. Recarregue a página.",
    };
  }

  await logAuditEvent({
    acao: "contratacao.proposta_enviada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "contratacao",
    entidadeId: id,
    metadata: {
      email_destinatario: contratacao.email,
      resend_message_id: envio.messageId,
    },
  });

  revalidatePath("/rh/contratacoes");
  revalidatePath(`/rh/contratacoes/${id}`);
  return { ok: true, id };
}

/**
 * Gera novo token, estende a expiração por mais 14 dias e reenvia o email
 * com o link novo. Só faz sentido enquanto a contratação está em
 * `proposta_enviada` ou `aceite_recebido` — depois disso o link não é mais
 * o gargalo.
 *
 * Se o reenvio do email falhar, o token já foi trocado no banco (o antigo
 * deixou de valer). O RH continua podendo copiar manualmente pelo botão
 * "Copiar", então não revertemos — só avisamos que o email falhou.
 */
export async function renovarLink(id: string): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.contratacoes.editar");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const novoToken = gerarToken();
  const { data: atualizada, error } = await supabase
    .from("contratacoes")
    .update({
      token: novoToken,
      token_expira_em: prazoLink(),
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .in("status", ["proposta_enviada", "aceite_recebido", "expirada"])
    .select("id, nome, email, cargo, token")
    .single();

  if (error || !atualizada) {
    console.error("[rh.contratacao.renovar_link]", error?.message);
    return { ok: false, message: "Não foi possível renovar o link." };
  }

  const envio = await enviarPropostaContratacao({
    destinatario: atualizada.email,
    nome: atualizada.nome,
    cargo: atualizada.cargo,
    token: atualizada.token,
    renovacao: true,
  });

  if (envio.ok) {
    await supabase
      .from("contratacoes")
      .update({ email_proposta_message_id: envio.messageId })
      .eq("id", id)
      .eq("tenant_id", session.activeTenant.id);
  }

  await logAuditEvent({
    acao: "contratacao.link_renovado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "contratacao",
    entidadeId: id,
    metadata: {
      email_reenviado: envio.ok,
      resend_message_id: envio.ok ? envio.messageId : null,
      email_erro: envio.ok ? null : envio.mensagem,
    },
  });

  revalidatePath(`/rh/contratacoes/${id}`);

  // Token já foi trocado. Se o email caiu, avisa o RH pra copiar manualmente —
  // retorna ok=false pra forçar toast de erro, mesmo que o link esteja ok.
  if (!envio.ok) {
    return {
      ok: false,
      message: `Link renovado, mas o email não saiu: ${envio.mensagem}. Use o botão Copiar.`,
    };
  }

  return { ok: true, id };
}

/**
 * Gera o PDF do contrato PJ a partir do template e sobe pro bucket.
 * Só habilitada quando `tipo_contratacao` é PJ (pj ou clt_recibo) e
 * `pj_natureza` está preenchido. Para CLT/estágio a contabilidade
 * envia o contrato externamente, então essa etapa é pulada.
 *
 * O gerador real de PDF é a Subtask 6 desta task. Enquanto ela não
 * está pronta, esta action retorna erro amigável explicando.
 */
export async function gerarContrato(id: string): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.contratacoes.editar");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const { data: contratacao, error: fetchError } = await supabase
    .from("contratacoes")
    .select("*")
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();
  if (fetchError || !contratacao) {
    return { ok: false, message: "Contratação não encontrada." };
  }
  const c = contratacao as unknown as Contratacao;
  if (c.status !== "dados_completos") {
    return {
      ok: false,
      message:
        "Só é possível gerar contrato depois que o candidato preencher os dados.",
    };
  }
  if (
    !TIPOS_PJ_QUE_GERAM_CONTRATO.includes(c.tipo_contratacao) ||
    !c.pj_natureza
  ) {
    return {
      ok: false,
      message:
        "Contrato só é gerado pelo sistema pra PJ. Para CLT/estágio, anexe o contrato enviado pela contabilidade.",
    };
  }

  let pdfBuffer: Buffer;
  try {
    // Dynamic import: mantém o pdfkit fora do cold start das outras
    // actions (anexar/efetivar). Caso contrário, um Unhandled Rejection
    // do pdfkit (fontes não traceadas) derrubava qualquer POST na rota.
    const { gerarContratoPJ } = await import("@/lib/rh/gerar-contrato-pj");
    pdfBuffer = await gerarContratoPJ(c);
  } catch (e: any) {
    console.error("[rh.contratacao.gerar]", e?.message);
    return {
      ok: false,
      message: e?.message ?? "Falha ao gerar o PDF do contrato.",
    };
  }

  const path = `${session.activeTenant.id}/${id}/contrato-gerado.pdf`;
  const { error: upErr } = await supabase.storage
    .from("contratacoes-anexos")
    .upload(path, pdfBuffer, {
      contentType: "application/pdf",
      upsert: true,
    });
  if (upErr) {
    console.error("[rh.contratacao.gerar.upload]", upErr.message);
    return { ok: false, message: "Falha ao subir o PDF gerado." };
  }

  const { error: updErr } = await supabase
    .from("contratacoes")
    .update({
      status: "contrato_gerado",
      contrato_gerado_path: path,
      contrato_gerado_em: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id);
  if (updErr) {
    return { ok: false, message: mapDbError(updErr.message) };
  }

  await logAuditEvent({
    acao: "contratacao.contrato_gerado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "contratacao",
    entidadeId: id,
    metadata: {
      pj_natureza: c.pj_natureza,
      tamanho_bytes: pdfBuffer.length,
    },
  });

  revalidatePath(`/rh/contratacoes/${id}`);
  return { ok: true, id };
}

/**
 * Regenera o PDF do contrato PJ sobrescrevendo o arquivo no Storage.
 * Só roda enquanto o contrato está em `contrato_gerado` e ainda não
 * houve assinado anexado — depois disso o PDF gerado perde o sentido.
 *
 * Útil quando o template do contrato muda e queremos refazer o PDF com
 * o visual novo sem voltar a trilha pra `dados_completos`.
 */
export async function regerarContrato(id: string): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.contratacoes.editar");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const { data: contratacao, error: fetchError } = await supabase
    .from("contratacoes")
    .select("*")
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();
  if (fetchError || !contratacao) {
    return { ok: false, message: "Contratação não encontrada." };
  }
  const c = contratacao as unknown as Contratacao;
  if (c.status !== "contrato_gerado") {
    return {
      ok: false,
      message: "Só é possível regerar enquanto o status é Contrato gerado.",
    };
  }
  if (c.contrato_assinado_path) {
    return {
      ok: false,
      message:
        "Contrato assinado já foi anexado — não dá pra regerar o PDF gerado.",
    };
  }
  if (
    !TIPOS_PJ_QUE_GERAM_CONTRATO.includes(c.tipo_contratacao) ||
    !c.pj_natureza
  ) {
    return {
      ok: false,
      message: "Regeração só vale pra contratos PJ.",
    };
  }

  let pdfBuffer: Buffer;
  try {
    const { gerarContratoPJ } = await import("@/lib/rh/gerar-contrato-pj");
    pdfBuffer = await gerarContratoPJ(c);
  } catch (e: any) {
    console.error("[rh.contratacao.regerar]", e?.message);
    return {
      ok: false,
      message: e?.message ?? "Falha ao gerar o PDF do contrato.",
    };
  }

  const path = `${session.activeTenant.id}/${id}/contrato-gerado.pdf`;
  const { error: upErr } = await supabase.storage
    .from("contratacoes-anexos")
    .upload(path, pdfBuffer, {
      contentType: "application/pdf",
      upsert: true,
    });
  if (upErr) {
    console.error("[rh.contratacao.regerar.upload]", upErr.message);
    return { ok: false, message: "Falha ao subir o PDF regerado." };
  }

  const { error: updErr } = await supabase
    .from("contratacoes")
    .update({
      contrato_gerado_path: path,
      contrato_gerado_em: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id);
  if (updErr) {
    return { ok: false, message: mapDbError(updErr.message) };
  }

  await logAuditEvent({
    acao: "contratacao.contrato_regerado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "contratacao",
    entidadeId: id,
    metadata: {
      pj_natureza: c.pj_natureza,
      tamanho_bytes: pdfBuffer.length,
    },
  });

  revalidatePath(`/rh/contratacoes/${id}`);
  return { ok: true, id };
}

/**
 * Edita os dados coletados (documentos, endereço, dados bancários) de
 * uma contratação JÁ com dados preenchidos pelo candidato. Usado quando
 * o RH precisa corrigir algo antes de gerar o contrato — ou depois de
 * gerado, pra que o "Regerar contrato" produza o PDF corrigido.
 *
 * Só funciona enquanto o contrato assinado NÃO foi anexado: depois disso
 * o PDF gerado perde o sentido e o RH edita direto o colaborador criado.
 *
 * Reaproveita `salvarDadosCandidatoSchema` (mesmo conjunto de campos que
 * o candidato preenche no formulário público) — garantimos as mesmas
 * validações pros dois caminhos de entrada.
 */
export async function editarDadosContratacao(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.contratacoes.editar");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const { data: contratacao, error: fetchError } = await supabase
    .from("contratacoes")
    .select("*")
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();
  if (fetchError || !contratacao) {
    return { ok: false, message: "Contratação não encontrada." };
  }
  const c = contratacao as unknown as Contratacao;

  // Só deixa editar enquanto faz sentido (antes do assinado).
  const statusEditavel: Contratacao["status"][] = [
    "aceite_recebido",
    "dados_completos",
    "contrato_gerado",
  ];
  if (!statusEditavel.includes(c.status)) {
    return {
      ok: false,
      message:
        "Dados só podem ser editados antes do contrato assinado ser anexado.",
    };
  }
  if (c.contrato_assinado_path) {
    return {
      ok: false,
      message:
        "Contrato assinado já foi anexado — não dá mais pra editar os dados.",
    };
  }

  // Validação espelhando o form público — `_tipo_contratacao` vem do DB
  // pra não ser spoofado pelo cliente.
  const parsed = salvarDadosCandidatoSchema.safeParse({
    cpf: formData.get("cpf")?.toString() ?? "",
    cnpj: formData.get("cnpj")?.toString() ?? "",
    razao_social: formData.get("razao_social")?.toString() ?? "",
    rg: formData.get("rg")?.toString() ?? "",
    telefone: formData.get("telefone")?.toString() ?? "",
    data_nascimento: formData.get("data_nascimento")?.toString() ?? "",
    cep: formData.get("cep")?.toString() ?? "",
    logradouro: formData.get("logradouro")?.toString() ?? "",
    numero: formData.get("numero")?.toString() ?? "",
    complemento: formData.get("complemento")?.toString() ?? "",
    bairro: formData.get("bairro")?.toString() ?? "",
    cidade: formData.get("cidade")?.toString() ?? "",
    uf: formData.get("uf")?.toString() ?? "",
    banco_codigo: formData.get("banco_codigo")?.toString() ?? "",
    banco_nome: formData.get("banco_nome")?.toString() ?? "",
    agencia: formData.get("agencia")?.toString() ?? "",
    agencia_dv: formData.get("agencia_dv")?.toString() ?? "",
    conta: formData.get("conta")?.toString() ?? "",
    conta_dv: formData.get("conta_dv")?.toString() ?? "",
    tipo_conta: formData.get("tipo_conta")?.toString() || undefined,
    pix_tipo: formData.get("pix_tipo")?.toString() || undefined,
    pix_chave: formData.get("pix_chave")?.toString() ?? "",
    _tipo_contratacao: c.tipo_contratacao,
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const d = parsed.data;
  const { error: updErr } = await supabase
    .from("contratacoes")
    .update({
      cpf: d.cpf,
      cnpj: d.cnpj,
      razao_social: d.razao_social,
      rg: d.rg,
      telefone: d.telefone,
      data_nascimento: d.data_nascimento,
      cep: d.cep,
      logradouro: d.logradouro,
      numero: d.numero,
      complemento: d.complemento,
      bairro: d.bairro,
      cidade: d.cidade,
      uf: d.uf,
      banco_codigo: d.banco_codigo,
      banco_nome: d.banco_nome,
      agencia: d.agencia,
      agencia_dv: d.agencia_dv,
      conta: d.conta,
      conta_dv: d.conta_dv,
      tipo_conta: d.tipo_conta,
      pix_tipo: d.pix_tipo,
      pix_chave: d.pix_chave,
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id);
  if (updErr) {
    console.error("[rh.contratacao.editar_dados]", updErr.message);
    return { ok: false, message: mapDbError(updErr.message) };
  }

  await logAuditEvent({
    acao: "contratacao.dados_editados_pelo_rh",
    tenantId: session.activeTenant.id,
    entidadeTipo: "contratacao",
    entidadeId: id,
    metadata: {
      status_no_momento: c.status,
      campos_alterados: Object.keys(d).filter(
        (k) => k !== "_tipo_contratacao",
      ),
    },
  });

  revalidatePath(`/rh/contratacoes/${id}`);
  return { ok: true, id };
}

/**
 * Finaliza o anexo do contrato assinado depois que o browser subiu o
 * PDF direto pro Supabase Storage. Segue o padrão dos outros anexos do
 * sistema (Pedidos Compra, Desembolsos, etc): a RLS do bucket
 * `contratacoes-anexos` só deixa RH/admin gravar em `{tenant_id}/...`,
 * então quando essa action é chamada o arquivo já está lá — resta só
 * marcar o status e o path no DB.
 *
 * O path canônico é `${tenant}/${id}/contrato-assinado.pdf`, checado
 * abaixo pra evitar que a UI grave path bagunçado.
 */
export async function finalizarAnexoContrato(
  id: string,
  path: string,
  tamanhoBytes: number,
): Promise<ActionResult> {
  // Timing granular pra localizar gargalo residual — TTFB de 3-12s
  // observado sem explicação óbvia. Aparece nos logs da Vercel.
  const t0 = Date.now();
  const session = await requireSession();
  const t1 = Date.now();
  const gate = await checarPermissao(session, "rh.contratacoes.editar");
  if (!gate.ok) return gate;
  const t2 = Date.now();

  const pathEsperado = `${session.activeTenant.id}/${id}/contrato-assinado.pdf`;
  if (path !== pathEsperado) {
    return { ok: false, message: "Caminho do arquivo inválido." };
  }

  const supabase = createClient();
  // UPDATE e audit rodam em paralelo. São independentes: o audit é
  // best-effort (não bloqueia a resposta lógica) e o UPDATE é a única
  // operação autoritativa. Se por algum motivo o UPDATE falhar por
  // status, teremos um audit "falso" — mas audit é informativo, não
  // fonte-verdade. Economia: ~400ms no caminho quente.
  const [updateRes, _auditRes] = await Promise.all([
    supabase
      .from("contratacoes")
      .update({
        status: "contrato_assinado",
        contrato_assinado_path: path,
        contrato_assinado_anexado_em: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("tenant_id", session.activeTenant.id)
      .in("status", ["dados_completos", "contrato_gerado"])
      .select("id")
      .maybeSingle(),
    logAuditEvent({
      acao: "contratacao.contrato_anexado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "contratacao",
      entidadeId: id,
      metadata: { tamanho_bytes: tamanhoBytes },
    }),
  ]);
  const t3 = Date.now();
  if (updateRes.error) {
    return { ok: false, message: mapDbError(updateRes.error.message) };
  }
  if (!updateRes.data) {
    return {
      ok: false,
      message:
        "O upload do contrato assinado só é aceito depois que os dados estão completos.",
    };
  }

  // Sem revalidatePath: ele forçava o Next.js a re-renderizar a página
  // inteira e streamar o RSC atualizado na mesma resposta do POST, o
  // que somava vários segundos. A UI reflete a mudança localmente via
  // statusOverride no client, e um router.refresh() em background faz
  // a reconciliação.
  console.log(
    `[finalizarAnexoContrato] session=${t1 - t0}ms permissao=${t2 - t1}ms update+audit(paralelo)=${t3 - t2}ms total=${t3 - t0}ms`,
  );
  return { ok: true, id };
}

/**
 * Efetiva a contratação: cria colaborador + alocação vigente +
 * salário vigente copiando todos os dados. Preenche
 * `virou_colaborador_id` na contratação, muda status pra `efetivada`.
 *
 * Só permite quando status é `contrato_assinado`.
 */
export async function efetivar(id: string): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.contratacoes.efetivar");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const service = createServiceClient();
  const tenantId = session.activeTenant.id;

  const { data: c, error: fetchError } = await supabase
    .from("contratacoes")
    .select("*")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (fetchError || !c) {
    return { ok: false, message: "Contratação não encontrada." };
  }
  if (c.status !== "contrato_assinado") {
    return {
      ok: false,
      message:
        "Só é possível efetivar depois que o contrato assinado for anexado.",
    };
  }

  // Validações críticas antes de criar colaborador
  if (!c.cpf) {
    return { ok: false, message: "CPF do candidato está vazio." };
  }
  if (!c.regional_id) {
    return { ok: false, message: "Regional da contratação não definida." };
  }

  // 1. INSERT colaborador
  const { data: colab, error: colErr } = await supabase
    .from("colaboradores")
    .insert({
      tenant_id: tenantId,
      nome: c.nome,
      email: c.email,
      telefone: c.telefone,
      tipo_contratacao: c.tipo_contratacao,
      cpf: c.cpf,
      cnpj: c.cnpj,
      razao_social: c.razao_social,
      pj_natureza: c.pj_natureza,
      rg: c.rg,
      funcao: c.cargo,
      nivel_id: c.nivel_id,
      // lider_id NÃO é gravado direto — a trigger sincroniza a partir de
      // `colaboradores_lideres` que escrevemos logo após este INSERT.
      data_nascimento: c.data_nascimento,
      // Proposta antiga tem área em texto livre: grava a da lista quando a
      // diferença é só acento ou caixa (decisão 330). A que não corresponde
      // a nenhuma fica vazia, e o cadastro cobra a área como pendência: o
      // colaborador nunca nasce com grafia fora da lista (21/12/2026).
      area: areaDaLista(c.area),
      data_admissao: c.data_admissao,
      status: "ativo",
      cep: c.cep,
      logradouro: c.logradouro,
      numero: c.numero,
      complemento: c.complemento,
      bairro: c.bairro,
      cidade: c.cidade,
      uf: c.uf,
      banco_codigo: c.banco_codigo,
      banco_nome: c.banco_nome,
      agencia: c.agencia,
      agencia_dv: c.agencia_dv,
      conta: c.conta,
      conta_dv: c.conta_dv,
      tipo_conta: c.tipo_conta,
      pix_tipo: c.pix_tipo,
      pix_chave: c.pix_chave,
      created_by: session.profile.id,
    })
    .select("id")
    .single();

  if (colErr) {
    console.error("[rh.contratacao.efetivar.colab]", colErr.message);
    return {
      ok: false,
      message: "Não foi possível criar o colaborador. " + colErr.message,
    };
  }
  const colaboradorId = colab.id;

  // 1a. Líder (contratação carrega 1 só). Grava na tabela N:N; a trigger
  //     sincroniza `colaboradores.lider_id` como cache do primeiro.
  if (c.lider_id) {
    const { error: liderErr } = await supabase
      .from("colaboradores_lideres")
      .insert({ colaborador_id: colaboradorId, lider_id: c.lider_id });
    if (liderErr) {
      console.error(
        "[rh.contratacao.efetivar.lider]",
        liderErr.message,
      );
      // Não derruba a efetivação — RH completa depois no drawer.
    }
  }

  // 2. Alocação vigente — usa hierarquia nova (itens) via alterarAlocacao.
  const alocResult = await alterarAlocacao(colaboradorId, {
    data_mudanca: c.data_admissao,
    motivo: "Alocação inicial (contratação efetivada)",
    itens: [
      {
        empresa_id: c.empresa_id,
        percentual_empresa: 100,
        usa_rateio_empresa: false,
        regionais: c.regional_id
          ? [{ regional_id: c.regional_id, percentual_regional: 100 }]
          : [],
      },
    ],
  });
  if (!alocResult.ok) {
    console.error("[rh.contratacao.efetivar.aloc]", alocResult.message);
    await service.from("colaboradores").delete().eq("id", colaboradorId);
    return { ok: false, message: "Falha ao criar a alocação inicial." };
  }

  // 3. Salário vigente
  const { error: salErr } = await supabase
    .from("colaboradores_salarios")
    .insert({
      tenant_id: tenantId,
      colaborador_id: colaboradorId,
      valor: c.salario_proposto,
      data_inicio: c.data_admissao,
      motivo: "Cadastro inicial (contratação efetivada)",
      created_by: session.profile.id,
    });
  if (salErr) {
    console.error("[rh.contratacao.efetivar.sal]", salErr.message);
    await service.from("colaboradores").delete().eq("id", colaboradorId);
    return { ok: false, message: "Falha ao criar o salário inicial." };
  }

  // 4. Fecha a contratação
  const { error: updErr } = await supabase
    .from("contratacoes")
    .update({
      status: "efetivada",
      efetivada_em: new Date().toISOString(),
      virou_colaborador_id: colaboradorId,
    })
    .eq("id", id)
    .eq("tenant_id", tenantId);
  if (updErr) {
    console.error("[rh.contratacao.efetivar.close]", updErr.message);
    // Não faz rollback aqui — o colaborador já existe e é o desejado;
    // o RH pode marcar manualmente depois se precisar.
    return {
      ok: false,
      message:
        "Colaborador criado, mas houve erro ao fechar a contratação. Verifique manualmente.",
    };
  }

  await logAuditEvent({
    acao: "contratacao.efetivada",
    tenantId,
    entidadeTipo: "contratacao",
    entidadeId: id,
    metadata: { colaborador_id: colaboradorId, nome: c.nome, cargo: c.cargo },
  });

  revalidatePath("/rh");
  revalidatePath("/rh/contratacoes");
  revalidatePath("/rh/colaboradores");
  revalidatePath(`/rh/contratacoes/${id}`);
  return { ok: true, id: colaboradorId };
}

/**
 * Marca uma contratação como `desistiu` (aceitou mas não assinou).
 * Motivo curto obrigatório.
 */
export async function marcarDesistiu(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.contratacoes.editar");
  if (!gate.ok) return gate;

  const parsed = motivoTextoSchema.safeParse({
    motivo: formData.get("motivo")?.toString() ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("contratacoes")
    .update({
      status: "desistiu",
      motivo_desistencia: parsed.data.motivo,
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .in("status", [
      "aceite_recebido",
      "dados_completos",
      "contrato_gerado",
      "contrato_assinado",
    ]);
  if (error) {
    console.error("[rh.contratacao.desistiu]", error.message);
    return { ok: false, message: "Não foi possível marcar como desistiu." };
  }

  await logAuditEvent({
    acao: "contratacao.desistiu",
    tenantId: session.activeTenant.id,
    entidadeTipo: "contratacao",
    entidadeId: id,
    metadata: { motivo: parsed.data.motivo },
  });

  revalidatePath("/rh/contratacoes");
  revalidatePath(`/rh/contratacoes/${id}`);
  return { ok: true, id };
}

/**
 * Marca a contratação como `recusada` (candidato disse não antes de
 * assinar — o RH pode marcar direto se, por exemplo, souber a recusa
 * por fora). O caminho normal é o candidato clicar "Recusar" na página
 * pública.
 */
export async function marcarRecusadaPeloRh(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.contratacoes.editar");
  if (!gate.ok) return gate;

  const parsed = motivoTextoSchema.safeParse({
    motivo: formData.get("motivo")?.toString() ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("contratacoes")
    .update({
      status: "recusada",
      motivo_recusa: parsed.data.motivo,
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .in("status", ["rascunho", "proposta_enviada"]);
  if (error) {
    console.error("[rh.contratacao.recusada_rh]", error.message);
    return { ok: false, message: "Não foi possível marcar como recusada." };
  }

  await logAuditEvent({
    acao: "contratacao.recusada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "contratacao",
    entidadeId: id,
    metadata: { motivo: parsed.data.motivo, marcada_pelo_rh: true },
  });

  revalidatePath("/rh/contratacoes");
  revalidatePath(`/rh/contratacoes/${id}`);
  return { ok: true, id };
}
