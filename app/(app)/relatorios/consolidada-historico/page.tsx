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
import { montarConsolidadaPlanoNovo, type ConsolidadaDoPlanoNovo, type NoDaConsolidadaNova } from "@/lib/historico-financeiro/consolidada-plano-novo";
import type { NoEmColunas } from "@/lib/historico-financeiro/no-em-colunas";
import { Aviso, Filtro, Filtros, Opcao, anosEntre, fimDoTrimestre } from "../_historico/filtros";
import { carregarDadosDoPlanoNovo, carregarSomasDaDre } from "../dre-historico/dados";
import { TabelaConsolidada, type LinhaDaTabelaConsolidada } from "./tabela-consolidada";
import { AbasDaDre, FiltroDoPlano, planoDoEndereco, tituloDaDre } from "../_dre/abas";
import { TabelaEmArvore } from "../_dre/tabela-em-arvore";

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
 *
 * Decisão 304, entrega 4: com `?plano=novo`, as mesmas empresas pela DRE do
 * plano de contas novo (cada linha é um tipo e abre nos subtipos).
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

  const plano = planoDoEndereco(params);

  const supabase = createClient();
  const [somas, doPlanoNovo] = await Promise.all([
    carregarSomasDaDre(supabase, session.activeTenant.id, ano, comPrevisoes),
    plano === "novo" ? carregarDadosDoPlanoNovo(supabase, session.activeTenant.id, ano, comPrevisoes) : Promise.resolve(null),
  ]);
  const cobertura = somas?.cobertura ?? null;
  const anos = cobertura ? anosEntre(cobertura.de, cobertura.ate) : [];
  const noHistorico = anos.includes(ano);
  const href = (a: number, p: string, prev = comPrevisoes, pl = plano) =>
    `/relatorios/consolidada-historico?ano=${a}&periodo=${p}${prev ? "&previsoes=1" : ""}${pl === "novo" ? "&plano=novo" : ""}`;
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
      <AbasDaDre aba="consolidada" filtros={{ ano, periodo: periodo.slug, previsoes: comPrevisoes, plano }} />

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
            <FiltroDoPlano plano={plano} href={(p) => href(ano, periodo.slug, comPrevisoes, p)} />
          </Filtros>

          {noHistorico && plano === "novo" && !doPlanoNovo ? (
            <Aviso>Não foi possível ler o plano de contas novo agora. Tente de novo em instantes, ou volte ao plano atual.</Aviso>
          ) : noHistorico ? (
            <ConteudoDoPeriodo
              ano={ano}
              trimestre={periodo.trimestre}
              cobertura={cobertura}
              comPrevisoes={comPrevisoes}
              previstas={somas.previstas}
              linhas={montarConsolidada(somas.porGrupo, somas.porJobs)}
              nova={doPlanoNovo ? montarConsolidadaPlanoNovo(doPlanoNovo.porSubcodigo, doPlanoNovo.plano, somas.porGrupo, somas.porJobs) : null}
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
  nova,
}: {
  ano: number;
  trimestre: number | null;
  cobertura: { de: string; ate: string };
  comPrevisoes: boolean;
  previstas: number;
  linhas: ReturnType<typeof montarConsolidada>;
  /** A consolidada pelo plano novo; nula no plano atual. */
  nova: ConsolidadaDoPlanoNovo | null;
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
      {nova ? (
        <TabelaEmArvore
          colunas={[...EMPRESAS_DA_CONSOLIDADA.map((e) => ({ chave: e, rotulo: COLUNA[e] ?? e })), { chave: "Total", rotulo: "Total", dica: "A soma das empresas, até o lucro líquido" }]}
          nos={noPeriodo(nova.nos, trimestre)}
          recolhido={{ chave: "ABAIXO", rotulo: "o que fica abaixo da DRE, até o reinvestimento no caixa" }}
        />
      ) : (
        <TabelaConsolidada empresas={EMPRESAS_DA_CONSOLIDADA.map((e) => COLUNA[e] ?? e)} linhas={doPeriodo} />
      )}
      <div className="space-y-1 text-xs text-muted-foreground">
        {nova && (
          <p>
            Plano novo, em validação: os mesmos lançamentos do plano atual, levados pelo de-para da planilha. Cada linha é um tipo e abre nos
            subtipos. O histórico não diz qual é o imposto, então o custo tributário fica só no total de Impostos sobre o faturamento, e IR e
            CSLL fica vazio. Benefícios fiscais e Depreciação e amortização ainda não têm valor nesta visão.
          </p>
        )}
        {nova && !nova.fecha && (
          <p className="font-semibold text-california-red">
            Atenção: o reinvestimento no caixa do plano novo não fechou com o do plano atual em alguma empresa. Não use estes números antes de
            conferir.
          </p>
        )}
        {nova && nova.semDePara.length > 0 && (
          <p>
            {nova.semDePara.length === 1 ? "Um código da planilha ainda não está" : `${nova.semDePara.length} códigos da planilha ainda não estão`} no
            de-para e {nova.semDePara.length === 1 ? "entrou" : "entraram"} só no total do tipo:{" "}
            {nova.semDePara.map((s) => `${s.grupo} · ${s.cod || "vazio"}`).join(", ")}.
          </p>
        )}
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

/** As linhas da consolidada nova no período escolhido: um valor por empresa e o total (vazio abaixo da DRE). */
function noPeriodo(nos: NoDaConsolidadaNova[], trimestre: number | null): NoEmColunas[] {
  return nos.map((n) => ({
    // "J-FIT" é a perda na California e o empréstimo na Hitlab: duas linhas, com o id de cada uma.
    chave: n.chave.startsWith("J-") ? n.id : n.chave,
    rotulo: n.rotulo,
    valores: [...n.empresas.map((e) => (e ? valorNoPeriodo(e, trimestre) : null)), n.total ? valorNoPeriodo(n.total, trimestre) : null],
    estilo: n.estilo,
    filhos: noPeriodo(n.filhos, trimestre),
    dica: n.dica,
    novo: n.novo,
    semAbertura: n.semAbertura,
  }));
}
