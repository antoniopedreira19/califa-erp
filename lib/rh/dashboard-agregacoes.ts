// Agregações puras pro People Dashboard — sem Supabase, inputs são arrays simples
// pros testes serem triviais. Toda função retorna estruturas prontas pra UI.

export type ColaboradorMinimo = {
  id: string;
  status: "ativo" | "inativo";
  data_admissao: string;
  data_encerramento: string | null;
  empresa_id: string | null;
  regional_id: string | null;
  area: string | null;
  genero_identidade: string | null;
  etnia: string | null;
  orientacao_sexual: string | null;
  pcd: string | null;
  possui_filhos: boolean | null;
};

export type RescisaoMinima = {
  colaborador_id: string;
  data_rescisao: string;
};

export type MovimentoMensal = {
  mes: number;
  contratacoes: number;
  rescisoes: number;
};

export type ComposicaoItem = {
  chave: string;
  label: string;
  total: number;
};

export type DiversidadeBloco = {
  chave: string;
  label: string;
  fatias: Array<{ chave: string; label: string; total: number }>;
  naoInformado: number;
};

function anoDe(dataIso: string): number {
  return Number(dataIso.slice(0, 4));
}

function mesDe(dataIso: string): number {
  return Number(dataIso.slice(5, 7));
}

export function agregarMovimentoMensal(input: {
  ano: number;
  colaboradores: Array<Pick<ColaboradorMinimo, "id" | "data_admissao" | "empresa_id">>;
  rescisoes: Array<RescisaoMinima & { empresa_id: string | null }>;
  empresaFiltrada: string | null;
}): MovimentoMensal[] {
  const resultado: MovimentoMensal[] = Array.from({ length: 12 }, (_v, i) => ({
    mes: i + 1,
    contratacoes: 0,
    rescisoes: 0,
  }));
  for (const c of input.colaboradores) {
    if (anoDe(c.data_admissao) !== input.ano) continue;
    if (input.empresaFiltrada && c.empresa_id !== input.empresaFiltrada) continue;
    resultado[mesDe(c.data_admissao) - 1].contratacoes += 1;
  }
  for (const r of input.rescisoes) {
    if (anoDe(r.data_rescisao) !== input.ano) continue;
    if (input.empresaFiltrada && r.empresa_id !== input.empresaFiltrada) continue;
    resultado[mesDe(r.data_rescisao) - 1].rescisoes += 1;
  }
  return resultado;
}

function limitarFatias(
  itens: ComposicaoItem[],
  maximoVisiveis: number,
): ComposicaoItem[] {
  if (itens.length <= maximoVisiveis) return itens;
  const visiveis = itens.slice(0, maximoVisiveis - 1);
  const extras = itens.slice(maximoVisiveis - 1);
  const totalOutros = extras.reduce((s, i) => s + i.total, 0);
  if (totalOutros === 0) return visiveis;
  visiveis.push({ chave: "__outros__", label: "Outros", total: totalOutros });
  return visiveis;
}

export function agregarComposicao(
  colaboradoresAtivos: Array<Pick<ColaboradorMinimo, "id" | "empresa_id" | "regional_id" | "area">>,
  labels: { empresas: Map<string, string>; regionais: Map<string, string> },
  empresaFiltrada: string | null,
): { porEmpresa: ComposicaoItem[]; porRegional: ComposicaoItem[]; porArea: ComposicaoItem[] } {
  const populacao = empresaFiltrada
    ? colaboradoresAtivos.filter((c) => c.empresa_id === empresaFiltrada)
    : colaboradoresAtivos;

  const contagem = (
    pegarChave: (c: (typeof populacao)[number]) => string | null,
    rotular: (chave: string | null) => { chave: string; label: string },
  ): ComposicaoItem[] => {
    const mapa = new Map<string, ComposicaoItem>();
    for (const c of populacao) {
      const raw = pegarChave(c);
      const { chave, label } = rotular(raw);
      const existente = mapa.get(chave);
      if (existente) existente.total += 1;
      else mapa.set(chave, { chave, label, total: 1 });
    }
    return Array.from(mapa.values()).sort((a, b) => b.total - a.total);
  };

  const porEmpresa = contagem(
    (c) => c.empresa_id,
    (chave) =>
      chave === null
        ? { chave: "__sem_empresa__", label: "Sem empresa" }
        : { chave, label: labels.empresas.get(chave) ?? "—" },
  );
  const porRegional = contagem(
    (c) => c.regional_id,
    (chave) =>
      chave === null
        ? { chave: "__sem_regional__", label: "Sem regional" }
        : { chave, label: labels.regionais.get(chave) ?? "—" },
  );
  const porArea = contagem(
    (c) => (c.area && c.area.trim() ? c.area.trim() : null),
    (chave) =>
      chave === null ? { chave: "__sem_area__", label: "Sem área" } : { chave, label: chave },
  );

  return {
    porEmpresa: limitarFatias(porEmpresa, 8),
    porRegional: limitarFatias(porRegional, 8),
    porArea: limitarFatias(porArea, 8),
  };
}

