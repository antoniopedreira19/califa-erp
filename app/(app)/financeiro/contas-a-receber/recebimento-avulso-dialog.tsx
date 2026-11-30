"use client";

/**
 * O botão "Recebimento avulso" de Títulos a Receber (decisão 124).
 *
 * Três tipos, como no protótipo aprovado em 28/09/2026 (seção 1):
 *
 * - **Recebimento avulso** — dinheiro que entra sem nota fiscal (reembolso,
 *   devolução de fornecedor, juros). Empresa, descrição, valor, "Recebido
 *   de" opcional, regional e centro de custo. Sem job. Nas notas de sócio
 *   (decisão 231), o número da nota no lugar da regional: ela é TD.
 *   Revisão de 30/11/2026 (como o avulso a pagar da decisão 285): a regional
 *   é uma delas ou "Todas (TD)", pela tabela da empresa, sem rateio livre; o
 *   centro de custo aceita qualquer tipo ativo (a devolução de fornecedor
 *   volta no tipo do custo e o reduz).
 * - **Transferência entre contas** — dinheiro que só muda de conta. Sem
 *   empresa, regional nem plano (D17.2), só entre contas do mesmo CNPJ
 *   (D4 pendente), fora do DRE e do fluxo consolidado. Aqui "Criar e dar
 *   baixa" é uma chamada só: a transferência já nasce feita, na data.
 * - **Rendimento de aplicação** — o líquido do mês numa conta de aplicação
 *   (tipo Investimento). Empresa e regional (uma ou TD), centro de custo fixo, um
 *   por conta e por mês.
 *
 * - **Recebimento antes da NF** (decisão 260, pedido do Tiago) — o cliente
 *   pagou antes de a nota sair. Escolhe-se o job (ou o BV) e, logo abaixo,
 *   os campos de sempre do recebimento antes da NF (decisões 130, 229 e
 *   256): data, conta, valor, centro de custo e, no internacional, o câmbio
 *   (valor na moeda, cotação, IOF e tarifa).
 *   Saiu da aba Faturamento e do item à parte da conciliação: é um tipo do
 *   mesmo formulário de entrada de dinheiro.
 *
 * O rodapé segue o lançamento avulso de Títulos a Pagar (resposta do Tiago
 * de 28/09, que o protótipo v4 não mostra): **Criar** lança o título em
 * aberto, com a data prevista; **Criar e dar baixa** cria e abre a baixa em
 * seguida, onde se escolhem a data e a conta do recebimento.
 */

import * as React from "react";
import { format } from "date-fns";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  CalendarPlus,
  HandCoins,
  Handshake,
  Info,
  Loader2,
  Plus,
  TrendingUp,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { MoedaInput } from "@/components/ui/moeda-input";
import { Combobox, COMBOBOX_COMO_SELECT } from "@/components/ui/combobox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn, formatCurrency } from "@/lib/utils";
import { MutuoFormComDados, type InicialDoMutuo } from "../mutuos/mutuo-form";
import { centroDasNotasDeSocio, DESCRICAO_DAS_NOTAS, ehNotasDeSocio } from "@/lib/financeiro/notas-de-socio";
import type {
  ContaBancaria,
  PlanoContaSubtipo,
  PlanoContaTipo,
} from "@/lib/types";
import type { TabelaDoTdComNomes } from "@/lib/financeiro/rateio-da-regional";
import {
  criarRecebimentoAvulso,
  criarTransferenciaEntreContas,
  saldoDaContaNoDia,
  tabelasDoTdDoRecebimento,
} from "./actions-recebimento-avulso";
import {
  CamposDoRecebimentoAntesNf,
  type CambioPayload,
  type LinhaDoBancoNoRecebido,
  type RecebidoAntesPayload,
} from "./recebimento-antes-nf-dialog";
import {
  carregarAlvosDoRecebimentoAntesNf,
  registrarRecebimentoAntesNf,
  registrarRecebimentoAntesNfDoJob,
  registrarRecebimentoCambio,
  type AlvoDaConciliacao,
} from "./actions-recebimento-antes-nf";
import { registrarRecebimentoAntesNfPelaLinha } from "../conciliacao/actions-dia-a-dia";

export type TipoDoRecebimentoAvulso = "recebimento_avulso" | "antes_da_nf" | "transferencia" | "rendimento" | "mutuo";

/** Um rendimento já lançado: a tela avisa antes de o banco recusar o
 *  segundo da mesma conta no mesmo mês. */
export interface RendimentoLancado {
  conta_bancaria_id: string;
  /** "2026-09" */
  competencia: string;
  valor: number;
  codigo: string | null;
}

const TIPOS: Array<{
  chave: TipoDoRecebimentoAvulso;
  icone: typeof ArrowDownLeft;
  rotulo: string;
  sub: string;
}> = [
  // Decisão 260 (pedido do Tiago): o recebimento antes da NF é o primeiro
  // cartão, antes do recebimento avulso.
  {
    chave: "antes_da_nf",
    icone: HandCoins,
    rotulo: "Recebimento antes da NF",
    sub: "O cliente pagou antes de a nota sair",
  },
  {
    chave: "recebimento_avulso",
    icone: ArrowDownLeft,
    rotulo: "Recebimento avulso",
    sub: "Entrou dinheiro sem nota fiscal",
  },
  {
    chave: "transferencia",
    icone: ArrowLeftRight,
    rotulo: "Transferência entre contas",
    sub: "Dinheiro que só muda de conta",
  },
  {
    chave: "mutuo",
    icone: Handshake,
    rotulo: "Mútuo entre empresas",
    sub: "Empréstimo a outra empresa",
  },
  {
    chave: "rendimento",
    icone: TrendingUp,
    rotulo: "Rendimento de aplicação",
    sub: "Rendimento líquido do mês",
  },
];

