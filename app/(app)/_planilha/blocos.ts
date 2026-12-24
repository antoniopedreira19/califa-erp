/** Paleta dos blocos das planilhas — Orçamento e Job, individuais e agregadas.
 *
 *  Fundos e cabeçalhos identificam o bloco: ORÇADO azul, PLANEJADO
 *  verde, REALIZADO laranja. Números seguem NUMEROS_PLANILHA (22/10/2026).
 *  RENTABILIDADE fica em grafite de propósito —
 *  não é um bloco de entrada, é o resultado da conta, e o neutro diz isso
 *  sem competir com os outros três.
 *
 *  Sem "use client": as planilhas são client, os cards de Totais são
 *  server, e os dois lados importam daqui. As classes são literais para o
 *  Tailwind conseguir varrer (`./app/**\/*.{ts,tsx}` no content).
 */

export interface Bloco {
  /** Faixa do bloco — 1ª linha do thead, onde vive o rótulo. */
  faixa: string;
  /** Sub-cabeçalho: 1ª coluna do bloco, a que abre com a borda grossa. */
  cabecalhoAbre: string;
  /** Sub-cabeçalho: colunas do meio (QT, D/M). */
  cabecalhoMeio: string;
  /** Sub-cabeçalho: última coluna (Total) — sem borda à direita. */
  cabecalhoFim: string;
  /** Linha de item: 1ª célula do bloco. */
  celulaAbre: string;
  /** Linha de item: células do meio. */
  celulaMeio: string;
  /** Linha de item: célula de Total, com o valor em grafite. */
  celulaTotal: string;
  /** Célula vazia que cobre as colunas de detalhe nos cards de Totais. */
  celulaVazia: string;
  /** Linha de subtotal/total: célula vazia, fundo forte e linha de topo. */
  subtotalVazio: string;
  /** Linha de subtotal/total: célula do valor. */
  subtotalValor: string;
  /** Linha do GRUPO dentro da tabela única: célula vazia. Mesmo fundo
   *  forte do subtotal, mas com fios de 1px em cima e embaixo — ela
   *  separa dois trechos de itens, não fecha a tabela. */
  grupoVazio: string;
  /** Linha do GRUPO: célula do valor (subtotal do agrupamento). */
  grupoValor: string;
  /** Cor do bloco para rótulos e destaques semânticos fora da tabela. */
  texto: string;
  /** Variação suave, para rótulos pequenos. */
  textoSuave: string;
  /** Borda de abertura, para faixas de resumo fora da tabela. */
  bordaAbre: string;
}

/** Paleta numérica aprovada em 22/10/2026 ("Grafite e cinza").
 *  Fundos, cabeçalhos e rótulos continuam identificando cada bloco. */
export const NUMEROS_PLANILHA = {
  total: "text-[#292929]",
  detalhe: "text-[#606060]",
  excedente: "text-red-600",
} as const;

/** Azul — o que foi vendido ao cliente. */
export const ORCADO: Bloco = {
  faixa:
    "text-[#1e4fa3] bg-[#e8f0fd] border-b-[3px] border-b-[#2f6fdb] border-l-2 border-l-[#b9d1f4]",
  cabecalhoAbre:
    "text-[#5a76a8] bg-[#f5f9ff] border-l-2 border-l-[#cfe0f7] border-r border-r-[#dfeafb]",
  cabecalhoMeio: "text-[#5a76a8] bg-[#f5f9ff] border-r border-r-[#dfeafb]",
  cabecalhoFim: "text-[#5a76a8] bg-[#f5f9ff]",
  celulaAbre:
    `bg-[#f7fbff] border-l-2 border-l-[#cfe0f7] border-r border-r-[#e6eff9] ${NUMEROS_PLANILHA.detalhe}`,
  celulaMeio: `bg-[#f7fbff] border-r border-r-[#e6eff9] ${NUMEROS_PLANILHA.detalhe}`,
  celulaTotal: `bg-[#f7fbff] ${NUMEROS_PLANILHA.total}`,
  celulaVazia: "bg-[#f7fbff] border-l-2 border-l-[#cfe0f7]",
  subtotalVazio:
    "bg-[#e8f0fd] border-l-2 border-l-[#b9d1f4] border-t-2 border-t-[#2f6fdb]",
  subtotalValor: `bg-[#e8f0fd] border-t-2 border-t-[#2f6fdb] ${NUMEROS_PLANILHA.total}`,
  grupoVazio:
    "bg-[#e8f0fd] border-l-2 border-l-[#b9d1f4] border-y border-y-[#cfe0f7]",
  grupoValor: `bg-[#e8f0fd] border-y border-y-[#cfe0f7] ${NUMEROS_PLANILHA.total}`,
  texto: "text-[#1e4fa3]",
  textoSuave: "text-[#5a76a8]",
  bordaAbre: "border-l-2 border-l-[#b9d1f4]",
};

