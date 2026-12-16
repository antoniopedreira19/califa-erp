import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import type { NfAnexoEscopo } from "@/lib/nf/anexos-escopo";

type GrupoTipo = "salario" | "ferias" | "13";

type FolhaRow = {
  id: string;
  competencia_ano: number;
  competencia_mes: number;
  tipo: string;
  tipo_folha_ferias: string | null;
  status: string | null;
  data_pagamento_prevista: string | null;
  data_pagamento: string | null;
  paga_em: string | null;
  lancamento_ferias_id: string | null;
  decimo_terceiro_linha_id: string | null;
  decimo_terceiro_adiantamento_id: string | null;
};

// Deriva (escopo_tipo, escopo_id, grupo, detalhe) a partir da folha.
// Retorna null quando a folha não tem FK compatível com o escopo (ex.: férias
// sem lancamento_ferias_id — defesa contra dado inconsistente).
function escopoDaFolha(f: FolhaRow): {
  escopo_tipo: NfAnexoEscopo;
  escopo_id: string;
  grupo: GrupoTipo;
  detalhe: string | null;
} | null {
  switch (f.tipo) {
    case "salario":
      return {
        escopo_tipo: "folha_mensal",
        escopo_id: f.id,
        grupo: "salario",
        detalhe: null,
      };
    case "ferias": {
      if (!f.lancamento_ferias_id) return null;
      if (f.tipo_folha_ferias === "abono") {
        return {
          escopo_tipo: "ferias_abono",
          escopo_id: f.lancamento_ferias_id,
          grupo: "ferias",
          detalhe: "Abono",
        };
      }
      return {
        escopo_tipo: "ferias_usufruto",
        escopo_id: f.lancamento_ferias_id,
        grupo: "ferias",
        detalhe: "Usufruto",
      };
    }
    case "decimo_terceiro_1a_parcela":
      if (!f.decimo_terceiro_linha_id) return null;
      return {
        escopo_tipo: "decimo_terceiro_p1",
        escopo_id: f.decimo_terceiro_linha_id,
        grupo: "13",
        detalhe: "1ª parcela",
      };
    case "decimo_terceiro_2a_parcela":
      if (!f.decimo_terceiro_linha_id) return null;
      return {
        escopo_tipo: "decimo_terceiro_p2",
        escopo_id: f.decimo_terceiro_linha_id,
        grupo: "13",
        detalhe: "2ª parcela",
      };
    case "decimo_terceiro_adiantamento":
      if (!f.decimo_terceiro_adiantamento_id) return null;
      return {
        escopo_tipo: "decimo_terceiro_adiantamento",
        escopo_id: f.decimo_terceiro_adiantamento_id,
        grupo: "13",
        detalhe: "Adiantamento",
      };
    default:
      return null;
  }
}

export async function GET(req: NextRequest) {
  const session = await requireSession();
  const colaboradorId = req.nextUrl.searchParams.get("colaborador");
  if (!colaboradorId) {
    return NextResponse.json({ error: "colaborador requerido" }, { status: 400 });
  }

  const supabase = createClient();
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id, user_id")
    .eq("id", colaboradorId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();
  if (!colab) {
    return NextResponse.json({ error: "colaborador não encontrado" }, { status: 404 });
  }
  const ehDono = colab.user_id === session.profile.id;
  if (!ehDono && !pode(session.activeRole, "rh.nf.ver")) {
    return NextResponse.json({ error: "sem permissão" }, { status: 403 });
  }

  const [folhasRes, nfsRes] = await Promise.all([
    supabase
      .from("folhas_pagamento")
      .select(
        "id, competencia_ano, competencia_mes, tipo, tipo_folha_ferias, status, data_pagamento_prevista, data_pagamento, paga_em, lancamento_ferias_id, decimo_terceiro_linha_id, decimo_terceiro_adiantamento_id",
      )
      .eq("tenant_id", session.activeTenant.id)
      .eq("colaborador_id", colaboradorId)
      .eq("origem", "california")
      .neq("status", "cancelada_rescisao")
      .neq("tipo", "rescisao"),
    supabase
      .from("colaboradores_nf_anexos")
      .select("id, arquivo_nome, uploaded_at, escopo_tipo, escopo_id")
      .eq("tenant_id", session.activeTenant.id)
      .eq("colaborador_id", colaboradorId)
      .neq("escopo_tipo", "rescisao")
      .order("uploaded_at")
      .order("id"),
  ]);

  // Indexa NFs por (escopo_tipo, escopo_id) para match O(1).
  const nfsPorEscopo = new Map<
    string,
    { id: string; arquivo_nome: string; uploaded_at: string }[]
  >();
  for (const n of nfsRes.data ?? []) {
    const chave = `${n.escopo_tipo}__${n.escopo_id}`;
    const lista = nfsPorEscopo.get(chave) ?? [];
    lista.push({ id: n.id, arquivo_nome: n.arquivo_nome, uploaded_at: n.uploaded_at });
    nfsPorEscopo.set(chave, lista);
  }

  type Row = {
    escopo_tipo: NfAnexoEscopo;
    escopo_id: string;
    competencia_ano: number;
    competencia_mes: number;
    tipo: GrupoTipo;
    detalhe: string | null;
    folha_status: string | null;
    data_pagamento: string | null;
    nfs: { id: string; arquivo_nome: string; uploaded_at: string }[];
  };

  const linhas: Row[] = [];
  for (const f of (folhasRes.data ?? []) as FolhaRow[]) {
    const esc = escopoDaFolha(f);
    if (!esc) continue;
    const dataEfetiva =
      (f.paga_em ? String(f.paga_em).slice(0, 10) : null) ??
      f.data_pagamento ??
      f.data_pagamento_prevista ??
      null;
    linhas.push({
      escopo_tipo: esc.escopo_tipo,
      escopo_id: esc.escopo_id,
      competencia_ano: f.competencia_ano,
      competencia_mes: f.competencia_mes,
      tipo: esc.grupo,
      detalhe: esc.detalhe,
      folha_status: f.status,
      data_pagamento: dataEfetiva,
      nfs: nfsPorEscopo.get(`${esc.escopo_tipo}__${esc.escopo_id}`) ?? [],
    });
  }

  const ordemTipo: Record<GrupoTipo, number> = { salario: 0, ferias: 1, "13": 2 };
  linhas.sort((a, b) => {
    const chaveA = a.competencia_ano * 100 + a.competencia_mes;
    const chaveB = b.competencia_ano * 100 + b.competencia_mes;
    if (chaveA !== chaveB) return chaveB - chaveA;
    return ordemTipo[a.tipo] - ordemTipo[b.tipo];
  });

  return NextResponse.json(linhas);
}
