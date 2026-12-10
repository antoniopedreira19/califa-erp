"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { formatCpf } from "@/lib/utils";
import { criarBeneficiarioSocio } from "../actions";

type Props = {
  familiaId: string;
  titularLabel: string;
};

type FormState = {
  nome: string;
  cpf: string;
  data_nascimento: string;
  parentesco: "conjuge" | "filho" | "outro";
  inicio_vigencia: string;
  plano_nome: string;
  premio_base: string;
  valor_cobrado: string;
};

const PARENTESCOS: Array<{ value: FormState["parentesco"]; label: string }> = [
  { value: "filho", label: "Filho(a)" },
  { value: "conjuge", label: "Cônjuge" },
  { value: "outro", label: "Outro" },
];

const estadoInicial: FormState = {
  nome: "",
  cpf: "",
  data_nascimento: "",
  parentesco: "filho",
  inicio_vigencia: "",
  plano_nome: "",
  premio_base: "",
  valor_cobrado: "",
};

function parseMoeda(raw: string): number | null {
  if (!raw || raw.trim() === "") return null;
  // Aceita "1.975,32" ou "1975.32" ou "1975,32"
  const limpo = raw.trim().replace(/\./g, "").replace(",", ".");
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

export function BotaoAdicionarDependente({ familiaId, titularLabel }: Props) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState<FormState>(estadoInicial);
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  function fechar() {
    setOpen(false);
    setForm(estadoInicial);
    setErro(null);
    setEnviando(false);
  }

  function atualizar<K extends keyof FormState>(campo: K, valor: FormState[K]) {
    setForm((prev) => ({ ...prev, [campo]: valor }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    // Validação leve no cliente — a action revalida com Zod
    if (!form.nome.trim() || form.nome.trim().length < 2) {
      setErro("Informe o nome completo (mínimo 2 caracteres).");
      return;
    }
    if (!form.data_nascimento) {
      setErro("Data de nascimento é obrigatória.");
      return;
    }
    if (!form.inicio_vigencia) {
      setErro("Início de vigência é obrigatório.");
      return;
    }

    const premio = parseMoeda(form.premio_base);
    const valor = parseMoeda(form.valor_cobrado);

    if (form.premio_base.trim() !== "" && premio === null) {
      setErro("Prêmio inválido — use formato numérico (ex: 1975,32).");
      return;
    }
    if (form.valor_cobrado.trim() !== "" && valor === null) {
      setErro("Valor cobrado inválido — use formato numérico (ex: 1975,32).");
      return;
    }

    setEnviando(true);
    try {
      const res = await criarBeneficiarioSocio({
        familia_id: familiaId,
        nome: form.nome.trim(),
        cpf: form.cpf.trim(),
        data_nascimento: form.data_nascimento,
        parentesco: form.parentesco,
        inicio_vigencia: form.inicio_vigencia,
        plano_nome: form.plano_nome.trim() || undefined,
        premio_base: premio,
        valor_cobrado: valor,
      });

      if (res.ok) {
        fechar();
        router.refresh();
      } else {
        setErro(res.message);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-california-red/40 hover:text-california-red"
        aria-label={`Adicionar dependente em ${titularLabel}`}
      >
        <Plus className="h-3.5 w-3.5" />
        Dependente
      </button>

      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!o) fechar();
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Novo dependente</DialogTitle>
            <DialogDescription>
              Família de <span className="font-medium">{titularLabel}</span>
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Nome */}
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">
                Nome completo <span className="text-destructive">*</span>
              </label>
              <input
                type="text"
                value={form.nome}
                onChange={(e) => atualizar("nome", e.target.value)}
                maxLength={200}
                placeholder="Nome do dependente"
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20"
                autoFocus
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {/* CPF */}
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  CPF
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.cpf}
                  onChange={(e) => atualizar("cpf", formatCpf(e.target.value))}
                  placeholder="000.000.000-00"
                  className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20"
                />
              </div>

              {/* Parentesco */}
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Parentesco <span className="text-destructive">*</span>
                </label>
                <Select
                  value={form.parentesco}
                  onValueChange={(v) =>
                    atualizar("parentesco", v as FormState["parentesco"])
                  }
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PARENTESCOS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {/* Data nascimento */}
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Data de nascimento <span className="text-destructive">*</span>
                </label>
                <DatePicker
                  name="data_nascimento"
                  value={form.data_nascimento}
                  placeholder="dd/mm/aaaa"
                  comSeletorAnoMes
                  fromYear={1920}
                  toYear={new Date().getFullYear()}
                  dateDisabled={(d) => d > new Date()}
                  onDateChange={(d) =>
                    atualizar(
                      "data_nascimento",
                      d ? d.toISOString().slice(0, 10) : "",
                    )
                  }
                />
              </div>

              {/* Início de vigência */}
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Início da vigência <span className="text-destructive">*</span>
                </label>
                <DatePicker
                  name="inicio_vigencia"
                  value={form.inicio_vigencia}
                  placeholder="dd/mm/aaaa"
                  comSeletorAnoMes
                  fromYear={2020}
                  toYear={new Date().getFullYear() + 2}
                  onDateChange={(d) =>
                    atualizar(
                      "inicio_vigencia",
                      d ? d.toISOString().slice(0, 10) : "",
                    )
                  }
                />
              </div>
            </div>

            {/* Plano */}
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">
                Plano{" "}
                <span className="font-normal text-muted-foreground">(opcional)</span>
              </label>
              <input
                type="text"
                value={form.plano_nome}
                onChange={(e) => atualizar("plano_nome", e.target.value)}
                maxLength={200}
                placeholder="Ex: SulAmerica Especial"
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {/* Prêmio base */}
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Prêmio base{" "}
                  <span className="font-normal text-muted-foreground">(R$)</span>
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.premio_base}
                  onChange={(e) => atualizar("premio_base", e.target.value)}
                  placeholder="0,00"
                  className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-california-red/20"
                />
              </div>

              {/* Valor cobrado */}
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Valor cobrado{" "}
                  <span className="font-normal text-muted-foreground">(R$)</span>
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.valor_cobrado}
                  onChange={(e) => atualizar("valor_cobrado", e.target.value)}
                  placeholder="0,00"
                  className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-california-red/20"
                />
              </div>
            </div>

            {erro && (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {erro}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={fechar}
                className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted"
                disabled={enviando}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={enviando}
                className="rounded-md bg-california-red px-4 py-2 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {enviando ? "Salvando…" : "Adicionar dependente"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

