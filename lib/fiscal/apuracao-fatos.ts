/**
 * Os fatos da apuração lidos do banco (módulo fiscal, entrega 2 —
 * 02/10/2026): o que o motor (`lib/fiscal/apuracao.ts`) precisa para
 * calcular as guias.
 *
 * - **Notas de saída:** `faturamentos` emitidos que já guardam o CNPJ
 *   emissor e o CNAE (as notas de antes do módulo fiscal não dizem por qual
 *   CNPJ saíram e ficam de fora). Os jobs vêm de `faturamento_itens`
 *   (`job` e `save` apontam para o job); a nota avulsa e a de BV entram
 *   com a empresa gerencial da própria nota, sem regional.
 * - **Recebimentos:** as baixas de `titulos_receber` (`titulo_baixa`), com
 *   o bruto = líquido + o que o cliente reteve (`baixas_retencoes`).
 * - **NFs de fornecedor (decisão 152, 07/10/2026):** o cadastro
 *   `notas_fiscais_fornecedor`, uma linha por nota registrada pelo
 *   financeiro, que cobre ao menos uma PP aprovada ou paga. A nota conta UMA
 *   vez, pelo total, mesmo cobrindo mais de uma PP; o ISS retido sai da
 *   alíquota guardada na nota. Os pagamentos (`pp_baixa`), com o que a
 *   agência de fato reteve, vão na primeira nota de cada PP, com o código e
 *   o job da PP que pagou.
 * - **NF da prestação de contas da verba (decisão 189, 19/10/2026):** a
 *   aprovação da prestação registra a NF da loja com `registrada_na_pp_id` =
 *   a PP da verba, sem anexo de PP. Ela entra pela PP que a registrou (a
 *   verba, paga), sem pagamento: o dinheiro da verba saiu antes da nota, e
 *   não há retenção.
 * - **NF do lançamento avulso (decisão 285, 23/11/2026):** a nota que o
 *   avulso registrou (ou usa) entra pelo avulso: o ISS retido sai da alíquota
 *   da nota, as retenções federais das baixas dele (`avulsa_baixa`). O avulso
 *   não gera crédito de PIS/COFINS (Tiago, 23/11): a nota só do avulso fica
 *   fora do crédito. O "job" dela é só rótulo (o código AV), com a empresa e
 *   a regional do avulso (no TD, a empresa, sem regional).
 * - **INSS retido (decisão 361, 24/12/2026):** por nota e por documento que a
 *   paga. Vale a alíquota de INSS da aprovação da PP (`pedidos_compra_retencoes`)
 *   ou do lançamento avulso (`contas_avulsas_retencoes`; na folha, o valor da
 *   nota em `nf_retencoes`), sobre a parte da nota no documento. O documento
 *   aprovado sem INSS que reteve no pagamento entra pelo que as baixas
 *   retiveram, na primeira nota dele.
 * - **Aprovações:** `fiscal_aprovacoes`.
 *
 * Limites conhecidos (a próxima entrega trata): o estorno parcial do valor
 * de uma baixa (`*_estorno`) não reduz o bruto aqui; a nota de BV não sabe
 * a regional (o rateio dela cai na empresa, sem regional). A avulsa entra
 * pelo rateio de regionais dela (`faturamentos_regionais`, decisão 086; aqui
 * desde a 277 — a nota da planilha da 276 é avulsa e leva a regional do job
 * da planilha); sem rateio, cai na empresa, sem regional.
 */
import { carregarMutuosDoIof } from "./iof-mutuo-dados";
import type { MutuoDoIof } from "./iof-mutuo";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emLotes } from "@/lib/supabase/em-lotes";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import type { ImpostoRetido } from "@/lib/types";
import { dividirBaixaEntreNotas, type NotaDoTitulo } from "@/lib/fiscal/retencao-por-nota";
import { carregarCadastroFiscal, type CadastroFiscal } from "./cadastro";
import type {
  AprovacaoFiscal,
  Cota,
  FatosFiscais,
  InssRetidoDaNota,
  JobDoFato,
  NotaFornecedorFiscal,
  NotaSaidaFiscal,
  RecebimentoFiscal,
} from "./apuracao";

export interface FatosDoBanco {
  cadastro: CadastroFiscal;
  fatos: FatosFiscais;
  aprovacoes: AprovacaoFiscal[];
}

const IMPOSTOS: readonly ImpostoRetido[] = ["ISS", "PIS", "COFINS", "CSLL", "IRRF", "INSS"];
/** As PPs cujas notas entram na Apuração. */
const PP_QUE_CONTA = new Set(["aprovada", "pago"]);

type Nome = { nome_fantasia: string | null; razao_social: string | null } | null;
const nomeDa = (e: Nome) => e?.nome_fantasia?.trim() || e?.razao_social?.trim() || "—";

