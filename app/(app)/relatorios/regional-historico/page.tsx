import Link from "next/link";
import { redirect } from "next/navigation";
import { MapPinned } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { formatDiaBr } from "@/lib/formatar-data-hora";
import { descricaoDosProjetos, montarRegional, type EmpresaDoRegional } from "@/lib/historico-financeiro/regional";
import { montarRegionalPlanoNovo } from "@/lib/historico-financeiro/regional-plano-novo";
import { Aviso, Filtro, Filtros, Opcao, anosEntre, fimDoTrimestre } from "../_historico/filtros";
import { carregarSomasDoRegional } from "./dados";
import { RateioDaEmpresa, TabelaRegional } from "./tabela-regional";
import { AbasDaDre, FiltroDoPlano, hrefDaDre, planoDoEndereco, tituloDaDre } from "../_dre/abas";
import { carregarDadosDaRegionalNoPlanoNovo, type DadosDaRegionalNoPlanoNovo } from "../_dre/dados-plano-novo";
import { TabelaEmArvore } from "../_dre/tabela-em-arvore";

export const dynamic = "force-dynamic";

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** As empresas com rateio por regional, com o endereço de cada uma. */
const EMPRESAS: readonly { slug: string; empresa: EmpresaDoRegional }[] = [
  { slug: "california", empresa: "Agência California" },
  { slug: "cch", empresa: "CCH" },
];
const PERIODOS: readonly { slug: string; rotulo: string; trimestre: number | null }[] = [
  { slug: "ano", rotulo: "Ano", trimestre: null },
  { slug: "1", rotulo: "1º tri", trimestre: 1 },
  { slug: "2", rotulo: "2º tri", trimestre: 2 },
  { slug: "3", rotulo: "3º tri", trimestre: 3 },
  { slug: "4", rotulo: "4º tri", trimestre: 4 },
];

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * O resultado por regional do histórico (decisão 211, A4): as linhas das abas
 * Gerencial da planilha por regional, refeitas dos lançamentos das cargas
 * ativas, com o TD rateado pelo percentual do ano. Só admin e financeiro,
 * como o histórico.
 *
 * Decisão 304, entrega 4: com `?plano=novo`, as mesmas linhas reagrupadas nos
 * tipos do plano de contas novo.
 */
