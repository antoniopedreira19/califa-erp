/**
 * "Juntos fecham a conta" (protótipo "Conciliação flexível", 08/12/2026):
 * as combinações de lançamentos do MESMO fornecedor que, somados, fecham a
 * linha do banco — o PIX que paga várias PPs de uma vez, umas já baixadas e
 * outras em aberto. No "Adicionar lançamento", um clique põe todos na linha;
 * "ver os N" abre cada um na grade antes.
 *
 * Limites, para a busca ficar instantânea e não sugerir o improvável: até 12
 * lançamentos por fornecedor (os mais perto da data do banco), combinações de
 * 2 a 5, ± 15 dias de cada um e até 5 dias de distância média. A soma fecha
 * com o banco no centavo: a sugestão é só da combinação exata (o arredondamento
 * da 307 com vários títulos, entrega 4, a pessoa monta na linha). A planilha fica de fora
 * (ela já tem a sua ligação mista, decisão 281). As 2 melhores: a mais perto
 * da data, depois a com menos lançamentos.
 *
 * Quem chama passa só o que está livre: o lançamento já escolhido em outra
 * linha não entra, porque a combinação vai de uma vez, sem a confirmação de
 * mover (revisão de 22/12/2026 da decisão 302).
 */

export interface ItemDaCombinacao {
  id: string;
  k: "baixa" | "titulo" | "planilha";
  data: string;
  valor: number;
  quem: string | null;
  descricao: string;
}

export interface Combinacao {
  ids: string[];
  soma: number;
  quem: string;
  /** Os tipos que entram ("baixado + em aberto"). */
  rotulos: string;
  /** A distância média, em dias, até a data do banco. */
  longe: number;
}

const ROTULO: Record<ItemDaCombinacao["k"], string> = { baixa: "baixado", titulo: "em aberto", planilha: "planilha" };
const r2 = (n: number) => Math.round(n * 100) / 100;
const cents = (n: number) => Math.round(n * 100);
const dias = (a: string, b: string) => Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86400000);

export function combinacoesQueFecham<T extends ItemDaCombinacao>(itens: readonly T[], falta: number, dataDoBanco: string): Combinacao[] {
  if (cents(falta) === 0) return [];
  const porQuem = new Map<string, T[]>();
  for (const x of itens) {
    if (!x.quem || x.k === "planilha" || Math.sign(x.valor) !== Math.sign(falta) || Math.abs(dias(x.data, dataDoBanco)) > 15) continue;
    const grupo = porQuem.get(x.quem) ?? [];
    grupo.push(x);
    porQuem.set(x.quem, grupo);
  }
  const achadas: Combinacao[] = [];
  for (const grupo of porQuem.values()) {
    const xs = [...grupo].sort((a, b) => Math.abs(dias(a.data, dataDoBanco)) - Math.abs(dias(b.data, dataDoBanco))).slice(0, 12);
    const n = xs.length;
    if (n < 2) continue;
    for (let m = 1; m < 1 << n; m++) {
      let bits = 0;
      for (let k = m; k; k &= k - 1) bits++;
      if (bits < 2 || bits > 5) continue;
      const escolhidos = xs.filter((_, k) => m & (1 << k));
      const soma = r2(escolhidos.reduce((t, x) => t + x.valor, 0));
      if (cents(soma) !== cents(falta)) continue;
      const longe = escolhidos.reduce((t, x) => t + Math.abs(dias(x.data, dataDoBanco)), 0) / escolhidos.length;
      if (longe > 5) continue;
      achadas.push({
        ids: escolhidos.map((x) => x.id),
        soma,
        quem: xs[0].quem as string,
        rotulos: [...new Set(escolhidos.map((x) => ROTULO[x.k]))].join(" + "),
        longe,
      });
    }
  }
  return achadas.sort((a, b) => a.longe - b.longe || a.ids.length - b.ids.length).slice(0, 2);
}

/** O nome curto de cada lançamento na linha da combinação: o código (PP-, AV-, REC-), ou a descrição cortada. */
export function nomeCurto(descricao: string): string {
  return descricao.match(/\b(PP|AV|REC)-\d+/)?.[0] ?? (descricao.length > 34 ? descricao.slice(0, 32) + "…" : descricao);
}
