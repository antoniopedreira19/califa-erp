/**
 * Decisão 370: as regras da entrada da Conciliação: a linha de cada conta, a situação
 * dela, a ordem por urgência e os números do topo. Módulo puro.
 */
import type { ContaResumo } from "./hub-periodo";

export interface ContaDaEntrada extends ContaResumo {
  /** Até quando a conciliação está fechada (decisão 205 e 358). */
  fechadaAte: string | null;
  /** Na corrente com aplicação: a aplicação no último dia do extrato. */
  aplicacaoNoExtrato: { ate: string; banco: number; sistema: number } | null;
  /** O último saldo informado à mão, com comprovante (decisões 336 e 358). */
  informado: { data: string; valor: number; sistema: number; aConciliar: number } | null;
  /** Lançamentos a conciliar até hoje, o mesmo número da Movimentação. */
  aConciliar: number;
  /** As contas mais usadas vêm sempre primeiro na empresa, nesta ordem. */
  principal: number | null;
  /** A Carteira Flash: recebe a carga e repassa (decisão 344). */
  ponte: boolean;
}

export type Situacao = "divergencia" | "pendencias" | "sem_banco" | "em_dia";
export type Chip = "todas" | "pendencias" | "divergencia" | "sem_banco" | "em_dia" | "inativas";

export interface Leitura {
  data: string;
  banco: number;
  /** O saldo do sistema no MESMO dia: a diferença só vale no mesmo dia. */
  sistema: number;
  diferenca: number;
  /** O que sobra da diferença depois das pendências: é a divergência. */
  naoExplicado: number;
  pendencias: number;
  origem: "extrato" | "informado";
  /** A parte da diferença que é rendimento da aplicação, ainda não lançado. */
  rendimento?: number;
}

/** Uma linha: a conta, ou a corrente com a aplicação automática (decisão 249). */
export interface LinhaDaEntrada {
  chave: string;
  conta: ContaDaEntrada;
  aplicacao: ContaDaEntrada | null;
  /** A corrente e a aplicação, uma a uma; vazio na conta sem par. */
  partes: Array<{ conta: ContaDaEntrada; leitura: Leitura | null }>;
  saldo: number;
  leitura: Leitura | null;
  pendencias: number;
  situacao: Situacao;
}

/** Arredonda ao centavo, sem o zero negativo. */
const r2 = (v: number) => Math.round(v * 100) / 100 || 0;
const zero = (v: number) => Math.abs(v) < 0.005;

function doExtrato(c: ContaDaEntrada): Leitura | null {
  const s = c.saldos;
  if (!s || s.saldoBanco === null) return null;
  const diferenca = r2(s.saldoBanco - s.conciliado - s.semLinha.soma);
  return {
    data: s.ate,
    banco: s.saldoBanco,
    sistema: r2(s.conciliado + s.semLinha.soma),
    diferenca,
    // Os dois saldos iguais não divergem, ainda que as linhas se compensem.
    naoExplicado: zero(diferenca) ? 0 : s.outras,
    pendencias: s.pendentes.n + s.semLinha.n,
    origem: "extrato",
  };
}

function doInformado(c: ContaDaEntrada): Leitura | null {
  const i = c.informado;
  if (!i) return null;
  const diferenca = r2(i.valor - i.sistema);
  return { data: i.data, banco: i.valor, sistema: i.sistema, diferenca, naoExplicado: diferenca, pendencias: i.aConciliar, origem: "informado" };
}

const maisNova = (a: Leitura | null, b: Leitura | null) => (!a ? b : !b || a.data >= b.data ? a : b);

/** O saldo do banco mais recente, do extrato importado ou informado à mão. */
export function lerBanco(c: ContaDaEntrada): Leitura | null {
  return maisNova(doExtrato(c), doInformado(c));
}

export function situacaoDa(l: Leitura | null, pendencias: number): Situacao {
  if (!l) return "sem_banco";
  if (!zero(l.naoExplicado)) return "divergencia";
  return pendencias > 0 || l.rendimento ? "pendencias" : "em_dia";
}

/** Até 2% do saldo da aplicação, a sobra é rendimento a lançar (decisão 336). */
export function rendimentoDa(diferenca: number, bancoDaAplicacao: number): number {
  return diferenca > 0.004 && diferenca <= r2(Math.abs(bancoDaAplicacao) * 0.02) + 0.004 ? diferenca : 0;
}

type Par = { total: Leitura; corrente: Leitura; aplicacao: Leitura };

/** A corrente e a aplicação automática somadas: para o banco é o mesmo
 *  dinheiro, e só vale com o saldo das duas no MESMO dia. */
