"use client";

/**
 * Os anexos da PP e as NFs do fornecedor, como a produção os preenche
 * (decisões 152 e 153 — 07/10/2026). Iguais no formulário da PP a emitir e
 * no envio ao financeiro; o desenho é o do protótipo aprovado pelo Tiago
 * ("Etapa antes da PP", v17).
 *
 *  • Área de arrastar, igual à do "Importar planilha" dos orçamentos.
 *  • Cada arquivo é um cartão branco; o mais novo fica em cima.
 *  • O tipo é obrigatório e nasce vazio ("Escolha o tipo").
 *  • No arquivo do tipo NF, os dados da nota logo abaixo: número, data de
 *    emissão, valor (o TOTAL da nota) e CNPJ tomador. "Esta NF também cobre
 *    outra PP" abre o valor desta PP. A nota que já existe (mesmo
 *    fornecedor + número) vem preenchida e travada: só o financeiro corrige.
 *  • A parte da nota vai até o valor da PP (revisão da 152, 07/10/2026):
 *    nota maior que a PP abre "Valor nesta PP" sozinho, com o valor da PP.
 *    Na correção da PP em avaliação (`modo="correcao"`), a nota só trava
 *    depois de registrada pelo financeiro.
 *  • Nos outros tipos, o número do documento.
 *
 * Todo campo é obrigatório no ENVIO ao financeiro; salvar e gerar não pedem.
 */

import * as React from "react";
import {
  AlertTriangle,
  Check,
  Eye,
  FileText,
  Image as ImageIcon,
  Info,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn, formatCurrency } from "@/lib/utils";
import { chaveDoAnexo } from "@/lib/chave-do-anexo";
import {
  DOCUMENTO_TIPOS,
  DOCUMENTO_TIPOS_FISCAIS,
  PP_ANEXO_MIMETYPES_ACEITOS,
  PP_ANEXO_TAMANHO_MAX_BYTES,
  PP_ANEXOS_TAMANHO_TOTAL_MAX_BYTES,
  documentoTipoLabel,
  type CampoLidoPelaIA,
  type DadosExtraidosNF,
  type DocumentoTipo,
  type MeioPeloAnexo,
} from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { chaveDoNumeroDaNf } from "@/lib/fiscal/nf-da-pp";
import {
  DOCUMENTOS_EM_CNPJS_DIFERENTES,
  documentoTemCnpj,
  emissoraDosDocumentos,
} from "@/lib/fiscal/cnpj-da-pp";
import { buscarNotasDoFornecedor, type NotaExistente } from "./actions-notas-da-pp";
import { lerDadosDaNFPorIA, lerDocumentoPorIA } from "./actions-ler-nf";
import { aplicarLeitura, semSelo, type LeituraDoAnexo } from "@/lib/ia/leitura-do-anexo";

export type { LeituraDoAnexo };

/** Formata um CNPJ de 14 dígitos no padrão XX.XXX.XXX/XXXX-XX. */
function formatCnpjCurto(digitos: string): string {
  if (digitos.length !== 14) return digitos;
  return `${digitos.slice(0, 2)}.${digitos.slice(2, 5)}.${digitos.slice(5, 8)}/${digitos.slice(8, 12)}-${digitos.slice(12)}`;
}

// ---------------------------------------------------------------------------
// A NF digitada
// ---------------------------------------------------------------------------

export interface NfDigitada {
  numero: string;
  /** "AAAA-MM-DD" ou "". */
  emissao: string;
  /** O valor TOTAL da nota. */
  valor: number;
  /** `fiscal_estabelecimentos.id`, ou "". */
  tomador: string;
  /** A parte da nota nesta PP — só vale com `cobreOutra`. */
  valorNaPP: number;
  /** "Esta NF também cobre outra PP". */
  cobreOutra: boolean;
}

export const NF_VAZIA: NfDigitada = {
  numero: "",
  emissao: "",
  valor: 0,
  tomador: "",
  valorNaPP: 0,
  cobreOutra: false,
};

export type CampoNf = "numero" | "emissao" | "valor" | "tomador" | "valorNaPP";

/** A parte da nota que é desta PP: a nota inteira, salvo quando cobre outra. */
export function parteDaNf(nf: NfDigitada): number {
  return nf.cobreOutra ? nf.valorNaPP : nf.valor;
}

/** Os campos da NF que faltam ou estão errados. A parte desta PP vai de
 *  zero até o valor da nota e até o valor da PP (`valorPP`; 0 = a PP ainda
 *  sem valor, no formulário). */
export function faltasDaNf(nf: NfDigitada, valorPP: number): CampoNf[] {
  const f: CampoNf[] = [];
  if (!nf.numero.trim()) f.push("numero");
  if (!nf.emissao) f.push("emissao");
  if (!(nf.valor > 0)) f.push("valor");
  if (!nf.tomador) f.push("tomador");
  if (nf.cobreOutra && (!(nf.valorNaPP > 0) || nf.valorNaPP > nf.valor + 0.004)) f.push("valorNaPP");
  else if (valorPP > 0 && parteDaNf(nf) > valorPP + 0.004) f.push("valorNaPP");
  return f;
}

/** Até quanto da nota pode ir nesta PP: o menor entre a nota e a PP. */
export function limiteDaParte(nf: NfDigitada, valorPP: number): number {
  return valorPP > 0 ? Math.min(nf.valor, valorPP) : nf.valor;
}

/** Quanto da nota sobra para esta PP, depois das outras PPs com ela. O
 *  valor da nota é o do cadastro, ou o digitado na correção. */
export function sobraDaNota(existente: NotaExistente, valorDaNota = existente.valor): number {
  const nasOutras = existente.pps.reduce((s, o) => s + (o.valor_na_pp ?? 0), 0);
  return Math.round((valorDaNota - nasOutras) * 100) / 100;
}

/** Um CNPJ tomador do cadastro de impostos (ativo e com CNPJ). */
export interface TomadorDaNf {
  id: string;
  nome: string;
  /** Já formatado ("19.437.976/0001-54"). */
  cnpj: string;
}

export type { NotaExistente };

/**
 * As notas do fornecedor que já estão no cadastro, para os números
 * digitados (pela chave sem zeros à esquerda). Busca de novo quando o
 * fornecedor ou os números mudam, com uma pausa para não ir ao servidor a
 * cada tecla.
 */
