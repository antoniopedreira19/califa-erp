import { Wallet } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

function formatarMoeda(valor: number): string {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function CardTotalGeral({ valor }: { valor: number }) {
  return (
    <Card className="shadow-soft">
      <CardContent className="flex items-center justify-between gap-4 p-5">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Total a abater (mensal)
          </div>
          <div className="mt-1 text-3xl font-semibold tabular-nums text-foreground">
            {formatarMoeda(valor)}
          </div>
          <div className="mt-1 text-sm text-muted-foreground">
            soma dos valores cobrados pela operadora
          </div>
        </div>
        <div className="rounded-xl bg-california-red/10 p-3 text-california-red">
          <Wallet className="h-6 w-6" />
        </div>
      </CardContent>
    </Card>
  );
}
