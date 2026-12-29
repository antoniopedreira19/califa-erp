// A PP com condição negociada com o fornecedor passa por Aprovações
// (decisão 366, revê a 364). A régua mora no banco: a lista de quem aprova
// (`comite_negociada_aprovadores_ids`), o gatilho que só deixa a lista decidir
// (`trg_comite_pedidos_zy_negociada`) e o que confere as parcelas no envio
// ao financeiro (`trg_pp_confere_negociada_no_envio`). Aqui ficam os tipos e
// as contas que as telas fazem para trocar "Gerar PP" por "Solicitar
// aprovação" e para mostrar quem decide.

/** Uma parcela da condição, como a PP a emitir guarda (`dados.parcelas`). */
export interface ParcelaNegociada {
  data_vencimento: string;
  valor: number;
}

/** A regra do tenant, como Configurações a edita (`comite_negociada_config`). */
export interface RegraDaNegociada {
  ligada: boolean;
  aprovadoresIds: string[];
}

export const REGRA_DA_NEGOCIADA_VAZIA: RegraDaNegociada = { ligada: false, aprovadoresIds: [] };

/** O pedido de PP negociada, na barra de quem decide: quem pode e se sou eu. */
export interface NegociadaDoPedido {
  nomes: string[];
  euNaLista: boolean;
}

/** Na planilha do job: a regra vale e as condições já aprovadas por PP a emitir. */
export interface NegociadaDoJob {
  /** A regra está ligada e tem quem aprove. */
  vale: boolean;
  /** Por id de PP a emitir (herdado pela PP reemitida): as parcelas aprovadas. */
  aprovadas: Record<string, ParcelaNegociada[][]>;
}

export const NEGOCIADA_DO_JOB_SEM_REGRA: NegociadaDoJob = { vale: false, aprovadas: {} };

const centavos = (v: number | string) => Math.round(Number(v) * 100);

/** As mesmas parcelas, na mesma ordem? Mesma conta de `parcelas_negociadas_iguais`. */
export function parcelasNegociadasIguais(
  a: ReadonlyArray<ParcelaNegociada>,
  b: ReadonlyArray<ParcelaNegociada>,
): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  return a.every(
    (p, i) =>
      p.data_vencimento.slice(0, 10) === b[i].data_vencimento.slice(0, 10) && centavos(p.valor) === centavos(b[i].valor),
  );
}

/** Alguma condição aprovada é esta? */
export function negociadaCobertaPeloComite(
  aprovadas: ReadonlyArray<ReadonlyArray<ParcelaNegociada>> | undefined,
  parcelas: ReadonlyArray<ParcelaNegociada>,
): boolean {
  return (aprovadas ?? []).some((a) => parcelasNegociadasIguais(a, parcelas));
}

/** "A, B e C" (ou "A, B ou C"). */
export function listaDeNomes(nomes: ReadonlyArray<string>, conjuncao: "e" | "ou"): string {
  if (nomes.length <= 1) return nomes[0] ?? "";
  return `${nomes.slice(0, -1).join(", ")} ${conjuncao} ${nomes[nomes.length - 1]}`;
}