/** Verde — o que a agência planeja desembolsar. */
export const PLANEJADO: Bloco = {
  faixa:
    "text-[#047857] bg-[#ecfdf5] border-b-[3px] border-b-[#059669] border-l-2 border-l-[#a7f3d0]",
  cabecalhoAbre:
    "text-[#3f8a70] bg-[#f3fdf8] border-l-2 border-l-[#bdecd6] border-r border-r-[#dcf5e8]",
  cabecalhoMeio: "text-[#3f8a70] bg-[#f3fdf8] border-r border-r-[#dcf5e8]",
  cabecalhoFim: "text-[#3f8a70] bg-[#f3fdf8]",
  celulaAbre:
    `bg-[#f6fefa] border-l-2 border-l-[#bdecd6] border-r border-r-[#e4f7ed] ${NUMEROS_PLANILHA.detalhe}`,
  celulaMeio: `bg-[#f6fefa] border-r border-r-[#e4f7ed] ${NUMEROS_PLANILHA.detalhe}`,
  celulaTotal: `bg-[#f6fefa] ${NUMEROS_PLANILHA.total}`,
  celulaVazia: "bg-[#f6fefa] border-l-2 border-l-[#bdecd6]",
  subtotalVazio:
    "bg-[#ecfdf5] border-l-2 border-l-[#a7f3d0] border-t-2 border-t-[#059669]",
  subtotalValor: `bg-[#ecfdf5] border-t-2 border-t-[#059669] ${NUMEROS_PLANILHA.total}`,
  grupoVazio:
    "bg-[#ecfdf5] border-l-2 border-l-[#a7f3d0] border-y border-y-[#bdecd6]",
  grupoValor: `bg-[#ecfdf5] border-y border-y-[#bdecd6] ${NUMEROS_PLANILHA.total}`,
  texto: "text-[#047857]",
  textoSuave: "text-[#3f8a70]",
  bordaAbre: "border-l-2 border-l-[#a7f3d0]",
};

/** Selo "Planejado" do card Alterações do Financeiro: a linha em que só o
 *  planejado mudou (revisão da decisão 115, 14/10/2026). Mesma forma dos
 *  selos "Valor" e "Tipo de custo" do card, na cor do PLANEJADO. */
export const SELO_PLANEJADO =
  "inline-flex items-center whitespace-nowrap rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#047857]";

/** Laranja — o terceiro momento da mesma linha, o que de fato saiu. */
export const REALIZADO: Bloco = {
  faixa:
    "text-[#c2410c] bg-[#ffedd5] border-b-[3px] border-b-[#ea580c] border-l-2 border-l-[#f9c296]",
  cabecalhoAbre:
    "text-[#c2410c] bg-[#fff7ed] border-l-2 border-l-[#f9c296] border-r border-r-[#fbd8b8]",
  cabecalhoMeio: "text-[#c2410c] bg-[#fff7ed] border-r border-r-[#fbd8b8]",
  cabecalhoFim: "text-[#c2410c] bg-[#fff7ed]",
  celulaAbre:
    `bg-[#fffaf5] border-l-2 border-l-[#f9c296] border-r border-r-[#fbe4d2] ${NUMEROS_PLANILHA.detalhe}`,
  celulaMeio: `bg-[#fffaf5] border-r border-r-[#fbe4d2] ${NUMEROS_PLANILHA.detalhe}`,
  celulaTotal: `bg-[#fffaf5] ${NUMEROS_PLANILHA.total}`,
  celulaVazia: "bg-[#fffaf5] border-l-2 border-l-[#f9c296]",
  subtotalVazio:
    "bg-[#ffedd5] border-l-2 border-l-[#f9c296] border-t-2 border-t-[#ea580c]",
  subtotalValor: `bg-[#ffedd5] border-t-2 border-t-[#ea580c] ${NUMEROS_PLANILHA.total}`,
  grupoVazio:
    "bg-[#ffedd5] border-l-2 border-l-[#f9c296] border-y border-y-[#f9c296]",
  grupoValor: `bg-[#ffedd5] border-y border-y-[#f9c296] ${NUMEROS_PLANILHA.total}`,
  texto: "text-[#c2410c]",
  textoSuave: "text-[#9a5a33]",
  bordaAbre: "border-l-2 border-l-[#f9c296]",
};

