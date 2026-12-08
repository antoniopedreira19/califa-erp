import { planilhaDoJobNaVersao, versaoMostraOJob } from "@/lib/data/versao-aprovada-do-job";
import { comParametrosDoJob } from "@/lib/data/parametros-do-job";
import { modeloEfetivoDaPlanilha } from "@/lib/types";
import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { nomeVersao } from "@/lib/nome-versao";
import { escolherJobDoFunil, estagioFunil } from "@/lib/calculos/funil";
import { escolherVersaoVigente } from "@/lib/calculos/versao-vigente";
import {
  adicionarAbaOrcamento,
  nomeDeArquivoSeguro,
  type SecaoDaAba,
} from "@/lib/exportacao/planilha-orcamento";
import {
  adicionarAbaOrcamentoInternacional,
  cambioComum,
  cambioDaVersao,
} from "@/lib/exportacao/planilha-orcamento-internacional";
import {
  adicionarAbaOrcamentoMensal,
  mesesDaVersaoParaAba,
} from "@/lib/exportacao/planilha-orcamento-mensal";
import { adicionarAbaInterna, type SecaoInterna } from "@/lib/exportacao/planilha-interna";
import {
  cambioDaInterna,
  secaoInternaDaVersao,
} from "@/lib/exportacao/interna-da-versao";
import { somarFechamentosInternos } from "@/lib/exportacao/montar-interna";
import { pode } from "@/lib/permissoes";
import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import { chaveDoCambio } from "@/app/(app)/_planilha/moeda-estrangeira";
import type {
  CategoriaModeloPlanilha,
  JobStatus,
  OrcamentoStatus,
  TipoCusto,
} from "@/lib/types";

export const dynamic = "force-dynamic";

function dataBr(d: Date): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

/**
 * Exportação de VÁRIOS orçamentos do projeto numa planilha única.
 *
 * `GET /api/orcamentos/[projetoId]/export?orcamentos=id1,id2,…`
 *
 * Uma aba só: os orçamentos marcados entram em sequência, cada um numa
 * seção com título, e o fechamento no fim é um só — para o cliente é um
 * orçamento; para a agência, continuam sendo N (decisão 041). A versão
 * que sai de cada um é a aprovada e, sem aprovada, a mais recente — a
 * mesma regra do "Valor do Job" da página do projeto e da versão vigente
 * da visão agregada. Os ids ocultos da coluna H são o que a importação
 * da mesma planilha usa para casar cada linha de volta.
 *
 * As travas do seletor valem aqui também, porque a regra não pode morar
 * só na tela: orçamento que já é job aberto não sai no arquivo, e
 * orçamento sem versão não tem o que exportar.
 *
 * `?modo=interna` troca a planilha do cliente pela **interna** (decisão
 * 088): o mesmo orçado com o PLANEJADO ao lado, fechando no valor do job.
 * Aí o job aberto **sai** — é a versão aprovada dele que interessa
 * internamente (resposta P2 do Tiago) —, e a planilha do cliente segue
 * exatamente como era.
 */
