"use client";

/**
 * O lançamento avulso (decisão 285, 23/11/2026; protótipo aprovado pelo
 * Tiago no mesmo dia), no jeito dos outros lançamentos de título:
 *
 * - Pop-up centralizado, como o Faturar de um job (decisão 256): com um
 *   documento anexado, o PDF abre ao lado para conferir.
 * - Quatro blocos, na ordem do pedido de desembolso e da recorrência: O que
 *   se paga › Quanto e quando › Onde entra no resultado › Documentos.
 * - Regional: uma regional ou Todas (TD), pelo rateio da tabela da empresa
 *   (`empresas_rateios_regionais`, a mesma dos colaboradores com "Usar
 *   rateio da empresa" e das recorrências — decisão 272). Sem rateio livre;
 *   o de antes desta regra fica como está ("manter") até alguém trocar.
 * - Documentos com as peças da PP e do desembolso (decisões 152, 192 e 264):
 *   tipo obrigatório, leitura pela IA, os dados da NF e o reconhecimento da
 *   nota no cadastro único. A NF entra no cadastro pelo próprio título
 *   (decisão 271, ponto 2) e aparece em Notas Fiscais › Tomadas como AV.
 * - Retenção na fonte como na aprovação da PP (decisão 271, ponto 5; o
 *   Tiago escolheu "agora" em 23/11): o avulso nasce aprovado, então quem
 *   cria decide. O bloco só aparece quando há retenção — a NF que a destaca
 *   (leitura da IA) ou o "A NF tem retenção". O avulso não gera crédito de
 *   PIS/COFINS (Tiago, 23/11): só a retenção o leva ao fiscal.
 *
 * Mesmo nome e mesmas props do drawer de antes: os cinco lugares que o abrem
 * (Títulos a Pagar, aba Cartão, Conciliação, menu Novo lançamento e Editar)
 * não mudam. O que o formulário precisa a mais (CNPJs tomadores, tabela de
 * TD, cadastro fiscal, documentos e retenções da conta) ele carrega ao abrir
 * (`contextoDoLancamentoAvulso`).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  AlertCircle,
  ArrowRight,
  CalendarPlus,
  CreditCard,
  FileText,
  Info,
  Landmark,
  Lock,
  Plus,
  Receipt,
  Sparkles,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogTrigger,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox, COMBOBOX_COMO_SELECT } from "@/components/ui/combobox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CampoFornecedor } from "@/app/(app)/fornecedores/campo-fornecedor";
import { DatePicker } from "@/components/ui/date-picker";
import { MoneyInput } from "@/components/ui/money-input";
import { PainelDocumento, enderecoParaVisualizar } from "@/components/documentos/painel-documento";
import { FormaPagamentoField, type CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import { cn, formatCurrency } from "@/lib/utils";
import { ehNotasDeSocio } from "@/lib/financeiro/notas-de-socio";
import { valoresDoRateio } from "@/lib/calculos/rateio-regional";
import { documentoTemCnpj } from "@/lib/fiscal/cnpj-da-pp";
import { parametrosDeRetencao } from "@/lib/fiscal/cadastro";
import { retencoesPadrao, valoresRetidos } from "@/lib/fiscal/calculos";
import {
  chaveDoNumeroDaNf,
  guiaDoIssRetido,
  percentual,
  retencaoDoRegime,
  retencoesParaRegistrar,
  travaDoRegime,
  vencimentoDasGuiasFederais,
} from "@/lib/fiscal/nf-da-pp";
import { dataBr } from "@/lib/fiscal/datas";
import {
  IMPOSTOS_RETIDOS,
  type ContaAvulsa,
  type DocumentoTipo,
  type FormaPagamento,
  type ImpostoRetido,
  type PlanoContaSubtipo,
  type PlanoContaTipo,
  type PPAnexoMimetype,
  type RateioLinhaInput,
  type RegimeTributarioFornecedor,
  type RetencaoLidaDaNf,
} from "@/lib/types";
import {
  CnpjDoDocumento,
  ListaDeAnexos,
  NfDoAnexo,
  ResumoDasNfs,
  SeloIA,
  TextosDoDocumentoDaNf,
  ZonaDeAnexos,
  anexoEmEdicao,
  itensDaLista,
  notaExistenteDe,
  parteDaNf,
  sobraDaNota,
  useAnexosEmEdicao,
  useNotasExistentes,
  type AnexoEmEdicao,
  type TextosDoDocumento,
} from "@/app/(app)/jobs/[jobId]/realizado/anexos-da-pp";
import { criarContaAvulsa, editarContaAvulsa, signedUrlAnexoAvulsa } from "./actions-avulsas";
import {
  contextoDoLancamentoAvulso,
  regimeDoFornecedorDoAvulso,
  type ContextoDoLancamentoAvulso,
} from "./actions-lancamento-avulso";

// ---------------------------------------------------------------------------
// Tipos e constantes
// ---------------------------------------------------------------------------

type EmpresaResumida = { id: string; nome: string };
type FornecedorResumido = { id: string; nome: string; cpf_cnpj?: string | null };
type ClienteResumido = { id: string; nome: string };
type RegionalResumida = { id: string; nome: string; ativo: boolean; empresa_id: string };

type Props =
  | {
      mode: "criar";
      tenantId: string;
      empresas: EmpresaResumida[];
      tipos: PlanoContaTipo[];
      subtipos: PlanoContaSubtipo[];
      fornecedores: FornecedorResumido[];
      clientes: ClienteResumido[];
      regionais: RegionalResumida[];
      cartoes?: CartaoOption[];
      cartaoPreSelecionadoId?: string;
      trigger?: React.ReactNode;
      open?: boolean;
      onOpenChange?: (b: boolean) => void;
      onCriadaParaBaixa?: (contaAvulsaId: string) => void;
      inicial?: { descricao: string; valor: number; data: string };
    }
  | {
      mode: "editar";
      tenantId: string;
      conta: ContaAvulsa;
      empresas: EmpresaResumida[];
      tipos: PlanoContaTipo[];
      subtipos: PlanoContaSubtipo[];
      fornecedores: FornecedorResumido[];
      clientes: ClienteResumido[];
      regionais: RegionalResumida[];
      cartoes?: CartaoOption[];
      rateioInicial?: RateioLinhaInput[];
      open: boolean;
      onOpenChange: (b: boolean) => void;
      trigger?: React.ReactNode;
    };

const TD = "td";
/** O rateio gravado que não é uma regional nem a tabela de TD (anterior a esta regra). */
const LEGADO = "legado";

