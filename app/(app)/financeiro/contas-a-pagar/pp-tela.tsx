"use client";

/**
 * A tela da PP no financeiro (10/09/2026).
 *
 * Substitui o par drawer + "Visualizar documentos". Clicar na linha abre
 * direto aqui, para QUALQUER status: o pedido em PDF, o documento que a
 * produção anexou, e o dossiê da PP na coluna da direita. A decisão
 * acontece onde estão as provas — antes, o financeiro decidia numa tela e
 * conferia em outra.
 *
 * Desenho fechado com o Tiago depois de três rodadas. O que ele derrubou
 * pelo caminho, e que não deve voltar:
 *
 * • **drawer + pop-up** — o pop-up repetia fornecedor, valor e vencimento,
 *   e virava um segundo drawer. A redundância mudava de lugar em vez de
 *   acabar. Com uma tela só, não há o que duplicar.
 * • **obrigar a passar pela conferência** — obriga a ABRIR a tela, não a
 *   LER o documento. Trava que não trava, e atrapalha todo dia.
 *
 * ⚠️ Camada e cliques: esta tela é montada pelo `FullscreenContent`, que
 * passa pelo portal do Radix. `<div class="fixed">` solta aqui vira
 * decoração — o modal põe `pointer-events: none` no `<body>` e devolve
 * `auto` só ao layer dele. E o `z` é explícito: 55 aqui, 60 nos diálogos
 * que esta tela abre. Ver `components/ui/dialog.tsx`.
 *
 * Módulo fiscal (02/10/2026): o desenho não muda. A tela passa a guardar a
 * NF do fornecedor em conferência — a coluna "Dados da PP" edita, ao lado
 * da nota, e o pop-up de aprovação usa (base das retenções e mês do
 * crédito de PIS/COFINS).
 *
 * Produção (08/10/2026): o "Visualizar" do "Ver PP" do job abre ESTA tela,
 * a mesma, em leitura (`somenteLeitura`) — pedido do Tiago: "visualização
 * exatamente igual à que já temos, utilize a mesma". Sai só o que é do
 * financeiro: o rodapé de aprovar, rejeitar e reprovar (e os pop-ups
 * deles), e a edição da NF na coluna da direita, que mostra os dados como
 * a produção informou ou o financeiro registrou.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  Download,
  FileText,
  Paperclip,
  Undo2,
  X,
} from "lucide-react";
import {
  Dialog,
  FullscreenContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import {
  PainelDocumento,
  VazioDoPainel as Vazio,
  baixarArquivo,
  enderecoParaVisualizar,
} from "@/components/documentos/painel-documento";
import { nomeDoArquivoDaPP } from "@/lib/nome-do-arquivo-da-pp";
import { cn, formatCurrency } from "@/lib/utils";
import { ppStatusLabel, situacaoDaVerba, verbaDeResponsavel, type PPStatus } from "@/lib/types";
import type { CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import type { PlanoContaTipo, PlanoContaSubtipo } from "@/lib/types";
import type { FiscalDaAprovacaoPP } from "@/lib/fiscal/aprovacao-da-pp";
import { nfInicial, type NfEmConferencia, type RegistroDaNota } from "@/lib/fiscal/nf-da-pp";
import type { PPRow } from "./pedidos-compra-list";
import { PPDossie, type AbaDossie, type EstabelecimentoDaNota } from "./pp-dossie";
import { AprovarPPDialog } from "./aprovar-pp-dialog";
import { AprovarPrestacaoDialog } from "./aprovar-prestacao-dialog";
import { ultimaCorrecaoDaNf, ultimoEnvioDaPP, ultimoEnvioDaPrestacao } from "@/lib/data/eventos-da-pp";
import {
  corrigirDocumentoPrestacao,
  reprovarPrestacaoVerba,
  signedUrlAnexoPrestacao,
} from "./prestacao-verba-actions";
import {
  aplicarCampos,
  camposDoDocumento,
  chaveDosCampos,
  somaComprovadaEmCentavos,
  soDigitos,
  type CamposDoDocumento,
} from "@/lib/calculos/prestacao-da-verba";
import { SituacaoVerbaChip } from "@/components/financeiro/situacao-verba-chip";
import { usePagoDasPPs } from "@/components/financeiro/pago-da-pp";
import { verbaPaga } from "@/lib/financeiro/diferenca-na-baixa";
import { rejeitarPedidoCompraFinanceiro } from "./actions";
import { ReverterAprovacaoDialog } from "./reverter-aprovacao-dialog";
import { desfazerRejeicaoPP } from "./actions-desfazer-rejeicao";
import { SeloDaPPAtrasadaNaTela } from "@/app/(app)/_pagamentos-atrasados/componentes";
import {
  signedUrlPdf,
  signedUrlAnexo,
} from "@/app/(app)/jobs/[jobId]/realizado/actions-pp";

/** Qual painel está sozinho na tela. `null` = os três juntos. */
type Expandido = "pp" | "anexo" | null;

/** O que só a tela do financeiro recebe: o que a aprovação usa. */
interface PropsDoFinanceiro {
  somenteLeitura?: false;
  tenantId: string;
  cartoes: CartaoOption[];
  tipos: PlanoContaTipo[];
  subtipos: PlanoContaSubtipo[];
  /** Módulo fiscal: cadastro de impostos, notas dos jobs e últimas retenções. */
  fiscal: FiscalDaAprovacaoPP;
  /** Aberta pela conciliação (08/12/2026): a data de pagamento já vem com a
   *  da linha do banco — o pagamento já aconteceu nesse dia. */
  dataDePagamentoSugerida?: string | null;
  /** Aberta pela conciliação: depois de aprovar, quem abriu fecha a tela e avisa. */
  onAprovadaNaConciliacao?: () => void;
}

