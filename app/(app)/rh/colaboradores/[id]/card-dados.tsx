"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Power, PowerOff, User } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import type { Colaborador, Empresa, Nivel } from "@/lib/types";
import type { NivelPendencia } from "@/lib/rh/pendencias";
import { tipoContratacaoLabel } from "@/lib/types";
import {
  inativarColaborador,
  reativarColaborador,
} from "../actions";
import { EditarDadosDrawer } from "./editar-dados-drawer";
import { SeloPendencia } from "./selo-pendencia";

type Props = {
  colaborador: Colaborador & {
    nivel: Pick<Nivel, "id" | "codigo" | "descricao"> | null;
    lider: { id: string; nome: string } | null;
  };
  empresas: Pick<Empresa, "id" | "nome_fantasia">[];
  regionais: { id: string; nome: string; empresa_id: string }[];
  niveis: Pick<Nivel, "id" | "codigo" | "descricao">[];
  lideres: { id: string; nome: string }[];
  /** IDs dos profiles que são líderes atuais do colaborador (N:N). */
  lideresAtuais: string[];
  /** Sem a alçada de editar (Financeiro), o card é só leitura. */
  podeEditar: boolean;
  pendencia?: NivelPendencia;
};

const HOJE_ISO = () => new Date().toISOString().slice(0, 10);

/** Date → "YYYY-MM-DD" respeitando o timezone local. toISOString() daria
 *  UTC, o que pode trocar o dia em fusos negativos. */
function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

