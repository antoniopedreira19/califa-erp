"use server";

import { requireSession } from "@/lib/auth/session";
import { logDpsRead } from "../actions";
import { gerarPdfDps } from "./gerar-pdf-dps";

// ---------------------------------------------------------------------------
// Guard RH
// ---------------------------------------------------------------------------

function assertRh(
  role: string,
): { ok: false; message: string } | null {
  if (role !== "administrador" && role !== "rh") {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Server action pública
// ---------------------------------------------------------------------------

type BaixarPdfResult =
  | { ok: true; filename: string; bytes: string }
  | { ok: false; message: string };

/**
 * Gera o PDF da DPS de uma solicitação e devolve os bytes em base64.
 * Requer perfil RH ou administrador.
 * Registra `beneficio_solicitacao_dps.lida` via `logDpsRead`.
 */
export async function baixarPdfDps(
  solicitacaoId: string,
): Promise<BaixarPdfResult> {
  const session = await requireSession();

  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const tenantId = session.activeTenant.id;

  try {
    const bytes = await gerarPdfDps(solicitacaoId, tenantId);

    // Gerar PDF conta como leitura — audit silencioso (nunca falha a ação)
    await logDpsRead(solicitacaoId, tenantId);

    const bytesBase64 = Buffer.from(bytes).toString("base64");

    return {
      ok: true,
      filename: `dps-solicitacao-${solicitacaoId.slice(0, 8)}.pdf`,
      bytes: bytesBase64,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error ? err.message : "Erro ao gerar PDF da DPS.",
    };
  }
}
