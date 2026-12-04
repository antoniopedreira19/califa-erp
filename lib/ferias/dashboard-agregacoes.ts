import type { ColaboradorFeriasLancamento } from "@/lib/types";

export type LancamentoAgregado = Pick<
  ColaboradorFeriasLancamento,
  "id" | "colaborador_id" | "tipo" | "data_inicio" | "data_fim" | "dias" | "status"
>;

export type AgregacaoMes = {
  mes: number;
  total: number;
  concluidos: number;
  programados: number;
  colaboradores: Set<string>;
  lancamentos: LancamentoAgregado[];
};

export type AgregacaoRegional = {
  regional_id: string | null;
  regional_nome: string;
  colaboradores: number;
  lancamentos: LancamentoAgregado[];
};

export type AgregacaoLider = {
  lider_id: string | null;
  lider_nome: string;
  lider_funcao: string | null;
  colaboradores: number;
  lancamentos: LancamentoAgregado[];
};

export type AlocacaoRegionalItem = {
  regional_id: string;
  regional_nome: string;
  percentual: number;
};

const STATUS_ELEGIVEIS = new Set<ColaboradorFeriasLancamento["status"]>([
  "aguardando_gestor",
  "pendente_aprovacao",
  "aguardando_financeiro",
  "aprovado",
  "nf_anexada",
  "enviado_financeiro",
  "concluido",
]);

export function regionalDominante(
  itens: AlocacaoRegionalItem[],
): { id: string; nome: string } | null {
  if (itens.length === 0) return null;
  const ordenado = [...itens].sort((a, b) => {
    if (b.percentual !== a.percentual) return b.percentual - a.percentual;
    return a.regional_nome.localeCompare(b.regional_nome, "pt-BR");
  });
  const top = ordenado[0];
  return { id: top.regional_id, nome: top.regional_nome };
}

export function filtrarLancamentosElegiveis<
  T extends Pick<ColaboradorFeriasLancamento, "status" | "data_inicio">,
>(lancamentos: T[], anoVigente: number): T[] {
  const inicio = `${anoVigente}-01-01`;
  const fim = `${anoVigente}-12-31`;
  return lancamentos.filter(
    (l) =>
      STATUS_ELEGIVEIS.has(l.status) &&
      l.data_inicio >= inicio &&
      l.data_inicio <= fim,
  );
}

export function agruparPorMes(
  lancamentos: LancamentoAgregado[],
  _anoVigente: number,
): AgregacaoMes[] {
  const meses: AgregacaoMes[] = Array.from({ length: 12 }, (_, i) => ({
    mes: i + 1,
    total: 0,
    concluidos: 0,
    programados: 0,
    colaboradores: new Set<string>(),
    lancamentos: [],
  }));
  for (const l of lancamentos) {
    const mes = Number(l.data_inicio.slice(5, 7));
    if (mes < 1 || mes > 12) continue;
    const bucket = meses[mes - 1];
    bucket.total += 1;
    bucket.lancamentos.push(l);
    bucket.colaboradores.add(l.colaborador_id);
    if (l.status === "concluido") bucket.concluidos += 1;
    else bucket.programados += 1;
  }
  return meses;
}

export function agruparPorRegional(
  lancamentos: LancamentoAgregado[],
  regionalPorColaborador: Map<string, { id: string; nome: string } | null>,
): AgregacaoRegional[] {
  type Grupo = {
    nome: string;
    set: Set<string>;
    lancamentos: LancamentoAgregado[];
  };
  const grupos = new Map<string | null, Grupo>();

  for (const l of lancamentos) {
    const regional = regionalPorColaborador.get(l.colaborador_id) ?? null;
    const chave = regional?.id ?? null;
    const nome = regional?.nome ?? "Sem regional";
    let grupo = grupos.get(chave);
    if (!grupo) {
      grupo = { nome, set: new Set<string>(), lancamentos: [] };
      grupos.set(chave, grupo);
    }
    grupo.set.add(l.colaborador_id);
    grupo.lancamentos.push(l);
  }

  const resultado: AgregacaoRegional[] = [];
  for (const [chave, grupo] of grupos) {
    resultado.push({
      regional_id: chave,
      regional_nome: grupo.nome,
      colaboradores: grupo.set.size,
      lancamentos: grupo.lancamentos,
    });
  }
  resultado.sort((a, b) => b.colaboradores - a.colaboradores);
  return resultado;
}

export function agruparPorLider(
  lancamentos: LancamentoAgregado[],
  liderPorColaborador: Map<
    string,
    { id: string; nome: string; funcao: string | null } | null
  >,
): AgregacaoLider[] {
  type Grupo = {
    nome: string;
    funcao: string | null;
    set: Set<string>;
    lancamentos: LancamentoAgregado[];
  };
  const grupos = new Map<string | null, Grupo>();

  for (const l of lancamentos) {
    const lider = liderPorColaborador.get(l.colaborador_id) ?? null;
    const chave = lider?.id ?? null;
    const nome = lider?.nome ?? "Sem líder";
    const funcao = lider?.funcao ?? null;
    let grupo = grupos.get(chave);
    if (!grupo) {
      grupo = { nome, funcao, set: new Set<string>(), lancamentos: [] };
      grupos.set(chave, grupo);
    }
    grupo.set.add(l.colaborador_id);
    grupo.lancamentos.push(l);
  }

  const resultado: AgregacaoLider[] = [];
  for (const [chave, grupo] of grupos) {
    resultado.push({
      lider_id: chave,
      lider_nome: grupo.nome,
      lider_funcao: grupo.funcao,
      colaboradores: grupo.set.size,
      lancamentos: grupo.lancamentos,
    });
  }
  resultado.sort((a, b) => b.colaboradores - a.colaboradores);
  return resultado;
}
