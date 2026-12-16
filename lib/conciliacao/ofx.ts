/**
 * A leitura do extrato OFX (decisão 198), portada do protótipo
 * "Conciliação com o banco" (`prototipo/src/ofx.js`, `lerOfx` e `digitais`).
 *
 * - OFX SGML 1.0x (sem tag de fechamento) e XML 2.x: a mesma leitura serve
 *   aos dois, porque cada valor vai até o próximo `<` ou o fim da linha.
 * - O valor com vírgula ("-1920,00", o do Santander) e o com ponto valem. Com
 *   os dois separadores, o último é o decimal ("1.234,56" e "1,234.56").
 * - A data do movimento é o dia (os 8 primeiros dígitos); a hora e o fuso
 *   ficam de fora. Quando o banco gerou o arquivo (DTSERVER) guarda a hora,
 *   com o fuso do arquivo (Brasília quando ele não diz).
 * - A impressão digital reconhece a linha na reimportação: o FITID do
 *   Santander muda a cada download (carrega a hora da exportação). Ela é a
 *   conta, a data, o valor em centavos, o histórico normalizado e a posição
 *   entre os iguais. O histórico que o banco reescreve entre um arquivo e
 *   outro se reconhece à parte: `reescritasPeloBanco` (Santander) e
 *   `mesmoFitid` (BB, cujo FITID não muda).
 *
 * O arquivo é dado do usuário: lido como texto, nunca executado, e o
 * conteúdo cru não vai para o banco — só as linhas.
 */

export interface MovimentoDoOfx {
  /** A posição no arquivo, a partir de 0. */
  ordem: number;
  /** TRNTYPE: DEBIT, CREDIT, PAYMENT… */
  tipo: string;
  /** AAAA-MM-DD. */
  data: string;
  /** Com sinal: o que sai é negativo. */
  valor: number;
  fitid: string;
  /** CHECKNUM. */
  documento: string;
  /** MEMO (ou NAME), com os espaços juntados. */
  historico: string;
}

export interface ExtratoDoOfx {
  /** ORG ou BANKID. */
  banco: string;
  /** O código do banco (BANKID): "033" no Santander. */
  bancoId: string;
  /** ACCTID: no Santander, agência + conta. */
  conta: string;
  moeda: string;
  inicio: string | null;
  fim: string | null;
  /** O dia em que o banco gerou o arquivo. */
  geradoEm: string | null;
  /** "HH:MM" da geração, quando o arquivo diz. */
  geradoHora: string | null;
  /** O instante da geração, ISO com fuso, para gravar. */
  geradoInstante: string | null;
  /** LEDGERBAL: o saldo que o banco informa. */
  saldoBanco: number | null;
  saldoEm: string | null;
  movimentos: MovimentoDoOfx[];
}

function tag(bloco: string, nome: string): string | null {
  const m = bloco.match(new RegExp(`<${nome}>([^<\\n]*)`, "i"));
  return m ? m[1].trim() : null;
}

