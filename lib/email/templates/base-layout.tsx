import * as React from "react";
import {
  Body,
  Container,
  Head,
  Html,
  Img,
  Preview,
  Section,
  Text,
  Hr,
  Font,
} from "@react-email/components";
import { APP_URL } from "../remetentes";

type Props = {
  preview: string;
  children: React.ReactNode;
};

/**
 * Layout base dos emails transacionais da California. Reutilizável por
 * qualquer módulo (contratações, folha, financeiro) — a identidade visual
 * vive só aqui, as mensagens são compostas em cima.
 *
 * Visual segue a identidade do ERP:
 *   - Vermelho California (#E74B56) no cabeçalho
 *   - Fundo claro (#FAFAFA), texto principal (#282828)
 *   - Inter como fonte, com fallback de sistema
 *   - Max-width de 560px (padrão do mercado pra leitura em caixa de email)
 */
export function BaseLayout({ preview, children }: Props) {
  return (
    <Html lang="pt-BR">
      <Head>
        <Font
          fontFamily="Inter"
          fallbackFontFamily={["Helvetica", "Arial", "sans-serif"]}
          webFont={{
            url: "https://fonts.gstatic.com/s/inter/v12/UcC73FwrK3iLTeHuS_fvQtMwCp50KnMa1ZL7.woff2",
            format: "woff2",
          }}
          fontWeight={400}
          fontStyle="normal"
        />
      </Head>
      <Preview>{preview}</Preview>
      <Body style={body}>
        <Container style={container}>
          <Section style={header}>
            <Img
              src={`${APP_URL}/brand/logo-full.png`}
              alt="Agência California"
              height={40}
              style={headerLogo}
            />
          </Section>

          <Section style={content}>{children}</Section>

          <Hr style={divider} />

          <Section style={footer}>
            <Text style={footerText}>
              Este email foi enviado pelo sistema de gestão da Agência
              California. Caso não reconheça, pode ignorar.
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const body: React.CSSProperties = {
  backgroundColor: "#FAFAFA",
  fontFamily:
    "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif",
  margin: 0,
  padding: "24px 0",
};

const container: React.CSSProperties = {
  margin: "0 auto",
  maxWidth: "560px",
  backgroundColor: "#FFFFFF",
  borderRadius: "12px",
  overflow: "hidden",
  boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
};

const header: React.CSSProperties = {
  backgroundColor: "#FFFFFF",
  padding: "24px 32px 20px 32px",
  textAlign: "center" as const,
  borderBottom: "3px solid #E74B56",
};

const headerLogo: React.CSSProperties = {
  display: "inline-block",
  height: "40px",
  width: "auto",
};

const content: React.CSSProperties = {
  padding: "32px",
  color: "#282828",
  fontSize: "15px",
  lineHeight: "1.6",
};

const divider: React.CSSProperties = {
  borderColor: "#EEEEEE",
  margin: 0,
};

const footer: React.CSSProperties = {
  padding: "20px 32px",
};

const footerText: React.CSSProperties = {
  color: "#9A9A9A",
  fontSize: "12px",
  lineHeight: "1.5",
  margin: 0,
};
