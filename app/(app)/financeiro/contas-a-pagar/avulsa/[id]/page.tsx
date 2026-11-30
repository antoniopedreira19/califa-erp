import { redirect, notFound } from "next/navigation";
import { FileText, Paperclip } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import type {
  ContaAvulsa,
  ContaAvulsaAnexo,
  ContaAvulsaHistorico,
  ContaAvulsaStatus,
  FormaPagamento,
  NaturezaLancamento,
  PlanoContaTipo,
  PlanoContaSubtipo,
  BandeiraCartao,
} from "@/lib/types";
import { contaAvulsaStatusLabel, rotuloDoImpostoRetido } from "@/lib/types";
import type { CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import {
  EditarAvulsaButton,
  ExcluirAvulsaButton,
  BaixarAvulsaModalClient,
  CancelarBaixaAvulsaModalClient,
  BaixarAnexoButton,
} from "./acoes-client";
import { HistoricoMudancas } from "./historico-mudancas";
import { RateioCard } from "../../rateio-card";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { pode } from "@/lib/permissoes";
import { DevolverFolhaButton } from "../../devolver-folha-dialog";
import {
  SELECT_BAIXA_DO_DOCUMENTO,
  agruparBaixasPorDocumento,
  totalBaixado,
  totalRetido,
} from "@/lib/data/baixas-do-documento";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";

export const dynamic = "force-dynamic";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export default async function AvulsaDetalhesPage({
  params,
}: {
  params: { id: string };
}) {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_financeira");
  }

  const supabase = createClient();

  // Carrega conta com todos os embeds
  const { data: conta, error } = await supabase
    .from("contas_avulsas")
    .select(`
      *,
      empresa:empresas(razao_social, nome_fantasia),
      fornecedor:fornecedores(nome, razao_social),
      cliente:clientes(nome_fantasia, razao_social),
      tipo:plano_contas_tipos(codigo, nome),
      subtipo:plano_contas_subtipos(nome),
      conta_bancaria:contas_bancarias!conta_bancaria_baixa_id(nome, banco),
      pago_por_profile:profiles!pago_por(nome)
    `)
    .eq("id", params.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (error || !conta) notFound();

  // Queries paralelas: anexos + histórico + listas auxiliares (para modais/drawer)
  const [
    anexosRes,
    historicoRes,
    contasRes,
    empresasRes,
    tiposRes,
    subtiposRes,
    fornecedoresRes,
    clientesRes,
    regionaisRes,
    rateioRes,
    cartoesRes,
    baixasRes,
  ] = await Promise.all([
    supabase
      .from("contas_avulsas_anexos")
      .select("*")
      .eq("conta_avulsa_id", params.id),
    supabase
      .from("contas_avulsas_historico")
      .select("*, alterado_por_profile:profiles!alterado_por(nome)")
      .eq("conta_avulsa_id", params.id)
      .order("alterado_em", { ascending: false }),
    // Toda conta ativa do tenant, de qualquer empresa (decisão de
    // 29/08/2026): "as contas em si não são específicas de uma empresa".
    // A empresa continua sendo a do documento — é ela que vai para o
    // lançamento na baixa. O recorte por empresa que morava aqui escondia
    // conta recém-cadastrada sem dizer por quê (09/09/2026).
    supabase
      .from("contas_bancarias")
      .select("*")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      // Dinheiro não sai pela conta espelho do cartão.
      .neq("tipo", "cartao_credito"),
    supabase
      .from("empresas")
      .select("id, razao_social, nome_fantasia")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true),
    supabase
      .from("plano_contas_tipos")
      .select("*")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      .order("codigo"),
    supabase
      .from("plano_contas_subtipos")
      .select("*")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      .order("codigo"),
    // Decisão 255: sem o corte de 1.000 linhas do PostgREST.
    todasAsLinhas((de, ate) =>
      supabase
        .from("fornecedores")
        // `cpf_cnpj` desde 10/09/2026: o campo de fornecedor busca por ele
        // e o mostra como segunda linha da opção (decisão 067).
        .select("id, nome, razao_social, cpf_cnpj")
        .eq("tenant_id", session.activeTenant.id)
        .eq("status", "ativo")
        .order("nome")
        .order("id")
        .range(de, ate),
    ),
    supabase
      .from("clientes")
      .select("id, nome_fantasia, razao_social")
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "ativo")
      .order("nome_fantasia"),
    // Regionais (para o editor de rateio no drawer)
    supabase
      .from("regionais")
      .select("id, nome, ativo, empresa_id")
      .eq("tenant_id", session.activeTenant.id)
      .order("nome"),
    // Rateio atual da conta (para inicializar o editor no modo editar)
    supabase
      .from("contas_avulsas_regionais")
      .select("regional_id, percentual")
      .eq("conta_avulsa_id", params.id)
      .eq("tenant_id", session.activeTenant.id),
    // Cartões de crédito ativos (para o drawer de edição)
    supabase
      .from("cartoes_credito")
      .select("id, nome, banco, bandeira, ultimos_4_digitos, dia_vencimento_fatura, dia_fechamento_fatura")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      .order("nome"),
    // As baixas da conta (decisão 125: pode haver várias, com impostos
    // retidos). Da mais antiga para a mais nova.
    supabase
      .from("lancamentos_financeiros")
      .select(`conta_avulsa_id, ${SELECT_BAIXA_DO_DOCUMENTO}`)
      .eq("conta_avulsa_id", params.id)
      .eq("origem", "avulsa_baixa"),
  ]);

  // conta vem do Supabase com embeds — usar cast amplo para acessar joins
  const c = conta as Record<string, unknown> & {
    id: string;
    tenant_id: string;
    empresa_id: string;
    descricao: string;
    valor: string;
    natureza: NaturezaLancamento;
    data_prevista_pagamento: string | null;
    // Tela 3.2 — datas de pagamento (o `select("*")` acima já as traz).
    data_pagamento: string | null;
    data_pagamento_primeira: string | null;
    status: ContaAvulsaStatus;
    fornecedor_id: string | null;
    cliente_id: string | null;
    plano_conta_tipo_id: string;
    plano_conta_subtipo_id: string;
    pago_em: string | null;
    pago_por: string | null;
    conta_bancaria_baixa_id: string | null;
    recorrente_id: string | null;
    forma_pagamento: FormaPagamento | null;
    cartao_credito_id: string | null;
    criado_por: string;
    created_at: string;
    updated_at: string;
    empresa: { razao_social: string | null; nome_fantasia: string | null } | null;
    fornecedor: { nome: string; razao_social: string | null } | null;
    cliente: { nome_fantasia: string; razao_social: string | null } | null;
    tipo: { codigo: string; nome: string } | null;
    subtipo: { nome: string } | null;
    conta_bancaria: { nome: string; banco: string } | null;
    pago_por_profile: { nome: string } | null;
  };

  const empresas = (empresasRes.data ?? []).map(
    (e: { id: string; razao_social: string | null; nome_fantasia: string | null }) => ({
      id: e.id,
      nome: (e.razao_social ?? e.nome_fantasia) as string,
    }),
  );
  const fornecedores = (fornecedoresRes.data ?? []).map(
    (f: { id: string; nome: string; razao_social: string | null }) => ({
      id: f.id,
      nome: (f.razao_social ?? f.nome) as string,
    }),
  );
  const clientes = (clientesRes.data ?? []).map(
    (cl: { id: string; nome_fantasia: string; razao_social: string | null }) => ({
      id: cl.id,
      nome: (cl.razao_social ?? cl.nome_fantasia) as string,
    }),
  );
  const tipos = (tiposRes.data ?? []) as PlanoContaTipo[];
  const subtipos = (subtiposRes.data ?? []) as PlanoContaSubtipo[];
  const contasBancarias = (contasRes.data ?? []) as import("@/lib/types").ContaBancaria[];
  const regionais = (regionaisRes.data ?? []).map(
    (r: { id: string; nome: string; ativo: boolean; empresa_id: string }) => ({
      id: r.id,
      nome: r.nome,
      ativo: r.ativo,
      empresa_id: r.empresa_id,
    }),
  );
  const rateioInicial = (rateioRes.data ?? []).map(
    (r: { regional_id: string; percentual: number | string }) => ({
      regional_id: r.regional_id,
      percentual: Number(r.percentual),
    }),
  );

  // Mapeamento de regionais por ID (para o card de rateio)
  const regionaisPorId = new Map(
    (regionaisRes.data ?? []).map((r: { id: string; nome: string; ativo: boolean; empresa_id: string }) => [
      r.id,
      { nome: r.nome, ativo: r.ativo },
    ]),
  );

  // Rateio para o card (apenas para renderização)
  const rateio = (rateioRes.data ?? []).map((r) => ({
    regional_id: r.regional_id,
    percentual: Number(r.percentual),
  }));

  const cartoes = (cartoesRes.data ?? []).map(
    (cartao: { id: string; nome: string; banco: string; bandeira: string; ultimos_4_digitos: string; dia_vencimento_fatura: number; dia_fechamento_fatura: number | null }) => ({
      id: cartao.id,
      nome: cartao.nome,
      banco: cartao.banco,
      bandeira: cartao.bandeira as BandeiraCartao,
      ultimos_4_digitos: cartao.ultimos_4_digitos,
      dia_vencimento_fatura: cartao.dia_vencimento_fatura,
      dia_fechamento_fatura: cartao.dia_fechamento_fatura ?? null,
    }),
  ) as CartaoOption[];

  const baixas =
    agruparBaixasPorDocumento(baixasRes.data, "conta_avulsa_id", new Map()).get(c.id) ?? [];
  const baixado = totalBaixado(baixas);
  const falta = Math.max(0, Math.round((Number(c.valor) - baixado) * 100) / 100);
  // Com baixa e ainda faltando: segue "aprovada", mas não se edita nem se
  // exclui — o que sobra é baixar o restante ou cancelar as baixas.
  const parcial = c.status === "aprovada" && baixas.length > 0 && falta > 0.004;

  const contaParaDrawer: ContaAvulsa = {
    id: c.id,
    tenant_id: c.tenant_id,
    codigo: (c.codigo as string | null) ?? null,
    empresa_id: c.empresa_id,
    regional_id: c.regional_id as string,
    descricao: c.descricao,
    valor: c.valor,
    natureza: c.natureza,
    data_prevista_pagamento: c.data_prevista_pagamento,
    data_pagamento: c.data_pagamento,
    data_pagamento_primeira: c.data_pagamento_primeira,
    status: c.status,
    fornecedor_id: c.fornecedor_id,
    cliente_id: c.cliente_id,
    colaborador_id: (c.colaborador_id as string | null) ?? null,
    folha_id: (c.folha_id as string | null) ?? null,
    codigo_barras: (c.codigo_barras as string | null) ?? null,
    plano_conta_tipo_id: c.plano_conta_tipo_id,
    plano_conta_subtipo_id: c.plano_conta_subtipo_id,
    pago_em: c.pago_em,
    pago_por: c.pago_por,
    conta_bancaria_baixa_id: c.conta_bancaria_baixa_id,
    recorrente_id: (c.recorrente_id as string | null) ?? null,
    valor_estimado: Boolean((c as { valor_estimado?: boolean }).valor_estimado),
    conta_lancada_em: ((c as { conta_lancada_em?: string | null }).conta_lancada_em as string | null) ?? null,
    forma_pagamento: c.forma_pagamento as FormaPagamento | null,
    cartao_credito_id: (c.cartao_credito_id as string | null) ?? null,
    data_compra: (c.data_compra as string | null) ?? null,
    estorno_de_avulsa_id: (c.estorno_de_avulsa_id as string | null) ?? null,
    parcela_numero: (c.parcela_numero as number | null) ?? 1,
    parcela_total: (c.parcela_total as number | null) ?? 1,
    parcela_de_avulsa_id: (c.parcela_de_avulsa_id as string | null) ?? null,
    tipo_entrada: (c.tipo_entrada as ContaAvulsa["tipo_entrada"]) ?? null,
    conta_bancaria_prevista_id: (c.conta_bancaria_prevista_id as string | null) ?? null,
    competencia: (c.competencia as string | null) ?? null,
    numero_nf: (c.numero_nf as string | null) ?? null,
    criado_por: c.criado_por,
    created_at: c.created_at,
    updated_at: c.updated_at,
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <BotaoVoltar reserva="/financeiro/contas-a-pagar" />
      </div>
      <header className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-california-red/10 p-2">
              <FileText className="h-5 w-5 text-california-red" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">{c.descricao}</h1>
              <span
                className={
                  parcial
                    ? "inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-sky-700"
                    : c.status === "aprovada"
                      ? "inline-flex items-center rounded-full border border-[#fde68a] bg-[#fffbeb] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#92400e]"
                      : "inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-700"
                }
              >
                {parcial ? `Parcial · falta ${formatCurrency(falta, "BRL")}` : contaAvulsaStatusLabel(c.status)}
              </span>
            </div>
          </div>

          {/* Botões de ação dependem do status */}
          <div className="flex items-center gap-2">
            {c.status === "aprovada" && !parcial && !!c.folha_id && (
              // Título de folha (decisão 132): não se edita nem se exclui
              // aqui — a folha diria um valor e o título outro. Corrige-se
              // devolvendo a linha para a aprovação.
              <>
                <BaixarAvulsaModalClient
                  contaId={c.id}
                  descricao={c.descricao}
                  valor={Number(c.valor)}
                  contas={contasBancarias}
                />
                {pode(session.activeRole, "rh.folhas.aprovar_financeiro") && (
                  <DevolverFolhaButton
                    contaAvulsaId={c.id}
                    descricao={c.descricao}
                    valor={Number(c.valor)}
                  />
                )}
              </>
            )}
            {c.status === "aprovada" && !parcial && !c.folha_id && (
              <>
                <EditarAvulsaButton
                  conta={contaParaDrawer}
                  tenantId={session.activeTenant.id}
                  empresas={empresas}
                  tipos={tipos}
                  subtipos={subtipos}
                  fornecedores={fornecedores}
                  clientes={clientes}
                  regionais={regionais}
                  rateioInicial={rateioInicial}
                  cartoes={cartoes}
                />
                <BaixarAvulsaModalClient
                  contaId={c.id}
                  descricao={c.descricao}
                  valor={Number(c.valor)}
                  contas={contasBancarias}
                />
                <ExcluirAvulsaButton
                  contaId={c.id}
                  descricao={c.descricao}
                  recorrenteId={c.recorrente_id ?? null}
                />
              </>
            )}
            {parcial && (
              // O "Baixar" daqui baixa o que falta, por inteiro; a baixa
              // parcial e a retenção moram em Títulos a Pagar.
              <BaixarAvulsaModalClient
                contaId={c.id}
                descricao={c.descricao}
                valor={falta}
                contas={contasBancarias}
              />
            )}
            {(c.status === "baixada" || parcial) && (
              <CancelarBaixaAvulsaModalClient
                contaId={c.id}
                descricao={c.descricao}
                recorrenteId={c.recorrente_id ?? null}
                variasBaixas={baixas.length > 1}
              />
            )}
          </div>
        </div>
      </header>

      {/* Card Detalhes */}
      <div className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase text-muted-foreground">
          Detalhes
        </h2>
        <div className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
          <span className="text-muted-foreground">Valor</span>
          <span className="font-mono font-semibold">
            {formatCurrency(Number(c.valor), "BRL")}
            {" · "}
            {c.natureza === "entrada" ? "Entrada" : "Saída"}
          </span>

          <span className="text-muted-foreground">Empresa</span>
          <span>{c.empresa?.razao_social ?? c.empresa?.nome_fantasia ?? "—"}</span>

          <span className="text-muted-foreground">Data prevista de pagamento</span>
          <span>{formatDate(c.data_prevista_pagamento)}</span>

          <span className="text-muted-foreground">Fornecedor</span>
          <span>{c.fornecedor?.razao_social ?? c.fornecedor?.nome ?? "—"}</span>

          <span className="text-muted-foreground">Cliente</span>
          <span>{c.cliente?.razao_social ?? c.cliente?.nome_fantasia ?? "—"}</span>

          <span className="text-muted-foreground">Plano de contas</span>
          <span>
            {c.tipo ? (
              <>
                <span className="font-mono">{c.tipo.codigo}</span>
                {c.subtipo ? ` · ${c.subtipo.nome}` : ""}
              </>
            ) : (
              "—"
            )}
          </span>
        </div>
      </div>

      {/* Card Rateio de regional */}
      <RateioCard
        rateio={rateio}
        valorTotal={Number(c.valor)}
        regionaisPorId={regionaisPorId}
      />

      {/* Card das baixas — uma ou mais (decisão 125) */}
      {baixas.length > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <h2 className="mb-3 text-sm font-semibold uppercase text-emerald-700">
            {baixas.length > 1 ? `Baixas registradas · ${baixas.length}` : "Baixa registrada"}
          </h2>
          <div className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
            <span className="text-muted-foreground">Situação</span>
            <span className={parcial ? "font-semibold text-sky-700" : "font-semibold text-emerald-700"}>
              {parcial
                ? `Parcial · pago ${formatCurrency(baixado, "BRL")} · falta ${formatCurrency(falta, "BRL")}`
                : "Pago"}
            </span>
            {totalRetido(baixas) > 0 && (
              <>
                <span className="text-muted-foreground">Impostos retidos</span>
                <span>{formatCurrency(totalRetido(baixas), "BRL")} · a recolher</span>
              </>
            )}
            {c.status === "baixada" && (
              <>
                <span className="text-muted-foreground">Quitada por</span>
                <span>{c.pago_por_profile?.nome ?? "—"}</span>
              </>
            )}
          </div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {baixas.map((b, i) => (
              <li key={b.lancamentoId ?? i} className="rounded-lg border border-emerald-200 bg-white px-3 py-2">
                <span className="font-semibold">
                  {baixas.length > 1 ? `Baixa ${i + 1} · ` : ""}
                  Pago em {formatDate(b.data)}
                </span>
                <span className="text-muted-foreground">
                  {" "}
                  · <span className="font-mono text-foreground">{formatCurrency(b.movimentado, "BRL")}</span> saiu
                  de {b.contaNome ?? "—"}
                </span>
                {b.retencoes.length > 0 && (
                  <span className="block text-xs text-muted-foreground">
                    Retidos: {b.retencoes.map((r) => `${rotuloDoImpostoRetido(r.imposto)} ${formatCurrency(r.valor, "BRL")}`).join(" · ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Card Anexos */}
      <div className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase text-muted-foreground">
          <Paperclip className="mr-1.5 inline-block h-4 w-4" />
          Anexos ({(anexosRes.data ?? []).length})
        </h2>
        {anexosRes.data && anexosRes.data.length > 0 ? (
          <ul className="space-y-1">
            {(anexosRes.data as ContaAvulsaAnexo[]).map((a) => (
              <li
                key={a.id}
                className="flex items-center gap-2 rounded border border-border bg-white p-2 text-xs"
              >
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="flex-1 truncate">{a.arquivo_nome_original}</span>
                <span className="shrink-0 text-muted-foreground">
                  {(a.arquivo_tamanho_bytes / 1024).toFixed(0)} KB
                </span>
                <BaixarAnexoButton anexoId={a.id} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Sem anexos.</p>
        )}
      </div>

      {/* Card Histórico */}
      <HistoricoMudancas
        historico={
          (historicoRes.data ?? []) as Array<
            ContaAvulsaHistorico & {
              alterado_por_profile: { nome: string } | null;
            }
          >
        }
      />
    </div>
  );
}
