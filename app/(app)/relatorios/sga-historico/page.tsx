import { Building2 } from "lucide-react";
import type { ChaveDoSga, ResultadoDoFechamento } from "@/lib/historico-financeiro/fechamento";
import { PaginaDoFechamento, colunasDaTabela } from "../_fechamento/pagina";
import { TabelaDoFechamento, type LinhaDaTabela } from "../_fechamento/tabela";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const PROPRIO: [ChaveDoSga, string][] = [
  ["CFR", "Custo fixo"], ["DPR", "Despesa com pessoal"], ["DMP", "Despesa de marketing"], ["DAP", "Despesa administrativa"], ["DCP", "Despesa comercial"],
];
const RATEADO: [ChaveDoSga, string][] = [
  ["CFG", "Custo fixo"], ["DPG", "Despesa com pessoal"], ["DMG", "Despesa de marketing"], ["DAG", "Despesa administrativa"], ["DCG", "Despesa comercial"],
  ["DT", "Despesa trabalhista"],
];

function linhasDoSga(resultado: ResultadoDoFechamento): LinhaDaTabela[] {
  const somar = (chaves: [ChaveDoSga, string][]) =>
    resultado.colunas.map((_, i) => chaves.reduce((s, [c]) => s + Math.round(resultado.sga[c][i] * 100), 0) / 100);
  const proprio = somar(PROPRIO);
  const rateado = somar(RATEADO);
  const total = proprio.map((v, i) => (Math.round(v * 100) + Math.round(rateado[i] * 100)) / 100);
  const rec = resultado.linhas.find((l) => l.chave === "REC")?.valores ?? resultado.colunas.map(() => 0);
  return [
    { chave: "GFR", rotulo: "Gastos fixos da regional", tipo: "grupo", nivel: 0, valores: proprio },
    ...PROPRIO.map(([c, rotulo]): LinhaDaTabela => ({ chave: c, rotulo, tipo: "linha", nivel: 1, valores: resultado.sga[c] })),
    { chave: "GFG", rotulo: "Gastos fixos gerais (rateio)", tipo: "grupo", nivel: 0, valores: rateado },
    ...RATEADO.map(([c, rotulo]): LinhaDaTabela => ({ chave: c, rotulo, tipo: "linha", nivel: 1, valores: resultado.sga[c] })),
    { chave: "SGA", rotulo: "SG&A", tipo: "total", nivel: 0, valores: total },
    { chave: "SGA%", rotulo: "% do faturamento", tipo: "linha", nivel: 1, percentual: true, valores: total.map((v, i) => (rec[i] ? -v / rec[i] : null)) },
    { chave: "GFG%", rotulo: "Gerais no SG&A", tipo: "linha", nivel: 1, percentual: true, valores: rateado.map((v, i) => (total[i] ? v / total[i] : null)) },
  ];
}

/**
 * O SG&A por regional do histórico (decisão 211, 30/11/2026): os gastos fixos
 * próprios de cada regional e os gerais rateados, como as linhas 156 a 170 da
 * consolidada do Fechamento.
 */
export default function SgaPorRegionalPage({ searchParams }: Props) {
  return (
    <PaginaDoFechamento
      searchParams={searchParams}
      caminho="/relatorios/sga-historico"
      titulo="SG&A por regional do histórico"
      descricao="Custo fixo, pessoal, marketing, administrativa e comercial de cada regional, próprios e rateados."
      icone={Building2}
      conteudo={({ resultado }) => ({
        tabela: <TabelaDoFechamento colunas={colunasDaTabela(resultado)} linhas={linhasDoSga(resultado)} />,
        notas: [
          "Próprio é o lançamento com a regional na coluna Reg; rateado é o TD, pelo percentual do ano. Na California, o marketing, a administrativa e a comercial vão todos pelo percentual, como o Fechamento. A Hitlab e a Ventura não rateiam: tudo é delas.",
        ],
      })}
    />
  );
}
