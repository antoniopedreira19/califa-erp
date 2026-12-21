/**
 * A devolução da errata pelo financeiro (decisão 333).
 *
 * A devolução guarda a última errata da revisão (fora as de pedido de
 * save). Ela está PENDENTE enquanto essa errata for a última a revisar:
 * chegou outra errata, ou a revisão foi registrada, deixou de estar. O
 * banco usa a mesma regra em `devolver_errata_do_job`.
 */
import type { DevolucaoDaErrata } from "@/lib/types";

/** A linha de `jobs_erratas_devolucoes`, com o nome de quem devolveu. */
export interface DevolucaoGravada {
  id: string;
  errata_id: string;
  motivo: string;
  devolvida_em: string;
  por: { nome: string | null } | null;
  /** Decisão 338. */
  desfez: boolean;
  pronta_id: string | null;
  tirada_do_destaque_em: string | null;
}

const ms = (iso: string) => new Date(iso).getTime();

/**
 * As devoluções em ordem, cada uma com a vez dela na sua revisão (1ª, 2ª…).
 * A conta recomeça a cada foto da abertura: registrar encerra a revisão.
 */
export function numerarDevolucoes(
  gravadas: readonly DevolucaoGravada[],
  fotos: readonly string[],
): DevolucaoDaErrata[] {
  const marcos = fotos.map(ms);
  const porRevisao = new Map<number, number>();
  return [...gravadas]
    .sort((a, b) => ms(a.devolvida_em) - ms(b.devolvida_em))
    .map((d) => {
      const revisao = marcos.filter((m) => m < ms(d.devolvida_em)).length;
      const vez = (porRevisao.get(revisao) ?? 0) + 1;
      porRevisao.set(revisao, vez);
      return {
        id: d.id,
        errataId: d.errata_id,
        motivo: d.motivo,
        porNome: d.por?.nome ?? "—",
        em: d.devolvida_em,
        vez,
        desfez: d.desfez === true,
        prontaId: d.pronta_id ?? null,
        tiradaDoDestaqueEm: d.tirada_do_destaque_em ?? null,
      };
    });
}

/** A última errata que o financeiro pode devolver: a de save fica de fora,
 *  porque tem a recusa própria (decisão 099). */
export function ultimaErrataDevolvivel(
  erratas: ReadonlyArray<{ errataId: string; em: string; deSave: boolean }>,
): string | null {
  let ultima: { errataId: string; em: string } | null = null;
  for (const e of erratas) {
    if (!e.deSave && (ultima === null || ms(e.em) >= ms(ultima.em))) ultima = e;
  }
  return ultima?.errataId ?? null;
}

/**
 * A devolução que ainda espera a correção da produção, ou `null`.
 * `erratas`: as da revisão aberta — registradas depois da última foto.
 */
export function devolucaoPendente(
  erratas: ReadonlyArray<{ errataId: string; em: string; deSave: boolean }>,
  devolucoes: readonly DevolucaoDaErrata[],
): DevolucaoDaErrata | null {
  const ultima = ultimaErrataDevolvivel(erratas);
  if (ultima === null) return null;
  return devolucoes.find((d) => d.errataId === ultima) ?? null;
}

/**
 * Decisão 338: a devolução que desfez as erratas e ainda espera a correção
 * da Produção — a última que desfez, sem errata registrada depois dela.
 * `erratas`: as que valem (sem as desfeitas), com a data de registro.
 */
export function devolucaoDesfeitaPendente(
  devolucoes: readonly DevolucaoDaErrata[],
  erratasQueValem: ReadonlyArray<{ em: string }>,
): DevolucaoDaErrata | null {
  const ultima = [...devolucoes].filter((d) => d.desfez).sort((a, b) => ms(b.em) - ms(a.em))[0];
  if (!ultima) return null;
  return erratasQueValem.some((e) => ms(e.em) > ms(ultima.em)) ? null : ultima;
}

