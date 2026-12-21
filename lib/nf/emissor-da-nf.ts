/**
 * Decisão 322: toda NF anexada num lançamento de People é do CNPJ do cadastro
 * do colaborador. Regras puras, testadas em `emissor-da-nf.test.ts`.
 */
import { validarCnpj } from "@/lib/ia/validacoes-nf";
import type { DocumentoTipo } from "@/lib/types";

const soDigitos = (c: string | null | undefined) => (c ?? "").replace(/\D/g, "");

/**
 * O CNPJ de quem emitiu, das duas leituras: o texto do PDF (chave de acesso
 * ou rótulo) e a IA. Nulo quando não dá para ter certeza, porque este CNPJ
 * recusa o envio:
 * - CNPJ com dígito verificador errado não vale (a IA troca dígitos);
 * - o do tomador, ou de uma empresa do grupo, é o lado errado da nota;
 * - as duas leituras discordando, vale a que bate com o cadastro; nenhuma
 *   batendo, não deu para ler.
 */
export function emissorLido(input: {
  porTexto: string | null;
  porIA: string | null;
  tomador: string | null;
  proprios: ReadonlySet<string>;
  cnpjDoCadastro: string | null;
}): string | null {
  const tomador = soDigitos(input.tomador);
  const valido = (c: string | null) => {
    const v = validarCnpj(c);
    return v && v !== tomador && !input.proprios.has(v) ? v : null;
  };
  const texto = valido(input.porTexto);
  const ia = valido(input.porIA);
  if (texto && ia && texto !== ia) {
    const cadastro = soDigitos(input.cnpjDoCadastro);
    return [texto, ia].find((c) => c === cadastro) ?? null;
  }
  return texto ?? ia;
}

export const formatarCnpjDaNf = (c: string) => {
  const d = soDigitos(c);
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : c;
};

export type SituacaoDoEmissor = "ok" | "nao_lido" | "outro";

/** Como o financeiro vê o emissor de uma NF. */
export function situacaoDoEmissor(emissor: string | null, cnpjDoCadastro: string | null): SituacaoDoEmissor {
  if (!soDigitos(emissor)) return "nao_lido";
  const cadastro = soDigitos(cnpjDoCadastro);
  // Sem CNPJ no cadastro não há com o que comparar: o financeiro confere.
  if (!cadastro) return "nao_lido";
  return soDigitos(emissor) === cadastro ? "ok" : "outro";
}

/** Documento que não é NF (recibo, contrato) não passa pela conferência. */
export const tipoPassaPelaConferencia = (tipo: DocumentoTipo | null) => tipo === null || tipo === "nota_fiscal";

/**
 * A conferência no envio. Emissor não lido passa, sem dizer nada a quem
 * anexa: quem confere é o financeiro, na aprovação.
 */
export function conferirEmissorNoEnvio(input: {
  tipo: DocumentoTipo | null;
  emissor: string | null;
  cnpjDoCadastro: string | null;
  /** Emissores das outras NFs do lançamento: valem quando falta o cadastro. */
  emissoresDoLancamento: Array<string | null>;
}): { ok: true } | { ok: false; message: string } {
  if (!tipoPassaPelaConferencia(input.tipo) || !input.emissor) return { ok: true };
  const cadastro = soDigitos(input.cnpjDoCadastro);
  if (cadastro) {
    if (input.emissor === cadastro) return { ok: true };
    return {
      ok: false,
      message: `Esta nota foi emitida pelo CNPJ ${formatarCnpjDaNf(input.emissor)}, e o do cadastro é ${formatarCnpjDaNf(cadastro)}. Emita a nota pelo CNPJ do cadastro ou Fale com o Financeiro.`,
    };
  }
  const outro = input.emissoresDoLancamento.find((e) => e && e !== input.emissor);
  if (!outro) return { ok: true };
  return {
    ok: false,
    message: `Esta nota foi emitida pelo CNPJ ${formatarCnpjDaNf(input.emissor)}, e a outra nota deste pagamento é do ${formatarCnpjDaNf(outro)}. Todas precisam ser do mesmo CNPJ.`,
  };
}

/** A leitura foi tentada e não achou o emissor: "Conferir CNPJ" na lista. */
export function precisaConferirCnpj(a: {
  documento_tipo: DocumentoTipo | null;
  emissor_cnpj: string | null;
  emissor_lido_em: string | null;
}): boolean {
  return a.emissor_lido_em !== null && !a.emissor_cnpj && tipoPassaPelaConferencia(a.documento_tipo);
}

/** O limite por arquivo, também no navegador: o envio passa por uma Server
 *  Action, e acima disso a Vercel recusa antes de chegar ao código. */
export const MAX_BYTES_DA_NF = 4 * 1024 * 1024;

export function validarArquivoDaNf(f: { name: string; size: number }): string | null {
  if (!f.name.toLowerCase().endsWith(".pdf")) return "Só aceita arquivo PDF.";
  if (f.size <= 0) return "O arquivo está vazio.";
  if (f.size > MAX_BYTES_DA_NF) return "O arquivo passa de 4 MB.";
  return null;
}
