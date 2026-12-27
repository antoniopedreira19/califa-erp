import { Network } from "lucide-react";
import { PaginaDoFechamento, colunasDaTabela } from "../_fechamento/pagina";
import { TabelaDoFechamento } from "../_fechamento/tabela";
import { TabelaEmArvore } from "../_dre/tabela-em-arvore";
import { montarFechamentoPlanoNovo } from "@/lib/historico-financeiro/regional-plano-novo";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * A consolidada por regional do histórico (decisão 211, 30/11/2026): as
 * regionais da California e da CCH, a Hitlab e a Ventura lado a lado, com as
 * linhas do Resultado por regional e o total igual à DRE consolidada, como a
 * aba "DRE Califa + CCH + Hit + Vet" do Fechamento.
 *
 * Decisão 304, entrega 4: com `?plano=novo`, as mesmas colunas com as linhas
 * reagrupadas nos tipos do plano de contas novo.
 */
export default function ConsolidadaPorRegionalPage({ searchParams }: Props) {
  return (
    <PaginaDoFechamento
      searchParams={searchParams}
      caminho="/relatorios/consolidada-regional-historico"
      detalhe="resultado"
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
      noPlanoNovo={({ ano, trimestre, porGrupo, porJobs, rateio, dados }) => {
        const nova = montarFechamentoPlanoNovo(ano, trimestre, porGrupo, porJobs, rateio, dados.remanejos, dados.tipos);
        return {
          tabela: <TabelaEmArvore colunas={colunasDaTabela(nova.hoje)} nos={nova.nos} />,
          notas: [
            "Plano novo, em validação: as mesmas linhas do plano atual, com a mesma divisão por regional, reagrupadas nos tipos. O benefício sobe para logo depois do imposto, a bonificação entra em pessoal, os juros e a tarifa bancária vão para o resultado financeiro, e o que foi lançado num grupo com o código de outro segue o código. O faturamento, o custo operacional e o imposto não mudam de linha.",
            nova.fecha ? (
              "O lucro após investimento de cada coluna é o mesmo do plano atual."
            ) : (
              <span className="font-semibold text-california-red">
                Atenção: o lucro após investimento do plano novo não fechou com o do plano atual. Não use estes números antes de conferir.
              </span>
            ),
            "A Hitlab e a Ventura não têm regional: cada uma é uma coluna, como no Fechamento. O imposto da Hitlab é a alíquota de cada job na planilha; o da Ventura, o imposto pago.",
          ],
        };
      }}
    />
  );
}
