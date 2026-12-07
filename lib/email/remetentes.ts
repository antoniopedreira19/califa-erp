/**
 * Endereços de remetente usados pelos emails transacionais do ERP.
 *
 * Centralizar aqui evita espalhar string pelo código e deixa claro que todo
 * endereço precisa estar num domínio verificado no Resend (sistemacalifa.com.br).
 *
 * Se amanhã mudarmos o domínio ou separarmos RH e Financeiro em outros,
 * é um arquivo só pra atualizar.
 */

export const REMETENTES = {
  RH: "Agência California <rh@sistemacalifa.com.br>",
} as const;

export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL ?? "https://www.sistemacalifa.com.br";
