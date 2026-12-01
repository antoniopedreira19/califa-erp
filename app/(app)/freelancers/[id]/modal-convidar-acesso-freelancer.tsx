"use client";

import * as React from "react";
import { AlertCircle, Info, KeyRound } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { convidarAcessoFreelancer } from "./actions-acesso";

type Props = {
  freelancerId: string;
  emailInicial: string;
  onFechar: () => void;
  onSucesso: () => void;
};

export function ModalConvidarAcessoFreelancer({
  freelancerId,
  emailInicial,
  onFechar,
  onSucesso,
}: Props) {
  const [pending, startTransition] = React.useTransition();
  const [email, setEmail] = React.useState(emailInicial);
  const [erro, setErro] = React.useState<string | null>(null);

  const emailMudou =
    email.trim().toLowerCase() !== emailInicial.trim().toLowerCase();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    startTransition(async () => {
      const res = await convidarAcessoFreelancer({
        freelancer_id: freelancerId,
        email: email.trim(),
      });

      if (res.ok) {
        onSucesso();
        return;
      }

      setErro(res.message);
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-california-red" />
            Convidar freelancer
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {erro && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{erro}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="convite-email">Email do convite</Label>
            <Input
              id="convite-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="freela@exemplo.com"
              required
            />
            {emailMudou && (
              <p className="flex items-start gap-1.5 text-xs text-amber-700">
                <Info className="h-3 w-3 shrink-0 mt-0.5" />
                <span>
                  Esse email é diferente do cadastrado no freelancer. Ao enviar o
                  convite, o email do cadastro também será atualizado para
                  manter consistência.
                </span>
              </p>
            )}
          </div>

          <div className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground space-y-2">
            <p>
              O freelancer vai receber um email com link pra definir uma senha e
              entra no sistema com papel{" "}
              <strong className="text-foreground">Freelancer</strong>.
            </p>
            <p className="text-xs">
              Se o email já tiver conta como freelancer, o sistema só anexa o
              vínculo sem reenviar convite. Contas com outro papel (admin, RH,
              financeiro) não podem ser vinculadas a um registro de freelancer —
              peça pra um administrador.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={onFechar}
              disabled={pending}
              className="rounded-lg border border-border bg-white px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending || !email.trim()}
              className="rounded-lg bg-california-red px-3 py-1.5 text-sm font-medium text-white hover:bg-california-red/90 transition-colors disabled:opacity-50"
            >
              {pending ? "Enviando..." : "Enviar convite"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
