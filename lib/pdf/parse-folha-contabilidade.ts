/**
 * Parser do PDF "Relação Geral dos Líquidos" entregue mensalmente pela
 * contabilidade. Função PURA: recebe o texto já extraído do PDF e devolve
 * um objeto estruturado.
 *
 * Formato real do texto extraído por pdf-parse v1 (observado em produção):
 *
 *   Empregados                                       ← header da seção
 *   190.000.001-0001 COLABORADOR EXEMPLO 01          ← CPF + código(colados) + nome
 *   05/10/2026                                       ← data
 *   1.988,40                                         ← valor
 *   190.000.002-0002 COLABORADOR EXEMPLO 02          ← próxima linha
 *   ...
 *   Estagiários                                      ← header próxima seção
 *   290.000.001-0001 ESTAGIARIO EXEMPLO 01
 *   05/10/2026
 *   2.000,00
 *   ...
 *   Contribuintes
 *   390.000.001-0001 CONTRIBUINTE EXEMPLO 01
 *   05/10/2026
 *   1.442,69
 *   Contribuintes: 1Empregados: 30Estagiários: 2125.281,45   ← rodapé grudado
 *   Total da Empresa:
 *
 * O pdf-parse v1 extrai o texto do PDF por coluna; os campos vêm empilhados
 * em linhas separadas, com CPF e código colados.
 *
 * Spec: docs/superpowers/specs/2026-10-06-folha-dois-fluxos-design.md (D3)
 */

export type SecaoPdf = "empregados" | "estagiarios" | "contribuintes";

export interface LinhaPdf {
  secao: SecaoPdf;
  codigo_contabilidade: string;
  nome: string;
  /** CPF normalizado — só dígitos, 11 caracteres. */
  cpf: string;
  /** Valor em centavos (inteiro) — R$ 1.988,40 → 198840. */
  valor: number;
  /** Data de pagamento no formato ISO yyyy-mm-dd. */
  data_pagamento: string;
}

export interface TotalizadoresPdf {
  empregados: number;
  estagiarios: number;
  contribuintes: number;
  /** Soma total do rodapé do PDF, em centavos. */
  total_empresa: number;
}

export interface CpfNaoParseado {
  /** CPF no formato do PDF (xxx.xxx.xxx-xx). */
  cpf_formatado: string;
  /** CPF normalizado — só dígitos, 11 caracteres. */
  cpf: string;
}

export interface ParsedFolha {
  /** CNPJ emissor normalizado — só dígitos, 14 caracteres. */
  cnpj_emissor: string;
  competencia_ano: number;
  competencia_mes: number;
  linhas: LinhaPdf[];
  totalizadores: TotalizadoresPdf;
  /**
   * CPFs que aparecem no texto bruto do PDF mas NÃO viraram linha extraída.
   * Causa provável: o pdf-parse quebrou a linha num padrão que a regex
   * `RE_LINHA_CPF_CODIGO_NOME` não reconhece (nome muito comprido estourando
   * a coluna, encoding diferente, etc). Em 11/2026 isso aconteceu com 12
   * pessoas silenciosamente — por isso rastreamos e emitimos warning agora.
   */
  cpfs_nao_parseados: CpfNaoParseado[];
}

const RE_CNPJ = /CNPJ[\s:]*([\d./-]+)/i;
const RE_COMPETENCIA = /Compet[eê]ncia[\s:]*(\d{2})\/(\d{4})/i;

// Linha de colaborador: CPF (xxx.xxx.xxx-xx) + código (dígitos sem separador)
// + nome. Ex:
//   "190.000.001-0001 COLABORADOR EXEMPLO 01" (código zero-padded com 4 dígitos)
//   "190.000.001-004COLABORADOR EXEMPLO 01" (código 1 dígito, cola no nome)
// O espaço entre código e nome é opcional porque pdf-parse colapsa o
// espaçamento quando o código não ocupa toda a largura da coluna. Exigimos
// que o nome comece com não-dígito pra delimitar onde termina o código e
// evitar que `\d+` (greedy) consuma algum dígito do nome.
const RE_LINHA_CPF_CODIGO_NOME =
  /^(\d{3}\.\d{3}\.\d{3}-\d{2})(\d+)\s*(\D.+?)\s*$/;
