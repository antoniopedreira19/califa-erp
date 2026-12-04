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
      // Modelo .docx do distrato — lido em runtime pela rota
      // /api/rescisao/[id]/distrato. Sem isso, deploy da Vercel sobe
      // sem o arquivo (não é dependência JS, tracer ignora).
      "/api/rescisao/**": ["./templates/distrato-modelo.docx"],
    },
  },
};

module.exports = nextConfig;
