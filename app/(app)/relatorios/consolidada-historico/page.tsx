import Link from "next/link";
import { redirect } from "next/navigation";
import { Layers } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { formatDiaBr } from "@/lib/formatar-data-hora";
import { EMPRESAS_DA_CONSOLIDADA, montarConsolidada, valorNoPeriodo } from "@/lib/historico-financeiro/consolidada";
import { Aviso, Filtro, Filtros, Opcao, anosEntre, fimDoTrimestre } from "../_historico/filtros";
import { carregarSomasDaDre } from "../dre-historico/dados";
import { TabelaConsolidada, type LinhaDaTabelaConsolidada } from "./tabela-consolidada";
import { AbasDaDre, tituloDaDre } from "../_dre/abas";

export const dynamic = "force-dynamic";

const PERIODOS: readonly { slug: string; rotulo: string; trimestre: number | null }[] = [
  { slug: "ano", rotulo: "Ano", trimestre: null },
  { slug: "1", rotulo: "1º tri", trimestre: 1 },
  { slug: "2", rotulo: "2º tri", trimestre: 2 },
  { slug: "3", rotulo: "3º tri", trimestre: 3 },
  { slug: "4", rotulo: "4º tri", trimestre: 4 },
];

/** O nome da empresa no cabeçalho da coluna. */
const COLUNA: Record<string, string> = { "Agência California": "California" };

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * A DRE consolidada do histórico (decisão 211): as DREs do histórico das
 * quatro empresas lado a lado, com o total até o lucro líquido, como a
 * consolidada do Fechamento (aba "DRE Califa + CCH + Hit + Vet", linha 187).
 * Lê as mesmas somas da DRE do histórico. Só admin e financeiro, como o
 * histórico.
 */
export default async function ConsolidadaDoHistoricoPage({ searchParams }: Props) {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    redirect("/home?reason=sem_permissao_financeira");
  }
  const params = await searchParams;
  const periodo = PERIODOS.find((p) => p.slug === params.periodo) ?? PERIODOS[0];
  const anoPedido = typeof params.ano === "string" ? Number(params.ano) : NaN;
  // Sem ano na URL, o ano passado: o último inteiro no histórico.
  const ano = Number.isInteger(anoPedido) ? anoPedido : Number(hojeEmSaoPauloIso().slice(0, 4)) - 1;
  // Com previsões: soma também o que a planilha prevê e ainda não aconteceu, como o Fechamento (decisão 232).
  const comPrevisoes = params.previsoes === "1";

  const somas = await carregarSomasDaDre(createClient(), session.activeTenant.id, ano, comPrevisoes);
  const cobertura = somas?.cobertura ?? null;
  const anos = cobertura ? anosEntre(cobertura.de, cobertura.ate) : [];
  const noHistorico = anos.includes(ano);
  const href = (a: number, p: string, prev = comPrevisoes) =>
    `/relatorios/consolidada-historico?ano=${a}&periodo=${p}${prev ? "&previsoes=1" : ""}`;
  const titulo = tituloDaDre(noHistorico ? ano : null, periodo.trimestre);

  return (
    <div className="space-y-6">
      <BotaoVoltar reserva="/relatorios" />
      <PageHeader
        eyebrow="RELATÓRIOS"
        title={titulo}
        description="As DREs do histórico da California, da CCH, da Hitlab e da Ventura lado a lado, com o total até o lucro líquido. Só leitura."
        icon={Layers}
      />
      <AbasDaDre aba="consolidada" filtros={{ ano, periodo: periodo.slug, previsoes: comPrevisoes }} />

      {!somas ? (
        <Aviso>Não foi possível ler o histórico agora. Tente de novo em instantes.</Aviso>
      ) : !cobertura ? (
        <Aviso>
          Nenhuma carga do histórico está ativa.{" "}
          <Link href="/financeiro/cadastros/historico" prefetch={false} className="font-semibold text-california-red hover:underline">
            Ver as cargas
          </Link>
        </Aviso>
      ) : (
        <>
          <Filtros>
            <Filtro rotulo="Ano">
              {anos.map((a) => (
                <Opcao key={a} href={href(a, periodo.slug)} ativa={a === ano}>
                  {a}
                </Opcao>
              ))}
            </Filtro>
            <Filtro rotulo="Período">
              {PERIODOS.map((p) => (
                <Opcao key={p.slug} href={href(noHistorico ? ano : anos[anos.length - 1], p.slug)} ativa={p.slug === periodo.slug}>
                  {p.rotulo}
                </Opcao>
              ))}
            </Filtro>
            <Filtro rotulo="Mostrar">
              <Opcao href={href(ano, periodo.slug, false)} ativa={!comPrevisoes}>
                Só realizado
              </Opcao>
              <Opcao href={href(ano, periodo.slug, true)} ativa={comPrevisoes}>
                Com previsões
              </Opcao>
            </Filtro>
          </Filtros>

          {noHistorico ? (
            <ConteudoDoPeriodo
              ano={ano}
              trimestre={periodo.trimestre}
              cobertura={cobertura}
              comPrevisoes={comPrevisoes}
              previstas={somas.previstas}
              linhas={montarConsolidada(somas.porGrupo, somas.porJobs)}
            />
          ) : (
            <Aviso>
              O histórico carregado vai de {formatDiaBr(cobertura.de)} a {formatDiaBr(cobertura.ate)}. Escolha um ano acima.
            </Aviso>
          )}
        </>
      )}
    </div>
  );
}

