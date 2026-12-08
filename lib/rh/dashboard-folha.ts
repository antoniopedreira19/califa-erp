// Agregação mensal de folha por tipo canônico pro People Dashboard.
// ADR 174: o ajuste de benefícios da view vw_dre_despesa_pessoal_ajustada_mensal
// soma no bruto do salário, não no líquido.

export type TipoFolha = "salario" | "ferias" | "decimo_terceiro" | "rescisao";

export type FolhaLinhaMensal = {
  mes: number;
  tipo: TipoFolha;
  bruto: number;
  liquido: number;
};

export type FolhaBrutaLinhaEntrada = {
  competencia_mes: number;
  competencia_ano: number;
  tipo: string;
  salario_base: number;
  desconto_beneficios: number;
  colaborador_empresa_id: string | null;
};

export type AjusteBeneficio = {
  ano: number;
  mes: number;
  valor_dre_pessoal_ajuste: number;
};

export function tipoFolhaCanonico(tipoBanco: string): TipoFolha | null {
  switch (tipoBanco) {
    case "salario":
      return "salario";
    case "ferias":
      return "ferias";
    case "rescisao":
      return "rescisao";
    case "decimo_terceiro_1a_parcela":
    case "decimo_terceiro_2a_parcela":
    case "decimo_terceiro_adiantamento":
      return "decimo_terceiro";
    default:
      return null;
  }
}

export function agregarFolhaMensal(
  linhas: FolhaBrutaLinhaEntrada[],
  ano: number,
  empresaFiltrada: string | null,
): FolhaLinhaMensal[] {
  const mapa = new Map<string, FolhaLinhaMensal>();
  for (const l of linhas) {
    if (l.competencia_ano !== ano) continue;
    if (empresaFiltrada && l.colaborador_empresa_id !== empresaFiltrada) continue;
    const tipoC = tipoFolhaCanonico(l.tipo);
    if (!tipoC) continue;
    const chave = `${l.competencia_mes}:${tipoC}`;
    const existente = mapa.get(chave);
    const bruto = Number(l.salario_base);
    const desc = Number(l.desconto_beneficios);
    if (existente) {
      existente.bruto += bruto;
      existente.liquido += bruto - desc;
    } else {
      mapa.set(chave, {
        mes: l.competencia_mes,
        tipo: tipoC,
        bruto,
        liquido: bruto - desc,
      });
    }
  }
  return Array.from(mapa.values()).sort((a, b) => a.mes - b.mes || a.tipo.localeCompare(b.tipo));
}

export function somarFolhaPorMes(
  linhas: FolhaLinhaMensal[],
  tiposAtivos: Set<TipoFolha>,
): Array<{ mes: number; bruto: number; liquido: number }> {
  const buckets = Array.from({ length: 12 }, (_v, i) => ({
    mes: i + 1,
    bruto: 0,
    liquido: 0,
  }));
  for (const l of linhas) {
    if (!tiposAtivos.has(l.tipo)) continue;
    const b = buckets[l.mes - 1];
    b.bruto += l.bruto;
    b.liquido += l.liquido;
  }
  return buckets;
}

export function totalDoMes(
  linhas: FolhaLinhaMensal[],
  mes: number,
  tiposAtivos: Set<TipoFolha>,
): { bruto: number; liquido: number } {
  let bruto = 0;
  let liquido = 0;
  for (const l of linhas) {
    if (l.mes !== mes) continue;
    if (!tiposAtivos.has(l.tipo)) continue;
    bruto += l.bruto;
    liquido += l.liquido;
  }
  return { bruto, liquido };
}

export function deltaPercentualMesVsMes(
  linhas: FolhaLinhaMensal[],
  mes: number,
): { bruto: { atual: number; anterior: number }; liquido: { atual: number; anterior: number } } {
  const todos: Set<TipoFolha> = new Set(["salario", "ferias", "decimo_terceiro", "rescisao"]);
  const atual = totalDoMes(linhas, mes, todos);
  const anterior = mes === 1 ? { bruto: 0, liquido: 0 } : totalDoMes(linhas, mes - 1, todos);
  return {
    bruto: { atual: atual.bruto, anterior: anterior.bruto },
    liquido: { atual: atual.liquido, anterior: anterior.liquido },
  };
}

export function aplicarAjusteBeneficios(
  linhasMensais: FolhaLinhaMensal[],
  ajustes: AjusteBeneficio[],
): FolhaLinhaMensal[] {
  const copia = linhasMensais.map((l) => ({ ...l }));
  for (const a of ajustes) {
    const alvo = copia.find((l) => l.mes === a.mes && l.tipo === "salario");
    // Review fix #6: só ajusta meses com folha de salário já enviada. Sem linha,
    // o ajuste é ignorado — evita inflar KPIs de meses futuros com ajuste sem
    // folha correspondente.
    if (alvo) {
      alvo.bruto += Number(a.valor_dre_pessoal_ajuste);
    }
  }
  return copia;
}
