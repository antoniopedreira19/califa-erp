/**
 * O job sem os saves que voltam com a errata (decisão 360).
 *
 * A função do banco (`devolver_errata_e_saves`) cancela os saves que
 * aguardam ANTES de desfazer a errata. Esta é a mesma conta, para a prévia
 * do pop-up, o plano do desfazer e os espelhos saírem das linhas como elas
 * ficam sem o save:
 *   - a linha que gera deixa de ser save e recebe o planejado guardado;
 *   - a linha que o save parcial criou volta para a linha de onde saiu
 *     (`save_juntar_linha_job`);
 *   - a que consome volta ao consumo de antes do pedido.
 */

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface NumerosDaLinha {
  valor_unitario_orcado: number;
  quantidade_orcada: number;
  dias_meses_orcado: number;
  valor_unitario_planejado: number;
  quantidade_planejada: number;
  dias_meses_planejado: number;
}

/** `jobs_itens_orcado.save_divisao`: de que linha esta saiu, e os números
 *  daquela antes e depois da divisão. */
export interface DivisaoDoSave {
  de: string;
  antes: NumerosDaLinha;
  depois: NumerosDaLinha;
}

export interface LinhaComSave extends NumerosDaLinha {
  id: string;
  total_orcado: number;
  em_save: boolean;
  save_consumido: number;
  cancelada_errata_id: string | null;
  planejado_antes_save: { valor_unitario?: number; quantidade?: number; dias_meses?: number } | null;
  save_divisao: DivisaoDoSave | null;
}

export interface PedidoQueVolta {
  id: string;
  jobItemOrcadoId: string | null;
  tipo: "gera" | "consome";
  /** O consumo que a linha tinha antes do pedido. */
  consumidoAntes: number;
  /** A errata que o pedido gerou. */
  errataEm: string | null;
}

export const MOTIVO_DIVIDIDA_MUDOU =
  "Uma linha dividida pelo save mudou depois numa errata: devolva com os números valendo.";
export const MOTIVO_NAO_JUNTA =
  "Uma linha dividida pelo save não pode voltar a ser uma só: devolva com os números valendo.";

const num = (v: unknown) => Number(v ?? 0);

export function linhasSemOsSaves<T extends LinhaComSave>(input: {
  linhas: readonly T[];
  pedidos: readonly PedidoQueVolta[];
  /** As erratas de valores da revisão, com as linhas em que mexeram. */
  erratas: ReadonlyArray<{ created_at: string; linhas: ReadonlyArray<string | null> }>;
  /** As linhas com PP que vale: a dividida com PP não se junta. */
  comPP: ReadonlySet<string>;
}): { ok: true; linhas: T[] } | { ok: false; message: string } {
  const { pedidos, erratas, comPP } = input;
  if (pedidos.length === 0) return { ok: true, linhas: [...input.linhas] };
  const doPedido = new Map(pedidos.filter((p) => p.jobItemOrcadoId).map((p) => [p.jobItemOrcadoId!, p]));

  const porId = new Map<string, T>();
  for (const l of input.linhas) {
    const p = doPedido.get(l.id);
    if (!p) {
      porId.set(l.id, l);
    } else if (p.tipo === "consome") {
      porId.set(l.id, { ...l, save_consumido: p.consumidoAntes });
    } else {
      // O gatilho do banco só devolve o planejado guardado se hoje é zero.
      const zerado =
        num(l.valor_unitario_planejado) === 0 && num(l.quantidade_planejada) === 0 && num(l.dias_meses_planejado) === 0;
      const antes = l.planejado_antes_save;
      porId.set(l.id, {
        ...l,
        em_save: false,
        planejado_antes_save: null,
        ...(l.em_save && zerado && antes
          ? {
              valor_unitario_planejado: num(antes.valor_unitario),
              quantidade_planejada: num(antes.quantidade),
              dias_meses_planejado: num(antes.dias_meses),
            }
          : {}),
      });
    }
  }

  // De baixo para cima, como no banco.
  const divididas = input.linhas
    .filter((l) => l.save_divisao !== null && doPedido.get(l.id)?.tipo === "gera")
    .reverse();
  for (const { id } of divididas) {
    const nova = porId.get(id)!;
    const d = nova.save_divisao!;
    const errataEm = doPedido.get(id)!.errataEm;
    if (errataEm && erratas.some((e) => Date.parse(e.created_at) > Date.parse(errataEm) && e.linhas.includes(d.de))) {
      return { ok: false, message: MOTIVO_DIVIDIDA_MUDOU };
    }
    const o = porId.get(d.de);
    if (
      !o ||
      nova.cancelada_errata_id !== null ||
      nova.save_consumido > 0 ||
      comPP.has(id) ||
      o.em_save ||
      o.cancelada_errata_id !== null ||
      o.save_consumido > 0
    ) {
      return { ok: false, message: MOTIVO_NAO_JUNTA };
    }
    // Só o orçado decide: ainda é o que a divisão deixou?
    const igual =
      num(o.valor_unitario_orcado) === num(d.depois.valor_unitario_orcado) &&
      num(o.quantidade_orcada) === num(d.depois.quantidade_orcada) &&
      num(o.dias_meses_orcado) === num(d.depois.dias_meses_orcado);
    const total = r2(num(o.total_orcado) + num(nova.total_orcado));
    porId.set(o.id, {
      ...o,
      total_orcado: total,
      ...(igual
        ? {
            valor_unitario_orcado: num(d.antes.valor_unitario_orcado),
            quantidade_orcada: num(d.antes.quantidade_orcada),
            dias_meses_orcado: num(d.antes.dias_meses_orcado),
            valor_unitario_planejado: num(d.antes.valor_unitario_planejado),
            quantidade_planejada: num(d.antes.quantidade_planejada),
            dias_meses_planejado: num(d.antes.dias_meses_planejado),
          }
        : { valor_unitario_orcado: total, quantidade_orcada: 1, dias_meses_orcado: 1 }),
    });
    porId.delete(id);
  }
  return { ok: true, linhas: input.linhas.filter((l) => porId.has(l.id)).map((l) => porId.get(l.id)!) };
}
