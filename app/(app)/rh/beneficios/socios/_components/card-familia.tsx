import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { SociosFamiliaComBeneficiarios, SociosParentesco } from "@/lib/types";
import { BotaoAdicionarDependente } from "./botao-adicionar-dependente";

const PARENTESCO_LABEL: Record<SociosParentesco, string> = {
  titular: "Titular",
  conjuge: "Cônjuge",
  filho: "Filho(a)",
  outro: "Outro",
};

function formatarMoeda(valor: number): string {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatarCpf(cpf: string | null): string {
  if (!cpf) return "—";
  const digitos = cpf.replace(/\D/g, "");
  if (digitos.length !== 11) return cpf;
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}

function formatarData(iso: string | null): string {
  if (!iso) return "—";
  const [ano, mes, dia] = iso.split("T")[0].split("-");
  return `${dia}/${mes}/${ano}`;
}

export function CardFamilia({ familia }: { familia: SociosFamiliaComBeneficiarios }) {
  const badgeClass = familia.titular_eh_colaborador
    ? "bg-california-red/10 text-california-red"
    : "bg-muted text-muted-foreground";
  const badgeLabel = familia.titular_eh_colaborador ? "Sócio" : "Externa";

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between gap-4 border-b border-border bg-muted/30 py-3">
        <div className="flex items-center gap-3">
          <h3 className="text-base font-semibold text-foreground">{familia.titular_label}</h3>
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
          >
            {badgeLabel}
          </span>
        </div>
        <BotaoAdicionarDependente
          familiaId={familia.id}
          titularLabel={familia.titular_label}
        />
      </CardHeader>
      <CardContent className="p-0">
        <div className="relative overflow-x-auto">
          <table className="w-full table-fixed text-sm">
            <colgroup>
              <col className="w-[26%]" />
              <col className="w-[14%]" />
              <col className="w-[11%]" />
              <col className="w-[6%]" />
              <col className="w-[10%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-border bg-muted/20 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2 font-medium">Nome</th>
                <th className="px-3 py-2 font-medium">CPF</th>
                <th className="px-3 py-2 font-medium">Data nasc.</th>
                <th className="px-3 py-2 text-right font-medium">Idade</th>
                <th className="px-3 py-2 font-medium">Parentesco</th>
                <th className="px-3 py-2 font-medium">Início vig.</th>
                <th className="px-3 py-2 text-right font-medium">Prêmio</th>
                <th className="px-3 py-2 text-right font-medium">Valor cobrado</th>
              </tr>
            </thead>
            <tbody>
              {familia.beneficiarios.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-sm text-muted-foreground">
                    Família sem beneficiários cadastrados.
                  </td>
                </tr>
              )}
              {familia.beneficiarios.map((b) => (
                <tr key={b.id} className="border-b border-border/50 last:border-b-0">
                  <td className="truncate px-3 py-2 text-foreground">{b.nome}</td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">
                    {formatarCpf(b.cpf)}
                  </td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">
                    {formatarData(b.data_nascimento)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                    {b.idade}
                  </td>
                  <td className="px-3 py-2 text-foreground">{PARENTESCO_LABEL[b.parentesco]}</td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">
                    {formatarData(b.inicio_vigencia)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-foreground">
                    {b.premio_base !== null ? formatarMoeda(Number(b.premio_base)) : "—"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-foreground">
                    {b.valor_cobrado !== null ? formatarMoeda(Number(b.valor_cobrado)) : "—"}
                  </td>
                </tr>
              ))}
              {familia.beneficiarios.length > 0 && (
                <tr className="border-t border-border bg-muted/40 font-semibold">
                  <td className="px-3 py-2 text-foreground" colSpan={3}>
                    TOTAL DA FAMÍLIA
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-foreground">
                    {familia.qtde_pessoas}
                  </td>
                  <td className="px-3 py-2" colSpan={2}></td>
                  <td className="px-3 py-2 text-right tabular-nums text-foreground">
                    {formatarMoeda(familia.total_familia_premio)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-foreground">
                    {formatarMoeda(familia.total_familia_cobrado)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