const EXPLICA: Record<TipoDoRecebimentoAvulso, string> = {
  recebimento_avulso:
    "Reembolso, devolução de fornecedor, juros ou qualquer entrada que não passa por nota fiscal. Entra em Títulos a Receber sem job. O centro de custo diz onde entra no resultado: a devolução volta no tipo do custo e o reduz.",
  transferencia:
    "Não é receita nem despesa: fica fora do DRE e do fluxo de caixa consolidado. Aparece no extrato das duas contas, e cancelar desfaz as duas linhas juntas. Não pede empresa: a conta já diz de qual CNPJ é o dinheiro.",
  antes_da_nf:
    "Com envio do GP esperando nota, o recebimento vai para a nota do envio; sem envio, fica preso ao job, e o Novo faturamento associa à nota. Quando a nota sai, ele vira a parcela 1 dela, já recebida.",
  mutuo: "Dinheiro que muda de dono entre empresas: fica abaixo do Lucro líquido.",
  rendimento:
    "O valor líquido (depois do IR e do IOF), que é o que de fato entrou na aplicação. Entra como Receita Financeira, um lançamento por conta e por mês.",
};

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** Os últimos 12 meses, do atual para trás: "2026-09" → "setembro de 2026". */
function competencias(): Array<{ valor: string; rotulo: string }> {
  const hoje = new Date();
  const out: Array<{ valor: string; rotulo: string }> = [];
  for (let i = 0; i < 12; i += 1) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    out.push({
      valor: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      rotulo: `${MESES[d.getMonth()]} de ${d.getFullYear()}`,
    });
  }
  return out;
}

/** "2026-09" → "2026-09-30" */
function ultimoDiaDoMes(comp: string): string {
  const [a, m] = comp.split("-").map(Number);
  return format(new Date(a, m, 0), "yyyy-MM-dd");
}

function hoje(): string {
  return format(new Date(), "yyyy-MM-dd");
}

/** "td" = Todas, pela tabela da empresa; um id = aquela regional, a 100%. */
const TD = "td";

function Campo({
  rotulo,
  obrigatorio,
  ajuda,
  children,
}: {
  rotulo: string;
  obrigatorio?: boolean;
  ajuda?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label className="text-xs font-semibold">
        {rotulo}
        {obrigatorio && <span className="text-california-red"> *</span>}
      </label>
      {children}
      {ajuda && <p className="text-[11px] text-muted-foreground">{ajuda}</p>}
    </div>
  );
}

