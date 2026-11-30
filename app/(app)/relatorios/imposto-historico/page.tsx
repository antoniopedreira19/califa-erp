import { ReceiptText } from "lucide-react";
import type { ResultadoDoFechamento } from "@/lib/historico-financeiro/fechamento";
import { PaginaDoFechamento, colunasDaTabela } from "../_fechamento/pagina";
import { TabelaDoFechamento, type LinhaDaTabela } from "../_fechamento/tabela";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function linhasDoImposto(resultado: ResultadoDoFechamento): LinhaDaTabela[] {
  const valores = (chave: string) => resultado.linhas.find((l) => l.chave === chave)?.valores ?? resultado.colunas.map(() => 0);
  const rec = valores("REC");
  const imp = valores("IMP");
  const ben = valores("BEN");
  const pago = imp.map((v, i) => (Math.round(v * 100) + Math.round(ben[i] * 100)) / 100);
  const sobre = (v: number[]) => v.map((x, i) => (rec[i] ? -x / rec[i] : null));
  return [
    { chave: "REC", rotulo: "Faturamento", tipo: "linha", nivel: 0, valores: rec },
    { chave: "IMP", rotulo: "Imposto sem o benefício (teórico)", tipo: "linha", nivel: 0, valores: imp },
    { chave: "IMP%", rotulo: "% do faturamento", tipo: "linha", nivel: 1, percentual: true, valores: sobre(imp) },
    { chave: "BEN", rotulo: "Benefício tributário (ISS + PERSE)", tipo: "linha", nivel: 0, valores: ben },
    { chave: "PAGO", rotulo: "Imposto pago", tipo: "total", nivel: 0, valores: pago },
    { chave: "PAGO%", rotulo: "% do faturamento", tipo: "linha", nivel: 1, percentual: true, valores: sobre(pago) },
  ];
}

/**
 * O imposto e o benefício por regional do histórico (decisão 211,
 * 30/11/2026): o imposto teórico de cada regional, o benefício do ISS e do
 * PERSE e o imposto pago, com o percentual sobre o faturamento.
 */
export default function ImpostoEBeneficioPage({ searchParams }: Props) {
  return (
    <PaginaDoFechamento
      searchParams={searchParams}
      caminho="/relatorios/imposto-historico"
      titulo="Imposto e benefício por regional do histórico"
      descricao="O imposto teórico de cada regional, o benefício do ISS e do PERSE e o imposto pago."
      icone={ReceiptText}
      conteudo={({ resultado }) => ({
        tabela: <TabelaDoFechamento colunas={colunasDaTabela(resultado)} linhas={linhasDoImposto(resultado)} />,
        notas: [
          "O imposto teórico é o faturamento de cada job × a alíquota dele, com a divisão do job; na Hitlab, a alíquota de cada job na planilha; na Ventura, o imposto pago. O benefício é o teórico menos o imposto pago (Tipo CT) do trimestre, rateado pelo faturamento de cada regional. O imposto pago fecha com o custo tributário da DRE de cada empresa.",
          resultado.impostoDosProjetos !== 0 &&
            `${reais(-resultado.impostoDosProjetos)} do imposto pago é dos projetos proprietários e fica no relatório de projetos.`,
        ],
      })}
    />
  );
}
