/**
 * Gera o DOCX do contrato de prestação de serviços PJ a partir dos dados
 * da contratação. Espelho fiel do PDF (lib/rh/gerar-contrato-pj.ts) — mesmo
 * texto jurídico, mesmo header/footer, mesmas cláusulas.
 *
 * Usado quando o RH precisa editar o contrato antes de subir pra ZapSign
 * (ex: ajuste de cláusula pedido pelo candidato) — DOCX é editável em
 * Word/Google Docs, PDF é só pra assinatura.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  PageNumber,
  Footer,
  Header,
  ImageRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
} from "docx";
import extenso from "extenso";
import type { Contratacao, PjNatureza } from "@/lib/types";
import { NATUREZA_PJ_TEXTO_CONTRATO } from "./naturezas-pj";

const CALIFORNIA_RAZAO = "CALIFORNIA FILMES E PUBLICIDADE LTDA.";
const CALIFORNIA_CNPJ = "19.437.976/0001-54";
const CALIFORNIA_SEDE =
  "Av. da França 000393, #EDF HUB SALVADOR SET - COMÉRCIO - Salvador - CEP:40010-000 - BA";

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function formatarCpf(v: string): string {
  return `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6, 9)}-${v.slice(9)}`;
}

function formatarCnpj(v: string): string {
  return `${v.slice(0, 2)}.${v.slice(2, 5)}.${v.slice(5, 8)}/${v.slice(8, 12)}-${v.slice(12)}`;
}

function formatarCep(v: string | null): string {
  if (!v || v.length !== 8) return v ?? "";
  return `${v.slice(0, 5)}-${v.slice(5)}`;
}

function formatarData(iso: string): string {
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
}

function formatarBRL(valor: string | number): string {
  const n = typeof valor === "string" ? Number(valor) : valor;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(n);
}

function valorPorExtenso(valor: string | number): string {
  const n = typeof valor === "string" ? Number(valor) : valor;
  try {
    return extenso(n.toFixed(2), { mode: "currency" });
  } catch {
    return "";
  }
}

function montarEndereco(c: Contratacao): string {
  const partes = [
    c.logradouro && `${c.logradouro}${c.numero ? `, ${c.numero}` : ""}`,
    c.complemento,
    c.bairro,
    c.cidade && c.uf ? `${c.cidade}/${c.uf}` : c.cidade ?? c.uf,
    c.cep ? `CEP ${formatarCep(c.cep)}` : null,
  ].filter(Boolean);
  return partes.join(" - ");
}

function montarBloco(pj_natureza: PjNatureza | null): string {
  if (!pj_natureza) return "";
  return NATUREZA_PJ_TEXTO_CONTRATO[pj_natureza];
}

function montarBanco(c: Contratacao): {
  banco_codigo: string;
  agencia: string;
  conta: string;
} {
  return {
    banco_codigo:
      (c.banco_codigo ?? "") + (c.banco_nome ? ` — ${c.banco_nome}` : ""),
    agencia:
      (c.agencia ?? "") + (c.agencia_dv ? `-${c.agencia_dv}` : ""),
    conta: (c.conta ?? "") + (c.conta_dv ? `-${c.conta_dv}` : ""),
  };
}

// ---------- Helpers de parágrafo ----------
type RunInput = string | { text: string; bold?: boolean; italics?: boolean };

function toRun(input: RunInput): TextRun {
  if (typeof input === "string") return new TextRun({ text: input, size: 20 });
  return new TextRun({
    text: input.text,
    bold: input.bold,
    italics: input.italics,
    size: 20,
  });
}

function paragrafo(
  runs: RunInput[],
  opts: {
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spacingAfter?: number;
    indent?: number;
  } = {},
): Paragraph {
  return new Paragraph({
    alignment: opts.alignment ?? AlignmentType.JUSTIFIED,
    spacing: { after: opts.spacingAfter ?? 160, line: 300 },
    children: runs.map(toRun),
  });
}

function tituloClausula(texto: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { before: 240, after: 160, line: 300 },
    children: [new TextRun({ text: texto, bold: true, size: 20 })],
  });
}

function assinaturaLinha(texto: string, marginBefore = 1200): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: marginBefore, after: 0, line: 300 },
    border: {
      top: {
        color: "282828",
        space: 4,
        style: BorderStyle.SINGLE,
        size: 6,
      },
    },
    children: [new TextRun({ text: texto, bold: true, size: 20 })],
  });
}

// ---------- Gerador principal ----------
export async function gerarContratoPJDocx(
  contratacao: Contratacao,
): Promise<Buffer> {
  if (!contratacao.cpf || !contratacao.cnpj || !contratacao.rg) {
    throw new Error("Faltam CPF, CNPJ ou RG para gerar o contrato.");
  }
  if (!contratacao.razao_social || !contratacao.pj_natureza) {
    throw new Error("Faltam razão social ou natureza PJ.");
  }

  const logoPath = path.join(process.cwd(), "public", "logo-contrato.png");
  const logoBuffer = await fs.readFile(logoPath);

  const banco = montarBanco(contratacao);
  const nome = contratacao.nome.toUpperCase();
  const cpf = formatarCpf(contratacao.cpf);
  const cnpj = formatarCnpj(contratacao.cnpj);
  const razao = contratacao.razao_social;
  const naturezaTexto = montarBloco(contratacao.pj_natureza);
  const endereco = montarEndereco(contratacao);
  const salarioFmt = formatarBRL(contratacao.salario_proposto);
  const salarioExt = valorPorExtenso(contratacao.salario_proposto);
  const dataAdmissao = formatarData(contratacao.data_admissao);
  const cargo = contratacao.cargo;

  const hoje = new Date();
  const dataAssinatura = `São Paulo – SP (Salvador – BA), ${hoje.getDate()} de ${MESES[hoje.getMonth()]} de ${hoje.getFullYear()}.`;

  // ----- Parágrafos iniciais -----
  const titulo = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 320 },
    children: [
      new TextRun({
        text: "CONTRATO DE PRESTAÇÃO DE SERVIÇOS",
        bold: true,
        size: 22,
        underline: {},
      }),
    ],
  });

  const paragrafoContratante = paragrafo([
    { text: CALIFORNIA_RAZAO, bold: true },
    `, inscrita no CNPJ/MF sob o nº ${CALIFORNIA_CNPJ}, com sede à ${CALIFORNIA_SEDE}, doravante denominada simplesmente `,
    { text: "CONTRATANTE", bold: true },
    ";",
  ]);

  const paragrafoContratado = paragrafo([
    { text: nome, bold: true },
    `, brasileiro(a), portador(a) de RG nº ${contratacao.rg}, inscrito(a) no CPF sob o nº ${cpf}, residente e domiciliado(a) na ${endereco}, neste ato como representante da `,
    { text: razao, bold: true },
    `, ${naturezaTexto} ${cnpj}, doravante denominado(a) `,
    { text: "CONTRATADO(A)", bold: true },
    ";",
  ]);

  const paragrafoPreambulo = paragrafo([
    { text: "CONTRATANTE", bold: true },
    " e ",
    { text: "CONTRATADO(A)", bold: true },
    ", adiante referidos como partes contratantes, reconhecem a validade e a eficácia deste Termo de Prestação de Serviços como sendo a expressão exata e convergente das suas vontades, obrigando-se reciprocamente ao cumprimento das condições nele assumidas, nos termos que se seguem:",
  ]);

  // ----- PREÂMBULO -----
  const preambulo = paragrafo([
    { text: "Considerando que:", bold: true },
    " a CONTRATANTE é constituída e exerce atividades empresariais relacionadas à publicidade, produção cinematográfica, vídeos e conteúdos audiovisuais, produção fotográfica e produção musical, além de atuar nos segmentos de produção de festas, eventos e espetáculos de dança, e desenvolve projetos especiais de comunicação, publicidade e propagando com terceiros contratantes.",
  ]);

  // ----- 1. OBJETO -----
  const c1_1 = paragrafo([
    "1.1. O(A) CONTRATADO(A) compromete-se, por este instrumento particular, a executar os serviços relacionados de ",
    { text: cargo, bold: true },
    ", por meio de seus prepostos ou empregados, com total autonomia e insubordinação, conforme o projeto tratado diretamente entre as partes.",
  ]);

  // ----- 2. FUNÇÃO EXERCIDA -----
  const c2_1 = paragrafo([
    "2.1. O(A) CONTRATADO(A) prestará serviços como colaboradora autônoma, desempenhando tarefas em consonância com a sua atividade;",
  ]);
  const c2_2 = paragrafo([
    "2.2. O(A) CONTRATADO(A) compromete-se a desenvolver suas atribuições de forma autônoma, sempre priorizando a destreza no desempenho das atividades, bem como respeitando o regimento interno da ",
    { text: "CONTRATANTE", bold: true },
    ", o qual, desde já, assume conhecer.",
  ]);
  const c2_3 = paragrafo([
    "2.3. Fica acordada a total inexistência de vínculo trabalhista entre as partes contratantes, excluindo as obrigações previdenciárias e encargos sociais, não havendo entre eles qualquer tipo de relação de subordinação.",
  ]);

  // ----- 3. DO VALOR -----
  const c3_1 = paragrafo([
    "3.1. A ",
    { text: "CONTRATANTE", bold: true },
    " pagará em favor do(a) ",
    { text: "CONTRATADO(A)", bold: true },
    " o valor bruto mensal de ",
    { text: salarioFmt, bold: true },
    ` (${salarioExt}), pelas funções exercidas descritas na cláusula acima.`,
  ]);
  const c3_2 = paragrafo([
    "3.2. A ",
    { text: "CONTRATANTE", bold: true },
    " efetuará pagamento da remuneração mensalmente, mediante transferência bancária para conta de titularidade do(a) ",
    { text: "CONTRATADO(A)", bold: true },
    `, Banco: ${banco.banco_codigo}, Ag.: ${banco.agencia}, CC: ${banco.conta}.`,
  ]);
  const c3_3 = paragrafo([
    "3.3. O(A) ",
    { text: "CONTRATADO(A)", bold: true },
    " deverá emitir e apresentar à ",
    { text: "CONTRATANTE", bold: true },
    " nota fiscal de serviços com uma antecedência mínima de 05 (cinco) dias úteis da data prevista na cláusula para pagamento;",
  ]);
  const c3_3_1 = paragrafo([
    "3.3.1. Na hipótese de atraso do(a) ",
    { text: "CONTRATADO(A)", bold: true },
    " em emitir e apresentar a nota fiscal, a data determinada para efetivação do pagamento será prorrogada em número de dias igual ao do atraso, sem qualquer ônus para a ",
    { text: "CONTRATANTE", bold: true },
    ";",
  ]);
  const c3_4 = paragrafo([
    "3.4. O comprovante de transferência bancária valerá como prova do pagamento.",
  ]);

  // ----- 4. VIGÊNCIA DO TERMO -----
  const c4_1 = paragrafo([
    "4.1. O(A) ",
    { text: "CONTRATADO(A)", bold: true },
    " exercerá suas atividades no prazo de 1 (um) ano ou até a finalização do projeto específico, com prazo inicial contado a partir da data de assinatura do instrumento contratual;",
  ]);
  const c4_2 = paragrafo([
    "4.2. O presente contrato poderá ser renovado de forma tácita, caso mantenham-se as condições ora acordadas, ou por meio de mero aditivo contratual formalizado entre as partes com as eventuais alterações pactuadas.",
  ]);
  const c4_3 = paragrafo([
    "4.3. As ",
    { text: "Partes", bold: true },
    " confirmam que a relação contratual teve seu início em ",
    { text: dataAdmissao, bold: true },
    ".",
  ]);
  const c4_4 = paragrafo([
    "4.4. As cláusulas do presente contrato, sobretudo aquelas que tratam acerca de direitos da personalidade, confidencialidade, propriedade intelectual e não concorrência, gozam de ultra-atividade, produzindo efeitos mesmo após o seu encerramento, seja por decurso de prazo, resilição, rescisão ou resolução.",
  ]);
  const c4_5 = paragrafo([
    "4.5. Por meio deste Contrato, de forma irrevogável e irretratável, outorga a mais ampla, geral, rasa e irrestrita quitação de contratos anteriormente firmados entre as Partes, de todos os atos praticados e de todas as obrigações decorrentes da relação existente entre as partes, sejam cíveis ou trabalhistas, para nada mais reclamar ou exigir, a qualquer tempo e a qualquer título, em juízo ou fora dele.",
  ]);

  // ----- 5. OBRIGAÇÕES DA CONTRATANTE -----
  const c5_1 = paragrafo([
    "5.1. A ",
    { text: "CONTRATANTE", bold: true },
    " compromete-se a efetuar pagamento da remuneração descrita na cláusula terceira;",
  ]);
  const c5_2 = paragrafo([
    "5.2. Fornecer ao(à) ",
    { text: "CONTRATADO(A)", bold: true },
    " as orientações e os materiais indispensáveis ao exercício da contratação.",
  ]);

  // ----- 6. OBRIGAÇÕES DO(A) CONTRATADO(A) -----
  const c6_1 = paragrafo([
    "6.1. Cumprir o estipulado nos termos do presente instrumento contratual;",
  ]);
  const c6_2 = paragrafo([
    "6.2. Observar as instruções da ",
    { text: "CONTRATANTE", bold: true },
    ", acerca dos termos do serviço prestado;",
  ]);
  const c6_3 = paragrafo([
    "6.3. O(A) ",
    { text: "CONTRATADO", bold: true },
    "(A) pode fazer substituir-se na execução das atividades do presente contrato, ficando de logo ajustado que a eventual substituição do referido profissional indicado, ficará sujeita à prévia concordância, por escrito, da ",
    { text: "CONTRATANTE", bold: true },
    ";",
  ]);
  const c6_4 = paragrafo([
    "6.4. Responsabilizar-se por todos os tributos, encargos e contribuições municipais, estaduais e federais, decorrentes das suas atividades e da prestação dos serviços ora contratados;",
  ]);
  const c6_5 = paragrafo([
    "6.5. Prestar informações à ",
    { text: "CONTRATANTE", bold: true },
    ", sempre que esta lhe solicitar, informando sobre a execução de seus serviços e demais detalhes solicitados;",
  ]);

  // ----- 7. PROPRIEDADE INTELECTUAL -----
  const c7_1 = paragrafo([
    "7.1. O(A) ",
    { text: "CONTRATADO(A)", bold: true },
    " cede à ",
    { text: "CONTRATANTE", bold: true },
    ", neste ato, todos os direitos de propriedade intelectual e de natureza patrimonial referentes às ideias e criações produzidas em decorrência deste contrato, assim como referentes aos estudos, resultados de análises e planos criados e/ou produzidos pelo(a) ",
    { text: "CONTRATADO(A)", bold: true },
    ", seus empregados, representantes, administradores, sócios e/ou subcontratados, na íntegra ou com modificações (“criações”), passando a ",
    { text: "CONTRATANTE", bold: true },
    " a ser a única e exclusiva proprietária das criações e dos direitos de propriedade intelectual delas decorrentes, em caráter definitivo, irrevogável e irretratável, sem quaisquer ressalvas ou limitações de tempo ou lugar, e sem quaisquer ônus adicionais para a ",
    { text: "CONTRATANTE", bold: true },
    ", devendo o(a) ",
    { text: "CONTRATADO(A)", bold: true },
    " obter dos próprios empregados a cessão desses direitos exclusivamente à ",
    { text: "CONTRATANTE", bold: true },
    ", sob pena de arcar com os eventuais custos decorrentes de quaisquer reclamação seja ela judicial ou não;",
  ]);
  const c7_1_1 = paragrafo([
    "7.1.1. O(A) ",
    { text: "CONTRATADO(A)", bold: true },
    " se obriga, caso o ",
    { text: "CONTRATANTE", bold: true },
    " solicite, formalizar em instrumento competente a especificação dos direitos de propriedade intelectual e de natureza patrimonial referentes às ideias e criações produzidas em decorrência deste contrato, nos termos e condições da cláusula 7.1.",
  ]);
  const c7_2 = paragrafo([
    "7.2. O(A) ",
    { text: "CONTRATADO(A)", bold: true },
    " compromete-se a observar com absoluto rigor o requisito legal da originalidade, sendo exclusiva e diretamente responsável por qualquer caracterização de plágio, contrafação ou, genericamente, violação de direito de autor ou dos que lhe são conexos de titularidade de terceiros;",
  ]);
  const c7_3 = paragrafo([
    "7.3. As criações poderão ser utilizadas, reproduzidas, incorporadas, copiadas, alteradas ou divulgadas em parte ou integralmente pela ",
    { text: "CONTRATANTE", bold: true },
    ", ou por solicitação desta, a qualquer tempo, bem como as Criações poderão ser utilizadas pela ",
    { text: "CONTRATANTE", bold: true },
    " como marca, sinal ou expressão de propaganda para identificação, promoção e divulgação de quaisquer produtos ou serviços, ao exclusivo critério da ",
    { text: "CONTRATANTE", bold: true },
    ", sendo que as Criações ora cedidas não se restringem a qualquer forma de utilização, incluindo, sem exclusão de outros, a reprodução, por meio de toda e qualquer forma e divulgação em qualquer mídia, existente ou que venha a existir, para qualquer fim, comercial ou não;",
  ]);
  const c7_4 = paragrafo([
    "7.4. O(A) ",
    { text: "CONTRATADO(A)", bold: true },
    " deverá responder por eventuais ações ou reclamações promovidas por terceiros, relativamente às suas obrigações descritas nesta cláusula, eximindo a ",
    { text: "CONTRATANTE", bold: true },
    " de qualquer responsabilidade sob tais fatos e, arcando, inclusive, com qualquer prejuízo ou custo da ",
    { text: "CONTRATANTE", bold: true },
    " decorrente das mencionadas ações ou reclamações;",
  ]);

  // ----- 8. CONFIDENCIALIDADE E SIGILO -----
  const c8_1 = paragrafo([
    "8.1. Se, durante a vigência deste contrato, o(a) ",
    { text: "CONTRATADO(A)", bold: true },
    " vier a tomar conhecimento e/ou receber informações concernentes a segredo comercial e ideias patenteáveis ou não, bem como quaisquer outras informações de natureza confidencial tituladas pela ",
    { text: "CONTRATANTE", bold: true },
    ", o(a) ",
    { text: "CONTRATADO(A)", bold: true },
    " obriga-se por si, por seus administradores, prepostos, empregados e/ou quaisquer outras pessoas sob sua responsabilidade (direta ou indireta), que vierem a ter acesso a tais informações, a mantê-las em absoluto sigilo, sendo-lhe vedada, durante a vigência deste termo e nos 05 (cinco) anos imediatamente subsequentes à sua extinção, revelar essas informações a terceiros, em qualquer hipótese, a menos que expressamente autorizada pela ",
    { text: "CONTRATANTE", bold: true },
    ";",
  ]);
  const c8_2 = paragrafo([
    "8.2. As partes declaram que manterão em sigilo todos os aspectos da contratação, estratégias e políticas da ",
    { text: "CONTRATANTE", bold: true },
    " e do(a) ",
    { text: "CONTRATADO(A)", bold: true },
    ", de forma a preservar os interesses comuns ou não, independentemente da duração do contrato e ainda pelo prazo de 05 (cinco) anos após o seu encerramento, independente da motivação. Devem as partes e, exceto se expressamente autorizado pela parte contrária, sob as penas da reparação civil e criminal devidas:",
  ]);
  const c8_2_1 = paragrafo([
    "8.2.1. Guardar e manter confidencialidade de todas as cópias, reproduções, sumários, análises ou comunicados referentes ao trabalho que lhe sejam repassados.",
  ]);
  const c8_2_2 = paragrafo([
    "8.2.2. Abster-se da prática de qualquer ato que, direta ou indiretamente, caracterize o uso abusivo ou privilegiado das informações recebidas.",
  ]);
  const c8_2_3 = paragrafo([
    "8.2.3. Não divulgar, nem fornecer a terceiros dados ou informações, verbal ou escrita, referentes aos serviços realizados no curso do contrato ou referentes aos bens, propriedades, direitos e obrigações, relação de credenciados e seus dados pessoais (incluindo e-mail e telefone), negócios e operações realizadas pelas partes, a que venha a ter, por qualquer razão, acesso.",
  ]);
  const c8_2_4 = paragrafo([
    "8.2.4. Não divulgar nos canais digitais e mídias eletrônicas (exemplo não restritivo: YouTube, Instagram, Facebook, TikTok, What'sApp) qualquer informação ou orientação, verbal ou escrita, e dos termos deste Termo.",
  ]);
  const c8_3 = paragrafo([
    "8.3. As partes se obrigam, por si e por seus prepostos, colaboradores, consultores ou contratados, a manter a mais estrita confidencialidade a respeito das informações que vier a obter a respeito da outra e/ou de seus clientes em função deste Instrumento, mesmo após o seu término e independentemente da forma ou razão que tenha originado o encerramento da relação entre a ",
    { text: "CONTRATANTE", bold: true },
    " e o(a) ",
    { text: "CONTRATADO(A)", bold: true },
    ".",
  ]);

  // ----- 9. NÃO ALICIAMENTO E CONCORRÊNCIA DESLEAL -----
  const c9_1 = paragrafo([
    "9.1. O(A) ",
    { text: "CONTRATADO(A)", bold: true },
    " se compromete, durante e após a relação contratual com a ",
    { text: "CONTRATANTE", bold: true },
    ", não recrutar ou solicitar a contratação (onerosa ou não onerosa) de colaboradores (funcionários, empregados, parceiros ou prestadores de serviço) vinculados à empresa, bem como ex-colaboradores (funcionários, empregados, parceiros ou prestadores de serviço) que estejam no período de quarentena de 12 (doze) meses após o encerramento da relação, sem a expressa comunicação e autorização da ",
    { text: "CONTRATANTE", bold: true },
    ", sob pena de multa no valor de R$ 10.000,00 (dez mil reais).",
  ]);
  const c9_1_1 = paragrafo([
    "9.1.1. Ao ser identificado ato que gere a incidência de aliciamento e/ou concorrência desleal, através de anúncio ou por veiculação em qualquer canal digital ou mídia eletrônica, deverá o(a) ",
    { text: "CONTRATADO(A)", bold: true },
    " cessar de imediato, sob pena da aplicação de multa diária no valor de R$ 1.000,00 (mil reais).",
  ]);
  const c9_1_2 = paragrafo([
    "9.1.2. Considerando o acordado entre as partes, e sendo comprovado o descumprimento deste Contrato, o(a) ",
    { text: "CONTRATADO(A)", bold: true },
    " também poderá ser punido pelo crime de concorrência desleal, punido de acordo com o disposto no artigo 196 do Código Penal, com pena de detenção, de três a um ano, ou multa, sem prejuízo de indenização por perdas e danos causados, mesmo após a validade no deste Contrato de Prestação de Serviços.",
  ]);

  // ----- 10. AUTORIZAÇÃO DO USO DE IMAGEM -----
  const c10_1 = paragrafo([
    "10.1. Através deste instrumento e em conformidade com a Lei 9.610 de 19/02/1998 e com o art. 5º incisos X e XXVIII da Constituição Federal, o(a) ",
    { text: "CONTRATADO(A)", bold: true },
    " cede e autoriza de forma gratuita, em qualquer tempo, enquanto entender útil e/ou necessário, a ",
    { text: "CONTRATANTE", bold: true },
    " a utilizar sua imagem e voz, juntos ou separados, em todo o território nacional ou internacional, a título gratuito, abrangendo inclusive a licença a terceiros, de forma direta ou indireta, e a inserção em materiais para toda e qualquer finalidade, seja para uso comercial, de publicidade, jornalístico, editorial, didático e outros que existam ou venham a existir no futuro, para veiculação/distribuição em toda e qualquer plataforma (internet, jornais, revistas, tv, publicidade, material interno, redes sociais, etc.) que a empresa julgue como relevante, por prazo indeterminado.",
  ]);

  // ----- 11. RESOLUÇÃO DE CONFLITOS -----
  const c11_1 = paragrafo([
    "11.1. As partes contratantes se comprometem a buscar soluções para qualquer conflito relacionado a este Termo, de forma amigável, no prazo máximo de 30 (trinta) dias, contados do recebimento de Notificação sobre a ocorrência do evento que gerou o conflito;",
  ]);
  const c11_2 = paragrafo([
    "11.2. Para tanto, as partes contratantes deverão agendar 01 (uma) reunião, por meio de um executivo nomeado por cada uma das partes para esse fim, com intuito de negociar uma solução para tal conflito;",
  ]);
  const c11_3 = paragrafo([
    "11.3. Os referidos representantes deverão ter plena legitimidade para celebrar qualquer acordo resultado dessa negociação;",
  ]);
  const c11_4 = paragrafo([
    "11.4. A reunião citada no item 11.2 será designada pelo Notificante, dentro do prazo máximo de 30 (trinta) dias, devendo o Notificado ficar ciente da data com, no mínimo, 10 (dez) dias de antecedência;",
  ]);
  const c11_5 = paragrafo([
    "11.5. Será elaborada ata da reunião, assinada em 02 (duas) vias de igual teor, com o fito de descrever toda a pauta discutida, bem como comprovar a presença das partes;",
  ]);

  // ----- 12. RESCISÃO ANTECIPADA -----
  const c12_1 = paragrafo([
    "12.1. O presente Instrumento poderá ser rescindido a qualquer tempo, mediante notificação formal da parte contrária, desde que a Parte que deseje a resilição esteja adimplente com suas obrigações contratuais;",
  ]);

  // ----- 13. PROTEÇÃO DE DADOS -----
  const c13_1 = paragrafo([
    "13.1 As Partes, por si, seus funcionários e contratados, obrigam-se a atuar no presente Contrato em conformidade com a legislação vigente sobre proteção de dados relativos a uma pessoa física (“Titular”) identificada ou identificável (“Dados Pessoais”) e as determinações de órgãos oficiais sobre a matéria, em especial a Lei n.º 13.709/2018 (“Lei Geral de Proteção de Dados Pessoais”), além das demais normas de proteção de Dados Pessoais de cada país onde houver qualquer tipo de tratamento de Dados Pessoais.",
  ]);
  const c13_2 = paragrafo([
    "13.2 As Partes tratarão os Dados Pessoais de forma confidencial e com o mesmo nível de segurança que tratam seus dados e informações de caráter confidencial, ainda que o Contrato seja resolvido independentemente dos motivos que deram causa ao seu término ou resolução.",
  ]);
  const c13_3 = paragrafo([
    "13.3 As Partes comprometem-se a atuar em conformidade com os controles de Segurança da Informação e com a legislação aplicável, para garantir a segurança e integridade dos Dados Pessoais.",
  ]);
  const c13_4 = paragrafo([
    "13.4 As Partes se comprometem a garantir o exercício dos direitos dos Titulares, em observância à legislação de proteção de Dados Pessoais.",
  ]);
  const c13_5 = paragrafo([
    "13.5 Este Contrato não transfere a propriedade ou controle dos Dados Pessoais entre as Partes.",
  ]);
  const c13_6 = paragrafo([
    "13.6 Na hipótese de uma Parte ser demandada judicial ou administrativamente em relação aos Dados Pessoais eventualmente tratados no âmbito deste Contrato, as Partes comprometem-se a auxiliar uma a outra no cumprimento de suas obrigações, de acordo com a Lei Geral de Proteção de Dados Pessoais e demais normas aplicáveis.",
  ]);

  // ----- 14. FORO -----
  const c14_1 = paragrafo([
    "14.1. As partes elegem o foro Salvador - BA, para dirimir controvérsias concernentes ao presente Termo, em detrimento de qualquer outro, por mais privilegiado que seja.",
  ]);

  const paragrafoAssinaturaDigital = paragrafo([
    "Para todos os fins legais e probatórios, as Partes concordam e convencionam que a celebração deste Instrumento: (i) ocorrerá de forma digital, nos termos e para os fins da Medida Provisória 2.200, de 24 de agosto de 2001, mediante a utilização de certificado digital; (ii) ainda que alguma das Partes venham a assinar digitalmente este Instrumento em local diverso, o local de celebração deste Instrumento é, para todos os fins, a cidade de Salvador, Estado da Bahia, conforme abaixo indicado; e (iii) será considerada a data de assinatura deste Instrumento, para todos os fins e efeitos, a data indicada abaixo, não obstante a data em que a última das assinaturas digitais for realizada. As Partes reconhecem, de forma irrevogável e irretratável, a autenticidade, validade e a plena eficácia da assinatura com ou sem certificado digital, para todos os fins de direito ou as Partes assinam o presente instrumento em 02 (duas) vias de igual teor e para um só efeito, juntamente com as 02 (duas) testemunhas abaixo identificadas e assinadas, rubricando-o em todas as folhas, para que produza seus jurídicos e legais efeitos.",
  ]);

  const paragrafoDataAssinatura = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 400, after: 400, line: 300 },
    children: [new TextRun({ text: dataAssinatura, size: 20 })],
  });

  const linhaCalifornia = assinaturaLinha(CALIFORNIA_RAZAO, 1200);
  const linhaContratado = assinaturaLinha(razao, 800);
  const linhaContratadoLabel = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 400, line: 300 },
    children: [new TextRun({ text: "CONTRATADO", size: 20 })],
  });

  // Testemunhas em tabela 2 colunas
  const hiddenBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  function testemunhaCell(): TableCell {
    return new TableCell({
      width: { size: 48, type: WidthType.PERCENTAGE },
      borders: {
        top: {
          style: BorderStyle.SINGLE,
          size: 6,
          color: "282828",
          space: 4,
        },
        bottom: hiddenBorder,
        left: hiddenBorder,
        right: hiddenBorder,
      },
      children: [
        new Paragraph({
          spacing: { after: 0 },
          children: [new TextRun({ text: "Nome:", size: 20 })],
        }),
        new Paragraph({
          spacing: { after: 0 },
          children: [new TextRun({ text: "CPF:", size: 20 })],
        }),
      ],
    });
  }
  const testemunhasTabela = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          testemunhaCell(),
          new TableCell({
            width: { size: 4, type: WidthType.PERCENTAGE },
            borders: {
              top: hiddenBorder,
              bottom: hiddenBorder,
              left: hiddenBorder,
              right: hiddenBorder,
            },
            children: [new Paragraph({ children: [new TextRun("")] })],
          }),
          testemunhaCell(),
        ],
      }),
    ],
  });
  const testemunhasTitulo = new Paragraph({
    spacing: { before: 800, after: 240 },
    children: [new TextRun({ text: "Testemunhas:", bold: true, size: 20 })],
  });

  // ----- Document build -----
  const headerLogoParagrafo = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 0 },
    children: [
      new ImageRun({
        data: logoBuffer,
        transformation: { width: 150, height: 42 },
        type: "png",
      } as any),
    ],
  });

  const footerLinha1 = new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { after: 0 },
    children: [
      new TextRun({
        text: "RUA VALE CABRAL, 43, PITUBA - SALVADOR · BA",
        size: 15,
        color: "888888",
      }),
    ],
  });
  const footerLinha2 = new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { after: 0 },
    children: [
      new TextRun({ text: "CEP 41810-020", size: 15, color: "888888" }),
    ],
  });
  const footerLinha3 = new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { after: 0 },
    children: [
      new TextRun({
        text: "+55 71 3035.8675  |  CONTATO@AGENCIACALIFORNIA.COM.BR",
        size: 15,
        color: "888888",
      }),
    ],
  });
  const footerPagina = new Paragraph({
    alignment: AlignmentType.RIGHT,
    spacing: { before: 120, after: 0 },
    children: [
      new TextRun({ text: "Página ", size: 16, color: "555555" }),
      new TextRun({
        children: [PageNumber.CURRENT],
        bold: true,
        size: 16,
        color: "555555",
      }),
      new TextRun({ text: " de ", size: 16, color: "555555" }),
      new TextRun({
        children: [PageNumber.TOTAL_PAGES],
        bold: true,
        size: 16,
        color: "555555",
      }),
    ],
  });

  const doc = new Document({
    creator: "Agência California",
    title: `Contrato PJ — ${contratacao.nome}`,
    styles: {
      default: {
        document: {
          run: { font: "Calibri", size: 20 },
          paragraph: { spacing: { line: 300 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1600, bottom: 1600, left: 1200, right: 1200 },
          },
        },
        headers: {
          default: new Header({ children: [headerLogoParagrafo] }),
        },
        footers: {
          default: new Footer({
            children: [footerPagina, footerLinha1, footerLinha2, footerLinha3],
          }),
        },
        children: [
          titulo,
          paragrafoContratante,
          paragrafoContratado,
          paragrafoPreambulo,
          tituloClausula("PREÂMBULO"),
          preambulo,
          tituloClausula("1. OBJETO"),
          c1_1,
          tituloClausula("2. FUNÇÃO EXERCIDA"),
          c2_1,
          c2_2,
          c2_3,
          tituloClausula("3. DO VALOR"),
          c3_1,
          c3_2,
          c3_3,
          c3_3_1,
          c3_4,
          tituloClausula("4. VIGÊNCIA DO TERMO"),
          c4_1,
          c4_2,
          c4_3,
          c4_4,
          c4_5,
          tituloClausula("5. OBRIGAÇÕES DA CONTRATANTE"),
          c5_1,
          c5_2,
          tituloClausula("6. OBRIGAÇÕES DO(A) CONTRATADO(A)"),
          c6_1,
          c6_2,
          c6_3,
          c6_4,
          c6_5,
          tituloClausula("7. PROPRIEDADE INTELECTUAL DECORRENTE DE CRIAÇÕES"),
          c7_1,
          c7_1_1,
          c7_2,
          c7_3,
          c7_4,
          tituloClausula("8. CONFIDENCIALIDADE E SIGILO"),
          c8_1,
          c8_2,
          c8_2_1,
          c8_2_2,
          c8_2_3,
          c8_2_4,
          c8_3,
          tituloClausula("9. NÃO ALICIAMENTO E CONCORRÊNCIA DESLEAL"),
          c9_1,
          c9_1_1,
          c9_1_2,
          tituloClausula("10. AUTORIZAÇÃO DO USO DE IMAGEM"),
          c10_1,
          tituloClausula("11. RESOLUÇÃO DE CONFLITOS"),
          c11_1,
          c11_2,
          c11_3,
          c11_4,
          c11_5,
          tituloClausula("12. RESCISÃO ANTECIPADA"),
          c12_1,
          tituloClausula("13. PROTEÇÃO DE DADOS"),
          c13_1,
          c13_2,
          c13_3,
          c13_4,
          c13_5,
          c13_6,
          tituloClausula("14. FORO"),
          c14_1,
          paragrafoAssinaturaDigital,
          paragrafoDataAssinatura,
          linhaCalifornia,
          linhaContratado,
          linhaContratadoLabel,
          testemunhasTitulo,
          testemunhasTabela,
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}
