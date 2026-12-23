import { Inbox, LifeBuoy } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listarChamados } from "@/lib/data/chamados";
import { PageHeader } from "@/components/ui/page-header";
import { ChamadosList } from "./chamados-list";

export const dynamic = "force-dynamic";

/**
 * Suporte (decisão 352): a fila geral para o administrador; "Meus
 * chamados" para os outros papéis. O papel Colaborador nem chega aqui (o
 * layout o mantém no Perfil).
 */
export default async function SuportePage({
  searchParams,
}: {
  searchParams: { chamado?: string };
}) {
  const session = await requireSession();
  const ehSuporte = session.activeRole === "administrador";
  const supabase = createClient();
  const chamados = await listarChamados(supabase, session.activeTenant.id, {
    soDoUsuario: ehSuporte ? null : session.profile.id,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SUPORTE"
        icon={ehSuporte ? Inbox : LifeBuoy}
        title={ehSuporte ? "Fila de suporte" : "Meus chamados"}
        description={
          ehSuporte
            ? "Chamados do time: dúvidas, erros, ajustes e acessos."
            : "Acompanhe o que você abriu e responda ao suporte. Para abrir um chamado, use o botão Ajuda."
        }
      />
      <ChamadosList
        chamados={chamados}
        ehSuporte={ehSuporte}
        usuarioId={session.profile.id}
        chamadoInicial={searchParams.chamado ?? null}
      />
    </div>
  );
}
