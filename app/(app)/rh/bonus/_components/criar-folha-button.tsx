"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2, AlertCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { criarFolhaBonus } from "../actions";

const NOMES_MES = [
  { valor: 1, nome: "Janeiro" },
  { valor: 2, nome: "Fevereiro" },
  { valor: 3, nome: "Março" },
  { valor: 4, nome: "Abril" },
  { valor: 5, nome: "Maio" },
  { valor: 6, nome: "Junho" },
  { valor: 7, nome: "Julho" },
  { valor: 8, nome: "Agosto" },
  { valor: 9, nome: "Setembro" },
  { valor: 10, nome: "Outubro" },
  { valor: 11, nome: "Novembro" },
  { valor: 12, nome: "Dezembro" },
];

interface Props {
  anoSugerido: number;
  mesSugerido: number;
}

export function CriarFolhaButton({ anoSugerido, mesSugerido }: Props) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [ano, setAno] = React.useState<string>(String(anoSugerido));
  const [mes, setMes] = React.useState<string>(String(mesSugerido));
  const [nome, setNome] = React.useState<string>("");
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  async function handleCriar() {
    setErro(null);
    const anoNum = Number(ano);
    const mesNum = Number(mes);

    if (!Number.isInteger(anoNum) || anoNum < 2020 || anoNum > 2100) {
      setErro("Informe um ano entre 2020 e 2100.");
      return;
    }
    if (!Number.isInteger(mesNum) || mesNum < 1 || mesNum > 12) {
      setErro("Selecione um mês válido.");
      return;
    }

    setEnviando(true);
    const res = await criarFolhaBonus({
      competencia_ano: anoNum,
      competencia_mes: mesNum,
      nome: nome.trim() || undefined,
    });
    setEnviando(false);

    if (!res.ok) {
      setErro(res.message);
      return;
    }

    setOpen(false);
    router.push(`/rh/bonus/${res.id}`);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-california-red px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-california-red-hover hover:shadow-brand transition-all"
        >
          <Plus className="h-4 w-4" />
          Nova folha de bônus
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nova folha de bônus</DialogTitle>
          <DialogDescription>
            Crie uma folha de bônus por competência. Depois de criada, adicione
            os colaboradores e os valores diretamente na folha.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="bonus-ano">Ano</Label>
              <Input
                id="bonus-ano"
                type="number"
                min={2020}
                max={2100}
                value={ano}
                onChange={(e) => setAno(e.target.value)}
                disabled={enviando}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="bonus-mes">Competência</Label>
              <Select
                value={mes}
                onValueChange={setMes}
                disabled={enviando}
              >
                <SelectTrigger id="bonus-mes">
                  <SelectValue placeholder="Mês" />
                </SelectTrigger>
                <SelectContent>
                  {NOMES_MES.map((m) => (
                    <SelectItem key={m.valor} value={String(m.valor)}>
                      {m.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="bonus-nome">Nome (opcional)</Label>
            <Input
              id="bonus-nome"
              type="text"
              placeholder="Ex.: Bônus de desempenho Q4"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              disabled={enviando}
            />
          </div>

          {erro && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={enviando}
              className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleCriar}
              disabled={enviando}
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red/90 transition-colors disabled:opacity-50"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              Criar folha
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
