"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Clock, CheckCircle2, UserX } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { AcessoColaborador } from "@/lib/auth/acesso-colaborador";
import {
  reenviarConviteFreelancer,
  desvincularAcessoFreelancer,
} from "./actions-acesso";
import { ModalConvidarAcessoFreelancer } from "./modal-convidar-acesso-freelancer";

/**
 * Card "Acesso ao sistema" do perfil do freelancer. Três estados:
 *   - sem_acesso: freela não tem user_id. Botão "Convidar" aparece se tem
 *     email cadastrado.
 *   - convite_pendente: user_id vinculado mas o freela ainda não logou
 *     (last_sign_in_at null). Mostra "Reenviar" + "Cancelar convite".
 *   - vinculado: já logou pelo menos uma vez. Mostra dados + "Desvincular".
 *
 * Difere do card do colaborador em dois pontos:
 *   1. Não tem botão "ou vincular a usuário existente" — a action do convite
 *      resolve sozinho o caso de email com profile existente (se é freelancer,
 *      vincula; se é outro papel, recusa).
 *   2. Não tem botão "Alterar papel" — role fica travada em "freelancer".
 *      Promoção pra outro papel é fluxo do /admin/usuarios.
 */

type Props = {
  freelancer: {
    id: string;
    nome_social: string;
    email: string | null;
    user_id: string | null;
  };
  acesso: AcessoColaborador | null;
  profileNome: string | null;
};

type EstadoAcesso = "sem_acesso" | "convite_pendente" | "vinculado";

function derivarEstado(
  user_id: string | null,
  acesso: AcessoColaborador | null,
): EstadoAcesso {
  if (!user_id) return "sem_acesso";
  if (acesso && !acesso.last_sign_in_at) return "convite_pendente";
  return "vinculado";
}

function fmtData(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function fmtDataHora(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return (
    d.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }) +
    " às " +
    d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
  );
}

