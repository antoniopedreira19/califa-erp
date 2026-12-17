"use client";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AREAS_COLABORADOR, areaEstaNaLista } from "@/lib/rh/areas";

const NONE_SENTINEL = "__none__";

/** Área do colaborador em lista fixa (decisão 330). Valor vazio = sem área. */
export function CampoArea({
  valor,
  onChange,
  valorGravado,
  erros,
}: {
  valor: string;
  onChange: (area: string) => void;
  /** O que está no banco. Grafia antiga, fora da lista, continua na lista
   *  desta pessoa até alguém trocar. */
  valorGravado: string | null;
  erros: string[] | undefined;
}) {
  const foraDaLista =
    valorGravado && !areaEstaNaLista(valorGravado) ? valorGravado : null;

  return (
    <div className="space-y-2">
      <Label htmlFor="area">Área</Label>
      <Select
        value={valor || NONE_SENTINEL}
        onValueChange={(v) => onChange(v === NONE_SENTINEL ? "" : v)}
      >
        <SelectTrigger id="area">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE_SENTINEL}>Não informada</SelectItem>
          {foraDaLista && (
            <SelectItem value={foraDaLista}>
              {foraDaLista} (fora da lista)
            </SelectItem>
          )}
          {AREAS_COLABORADOR.map((a) => (
            <SelectItem key={a} value={a}>
              {a}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {erros?.map((msg, i) => (
        <p key={i} className="text-xs text-california-red">
          {msg}
        </p>
      ))}
    </div>
  );
}
