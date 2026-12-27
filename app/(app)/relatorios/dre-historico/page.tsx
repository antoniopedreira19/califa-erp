import Link from "next/link";
import { redirect } from "next/navigation";
import { ScrollText } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { AbasDaDre, tituloDaDre } from "../_dre/abas";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { formatDiaBr } from "@/lib/formatar-data-hora";
import { montarDre, type EmpresaDaDre } from "@/lib/historico-financeiro/dre";
import { montarDrePlanoNovo, type DreDoPlanoNovo } from "@/lib/historico-financeiro/dre-plano-novo";
import { Aviso, Filtro, Filtros, Opcao, anosEntre, fimDoTrimestre } from "../_historico/filtros";
import { carregarDadosDoPlanoNovo, carregarSomasDaDre } from "./dados";
import { TabelaDre } from "./tabela-dre";
import { TabelaDreNova } from "./tabela-dre-nova";

export const dynamic = "force-dynamic";

/** As empresas da DRE, pela ordem da planilha, com o endereço de cada uma. */
const EMPRESAS: readonly { slug: string; empresa: EmpresaDaDre }[] = [
  { slug: "california", empresa: "Agência California" },
  { slug: "cch", empresa: "CCH" },
  { slug: "hitlab", empresa: "Hitlab" },
  { slug: "ventura", empresa: "Ventura" },
];

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * A DRE do histórico (decisão 211, A4): a DRE por competência de cada empresa,
 * refeita dos lançamentos da planilha financeira que estão nas cargas ativas
 * do histórico. Só admin e financeiro, como o histórico.
 *
 * Decisão 304, entrega 3: o seletor "Plano de contas" mostra os mesmos
 * lançamentos pelo plano novo (`?plano=novo`). Sem ele, a tela é a de sempre,
 * e nada do plano novo é lido.
 */
export default async function DreDoHistoricoPage({ searchParams }: Props) {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    redirect("/home?reason=sem_permissao_financeira");
  }
  const params = await searchParams;
  const { slug, empresa } = EMPRESAS.find((e) => e.slug === params.empresa) ?? EMPRESAS[0];
  const anoPedido = typeof params.ano === "string" ? Number(params.ano) : NaN;
  // Sem ano na URL, o ano passado: o último inteiro no histórico.
  const ano = Number.isInteger(anoPedido) ? anoPedido : Number(hojeEmSaoPauloIso().slice(0, 4)) - 1;
  // Com previsões: soma também o que a planilha prevê e ainda não aconteceu (decisão 232).
  const comPrevisoes = params.previsoes === "1";

  const noPlanoNovo = params.plano === "novo";

  const supabase = createClient();
  const [somas, doPlanoNovo] = await Promise.all([
    carregarSomasDaDre(supabase, session.activeTenant.id, ano, comPrevisoes),
    noPlanoNovo ? carregarDadosDoPlanoNovo(supabase, session.activeTenant.id, ano, comPrevisoes) : Promise.resolve(null),
  ]);
  const cobertura = somas?.cobertura ?? null;
  const anos = cobertura ? anosEntre(cobertura.de, cobertura.ate) : [];
  const noHistorico = anos.includes(ano);
  // O período não muda esta tabela (ela mostra os quatro trimestres), mas segue no endereço para as outras abas da DRE.
  const periodo = typeof params.periodo === "string" && ["ano", "1", "2", "3", "4"].includes(params.periodo) ? params.periodo : "ano";
  const href = (e: string, a: number, p = comPrevisoes, novo = noPlanoNovo) =>
    `/relatorios/dre-historico?empresa=${e}&ano=${a}&periodo=${periodo}${p ? "&previsoes=1" : ""}${novo ? "&plano=novo" : ""}`;
  const linhasDeHoje = somas ? montarDre(empresa, somas.porGrupo, somas.porJobs) : [];

  return (
    <div className="space-y-6">
      <BotaoVoltar reserva="/relatorios" />
      <PageHeader
        eyebrow="RELATÓRIOS"
        title={tituloDaDre(noHistorico ? ano : null, null)}
        description="DRE por competência de cada empresa, refeita dos lançamentos da planilha financeira. Só leitura."
        icon={ScrollText}
      />
      <AbasDaDre aba="empresa" filtros={{ ano, periodo, previsoes: comPrevisoes }} />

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
            <Filtro rotulo="Empresa">
              {EMPRESAS.map((e) => (
                <Opcao key={e.slug} href={href(e.slug, noHistorico ? ano : anos[anos.length - 1])} ativa={e.slug === slug}>
                  {e.empresa}
                </Opcao>
              ))}
            </Filtro>
            <Filtro rotulo="Ano">
              {anos.map((a) => (
                <Opcao key={a} href={href(slug, a)} ativa={a === ano}>
                  {a}
                </Opcao>
              ))}
            </Filtro>
            <Filtro rotulo="Mostrar">
              <Opcao href={href(slug, ano, false)} ativa={!comPrevisoes}>
                Só realizado
              </Opcao>
              <Opcao href={href(slug, ano, true)} ativa={comPrevisoes}>
                Com previsões
              </Opcao>
            </Filtro>
            <Filtro rotulo="Plano de contas">
              <Opcao href={href(slug, ano, comPrevisoes, false)} ativa={!noPlanoNovo}>
                Atual
              </Opcao>
              <Opcao href={href(slug, ano, comPrevisoes, true)} ativa={noPlanoNovo}>
                Novo (em validação)
              </Opcao>
            </Filtro>
          </Filtros>

          {!noHistorico ? (
            <Aviso>
              O histórico carregado vai de {formatDiaBr(cobertura.de)} a {formatDiaBr(cobertura.ate)}. Escolha um ano acima.
            </Aviso>
          ) : noPlanoNovo && !doPlanoNovo ? (
            <Aviso>Não foi possível ler o plano de contas novo agora. Tente de novo em instantes, ou volte ao plano atual.</Aviso>
          ) : (
            <ConteudoDoAno
              empresa={empresa}
              ano={ano}
              cobertura={cobertura}
              comPrevisoes={comPrevisoes}
              previstas={somas.previstas}
              linhas={linhasDeHoje}
              nova={doPlanoNovo ? montarDrePlanoNovo(empresa, doPlanoNovo.porSubcodigo, doPlanoNovo.plano, linhasDeHoje) : null}
            />
          )}
        </>
      )}
    </div>
  );
}

