import type { ClienteCnpj } from "@/lib/types";
import { isValidCnpj, onlyDigits } from "@/lib/utils";

/**
 * Os CNPJs de um cliente (decisão 362).
 *
 * Filial e subsidiária são o mesmo cliente. O principal vem do cadastro
 * (`clientes.cnpj`); os outros, de `cliente_cnpjs`. Só servem à nota: o job
 * não guarda CNPJ e continua vinculado ao cliente.
 */
export interface CnpjDoCliente {
  cnpj: string;
  nome: string;
  principal: boolean;
  ativo: boolean;
}

/** Como os outros CNPJs chegam embutidos na leitura do cliente:
 *  `outros_cnpjs:cliente_cnpjs(cnpj, nome, ativo)`. */
export type OutroCnpjLido = Pick<ClienteCnpj, "cnpj" | "nome" | "ativo">;

/** O principal primeiro, e os outros por nome. */
export function cnpjsDoCliente(
  cliente: { nome: string; cnpj: string | null },
  outros: ReadonlyArray<OutroCnpjLido>,
): CnpjDoCliente[] {
  const principal = onlyDigits(cliente.cnpj ?? "");
  return [
    ...(principal.length === 14 ? [{ cnpj: principal, nome: cliente.nome, principal: true, ativo: true }] : []),
    // O principal pode ter sido trocado por um que já estava na lista.
    ...outros
      .filter((o) => o.cnpj !== principal)
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
      .map((o) => ({ cnpj: o.cnpj, nome: o.nome, principal: false, ativo: o.ativo })),
  ];
}

/**
 * O que a nota oferece: os ativos e, se a nota já nasceu com um inativo, ele
 * também. Lista vazia quer dizer "não há o que escolher": o cliente tem um
 * CNPJ só, e o campo segue sendo o de digitar.
 */
export function cnpjsParaANota(cnpjs: ReadonlyArray<CnpjDoCliente>, cnpjInicial: string): CnpjDoCliente[] {
  const visiveis = cnpjs.filter((c) => c.ativo || c.cnpj === cnpjInicial);
  return visiveis.some((c) => !c.principal) ? visiveis : [];
}

/** "Aurora Sul", "Cervejaria Aurora (principal)", "Aurora Sul (inativo)". */
export function rotuloDoCnpj(c: CnpjDoCliente): string {
  return c.nome + (c.principal ? " (principal)" : c.ativo ? "" : " (inativo)");
}

/** O CNPJ digitado na busca da lista, quando ele está completo e é válido. */
export function cnpjDigitado(busca: string): string | null {
  const d = onlyDigits(busca);
  return d.length === 14 && isValidCnpj(d) ? d : null;
}

/** De quem mais é um CNPJ digitado no cadastro. */
export interface DonoDoCnpj {
  id: string;
  nome: string;
  /** O CNPJ é o principal do outro cadastro (e não um dos outros dele). */
  principal: boolean;
  jobs: number;
  notas: number;
  orcamentos: number;
}

/** O outro cadastro pode vir para cá? Só o que ainda não tem nada preso a
 *  ele, e só pelo CNPJ principal: ele fica inativo ao salvar. */
export function podeTrazer(dono: DonoDoCnpj): boolean {
  return dono.principal && dono.jobs === 0 && dono.notas === 0 && dono.orcamentos === 0;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "sem jobs nem notas", "com 3 jobs e 2 notas", "com 1 orçamento". */
export function oQueTemODono(dono: DonoDoCnpj): string {
  const partes = [
    dono.jobs ? plural(dono.jobs, "job", "jobs") : "",
    dono.notas ? plural(dono.notas, "nota", "notas") : "",
  ].filter(Boolean);
  if (partes.length > 0) return `com ${partes.join(" e ")}`;
  return dono.orcamentos ? `com ${plural(dono.orcamentos, "orçamento", "orçamentos")}` : "sem jobs nem notas";
}
