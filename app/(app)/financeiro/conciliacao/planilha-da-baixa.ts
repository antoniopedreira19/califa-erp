/**
 * A linha do banco que foi para a planilha quando o sistema já tinha a baixa
 * (08/12/2026). O mesmo pagamento ficava duas vezes: a linha conciliada pela
 * previsão da planilha e a baixa "sem linha no banco", que trava o mês. Na
 * Santander, verbas pagas em 24/11 e ligadas à previsão da Fin foram baixadas
 * pelo financeiro em 07/12, com a data de 04/12.
 *
 * Candidata: a linha conciliada só pela planilha (`historico`, sem grupo), de
 * valor igual ao da baixa e ao da soma das linhas da planilha dela, e que é
 * do MESMO pagamento: a planilha cita a PP da baixa (de qualquer dia), ou o
 * favorecido da planilha tem o nome de quem a baixa pagou (dois nomes em
 * comum, até 3 dias). Valor e data não bastam: em 30/11 a Santander tinha
 * vários 13º de mesmo valor para pessoas diferentes. E a linha cujo PIX
 * voltou ("DEVOLUCAO DE PIX", o mesmo valor de volta em até 3 dias, para o
 * mesmo favorecido) não entra: o pagamento não aconteceu, e a baixa não é
 * dela (03/12, quatro PJs). A devolução de outra pessoa, de mesmo valor no
 * mesmo dia, não tira a linha (03/12, dois PJs de 14.000,00).
 *
 * Módulo puro: vale na tela e no teste.
 */

import type { LinhaParaTroca } from "./banco-dados";

export interface BaixaSemLinha {
  data: string;
  /** Com sinal: o que sai é negativo. */
  valor: number;
  descricao: string;
  /** O fornecedor da baixa, quando tem (a avulsa da folha traz o nome na descrição). */
  quem?: string | null;
}

/** Palavras que não identificam ninguém: artigos e os termos da folha, da PP e do banco. */
const COMUNS = new Set(
  "de da do das dos e avulsa folha salario terceiro decimo pro labore servicos pj pp pix verba producao reembolso alimentacao ferias rescisao nao emite nf"
    .split(" "),
);

/** Os nomes de um texto, sem acento e sem as palavras comuns. */
export function nomesDoTexto(texto: string | null | undefined): Set<string> {
  const limpo = (texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return new Set(limpo.split(/[^a-z]+/).filter((w) => w.length >= 3 && !COMUNS.has(w)));
}

const nomesEmComum = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;

const centavos = (v: number) => Math.round(v * 100);
const dias = (a: string, b: string) => Math.abs(Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86_400_000;

/** O número da PP no texto ("PP-01641", "PP01641", "PP 1641"), sem zeros à esquerda; nulo sem PP. */
export function numeroDaPP(texto: string | null | undefined): string | null {
  const m = /\bPP\s*-?\s*0*(\d{1,6})\b/i.exec(texto ?? "");
  return m ? m[1] : null;
}

/** As linhas do banco ligadas só à planilha que registram o pagamento desta baixa, da mais próxima à mais distante. */
export function linhasDaPlanilhaDaBaixa<L extends LinhaParaTroca>(b: BaixaSemLinha, linhas: L[], janela = 3): L[] {
  const pp = numeroDaPP(b.descricao);
  const nomesDaBaixa = nomesDoTexto(`${b.quem ?? ""} ${b.descricao}`);
  // A devolução é do mesmo favorecido quando a planilha dela tem o nome dele;
  // a devolução ainda sem planilha (sem nome) conta como possível volta.
  const nomesDaLinha = (l: LinhaParaTroca) => nomesDoTexto(l.historicos.map((h) => h.fornecedor ?? "").join(" "));
  const voltou = (l: LinhaParaTroca) =>
    linhas.some(
      (d) =>
        centavos(d.valor) === -centavos(l.valor) &&
        d.data >= l.data &&
        dias(d.data, l.data) <= 3 &&
        /devolu/i.test(d.historico) &&
        (!d.historicos.length || nomesEmComum(nomesDaLinha(d), nomesDaLinha(l)) >= 2),
    );
  return linhas
    .filter((l) => {
      if (!l.conciliada || l.conciliadaComo !== "historico" || l.grupo || !l.historicos.length) return false;
      if (centavos(l.valor) !== centavos(b.valor)) return false;
      if (centavos(l.historicos.reduce((t, h) => t + h.valor, 0)) !== centavos(l.valor)) return false;
      // O PIX que voltou por último (10/12/2026): ele compara a linha com
      // todas as outras, e vinha antes dos testes baratos, para toda linha de
      // toda baixa sem linha. A resposta é a mesma, na ordem que for.
      if (voltou(l)) return false;
      const citaAPP = !!pp && l.historicos.some((h) => numeroDaPP(h.descricao) === pp);
      if (citaAPP) return true;
      const mesmoNome = l.historicos.every((h) => nomesEmComum(nomesDaBaixa, nomesDoTexto(`${h.fornecedor ?? ""} ${h.descricao ?? ""}`)) >= 2);
      return mesmoNome && dias(l.data, b.data) <= janela;
    })
    .sort((x, y) => dias(x.data, b.data) - dias(y.data, b.data));
}
