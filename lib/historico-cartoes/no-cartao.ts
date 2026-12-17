/**
 * As faturas do histórico dentro do cartão cadastrado (decisão 334): o cartão
 * fica com as do próprio final e as dos finais que ele substituiu. Puro.
 */

import { chaveCompetencia, lerCompetencia, rotuloCurto, somarMeses } from "@/lib/cartoes/competencia";
import { cartoesDasFaturas, chaveDoCartao, type CartaoDoHistorico, type FaturaDoHistorico } from "./lancamento";

/** Uma fatura da planilha vista pelo cartão. */
export interface FaturaNoCartao {
  /** `AAAA-MM` do fechamento: a competência, como na fatura do sistema. */
  competencia: string;
  /** `AAAA-MM`: o mês que identifica a fatura no Histórico. */
  vencimento: string;
  /** Os cartões da planilha que têm fatura neste mês; quase sempre um. */
  chaves: string[];
  finais: string[];
  itens: number;
  total: number;
}

/** Um cartão da planilha que nenhum cartão cadastrado assumiu. */
export interface CartaoSemCadastro extends CartaoDoHistorico {
  /** `AAAA-MM`, pelo vencimento. */
  de: string;
  ate: string;
  faturas: number;
  total: number;
}

export function historicoPorCartao(
  cartoes: Array<{ id: string; ultimos_4_digitos: string; finais_anteriores: string[] }>,
  faturas: FaturaDoHistorico[],
  /** Finais de cartões inativos no cadastro: estão encerrados, e não "sem cadastro". */
  finaisInativos: string[] = [],
): { porCartao: Record<string, FaturaNoCartao[]>; semCadastro: CartaoSemCadastro[] } {
  const dono = new Map<string, string>();
  // O final do próprio cartão vence o que outro diz ter substituído.
  for (const c of cartoes) if (!dono.has(c.ultimos_4_digitos)) dono.set(c.ultimos_4_digitos, c.id);
  for (const c of cartoes) for (const f of c.finais_anteriores) if (!dono.has(f)) dono.set(f, c.id);

  const porCartao: Record<string, FaturaNoCartao[]> = {};
  const soltas: FaturaDoHistorico[] = [];
  for (const f of faturas) {
    const id = f.cartao_final ? dono.get(f.cartao_final) : undefined;
    if (!id) {
      soltas.push(f);
      continue;
    }
    const vencimento = f.fatura_vencimento.slice(0, 7);
    const lista = (porCartao[id] ??= []);
    const chave = chaveDoCartao({ cartaoFinal: f.cartao_final, titular: f.titular });
    const mesma = lista.find((x) => x.vencimento === vencimento);
    if (mesma) {
      mesma.chaves.push(chave);
      mesma.finais.push(f.cartao_final!);
      mesma.itens += f.itens;
      mesma.total = Math.round((mesma.total + Number(f.total)) * 100) / 100;
    } else {
      lista.push({
        // Na planilha, a fatura fecha no mês anterior ao do vencimento.
        competencia: chaveCompetencia(somarMeses(lerCompetencia(vencimento)!, -1)),
        vencimento,
        chaves: [chave],
        finais: [f.cartao_final!],
        itens: f.itens,
        total: Number(f.total),
      });
    }
  }
  for (const lista of Object.values(porCartao)) lista.sort((a, b) => b.vencimento.localeCompare(a.vencimento));

  const semCadastro = cartoesDasFaturas(soltas).map((c) => {
    const dele = soltas.filter((f) => chaveDoCartao({ cartaoFinal: f.cartao_final, titular: f.titular }) === c.chave);
    const meses = dele.map((f) => f.fatura_vencimento.slice(0, 7)).sort();
    return {
      ...c,
      emUso: c.emUso && !(c.final && finaisInativos.includes(c.final)),
      de: meses[0],
      ate: meses[meses.length - 1],
      faturas: dele.length,
      total: Math.round(dele.reduce((s, f) => s + Number(f.total), 0) * 100) / 100,
    };
  });
  return { porCartao, semCadastro };
}

/** Um final da planilha, para o cadastro dizer quais o cartão substituiu. */
export interface FinalDoHistorico {
  final: string;
  rotulo: string;
}

/** Os finais da planilha, do que teve fatura por último ao mais antigo. */
export function finaisDoHistorico(faturas: FaturaDoHistorico[]): FinalDoHistorico[] {
  const m = new Map<string, { titular: string; bandeira: string | null; de: string; ate: string }>();
  for (const f of faturas) {
    if (!f.cartao_final) continue;
    const mes = f.fatura_vencimento.slice(0, 7);
    const c = m.get(f.cartao_final);
    if (!c) m.set(f.cartao_final, { titular: f.titular, bandeira: f.bandeira, de: mes, ate: mes });
    else {
      c.bandeira ??= f.bandeira;
      if (mes < c.de) c.de = mes;
      if (mes > c.ate) c.ate = mes;
    }
  }
  const rotulo = (s: string) => rotuloCurto(lerCompetencia(s)!);
  return [...m.entries()]
    .sort(([, a], [, b]) => b.ate.localeCompare(a.ate) || b.de.localeCompare(a.de))
    .map(([final, c]) => ({
      final,
      rotulo: [c.titular, c.bandeira, `${rotulo(c.de)} a ${rotulo(c.ate)}`].filter(Boolean).join(" · "),
    }));
}