function ConteudoDoAno({
  empresa,
  ano,
  cobertura,
  comPrevisoes,
  previstas,
  linhas,
  nova,
}: {
  empresa: EmpresaDaDre;
  ano: number;
  cobertura: { de: string; ate: string };
  comPrevisoes: boolean;
  previstas: number;
  linhas: ReturnType<typeof montarDre>;
  /** A DRE pelo plano novo; nula no plano atual. */
  nova: DreDoPlanoNovo | null;
}) {
  const depoisDoHistorico = [1, 2, 3, 4].map((t) => fimDoTrimestre(ano, t) > cobertura.ate) as [boolean, boolean, boolean, boolean];
  const fim = formatDiaBr(cobertura.ate);
  return (
    <section className="space-y-3" aria-label={`DRE ${empresa} ${ano}`}>
      {nova ? (
        <TabelaDreNova nos={nova.nos} conferencia={nova.conferencia} fecha={nova.fecha} depoisDoHistorico={depoisDoHistorico} fimDoHistorico={fim} />
      ) : (
        <TabelaDre linhas={linhas} depoisDoHistorico={depoisDoHistorico} fimDoHistorico={fim} />
      )}
      <div className="space-y-1 text-xs text-muted-foreground">
        {nova && (
          <p>
            Plano novo, em validação: os mesmos lançamentos do plano atual, levados pelo de-para da planilha. Cada linha é um tipo e abre nos
            subtipos. O histórico não diz qual é o imposto, então o custo tributário fica só no total de Impostos sobre o faturamento, e IR e
            CSLL fica vazio. Benefícios fiscais e Depreciação e amortização ainda não têm valor.
          </p>
        )}
        {nova && !nova.fecha && (
          <p className="font-semibold text-california-red">
            Atenção: o reinvestimento no caixa do plano novo não fechou com o do plano atual. Não use estes números antes de conferir.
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
          Lançamentos do histórico de {formatDiaBr(cobertura.de)} a {fim}, numa regra só por linha: receita é crédito −
          débito; custo e despesa, débito − crédito.{" "}
          {comPrevisoes
            ? `Com as previsões da planilha que ainda não aconteceram (${previstas.toLocaleString("pt-BR")} com competência em ${ano}), como a DRE da planilha soma.`
            : `As previsões entram só depois de ligadas ao banco${previstas > 0 ? `; ${previstas.toLocaleString("pt-BR")} com competência em ${ano} ainda não aconteceram` : ""}.`}
        </p>
        {depoisDoHistorico.some(Boolean) && <p>* Trimestre que termina depois de {fim}: só o que a planilha lançou até lá.</p>}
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
