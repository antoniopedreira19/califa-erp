"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { createServiceClient } from "@/lib/supabase/server";
import {
  verificarEstadoEmailNoTenant,
  enviarConviteNovoUsuario,
  garantirMembershipTenant,
} from "@/lib/auth/convidar";

/**
 * Acesso ao ERP para freelancer — espelha o fluxo de /rh/colaboradores
 * (lib/auth/convidar.ts + rh/colaboradores/actions-acesso.ts) mas com três
 * diferenças deliberadas:
 *
 * 1. Role é SEMPRE 'freelancer'. Nunca aceita como parâmetro. Impede que
 *    RH (ou um bug de UI) convide um freela como admin/rh/financeiro.
 * 2. Não existe "vincular existente" com busca livre — o fluxo é só
 *    "Convidar", e o convite trata sozinho o caso de email já ter profile
 *    (se já é freelancer no tenant, só anexa user_id; se é outro papel,
 *    recusa com mensagem clara). Essa simplificação está documentada em
 *    docs/modulos/freelancers/40-acesso-ao-erp.md.
 * 3. Não existe "Alterar papel" — role é travada em 'freelancer'. Promover
 *    um freela a admin/rh/etc. é fluxo do /admin/usuarios.
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Result =
  | { ok: true; message?: string }
  | { ok: false; message: string };

type ConvidarResult =
  | { ok: true; cenario: "convite_enviado" | "vinculado_ja_existia"; message: string }
  | { ok: false; message: string };

function resolveOrigin(): string {
  const h = headers();
  const forwardedHost = h.get("x-forwarded-host");
  const host = forwardedHost ?? h.get("host");
  const proto =
    h.get("x-forwarded-proto") ??
    (host && host.startsWith("localhost") ? "http" : "https");
  if (!host) {
    return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  }
  return `${proto}://${host}`;
}

async function carregarFreelancerEValidarGate(opts: {
  freelancerId: string;
}): Promise<
  | {
      ok: true;
      session: Awaited<ReturnType<typeof requireSession>>;
      tenantId: string;
      freelancer: {
        id: string;
        nome_social: string;
        email: string | null;
        user_id: string | null;
        tenant_id: string;
      };
    }
  | { ok: false; message: string }
> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "freelancers.acessos.editar");
  if (!gate.ok) {
    return { ok: false, message: gate.message };
  }

  const service = createServiceClient();
  const { data: freela, error } = await service
    .from("freelancers")
    .select("id, nome_social, email, user_id, tenant_id")
    .eq("id", opts.freelancerId)
    .maybeSingle();

  if (error || !freela) {
    return { ok: false, message: "Freelancer não encontrado." };
  }

  if (freela.tenant_id !== session.activeTenant.id) {
    return { ok: false, message: "Freelancer não pertence a este tenant." };
  }

  return {
    ok: true,
    session,
    tenantId: session.activeTenant.id,
    freelancer: {
      id: freela.id as string,
      nome_social: freela.nome_social as string,
      email: (freela.email as string | null) ?? null,
      user_id: (freela.user_id as string | null) ?? null,
      tenant_id: freela.tenant_id as string,
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Convidar acesso
// ---------------------------------------------------------------------------

/**
 * Fluxo único de "dar acesso ao ERP" pro freela.
 *
 * 1. Valida gate `freelancers.acessos.editar` + carrega freela.
 * 2. Confere user_id IS NULL (idempotência — não convida de novo quem já
 *    tem acesso).
 * 3. Verifica estado do email no tenant via verificarEstadoEmailNoTenant:
 *    - Sem profile: envia convite + cria membership (role='freelancer') +
 *      atualiza freelancers.user_id. Cenário: "convite_enviado".
 *    - Com profile, role === 'freelancer' (ou sem membership no tenant):
 *      só anexa user_id — o profile já existe, não precisa reconvidar.
 *      garantirMembershipTenant preserva role existente. Se não é membro,
 *      vira membro como 'freelancer'. Cenário: "vinculado_ja_existia".
 *    - Com profile e role diferente: RECUSA. É o guard que protege de RH
 *      acidentalmente vincular admin/rh/financeiro a um registro de freela.
 * 4. Sincroniza freelancers.email se o email do convite difere do cadastrado.
 * 5. Audit event.
 */
