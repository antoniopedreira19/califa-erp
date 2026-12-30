import { Receipt } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { cookieDoDia, VALOR_DO_COOKIE_DO_DIA } from "@/lib/conciliacao/dia-a-dia";
import { PageHeader } from "@/components/ui/page-header";
import type { ContaBancaria } from "@/lib/types";
import {
  SELECT_LANCAMENTO_LINHA,
  montarLinhasDeLancamentos,
} from "@/lib/data/lancamento-linha";
import { carregarExtratoDaFatura } from "@/lib/data/fatura-cartao-extrato";
import { itensDoExtratoDaFatura } from "@/lib/data/planilha-de-titulos";
import { juntarJurosNaBaixa } from "@/lib/financeiro/juros-no-extrato";
import {
  agruparGuiasDeImposto,
  carregarLancamentosDasGuias,
  type DetalheDoImposto,
} from "@/lib/data/imposto-extrato";
import {
  calcularSaldoAnterior,
  derivarSaldo,
} from "@/lib/calculos/saldo-conta";
import { FiltrosConta } from "./filtros-conta";
import { ConciliacaoList } from "./conciliacao-list";
import { hrefExtrato, hrefOfx, lerPeriodo } from "./hub-periodo";
import { EntradaDaConciliacao } from "./entrada";
import { carregarEntrada, carregarPrincipais } from "./entrada-dados";
import { aplicacaoDa } from "./entrada-regras";
import { CabecalhoDaConciliacao } from "./cabecalho";
import { TopoDaMovimentacao, type ContaDoTopo } from "./movimentacao-topo";
import { COOKIE_DA_ULTIMA_CONTA } from "./ultima-conta";
import { ProvedorValoresOcultos } from "@/components/valores-ocultos";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { AbasDaConta, type AbaDaConta } from "./abas-da-conta";
import { AbaTitulos } from "./aba-titulos";
import { AbaBanco } from "./aba-banco";
import { carregarTitulosDaConciliacao } from "./titulos-dados";
import { carregarBancoDaConciliacao, contarPendentesDoBanco } from "./banco-dados";
import { carregarFechamentoDaConciliacao } from "./fechamento-dados";
import { FaixaDoFechamento } from "./fechamento";
import { carregarSaldoInformado, carregarSaldosDoBanco } from "./saldos-dados";
import { AbaMovimentacao } from "./movimentacao";
import { FaixaDaConferencia } from "./conferencia-da-conta";
import { carregarConferencia } from "./conferencia-dados";
import { carregarMovimentacao, lerFiltrosDaMovimentacao } from "./movimentacao-dados";
import { FaixaDosSaldos } from "./saldos-da-conta";
import { carregarHistoricoDoExtrato } from "./historico-dados";
import { carregarCaudaDoExtrato, juntarNaOrdemDoDia } from "./cauda-no-extrato";
import { AvisoDoHistorico, HistoricoNoExtrato } from "./historico-no-extrato";
import {
  carregarExtratoAntesDoInicio,
  comAjusteDeAbertura,
  eDoHistoricoAntes,
} from "./extrato-antes-do-inicio";
import { AvisoDoAjusteDeAbertura } from "./aviso-do-ajuste";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { fimDoMes, somaDias, type ItemDaFatura } from "@/lib/financeiro/planilha-de-titulos";

export const dynamic = "force-dynamic";

