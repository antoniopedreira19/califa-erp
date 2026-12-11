import ExcelJS from "exceljs";
import {
  tipoContratacaoLabel,
  localizacaoLabel,
  generoIdentidadeLabel,
  tipoContaBancariaLabel,
  tamanhoCamisetaLabel,
  type TipoContaBancaria,
  type TamanhoCamiseta,
} from "@/lib/types";
import type { ColaboradorRow } from "./colaboradores-list";

/**
 * Exporta a lista de colaboradores em XLSX, respeitando filtros e colunas
 * escolhidas pela pessoa na tela. Lê as linhas já renderizadas (nunca o
 * banco) pra garantir que arquivo e tela não divergem. Import dinâmico no
 * clique pra não pesar o bundle da página (`docs/PERFORMANCE.md`).
 */

export type ColunaExportavel =
  | "nome"
  | "funcao"
  | "valor"
  | "contrato"
  | "regional"
  | "localizacao"
  | "alocacao"
  | "status"
  | "data_admissao"
  | "data_encerramento"
  | "nivel"
  | "empresa"
  | "genero"
  | "possui_filhos"
  | "cpf"
  | "cnpj"
  | "email"
  | "telefone"
  | "data_nascimento"
  | "area"
  | "banco_codigo"
  | "agencia"
  | "conta"
  | "tipo_conta"
  | "pix_chave"
  | "tamanho_camiseta";

export const COLUNAS_EXPORT: {
  key: ColunaExportavel;
  label: string;
  width: number;
}[] = [
  { key: "nome",              label: "Nome",              width: 32 },
  { key: "funcao",            label: "Função",            width: 24 },
  { key: "valor",             label: "Salário vigente",   width: 16 },
  { key: "contrato",          label: "Contrato",          width: 14 },
  { key: "regional",          label: "Regional",          width: 14 },
  { key: "localizacao",       label: "Localização",       width: 14 },
  { key: "alocacao",          label: "Alocação",          width: 28 },
  { key: "status",            label: "Status",            width: 12 },
  { key: "data_admissao",     label: "Data de admissão",  width: 14 },
  { key: "data_encerramento", label: "Data de saída",     width: 14 },
  { key: "nivel",             label: "Nível",             width: 10 },
  { key: "empresa",           label: "Empresa",           width: 24 },
  { key: "genero",            label: "Gênero",            width: 20 },
  { key: "possui_filhos",     label: "Possui filhos",     width: 14 },
  { key: "cpf",               label: "CPF",               width: 16 },
  { key: "cnpj",              label: "CNPJ",              width: 20 },
  { key: "email",             label: "E-mail",            width: 32 },
  { key: "telefone",          label: "Telefone",          width: 16 },
  { key: "data_nascimento",   label: "Data de nascimento", width: 16 },
  { key: "area",              label: "Área",              width: 18 },
  { key: "banco_codigo",      label: "Banco",             width: 10 },
  { key: "agencia",           label: "Agência",           width: 10 },
  { key: "conta",             label: "Conta",             width: 14 },
  { key: "tipo_conta",        label: "Tipo de conta",     width: 16 },
  { key: "pix_chave",         label: "Chave PIX",         width: 28 },
  { key: "tamanho_camiseta",  label: "Tamanho de camiseta", width: 18 },
];

/** Pré-selecionadas: as mesmas colunas da tabela principal (Nome → Alocação). */
export const COLUNAS_PRESELECIONADAS: ColunaExportavel[] = [
  "nome",
  "funcao",
  "valor",
  "contrato",
  "regional",
  "localizacao",
  "alocacao",
];

function formatarData(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function formatarConta(c: ColaboradorRow): string {
  if (!c.conta) return "";
  return c.conta_dv ? `${c.conta}-${c.conta_dv}` : c.conta;
}

function formatarAlocacao(c: ColaboradorRow): string {
  if (!c.empresa_nome) return "";
  if (c.usa_rateio_empresa) return `${c.empresa_nome} · Hub`;
  if (c.regional_nome) return `${c.empresa_nome} · ${c.regional_nome}`;
  return c.empresa_nome;
}

function valorCelula(
  key: ColunaExportavel,
  c: ColaboradorRow,
): string | number | null {
  switch (key) {
    case "nome":              return c.nome;
    case "funcao":            return c.funcao ?? "";
    case "valor":             return c.salario_vigente ?? null;
    case "contrato":          return tipoContratacaoLabel(c.tipo_contratacao);
    case "regional":
      return c.usa_rateio_empresa ? "Hub" : c.regional_nome ?? "";
    case "localizacao":       return c.localizacao ?? "";
    case "alocacao":          return formatarAlocacao(c);
    case "status":            return c.status === "ativo" ? "Ativo" : "Inativo";
    case "data_admissao":     return formatarData(c.data_admissao);
    case "data_encerramento": return formatarData(c.data_encerramento);
    case "nivel":             return c.nivel_codigo ?? "";
    case "empresa":           return c.empresa_nome ?? "";
    case "genero":
      return c.genero_identidade
        ? generoIdentidadeLabel(c.genero_identidade)
        : "";
    case "possui_filhos":
      return c.possui_filhos === true
        ? "Sim"
        : c.possui_filhos === false
          ? "Não"
          : "";
    case "cpf":               return c.cpf ?? "";
    case "cnpj":              return c.cnpj ?? "";
    case "email":             return c.email ?? "";
    case "telefone":          return c.telefone ?? "";
    case "data_nascimento":   return formatarData(c.data_nascimento);
    case "area":              return c.area ?? "";
    case "banco_codigo":      return c.banco_codigo ?? "";
    case "agencia":           return c.agencia ?? "";
    case "conta":             return formatarConta(c);
    case "tipo_conta":
      return c.tipo_conta
        ? tipoContaBancariaLabel(c.tipo_conta as TipoContaBancaria)
        : "";
    case "pix_chave":         return c.pix_chave ?? "";
    case "tamanho_camiseta":
      return c.tamanho_camiseta
        ? tamanhoCamisetaLabel(c.tamanho_camiseta as TamanhoCamiseta)
        : "";
  }
}

export async function exportarColaboradoresXlsx(
  rows: ColaboradorRow[],
  colunasSelecionadas: ColunaExportavel[],
) {
  const colunas = COLUNAS_EXPORT.filter((c) =>
    colunasSelecionadas.includes(c.key),
  );
  if (colunas.length === 0) return;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Agência California";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Colaboradores");

  sheet.columns = colunas.map((c) => ({
    header: c.label,
    key: c.key,
    width: c.width,
  }));

  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.alignment = { vertical: "middle" };

  for (const r of rows) {
    const payload: Record<string, string | number | null> = {};
    for (const c of colunas) payload[c.key] = valorCelula(c.key, r);
    const linha = sheet.addRow(payload);
    if (colunasSelecionadas.includes("valor")) {
      linha.getCell("valor").numFmt =
        '"R$" #,##0.00;[Red]-"R$" #,##0.00';
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `colaboradores-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
