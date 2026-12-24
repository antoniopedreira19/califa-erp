import { createClient } from "@/lib/supabase/server";
import type {
  CategoriaModeloPlanilha,
  SaveAprovacaoMomento,
  SaveAprovacaoSituacao,
  TipoCusto,
} from "@/lib/types";
import { faturamentoDaLinhaEmSave, savesDaConferencia } from "./dados";
import { SELECT_PARAMETROS_DO_JOB, comParametrosDoJob } from "@/lib/data/parametros-do-job";
import { modeloDoOrcamentoEmbutido } from "@/lib/types";

/**
 * Os saves que vieram com o job, como o formulário da abertura os mostra
 * (decisão 155, 07/10/2026). Na abertura o financeiro marca "Aprovar save
 * gerado" e "Aprovar consumo de save", e abrir o job aprova os pedidos. No
 * job aberto o mesmo bloco aparece em leitura, com a situação de cada um.
 */
export interface LinhaDeSaveDaAbertura {
  /** `jobs_itens_orcado.id`. */
  id: string;
  tipo: "gera" | "consome";
  /** No mensal, com o mês na frente (`grupoDoPedido`). */
  grupo: string | null;
  item: string;
  tipoCusto: TipoCusto | null;
  /** Gera: o crédito (orçado da linha). Consome: o consumido. */
  valor: number;
  /** Consome: de qual job vem o saldo, maior primeiro. Gera: []. */
  /** `avulso`: a origem é um save avulso (decisão 247), sem planilha. */
  origens: { jobId: string; codigo: string; nome: string; valor: number; avulso: boolean }[];
  /** Gera: o que a nota cobra por causa da linha. Consome: null. */
  faturamentoDaLinha: number | null;
  /** O pedido de save da linha (momento `abertura` ou `reenvio`). Nulo
   *  antes de abrir, quando o pedido ainda não existe. */
  situacao: SaveAprovacaoSituacao | null;
  /** O pedido que aguarda na linha, de qualquer momento: é o que a revisão
   *  da errata aprova junto (decisão 360). `null` quando nada aguarda. */
  aguardando: { pedidoId: string; momento: SaveAprovacaoMomento } | null;
}

/** Um job que consumiu o crédito deste — consumo aprovado (revisão da
 *  decisão 155, 19/10/2026). */
export interface ConsumidorDoSave {
  jobId: string;
  codigo: string;
  nome: string;
  /** O que ele usa do crédito deste job (a soma das linhas dele). */
  valor: number;
  /** Quando o financeiro o abriu — é na abertura que o consumo se aprova. */
  abertoEm: string | null;
}

export interface SavesDaAbertura {
  linhas: LinhaDeSaveDaAbertura[];
  clienteNome: string;
  /** Saldo de save disponível do cliente, somando os OUTROS jobs dele, como
   *  a `vw_saves_por_job` o dá: já descontado o consumo DESTE job (escolha do
   *  Tiago, 07/10/2026). O "depois" é ele + o crédito que o job gera. */
  saldoDoClienteAntes: number;
  /** Saldo de cada job de origem ANTES deste consumo: o disponível da view
   *  mais o que este job consome dele. */
  saldoDasOrigens: Record<string, number>;
  /** O orçamento inteiro num modo de save (decisão 154). */
  modoInteiro: { tipo: "gera" } | { tipo: "consome"; codigo: string } | null;
  /** Job aberto com todos os pedidos da abertura aprovados: quando e por
   *  quem. Nulo antes de abrir, ou se algum pedido não está aprovado. */
  aprovados: { em: string; porNome: string | null } | null;
  /**
   * O crédito deste job, como a `vw_saves_por_job` o conta: o consumido
   * (consumo aprovado), o reservado (consumo de job enviado que ainda não
   * foi aprovado) e o livre (`disponivel`, o gerado menos os dois). Nulo
   * quando o job não tem crédito aprovado — antes de abrir, ou sem linha
   * que gera.
   */
  credito: { consumido: number; reservado: number; livre: number } | null;
  /** Os jobs que consumiram o crédito deste, na ordem em que abriram. Só
   *  os de consumo aprovado; o reservado entra só no número de cima. */
  consumidores: ConsumidorDoSave[];
}

const MOMENTOS_DA_ABERTURA = ["abertura", "reenvio"];

/**
 * Lê o que o bloco "Saves deste job" mostra. `null` quando o job não tem
 * linha com save — aí o bloco não aparece e a tela fica como era.
 *
 * Três leituras em paralelo (o job com a versão, as linhas com save e os
 * pedidos da abertura), e uma segunda onda que depende delas (saldos da
 * view e nomes dos jobs de origem e de quem aprovou), também em paralelo.
 */