export default async function RegionalDoHistoricoPage({ searchParams }: Props) {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    redirect("/home?reason=sem_permissao_financeira");
  }
  const params = await searchParams;
  const { slug, empresa } = EMPRESAS.find((e) => e.slug === params.empresa) ?? EMPRESAS[0];
  const periodo = PERIODOS.find((p) => p.slug === params.periodo) ?? PERIODOS[0];
  const anoPedido = typeof params.ano === "string" ? Number(params.ano) : NaN;
  // Sem ano na URL, o ano passado: o último inteiro no histórico.
  const ano = Number.isInteger(anoPedido) ? anoPedido : Number(hojeEmSaoPauloIso().slice(0, 4)) - 1;
  // Com previsões: soma também o que a planilha prevê e ainda não aconteceu, como a DRE (decisão 232).
  const comPrevisoes = params.previsoes === "1";

  const plano = planoDoEndereco(params);

  const supabase = createClient();
  const [somas, doPlanoNovo] = await Promise.all([
    carregarSomasDoRegional(supabase, session.activeTenant.id, ano, comPrevisoes),
    plano === "novo" ? carregarDadosDaRegionalNoPlanoNovo(supabase, session.activeTenant.id, ano, comPrevisoes) : Promise.resolve(null),
  ]);
  const cobertura = somas?.cobertura ?? null;
  const anos = cobertura ? anosEntre(cobertura.de, cobertura.ate) : [];
  const noHistorico = anos.includes(ano);
  const href = (e: string, a: number, p: string, prev = comPrevisoes, pl = plano) =>
    `/relatorios/regional-historico?empresa=${e}&ano=${a}&periodo=${p}${prev ? "&previsoes=1" : ""}${pl === "novo" ? "&plano=novo" : ""}`;
  const titulo = tituloDaDre(noHistorico ? ano : null, periodo.trimestre);
  const filtrosDaDre = { ano, periodo: periodo.slug, previsoes: comPrevisoes, plano };

  return (
    <div className="space-y-6">
      <BotaoVoltar reserva="/relatorios" />
      <PageHeader
        eyebrow="RELATÓRIOS"
        title={titulo}
        description="A DRE regional da planilha refeita dos lançamentos do histórico: o faturamento e o custo pela divisão de cada job, o imposto teórico com o benefício do ISS e do PERSE, e o TD pelo percentual do ano. Só leitura."
        icon={MapPinned}
      />
      <AbasDaDre aba="regional" detalhe="resultado" filtros={filtrosDaDre} />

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
              {/* Todas: as empresas lado a lado, na consolidada por regional (DRE › Por regional). */}
              <Opcao href={hrefDaDre("/relatorios/consolidada-regional-historico", filtrosDaDre)} ativa={false}>
                Todas
              </Opcao>
              {EMPRESAS.map((e) => (
                <Opcao key={e.slug} href={href(e.slug, noHistorico ? ano : anos[anos.length - 1], periodo.slug)} ativa={e.slug === slug}>
                  {e.empresa}
                </Opcao>
              ))}
            </Filtro>
            <Filtro rotulo="Ano">
              {anos.map((a) => (
                <Opcao key={a} href={href(slug, a, periodo.slug)} ativa={a === ano}>
                  {a}
                </Opcao>
              ))}
            </Filtro>
            <Filtro rotulo="Período">
              {PERIODOS.map((p) => (
                <Opcao key={p.slug} href={href(slug, noHistorico ? ano : anos[anos.length - 1], p.slug)} ativa={p.slug === periodo.slug}>
                  {p.rotulo}
                </Opcao>
              ))}
            </Filtro>
            <Filtro rotulo="Mostrar">
              <Opcao href={href(slug, ano, periodo.slug, false)} ativa={!comPrevisoes}>
                Só realizado
              </Opcao>
              <Opcao href={href(slug, ano, periodo.slug, true)} ativa={comPrevisoes}>
                Com previsões
              </Opcao>
            </Filtro>
            <FiltroDoPlano plano={plano} href={(p) => href(slug, ano, periodo.slug, comPrevisoes, p)} />
          </Filtros>

          {noHistorico && plano === "novo" && !doPlanoNovo ? (
            <Aviso>Não foi possível ler o plano de contas novo agora. Tente de novo em instantes, ou volte ao plano atual.</Aviso>
          ) : noHistorico ? (
            <ConteudoDoPeriodo
              empresa={empresa}
              ano={ano}
              trimestre={periodo.trimestre}
              cobertura={cobertura}
              comPrevisoes={comPrevisoes}
              somas={somas}
              doPlanoNovo={doPlanoNovo}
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
  empresa,
  ano,
  trimestre,
  cobertura,
  comPrevisoes,
  somas,
  doPlanoNovo,
}: {
  empresa: EmpresaDoRegional;
  ano: number;
  trimestre: number | null;
  cobertura: { de: string; ate: string };
  comPrevisoes: boolean;
  somas: NonNullable<Awaited<ReturnType<typeof carregarSomasDoRegional>>>;
  /** O que o plano novo lê a mais; nulo no plano atual. */
  doPlanoNovo: DadosDaRegionalNoPlanoNovo | null;
}) {
  const rateio = somas.rateio.filter((r) => r.empresa === empresa);
  const nova = doPlanoNovo
    ? montarRegionalPlanoNovo(empresa, ano, trimestre, somas.porGrupo, somas.porJobs, rateio, doPlanoNovo.remanejos, doPlanoNovo.tipos)
    : null;
  const resultado = nova?.hoje ?? montarRegional(empresa, ano, trimestre, somas.porGrupo, somas.porJobs, rateio);
  const fim = formatDiaBr(cobertura.ate);
  const depoisDoHistorico = fimDoTrimestre(ano, trimestre ?? 4) > cobertura.ate;
  return (
    <section className="space-y-3" aria-label={`Resultado por regional ${empresa} ${ano}`}>
      <RateioDaEmpresa rateio={rateio} ano={ano} colunas={resultado.colunas} />
      {nova ? (
        <TabelaEmArvore colunas={nova.colunas.map((c) => ({ chave: c, rotulo: c }))} nos={nova.nos} />
      ) : (
        <TabelaRegional resultado={resultado} />
      )}
      <div className="space-y-1 text-xs text-muted-foreground">
        {nova && <NotasDoPlanoNovo fecha={nova.fecha} />}
        <p>
          O faturamento e o custo operacional se dividem pelas partes de cada job nas abas Res. Jobs. O imposto é o teórico,
          pela alíquota do job; o benefício do ISS e do PERSE (o teórico menos o imposto pago) entra depois do lucro, rateado
          pelo faturamento de cada regional no trimestre. Os demais lançamentos entram na regional deles; o TD, pelo percentual
          do ano da planilha; o que não tem regional fica em &quot;Sem regional&quot;.
          {empresa === "Agência California" &&
            " Na California, a despesa de marketing, a administrativa, a comercial, a receita financeira e os juros vão todos pelo percentual do ano, mesmo com regional, como o Fechamento."}{" "}
          A coluna Total fecha com a DRE do histórico na última linha.{" "}
          {comPrevisoes
            ? "Com as previsões da planilha que ainda não aconteceram, como o Fechamento soma."
            : "As previsões entram só depois de ligadas ao banco."}
        </p>
        {resultado.temProjetos && (
          <p>
            Os projetos proprietários — {descricaoDosProjetos(empresa)} — ficam fora das linhas de cima e entram no bloco
            abaixo do resultado, somados só no lucro após investimento, como no Fechamento. O benefício deles é a parte do
            trimestre que cabe ao faturamento dos projetos.
          </p>
        )}
        {resultado.faturamentoSemDivisao !== 0 && (
          <p>
            {reais(resultado.faturamentoSemDivisao)} do faturamento não tem divisão de job na planilha (lançamento sem job, ou
            job que as abas Res. Jobs não dividem) e ficou na regional do lançamento.
          </p>
        )}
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

/** O que muda na visão por regional no plano novo, e o aviso se o lucro após investimento não fechar. */
function NotasDoPlanoNovo({ fecha }: { fecha: boolean }) {
  return (
    <>
      <p>
        Plano novo, em validação: as mesmas linhas do plano atual, com a mesma divisão por regional, reagrupadas nos tipos. O benefício sobe
        para logo depois do imposto, a bonificação entra em pessoal, os juros e a tarifa bancária vão para o resultado financeiro, e o que foi
        lançado num grupo com o código de outro segue o código. O faturamento, o custo operacional e o imposto não mudam de linha.{" "}
        {fecha && "O lucro após investimento de cada coluna é o mesmo do plano atual."}
      </p>
      {!fecha && (
        <p className="font-semibold text-california-red">
          Atenção: o lucro após investimento do plano novo não fechou com o do plano atual. Não use estes números antes de conferir.
        </p>
      )}
    </>
  );
}