const RE_DATA = /^(\d{2}\/\d{2}\/\d{4})$/;
const RE_VALOR = /^([\d.]+,\d{2})$/;

// Headers de seção aparecem sozinhos numa linha. "Empregados" sem dois-pontos
// distingue header de "Empregados: 30" do rodapé.
const RE_HEADER_SECAO = /^(Empregados|Estagi[áa]rios|Contribuintes)$/;

// Totalizadores do rodapé: NÃO parseamos. No pdf-parse v1, os campos vêm
// colados: "Contribuintes: 1Empregados: 30Estagiários: 2125.281,45" — o "2125"
// é ambíguo (2 estagiários + 125.281,45 total). Contagem e total vêm sempre
// das linhas já parseadas (fonte de verdade).

function brlParaCentavos(s: string): number {
  const limpo = s.replace(/\./g, "").replace(",", ".");
  const num = Number(limpo);
  if (!Number.isFinite(num)) {
    throw new Error(`Valor inválido no PDF: "${s}"`);
  }
  return Math.round(num * 100);
}

function dataBrParaIso(s: string): string {
  const [d, m, y] = s.split("/");
  return `${y}-${m}-${d}`;
}

function normalizarSecao(nome: string): SecaoPdf {
  const semAcento = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (semAcento === "empregados") return "empregados";
  if (semAcento === "estagiarios") return "estagiarios";
  return "contribuintes";
}