function ConteudoDoPeriodo({
  ano,
  trimestre,
  cobertura,
  comPrevisoes,
  previstas,
  linhas,
}: {
  ano: number;
  trimestre: number | null;
  cobertura: { de: string; ate: string };
  comPrevisoes: boolean;
  previstas: number;
  linhas: ReturnType<typeof montarConsolidada>;
}) {
  const doPeriodo: LinhaDaTabelaConsolidada[] = linhas.map((l) => ({
    id: l.id,
    rotulo: l.rotulo,
    subtotal: l.subtotal,
    abaixoDoLucro: l.abaixoDoLucro,
    empresas: l.empresas.map((e) => (e ? { valor: valorNoPeriodo(e, trimestre), origem: e.origem } : null)),
    total: l.total ? valorNoPeriodo(l.total, trimestre) : null,
  }));
  const fim = formatDiaBr(cobertura.ate);
  const depoisDoHistorico = fimDoTrimestre(ano, trimestre ?? 4) > cobertura.ate;
  return (
    <section className="space-y-3" aria-label={`DRE consolidada ${ano}`}>
      <TabelaConsolidada empresas={EMPRESAS_DA_CONSOLIDADA.map((e) => COLUNA[e] ?? e)} linhas={doPeriodo} />
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>
          Cada coluna é a DRE do histórico da empresa, e o total soma as quatro até o lucro líquido, o corte da consolidada do
          Fechamento (&quot;Lucro líquido após investimentos&quot;). Abaixo do lucro líquido, cada empresa segue até o
          reinvestimento no caixa, sem total: o empréstimo de uma empresa à outra repete o resultado da outra, e a soma contaria
          o mesmo dinheiro duas vezes.{" "}
          {comPrevisoes
            ? `Com as previsões da planilha que ainda não aconteceram (${previstas.toLocaleString("pt-BR")} com competência em ${ano}), como o Fechamento soma.`
            : `As previsões entram só depois de ligadas ao banco${previstas > 0 ? `; ${previstas.toLocaleString("pt-BR")} com competência em ${ano} ainda não aconteceram` : ""}.`}
        </p>
        {depoisDoHistorico && <p>O período termina depois de {fim}: só o que a planilha lançou até lá.</p>}
        {String(ano) === cobertura.de.slice(0, 4) && (
          <p>
            O histórico começa em {formatDiaBr(cobertura.de)}: o que foi recebido ou pago antes, com competência de {ano}, não
            entra.
          </p>
        )}
      </div>
    </section>
  );
}