export async function convidarAcessoFreelancer(input: {
  freelancer_id: string;
  email: string;
}): Promise<ConvidarResult> {
  const emailParsed = z
    .string()
    .trim()
    .toLowerCase()
    .email("Email inválido.")
    .safeParse(input.email);
  if (!emailParsed.success) {
    return {
      ok: false,
      message: emailParsed.error.errors[0]?.message ?? "Email inválido.",
    };
  }
  const emailNorm = emailParsed.data;

  const ctx = await carregarFreelancerEValidarGate({
    freelancerId: input.freelancer_id,
  });
  if (!ctx.ok) return ctx;

  const { session, tenantId, freelancer } = ctx;

  if (freelancer.user_id) {
    return {
      ok: false,
      message: "Esse freelancer já tem acesso ao sistema.",
    };
  }

  const service = createServiceClient();

  // Verifica estado do email no tenant.
  const check = await verificarEstadoEmailNoTenant(emailNorm, tenantId);
  if (!check.ok) {
    return { ok: false, message: check.mensagem };
  }

  // Guard: se já existe profile com role diferente de 'freelancer',
  // recusa. Preserva separação admin/rh/financeiro vs. freelancer.
  if (
    check.estado.tipo === "com_profile" &&
    check.estado.role !== null &&
    check.estado.role !== "freelancer"
  ) {
    return {
      ok: false,
      message:
        `O email ${emailNorm} já tem conta no sistema com outro papel ` +
        `(${check.estado.role}). Fale com um administrador se precisar ` +
        `vincular este usuário ao freelancer.`,
    };
  }

  // Cenário A: email tem profile (role freelancer ou sem membership).
  // Só anexa user_id e garante membership. Não manda convite.
  if (check.estado.tipo === "com_profile") {
    const profileId = check.estado.profile_id;

    const membership = await garantirMembershipTenant({
      userId: profileId,
      tenantId,
      role: "freelancer",
    });
    if (!membership.ok) {
      return { ok: false, message: membership.mensagem };
    }

    // Atualiza freelancer: user_id + email (se mudou)
    const update: Record<string, unknown> = { user_id: profileId };
    if (emailNorm !== (freelancer.email ?? "").toLowerCase()) {
      update.email = emailNorm;
    }
    const { error: updErr } = await service
      .from("freelancers")
      .update(update)
      .eq("id", freelancer.id);

    if (updErr) {
      console.error("[convidarAcessoFreelancer.update-ja-existia]", updErr.message);
      return {
        ok: false,
        message: "Falha ao vincular o usuário existente ao freelancer.",
      };
    }

    await logAuditEvent({
      acao: "freelancer.acesso_vinculado_existente",
      tenantId,
      entidadeTipo: "freelancer",
      entidadeId: freelancer.id,
      metadata: {
        email: emailNorm,
        user_id: profileId,
        role_final: membership.role_final,
        role_preservada: membership.role_preservada,
        actor_user_id: session.profile.id,
      },
    });

    revalidatePath(`/freelancers/${freelancer.id}`);
    revalidatePath("/freelancers/lista");

    return {
      ok: true,
      cenario: "vinculado_ja_existia",
      message: `Usuário já existia no sistema — vinculamos a este freelancer sem enviar novo convite.`,
    };
  }

  // Cenário B: email livre. Envia convite novo.
  const origin = resolveOrigin();
  const redirectTo = `${origin}/api/auth/callback?next=/definir-senha`;

  const envio = await enviarConviteNovoUsuario({
    email: emailNorm,
    nome: freelancer.nome_social,
    redirectTo,
    tenantId,
  });

  if (!envio.ok) {
    return { ok: false, message: envio.mensagem };
  }

  const membership = await garantirMembershipTenant({
    userId: envio.profile_id,
    tenantId,
    role: "freelancer",
  });
  if (!membership.ok) {
    return { ok: false, message: membership.mensagem };
  }

  const update: Record<string, unknown> = { user_id: envio.profile_id };
  if (emailNorm !== (freelancer.email ?? "").toLowerCase()) {
    update.email = emailNorm;
  }
  const { error: updErr } = await service
    .from("freelancers")
    .update(update)
    .eq("id", freelancer.id);

  if (updErr) {
    console.error("[convidarAcessoFreelancer.update-novo]", updErr.message);
    return {
      ok: false,
      message:
        "Convite enviado, mas falhamos ao vincular ao freelancer. Avise o dev.",
    };
  }

  await logAuditEvent({
    acao: "freelancer.convite_enviado",
    tenantId,
    entidadeTipo: "freelancer",
    entidadeId: freelancer.id,
    metadata: {
      email: emailNorm,
      user_id: envio.profile_id,
      role: "freelancer",
      actor_user_id: session.profile.id,
    },
  });

  revalidatePath(`/freelancers/${freelancer.id}`);
  revalidatePath("/freelancers/lista");

  return {
    ok: true,
    cenario: "convite_enviado",
    message: `Convite enviado para ${emailNorm}.`,
  };
}

