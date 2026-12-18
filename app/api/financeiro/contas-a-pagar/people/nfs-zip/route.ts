import { NextRequest, NextResponse } from "next/server";
import PizZip from "pizzip";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { logAuditEvent } from "@/lib/auth/audit";

export const dynamic = "force-dynamic";

const BUCKET = "colaboradores-nf";

const NOMES_MES_PT = [
  "janeiro", "fevereiro", "marco", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

// "folha_mensal" → "salario" etc. Mantém arquivo curto e previsível.
function tipoParaSlug(escopoTipo: string): string {
  switch (escopoTipo) {
    case "folha_mensal": return "salario";
    case "ferias_usufruto": return "ferias";
    case "ferias_abono": return "abono";
    case "decimo_terceiro_p1": return "13_p1";
    case "decimo_terceiro_p2": return "13_p2";
    case "decimo_terceiro_adiantamento": return "13_adiantamento";
    case "rescisao": return "rescisao";
    case "bonus": return "bonus";
    default: return escopoTipo;
  }
}

function slugify(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

function mesCompetenciaSlug(ano: number | null, mes: number | null): string {
  if (!ano || !mes || mes < 1 || mes > 12) return "sem_competencia";
  return `${NOMES_MES_PT[mes - 1]}${String(ano).slice(-2)}`;
}

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.nf.ver")) {
    return NextResponse.json(
      { error: "Sem permissão para baixar NFs." },
      { status: 403 },
    );
  }

  let body: { anexoIds?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body inválido." }, { status: 400 });
  }
  const anexoIds = Array.isArray(body.anexoIds)
    ? body.anexoIds.filter((id): id is string => typeof id === "string")
    : [];
  if (anexoIds.length === 0) {
    return NextResponse.json({ error: "Nenhuma NF selecionada." }, { status: 400 });
  }

  const supabase = createClient();
  const { data: anexos, error: anexosErr } = await supabase
    .from("colaboradores_nf_anexos")
    .select(
      "id, colaborador_id, arquivo_path, escopo_tipo, competencia_ano, competencia_mes, colaboradores:colaborador_id(nome)",
    )
    .eq("tenant_id", session.activeTenant.id)
    .in("id", anexoIds)
    .order("uploaded_at")
    .order("id");

  if (anexosErr) {
    return NextResponse.json(
      { error: `Falha ao carregar NFs: ${anexosErr.message}` },
      { status: 500 },
    );
  }
  if (!anexos || anexos.length === 0) {
    return NextResponse.json({ error: "Nenhuma NF encontrada." }, { status: 404 });
  }

  const zip = new PizZip();
  const usados = new Set<string>();
  const falhas: string[] = [];

  for (const a of anexos) {
    const colab = Array.isArray(a.colaboradores) ? a.colaboradores[0] : a.colaboradores;
    const nome = (colab as { nome?: string } | null)?.nome ?? "colaborador";
    const base = `nf_${slugify(nome)}_${tipoParaSlug(a.escopo_tipo)}_${mesCompetenciaSlug(
      a.competencia_ano,
      a.competencia_mes,
    )}`;

    let nomeFinal = `${base}.pdf`;
    let n = 2;
    while (usados.has(nomeFinal)) {
      nomeFinal = `${base}_${n}.pdf`;
      n += 1;
    }
    usados.add(nomeFinal);

    const { data: arquivo, error: downErr } = await supabase.storage
      .from(BUCKET)
      .download(a.arquivo_path);
    if (downErr || !arquivo) {
      falhas.push(nomeFinal);
      continue;
    }
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    zip.file(nomeFinal, bytes);
  }

  if (usados.size === 0) {
    return NextResponse.json(
      { error: "Nenhum arquivo pôde ser baixado." },
      { status: 500 },
    );
  }

  await logAuditEvent({
    acao: "colaborador.nf_baixada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "colaborador",
    entidadeId: null,
    metadata: {
      total_solicitado: anexoIds.length,
      total_incluido: usados.size,
      falhas: falhas.length,
    },
  });

  const buffer = zip.generate({ type: "nodebuffer" });
  const hoje = new Date()
    .toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
    .replace(/\//g, "-");
  const nomeZip = `nfs-people-${hoje}.zip`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${nomeZip}"`,
      "Cache-Control": "no-store",
    },
  });
}