function rotuloEnum(mapa: Record<string, string>, valor: string): string {
  return mapa[valor] ?? valor;
}

function contarEnum(
  colabs: ReadonlyArray<{ [k: string]: unknown }>,
  campo: string,
): { contagens: Record<string, number>; naoInformado: number } {
  const contagens: Record<string, number> = {};
  let naoInformado = 0;
  for (const c of colabs) {
    const v = c[campo];
    if (v === null || v === undefined || v === "prefiro_nao_informar") {
      naoInformado += 1;
      continue;
    }
    const chave = String(v);
    contagens[chave] = (contagens[chave] ?? 0) + 1;
  }
  return { contagens, naoInformado };
}

export function agregarDiversidade(
  colaboradoresAtivos: Array<
    Pick<
      ColaboradorMinimo,
      "genero_identidade" | "etnia" | "orientacao_sexual" | "pcd" | "possui_filhos"
    >
  >,
): DiversidadeBloco[] {
  const generoRaw = contarEnum(colaboradoresAtivos, "genero_identidade");
  const etniaRaw = contarEnum(colaboradoresAtivos, "etnia");
  const orientacaoRaw = contarEnum(colaboradoresAtivos, "orientacao_sexual");
  const pcdRaw = contarEnum(colaboradoresAtivos, "pcd");

  // pais_maes: possui_filhos true/false; null = naoInformado
  let paisSim = 0;
  let paisNao = 0;
  let paisNaoInformado = 0;
  for (const c of colaboradoresAtivos) {
    if (c.possui_filhos === true) paisSim += 1;
    else if (c.possui_filhos === false) paisNao += 1;
    else paisNaoInformado += 1;
  }

  const LABELS_ETNIA: Record<string, string> = {
    branca: "Branca",
    preta: "Preta",
    parda: "Parda",
    amarela: "Amarela",
    indigena: "Indígena",
  };
  const LABELS_ORIENT: Record<string, string> = {
    heterossexual: "Heterossexual",
    homossexual: "Homossexual",
    bissexual: "Bissexual",
    assexual: "Assexual",
    pansexual: "Pansexual",
    outro: "Outro",
  };
  const LABELS_PCD: Record<string, string> = { sim: "Sim", nao: "Não" };

  const fatiasDe = (
    contagens: Record<string, number>,
    labelsMapa: Record<string, string>,
  ): Array<{ chave: string; label: string; total: number }> =>
    Object.entries(contagens)
      .map(([chave, total]) => ({ chave, label: rotuloEnum(labelsMapa, chave), total }))
      .sort((a, b) => b.total - a.total);

  return [
    {
      chave: "genero",
      label: "Gênero",
      fatias: montarFatiasDeGenero(generoRaw.contagens),
      naoInformado: generoRaw.naoInformado,
    },
    {
      chave: "etnia",
      label: "Etnia",
      fatias: fatiasDe(etniaRaw.contagens, LABELS_ETNIA),
      naoInformado: etniaRaw.naoInformado,
    },
    {
      chave: "orientacao",
      label: "Orientação sexual",
      fatias: fatiasDe(orientacaoRaw.contagens, LABELS_ORIENT),
      naoInformado: orientacaoRaw.naoInformado,
    },
    {
      chave: "pcd",
      label: "PCD",
      fatias: fatiasDe(pcdRaw.contagens, LABELS_PCD),
      naoInformado: pcdRaw.naoInformado,
    },
    {
      chave: "pais_maes",
      label: "Pais / Mães",
      fatias: [
        { chave: "sim", label: "Sim", total: paisSim },
        { chave: "nao", label: "Não", total: paisNao },
      ].filter((f) => f.total > 0),
      naoInformado: paisNaoInformado,
    },
  ];
}

