/**
 * Geração do distrato em .docx a partir do modelo oficial da California
 * (`templates/distrato-modelo.docx`). Faz substituição direta no XML do
 * docx — o modelo tem placeholders em texto puro (COLABORADOR, XXXXXXXX,
 * (CARGO), etc), então não precisa de tags do docxtemplater.
 *
 * Ordem das substituições importa: XXXXXXXXX (9X do CPF) tem que vir
 * ANTES dos XXXXXXXX (8X do RG e do CNPJ), senão o `indexOf` casa os
 * primeiros 8 do CPF e deixa um X solto.
 *
 * Executa só no server (lê o template do filesystem).
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import PizZip from "pizzip";

export type DistratoDados = {
  nome: string;
  rg: string;
  cpf: string;
  endereco: string;
  razao_social: string;
  cnpj: string;
  funcao: string;
  /** Formato DD/MM/YYYY. */
  data_admissao: string;
  /** Formato DD/MM/YYYY. */
  data_rescisao: string;
  /** Valor em reais já formatado BR: "9.877,77" (sem o "R$"). */
  valor_br: string;
  /** Valor por extenso em maiúsculas: "NOVE MIL OITOCENTOS E SETENTA E SETE REAIS E SETENTA E SETE CENTAVOS". */
  valor_extenso: string;
  /** Dia da assinatura (01-31) sem zero à esquerda. */
  dia: string;
  /** Mês da assinatura por extenso minúsculo: "novembro". */
  mes: string;
};

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function gerarDistratoDocx(dados: DistratoDados): Promise<Buffer> {
  const templatePath = path.join(
    process.cwd(),
    "templates",
    "distrato-modelo.docx",
  );
  const raw = await readFile(templatePath);
  const zip = new PizZip(raw);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Template inválido: word/document.xml não encontrado.");
  }
  let xml = docFile.asText();

  function replaceFirst(needle: string, replacement: string) {
    const i = xml.indexOf(needle);
    if (i < 0) return;
    xml = xml.slice(0, i) + replacement + xml.slice(i + needle.length);
  }

  // CPF (9 X) antes de RG/CNPJ (8 X) — senão sobra um X.
  replaceFirst("XXXXXXXXX", escapeXml(dados.cpf));
  replaceFirst("XXXXXXXX", escapeXml(dados.rg));
  replaceFirst("XXXXXXXX", escapeXml(dados.cnpj));

  // Nome do colaborador entra entre as tags; precisamos trocar
  // `>COLABORADOR<` pra não casar com outras letras.
  replaceFirst(">COLABORADOR<", ">" + escapeXml(dados.nome) + "<");

  // O template tem "à Rua (ENDEREÇO COMPLETO)" com "Rua " num run
  // separado do placeholder. Como o endereço completo começa com o
  // logradouro ("Rua X", "Av. Y"...), tirar o "Rua " fixo evita a
  // duplicação "Rua Rua ...". Única ocorrência no documento.
  const i = xml.indexOf("Rua ");
  if (i >= 0) {
    xml = xml.slice(0, i) + xml.slice(i + "Rua ".length);
  }
  replaceFirst("(ENDEREÇO COMPLETO)", escapeXml(dados.endereco));

  // RAZÃO SOCIAL aparece 2x: corpo + rodapé (legenda da assinatura).
  // Ambas viram a razão social do colaborador PJ.
  xml = xml.split("(RAZÃO SOCIAL)").join(escapeXml(dados.razao_social));

  replaceFirst("(CARGO)", escapeXml(dados.funcao));

  // Duas datas `__/__/_____` na mesma ordem do texto: admissão → rescisão.
  replaceFirst("__/__/_____", escapeXml(dados.data_admissao));
  replaceFirst("__/__/_____", escapeXml(dados.data_rescisao));

  // Valor numérico: o template tem " 0.0000,00" com espaço à esquerda e
  // ponto fora do padrão BR. Substituímos preservando o espaço.
  replaceFirst(" 0.0000,00", " " + escapeXml(dados.valor_br));

  replaceFirst("VALOR POR EXTENSO", escapeXml(dados.valor_extenso));

  replaceFirst("(DIA)", escapeXml(dados.dia));
  replaceFirst("(MÊS)", escapeXml(dados.mes));

  zip.file("word/document.xml", xml);
  return zip.generate({
    type: "nodebuffer",
    compression: "DEFLATE",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}
