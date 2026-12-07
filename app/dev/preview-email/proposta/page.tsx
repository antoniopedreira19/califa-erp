import { render } from "@react-email/render";
import { notFound } from "next/navigation";
import { PropostaContratacaoEmail } from "@/lib/email/templates/proposta-contratacao";

/**
 * Preview local do email de proposta de contratação.
 *
 * Só serve em dev — o `notFound()` em produção garante que ninguém de fora
 * conseguia espiar o layout e nem o template vaza por engano.
 *
 * Como usar:
 *   - `http://localhost:3000/dev/preview-email/proposta`
 *   - Adicione `?renovacao=1` pra ver a variação de "renovar link".
 *   - Adicione `?nome=Fulano&cargo=Diretor` pra ajustar dados.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: { nome?: string; cargo?: string; renovacao?: string };
}) {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  const primeiroNome = searchParams.nome ?? "Fulano";
  const cargo = searchParams.cargo ?? "Gerente de Projetos";
  const renovacao = searchParams.renovacao === "1";
  const link = "https://www.sistemacalifa.com.br/proposta/exemplo-token-abc123";

  const html = await render(
    PropostaContratacaoEmail({
      primeiroNome,
      cargo,
      link,
      renovacao,
    }),
  );

  return (
    <div style={{ padding: 0, margin: 0 }}>
      <div
        style={{
          backgroundColor: "#282828",
          color: "#FAFAFA",
          padding: "12px 24px",
          fontFamily: "system-ui, sans-serif",
          fontSize: "13px",
          display: "flex",
          justifyContent: "space-between",
        }}
      >
        <span>
          Preview — proposta-contratacao{renovacao ? " (renovação)" : ""}
        </span>
        <span style={{ opacity: 0.7 }}>
          Query: ?nome=&cargo=&renovacao=1
        </span>
      </div>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