export async function carregarSavesDaAbertura(
  tenantId: string,
  jobId: string,
): Promise<SavesDaAbertura | null> {
  const supabase = createClient();
  const [jobRes, porJob, tiposRes, pedidosRes] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        "id, cliente_id, cliente:clientes!jobs_cliente_id_fkey(nome_fantasia), " +
          "versao:versoes_orcamento!versao_orcamento_aprovada_id(percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra, save_por_padrao, save_consumo_job_id, save_consumo_avulso_id), " +
          "orcamento:orcamentos(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha)), " +
          // Os parâmetros do job, quando o financeiro os alterou (decisão 224).
          SELECT_PARAMETROS_DO_JOB,
      )
      .eq("tenant_id", tenantId)
      .eq("id", jobId)
      .maybeSingle(),
    savesDaConferencia([jobId], tenantId),
    supabase
      .from("jobs_itens_orcado")
      .select("id, tipo_custo, em_save, cancelada_em")
      .eq("tenant_id", tenantId)
      .eq("job_id", jobId),
    supabase
      .from("saves_aprovacoes")
      .select("id, momento, job_item_orcado_id, situacao, decidido_em, decidido_por")
      .eq("tenant_id", tenantId)
      .eq("job_id", jobId)
      .in("situacao", ["aguardando", "aprovado", "recusado"]),
  ]);

  const linhasDoJob = porJob.get(jobId) ?? [];
  if (linhasDoJob.length === 0) return null;
  if (jobRes.error) console.error("[abertura-job.saves.job]", jobRes.error.message);
  if (tiposRes.error) console.error("[abertura-job.saves.tipos]", tiposRes.error.message);
  if (pedidosRes.error) console.error("[abertura-job.saves.pedidos]", pedidosRes.error.message);

  const job = jobRes.data as any;
  const versao = comParametrosDoJob(job?.versao ?? null, job?.parametros);
  // Decisão 300: o modelo efetivo (a tradicional da Mídia é mensal).
  const modelo: CategoriaModeloPlanilha | null = job?.orcamento ? modeloDoOrcamentoEmbutido(job.orcamento) : null;
  const clienteId = (job?.cliente_id as string | null) ?? null;
  const clienteNome = (job?.cliente?.nome_fantasia as string | null) ?? "o cliente";

  const tipos = new Map<string, TipoCusto>();
  let vivas = 0;
  let vivasEmSave = 0;
  for (const l of (tiposRes.data ?? []) as any[]) {
    tipos.set(l.id, l.tipo_custo as TipoCusto);
    if (!l.cancelada_em) {
      vivas += 1;
      if (l.em_save) vivasEmSave += 1;
    }
  }

  // O pedido mais recente de cada linha (um aguardando ou aprovado por
  // linha é o que o banco garante; o recusado fica até o GP arquivar).
  // O selo e o "Aprovados com a abertura" são dos pedidos da abertura; os do
  // job aberto só dizem o que aguarda.
  const todosOsPedidos = (pedidosRes.data ?? []) as any[];
  const aguardandoPorLinha = new Map<string, NonNullable<LinhaDeSaveDaAbertura["aguardando"]>>();
  for (const p of todosOsPedidos) {
    if (p.situacao !== "aguardando" || !p.job_item_orcado_id) continue;
    aguardandoPorLinha.set(p.job_item_orcado_id, { pedidoId: p.id, momento: p.momento });
  }
  const pedidos = todosOsPedidos.filter((p) => MOMENTOS_DA_ABERTURA.includes(p.momento));
  const situacaoPorLinha = new Map<string, SaveAprovacaoSituacao>();
  for (const p of pedidos) {
    if (!p.job_item_orcado_id) continue;
    const atual = situacaoPorLinha.get(p.job_item_orcado_id);
    if (!atual || p.situacao === "aprovado" || p.situacao === "aguardando") {
      situacaoPorLinha.set(p.job_item_orcado_id, p.situacao);
    }
  }

  const idsOrigem = [
    ...new Set(linhasDoJob.flatMap((l) => l.origens.map((o) => o.jobId))),
  ];
  const consumoJobId = (versao?.save_consumo_job_id as string | null) ?? null;
  // Decisão 247: o orçamento inteiro pode consumir um save avulso.
  const consumoAvulsoId = (versao?.save_consumo_avulso_id as string | null) ?? null;
  const aprovadores = [
    ...new Set(pedidos.map((p) => p.decidido_por as string | null).filter(Boolean)),
  ] as string[];

  const temGera = linhasDoJob.some((l) => l.tipo === "gera");

  const [saldosRes, origensRes, pessoasRes, consumosRes, avulsosRes] = await Promise.all([
    // O próprio job entra sempre: é a linha dele que traz o consumido, o
    // reservado e o livre do crédito (a view só tem linha para job com
    // crédito aprovado).
    supabase
      .from("vw_saves_por_job")
      .select("job_id, cliente_id, disponivel, consumido, reservado_aprovacao")
      .eq("tenant_id", tenantId)
      .or(
        [
          clienteId ? `cliente_id.eq.${clienteId}` : null,
          `job_id.in.(${[...idsOrigem, jobId].join(",")})`,
        ]
          .filter(Boolean)
          .join(","),
      ),
    idsOrigem.length > 0 || consumoJobId
      ? supabase
          .from("jobs")
          .select("id, codigo, nome")
          .in("id", [...new Set([...idsOrigem, ...(consumoJobId ? [consumoJobId] : [])])])
      : Promise.resolve({ data: [], error: null }),
    aprovadores.length > 0
      ? supabase.from("profiles").select("id, nome").in("id", aprovadores)
      : Promise.resolve({ data: [], error: null }),
    // Quem consumiu o crédito deste job: os pedidos de consumo APROVADOS
    // que têm este job entre as origens — a mesma fonte do "consumido" da
    // view (`save_uso_linhas`). Dica de FK: `saves_aprovacoes` aponta para
    // `jobs` por `job_id` e, pela errata, para outra tabela.
    temGera
      ? supabase
          .from("saves_aprovacoes")
          .select(
            "job_id, origens, job:jobs!saves_aprovacoes_job_id_fkey(codigo, nome, status, data_abertura_financeiro)",
          )
          .eq("tenant_id", tenantId)
          .eq("tipo", "consome")
          .eq("situacao", "aprovado")
          // `origens` é jsonb: o filtro vai como TEXTO JSON. Com array, o
          // supabase-js monta um literal de array do Postgres e a consulta
          // falha ("invalid input syntax for type json").
          .contains("origens", JSON.stringify([{ job_origem_id: jobId }]))
      : Promise.resolve({ data: [], error: null }),
    // Os saves avulsos do cliente (decisão 247): o saldo de cada um que este
    // job consome, e a parte deles no saldo do cliente.
    clienteId
      ? supabase
          .from("vw_saves_avulsos")
          .select("id, nome, disponivel")
          .eq("tenant_id", tenantId)
          .eq("cliente_id", clienteId)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (avulsosRes.error) console.error("[abertura-job.saves.avulsos]", avulsosRes.error.message);
  if (saldosRes.error) console.error("[abertura-job.saves.saldos]", saldosRes.error.message);
  if (origensRes.error) console.error("[abertura-job.saves.origens]", origensRes.error.message);
  if (consumosRes.error) console.error("[abertura-job.saves.consumidores]", consumosRes.error.message);

  const nomes = new Map<string, { codigo: string; nome: string }>(
    ((origensRes.data ?? []) as any[]).map((j) => [j.id, { codigo: j.codigo, nome: j.nome }]),
  );
  let saldoDoClienteAntes = 0;
  let credito: SavesDaAbertura["credito"] = null;
  const disponivelPorJob = new Map<string, number>();
  for (const s of (saldosRes.data ?? []) as any[]) {
    const v = Number(s.disponivel ?? 0);
    disponivelPorJob.set(s.job_id, v);
    if (s.job_id === jobId && temGera) {
      credito = {
        consumido: Number(s.consumido ?? 0),
        reservado: Number(s.reservado_aprovacao ?? 0),
        livre: v,
      };
    }
    // O próprio job fica de fora: depois de aberto, o crédito que ele gerou
    // já está na view, e o "antes → depois" o contaria duas vezes.
    if (clienteId && s.cliente_id === clienteId && s.job_id !== jobId) {
      saldoDoClienteAntes += v;
    }
  }
  const idsAvulsos = new Set<string>();
  for (const a of (avulsosRes.data ?? []) as any[]) {
    idsAvulsos.add(a.id);
    const v = Number(a.disponivel ?? 0);
    disponivelPorJob.set(a.id, v);
    nomes.set(a.id, { codigo: `save “${a.nome}”`, nome: "Save avulso" });
    saldoDoClienteAntes += v;
  }

  const linhas: LinhaDeSaveDaAbertura[] = linhasDoJob.map((l) => {
    const tipoCusto = tipos.get(l.id) ?? null;
    return {
      id: l.id,
      tipo: l.tipo,
      grupo: l.grupoNome,
      item: l.item,
      tipoCusto,
      valor: l.valor,
      origens: l.origens.map((o) => ({
        jobId: o.jobId,
        codigo: o.codigo,
        nome: nomes.get(o.jobId)?.nome ?? "",
        valor: o.valor,
        avulso: idsAvulsos.has(o.jobId),
      })),
      faturamentoDaLinha:
        l.tipo === "gera" ? faturamentoDaLinhaEmSave(l.valor, tipoCusto, versao, modelo) : null,
      situacao: situacaoPorLinha.get(l.id) ?? null,
      aguardando: aguardandoPorLinha.get(l.id) ?? null,
    };
  });

  // Saldo de cada origem antes deste consumo: o disponível (que já
  // desconta este job) mais o que este job usa dela.
  const saldoDasOrigens: Record<string, number> = {};
  for (const id of idsOrigem) {
    const usado = linhas
      .flatMap((l) => l.origens)
      .filter((o) => o.jobId === id)
      .reduce((t, o) => t + o.valor, 0);
    saldoDasOrigens[id] = Math.round(((disponivelPorJob.get(id) ?? 0) + usado) * 100) / 100;
  }

  // Modo do orçamento inteiro (decisão 154): o consumo grava o job de
  // origem na versão; o "gera tudo" é a chave ligada com toda linha viva
  // em save.
  const modoInteiro: SavesDaAbertura["modoInteiro"] = consumoJobId
    ? { tipo: "consome", codigo: nomes.get(consumoJobId)?.codigo ?? "—" }
    : consumoAvulsoId
      ? { tipo: "consome", codigo: nomes.get(consumoAvulsoId)?.codigo ?? "save avulso" }
    : versao?.save_por_padrao === true && vivas > 0 && vivasEmSave === vivas
      ? { tipo: "gera" }
      : null;

  // Aprovados: só quando TODA linha tem pedido aprovado. Data e autor da
  // decisão mais recente (na abertura, todos têm os mesmos).
  const todosAprovados =
    linhas.length > 0 && linhas.every((l) => l.situacao === "aprovado");
  let aprovados: SavesDaAbertura["aprovados"] = null;
  if (todosAprovados) {
    const ultimo = pedidos
      .filter((p) => p.situacao === "aprovado" && p.decidido_em)
      .sort((a, b) => String(b.decidido_em).localeCompare(String(a.decidido_em)))[0];
    if (ultimo) {
      const pessoa = ((pessoasRes.data ?? []) as any[]).find((p) => p.id === ultimo.decidido_por);
      aprovados = { em: ultimo.decidido_em, porNome: pessoa?.nome ?? null };
    }
  }

  // Um consumidor por job, com a soma do que ele usa deste crédito. O job
  // cancelado sai, como sai da conta da view.
  const porConsumidor = new Map<string, ConsumidorDoSave>();
  for (const p of (consumosRes.data ?? []) as any[]) {
    if (!p.job || p.job.status === "cancelado") continue;
    const valor = ((p.origens ?? []) as any[])
      .filter((o) => o?.job_origem_id === jobId)
      .reduce((t, o) => t + Number(o.valor ?? 0), 0);
    if (valor <= 0) continue;
    const atual = porConsumidor.get(p.job_id);
    if (atual) atual.valor = Math.round((atual.valor + valor) * 100) / 100;
    else
      porConsumidor.set(p.job_id, {
        jobId: p.job_id,
        codigo: p.job.codigo,
        nome: p.job.nome,
        valor: Math.round(valor * 100) / 100,
        abertoEm: p.job.data_abertura_financeiro ?? null,
      });
  }
  const consumidores = [...porConsumidor.values()].sort((a, b) =>
    String(a.abertoEm ?? "").localeCompare(String(b.abertoEm ?? "")),
  );

  return {
    linhas,
    clienteNome,
    saldoDoClienteAntes: Math.round(saldoDoClienteAntes * 100) / 100,
    saldoDasOrigens,
    modoInteiro,
    aprovados,
    credito,
    consumidores,
  };
}

/** Quais tipos de save o job tem — o que a abertura exige marcar. */
export function tiposDeSaveDoJob(saves: SavesDaAbertura | null): {
  gera: boolean;
  consumo: boolean;
} {
  return {
    gera: !!saves?.linhas.some((l) => l.tipo === "gera"),
    consumo: !!saves?.linhas.some((l) => l.tipo === "consome"),
  };
}
