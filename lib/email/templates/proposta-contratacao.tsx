import * as React from "react";
import { Button, Link, Section, Text } from "@react-email/components";
import { BaseLayout } from "./base-layout";

export type PropostaContratacaoProps = {
  primeiroNome: string;
  cargo: string;
  link: string;
  /**
   * Quando true, o título muda pra sinalizar que é um reenvio com novo link
   * (fluxo de "Renovar link"). O resto do corpo continua igual pra não
   * confundir o candidato.
   */
  renovacao?: boolean;
};

/**
 * Email transacional enviado ao candidato quando o RH clica em "Enviar
 * proposta" ou "Renovar link". Texto fixo definido pelo RH — se quiser
 * ajustar, editar aqui.
 */
export function PropostaContratacaoEmail({
  primeiroNome,
  cargo,
  link,
  renovacao = false,
}: PropostaContratacaoProps) {
  const preview = renovacao
    ? `Novo link da proposta de admissão — ${cargo}`
    : `Proposta de admissão — ${cargo}`;

  return (
    <BaseLayout preview={preview}>
      <Text style={saudacao}>Olá {primeiroNome}, tudo bem?</Text>

      <Text style={paragrafo}>
        Gostaríamos de oficializar a proposta de admissão ao cargo de{" "}
        <strong>{cargo}</strong>. Estamos encaminhando o link da carta para que
        você possa analisar e ficamos no aguardo do seu aceite!
      </Text>

      <Section style={botaoWrapper}>
        <Button href={link} style={botao}>
          Ver proposta
        </Button>
      </Section>

      <Text style={linkFallback}>
        Se o botão não funcionar, cole este endereço no navegador:
        <br />
        <Link href={link} style={linkText}>
          {link}
        </Link>
      </Text>

      <Text style={paragrafo}>
        Me coloco à disposição para esclarecer qualquer dúvida.
      </Text>

      <Text style={paragrafo}>
        Desejamos boas-vindas ao time Califórnia!
      </Text>

      <Text style={assinatura}>
        Abraços de urso! 🐻
      </Text>
    </BaseLayout>
  );
}

const saudacao: React.CSSProperties = {
  margin: "0 0 16px 0",
  fontSize: "15px",
  color: "#282828",
};

const paragrafo: React.CSSProperties = {
  margin: "0 0 16px 0",
  fontSize: "15px",
  color: "#282828",
  lineHeight: "1.6",
};

const botaoWrapper: React.CSSProperties = {
  textAlign: "center" as const,
  margin: "28px 0",
};

const botao: React.CSSProperties = {
  backgroundColor: "#E74B56",
  color: "#FFFFFF",
  padding: "12px 28px",
  borderRadius: "8px",
  fontSize: "15px",
  fontWeight: 600,
  textDecoration: "none",
  display: "inline-block",
};

const linkFallback: React.CSSProperties = {
  margin: "0 0 24px 0",
  fontSize: "12px",
  color: "#9A9A9A",
  lineHeight: "1.5",
  wordBreak: "break-all" as const,
};

const linkText: React.CSSProperties = {
  color: "#9A9A9A",
  textDecoration: "underline",
};

const assinatura: React.CSSProperties = {
  margin: "20px 0 0 0",
  fontSize: "15px",
  color: "#282828",
};
