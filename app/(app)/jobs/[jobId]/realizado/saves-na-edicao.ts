/**
 * O save definido com o "Editar planilha" aberto (decisão 359).
 *
 * Até aqui o save ficava travado durante a edição: era uma errata à parte
 * (decisão 099). Agora ele se define na mesma hora, fica guardado no
 * rascunho e vai ao financeiro JUNTO com a errata, quando ela é confirmada.
 *
 * Nada aqui grava. A marca é de uma linha do rascunho — o id dela, ou a
 * chave provisória da linha nova — e some com ele.
 */
import type { EstadoSaveDaLinha, PedidosDaLinha, PontaDeSave } from "@/app/(app)/_planilha/save-coluna";
import type { SaldoDeSave } from "@/lib/data/saves";

/** Gerar guarda só a intenção: o crédito é o orçado da linha na hora de
 *  confirmar. Consumir guarda de quais saldos sai o dinheiro. */
export type MarcaDeSave = { tipo: "gera" } | { tipo: "consome"; origens: PontaDeSave[] };
export type MarcasDeSave = Record<string, MarcaDeSave>;

const SEM_PEDIDOS: PedidosDaLinha = { aguardando: null, aprovado: null, recusado: null, historico: [] };

export const somaDasOrigens = (origens: readonly { valor: number }[]) =>
  Math.round(origens.reduce((s, o) => s + Number(o.valor || 0), 0) * 100) / 100;

/** A marca como a coluna Save e o pop-up a mostram: save "ainda não
 *  enviado", que é o que ela é até a errata ser confirmada. */
export function estadoDaMarca(marca: MarcaDeSave): EstadoSaveDaLinha {
  const origens = marca.tipo === "consome" ? marca.origens : [];
  return {
    emSave: marca.tipo === "gera",
    saveConsumido: somaDasOrigens(origens),
    origens,
    destinos: [],
    pedidos: SEM_PEDIDOS,
    marcadoPor: null,
    marcadoEm: null,
  };
}

/** As origens que o pop-up manda (id do job ou do save avulso) com o nome e
 *  o código do saldo. */
export function pontasDasOrigens(
  origens: readonly { jobOrigemId: string; valor: number }[],
  saldos: readonly SaldoDeSave[],
): PontaDeSave[] {
  return origens.flatMap((o) => {
    const s = saldos.find((x) => x.jobId === o.jobOrigemId);
    return s && o.valor > 0 ? [{ jobId: s.jobId, codigo: s.codigo, valor: o.valor, avulso: s.avulso }] : [];
  });
}

/** Os saldos com o que as OUTRAS linhas desta edição já vão consumir. */
export function saldosComAsMarcas(
  saldos: SaldoDeSave[],
  marcas: MarcasDeSave,
  menosALinha: string | null,
): SaldoDeSave[] {
  const usado = new Map<string, number>();
  for (const [linha, m] of Object.entries(marcas)) {
    if (linha === menosALinha || m.tipo !== "consome") continue;
    for (const o of m.origens) usado.set(o.jobId, (usado.get(o.jobId) ?? 0) + o.valor);
  }
  return usado.size === 0
    ? saldos
    : saldos.map((s) => ({ ...s, disponivel: Math.max(0, s.disponivel - (usado.get(s.jobId) ?? 0)) }));
}
