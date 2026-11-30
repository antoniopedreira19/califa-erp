import { Network } from "lucide-react";
import { PaginaDoFechamento, colunasDaTabela } from "../_fechamento/pagina";
import { TabelaDoFechamento } from "../_fechamento/tabela";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * A consolidada por regional do histórico (decisão 211, 30/11/2026): as
 * regionais da California e da CCH, a Hitlab e a Ventura lado a lado, com as
 * linhas do Resultado por regional e o total igual à DRE consolidada, como a
 * aba "DRE Califa + CCH + Hit + Vet" do Fechamento.
 */
export default function ConsolidadaPorRegionalPage({ searchParams }: Props) {
  return (
    <PaginaDoFechamento
      searchParams={searchParams}
      caminho="/relatorios/consolidada-regional-historico"
      titulo="Consolidada por regional do histórico"
      descricao="As regionais da California e da CCH, a Hitlab e a Ventura lado a lado, com o total igual à DRE consolidada."
      icone={Network}
      conteudo={({ resultado }) => ({
        tabela: (
          <TabelaDoFechamento
            colunas={colunasDaTabela(resultado)}
            linhas={resultado.linhas.map((l) => ({ chave: l.chave, rotulo: l.rotulo, tipo: l.tipo, nivel: l.nivel, valores: l.valores, dica: l.origem }))}
          />
        ),
        notas: [
          "O faturamento e o custo operacional se dividem pelas partes de cada job; o imposto é o teórico, e o benefício do ISS e do PERSE entra depois do lucro, como no Resultado por regional. A Hitlab e a Ventura não têm regional: cada uma é uma coluna, como no Fechamento. O Total fecha com a DRE consolidada no lucro após investimento.",
          "Na California, a despesa de marketing, a administrativa, a comercial, a receita financeira e os juros vão pelo percentual do ano, mesmo com regional, como o Fechamento. O imposto da Hitlab é a alíquota de cada job na planilha; o da Ventura, o imposto pago.",
          resultado.temProjetos &&
            "Os projetos proprietários (a Copa e os da CCH) ficam fora das linhas de cima e entram no bloco abaixo do resultado, divididos como o Fechamento.",
        ],
      })}
    />
  );
}
