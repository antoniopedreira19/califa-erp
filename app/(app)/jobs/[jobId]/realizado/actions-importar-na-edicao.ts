"use server";

import { requireSession } from "@/lib/auth/session";
import { checarPermissao } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";
import { baixarEnvio, descartarEnvio, type EnvioDaPlanilha } from "@/lib/importacao/envio";
import {
  abaSugerida,
  lerTodasAsAbas,
  mensagemSemAbaLegivel,
  ordenarAbas,
  totaisDaAba,
  type AbaLida,
  type AbaResumo,
} from "@/lib/importacao/abas-do-arquivo";
import { montarPreviewDaAba } from "@/lib/importacao/preview-da-aba";
import type { LinhaDaPlanilha } from "@/lib/importacao/linhas-da-planilha";
import type { PreviewDaAba } from "@/lib/importacao/tipos-da-importacao";
import { modeloDoOrcamentoEmbutido } from "@/lib/types";

// "Importar planilha" com o "Editar planilha" do job aberto (decisão 363).
//
// Só leitura: nada do job muda aqui. As linhas vão para a tela, a pessoa
// escolhe o que entra, e quem grava é a errata (`registrarErrata` ou
// `salvarErrataPronta`), com as travas de sempre.

/** Uma aba que o ERP leu, com as linhas dela. */
export interface AbaParaAEdicao {
  linhas: LinhaDaPlanilha[];
  /** Alguma linha trouxe planejado. Sem ele, o planejado entra zerado. */
  temPlanejado: boolean;
  avisos: PreviewDaAba["warnings"];
  avisosTotal: PreviewDaAba["avisos_total"];
}

export type LeituraParaAEdicao =
  | {
      ok: true;
      arquivo: { nome: string; tamanho: number };
      /** Todas as abas, na ordem da tabela. */
      abas: AbaResumo[];
      sugerida: string;
      /** As abas legíveis, pelo nome. */
      conteudo: Record<string, AbaParaAEdicao>;
    }
  | { ok: false; message: string };

export async function lerPlanilhaParaAEdicao(
  jobId: string,
  envio: EnvioDaPlanilha,
): Promise<LeituraParaAEdicao> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.preparar_errata");
  if (!gate.ok) return { ok: false, message: gate.message };
  const tenantId = session.activeTenant.id;

  const [{ data: job, error }, arq] = await Promise.all([
    createClient()
      .from("jobs")
      .select(
        // O modelo e o serviço Interno saem do orçamento da versão aprovada,
        // como na errata. As dicas de FK são obrigatórias (há duas FKs entre
        // as tabelas).
        "id, versao:versoes_orcamento!versao_orcamento_aprovada_id(orcamento:orcamentos!orcamento_id(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha), servico:categorias_dominio!servico_id(investimento_interno)))",
      )
      .eq("id", jobId)
      .eq("tenant_id", tenantId)
      .maybeSingle(),
    baixarEnvio(envio, tenantId),
  ]);
  // O conteúdo vai inteiro para a tela: o arquivo não precisa ficar guardado.
  if (arq.ok) await descartarEnvio(envio.path, tenantId);
  if (error) console.error("[importar_na_edicao.job]", error.message);
  if (!job) return { ok: false, message: "Job não encontrado." };
  if (!arq.ok) return { ok: false, message: arq.message };

  const orcamento = (job as any).versao?.orcamento;
  const interno = orcamento?.servico?.investimento_interno === true;
  const modelo = modeloDoOrcamentoEmbutido(orcamento);
  if (modelo !== "nacional" && modelo !== "internacional") {
    return { ok: false, message: "A importação na edição ainda não atende este tipo de planilha." };
  }

  let lidas: AbaLida[];
  try {
    lidas = await lerTodasAsAbas(arq.buffer, { tipoFixo: interno ? "FI" : undefined });
  } catch (err) {
    console.error("[importar_na_edicao.parse]", err);
    return {
      ok: false,
      message: "Não conseguimos ler o arquivo. Verifique se é uma planilha salva como .xlsx.",
    };
  }

  const conteudo: Record<string, AbaParaAEdicao> = {};
  const abas: AbaResumo[] = lidas.map((lida) => {
    const base = { nome: lida.nome, visivel: lida.visivel };
    const r = montarPreviewDaAba(lida.parsed, {
      modelo,
      anterior: null,
      mesesDestino: null,
      honorarios: null,
    });
    if (!r.ok) {
      return { ...base, legivel: false, motivo: r.motivo, grupos: 0, itens: 0, orcado: 0, planejado: 0 };
    }
    conteudo[lida.nome] = {
      linhas: r.parsed.grupos.flatMap((g) =>
        g.itens.map((i): LinhaDaPlanilha => {
          const orcado = {
            unitario: i.valor_unitario_orcado,
            quantidade: i.quantidade_orcada,
            diasMeses: i.dias_meses_orcado,
          };
          return {
            chave: `x${i.linha_xlsx}`,
            grupoNome: g.nome.trim(),
            item: i.item.trim(),
            tipo: i.tipo_custo,
            orcado,
            // No Interno o planejado é o próprio orçado (decisão 105).
            planejado: interno
              ? orcado
              : r.parsed.tem_planejado
                ? {
                    unitario: i.valor_unitario_planejado,
                    quantidade: i.quantidade_planejada,
                    diasMeses: i.dias_meses_planejado,
                  }
                : { unitario: 0, quantidade: 1, diasMeses: 1 },
          };
        }),
      ),
      temPlanejado: interno || r.parsed.tem_planejado,
      avisos: r.preview.warnings,
      avisosTotal: r.preview.avisos_total,
    };
    return { ...base, legivel: true, motivo: null, ...totaisDaAba(r.parsed) };
  });

  const sugerida = abaSugerida(abas);
  if (!sugerida) return { ok: false, message: mensagemSemAbaLegivel(abas) };
  return {
    ok: true,
    arquivo: { nome: envio.nome, tamanho: envio.tamanho },
    abas: ordenarAbas(abas),
    sugerida,
    conteudo,
  };
}