/** O dia de um instante em São Paulo ("AAAA-MM-DD"). */
function diaEmSaoPaulo(instante: string | null | undefined, reserva: string): string {
  if (!instante) return reserva;
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return reserva;
  return d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

function retidoDe(linhas: ReadonlyArray<{ imposto: string; valor: number | string }> | null) {
  const retido: Partial<Record<ImpostoRetido, number>> = {};
  for (const l of linhas ?? []) {
    const imposto = l.imposto as ImpostoRetido;
    if (!IMPOSTOS.includes(imposto)) continue;
    const valor = Number(l.valor);
    if (!Number.isFinite(valor) || valor <= 0) continue;
    retido[imposto] = Math.round(((retido[imposto] ?? 0) + valor) * 100) / 100;
  }
  return retido;
}

const somaRetida = (r: Partial<Record<ImpostoRetido, number>>) =>
  Object.values(r).reduce((s, v) => s + (v ?? 0), 0);

// ---------------------------------------------------------------------------
// As linhas como o banco devolve
// ---------------------------------------------------------------------------

interface JobDoBanco {
  id: string;
  codigo: string;
  nome: string;
  empresa_id: string;
  regional_id: string | null;
  empresa: Nome;
  regional: { nome: string } | null;
}

interface NotaDoBanco {
  id: string;
  numero_nf: string;
  data_emissao: string;
  valor_total: number | string;
  valor_deducoes: number | string | null;
  estabelecimento_id: string;
  fiscal_cnae_id: string;
  emitido_em: string | null;
  empresa_id: string;
  descricao: string | null;
  empresa: Nome;
  itens: Array<{ origem_tipo: string; origem_id: string | null; valor: number | string }> | null;
  /** O rateio de regionais da nota avulsa (decisão 086). */
  regionais: Array<{ regional_id: string; percentual: number | string; regional: { nome: string } | null }> | null;
}

interface RecebimentoDoBanco {
  id: string;
  valor: number | string;
  data_movimento: string;
  titulo: { faturamento_id: string } | null;
  retencoes: Array<{ imposto: string; valor: number | string }> | null;
}

interface NotaFornecedorDoBanco {
  id: string;
  numero: string;
  data_emissao: string;
  valor: number | string;
  tomador_estabelecimento_id: string;
  iss_retido_aliquota: number | string | null;
  credito_pis_cofins_retirado: boolean | null;
  credito_pis_cofins_motivo: string | null;
  registrada_na_pp_id: string | null;
  registrada_em: string | null;
  fornecedor: { nome: string | null; razao_social: string | null } | null;
  /** Decisão 189: a PP que registrou a nota — na NF da verba, a única. */
  pp_que_registrou: {
    id: string;
    codigo: string;
    status: string;
    verba_producao: boolean;
    job: JobDoBanco | null;
  } | null;
  anexos: Array<{
    created_at: string;
    /** A parte da nota nesta PP; null = a nota inteira. */
    nf_valor_na_pp?: number | string | null;
    pp: { id: string; codigo: string; status: string; job: JobDoBanco | null } | null;
  }> | null;
  /** Decisão 285: os lançamentos avulsos que trazem a nota. */
  avulsas?: Array<{
    created_at: string;
    conta: AvulsaDoBanco | null;
    /** A parte da nota neste título; null = a nota inteira. */
    nf_valor_na_conta: number | string | null;
    /** Decisão 322: o que a aprovação da folha reteve desta nota; null = a
     *  retenção é do título inteiro. */
    nf_retencoes: Array<{ imposto: string; valor: number | string }> | null;
  }> | null;
}

/** Decisão 285: o lançamento avulso que traz a NF. */
interface AvulsaDoBanco {
  id: string;
  codigo: string | null;
  descricao: string;
  empresa_id: string;
  regional_id: string | null;
  empresa: Nome;
  regional: { nome: string } | null;
}

/** Decisão 285: uma baixa de lançamento avulso, com o que de fato reteve. */
interface PagamentoAvulsoDoBanco {
  id: string;
  valor: number | string;
  data_movimento: string;
  conta_avulsa_id: string;
  retencoes: Array<{ imposto: string; valor: number | string }> | null;
}

interface PagamentoDoBanco {
  id: string;
  valor: number | string;
  data_movimento: string;
  pedido_compra_id: string;
  retencoes: Array<{ imposto: string; valor: number | string }> | null;
}

interface AprovacaoDoBanco {
  chave: string;
  data: string;
  valor_calculado: number | string;
  valor_guia: number | string;
  diferenca: boolean;
  compensacoes_usadas: unknown;
  cotas: unknown;
  saldo_credor_contabil: number | string | null;
  ajuste_base: number | string | null;
  ajuste_base_motivo: string | null;
}

const SELECT_JOB =
  "id, codigo, nome, empresa_id, regional_id, empresa:empresas(nome_fantasia, razao_social), regional:regionais(nome)";
/** Decisão 285: o avulso que traz a NF. */
const SELECT_AVULSA =
  "id, codigo, descricao, empresa_id, regional_id, empresa:empresas(nome_fantasia, razao_social), regional:regionais(nome)";

/** Decisão 285: o "job" da nota do avulso é só rótulo — o código AV, a
 *  empresa e a regional dele (no TD, sem regional). */
function jobDoAvulso(a: AvulsaDoBanco): JobDoFato {
  return {
    job_id: a.id,
    codigo: a.codigo ?? "Avulso",
    nome: a.descricao,
    empresa_id: a.empresa_id,
    empresa_nome: nomeDa(a.empresa),
    regional_id: a.regional_id,
    regional_nome: a.regional?.nome ?? null,
  };
}

function jobDoFato(j: JobDoBanco): JobDoFato {
  return {
    job_id: j.id,
    codigo: j.codigo,
    nome: j.nome,
    empresa_id: j.empresa_id,
    empresa_nome: nomeDa(j.empresa),
    regional_id: j.regional_id,
    regional_nome: j.regional?.nome ?? null,
  };
}

// ---------------------------------------------------------------------------
// A leitura
// ---------------------------------------------------------------------------

export async function carregarFatosFiscais(supabase: SupabaseClient, tenantId: string): Promise<FatosDoBanco> {
  const [cadastro, mutuos, notasRes, recebimentosRes, ppsRes, aprovacoesRes, inssDasPPsRes, inssDosAvulsosRes] = await Promise.all([
    carregarCadastroFiscal(supabase, tenantId),
    carregarMutuosDoIof(supabase, tenantId),
    // Página a página, como as notas de fornecedor logo abaixo: as notas
    // emitidas da produção eram 564 em 22/12/2026 e as baixas delas 229, as
    // duas a caminho do mesmo corte silencioso de 1.000 linhas.
    todasAsLinhas((de, ate) =>
      supabase
        .from("faturamentos")
        .select(
          "id, numero_nf, data_emissao, valor_total, valor_deducoes, estabelecimento_id, fiscal_cnae_id, emitido_em, empresa_id, descricao, " +
            "empresa:empresas(nome_fantasia, razao_social), itens:faturamento_itens(origem_tipo, origem_id, valor), " +
            "regionais:faturamentos_regionais(regional_id, percentual, regional:regionais(nome))",
        )
        .eq("tenant_id", tenantId)
        .eq("status", "emitido")
        .not("estabelecimento_id", "is", null)
        .not("fiscal_cnae_id", "is", null)
        .order("emitido_em")
        .order("id")
        .range(de, ate),
    ),
    // Dois vínculos entre lançamento e título (cada um aponta o outro): o
    // embed precisa do nome da chave. Só as baixas das notas com CNPJ
    // emissor (as da Apuração), de qualquer data: o adiantamento recebido
    // antes de outubro/2026 conta na emissão da nota (decisão 182).
    todasAsLinhas((de, ate) =>
      supabase
        .from("lancamentos_financeiros")
        .select(
          "id, valor, data_movimento, " +
            "titulo:titulos_receber!lancamentos_financeiros_titulo_receber_id_fkey!inner(faturamento_id, nota:faturamentos!inner(estabelecimento_id)), " +
            "retencoes:baixas_retencoes(imposto, valor)",
        )
        .eq("tenant_id", tenantId)
        .eq("origem", "titulo_baixa")
        .not("titulo.nota.estabelecimento_id", "is", null)
        .order("created_at")
        .order("id")
        .range(de, ate),
    ),
    // Página a página (`todasAsLinhas`): o PostgREST corta em 1.000 linhas sem
    // erro, e as notas registradas da produção eram 815 em 22/12/2026, com
    // ~100 novas por semana. Sem isto a apuração passaria a calcular com
    // notas faltando, em silêncio. A ordem (cadastro, depois id) é a chave
    // estável que a paginação exige; ela também fixa qual nota fica por
    // último na divisão da baixa entre as NFs do título (decisão 322), que
    // antes seguia a ordem física da tabela.
    todasAsLinhas((de, ate) =>
      supabase
        .from("notas_fiscais_fornecedor")
        .select(
          "id, numero, data_emissao, valor, tomador_estabelecimento_id, iss_retido_aliquota, " +
            "credito_pis_cofins_retirado, credito_pis_cofins_motivo, registrada_na_pp_id, registrada_em, " +
            "fornecedor:fornecedores(nome, razao_social), " +
            `pp_que_registrou:pedidos_compra!registrada_na_pp_id(id, codigo, status, verba_producao, job:jobs(${SELECT_JOB})), ` +
            `anexos:pedidos_compra_anexos(created_at, nf_valor_na_pp, pp:pedidos_compra(id, codigo, status, job:jobs(${SELECT_JOB}))), ` +
            `avulsas:contas_avulsas_anexos(created_at, nf_valor_na_conta, nf_retencoes, conta:contas_avulsas(${SELECT_AVULSA}))`,
        )
        .eq("tenant_id", tenantId)
        .not("registrada_em", "is", null)
        .order("created_at")
        .order("id")
        .range(de, ate),
    ),
    supabase
      .from("fiscal_aprovacoes")
      .select("chave, data, valor_calculado, valor_guia, diferenca, compensacoes_usadas, cotas, saldo_credor_contabil, ajuste_base, ajuste_base_motivo")
      .eq("tenant_id", tenantId)
      .order("aprovada_em"),
    // Decisão 361: a alíquota de INSS retido decidida na aprovação da PP e no
    // lançamento avulso. Só as linhas de INSS: são poucas (a retenção só
    // existe na cessão de mão de obra), mas a leitura é página a página.
    todasAsLinhas((de, ate) =>
      supabase
        .from("pedidos_compra_retencoes")
        .select("id, pedido_compra_id, aliquota")
        .eq("tenant_id", tenantId)
        .eq("imposto", "INSS")
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      supabase
        .from("contas_avulsas_retencoes")
        .select("id, conta_avulsa_id, aliquota")
        .eq("tenant_id", tenantId)
        .eq("imposto", "INSS")
        .order("id")
        .range(de, ate),
    ),
  ]);
  for (const [rotulo, r] of [
    ["faturamentos", notasRes],
    ["recebimentos", recebimentosRes],
    ["pps", ppsRes],
    ["aprovacoes", aprovacoesRes],
    ["inss_das_pps", inssDasPPsRes],
    ["inss_dos_avulsos", inssDosAvulsosRes],
  ] as const) {
    if (r.error) throw new Error(`[fiscal.fatos.${rotulo}] ${r.error.message}`);
  }

  const notasBanco = (notasRes.data ?? []) as unknown as NotaDoBanco[];
  const notasFornecedorBanco = (ppsRes.data ?? []) as unknown as NotaFornecedorDoBanco[];

  // Segunda rodada: os jobs das notas e os pagamentos das PPs.
  const idsDeJob = [
    ...new Set(
      notasBanco.flatMap((n) =>
        (n.itens ?? []).filter((i) => (i.origem_tipo === "job" || i.origem_tipo === "save") && i.origem_id).map((i) => i.origem_id!),
      ),
    ),
  ];
  // As PPs aprovadas ou pagas que as notas cobrem: os pagamentos delas.
  const idsDePP = [
    ...new Set(
      notasFornecedorBanco.flatMap((n) =>
        (n.anexos ?? []).filter((a) => a.pp && PP_QUE_CONTA.has(a.pp.status) && a.pp.job).map((a) => a.pp!.id),
      ),
    ),
  ];
  // Decisão 285: os avulsos que trazem as notas — as baixas deles.
  const idsDeAvulsa = [
    ...new Set(notasFornecedorBanco.flatMap((n) => (n.avulsas ?? []).filter((a) => a.conta).map((a) => a.conta!.id))),
  ];
  // Em lotes de ids (`emLotes`): a lista de um `.in()` viaja na URL, e a das
  // PPs com nota passou de mil em 21/12/2026. O servidor recusava o pedido
  // com 400 e a apuração inteira falhava em `fiscal.fatos.pagamentos`.
  const [jobsRes, pagamentosRes, pagamentosAvulsosRes] = await Promise.all([
    emLotes(idsDeJob, (lote) => supabase.from("jobs").select(SELECT_JOB).in("id", lote)),
    emLotes(idsDePP, (lote) =>
      supabase
        .from("lancamentos_financeiros")
        .select("id, valor, data_movimento, pedido_compra_id, retencoes:baixas_retencoes(imposto, valor)")
        .eq("tenant_id", tenantId)
        .eq("origem", "pp_baixa")
        .in("pedido_compra_id", lote),
    ),
    emLotes(idsDeAvulsa, (lote) =>
      supabase
        .from("lancamentos_financeiros")
        .select("id, valor, data_movimento, conta_avulsa_id, retencoes:baixas_retencoes(imposto, valor)")
        .eq("tenant_id", tenantId)
        .eq("origem", "avulsa_baixa")
        .in("conta_avulsa_id", lote),
    ),
  ]);
  if (jobsRes.error) throw new Error(`[fiscal.fatos.jobs] ${jobsRes.error.message}`);
  if (pagamentosRes.error) throw new Error(`[fiscal.fatos.pagamentos] ${pagamentosRes.error.message}`);
  if (pagamentosAvulsosRes.error) throw new Error(`[fiscal.fatos.pagamentos_avulsos] ${pagamentosAvulsosRes.error.message}`);

  return montarFatos({
    cadastro,
    notas: notasBanco,
    jobs: (jobsRes.data ?? []) as unknown as JobDoBanco[],
    recebimentos: (recebimentosRes.data ?? []) as unknown as RecebimentoDoBanco[],
    notasFornecedor: notasFornecedorBanco,
    mutuos,
    pagamentos: (pagamentosRes.data ?? []) as unknown as PagamentoDoBanco[],
    pagamentosAvulsos: (pagamentosAvulsosRes.data ?? []) as unknown as PagamentoAvulsoDoBanco[],
    aprovacoes: (aprovacoesRes.data ?? []) as unknown as AprovacaoDoBanco[],
    inssDasPPs: (inssDasPPsRes.data ?? []) as unknown as Array<{ pedido_compra_id: string; aliquota: number | string }>,
    inssDosAvulsos: (inssDosAvulsosRes.data ?? []) as unknown as Array<{ conta_avulsa_id: string; aliquota: number | string }>,
  });
}

/** A montagem, separada da leitura para dar para testar. */
export function montarFatos(e: {
  cadastro: CadastroFiscal;
  notas: NotaDoBanco[];
  jobs: JobDoBanco[];
  recebimentos: RecebimentoDoBanco[];
  notasFornecedor: NotaFornecedorDoBanco[];
  mutuos: MutuoDoIof[];
  pagamentos: PagamentoDoBanco[];
  /** Decisão 285: as baixas dos avulsos que trazem as notas. */
  pagamentosAvulsos?: PagamentoAvulsoDoBanco[];
  aprovacoes: AprovacaoDoBanco[];
  /** Decisão 361: a alíquota de INSS retido da aprovação de cada PP. */
  inssDasPPs?: Array<{ pedido_compra_id: string; aliquota: number | string }>;
  /** Decisão 361: a alíquota de INSS retido de cada lançamento avulso. */
  inssDosAvulsos?: Array<{ conta_avulsa_id: string; aliquota: number | string }>;
}): FatosDoBanco {
  const jobPorId = new Map(e.jobs.map((j) => [j.id, j]));
  const aliquotaValida = (x: number | string) => {
    const n = Number(x);
    return Number.isFinite(n) && n > 0 && n < 100 ? n : 0;
  };
  const inssDaPP = new Map((e.inssDasPPs ?? []).map((r) => [r.pedido_compra_id, aliquotaValida(r.aliquota)]));
  const inssDoAvulso = new Map((e.inssDosAvulsos ?? []).map((r) => [r.conta_avulsa_id, aliquotaValida(r.aliquota)]));

  const notas: NotaSaidaFiscal[] = e.notas.map((n) => {
    const valor = Number(n.valor_total);
    const porJob = new Map<string, JobDoFato & { valor: number }>();
    const somar = (fato: JobDoFato, v: number) => {
      const atual = porJob.get(fato.job_id);
      if (atual) atual.valor = Math.round((atual.valor + v) * 100) / 100;
      else porJob.set(fato.job_id, { ...fato, valor: v });
    };
    // Nota avulsa ou de BV: a empresa gerencial da nota, sem job; na avulsa,
    // uma parte por regional do rateio dela (decisão 277).
    const rateioAvulsa = (n.regionais ?? [])
      .map((r) => ({ id: r.regional_id, nome: r.regional?.nome ?? null, pct: Number(r.percentual) }))
      .filter((r) => r.pct > 0);
    const somarSemJob = (v: number) => {
      const base = {
        codigo: "Avulso",
        nome: n.descricao?.trim() || `NF ${n.numero_nf}`,
        empresa_id: n.empresa_id,
        empresa_nome: nomeDa(n.empresa),
      };
      if (!rateioAvulsa.length) {
        somar({ ...base, job_id: `nota:${n.id}`, regional_id: null, regional_nome: null }, v);
        return;
      }
      const somaPct = rateioAvulsa.reduce((s, r) => s + r.pct, 0);
      let resto = v;
      rateioAvulsa.forEach((r, k) => {
        const parte = k === rateioAvulsa.length - 1 ? Math.round(resto * 100) / 100 : Math.round(((v * r.pct) / somaPct) * 100) / 100;
        resto = Math.round((resto - parte) * 100) / 100;
        if (parte > 0) somar({ ...base, job_id: `nota:${n.id}:${r.id}`, regional_id: r.id, regional_nome: r.nome }, parte);
      });
    };
    for (const i of n.itens ?? []) {
      const v = Number(i.valor);
      if (!Number.isFinite(v) || v <= 0) continue;
      const j = i.origem_id && (i.origem_tipo === "job" || i.origem_tipo === "save") ? jobPorId.get(i.origem_id) : undefined;
      if (j) somar(jobDoFato(j), v);
      else somarSemJob(v);
    }
    if (porJob.size === 0) somarSemJob(valor);
    const jobs = [...porJob.values()];
    return {
      id: n.id,
      numero: n.numero_nf,
      estabelecimento_id: n.estabelecimento_id,
      cnae_id: n.fiscal_cnae_id,
      emissao: n.data_emissao,
      conhecida_em: diaEmSaoPaulo(n.emitido_em, n.data_emissao),
      valor,
      deducoes: Number(n.valor_deducoes ?? 0),
      jobs,
    };
  });

  const emissaoDaNota = new Map(notas.map((n) => [n.id, n.emissao]));
  const recebimentos: RecebimentoFiscal[] = e.recebimentos
    .filter((r) => r.titulo && emissaoDaNota.has(r.titulo.faturamento_id))
    .map((r) => {
      const retido = retidoDe(r.retencoes);
      const emissao = emissaoDaNota.get(r.titulo!.faturamento_id)!;
      // Decisão 182: o adiantamento conta na emissão da nota (IN RFB
      // 1.700/2017, art. 223, §2º): o imposto vai para o mês (ou o
      // trimestre) da nota, e a retenção junto.
      const adiantado = r.data_movimento < emissao;
      return {
        id: r.id,
        nota_id: r.titulo!.faturamento_id,
        data: adiantado ? emissao : r.data_movimento,
        ...(adiantado ? { adiantado_em: r.data_movimento } : {}),
        bruto: Math.round((Number(r.valor) + somaRetida(retido)) * 100) / 100,
        retido,
      };
    });

  const pagamentosPorPP = new Map<string, PagamentoDoBanco[]>();
  for (const p of e.pagamentos) {
    const lista = pagamentosPorPP.get(p.pedido_compra_id) ?? [];
    lista.push(p);
    pagamentosPorPP.set(p.pedido_compra_id, lista);
  }

  // Decisão 152: cada nota entra uma vez. Só conta a nota que cobre ao
  // menos uma PP aprovada ou paga — a PP que a registrou pode ter sido
  // reprovada depois (decisão 083), e aí a nota espera a próxima.
  type PPDaNota = {
    id: string;
    codigo: string;
    job: JobDoFato;
    anexada_em: string;
    verba: boolean;
    /** A parte da nota nesta PP (a base do INSS retido); a nota inteira sem ela. */
    parte: number;
  };
  const notasComPPs = e.notasFornecedor
    .map((n) => {
      const pps = new Map<string, PPDaNota>();
      for (const a of n.anexos ?? []) {
        if (!a.pp || !PP_QUE_CONTA.has(a.pp.status) || !a.pp.job) continue;
        const atual = pps.get(a.pp.id);
        if (!atual || a.created_at < atual.anexada_em)
          pps.set(a.pp.id, {
            id: a.pp.id,
            codigo: a.pp.codigo,
            job: jobDoFato(a.pp.job),
            anexada_em: a.created_at,
            verba: false,
            parte: Number(a.nf_valor_na_pp ?? n.valor),
          });
      }
      // Decisão 189: a NF da prestação da verba não é anexo de PP — entra
      // pela verba que a registrou.
      const daVerba = n.pp_que_registrou;
      if (pps.size === 0 && daVerba?.verba_producao && PP_QUE_CONTA.has(daVerba.status) && daVerba.job) {
        pps.set(daVerba.id, {
          id: daVerba.id,
          codigo: daVerba.codigo,
          job: jobDoFato(daVerba.job),
          anexada_em: n.registrada_em ?? n.data_emissao,
          verba: true,
          parte: Number(n.valor),
        });
      }
      return { n, pps: [...pps.values()].sort((x, y) => x.codigo.localeCompare(y.codigo)) };
    })
    .filter((x) => x.pps.length > 0);

  // A primeira nota de cada PP (na ordem em que foi anexada) leva os
  // pagamentos dela: as retenções do pagamento são da PP, não da nota. A
  // verba não: o pagamento dela é o adiantamento, sem retenção (189).
  const primeiraNotaDaPP = new Map<string, { nota: string; em: string }>();
  for (const { n, pps } of notasComPPs) {
    for (const pp of pps) {
      if (pp.verba) continue;
      const atual = primeiraNotaDaPP.get(pp.id);
      if (!atual || pp.anexada_em < atual.em || (pp.anexada_em === atual.em && n.id < atual.nota))
        primeiraNotaDaPP.set(pp.id, { nota: n.id, em: pp.anexada_em });
    }
  }

  // Decisão 285: os avulsos de cada nota e as baixas deles. Como na PP, a
  // primeira nota de cada avulso leva as baixas dele.
  type AvulsaDaNota = { id: string; codigo: string; job: JobDoFato; anexada_em: string; parte: number };
  const avulsasDaNota = (n: NotaFornecedorDoBanco): AvulsaDaNota[] => {
    const m = new Map<string, AvulsaDaNota>();
    for (const a of n.avulsas ?? []) {
      if (!a.conta) continue;
      const atual = m.get(a.conta.id);
      if (!atual || a.created_at < atual.anexada_em)
        m.set(a.conta.id, {
          id: a.conta.id,
          codigo: a.conta.codigo ?? "Avulso",
          job: jobDoAvulso(a.conta),
          anexada_em: a.created_at,
          parte: Number(a.nf_valor_na_conta ?? n.valor),
        });
    }
    return [...m.values()].sort((x, y) => x.codigo.localeCompare(y.codigo));
  };
  const pagamentosPorAvulsa = new Map<string, PagamentoAvulsoDoBanco[]>();
  for (const p of e.pagamentosAvulsos ?? []) {
    const lista = pagamentosPorAvulsa.get(p.conta_avulsa_id) ?? [];
    lista.push(p);
    pagamentosPorAvulsa.set(p.conta_avulsa_id, lista);
  }
  const primeiraNotaDaAvulsa = new Map<string, { nota: string; em: string }>();
  for (const n of e.notasFornecedor) {
    for (const av of avulsasDaNota(n)) {
      const atual = primeiraNotaDaAvulsa.get(av.id);
      if (!atual || av.anexada_em < atual.em || (av.anexada_em === atual.em && n.id < atual.nota))
        primeiraNotaDaAvulsa.set(av.id, { nota: n.id, em: av.anexada_em });
    }
  }
  // Decisão 322: o título da folha com a retenção nota a nota. A baixa dele se
  // divide entre as notas, em vez de ir toda para a primeira.
  const notasDoTitulo = new Map<string, NotaDoTitulo[]>();
  for (const n of e.notasFornecedor) {
    for (const a of n.avulsas ?? []) {
      if (!a.conta || !a.nf_retencoes) continue;
      const lista = notasDoTitulo.get(a.conta.id) ?? [];
      lista.push({ id: n.id, valor: Number(a.nf_valor_na_conta ?? n.valor), retido: retidoDe(a.nf_retencoes) });
      notasDoTitulo.set(a.conta.id, lista);
    }
  }
  const pagamentosDasAvulsas = (n: NotaFornecedorDoBanco) =>
    avulsasDaNota(n)
      .filter((av) =>
        notasDoTitulo.has(av.id)
          ? notasDoTitulo.get(av.id)!.some((x) => x.id === n.id)
          : primeiraNotaDaAvulsa.get(av.id)?.nota === n.id,
      )
      .flatMap((av) =>
        (pagamentosPorAvulsa.get(av.id) ?? []).map((pg) => {
          const retidoDoTitulo = retidoDe(pg.retencoes);
          const inteira = {
            bruto: Math.round((Number(pg.valor) + somaRetida(retidoDoTitulo)) * 100) / 100,
            retido: retidoDoTitulo,
          };
          const notas = notasDoTitulo.get(av.id);
          const { bruto, retido } = notas ? dividirBaixaEntreNotas(inteira, notas).get(n.id)! : inteira;
          return {
            id: pg.id,
            data: pg.data_movimento,
            bruto,
            retido,
            pp: av.codigo,
            job: av.job,
          };
        }),
      );

  // Decisão 361: o INSS retido da nota, por documento. A alíquota da aprovação
  // (ou do lançamento avulso) sobre a parte da nota; sem ela, o que as baixas
  // do documento retiveram, na primeira nota dele.
  const centavos = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
  const inssDasBaixas = (
    baixas: ReadonlyArray<{ valor: number | string; retencoes: PagamentoDoBanco["retencoes"] }>,
  ): { base: number; valor: number } | null => {
    let base = 0;
    let valor = 0;
    for (const pg of baixas) {
      const retido = retidoDe(pg.retencoes);
      if (!((retido.INSS ?? 0) > 0)) continue;
      valor += retido.INSS ?? 0;
      base += Number(pg.valor) + somaRetida(retido);
    }
    return valor > 0 ? { base: centavos(base), valor: centavos(valor) } : null;
  };
  const inssDasPPsDaNota = (n: NotaFornecedorDoBanco, pps: PPDaNota[]): InssRetidoDaNota[] =>
    pps
      .filter((pp) => !pp.verba)
      .flatMap((pp): InssRetidoDaNota[] => {
        const aliquota = inssDaPP.get(pp.id) ?? 0;
        if (aliquota > 0 && pp.parte > 0) {
          return [
            { pp: pp.codigo, pp_id: pp.id, job: pp.job, base: pp.parte, aliquota, valor: centavos((pp.parte * aliquota) / 100), origem: "aprovacao" },
          ];
        }
        if (primeiraNotaDaPP.get(pp.id)?.nota !== n.id) return [];
        const pago = inssDasBaixas(pagamentosPorPP.get(pp.id) ?? []);
        return pago ? [{ pp: pp.codigo, pp_id: pp.id, job: pp.job, ...pago, origem: "baixa" }] : [];
      });
  const inssDasAvulsasDaNota = (n: NotaFornecedorDoBanco): InssRetidoDaNota[] =>
    avulsasDaNota(n).flatMap((av): InssRetidoDaNota[] => {
      // Decisão 322: na folha, a retenção já vem nota a nota, em reais.
      const daNota = notasDoTitulo.get(av.id)?.find((x) => x.id === n.id);
      if (daNota) {
        const valor = daNota.retido.INSS ?? 0;
        return valor > 0 ? [{ pp: av.codigo, job: av.job, base: daNota.valor, valor, origem: "aprovacao" }] : [];
      }
      const aliquota = inssDoAvulso.get(av.id) ?? 0;
      if (aliquota > 0 && av.parte > 0) {
        return [{ pp: av.codigo, job: av.job, base: av.parte, aliquota, valor: centavos((av.parte * aliquota) / 100), origem: "aprovacao" }];
      }
      if (primeiraNotaDaAvulsa.get(av.id)?.nota !== n.id) return [];
      const pago = inssDasBaixas(pagamentosPorAvulsa.get(av.id) ?? []);
      return pago ? [{ pp: av.codigo, job: av.job, ...pago, origem: "baixa" }] : [];
    });

  const notasFornecedor: NotaFornecedorFiscal[] = notasComPPs.map(({ n, pps }) => {
    const iss = Number(n.iss_retido_aliquota);
    const inss = [...inssDasPPsDaNota(n, pps), ...inssDasAvulsasDaNota(n)];
    // O job da nota: o da PP que a registrou, se ainda conta; senão, o da primeira.
    const daQueRegistrou = pps.find((pp) => pp.id === n.registrada_na_pp_id) ?? pps[0];
    return {
      id: n.id,
      pp: pps.map((pp) => pp.codigo).join(", "),
      pp_ids: pps.map((pp) => pp.id),
      numero: n.numero,
      fornecedor_nome: n.fornecedor?.nome?.trim() || n.fornecedor?.razao_social?.trim() || "—",
      job: daQueRegistrou.job,
      tomador_estabelecimento_id: n.tomador_estabelecimento_id,
      emissao: n.data_emissao,
      valor: Number(n.valor),
      aliquotas_aprovacao: Number.isFinite(iss) && iss > 0 ? { ISS: iss } : {},
      sem_credito: Boolean(n.credito_pis_cofins_retirado),
      motivo_sem_credito: n.credito_pis_cofins_motivo,
      ...(inss.length ? { inss } : {}),
      pagamentos: pps
        .filter((pp) => primeiraNotaDaPP.get(pp.id)?.nota === n.id)
        .flatMap((pp) =>
          (pagamentosPorPP.get(pp.id) ?? []).map((pg) => {
            const retido = retidoDe(pg.retencoes);
            return {
              id: pg.id,
              data: pg.data_movimento,
              bruto: Math.round((Number(pg.valor) + somaRetida(retido)) * 100) / 100,
              retido,
              pp: pp.codigo,
              job: pp.job,
            };
          }),
        )
        .concat(pagamentosDasAvulsas(n))
        .sort((a, b) => a.data.localeCompare(b.data)),
    };
  });

  // Decisão 285: a nota que só os avulsos trazem (sem PP que conte) entra
  // pelo avulso: ISS retido da nota e o retido nas baixas; sem crédito.
  const comPP = new Set(notasComPPs.map(({ n }) => n.id));
  for (const n of e.notasFornecedor) {
    if (comPP.has(n.id)) continue;
    const avs = avulsasDaNota(n);
    if (avs.length === 0) continue;
    const iss = Number(n.iss_retido_aliquota);
    const inss = inssDasAvulsasDaNota(n);
    notasFornecedor.push({
      id: n.id,
      pp: avs.map((a) => a.codigo).join(", "),
      numero: n.numero,
      fornecedor_nome: n.fornecedor?.nome?.trim() || n.fornecedor?.razao_social?.trim() || "—",
      job: avs[0].job,
      tomador_estabelecimento_id: n.tomador_estabelecimento_id,
      emissao: n.data_emissao,
      valor: Number(n.valor),
      aliquotas_aprovacao: Number.isFinite(iss) && iss > 0 ? { ISS: iss } : {},
      sem_credito: true,
      motivo_sem_credito: "Lançamento avulso: o crédito vem só de custo de job.",
      avulsa: true,
      ...(inss.length ? { inss } : {}),
      pagamentos: pagamentosDasAvulsas(n).sort((a, b) => a.data.localeCompare(b.data)),
    });
  }

  const aprovacoes: AprovacaoFiscal[] = e.aprovacoes.map((a) => ({
    chave: a.chave,
    data: a.data,
    valor_calculado: Number(a.valor_calculado),
    valor_guia: Number(a.valor_guia),
    diferenca: a.diferenca,
    compensacoes_usadas: Array.isArray(a.compensacoes_usadas) ? (a.compensacoes_usadas as string[]) : [],
    cotas: Array.isArray(a.cotas) ? (a.cotas as Cota[]) : null,
    saldo_credor_contabil: a.saldo_credor_contabil === null || a.saldo_credor_contabil === undefined ? null : Number(a.saldo_credor_contabil),
    ajuste_base: a.ajuste_base === null || a.ajuste_base === undefined ? null : Number(a.ajuste_base),
    ajuste_base_motivo: a.ajuste_base_motivo ?? null,
  }));

  return { cadastro: e.cadastro, fatos: { notas, recebimentos, notasFornecedor, mutuos: e.mutuos }, aprovacoes };
}