export function parseFolhaContabilidadeTexto(texto: string): ParsedFolha {
  const cnpjMatch = texto.match(RE_CNPJ);
  if (!cnpjMatch) {
    throw new Error("CNPJ não encontrado no PDF.");
  }
  const cnpj_emissor = cnpjMatch[1].replace(/\D/g, "");

  const compMatch = texto.match(RE_COMPETENCIA);
  if (!compMatch) {
    throw new Error("Competência não encontrada no PDF.");
  }
  const competencia_mes = Number(compMatch[1]);
  const competencia_ano = Number(compMatch[2]);

  // State machine: lê linha a linha, rastreia a seção atual. Quando encontra
  // uma linha de colaborador (CPF+código+nome), consome as próximas 2 linhas
  // (data e valor).
  const linhasBrutas = texto.split(/\r?\n/).map((l) => l.trim());
  const linhas: LinhaPdf[] = [];
  let secaoAtual: SecaoPdf | null = null;

  for (let i = 0; i < linhasBrutas.length; i++) {
    const linha = linhasBrutas[i];
    if (!linha) continue;

    // Header de seção?
    const headerMatch = linha.match(RE_HEADER_SECAO);
    if (headerMatch) {
      secaoAtual = normalizarSecao(headerMatch[1]);
      continue;
    }

    // Linha de colaborador?
    const cpfMatch = linha.match(RE_LINHA_CPF_CODIGO_NOME);
    if (!cpfMatch) continue;
    if (!secaoAtual) continue; // CPF antes de qualquer header — ignora.

    const cpf = cpfMatch[1].replace(/\D/g, "");
    const codigo = cpfMatch[2];
    const nome = cpfMatch[3].trim();

    // Procura data e valor nas próximas linhas. No PDF da contabilidade,
    // nomes compridos estouram a coluna "Nome do empregado" e o pdf-parse
    // quebra o nome em 2+ linhas — a continuação do nome aparece entre a
    // linha-CPF e a linha-data. Tratamos esse texto como continuação do
    // nome, sem descartar o colaborador. Ver fixture folha-nome-quebrado.txt.
    let dataMatch: RegExpMatchArray | null = null;
    let valorMatch: RegExpMatchArray | null = null;
    const nomeExtras: string[] = [];
    let j = i + 1;
    while (j < linhasBrutas.length && (!dataMatch || !valorMatch)) {
      const prox = linhasBrutas[j];
      if (!prox) {
        j++;
        continue;
      }

      // Barreiras contra o loop vazar: nova linha-CPF (próxima pessoa) ou
      // header de seção fecham o bloco atual sem casar com campos de outra
      // pessoa nem com o rodapé totalizador.
      if (RE_LINHA_CPF_CODIGO_NOME.test(prox)) break;
      if (RE_HEADER_SECAO.test(prox)) break;

      if (!dataMatch) {
        const m = prox.match(RE_DATA);
        if (m) {
          dataMatch = m;
          j++;
          continue;
        }
        // Antes da data: é continuação do nome quebrado em várias linhas.
        nomeExtras.push(prox);
        j++;
        continue;
      }
      if (dataMatch && !valorMatch) {
        const m = prox.match(RE_VALOR);
        if (m) {
          valorMatch = m;
          j++;
          continue;
        }
        // Entre data e valor não deveria aparecer texto solto; aborta pra
        // não casar com algo errado.
        break;
      }
    }

    if (!dataMatch || !valorMatch) continue;

    const nomeCompleto =
      nomeExtras.length > 0
        ? `${nome} ${nomeExtras.join(" ")}`.replace(/\s+/g, " ").trim()
        : nome;

    linhas.push({
      secao: secaoAtual,
      codigo_contabilidade: codigo,
      nome: nomeCompleto,
      cpf,
      valor: brlParaCentavos(valorMatch[1]),
      data_pagamento: dataBrParaIso(dataMatch[1]),
    });
    i = j - 1; // pula as linhas de data e valor que acabei de consumir
  }

  if (linhas.length === 0) {
    throw new Error("Nenhuma linha de colaborador foi extraída do PDF.");
  }

  // Totalizadores sempre vêm das linhas extraídas (fonte de verdade). O rodapé
  // do PDF é só conferência visual pra humano — não dá pra parsear com segurança
  // porque pdf-parse v1 cola os números.
  const totalizadores: TotalizadoresPdf = {
    empregados: linhas.filter((l) => l.secao === "empregados").length,
    estagiarios: linhas.filter((l) => l.secao === "estagiarios").length,
    contribuintes: linhas.filter((l) => l.secao === "contribuintes").length,
    total_empresa: linhas.reduce((acc, l) => acc + l.valor, 0),
  };

  // Rede de segurança: todo CPF no formato xxx.xxx.xxx-xx que apareceu no
  // texto bruto deveria ter virado uma `LinhaPdf`. Se um CPF presente no
  // texto não casou com nenhuma linha extraída, o parser perdeu a pessoa
  // silenciosamente — típico de layout quebrado pelo pdf-parse. Devolvemos
  // a lista pro caller transformar em warning visível no resultado da
  // importação.
  const cpfsNoTexto = new Set<string>();
  const RE_CPF_SOLTO = /\d{3}\.\d{3}\.\d{3}-\d{2}/g;
  for (const m of texto.matchAll(RE_CPF_SOLTO)) {
    cpfsNoTexto.add(m[0]);
  }
  const cpfsExtraidos = new Set(
    linhas.map((l) => {
      const d = l.cpf;
      return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
    }),
  );
  const cpfs_nao_parseados: CpfNaoParseado[] = [];
  for (const cpfFmt of cpfsNoTexto) {
    if (!cpfsExtraidos.has(cpfFmt)) {
      cpfs_nao_parseados.push({
        cpf_formatado: cpfFmt,
        cpf: cpfFmt.replace(/\D/g, ""),
      });
    }
  }

  return {
    cnpj_emissor,
    competencia_ano,
    competencia_mes,
    linhas,
    totalizadores,
    cpfs_nao_parseados,
  };
}