/** Grafite — resultado da conta, não um quarto status. */
export const RENTABILIDADE: Bloco = {
  faixa:
    "text-[#282828] bg-[#eceae5] border-b-[3px] border-b-[#282828] border-l-2 border-l-[#c9c6bf]",
  cabecalhoAbre:
    "text-[#5f5d57] bg-[#f3f2ef] border-l-2 border-l-[#c9c6bf] border-r border-r-[#e2e0da]",
  cabecalhoMeio: "text-[#5f5d57] bg-[#f3f2ef] border-r border-r-[#e2e0da]",
  cabecalhoFim: "text-[#5f5d57] bg-[#f3f2ef]",
  celulaAbre:
    "bg-[#f7f6f3] border-l-2 border-l-[#c9c6bf] border-r border-r-[#e2e0da]",
  celulaMeio: "bg-[#f7f6f3] border-r border-r-[#e2e0da]",
  celulaTotal: "bg-[#f7f6f3] text-[#282828]",
  celulaVazia: "bg-[#f7f6f3] border-l-2 border-l-[#c9c6bf]",
  subtotalVazio:
    "bg-[#eceae5] border-l-2 border-l-[#c9c6bf] border-t-2 border-t-[#282828]",
  subtotalValor: "bg-[#eceae5] border-t-2 border-t-[#282828] text-[#282828]",
  grupoVazio:
    "bg-[#eceae5] border-l-2 border-l-[#c9c6bf] border-y border-y-[#dcd9d2]",
  grupoValor: "bg-[#eceae5] border-y border-y-[#dcd9d2] text-[#282828]",
  texto: "text-[#282828]",
  textoSuave: "text-[#5f5d57]",
  bordaAbre: "border-l-2 border-l-[#c9c6bf]",
};

/** Rótulo da faixa — mesma tipografia nos quatro blocos. */
export const FAIXA_ROTULO =
  "text-center px-3 py-2 text-[11px] font-extrabold tracking-[0.1em] normal-case";

/** Célula do nome do agrupamento, que agora divide a faixa com os blocos.
 *  Fundo branco: ela não pertence a nenhum bloco, é a âncora da linha. */
export const FAIXA_GRUPO =
  "text-left px-6 py-2 bg-card border-b border-border normal-case";

/** Rentabilidade sempre em grafite — positiva ou negativa. O sinal já está
 *  no número; a cor não precisa repetir e ainda brigaria com o verde do
 *  PLANEJADO. Decisão do time, 11/08/2026. */
export const RENTAB_VALOR = "text-[#282828]";

/** Célula do NOME do agrupamento na tabela única — a que abre a linha de
 *  grupo, à esquerda dos blocos. Neutra de propósito: o grupo não
 *  pertence a ORÇADO nem a PLANEJADO, ele atravessa os dois. Os fios de
 *  1px em cima e embaixo são os mesmos do `grupoVazio` dos blocos, para
 *  a linha inteira fechar no mesmo nível. */
export const LINHA_GRUPO_NOME =
  "text-left px-3 bg-[#f3f2ee] border-t border-t-[#e3e1db] border-b border-b-border normal-case";

/** Célula do rótulo do TOTAL da planilha — a última linha da tabela, no
 *  `tfoot`. Fundo igual ao da linha de grupo, mas com o fio grosso de
 *  topo: é ele que diz "aqui a planilha fecha". */
export const LINHA_TOTAL_ROTULO =
  "text-left px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-foreground bg-[#f3f2ee] border-t-2 border-t-foreground";