export function CardAcessoFreelancer({
  freelancer,
  acesso,
  profileNome,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [modalConvidar, setModalConvidar] = React.useState(false);
  const [confirmandoDesvincular, setConfirmandoDesvincular] =
    React.useState(false);

  const estado = derivarEstado(freelancer.user_id, acesso);

  function handleReenviar() {
    startTransition(async () => {
      const res = await reenviarConviteFreelancer({
        freelancer_id: freelancer.id,
      });
      if (!res.ok) {
        alert(res.message);
        return;
      }
      router.refresh();
    });
  }

  function handleDesvincular() {
    startTransition(async () => {
      const res = await desvincularAcessoFreelancer({
        freelancer_id: freelancer.id,
      });
      if (!res.ok) {
        alert(res.message);
        return;
      }
      setConfirmandoDesvincular(false);
      router.refresh();
    });
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-california-red/10 p-2">
            <KeyRound className="h-4 w-4 text-california-red" />
          </div>
          <h2 className="text-lg font-semibold">Acesso ao sistema</h2>
        </div>
      </div>

      {estado === "sem_acesso" && (
        <EstadoSemAcesso
          emailFreelancer={freelancer.email}
          onConvidar={() => setModalConvidar(true)}
        />
      )}

      {estado === "convite_pendente" && acesso && (
        <EstadoConvitePendente
          email={acesso.auth_email}
          invitedAt={acesso.invited_at}
          onReenviar={handleReenviar}
          onCancelar={() => setConfirmandoDesvincular(true)}
          pending={pending}
        />
      )}

      {estado === "vinculado" && acesso && (
        <EstadoVinculado
          nome={profileNome ?? "—"}
          email={acesso.auth_email}
          firstSignIn={acesso.email_confirmed_at}
          lastSignIn={acesso.last_sign_in_at}
          onDesvincular={() => setConfirmandoDesvincular(true)}
          pending={pending}
        />
      )}

      {modalConvidar && (
        <ModalConvidarAcessoFreelancer
          freelancerId={freelancer.id}
          emailInicial={freelancer.email ?? ""}
          onFechar={() => setModalConvidar(false)}
          onSucesso={() => {
            setModalConvidar(false);
            router.refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={confirmandoDesvincular}
        onOpenChange={(o) => !o && setConfirmandoDesvincular(false)}
        title={
          estado === "convite_pendente"
            ? "Cancelar convite?"
            : "Desvincular usuário?"
        }
        description={
          estado === "convite_pendente"
            ? `O convite enviado para ${acesso?.auth_email ?? ""} será cancelado. O freelancer volta para "Sem acesso".`
            : `${freelancer.nome_social} vai perder o atalho entre este cadastro e a conta dele. O usuário continua existindo — só o vínculo é removido.`
        }
        variant="destructive"
        confirmLabel={
          estado === "convite_pendente" ? "Cancelar convite" : "Desvincular"
        }
        cancelLabel="Voltar"
        pending={pending}
        onConfirm={handleDesvincular}
      />
    </div>
  );
}

/* ---------------- Estado: sem acesso ---------------- */

function EstadoSemAcesso({
  emailFreelancer,
  onConvidar,
}: {
  emailFreelancer: string | null;
  onConvidar: () => void;
}) {
  const temEmail = !!emailFreelancer?.trim();
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Estado
        </p>
        <p className="mt-1 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            <UserX className="h-3 w-3" />
            Sem acesso
          </span>
        </p>
      </div>

      <p className="text-sm text-muted-foreground">
        Esse freelancer ainda não tem login no sistema. Envie um convite por
        email pra ele acompanhar o próprio contrato e solicitações pelo ERP.
      </p>

      {temEmail && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
            Email cadastrado
          </p>
          <p className="text-sm font-medium">{emailFreelancer}</p>
        </div>
      )}

      <div className="flex items-center gap-3 pt-2 flex-wrap">
        <button
          type="button"
          onClick={onConvidar}
          disabled={!temEmail}
          className="inline-flex items-center gap-2 rounded-lg bg-california-red px-3 py-1.5 text-sm font-medium text-white hover:bg-california-red/90 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
        >
          <KeyRound className="h-3.5 w-3.5" />
          Convidar
        </button>
      </div>

      {!temEmail && (
        <p className="text-xs text-amber-700">
          Esse freelancer não tem email cadastrado. Edite os dados antes de
          convidar.
        </p>
      )}
    </div>
  );
}

/* ---------------- Estado: convite pendente ---------------- */

function EstadoConvitePendente({
  email,
  invitedAt,
  onReenviar,
  onCancelar,
  pending,
}: {
  email: string | null;
  invitedAt: string | null;
  onReenviar: () => void;
  onCancelar: () => void;
  pending: boolean;
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Estado
        </p>
        <p className="mt-1 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
            <Clock className="h-3 w-3" />
            Convite pendente
          </span>
        </p>
      </div>

      <p className="text-sm text-muted-foreground">
        Convite enviado em{" "}
        <strong className="text-foreground">{fmtData(invitedAt)}</strong> para{" "}
        <strong className="text-foreground">{email ?? "—"}</strong>. Aguardando
        o freelancer definir a senha.
      </p>

      <div className="flex items-center gap-2 pt-2">
        <button
          type="button"
          onClick={onReenviar}
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-white px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
        >
          Reenviar convite
        </button>
        <button
          type="button"
          onClick={onCancelar}
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50"
        >
          Cancelar convite
        </button>
      </div>
    </div>
  );
}

/* ---------------- Estado: vinculado ---------------- */

function EstadoVinculado({
  nome,
  email,
  firstSignIn,
  lastSignIn,
  onDesvincular,
  pending,
}: {
  nome: string;
  email: string | null;
  firstSignIn: string | null;
  lastSignIn: string | null;
  onDesvincular: () => void;
  pending: boolean;
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Estado
        </p>
        <p className="mt-1 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-3 w-3" />
            Vinculado
          </span>
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Usuário
          </p>
          <p className="mt-1 text-sm font-medium">{nome}</p>
          <p className="text-xs text-muted-foreground">{email ?? "—"}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Papel
          </p>
          <p className="mt-1 text-sm font-medium">Freelancer</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Primeiro acesso
          </p>
          <p className="mt-1 text-sm">{fmtData(firstSignIn)}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Último acesso
          </p>
          <p className="mt-1 text-sm">{fmtDataHora(lastSignIn)}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 pt-2">
        <button
          type="button"
          onClick={onDesvincular}
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50"
        >
          Desvincular
        </button>
      </div>
    </div>
  );
}