/** Os textos da NF no avulso (as peças da NF são as da PP). */
const TEXTOS_DA_AVULSA: TextosDoDocumento = {
  soDeste: "Esta NF é só desta conta",
  cobreOutro: "Esta NF também cobre outro documento",
  valorNeste: "Valor nesta conta",
  oDocumentoE: "a conta é de",
  jaEstaEm: "Esta NF já está em",
  dadosVemDeUm: "Os dados vêm do cadastro de notas.",
  dadosVemDeVarios: "Os dados vêm do cadastro de notas.",
  inteiraNosOutros: "em outros documentos",
  paraEste: "para esta conta",
  corrijaOutro: "Ajuste o valor nesta conta.",
  nesteDoc: "nesta conta",
  doDoc: "da conta",
  oDocDe: "a conta, de",
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const brl = (n: number) => formatCurrency(n, "BRL");
function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Hoje em Brasília (regra do projeto). */
function hojeBr(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

// ---------------------------------------------------------------------------
// Peças de layout (as do Faturar)
// ---------------------------------------------------------------------------

function Secao({ n, titulo, extra, children, ...resto }: { n: number; titulo: string; extra?: React.ReactNode; children: React.ReactNode } & Record<string, unknown>) {
  return (
    <section className="space-y-3.5" {...resto}>
      <div className="flex min-h-[28px] items-center gap-2">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-california-red/10 font-mono text-[10.5px] font-bold text-california-red">{n}</span>
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{titulo}</h3>
        {extra}
      </div>
      {children}
    </section>
  );
}

function Campo({
  rotulo,
  obrigatorio,
  ajuda,
  htmlFor,
  className,
  children,
  ...resto
}: {
  rotulo: React.ReactNode;
  obrigatorio?: boolean;
  ajuda?: React.ReactNode;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
} & Record<string, unknown>) {
  return (
    <div className={cn("min-w-0 space-y-1.5", className)} {...resto}>
      <Label htmlFor={htmlFor}>
        {rotulo} {obrigatorio && <span className="text-california-red">*</span>}
      </Label>
      {children}
      {ajuda && <div className="text-[11.5px] text-muted-foreground text-pretty">{ajuda}</div>}
    </div>
  );
}

function Dica({ texto }: { texto: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="inline-flex text-muted-foreground hover:text-foreground" aria-label="Mais informação">
          <Info className="h-3.5 w-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-[320px] text-[11.5px] leading-snug">{texto}</TooltipContent>
    </Tooltip>
  );
}

// ---------------------------------------------------------------------------
// O componente (mesmo nome e mesmas props do drawer de hoje)
// ---------------------------------------------------------------------------

export function ContaAvulsaDrawer(props: Props) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const isEditar = props.mode === "editar";
  const controladoDeFora = props.mode === "criar" && props.open !== undefined && props.onOpenChange !== undefined;
  const open = isEditar ? props.open : controladoDeFora ? (props.open as boolean) : internalOpen;
  const setOpen = isEditar ? props.onOpenChange : controladoDeFora ? (props.onOpenChange as (b: boolean) => void) : setInternalOpen;
  const [comDocumento, setComDocumento] = React.useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {props.trigger && <DialogTrigger asChild>{props.trigger}</DialogTrigger>}
      {props.mode === "criar" && !props.trigger && !controladoDeFora && (
        <DialogTrigger asChild>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-california-red/90"
          >
            <Plus className="h-4 w-4" />
            Nova conta avulsa
          </button>
        </DialogTrigger>
      )}
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-w-full -translate-x-1/2 -translate-y-1/2 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
            comDocumento ? "h-[94%] w-[96%] gap-3 rounded-2xl bg-[#181818]/[0.94] p-5" : "h-[92%] w-[880px] max-w-[96%]",
          )}
        >
          {open && <Corpo props={props} fechar={() => setOpen(false)} onComDocumento={setComDocumento} />}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

