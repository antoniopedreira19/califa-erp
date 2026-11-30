import { FolderKanban } from "lucide-react";
import type { ResultadoDoFechamento } from "@/lib/historico-financeiro/fechamento";
import { PaginaDoFechamento } from "../_fechamento/pagina";
import { Valor } from "../_historico/filtros";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const divisaoEmTexto = (d: Readonly<Record<string, number>>) =>
  Object.entries(d).map(([r, p]) => `${r} ${Math.round(p * 100)}%`).join(" e ");
const CAMPOS = ["faturamento", "imposto", "custo", "beneficio", "resultado"] as const;

/** Um projeto por linha, com o trimestre, a divisão e o resultado; o total embaixo. */
function TabelaDeProjetos({ resultado }: { resultado: ResultadoDoFechamento }) {
  const { projetos } = resultado;
  if (!projetos.length) {
    return (
      <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
        Nenhum projeto proprietário no período.
      </div>
    );
  }
  const total = CAMPOS.map((c) => projetos.reduce((s, p) => s + Math.round(p[c] * 100), 0) / 100);
  return (
    <div className="relative overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
      <table className="w-full table-fixed text-sm" style={{ minWidth: 1400 }}>
        <colgroup>
          <col style={{ width: 330 }} />
          <col style={{ width: 150 }} />
          <col style={{ width: 70 }} />
          <col style={{ width: 170 }} />
          {CAMPOS.map((c) => (
            <col key={c} />
          ))}
        </colgroup>
        <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="px-4 py-3 text-left font-semibold">Projeto</th>
            <th className="px-4 py-3 text-left font-semibold">Empresa</th>
            <th className="px-4 py-3 text-left font-semibold">Tri</th>
            <th className="px-4 py-3 text-left font-semibold">Divisão</th>
            <th className="px-4 py-3 text-right font-semibold">Faturamento</th>
            <th className="px-4 py-3 text-right font-semibold">Imposto</th>
            <th className="px-4 py-3 text-right font-semibold">Custo operacional</th>
            <th className="px-4 py-3 text-right font-semibold">Benefício</th>
            <th className="px-4 py-3 text-right font-semibold">Resultado</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {projetos.map((p) => (
            <tr key={`${p.empresa}|${p.nome}|${p.trimestre}`}>
              <td className="px-4 py-2.5">
                {p.nome}
                {p.jobs > 1 && <span className="text-xs text-muted-foreground"> · {p.jobs} jobs</span>}
              </td>
              <td className="px-4 py-2.5">{p.empresa === "Agência California" ? "California" : p.empresa}</td>
              <td className="px-4 py-2.5">{p.trimestre}T</td>
              <td className="px-4 py-2.5 text-muted-foreground">{divisaoEmTexto(p.divisao)}</td>
              {CAMPOS.map((c) => (
                <td key={c} className="px-4 py-2.5 text-right font-mono">
                  <Valor valor={p[c]} />
                </td>
              ))}
            </tr>
          ))}
          <tr className="bg-muted/30 font-semibold">
            <td className="px-4 py-2.5" colSpan={4}>
              Total
            </td>
            {total.map((v, i) => (
              <td key={CAMPOS[i]} className="px-4 py-2.5 text-right font-mono">
                <Valor valor={v} />
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/**
 * Os projetos proprietários do histórico (decisão 211, 30/11/2026): a Copa e
 * os projetos da CCH, cada um com o faturamento, o imposto, o custo, a parte
 * do benefício do trimestre e a divisão do Fechamento.
 */
export default function ProjetosProprietariosPage({ searchParams }: Props) {
  return (
    <PaginaDoFechamento
      searchParams={searchParams}
      caminho="/relatorios/projetos-historico"
      titulo="Projetos proprietários do histórico"
      descricao="A Copa e os projetos da CCH: faturamento, imposto, custo, benefício e a divisão de cada trimestre."
      icone={FolderKanban}
      conteudo={({ resultado }) => ({
        tabela: <TabelaDeProjetos resultado={resultado} />,
        notas: [
          "Projeto proprietário é o job sem divisão com \"COPA\" (California) ou \"CMH\" (CCH) na coluna REGIONAL das abas Res. Jobs. A Copa é um projeto só; cada job da CCH é um projeto. A divisão é a do Fechamento: a Copa metade NE e metade SP; os da CCH na Doca, menos no 3T de 2026, na Agency. O imposto é o teórico, e o benefício é a parte do benefício do trimestre que cabe ao faturamento do projeto.",
        ],
      })}
    />
  );
}