export function reconstruirHeadcountAtivoAoFimDe(
  dataFimIso: string,
  colaboradores: Array<Pick<ColaboradorMinimo, "data_admissao" | "data_encerramento" | "empresa_id">>,
  empresaFiltrada: string | null,
): number {
  let total = 0;
  for (const c of colaboradores) {
    if (c.data_admissao > dataFimIso) continue;
    if (c.data_encerramento && c.data_encerramento < dataFimIso) continue;
    if (empresaFiltrada && c.empresa_id !== empresaFiltrada) continue;
    total += 1;
  }
  return total;
}

function ultimoDiaDoMes(ano: number, mes: number): string {
  // mes 1..12
  const d = new Date(Date.UTC(ano, mes, 0));
  const yyyy = d.getUTCFullYear().toString().padStart(4, "0");
  const mm = (d.getUTCMonth() + 1).toString().padStart(2, "0");
  const dd = d.getUTCDate().toString().padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function calcularTurnoverAnualizado(input: {
  ano: number;
  hojeIso: string;
  colaboradores: Array<Pick<ColaboradorMinimo, "data_admissao" | "data_encerramento" | "empresa_id">>;
  rescisoes: Array<RescisaoMinima & { empresa_id: string | null }>;
  empresaFiltrada: string | null;
}): number {
  // Meses decorridos do ano = mês de hojeIso (jan=1, dez=12). Se hoje é de outro ano, usa 12.
  const anoHoje = anoDe(input.hojeIso);
  const mesesDecorridos = anoHoje === input.ano ? mesDe(input.hojeIso) : 12;
  if (mesesDecorridos <= 0) return 0;

  // Rescisões YTD (somente ano filtrado)
  const rescisoesYtd = input.rescisoes.filter(
    (r) =>
      anoDe(r.data_rescisao) === input.ano &&
      (!input.empresaFiltrada || r.empresa_id === input.empresaFiltrada),
  ).length;

  // Headcount médio = média do headcount ao fim de cada mês decorrido
  let soma = 0;
  for (let m = 1; m <= mesesDecorridos; m++) {
    soma += reconstruirHeadcountAtivoAoFimDe(
      ultimoDiaDoMes(input.ano, m),
      input.colaboradores,
      input.empresaFiltrada,
    );
  }
  const headcountMedio = soma / mesesDecorridos;
  if (headcountMedio === 0) return 0;

  return (rescisoesYtd / headcountMedio) * (12 / mesesDecorridos);
}

export function montarFatiasDeGenero(
  contagens: Record<string, number>,
): Array<{ chave: string; label: string; total: number }> {
  return [
    { chave: "mulher_cis", label: "Mulher cis", total: contagens.mulher_cis ?? 0 },
    { chave: "mulher_trans", label: "Mulher trans", total: contagens.mulher_trans ?? 0 },
    { chave: "homem_cis", label: "Homem cis", total: contagens.homem_cis ?? 0 },
    { chave: "homem_trans", label: "Homem trans", total: contagens.homem_trans ?? 0 },
    { chave: "nao_binario", label: "Não-binário", total: contagens.nao_binario ?? 0 },
    { chave: "outro", label: "Outro", total: contagens.outro ?? 0 },
  ]
    .filter((f) => f.total > 0)
    .sort((a, b) => b.total - a.total);
}
