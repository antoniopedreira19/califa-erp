import { Resend } from "resend";

/**
 * Cliente Resend compartilhado. Mantido como singleton pra não instanciar
 * por chamada e pra centralizar o ponto de falha quando falta a chave.
 *
 * A instância em si é barata, mas a leitura do env e o log de erro ficam
 * aqui pra todas as funções de envio se comportarem igual quando a chave
 * não está configurada (ambiente local sem Resend, por exemplo).
 */

let instancia: Resend | null = null;

export function resendClient(): Resend {
  if (instancia) return instancia;

  const chave = process.env.RESEND_API_KEY;
  if (!chave) {
    throw new Error(
      "RESEND_API_KEY não configurada. Sem ela não dá pra enviar email.",
    );
  }

  instancia = new Resend(chave);
  return instancia;
}

export function resendConfigurado(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}