export function useNotasExistentes(
  fornecedorId: string | null,
  numeros: string[],
  excluirPPId: string | null,
  /** Muda para buscar de novo (depois de corrigir a NF de outra PP). */
  versao = 0,
): Record<string, NotaExistente> {
  const [porChave, setPorChave] = React.useState<Record<string, NotaExistente>>({});
  const chaves = React.useMemo(
    () =>
      [...new Set(numeros.map((n) => chaveDoNumeroDaNf(n)).filter((c): c is string => c !== null))].sort(),
    [numeros],
  );
  const assinatura = `${fornecedorId ?? ""}|${chaves.join(",")}|${excluirPPId ?? ""}|${versao}`;
  React.useEffect(() => {
    if (!fornecedorId || chaves.length === 0) {
      setPorChave({});
      return;
    }
    let vivo = true;
    const t = setTimeout(() => {
      buscarNotasDoFornecedor(fornecedorId, chaves, excluirPPId).then((res) => {
        if (!vivo || !res.ok) return;
        setPorChave(Object.fromEntries(res.notas.map((n) => [n.numero_chave, n])));
      });
    }, 400);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
    // A assinatura resume fornecedor, números e PP.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assinatura]);
  return porChave;
}

/** A nota do cadastro que este número é (null = nota nova). */
export function notaExistenteDe(
  porChave: Record<string, NotaExistente>,
  numero: string,
): NotaExistente | null {
  const chave = chaveDoNumeroDaNf(numero);
  return chave ? (porChave[chave] ?? null) : null;
}

function isoDoDia(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const VERMELHO = "border-california-red ring-2 ring-california-red/15";

// ---------------------------------------------------------------------------
// A área de anexar
// ---------------------------------------------------------------------------

export function ZonaDeAnexos({
  pronto,
  onArquivos,
  id,
  compacta = false,
}: {
  /** Falso enquanto a PP reserva o lugar dos arquivos. */
  pronto: boolean;
  onArquivos: (arquivos: File[]) => void;
  id: string;
  /** Coluna estreita (tela lado a lado): texto curto, sem o "Procurar". */
  compacta?: boolean;
}) {
  const [arrastando, setArrastando] = React.useState(false);
  if (!pronto) {
    return (
      <div className="flex cursor-not-allowed items-center gap-4 rounded-2xl border-2 border-dashed border-border bg-muted/20 px-5 py-4 text-sm text-muted-foreground">
        <Loader2 className="h-6 w-6 flex-none animate-spin" />
        Preparando… aguarde um instante
      </div>
    );
  }
  return (
    <>
      <label
        htmlFor={id}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          // A lista do arrasto é viva: copiar antes de qualquer espera.
          if (e.dataTransfer.files?.length) onArquivos(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          "flex cursor-pointer items-center rounded-2xl border-2 border-dashed transition-colors",
          compacta ? "gap-3 px-3 py-2.5" : "gap-4 px-5 py-4",
          arrastando
            ? "border-california-red/60 bg-california-red/5"
            : "border-border bg-muted/20 hover:border-california-red/40 hover:bg-california-red/5",
        )}
      >
        <UploadCloud className={cn("flex-none text-california-red/70", compacta ? "h-6 w-6" : "h-8 w-8")} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">Anexar arquivos</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {compacta
              ? "ou arraste para cá · PDF ou imagem, até 8 MB"
              : "ou arraste para cá · PDF ou imagem · até 8 MB por arquivo, 25 MB no total"}
          </span>
        </span>
        {!compacta && (
          <span className="flex-none rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-foreground">
            Procurar
          </span>
        )}
      </label>
      <input
        id={id}
        type="file"
        multiple
        accept={PP_ANEXO_MIMETYPES_ACEITOS.join(",")}
        className="sr-only"
        onChange={(e) => {
          // A lista do campo é viva: copiar antes de limpar o campo.
          const escolhidos = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = "";
          if (escolhidos.length) onArquivos(escolhidos);
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Os cartões dos arquivos
// ---------------------------------------------------------------------------

/** O selo amarelo "IA" ao lado de um campo que a leitura preencheu. */
export function SeloIA({ className }: { className?: string }) {
  return (
    <span
      title="Preenchido pela leitura automática. Confira."
      className={cn(
        "inline-block rounded bg-amber-100 px-1 text-[9.5px] font-semibold uppercase leading-[15px] text-amber-800",
        className,
      )}
    >
      IA
    </span>
  );
}

export interface ItemDeAnexo {
  id: string;
  nome: string;
  tamanhoBytes: number;
  mime: string;
  status: "selecionado" | "uploading" | "ok" | "erro" | "rejeitado";
  mensagem?: string;
  tipo: DocumentoTipo | null;
  numero: string | null;
  leitura?: LeituraDoAnexo;
}

/** O tipo obrigatório, sem opção em branco: nasce em "Escolha o tipo". */
export function TipoObrigatorio({
  tipos = DOCUMENTO_TIPOS,
  valor,
  onChange,
  descricaoArquivo,
  invalido,
  disabled,
}: {
  /** Os tipos oferecidos. O reembolso oferece os comprovantes, com o cupom
   *  fiscal (decisão 187). */
  tipos?: readonly DocumentoTipo[];
  valor: DocumentoTipo | null;
  onChange: (t: DocumentoTipo) => void;
  descricaoArquivo: string;
  invalido?: boolean;
  disabled?: boolean;
}) {
  return (
    <Select value={valor ?? undefined} onValueChange={(v) => onChange(v as DocumentoTipo)} disabled={disabled}>
      <SelectTrigger
        aria-label={`Tipo do documento de ${descricaoArquivo}`}
        className={cn("h-8 w-[136px] flex-none px-2 text-xs", invalido && VERMELHO)}
      >
        <SelectValue placeholder="Escolha o tipo" />
      </SelectTrigger>
      <SelectContent>
        {tipos.map((t) => (
          <SelectItem key={t} value={t}>
            {documentoTipoLabel(t)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ListaDeAnexos({
  tipos,
  semTipo = false,
  renderComprovante,
  itens,
  onTipo,
  onNumero,
  onRemover,
  tipoInvalido,
  renderNf,
  renderCnpj,
  obrigatorio = false,
  numeroInvalido,
  onVer,
  disabled,
}: {
  /** Os tipos oferecidos (decisão 187: os comprovantes do reembolso). */
  tipos?: readonly DocumentoTipo[];
  /** Decisão 187: o anexo do reembolso de veículo próprio (foto da
   *  quilometragem, print do mapa) não leva tipo. */
  semTipo?: boolean;
  /** Decisão 187: no reembolso de despesas, número, data e valor de cada
   *  comprovante — no lugar dos campos da NF e do número. */
  renderComprovante?: (id: string) => React.ReactNode;
  /** Na ordem de exibição: o mais novo em cima. */
  itens: ItemDeAnexo[];
  onTipo: (id: string, t: DocumentoTipo) => void;
  onNumero: (id: string, numero: string) => void;
  onRemover: (id: string) => void;
  tipoInvalido: (id: string) => boolean;
  /** Os campos da NF, para o arquivo do tipo NF. */
  renderNf: (id: string) => React.ReactNode;
  /** "Contra qual CNPJ", na fatura e no recibo (revisão da 156). */
  renderCnpj?: (id: string) => React.ReactNode;
  /** No envio, todo campo é obrigatório (com *). */
  obrigatorio?: boolean;
  numeroInvalido?: (id: string) => boolean;
  /** Abre o documento na tela lado a lado. */
  onVer?: (id: string) => void;
  disabled?: boolean;
}) {
  if (itens.length === 0) return null;
  return (
    <ul className="space-y-2">
      {itens.map((a) => {
        const Icone = a.mime.startsWith("image/") ? ImageIcon : FileText;
        const falhou = a.status === "erro" || a.status === "rejeitado";
        const lido = (c: CampoLidoPelaIA) => a.leitura?.estado === "lido" && a.leitura.campos.includes(c);
        const situacao =
          a.status === "ok"
            ? a.leitura?.estado === "lendo"
              ? "lendo o documento…"
              : a.leitura?.estado === "lido"
                ? a.leitura.duvida
                  ? "lido pela IA, com dúvida: confira"
                  : "lido pela IA"
                : // Escolhido o tipo à mão, a falha da leitura já não pede nada.
                  a.leitura?.estado === "falhou" && !a.tipo
                  ? "não deu para ler: escolha o tipo"
                  : "enviado"
            : a.status === "uploading"
              ? "enviando…"
              : a.status === "selecionado"
                ? "aguardando…"
                : a.status === "rejeitado"
                  ? `recusado: ${a.mensagem ?? "motivo desconhecido"}`
                  : (a.mensagem ?? "falha no envio");
        return (
          <li
            key={a.id}
            className={cn(
              "overflow-hidden rounded-xl border bg-white",
              falhou ? "border-california-red/40" : "border-border",
            )}
          >
            <div className="flex items-center gap-3 px-3 py-2.5">
              <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-muted/60">
                <Icone className="h-4 w-4 text-california-red" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-foreground" title={a.nome}>
                  {a.nome}
                </p>
                <p
                  className={cn(
                    "flex items-center gap-1 truncate text-[11.5px]",
                    falhou ? "text-california-red" : a.leitura?.duvida ? "text-amber-700" : "text-muted-foreground",
                  )}
                >
                  {a.leitura?.estado === "lendo" && <Loader2 className="h-3 w-3 flex-none animate-spin" />}
                  {a.leitura?.estado === "lido" && <Sparkles className="h-3 w-3 flex-none text-amber-600" />}
                  <span className="truncate">
                    {(a.tamanhoBytes / 1024).toFixed(0)} KB · {situacao}
                  </span>
                </p>
              </div>
              {a.status === "ok" && !semTipo && lido("tipo") && <SeloIA />}
              {a.status === "ok" && !semTipo && (
                <TipoObrigatorio
                  tipos={tipos}
                  valor={a.tipo}
                  descricaoArquivo={a.nome}
                  invalido={tipoInvalido(a.id)}
                  onChange={(t) => onTipo(a.id, t)}
                  disabled={disabled}
                />
              )}
              {onVer && a.status === "ok" && (
                <button
                  type="button"
                  onClick={() => onVer(a.id)}
                  aria-label={`Ver ${a.nome}`}
                  title="Ver o documento"
                  className="flex h-8 w-8 flex-none items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-california-red"
                >
                  <Eye className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onRemover(a.id)}
                disabled={disabled || a.status === "uploading"}
                aria-label={`Remover ${a.nome}`}
                title="Remover"
                className="flex h-8 w-8 flex-none items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-california-red disabled:opacity-40"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            {a.status === "ok" && a.tipo !== null && renderComprovante && (
              <div className="border-t border-border px-3 pb-3 pt-2.5">{renderComprovante(a.id)}</div>
            )}
            {a.status === "ok" && a.tipo === "nota_fiscal" && !renderComprovante && (
              <div className="border-t border-border px-3 pb-3 pt-2.5">{renderNf(a.id)}</div>
            )}
            {a.status === "ok" && a.tipo !== null && a.tipo !== "nota_fiscal" && !renderComprovante && (
              <div className="space-y-2 border-t border-border px-3 py-2">
                <div className="flex items-center gap-2">
                  <label htmlFor={`num-${a.id}`} className="text-[11px] font-medium text-muted-foreground">
                    Número do documento{obrigatorio ? " *" : ""}
                  </label>
                  {lido("numero") && <SeloIA />}
                  <input
                    id={`num-${a.id}`}
                    value={a.numero ?? ""}
                    maxLength={60}
                    disabled={disabled}
                    onChange={(e) => onNumero(a.id, e.target.value)}
                    className={cn(
                      "h-8 w-44 rounded-lg border border-border bg-white px-2 font-mono text-xs text-foreground outline-none focus:border-california-red",
                      numeroInvalido?.(a.id) && VERMELHO,
                    )}
                  />
                </div>
                {/* Revisão da 156: fatura e recibo dizem contra qual CNPJ. */}
                {renderCnpj && documentoTemCnpj(a.tipo) && renderCnpj(a.id)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Os dados da NF, embaixo do arquivo
// ---------------------------------------------------------------------------

/**
 * Os campos da nota na linha do arquivo do tipo NF, e a parte desta PP.
 * Com a nota já no cadastro, os dados vêm de lá e ficam travados — o
 * número continua livre, para quem digitou o número errado. Na correção da
 * PP em avaliação (`modo="correcao"`), a nota só trava depois de registrada
 * pelo financeiro; antes, a correção vale para todas as PPs com ela.
 *
 * A parte desta PP vai até o valor da PP (revisão da 152): com a nota maior
 * que a PP, "Valor nesta PP" abre sozinho com o valor da PP.
 */
/**
 * Os textos que dizem de qual documento é a nota. O padrão é a PP; o pedido
 * de desembolso (decisão 264) usa as mesmas peças e troca só as palavras,
 * pelo `TextosDoDocumentoDaNf.Provider`.
 */
export interface TextosDoDocumento {
  soDeste: string;
  cobreOutro: string;
  valorNeste: string;
  oDocumentoE: string;
  jaEstaEm: string;
  dadosVemDeUm: string;
  dadosVemDeVarios: string;
  inteiraNosOutros: string;
  paraEste: string;
  corrijaOutro: string;
  nesteDoc: string;
  doDoc: string;
  oDocDe: string;
}
export const TEXTOS_DA_PP: TextosDoDocumento = {
  soDeste: "Esta NF é só desta PP",
  cobreOutro: "Esta NF também cobre outra PP",
  valorNeste: "Valor nesta PP",
  oDocumentoE: "a PP é de",
  jaEstaEm: "Esta NF já está na",
  dadosVemDeUm: "Os dados vêm de lá; para mudar, corrija a NF na outra PP.",
  dadosVemDeVarios: "Os dados vêm de lá; para mudar, corrija a NF numa das outras PPs.",
  inteiraNosOutros: "nas outras PPs",
  paraEste: "para esta PP",
  corrijaOutro: "Se a parte de outra PP está errada, corrija-a antes.",
  nesteDoc: "nesta PP",
  doDoc: "da PP",
  oDocDe: "a PP, de",
};
export const TEXTOS_DO_DESEMBOLSO: TextosDoDocumento = {
  soDeste: "Esta NF é só deste pedido",
  cobreOutro: "Esta NF também cobre outro pedido",
  valorNeste: "Valor neste pedido",
  oDocumentoE: "o pedido é de",
  jaEstaEm: "Esta NF já está em",
  dadosVemDeUm: "Os dados vêm do cadastro de notas.",
  dadosVemDeVarios: "Os dados vêm do cadastro de notas.",
  inteiraNosOutros: "em outros documentos",
  paraEste: "para este pedido",
  corrijaOutro: "Ajuste o valor neste pedido.",
  nesteDoc: "neste pedido",
  doDoc: "do pedido",
  oDocDe: "o pedido, de",
};
export const TextosDoDocumentoDaNf = React.createContext<TextosDoDocumento>(TEXTOS_DA_PP);

export function NfDoAnexo({
  nf,
  onMudar,
  faltas,
  idBase,
  tomadores,
  tomadorEsperado,
  empresaNome,
  existente,
  valorPP,
  modo = "edicao",
  onCorrigirOutraPP,
  obrigatorio = false,
  compacta = false,
  disabled,
  anexoPath,
  anexoMimetype,
  fornecedores,
  fornecedorAtualId,
  fornecedorAtualNome,
  servicoAtual,
  onUsarDescricao,
  leitura,
}: {
  nf: NfDigitada;
  /** Só o que mudou: quem guarda junta com o estado mais novo (o DatePicker
   *  guarda a função da primeira renderização). */
  onMudar: (parte: Partial<NfDigitada>) => void;
  /** Campos a pintar de vermelho (só depois de uma tentativa de enviar). */
  faltas: CampoNf[];
  idBase: string;
  tomadores: TomadorDaNf[];
  /** O CNPJ tomador da empresa emissora da PP — o aviso compara. */
  tomadorEsperado: string | null;
  /** O nome do CNPJ da PP, para o aviso (decisão 156). */
  empresaNome: string;
  /** A nota do cadastro com este número (null = nota nova). */
  existente: NotaExistente | null;
  /** O valor da PP (0 = ainda sem valor, no formulário): a parte da nota
   *  nesta PP vai até ele. */
  valorPP: number;
  /** "correcao": PP em avaliação; a nota só trava se já registrada. */
  modo?: "edicao" | "correcao";
  /** Abre a correção da outra PP que está com a nota (no envio). */
  onCorrigirOutraPP?: (pp: { id: string; codigo: string }) => void;
  obrigatorio?: boolean;
  /** Coluna estreita (tela lado a lado): dois campos por linha. */
  compacta?: boolean;
  disabled?: boolean;
  // ---- Leitura de NF por IA (spec 2026-10-08-ler-nf-por-ia) ----
  /** O path do arquivo no bucket pedidos-compra. Sem path, o botão de IA não aparece. */
  anexoPath?: string | null;
  /** O mimetype do arquivo. Só PDF habilita o botão de IA (spec). */
  anexoMimetype?: string | null;
  /** Fornecedores do tenant, pra match de CNPJ emissor. Vazio = sem match. */
  fornecedores?: Array<{ id: string; cpf_cnpj?: string | null }>;
  /** O fornecedor atualmente selecionado no PP. Pra comparar com o match. */
  fornecedorAtualId?: string | null;
  /** Nome do fornecedor atual, pra montar o aviso em texto. */
  fornecedorAtualNome?: string | null;
  /** O campo `servico` do PP, pra decidir se mostra "Usar como descrição". */
  servicoAtual?: string;
  /** Callback do botão "Usar como descrição do PP". Só vem se o campo é editável. */
  onUsarDescricao?: (descricao: string) => void;
  /** A leitura ao anexar (decisão 192): os selos "IA" dos
   *  campos que ela preencheu, e o botão manual some quando ela já leu. */
  leitura?: LeituraDoAnexo;
}) {
  const ast = obrigatorio ? " *" : "";
  const tx = React.useContext(TextosDoDocumentoDaNf);
  const hoje = hojeEmSaoPauloIso();
  const t = tomadores.find((x) => x.id === nf.tomador);
  const rotulo = "text-[11px] font-medium text-muted-foreground";
  const altura = "h-8 px-2 text-xs";
  const travada = modo === "correcao" ? existente?.registrada === true : existente !== null;

  // ---- Estado da leitura por IA (spec 2026-10-08-ler-nf-por-ia) ----
  const [extraindoIA, setExtraindoIA] = React.useState(false);
  const [resultadoIA, setResultadoIA] = React.useState<{
    dados: DadosExtraidosNF;
    aplicado_em: Set<"numero" | "emissao" | "valor" | "tomador">;
  } | null>(null);
  const [erroIA, setErroIA] = React.useState<string | null>(null);

  async function dispararLeituraIA() {
    if (!anexoPath || anexoMimetype !== "application/pdf") return;
    setExtraindoIA(true);
    setErroIA(null);
    const r = await lerDadosDaNFPorIA({
      anexo_path: anexoPath,
      mimetype: anexoMimetype,
      tomadores: tomadores.map((x) => ({ id: x.id, cnpj: x.cnpj })),
      fornecedores: fornecedores ?? [],
    });
    setExtraindoIA(false);
    if (!r.ok) {
      setErroIA(r.message);
      return;
    }
    const aplicado = new Set<"numero" | "emissao" | "valor" | "tomador">();
    const parcial: Partial<NfDigitada> = {};
    if (r.dados.numero_nf && !nf.numero.trim()) {
      parcial.numero = r.dados.numero_nf;
      aplicado.add("numero");
    }
    if (r.dados.data_emissao && !nf.emissao) {
      parcial.emissao = r.dados.data_emissao;
      aplicado.add("emissao");
    }
    if (r.dados.valor_total && !(nf.valor > 0)) {
      parcial.valor = r.dados.valor_total;
      aplicado.add("valor");
    }
    if (r.dados.tomador.estabelecimento_id_match && !nf.tomador) {
      parcial.tomador = r.dados.tomador.estabelecimento_id_match;
      aplicado.add("tomador");
    }
    if (Object.keys(parcial).length > 0) onMudar(parcial);
    setResultadoIA({ dados: r.dados, aplicado_em: aplicado });
  }

  function removerBadgeDe(campo: "numero" | "emissao" | "valor" | "tomador") {
    setResultadoIA((prev) => {
      if (!prev || !prev.aplicado_em.has(campo)) return prev;
      const novo = new Set(prev.aplicado_em);
      novo.delete(campo);
      return { ...prev, aplicado_em: novo };
    });
  }

  const jaLido = leitura?.estado === "lido" || leitura?.estado === "lendo";
  const podeLerIA = !travada && !!anexoPath && anexoMimetype === "application/pdf" && !resultadoIA && !jaLido;
  const badgeIA = (campo: "numero" | "emissao" | "valor" | "tomador") =>
    resultadoIA?.aplicado_em.has(campo) || (leitura?.estado === "lido" && leitura.campos.includes(campo)) ? (
      <SeloIA className="ml-1.5" />
    ) : null;
  const outras = existente?.pps ?? [];
  const sobra = existente && outras.length > 0 ? sobraDaNota(existente, nf.valor > 0 ? nf.valor : existente.valor) : null;
  const notaMaiorQueAPP = valorPP > 0 && nf.valor > valorPP + 0.004;

  // A nota que já existe manda nos dados: data, valor e tomador vêm dela, e
  // a parte desta PP começa no que falta da nota, até o valor da PP
  // (decisão 152 e revisão).
  // A chave inclui os dados: corrigida a nota pela outra PP (o atalho do
  // envio), a tela relê emissão, valor e tomador sem trocar de nota.
  const chaveDaExistente = existente
    ? `${existente.nota_id}|${existente.emissao}|${existente.valor}|${existente.tomador}`
    : null;
  React.useEffect(() => {
    if (!existente) return;
    const falta = Math.max(0, sobraDaNota(existente));
    onMudar({
      emissao: existente.emissao,
      valor: existente.valor,
      tomador: existente.tomador,
      cobreOutra: outras.length > 0 || nf.cobreOutra || (valorPP > 0 && existente.valor > valorPP + 0.004),
      valorNaPP: nf.cobreOutra && nf.valorNaPP > 0 ? nf.valorNaPP : valorPP > 0 ? Math.min(falta, valorPP) : falta,
    });
    // Só quando a nota encontrada (ou os dados dela) muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveDaExistente]);

  // Nota maior que a PP: a PP não usa mais da nota do que ela paga, então
  // "Valor nesta PP" abre sozinho com o valor da PP. Se a nota volta a
  // caber na PP, o campo que abriu sozinho fecha.
  const abriuSozinho = React.useRef(false);
  React.useEffect(() => {
    if (disabled) return;
    if (notaMaiorQueAPP && !nf.cobreOutra) {
      abriuSozinho.current = true;
      onMudar({
        cobreOutra: true,
        valorNaPP: nf.valorNaPP > 0 && nf.valorNaPP <= valorPP + 0.004 ? nf.valorNaPP : valorPP,
      });
    } else if (!notaMaiorQueAPP && abriuSozinho.current && nf.cobreOutra && outras.length === 0) {
      abriuSozinho.current = false;
      onMudar({ cobreOutra: false });
    }
    // Só quando a nota passa (ou deixa de passar) do valor da PP.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notaMaiorQueAPP, nf.cobreOutra]);

  // Revisão da 156 (16/10/2026): a empresa emissora segue o documento. Nota
  // em outro CNPJ não é erro: a PP passa para ele, e o aviso só informa.
  const aviso =
    t && tomadorEsperado && t.id !== tomadorEsperado
      ? `A empresa emissora da PP passa de ${empresaNome} para ${t.nome}, o CNPJ desta nota, e o PDF é refeito.`
      : null;

  // A parte desta PP não cabe no que sobra da nota (ou a nota já acabou nas
  // outras PPs): alguma PP está com a parte errada. A que ainda está em
  // avaliação se corrige daqui.
  const passaDaSobra = sobra !== null && (sobra <= 0.004 || parteDaNf(nf) > sobra + 0.004);
  const corrigiveis = outras.filter((o) => o.status === "em_avaliacao" && o.tipo === "pp");

  return (
    <div className="space-y-1.5">
      {/* Leitura automática por IA (spec 2026-10-08-ler-nf-por-ia): só aparece
          com PDF anexado e NF ainda não travada por nota do cadastro. */}
      {!travada && anexoPath && (
        <div className="flex min-h-[26px] items-center justify-between gap-2">
          {podeLerIA && !extraindoIA && (
            <button
              type="button"
              onClick={dispararLeituraIA}
              disabled={disabled}
              className="inline-flex items-center gap-1.5 rounded-lg border border-california-red/30 bg-california-red/5 px-2.5 py-1 text-[11px] font-medium text-california-red transition-colors hover:bg-california-red/10 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ler NF automaticamente
            </button>
          )}
          {extraindoIA && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Lendo a NF…
            </span>
          )}
          {!podeLerIA && !extraindoIA && anexoMimetype !== "application/pdf" && (
            <span className="text-[11px] text-muted-foreground" title="Só PDF por enquanto">
              Leitura por IA só com PDF
            </span>
          )}
          {erroIA && (
            <span className="text-[11px] text-california-red" role="alert">
              {erroIA}
            </span>
          )}
        </div>
      )}

      <div
        className={cn(
          "grid gap-x-2 gap-y-2",
          compacta ? "grid-cols-2" : "grid-cols-[100px_148px_132px_minmax(0,1fr)]",
        )}
      >
        <div className="min-w-0">
          <label htmlFor={`${idBase}-numero`} className={rotulo}>
            Número da NF{ast}
            {badgeIA("numero")}
          </label>
          <Input
            id={`${idBase}-numero`}
            value={nf.numero}
            onChange={(e) => {
              onMudar({ numero: e.target.value });
              removerBadgeDe("numero");
            }}
            inputMode="numeric"
            autoComplete="off"
            maxLength={20}
            disabled={disabled}
            className={cn("font-mono", altura, faltas.includes("numero") && VERMELHO)}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${idBase}-emissao`} className={rotulo}>
            Data de emissão{ast}
            {badgeIA("emissao")}
          </label>
          {/* O DatePicker só lê o valor quando monta: a chave muda com a
              nota encontrada, para a data dela aparecer. */}
          <DatePicker
            key={`${idBase}-emissao-${chaveDaExistente ?? "nova"}-${resultadoIA?.aplicado_em.has("emissao") ? nf.emissao : "livre"}`}
            id={`${idBase}-emissao`}
            name={`${idBase}_emissao`}
            defaultValue={(existente?.emissao ?? nf.emissao) || undefined}
            placeholder="Selecione"
            onDateChange={(d) => {
              onMudar({ emissao: d ? isoDoDia(d) : "" });
              removerBadgeDe("emissao");
            }}
            dateDisabled={(d) => isoDoDia(d) > hoje}
            disabled={disabled || travada}
            className={cn(altura, faltas.includes("emissao") && VERMELHO)}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${idBase}-valor`} className={rotulo}>
            Valor da NF{ast}
            {badgeIA("valor")}
          </label>
          <MoneyInput
            id={`${idBase}-valor`}
            value={nf.valor > 0 ? nf.valor : null}
            onValueChange={(v) => {
              onMudar({ valor: v });
              removerBadgeDe("valor");
            }}
            aria-label="Valor da NF"
            disabled={disabled || travada}
            className={cn(altura, faltas.includes("valor") && VERMELHO)}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${idBase}-tomador`} className={rotulo}>
            CNPJ tomador{ast}
            {badgeIA("tomador")}
          </label>
          <Select
            value={nf.tomador || undefined}
            onValueChange={(v) => {
              onMudar({ tomador: v });
              removerBadgeDe("tomador");
            }}
            disabled={disabled || travada}
          >
            <SelectTrigger
              id={`${idBase}-tomador`}
              aria-label="CNPJ tomador"
              className={cn("font-mono text-[11px]", altura, faltas.includes("tomador") && VERMELHO)}
            >
              <SelectValue placeholder="Selecione">{t ? t.cnpj : undefined}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {tomadores.map((x) => (
                <SelectItem key={x.id} value={x.id} className="text-xs">
                  {x.nome} · <span className="font-mono">{x.cnpj}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {nf.cobreOutra && (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`${idBase}-parte`} className={rotulo}>
            {tx.valorNeste}{ast}
          </label>
          <MoneyInput
            id={`${idBase}-parte`}
            value={nf.valorNaPP > 0 ? nf.valorNaPP : null}
            onValueChange={(v) => onMudar({ valorNaPP: v })}
            aria-label={tx.valorNeste}
            disabled={disabled}
            className={cn("w-[132px]", altura, faltas.includes("valorNaPP") && VERMELHO)}
          />
          {nf.valor > 0 && (
            <span className="text-[11px] text-muted-foreground">
              de {formatCurrency(nf.valor, "BRL")} da nota
              {notaMaiorQueAPP && <> · {tx.oDocumentoE} {formatCurrency(valorPP, "BRL")}</>}
            </span>
          )}
        </div>
      )}

      {/* Avisos da leitura por IA (spec D6/D7/D8). Somem com o resultado
          ao editar os campos relacionados. */}
      {resultadoIA && (
        <div className="space-y-1 text-[11.5px]">
          {resultadoIA.dados.tomador.cnpj &&
            resultadoIA.dados.tomador.estabelecimento_id_match === null && (
              <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-amber-900">
                CNPJ tomador da NF ({formatCnpjCurto(resultadoIA.dados.tomador.cnpj)}) não bate
                com nenhuma empresa cadastrada — selecione manualmente.
              </p>
            )}
          {resultadoIA.dados.emissor.fornecedor_id_match &&
            fornecedorAtualId &&
            resultadoIA.dados.emissor.fornecedor_id_match !== fornecedorAtualId && (
              <p className="rounded border border-california-red/30 bg-california-red/5 px-2 py-1 text-california-red">
                Atenção: esta NF foi emitida por{" "}
                <strong>{resultadoIA.dados.emissor.razao_social ?? "outro fornecedor"}</strong>,
                mas a PP é do <strong>{fornecedorAtualNome ?? "fornecedor selecionado"}</strong>.
              </p>
            )}
          {resultadoIA.dados.emissor.cnpj &&
            (fornecedores?.length ?? 0) > 0 &&
            resultadoIA.dados.emissor.fornecedor_id_match === null && (
              <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-amber-900">
                Fornecedor da NF ({formatCnpjCurto(resultadoIA.dados.emissor.cnpj)}) não está
                cadastrado no sistema.
              </p>
            )}
          {valorPP > 0 &&
            resultadoIA.dados.valor_total !== null &&
            Math.abs(resultadoIA.dados.valor_total - valorPP) > 0.01 && (
              <p className="rounded border border-border bg-muted/40 px-2 py-1 text-muted-foreground">
                Valor da NF ({formatCurrency(resultadoIA.dados.valor_total, "BRL")}) não bate com
                valor da PP ({formatCurrency(valorPP, "BRL")}) — pode ser NF que cobre múltiplas PPs.
              </p>
            )}
          {resultadoIA.dados.descricao_servico && (
            <p className="flex items-start justify-between gap-2 rounded border border-border bg-muted/20 px-2 py-1 text-muted-foreground">
              <span>
                <strong className="text-foreground">A NF menciona:</strong>{" "}
                {resultadoIA.dados.descricao_servico}
              </span>
              {onUsarDescricao && !servicoAtual?.trim() && (
                <button
                  type="button"
                  onClick={() => onUsarDescricao(resultadoIA.dados.descricao_servico!)}
                  className="flex-none text-[11px] font-medium text-california-red hover:underline"
                >
                  Usar como descrição do PP
                </button>
              )}
            </p>
          )}
          {resultadoIA.dados.confianca_baixa && (
            <p className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-amber-900">
              A IA sinalizou baixa confiança nesta leitura — confira todos os campos com atenção.
            </p>
          )}
        </div>
      )}

      {travada ? (
        <p className="flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
          <Lock className="mt-0.5 h-3 w-3 flex-none" />
          <span>
            {modo === "correcao" ? (
              "Registrada pelo financeiro: os dados da nota só ele corrige. O valor nesta PP continua livre."
            ) : outras.length > 0 ? (
              <>
                {tx.jaEstaEm} <ListaDePPs pps={outras} />.{" "}
                {existente?.registrada
                  ? "Os dados vêm de lá; só o financeiro corrige."
                  : outras.length === 1
                    ? tx.dadosVemDeUm
                    : tx.dadosVemDeVarios}
                {/* Atalho para corrigir a outra PP (no envio). Com a parte
                    passando do que sobra, ele fica no aviso vermelho. */}
                {!existente?.registrada && !passaDaSobra && onCorrigirOutraPP && corrigiveis.length > 0 && (
                  <>
                    {" "}
                    {corrigiveis.map((o, i) => (
                      <React.Fragment key={o.id}>
                        {i > 0 && " · "}
                        <button
                          type="button"
                          onClick={() => onCorrigirOutraPP({ id: o.id, codigo: o.codigo })}
                          disabled={disabled}
                          className="font-semibold text-california-red underline-offset-2 hover:underline disabled:opacity-50"
                        >
                          Corrigir a <span className="font-mono">{o.codigo}</span>
                        </button>
                      </React.Fragment>
                    ))}
                  </>
                )}
              </>
            ) : (
              "Esta NF já está no sistema. Os dados vêm de lá; só o financeiro corrige."
            )}
          </span>
        </p>
      ) : modo === "correcao" ? (
        outras.length > 0 && (
          <p className="text-[11px] leading-snug text-muted-foreground">
            Também na <ListaDePPs pps={outras} />. A correção dos dados da nota vale para{" "}
            {outras.length === 1 ? "ela" : "elas"}.
          </p>
        )
      ) : (
        !disabled &&
        // Nota maior que a PP não é "só desta PP": o campo fica aberto.
        !notaMaiorQueAPP && (
          <button
            type="button"
            onClick={() =>
              onMudar(
                nf.cobreOutra
                  ? { cobreOutra: false }
                  : { cobreOutra: true, valorNaPP: nf.valorNaPP > 0 ? nf.valorNaPP : nf.valor },
              )
            }
            className="text-[11px] font-semibold text-california-red underline-offset-2 hover:underline"
          >
            {nf.cobreOutra ? tx.soDeste : tx.cobreOutro}
          </button>
        )
      )}

      {passaDaSobra && sobra !== null && (
        <div className="space-y-1">
          <p className="flex items-start gap-1.5 text-[11.5px] font-semibold leading-snug text-california-red">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
            <span>
              {sobra <= 0.004
                ? `A NF ${existente?.numero ?? nf.numero} já está inteira ${tx.inteiraNosOutros}.`
                : `Da NF ${existente?.numero ?? nf.numero} sobram ${formatCurrency(sobra, "BRL")} ${tx.paraEste}.`}{" "}
              {tx.corrijaOutro}
            </span>
          </p>
          {onCorrigirOutraPP && corrigiveis.length > 0 && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 pl-5">
              {corrigiveis.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onCorrigirOutraPP({ id: o.id, codigo: o.codigo })}
                  disabled={disabled}
                  className="text-[11px] font-semibold text-california-red underline-offset-2 hover:underline disabled:opacity-50"
                >
                  Corrigir a <span className="font-mono">{o.codigo}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {aviso && (
        <p className="flex items-start gap-1.5 text-[11.5px] leading-snug text-sky-700">
          <Info className="mt-0.5 h-3.5 w-3.5 flex-none" />
          <span>{aviso}</span>
        </p>
      )}
    </div>
  );
}

/**
 * "Contra qual CNPJ" na fatura e no recibo (revisão da 156, 16/10/2026): o
 * sacado da fatura, o pagador do recibo. Vem com o CNPJ da PP e a empresa
 * emissora segue o que ficar aqui, como na NF.
 */
export function CnpjDoDocumento({
  valor,
  onChange,
  tomadores,
  tomadorEsperado,
  empresaNome,
  idBase,
  obrigatorio = false,
  invalido = false,
  disabled,
  lidoPelaIA = false,
}: {
  valor: string;
  onChange: (id: string) => void;
  tomadores: TomadorDaNf[];
  /** O CNPJ da PP hoje — o aviso diz que ela passa para o do documento. */
  tomadorEsperado: string | null;
  empresaNome: string;
  idBase: string;
  obrigatorio?: boolean;
  invalido?: boolean;
  disabled?: boolean;
  /** A leitura ao anexar achou o CNPJ no documento (selo "IA"). */
  lidoPelaIA?: boolean;
}) {
  const t = tomadores.find((x) => x.id === valor);
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <label htmlFor={`${idBase}-cnpj`} className="text-[11px] font-medium text-muted-foreground">
          Contra qual CNPJ{obrigatorio ? " *" : ""}
        </label>
        {lidoPelaIA && <SeloIA />}
        <Select value={valor || undefined} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger
            id={`${idBase}-cnpj`}
            aria-label="Contra qual CNPJ o documento foi emitido"
            className={cn("h-8 w-56 font-mono text-[11px]", invalido && VERMELHO)}
          >
            <SelectValue placeholder="Selecione">{t ? `${t.nome} · ${t.cnpj}` : undefined}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {tomadores.map((x) => (
              <SelectItem key={x.id} value={x.id} className="text-xs">
                {x.nome} · <span className="font-mono">{x.cnpj}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {t && tomadorEsperado && t.id !== tomadorEsperado && (
        <p className="flex items-start gap-1.5 text-[11.5px] leading-snug text-sky-700">
          <Info className="mt-0.5 h-3.5 w-3.5 flex-none" />
          <span>
            A empresa emissora da PP passa de {empresaNome} para {t.nome}, o CNPJ deste documento, e o PDF é refeito.
          </span>
        </p>
      )}
    </div>
  );
}

/** "PP-00138 (R$ 450,00), PP-00139 (R$ 200,00)". */
function ListaDePPs({ pps }: { pps: NotaExistente["pps"] }) {
  return (
    <>
      {pps.map((o, i) => (
        <React.Fragment key={o.codigo}>
          {i > 0 && ", "}
          <span className="font-mono">{o.codigo}</span> ({formatCurrency(o.valor_na_pp ?? 0, "BRL")})
        </React.Fragment>
      ))}
    </>
  );
}

/** Embaixo da lista: a parte das notas nesta PP conferida com o valor da
 *  PP. Passar do valor da PP barra o envio (vermelho); ficar abaixo só
 *  avisa (amarelo). Com uma nota, só a frase quando não bate; com várias, a
 *  soma. */
/**
 * O que o envio vai exigir quando a PP é paga pelo documento anexado: no
 * boleto (decisão 161), a nota (NF, recibo ou fatura — 178) e o boleto; na
 * guia (decisão 227), só a guia — taxa de órgão público não tem NF. Cada um
 * com ✓ quando já tem arquivo do tipo. Fica no formulário da PP e no pop-up
 * de envio, acima da área de anexos. Nos outros meios, não aparece — a
 * regra de sempre não muda.
 */
export function ExigidosNoEnvio({ anexos, meio }: { anexos: AnexoEmEdicao[]; meio: MeioPeloAnexo }) {
  const ok = anexos.filter((a) => a.status === "ok");
  const itens: Array<[string, boolean]> =
    meio === "guia"
      ? [["Guia", ok.some((a) => a.tipo === "guia")]]
      : [
          ["NF", ok.some((a) => !!a.tipo && DOCUMENTO_TIPOS_FISCAIS.includes(a.tipo))],
          ["Boleto", ok.some((a) => a.tipo === "boleto")],
        ];
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
      <span className="text-muted-foreground">Exigidos no envio:</span>
      {itens.map(([rotulo, tem]) => (
        <span
          key={rotulo}
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold",
            tem
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-border bg-white text-muted-foreground",
          )}
        >
          {tem && <Check className="h-3 w-3" strokeWidth={3} />}
          {rotulo}
        </span>
      ))}
    </div>
  );
}

export function ResumoDasNfs({ valores, valorPP }: { valores: number[]; valorPP: number }) {
  const tx = React.useContext(TextosDoDocumentoDaNf);
  if (valores.length === 0) return null;
  const soma = Math.round(valores.reduce((t, v) => t + (v || 0), 0) * 100) / 100;
  const difere = soma > 0 && valorPP > 0 && Math.abs(soma - valorPP) > 0.004;
  const passa = difere && soma > valorPP;
  const cor = passa ? "text-california-red" : "text-amber-800";
  if (valores.length === 1) {
    if (!difere) return null;
    return (
      <p className={cn("flex items-start gap-1.5 text-[11.5px] font-semibold leading-snug", cor)}>
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
        {passa
          ? `A NF ${tx.nesteDoc} (${formatCurrency(soma, "BRL")}) passa do valor ${tx.doDoc} (${formatCurrency(valorPP, "BRL")}).`
          : `A NF ${tx.nesteDoc} é de ${formatCurrency(soma, "BRL")}; ${tx.oDocDe} ${formatCurrency(valorPP, "BRL")}. Confira o valor.`}
      </p>
    );
  }
  return (
    <div className="space-y-1">
      <p className="flex flex-wrap items-baseline justify-end gap-x-3 text-[11.5px] text-muted-foreground">
        <span>
          Soma das {valores.length} notas {tx.nesteDoc}{" "}
          <b className={cn("font-mono text-foreground", difere && cor)}>{formatCurrency(soma, "BRL")}</b>
        </span>
        <span>
          Valor {tx.doDoc} <b className="font-mono text-foreground">{formatCurrency(valorPP, "BRL")}</b>
        </span>
      </p>
      {difere && (
        <p className={cn("flex items-start justify-end gap-1.5 text-[11.5px] font-semibold leading-snug", cor)}>
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
          {passa
            ? `A soma das notas passa do valor ${tx.doDoc}.`
            : `A soma das notas não bate com o valor ${tx.doDoc}. Confira os valores.`}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Os anexos em edição: os já salvos e os que sobem agora
// ---------------------------------------------------------------------------

const BUCKET = "pedidos-compra" as const;

/**
 * A falha do envio ao bucket, em português e com o que fazer (04/12/2026).
 * "Failed to fetch" (Chrome; "Load failed" no Safari, "NetworkError…" no
 * Firefox) é o navegador dizendo que o arquivo nem chegou ao Supabase: ele
 * não conseguiu ler o arquivo (pasta da nuvem só online, aberto direto do
 * WhatsApp ou do e-mail, alterado depois de escolhido), a conexão caiu ou
 * uma extensão barrou o endereço (o bloqueador de anúncios barrava o nome
 * com "PUBLICIDADE" até 11/12/2026: ver `lib/chave-do-anexo.ts`).
 * Uma cópia salva no computador resolve o primeiro caso. O motivo técnico
 * segue no console.
 */
function mensagemDeFalhaNoEnvio(tecnica: string): string {
  if (/failed to fetch|load failed|networkerror|network request failed/i.test(tecnica)) {
    return "não foi possível enviar: salve uma cópia do arquivo no computador e anexe de novo";
  }
  return "falha no envio: tente anexar de novo";
}

/** Um arquivo da lista, salvo ou recém-anexado. */
export interface AnexoEmEdicao {
  id: string;
  nome: string;
  tamanhoBytes: number;
  mime: string;
  /** Onde o arquivo está no bucket ("" até subir). */
  path: string;
  status: ItemDeAnexo["status"];
  mensagem?: string;
  tipo: DocumentoTipo | null;
  /** O número do documento, fora da NF (na NF, o número fica em `nf`). */
  numero: string | null;
  nf: NfDigitada;
  /** Já gravado (na PP a emitir ou na PP): sai do bucket só ao salvar. */
  salvo: boolean;
  /** O arquivo, nos que subiram agora — a tela lado a lado mostra por ele. */
  file?: File;
  /** A ordem da lista (a mais nova fica em cima). */
  criadoEm: string;
  /** A leitura automática, nos PDFs que subiram agora. */
  leitura?: LeituraDoAnexo;
}

/** Um anexo gravado, como a PP a emitir e a PP o guardam. */
export interface AnexoGravado {
  id: string;
  arquivo_path?: string;
  arquivo_nome_original: string;
  arquivo_tamanho_bytes: number;
  arquivo_mimetype: string;
  documento_tipo: DocumentoTipo | null;
  documento_numero: string | null;
  nf_data_emissao: string | null;
  nf_valor: number | null;
  nf_tomador_estabelecimento_id: string | null;
  nf_valor_na_pp: number | null;
  created_at: string;
}

/** O anexo gravado, no formato da lista em edição. */
export function anexoEmEdicao(a: AnexoGravado, tomadorPadrao: string | null): AnexoEmEdicao {
  const nf = a.documento_tipo === "nota_fiscal";
  const valor = a.nf_valor ?? 0;
  const parte = a.nf_valor_na_pp;
  return {
    id: a.id,
    nome: a.arquivo_nome_original,
    tamanhoBytes: a.arquivo_tamanho_bytes,
    mime: a.arquivo_mimetype,
    path: a.arquivo_path ?? "",
    status: "ok",
    tipo: a.documento_tipo,
    numero: nf ? null : a.documento_numero,
    nf: nf
      ? {
          numero: a.documento_numero ?? "",
          emissao: a.nf_data_emissao ?? "",
          valor,
          tomador: a.nf_tomador_estabelecimento_id ?? tomadorPadrao ?? "",
          valorNaPP: parte ?? valor,
          cobreOutra: parte !== null && valor > 0 && Math.abs(parte - valor) > 0.004,
        }
      : {
          ...NF_VAZIA,
          // Decisão 187: o comprovante do reembolso guarda a data e o valor
          // em qualquer tipo; nos outros anexos eles vêm nulos.
          emissao: a.nf_data_emissao ?? "",
          valor: a.nf_valor ?? 0,
          // Fatura e recibo guardam o CNPJ no mesmo campo (revisão da 156).
          tomador: (documentoTemCnpj(a.documento_tipo) ? a.nf_tomador_estabelecimento_id : null) ?? tomadorPadrao ?? "",
        },
    salvo: true,
    criadoEm: a.created_at,
  };
}

/** No formato que as Server Actions recebem (`anexoUploadedSchema`). */
export function anexoParaEnvio(a: AnexoEmEdicao) {
  const ehNf = a.tipo === "nota_fiscal";
  return {
    anexo_id: a.id,
    documento_tipo: a.tipo,
    documento_numero: a.tipo ? ((ehNf ? a.nf.numero : (a.numero ?? "")).trim() || null) : null,
    path: a.path,
    nome_original: a.nome,
    tamanho_bytes: a.tamanhoBytes,
    mimetype: a.mime as (typeof PP_ANEXO_MIMETYPES_ACEITOS)[number],
    nf_data_emissao: ehNf ? a.nf.emissao || null : null,
    nf_valor: ehNf && a.nf.valor > 0 ? a.nf.valor : null,
    // NF, fatura e recibo: contra qual CNPJ (revisão da 156).
    nf_tomador_estabelecimento_id: documentoTemCnpj(a.tipo) ? a.nf.tomador || null : null,
    nf_valor_na_pp: ehNf && a.nf.cobreOutra && a.nf.valorNaPP > 0 ? a.nf.valorNaPP : null,
  };
}

/** Decisão 187: o comprovante do reembolso, no formato das Server Actions
 *  — a data e o valor em qualquer tipo (cupom, recibo…), sem CNPJ. O anexo
 *  do veículo próprio vai sem tipo e sem campo. */
export function comprovanteDoReembolsoParaEnvio(a: AnexoEmEdicao) {
  const base = anexoParaEnvio(a);
  return {
    ...base,
    documento_numero: a.tipo ? ((a.tipo === "nota_fiscal" ? a.nf.numero : (a.numero ?? "")).trim() || null) : null,
    nf_data_emissao: a.tipo && a.nf.emissao ? a.nf.emissao : null,
    nf_valor: a.tipo && a.nf.valor > 0 ? a.nf.valor : null,
    nf_tomador_estabelecimento_id: null,
    nf_valor_na_pp: null,
  };
}

/**
 * O que falta nos anexos para ENVIAR ao financeiro (decisão 152): pelo
 * menos um arquivo; o tipo de cada um; o número dos documentos; e, em
 * cada NF, os quatro dados e a parte desta PP. A parte vai até o valor da
 * nota, até o valor da PP e até o que sobra da nota depois das outras PPs
 * (revisão da 152). Null = nada.
 */
export function faltaNosAnexosParaEnviar(
  anexos: AnexoEmEdicao[],
  valorPP: number,
  existentes: Record<string, NotaExistente>,
  /** O meio pago pelo anexo: o boleto exige o boleto e a nota (decisão
   *  161); a guia exige só a guia (decisão 227). */
  pagaPeloAnexo: MeioPeloAnexo | null,
): string | null {
  // Decisão 364: o comprovante da negociação não é documento da despesa.
  const ok = anexos.filter((a) => a.status === "ok" && a.tipo !== "negociacao");
  if (anexos.some((a) => a.status === "uploading" || a.status === "selecionado")) {
    return "Aguarde os arquivos terminarem de subir.";
  }
  if (ok.length === 0) return pagaPeloAnexo === "guia" ? "Anexe a guia do órgão público." : "Anexe a nota fiscal do fornecedor.";
  const semTipo = ok.find((a) => !a.tipo);
  if (semTipo) return `Escolha o tipo de “${semTipo.nome}”.`;
  const semNumero = ok.find((a) => a.tipo !== "nota_fiscal" && !(a.numero ?? "").trim());
  if (semNumero) return `Preencha o número do documento de “${semNumero.nome}”.`;
  const semCnpj = ok.find((a) => a.tipo !== "nota_fiscal" && documentoTemCnpj(a.tipo) && !a.nf.tomador);
  if (semCnpj) return `Escolha contra qual CNPJ foi emitido “${semCnpj.nome}”.`;
  if (emissoraDosDocumentos(ok.map(anexoParaEnvio)).tipo === "divergente") return DOCUMENTOS_EM_CNPJS_DIFERENTES;
  if (pagaPeloAnexo === "guia" && !ok.some((a) => a.tipo === "guia")) {
    return "Esta PP é paga por guia: anexe a guia, com o tipo Guia.";
  }
  if (pagaPeloAnexo === "boleto" && !ok.some((a) => !!a.tipo && DOCUMENTO_TIPOS_FISCAIS.includes(a.tipo))) {
    return "Anexe também a NF do fornecedor: o boleto não substitui a nota.";
  }
  if (pagaPeloAnexo === "boleto" && !ok.some((a) => a.tipo === "boleto")) {
    return "Esta PP é paga por boleto: anexe o boleto, com o tipo Boleto.";
  }
  const nfs = ok.filter((a) => a.tipo === "nota_fiscal");
  return faltaNasNfs(
    nfs.map((a) => ({ nome: a.nome, nf: a.nf })),
    valorPP,
    existentes,
  );
}

/**
 * O que falta nas NFs de uma PP, no envio e na correção da PP em avaliação:
 * os quatro dados de cada nota; a parte desta PP de zero até o valor da
 * nota e da PP; a mesma nota uma vez só; a soma das partes até o valor da
 * PP; e a parte de cada nota até o que sobra dela nas outras PPs.
 */
export function faltaNasNfs(
  nfs: Array<{ nome: string; nf: NfDigitada }>,
  valorPP: number,
  existentes: Record<string, NotaExistente>,
): string | null {
  // A nota que já acabou nas outras PPs vem antes de tudo: sem isso, o
  // campo zerado só diria "informe o valor".
  for (const a of nfs) {
    const existente = notaExistenteDe(existentes, a.nf.numero);
    if (!existente || existente.pps.length === 0) continue;
    if (sobraDaNota(existente, a.nf.valor > 0 ? a.nf.valor : existente.valor) <= 0.004) {
      return `A NF ${existente.numero} já está inteira na ${existente.pps
        .map((o) => `${o.codigo} (${formatCurrency(o.valor_na_pp ?? 0, "BRL")})`)
        .join(", ")}: não sobra nada para esta PP. Se a parte de outra PP está errada, corrija-a antes.`;
    }
  }
  const incompleta = nfs.find((a) => faltasDaNf(a.nf, valorPP).length > 0);
  if (incompleta) {
    return faltasDaNf(incompleta.nf, valorPP).every((c) => c === "valorNaPP")
      ? `Informe o valor da NF “${incompleta.nome}” nesta PP: maior que zero e até ${formatCurrency(
          limiteDaParte(incompleta.nf, valorPP),
          "BRL",
        )}.`
      : `Preencha a nota “${incompleta.nome}”: número, data de emissão, valor e CNPJ tomador.`;
  }
  const chaves = nfs.map((a) => chaveDoNumeroDaNf(a.nf.numero));
  if (chaves.some((c, i) => c !== null && chaves.indexOf(c) !== i)) {
    return "A mesma NF aparece duas vezes nesta PP.";
  }
  const soma = Math.round(nfs.reduce((s, a) => s + parteDaNf(a.nf), 0) * 100) / 100;
  if (valorPP > 0 && soma > valorPP + 0.004) {
    return `As NFs nesta PP somam ${formatCurrency(soma, "BRL")}, mais que o valor da PP (${formatCurrency(valorPP, "BRL")}).`;
  }
  for (const a of nfs) {
    const existente = notaExistenteDe(existentes, a.nf.numero);
    if (!existente || existente.pps.length === 0) continue;
    const sobra = sobraDaNota(existente, a.nf.valor > 0 ? a.nf.valor : existente.valor);
    if (parteDaNf(a.nf) > sobra + 0.004) {
      const outras = existente.pps
        .map((o) => `${o.codigo} com ${formatCurrency(o.valor_na_pp ?? 0, "BRL")}`)
        .join(", ");
      return `A NF ${existente.numero} vale ${formatCurrency(a.nf.valor > 0 ? a.nf.valor : existente.valor, "BRL")} e já está na ${outras}: sobram ${formatCurrency(
        Math.max(0, sobra),
        "BRL",
      )} para esta PP. Se a parte de outra PP está errada, corrija-a antes.`;
    }
  }
  return null;
}

/**
 * A lista de anexos em edição e a subida dos arquivos para o bucket, no
 * lugar da PP (`prefixo`). Remover um arquivo que acabou de subir tira do
 * bucket na hora; o já gravado só sai quando a tela salva.
 *
 * Com `tomadoresParaLeitura`, cada PDF que sobe é lido pela IA logo em
 * seguida (decisão 192): tipo, número e, quando
 * o documento traz, os dados da nota e o CNPJ.
 */
export function useAnexosEmEdicao(
  prefixo: string | null,
  tomadorPadrao: string | null,
  tomadoresParaLeitura?: TomadorDaNf[],
  /** Decisão 285: o lançamento avulso guarda os arquivos no bucket dele. */
  bucket: "pedidos-compra" | "contas-avulsas" = BUCKET,
) {
  const supabase = React.useMemo(() => createClient(), []);
  const [anexos, setAnexos] = React.useState<AnexoEmEdicao[]>([]);
  const [aviso, setAviso] = React.useState<string | null>(null);
  // A leitura termina depois: ela usa os valores de quando volta.
  const tomadoresRef = React.useRef(tomadoresParaLeitura);
  tomadoresRef.current = tomadoresParaLeitura;
  const padraoRef = React.useRef(tomadorPadrao);
  padraoRef.current = tomadorPadrao;

  async function ler(n: AnexoEmEdicao) {
    const tomadores = tomadoresRef.current;
    if (!tomadores || n.mime !== "application/pdf") return;
    setAnexos((prev) => prev.map((p) => (p.id === n.id ? { ...p, leitura: { estado: "lendo", campos: [] } } : p)));
    // Erro de rede ou do servidor vale como leitura que falhou: o anexo não
    // pode ficar preso em "lendo".
    const r = await lerDocumentoPorIA({
      anexo_path: n.path,
      mimetype: n.mime,
      tomadores: tomadores.map((t) => ({ id: t.id, cnpj: t.cnpj })),
      bucket,
    }).catch(() => ({ ok: false as const }));
    setAnexos((prev) =>
      prev.map((p) => {
        if (p.id !== n.id) return p;
        if (!r.ok) return { ...p, leitura: { estado: "falhou", campos: [] } };
        return aplicarLeitura(p, r.dados, padraoRef.current);
      }),
    );
  }

  /** `tipoFixo`: o arquivo já nasce com o tipo e sem a leitura da IA — o
   *  comprovante da condição negociada (decisão 364). */
  async function subir(arquivos: File[], tipoFixo?: DocumentoTipo) {
    if (arquivos.length === 0) return;
    if (!prefixo) {
      setAviso("Aguarde: a preparação ainda não terminou. Tente de novo em 2 segundos.");
      return;
    }
    let soma = anexos.reduce((s, a) => s + (a.status === "rejeitado" ? 0 : a.tamanhoBytes), 0);
    const novos: AnexoEmEdicao[] = [];
    for (const file of arquivos) {
      const id = crypto.randomUUID();
      const base: AnexoEmEdicao = {
        id,
        nome: file.name,
        tamanhoBytes: file.size,
        mime: file.type,
        path: "",
        status: "selecionado",
        // O tipo nasce vazio: quem anexa escolhe (Tiago, 06/10/2026). Na PP
        // comum, a leitura da IA preenche depois o que seguir vazio (192).
        tipo: tipoFixo ?? null,
        numero: null,
        nf: { ...NF_VAZIA, tomador: tomadorPadrao ?? "" },
        salvo: false,
        file,
        // Um horário por arquivo: soltos juntos, ainda ficam em ordem.
        criadoEm: new Date(Date.now() + novos.length).toISOString(),
      };
      if (!PP_ANEXO_MIMETYPES_ACEITOS.includes(file.type as (typeof PP_ANEXO_MIMETYPES_ACEITOS)[number])) {
        novos.push({ ...base, status: "rejeitado", mensagem: `tipo não aceito (${file.type || "sem tipo"})` });
        continue;
      }
      if (file.size > PP_ANEXO_TAMANHO_MAX_BYTES) {
        novos.push({
          ...base,
          status: "rejeitado",
          mensagem: `passa de 8 MB (${(file.size / 1024 / 1024).toFixed(1)} MB)`,
        });
        continue;
      }
      if (soma + file.size > PP_ANEXOS_TAMANHO_TOTAL_MAX_BYTES) {
        novos.push({ ...base, status: "rejeitado", mensagem: "o total passaria de 25 MB" });
        continue;
      }
      soma += file.size;
      novos.push({ ...base, path: chaveDoAnexo(prefixo, id, file), status: "uploading" });
    }
    setAviso(null);
    setAnexos((prev) => [...prev, ...novos]);
    await Promise.all(
      novos
        .filter((n) => n.status === "uploading")
        .map(async (n) => {
          const { error } = await supabase.storage
            .from(bucket)
            .upload(n.path, n.file!, { contentType: n.file!.type, upsert: false });
          if (error) console.error("Envio do anexo ao bucket falhou:", n.nome, error);
          setAnexos((prev) =>
            prev.map((p) =>
              p.id === n.id
                ? {
                    ...p,
                    status: error ? "erro" : "ok",
                    mensagem: error ? mensagemDeFalhaNoEnvio(error.message) : undefined,
                  }
                : p,
            ),
          );
          if (!error && !tipoFixo) await ler(n);
        }),
    );
  }

  async function remover(id: string) {
    const alvo = anexos.find((a) => a.id === id);
    if (!alvo) return;
    setAnexos((prev) => prev.filter((p) => p.id !== id));
    // O que acabou de subir sai do bucket já; o gravado, só ao salvar.
    if (!alvo.salvo && alvo.status === "ok") {
      await supabase.storage.from(bucket).remove([alvo.path]);
    }
  }

  const mudar = (id: string, parte: Partial<AnexoEmEdicao>) =>
    setAnexos((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const novo = { ...p, ...parte };
        // Trocar entre NF e outro tipo leva o número junto: é o mesmo
        // documento (na NF ele mora em `nf.numero`).
        if (parte.tipo !== undefined && parte.tipo !== p.tipo) {
          if (parte.tipo === "nota_fiscal" && !novo.nf.numero.trim() && (p.numero ?? "").trim()) {
            novo.nf = { ...novo.nf, numero: (p.numero ?? "").trim() };
          } else if (p.tipo === "nota_fiscal" && parte.tipo !== "nota_fiscal" && !(novo.numero ?? "").trim()) {
            novo.numero = p.nf.numero.trim() || null;
          }
        }
        const tirar: CampoLidoPelaIA[] = [];
        if ("tipo" in parte) tirar.push("tipo");
        if ("numero" in parte) tirar.push("numero");
        return { ...novo, leitura: semSelo(p.leitura, tirar) };
      }),
    );
  const mudarNf = (id: string, parte: Partial<NfDigitada>) =>
    setAnexos((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              nf: { ...p.nf, ...parte },
              leitura: semSelo(
                p.leitura,
                (["numero", "emissao", "valor", "tomador"] as const).filter((c) => c in parte),
              ),
            }
          : p,
      ),
    );

  return { anexos, setAnexos, subir, remover, mudar, mudarNf, aviso, setAviso };
}

/** A lista na ordem da tela: o anexo mais novo em cima (Tiago, 06/10/2026). */
export function itensDaLista(anexos: AnexoEmEdicao[]): ItemDeAnexo[] {
  // Decisão 364: o comprovante da negociação mora no campo próprio da
  // condição negociada, fora da lista de documentos.
  return anexos
    .filter((a) => a.tipo !== "negociacao")
    .slice()
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
    .map((a) => ({
      id: a.id,
      nome: a.nome,
      tamanhoBytes: a.tamanhoBytes,
      mime: a.mime,
      status: a.status,
      mensagem: a.mensagem,
      tipo: a.tipo,
      numero: a.numero,
      leitura: a.leitura,
    }));
}
