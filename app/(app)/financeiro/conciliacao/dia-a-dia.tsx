"use client";

/**
 * A Conciliação automática dia a dia (decisão 254).
 *
 * A fila única da conta virou um dia por vez: a barra de dias (com o que
 * falta em cada um, e ✓ no dia sem pendências), o resumo do dia e a tabela
 * com as linhas do banco na ordem do extrato (`dia-a-dia-tabela.tsx`).
 *
 * O fechamento é do mês (decisão 262, D10): o dia não fecha mais. A linha
 * dos meses, acima da barra de dias, mostra os meses fechados e o "Reabrir"
 * do último (`FechadosNaLinha`) e cada mês em aberto com o que falta e o
 * "Fechar outubro", que liga com as condições de sempre (decisão 205)
 * olhadas no último dia do mês: é o fechamento até esse dia.
 *
 * "Retirar este extrato" tira da conta o último arquivo importado, para o
 * arquivo errado ou para recomeçar: desfaz o que foi conciliado com as linhas
 * dele (como o "Desfazer" de cada linha) e apaga as linhas.
 */

import * as React from "react";
import { AlertTriangle, CheckCheck, ChevronLeft, ChevronRight, Loader2, Lock, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBRL } from "@/lib/format";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { avisoDoSaldo, CAMINHO_DO_COOKIE_DO_DIA, cookieDoDia, diasDaConta, mesesDaConta, type DiaDaConta, type MesDaConta, type SaldoDoDia } from "@/lib/conciliacao/dia-a-dia";
import { maiuscula, nomeDoMes } from "@/lib/conciliacao/fechamento";
import { InfoDica, LinhaDeAvisos, LinhaDoArquivo, linhasComMutuo, type PropsDaFila } from "./fila-da-conta";
import { itensDoSistema, TabelaDeComposicoes, type AcoesDoDia } from "./dia-a-dia-tabela";
import { previaDeRetirarExtrato, type PreviaDaRetirada } from "./actions-dia-a-dia";
// Sem a página montada junto na resposta: o `rodar` da aba relê no fim (`lib/releitura.ts`).
import { conciliarMisto, fecharConciliacao, mudarDataDaBaixa, mudarDataDaPrevisao, repactuarDataPagamento, repactuarPrevisaoRecebimento, retirarExtrato } from "./actions-sem-releitura";
import { bancoComOsDias, conciliacaoComOsDias } from "./linhas-por-dia";
import { useLinhasPorDia } from "./usar-linhas-por-dia";
import { FechadosNaLinha, SeloReaberto } from "./fechamento";
import { DialogoInformarSaldo } from "./faixa-saldo-informado";

/** Os créditos e os débitos de um lado (banco ou sistema) — decisão 262. */
export interface CreditosEDebitos {
  creditos: number;
  debitos: number;
}
export interface TotaisDoDia {
  banco: CreditosEDebitos;
  sistema: CreditosEDebitos;
}
const separar = (vs: number[]): CreditosEDebitos => ({
  creditos: r2(vs.filter((v) => v > 0).reduce((s, v) => s + v, 0)),
  debitos: r2(vs.filter((v) => v < 0).reduce((s, v) => s + v, 0)),
});

const moeda = formatBRL;
const r2 = (n: number) => Math.round(n * 100) / 100;
const ddmm = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "—");
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaDaSemana = (iso: string) => SEMANA[new Date(iso + "T12:00:00Z").getUTCDay()];
const comSinal = (v: number) => (Math.round(v * 100) === 0 ? moeda(0) : `${v < 0 ? "− " : "+ "}${moeda(Math.abs(v))}`);

/**
 * Memorizada (10/12/2026, caso 15 de docs/PERFORMANCE.md): a aba redesenha a
 * cada diálogo que abre e a cada aviso que aparece, e a tabela do dia ia
 * junto, inteira (2 s no dia de 234 linhas pendentes). O que a aba passa tem
 * identidade estável (`aba-banco.tsx`), então aqui só redesenha quando um
 * dado da tela muda.
 */
export const ConciliacaoDiaADia = React.memo(ConciliacaoDiaADiaSemMemo);

/** O mesmo objeto enquanto nenhum campo mudar. */
function useMesmoObjeto<T extends object>(o: T): T {
  const guardado = React.useRef(o);
  const a = guardado.current as Record<string, unknown>;
  const b = o as Record<string, unknown>;
  const chaves = Object.keys(b);
  if (Object.keys(a).length !== chaves.length || chaves.some((k) => a[k] !== b[k])) guardado.current = o;
  return guardado.current;
}

