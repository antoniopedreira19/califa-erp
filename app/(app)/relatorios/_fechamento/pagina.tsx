import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { formatDiaBr } from "@/lib/formatar-data-hora";
import { montarFechamento, type ResultadoDoFechamento } from "@/lib/historico-financeiro/fechamento";
import { Aviso, Filtro, Filtros, Opcao, anosEntre, fimDoTrimestre } from "../_historico/filtros";
import { carregarSomasDoFechamento } from "./dados";
import { AbasDaDre, FiltroDoPlano, hrefDaDre, planoDoEndereco, tituloDaDre, type DetalheDaRegional } from "../_dre/abas";
import { carregarDadosDaRegionalNoPlanoNovo, type DadosDaRegionalNoPlanoNovo } from "../_dre/dados-plano-novo";
import type { AgregadoRegional, AgregadoRegionalJobs, PercentualDoRateio } from "@/lib/historico-financeiro/regional";

const PERIODOS: readonly { slug: string; rotulo: string; trimestre: number | null }[] = [
  { slug: "ano", rotulo: "Ano", trimestre: null },
  { slug: "1", rotulo: "1º tri", trimestre: 1 },
  { slug: "2", rotulo: "2º tri", trimestre: 2 },
  { slug: "3", rotulo: "3º tri", trimestre: 3 },
  { slug: "4", rotulo: "4º tri", trimestre: 4 },
];

export type ContextoDoFechamento = {
  resultado: ResultadoDoFechamento;
  ano: number;
  trimestre: number | null;
};

/** O que a página recebe para montar o relatório pelo plano de contas novo (decisão 304, entrega 4). */
export type ContextoDoPlanoNovo = {
  ano: number;
  trimestre: number | null;
  porGrupo: AgregadoRegional[];
  porJobs: AgregadoRegionalJobs[];
  rateio: PercentualDoRateio[];
  dados: DadosDaRegionalNoPlanoNovo;
};

/**
 * A moldura dos relatórios do Fechamento (decisão 211, 30/11/2026): só admin
 * e financeiro, como o histórico; os filtros de ano, período e previsões; os
 * avisos de sem carga e de fora do histórico; e as notas comuns. O relatório
 * entra pelo `conteudo`, com o resultado do período.
 */
