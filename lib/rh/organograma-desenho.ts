/**
 * Desenho do organograma de cima para baixo (decisão 323): onde fica cada cartão e cada
 * linha, em px. Puro, sem DOM.
 *
 * A equipe aberta usa o espaço livre embaixo dos vizinhos do líder; os
 * vizinhos só se afastam quando haveria sobreposição. É o que mantém a
 * árvore na largura da tela com uma equipe aberta.
 */
import type { NoOrg } from "./organograma";

export const CARTAO = { largura: 164, altura: 116 };
/** Entre os cartões de um quadro. */
export const VAO = 8;
/** Respiro interno do quadro, com a borda. */
export const MARGEM_QUADRO = 9;
/** Nomes na caixa "Também lidera" antes do "+N". */
export const NOMES_TAMBEM = 5;
export const ALTURA_NOME = 28;

const DESCE = 28; // do cartão até a linha que distribui a equipe
const CHEGA = 20; // dessa linha até a equipe
const ENTRE_IRMAOS = 12;
const FOLGA_VERTICAL = 16; // o contador passa da base do cartão
const ENTRE_ARVORES = 48;

type Retangulo = { x: number; y: number; w: number; h: number };
export type CaixaOrg = Retangulo &
  ({ tipo: "pessoa"; no: NoOrg } | { tipo: "quadro"; nos: NoOrg[] } | { tipo: "tambem"; id: string });
export type DesenhoOrg = { caixas: CaixaOrg[]; linhas: Retangulo[]; largura: number; altura: number };
type Bloco = { caixas: CaixaOrg[]; linhas: Retangulo[]; centro: number };

export const colunasDoQuadro = (n: number) => (n <= 6 ? 2 : n <= 15 ? 3 : 4);

/** Quem tem equipe ganha ramo próprio; quem não tem, a partir de 5, vai
 *  junto num quadro. As equipes maiores ficam no centro: abertas, sobra
 *  espaço dos dois lados e a árvore não passa da tela. */
function separar(filhos: NoOrg[], comEquipe: (no: NoOrg) => boolean): Array<NoOrg | NoOrg[]> {
  const com: NoOrg[] = [];
  // Vêm da maior para a menor: alterna as pontas.
  filhos.filter(comEquipe).forEach((f, i) => (i % 2 ? com.unshift(f) : com.push(f)));
  const sem = filhos.filter((f) => !comEquipe(f));
  return sem.length >= 5 ? [...com, sem] : [...com, ...sem];
}

function mover<T extends Retangulo>(rs: T[], dx: number, dy: number): T[] {
  return rs.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy }));
}

export function desenhar(
  raizes: NoOrg[],
  abertos: ReadonlySet<string>,
  /** Quantas pessoas têm este líder como segundo. */
  quantosTambem: (id: string) => number,
): DesenhoOrg {
  const comEquipe = (n: NoOrg) => n.filhos.length > 0 || quantosTambem(n.pessoa.id) > 0;

  const solta = (c: CaixaOrg): Bloco => ({ caixas: [c], linhas: [], centro: c.w / 2 });
  const quadro = (nos: NoOrg[]): Bloco => {
    const colunas = colunasDoQuadro(nos.length);
    const fileiras = Math.ceil(nos.length / colunas);
    return solta({
      tipo: "quadro", nos, x: 0, y: 0,
      w: colunas * CARTAO.largura + (colunas - 1) * VAO + 2 * MARGEM_QUADRO,
      h: fileiras * CARTAO.altura + (fileiras - 1) * VAO + 2 * MARGEM_QUADRO,
    });
  };

  const ramo = (no: NoOrg): Bloco => {
    const id = no.pessoa.id;
    const cartao: CaixaOrg = { tipo: "pessoa", no, x: 0, y: 0, w: CARTAO.largura, h: CARTAO.altura };
    if (!abertos.has(id)) return solta(cartao);
    const itens = separar(no.filhos, comEquipe).map((i) => (Array.isArray(i) ? quadro(i) : ramo(i)));
    const n = quantosTambem(id);
    if (n > 0) {
      const linhasDeNome = Math.min(n, NOMES_TAMBEM) + (n > NOMES_TAMBEM ? 1 : 0);
      itens.push(solta({ tipo: "tambem", id, x: 0, y: 0, w: CARTAO.largura, h: 36 + linhasDeNome * ALTURA_NOME }));
    }
    if (itens.length === 0) return solta(cartao);

    // Encosta cada irmão no anterior, sem sobrepor nada do que já está posto.
    const topo = CARTAO.altura + DESCE + CHEGA;
    const caixas: CaixaOrg[] = [];
    const linhas: Retangulo[] = [];
    const centros: number[] = [];
    for (const item of itens) {
      let dx = caixas.length === 0 ? 0 : -Infinity;
      for (const a of caixas) {
        for (const b of item.caixas) {
          const by = b.y + topo;
          if (a.y < by + b.h + FOLGA_VERTICAL && by < a.y + a.h + FOLGA_VERTICAL) {
            dx = Math.max(dx, a.x + a.w + ENTRE_IRMAOS - b.x);
          }
        }
      }
      caixas.push(...mover(item.caixas, dx, topo));
      linhas.push(...mover(item.linhas, dx, topo));
      centros.push(item.centro + dx);
    }

    const primeiro = centros[0];
    const ultimo = centros[centros.length - 1];
    const centro = (primeiro + ultimo) / 2;
    const barra = CARTAO.altura + DESCE;
    linhas.push({ x: centro, y: CARTAO.altura, w: 1, h: DESCE });
    if (ultimo > primeiro) linhas.push({ x: primeiro, y: barra, w: ultimo - primeiro + 1, h: 1 });
    for (const c of centros) linhas.push({ x: c, y: barra, w: 1, h: CHEGA });
    caixas.push({ ...cartao, x: centro - CARTAO.largura / 2 });
    return { caixas, linhas, centro };
  };

  // Uma árvore embaixo da outra, cada uma centrada.
  const arvores = raizes.map(ramo).map((b) => {
    const esquerda = Math.min(...b.caixas.map((c) => c.x));
    return {
      ...b, esquerda,
      largura: Math.max(...b.caixas.map((c) => c.x + c.w)) - esquerda,
      altura: Math.max(...b.caixas.map((c) => c.y + c.h)) + 12, // contador na base
    };
  });
  const largura = Math.max(0, ...arvores.map((a) => a.largura));
  const r: DesenhoOrg = { caixas: [], linhas: [], largura, altura: 0 };
  for (const a of arvores) {
    if (r.altura > 0) r.altura += ENTRE_ARVORES;
    const dx = (largura - a.largura) / 2 - a.esquerda;
    r.caixas.push(...mover(a.caixas, dx, r.altura));
    r.linhas.push(...mover(a.linhas, dx, r.altura));
    r.altura += a.altura;
  }
  return r;
}