function Corpo({ props, fechar, onComDocumento }: { props: Props; fechar: () => void; onComDocumento: (v: boolean) => void }) {
  const router = useRouter();
  const conta = props.mode === "editar" ? props.conta : null;
  const isEditar = Boolean(conta);
  const hoje = hojeBr();
  const inicial = props.mode === "criar" ? props.inicial : undefined;
  const preCartao = props.mode === "criar" ? props.cartaoPreSelecionadoId : undefined;

  const [ctx, setCtx] = React.useState<ContextoDoLancamentoAvulso | null>(null);
  const [erroDoContexto, setErroDoContexto] = React.useState<string | null>(null);
  React.useEffect(() => {
    let vivo = true;
    contextoDoLancamentoAvulso(conta?.id ?? null)
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setCtx(r.contexto);
        else setErroDoContexto(r.message);
      })
      .catch(() => vivo && setErroDoContexto("Não foi possível carregar o formulário. Feche e abra de novo."));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Campos ---------------------------------------------------------------
  const [descricao, setDescricao] = React.useState(conta?.descricao ?? inicial?.descricao ?? "");
  const [fornecedorId, setFornecedorId] = React.useState<string | null>(conta?.fornecedor_id ?? null);
  const [clienteId, setClienteId] = React.useState<string>(conta?.cliente_id ?? "__none__");
  const [verCliente, setVerCliente] = React.useState(Boolean(conta?.cliente_id));
  const [valor, setValor] = React.useState<number | null>(conta ? Number(conta.valor) : inicial?.valor ?? null);
  const [forma, setForma] = React.useState<FormaPagamento | null>(conta?.forma_pagamento ?? (preCartao ? "cartao_credito" : null));
  const [cartaoId, setCartaoId] = React.useState<string | null>(conta?.cartao_credito_id ?? preCartao ?? null);
  const [dataPrevista, setDataPrevista] = React.useState<string>(conta?.data_prevista_pagamento ?? inicial?.data ?? "");
  const [dataCompra, setDataCompra] = React.useState<string>(hoje);
  const [parcelas, setParcelas] = React.useState("1");
  const empresaUnica = props.empresas.length === 1 ? props.empresas[0].id : "";
  const [empresaId, setEmpresaId] = React.useState<string>(conta?.empresa_id ?? empresaUnica);
  const [tipoId, setTipoId] = React.useState<string>(conta?.plano_conta_tipo_id ?? "");
  const [subtipoId, setSubtipoId] = React.useState<string>(conta?.plano_conta_subtipo_id ?? "");
  const rateioInicial = props.mode === "editar" ? props.rateioInicial ?? [] : [];
  const [regionalSel, setRegionalSel] = React.useState<string>(() => {
    if (!conta) return "";
    if (rateioInicial.length === 1) return rateioInicial[0].regional_id;
    return rateioInicial.length > 1 ? LEGADO : "";
  });
  // O rateio de mais de uma regional que já é a tabela de TD vira "td" ao carregar.
  React.useEffect(() => {
    if (!ctx || regionalSel !== LEGADO) return;
    const t = ctx.td[conta?.empresa_id ?? ""];
    const igual =
      t &&
      t.partes.length === rateioInicial.length &&
      t.partes.every((p) => rateioInicial.some((r) => r.regional_id === p.regional_id && Math.abs(r.percentual - p.percentual) < 0.01));
    if (igual) setRegionalSel(TD);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx]);

  const tiposAtivos = props.tipos.filter((t) => t.ativo);
  const subtiposDoTipo = props.subtipos.filter((s) => s.tipo_id === tipoId && s.ativo);
  const ehNotas = ehNotasDeSocio(props.tipos, props.subtipos, subtipoId);
  const regionaisDaEmpresa = props.regionais.filter((r) => r.empresa_id === empresaId && r.ativo);
  const tdDaEmpresa = ctx?.td[empresaId] ?? null;
  const ehCartao = forma === "cartao_credito";

  // ---- O CNPJ tomador que a NF já traz (decisão 156) ---------------------------
  const tomadorPadrao = React.useMemo(() => {
    if (!ctx) return null;
    const p = ctx.tomadorPadrao;
    const porRegional = regionalSel && regionalSel !== TD && regionalSel !== LEGADO ? p.porRegional[regionalSel] : undefined;
    return porRegional ?? p.porEmpresa[empresaId] ?? p.geral ?? null;
  }, [ctx, regionalSel, empresaId]);
  const nomeDoTomador = ctx?.tomadores.find((t) => t.id === tomadorPadrao)?.nome ?? "a empresa da conta";

  // ---- Os documentos (as peças da PP) ---------------------------------------------
  // Os arquivos no bucket do avulso, na pasta do tenant (a RLS do bucket pede).
  const prefixo = `${props.tenantId}/`;
  const { anexos, setAnexos, subir, remover, mudar, mudarNf, aviso: avisoDosAnexos } = useAnexosEmEdicao(
    ctx ? prefixo : null,
    tomadorPadrao,
    ctx?.tomadores,
    "contas-avulsas",
  );
  React.useEffect(() => {
    if (!ctx || !conta) return;
    setAnexos(
      ctx.anexos.map((a) =>
        anexoEmEdicao(
          {
            id: a.id,
            arquivo_path: a.arquivo_path,
            arquivo_nome_original: a.arquivo_nome_original,
            arquivo_tamanho_bytes: a.arquivo_tamanho_bytes,
            arquivo_mimetype: a.arquivo_mimetype,
            documento_tipo: a.documento_tipo,
            documento_numero: a.documento_numero,
            nf_data_emissao: a.nf_data_emissao,
            nf_valor: a.nf_valor,
            nf_tomador_estabelecimento_id: a.nf_tomador_estabelecimento_id,
            nf_valor_na_pp: a.nf_valor_na_conta,
            created_at: a.created_at,
          },
          tomadorPadrao,
        ),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx]);
  const prontos = anexos.filter((x) => x.status === "ok");
  const subindo = anexos.some((x) => x.status === "uploading" || x.status === "selecionado");
  const nfs = prontos.filter((x) => x.tipo === "nota_fiscal");
  const temNf = anexos.some((x) => x.tipo === "nota_fiscal");
  const numerosDasNfs = React.useMemo(() => nfs.map((x) => x.nf.numero).filter((n) => n.trim()), [nfs]);
  const existentes = useNotasExistentes(fornecedorId, numerosDasNfs, conta?.id ?? null);
  const [faltouTipo, setFaltouTipo] = React.useState(false);

  function trocarEmpresa(nova: string) {
    if (nova === empresaId) return;
    setEmpresaId(nova);
    setRegionalSel("");
  }
  function mudarTipoDoAnexo(id: string, t: DocumentoTipo) {
    const x = anexos.find((y) => y.id === id);
    const passaADizer = !!x && documentoTemCnpj(t) && !documentoTemCnpj(x.tipo);
    mudar(id, passaADizer && x ? { tipo: t, nf: { ...x.nf, tomador: tomadorPadrao ?? x.nf.tomador } } : { tipo: t });
  }
  // A regional decide o CNPJ tomador sugerido: os documentos acompanham.
  React.useEffect(() => {
    if (!tomadorPadrao) return;
    setAnexos((a) => a.map((x) => (documentoTemCnpj(x.tipo) && !x.salvo && !x.leitura?.campos.includes("tomador") ? { ...x, nf: { ...x.nf, tomador: tomadorPadrao } } : x)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tomadorPadrao]);

  // ---- O documento ao lado (como no Faturar) -----------------------------------
  const [vendo, setVendo] = React.useState<string | null>(null);
  const [soODocumento, setSoODocumento] = React.useState(false);
  const jaAbertos = React.useRef(new Set<string>());
  React.useEffect(() => {
    // O primeiro PDF que termina de subir abre ao lado, como a nota no Faturar.
    const novo = itensDaLista(anexos)
      .slice()
      .reverse()
      .find((x) => x.status === "ok" && x.mime === "application/pdf" && !anexos.find((a) => a.id === x.id)?.salvo && !jaAbertos.current.has(x.id));
    if (novo && !vendo) {
      jaAbertos.current.add(novo.id);
      setVendo(novo.id);
    }
    if (vendo && !anexos.some((a) => a.id === vendo)) setVendo(null);
  }, [anexos, vendo]);
  // Sem escolha à mão, a NF tem preferência: o tipo só se sabe depois da leitura.
  const vendoAMao = React.useRef(false);
  React.useEffect(() => {
    if (vendoAMao.current || !vendo) return;
    const atual = anexos.find((a) => a.id === vendo);
    const nf = anexos.find((a) => a.status === "ok" && a.tipo === "nota_fiscal" && a.mime === "application/pdf");
    if (nf && atual && atual.tipo !== "nota_fiscal") setVendo(nf.id);
  }, [anexos, vendo]);
  React.useEffect(() => onComDocumento(Boolean(vendo)), [vendo, onComDocumento]);
  React.useEffect(() => () => onComDocumento(false), [onComDocumento]);

  // ---- O fiscal: só a retenção, e só quando há (decisão 271, ponto 5, como na PP) ----
  // O avulso não gera crédito de PIS/COFINS (Tiago, 23/11/2026; regra de 02/10:
  // o crédito vem só de custo de job): só a retenção o leva ao fiscal.
  const [regime, setRegime] = React.useState<RegimeTributarioFornecedor | null>(null);
  React.useEffect(() => {
    setRegime(null);
    if (!fornecedorId) return;
    let vivo = true;
    regimeDoFornecedorDoAvulso(fornecedorId).then((r) => vivo && r.ok && setRegime(r.regime));
    return () => {
      vivo = false;
    };
  }, [fornecedorId]);
  const [retem, setRetem] = React.useState(false);
  const [aliquotas, setAliquotas] = React.useState<Partial<Record<ImpostoRetido, number | null>>>({});
  /** Os impostos que vieram da leitura da NF (selo IA até alguém mexer). */
  const [aliquotasDaIA, setAliquotasDaIA] = React.useState<ImpostoRetido[]>([]);
  const retencaoTocada = React.useRef(false);
  const base = r2(nfs.reduce((s, a) => s + parteDaNf(a.nf), 0));
  const travaDaRetencao = ehCartao ? "No cartão, sem retenção na fonte (como na baixa)." : retencaoDoRegime(regime) === "nenhuma" ? "MEI: sem retenção na fonte." : null;
  const comRetencao = retem && !travaDaRetencao && nfs.length > 0;
  const aliquotasValidas: Partial<Record<ImpostoRetido, number>> = {};
  if (comRetencao)
    for (const { imposto } of IMPOSTOS_RETIDOS) {
      const a = aliquotas[imposto];
      if (a && a > 0 && !travaDoRegime(regime, imposto)) aliquotasValidas[imposto] = a;
    }
  const retido = valoresRetidos(base, aliquotasValidas);
  const liquido = r2((valor ?? 0) - retido.total);
  const tomadorDaPrimeira = nfs[0]?.nf.tomador || tomadorPadrao || "";
  const pagamento = ehCartao ? dataCompra : dataPrevista;
  // A leitura da NF traz as retenções destacadas na nota: o bloco abre sozinho,
  // já preenchido. Sem a alíquota escrita na nota, sai do valor retido sobre
  // o total dela.
  const lidasDaNf = (() => {
    for (const a of nfs) {
      if (a.leitura?.estado !== "lido") continue;
      const r = (a.leitura.retencoes ?? [])
        .map((x: RetencaoLidaDaNf) => ({
          imposto: x.imposto,
          aliquota: x.aliquota ?? (a.nf.valor > 0 ? Math.round((x.valor / a.nf.valor) * 1000000) / 10000 : 0),
        }))
        .filter((x) => x.aliquota > 0 && x.aliquota < 100);
      if (r.length) return { numero: a.nf.numero, retencoes: r };
    }
    return null;
  })();
  // Na edição, as retenções já decididas no lançamento.
  React.useEffect(() => {
    if (!ctx || !conta || ctx.retencoes.length === 0) return;
    const al: Partial<Record<ImpostoRetido, number>> = {};
    for (const r of ctx.retencoes) al[r.imposto] = r.aliquota;
    retencaoTocada.current = true;
    setAliquotas(al);
    setRetem(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx]);
  const chaveDaLeitura = lidasDaNf ? JSON.stringify(lidasDaNf) : "";
  React.useEffect(() => {
    if (!lidasDaNf || retencaoTocada.current || retem) return;
    const al: Partial<Record<ImpostoRetido, number>> = {};
    for (const r of lidasDaNf.retencoes) al[r.imposto] = r.aliquota;
    setAliquotas(al);
    setAliquotasDaIA(Object.keys(al) as ImpostoRetido[]);
    setRetem(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveDaLeitura]);
  function ligarRetencao(v: boolean) {
    retencaoTocada.current = true;
    setRetem(v);
    if (v && ctx && Object.keys(aliquotas).length === 0)
      setAliquotas(retencoesPadrao(regime === "simples" || regime === "mei" ? regime : null, parametrosDeRetencao(ctx.cadastro, hoje)));
  }

  // ---- Validação e envio ---------------------------------------------------------
  const [erro, setErro] = React.useState<string | null>(null);
  const [pendente, startTransition] = React.useTransition();
  const acaoRef = React.useRef<"criar" | "criar_e_baixar">("criar");
  const ofereceBaixaDireta = props.mode === "criar" && typeof props.onCriadaParaBaixa === "function";

  function faltaNosDocumentos(): string | null {
    if (subindo) return "Aguarde os arquivos terminarem de subir.";
    const semTipo = prontos.find((a) => !a.tipo);
    if (semTipo) return `Escolha o tipo de “${semTipo.nome}”.`;
    if (nfs.length > 0 && !fornecedorId) return "Com NF, escolha o fornecedor: a nota entra no cadastro pelo fornecedor e pelo número.";
    const incompleta = nfs.find((a) => !a.nf.numero.trim() || !a.nf.emissao || !(a.nf.valor > 0) || !a.nf.tomador);
    if (incompleta) return `Complete a NF de “${incompleta.nome}”: número, emissão, valor e CNPJ tomador.`;
    const chaves = nfs.map((a) => chaveDoNumeroDaNf(a.nf.numero));
    if (chaves.some((c, i) => c !== null && chaves.indexOf(c) !== i)) return "A mesma NF aparece duas vezes nesta conta.";
    const soma = r2(nfs.reduce((t, a) => t + parteDaNf(a.nf), 0));
    if ((valor ?? 0) > 0 && soma > (valor ?? 0) + 0.004) return `As NFs somam ${brl(soma)} nesta conta, mais que o valor dela (${brl(valor ?? 0)}).`;
    for (const a of nfs) {
      const ex = notaExistenteDe(existentes, a.nf.numero);
      if (!ex || ex.pps.length === 0) continue;
      const sobra = sobraDaNota(ex, a.nf.valor > 0 ? a.nf.valor : ex.valor);
      const usos = ex.pps.map((o) => o.codigo).join(", ");
      if (sobra <= 0.004) return `A NF ${ex.numero} já está inteira em ${usos}. Não dá para usá-la de novo.`;
      if (parteDaNf(a.nf) > sobra + 0.004) return `Da NF ${ex.numero} sobram ${brl(sobra)} (o resto está em ${usos}). Ajuste o valor nesta conta.`;
    }
    return null;
  }

  function salvar() {
    setErro(null);
    if (!descricao.trim()) return setErro("Escreva a descrição.");
    if (!(valor && valor > 0)) return setErro("Informe o valor.");
    if (!ehCartao && !dataPrevista) return setErro("Escolha a data prevista de pagamento.");
    if (ehCartao && !cartaoId) return setErro("Escolha o cartão.");
    if (!empresaId) return setErro("Escolha a empresa.");
    if (!ehNotas && !regionalSel) return setErro("Escolha a regional: uma delas ou Todas (TD).");
    if (!tipoId || !subtipoId) return setErro("Escolha o tipo e o subtipo do plano de contas.");
    if (prontos.some((x) => !x.tipo)) setFaltouTipo(true);
    const falta = faltaNosDocumentos();
    if (falta) return setErro(falta);

    const input = {
      empresa_id: empresaId,
      descricao: descricao.trim(),
      valor: String(valor),
      natureza: "saida" as const,
      data_prevista_pagamento: ehCartao ? null : dataPrevista || null,
      data_compra: ehCartao ? dataCompra || null : null,
      parcelas: ehCartao ? Number(parcelas) || 1 : 1,
      estorno_de_avulsa_id: null,
      fornecedor_id: fornecedorId,
      cliente_id: clienteId === "__none__" ? null : clienteId,
      plano_conta_tipo_id: tipoId,
      plano_conta_subtipo_id: subtipoId,
      forma_pagamento: forma,
      cartao_credito_id: cartaoId,
      // A regional: "td", uma regional, ou "manter" o rateio antigo.
      regional: ehNotas ? null : regionalSel === LEGADO ? "manter" : regionalSel,
      rateio: regionalSel === LEGADO ? rateioInicial : [],
      sem_rateio: ehNotas,
      anexos: prontos.map(paraEnvio),
      retencoes: retencoesParaRegistrar(comRetencao, aliquotasValidas, retido.porImposto, base),
    };
    startTransition(async () => {
      const res = conta ? await editarContaAvulsa(conta.id, input) : await criarContaAvulsa(input);
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      fechar();
      if (props.mode === "criar" && acaoRef.current === "criar_e_baixar" && res.id) props.onCriadaParaBaixa?.(res.id);
      acaoRef.current = "criar";
      router.refresh();
    });
  }

  // ---- Blocos ----------------------------------------------------------------
  const lerVideo = (id: string) => {
    vendoAMao.current = true;
    setVendo(id);
  };
  const s1 = (
    <Secao n={1} titulo="O que se paga">
      <div className="grid grid-cols-2 items-start gap-x-5 gap-y-3.5">
        <Campo rotulo="Descrição" obrigatorio htmlFor="av-descricao" className="col-span-2">
          <Textarea
            id="av-descricao"
            rows={2}
            maxLength={500}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex.: Honorários da contabilidade de novembro"
          />
        </Campo>
        <Campo
          rotulo="Fornecedor"
          obrigatorio={temNf}
          htmlFor="av-fornecedor"
          ajuda={temNf ? "Com NF, obrigatório: a nota entra no cadastro pelo fornecedor e pelo número." : "Opcional sem NF."}
        >
          <CampoFornecedor
            id="av-fornecedor"
            value={fornecedorId}
            onChange={(v) => setFornecedorId(v)}
            fornecedores={props.fornecedores}
            contexto="avulsa"
            placeholder="Busque pelo nome ou CNPJ"
          />
        </Campo>
        <div className="min-w-0 space-y-1.5">
          {verCliente ? (
            <Campo rotulo="Cliente (opcional)" htmlFor="av-cliente">
              <Combobox
                id="av-cliente"
                value={clienteId}
                onChange={(v) => setClienteId(v ?? "__none__")}
                placeholder="Nenhum"
                items={[{ value: "__none__", label: "Nenhum" }, ...props.clientes.map((c) => ({ value: c.id, label: c.nome }))]}
              />
            </Campo>
          ) : (
            <button type="button" onClick={() => setVerCliente(true)} className="mt-7 text-xs font-medium text-muted-foreground hover:text-california-red hover:underline">
              + Ligar a um cliente (opcional)
            </button>
          )}
        </div>
      </div>
    </Secao>
  );

  const s2 = (
    <Secao n={2} titulo="Quanto e quando">
      <div className="grid grid-cols-2 items-start gap-x-5 gap-y-3.5">
        <Campo rotulo="Valor" obrigatorio htmlFor="av-valor" ajuda={ehCartao ? "O total da compra: as parcelas dividem." : undefined}>
          <MoneyInput id="av-valor" value={valor} onValueChange={(v) => setValor(v)} />
        </Campo>
        {ehCartao ? (
          <Campo rotulo="Data da compra" obrigatorio htmlFor="av-compra" ajuda="É ela que escolhe a fatura.">
            <input
              id="av-compra"
              type="date"
              value={dataCompra}
              onChange={(e) => setDataCompra(e.target.value)}
              className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm outline-none focus:border-california-red"
            />
          </Campo>
        ) : (
          <Campo rotulo="Data prevista de pagamento" obrigatorio>
            <DatePicker
              name="av_data_prevista"
              defaultValue={dataPrevista || undefined}
              placeholder="Selecione a data"
              onDateChange={(d) => setDataPrevista(d ? iso(d) : "")}
            />
          </Campo>
        )}
        <div className="col-span-2">
          <FormaPagamentoField
            cartoes={props.cartoes ?? []}
            value={{ forma_pagamento: forma, cartao_credito_id: cartaoId }}
            onChange={(v) => {
              setForma(v.forma_pagamento);
              setCartaoId(v.cartao_credito_id);
              if (v.forma_pagamento === "cartao_credito") setDataPrevista("");
            }}
          />
        </div>
        {ehCartao && (
          <Campo rotulo="Parcelas" htmlFor="av-parcelas">
            <Combobox
              id="av-parcelas"
              items={Array.from({ length: 24 }, (_, i) => i + 1).map((n) => ({
                value: String(n),
                label: (n === 1 ? "À vista" : `${n}x`) + (n > 1 && (valor ?? 0) > 0 ? ` de ${brl((valor ?? 0) / n)}` : ""),
              }))}
              value={parcelas}
              onChange={(v) => setParcelas(v ?? "1")}
              placeholder="À vista"
              buscaPlaceholder="Escreva o número de parcelas"
              className={COMBOBOX_COMO_SELECT}
            />
          </Campo>
        )}
      </div>
    </Secao>
  );

  const valoresTd = tdDaEmpresa ? valoresDoRateio(tdDaEmpresa.partes.map((p) => ({ percentual: p.percentual, nome: p.nome })), valor ?? 0) : [];
  const s3 = (
    <Secao n={3} titulo="Onde entra no resultado">
      <div className="grid grid-cols-2 items-start gap-x-5 gap-y-3.5">
        <Campo rotulo="Empresa" obrigatorio htmlFor="av-empresa" ajuda={isEditar ? "A empresa não muda depois de criada." : undefined}>
          <Select value={empresaId || undefined} onValueChange={trocarEmpresa} disabled={isEditar}>
            <SelectTrigger id="av-empresa">
              <SelectValue placeholder="Selecione a empresa" />
            </SelectTrigger>
            <SelectContent>
              {props.empresas.map((e) => (
                <SelectItem key={e.id} value={e.id}>
                  {e.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Campo>
        <Campo rotulo="Regional" obrigatorio={!ehNotas} htmlFor="av-regional">
          {ehNotas ? (
            <div className="flex h-10 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 text-sm">
              <Lock className="h-3.5 w-3.5 text-muted-foreground" />
              Todas (TD), como na planilha
            </div>
          ) : (
            <Select value={regionalSel || undefined} onValueChange={setRegionalSel} disabled={!empresaId}>
              <SelectTrigger id="av-regional">
                <SelectValue placeholder={empresaId ? "Selecione a regional" : "Escolha a empresa primeiro"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TD} disabled={!tdDaEmpresa}>
                  Todas (TD, pelo rateio){!tdDaEmpresa && ctx ? " · sem tabela" : ""}
                </SelectItem>
                {regionaisDaEmpresa.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.nome}
                  </SelectItem>
                ))}
                {regionalSel === LEGADO && <SelectItem value={LEGADO}>Rateio antigo (manter)</SelectItem>}
              </SelectContent>
            </Select>
          )}
        </Campo>
        {!ehNotas && regionalSel === TD && tdDaEmpresa && (
          <div className="col-span-2 rounded-xl border border-border bg-muted/30 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Rateio da empresa · tabela {tdDaEmpresa.ano}
              <Dica texto="A mesma tabela dos colaboradores com “Usar rateio da empresa” no RH e das recorrências em TD. Muda em Admin › Rateios regionais. A diferença do centavo fica na regional de maior percentual." />
            </div>
            <div className="mt-1.5 grid grid-cols-4 gap-2">
              {tdDaEmpresa.partes.map((p, i) => (
                <div key={p.regional_id} className="rounded-lg bg-white px-2.5 py-1.5 text-[12px] shadow-sm ring-1 ring-border">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{p.nome}</span>
                    <span className="text-muted-foreground tabular-nums">{p.percentual.toLocaleString("pt-BR")}%</span>
                  </div>
                  <div className="font-mono text-[11.5px] tabular-nums text-foreground/80">{(valor ?? 0) > 0 ? brl(valoresTd[i] ?? 0) : "—"}</div>
                </div>
              ))}
            </div>
          </div>
        )}
        {!ehNotas && empresaId && ctx && !tdDaEmpresa && (
          <p className="col-span-2 -mt-1 text-[11.5px] text-muted-foreground">Esta empresa não tem tabela de rateio (Admin › Rateios regionais): o TD fica desligado.</p>
        )}
        {regionalSel === LEGADO && (
          <p className="col-span-2 -mt-1 rounded-lg bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900">
            Rateio de antes desta regra:{" "}
            {rateioInicial.map((r) => `${props.regionais.find((x) => x.id === r.regional_id)?.nome ?? "—"} ${r.percentual.toLocaleString("pt-BR")}%`).join(" · ")}. Fica como
            está até escolher uma regional ou o TD.
          </p>
        )}
        <Campo rotulo="Tipo" obrigatorio htmlFor="av-tipo">
          <Combobox
            id="av-tipo"
            items={tiposAtivos.map((t) => ({ value: t.id, label: `${t.codigo} — ${t.nome}` }))}
            value={tipoId || null}
            onChange={(v) => {
              setTipoId(v ?? "");
              setSubtipoId("");
            }}
            placeholder="Selecione o tipo"
            buscaPlaceholder="Escreva o código ou o nome"
            className={COMBOBOX_COMO_SELECT}
          />
        </Campo>
        <Campo rotulo="Subtipo" obrigatorio htmlFor="av-subtipo">
          <Combobox
            id="av-subtipo"
            items={subtiposDoTipo.map((s) => ({ value: s.id, label: s.nome }))}
            value={subtipoId || null}
            onChange={(v) => setSubtipoId(v ?? "")}
            disabled={!tipoId}
            placeholder={tipoId ? "Selecione o subtipo" : "Escolha o tipo primeiro"}
            buscaPlaceholder="Escreva o nome do subtipo"
            className={COMBOBOX_COMO_SELECT}
          />
        </Campo>
      </div>
    </Secao>
  );

  function camposDaNf(id: string) {
    const x = anexos.find((y) => y.id === id);
    if (!x || !ctx) return null;
    return (
      <NfDoAnexo
        nf={x.nf}
        onMudar={(parte) => mudarNf(id, parte)}
        faltas={[]}
        idBase={`av-nf-${id}`}
        tomadores={ctx.tomadores}
        tomadorEsperado={tomadorPadrao}
        empresaNome={nomeDoTomador}
        existente={notaExistenteDe(existentes, x.nf.numero)}
        valorPP={valor ?? 0}
        leitura={x.leitura}
      />
    );
  }
  function cnpjDoDocumento(id: string) {
    const x = anexos.find((y) => y.id === id);
    if (!x || !ctx) return null;
    return (
      <CnpjDoDocumento
        valor={x.nf.tomador}
        onChange={(v) => mudarNf(id, { tomador: v })}
        tomadores={ctx.tomadores}
        tomadorEsperado={tomadorPadrao}
        empresaNome={nomeDoTomador}
        idBase={`av-doc-${id}`}
        lidoPelaIA={x.leitura?.estado === "lido" && x.leitura.campos.includes("tomador")}
      />
    );
  }
  // ---- O que a NF leva: o cadastro de notas e, quando há, a retenção ----
  const cad = ctx?.cadastro ?? null;
  const guiasFederais = cad && tomadorDaPrimeira && pagamento ? vencimentoDasGuiasFederais(cad, tomadorDaPrimeira, pagamento) : null;
  const guiaIss = cad && tomadorDaPrimeira && nfs[0]?.nf.emissao ? guiaDoIssRetido(cad, tomadorDaPrimeira, nfs[0].nf.emissao) : null;
  const guias: Array<{ nome: string; valor: number; vence: string | null }> = [];
  if (retido.darf5952 > 0) guias.push({ nome: "DARF 5952 · PIS/COFINS/CSLL", valor: retido.darf5952, vence: guiasFederais?.data ?? null });
  if (retido.darf1708 > 0) guias.push({ nome: "DARF 1708 · IRRF", valor: retido.darf1708, vence: guiasFederais?.data ?? null });
  if (retido.iss > 0) guias.push({ nome: `ISS retido · ${guiaIss?.municipio ?? "município do tomador"}`, valor: retido.iss, vence: guiaIss?.vencimento.data ?? null });
  const numerosNovos = nfs.filter((a) => a.nf.numero.trim() && !notaExistenteDe(existentes, a.nf.numero)).map((a) => a.nf.numero.trim());
  const daPropriaConta = conta ? nfs.filter((a) => { const ex = notaExistenteDe(existentes, a.nf.numero); return ex && ex.pps.length === 0; }).map((a) => a.nf.numero) : [];

  const s4 = (
    <Secao n={4} titulo="Documentos">
      <p className="-mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
        A NF, o boleto, a fatura ou o recibo da conta. Cada arquivo tem o tipo, e o PDF é lido pela IA ao subir{" "}
        <Sparkles className="inline h-3 w-3 text-violet-600" />. Na NF: número, emissão, valor, CNPJ tomador e as retenções que ela destaca.
      </p>
      <ZonaDeAnexos id="av-arquivos" pronto={ctx !== null} onArquivos={subir} />
      {avisoDosAnexos && <p className="text-[11.5px] font-semibold text-california-red">{avisoDosAnexos}</p>}
      <TextosDoDocumentoDaNf.Provider value={TEXTOS_DA_AVULSA}>
        <ListaDeAnexos
          itens={itensDaLista(anexos)}
          onTipo={mudarTipoDoAnexo}
          onNumero={(id, numero) => mudar(id, { numero })}
          onRemover={remover}
          onVer={lerVideo}
          tipoInvalido={(id) => faltouTipo && !anexos.find((x) => x.id === id)?.tipo}
          renderNf={camposDaNf}
          renderCnpj={cnpjDoDocumento}
        />
        <ResumoDasNfs valores={nfs.map((x) => parteDaNf(x.nf))} valorPP={valor ?? 0} />
      </TextosDoDocumentoDaNf.Provider>
      {nfs.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-[12px] leading-snug">
          {numerosNovos.length > 0 && (
            <p className="flex items-start gap-2">
              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-700" />
              <span>
                {numerosNovos.length === 1 ? `A NF ${numerosNovos[0]} entra` : `As NFs ${numerosNovos.join(", ")} entram`} no cadastro de notas, em{" "}
                <b className="font-semibold">Notas Fiscais › Tomadas</b>, com a origem AV.
              </span>
            </p>
          )}
          {daPropriaConta.length > 0 && (
            <p className="flex items-start gap-2">
              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-700" />
              <span>
                A NF {daPropriaConta.join(", ")} já está no cadastro de notas, registrada por esta conta.
              </span>
            </p>
          )}
          {!comRetencao && (
            <p className="flex items-center gap-2 text-muted-foreground">
              {travaDaRetencao ? (
                <>
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  {travaDaRetencao}
                </>
              ) : (
                <>
                  <span>Sem retenção na fonte.</span>
                  <button type="button" onClick={() => ligarRetencao(true)} className="inline-flex items-center gap-1 font-semibold text-california-red hover:underline">
                    <Plus className="h-3.5 w-3.5" />A NF tem retenção
                  </button>
                </>
              )}
            </p>
          )}
        </div>
      )}
    </Secao>
  );

  // A retenção: só aparece quando há (a NF destaca, ou o financeiro liga).
  const s5 = comRetencao ? (
    <Secao
      n={5}
      titulo="Retenções na fonte"
      extra={
        <button type="button" onClick={() => ligarRetencao(false)} className="ml-auto text-xs font-medium text-muted-foreground hover:text-california-red hover:underline">
          Sem retenção
        </button>
      }
    >
      {(aliquotasDaIA.length > 0 || regime === "simples") && (
        <div className="-mt-1 space-y-0.5 text-[11.5px] text-muted-foreground">
          {aliquotasDaIA.length > 0 && <p>Destacadas na NF {lidasDaNf?.numero}, lidas pela IA: confira com a nota ao lado. Só valem para serviço.</p>}
          {regime === "simples" && <p>Optante do Simples: só o ISS pode ser retido.</p>}
        </div>
      )}
      <div className="grid grid-cols-5 gap-2">
        {IMPOSTOS_RETIDOS.map(({ imposto }) => {
          const trava = travaDoRegime(regime, imposto);
          return (
            <div key={imposto} className={cn("rounded-lg border border-border px-2.5 py-2", trava ? "bg-muted/40" : "bg-white")}>
              <div className="flex h-4 items-center justify-between text-[11px] font-semibold">
                {imposto}
                {trava ? <Lock className="h-3 w-3 text-muted-foreground" /> : aliquotasDaIA.includes(imposto) ? <SeloIA /> : null}
              </div>
              <div className="mt-1.5 flex items-center gap-1">
                <Input
                  aria-label={`Alíquota de ${imposto}`}
                  disabled={Boolean(trava)}
                  inputMode="decimal"
                  value={aliquotas[imposto] == null ? "" : String(aliquotas[imposto]).replace(".", ",")}
                  onChange={(e) => {
                    const t = e.target.value.replace(/[^\d,]/g, "");
                    const n = t ? Number(t.replace(",", ".")) : null;
                    setAliquotas((x) => ({ ...x, [imposto]: n }));
                    setAliquotasDaIA((x) => x.filter((i) => i !== imposto));
                  }}
                  className="h-7 px-1.5 text-right text-[12px]"
                />
                <span className="text-[12px] text-muted-foreground">%</span>
              </div>
              <div className="mt-1 text-right font-mono text-[11.5px] tabular-nums">{retido.porImposto[imposto] ? brl(retido.porImposto[imposto]!) : "—"}</div>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-[1fr_200px] gap-4">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            Guias que geram
            <Dica texto="As DARF entram na Apuração do mês do pagamento, pelo CNPJ tomador da NF; a guia do ISS retido, no mês da emissão, no município do tomador." />
          </p>
          {guias.length === 0 ? (
            <p className="text-[12px] text-muted-foreground">Informe as alíquotas.</p>
          ) : (
            <table className="w-full table-fixed text-[12px] tabular-nums">
              <colgroup>
                <col />
                <col className="w-[96px]" />
                <col className="w-[86px]" />
              </colgroup>
              <tbody>
                {guias.map((gu) => (
                  <tr key={gu.nome} className="border-t border-border/60">
                    <td className="py-1 pr-1">{gu.nome}</td>
                    <td className="py-1 text-right font-mono">{brl(gu.valor)}</td>
                    <td className="py-1 text-right text-muted-foreground">vence {gu.vence ? dataBr(gu.vence).slice(0, 5) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="space-y-1 rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-[12.5px]">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Retido</span>
            <span className="font-mono tabular-nums">{brl(retido.total)}</span>
          </div>
          <div className="flex justify-between font-semibold">
            <span>Título paga</span>
            {/* Sem o valor da conta ainda, o líquido não existe: traço, não negativo. */}
            {valor != null && valor > 0 ? (
              <span className="font-mono tabular-nums text-emerald-800">{brl(liquido)}</span>
            ) : (
              <span className="font-normal text-muted-foreground">—</span>
            )}
          </div>
        </div>
      </div>
    </Secao>
  ) : null;

  // ---- O documento aberto ao lado ------------------------------------------------
  const aberto = vendo ? anexos.find((a) => a.id === vendo) ?? null : null;
  const [urlDoAberto, setUrlDoAberto] = React.useState<string | null>(null);
  React.useEffect(() => {
    let vivo = true;
    let criada: string | null = null;
    setUrlDoAberto(null);
    if (!aberto) return;
    if (aberto.file) {
      criada = URL.createObjectURL(aberto.file);
      setUrlDoAberto(criada);
    } else if (aberto.salvo) {
      signedUrlAnexoAvulsa(aberto.id).then((r) => vivo && r.ok && setUrlDoAberto(r.url));
    }
    return () => {
      vivo = false;
      if (criada) URL.revokeObjectURL(criada);
    };
  }, [aberto?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const outrosAbertos = prontos.filter((a) => a.id !== vendo);

  const titulo = conta ? `Editar conta avulsa ${conta.codigo ?? ""}` : "Nova conta avulsa";
  const subtitulo = conta
    ? "O mesmo formulário da criação. A empresa não muda depois de criada."
    : "Conta a pagar sem PP nem job: nasce aprovada em Títulos a Pagar.";

  return (
    <>
      {aberto && (
        <div className="grid min-h-0 min-w-0 flex-1 duration-300 animate-in fade-in-0 slide-in-from-left-4">
          <PainelDocumento
            icone={<FileText className="h-4 w-4 text-violet-700" />}
            titulo={aberto.tipo ? (aberto.tipo === "nota_fiscal" ? "Nota fiscal" : aberto.tipo === "boleto" ? "Boleto" : "Documento") : "Documento"}
            legenda={aberto.nome}
            extra={
              <span className="ml-1 flex items-center gap-1">
                {outrosAbertos.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => lerVideo(o.id)}
                    className="max-w-[160px] truncate rounded-md border border-border px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-california-red"
                    title={o.nome}
                  >
                    {o.nome}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setVendo(null)}
                  className="rounded-md border border-border px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-california-red"
                >
                  Fechar
                </button>
              </span>
            }
            oculto={false}
            url={urlDoAberto}
            nomeArquivo={aberto.nome}
            expandido={soODocumento}
            onExpandir={() => setSoODocumento((v) => !v)}
            onErro={setErro}
            semBaixar
          >
            {urlDoAberto ? (
              aberto.mime.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urlDoAberto} alt={aberto.nome} className="h-full w-full object-contain" />
              ) : (
                <iframe src={enderecoParaVisualizar(urlDoAberto)} title={aberto.nome} className="h-full w-full border-0" />
              )
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Abrindo o documento…</div>
            )}
          </PainelDocumento>
        </div>
      )}
      <div
        className={cn(
          "flex min-h-0 max-w-full shrink-0 flex-col overflow-hidden rounded-2xl bg-card",
          // Na janela estreita o documento não some: o formulário cede até 62%.
          aberto ? "w-[880px] max-w-[62%]" : "w-full border border-border shadow-elevated",
          aberto && soODocumento && "hidden",
        )}
      >
        <DialogHeader className="border-b border-border px-5 pb-3.5 pt-5">
          <DialogTitle className="flex w-fit flex-wrap items-center gap-2.5">
            <Receipt className="h-4.5 w-4.5 shrink-0 text-california-red" />
            {titulo}
            {preCartao && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700">
                <CreditCard className="h-3 w-3" /> No cartão
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">{subtitulo}</DialogDescription>
          {inicial && (
            <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[12px] text-blue-800">
              Da linha do extrato: a descrição, o valor e a data já vêm dela.
            </div>
          )}
        </DialogHeader>
        <div className="flex min-h-0 flex-1">
          <div
            className={cn(
              "min-h-0 min-w-0 flex-1 divide-y divide-border overflow-y-auto px-5 [&>*]:py-4",
              "[&_.h-11]:h-9 [&_.h-10]:h-9 [&_.text-sm]:text-[13px] [&_label.text-sm]:text-[12.5px] [&_.min-h-\[80px\]]:min-h-[60px]",
            )}
          >
            {s1}
            {s2}
            {s3}
            {s4}
            {s5}
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-border px-5 py-3">
          {(erro ?? erroDoContexto) && (
            <div className="flex items-start gap-2 rounded-lg border border-california-red/35 bg-california-red/[0.06] px-3 py-2.5 text-[12.5px] text-california-red">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{erro ?? erroDoContexto}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11.5px] text-muted-foreground text-pretty">
              {ofereceBaixaDireta ? (
                <>
                  <strong className="font-semibold text-foreground">Criar</strong> lança a previsão em Títulos a Pagar.{" "}
                  <strong className="font-semibold text-foreground">Criar e dar baixa</strong> registra o pagamento agora e envia para a conciliação.
                </>
              ) : null}
            </p>
            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={fechar}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                Cancelar
              </button>
              {conta ? (
                <button
                  type="button"
                  onClick={salvar}
                  disabled={pendente || subindo}
                  className="rounded-lg bg-california-red px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-california-red/90 disabled:opacity-50"
                >
                  {pendente ? "Salvando..." : "Salvar"}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      acaoRef.current = "criar";
                      salvar();
                    }}
                    disabled={pendente || subindo}
                    className={
                      ofereceBaixaDireta
                        ? "inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                        : "rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
                    }
                  >
                    {ofereceBaixaDireta && <CalendarPlus className="h-4 w-4" />}
                    {pendente && acaoRef.current === "criar" ? "Criando..." : "Criar"}
                  </button>
                  {ofereceBaixaDireta && (
                    <button
                      type="button"
                      onClick={() => {
                        acaoRef.current = "criar_e_baixar";
                        salvar();
                      }}
                      disabled={pendente || subindo}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <CreditCard className="h-4 w-4" />
                      {pendente && acaoRef.current === "criar_e_baixar" ? "Criando..." : "Criar e dar baixa"}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      <button type="button" onClick={fechar} aria-label="Fechar" className="sr-only">
        <X />
      </button>
    </>
  );
}

/** O anexo no formato da Server Action: na NF, os quatro dados e a parte desta conta. */
function paraEnvio(a: AnexoEmEdicao) {
  const ehNf = a.tipo === "nota_fiscal";
  const numero = (ehNf ? a.nf.numero : a.numero ?? "").trim() || null;
  return {
    id: a.salvo ? a.id : null,
    path: a.path,
    nome: a.nome,
    tamanho: a.tamanhoBytes,
    mimetype: a.mime as PPAnexoMimetype,
    documento_tipo: a.tipo,
    documento_numero: a.tipo ? numero : null,
    nf_data_emissao: ehNf ? a.nf.emissao || null : null,
    nf_valor: ehNf && a.nf.valor > 0 ? a.nf.valor : null,
    nf_tomador_estabelecimento_id: documentoTemCnpj(a.tipo) ? a.nf.tomador || null : null,
    nf_valor_na_conta: ehNf && a.nf.cobreOutra && a.nf.valorNaPP > 0 ? a.nf.valorNaPP : null,
  };
}