export function RecebimentoAvulsoDialog({
  open,
  onOpenChange,
  empresas,
  regionais,
  clientes,
  fornecedores,
  tipos,
  subtipos,
  contas,
  rendimentosLancados,
  onCriado,
  onCriadoNaLinha,
  tipoInicial = "recebimento_avulso",
  inicial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  empresas: Array<{ id: string; nome: string }>;
  regionais: Array<{ id: string; nome: string; ativo: boolean; empresa_id: string }>;
  clientes: Array<{ id: string; nome: string }>;
  fornecedores: Array<{ id: string; nome: string }>;
  tipos: PlanoContaTipo[];
  subtipos: PlanoContaSubtipo[];
  contas: ContaBancaria[];
  rendimentosLancados: RendimentoLancado[];
  /** O título nasceu. `abrirBaixa` pede para a tela abrir a baixa dele em
   *  seguida (o "Criar e dar baixa" do recebimento avulso e do
   *  rendimento); `mensagem` é o aviso para quando não abre. */
  onCriado: (id: string, abrirBaixa: boolean, mensagem: string) => void;
  /** Decisão 286: o recebimento avulso lançado pela linha do banco entra nela, já escolhido. */
  onCriadoNaLinha?: (id: string) => void;
  /** O tipo com que o formulário abre (o menu "Novo lançamento" da
   *  conciliação abre o rendimento e a transferência direto, decisão 195). */
  tipoInicial?: TipoDoRecebimentoAvulso;
  /** O "Lançar avulso" da conciliação com o banco (decisão 200): o
   *  recebimento avulso abre com a descrição, o valor e a data da linha.
   *  `notasDeSocio` abre já no centro das notas (decisão 231). */
  inicial?: {
    descricao: string;
    valor: number;
    data: string;
    notasDeSocio?: { empresaId: string | null; recebidoDe: string | null };
    /** Decisão 262 (revisão de 23/11/2026): a linha de crédito do extrato,
     *  no "Lançar avulso" da conciliação. No cartão "Recebimento antes da
     *  NF", a data, a conta e o valor são os dela e "Registrar e conciliar"
     *  deixa a linha conciliada, como o item do ⋯ da linha. O internacional
     *  só traz a data e a conta: o câmbio não se concilia pela linha. */
    linhaDoBanco?: LinhaDoBancoNoRecebido;
  };
}) {
  const [pending, startTransition] = React.useTransition();
  const [tipo, setTipo] = React.useState<TipoDoRecebimentoAvulso>("recebimento_avulso");
  const [erro, setErro] = React.useState<string | null>(null);

  // Comuns
  const [empresaId, setEmpresaId] = React.useState("");
  const [centavos, setCentavos] = React.useState("");
  const [regionalSel, setRegionalSel] = React.useState("");
  /** As tabelas de TD das empresas (null = carregando; sem chave = sem tabela). */
  const [td, setTd] = React.useState<Record<string, TabelaDoTdComNomes> | null>(null);
  // Recebimento avulso
  const [descricao, setDescricao] = React.useState("");
  const [dataPrevista, setDataPrevista] = React.useState(hoje());
  const [recebidoDe, setRecebidoDe] = React.useState<string | null>(null);
  const [tipoId, setTipoId] = React.useState("");
  const [subtipoId, setSubtipoId] = React.useState("");
  const [numeroNf, setNumeroNf] = React.useState("");
  // Rendimento
  const listaCompetencias = React.useMemo(competencias, []);
  const [contaAplicacao, setContaAplicacao] = React.useState("");
  const [competencia, setCompetencia] = React.useState(listaCompetencias[0].valor);
  const [dataRendimento, setDataRendimento] = React.useState(
    ultimoDiaDoMes(listaCompetencias[0].valor),
  );
  const [saldoNaData, setSaldoNaData] = React.useState<number | null>(null);
  // Transferência
  const [contaOrigem, setContaOrigem] = React.useState("");
  const [contaDestino, setContaDestino] = React.useState("");
  const [dataTransferencia, setDataTransferencia] = React.useState(hoje());
  const [saldoOrigem, setSaldoOrigem] = React.useState<number | null>(null);
  const [saldoDestino, setSaldoDestino] = React.useState<number | null>(null);
  /** Troca a chave dos campos não controlados (valor, datas) a cada
   *  abertura e a cada troca de tipo: eles montam de novo, vazios. */
  const [geracao, setGeracao] = React.useState(0);
  const [mutuoInicial, setMutuoInicial] = React.useState<InicialDoMutuo | undefined>(undefined);
  // Antes da NF: o job (ou o BV) escolhido aqui; embaixo, os campos de
  // sempre do recebimento antes da NF.
  const [alvos, setAlvos] = React.useState<AlvoDaConciliacao[] | null>(null);
  const [erroAlvos, setErroAlvos] = React.useState<string | null>(null);
  const [escolhido, setEscolhido] = React.useState<string | null>(null);
  const [erroAntes, setErroAntes] = React.useState<string | null>(null);
  const [pendingAntes, startAntes] = React.useTransition();
  const escolha = alvos?.find((a) => a.chave === escolhido) ?? null;

  const linhaDoBanco = inicial?.linhaDoBanco ?? null;
  // Decisão 286: o recebimento avulso pela linha do banco só cria (o título entra nela).
  const pelaLinhaDoBanco = linhaDoBanco !== null && tipo === "recebimento_avulso" && Boolean(onCriadoNaLinha);

  function registrarAntes(dados: RecebidoAntesPayload, cambio: CambioPayload | null) {
    const a = escolha;
    if (!a) return;
    setErroAntes(null);
    startAntes(async () => {
      // Decisão 262: pela linha do extrato, a data, a conta e o valor são os
      // dela (lidos no banco), e a linha sai conciliada na mesma transação —
      // a mesma action do item do ⋯ da linha. O câmbio vai como sempre.
      const pelaLinha = linhaDoBanco !== null && cambio === null;
      const res = pelaLinha
        ? await registrarRecebimentoAntesNfPelaLinha({
            linhaId: linhaDoBanco.id,
            envioNotaId: a.jobId ? null : a.envioNotaId,
            itemBvId: a.jobId ? null : a.itemBvId,
            jobId: a.jobId,
            tipoId: dados.plano_conta_tipo_id,
            subtipoId: dados.plano_conta_subtipo_id,
          })
        : a.jobId
          ? await registrarRecebimentoAntesNfDoJob({ job_id: a.jobId, ...dados })
          : cambio
            ? await registrarRecebimentoCambio({ envio_nota_id: a.envioNotaId, ...dados, ...cambio })
            : await registrarRecebimentoAntesNf({ envio_nota_id: a.envioNotaId, item_bv_id: a.itemBvId, ...dados });
      if (!res.ok) {
        setErroAntes(res.message);
        return;
      }
      const conciliado = pelaLinha ? " A linha do banco ficou conciliada." : "";
      onCriado(
        "",
        false,
        a.jobId
          ? `${formatCurrency(dados.valor, "BRL")} recebidos antes da NF em ${a.titulo}, presos ao job: o Novo faturamento associa à nota.${conciliado}`
          : `${formatCurrency(dados.valor, "BRL")} recebidos antes da NF em ${a.titulo}. Na emissão da nota, o valor entra como a parcela 1, já recebida.${conciliado}`,
      );
    });
  }

  // Os jobs que esperam nota se leem ao escolher o cartão: mudam com o dia.
  React.useEffect(() => {
    if (!open || tipo !== "antes_da_nf") return;
    let vivo = true;
    setAlvos(null);
    setErroAlvos(null);
    carregarAlvosDoRecebimentoAntesNf()
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setAlvos(r.alvos);
        else setErroAlvos(r.message);
      })
      .catch(() => vivo && setErroAlvos("Não foi possível abrir os jobs. Tente de novo."));
    return () => {
      vivo = false;
    };
  }, [open, tipo]);

  React.useEffect(() => {
    if (!open) return;
    setTipo(tipoInicial);
    limpar();
    if (inicial) {
      setDescricao(inicial.descricao);
      setCentavos(String(Math.round(inicial.valor * 100)));
      setDataPrevista(inicial.data);
    }
    setEmpresaId(empresas.length === 1 ? empresas[0].id : "");
    setRegionalSel("");
    const notas = inicial?.notasDeSocio;
    const centro = notas ? centroDasNotasDeSocio(tipos, subtipos) : null;
    if (notas && centro) {
      setTipoId(centro.tipoId);
      setSubtipoId(centro.subtipoId);
      setDescricao(DESCRICAO_DAS_NOTAS);
      if (notas.empresaId) setEmpresaId(notas.empresaId);
      setRecebidoDe(notas.recebidoDe);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // A tabela de TD de cada empresa, ao abrir: muda pouco, mas muda no ano.
  React.useEffect(() => {
    if (!open || td) return;
    let vivo = true;
    tabelasDoTdDoRecebimento()
      .then((r) => vivo && setTd(r.ok ? r.td : {}))
      .catch(() => vivo && setTd({}));
    return () => {
      vivo = false;
    };
  }, [open, td]);

  /** O que veio da linha do banco (descrição, valor e data) volta depois de limpar. */
  function reaplicarInicial() {
    if (!inicial) return;
    setDescricao(inicial.descricao);
    setCentavos(String(Math.round(inicial.valor * 100)));
    setDataPrevista(inicial.data);
  }

  function limpar() {
    setErro(null);
    setEscolhido(null);
    setErroAntes(null);
    setMutuoInicial(undefined);
    setCentavos("");
    setDescricao("");
    setDataPrevista(hoje());
    setRecebidoDe(null);
    setTipoId("");
    setSubtipoId("");
    setNumeroNf("");
    setContaAplicacao("");
    setCompetencia(listaCompetencias[0].valor);
    setDataRendimento(ultimoDiaDoMes(listaCompetencias[0].valor));
    setSaldoNaData(null);
    setContaOrigem("");
    setContaDestino("");
    setDataTransferencia(hoje());
    setSaldoOrigem(null);
    setSaldoDestino(null);
    setGeracao((g) => g + 1);
  }

  function trocarTipo(t: TipoDoRecebimentoAvulso) {
    if (t === tipo) return;
    setTipo(t);
    limpar();
    // Trocar de cartão não apaga o que veio da linha do banco (30/11/2026).
    reaplicarInicial();
  }

  const contasAplicacao = contas.filter((c) => c.ativo && c.tipo === "investimento");
  const contasAtivas = contas.filter((c) => c.ativo);
  const origemObj = contasAtivas.find((c) => c.id === contaOrigem) ?? null;
  const destinoObj = contasAtivas.find((c) => c.id === contaDestino) ?? null;
  const cnpjsDiferentes =
    origemObj !== null &&
    destinoObj !== null &&
    origemObj.empresa_contabil_id !== destinoObj.empresa_contabil_id;
  const regionaisDaEmpresa = regionais.filter((r) => r.empresa_id === empresaId);
  // Qualquer tipo ativo, como no avulso a pagar (30/11/2026): a devolução de
  // fornecedor volta no tipo do custo e o reduz, em vez de virar receita.
  const tiposDoCentro = tipos.filter((t) => t.ativo);
  const subtiposDoTipo = tipoId
    ? subtipos.filter((s) => s.tipo_id === tipoId && s.ativo)
    : [];
  const ehNotas = tipo === "recebimento_avulso" && ehNotasDeSocio(tipos, subtipos, subtipoId);
  const itensRecebidoDe = [
    ...clientes.map((c) => ({ value: `c:${c.id}`, label: c.nome, descricao: "Cliente" })),
    ...fornecedores.map((f) => ({ value: `f:${f.id}`, label: f.nome, descricao: "Fornecedor" })),
  ];
  const valor = Number(centavos || "0") / 100;
  const rendimentoDoMes =
    tipo === "rendimento" && contaAplicacao
      ? rendimentosLancados.find(
          (r) => r.conta_bancaria_id === contaAplicacao && r.competencia === competencia,
        ) ?? null
      : null;

  // Saldo da aplicação no dia do lançamento: a prévia "depois do
  // rendimento" do protótipo.
  React.useEffect(() => {
    if (tipo !== "rendimento" || !contaAplicacao || !dataRendimento) {
      setSaldoNaData(null);
      return;
    }
    let vivo = true;
    saldoDaContaNoDia({ conta_bancaria_id: contaAplicacao, data: dataRendimento }).then(
      (res) => {
        if (vivo) setSaldoNaData(res.ok ? res.saldo : null);
      },
    );
    return () => {
      vivo = false;
    };
  }, [tipo, contaAplicacao, dataRendimento]);

  // Saldos das duas contas no dia: a prévia "saldo passa a" do protótipo.
  React.useEffect(() => {
    if (tipo !== "transferencia" || !dataTransferencia) {
      setSaldoOrigem(null);
      setSaldoDestino(null);
      return;
    }
    let vivo = true;
    const buscar = (id: string, set: (v: number | null) => void) => {
      if (!id) {
        set(null);
        return;
      }
      saldoDaContaNoDia({ conta_bancaria_id: id, data: dataTransferencia }).then((res) => {
        if (vivo) set(res.ok ? res.saldo : null);
      });
    };
    buscar(contaOrigem, setSaldoOrigem);
    buscar(contaDestino, setSaldoDestino);
    return () => {
      vivo = false;
    };
  }, [tipo, contaOrigem, contaDestino, dataTransferencia]);

  function trocarEmpresa(id: string) {
    setEmpresaId(id);
    // As regionais são da empresa: trocar a empresa zera a regional.
    setRegionalSel("");
    setErro(null);
  }

  function registrarTransferencia(transferir: boolean) {
    if (!contaOrigem || !contaDestino) return setErro("Escolha a conta de origem e a de destino.");
    if (contaOrigem === contaDestino) {
      return setErro("A conta de destino precisa ser diferente da de origem.");
    }
    if (cnpjsDiferentes) {
      return setErro(
        "Transferência só entre contas do mesmo CNPJ. Entre CNPJs diferentes é mútuo.",
      );
    }
    if (!valor) return setErro("Informe o valor da transferência.");
    if (!dataTransferencia) return setErro("Informe a data.");
    startTransition(async () => {
      const res = await criarTransferenciaEntreContas({
        conta_origem_id: contaOrigem,
        conta_destino_id: contaDestino,
        valor,
        data_prevista: dataTransferencia,
        descricao: descricao.trim() || null,
        transferir,
      });
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      onCriado(
        res.id,
        false,
        transferir
          ? `Transferência de ${formatCurrency(valor, "BRL")} registrada, com as duas linhas no extrato.`
          : `Transferência de ${formatCurrency(valor, "BRL")} criada em Títulos a Receber, a transferir.`,
      );
    });
  }

  function registrar(darBaixa: boolean) {
    setErro(null);
    if (tipo === "transferencia") return registrarTransferencia(darBaixa);
    if (!empresaId) return setErro("Escolha a empresa.");
    if (!valor) {
      return setErro(
        tipo === "rendimento"
          ? "Informe o rendimento líquido do mês."
          : "Informe o valor.",
      );
    }
    if (!ehNotas && !regionalSel) return setErro("Escolha a regional: uma delas ou Todas (TD).");

    let payload: Record<string, unknown>;
    let resumo: string;
    if (tipo === "recebimento_avulso") {
      if (descricao.trim().length < 3) return setErro("Informe a descrição.");
      if (!dataPrevista) return setErro("Informe a data prevista do recebimento.");
      if (!tipoId || !subtipoId) return setErro("Selecione o centro de custo.");
      if (ehNotas && !numeroNf.trim()) return setErro("Informe o número da nota.");
      payload = {
        tipo_entrada: "recebimento_avulso",
        empresa_id: empresaId,
        valor,
        data_prevista: dataPrevista,
        descricao: descricao.trim(),
        cliente_id: recebidoDe?.startsWith("c:") ? recebidoDe.slice(2) : null,
        fornecedor_id: recebidoDe?.startsWith("f:") ? recebidoDe.slice(2) : null,
        plano_conta_tipo_id: tipoId,
        plano_conta_subtipo_id: subtipoId,
        numero_nf: ehNotas ? numeroNf.trim() : null,
        regional: ehNotas ? null : regionalSel,
      };
      resumo = ehNotas
        ? `Nota de sócio de ${formatCurrency(valor, "BRL")} criada`
        : `Recebimento avulso de ${formatCurrency(valor, "BRL")} criado`;
    } else {
      if (!contaAplicacao) return setErro("Escolha a conta de aplicação.");
      if (!dataRendimento) return setErro("Informe a data do lançamento.");
      if (rendimentoDoMes) {
        return setErro(
          "Esta conta já tem o rendimento deste mês. Cancele ou exclua o que existe antes de lançar de novo.",
        );
      }
      payload = {
        tipo_entrada: "rendimento",
        empresa_id: empresaId,
        valor,
        data_prevista: dataRendimento,
        conta_bancaria_prevista_id: contaAplicacao,
        competencia: `${competencia}-01`,
        regional: regionalSel,
      };
      resumo = `Rendimento de ${formatCurrency(valor, "BRL")} criado`;
    }

    startTransition(async () => {
      const res = await criarRecebimentoAvulso(payload);
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      // Decisão 286: pela linha do banco, o recebimento avulso entra nela.
      if (pelaLinhaDoBanco && onCriadoNaLinha) onCriadoNaLinha(res.id);
      else onCriado(res.id, darBaixa, `${resumo} em Títulos a Receber.`);
    });
  }

  const tipoRendimento = tipos.find((t) => t.codigo === "10");

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[860px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-california-red" />
            {tipo === "mutuo" ? "Mútuo entre empresas" : "Recebimento avulso"}
          </DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-5 gap-2">
          {TIPOS.map((t) => {
            const Icone = t.icone;
            const ativo = tipo === t.chave;
            return (
              <button
                key={t.chave}
                type="button"
                onClick={() => trocarTipo(t.chave)}
                aria-pressed={ativo}
                className={cn(
                  "flex flex-col items-start gap-1.5 rounded-xl border px-3 py-2.5 text-left transition-colors",
                  ativo
                    ? "border-california-red bg-california-red/[0.06]"
                    : "border-border bg-white hover:border-california-red/40",
                )}
              >
                <Icone
                  className={cn("h-4 w-4", ativo ? "text-california-red" : "text-muted-foreground")}
                />
                <span
                  className={cn(
                    "text-[12.5px] font-semibold leading-tight",
                    ativo ? "text-california-red" : "text-foreground",
                  )}
                >
                  {t.rotulo}
                </span>
                <span className="text-[11px] leading-snug text-muted-foreground">{t.sub}</span>
              </button>
            );
          })}
        </div>

        {tipo === "mutuo" ? (
          <MutuoFormComDados
            key={geracao}
            alvo={{ modo: "novo", inicial: mutuoInicial }}
            onFechar={() => onOpenChange(false)}
            onFeito={(mensagem: string) => onCriado("", false, mensagem)}
            onTransferencia={(o: string, d: string) => {
              setTipo("transferencia");
              limpar();
              setContaOrigem(o);
              setContaDestino(d);
            }}
          />
        ) : (
        <>
        {erro && (
          <div className="flex items-start gap-2 rounded-lg border border-california-red/40 bg-california-red/5 p-3 text-sm text-california-red">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        <div className="space-y-3">
          {tipo === "antes_da_nf" && (
            <>
              <Campo rotulo="Job ou BV" obrigatorio>
                {alvos === null && !erroAlvos ? (
                  <div className="flex h-11 items-center gap-2 rounded-lg border border-border px-3 text-[13px] text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Lendo os jobs que esperam nota…
                  </div>
                ) : (
                  <Combobox
                    items={(alvos ?? []).map((a) => ({
                      value: a.chave,
                      label: a.rotulo,
                      descricao: a.descricao,
                      busca: a.busca,
                    }))}
                    value={escolhido}
                    onChange={(v) => setEscolhido(v ?? null)}
                    placeholder="Selecione o job ou o BV"
                    buscaPlaceholder="Escreva o código, o nome ou o cliente"
                    className={COMBOBOX_COMO_SELECT}
                  />
                )}
              </Campo>
              {escolha && (
                <CamposDoRecebimentoAntesNf
                  key={escolha.chave}
                  alvo={escolha}
                  linha={linhaDoBanco}
                  contas={contas}
                  tipos={tipos}
                  subtipos={subtipos}
                  pending={pendingAntes}
                  erro={erroAntes}
                  onCancelar={() => onOpenChange(false)}
                  onConfirm={registrarAntes}
                />
              )}
              {erroAlvos && (
                <div className="flex items-start gap-2 rounded-lg border border-california-red/40 bg-california-red/5 p-3 text-sm text-california-red">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{erroAlvos}</span>
                </div>
              )}
            </>
          )}
          {tipo === "recebimento_avulso" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Campo rotulo="Data prevista do recebimento" obrigatorio>
                  <DatePicker
                    key={`data-${geracao}`}
                    name="data_prevista"
                    defaultValue={dataPrevista}
                    onDateChange={(d) => {
                      setDataPrevista(d ? format(d, "yyyy-MM-dd") : "");
                      setErro(null);
                    }}
                  />
                </Campo>
                <Campo rotulo="Valor" obrigatorio>
                  <MoedaInput
                    key={`valor-${geracao}`}
                    defaultValue={centavos ? (Number(centavos) / 100).toFixed(2) : ""}
                    onCentavosChange={(c) => {
                      setCentavos(c);
                      setErro(null);
                    }}
                  />
                </Campo>
              </div>
              <Campo rotulo="Empresa" obrigatorio>
                <Select value={empresaId} onValueChange={trocarEmpresa}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione a empresa..." />
                  </SelectTrigger>
                  <SelectContent>
                    {empresas.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Campo>
              <Campo rotulo="Descrição" obrigatorio>
                <input
                  type="text"
                  value={descricao}
                  maxLength={200}
                  onChange={(e) => {
                    setDescricao(e.target.value);
                    setErro(null);
                  }}
                  placeholder="Ex.: reembolso das passagens do evento"
                  className="flex h-11 w-full rounded-lg border border-border bg-white px-3.5 py-2 text-sm placeholder:text-muted-foreground/60 focus-visible:border-california-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/15"
                />
              </Campo>
              <div className={ehNotas ? "grid grid-cols-[1fr_180px] gap-3" : ""}>
                <Campo rotulo="Recebido de (opcional)">
                  <Combobox
                    items={itensRecebidoDe}
                    value={recebidoDe}
                    onChange={setRecebidoDe}
                    placeholder="Cliente ou fornecedor..."
                    buscaPlaceholder="Escreva o nome"
                    limpavel
                    className={COMBOBOX_COMO_SELECT}
                  />
                </Campo>
                {ehNotas && (
                  <Campo rotulo="Número da nota" obrigatorio>
                    <input
                      type="text"
                      value={numeroNf}
                      maxLength={30}
                      onChange={(e) => {
                        setNumeroNf(e.target.value);
                        setErro(null);
                      }}
                      placeholder="Ex.: 44"
                      className="flex h-11 w-full rounded-lg border border-border bg-white px-3.5 py-2 text-sm placeholder:text-muted-foreground/60 focus-visible:border-california-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/15"
                    />
                  </Campo>
                )}
              </div>
              {ehNotas ? (
                <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-[12px]">
                  <span className="text-muted-foreground">Regional</span>
                  <span className="font-medium">Todas (TD), como na planilha</span>
                </div>
              ) : (
                <RegionalDaEmpresa
                  empresaId={empresaId}
                  valor={regionalSel}
                  onChange={(v) => {
                    setRegionalSel(v);
                    setErro(null);
                  }}
                  regionais={regionaisDaEmpresa}
                  td={td}
                  pending={pending}
                />
              )}
              <Campo
                rotulo="Centro de custo"
                obrigatorio
                ajuda={
                  ehNotas
                    ? "Não é receita: fica na Distribuição de lucro, abaixo do Lucro líquido."
                    : "Define onde entra no DRE: na receita, ou no custo que a devolução reduz."
                }
              >
                <div className="grid grid-cols-2 gap-3">
                  <Combobox
                    items={tiposDoCentro.map((t) => ({
                      value: t.id,
                      label: `${t.codigo} · ${t.nome}`,
                    }))}
                    value={tipoId || null}
                    onChange={(v) => {
                      setTipoId(v ?? "");
                      setSubtipoId("");
                      setErro(null);
                    }}
                    placeholder="Tipo..."
                    buscaPlaceholder="Escreva o código ou o nome"
                    className={COMBOBOX_COMO_SELECT}
                  />
                  <Combobox
                    items={subtiposDoTipo.map((s) => ({ value: s.id, label: s.nome }))}
                    value={subtipoId || null}
                    onChange={(v) => {
                      setSubtipoId(v ?? "");
                      setErro(null);
                    }}
                    disabled={!tipoId || subtiposDoTipo.length === 0}
                    placeholder={!tipoId ? "Escolha o tipo primeiro" : "Subtipo..."}
                    buscaPlaceholder="Escreva o nome do subtipo"
                    className={COMBOBOX_COMO_SELECT}
                  />
                </div>
              </Campo>
            </>
          )}

          {tipo === "transferencia" && (
            <>
              <div className="grid grid-cols-[1fr_28px_1fr] items-end gap-2">
                <Campo rotulo="Conta de origem" obrigatorio>
                  <Select
                    value={contaOrigem}
                    onValueChange={(v) => {
                      setContaOrigem(v);
                      if (v === contaDestino) setContaDestino("");
                      setErro(null);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a conta..." />
                    </SelectTrigger>
                    <SelectContent>
                      {contasAtivas.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.nome} · {c.banco}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Campo>
                <div className="flex h-11 items-center justify-center text-muted-foreground">
                  <ArrowRight className="h-4 w-4" />
                </div>
                <Campo rotulo="Conta de destino" obrigatorio>
                  <Select
                    value={contaDestino}
                    onValueChange={(v) => {
                      setContaDestino(v);
                      setErro(null);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a conta..." />
                    </SelectTrigger>
                    <SelectContent>
                      {contasAtivas.map((c) => (
                        <SelectItem key={c.id} value={c.id} disabled={c.id === contaOrigem}>
                          {c.nome} · {c.banco}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Campo>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Campo rotulo="Data" obrigatorio ajuda="Em Criar e dar baixa, é a data em que as duas linhas entram no extrato.">
                  <DatePicker
                    key={`data-transf-${geracao}`}
                    name="data_transferencia"
                    defaultValue={dataTransferencia}
                    onDateChange={(d) => {
                      setDataTransferencia(d ? format(d, "yyyy-MM-dd") : "");
                      setErro(null);
                    }}
                  />
                </Campo>
                <Campo rotulo="Valor" obrigatorio>
                  <MoedaInput
                    key={`valor-transf-${geracao}`}
                    onCentavosChange={(c) => {
                      setCentavos(c);
                      setErro(null);
                    }}
                  />
                </Campo>
              </div>
              <Campo rotulo="Descrição (opcional)">
                <input
                  type="text"
                  value={descricao}
                  maxLength={200}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Ex.: aplicação do caixa do mês"
                  className="flex h-11 w-full rounded-lg border border-border bg-white px-3.5 py-2 text-sm placeholder:text-muted-foreground/60 focus-visible:border-california-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/15"
                />
              </Campo>
              {cnpjsDiferentes && (
                <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
                  <span className="flex-1">As contas são de CNPJs diferentes: o dinheiro muda de dono. Isso é um mútuo.</span>
                  <button
                    type="button"
                    onClick={() => {
                      const inicial = { origem: contaOrigem, destino: contaDestino, valor, data: dataTransferencia };
                      setTipo("mutuo");
                      limpar();
                      setMutuoInicial(inicial);
                    }}
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 text-[11.5px] font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <Handshake className="h-3 w-3" />
                    Lançar como mútuo
                  </button>
                </div>
              )}
              <div className="overflow-hidden rounded-xl border border-border text-[12.5px]">
                <div className="grid grid-cols-[1fr_auto_auto] items-center gap-4 border-b border-border px-4 py-2.5">
                  <span>
                    <span className="text-muted-foreground">Sai de</span>{" "}
                    <b className="font-semibold">{origemObj?.nome ?? "—"}</b>
                  </span>
                  <span className="font-mono font-semibold text-california-red">
                    {valor ? `− ${formatCurrency(valor, "BRL")}` : "—"}
                  </span>
                  <span className="w-[190px] text-right text-muted-foreground">
                    {saldoOrigem !== null && (
                      <>
                        saldo passa a{" "}
                        <b className="font-mono font-semibold text-foreground">
                          {formatCurrency(saldoOrigem - valor, "BRL")}
                        </b>
                      </>
                    )}
                  </span>
                </div>
                <div className="grid grid-cols-[1fr_auto_auto] items-center gap-4 px-4 py-2.5">
                  <span>
                    <span className="text-muted-foreground">Entra em</span>{" "}
                    <b className="font-semibold">{destinoObj?.nome ?? "escolha o destino"}</b>
                  </span>
                  <span className="font-mono font-semibold text-emerald-700">
                    {valor ? `+ ${formatCurrency(valor, "BRL")}` : "—"}
                  </span>
                  <span className="w-[190px] text-right text-muted-foreground">
                    {saldoDestino !== null && (
                      <>
                        saldo passa a{" "}
                        <b className="font-mono font-semibold text-foreground">
                          {formatCurrency(saldoDestino + valor, "BRL")}
                        </b>
                      </>
                    )}
                  </span>
                </div>
              </div>
            </>
          )}

          {tipo === "rendimento" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Campo rotulo="Conta de aplicação" obrigatorio>
                  <Select
                    value={contaAplicacao}
                    onValueChange={(v) => {
                      setContaAplicacao(v);
                      setErro(null);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a conta..." />
                    </SelectTrigger>
                    <SelectContent>
                      {contasAplicacao.length === 0 ? (
                        <div className="px-2 py-1.5 text-xs text-muted-foreground">
                          Nenhuma conta do tipo Investimento cadastrada.
                        </div>
                      ) : (
                        contasAplicacao.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.nome} · {c.banco}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </Campo>
                <Campo rotulo="Mês do rendimento" obrigatorio>
                  <Select
                    value={competencia}
                    onValueChange={(v) => {
                      setCompetencia(v);
                      setDataRendimento(ultimoDiaDoMes(v));
                      setGeracao((g) => g + 1);
                      setErro(null);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {listaCompetencias.map((c) => (
                        <SelectItem key={c.valor} value={c.valor}>
                          {c.rotulo}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Campo>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Campo rotulo="Data do lançamento" obrigatorio ajuda="Vem no último dia do mês.">
                  <DatePicker
                    key={`data-rend-${geracao}`}
                    name="data_rendimento"
                    defaultValue={dataRendimento}
                    onDateChange={(d) => {
                      setDataRendimento(d ? format(d, "yyyy-MM-dd") : "");
                      setErro(null);
                    }}
                  />
                </Campo>
                <Campo
                  rotulo="Rendimento líquido do mês"
                  obrigatorio
                  ajuda="Depois do IR e do IOF: o que entrou na aplicação."
                >
                  <MoedaInput
                    key={`valor-rend-${geracao}`}
                    onCentavosChange={(c) => {
                      setCentavos(c);
                      setErro(null);
                    }}
                  />
                </Campo>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-[12px]">
                <span className="text-muted-foreground">
                  Saldo da aplicação depois do rendimento
                </span>
                <span className="font-mono font-semibold">
                  {saldoNaData === null ? "—" : formatCurrency(saldoNaData + valor, "BRL")}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-[12px]">
                <span className="text-muted-foreground">Centro de custo</span>
                <span className="font-medium">
                  {tipoRendimento
                    ? `${tipoRendimento.codigo} · ${tipoRendimento.nome}`
                    : "10 · Receita Financeira"}{" "}
                  · Rendimento de aplicação
                </span>
              </div>
              {rendimentoDoMes && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
                  Esta conta já tem o rendimento deste mês
                  {rendimentoDoMes.codigo ? ` (${rendimentoDoMes.codigo})` : ""}:{" "}
                  <b className="font-mono">{formatCurrency(rendimentoDoMes.valor, "BRL")}</b>.
                  Para corrigir, cancele ou exclua esse lançamento e lance de novo.
                </div>
              )}
              <Campo rotulo="Empresa" obrigatorio>
                <Select value={empresaId} onValueChange={trocarEmpresa}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione a empresa..." />
                  </SelectTrigger>
                  <SelectContent>
                    {empresas.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Campo>
              <RegionalDaEmpresa
                empresaId={empresaId}
                valor={regionalSel}
                onChange={(v) => {
                  setRegionalSel(v);
                  setErro(null);
                }}
                regionais={regionaisDaEmpresa}
                td={td}
                pending={pending}
              />
            </>
          )}

          {!(tipo === "antes_da_nf" && escolha) && (
          <div className="flex items-start gap-2 rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span>{ehNotas ? "Nota de sócio paga à empresa. Não abate o saldo de mútuo." : EXPLICA[tipo]}</span>
          </div>
          )}
        </div>

        {tipo === "antes_da_nf" ? (
          escolha ? null : (
            <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled
                title="Escolha o job ou o BV"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                <HandCoins className="h-4 w-4" />
                Registrar recebimento
              </button>
            </div>
          )
        ) : (
        <div className="space-y-2 border-t border-border pt-4">
          {pelaLinhaDoBanco ? (
            <p className="text-[11px] text-muted-foreground text-pretty">
              <strong className="font-semibold text-foreground">Criar</strong> lança o título e o põe na linha do banco
              {linhaDoBanco ? ` de ${linhaDoBanco.data.slice(8, 10)}/${linhaDoBanco.data.slice(5, 7)}` : ""}: lá, é só conciliar (o recebimento sai com a data e a conta da linha).
            </p>
          ) : (
          <p className="text-[11px] text-muted-foreground text-pretty">
            <strong className="font-semibold text-foreground">Criar</strong> lança o título
            em aberto em Títulos a Receber.{" "}
            <strong className="font-semibold text-foreground">Criar e dar baixa</strong>{" "}
            {tipo === "transferencia"
              ? "registra a transferência agora, com as duas linhas no extrato."
              : "registra o recebimento agora e envia para a conciliação."}
          </p>
          )}
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={pending}
              className="rounded-lg px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => registrar(false)}
              disabled={pending}
              className={
                pelaLinhaDoBanco
                  ? "inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                  : "inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              }
            >
              <CalendarPlus className="h-4 w-4" />
              {pending && pelaLinhaDoBanco ? "Criando..." : "Criar"}
            </button>
            {!pelaLinhaDoBanco && (
            <button
              type="button"
              onClick={() => registrar(true)}
              disabled={pending}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
            >
              <Banknote className="h-4 w-4" />
              {pending ? "Criando..." : "Criar e dar baixa"}
            </button>
            )}
          </div>
        </div>
        )}
        </>
        )}
      </DialogContent>
    </Dialog>

    </>
  );
}

/**
 * A regional, como no avulso a pagar (decisão 285): uma regional da empresa
 * (100%) ou "Todas (TD)", pela tabela da empresa (Admin › Rateios
 * regionais). Sem rateio livre.
 */
function RegionalDaEmpresa({
  empresaId,
  valor,
  onChange,
  regionais,
  td,
  pending,
}: {
  empresaId: string;
  valor: string;
  onChange: (v: string) => void;
  regionais: Array<{ id: string; nome: string; ativo: boolean }>;
  td: Record<string, TabelaDoTdComNomes> | null;
  pending: boolean;
}) {
  const tabela = td?.[empresaId] ?? null;
  const ativas = regionais.filter((r) => r.ativo).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return (
    <div className="space-y-1.5">
      <Campo rotulo="Regional" obrigatorio>
        <Select value={valor || undefined} onValueChange={onChange} disabled={!empresaId || pending}>
          <SelectTrigger>
            <SelectValue placeholder={empresaId ? "Selecione a regional" : "Escolha a empresa primeiro"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TD} disabled={!tabela}>
              Todas (TD, pelo rateio){!tabela && td ? " · sem tabela" : ""}
            </SelectItem>
            {ativas.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Campo>
      {valor === TD && tabela && (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-[12px] text-muted-foreground">
          Rateio da empresa · tabela {tabela.ano}:{" "}
          <span className="font-medium text-foreground">
            {tabela.partes.map((p) => `${p.nome} ${p.percentual.toLocaleString("pt-BR")}%`).join(" · ")}
          </span>
        </p>
      )}
      {empresaId && td && !tabela && (
        <p className="text-[11px] text-muted-foreground">
          Esta empresa não tem a tabela de rateio (TD) completa: escolha uma regional. A tabela fica em Admin › Rateios regionais.
        </p>
      )}
    </div>
  );
}
