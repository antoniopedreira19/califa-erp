/**
 * As combinações de 2 a 6 valores que somam exatamente um alvo (o passo 4b
 * do motor: vários títulos da mesma contraparte pagos numa linha só do
 * banco). O motor só usa duas coisas delas: QUANTAS são (uma só é certeza;
 * mais de uma pede conferência, e o número vai no texto) e a PRIMEIRA, na
 * ordem em que a busca simples as acha (pelos índices, do menor para o maior).
 *
 * 10/12/2026 (caso 13 de docs/PERFORMANCE.md): a busca simples testa todas
 * as combinações, uma a uma. Com 82 títulos da mesma contraparte vencendo no
 * dia (Santander GoCrazy), são centenas de milhões por linha do banco: o
 * motor levava 79 s, com o navegador travado. `combinacoesQueSomam` dá a
 * mesma resposta sem testar todas: percorre só os começos de até 3 valores
 * e, para o resto (mais 1 a 3 valores), consulta uma tabela das somas de 1,
 * 2 e 3 valores, já separadas pelo menor índice. O custo passa de n⁶ para n³.
 *
 * Módulo puro: vale no motor e no teste, que confere uma contra a outra.
 */

/** Quantos valores uma combinação tem, no máximo e no mínimo. */
const MAXIMO = 6;
const MINIMO = 2;
/** Até aqui a busca simples é rápida o bastante (60 mil combinações). */
const POUCOS = 20;

export interface CombinacoesQueSomam {
  quantas: number;
  /** Os índices da primeira, em ordem; nulo, não há nenhuma. */
  primeira: number[] | null;
}

/**
 * A busca simples: todas as combinações, na ordem dos índices. É a regra de
 * referência (a que o motor sempre usou). Pode começar de um ponto já andado
 * (`de`, `somaInicial`, `jaEscolhidos`) e parar na primeira que achar.
 */
export function combinacoesQueSomamSimples(valores: number[], alvo: number, de = 0, somaInicial = 0, jaEscolhidos: number[] = [], pararNaPrimeira = false): CombinacoesQueSomam {
  const n = valores.length;
  const escolhidos = [...jaEscolhidos];
  let quantas = 0;
  let primeira: number[] | null = null;
  const busca = (ini: number, soma: number): boolean => {
    if (soma === alvo && escolhidos.length >= MINIMO) {
      quantas++;
      primeira ??= [...escolhidos];
      return pararNaPrimeira;
    }
    if (escolhidos.length === MAXIMO || soma >= alvo) return false;
    for (let i = ini; i < n; i++) {
      escolhidos.push(i);
      const parar = busca(i + 1, soma + valores[i]);
      escolhidos.pop();
      if (parar) return true;
    }
    return false;
  };
  busca(de, somaInicial);
  return { quantas, primeira };
}

/** Quantos itens de uma lista em ordem crescente são maiores que `x`. */
function maioresQue(lista: number[], x: number): number {
  let a = 0;
  let b = lista.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (lista[m] > x) b = m;
    else a = m + 1;
  }
  return lista.length - a;
}

/**
 * A mesma resposta da busca simples (`quantas` e `primeira`), sem testar
 * todas as combinações. Com poucos valores, ou com algum valor que não seja
 * positivo (a tabela conta com a soma crescendo a cada valor), é a própria
 * busca simples.
 */
export function combinacoesQueSomam(valores: number[], alvo: number): CombinacoesQueSomam {
  const n = valores.length;
  if (n <= POUCOS || valores.some((v) => !(v > 0))) return combinacoesQueSomamSimples(valores, alvo);

  // As somas de 1, 2 e 3 valores (até o alvo), cada uma com o menor índice de
  // quem a forma. O laço de fora anda pelo menor índice: as listas saem em ordem.
  const porSoma: Array<Map<number, number[]>> = [new Map(), new Map(), new Map(), new Map()];
  const guardar = (tamanho: number, soma: number, menorIndice: number) => {
    const m = porSoma[tamanho];
    const lista = m.get(soma);
    if (lista) lista.push(menorIndice);
    else m.set(soma, [menorIndice]);
  };
  for (let i = 0; i < n; i++) {
    const a = valores[i];
    if (a > alvo) continue;
    guardar(1, a, i);
    for (let j = i + 1; j < n; j++) {
      const ab = a + valores[j];
      if (ab > alvo) continue;
      guardar(2, ab, i);
      for (let k = j + 1; k < n; k++) {
        const abc = ab + valores[k];
        if (abc <= alvo) guardar(3, abc, i);
      }
    }
  }
  /** Quantos jeitos de completar `falta` com 1 a 3 valores de índice maior que `depoisDe`. */
  const jeitosDeCompletar = (falta: number, depoisDe: number): number => {
    let c = 0;
    for (let t = 1; t <= MAXIMO - 3; t++) {
      const lista = porSoma[t].get(falta);
      if (lista) c += maioresQue(lista, depoisDe);
    }
    return c;
  };

  let quantas = 0;
  let primeira: number[] | null = null;
  const escolhidos: number[] = [];
  // Os começos de até 3 valores, na ordem da busca simples.
  const comeco = (ini: number, soma: number): void => {
    if (soma === alvo && escolhidos.length >= MINIMO) {
      quantas++;
      primeira ??= [...escolhidos];
      return;
    }
    if (soma >= alvo) return;
    if (escolhidos.length === 3) {
      const jeitos = jeitosDeCompletar(alvo - soma, ini - 1);
      if (!jeitos) return;
      quantas += jeitos;
      // A primeira que fecha a partir deste começo: a busca simples, só daqui para baixo.
      primeira ??= combinacoesQueSomamSimples(valores, alvo, ini, soma, escolhidos, true).primeira;
      return;
    }
    for (let i = ini; i < n; i++) {
      escolhidos.push(i);
      comeco(i + 1, soma + valores[i]);
      escolhidos.pop();
    }
  };
  comeco(0, 0);
  return { quantas, primeira };
}
