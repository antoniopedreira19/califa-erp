/**
 * Organograma de pessoas (decisão 323): regras puras, sem I/O.
 *
 * A árvore sai do líder informado no cadastro. Quem tem mais de um líder
 * aparece uma vez só, na equipe do principal, que hoje é o `lider_id` do
 * cadastro (o vínculo mais antigo). Os outros líderes mostram a pessoa na
 * linha "Também lidera". O nível (N1 a N5) vem do cadastro e só aparece na
 * tela: etiqueta, filtro e a visão por nível (decisão 323).
 */

export type PessoaOrg = {
  id: string;
  nome: string;
  funcao: string;
  area: string | null;
  empresa: string | null;
  regional: string | null;
  fotoUrl: string | null;
  /** Código do nível do cadastro (N1 a N5); null quando não tem. */
  nivel: string | null;
  /** Ids (de colaborador) dos líderes ativos. O primeiro é o principal. */
  lideres: string[];
};

export type NoOrg = { pessoa: PessoaOrg; filhos: NoOrg[]; total: number };

/**
 * Líderes de uma pessoa, do principal para os outros, traduzidos de login
 * (`profiles.id`) para colaborador. Líder sem cadastro ativo fica de fora:
 * ele não está na árvore.
 */
export function lideresAtivos(
  liderPrincipal: string | null,
  outros: string[],
  colaboradorPorLogin: ReadonlyMap<string, string>,
): string[] {
  const logins = liderPrincipal ? [liderPrincipal, ...outros] : outros;
  return [...new Set(logins.flatMap((l) => colaboradorPorLogin.get(l) ?? []))];
}

export function montarArvore(pessoas: PessoaOrg[]): {
  /** Quem está no topo e tem equipe. */
  raizes: NoOrg[];
  /** Sem líder e sem equipe. */
  soltos: NoOrg[];
} {
  const ids = new Set(pessoas.map((p) => p.id));
  const equipe = new Map<string, PessoaOrg[]>();
  const semLider: PessoaOrg[] = [];
  for (const p of pessoas) {
    const principal = p.lideres.find((l) => l !== p.id && ids.has(l));
    if (!principal) semLider.push(p);
    else if (equipe.has(principal)) equipe.get(principal)!.push(p);
    else equipe.set(principal, [p]);
  }

  // `vistos` corta o círculo (A lidera B, que lidera A) em vez de travar.
  const vistos = new Set<string>();
  const montar = (p: PessoaOrg): NoOrg => {
    vistos.add(p.id);
    const filhos = (equipe.get(p.id) ?? []).filter((f) => !vistos.has(f.id)).map(montar);
    filhos.sort(maiorEquipePrimeiro);
    return { pessoa: p, filhos, total: filhos.reduce((s, f) => s + 1 + f.total, 0) };
  };
  const topo = semLider.map(montar);
  // Quem só existe dentro de um círculo não tem topo: entra como raiz, para
  // ninguém sumir da tela.
  for (const p of pessoas) if (!vistos.has(p.id)) topo.push(montar(p));
  topo.sort(maiorEquipePrimeiro);
  // Quem só lidera como segundo líder também fica na árvore.
  const lideram = new Set(pessoas.flatMap((p) => p.lideres));
  return {
    raizes: topo.filter((n) => lideram.has(n.pessoa.id)),
    soltos: topo.filter((n) => !lideram.has(n.pessoa.id)),
  };
}

function maiorEquipePrimeiro(a: NoOrg, b: NoOrg): number {
  return b.total - a.total || a.pessoa.nome.localeCompare(b.pessoa.nome, "pt-BR");
}

/** Deixa só quem atende ao filtro e a cadeia de líderes acima. */
export function podar(nos: NoOrg[], atende: (p: PessoaOrg) => boolean): NoOrg[] {
  return nos.flatMap((n) => {
    const filhos = podar(n.filhos, atende);
    return filhos.length > 0 || atende(n.pessoa) ? [{ ...n, filhos }] : [];
  });
}

/** Ids dos líderes acima da pessoa, pelo líder principal. */
export function acimaDe(id: string, porId: ReadonlyMap<string, PessoaOrg>): Set<string> {
  const acima = new Set<string>();
  for (let l = porId.get(id)?.lideres[0]; l && !acima.has(l); l = porId.get(l)?.lideres[0]) acima.add(l);
  return acima;
}