export function dataOfx(s: string | null): string | null {
  if (!s) return null;
  const m = s.match(/^(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function valorOfx(s: string | null): number {
  if (!s) return 0;
  let v = s.trim().replace(/\s/g, "");
  const virgula = v.lastIndexOf(",");
  const ponto = v.lastIndexOf(".");
  if (virgula >= 0 && ponto >= 0) {
    // O último separador é o decimal.
    v = virgula > ponto ? v.replace(/\./g, "").replace(",", ".") : v.replace(/,/g, "");
  } else if (virgula >= 0) {
    v = v.replace(",", ".");
  }
  const n = parseFloat(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

/** O instante do DTSERVER ("20261020091923[-3:GMT]"), ISO com fuso. */
function instanteOfx(s: string | null): string | null {
  if (!s) return null;
  const m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?(?:\.\d+)?(?:\[([+-]?\d+(?:\.\d+)?)(?::[A-Z]+)?\])?/i);
  if (!m) return null;
  const [, a, mes, d, h = "00", min = "00", seg = "00", fuso] = m;
  // Sem fuso no arquivo, o banco brasileiro fala em Brasília.
  const horas = fuso === undefined ? -3 : Number(fuso);
  const sinal = horas < 0 ? "-" : "+";
  const abs = Math.abs(horas);
  const hh = String(Math.trunc(abs)).padStart(2, "0");
  const mm = String(Math.round((abs % 1) * 60)).padStart(2, "0");
  return `${a}-${mes}-${d}T${h}:${min}:${seg}${sinal}${hh}:${mm}`;
}

export function lerOfx(texto: string): ExtratoDoOfx {
  const t = texto.replace(/\r/g, "");
  const inicioOfx = t.search(/<OFX>/i);
  const corpo = inicioOfx >= 0 ? t.slice(inicioOfx) : t;
  const blocos = corpo
    .split(/<STMTTRN>/i)
    .slice(1)
    .map((b) => b.split(/<\/STMTTRN>/i)[0]);
  const movimentos: MovimentoDoOfx[] = blocos.map((b, i) => ({
    ordem: i,
    tipo: (tag(b, "TRNTYPE") || "").toUpperCase(),
    data: dataOfx(tag(b, "DTPOSTED")) ?? "",
    valor: valorOfx(tag(b, "TRNAMT")),
    fitid: tag(b, "FITID") || "",
    documento: tag(b, "CHECKNUM") || "",
    historico: (tag(b, "MEMO") || tag(b, "NAME") || "").replace(/\s+/g, " ").trim(),
  }));
  const ledger = corpo.match(/<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>)/i);
  const dtServer = tag(corpo, "DTSERVER");
  const hora = dtServer?.match(/^\d{8}(\d{2})(\d{2})/);
  // O fim é o DTEND, ou a última linha quando ela passa dele: o Santander
  // manda o extrato pedido até 31/10 e gerado em 03/11 com as linhas de 03/11,
  // e o saldo é o de 03/11. Com o DTEND, a tela comparava o saldo do banco de
  // 03/11 com o do sistema de 31/10.
  const fimDoArquivo = dataOfx(tag(corpo, "DTEND"));
  const ultimaLinha = movimentos.reduce<string | null>((max, m) => (m.data && (!max || m.data > max) ? m.data : max), null);
  return {
    banco: tag(corpo, "ORG") || tag(corpo, "BANKID") || "",
    bancoId: tag(corpo, "BANKID") || "",
    conta: tag(corpo, "ACCTID") || "",
    moeda: tag(corpo, "CURDEF") || "",
    inicio: dataOfx(tag(corpo, "DTSTART")),
    fim: fimDoArquivo && ultimaLinha && ultimaLinha > fimDoArquivo ? ultimaLinha : fimDoArquivo,
    geradoEm: dataOfx(dtServer),
    geradoHora: hora ? `${hora[1]}:${hora[2]}` : null,
    geradoInstante: instanteOfx(dtServer),
    saldoBanco: ledger ? valorOfx(tag(ledger[1], "BALAMT")) : null,
    saldoEm: ledger ? dataOfx(tag(ledger[1], "DTASOF")) : null,
    movimentos,
  };
}

/** O histórico para comparar: sem acento, em maiúsculas, espaços juntados. */
export function normalizar(s: string | null | undefined): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** A impressão digital de cada movimento, na ordem do arquivo. */
export function digitais(movimentos: Array<Pick<MovimentoDoOfx, "data" | "valor" | "historico">>, contaId: string): string[] {
  const vistos = new Map<string, number>();
  return movimentos.map((m) => {
    const base = `${contaId}|${m.data}|${Math.round(m.valor * 100)}|${normalizar(m.historico)}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    return `${base}|${n}`;
  });
}

/**
 * O pagamento que o Santander reescreve entre o extrato do dia e o
 * definitivo (05/12/2026). No dia, a linha sai provisória, com o lote no fim
 * ("PAGFOR PIX MESMA INST-DIFERENT TIT D - 000001", "PAGAMENTO DE TITULO
 * B - 000001"); no extrato definitivo, a mesma linha traz a agência e o
 * convênio ("… TIT 0001.0000000000"), com o mesmo dia, valor e documento.
 * O FITID muda também (leva a hora da geração), e a digital, que tem o
 * histórico, não reconhecia a linha: ela entrava de novo.
 *
 * Só o lote de UM pagamento ("- 000001") vale: "- 000038" é a soma de 38
 * PIX, que no definitivo viram 38 linhas de outros valores.
 */
const PROVISORIA = /^(.+) [A-Z] - 000001$/;
const DEFINITIVA = /^(.+) \d{4}\.\d{10}$/;

export function formaNoBanco(historico: string | null | undefined): { base: string; forma: "provisoria" | "definitiva" } | null {
  const h = normalizar(historico);
  const p = h.match(PROVISORIA);
  if (p) return { base: p[1], forma: "provisoria" };
  const d = h.match(DEFINITIVA);
  if (d) return { base: d[1], forma: "definitiva" };
  return null;
}

/** O documento que diz algo: vazio e só zeros (o extrato "extrato-pj" do
 *  Santander manda "00000000") não contam. */
function documentoQueDiz(d: string | null | undefined): string | null {
  const s = (d ?? "").trim();
  return s && !/^0+$/.test(s) ? s : null;
}

/** Uma linha que já está no sistema, na conta do arquivo. */
export interface LinhaJaImportada {
  id: string;
  digital: string;
  data: string;
  valor: number;
  historico: string;
  documento: string | null;
  /** O FITID do arquivo que trouxe a linha (nulo nas linhas antigas sem ele). */
  fitid: string | null;
}

/**
 * As linhas do arquivo que o sistema já tem com o outro histórico do banco
 * (a provisória de uma, a definitiva da outra): índice no arquivo → a linha
 * do sistema. Regra aprovada pelo Tiago em 07/12/2026:
 *
 * - mesma conta, dia e valor; o documento igual, ou um dos dois vazio ou
 *   zerado; uma das duas é a provisória "- 000001" e a outra a definitiva,
 *   com o mesmo começo;
 * - a linha do sistema que o próprio arquivo traz (mesma digital) não
 *   conta: ela é outra linha, e não a reescrita desta;
 * - uma para uma: cada linha do sistema reconhece uma do arquivo só. No
 *   mesmo dia há PIX iguais de verdade (até 18 do mesmo valor no Santander),
 *   e o que sobra entra como linha nova.
 *
 * `jaImportadas` tem de trazer TODAS as linhas da conta em cada dia que ela
 * cobre: é por elas que se sabe se a linha do arquivo já existe. Num dia que
 * ela não cobre, nada é reconhecido.
 */
export function reescritasPeloBanco(
  movimentos: Array<Pick<MovimentoDoOfx, "data" | "valor" | "historico" | "documento">>,
  marcas: string[],
  jaImportadas: LinhaJaImportada[],
): Map<number, LinhaJaImportada> {
  const doArquivo = new Set(marcas);
  const existentes = new Set(jaImportadas.map((l) => l.digital));
  const chave = (data: string, valor: number, base: string, forma: string) => `${data}|${Math.round(valor * 100)}|${base}|${forma}`;

  const livres = new Map<string, LinhaJaImportada[]>();
  for (const l of [...jaImportadas].sort((a, b) => (a.digital < b.digital ? -1 : a.digital > b.digital ? 1 : 0))) {
    if (doArquivo.has(l.digital)) continue;
    const f = formaNoBanco(l.historico);
    if (!f) continue;
    const k = chave(l.data, l.valor, f.base, f.forma);
    livres.set(k, [...(livres.get(k) ?? []), l]);
  }

  const reconhecidas = new Map<number, LinhaJaImportada>();
  movimentos.forEach((m, i) => {
    if (existentes.has(marcas[i])) return;
    const f = formaNoBanco(m.historico);
    if (!f) return;
    const lista = livres.get(chave(m.data, m.valor, f.base, f.forma === "provisoria" ? "definitiva" : "provisoria"));
    if (!lista) return;
    const doc = documentoQueDiz(m.documento);
    const k = lista.findIndex((l) => {
      const outro = documentoQueDiz(l.documento);
      return !doc || !outro || doc === outro;
    });
    if (k < 0) return;
    reconhecidas.set(i, lista.splice(k, 1)[0]);
  });
  return reconhecidas;
}

/**
 * O banco cujo FITID não muda entre um download e outro: o Banco do Brasil
 * (16/12/2026). Lá o FITID é o dia, D/C e o valor em centavos
 * ("20261203010000000" = 03/12, crédito, R$ 100.000,00), o mesmo em todo
 * arquivo. No Santander ele muda a cada download (leva a hora da geração).
 */
export function fitidEstavel(bancoId: string): boolean {
  return codigoDoBanco(bancoId) === "001";
}

/**
 * As linhas do arquivo que o sistema já tem com outro histórico, no banco de
 * FITID estável (`fitidEstavel`): índice no arquivo → a linha do sistema.
 * Caso de 16/12/2026: o BB trouxe o resgate do Rende Fácil de 03/12 como
 * "BB RENDE FÁCIL" no extrato de 04/12 e "BB RENDE FÁCIL - RENDE FACIL" no de
 * 16/12; a digital, que tem o histórico, não o reconheceu, e ele entrou de
 * novo (já tinha acontecido em outubro, com um resgate e uma TED).
 *
 * - mesma conta, dia, valor e FITID (não vazio);
 * - a linha do sistema que o próprio arquivo traz (mesma digital) não conta:
 *   ela é outra linha, e não a reescrita desta;
 * - uma para uma. O FITID do BB é só dia, D/C e valor: dois PIX iguais no
 *   mesmo dia têm o mesmo FITID, e o que sobra entra como linha nova.
 *
 * `jaImportadas` tem de trazer TODAS as linhas da conta em cada dia do
 * arquivo. `jaReconhecidas` são as linhas do sistema que outra regra já usou.
 */
export function mesmoFitid(
  movimentos: Array<Pick<MovimentoDoOfx, "data" | "valor" | "fitid">>,
  marcas: string[],
  jaImportadas: LinhaJaImportada[],
  jaReconhecidas: ReadonlySet<string> = new Set(),
): Map<number, LinhaJaImportada> {
  const doArquivo = new Set(marcas);
  const existentes = new Set(jaImportadas.map((l) => l.digital));
  const chave = (data: string, valor: number, fitid: string) => `${data}|${Math.round(valor * 100)}|${fitid}`;

  const livres = new Map<string, LinhaJaImportada[]>();
  for (const l of [...jaImportadas].sort((a, b) => (a.digital < b.digital ? -1 : a.digital > b.digital ? 1 : 0))) {
    const fitid = (l.fitid ?? "").trim();
    if (!fitid || doArquivo.has(l.digital) || jaReconhecidas.has(l.id)) continue;
    const k = chave(l.data, l.valor, fitid);
    livres.set(k, [...(livres.get(k) ?? []), l]);
  }

  const reconhecidas = new Map<number, LinhaJaImportada>();
  movimentos.forEach((m, i) => {
    if (existentes.has(marcas[i])) return;
    const fitid = m.fitid.trim();
    if (!fitid) return;
    const lista = livres.get(chave(m.data, m.valor, fitid));
    if (!lista?.length) return;
    reconhecidas.set(i, lista.shift()!);
  });
  return reconhecidas;
}

/**
 * Os dias em que é preciso ler as linhas do sistema para `reescritasPeloBanco`:
 * os dias em que o arquivo tem provisória, mais os dias em que o sistema tem
 * provisória e o arquivo traz definitiva (`provisoriasNoSistema`, a leitura
 * estreita pelo fim do histórico). Fora deles, não há o que reconhecer.
 */
export function diasParaReconhecer(
  movimentos: Array<Pick<MovimentoDoOfx, "data" | "historico">>,
  provisoriasNoSistema: Array<{ data: string; historico: string }>,
): string[] {
  const comDefinitiva = new Set<string>();
  const dias = new Set<string>();
  for (const m of movimentos) {
    const f = formaNoBanco(m.historico);
    if (f?.forma === "provisoria") dias.add(m.data);
    if (f?.forma === "definitiva") comDefinitiva.add(m.data);
  }
  for (const l of provisoriasNoSistema) {
    if (formaNoBanco(l.historico)?.forma === "provisoria" && comDefinitiva.has(l.data)) dias.add(l.data);
  }
  return [...dias].sort();
}

/** O arquivo vem em UTF-8 só quando diz; o padrão dos bancos é o 1252. */
export function decodificarOfx(bytes: ArrayBuffer): string {
  const cabeca = new TextDecoder("latin1").decode(bytes.slice(0, 400));
  const utf8 = /ENCODING:\s*UTF-?8|encoding="utf-?8"|CHARSET:\s*(UTF-?8|NONE)/i.test(cabeca);
  return new TextDecoder(utf8 ? "utf-8" : "windows-1252").decode(bytes);
}

/** O banco pelo código (BANKID): o nome para o cabeçalho e as palavras que
 *  o cadastro (texto livre) costuma trazer. */
const BANCOS: Record<string, { nome: string; chaves: string[] }> = {
  "001": { nome: "Banco do Brasil", chaves: ["banco do brasil", "bb"] },
  "033": { nome: "Santander", chaves: ["santander"] },
  "104": { nome: "Caixa", chaves: ["caixa"] },
  "237": { nome: "Bradesco", chaves: ["bradesco"] },
  "341": { nome: "Itaú", chaves: ["itau"] },
  "077": { nome: "Inter", chaves: ["inter"] },
  "260": { nome: "Nubank", chaves: ["nubank"] },
  "208": { nome: "BTG Pactual", chaves: ["btg"] },
  "102": { nome: "XP", chaves: ["xp"] },
  "336": { nome: "C6 Bank", chaves: ["c6"] },
  "212": { nome: "Banco Original", chaves: ["original"] },
  "422": { nome: "Safra", chaves: ["safra"] },
  "748": { nome: "Sicredi", chaves: ["sicredi"] },
  "756": { nome: "Sicoob", chaves: ["sicoob"] },
};

const codigoDoBanco = (bancoId: string) => bancoId.replace(/\D/g, "").padStart(3, "0").slice(-3);

/** O código do banco do arquivo bate com o banco do cadastro? Código que a
 *  tabela não conhece passa: quem decide é a conta (agência e número). */
export function bancoDoArquivoConfere(bancoId: string, bancoDoCadastro: string): boolean {
  const banco = BANCOS[codigoDoBanco(bancoId)];
  if (!banco) return true;
  const cadastro = normalizar(bancoDoCadastro);
  return banco.chaves.some((c) => cadastro.includes(normalizar(c)));
}

/** A conta do cadastro tem agência e número para reconhecer o arquivo? */
export function contaTemNumero(c: { numero_conta: string | null; numero_conta_dv: string | null }): boolean {
  return `${c.numero_conta ?? ""}${c.numero_conta_dv ?? ""}`.replace(/\D/g, "").length >= 4;
}

/**
 * O ACCTID do arquivo é desta conta? A mesma regra da RPC
 * `importar_extrato`: agência + conta (com o dígito) iguais aos dígitos do
 * arquivo — o Santander manda os dois juntos —, ou o arquivo terminando no
 * número da conta com o dígito.
 */
export function arquivoEhDaConta(
  acctid: string,
  c: { agencia: string | null; numero_conta: string | null; numero_conta_dv: string | null },
): boolean {
  const acct = (acctid || "").replace(/\D/g, "");
  const numero = `${c.numero_conta ?? ""}${c.numero_conta_dv ?? ""}`.replace(/\D/g, "");
  if (!acct || numero.length < 4) return false;
  const cadastro = `${(c.agencia ?? "").replace(/\D/g, "")}${numero}`;
  return acct === cadastro || acct.endsWith(numero);
}

/** O banco para o cabeçalho: "033 · Santander". */
export function rotuloDoBanco(bancoId: string): string {
  if (!bancoId) return "—";
  const codigo = codigoDoBanco(bancoId);
  const banco = BANCOS[codigo];
  return banco ? `${codigo} · ${banco.nome}` : bancoId;
}
