/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // A versão publicada, fixada no build: a aba compara a dela com a que
  // /api/versao devolve e avisa que há versão nova (09/10/2026 —
  // components/aviso-de-versao-nova.tsx). Fora da Vercel fica "local".
  env: {
    VERSAO_DO_SISTEMA:
      process.env.VERCEL_DEPLOYMENT_ID ||
      process.env.VERCEL_GIT_COMMIT_SHA ||
      "local",
  },
  experimental: {
    typedRoutes: false,
    // O padrão do Next é 1 MB; a NF do colaborador vai até 4 MB (decisão
    // 322). A Vercel corta qualquer envio acima de 4,5 MB.
    serverActions: { bodySizeLimit: "4.5mb" },
    // pdfmake + pdfkit sao Node-only e usados em server actions.
    // serverComponentsExternalPackages tambem cobre server actions via
    // next-flight-action-entry-loader — evita webpack tentar bundlar
    // deps nativas e reduz cold start.
    serverComponentsExternalPackages: ["pdfmake", "pdfkit", "docx", "pizzip"],
    // pdfkit carrega Helvetica.cjs/afm/etc por require dinamico; o
    // tracer da Vercel nao segue esses requires e o deploy sobe sem
    // as fontes -> "Cannot find module .../standard-fonts/Helvetica.cjs"
    // -> Unhandled Rejection -> SIGTERM em quem importa @react-pdf.
    outputFileTracingIncludes: {
      "/rh/contratacoes/**": [
        "./node_modules/pdfkit/js/data/**/*",
        "./node_modules/pdfkit/js/standard-fonts/**/*",
        // Logo oficial lida em runtime pela server action gerarContrato /
        // regerarContrato (lib/rh/gerar-contrato-pj.ts). public/ nao entra
        // no bundle da function serverless por default.
        "./public/logo-contrato.png",
      ],
      // pdfkit Helvetica usado pela server action baixarPdfDps (DPS SulAmérica).
      "/rh/beneficios/**": [
        "./node_modules/pdfkit/js/data/**/*",
        "./node_modules/pdfkit/js/standard-fonts/**/*",
      ],
      // Modelo .docx do distrato — lido em runtime pela rota
      // /api/rescisao/[id]/distrato. Sem isso, deploy da Vercel sobe
      // sem o arquivo (não é dependência JS, tracer ignora).
      "/api/rescisao/**": ["./templates/distrato-modelo.docx"],
    },
  },
  // Headers de segurança aplicados a TODAS as rotas (07/12/2026):
  //   X-Frame-Options: SAMEORIGIN   — bloqueia o califa-erp dentro de iframe
  //                                   de terceiros (previne clickjacking com
  //                                   login ativo). Same-origin precisa passar
  //                                   porque o Comitê embute a planilha do
  //                                   orçamento/job num pop-up via iframe.
  //   X-Content-Type-Options: nosniff — navegador não chuta tipo do arquivo;
  //                                     bloqueia execução acidental de conteúdo.
  //   Referrer-Policy               — em link externo, manda só o domínio, não
  //                                   a URL interna (UUIDs de job/orçamento
  //                                   não vazam pro Referer de parceiros).
  //   Strict-Transport-Security     — depois da 1ª visita, o navegador trava
  //                                   HTTPS para sempre; defesa em Wi-Fi público.
  // CSP (Content-Security-Policy) NÃO entra aqui — precisa teste em preview
  // antes de ir pra produção porque o Next injeta scripts inline com nonce e
  // configuração mal feita quebra a aplicação inteira.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
