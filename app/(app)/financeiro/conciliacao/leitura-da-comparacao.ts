/**
 * Decisão 368: o que o pé da Movimentação diz em palavras sobre os saldos do
 * sistema e do banco, e a conta de somar do lado do sistema. Puro, testável.
 */
import { formatCurrency } from "@/lib/utils";
import { motivoParaNaoFechar, type ConferenciaDaConta } from "./conferencia-dados";
import type { ResumoDaMovimentacao } from "./movimentacao-tipos";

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

/** A conta que o sistema supôs para o título em aberto, e de onde ela vem. */
export function sugestaoDaConta(
  l: { credito: number; contaDoPrevisto: "padrao" | "financeiro" | null },
  contaAberta: string,
  padrao: { entrada: string | null; saida: string | null },
): { conta: string | null; motivo: string } {
  const entrada = l.credito > 0;
  const doGrupo = entrada ? padrao.entrada : padrao.saida;
  // Fora da conta padrão sem ninguém ter escolhido: o lançamento já veio com
  // a conta (o rendimento de aplicação).
  if (l.contaDoPrevisto === "padrao" && doGrupo !== contaAberta) return { conta: contaAberta, motivo: "É a conta informada no próprio lançamento." };
  return { conta: doGrupo, motivo: `Sugerida pelo sistema: é a conta padrão de ${entrada ? "recebimentos" : "pagamentos"} do grupo.` };
}