// ---------------------------------------------------------------------------
// 2. Reenviar convite
// ---------------------------------------------------------------------------

export async function reenviarConviteFreelancer(input: {
  freelancer_id: string;
}): Promise<Result> {
  const ctx = await carregarFreelancerEValidarGate({
    freelancerId: input.freelancer_id,
  });
  if (!ctx.ok) return ctx;

  const { session, tenantId, freelancer } = ctx;

  if (!freelancer.user_id) {
    return {
      ok: false,
      message: "Freelancer não tem usuário vinculado.",
    };
  }

  const service = createServiceClient();
  const { data: userInfo, error: getErr } = await service.auth.admin.getUserById(
    freelancer.user_id,
  );

  if (getErr || !userInfo?.user?.email) {
    return { ok: false, message: "Usuário não encontrado." };
  }

  if (userInfo.user.last_sign_in_at) {
    return {
      ok: false,
      message: "Esse usuário já ativou a conta — não é preciso reenviar.",
    };
  }

  const origin = resolveOrigin();
  const redirectTo = `${origin}/api/auth/callback?next=/definir-senha`;

  const { error: inviteErr } = await service.auth.admin.inviteUserByEmail(
    userInfo.user.email,
    { redirectTo },
  );

  if (inviteErr) {
    const msg = inviteErr.message.toLowerCase();
    if (msg.includes("rate") || msg.includes("too many")) {
      return {
        ok: false,
        message: "Aguarde alguns segundos antes de reenviar.",
      };
    }
    console.error("[reenviarConviteFreelancer]", inviteErr.message);
    return { ok: false, message: "Não foi possível reenviar o convite." };
  }

  await logAuditEvent({
    acao: "freelancer.convite_enviado",
    tenantId,
    entidadeTipo: "freelancer",
    entidadeId: freelancer.id,
    metadata: {
      reenvio: true,
      email: userInfo.user.email,
      actor_user_id: session.profile.id,
    },
  });

  revalidatePath(`/freelancers/${freelancer.id}`);
  return { ok: true, message: "Convite reenviado." };
}

// ---------------------------------------------------------------------------
// 3. Desvincular (zera user_id, mantém profile + membership)
// ---------------------------------------------------------------------------

/**
 * Remove o vínculo entre o registro de freelancer e o auth.users. O profile
 * continua existindo e o membership no tenant também — o freela só perde o
 * atalho "esse login = esse freela". Pra realmente tirar o acesso ao ERP,
 * admin usa /admin/usuarios (inativar membership).
 */
export async function desvincularAcessoFreelancer(input: {
  freelancer_id: string;
}): Promise<Result> {
  const ctx = await carregarFreelancerEValidarGate({
    freelancerId: input.freelancer_id,
  });
  if (!ctx.ok) return ctx;

  const { session, tenantId, freelancer } = ctx;

  if (!freelancer.user_id) {
    return { ok: true, message: "Freelancer já estava sem vínculo." };
  }

  const service = createServiceClient();
  const { error: updErr } = await service
    .from("freelancers")
    .update({ user_id: null })
    .eq("id", freelancer.id);

  if (updErr) {
    console.error("[desvincularAcessoFreelancer]", updErr.message);
    return { ok: false, message: "Falha ao desvincular." };
  }

  await logAuditEvent({
    acao: "freelancer.acesso_desvinculado",
    tenantId,
    entidadeTipo: "freelancer",
    entidadeId: freelancer.id,
    metadata: {
      user_id_removido: freelancer.user_id,
      actor_user_id: session.profile.id,
    },
  });

  revalidatePath(`/freelancers/${freelancer.id}`);
  revalidatePath("/freelancers/lista");
  return { ok: true, message: "Vínculo removido." };
}
