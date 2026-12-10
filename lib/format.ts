/**
 * Um formatador só, e não um novo a cada número (10/12/2026): montar o
 * `Intl.NumberFormat` custa muito mais do que formatar, e as planilhas chamam
 * isto milhares de vezes por desenho (na Conciliação automática de um dia com
 * 234 linhas pendentes eram segundos; caso 13 de docs/PERFORMANCE.md). O
 * texto que sai é o mesmo.
 */
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatBRL = (v: number) => BRL.format(v);

export const formatarData = (iso: string) =>
  new Date(iso + "T00:00:00").toLocaleDateString("pt-BR");
