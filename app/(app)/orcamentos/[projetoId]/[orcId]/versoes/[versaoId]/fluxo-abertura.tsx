"use client";

import * as React from "react";
import { useSaveEmLoteAtivo } from "@/app/(app)/_planilha/save-em-lote";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
  FileText,
  Gavel,
  History,
  Undo2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn, formatCurrency } from "@/lib/utils";
import { formatDataAsHoraBr } from "@/lib/formatar-data-hora";
import type { JobStatus } from "@/lib/types";
import {
  bloqueioAprovacaoVersao,
  type CambioParaAprovar,
  type FechamentoParaAprovar,
} from "@/lib/validations/versoes";
import { aprovarVersao, solicitarAprovacaoDaVersao } from "../actions";
import { cancelarEnvioAoComite } from "@/app/(app)/comite/actions";
import {
  SolicitarAprovacaoDialog,
  linhasDoMotivoDaVersao,
  type ItemAcimaDoOrcado,
} from "@/app/(app)/comite/_componentes/motivo-do-caso";
import type { ComiteDaVersao } from "@/lib/data/comite";
import {
  cancelarEnvioParaAbertura,
  enviarJobParaAbertura,
} from "./abertura-actions";
import {
  EnviarJobModal,
  contatoEmBranco,
  linhasDeDatasDoResumo,
  type DadosJob,
  type HerdadosJob,
  type PessoaOpcao,
} from "./enviar-job-modal";
import type { MesDoEnvio } from "@/lib/calculos/recebimento-por-mes";
import type { GpParaEscolha } from "@/lib/gps-para-escolha";
import { ConfirmarEnvioModal } from "./confirmar-envio-modal";
import { PPsQueTravam, type PPQueTravaOEnvio } from "./pps-que-travam";
import { anoDoCodigoDeJob, proximoCodigoDeJob } from "@/lib/codigos/jobs";
import type { ClienteDoCampo } from "@/app/(app)/clientes/campo-cliente";
import type { ProdutoOption } from "@/app/(app)/orcamentos/projeto-form";

type Modal = "aprovar" | "form" | "envio" | "cancelar_envio" | "comite" | "cancelar_comite" | null;

export interface JobExistente {
  id: string;
  codigo: string;
  /** Qualquer status vivo — o cancelado nem é lido. O job já aberto cai na
   *  etapa `enviada` como o que aguarda abertura, mas a barra e o banner o
   *  dizem aberto (`jobPassouDaAbertura`, 13/10/2026). */
  status: JobStatus;
  /** O que o financeiro escreveu ao devolver (decisão 057). */
  motivo_rejeicao: string | null;
  /** Quando o financeiro devolveu (decisão 136). */
  devolvido_em: string | null;
  data_prevista_faturamento: string | null;
  /** Modelo mensal (decisão 149): a data de cada mês. Obrigatória no tipo
   *  (nula fora do mensal): linha montada à mão com campo opcional descarta
   *  o dado em silêncio (CLAUDE.md). */
  recebimento_previsto_por_mes: Record<string, string> | null;
  produto: string | null;
  cidade: string | null;
  regional_id: string | null;
  data_inicio_prevista: string | null;
  data_fim_prevista: string | null;
  data_evento: string | null;
  observacoes: string | null;
  nome: string;
  /** GP e produtor que o envio gravou no job — o "Ver dados do job" os
   *  mostra (decisão 135). Obrigatórios: linha montada à mão com campo
   *  opcional descarta o dado em silêncio (CLAUDE.md). */
  responsavel: { nome: string } | null;
  produtor: { nome: string } | null;
  /** O que o envio (ou o reenvio) gravou — `numeric` chega como texto. É o
   *  que o "Ver dados do job" mostra depois do envio (decisão 099). */
  valor_job_abertura: number | string | null;
  faturamento_previsto_abertura: number | string | null;
}

interface Props {
  versaoId: string;
  versaoLabel: string;
  versaoStatus: string;
  /** Nome do orçamento. O código dele é só da base de dados e não aparece
   *  para a produção (29/09/2026). */
  orcamentoNome: string;
  jobHref: string | null;

  qtdGrupos: number;
  qtdItens: number;
  /** Itens com total orçado > 0 — linha começada e vazia não conta. Item
   *  com orçado zerado não bloqueia (revisão da decisão 011, 01/10/2026). */
  qtdItensComValor: number;
  /** A versão diante do Comitê de Aprovações (decisão 223, no lugar do
   *  "só o administrador" da 204). */
  comite: ComiteDaVersao | null;
  /** O quadro do motivo do pedido: os itens com planejado acima do orçado e
   *  o Resultado geral do cabeçalho. */
  itensAcimaDoOrcado: ItemAcimaDoOrcado[];
  resultadoGeral: number | null;
  /** Alíquota gravada na versão, para checar se saiu do seletor. */
  percentualImposto: number;
  /** Câmbio da versão internacional — aprovar exige todos os campos
   *  (decisão 072). `null` no nacional. */
  cambioInternacional: CambioParaAprovar | null;
  /** Int. taxes, impostos BR e custo de transação do internacional, e se
   *  há exceção (decisão 206). `null` fora dele. */
  fechamentoInternacional: FechamentoParaAprovar | null;
  /** Modelo mensal (decisão 078): os meses sem item, que bloqueiam a
   *  aprovação. `null` fora do mensal. */
  mesesSemItens: string[] | null;
  /** Mídia Off (decisão 147): quantas linhas estão sem veículo — bloqueia a
   *  aprovação. `null` fora da Mídia Off. */
  linhasSemVeiculo: number | null;
  /** Decisão 287: linhas digitais sem o % retido (com a comissão sobre o
   *  veiculado) — bloqueia a aprovação. `null` fora da planilha de mídia. */
  linhasSemRetido: number | null;
  /** Serviço × categoria do orçamento que não combinam (revisão da 149,
   *  07/10/2026): a frase do motivo, que bloqueia a aprovação. `null` com o
   *  par válido. Obrigatória. */
  parServicoCategoria: string | null;
  /** Mídia Off: a barra fala em meios e linhas, e o envio para abertura
   *  segue o do Fee e do Always On — período travado e recebimento por mês
   *  (decisão 167). */
  midiaOff: boolean;
  /** Modelo mensal e Mídia Off: início e fim vêm do período do orçamento, e
   *  o modal os mostra travados (Tiago, 14/09/2026; decisão 167). */
  periodoTravado: boolean;
  /** Serviço Interno (decisão 149): sem recebimento, pelo serviço. */
  servicoInterno: boolean;
  /** Modelo mensal (decisão 149): os meses e o faturamento de cada um, na
   *  mesma origem do fechamento do formulário. `null` fora do mensal. */
  mesesDoEnvio: MesDoEnvio[] | null;
  custoPlanejado: number;
  /** O que a California emite nota. */
  faturamentoPrevisto: number;
  /** Crédito que as linhas em save da versão geram para o cliente.
   *  Zerado, some do formulário e da confirmação. */
  totalGeradoEmSave: number;
  /** O que as linhas da versão consomem de saldo de save de outros jobs, e
   *  de quais (códigos). Zerado, some do formulário e da confirmação
   *  (decisão 155). */
  totalConsumidoEmSave: number;
  /** O código do job, ou o nome do save avulso (decisão 247). */
  origensDoConsumo: { codigo: string; avulso: boolean }[];
  /** Compromisso total do cliente — é o que vai para `jobs.valor_total`. */
  valorJob: number;
  /** Job devolvido ou aguardando abertura: o fechamento da cópia do job,
   *  que é o que o reenvio grava (e o que acabou de ser enviado). No
   *  formulário e na confirmação ele toma o lugar do fechamento da versão.
   *  `null` nos outros estados. */
  fechamentoDaCopia: FechamentoDaCopia | null;
  moeda: string;

