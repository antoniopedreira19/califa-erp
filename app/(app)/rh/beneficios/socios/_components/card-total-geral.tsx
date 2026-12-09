import { Wallet } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

const MESES_LABEL = [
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

function formatarMoeda(valor: number): string {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function CardTotalGeral({
  valor,
  ano,
  mes,
}: {
  valor: number;
  ano: number;
  mes: number;
}) {
  const mesLabel = MESES_LABEL[mes - 1] ?? String(mes);
  return (
    <Card className="shadow-soft">
      <CardContent className="flex items-center justify-between gap-4 p-5">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Total a abater
          </div>
          <div className="mt-1 text-3xl font-semibold tabular-nums text-foreground">
            {formatarMoeda(valor)}
          </div>
          <div className="mt-1 text-sm text-muted-foreground">
            em {mesLabel}/{ano}
          </div>
        </div>
        <div className="rounded-xl bg-california-red/10 p-3 text-california-red">
          <Wallet className="h-6 w-6" />
        </div>
      </CardContent>
    </Card>
  );
}
