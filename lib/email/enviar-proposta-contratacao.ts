import { render } from "@react-email/render";
import { resendClient, resendConfigurado } from "./client";
import { REMETENTES, APP_URL } from "./remetentes";
import { PropostaContratacaoEmail } from "./templates/proposta-contratacao";

export type EnviarPropostaInput = {
  /** Email do candidato — assumido já validado. */
  destinatario: string;
  /** Nome completo do candidato — a função extrai o primeiro nome. */
  nome: string;
  /** Cargo oferecido, aparece literal no corpo do email. */
  cargo: string;
  /** Token opaco de `contratacoes.token`. A URL é montada aqui. */
  token: string;
  /** Diferencia "proposta enviada" de "novo link da proposta". */
  renovacao?: boolean;
};

export type EnviarPropostaResult =
  | { ok: true; messageId: string }
  | { ok: false; codigo: EnvioErro; mensagem: string };

export type EnvioErro =
  | "nao_configurado"
  | "falha_resend"
  | "destinatario_invalido";

/**
 * Extrai o primeiro nome preservando capitalização razoável. Se a entrada
 * veio tudo maiúsculo (padrão pt-BR do RH), aplica Title Case — se não,
 * mantém como está (respeita "da Silva", "de Lucca").
 */
function primeiroNomeDe(nomeCompleto: string): string {
  const limpo = nomeCompleto.trim();
  if (!limpo) return "";
  const primeiro = limpo.split(/\s+/)[0];
  if (primeiro === primeiro.toUpperCase()) {
    return (
      primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase()
    );
  }
  return primeiro;
}

/**
 * Dispara o email de proposta via Resend. Retorna `ok: false` em qualquer
 * falha — a action chamadora decide se aborta a transição de status ou
 * segue adiante. Nada aqui lança exceção pra fora.
 */
export async function enviarPropostaContratacao(
  input: EnviarPropostaInput,
): Promise<EnviarPropostaResult> {
  if (!resendConfigurado()) {
    return {
      ok: false,
      codigo: "nao_configurado",
      mensagem:
        "Envio de email não está configurado (falta RESEND_API_KEY).",
    };
  }

  if (!input.destinatario || !input.destinatario.includes("@")) {
    return {
      ok: false,
      codigo: "destinatario_invalido",
      mensagem: "Email do candidato não é válido.",
    };
  }

  const primeiroNome = primeiroNomeDe(input.nome) || "tudo bem";
  const link = `${APP_URL}/proposta/${input.token}`;
  const assunto = input.renovacao
    ? `Novo link da proposta — ${input.cargo}`
    : `Proposta de admissão — Agência California`;

  const html = await render(
    PropostaContratacaoEmail({
      primeiroNome,
      cargo: input.cargo,
      link,
      renovacao: input.renovacao,
    }),
  );

  const texto = [
    `Olá ${primeiroNome}, tudo bem?`,
    "",
    `Gostaríamos de oficializar a proposta de admissão ao cargo de ${input.cargo}. Estamos encaminhando o link da carta para que você possa analisar e ficamos no aguardo do seu aceite!`,
    "",
    link,
    "",
    "Me coloco à disposição para esclarecer qualquer dúvida.",
    "",
    "Desejamos boas-vindas ao time Califórnia!",
    "",
    "Abraços de urso! 🐻",
  ].join("\n");

  try {
    const resend = resendClient();
    const { data, error } = await resend.emails.send({
      from: REMETENTES.RH,
      to: input.destinatario,
      subject: assunto,
      html,
      text: texto,
    });

    if (error || !data?.id) {
      console.error("[email.proposta_contratacao]", error?.message);
      return {
        ok: false,
        codigo: "falha_resend",
        mensagem:
          error?.message ??
          "Resend não confirmou a entrega. Tente novamente em alguns instantes.",
      };
    }

    return { ok: true, messageId: data.id };
  } catch (err) {
    console.error("[email.proposta_contratacao.exception]", err);
    return {
      ok: false,
      codigo: "falha_resend",
      mensagem:
        err instanceof Error
          ? err.message
          : "Falha inesperada ao enviar o email.",
    };
  }
}