export function CardDados({ colaborador, niveis, lideres, lideresAtuais, podeEditar, pendencia }: Props) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [reativandoOpen, setReativandoOpen] = React.useState(false);
  const [inativarOpen, setInativarOpen] = React.useState(false);
  const [dataEncerramento, setDataEncerramento] = React.useState<string>(
    HOJE_ISO(),
  );
  const [erroInativar, setErroInativar] = React.useState<string | null>(null);

  // Reinicia o estado sempre que o dialog abre.
  React.useEffect(() => {
    if (inativarOpen) {
      setDataEncerramento(HOJE_ISO());
      setErroInativar(null);
    }
  }, [inativarOpen]);

  const dataAdmissao = colaborador.data_admissao;

  function validarData(d: string): string | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return "Data inválida.";
    if (d < dataAdmissao) {
      return `Data não pode ser anterior à admissão (${formatarData(dataAdmissao)}).`;
    }
    return null;
  }

  function confirmarInativar() {
    const erro = validarData(dataEncerramento);
    if (erro) {
      setErroInativar(erro);
      return;
    }
    setErroInativar(null);
    startTransition(async () => {
      const res = await inativarColaborador(colaborador.id, dataEncerramento);
      if (!res.ok) {
        setErroInativar(res.message);
        return;
      }
      const partes: string[] = [];
      if (res.resumo.folhas_canceladas > 0) {
        partes.push(
          `${res.resumo.folhas_canceladas} linha(s) de folha canceladas`,
        );
      }
      if (res.resumo.decimo_terceiro_linhas_deletadas > 0) {
        partes.push("13º do ano removido");
      }
      if (res.resumo.ferias_periodos_encerrados > 0) {
        partes.push(
          `${res.resumo.ferias_periodos_encerrados} período(s) de férias encerrado(s)`,
        );
      }
      if (res.resumo.ferias_lancamentos_cancelados > 0) {
        partes.push(
          `${res.resumo.ferias_lancamentos_cancelados} solicitação(ões) de férias cancelada(s)`,
        );
      }
      if (res.resumo.liderados_que_perderam_lider > 0) {
        partes.push(
          `${res.resumo.liderados_que_perderam_lider} liderado(s) agora sem este líder`,
        );
      }
      if (res.resumo.auth_banido) {
        partes.push("acesso ao sistema bloqueado");
      }
      if (res.resumo.rescisao_criada) {
        partes.push("rescisão criada em /rh/rescisões (rascunho)");
      }
      if (partes.length > 0) {
        alert(`Colaborador inativado.\n\n${partes.join("\n")}`);
      }
      setInativarOpen(false);
      router.refresh();
    });
  }

  function confirmarReativar() {
    startTransition(async () => {
      const res = await reativarColaborador(colaborador.id);
      if (!res.ok) {
        alert(res.message);
        return;
      }
      setReativandoOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-california-red/10 p-2">
            <User className="h-4 w-4 text-california-red" />
          </div>
          <h2 className="text-lg font-semibold">Dados do colaborador</h2>
          {pendencia && <SeloPendencia nivel={pendencia} />}
        </div>
        <div className="flex items-center gap-1">
          {podeEditar && (
            <EditarDadosDrawer
              colaborador={colaborador}
              niveis={niveis}
              lideres={lideres}
              lideresAtuais={lideresAtuais}
            />
          )}
          {podeEditar && (
            <button
              type="button"
              onClick={() =>
                colaborador.status === "ativo"
                  ? setInativarOpen(true)
                  : setReativandoOpen(true)
              }
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              {colaborador.status === "ativo" ? (
                <>
                  <PowerOff className="h-3.5 w-3.5" />
                  Inativar
                </>
              ) : (
                <>
                  <Power className="h-3.5 w-3.5" />
                  Reativar
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-x-8 gap-y-4 md:grid-cols-2">
        <Info label="Nome" value={<span className="uppercase">{colaborador.nome}</span>} />
        <Info
          label="Função"
          value={colaborador.funcao}
          hint={colaborador.nivel ? `Nível ${colaborador.nivel.codigo}` : null}
        />
        <Info label="Área" value={colaborador.area ?? "—"} />
        <Info
          label="Tipo de contratação"
          value={tipoContratacaoLabel(colaborador.tipo_contratacao)}
        />
        <Info label="CPF" value={formatarCpf(colaborador.cpf)} />
        {(colaborador.tipo_contratacao === "pj" ||
          colaborador.tipo_contratacao === "clt_recibo") && (
          <Info label="CNPJ" value={formatarCnpj(colaborador.cnpj)} />
        )}
        <Info label="E-mail" value={colaborador.email ?? "—"} />
        <Info label="Telefone" value={formatarTelefone(colaborador.telefone)} />
        <Info
          label="Líder direto"
          value={<span className="uppercase">{colaborador.lider?.nome ?? "—"}</span>}
        />
        <Info label="Admissão" value={formatarData(colaborador.data_admissao)} />
        <Info
          label="Encerramento"
          value={
            colaborador.data_encerramento
              ? formatarData(colaborador.data_encerramento)
              : "—"
          }
        />
      </div>

      <Dialog open={inativarOpen} onOpenChange={setInativarOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Inativar colaborador</DialogTitle>
            <DialogDescription>
              A data de desligamento alimenta o cálculo da rescisão
              (saldo de salário, avos de férias e 13º proporcional).
              Acesso ao sistema é bloqueado. Folhas em andamento, 13º
              não pago e férias não gozadas são encerrados. O histórico
              já pago é preservado.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-2">
            <div>
              <label
                htmlFor="data-encerramento"
                className="block text-xs font-medium uppercase tracking-wider text-muted-foreground mb-1.5"
              >
                Data de desligamento
              </label>
              <DatePicker
                id="data-encerramento"
                name="data_encerramento"
                value={dataEncerramento}
                onDateChange={(d) => {
                  setDataEncerramento(d ? toIso(d) : "");
                  setErroInativar(null);
                }}
                dateDisabled={(d) => toIso(d) < dataAdmissao}
                disabled={pending}
                placeholder="Selecione a data"
              />
              <p className="text-xs text-muted-foreground mt-1">
                A partir de {formatarData(dataAdmissao)} (admissão).
              </p>
            </div>

            {erroInativar && (
              <div className="rounded-lg border border-california-red/30 bg-california-red/5 p-2.5 text-xs text-california-red flex gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                {erroInativar}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setInativarOpen(false)}
              disabled={pending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={confirmarInativar}
              disabled={pending || !!validarData(dataEncerramento)}
              className="gap-1.5 bg-california-red hover:bg-california-red/90"
            >
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Inativar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {reativandoOpen && (
        <ConfirmDialog
          open={reativandoOpen}
          onOpenChange={setReativandoOpen}
          title="Reativar colaborador?"
          description="Colaborador volta ao quadro ativo e acesso ao sistema é restaurado. Lançamentos cancelados pela rescisão não voltam automaticamente."
          confirmLabel="Reativar"
          onConfirm={confirmarReativar}
          pending={pending}
        />
      )}
    </div>
  );
}

function Info({
  label,
  value,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string | null;
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm text-foreground">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function formatarData(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
}

function formatarCpf(cpf: string | null): string {
  if (!cpf) return "—";
  if (cpf.length !== 11) return cpf;
  return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
}

function formatarCnpj(cnpj: string | null): string {
  if (!cnpj) return "—";
  if (cnpj.length !== 14) return cnpj;
  return `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`;
}

function formatarTelefone(tel: string | null): string {
  if (!tel) return "—";
  if (tel.length === 11) {
    return `(${tel.slice(0, 2)}) ${tel.slice(2, 7)}-${tel.slice(7)}`;
  }
  if (tel.length === 10) {
    return `(${tel.slice(0, 2)}) ${tel.slice(2, 6)}-${tel.slice(6)}`;
  }
  return tel;
}