/** A produção só lê: basta o CNPJ das notas (o tomador). */
interface PropsDaLeitura {
  somenteLeitura: true;
  estabelecimentos: EstabelecimentoDaNota[];
  /**
   * Decisão 241: aberta pelo olho do painel do item, a PP ocupa o espaço
   * livre à esquerda dele (esta é a largura do painel), sem os dados — o
   * painel ao lado já mostra a PP. O painel continua funcionando: o olho de
   * outra PP troca o documento aqui. Sem painel (aba PPs, Ver PP), tela
   * cheia.
   */
  aoLadoDoPainel?: number;
}

/** Fila de aprovação em lote (pedido do Tiago em 20/11/2026). Quando a
 *  lista passa estas props, a PP tela mostra uma faixa no topo com "PP X
 *  de N", avança sozinha pra próxima ao aprovar e expõe os botões
 *  "Pular essa" e "Sair da fila". Só o financeiro recebe, e só quando a
 *  lista iniciou o lote — a abertura solta (clique na linha) não entra. */
interface PropsDaFila {
  posicaoNaFila?: { atual: number; total: number } | null;
  /** Chamado quando a PP corrente foi aprovada e a lista deve ir para a
   *  próxima. A lista é quem troca `pp` e esvazia a fila ao fim. */
  onAvancarFila?: () => void;
  /** Fecha a PP corrente sem aprovar e abre a próxima da fila. */
  onPularDaFila?: () => void;
  /** Interrompe o lote mas mantém a PP corrente aberta. */
  onSairDaFila?: () => void;
}