/** Faixa do grupo numa LISTA agrupada, fora das planilhas — a empresa na
 *  página inicial da Conciliação (revisão da decisão 091, 16/10/2026). O
 *  mesmo grafite da linha do agrupamento (`RENTABILIDADE.grupoValor`): o
 *  grupo se lê igual em todo o ERP, e com contraste contra as linhas
 *  brancas. A faixa carrega o subtotal do grupo, como na planilha. */
export const FAIXA_GRUPO_LISTA = "bg-[#eceae5] border-y border-y-[#dcd9d2]";

/** A linha que fecha essa lista: o fundo e o fio grosso do
 *  `LINHA_TOTAL_ROTULO` da planilha. O fundo sozinho serve à nota que vem
 *  embaixo do total ("Fora do total"). */
export const TOTAL_LISTA_FUNDO = "bg-[#f3f2ee]";
export const TOTAL_LISTA = "bg-[#f3f2ee] border-t-2 border-t-foreground";

/** Linha tracejada do "Novo grupo", no pé do corpo da tabela — depois do
 *  último grupo e antes do total. Ela mostra ONDE o grupo vai nascer, e
 *  fecha a simetria com o "＋ Novo item" que encerra cada agrupamento. */
export const LINHA_NOVO_GRUPO =
  "px-3 py-2 border-t border-t-[#e3e1db] bg-[#fcfcfb]";

/** O gatilho que mora nessa linha. Tracejado e leve de propósito: ali
 *  dentro um botão sólido seria o elemento mais pesado da planilha e
 *  competiria com os números. As duas origens de "Novo grupo" — o
 *  gatilho da versão (`NovoGrupoInline`, que desde 21/09/2026 vira o campo
 *  de nome no próprio lugar, sem diálogo) e o botão local do rascunho —
 *  usam esta mesma forma. */
export const BOTAO_NOVO_GRUPO =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-dashed border-california-red bg-california-red/5 px-3 py-1.5 text-xs font-semibold text-california-red transition-colors hover:bg-california-red/10 disabled:cursor-not-allowed disabled:opacity-50";

/** SAVE — a coluna e os estados de linha do crédito entre jobs.
 *
 *  Não é um quinto bloco: é uma **calha de estado**, e por isso empresta o
 *  grafite da RENTABILIDADE em vez de estrear uma cor. Save não é um
 *  momento da linha (como orçado, planejado e realizado); é uma marca
 *  sobre ela, e o neutro diz isso sem competir com os três.
 *
 *  A distinção entre gerar e consumir fica na TEXTURA, não no matiz:
 *
 *  - **gera save** → hachura diagonal. O serviço não acontece aqui, e a
 *    linha listrada diz "vendido, mas não executado neste projeto" sem
 *    precisar de legenda.
 *  - **consome save** → fundo grafite claro, cheio. A linha acontece
 *    aqui; o que veio de fora é o dinheiro.
 *
 *  Do design `Orcamento - Versao com Save.dc.html` (projeto Claude Design
 *  `69342d83`), 26/08/2026.
 */
