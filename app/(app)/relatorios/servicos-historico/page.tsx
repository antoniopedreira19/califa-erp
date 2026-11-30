import { Tags } from "lucide-react";
import type { ResultadoDoFechamento } from "@/lib/historico-financeiro/fechamento";
import { PaginaDoFechamento, colunasDaTabela } from "../_fechamento/pagina";
import { TabelaDoFechamento, type LinhaDaTabela } from "../_fechamento/tabela";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const somar = (listas: number[][]) => listas[0]?.map((_, i) => listas.reduce((s, l) => s + Math.round(l[i] * 100), 0) / 100) ?? [];

/** As linhas: faturamento, imposto, custo e resultado de cada serviço, e a margem. */
function linhasPorServico(resultado: ResultadoDoFechamento): LinhaDaTabela[] {
  const sv = resultado.servicos;
  const vazio = resultado.colunas.map(() => 0);
  const resultadoDe = (s: (typeof sv)[number]) => somar([s.faturamento, s.imposto, s.custo]);
  const total = (f: (s: (typeof sv)[number]) => number[]) => (sv.length ? somar(sv.map(f)) : vazio);
  const linhas: LinhaDaTabela[] = [];
  const bloco = (chave: string, rotulo: string, tipo: "grupo" | "total", f: (s: (typeof sv)[number]) => number[]) => {
    linhas.push({ chave, rotulo, tipo, nivel: 0, valores: total(f) });
    sv.forEach((s) => linhas.push({ chave: `${chave}-${s.chave}`, rotulo: s.rotulo, tipo: "linha", nivel: 1, valores: f(s) }));
  };
  bloco("REC", "Faturamento", "grupo", (s) => s.faturamento);
  bloco("IMP", "Imposto sem o benefício", "grupo", (s) => s.imposto);
  bloco("CO", "Custo operacional", "grupo", (s) => s.custo);
  bloco("RO", "Resultado operacional", "total", resultadoDe);
  const margem = (fat: number[], res: number[]) => fat.map((f, i) => (f ? res[i] / f : null));
  linhas.push({ chave: "MG", rotulo: "Margem operacional", tipo: "grupo", nivel: 0, percentual: true, valores: margem(total((s) => s.faturamento), total(resultadoDe)) });
  sv.forEach((s) =>
    linhas.push({ chave: `MG-${s.chave}`, rotulo: s.rotulo, tipo: "linha", nivel: 1, percentual: true, valores: margem(s.faturamento, resultadoDe(s)) }),
  );
  return linhas;
}

/**
 * O faturamento por serviço do histórico (decisão 211, 30/11/2026):
 * faturamento, imposto sem o benefício, custo e resultado de Ativação/Conteúdo,
 * Mídia, Always On e Fee, por regional, como as linhas 133 a 155 da consolidada
 * do Fechamento.
 */
export default function FaturamentoPorServicoPage({ searchParams }: Props) {
  return (
    <PaginaDoFechamento
      searchParams={searchParams}
      caminho="/relatorios/servicos-historico"
      titulo="Faturamento por serviço do histórico"
      descricao="Faturamento, imposto sem o benefício, custo e resultado de Ativação/Conteúdo, Mídia, Always On e Fee, por regional."
      icone={Tags}
      conteudo={({ resultado }) => ({
        tabela: <TabelaDoFechamento colunas={colunasDaTabela(resultado)} linhas={linhasPorServico(resultado)} />,
        notas: [
          "O serviço é o da coluna SERV. das abas Res. Jobs: Ativação/Conteúdo (Atv/Cont e CONT), Mídia, Always On (AON) e Fee. O faturamento e o custo se dividem pelas partes de cada job; os projetos proprietários ficam de fora, como no Fechamento.",
          resultado.servicos.some((s) => s.chave === "SEM") &&
            "Sem serviço: o lançamento sem job, ou o job com outro texto na coluna SERV. (uma data, por exemplo).",
        ],
      })}
    />
  );
}