  clienteNome: string;
  /** Cliente e Marca editáveis no envio (decisão 215): as listas, e os
   *  códigos de job do ano — a prévia do código segue a sigla do cliente
   *  escolhido. */
  clientesDoEnvio: ClienteDoCampo[];
  produtosDoEnvio: ProdutoOption[];
  codigosDeJobDoAno: string[];
  proximoCodigoJob: string;
  /** O código do job cancelado pelo "Cancelar aprovação" da devolução
   *  (decisão 128). Volta no próximo envio só se a sigla do cliente
   *  escolhido for a mesma — a conta é feita aqui. `null` sem reserva. */
  codigoReservado: string | null;
  projetoNome: string;
  /** A empresa do projeto — que vira a do job (o gatilho
   *  `enforce_empresa_from_projeto` a copia). O resumo do envio e o
   *  formulário a mostram logo abaixo do Projeto (Tiago, 19/10/2026). */
  empresaNome: string;

  /** Produto, categoria e serviço: só exibidos. O servidor relê o produto
   *  do projeto na hora de gravar o job. */
  herdados: HerdadosJob;

  /** Opções de cidade, regional, GP e produtor do modal — ver
   *  <EnviarJobModal>. */
  regionaisDoProjeto: { id: string; nome: string }[];
  gps: GpParaEscolha[];
  produtores: PessoaOpcao[];
  cidadesIniciais: { id: string; nome: string; uf: string | null }[];

  /** Valores que pré-preenchem o modal, vindos do orçamento. */
  inicial: DadosJob;
  job: JobExistente | null;
  /** PPs do job aguardando abertura fora de `cancelada`: travam o "Cancelar
   *  envio à abertura", e o pop-up as lista com o botão que as cancela
   *  (decisão 143). Vazia em qualquer outro caso. */
  ppsQueTravam: PPQueTravaOEnvio[];
  /** `jobs.enviar_abertura`: só o GP envia e reenvia (Tiago, 22/09/2026).
   *  Sem ela a barra mostra a etapa, mas não o botão. */
  podeEnviarAbertura: boolean;
  /** Veio do "Revisar abertura" da página do job devolvido: abre o
   *  formulário já preenchido assim que a tela monta. */
  abrirRevisao?: boolean;
}

/** O fechamento da CÓPIA do job: é o que o reenvio do job devolvido grava,
 *  e a produção pode ter mexido no save depois da devolução (decisão 099,
 *  §11). */
export interface FechamentoDaCopia {
  faturamentoPrevisto: number;
  valorJob: number;
  totalGeradoEmSave: number;
  /** O consumo de save da cópia do job (decisão 155). */
  totalConsumidoEmSave: number;
}