export const SAVE = {
  /** Célula da coluna na FAIXA dos blocos — vazia, e branca como a faixa
   *  do agrupamento ao lado. A coluna não é um bloco e não ganha rótulo
   *  lá em cima: quem a nomeia é o sub-cabeçalho, uma linha abaixo, junto
   *  de "Grupo · Item" e "Tipo". */
  faixaVazia: "bg-card border-b border-b-[#e8e7e3] border-r border-r-[#e2e0da]",
  /** SUB-cabeçalho da coluna — é aqui que "Save" aparece escrito. O cinza
   *  é um degrau mais claro que o dos irmãos (#6b6b6b) porque a coluna é
   *  calha de estado: o rótulo situa, mas não disputa com "Grupo · Item". */
  cabecalho:
    "text-center p-0 font-semibold text-[#8a8880] border-b border-b-[#e8e7e3] border-r border-r-[#e2e0da]",
  /** A alça na borda esquerda da planilha com a coluna ABERTA: discreta,
   *  só o chevron apontando para onde a coluna vai sumir. */
  alca: "mt-10 h-[34px] w-[15px] items-center justify-center rounded-l-[7px] border border-r-0 border-[#dedcd7] bg-[#f3f2ee] text-[#6b6b6b]",
  /** A mesma alça com a coluna RECOLHIDA: mais alta e mais escura, porque
   *  passa a ser a única coisa que lembra que a coluna existe — e é por
   *  isso que só neste estado ela carrega o rótulo. */
  alcaRecolhida:
    "mt-10 h-[94px] w-[15px] flex-col items-center justify-center gap-[5px] rounded-l-[7px] border border-r-0 border-[#c9c6bf] bg-[#eceae5] text-[#282828]",
  /** As letras S-A-V-E empilhadas dentro da alça recolhida. Empilhadas, e
   *  não rotacionadas: a alça tem 15px de largura e texto girado dentro
   *  dela sai da caixa em vez de caber. */
  alcaRotulo:
    "flex flex-col items-center text-[8px] font-bold leading-[1.25] tracking-[.02em]",
  /** Célula da coluna Save numa linha qualquer. */
  celula: "text-center border-r border-r-[#e8e7e3]",
  /** Textura da linha que GERA save — aplicada na célula do Save e nas
   *  células de texto da linha. */
  hachura:
    "bg-[repeating-linear-gradient(135deg,rgba(40,40,40,.055)_0_3px,transparent_3px_7px)]",
  /** Fundo da linha que CONSOME save. */
  linhaConsome: "bg-[#f7f6f3]",
  /** Borda que abre a célula do Save numa linha consumidora. */
  bordaConsome: "border-l-2 border-l-[#5f5d57]",
  /** Botão "ainda não definido": tracejado no vermelho California, porque
   *  é a única ação de criação da coluna. */
  botaoVazio:
    "inline-flex items-center justify-center w-[18px] h-[18px] rounded-[5px] border border-dashed border-california-red bg-california-red/[0.07] text-california-red",
  /** Botão da linha que gera save e ainda não tem destino: grafite cheio. */
  botaoGera:
    "inline-flex items-center justify-center w-[18px] h-[18px] rounded-[5px] border border-[#5f5d57] bg-[#5f5d57] text-white",
  /** Botão que mostra o código do job, nas duas direções. */
  botaoCodigo:
    "inline-flex items-center gap-px font-mono text-[9px] font-bold tracking-[-.04em] text-foreground",
  /** Pastilha "+N" quando a linha consome de mais de uma origem. */
  pastilhaMais:
    "inline-flex items-center justify-center ml-0.5 min-w-[13px] h-3 px-0.5 rounded-[3px] bg-[#5f5d57] text-white font-mono text-[8px] font-bold",
  /** Texto apagado da linha em save — ela não tem custo a mostrar. */
  textoApagado: "text-[#5f5d57]",
  /** Cor do ícone de direção. */
  icone: "text-[#5f5d57]",
  /** A linha do pedido que o financeiro está aprovando (decisão 099,
   *  22/09/2026): a planilha do job no financeiro, aberta a partir da
   *  aprovação, destaca a linha em âmbar — um véu sobre as células, que
   *  deixa a cor de cada bloco aparecer por baixo, e um filete na
   *  primeira. Vai no `<tr>`. Do protótipo `prototipo-save-v2`
   *  (`linhaDestaque`). */
  linhaEmAprovacao:
    "[&>td]:shadow-[inset_0_0_0_9999px_rgba(245,158,11,0.14)] [&>td:first-child]:shadow-[inset_3px_0_0_#d97706,inset_0_0_0_9999px_rgba(245,158,11,0.14)]",
  /** O quadradinho da faixa "Em aprovação na Abertura de Job", na cor do
   *  filete da linha destacada. */
  marcaEmAprovacao: "bg-[#d97706]",
} as const;

/** Cor do delta de valor nos pop-ups de errata e de save: o que sobe
 *  vem na cor de texto do REALIZADO, o que desce na do PLANEJADO, e zero
 *  fica neutro — a mesma leitura da barra e do diálogo da errata. Uma
 *  função só, para os pop-ups não escreverem o hex do bloco (decisão 099). */
export function corDoDelta(delta: number): string {
  if (delta > 0) return REALIZADO.texto;
  if (delta < 0) return PLANEJADO.texto;
  return "text-muted-foreground";
}