export function PPTela(
  props: {
    pp: PPRow | null;
    open: boolean;
    onOpenChange: (aberto: boolean) => void;
  } & (PropsDoFinanceiro | PropsDaLeitura) &
    PropsDaFila,
) {
  const { pp, open, onOpenChange } = props;
  const posicaoNaFila = props.posicaoNaFila ?? null;
  const onAvancarFila = props.onAvancarFila;
  const onPularDaFila = props.onPularDaFila;
  const onSairDaFila = props.onSairDaFila;
  /** Null na leitura da produção: sem aprovação, rejeição nem reprovação. */
  const financeiro = props.somenteLeitura ? null : props;
  const aoLadoDoPainel = props.somenteLeitura ? (props.aoLadoDoPainel ?? null) : null;
  const estabelecimentos = props.somenteLeitura
    ? props.estabelecimentos
    : props.fiscal.cadastro.estabelecimentos;
  const router = useRouter();
  const [urlPdf, setUrlPdf] = React.useState<string | null>(null);
  const [urlAnexo, setUrlAnexo] = React.useState<string | null>(null);
  const [anexoAtivo, setAnexoAtivo] = React.useState(0);
  const [expandido, setExpandido] = React.useState<Expandido>(null);
  // Decisão 241: na leitura da produção a tela é do documento — os dados
  // abrem recolhidos, a um clique na calha.
  const [dossieAberto, setDossieAberto] = React.useState(!props.somenteLeitura);
  const [aba, setAba] = React.useState<AbaDossie>("dados");
  const [erro, setErro] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const [carregandoPdf, setCarregandoPdf] = React.useState(false);
  const [carregandoAnexo, setCarregandoAnexo] = React.useState(false);
  const [aprovarAberto, setAprovarAberto] = React.useState(false);
  const [askRejeitar, setAskRejeitar] = React.useState(false);
  const [motivo, setMotivo] = React.useState("");
  const [aprovarPrestacaoAberto, setAprovarPrestacaoAberto] = React.useState(false);
  const [askReprovar, setAskReprovar] = React.useState(false);
  // Reverter a aprovação da PP (decisão 253, no lugar do "Reprovar PP" da
  // 083): volta para avaliação ou rejeita, com motivo.
  const [revertendo, setRevertendo] = React.useState(false);
  // Desfazer a rejeição feita sem querer (decisão 365): volta para avaliação.
  const [askDesfazer, setAskDesfazer] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  // Módulo fiscal: as NFs do fornecedor em conferência, uma por anexo do
  // tipo NF (decisão 152). Moram aqui, e não no dossiê nem no pop-up,
  // porque os dois as usam: o dossiê edita, ao lado da nota; o pop-up tira
  // delas a base das retenções e o mês do crédito. Enquanto ninguém editou
  // vale o que está na PP (a nota do cadastro, ou o que a produção
  // informou); o `ppId` impede que as notas de uma PP apareçam na outra.
  const [nfsEditadas, setNfsEditadas] = React.useState<{
    ppId: string;
    porAnexo: Record<string, NfEmConferencia>;
  } | null>(null);
  // Decisão 189: os documentos da prestação que o financeiro corrigiu na
  // conferência. Cada correção grava na hora (ao sair do campo); o estado
  // aqui é o que a tela, os totais e o pop-up de aprovação mostram até a
  // lista ser relida — a linha que a lista passou não muda sozinha.
  const [prestacaoEditada, setPrestacaoEditada] = React.useState<{
    ppId: string;
    porDoc: Record<string, CamposDoDocumento>;
  } | null>(null);
  /** O que já está gravado, por documento — sair do campo sem mudar nada
   *  não vai ao servidor. */
  const gravadoPorDoc = React.useRef<Record<string, string>>({});
  const correcoesEmCurso = React.useRef(new Set<Promise<unknown>>());
  const corrigiuRef = React.useRef(false);

  const ppId = pp?.id ?? null;
  // Na verba com prestação, o painel do meio mostra os documentos da
  // prestação: a PP de verba não tem anexo próprio (decisão 081). Com as
  // correções do financeiro por cima (decisão 189).
  const correcoesDestaPP = prestacaoEditada?.ppId === pp?.id ? prestacaoEditada?.porDoc : undefined;
  // Decisão 216: a PP que foi sem NF na auditoria da Mídia System presta
  // contas da nota na mesma prestação.
  const documentosDaPrestacao =
    (pp?.verba_producao || pp?.sem_nf_na_auditoria) && pp.prestacao
      ? pp.prestacao.documentos.map((d) => aplicarCampos(d, correcoesDestaPP?.[d.id]))
      : null;
  const ehPrestacao = documentosDaPrestacao != null;
  const listaDocumentos = documentosDaPrestacao ?? pp?.anexos ?? [];
  const anexo = listaDocumentos[anexoAtivo] ?? null;
  const anexoId = anexo?.id ?? null;

  React.useEffect(() => {
    if (!open) return;
    setAnexoAtivo(0);
    setExpandido(null);
    setAba("dados");
    setErro(null);
    setMotivo("");
  }, [open, ppId]);

  // Fechar a tela descarta a NF que não foi aprovada: a próxima abertura
  // volta ao que está na PP. Zera ao FECHAR, e não ao abrir, porque o
  // DatePicker da emissão só lê o valor quando monta — zerado depois de
  // abrir, ele ficaria com a data da abertura anterior.
  React.useEffect(() => {
    if (open) return;
    setNfsEditadas(null);
    setPrestacaoEditada(null);
    gravadoPorDoc.current = {};
    // A correção já está no banco; a lista relê para a próxima abertura.
    if (corrigiuRef.current) {
      corrigiuRef.current = false;
      router.refresh();
    }
  }, [open, router]);

  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // O PDF da PP é o lado FIXO: depende só da PP. Effect próprio para que
  // trocar de anexo não recarregue o pedido, perdendo rolagem e zoom
  // justamente do documento contra o qual se compara.
  React.useEffect(() => {
    if (!open || !ppId) return;
    let cancelado = false;
    setCarregandoPdf(true);
    (async () => {
      const res = await signedUrlPdf(ppId);
      if (cancelado) return;
      if (res.ok) setUrlPdf(res.url);
      else setErro(res.message);
      setCarregandoPdf(false);
    })();
    return () => {
      cancelado = true;
    };
  }, [open, ppId]);

  // O anexo é o lado que TROCA. Depende do id, não do objeto: a lista
  // chega como prop, e um array novo a cada render refaria a URL à toa.
  React.useEffect(() => {
    if (!open) return;
    if (!anexoId) {
      setUrlAnexo(null);
      return;
    }
    let cancelado = false;
    setCarregandoAnexo(true);
    setUrlAnexo(null);
    (async () => {
      const res = ehPrestacao
        ? await signedUrlAnexoPrestacao(anexoId)
        : await signedUrlAnexo(anexoId);
      if (cancelado) return;
      if (res.ok) setUrlAnexo(res.url);
      else setErro(res.message);
      setCarregandoAnexo(false);
    })();
    return () => {
      cancelado = true;
    };
  }, [open, anexoId, ehPrestacao]);

  // Decisão 308: a verba de produção presta contas do que foi pago (a PP menos
  // o pago a menos e o arredondamento); a PP da auditoria, do valor da PP.
  const pagosDaVerba = usePagoDasPPs(
    React.useMemo(() => (open && pp?.verba_producao ? [pp.id] : []), [open, pp?.id, pp?.verba_producao]),
  );
  if (!pp) return null;

  // Decisão 241: o arquivo sai com o número e quem a PP paga — o fornecedor,
  // a plataforma do cartão (já no `fornecedor_nome`) ou quem recebe a verba.
  const nomePdf = nomeDoArquivoDaPP(pp.codigo, pp.verba_producao ? pp.responsavel_nome : pp.fornecedor_nome);
  // Decisão 241: na leitura, o painel do anexo só aparece quando há
  // documento; sem ele, a PP fica com o espaço inteiro.
  const soAPP = !financeiro && listaDocumentos.length === 0;
  // Ao lado do painel do item, sem a coluna dos dados.
  const comDossie = aoLadoDoPainel === null;
  async function baixarPP() {
    if (!urlPdf) return;
    try {
      await baixarArquivo(urlPdf, nomePdf);
    } catch {
      setErro("Não foi possível baixar o arquivo. Tente de novo.");
    }
  }

  const emAvaliacao = pp.status === "em_avaliacao";
  const aprovada = pp.status === "aprovada";
  const rejeitada = pp.status === "rejeitada";
  const situacao = situacaoDaVerba(pp);
  const prestacaoEmAvaliacao =
    (pp.verba_producao || pp.sem_nf_na_auditoria) && pp.prestacao?.status === "em_avaliacao";
  // Mídia System (decisão 216): a NF pode chegar com a PP ainda em
  // avaliação. Primeiro a PP, depois a prestação — o banco confere de novo.
  const prestacaoEsperaAPP = prestacaoEmAvaliacao && !pp.verba_producao && emAvaliacao;
  // O gasto da prestação como está na conferência (decisão 189): boleto e
  // contrato não somam.
  const gastoDaPrestacao = documentosDaPrestacao
    ? somaComprovadaEmCentavos(documentosDaPrestacao) / 100
    : 0;
  const verbaDaPrestacao = pp.verba_producao ? verbaPaga(pp.valor, pagosDaVerba.get(pp.id)) : pp.valor;
  const anexoEhImagem =
    anexo != null && /\.(png|jpe?g|webp|gif)$/i.test(anexo.arquivo_nome_original);
  // Módulo fiscal: as NFs desta PP como estão na conferência (null = a PP
  // não tem NF anexada, ou é verba de produção). Conferência é do
  // financeiro: na leitura da produção não há nenhuma.
  // Decisão 156: a nota é do CNPJ da PP, não da empresa gerencial.
  const tomadorPadrao = financeiro
    ? pp.estabelecimento_id ??
      financeiro.fiscal.tomadorPadraoPorEmpresa[pp.empresa_id] ??
      financeiro.fiscal.tomadorPadraoGeral
    : null;
  const editadasDestaPP = nfsEditadas?.ppId === pp.id ? nfsEditadas.porAnexo : {};
  const nfsDaTela: NfEmConferencia[] | null =
    financeiro && pp.notas_fiscais
      ? pp.notas_fiscais.notas.map(
          (n) => editadasDestaPP[n.anexo_id] ?? nfInicial(n, tomadorPadrao),
        )
      : null;
  // A nota que outra PP já registrou: o crédito e o ISS retido dela já
  // estão na Apuração. A registrada por esta mesma PP (aprovação que falhou
  // depois de gravar as notas) volta a ser decidida aqui.
  const registroDeOutraPP: Record<string, RegistroDaNota | null> = Object.fromEntries(
    (pp.notas_fiscais?.notas ?? []).map((n) => [
      n.anexo_id,
      n.registrada && n.registrada.na_pp !== pp.codigo ? n.registrada : null,
    ]),
  );
  function editarNota(nf: NfEmConferencia) {
    if (!pp) return;
    const id = pp.id;
    setNfsEditadas((antes) => ({
      ppId: id,
      porAnexo: { ...(antes?.ppId === id ? antes.porAnexo : {}), [nf.anexo_id]: nf },
    }));
  }

  /** Decisão 189: o financeiro corrige um documento da prestação. */
  function corrigirDocumento(id: string, campos: CamposDoDocumento, salvar: boolean) {
    if (!pp) return;
    const ppIdAtual = pp.id;
    setPrestacaoEditada((antes) => ({
      ppId: ppIdAtual,
      porDoc: { ...(antes?.ppId === ppIdAtual ? antes.porDoc : {}), [id]: campos },
    }));
    if (!salvar) return;
    const original = pp.prestacao?.documentos.find((d) => d.id === id);
    const chave = chaveDosCampos(campos);
    const gravado = gravadoPorDoc.current[id] ?? (original ? chaveDosCampos(camposDoDocumento(original)) : "");
    if (chave === gravado) return;
    gravadoPorDoc.current[id] = chave;
    const promessa = (async () => {
      const res = await corrigirDocumentoPrestacao({
        pp_id: ppIdAtual,
        documento_id: id,
        campos: {
          documento_numero: campos.documento_numero,
          documento_data: campos.documento_data,
          valor: campos.valor,
          tomador_estabelecimento_id: campos.tomador_estabelecimento_id,
          emitente_documento: soDigitos(campos.emitente_documento),
          emitente_nome: campos.emitente_nome,
          descricao: campos.descricao,
        },
      });
      if (!res.ok) {
        // Não gravou: a próxima saída do campo tenta de novo.
        delete gravadoPorDoc.current[id];
        setErro(res.message);
        return;
      }
      corrigiuRef.current = true;
    })();
    correcoesEmCurso.current.add(promessa);
    void promessa.finally(() => correcoesEmCurso.current.delete(promessa));
  }

  /** A aprovação espera as correções que ainda estão indo ao servidor. */
  async function aguardarCorrecoes() {
    await Promise.all([...correcoesEmCurso.current]);
  }

  function handleAprovada(mensagem: string) {
    setAprovarAberto(false);
    setToast(mensagem);
    router.refresh();
    // Aberta pela conciliação (08/12/2026): quem abriu fecha e avisa.
    if (financeiro?.onAprovadaNaConciliacao) {
      const avisar = financeiro.onAprovadaNaConciliacao;
      setTimeout(() => avisar(), 1200);
      return;
    }
    // Em fila de aprovação a tela NÃO fecha: a lista troca a `pp` pra
    // próxima e o toast dá o retorno visual. Fora da fila, fecha depois
    // de 1200 ms (comportamento antigo).
    if (onAvancarFila && posicaoNaFila) {
      setTimeout(() => onAvancarFila(), 600);
    } else {
      setTimeout(() => onOpenChange(false), 1200);
    }
  }

  function handleConfirmarReprovar() {
    if (!pp) return;
    startTransition(async () => {
      const res = await reprovarPrestacaoVerba({ pp_id: pp.id, motivo });
      if (!res.ok) {
        setErro(res.message);
        setAskReprovar(false);
        return;
      }
      setAskReprovar(false);
      setMotivo("");
      setToast(`Prestação de ${res.codigo} reprovada — voltou para a produção corrigir.`);
      router.refresh();
      setTimeout(() => onOpenChange(false), 1200);
    });
  }

  function handleConfirmarDesfazer() {
    if (!pp) return;
    startTransition(async () => {
      const res = await desfazerRejeicaoPP({ pp_id: pp.id, motivo });
      if (!res.ok) {
        setErro(res.message);
        setAskDesfazer(false);
        return;
      }
      setAskDesfazer(false);
      setMotivo("");
      setToast(`Rejeição de ${pp.codigo} desfeita: voltou para Em avaliação.`);
      router.refresh();
    });
  }

  function handleConfirmarRejeitar() {
    if (!pp) return;
    startTransition(async () => {
      const res = await rejeitarPedidoCompraFinanceiro(pp.id, motivo);
      if (!res.ok) {
        setErro(res.message);
        setAskRejeitar(false);
        return;
      }
      setAskRejeitar(false);
      setToast(`${pp.codigo} rejeitada. O GP foi liberado pra corrigir.`);
      router.refresh();
      setTimeout(() => onOpenChange(false), 1200);
    });
  }

  return (
    <>
      {/* Ao lado do painel, não modal: o painel continua clicável. O Esc
          fecha só esta camada; clique fora não fecha (FullscreenContent). */}
      <Dialog open={open} onOpenChange={onOpenChange} modal={aoLadoDoPainel === null}>
        <FullscreenContent
          className="bg-[#181818]/[0.82] p-5"
          // `width: auto`: o `w-full` da camada venceria o `right`.
          style={aoLadoDoPainel !== null ? { right: aoLadoDoPainel, width: "auto" } : undefined}
          aria-describedby="pp-tela-descricao"
        >
          <div className="flex flex-none flex-wrap items-center gap-3 pb-3">
            <DialogTitle asChild>
              <span className="font-mono text-[15px] font-bold text-white">
                {pp.codigo}
              </span>
            </DialogTitle>
            <Badge className="border-white/25 bg-white/10 text-white">
              {ppStatusLabel(pp.status as PPStatus)}
            </Badge>
            {situacao && <SituacaoVerbaChip situacao={situacao} />}
            {pp.urgente && (
              <Badge
                title={pp.urgente_justificativa ?? undefined}
                className="border-california-red bg-california-red uppercase tracking-wider text-white"
              >
                Urgente
              </Badge>
            )}
            {/* Decisão 259: a PP de pagamento atrasado, com a competência. */}
            {pp.pagamento_atrasado && <SeloDaPPAtrasadaNaTela liberacao={pp.pagamento_atrasado} />}
            <DialogDescription asChild>
              <span id="pp-tela-descricao" className="text-xs text-white/60">
                {aoLadoDoPainel !== null
                  ? `${pp.fornecedor_nome} · ${formatCurrency(pp.valor, "BRL")}`
                  : soAPP
                    ? "Pedido de Produção · sem NF anexada"
                    : "Pedido, documento anexo e dados — lado a lado"}
              </span>
            </DialogDescription>
            {/* Decisão 241: o baixar da produção, à vista no topo. O do
                financeiro continua no cabeçalho do PDF. */}
            {!financeiro && (
              <button
                type="button"
                onClick={baixarPP}
                disabled={!urlPdf}
                title={`Salvar como “${nomePdf}”`}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#282828] transition-colors hover:bg-white/90 disabled:opacity-50"
              >
                <Download className="h-3 w-3" />
                Baixar PP
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20",
                financeiro && !posicaoNaFila && "ml-auto",
              )}
            >
              <X className="h-3 w-3" />
              Fechar
            </button>
          </div>

          {/* Faixa da fila de aprovação em lote: mora logo abaixo do título
              pra o financeiro saber, a cada PP, em qual está e quantas
              faltam. "Pular essa" fecha sem aprovar e abre a próxima;
              "Sair da fila" interrompe o lote mas mantém esta PP aberta. */}
          {posicaoNaFila && (
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-emerald-300/40 bg-emerald-500/10 px-3 py-2 text-xs text-white">
              <span className="font-semibold">
                Fila de aprovação · PP {posicaoNaFila.atual} de {posicaoNaFila.total}
              </span>
              <span className="h-3 w-px bg-white/25" />
              <span className="text-white/75">
                Aprovar esta avança para a próxima automaticamente.
              </span>
              <div className="ml-auto flex items-center gap-2">
                {onPularDaFila && posicaoNaFila.atual < posicaoNaFila.total && (
                  <button
                    type="button"
                    onClick={onPularDaFila}
                    className="inline-flex items-center gap-1 rounded-md border border-white/30 bg-white/10 px-2.5 py-1 font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    Pular essa
                  </button>
                )}
                {onSairDaFila && (
                  <button
                    type="button"
                    onClick={onSairDaFila}
                    className="inline-flex items-center gap-1 rounded-md border border-white/30 bg-white/10 px-2.5 py-1 font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    Sair da fila
                  </button>
                )}
              </div>
            </div>
          )}

          {erro && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-california-red/50 bg-california-red/15 p-3 text-sm text-white">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{erro}</span>
              <button type="button" onClick={() => setErro(null)} aria-label="Fechar aviso">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Os painéis ficam SEMPRE montados: expandir esconde por CSS e
              não desmonta o `<iframe>`. Desmontar jogaria fora página,
              zoom e rolagem de quem só quis ampliar um instante. */}
          <div
            className={cn(
              "grid min-h-0 flex-1 gap-3",
              expandido || (soAPP && !comDossie)
                ? "grid-cols-1"
                : !comDossie
                  ? "grid-cols-1 lg:grid-cols-[1fr_1fr]"
                  : soAPP
                    ? dossieAberto
                      ? "grid-cols-1 lg:grid-cols-[1fr_310px]"
                      : "grid-cols-1 lg:grid-cols-[1fr_34px]"
                    : dossieAberto
                      ? "grid-cols-1 lg:grid-cols-[1fr_1fr_310px]"
                      : "grid-cols-1 lg:grid-cols-[1fr_1fr_34px]",
            )}
          >
            <PainelDocumento
              icone={<FileText className="h-4 w-4 text-california-red" />}
              titulo="Pedido de Produção"
              legenda={nomePdf}
              oculto={expandido === "anexo"}
              url={urlPdf}
              nomeArquivo={nomePdf}
              expandido={expandido === "pp"}
              onExpandir={() =>
                setExpandido((a) => (a === "pp" ? null : "pp"))
              }
              onErro={setErro}
            >
              {urlPdf ? (
                <iframe
                  src={enderecoParaVisualizar(urlPdf)}
                  title={`PDF da PP ${pp.codigo}`}
                  className="h-full w-full border-0"
                />
              ) : (
                <Vazio texto={carregandoPdf ? "Carregando o PDF..." : "PDF indisponível."} />
              )}
            </PainelDocumento>

            <PainelDocumento
              icone={<Paperclip className="h-4 w-4 text-violet-700" />}
              titulo={ehPrestacao ? "Documentos da prestação" : "Documento anexo"}
              legenda={
                anexo?.arquivo_nome_original ??
                (ehPrestacao ? "Sem gasto" : "Nenhum anexo enviado")
              }
              oculto={expandido === "pp" || soAPP}
              url={urlAnexo}
              nomeArquivo={anexo?.arquivo_nome_original ?? ""}
              expandido={expandido === "anexo"}
              onExpandir={() =>
                setExpandido((a) => (a === "anexo" ? null : "anexo"))
              }
              onErro={setErro}
              extra={
                /* Numerados na ordem em que a produção anexou. Só aparecem
                   quando há o que escolher: com um anexo só, o nome dele na
                   legenda já diz tudo (Tiago, 10/09/2026). */
                listaDocumentos.length > 1 ? (
                  <div className="flex items-center gap-1">
                    {listaDocumentos.map((a, i) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setAnexoAtivo(i)}
                        aria-pressed={i === anexoAtivo}
                        title={a.arquivo_nome_original}
                        className={
                          i === anexoAtivo
                            ? "rounded-md bg-california-red px-2 py-0.5 text-[11px] font-semibold text-white"
                            : "rounded-md border border-border px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted"
                        }
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                ) : null
              }
            >
              {!anexo ? (
                <Vazio
                  texto={
                    ehPrestacao
                      ? "Sem gasto: a produção devolve a verba inteira."
                      : pp?.cartao_corporativo
                        ? "Cartão corporativo: a PP vai sem nota."
                        : pp?.sem_nf_na_auditoria
                          ? "A PP foi sem NF na auditoria da Mídia System. A nota entra na prestação de contas."
                          : "A produção não enviou documento nesta PP."
                  }
                />
              ) : urlAnexo ? (
                anexoEhImagem ? (
                  <div className="flex h-full w-full items-center justify-center overflow-auto bg-muted/40 p-3">
                    {/* URL assinada: `next/image` exigiria domínio configurado
                        e não agregaria nada. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={urlAnexo}
                      alt={anexo.arquivo_nome_original}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                ) : (
                  <iframe
                    key={anexo.id}
                    src={enderecoParaVisualizar(urlAnexo)}
                    title={anexo.arquivo_nome_original}
                    className="h-full w-full border-0"
                  />
                )
              ) : (
                <Vazio
                  texto={carregandoAnexo ? "Carregando o anexo..." : "Anexo indisponível."}
                />
              )}
            </PainelDocumento>

            {/* O dossiê some junto quando um documento é expandido: ali a
                tela inteira é do documento. */}
            {!expandido &&
              comDossie &&
              (dossieAberto ? (
                <div className="relative hidden min-h-0 lg:flex lg:flex-col">
                  <button
                    type="button"
                    onClick={() => setDossieAberto(false)}
                    title="Recolher os dados"
                    aria-label="Recolher os dados"
                    className="absolute -left-3 top-3 z-10 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-white text-muted-foreground shadow transition-colors hover:text-california-red"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <PPDossie
                    pp={pp}
                    aba={aba}
                    onAba={setAba}
                    anexoAtivo={anexoAtivo}
                    onAnexo={setAnexoAtivo}
                    onErro={setErro}
                    notas={pp.notas_fiscais}
                    nfs={nfsDaTela}
                    onNf={editarNota}
                    estabelecimentos={estabelecimentos}
                    documentosDaPrestacao={documentosDaPrestacao}
                    onCorrigirDocumento={financeiro && prestacaoEmAvaliacao ? corrigirDocumento : null}
                    somenteLeitura={!financeiro}
                  />
                </div>
              ) : (
                <Calha onAbrir={() => setDossieAberto(true)} />
              ))}
          </div>

          {/* Aprovar, rejeitar e reprovar são do financeiro: a leitura da
              produção não tem rodapé. */}
          {financeiro && emAvaliacao && (
            <div className="flex flex-none flex-wrap items-center gap-2.5 pt-3">
              <span className="mr-auto text-xs text-white/70">
                Vencimento negociado pela produção:{" "}
                <strong className="font-semibold text-white">
                  {(pp.parcelas[0]?.data_vencimento ?? pp.prazo_pagamento)
                    ?.slice(0, 10)
                    .split("-")
                    .reverse()
                    .join("/") ?? "—"}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setAskRejeitar(true)}
                disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-california-red/40 bg-white px-3.5 py-2 text-sm font-semibold text-california-red transition-colors hover:bg-california-red/5 disabled:opacity-50"
              >
                <Ban className="h-3.5 w-3.5" />
                Rejeitar
              </button>
              <button
                type="button"
                onClick={() => setAprovarAberto(true)}
                disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Seguir para a aprovação
              </button>
            </div>
          )}

          {financeiro && aprovada && (
            <div className="flex flex-none flex-wrap items-center gap-2.5 pt-3">
              <span className="mr-auto text-xs text-white/70">
                Aprovada — já é título a pagar. Antes da baixa, o financeiro
                pode reverter: voltar para avaliação ou rejeitar.
              </span>
              <button
                type="button"
                onClick={() => setRevertendo(true)}
                disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-california-red/40 bg-white px-3.5 py-2 text-sm font-semibold text-california-red transition-colors hover:bg-california-red/5 disabled:opacity-50"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Reverter aprovação
              </button>
            </div>
          )}

          {/* Decisão 365: enquanto a produção não reemite (o que cancela a
              rejeitada), o financeiro desfaz a rejeição feita sem querer. */}
          {financeiro && rejeitada && (
            <div className="flex flex-none flex-wrap items-center gap-2.5 pt-3">
              <span className="mr-auto text-xs text-white/70">
                Rejeitada, com a produção para corrigir. Rejeitou sem querer? Desfaça enquanto a produção não refizer.
              </span>
              <button
                type="button"
                onClick={() => setAskDesfazer(true)}
                disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white px-3.5 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-white/90 disabled:opacity-50"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Desfazer rejeição
              </button>
            </div>
          )}

          {financeiro && prestacaoEmAvaliacao && pp.prestacao && (
            <div className="flex flex-none flex-wrap items-center gap-2.5 pt-3">
              <span className="mr-auto text-xs text-white/70">
                Prestação enviada
                {pp.prestacao.enviada_por_nome ? ` por ${pp.prestacao.enviada_por_nome}` : ""} ·
                {" "}{pp.verba_producao ? "gasto" : "NFs"}{" "}
                <strong className="font-semibold text-white">
                  {formatCurrency(gastoDaPrestacao, "BRL")}
                </strong>{" "}
                de {formatCurrency(verbaDaPrestacao, "BRL")}
              </span>
              <button
                type="button"
                onClick={() => setAskReprovar(true)}
                disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-california-red/40 bg-white px-3.5 py-2 text-sm font-semibold text-california-red transition-colors hover:bg-california-red/5 disabled:opacity-50"
              >
                <Ban className="h-3.5 w-3.5" />
                Reprovar prestação
              </button>
              {prestacaoEsperaAPP ? (
                <span className="rounded-lg border border-white/20 px-3.5 py-2 text-xs font-semibold text-white/80">
                  Aprove a PP antes da prestação
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setAprovarPrestacaoAberto(true)}
                  disabled={pending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Seguir para a aprovação
                </button>
              )}
            </div>
          )}

          {toast && (
            <div className="pointer-events-none absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-elevated">
              <CheckCircle className="h-4 w-4" />
              {toast}
            </div>
          )}
        </FullscreenContent>
      </Dialog>

      {financeiro && (
        <>
          <AprovarPPDialog
            open={aprovarAberto}
            onOpenChange={setAprovarAberto}
            pp={{
              id: pp.id,
              codigo: pp.codigo,
              valor: pp.valor,
              vencimentoOriginal: pp.parcelas[0]?.data_vencimento ?? pp.prazo_pagamento,
              parcelas: Math.max(pp.parcelas.length, 1),
              pagamentoForaDoCadastro: pp.pagamento_fora_do_cadastro,
              envio: ultimoEnvioDaPP(pp.eventos),
              correcaoDaNf: ultimaCorrecaoDaNf(pp.eventos),
              cnpjDaPP: financeiro.fiscal.cadastro.estabelecimentos.find((e) => e.id === pp.estabelecimento_id) ?? null,
              emitidaPorNome: pp.emitida_por_nome,
              gpResponsavelNome: pp.job_responsavel_nome,
              // Módulo fiscal: o que as retenções e o crédito precisam.
              fornecedorNome: pp.fornecedor_nome,
              regimeDoFornecedor: pp.regime_do_fornecedor?.regime ?? null,
              nfs: nfsDaTela,
              registroDeOutraPP,
              ultimaRetencao: financeiro.fiscal.ultimasRetencoes[pp.fornecedor_id] ?? null,
              cartaoCorporativo: pp.cartao_corporativo,
              // Decisão 364: as parcelas como o fornecedor aceitou, e o
              // comprovante (o anexo do tipo negociação).
              condicaoNegociada: pp.condicao_negociada
                ? {
                    justificativa: pp.condicao_negociada_justificativa ?? "",
                    comprovante: pp.anexos.find((a) => a.documento_tipo === "negociacao")?.arquivo_nome_original ?? null,
                    parcelas: pp.parcelas
                      .slice()
                      .sort((a, b) => a.numero - b.numero)
                      .map((p) => ({ numero: p.numero, data: String(p.data_vencimento).slice(0, 10), valor: Number(p.valor) })),
                  }
                : null,
            }}
            cadastro={financeiro.fiscal.cadastro}
            cartoes={financeiro.cartoes}
            tipos={financeiro.tipos}
            subtipos={financeiro.subtipos}
            dataSugerida={financeiro.dataDePagamentoSugerida ?? null}
            onAprovada={handleAprovada}
          />

          {/* `z-[60]`: aberto de dentro da tela cheia, que está em `z-[55]`. */}
          <ConfirmDialog
            contentClassName="z-[60]"
            overlayClassName="z-[60]"
            open={askRejeitar}
            onOpenChange={(o) => {
              setAskRejeitar(o);
              if (!o) setMotivo("");
            }}
            title={`Rejeitar ${pp.codigo}?`}
            description={
              <div className="space-y-2">
                <p>
                  A produção vê o motivo e reemite a PP: esta é cancelada e volta como
                  PP a emitir, para gerar uma PP nova, com outro código.
                </p>
                <div>
                  <label htmlFor="pp-tela-motivo" className="text-xs font-medium">
                    Motivo * (mín. 10 caracteres)
                  </label>
                  <textarea
                    id="pp-tela-motivo"
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    maxLength={500}
                    rows={3}
                    className="mt-1 w-full rounded border border-border p-2 text-sm"
                    placeholder="Ex: valor 3,6% acima do planejado. Renegociar com o fornecedor ou anexar aprovação do cliente antes de reenviar."
                  />
                </div>
              </div>
            }
            confirmLabel="Rejeitar"
            variant="destructive"
            pending={pending}
            confirmDisabled={motivo.trim().length < 10}
            confirmDisabledReason={
              motivo.trim().length < 10
                ? "Escreva o motivo (mín. 10 caracteres) para liberar a rejeição."
                : undefined
            }
            onConfirm={handleConfirmarRejeitar}
          />

          <AprovarPrestacaoDialog
            open={aprovarPrestacaoAberto}
            onOpenChange={setAprovarPrestacaoAberto}
            prestacao={
              pp.prestacao
                ? {
                    id: pp.id,
                    codigo: pp.codigo,
                    valor: verbaDaPrestacao,
                    gasto: gastoDaPrestacao,
                    // Decisão 216: a PP da auditoria foi paga cheia: sem saldo.
                    saldo: pp.sem_nf_na_auditoria ? 0 : Math.round((verbaDaPrestacao - gastoDaPrestacao) * 100) / 100,
                    midiaSystem: pp.sem_nf_na_auditoria && !pp.verba_producao,
                    documentos: pp.prestacao.documentos.length,
                    // Decisão 189: as NFs que vão para o cadastro de notas.
                    nfs: (documentosDaPrestacao ?? [])
                      .filter((d) => d.documento_tipo === "nota_fiscal")
                      .map((d) => ({
                        documento_id: d.id,
                        numero: d.documento_numero ?? "",
                        emissao: d.documento_data ?? "",
                        valor: Number(d.valor ?? 0),
                        tomador: d.tomador_estabelecimento_id ?? "",
                      })),
                    centroDeCusto:
                      financeiro.tipos.find((t) => t.id === pp.plano_conta_tipo_id)?.nome ??
                      "Custo Operacional",
                    // Sem evento (prestação anterior ao histórico), a coluna
                    // da prestação ainda diz quem fechou e quando.
                    envio: ultimoEnvioDaPrestacao(pp.eventos) ?? {
                      por_nome: pp.prestacao.enviada_por_nome,
                      em: pp.prestacao.enviada_em,
                      reenviada: false,
                    },
                    responsavelVerbaNome: pp.sem_nf_na_auditoria && !pp.verba_producao ? pp.fornecedor_nome : pp.responsavel_nome,
                    rotuloQuemRecebe:
                      pp.sem_nf_na_auditoria && !pp.verba_producao
                        ? "Fornecedor"
                        : verbaDeResponsavel(pp)
                          ? "Responsável pela verba"
                          : "Titular da verba",
                    gpResponsavelNome: pp.job_responsavel_nome,
                  }
                : null
            }
            cadastro={financeiro.fiscal.cadastro}
            aguardarCorrecoes={aguardarCorrecoes}
            onAprovada={(mensagem) => {
              setAprovarPrestacaoAberto(false);
              corrigiuRef.current = false;
              handleAprovada(mensagem);
            }}
          />

          {/* `z-[60]`: aberto de dentro da tela cheia, que está em `z-[55]`. */}
          <ConfirmDialog
            contentClassName="z-[60]"
            overlayClassName="z-[60]"
            open={askReprovar}
            onOpenChange={(o) => {
              setAskReprovar(o);
              if (!o) setMotivo("");
            }}
            title={`Reprovar a prestação de ${pp.codigo}?`}
            description={
              <div className="space-y-3">
                <p>
                  A prestação volta para a produção, que vê o motivo, corrige os
                  documentos e reenvia. Nenhum estorno é criado.
                </p>
                <div>
                  <label htmlFor="pp-tela-motivo-prestacao" className="text-xs font-medium">
                    Motivo * (mín. 10 caracteres)
                  </label>
                  <textarea
                    id="pp-tela-motivo-prestacao"
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    maxLength={500}
                    rows={3}
                    className="mt-1 w-full rounded border border-border p-2 text-sm"
                    placeholder="Ex: a NF 889 está ilegível e o recibo não tem data. Reenvie os dois."
                  />
                </div>
              </div>
            }
            confirmLabel="Reprovar prestação"
            variant="destructive"
            pending={pending}
            confirmDisabled={motivo.trim().length < 10}
            confirmDisabledReason={
              motivo.trim().length < 10
                ? "Escreva o motivo (mín. 10 caracteres) para liberar a reprovação."
                : undefined
            }
            onConfirm={handleConfirmarReprovar}
          />

          {/* Desfazer a rejeição (decisão 365). */}
          <ConfirmDialog
            contentClassName="z-[60]"
            overlayClassName="z-[60]"
            open={askDesfazer}
            onOpenChange={(o) => {
              setAskDesfazer(o);
              if (!o) setMotivo("");
            }}
            title={`Desfazer a rejeição de ${pp.codigo}?`}
            description={
              <div className="space-y-3">
                <p>
                  A PP volta para Em avaliação, para aprovar ou rejeitar de novo.
                  A rejeição continua no histórico.
                </p>
                <div>
                  <label htmlFor="pp-tela-motivo-desfazer" className="text-xs font-medium">
                    Motivo * (mín. 10 caracteres)
                  </label>
                  <textarea
                    id="pp-tela-motivo-desfazer"
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    maxLength={500}
                    rows={3}
                    className="mt-1 w-full rounded border border-border p-2 text-sm"
                    placeholder="Ex: rejeitada sem querer; o pagamento já estava combinado."
                  />
                </div>
              </div>
            }
            confirmLabel="Desfazer rejeição"
            variant="primary"
            pending={pending}
            confirmDisabled={motivo.trim().length < 10}
            confirmDisabledReason={
              motivo.trim().length < 10
                ? "Escreva o motivo (mín. 10 caracteres) para desfazer a rejeição."
                : undefined
            }
            onConfirm={handleConfirmarDesfazer}
          />

          {/* Reverter a aprovação (decisão 253). */}
          {revertendo && (
            <ReverterAprovacaoDialog
              origem="pp"
              id={pp.id}
              descricao={`${pp.codigo} · ${pp.fornecedor_nome}`}
              valor={pp.valor}
              open={revertendo}
              onOpenChange={setRevertendo}
              aoReverter={() => {
                setToast(`Aprovação de ${pp.codigo} revertida.`);
                router.refresh();
                setTimeout(() => onOpenChange(false), 1200);
              }}
            />
          )}
        </>
      )}
    </>
  );
}

/** A coluna do dossiê recolhida: 34px que guardam o rótulo e o caminho de volta. */
function Calha({ onAbrir }: { onAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      title="Mostrar os dados da PP"
      aria-label="Mostrar os dados da PP"
      className="hidden min-h-0 flex-col items-center gap-3 rounded-2xl bg-white py-3 text-muted-foreground transition-colors hover:text-california-red lg:flex"
    >
      <ChevronLeft className="h-4 w-4 flex-none" />
      <span
        className="text-[10px] font-bold uppercase tracking-wider"
        style={{ writingMode: "vertical-rl" }}
      >
        Dados da PP
      </span>
    </button>
  );
}

