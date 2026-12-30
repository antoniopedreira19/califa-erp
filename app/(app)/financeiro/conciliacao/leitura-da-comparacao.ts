/**
 * Decisão 368: o que o pé da Movimentação diz em palavras sobre os saldos do
 * sistema e do banco, e a conta de somar do lado do sistema. Puro, testável.
 */
import { formatCurrency } from "@/lib/utils";
import { motivoParaNaoFechar, type ConferenciaDaConta } from "./conferencia-dados";
import type { LinhaDaMovimentacao, ResumoDaMovimentacao } from "./movimentacao-tipos";

const r2 = (v: number) => Math.round(v * 100) / 100 || 0;
export const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const bate = (v: number) => Math.abs(v) < 0.005;
export const lancamentos = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "lançamento" : "lançamentos"}`;

/** O número sem o "R$": a tabela da Movimentação e as contas do pé. */
export function semCifrao(n: number): string {
  return (bate(n) ? 0 : n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Do saldo anterior ao previsto, só com o que está no sistema. */
export function contaDoSistema(r: ResumoDaMovimentacao) {
  const realizado = r2(r.saldoAnterior + r.entradasRealizadas - r.saidasRealizadas);
  const abertoAntes = r2(r.atrasadosAntes + r.previstosAntes);
  return { realizado, abertoAntes, previsto: r2(realizado + abertoAntes + r.entradasPrevistas - r.saidasPrevistas) };
}

/** O que a comparação quer dizer e o que fazer. */
export function lerComparacao(c: ConferenciaDaConta): { tom: "ok" | "alerta"; texto: string } {
  const u = c.ultimo;
  if (!u) return { tom: "alerta", texto: "Ainda não há saldo do banco para comparar. Clique em Informar saldo." };
  if (!bate(u.diferenca)) {
    const valor = formatCurrency(Math.abs(u.diferenca));
    return {
      tom: "alerta",
      texto:
        u.diferenca > 0
          ? `O banco tem ${valor} a mais que o sistema. Pode faltar lançar uma entrada, ou uma saída foi lançada a mais.`
          : `O banco tem ${valor} a menos que o sistema. Pode faltar lançar uma tarifa ou um pagamento, ou uma entrada foi lançada a mais.`,
    };
  }
  if (c.fechadoAte && c.fechadoAte >= u.data) return { tom: "ok", texto: `Os saldos são iguais e a conta está fechada até ${ddmm(c.fechadoAte)}.` };
  if (u.aConciliar.n > 0) {
    return { tom: "alerta", texto: `Os saldos são iguais, mas ${u.aConciliar.n === 1 ? "falta" : "faltam"} conciliar ${lancamentos(u.aConciliar.n)} até ${ddmm(u.data)} para fechar.` };
  }
  const motivo = motivoParaNaoFechar(c);
  return motivo ? { tom: "alerta", texto: motivo } : { tom: "ok", texto: `Os saldos são iguais e tudo está conciliado: já pode fechar até ${ddmm(u.data)}.` };
}

/** De onde vem a conta que o sistema sugere para o título em aberto. */
export function motivoDaSugestao(l: Pick<LinhaDaMovimentacao, "credito" | "empresa" | "sugestaoDe">): string {
  if (l.sugestaoDe === "lancamento") return "É a conta informada no próprio lançamento.";
  if (l.sugestaoDe === "empresa") {
    return `Sugerida pelo sistema: ${l.empresa ?? "a empresa"} ${l.credito > 0 ? "recebe nesta conta" : "paga por esta conta"}.`;
  }
  return `Sugerida pelo sistema: é a conta padrão de ${l.credito > 0 ? "recebimentos" : "pagamentos"} do grupo.`;
}