/** ERRATA — o modo de edição do Orçado na planilha do job.
 *
 *  Não é um bloco novo: é um ESTADO da planilha, e por isso não estreia
 *  cor. Quem muda de tom é só o bloco ORÇADO, que fica um degrau mais
 *  saturado enquanto está editável — o azul continua sendo o azul do
 *  orçado, e a diferença diz "isto aqui aceita digitação".
 *
 *  A exceção é a LINHA VERMELHA. Ela não é decoração: é a linha que nasce
 *  sem orçado e sem planejado e só recebe realizado, por Pedido de
 *  Produção. O vermelho é o mesmo vermelho California do resto do
 *  produto, aplicado à linha inteira porque a linha inteira se comporta
 *  de um jeito diferente das outras.
 *
 *  Do design `Planilha Interna - Alterar Orcado (Errata).dc.html` (projeto
 *  Claude Design `69342d83`), 27/08/2026.
 */
export const ERRATA = {
  /** Célula do bloco Orçado enquanto ela aceita digitação. */
  celulaEditavel: "bg-[#eff6ff]",
  /** O input dentro da célula do Orçado. */
  input:
    `w-full min-w-0 rounded-md border border-[#9dc0ee] bg-white px-1.5 py-1 text-right font-mono text-[11.5px] font-semibold ${NUMEROS_PLANILHA.detalhe} outline-none focus:border-[#2f6fdb] focus:ring-1 focus:ring-[#2f6fdb]/30`,
  /** Célula do bloco Planejado enquanto ela aceita digitação — o mesmo
   *  tratamento do Orçado, na cor do PLANEJADO (decisão 054). */
  celulaEditavelPlanejado: "bg-[#e6faf0]",
  /** O input dentro da célula do Planejado. */
  inputPlanejado:
    `w-full min-w-0 rounded-md border border-[#8fd9b8] bg-white px-1.5 py-1 text-right font-mono text-[11.5px] font-semibold ${NUMEROS_PLANILHA.detalhe} outline-none focus:border-[#059669] focus:ring-1 focus:ring-[#059669]/30`,
  /** Input do nome, na linha recém-criada. */
  inputNome:
    "w-full min-w-0 rounded-md border border-border bg-white px-2 py-1 text-xs text-foreground outline-none focus:border-california-red focus:ring-1 focus:ring-california-red/25",
  /** Linha inteira, quando é vermelha. */
  linhaVermelha: "bg-[#fef2f2]",
  /** Célula de texto de uma linha vermelha. */
  celulaVermelha: "bg-[#fef2f2] text-[#b91c1c] border-r border-r-[#fecaca]",
  /** Célula de número de uma linha vermelha — apagada no Orçado e no
   *  Planejado, viva só no Realizado, que é o único que ela recebe. */
  celulaVermelhaApagada: "bg-[#fef2f2] text-[#c88] border-r border-r-[#fecaca]",
  celulaVermelhaViva:
    "bg-[#fef2f2] text-[#b91c1c] border-r border-r-[#fecaca]",
  /** Linha tracejada dos botões de criar item, no pé de cada grupo. */
  linhaAcao: "px-3 py-2 bg-[#fcfcfb] border-b border-b-border",
  /** "＋ Novo item" — mesma forma do "Novo grupo", que já existia. */
  botaoNovoItem: BOTAO_NOVO_GRUPO,
  /** "＋ Linha vermelha" — tracejado, mas no vermelho mais forte, porque
   *  a linha que ele cria se comporta de outro jeito. */
  botaoLinhaVermelha:
    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-dashed border-[#dc2626] bg-[#fef2f2] px-3 py-1.5 text-xs font-semibold text-[#b91c1c] transition-colors hover:bg-[#fee2e2] disabled:cursor-not-allowed disabled:opacity-50",
  /** Pastilha que marca a linha na tabela e no pop-up. */
  tagAlterada:
    "inline-flex items-center rounded-full border border-[#f3b4b9] bg-[#fdf2f3] px-1.5 py-px text-[9px] font-bold uppercase tracking-[0.05em] text-[#b83b45]",
  tagNova:
    "inline-flex items-center rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-1.5 py-px text-[9px] font-bold uppercase tracking-[0.05em] text-[#047857]",
  tagVermelha:
    "inline-flex items-center rounded-full border border-[#fca5a5] bg-[#fef2f2] px-1.5 py-px text-[9px] font-bold uppercase tracking-[0.05em] text-[#b91c1c]",
  /** O selo "cancelada" na linha da planilha: vermelho cheio, para ficar em
   *  evidência (pedido do Tiago, 24/12/2026). */
  tagCancelada:
    "inline-flex items-center rounded-full border border-california-red bg-california-red px-1.5 py-px text-[9px] font-bold uppercase tracking-[0.05em] text-white",
  /** "Fechar saldo" (decisão 359): discreto, ao lado de "Linha vermelha". */
  botaoFecharSaldo:
    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-dashed border-[#c9c9c9] bg-white px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-foreground/60 hover:text-foreground",
  tagRemovida:
    "inline-flex items-center rounded-full border border-border bg-muted px-1.5 py-px text-[9px] font-bold uppercase tracking-[0.05em] text-muted-foreground",
  /** Botão "Editar planilha" (era "Realizar errata" até 28/10/2026 e
   *  "Alterar orçado" até 07/09/2026)
   *  enquanto o modo está LIGADO. */
  botaoAtivo:
    "inline-flex items-center gap-1.5 rounded-lg border border-california-red bg-california-red/[0.07] px-3 py-1.5 text-xs font-bold text-[#b83b45] shadow-[inset_0_1px_2px_rgba(231,75,86,0.18)]",
  /** A linha que uma errata ainda não revisada mudou, na planilha do job
   *  no financeiro (revisão da decisão 185, 19/10/2026): borda vermelha de
   *  2px em volta da linha inteira, sem fundo — a mesma do design do
   *  módulo Suprimentos ("ver a linha de onde a PP a emitir saiu", 09/10).
   *  Por sombra interna nas células: em tabela `border-collapse` a borda
   *  do `<tr>` não aparece. Vai no `<tr>`. */
  linhaEmRevisao:
    "[&>td]:shadow-[inset_0_2px_0_#E74B56,inset_0_-2px_0_#E74B56] [&>td:first-child]:shadow-[inset_2px_0_0_#E74B56,inset_0_2px_0_#E74B56,inset_0_-2px_0_#E74B56] [&>td:last-child]:shadow-[inset_-2px_0_0_#E74B56,inset_0_2px_0_#E74B56,inset_0_-2px_0_#E74B56]",
} as const;

/** HISTÓRICO — a versão antiga da Planilha Interna (decisão 186,
 *  17/10/2026). No vermelho da errata, que é quem muda a planilha depois da
 *  abertura: o botão quando a versão na tela não é a atual e o fundo da
 *  linha que o momento mudou (com o fio à esquerda, como a linha recém-
 *  movida da errata). */
export const HISTORICO = {
  linhaQueMudou:
    "[&>td]:shadow-[inset_0_0_0_9999px_rgba(231,75,86,0.07)] [&>td:first-child]:shadow-[inset_3px_0_0_#e74b56,inset_0_0_0_9999px_rgba(231,75,86,0.07)]",
  botaoAtivo:
    "border-california-red bg-california-red/[0.07] text-[#b83b45]",
} as const;

/** SELEÇÃO — a célula selecionada da planilha e a linha de dicas.
 *
 *  A célula selecionada ganha a MESMA moldura arredondada do campo em
 *  edição: 6px de raio, borda vermelha California e um anel suave em
 *  volta. Nada mais é destacado — nem a linha, nem o cabeçalho. A moldura
 *  vai no CONTEÚDO da célula, e não no `<td>`: em tabela `border-collapse`
 *  o raio da célula é ignorado, e é o raio que faz a moldura ser a mesma
 *  do campo.
 *
 *  Do design `Planilha Interna do Job - Rentabilidade por Item.dc.html`,
 *  turno 2a (projeto Claude Design `69342d83`), 03/09/2026.
 */
export const SELECAO = {
  /** A moldura, no `<div>` que envolve o conteúdo da célula. As margens
   *  negativas comem parte do padding da célula, para a moldura ficar
   *  colada no número e não encostar nos fios. */
  moldura:
    "relative z-[1] -mx-[7px] rounded-md border border-california-red bg-white px-1.5 py-0.5 shadow-[0_0_0_3px_rgba(231,75,86,.22)]",
  /** Célula que aceita seleção: cursor de célula, como numa planilha. */
  celula: "cursor-cell",
  /** A linha de dicas de tecla, FORA do card (pedido do Tiago, 25/08 e
   *  03/09/2026): dentro do frame ela lia como mais uma linha da
   *  planilha. O design trazia um rodapé com o endereço e o valor da
   *  célula; saiu — a moldura já diz qual célula está selecionada. */
  dicas: "mt-2 flex flex-wrap items-center gap-2.5 px-1 text-[11px] text-muted-foreground",
  tecla: "font-mono font-semibold text-foreground",
} as const;

/** A cadeia internacional do card de Totais (decisão 072) — a caixa azul do
 *  design "Orcamento Internacional - Planilha e Totais". O azul é o do
 *  ORÇADO de propósito: a coluna na moeda estrangeira mora nesse bloco da
 *  planilha, e o card de Totais fala a mesma cor. */
export const CADEIA_INTERNACIONAL = {
  /** A caixa inteira: fio e fundo do ORÇADO. */
  caixa: "border-[#cfe0f7] bg-[#f7fbff]",
  /** Fio sob o título e antes do "Total recebido no exterior". */
  fio: "border-[#dfeafb]",
  /** Fio antes do "Faturamento previsto" — o mais forte da caixa. */
  fioForte: "border-[#b9d1f4]",
  /** Título e valores fortes na moeda estrangeira. */
  texto: ORCADO.texto,
  /** Cabeçalho da coluna da moeda estrangeira. */
  textoSuave: ORCADO.textoSuave,
  /** Valores comuns na moeda estrangeira. */
  valor: "text-[#2f6fdb]",
} as const;

/** A faixa PROGRAMAÇÃO (o calendário de inserções da TV e do rádio) e a
 *  VEICULAÇÃO (início, fim e quantidade do OOH e do DOOH) da planilha de
 *  Mídia Off (decisão 147). Não são um quinto bloco: descrevem a linha, não
 *  um momento dela. Por isso o neutro — o fundo da linha de grupo
 *  (`LINHA_GRUPO_NOME`) — e não uma cor nova. O ORÇADO continua azul. */
export const VEICULACAO = {
  faixa:
    "text-[#5f5d57] bg-[#f3f2ee] border-b-[3px] border-b-[#c9c6bf] border-l-2 border-l-[#e2e0da]",
  cabecalho: "text-[#6b6b6b] bg-[#faf9f7] border-l border-l-[#eceae5]",
  /** Célula do dia na linha. */
  dia: "border-l border-l-[#eceae5]",
  /** Fim de semana: o cinza da linha de grupo, mais leve. */
  diaFimDeSemana: "bg-[#f6f5f2]",
  /** Os dias como títulos das colunas. */
  diaCabecalho: "bg-[#f3f2ee] border-l border-l-[#e3e1db]",
  diaCabecalhoFimDeSemana: "bg-[#e9e7e1] border-l border-l-[#e3e1db]",
  /** A soma de inserções por dia, no pé do mês. */
  diaSoma: "bg-[#faf9f7] border-l border-l-[#eceae5] border-t border-t-[#e3e1db]",
  celula: "border-l border-l-[#eceae5]",
  /** O pé da tabela: "Inserções por dia" e o total do meio. */
  pe: "border-t border-t-[#e3e1db] bg-[#faf9f7]",
  peForte: "border-t-2 border-t-foreground bg-[#f3f2ee]",
  /** Dias marcados para preencher, e o dia selecionado pelo teclado. */
  diaMarcado: "!bg-[#fbd5d9] shadow-[inset_0_0_0_1px_rgba(231,75,86,.45)]",
  diaSelecionado: "!bg-white shadow-[inset_0_0_0_1.5px_#e74b56]",
  diaHover: "hover:bg-[#fdecee]",
  /** O cabeçalho das colunas fixas (Praça e Veículo) na grade larga. */
  cabecalhoFixo: "bg-[#f7f7f6]",
} as const;