function somar(corrente: Leitura | null, aplicacao: Leitura | null): Par | null {
  if (!corrente || !aplicacao || corrente.data !== aplicacao.data) return null;
  const diferenca = r2(corrente.diferenca + aplicacao.diferenca);
  const semExplicacao = zero(diferenca) ? 0 : r2(corrente.naoExplicado + aplicacao.naoExplicado);
  const rendimento = rendimentoDa(semExplicacao, aplicacao.banco);
  return {
    corrente,
    aplicacao,
    total: {
      data: corrente.data,
      banco: r2(corrente.banco + aplicacao.banco),
      sistema: r2(corrente.sistema + aplicacao.sistema),
      diferenca,
      naoExplicado: r2(semExplicacao - rendimento),
      pendencias: corrente.pendencias + aplicacao.pendencias,
      origem: corrente.origem,
      rendimento,
    },
  };
}

function lerPar(c: ContaDaEntrada, aplicacao: ContaDaEntrada): Par | null {
  const x = c.aplicacaoNoExtrato;
  const difX = x ? r2(x.banco - x.sistema) : 0;
  const extrato = somar(
    doExtrato(c),
    x && { data: x.ate, banco: x.banco, sistema: x.sistema, diferenca: difX, naoExplicado: difX, pendencias: 0, origem: "extrato" },
  );
  const informado = somar(doInformado(c), doInformado(aplicacao));
  return !extrato ? informado : !informado || extrato.total.data >= informado.total.data ? extrato : informado;
}

/** A aplicação automática ativa de uma corrente; com mais de uma, nenhuma
 *  (o mesmo critério de `_aplicacao_automatica` no banco). */
export function aplicacaoDa<T extends { id: string; tipo: string; correnteId: string | null; ativa: boolean }>(correnteId: string, contas: T[]): T | null {
  const dela = contas.filter((x) => x.correnteId === correnteId && x.ativa && x.tipo === "investimento");
  return dela.length === 1 ? dela[0] : null;
}

export function montarLinhas(contas: ContaDaEntrada[]): LinhaDaEntrada[] {
  const doPar = new Set<string>();
  const aplicacaoPor = new Map<string, ContaDaEntrada>();
  for (const c of contas) {
    const a = c.ativa ? aplicacaoDa(c.id, contas) : null;
    if (a) {
      aplicacaoPor.set(c.id, a);
      doPar.add(a.id);
    }
  }
  return contas
    .filter((c) => !doPar.has(c.id))
    .map((c) => {
      const aplicacao = aplicacaoPor.get(c.id) ?? null;
      const par = aplicacao ? lerPar(c, aplicacao) : null;
      const leitura = aplicacao ? (par?.total ?? null) : lerBanco(c);
      const pendencias = c.aConciliar + (aplicacao?.aConciliar ?? 0);
      return {
        chave: c.id,
        conta: c,
        aplicacao,
        partes: aplicacao
          ? [
              { conta: c, leitura: par?.corrente ?? null },
              { conta: aplicacao, leitura: par?.aplicacao ?? null },
            ]
          : [],
        saldo: r2(c.saldoAtual + (aplicacao?.saldoAtual ?? 0)),
        leitura,
        pendencias,
        situacao: situacaoDa(leitura, pendencias),
      };
    });
}

const URGENCIA: Record<Situacao, number> = { divergencia: 0, pendencias: 1, sem_banco: 2, em_dia: 3 };
export function porUrgencia(a: LinhaDaEntrada, b: LinhaDaEntrada): number {
  return (
    (a.conta.principal ?? 99) - (b.conta.principal ?? 99) ||
    URGENCIA[a.situacao] - URGENCIA[b.situacao] ||
    b.pendencias - a.pendencias ||
    Math.abs(b.saldo) - Math.abs(a.saldo) ||
    a.conta.nome.localeCompare(b.conta.nome, "pt-BR")
  );
}

/** A divergência também aparece em "Com pendências" quando tem as duas coisas. */
export function noChip(l: LinhaDaEntrada, chip: Chip): boolean {
  if (chip === "inativas") return !l.conta.ativa;
  if (!l.conta.ativa) return false;
  if (chip === "todas") return true;
  if (chip === "pendencias") return l.pendencias > 0;
  return l.situacao === chip;
}

export function naBusca(l: LinhaDaEntrada, busca: string): boolean {
  const limpo = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const q = limpo(busca.trim());
  return !q || limpo(`${l.conta.nome} ${l.conta.banco} ${l.conta.empresaContabil} ${l.aplicacao?.nome ?? ""} ${l.conta.agenciaConta ?? ""}`).includes(q);
}
