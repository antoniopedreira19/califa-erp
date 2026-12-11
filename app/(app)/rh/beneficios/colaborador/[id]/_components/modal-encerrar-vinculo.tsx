"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { AlertTriangle } from "lucide-react";
import { encerrarVinculo } from "@/lib/actions/beneficios/vinculos";

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const formatarData = (iso: string) => {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
};

function ultimoDiaDoMesAnterior(ano: number, mes: number): string {
  const d = new Date(ano, mes - 1, 0);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

export function ModalEncerrarVinculo({
  vinculoId,
  beneficioNome,
  dataInicio,
  open,
  onClose,
}: {
  vinculoId: string;
  beneficioNome: string;
  dataInicio: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const hoje = new Date();
  const anoAtual = hoje.getFullYear();
  const mesAtual = hoje.getMonth() + 1;

  const [ano, setAno] = useState(anoAtual);
  const [mes, setMes] = useState(mesAtual);
  const [erro, setErro] = useState<string | null>(null);

  const dataFimCalculada = ultimoDiaDoMesAnterior(ano, mes);
  const dataFimInvalida = dataFimCalculada < dataInicio;

  const anos = Array.from({ length: 5 }, (_, i) => anoAtual - 2 + i);

  function salvar() {
    setErro(null);
    if (dataFimInvalida) {
      setErro(
        `A data de encerramento (${formatarData(
          dataFimCalculada,
        )}) ficaria antes do início do vínculo (${formatarData(dataInicio)}). Escolha uma competência posterior.`,
      );
      return;
    }
    start(async () => {
      const res = await encerrarVinculo({
        vinculoId,
        dataFim: dataFimCalculada,
      });
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Encerrar vínculo — {beneficioNome}</DialogTitle>
          <DialogDescription>
            Escolha a partir de qual competência este vínculo deixa de contar.
            O desconto não aparece na folha dessa competência em diante.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">
              A partir de qual competência o vínculo deixa de contar?
            </label>
            <div className="flex gap-2">
              <Select
                value={String(mes)}
                onValueChange={(v) => setMes(Number(v))}
              >
                <SelectTrigger className="h-10 flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MESES.map((nome, i) => (
                    <SelectItem key={i + 1} value={String(i + 1)}>
                      {nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={String(ano)}
                onValueChange={(v) => setAno(Number(v))}
              >
                <SelectTrigger className="h-10 w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {anos.map((a) => (
                    <SelectItem key={a} value={String(a)}>
                      {a}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            O desconto{" "}
            <strong className="text-foreground">não aparece</strong> na folha de{" "}
            <strong className="text-foreground">
              {MESES[mes - 1]}/{ano}
            </strong>{" "}
            em diante. A data gravada no banco será{" "}
            <strong className="text-foreground">
              {formatarData(dataFimCalculada)}
            </strong>{" "}
            (último dia do mês anterior).
          </div>

          {erro && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>{erro}</div>
            </div>
          )}
        </div>

        <DialogFooter>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="rounded-md border border-border px-3 py-2 text-sm hover:bg-muted"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={salvar}
            disabled={pending || dataFimInvalida}
            className="rounded-md bg-california-red px-4 py-2 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50"
          >
            {pending ? "Encerrando…" : "Encerrar"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