export async function PaginaDoFechamento({
  searchParams,
  caminho,
  detalhe,
  descricao,
  icone,
  conteudo,
  noPlanoNovo,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  caminho: string;
  /** A aba de detalhe da DRE › Por regional que esta página é. */
  detalhe: DetalheDaRegional;
  descricao: string;
  icone: LucideIcon;
  conteudo: (contexto: ContextoDoFechamento) => { tabela: ReactNode; notas: (ReactNode | false | null)[] };
  /**
   * O relatório pelo plano de contas novo. Só o Resultado tem: com ele, a
   * página mostra o filtro "Plano de contas". Os outros detalhes (serviço,
   * imposto, SG&A e projetos) ficam como hoje e só levam o plano no endereço.
   */
  noPlanoNovo?: (contexto: ContextoDoPlanoNovo) => { tabela: ReactNode; notas: (ReactNode | false | null)[] };
}) {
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
  const mostraOPlanoNovo = plano === "novo" && !!noPlanoNovo;

  const supabase = createClient();
  const [somas, doPlanoNovo] = await Promise.all([
    carregarSomasDoFechamento(supabase, session.activeTenant.id, ano, comPrevisoes),
    mostraOPlanoNovo ? carregarDadosDaRegionalNoPlanoNovo(supabase, session.activeTenant.id, ano, comPrevisoes) : Promise.resolve(null),
  ]);
  const cobertura = somas?.cobertura ?? null;
  const anos = cobertura ? anosEntre(cobertura.de, cobertura.ate) : [];
  const noHistorico = anos.includes(ano);
  const href = (a: number, p: string, prev = comPrevisoes, pl = plano) =>
    `${caminho}?ano=${a}&periodo=${p}${prev ? "&previsoes=1" : ""}${pl === "novo" ? "&plano=novo" : ""}`;
  const tituloDoPeriodo = tituloDaDre(noHistorico ? ano : null, periodo.trimestre);
  const filtrosDaDre = { ano, periodo: periodo.slug, previsoes: comPrevisoes, plano };

  let corpo: ReactNode = null;
  if (somas && cobertura && noHistorico && mostraOPlanoNovo && !doPlanoNovo) {
    corpo = <Aviso>Não foi possível ler o plano de contas novo agora. Tente de novo em instantes, ou volte ao plano atual.</Aviso>;
  } else if (somas && cobertura && noHistorico) {
    const { tabela, notas } =
      mostraOPlanoNovo && doPlanoNovo && noPlanoNovo
        ? noPlanoNovo({ ano, trimestre: periodo.trimestre, porGrupo: somas.porGrupo, porJobs: somas.porJobs, rateio: somas.rateio, dados: doPlanoNovo })
        : conteudo({
            resultado: montarFechamento(ano, periodo.trimestre, somas.porGrupo, somas.porJobs, somas.rateio),
            ano,
            trimestre: periodo.trimestre,
          });
    const fim = formatDiaBr(cobertura.ate);
    corpo = (
      <section className="space-y-3" aria-label={tituloDoPeriodo}>
        {tabela}
        <div className="space-y-1 text-xs text-muted-foreground">
          {notas.filter(Boolean).map((n, i) => (
            <p key={i}>{n}</p>
          ))}
          <p>
            {comPrevisoes
              ? "Com as previsões da planilha que ainda não aconteceram, como o Fechamento soma."
              : "As previsões entram só depois de ligadas ao banco."}
          </p>
          {fimDoTrimestre(ano, periodo.trimestre ?? 4) > cobertura.ate && (
            <p>O período termina depois de {fim}: só o que a planilha lançou até lá.</p>
          )}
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

  return (
    <div className="space-y-6">
      <BotaoVoltar reserva="/relatorios" />
      <PageHeader eyebrow="RELATÓRIOS" title={tituloDoPeriodo} description={`${descricao} Só leitura.`} icon={icone} />
      <AbasDaDre aba="regional" detalhe={detalhe} filtros={filtrosDaDre} />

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
            {detalhe === "resultado" && (
              // A empresa: todas lado a lado (esta página) ou uma só, com o rateio dela (o Resultado por regional).
              <Filtro rotulo="Empresa">
                <Opcao href={hrefDaDre(caminho, filtrosDaDre)} ativa>
                  Todas
                </Opcao>
                <Opcao href={hrefDaDre("/relatorios/regional-historico", filtrosDaDre, { empresa: "california" })} ativa={false}>
                  Agência California
                </Opcao>
                <Opcao href={hrefDaDre("/relatorios/regional-historico", filtrosDaDre, { empresa: "cch" })} ativa={false}>
                  CCH
                </Opcao>
              </Filtro>
            )}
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
            {noPlanoNovo && <FiltroDoPlano plano={plano} href={(p) => href(ano, periodo.slug, comPrevisoes, p)} />}
          </Filtros>

          {noHistorico ? (
            corpo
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

/** As colunas da tabela, com a dica da Hitlab e da Ventura (o imposto como o Fechamento). */
export function colunasDaTabela(resultado: ResultadoDoFechamento) {
  return resultado.colunas.map((c) => ({
    chave: c.chave,
    rotulo: c.rotulo,
    dica:
      c.empresa === "Hitlab"
        ? "Hitlab: sem regional. Imposto pela alíquota de cada job na planilha (IMPOSTO ÷ TOTAL RECEITA das abas Res. Jobs HTLB), como o Fechamento."
        : c.empresa === "Ventura"
          ? "Ventura: sem regional. Imposto pelo imposto pago, como o Fechamento."
          : c.empresa
            ? c.empresa
            : "A soma das colunas",
  }));
}
