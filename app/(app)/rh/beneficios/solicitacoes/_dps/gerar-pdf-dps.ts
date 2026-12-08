// Gerador de PDF da Declaração Pessoal de Saúde (DPS) — SulAmérica.
// Roda somente no servidor (pdfmake é Node-only).
// Nunca cacheia: cada chamada consulta o banco ao vivo.

import PdfPrinter from "pdfmake/src/printer";
import type { TDocumentDefinitions, Content } from "pdfmake/interfaces";
import { DPS_PERGUNTAS } from "@/lib/beneficios/dps-perguntas";
import type { DpsPessoa } from "@/lib/types";

// ---------------------------------------------------------------------------
// Impressora singleton — reutiliza entre chamadas
// ---------------------------------------------------------------------------

let _printer: PdfPrinter | null = null;
function getPrinter(): PdfPrinter {
  if (_printer) return _printer;
  _printer = new PdfPrinter({
    Helvetica: {
      normal: "Helvetica",
      bold: "Helvetica-Bold",
      italics: "Helvetica-Oblique",
      bolditalics: "Helvetica-BoldOblique",
    },
  });
  return _printer;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmtDataHora(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function labelTipoPessoa(tipo: "titular" | "dependente"): string {
  return tipo === "titular" ? "Titular" : "Dependente";
}

// ---------------------------------------------------------------------------
// Montagem do documento
// ---------------------------------------------------------------------------

function montarDocumentoDps(
  solicitacaoId: string,
  colaboradorNome: string,
  planoNome: string,
  dps: DpsPessoa[],
): TDocumentDefinitions {
  const idCurto = solicitacaoId.slice(0, 8).toUpperCase();

  // Data de declaração — usamos o titular quando disponível, senão a mais recente
  const titular = dps.find((p) => p.pessoa_tipo === "titular");
  const datasDisponiveis = dps
    .map((p) => p.declarada_em)
    .filter((d): d is string => d !== null);
  const dataDeclaracao =
    titular?.declarada_em ??
    (datasDisponiveis.length > 0
      ? datasDisponiveis.reduce((a, b) => (a > b ? a : b))
      : null);

  const content: Content[] = [];

  // ---- Cabeçalho ----
  content.push({
    stack: [
      {
        text: "SulAmérica",
        fontSize: 16,
        bold: true,
        color: "#1a4f8a",
      },
      {
        text: `Declaração Pessoal de Saúde — Solicitação #${idCurto}`,
        fontSize: 13,
        bold: true,
        margin: [0, 4, 0, 0],
      },
    ],
    margin: [0, 0, 0, 6],
  });

  content.push({
    canvas: [{ type: "line", x1: 0, y1: 0, x2: 475, y2: 0, lineWidth: 1, lineColor: "#1a4f8a" }],
    margin: [0, 0, 0, 10],
  });

  content.push({
    stack: [
      { text: [{ text: "Colaborador: ", bold: true }, colaboradorNome] },
      { text: [{ text: "Plano solicitado: ", bold: true }, planoNome] },
    ],
    fontSize: 10,
    margin: [0, 0, 0, 16],
  });

  // ---- Seção por pessoa ----
  for (const pessoa of dps) {
    const imc = pessoa.imc.toFixed(2).replace(".", ",");
    const pesoFormatado = pessoa.peso_kg.toFixed(1).replace(".", ",");
    const alturaFormatada = (pessoa.altura_cm / 100).toFixed(2).replace(".", ",");

    // Cabeçalho da pessoa
    content.push({
      stack: [
        {
          text: `${pessoa.pessoa_nome} — ${labelTipoPessoa(pessoa.pessoa_tipo)}`,
          fontSize: 11,
          bold: true,
          color: "#1a4f8a",
        },
        {
          text: `Altura: ${alturaFormatada} m  |  Peso: ${pesoFormatado} kg  |  IMC: ${imc}`,
          fontSize: 9,
          color: "#555555",
          margin: [0, 2, 0, 0],
        },
      ],
      margin: [0, 0, 0, 6],
    });

    // Tabela de 25 perguntas
    const linhas: Content[][] = [
      // Cabeçalho da tabela
      [
        { text: "N", bold: true, fontSize: 8, alignment: "center" as const },
        { text: "Pergunta", bold: true, fontSize: 8 },
        { text: "Resp.", bold: true, fontSize: 8, alignment: "center" as const },
        { text: "Detalhamento", bold: true, fontSize: 8 },
      ],
    ];

    for (let i = 0; i < 25; i++) {
      const qKey = `q${i + 1}` as `q${number}`;
      const resposta = pessoa.respostas[qKey] ?? "N";
      const detalhe = resposta === "S" ? (pessoa.detalhes[qKey] ?? "") : "";
      linhas.push([
        {
          text: String(i + 1),
          fontSize: 7,
          alignment: "center" as const,
        },
        {
          text: DPS_PERGUNTAS[i] ?? "",
          fontSize: 7,
        },
        {
          text: resposta,
          fontSize: 7,
          bold: resposta === "S",
          color: resposta === "S" ? "#b45309" : "#16a34a",
          alignment: "center" as const,
        },
        {
          text: detalhe,
          fontSize: 7,
          italics: Boolean(detalhe),
          color: detalhe ? "#1f2937" : "#9ca3af",
        },
      ]);
    }

    content.push({
      table: {
        headerRows: 1,
        widths: [14, "*", 22, 110],
        body: linhas,
      },
      layout: {
        hLineWidth: (i: number) => (i === 0 || i === 1 ? 0.8 : 0.4),
        vLineWidth: () => 0.4,
        hLineColor: () => "#d1d5db",
        vLineColor: () => "#d1d5db",
        fillColor: (rowIndex: number) =>
          rowIndex === 0 ? "#f3f4f6" : rowIndex % 2 === 0 ? "#fafafa" : null,
        paddingLeft: () => 3,
        paddingRight: () => 3,
        paddingTop: () => 2,
        paddingBottom: () => 2,
      },
      margin: [0, 0, 0, 14],
    } as unknown as Content);
  }

  // ---- Rodapé ----
  content.push({
    canvas: [{ type: "line", x1: 0, y1: 0, x2: 475, y2: 0, lineWidth: 0.5, lineColor: "#9ca3af" }],
    margin: [0, 4, 0, 8],
  });

  content.push({
    stack: [
      {
        text: `Declarado em: ${fmtDataHora(dataDeclaracao)}`,
        fontSize: 8,
        color: "#6b7280",
      },
      {
        text: "O signatário declara que as informações acima são verdadeiras e completas.",
        fontSize: 8,
        italics: true,
        color: "#374151",
        margin: [0, 4, 0, 0],
      },
    ],
  });

  return {
    pageSize: "A4",
    pageMargins: [60, 50, 60, 50],
    defaultStyle: {
      font: "Helvetica",
      fontSize: 10,
      lineHeight: 1.3,
    },
    content,
  };
}

// ---------------------------------------------------------------------------
// Função exportada
// ---------------------------------------------------------------------------

/**
 * Gera o PDF da DPS de uma solicitação e retorna os bytes.
 * Consulta o banco a cada chamada — nunca cacheia.
 * Lança erro com mensagem em pt-BR se a solicitação não for encontrada
 * ou o benefício não exigir DPS.
 */
export async function gerarPdfDps(
  solicitacaoId: string,
  tenantId: string,
): Promise<Uint8Array> {
  // Import dinâmico para não levar a query pro bundle do cliente
  const { carregarSolicitacaoCompleta } = await import(
    "@/lib/queries/solicitacao-beneficio"
  );

  const solicitacao = await carregarSolicitacaoCompleta(solicitacaoId, tenantId);

  if (!solicitacao) {
    throw new Error("Solicitação não encontrada ou sem permissão de acesso.");
  }

  if (solicitacao.dps === null || solicitacao.dps.length === 0) {
    throw new Error(
      "Esta solicitação não possui Declaração Pessoal de Saúde para gerar PDF.",
    );
  }

  const docDef = montarDocumentoDps(
    solicitacaoId,
    solicitacao.colaborador_nome,
    solicitacao.beneficio_nome,
    solicitacao.dps,
  );

  const printer = getPrinter();
  const doc = printer.createPdfKitDocument(docDef);

  return new Promise<Uint8Array>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => {
      const buf = Buffer.concat(chunks);
      resolve(new Uint8Array(buf));
    });
    doc.on("error", reject);
    doc.end();
  });
}