export default async function ConciliacaoPage({
  searchParams,
}: {
  searchParams: {
    conta?: string;
    de?: string;
    ate?: string;
    highlight?: string;
    periodo?: string;
    /** A aba da conta: `movimentacao`, `titulos`, `banco`, ou nada para o Extrato. */
    aba?: string;
    /** Os filtros da Movimentação (decisão 299): situação, entrada/saída,
     *  busca, página e quantos por página. */
    mov_sit?: string;
    mov_tipo?: string;
    q?: string;
    pag?: string;
    por?: string;
    /** `1`: mostra os movimentos automáticos com a aplicação (decisão 370). */
    internas?: string;
    /** `1`: chega com o "Informar saldo" aberto. */
    informar?: string;
  };
}) {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_financeira");
  }

  const supabase = createClient();

  // Sem conta escolhida, esta rota é a PÁGINA INICIAL da conciliação
  // (decisão 091) — antes ela abria direto no extrato da primeira conta.
  // Com `?conta=`, segue no extrato de sempre: os
  // `revalidatePath("/financeiro/conciliacao")` das baixas e os links com
  // `&highlight=` continuam valendo sem mudança nenhuma.
  //
  // O id é conferido antes de entrar na consulta: `?conta=qualquer-coisa`
  // faria o PostgREST recusar a query inteira, e a tela apareceria vazia
  // em vez de mostrar a lista.
  const contaId =
    searchParams.conta &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      searchParams.conta,
    )
      ? searchParams.conta
      : null;

  if (!contaId) {
    const entrada = await carregarEntrada(supabase, session.activeTenant.id);
    return (
      <ProvedorValoresOcultos>
        {entrada.erro && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-california-red" role="alert">
            {entrada.erro}
          </div>
        )}
        <EntradaDaConciliacao
          contas={entrada.contas}
          ultimaContaId={cookies().get(COOKIE_DA_ULTIMA_CONTA)?.value ?? null}
          periodoInicial={lerPeriodo(searchParams.periodo)}
        />
      </ProvedorValoresOcultos>
    );
  }

  // Conciliar é no OFX (`&aba=banco`, a Conciliação automática), e a
  // Movimentação é o plano B, à mão (decisão 375). Sem `aba`, a URL segue na
  // Movimentação, pelos links que já existem. O Extrato e os Títulos continuam
  // ocultos (decisão 369): só abrem por `&aba=extrato` e `&aba=titulos`.
  //
  // As abas da conta (pedido do Tiago em 02/10/2026): o Extrato, de
  // sempre, os Títulos — tudo que aguarda baixa, igual para todas as
  // contas — e a Conciliação automática, com o extrato importado do banco
  // (task 029, fase 3). Cada aba é lida só quando está aberta: no Extrato
  // os títulos nem são consultados, e na aba Títulos o extrato também não.
  // A Conciliação automática lê os títulos (o motor os procura) e o
  // extrato importado.
  const aba: AbaDaConta =
    searchParams.aba === "titulos"
      ? "titulos"
      : searchParams.aba === "banco"
        ? "banco"
        : searchParams.aba === "extrato"
          ? "extrato"
          : "movimentacao";
  /** As duas telas do cabeçalho novo; as ocultas seguem com o antigo. */
  const comTopo = aba === "movimentacao" || aba === "banco";
  const filtrosDaMovimentacao = lerFiltrosDaMovimentacao(searchParams);

  // "Hoje" é o dia de Brasília (o servidor e o banco rodam em UTC).
  const hojeBr = hojeEmSaoPauloIso();

  // Na Conciliação automática (um dia por vez, 10/12/2026): o dia aberto na
  // barra de dias, que a tela deixa num cookie da conta, para a releitura
  // depois de cada ação já trazer as linhas dele. Sem cookie (quem chega
  // pela aba ou recarrega a página), o primeiro dia em aberto.
  const cookieDaBarra = aba === "banco" ? cookies().get(cookieDoDia(contaId))?.value : undefined;
  const diaDaBarra = cookieDaBarra && VALOR_DO_COOKIE_DO_DIA.test(cookieDaBarra) ? cookieDaBarra : null;

  // Default: o mês corrente, pelo dia de Brasília. O `toISOString` de antes
  // dava o dia em UTC e, à noite, podia pular para o mês seguinte.
  const dataDe = searchParams.de ?? `${hojeBr.slice(0, 8)}01`;
  const dataAte = searchParams.ate ?? fimDoMes(hojeBr);

  const hojeForaDoPeriodo = dataAte < hojeBr || dataDe > hojeBr;

  const [{ data: contas }, dadosTitulos, saldoDeHoje, dadosBanco, fechamento, historico, antesDoInicio, saldosDoBanco, movimentacao, conferencia, contabeis, principais] = await Promise.all([
    supabase
      .from("contas_bancarias")
      .select("*")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      // A conta-espelho do cartão saiu da conciliação (decisão 091): fatura
      // é passivo, não saldo em banco — as outras telas do financeiro já a
      // filtram assim. Ela continua abrindo por link direto, e nesse caso
      // precisa aparecer no seletor, senão o campo fica vazio.
      .or(`tipo.neq.cartao_credito,id.eq.${contaId}`)
      .order("ordem")
      .order("nome")
      .returns<ContaBancaria[]>(),
    aba === "titulos" || aba === "banco"
      ? carregarTitulosDaConciliacao(supabase, session.activeTenant.id)
      : Promise.resolve(null),
    // O saldo da conta no fim de hoje: o ponto de partida do saldo previsto
    // da aba Títulos (decisão 195). Na Movimentação, só quando o período não
    // inclui hoje: incluindo, o resumo dela já traz o saldo (decisão 368).
    aba === "titulos" || (aba === "movimentacao" && hojeForaDoPeriodo)
      ? calcularSaldoAnterior(supabase, {
          tenantId: session.activeTenant.id,
          contaId,
          dataDe: somaDias(hojeBr, 1),
        }).then((s) => s.saldoAnterior)
      : Promise.resolve(0),
    // O extrato importado do banco: as linhas pendentes de qualquer data e
    // as resolvidas do período aberto (decisão 199). A Automática e os
    // Títulos (o sinal do título que já está no banco, decisão 202) o leem
    // inteiro; o Extrato não mostra o banco desde a decisão 234 e só precisa
    // do número do selo da aba (04/12/2026: era o carregador inteiro).
    aba === "extrato" || aba === "movimentacao"
      ? contarPendentesDoBanco(supabase, { tenantId: session.activeTenant.id, contaId })
      : carregarBancoDaConciliacao(supabase, {
          tenantId: session.activeTenant.id,
          contaId,
          dataDe,
          dataAte,
          // Na Automática, as resolvidas dos dias em aberto (decisão 254):
          // só as do dia aberto, com o resumo dos outros (10/12/2026).
          diasAbertos: aba === "banco",
          dia: diaDaBarra,
        }),
    // O fechamento da conciliação (decisão 205): a faixa das três abas, o
    // cadeado do Extrato e, na Conciliação automática, as condições do botão
    // de fechar.
    carregarFechamentoDaConciliacao(supabase, {
      tenantId: session.activeTenant.id,
      contaId,
      comCondicoes: aba === "banco",
    }),
    // O histórico da planilha antes de a conta começar no sistema (decisão
    // 211, A3): só no Extrato.
    aba === "extrato"
      ? carregarHistoricoDoExtrato(supabase, { contaId, dataDe, dataAte })
      : Promise.resolve(null),
    // O Extrato contínuo com o ajuste de abertura (16/11/2026): só na conta
    // cujo saldo inicial veio do banco; nas outras, a função devolve nulo.
    aba === "extrato"
      ? carregarExtratoAntesDoInicio(supabase, { contaId, dataDe, dataAte })
      : Promise.resolve(null),
    // O saldo do banco e o conciliado (decisão 290): a faixa das três abas.
    carregarSaldosDoBanco(supabase, { tenantId: session.activeTenant.id, contaId }),
    // A Movimentação (decisão 299): uma chamada, filtrada e paginada no banco.
    aba === "movimentacao"
      ? carregarMovimentacao(supabase, {
          contaId,
          dataDe,
          dataAte,
          filtros: filtrosDaMovimentacao,
        })
      : Promise.resolve(null),
    // A conferência sem extrato (decisão 358): a faixa da Movimentação.
    aba === "movimentacao" && contaId ? carregarConferencia(supabase, contaId) : Promise.resolve(null),
    // O seletor de contas do topo, por empresa (decisão 370).
    comTopo
      ? supabase.from("empresas_contabeis").select("id, razao_social, nome_fantasia").eq("tenant_id", session.activeTenant.id)
      : Promise.resolve(null),
    comTopo ? carregarPrincipais(supabase, session.activeTenant.id) : Promise.resolve(null),
  ]);

  // O período escolhido tem dias antes de a conta começar, e a conta começou
  // pelo saldo do banco: um extrato só, com o histórico, as baixas antigas e
  // a linha do ajuste de abertura, no lugar dos dois blocos.
  const continuo = antesDoInicio?.periodo ? antesDoInicio : null;
  // Mais linhas da planilha do que o limite: a grade não sai (o saldo de cada
  // linha ficaria errado); os cartões valem para o período inteiro.
  const historicoCortado = !!continuo && continuo.total > continuo.linhas.length;

  const listaContas = contas ?? [];

  // Decisão 370: a corrente e a aplicação automática dela são uma conta só na
  // Movimentação. Quem chega pela aplicação vai para a corrente.
  const emPares = listaContas.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo as string, correnteId: c.conta_corrente_id ?? null, ativa: c.ativo }));
  const aplicacaoAutomatica = aplicacaoDa(contaId, emPares);
  const eParte = (c: { id: string; conta_corrente_id: string | null }) =>
    !!c.conta_corrente_id && listaContas.some((x) => x.id === c.conta_corrente_id) && aplicacaoDa(c.conta_corrente_id, emPares)?.id === c.id;
  const pedida = listaContas.find((c) => c.id === contaId);
  if (aba === "movimentacao" && pedida && eParte(pedida)) {
    redirect(hrefExtrato(pedida.conta_corrente_id as string, dataDe, dataAte));
  }

  let saldoAnterior = 0;
  let linhas: ReturnType<typeof derivarSaldo> = [];
  const itensDasFaturas: Record<string, ItemDaFatura[]> = {};
  let detalhesImposto: Record<string, DetalheDoImposto> = {};
  /** De cada lançamento de uma guia de imposto para a linha que o mostra. */
  let linhaDoLancamento = new Map<string, string>();
  /** A baixa com juros e multa (decisão 196): os juros que cada linha inclui. */
  let jurosDasBaixas: Record<string, number> = {};
  let creditos = 0;
  let debitos = 0;

  if (contaId && aba === "extrato") {
    const s = await calcularSaldoAnterior(supabase, {
      tenantId: session.activeTenant.id,
      contaId,
      dataDe,
    });
    // Com o extrato contínuo, o saldo antes do período vem do histórico e
    // das baixas antigas (o saldo inicial só vale a partir do início).
    saldoAnterior = continuo ? continuo.saldoAnterior : s.saldoAnterior;

    // ⚠️ O erro é LIDO. Ele era descartado, e o efeito de qualquer engano
    // na query — um embed ambíguo, por exemplo — era a tela dizer
    // "nenhum lançamento nesse período", que é indistinguível de um
    // período vazio de verdade. Foi assim que a coluna Origem entrou
    // quebrada em 28/08/2026: `titulos_receber` tem FK nas DUAS direções
    // e o PostgREST não escolhe sozinho.
    const { data, error: lancamentosErr } = await supabase
      .from("lancamentos_financeiros")
      .select(SELECT_LANCAMENTO_LINHA)
      .eq("tenant_id", session.activeTenant.id)
      .eq("conta_bancaria_id", contaId)
      .gte("data_movimento", dataDe)
      .lte("data_movimento", dataAte)
      .order("data_movimento", { ascending: true })
      .order("created_at", { ascending: true });

    if (lancamentosErr) {
      console.error("[conciliacao.lancamentos]", lancamentosErr.message);
    }

    // A tradução de linha crua para linha do extrato mora em
    // `lib/data/lancamento-linha.ts` desde 20/09/2026: a fatura do cartão
    // (aba Cartão, decisão 093) usa a MESMA, porque é o mesmo extrato.
    //
    // A baixa de uma guia de imposto é UM débito no banco gravado como N
    // lançamentos — um por parte do rateio, mais a multa e os juros (módulo
    // fiscal, entrega 2). A leitura das guias só consulta o banco quando há
    // lançamento `imposto_baixa` no período, e corre junto com a montagem
    // das linhas: as duas só dependem da consulta acima.
    // Decisão 261: a baixa da PP paga antes de a conta começar no sistema
    // aparece na linha do histórico que a registra (com o código da PP);
    // aqui ela sairia uma segunda vez, na parte do sistema. Decisão 270: uma
    // linha pode registrar mais de uma baixa (um PIX para duas PPs).
    const naLinhaDoHistorico = new Set(
      continuo
        ? continuo.ligados
        : (historico?.linhas ?? []).flatMap((l) => l.lancamentoIds),
    );
    const brutos: unknown[] = (data ?? []).filter(
      (r) => !naLinhaDoHistorico.has((r as { id: string }).id),
    );
    const idsDasGuias = (brutos as Array<{ id: string; origem: string }>)
      .filter((r) => r.origem === "imposto_baixa")
      .map((r) => r.id);
    // O extrato do banco (OFX) não aparece aqui desde a decisão 234: as
    // marcas da coluna Banco (decisão 202) e a faixa "não batem" saíram, e o
    // que não bate fica na Conciliação automática.
    const [montadas, lancamentosDasGuias, cauda] = await Promise.all([
      montarLinhasDeLancamentos(supabase, session.activeTenant.id, brutos),
      carregarLancamentosDasGuias(supabase, session.activeTenant.id, idsDasGuias),
      // A cauda do histórico da planilha (decisão 211, A6): conta no saldo
      // desde o início da conta, então entra no Extrato na ordem do dia.
      carregarCaudaDoExtrato(supabase, {
        tenantId: session.activeTenant.id,
        contaId,
        dataDe,
        dataAte,
        inicioDaConta: s.saldoInicialData,
      }),
    ]);
    // Uma linha por guia, na posição do primeiro lançamento dela e com a
    // soma de todos: o saldo acumulado e os totais do período não mudam.
    const comGuias = agruparGuiasDeImposto(montadas, lancamentosDasGuias);
    // A baixa e os juros dela também são um débito só no banco (decisão
    // 196): uma linha, com a soma, e "inclui R$ X de juros".
    const comJuros = juntarJurosNaBaixa(comGuias.linhas);
    // As linhas da planilha antes do início (no extrato contínuo) vêm antes
    // da cauda, que começa no início: as duas juntas seguem na ordem do dia.
    const semSaldo = continuo
      ? comAjusteDeAbertura(juntarNaOrdemDoDia(comJuros.linhas, [...continuo.linhas, ...cauda.linhas]), continuo, contaId)
      : juntarNaOrdemDoDia(comJuros.linhas, cauda.linhas);
    detalhesImposto = comGuias.detalhes;
    jurosDasBaixas = comJuros.juros;
    linhaDoLancamento = new Map([...comGuias.linhaDoLancamento, ...comJuros.linhaDoLancamento]);
    linhas = derivarSaldo(semSaldo, saldoAnterior);

    // O pagamento de uma fatura de cartão abre nos itens, cada um com o
    // centro de custo dele (decisão 195; antes, em dois níveis, decisão 093).
    // Só a perna do BANCO (esta conta) e só o pagamento vivo: o estorno é a
    // linha reversa, e não se expande. Uma leitura por fatura paga no período.
    const pagamentos = semSaldo.filter(
      (l) => l.papel_na_fatura === "pagamento" && l.fatura_cartao_id !== null,
    );
    const faturaIds = [...new Set(pagamentos.map((l) => l.fatura_cartao_id as string))];
    const extratos = await Promise.all(
      faturaIds.map((id) =>
        carregarExtratoDaFatura(supabase, session.activeTenant.id, id),
      ),
    );
    const itensPorFatura = new Map<string, ItemDaFatura[]>();
    extratos.forEach((e, i) => {
      if (e) itensPorFatura.set(faturaIds[i], itensDoExtratoDaFatura(e));
    });
    for (const l of pagamentos) {
      const itens = itensPorFatura.get(l.fatura_cartao_id as string);
      if (itens) itensDasFaturas[l.id] = itens;
    }
    // As linhas da planilha antes do início entram pelos totais da função,
    // que valem também além do limite de linhas.
    creditos = linhas.reduce((acc, l) => acc + (eDoHistoricoAntes(l) ? 0 : l.credito), 0) + (continuo?.creditos ?? 0);
    debitos = linhas.reduce((acc, l) => acc + (eDoHistoricoAntes(l) ? 0 : l.debito), 0) + (continuo?.debitos ?? 0);
  }

  // Fora do período de hoje, o saldo de hoje soma as duas partes da conta.
  const saldoDeHojeDaAplicacao =
    aba === "movimentacao" && hojeForaDoPeriodo && aplicacaoAutomatica
      ? (
          await calcularSaldoAnterior(supabase, {
            tenantId: session.activeTenant.id,
            contaId: aplicacaoAutomatica.id,
            dataDe: somaDias(hojeBr, 1),
          })
        ).saldoAnterior
      : 0;

  const saldoFinal = saldoAnterior + creditos - debitos;
  const contaAberta = listaContas.find((c) => c.id === contaId);
  const peDaConferencia =
    aba === "movimentacao" && !!contaAberta && contaAberta.tipo !== "investimento" && (contaAberta.tipo as string) !== "cartao_credito";
  // Decisão 336: a conta de aplicação sem extrato mostra o saldo informado
  // pelo banco no lugar do "Nenhum extrato importado". Só nela: uma leitura a
  // mais, depois do lote, porque o tipo da conta e a falta de extrato só se
  // sabem depois dele.
  const saldoInformado =
    contaId && contaAberta?.tipo === "investimento" && !saldosDoBanco.get(contaId)
      ? await carregarSaldoInformado(supabase, contaId)
      : null;
  // O período todo antes de a conta começar no sistema é só histórico: os
  // cartões do sistema diriam o saldo inicial e "nenhum lançamento".
  const periodoNoHistorico = historico?.periodo ?? null;
  const mostrarSistema =
    !!continuo || !historico || !periodoNoHistorico || dataAte >= historico.corte || linhas.length > 0;

  // A baixa de um imposto devolve o id de UM dos lançamentos dela para o
  // `&highlight=`; na tela, a guia é uma linha só, com o id de outro.
  const highlight = searchParams.highlight
    ? (linhaDoLancamento.get(searchParams.highlight) ?? searchParams.highlight)
    : undefined;

  const nomeDaEmpresa = new Map(
    ((contabeis?.data ?? []) as Array<{ id: string; razao_social: string; nome_fantasia: string | null }>).map((e) => [e.id, e.nome_fantasia ?? e.razao_social]),
  );
  const contasDoTopo: ContaDoTopo[] =
    comTopo
      ? listaContas
          // O extrato OFX é de cada conta: lá a aplicação também se escolhe.
          .filter((c) => aba === "banco" || !eParte(c))
          .map((c) => ({
            id: c.id,
            nome: c.nome,
            banco: c.banco,
            agenciaConta: [c.agencia?.trim(), c.numero_conta?.trim()].filter(Boolean).join(" / ") || null,
            empresaContabil: nomeDaEmpresa.get(c.empresa_contabil_id) ?? "—",
            principal: principais?.get(c.id) ?? null,
          }))
      : [];
  const contaDoTopo = contasDoTopo.find((c) => c.id === contaId);
  const pendentesNoBanco =
    typeof dadosBanco !== "object"
      ? dadosBanco
      : dadosBanco.ultima
        ? dadosBanco.linhas.filter((l) => !l.conciliada && !l.ignorada).length
        : ("novo" as const);

  return (
    <ProvedorValoresOcultos>
    <div className="space-y-6">
      {comTopo ? (
        <>
          <CabecalhoDaConciliacao
            tela={aba === "banco" ? "ofx" : "movimentacao"}
            conta={contaAberta ?? null}
            pendencias={conferencia?.aConciliarHoje.n ?? 0}
            pendentesNoBanco={typeof pendentesNoBanco === "number" ? pendentesNoBanco : 0}
            hrefDoOfx={hrefOfx(contaId, dataDe, dataAte)}
            hrefDaMovimentacao={hrefExtrato(contaId, dataDe, dataAte)}
          />
          {contaDoTopo && (
            <TopoDaMovimentacao
              key={`${contaId}|${dataDe}|${dataAte}`}
              contas={contasDoTopo}
              conta={contaDoTopo}
              contaALembrar={(pedida && eParte(pedida) && pedida.conta_corrente_id) || contaId}
              comPeriodo={aba === "movimentacao"}
              de={dataDe}
              ate={dataAte}
            />
          )}
        </>
      ) : (
      <>
      <div>
        <BotaoVoltar reserva="/financeiro/conciliacao" />
      </div>
      <PageHeader
        eyebrow="FINANCEIRO"
        title="Conciliação"
        description="O que entrou, o que saiu e o que está previsto em cada conta, para conferir com o banco."
        icon={Receipt}
      />

      <FiltrosConta
        contas={listaContas}
        contaAtual={contaId ?? undefined}
        dataDe={dataDe}
        dataAte={dataAte}
      />
      </>
      )}

      {/* Decisão 290: o saldo do banco e o conciliado, iguais nas três abas. */}
      {/* Decisões 358 e 368: na Movimentação da conta corrente, a conferência
          pelo saldo informado fica no pé da aba, no lugar desta faixa. */}
      {contaId && !peDaConferencia && (
        <FaixaDosSaldos s={saldosDoBanco.get(contaId) ?? null} conta={contaAberta ?? null} informado={saldoInformado} />
      )}

      {/* Decisão 262: na Conciliação automática, o fechamento fica na linha dos meses. */}
      {contaId && aba !== "banco" && (
        <FaixaDoFechamento
          contaId={contaId}
          contaNome={contaAberta?.nome ?? "Conta"}
          bancoNome={contaAberta?.banco ?? ""}
          fechamento={fechamento}
        />
      )}

      {contaId && (
        <AbasDaConta
          aba={aba}
          totalTitulos={
            dadosTitulos && aba === "titulos"
              ? dadosTitulos.aPagar.length + dadosTitulos.aReceber.length + dadosTitulos.impostos.length
              : null
          }
          pendentesNoBanco={pendentesNoBanco}
        >
          {aba === "movimentacao" && movimentacao ? (
            <>
              <AbaMovimentacao
                key={contaId}
                comoLivroCaixa={peDaConferencia}
                contaId={contaId}
                contaNome={contaAberta?.nome ?? "Conta"}
                linhas={movimentacao.linhas}
                resumo={movimentacao.resumo}
                filtros={filtrosDaMovimentacao}
                dataAte={dataAte}
                contas={listaContas
                  .filter((c) => c.ativo && (c.tipo as string) !== "cartao_credito" && !eParte(c))
                  .map((c) => ({ id: c.id, nome: c.nome }))}
                erro={movimentacao.erro}
                aplicacao={aplicacaoAutomatica?.nome ?? null}
              />
              {/* Sem a leitura da movimentação, o pé diria zero: não aparece. */}
              {peDaConferencia && contaAberta && !movimentacao.erro && (
                <FaixaDaConferencia
                  key={`pe-${contaId}`}
                  conta={{ id: contaAberta.id, nome: contaAberta.nome, banco: contaAberta.banco }}
                  tenantId={session.activeTenant.id}
                  conferencia={conferencia}
                  rodape={{ de: dataDe, ate: dataAte, resumo: movimentacao.resumo, saldoHoje: hojeForaDoPeriodo ? saldoDeHoje + saldoDeHojeDaAplicacao : null }}
                  informarAoAbrir={searchParams.informar === "1"}
                />
              )}
            </>
          ) : aba === "banco" && dadosTitulos && typeof dadosBanco === "object" ? (
            <AbaBanco
              banco={dadosBanco}
              dados={dadosTitulos}
              contaId={contaId}
              fechamento={fechamento}
              contasDeDestino={listaContas
                .filter(
                  (c) =>
                    c.id !== contaId &&
                    c.ativo &&
                    (c.tipo as string) !== "cartao_credito" &&
                    c.empresa_contabil_id === contaAberta?.empresa_contabil_id,
                )
                .map((c) => ({ id: c.id, nome: c.nome }))}
            />
          ) : dadosTitulos && typeof dadosBanco === "object" ? (
            <AbaTitulos
              dados={dadosTitulos}
              contaId={contaId}
              nomeDaConta={contaAberta?.nome ?? "Conta"}
              saldoHoje={saldoDeHoje}
              dataDe={dataDe}
              dataAte={dataAte}
              banco={dadosBanco}
            />
          ) : (
            <>
              {historico && !continuo && <AvisoDoHistorico historico={historico} contaId={contaId} />}
              {continuo && <AvisoDoAjusteDeAbertura antes={continuo} contaId={contaId} />}
              {historico && periodoNoHistorico && !continuo && (
                <HistoricoNoExtrato
                  historico={{ ...historico, periodo: periodoNoHistorico }}
                  saldoInicial={Number(contaAberta?.saldo_inicial ?? 0)}
                  continuaNoSistema={mostrarSistema}
                />
              )}
              {mostrarSistema && (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <SaldoCard label="Saldo anterior" valor={saldoAnterior} muted />
                    <SaldoCard
                      label="Créditos no período"
                      valor={creditos}
                      tone="entrada"
                    />
                    <SaldoCard
                      label="Débitos no período"
                      valor={debitos}
                      tone="saida"
                    />
                    <SaldoCard label="Saldo final" valor={saldoFinal} destaque />
                  </div>

                  {historicoCortado && continuo ? (
                    <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
                      O período tem {continuo.total.toLocaleString("pt-BR")} linhas do histórico da planilha. Os
                      cartões valem para o período inteiro; para ver as linhas, escolha um período menor, mês a mês
                      pelas setas do filtro.
                    </div>
                  ) : (
                    <ConciliacaoList
                      linhas={linhas}
                      highlight={highlight}
                      itensDasFaturas={itensDasFaturas}
                      detalhesImposto={detalhesImposto}
                      jurosDasBaixas={jurosDasBaixas}
                      contexto={`${contaId}|${dataDe}|${dataAte}`}
                      contaId={contaId}
                      ajusteDeAbertura={
                        continuo
                          ? {
                              inicio: continuo.corte,
                              saldoInicial: continuo.saldoInicial,
                              historicoNaVespera: continuo.historicoNaVespera,
                            }
                          : undefined
                      }
                    />
                  )}
                </>
              )}
            </>
          )}
        </AbasDaConta>
      )}

    </div>
    </ProvedorValoresOcultos>
  );
}

function SaldoCard({
  label,
  valor,
  muted,
  destaque,
  tone,
}: {
  label: string;
  valor: number;
  muted?: boolean;
  destaque?: boolean;
  tone?: "entrada" | "saida";
}) {
  const cor = destaque
    ? valor >= 0
      ? "text-emerald-700"
      : "text-california-red"
    : tone === "entrada"
      ? "text-emerald-700"
      : tone === "saida"
        ? "text-california-red"
        : muted
          ? "text-muted-foreground"
          : "text-foreground";
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className={`mt-1 font-mono text-lg font-semibold ${cor}`}>
        {valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
      </p>
    </div>
  );
}