export function FluxoAbertura({
  versaoId,
  versaoLabel,
  versaoStatus,
  orcamentoNome,
  jobHref,
  qtdGrupos,
  qtdItens,
  qtdItensComValor,
  comite,
  itensAcimaDoOrcado,
  resultadoGeral,
  percentualImposto,
  cambioInternacional,
  fechamentoInternacional,
  mesesSemItens,
  linhasSemVeiculo,
  linhasSemRetido,
  parServicoCategoria,
  midiaOff,
  periodoTravado,
  servicoInterno,
  mesesDoEnvio,
  custoPlanejado,
  faturamentoPrevisto,
  totalGeradoEmSave,
  totalConsumidoEmSave,
  origensDoConsumo,
  valorJob,
  fechamentoDaCopia,
  moeda,
  clienteNome,
  clientesDoEnvio,
  produtosDoEnvio,
  codigosDeJobDoAno,
  proximoCodigoJob,
  codigoReservado,
  projetoNome,
  empresaNome,
  herdados,
  regionaisDoProjeto,
  gps,
  produtores,
  cidadesIniciais,
  inicial,
  job,
  ppsQueTravam,
  podeEnviarAbertura,
  abrirRevisao = false,
}: Props) {
  const router = useRouter();
  // Save em lote (decisão 325): enquanto as linhas são marcadas, a barra do
  // lote ocupa o rodapé — como a barra da errata no job, uma barra só.
  const loteDoSaveAtivo = useSaveEmLoteAtivo();
  const [modal, setModal] = React.useState<Modal>(null);
  const [pending, startTransition] = React.useTransition();
  // O formulário vive AQUI, não no modal: é o que faz "Voltar e revisar"
  // reabrir tudo preenchido. Fechar de vez (Cancelar/X) volta ao inicial.
  const [dados, setDados] = React.useState<DadosJob>(inicial);
  const [erroGeral, setErroGeral] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  // Cliente e marca escolhidos no envio (decisão 215). O código do job
  // segue SEMPRE a sigla do cliente (Tiago, revisão da 215): o job
  // devolvido e o código guardado mantêm o código só com a mesma sigla;
  // com outra, a prévia mostra o código novo. Job já enviado mostra o seu.
  const clienteDoEnvio = clientesDoEnvio.find((c) => c.id === dados.clienteId) ?? null;
  const marcaDoEnvio = produtosDoEnvio.find((m) => m.id === dados.produtoId) ?? null;
  const clienteNomeDoEnvio = clienteDoEnvio?.nome_fantasia ?? clienteNome;
  const siglaDoCliente = (id: string) =>
    clientesDoEnvio.find((c) => c.id === id)?.codigo_curto ?? null;
  const daSigla = (codigo: string | null | undefined, sigla: string | null) =>
    codigo && sigla && codigo.startsWith(`${sigla}-`) ? codigo : null;
  const siglaDoEnvio = siglaDoCliente(dados.clienteId);
  const codigoQueVolta = daSigla(
    job?.status === "rejeitado_financeiro" ? job.codigo : codigoReservado,
    siglaDoEnvio,
  );
  const codigoDoEnvio =
    job && job.status !== "rejeitado_financeiro"
      ? job.codigo
      : (codigoQueVolta ??
        (siglaDoEnvio
          ? proximoCodigoDeJob({
              sigla: siglaDoEnvio,
              ano: anoDoCodigoDeJob(),
              codigos: codigosDeJobDoAno,
            })
          : proximoCodigoJob));
  // O código guardado que volta com o cliente do orçamento, para o recado
  // da barra antes de abrir o formulário.
  const codigoReservadoDoOrcamento = daSigla(codigoReservado, siglaDoCliente(inicial.clienteId));

  const podeAprovar = ["rascunho", "em_revisao", "enviada_cliente"].includes(
    versaoStatus,
  );
  // Mesma função que a server action usa: o title do botão explica exatamente
  // o motivo pelo qual o servidor recusaria.
  const bloqueio = bloqueioAprovacaoVersao({
    parServicoCategoria,
    percentualImposto,
    cambioInternacional,
    fechamentoInternacional,
    qtdItens,
    qtdItensComValor,
    mesesSemItens,
    linhasSemVeiculo,
    linhasSemRetido,
  });
  const aprovada = versaoStatus === "aprovada";
  // Comitê de Aprovações (decisão 223). O que barra a aprovação por outro
  // motivo vem antes: o Comitê não aprova uma versão que não se aprova.
  const pedidoDoComite = comite?.pedido ?? null;
  const aguardandoComite = pedidoDoComite?.status === "pendente";
  const vaiAoComite = !bloqueio && !aguardandoComite && comite?.precisa === true;
  const devolvidaPeloComite = vaiAoComite && pedidoDoComite?.status === "devolvido";
  // `devolvida` (decisão 057): o financeiro rejeitou a abertura. O job
  // continua existindo — o reenvio refaz o formulário sobre ele —, mas a
  // barra volta a oferecer o envio, como na etapa `aprovada`.
  const etapa: "rascunho" | "aprovada" | "enviada" | "devolvida" = job
    ? job.status === "rejeitado_financeiro"
      ? "devolvida"
      : "enviada"
    : aprovada
      ? "aprovada"
      : "rascunho";
  // O job que o financeiro JÁ ABRIU também cai em `enviada` — o "Ver dados
  // do job" vale igual —, mas a barra não pode dizer "aguardando abertura"
  // nem oferecer "Cancelar envio à abertura", que o servidor recusa. Era
  // assim desde 31/07/2026 e apareceu no protótipo da decisão 169.
  const jobJaAberto = jobPassouDaAbertura(job);
  // O que o formulário e a confirmação mostram (decisão 099, §11):
  // - reenvio do job devolvido: o fechamento da cópia, que é o que será
  //   gravado;
  // - job já enviado ("Ver dados do job"): o que o envio gravou — a cópia
  //   enquanto aguarda abertura; depois dela, os números congelados no envio
  //   (`*_abertura`) e o save da versão, que não tem número congelado;
  // - antes do envio: o fechamento da versão.
  const rotuloVersao = `Fechamento da versão ${versaoLabel}`;
  const numero = (v: number | string | null | undefined) =>
    v === null || v === undefined || v === "" ? null : Number(v);
  const valorGravado = numero(job?.valor_job_abertura);
  const faturamentoGravado = numero(job?.faturamento_previsto_abertura);
  const fechamento: FechamentoDaCopia & { rotulo: string; origem: "versao" | "job" } =
    etapa === "devolvida" && fechamentoDaCopia
      ? { ...fechamentoDaCopia, rotulo: "Fechamento do job devolvido", origem: "job" }
      : etapa === "enviada" && fechamentoDaCopia
        ? { ...fechamentoDaCopia, rotulo: rotuloVersao, origem: "job" }
        : etapa === "enviada" && valorGravado !== null && faturamentoGravado !== null
          ? {
              faturamentoPrevisto: faturamentoGravado,
              valorJob: valorGravado,
              totalGeradoEmSave,
              totalConsumidoEmSave,
              rotulo: rotuloVersao,
              origem: "versao",
            }
          : {
              faturamentoPrevisto,
              valorJob,
              totalGeradoEmSave,
              totalConsumidoEmSave,
              rotulo: rotuloVersao,
              origem: "versao",
            };
  // Sem faturamento previsto não há recebimento (decisão 105), nem no
  // serviço Interno (decisão 149). Mesma régua do modal e do servidor.
  const semRecebimento = fechamento.faturamentoPrevisto <= 0.004 || servicoInterno;
  // Mais de um mês com data: o recebimento do job não é um só, e as
  // frases da barra falam do primeiro.
  const variosRecebimentos =
    Object.keys(job?.recebimento_previsto_por_mes ?? {}).length > 1;

  // "Revisar abertura" da página do job: chega com `?abertura=revisar`,
  // abre o formulário preenchido e tira o parâmetro da URL, para um
  // reload não reabrir. Tem de ser `router.replace`: um
  // `history.replaceState` solto é desfeito pelo router do Next na
  // primeira server action, que ressincroniza a URL com a árvore dele
  // (visto em 08/09/2026 — o parâmetro voltava depois do envio). A
  // re-renderização não derruba o modal: o estado é deste componente e
  // as listas do formulário são as mesmas.
  const revisaoJaAberta = React.useRef(false);
  React.useEffect(() => {
    if (!abrirRevisao || revisaoJaAberta.current) return;
    revisaoJaAberta.current = true;
    if (etapa === "devolvida" && podeEnviarAbertura) setModal("form");
    const url = new URL(window.location.href);
    url.searchParams.delete("abertura");
    router.replace(`${url.pathname}${url.search}`, { scroll: false });
  }, [abrirRevisao, etapa, podeEnviarAbertura, router]);

  // Estados fora do fluxo (reprovada, substituída, cancelada) não têm barra.
  if (!podeAprovar && !aprovada) return null;

  async function handleSolicitarComite(motivo: string): Promise<string | null> {
    const res = await solicitarAprovacaoDaVersao(versaoId, motivo);
    if (!res.ok) return res.message;
    setModal(null);
    router.refresh();
    return null;
  }

  function handleCancelarComite() {
    if (!pedidoDoComite) return;
    setErroGeral(null);
    startTransition(async () => {
      const res = await cancelarEnvioAoComite(pedidoDoComite.id);
      if (!res.ok) {
        setErroGeral(res.message);
        return;
      }
      setModal(null);
      router.refresh();
    });
  }

  function handleAprovar() {
    setErroGeral(null);
    startTransition(async () => {
      const res = await aprovarVersao(versaoId);
      if (!res.ok) {
        setErroGeral(res.message);
        return;
      }
      setModal(null);
      router.refresh();
    });
  }

  /** Abre o formulário do zero — descarta rascunho e erros anteriores. */
  function abrirFormulario() {
    setDados(inicial);
    setErroGeral(null);
    setFieldErrors({});
    setModal("form");
  }

  /** Fechar de vez (Cancelar / X / Esc) limpa; "Voltar e revisar" não passa por aqui. */
  function fecharFormulario() {
    setModal(null);
    setDados(inicial);
    setErroGeral(null);
    setFieldErrors({});
  }

  function handleEnviar() {
    setErroGeral(null);
    setFieldErrors({});

    // Cidade, regional, GP, produtor, cliente e marca vão, porque o modal
    // deixa trocá-los (GP e produtor desde a decisão 135; cliente e marca
    // desde a 215) — e o servidor confere antes de gravar.
    const formData = new FormData();
    formData.set("nome", dados.nome);
    formData.set("cliente_id", dados.clienteId);
    formData.set("produto_id", dados.produtoId);
    formData.set("cidade_id", dados.cidadeId);
    formData.set("regional_id", dados.regionalId);
    formData.set("gp_responsavel_id", dados.gpId);
    formData.set("produtor_id", dados.produtorId);
    formData.set("data_inicio_prevista", dados.dataInicio);
    formData.set("data_fim_prevista", dados.dataFim);
    // Fee e Always On não têm data de evento (decisão 149): vai vazia.
    formData.set("data_evento", mesesDoEnvio ? "" : dados.dataEvento);
    // Sem faturamento previsto não há recebimento (decisão 105): vai vazia,
    // mesmo que o formulário guarde uma data de antes. No mensal a data é
    // por mês, e a única vai vazia — o servidor grava a do primeiro mês.
    formData.set(
      "data_prevista_faturamento",
      semRecebimento || mesesDoEnvio ? "" : dados.dataFaturamento,
    );
    formData.set(
      "recebimentos_por_mes",
      JSON.stringify(
        mesesDoEnvio && !semRecebimento
          ? dados.recebimentosPorMes
              .filter((r) => r.data)
              .map((r) => ({ mes: r.mes, data: r.data }))
          : [],
      ),
    );
    formData.set("observacoes", dados.observacoes);
    // Único campo composto do formulário: vai como JSON e a action
    // parseia antes de validar. Linha totalmente em branco é descartada
    // aqui — só o que tem conteúdo chega ao servidor.
    formData.set(
      "contatos_cobranca",
      JSON.stringify(
        dados.contatos.filter(
          (c) =>
            c.nome.trim().length > 0 ||
            c.email.trim().length > 0 ||
            c.numero.trim().length > 0,
        ),
      ),
    );

    startTransition(async () => {
      const res = await enviarJobParaAbertura(versaoId, formData);
      if (!res.ok) {
        setErroGeral(res.message);
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        // Volta ao formulário pra mostrar o campo destacado.
        setModal("form");
        return;
      }
      setModal(null);
      router.refresh();
    });
  }

  /** Cancela o envio enquanto o financeiro não abriu (decisão 057). */
  function handleCancelarEnvio() {
    if (!job) return;
    setErroGeral(null);
    startTransition(async () => {
      const res = await cancelarEnvioParaAbertura(job.id);
      if (!res.ok) {
        setErroGeral(res.message);
        return;
      }
      setModal(null);
      router.refresh();
    });
  }

  const resumoEnvio = [
    { rotulo: "Job", valor: dados.nome || "—" },
    { rotulo: "Código", valor: codigoDoEnvio, mono: true },
    // Só o nome: o único código da conferência é o do job (30/09/2026).
    { rotulo: "Projeto", valor: projetoNome },
    // A empresa do job, que vem do projeto (19/10/2026).
    { rotulo: "Empresa", valor: empresaNome },
    // O cliente e a marca escolhidos no formulário (decisão 215).
    { rotulo: "Cliente", valor: clienteNomeDoEnvio },
    { rotulo: "Marca", valor: marcaDoEnvio?.nome ?? herdados.produtoNome ?? "— não informada" },
    {
      // Herdada do orçamento — é a categoria com que o job chega ao
      // financeiro na abertura.
      rotulo: "Categoria",
      valor: herdados.categoriaNome ?? "— não informada",
    },
    {
      // Antes do envio, o que o usuário escolheu no formulário — não o
      // que estava no orçamento antes de ele abrir o modal. Depois do
      // envio, o que o JOB congelou: o orçamento pode ter mudado desde
      // então, e a conferência é do job.
      rotulo: "Cidade · Regional",
      valor:
        etapa === "enviada"
          ? `${herdados.cidadeNome ?? "—"} · ${herdados.regionalNome ?? "—"}`
          : `${dados.cidadeNome || "—"} · ${
              regionaisDoProjeto.find((r) => r.id === dados.regionalId)?.nome ??
              "—"
            }`,
    },
    // GP e produtor, desde a decisão 135, seguem a mesma regra: o que o
    // formulário escolheu antes do envio, o que o job gravou depois.
    {
      rotulo: "GP Responsável",
      valor:
        (etapa === "enviada"
          ? herdados.gpNome
          : gps.find((p) => p.id === dados.gpId)?.nome) ??
        "— não informado",
    },
    {
      rotulo: "Produtor Responsável",
      valor:
        (etapa === "enviada"
          ? herdados.produtorNome
          : produtores.find((p) => p.id === dados.produtorId)?.nome) ??
        "— não informado",
    },
    {
      rotulo: "Início · fim",
      valor: `${formatarData(dados.dataInicio)} → ${formatarData(dados.dataFim)}`,
      mono: true,
    },
    // Data do evento e recebimento: "Não se aplica" e uma linha por mês
    // no Fee e no Always On (decisão 149). O "Recebimento em" era
    // "Faturamento em" até 27/08/2026 — o campo é o mesmo
    // (`data_prevista_faturamento`), só o rótulo mudou.
    ...linhasDeDatasDoResumo(dados, semRecebimento, mesesDoEnvio),
  ];

  return (
    <>
      {/* Os banners de estado NÃO ficam aqui: no handoff eles vêm logo
          abaixo do cabeçalho, acima dos totais. Ver <BannersEstado>. */}

      {/* Barra de ação — gruda no rodapé da viewport enquanto a página rola. */}
      <div className={cn("sticky bottom-0 z-20 -mx-1 flex flex-wrap items-center justify-between gap-4 rounded-t-2xl border border-b-0 border-border bg-white/95 px-5 py-2 shadow-[0_-4px_16px_-8px_rgba(0,0,0,0.12)] backdrop-blur", loteDoSaveAtivo && "hidden")}>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {etapa === "rascunho" && aguardandoComite && pedidoDoComite && (
            <>
              <span className="text-xs text-muted-foreground">
                <strong className="text-amber-700">Versão {versaoLabel} aguardando aprovação</strong> · enviada
                por {pedidoDoComite.enviadoPor} em {formatDataAsHoraBr(pedidoDoComite.enviadoEm)}
              </span>
              <span className="truncate text-xs text-muted-foreground" title={pedidoDoComite.motivo}>
                Motivo: “{pedidoDoComite.motivo}”
              </span>
            </>
          )}
          {etapa === "rascunho" && devolvidaPeloComite && pedidoDoComite && (
            <>
              <span className="text-xs text-muted-foreground">
                <strong className="text-california-red">Devolvida por Aprovações</strong> ·{" "}
                {pedidoDoComite.decididoPor}, {formatDataAsHoraBr(pedidoDoComite.decididoEm)}
              </span>
              <span className="text-xs text-muted-foreground">
                Ajuste a versão e solicite a aprovação de novo.
              </span>
            </>
          )}
          {etapa === "rascunho" && !aguardandoComite && !devolvidaPeloComite && (
            <>
              <span className="text-xs text-muted-foreground">
                Aprovando{" "}
                <strong className="text-foreground">{versaoLabel}</strong> ·{" "}
                {midiaOff ? (
                  <>
                    {qtdGrupos} {qtdGrupos === 1 ? "meio" : "meios"} · {qtdItens}{" "}
                    {qtdItens === 1 ? "linha" : "linhas"}
                  </>
                ) : (
                  <>
                    {qtdGrupos} {qtdGrupos === 1 ? "grupo" : "grupos"} · {qtdItens}{" "}
                    {qtdItens === 1 ? "item" : "itens"}
                  </>
                )}
              </span>
              {bloqueio ? (
                <span className="flex items-start gap-1.5 text-xs font-medium text-california-red">
                  <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
                  {bloqueio}
                </span>
              ) : vaiAoComite ? (
                <span className="flex items-start gap-1.5 text-xs font-medium text-california-red">
                  <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
                  Esta versão vai para Aprovações: {comite?.motivos.join(" e ")}.
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">
                  Valor do Job{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {formatCurrency(valorJob, moeda)}
                  </span>{" "}
                  · alterações salvas automaticamente
                </span>
              )}
            </>
          )}
          {etapa === "aprovada" && (
            <>
              <span className="text-xs text-muted-foreground">
                <strong className="text-emerald-700">
                  Versão {versaoLabel} aprovada
                  {pedidoDoComite?.status === "aprovado" && " por Aprovações"}
                </strong>{" "}
                {pedidoDoComite?.status === "aprovado" &&
                  `· ${pedidoDoComite.decididoPor}, ${formatDataAsHoraBr(pedidoDoComite.decididoEm)} `}
                · valores travados para edição
              </span>
              <span className="text-xs text-muted-foreground">
                {codigoReservadoDoOrcamento
                  ? podeEnviarAbertura
                    ? `Próximo passo: reenviar o job ${codigoReservadoDoOrcamento} para o financeiro`
                    : `Próximo passo: o GP reenvia o job ${codigoReservadoDoOrcamento} para o financeiro`
                  : podeEnviarAbertura
                    ? "Próximo passo: abrir o job para o financeiro"
                    : "Próximo passo: o GP envia o job para abertura no financeiro"}
              </span>
            </>
          )}
          {etapa === "enviada" && job && (
            <>
              <span className="text-xs text-muted-foreground">
                Job{" "}
                <span className="font-mono font-semibold text-foreground">
                  {job.codigo}
                </span>{" "}
                {jobJaAberto ? situacaoDoJobAberto(job.status) : "enviado para abertura"}
              </span>
              <span className="text-xs text-muted-foreground">
                {job.data_prevista_faturamento
                  ? `${variosRecebimentos ? "Primeiro recebimento" : "Recebimento"} previsto para ${formatarData(job.data_prevista_faturamento)}`
                  : jobJaAberto
                    ? "Acompanhe pelo módulo de Jobs"
                    : "Aguardando abertura pelo financeiro"}
              </span>
            </>
          )}
          {etapa === "devolvida" && job && (
            <>
              <span className="text-xs text-muted-foreground">
                Job{" "}
                <span className="font-mono font-semibold text-foreground">
                  {job.codigo}
                </span>{" "}
                <strong className="text-california-red">
                  devolvido pelo financeiro
                </strong>
              </span>
              <span className="text-xs text-muted-foreground">
                {podeEnviarAbertura
                  ? "Corrija o que o motivo acima pede e reenvie. Para mudar o orçado, cancele a aprovação"
                  : "O GP corrige o que o motivo acima pede e reenvia"}
              </span>
            </>
          )}
          {/* Erro do cancelamento fica na barra: o diálogo já fechou. */}
          {modal === null && erroGeral && (
            <span className="flex items-start gap-1.5 text-xs font-medium text-california-red">
              <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
              {erroGeral}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {etapa === "rascunho" && vaiAoComite && (
            <button
              type="button"
              onClick={() => {
                setErroGeral(null);
                setModal("comite");
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition-all hover:bg-california-red-hover hover:shadow-brand"
            >
              <Gavel className="h-4 w-4" />
              Solicitar aprovação
            </button>
          )}
          {etapa === "rascunho" && aguardandoComite && (
            <button
              type="button"
              onClick={() => {
                setErroGeral(null);
                setModal("cancelar_comite");
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2 text-[13px] font-semibold text-foreground transition-colors hover:border-california-red/40 hover:text-california-red"
            >
              <Undo2 className="h-4 w-4" />
              Cancelar envio
            </button>
          )}
          {etapa === "rascunho" && !vaiAoComite && !aguardandoComite && (
            <button
              type="button"
              onClick={() => setModal("aprovar")}
              disabled={bloqueio !== null}
              title={bloqueio ?? undefined}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-emerald-700 hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-sm disabled:hover:bg-emerald-600"
            >
              <CheckCircle2 className="h-4 w-4" />
              Aprovar versão
            </button>
          )}
          {/* Cancelar envio (decisão 057): só enquanto o job espera o
              financeiro. No job devolvido ele saiu em 29/09/2026 (decisão
              128): a correção se faz com o job vivo, e o que muda o orçado
              passa pelo "Cancelar aprovação" da versão, que guarda o
              código. Com o job já aberto, também não: o servidor recusa, e
              o cancelamento dele é o pedido da página do job (decisão 169). */}
          {etapa === "enviada" && !jobJaAberto && (
            <button
              type="button"
              onClick={() => {
                setErroGeral(null);
                setModal("cancelar_envio");
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2 text-[13px] font-semibold text-foreground hover:border-california-red/40 hover:text-california-red transition-colors"
            >
              <Undo2 className="h-4 w-4" />
              Cancelar envio à abertura
            </button>
          )}
          {etapa === "enviada" && (
            <button
              type="button"
              onClick={() => setModal("envio")}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2 text-[13px] font-semibold text-foreground hover:border-california-red/40 hover:text-california-red transition-colors"
            >
              <FileText className="h-4 w-4" />
              Ver dados do job
            </button>
          )}
          {(etapa === "aprovada" || etapa === "devolvida") && podeEnviarAbertura && (
            <button
              type="button"
              onClick={abrirFormulario}
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-california-red-hover hover:shadow-brand transition-all"
            >
              Enviar Job para Abertura
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Comitê de Aprovações (decisão 223): o pedido, com o motivo. */}
      <SolicitarAprovacaoDialog
        aberto={modal === "comite"}
        titulo={`Solicitar a aprovação da versão ${versaoLabel}?`}
        descricao="Esta versão só é aprovada em Aprovações. Enquanto decidem, a versão fica travada."
        linhas={linhasDoMotivoDaVersao({
          pegaResultado: comite?.pegaResultado === true,
          resultadoGeral,
          resultadoMinimo: comite?.resultadoMinimo ?? 20,
          pegaPlanejado: comite?.pegaPlanejado === true,
          excecao: comite?.taxasDaExcecao ?? null,
          itensAcima: itensAcimaDoOrcado,
        })}
        motivoInicial={devolvidaPeloComite ? (pedidoDoComite?.motivo ?? "") : ""}
        placeholder="Ex.: o cliente fechou o pacote com desconto; a margem volta no segundo evento."
        onFechar={() => setModal(null)}
        onEnviar={handleSolicitarComite}
      />
      <ConfirmDialog
        open={modal === "cancelar_comite"}
        onOpenChange={(o) => !o && setModal(null)}
        title="Cancelar o envio para aprovação?"
        description={
          <>
            A versão sai da caixa de Aprovações e volta a ser editável. Para aprovar, será preciso
            solicitar a aprovação de novo.
            {erroGeral && <span className="mt-3 block text-xs text-california-red">{erroGeral}</span>}
          </>
        }
        confirmLabel="Cancelar envio"
        cancelLabel="Voltar"
        pending={pending}
        onConfirm={handleCancelarComite}
      />

      {/* Cancelar envio à abertura (decisão 057) */}
      <ConfirmDialog
        open={modal === "cancelar_envio"}
        onOpenChange={(o) => !o && setModal(null)}
        title="Cancelar o envio à abertura?"
        description={
          <>
            O job{" "}
            <strong className="font-mono text-foreground">{job?.codigo}</strong>{" "}
            é cancelado e o orçamento volta a{" "}
            <strong className="text-foreground">Aprovado</strong>, com o envio
            disponível de novo. Saves e BVs voltam para a versão.
            {job && (
              <PPsQueTravam
                jobId={job.id}
                pps={ppsQueTravam}
                depois="cancelar o envio"
              />
            )}
            {erroGeral && (
              <span className="mt-3 block text-xs text-california-red">
                {erroGeral}
              </span>
            )}
          </>
        }
        confirmLabel="Sim, cancelar envio"
        cancelLabel="Voltar"
        pending={pending}
        // Com PP gerada o servidor recusaria; a lista acima diz o porquê e
        // traz o botão que as cancela (decisão 143).
        confirmDisabled={ppsQueTravam.length > 0}
        onConfirm={handleCancelarEnvio}
      />

      {/* Pop-up 1 — confirmar aprovação */}
      <ConfirmDialog
        open={modal === "aprovar"}
        onOpenChange={(o) => !o && setModal(null)}
        title="Tem certeza que quer aprovar esse orçamento?"
        description={
          <>
            A versão <strong className="text-foreground">{versaoLabel}</strong>{" "}
            passa a ser a versão aprovada do orçamento{" "}
            <strong className="text-foreground">{orcamentoNome}</strong> e seus
            valores ficam travados. Novas alterações exigem uma nova versão.
            <span className="mt-4 flex flex-col gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3.5">
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-[13px] text-muted-foreground">
                  Custo planejado
                </span>
                <span className="font-mono text-[13px] font-semibold text-foreground">
                  {formatCurrency(custoPlanejado, moeda)}
                </span>
              </span>
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-[13px] text-muted-foreground">
                  Valor do Job
                </span>
                <span className="font-mono text-[13px] font-semibold text-foreground">
                  {formatCurrency(valorJob, moeda)}
                </span>
              </span>
            </span>
            {erroGeral && (
              <span className="mt-3 block text-xs text-california-red">
                {erroGeral}
              </span>
            )}
          </>
        }
        confirmLabel="Sim, aprovar versão"
        cancelLabel="Cancelar"
        pending={pending}
        onConfirm={handleAprovar}
      />

      {/* Pop-up 2 — formulário do job */}
      <EnviarJobModal
        open={modal === "form"}
        onOpenChange={(o) => !o && fecharFormulario()}
        onConfirmar={() => setModal("envio")}
        dados={dados}
        onChange={(patch) => setDados((d) => ({ ...d, ...patch }))}
        orcamentoNome={orcamentoNome}
        projetoNome={projetoNome}
        empresaNome={empresaNome}
        clientes={clientesDoEnvio}
        produtos={produtosDoEnvio}
        codigoJob={codigoDoEnvio}
        codigoReaproveitado={!job && codigoQueVolta !== null}
        rotuloFechamento={fechamento.rotulo}
        origemFechamento={fechamento.origem}
        valorTotal={fechamento.valorJob}
        faturamentoPrevisto={fechamento.faturamentoPrevisto}
        totalGeradoEmSave={fechamento.totalGeradoEmSave}
        totalConsumidoEmSave={fechamento.totalConsumidoEmSave}
        origensDoConsumo={origensDoConsumo}
        moeda={moeda}
        herdados={herdados}
        regionaisDoProjeto={regionaisDoProjeto}
        gps={gps}
        produtores={produtores}
        cidadesIniciais={cidadesIniciais}
        periodoTravado={periodoTravado}
        servicoInterno={servicoInterno}
        mesesDoEnvio={mesesDoEnvio}
        fieldErrors={fieldErrors}
        erroGeral={erroGeral}
      />

      {/* Pop-up 3 — confirmar envio. Voltar NÃO limpa o formulário.
          Com o job já enviado ele é a tela "Dados do job": mesma
          conferência, sem os botões que decidem (27/08/2026). */}
      <ConfirmarEnvioModal
        open={modal === "envio"}
        onOpenChange={(o) =>
          !o && setModal(etapa === "enviada" ? null : "form")
        }
        onVoltar={() => setModal("form")}
        onConfirmar={handleEnviar}
        pending={pending}
        somenteLeitura={etapa === "enviada"}
        reenvio={etapa === "devolvida"}
        codigoNovoNoReenvio={etapa === "devolvida" && !!job && codigoDoEnvio !== job.codigo}
        orcamentoNome={orcamentoNome}
        linhas={resumoEnvio}
        valorTotal={fechamento.valorJob}
        faturamentoPrevisto={fechamento.faturamentoPrevisto}
        totalGeradoEmSave={fechamento.totalGeradoEmSave}
        totalConsumidoEmSave={fechamento.totalConsumidoEmSave}
        origensDoConsumo={origensDoConsumo}
        moeda={moeda}
        // Só o que vai ao servidor: a linha em branco é descartada no envio
        // e, sem faturamento, o contato é opcional (decisão 105).
        contatos={dados.contatos.filter((c) => !contatoEmBranco(c))}
        observacoes={dados.observacoes}
        erro={erroGeral}
      />
    </>
  );
}

/**
 * Banners de estado do handoff. Ficam entre o cabeçalho e os totais, por
 * isso vivem fora de <FluxoAbertura> — que precisa ser o último filho da
 * página para o `sticky bottom-0` da barra funcionar.
 *
 * São puramente derivados do servidor: nenhum estado de cliente aqui.
 */
export function BannersEstado({
  versaoLabel,
  aprovada,
  job,
  jobHref,
  correcao,
  comErratas = false,
}: {
  versaoLabel: string;
  aprovada: boolean;
  /** Decisão 226: a versão mostra a planilha do job, com as erratas. */
  comErratas?: boolean;
  job: JobExistente | null;
  jobHref: string | null;
  /** O job cancelado pelo "Cancelar aprovação" da devolução (decisão 128):
   *  o código que volta no próximo envio e o motivo do financeiro, que fica
   *  à vista até lá. `null` sem reserva ou com job vivo. */
  correcao: { codigo: string; motivo: string | null } | null;
}) {
  const devolvido = job?.status === "rejeitado_financeiro";
  if (!aprovada && !job && !correcao) return null;

  return (
    <>
      {aprovada && (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <Check className="h-[18px] w-[18px]" />
          </div>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-emerald-900">
              Versão {versaoLabel} aprovada
            </p>
            <p className="mt-0.5 text-xs text-emerald-700">
              {devolvido
                ? "Orçado travado · com o job devolvido, os dados do orçamento e o planejado podem ser corrigidos."
                : comErratas
                  ? "Valores travados para edição · as erratas do job entram aqui; a versão que o cliente aprovou fica no Histórico."
                  : "Valores travados para edição · novas alterações exigem uma nova versão."}
            </p>
          </div>
        </div>
      )}

      {/* Devolvido pelo financeiro (decisão 057): o motivo vem para cá,
          porque é aqui que a abertura se revisa e se reenvia. */}
      {job && job.status === "rejeitado_financeiro" && (
        <div className="flex flex-wrap items-start gap-4 rounded-2xl border border-california-red/30 bg-california-red/5 p-5 shadow-soft">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-california-red/10 text-california-red">
            <AlertTriangle className="h-[18px] w-[18px]" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-california-red">
              Abertura devolvida pelo financeiro ·{" "}
              <span className="font-mono">{job.codigo}</span>
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Corrija o formulário de abertura, os dados do orçamento (Editar)
              ou o planejado e reenvie o job. Para mudar o orçado, cancele a
              aprovação da versão: o job volta com o mesmo código no próximo
              envio.
            </p>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-california-red">
              Motivo da rejeição
            </p>
            {job.devolvido_em && (
              <p className="mt-1 text-[13px] text-muted-foreground">
                Devolvido pelo Financeiro em {formatDataAsHoraBr(job.devolvido_em)}
              </p>
            )}
            <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">
              {job.motivo_rejeicao?.trim() || "— sem motivo informado"}
            </p>
          </div>
          {jobHref && (
            <Link
              href={jobHref}
              prefetch={false}
              className="ml-auto inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-[13px] font-semibold text-foreground hover:border-california-red/40 hover:text-california-red transition-colors"
            >
              Ver job
              <ArrowUpRight className="h-[15px] w-[15px]" />
            </Link>
          )}
        </div>
      )}

      {!job && correcao && (
        <FaixaCorrecao codigo={correcao.codigo} motivo={correcao.motivo} aprovada={aprovada} />
      )}

      {job && job.status !== "rejeitado_financeiro" && (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card p-5 shadow-soft">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
            <Briefcase className="h-[18px] w-[18px]" />
          </div>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold">
              {/* O job já aberto não está "enviado para abertura" (corrigido
                  em 13/10/2026, junto da decisão 169). */}
              {jobPassouDaAbertura(job)
                ? `Job ${situacaoDoJobAberto(job.status)} · `
                : "Job enviado para abertura · "}
              <span className="font-mono">{job.codigo}</span>
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {jobPassouDaAbertura(job)
                ? "Acompanhe pelo módulo de Jobs"
                : "Aguardando abertura pelo financeiro"}
              {job.data_prevista_faturamento
                ? ` · ${
                    // Fee e Always On (decisão 149): uma data por mês, e a
                    // da frase é a do primeiro.
                    Object.keys(job.recebimento_previsto_por_mes ?? {}).length > 1
                      ? "primeiro recebimento"
                      : "recebimento"
                  } previsto para ${formatarData(job.data_prevista_faturamento)}`
                : ""}
            </p>
          </div>
          {jobHref && (
            <Link
              href={jobHref}
              prefetch={false}
              className="ml-auto inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-[13px] font-semibold text-foreground hover:border-california-red/40 hover:text-california-red transition-colors"
            >
              Ver job
              <ArrowUpRight className="h-[15px] w-[15px]" />
            </Link>
          )}
        </div>
      )}
    </>
  );
}

/**
 * O orçamento em correção depois do "Cancelar aprovação" da devolução
 * (decisão 128): sem job vivo, o motivo do financeiro continuaria só no job
 * cancelado, que não aparece em lugar nenhum. Fica aqui até o novo envio,
 * com o código que volta.
 */
function FaixaCorrecao({
  codigo,
  motivo,
  aprovada,
}: {
  codigo: string;
  motivo: string | null;
  aprovada: boolean;
}) {
  return (
    <div className="flex flex-wrap items-start gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-soft">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
        <History className="h-[18px] w-[18px]" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-amber-900">
          Em correção após a devolução do financeiro ·{" "}
          <span className="font-mono">{codigo}</span>
        </p>
        <p className="mt-0.5 text-xs text-amber-800">
          {aprovada
            ? `Versão aprovada de novo. Ao enviar para abertura, o job volta com o mesmo código, ${codigo}.`
            : `A aprovação foi cancelada para corrigir o orçamento. Ao aprovar de novo e enviar para abertura, o job volta com o mesmo código, ${codigo}.`}
        </p>
        <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-amber-800">
          Motivo da devolução
        </p>
        <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">
          {motivo?.trim() || "— sem motivo informado"}
        </p>
      </div>
    </div>
  );
}

/** O job que o financeiro já abriu (aberto, encerrado, finalizado): não
 *  está mais "enviado para abertura". */
function jobPassouDaAbertura(job: JobExistente | null): boolean {
  return (
    job !== null && job.status !== "aguardando_abertura" && job.status !== "rejeitado_financeiro"
  );
}

/** "aberto pelo financeiro", "encerrado", "finalizado" — a frase da barra e
 *  do banner para o job que já passou da abertura. */
function situacaoDoJobAberto(status: JobStatus): string {
  if (status === "encerrado") return "encerrado";
  if (status === "finalizado") return "finalizado";
  return "aberto pelo financeiro";
}

function formatarData(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}