function ConciliacaoDiaADiaSemMemo(daPagina: PropsDaFila) {
  const { pending, rodar } = daPagina;
  const conta = daPagina.banco.conta.id;
  // O que o sistema tem e ainda não está conciliado sai da leitura da página
  // (as pendentes vêm todas com ela): não muda quando outro dia chega.
  const doSistema = React.useMemo(() => itensDoSistema(daPagina), [daPagina.conciliacao, daPagina.banco, daPagina.contexto]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Os dias ----
  // O último dia completo do extrato (o que o fechamento aceita): o que vem
  // depois dele está em andamento.
  const completoAte = daPagina.condicoes?.ate ?? null;
  // O que vem antes do início da conta é histórico (decisão 211): não entra na
  // barra de dias nem nos meses (08/12/2026; antes, agosto a outubro da
  // Santander apareciam com as baixas antigas, que o fechamento não conta).
  const inicio = daPagina.banco.conta.inicio;
  // Um dia por vez (10/12/2026): a página traz as pendentes de qualquer data
  // e as resolvidas só do dia aberto; as dos outros dias entram na barra pelo
  // resumo (quantas são em cada dia). Sem o resumo, as linhas vieram todas.
  const resumo = daPagina.banco.resumoDosDias;
  const dias = React.useMemo(() => {
    const daLeitura = daPagina.conciliacao.resultados;
    const entradas = [
      ...(resumo ? daLeitura.filter((r) => !r.resolvido) : daLeitura).map((r) => ({ data: r.mov.data, linha: true, pendente: !r.resolvido })),
      // A baixa e a linha da planilha já realizadas que o banco não mostra
      // travam o dia; o título em aberto e a previsão, não.
      ...doSistema
        .filter((c) => !c.daLinha && (c.k === "baixa" || (c.k === "planilha" && !c.previsao)))
        .map((c) => ({ data: c.data, linha: false, pendente: true })),
    ].filter((e) => !inicio || e.data >= inicio);
    return diasDaConta(entradas, daPagina.fechadaAte, completoAte, (resumo ?? []).filter((d) => !inicio || d.data >= inicio));
  }, [daPagina.conciliacao.resultados, resumo, doSistema, daPagina.fechadaAte, completoAte, inicio]);
  // Os dias em aberto: os meses, os vizinhos adiantados e o "Todos os dias".
  // O dia de mês fechado continua na barra, só para consulta (decisão 310,
  // revê a 262, que o tirava): é onde se vê o saldo de um dia passado.
  const diasAbertos = React.useMemo(() => dias.filter((d) => d.estado !== "fechado"), [dias]);
  // A tela abre no dia mais recente (decisão 310): o último com linha no
  // extrato, o mesmo que o servidor traz sem pedido. Antes abria no primeiro
  // em aberto, e a pessoa rolava a barra até hoje.
  const maisRecente = React.useMemo(() => {
    for (let i = dias.length - 1; i >= 0; i--) if (dias[i].linhas > 0) return dias[i].data;
    return dias[dias.length - 1]?.data ?? null;
  }, [dias]);
  const [dia, setDia] = React.useState<string | null>(maisRecente);
  React.useEffect(() => setDia(maisRecente), [conta]); // eslint-disable-line react-hooks/exhaustive-deps
  // O dia escolhido saiu da lista (o extrato foi retirado): vai ao mais recente.
  React.useEffect(() => {
    if (dia && !dias.some((d) => d.data === dia)) setDia(maisRecente);
  }, [dias, dia, maisRecente]);
  const atual = dias.find((d) => d.data === dia) ?? null;

  // ---- As linhas do dia aberto (um dia por vez, 10/12/2026) ----
  // O dia que não veio com a página é pedido agora, e os vizinhos adiantados.
  const posicao = dias.findIndex((d) => d.data === dia);
  const vizinhos = React.useMemo(
    () => (posicao < 0 ? [] : [dias[posicao + 1]?.data, dias[posicao - 1]?.data].filter((d): d is string => !!d)),
    [dias, posicao],
  );
  const { carregados, carregando, erro: erroDoDia, tentarDeNovo } = useLinhasPorDia(daPagina.banco, dia, vizinhos);
  const banco = React.useMemo(() => bancoComOsDias(daPagina.banco, carregados), [daPagina.banco, carregados]);
  const conciliacao = React.useMemo(() => conciliacaoComOsDias(daPagina.conciliacao, daPagina.banco, carregados), [daPagina.conciliacao, daPagina.banco, carregados]);
  // As props com identidade estável: a tabela (memorizada) só redesenha
  // quando um campo muda de verdade. O "ocupado" vai junto, na hora: os botões
  // das linhas desligam no clique, como sempre.
  const estaveis = useMesmoObjeto(daPagina);
  const p: PropsDaFila = React.useMemo(() => ({ ...estaveis, banco, conciliacao }), [estaveis, banco, conciliacao]);
  const saldoBase = React.useMemo(
    () => (p.condicoes?.ate && typeof p.condicoes.saldo_banco === "number" ? { ate: p.condicoes.ate, saldo: p.condicoes.saldo_banco } : null),
    [p.condicoes],
  );
  const resultados = React.useMemo(() => linhasComMutuo(p.secoes, conciliacao.resultados), [p.secoes, conciliacao.resultados]);
  // O dia aberto fica num cookie da conta (`cookieDoDia`): a releitura da
  // página depois de cada ação já traz as linhas dele. Sai junto com a aba
  // (troca de aba ou de conta, recarregar, fechar): quem chega de novo começa
  // no dia mais recente (decisão 310).
  React.useEffect(() => {
    if (!resumo) return;
    const cookie = (valor: string, vida: string) => {
      document.cookie = `${cookieDoDia(conta)}=${valor}; path=${CAMINHO_DO_COOKIE_DO_DIA}; SameSite=Lax${vida}`;
    };
    cookie(dia ?? "todos", "");
    const apagar = () => cookie("", "; max-age=0");
    window.addEventListener("pagehide", apagar);
    return () => {
      window.removeEventListener("pagehide", apagar);
      apagar();
    };
  }, [dia, conta, resumo]);
  const semODia = carregando || erroDoDia;

  // ---- O resumo do dia ----
  // "Todos os dias" são os em aberto: o dia de mês fechado que a pessoa abriu
  // antes fica de fora.
  const fechadaAte = daPagina.fechadaAte;
  const linhasDoDia = resultados.filter((r) => (dia ? r.mov.data === dia : !fechadaAte || r.mov.data > fechadaAte));
  const semLinhaDoDia = doSistema.filter((c) => !c.daLinha && c.k === "baixa" && (!dia || c.data === dia));
  // Decisão 262: os créditos e os débitos do banco e do sistema, separados, com a diferença de cada um.
  const totais: TotaisDoDia = {
    banco: separar(linhasDoDia.filter((r) => r.resolvido?.estado !== "ignorado").map((r) => r.mov.valor)),
    sistema: separar([...linhasDoDia.filter((r) => r.resolvido?.estado === "conciliado").map((r) => r.mov.valor), ...semLinhaDoDia.map((c) => c.valor)]),
  };
  const resolvidas = linhasDoDia.filter((r) => r.resolvido).length;

  // ---- Os meses (decisão 262): o mês fecha até o último dia dele ----
  const meses = React.useMemo(() => mesesDaConta(dias, p.saldosDosDias, completoAte), [dias, p.saldosDosDias, completoAte]);
  const fecharMes = (fim: string) => {
    const seguinte = dias.find((d) => d.data > fim)?.data ?? null;
    rodar(
      async () => {
        const res = await fecharConciliacao(conta, fim);
        return res.ok ? { ok: true, mensagem: `${maiuscula(nomeDoMes(fim))} fechado: nada com data até ${ddmm(fim)} muda sem reabrir o mês.` } : res;
      },
      () => setDia(seguinte),
    );
  };

  // ---- O que a tabela pede ao servidor ----
  const servidor: AcoesDoDia = React.useMemo(
    () => ({
      conciliarMisto: (linhaId, lancamentoIds, itens, movimentoIds) => rodar(() => conciliarMisto({ linhaId, lancamentoIds, itens, movimentoIds })),
      mudarDataDaBaixa: (lancamentoIds, data) => rodar(() => mudarDataDaBaixa(lancamentoIds, data)),
      mudarDataDaPrevisao: (movimentoId, data) => rodar(() => mudarDataDaPrevisao(movimentoId, data)),
      mudarDataDoTitulo: (l, data) =>
        rodar(async () => {
          if (l.lado === "receber") {
            const res = await repactuarPrevisaoRecebimento({ titulo_id: l.t.id, data_previsao_recebimento: data });
            return res.ok ? { ok: true, mensagem: `Previsão de recebimento alterada para ${ddmm(data)}.` } : { ok: false, message: res.message };
          }
          if (l.lado !== "pagar") return { ok: false, message: "A data deste título não muda por aqui." };
          const res = await repactuarDataPagamento({ origem: l.t.origem, id: l.t.id, data_pagamento: data });
          return res.ok ? { ok: true, mensagem: `Data prevista de pagamento alterada para ${ddmm(data)}.` } : { ok: false, message: res.message };
        }),
    }),
    [rodar],
  );

  // ---- Retirar o extrato importado ----
  const [retirando, setRetirando] = React.useState<PreviaDaRetirada | null>(null);
  const [lendoPrevia, setLendoPrevia] = React.useState(false);
  const abrirRetirada = async () => {
    setLendoPrevia(true);
    const r = await previaDeRetirarExtrato(conta);
    setLendoPrevia(false);
    if (r.ok) setRetirando(r.previa);
    else p.avisar(r.message);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <LinhaDoArquivo banco={p.banco} importar={p.importar} />
        {p.banco.ultima && (
          <button
            type="button"
            disabled={pending || lendoPrevia}
            onClick={abrirRetirada}
            title="Tira da conta as linhas do último extrato importado e desfaz o que foi conciliado com elas. Para um arquivo importado errado, ou para recomeçar."
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 text-xs font-semibold text-muted-foreground hover:border-california-red/40 hover:text-california-red disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Retirar este extrato
          </button>
        )}
      </div>
      <LinhaDeAvisos {...p} />

      <LinhaDosMeses p={p} meses={meses} onFechar={fecharMes} ocupado={pending} />
      <BarraDeDias dias={dias} saldos={p.saldosDosDias} dia={dia} setDia={setDia} />

      {/* ---- O resumo do dia ---- */}
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl border border-border bg-card px-4 py-3">
        <div className="flex min-w-[150px] flex-col">
          <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{dia ? "Dia" : "Período"}</span>
          <span className="text-base font-semibold">{dia ? `${diaDaSemana(dia)}, ${ddmm(dia)}` : "Todos os dias em aberto"}</span>
        </div>
        {semODia ? (
          <AguardandoODia dia={dia} erro={erroDoDia} onTentar={tentarDeNovo} />
        ) : (
          <>
            <QuadroDosTotais totais={totais} />
            <div className="flex min-w-[190px] flex-col gap-1.5">
              <span className="text-xs font-semibold">
                <span className="font-mono">{resolvidas}</span> de <span className="font-mono">{linhasDoDia.length}</span> linhas conciliadas
              </span>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${linhasDoDia.length ? Math.round((resolvidas / linhasDoDia.length) * 100) : 0}%` }} />
              </div>
            </div>
            <SaldoNoFimDoDia saldo={p.saldosDosDias.find((x) => x.data === (dia ?? diasAbertos[diasAbertos.length - 1]?.data)) ?? null} data={dia ?? diasAbertos[diasAbertos.length - 1]?.data ?? null} />
          </>
        )}
        {pending && <span className="ml-auto text-xs font-semibold text-muted-foreground">Trabalhando…</span>}
      </div>

      {/* O dia de mês fechado, aberto pela barra: só consulta (decisão 310). */}
      {!semODia && dia && atual?.estado === "fechado" && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-foreground">
          <Lock className="h-5 w-5 text-muted-foreground" />
          <span className="flex-1">
            <strong>{maiuscula(nomeDoMes(dia))} está fechado.</strong> O dia {ddmm(dia)} fica só para consulta: as linhas, os totais e o saldo no fim do dia. Para mudar
            alguma coisa, reabra o mês.
          </span>
        </div>
      )}

      {/* Tudo conciliado, mas o saldo do dia não bate: dito na hora (o mês não fecharia). */}
      {!semODia && dia && atual?.estado === "pronto" && avisoDoSaldo(p.saldosDosDias, dia) && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="h-5 w-5 text-amber-700" />
          <span className="flex-1">
            <strong>Tudo conciliado em {ddmm(dia)}, mas o saldo do dia não bate.</strong> {avisoDoSaldo(p.saldosDosDias, dia)}
          </span>
        </div>
      )}

      {!semODia && dia && atual?.estado === "pronto" && !avisoDoSaldo(p.saldosDosDias, dia) && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCheck className="h-5 w-5 text-emerald-700" />
          <span className="flex-1">
            <strong>Tudo conciliado em {ddmm(dia)}.</strong> O dia fica com ✓ na barra de dias. O mês fecha quando todos os dias dele estiverem assim.
          </span>
        </div>
      )}

      {/* A tabela continua montada enquanto o dia chega (ela guarda o que a
          pessoa acertou e ainda não conciliou): só não aparece pela metade. */}
      <div className={cn("space-y-4", semODia && "hidden")}>
        <TabelaDeComposicoes p={p} dia={dia} itensDoSistema={doSistema} saldoBase={saldoBase} servidor={servidor} avisar={p.avisar} avisarOk={p.avisarOk} />
      </div>

      {retirando && (
        <RetirarOExtrato
          previa={retirando}
          ocupado={pending}
          onFechar={() => setRetirando(null)}
          onConfirmar={(motivo) => {
            const previa = retirando;
            setRetirando(null);
            // O servidor desfaz as conciliações em partes (cada chamada, poucas
            // linhas) e só então apaga o arquivo: a tela repete até acabar.
            rodar(async () => {
              for (let volta = 0; volta <= previa.conciliadas + 2; volta++) {
                const res = await retirarExtrato({ contaId: conta, importacaoId: previa.importacaoId, motivo, conciliadasNoInicio: previa.conciliadas });
                if (!res.ok || !res.continua) return res;
              }
              return { ok: false, message: "Não foi possível desfazer todas as conciliações deste extrato. Desfaça as que restam pela linha e retire de novo." };
            });
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------


/** O dia aberto ainda não veio do servidor (um dia por vez, 10/12/2026): o
 *  aviso curto no lugar dos totais, ou a falha com o "Tentar de novo". */
function AguardandoODia({ dia, erro, onTentar }: { dia: string | null; erro: boolean; onTentar: () => void }) {
  const quais = dia ? `as linhas de ${ddmm(dia)}` : "as linhas de todos os dias em aberto";
  if (erro)
    return (
      <span role="alert" className="inline-flex flex-1 flex-wrap items-center gap-2 text-sm text-red-900">
        <AlertTriangle className="h-4 w-4 text-california-red" />
        Não foi possível carregar {quais}.
        <button type="button" onClick={onTentar} className="inline-flex h-8 items-center rounded-lg border border-border bg-white px-3 text-xs font-semibold text-foreground hover:bg-muted">
          Tentar de novo
        </button>
      </span>
    );
  return (
    <span role="status" className="inline-flex flex-1 items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" />
      Carregando {quais}…
    </span>
  );
}

/** A linha dos meses (decisão 262): os meses fechados e o "Reabrir" do último,
 *  e cada mês em aberto com o que falta nele e o botão de fechar. */
function LinhaDosMeses({ p, meses, onFechar, ocupado }: { p: PropsDaFila; meses: MesDaConta[]; onFechar: (fim: string) => void; ocupado: boolean }) {
  if (!p.fechamento.ativo && !meses.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
      <FechadosNaLinha contaId={p.banco.conta.id} contaNome={p.banco.conta.nome} bancoNome={p.banco.conta.banco} fechamento={p.fechamento} />
      {meses.map((m) => {
        // O dia depois do extrato completo está em andamento (o banco ainda
        // não mostrou): não conta como dia a conciliar (08/12/2026).
        const contados = m.dias.filter((d) => d.estado !== "andamento");
        const dias = contados.length;
        const feitos = contados.filter((d) => d.pendentes === 0).length;
        return (
          <span key={m.mes} className="inline-flex items-center gap-2 rounded-lg border border-border bg-white py-1 pl-3 pr-1">
            <span className="flex flex-col leading-tight">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                {maiuscula(nomeDoMes(m.fim))}
                <SeloReaberto fim={m.fim} registros={p.fechamento.registros} />
              </span>
              <span className={cn("text-[11px]", m.faltas.length ? "text-muted-foreground" : "text-emerald-700")}>
                {!m.faltas.length ? "tudo conciliado" : dias ? `${feitos} de ${dias} ${dias === 1 ? "dia" : "dias"} com ✓` : "aguardando o extrato"}
              </span>
            </span>
            <BotaoDoMes m={m} onFechar={onFechar} ocupado={ocupado} />
          </span>
        );
      })}
    </div>
  );
}

/** O botão de fechar o mês: liga quando o mês não tem mais nada a fazer; a dica diz o que falta. */
function BotaoDoMes({ m, onFechar, ocupado }: { m: MesDaConta; onFechar: (fim: string) => void; ocupado: boolean }) {
  const pode = m.faltas.length === 0;
  const nome = nomeDoMes(m.fim);
  return (
    <button
      type="button"
      disabled={!pode || ocupado}
      onClick={() => onFechar(m.fim)}
      title={pode ? `Fecha ${nome}: nada com data até ${ddmm(m.fim)} muda sem reabrir o mês.` : `Ainda não fecha ${nome}. ${m.faltas.join(" ")}`}
      aria-label={`Fechar ${nome}`}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed",
        pode ? "bg-[#282828] text-white hover:bg-black" : "border border-dashed border-border bg-white text-muted-foreground/70",
      )}
    >
      <Lock className="h-3.5 w-3.5" />
      Fechar {nome}
    </button>
  );
}

/** O dia sem pendências: ✓ (cinza enquanto o extrato do dia não está completo), ou ⚠ quando o saldo do dia não bate. */
function IconeDoDia({ d, saldos }: { d: DiaDaConta; saldos: SaldoDoDia[] }) {
  // O dia de mês fechado (decisão 310): o cadeado no lugar do ✓.
  if (d.estado === "fechado")
    return (
      <span title="Mês fechado: o dia fica só para consulta." aria-label="Mês fechado" className="flex w-8 items-center justify-center pr-1">
        <Lock className="h-3.5 w-3.5 text-muted-foreground" />
      </span>
    );
  if (d.pendentes > 0) return null;
  const aviso = d.estado === "pronto" ? avisoDoSaldo(saldos, d.data) : null;
  const titulo =
    d.estado === "andamento"
      ? "Tudo conciliado até agora: o extrato deste dia ainda não está completo."
      : aviso
        ? `Tudo conciliado, mas o saldo não bate. ${aviso}`
        : "Tudo conciliado neste dia.";
  return (
    <span title={titulo} aria-label={titulo} className="flex w-8 items-center justify-center pr-1">
      {aviso ? (
        <AlertTriangle className="h-4 w-4 text-amber-600" />
      ) : (
        <CheckCheck className={cn("h-4 w-4", d.estado === "andamento" ? "text-muted-foreground/60" : "text-emerald-600")} />
      )}
    </span>
  );
}

/** A barra de dias em aberto: um dia por vez, em ordem, com um traço entre os meses. O dia sem pendências mostra ✓ no lugar do número. */
function BarraDeDias({
  dias,
  saldos,
  dia,
  setDia,
}: {
  dias: DiaDaConta[];
  /** O saldo de cada dia pela conta do fechamento: o ⚠ no dia que não bate. */
  saldos: SaldoDoDia[];
  dia: string | null;
  setDia: (d: string | null) => void;
}) {
  const k = dias.findIndex((d) => d.data === dia);
  // O dia escolhido fica sempre à vista na barra (decisão 310: ela abre no
  // mais recente, à direita), sem rolar a página.
  const faixa = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const f = faixa.current;
    const el = f?.querySelector<HTMLElement>('[aria-pressed="true"]')?.parentElement;
    if (!f || !el) return;
    const esquerda = el.offsetLeft - f.offsetLeft;
    if (esquerda < f.scrollLeft) f.scrollLeft = esquerda - 8;
    else if (esquerda + el.offsetWidth > f.scrollLeft + f.clientWidth) f.scrollLeft = esquerda + el.offsetWidth - f.clientWidth + 8;
  }, [dia, dias.length]);
  const ir = (n: number) => {
    const alvo = dias[k + n];
    if (alvo) setDia(alvo.data);
  };
  const seta = "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-white text-muted-foreground hover:bg-muted disabled:opacity-40";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5">
      <button type="button" className={seta} disabled={k <= 0} onClick={() => ir(-1)} aria-label="Dia anterior">
        <ChevronLeft className="h-4 w-4" />
      </button>
      <div ref={faixa} className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        {dias.map((d, i) => {
          const ativo = d.data === dia;
          return (
            <React.Fragment key={d.data}>
              {i > 0 && d.data.slice(0, 7) !== dias[i - 1].data.slice(0, 7) && <span className="mx-0.5 h-8 w-px shrink-0 bg-border" aria-hidden />}
              <div
                className={cn(
                  "flex h-11 min-w-[104px] shrink-0 items-stretch rounded-lg border transition-colors",
                  ativo
                    ? "border-california-red bg-california-red/5"
                    : d.estado === "fechado"
                      ? "border-border bg-muted/40 text-muted-foreground hover:bg-muted/60"
                      : "border-border bg-white hover:bg-muted/50",
                  d.estado === "andamento" && !ativo && "border-dashed",
                )}
              >
                <button
                  type="button"
                  onClick={() => setDia(d.data)}
                  aria-pressed={ativo}
                  title={
                    d.estado === "andamento"
                      ? "Em andamento: o extrato do dia ainda não está completo"
                      : d.estado === "fechado"
                        ? "Mês fechado: o dia fica só para consulta"
                        : d.pendentes === 0
                        ? "Tudo conciliado neste dia"
                        : `${d.pendentes} ${d.pendentes === 1 ? "item" : "itens"} para resolver`
                  }
                  className={cn("flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg pl-3 text-left", d.pendentes > 0 ? "pr-3" : "pr-1")}
                >
                  <span className="flex flex-col leading-tight">
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{diaDaSemana(d.data)}</span>
                    <span className={cn("font-mono text-[13px] font-semibold", ativo && "text-california-red")}>{ddmm(d.data)}</span>
                  </span>
                  {d.pendentes > 0 && (
                    <span className={cn("rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums", d.estado === "andamento" ? "bg-muted text-muted-foreground" : "bg-amber-100 text-amber-800")}>{d.pendentes}</span>
                  )}
                </button>
                <IconeDoDia d={d} saldos={saldos} />
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <button type="button" className={seta} disabled={k < 0 || k >= dias.length - 1} onClick={() => ir(1)} aria-label="Próximo dia">
        <ChevronRight className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => setDia(null)}
        aria-pressed={dia === null}
        className={cn("inline-flex h-9 shrink-0 items-center rounded-lg border px-3 text-xs font-semibold", dia === null ? "border-california-red bg-california-red/5 text-california-red" : "border-border bg-white text-muted-foreground hover:bg-muted/50")}
      >
        Todos os dias
      </button>
    </div>
  );
}

/** A confirmação de retirar o extrato: o que sai e o que é desfeito, com os números. O motivo só é pedido quando há conciliação a desfazer. */
function RetirarOExtrato({ previa, ocupado, onFechar, onConfirmar }: { previa: PreviaDaRetirada; ocupado: boolean; onFechar: () => void; onConfirmar: (motivo: string) => void }) {
  const { arquivo, linhas, conciliadas, ignoradas, fechadoAte, travada } = previa;
  const [motivo, setMotivo] = React.useState("");
  const pedeMotivo = conciliadas > 0;
  const bloqueio = fechadoAte ? `A conta está fechada até ${ddmm(fechadoAte)} e este extrato tem linhas nesse período. Reabra a conciliação antes de retirar o extrato.` : travada;
  return (
    <Dialog open onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-w-[540px]">
        <DialogHeader>
          <DialogTitle>Retirar o extrato importado</DialogTitle>
          <DialogDescription>
            O arquivo <strong className="font-semibold text-foreground">{arquivo}</strong> sai desta conta. Dá para importar o mesmo arquivo de novo depois.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-1.5 text-sm">
          <li>
            <strong className="font-semibold">{linhas === 1 ? "1 linha do banco" : `${linhas} linhas do banco`}</strong> {linhas === 1 ? "sai" : "saem"} da conciliação.
          </li>
          <li>
            <strong className="font-semibold">{conciliadas === 0 ? "Nenhuma conciliação" : conciliadas === 1 ? "1 conciliação" : `${conciliadas} conciliações`}</strong>{" "}
            {conciliadas === 0
              ? "foi feita com essas linhas: nada é desfeito."
              : `${conciliadas === 1 ? "é desfeita" : "são desfeitas"}, como no “Desfazer” de cada linha: o lançamento volta a ficar sem linha no banco, e a baixa dada num “baixar e conciliar” é cancelada (o título volta a em aberto).`}
          </li>
          {ignoradas > 0 && <li>{ignoradas === 1 ? "1 linha ignorada sai junto." : `${ignoradas} linhas ignoradas saem junto.`}</li>}
          <li className="text-muted-foreground">Os títulos do sistema não são apagados. O que foi lançado pela própria linha (pela regra, no PIX que voltou ou no recebimento antes da NF) sai junto.</li>
        </ul>
        {pedeMotivo && !bloqueio && (
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={2}
            placeholder="Motivo (pelo menos 10 caracteres): fica registrado com quem retirou"
            className="w-full min-w-0 rounded-lg border border-border bg-white px-3 py-2 text-sm"
          />
        )}
        {bloqueio && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{bloqueio}</span>
          </div>
        )}
        <DialogFooter>
          <button type="button" onClick={onFechar} className="inline-flex h-9 items-center rounded-lg border border-border bg-white px-3 text-sm font-semibold hover:bg-muted">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!!bloqueio || ocupado || (pedeMotivo && motivo.trim().length < 10)}
            onClick={() => onConfirmar(motivo)}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-california-red px-3 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
            Retirar o extrato
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * O saldo da conta no fim do dia (decisão 310), com destaque, à direita do
 * quadro: banco e sistema da conta inteira (a corrente mais a aplicação
 * automática do par, decisão 249), a divisão embaixo e o selo da diferença.
 */
function SaldoNoFimDoDia({ saldo: daCorrente, data }: { saldo: SaldoDoDia | null; data: string | null }) {
  const ap = daCorrente?.aplicacao ?? null;
  const [informando, setInformando] = React.useState(false);
  const banco = daCorrente && daCorrente.saldo_banco !== null ? r2(daCorrente.saldo_banco + (ap?.banco ?? 0)) : null;
  const sistema = daCorrente ? r2(daCorrente.saldo_sistema + (ap?.sistema ?? 0)) : null;
  const dif = banco !== null && sistema !== null ? r2(banco - sistema) : null;
  const valor = (v: number | null) => (v === null ? <span className="text-muted-foreground">—</span> : moeda(v));
  const divisao = (corrente: number | null, daAplicacao: number) => (
    <span className="mt-0.5 grid grid-cols-[auto_auto] gap-x-2 text-[11px] leading-tight text-muted-foreground" title={ap ? `A aplicação é a ${ap.nome}.` : undefined}>
      <span>Corrente</span>
      <span className="text-right font-mono">{corrente === null ? "—" : moeda(corrente || 0)}</span>
      <span>Aplicação</span>
      <span className="text-right font-mono">{moeda(daAplicacao)}</span>
    </span>
  );
  const explicacao = ap
    ? `A conta inteira: a corrente mais a ${ap.nome}, a aplicação automática para onde o banco varre o saldo no fim do dia. No banco, a corrente pelo extrato e a aplicação pelas aplicações e resgates desse mesmo extrato. No sistema, o saldo das duas contas.`
    : "No banco, o saldo do extrato importado. No sistema, o saldo inicial da conta mais tudo o que foi conciliado e baixado até o dia.";
  return (
    <div className="ml-auto flex flex-col gap-1.5 rounded-xl border border-border bg-muted/40 px-4 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Saldo no fim {data ? `de ${ddmm(data)}` : "do dia"}
          <InfoDica texto={explicacao} />
        </span>
        {!daCorrente ? null : dif === null ? (
          <span className="text-xs font-semibold text-muted-foreground">Extrato sem saldo</span>
        ) : Math.round(dif * 100) === 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
            <CheckCheck className="h-3.5 w-3.5" /> Bate
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
            <AlertTriangle className="h-3.5 w-3.5" /> Diferença {moeda(Math.abs(dif))}
          </span>
        )}
      </div>
      <div className="flex items-end gap-6">
        <div className="flex flex-col">
          <span className="text-[11px] uppercase tracking-wider text-muted-foreground">No banco</span>
          <span className="font-mono text-xl font-bold leading-tight tabular-nums">{valor(banco)}</span>
          {ap && divisao(daCorrente?.saldo_banco ?? null, ap.banco)}
        </div>
        <div className="flex flex-col border-l border-border pl-6">
          <span className="text-[11px] uppercase tracking-wider text-muted-foreground">No sistema</span>
          <span className="font-mono text-xl font-bold leading-tight tabular-nums">{valor(sistema)}</span>
          {ap && divisao(daCorrente?.saldo_sistema ?? null, ap.sistema)}
        </div>
      </div>
      {/* A aplicação sem extrato: o último saldo informado e o botão que abre o
          diálogo da 336 para ela, na data do dia aberto (decisão 340). */}
      {ap?.conta_id && (
        <div className="flex items-center justify-between gap-3 border-t border-border pt-1.5 text-[11px] text-muted-foreground">
          <span className="truncate" title={`Aplicação: ${ap.nome}`}>
            {ap.informado ? (
              <>
                Aplicação informada em {ddmm(ap.informado.data)}: <span className="font-mono">{moeda(ap.informado.valor)}</span>
              </>
            ) : (
              <>Aplicação sem saldo informado do banco</>
            )}
          </span>
          <button
            type="button"
            onClick={() => setInformando(true)}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border bg-white px-2 text-[11px] font-semibold text-foreground hover:border-california-red/40 hover:text-california-red"
            title={`Informar o saldo que o aplicativo do banco mostra na ${ap.nome}: a diferença para o sistema vira o rendimento (decisão 336).`}
          >
            Informar saldo
          </button>
        </div>
      )}
      {informando && ap?.conta_id && (
        <DialogoInformarSaldo
          conta={{ id: ap.conta_id, nome: ap.nome, banco: ap.banco_da_conta ?? "" }}
          hoje={data}
          onFechar={() => setInformando(false)}
        />
      )}
    </div>
  );
}

/** Os créditos e os débitos do dia, do banco e do sistema, com a diferença de cada um. */
function QuadroDosTotais({ totais }: { totais: TotaisDoDia }) {
  const { banco, sistema } = totais;
  const dif = (a: number, b: number) => {
    const d = r2(a - b);
    return Math.round(d * 100) === 0 ? <span className="text-emerald-700">Bate ✓</span> : <span className="text-california-red">{moeda(Math.abs(d))}</span>;
  };
  const cab = "px-3 pb-1 text-right text-[11px] font-normal uppercase tracking-wider text-muted-foreground";
  const rot = "py-0.5 pr-3 text-left text-[11px] uppercase tracking-wider text-muted-foreground";
  const val = "px-3 py-0.5 text-right font-mono text-sm font-semibold whitespace-nowrap";
  return (
    <table className="table-fixed border-separate border-spacing-0">
      <colgroup>
        <col style={{ width: 118 }} />
        <col style={{ width: 168 }} />
        <col style={{ width: 168 }} />
        <col style={{ width: 168 }} />
      </colgroup>
      <thead>
        <tr>
          <th />
          <th className={cab}>Créditos</th>
          <th className={cab}>Débitos</th>
          <th className={cab}>Líquido</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th className={rot}>
            <span className="inline-flex items-center gap-1">
              No banco
              <InfoDica texto="As linhas do banco do dia (a ignorada fica de fora): o que entrou, o que saiu e o líquido." />
            </span>
          </th>
          <td className={cn(val, "text-emerald-700")}>{comSinal(banco.creditos)}</td>
          <td className={cn(val, "text-california-red")}>{comSinal(banco.debitos)}</td>
          <td className={val}>{comSinal(r2(banco.creditos + banco.debitos))}</td>
        </tr>
        <tr>
          <th className={rot}>
            <span className="inline-flex items-center gap-1">
              No sistema
              <InfoDica texto="O que o sistema tem neste dia: o que já foi conciliado e as baixas ainda sem linha no banco. A linha acertada entra quando for conciliada." />
            </span>
          </th>
          <td className={cn(val, "text-emerald-700")}>{comSinal(sistema.creditos)}</td>
          <td className={cn(val, "text-california-red")}>{comSinal(sistema.debitos)}</td>
          <td className={val}>{comSinal(r2(sistema.creditos + sistema.debitos))}</td>
        </tr>
        <tr>
          <th className={cn(rot, "border-t border-border pt-1")}>
            <span className="inline-flex items-center gap-1">
              Diferença
              <InfoDica texto="Some quando cada linha do banco do dia tiver o seu lançamento, e cada baixa do dia a sua linha." />
            </span>
          </th>
          <td className={cn(val, "border-t border-border pt-1")}>{dif(banco.creditos, sistema.creditos)}</td>
          <td className={cn(val, "border-t border-border pt-1")}>{dif(banco.debitos, sistema.debitos)}</td>
          <td className={cn(val, "border-t border-border pt-1")}>{dif(banco.creditos + banco.debitos, sistema.creditos + sistema.debitos)}</td>
        </tr>
      </tbody>
    </table>
  );
}