export async function GET(
  req: Request,
  { params }: { params: { projetoId: string } },
) {
  const session = await requireSession();
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // A interna mostra margem: só quem exporta orçamento a baixa (P13).
  const interna = new URL(req.url).searchParams.get("modo") === "interna";
  if (interna && !pode(session.activeRole, "orcamentos.exportar")) {
    return NextResponse.json(
      { error: "Você não tem permissão para exportar a planilha interna." },
      { status: 403 },
    );
  }

  const pedido = new URL(req.url).searchParams.get("orcamentos") ?? "";
  const ids = Array.from(
    new Set(
      pedido
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    ),
  );
  if (ids.length === 0) {
    return NextResponse.json(
      { error: "Nenhum orçamento selecionado para exportar." },
      { status: 400 },
    );
  }

  const [projRes, orcsRes, jobsRes, versoesRes] = await Promise.all([
    supabase
      .from("projetos")
      .select("id, codigo, nome")
      .eq("id", params.projetoId)
      .eq("tenant_id", tenantId)
      .maybeSingle<{
        id: string;
        codigo: string;
        nome: string;
      }>(),
    supabase
      .from("orcamentos")
      // `!categoria_id` é obrigatório: `orcamentos` tem duas FKs para
      // `categorias_dominio`, e o embed ambíguo derruba a query inteira.
      .select(
        "id, codigo, nome, status, versao_aprovada_id, planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha), " +
          // O cliente é do orçamento (decisão 215).
          "cliente:clientes!orcamentos_cliente_id_fkey(nome_fantasia)",
      )
      .eq("projeto_id", params.projetoId)
      .eq("tenant_id", tenantId)
      .in("id", ids)
      .order("created_at", { ascending: true }),
    supabase
      .from("jobs")
      .select("orcamento_id, status, created_at")
      .eq("tenant_id", tenantId)
      .in("orcamento_id", ids),
    supabase
      .from("versoes_orcamento")
      // Os sete últimos são da planilha internacional (decisão 072).
      .select(
        "id, orcamento_id, numero_versao, status, percentual_honorarios, percentual_imposto, created_at, " +
          "percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra, cambio_cotacao, cambio_venda, cambio_data",
      )
      .eq("tenant_id", tenantId)
      .in("orcamento_id", ids)
      .neq("status", "cancelada"),
  ]);

  if (!projRes.data) {
    return NextResponse.json({ error: "Projeto não encontrado" }, { status: 404 });
  }
  const projeto = projRes.data;
  // Os clientes dos orçamentos exportados, sem repetir (decisão 215): o
  // projeto pode ter orçamentos de clientes diferentes.
  const nomesDosClientes = Array.from(
    new Set(
      ((orcsRes.data ?? []) as any[])
        .map((o) => o.cliente?.nome_fantasia as string | undefined)
        .filter((n): n is string => !!n),
    ),
  );
  const clienteNome = nomesDosClientes.length > 0 ? nomesDosClientes.join(", ") : "—";

  const orcamentos = (orcsRes.data ?? []) as unknown as Array<{
    id: string;
    codigo: string;
    nome: string;
    status: OrcamentoStatus;
    versao_aprovada_id: string | null;
    planilha_midia: string | null;
    categoria: { modelo_planilha: CategoriaModeloPlanilha } | null;
  }>;
  if (orcamentos.length !== ids.length) {
    return NextResponse.json(
      { error: "Um dos orçamentos não pertence a este projeto." },
      { status: 404 },
    );
  }

  // ---------- travas ----------
  const jobsPorOrcamento = new Map<string, { status: JobStatus; created_at: string }[]>();
  for (const j of ((jobsRes.data ?? []) as any[])) {
    const atuais = jobsPorOrcamento.get(j.orcamento_id) ?? [];
    atuais.push({ status: j.status as JobStatus, created_at: j.created_at });
    jobsPorOrcamento.set(j.orcamento_id, atuais);
  }
  // Job aberto só barra a planilha do cliente: a interna do orçamento é
  // justamente o que se olha quando o job já existe (P2).
  const abertos = orcamentos.filter(
    (o) =>
      estagioFunil(o.status, escolherJobDoFunil(jobsPorOrcamento.get(o.id) ?? [])) ===
      "aberto",
  );
  if (abertos.length > 0 && !interna) {
    return NextResponse.json(
      {
        error: `${abertos.map((o) => o.nome).join(", ")} já ${
          abertos.length === 1 ? "é um job aberto" : "são jobs abertos"
        } e não ${abertos.length === 1 ? "pode" : "podem"} ser exportado.`,
      },
      { status: 400 },
    );
  }

  // Nacional e internacional não saem na mesma planilha (decisão 072,
  // 12/09/2026): são documentos diferentes para o cliente, com fechamento
  // e moeda próprios. A trava do seletor é conforto; a regra é esta —
  // quem montar a URL à mão também é recusado.
  const modelos = new Set(
    orcamentos.map((o) => modeloEfetivoDaPlanilha(o.planilha_midia, o.categoria?.modelo_planilha) ?? "nacional"),
  );
  // Mídia Off (decisão 147): a exportação dela fica para depois do desenho.
  if (modelos.has("midia_off")) {
    return NextResponse.json(
      { error: "A exportação de planilha da Mídia Off ainda não está disponível." },
      { status: 400 },
    );
  }
  // Fee e Always On (decisão 078) entram na mesma regra: só com outros
  // mensais (Tiago, 15/09/2026).
  if (modelos.size > 1) {
    return NextResponse.json(
      {
        error: modelos.has("mensal")
          ? "Orçamento de Fee ou Always On só sai na mesma planilha que outros de Fee ou Always On. Exporte cada modelo separadamente."
          : "Orçamento nacional e internacional não podem ser exportados na mesma planilha. Exporte cada modelo separadamente.",
      },
      { status: 400 },
    );
  }

  // ---------- versão que sai de cada orçamento ----------
  type VersaoLeve = {
    id: string;
    orcamento_id: string;
    numero_versao: number;
    status: string;
    percentual_honorarios: number | string;
    percentual_imposto: number | string;
    created_at: string;
    // Obrigatórios: linha estreita montada à mão engole campo opcional
    // em silêncio (CLAUDE.md).
    percentual_int_taxes: number;
    int_transaction_costs: number;
    moeda_estrangeira: string | null;
    cambio_compra: number | null;
    cambio_cotacao: number | null;
    cambio_venda: number | null;
    cambio_data: string | null;
  };
  const versoesPorOrcamento = new Map<string, VersaoLeve[]>();
  for (const v of ((versoesRes.data ?? []) as unknown as VersaoLeve[])) {
    const atuais = versoesPorOrcamento.get(v.orcamento_id) ?? [];
    atuais.push(v);
    versoesPorOrcamento.set(v.orcamento_id, atuais);
  }

  const versaoAlvo = new Map<string, VersaoLeve>();
  const semVersao: string[] = [];
  for (const o of orcamentos) {
    const alvo = escolherVersaoVigente(
      versoesPorOrcamento.get(o.id) ?? [],
      o.versao_aprovada_id,
    );
    if (alvo) versaoAlvo.set(o.id, alvo);
    else semVersao.push(o.nome);
  }
  if (semVersao.length > 0) {
    return NextResponse.json(
      {
        error: `${semVersao.join(", ")} ainda não tem versão — nada a exportar.`,
      },
      { status: 400 },
    );
  }

  // Depois da trava da mistura, todos os orçamentos são do mesmo modelo.
  // Decisão 300: o modelo efetivo — a planilha escolhida na Mídia conta.
  const modeloDoArquivo: CategoriaModeloPlanilha = modeloEfetivoDaPlanilha(
    orcamentos[0]?.planilha_midia,
    orcamentos[0]?.categoria?.modelo_planilha,
  );

  // Internacionais só saem juntos com a mesma moeda e a mesma taxa de
  // compra (decisão 072, 14/09/2026): a planilha tem UMA coluna de moeda e
  // UM câmbio no rodapé. A mesma chave do seletor.
  if (
    modeloDoArquivo === "internacional" &&
    new Set(
      [...versaoAlvo.values()].map((v) =>
        chaveDoCambio(v.moeda_estrangeira, v.cambio_compra),
      ),
    ).size > 1
  ) {
    return NextResponse.json(
      {
        error:
          "Orçamentos internacionais com moeda ou câmbio de compra diferentes não podem ser exportados na mesma planilha. Exporte-os separadamente.",
      },
      { status: 400 },
    );
  }

  const versaoIds = [...versaoAlvo.values()].map((v) => v.id);
  const [gruposRes, itensRes, mesesRes] = await Promise.all([
    supabase
      .from("versoes_orcamento_grupos")
      .select("id, versao_orcamento_id, nome, ordem, mes_id")
      .eq("tenant_id", tenantId)
      .in("versao_orcamento_id", versaoIds)
      .order("ordem", { ascending: true }),
    supabase
      .from("versoes_orcamento_itens")
      .select(
        "id, versao_orcamento_id, grupo_id, ordem, item, tipo_custo, " +
          "valor_unitario_orcado, quantidade_orcada, dias_meses_orcado, total_orcado, " +
          "em_save, save_consumido" +
          // O planejado só a interna usa; a planilha do cliente não o lê.
          (interna
            ? ", valor_unitario_planejado, quantidade_planejada, dias_meses_planejado, total_planejado"
            : ""),
      )
      .eq("tenant_id", tenantId)
      .in("versao_orcamento_id", versaoIds)
      .order("ordem", { ascending: true }),
    // Meses das versões — só o modelo mensal os tem (decisão 078).
    modeloDoArquivo === "mensal"
      ? supabase
          .from("versoes_orcamento_meses")
          .select("id, versao_orcamento_id, mes")
          .eq("tenant_id", tenantId)
          .in("versao_orcamento_id", versaoIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  // Decisão 226: a versão aprovada de job aberto sai como está hoje — com as
  // erratas, combinadas com o cliente. Sempre a versão mais recente.
  let gruposLidos = (gruposRes.data ?? []) as any[];
  let itensLidos = (itensRes.data ?? []) as any[];
  const aprovadas = orcamentos.filter((o) => versaoAlvo.get(o.id)?.id === o.versao_aprovada_id);
  if (aprovadas.length > 0) {
    const { data: jobsVivos } = await supabase
      .from("jobs")
      .select("id, status, orcamento_id")
      .eq("tenant_id", tenantId)
      .in("orcamento_id", aprovadas.map((o) => o.id))
      .neq("status", "cancelado")
      .returns<Array<{ id: string; status: JobStatus; orcamento_id: string }>>();
    const trocas = await Promise.all(
      (jobsVivos ?? []).flatMap((j) => {
        const o = aprovadas.find((x) => x.id === j.orcamento_id);
        const versaoId = o?.versao_aprovada_id ?? null;
        if (
          !o ||
          !versaoId ||
          !versaoMostraOJob({
            versaoId,
            versaoAprovadaId: versaoId,
            jobStatus: j.status,
            modelo: modeloEfetivoDaPlanilha(o.planilha_midia, o.categoria?.modelo_planilha) ?? "nacional",
          })
        ) {
          return [];
        }
        return [planilhaDoJobNaVersao(supabase, tenantId, j.id, versaoId).then((r) => ({ versaoId, r }))];
      }),
    );
    for (const { versaoId, r } of trocas) {
      if (!r.ok) {
        return NextResponse.json({ error: r.message }, { status: 500 });
      }
      gruposLidos = gruposLidos
        .filter((g) => g.versao_orcamento_id !== versaoId)
        .concat(r.planilha.grupos);
      itensLidos = itensLidos
        .filter((i) => i.versao_orcamento_id !== versaoId)
        .concat(r.planilha.itens);
      // Decisão 233: os parâmetros do job, quando mudaram depois da aprovação.
      for (const [orcamentoId, v] of versaoAlvo) {
        if (v.id === versaoId) versaoAlvo.set(orcamentoId, comParametrosDoJob(v, r.planilha.parametros));
      }
    }
  }

  const mesesPorVersao = new Map<string, { id: string; mes: string }[]>();
  for (const m of ((mesesRes.data ?? []) as any[])) {
    const atuais = mesesPorVersao.get(m.versao_orcamento_id) ?? [];
    atuais.push({ id: m.id as string, mes: m.mes as string });
    mesesPorVersao.set(m.versao_orcamento_id, atuais);
  }

  const gruposPorVersao = new Map<
    string,
    { id: string; nome: string; mesId: string | null }[]
  >();
  for (const g of gruposLidos) {
    const atuais = gruposPorVersao.get(g.versao_orcamento_id) ?? [];
    atuais.push({ id: g.id, nome: g.nome, mesId: g.mes_id ?? null });
    gruposPorVersao.set(g.versao_orcamento_id, atuais);
  }
  const itensPorGrupo = new Map<string, any[]>();
  for (const it of itensLidos) {
    const atuais = itensPorGrupo.get(it.grupo_id) ?? [];
    atuais.push({
      id: it.id as string,
      item: it.item as string,
      tipo_custo: it.tipo_custo as TipoCusto,
      valor_unitario_orcado: Number(it.valor_unitario_orcado ?? 0),
      quantidade_orcada: Number(it.quantidade_orcada ?? 1),
      dias_meses_orcado: Number(it.dias_meses_orcado ?? 1),
      total_orcado: Number(it.total_orcado ?? 0),
      em_save: it.em_save === true,
      save_consumido: Number(it.save_consumido ?? 0),
      ...(interna
        ? {
            valor_unitario_planejado: Number(it.valor_unitario_planejado ?? 0),
            quantidade_planejada: Number(it.quantidade_planejada ?? 0),
            dias_meses_planejado: Number(it.dias_meses_planejado ?? 0),
            total_planejado: Number(it.total_planejado ?? 0),
          }
        : {}),
    });
    itensPorGrupo.set(it.grupo_id, atuais);
  }

  // ---------- monta workbook ----------
  const wb = new ExcelJS.Workbook();
  wb.creator = "California ERP";
  wb.created = new Date();

  const secoes: SecaoDaAba[] = orcamentos.map((o) => {
    const versao = versaoAlvo.get(o.id)!;
    return {
      titulo: nomeVersao(o.nome, versao.numero_versao),
      orcamentoId: o.id,
      versaoId: versao.id,
      percentualHonorarios: Number(versao.percentual_honorarios ?? 0),
      percentualImposto: Number(versao.percentual_imposto ?? 0),
      grupos: (gruposPorVersao.get(versao.id) ?? []).map((g) => ({
        id: g.id,
        nome: g.nome,
        itens: itensPorGrupo.get(g.id) ?? [],
      })),
    };
  });

  if (interna) {
    const secoesInternas: SecaoInterna[] = orcamentos.map((o) => {
      const versao = versaoAlvo.get(o.id)!;
      const gruposDaVersao = (gruposPorVersao.get(versao.id) ?? []).map((g) => ({
        id: g.id,
        nome: g.nome,
        mesId: g.mesId,
        itens: itensPorGrupo.get(g.id) ?? [],
      }));
      return secaoInternaDaVersao({
        titulo: nomeVersao(o.nome, versao.numero_versao),
        orcamentoId: o.id,
        versaoId: versao.id,
        percentualHonorarios: Number(versao.percentual_honorarios ?? 0),
        percentualImposto: Number(versao.percentual_imposto ?? 0),
        internacional:
          modeloDoArquivo === "internacional"
            ? configDaPlanilha("internacional", versao).internacional
            : null,
        ...(modeloDoArquivo === "mensal"
          ? {
              meses: mesesDaVersaoParaAba(
                mesesPorVersao.get(versao.id) ?? [],
                gruposDaVersao,
              ),
            }
          : {
              grupos: gruposDaVersao.map(({ id, nome, itens }) => ({
                id,
                nome,
                itens,
              })),
            }),
      });
    });

    adicionarAbaInterna(wb, "Interna", {
      identificacao: projeto.nome,
      clienteNome,
      titulo: `Planilha interna · ${dataBr(new Date())}`,
      marca: "interna:orcamento",
      modelo:
        modeloDoArquivo === "mensal"
          ? "mensal"
          : modeloDoArquivo === "internacional"
            ? "internacional"
            : "nacional",
      ...(modeloDoArquivo === "internacional"
        ? cambioDaInterna(
            cambioComum(orcamentos.map((o) => cambioDaVersao(versaoAlvo.get(o.id)!))),
          )
        : {}),
      comRealizado: false,
      secoes: secoesInternas,
      // Com mais de um orçamento, o arquivo fecha num resumo no fim —
      // cada um com o seu fechamento, e o total depois deles.
      fechamentoTotal:
        secoesInternas.length > 1
          ? somarFechamentosInternos(secoesInternas.map((s) => s.fechamento))
          : null,
    });
  } else if (modeloDoArquivo === "mensal") {
    // Fee e Always On (decisão 078): cada orçamento com os seus meses — de
    // trimestres diferentes, se for o caso —, cada mês com o seu fechamento
    // e o resumo no fim.
    adicionarAbaOrcamentoMensal(
      wb,
      "Orçamento",
      {
        identificacao: projeto.nome,
        clienteNome,
        titulo: `Orçamento · ${dataBr(new Date())}`,
        secoes: orcamentos.map((o) => {
          const versao = versaoAlvo.get(o.id)!;
          return {
            titulo: nomeVersao(o.nome, versao.numero_versao),
            rotuloNoResumo: o.nome,
            orcamentoId: o.id,
            versaoId: versao.id,
            percentualHonorarios: Number(versao.percentual_honorarios ?? 0),
            percentualImposto: Number(versao.percentual_imposto ?? 0),
            meses: mesesDaVersaoParaAba(
              mesesPorVersao.get(versao.id) ?? [],
              (gruposPorVersao.get(versao.id) ?? []).map((g) => ({
                id: g.id,
                nome: g.nome,
                mesId: g.mesId,
                itens: itensPorGrupo.get(g.id) ?? [],
              })),
            ),
          };
        }),
      },
      { formulas: true },
    );
  } else if (modeloDoArquivo === "internacional") {
    adicionarAbaOrcamentoInternacional(
      wb,
      "Orçamento",
      {
        nome: projeto.nome,
        cambio: cambioComum(
          orcamentos.map((o) => cambioDaVersao(versaoAlvo.get(o.id)!)),
        ),
        secoes: secoes.map((secao, i) => ({
          ...secao,
          internacional: configDaPlanilha(
            "internacional",
            versaoAlvo.get(orcamentos[i].id)!,
          ).internacional!,
        })),
      },
      { formulas: true },
    );
  } else {
    adicionarAbaOrcamento(
      wb,
      "Orçamento",
      {
        identificacao: projeto.nome,
        clienteNome,
        titulo: `Orçamento · ${dataBr(new Date())}`,
        secoes,
      },
      { formulas: true },
    );
  }

  // ---------- resposta ----------
  const buffer = await wb.xlsx.writeBuffer();
  // O nome do projeto no lugar do código, que não aparece para o usuário
  // (pedido do Tiago, 27/10/2026) — a planilha do cliente sai da agência
  // com este nome. Sem acento e só ASCII, como no export da versão: o
  // cabeçalho `Content-Disposition` não aceita qualquer caractere.
  const nomeAscii =
    projeto.nome
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7E]/g, "")
      .trim() || "projeto";
  const nomeArquivo = nomeDeArquivoSeguro(
    `${interna ? "interna" : "orcamentos"}-${nomeAscii}.xlsx`,
  );

  return new NextResponse(buffer as ArrayBuffer, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nomeArquivo}"`,
      "Cache-Control": "no-store",
    },
  });
}
