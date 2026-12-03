import { NextRequest, NextResponse } from "next/server";
import PizZip from "pizzip";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { logAuditEvent } from "@/lib/auth/audit";

export const dynamic = "force-dynamic";

const BUCKET_PP = "pedidos-compra";
const BUCKET_AVULSA = "contas-avulsas";

function slugify(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

interface SelecionadoPP {
  tipo: "pp";
  parcelaId: string;
}

interface SelecionadoAvulsa {
  tipo: "avulsa";
  contaAvulsaId: string;
}

type Selecionado = SelecionadoPP | SelecionadoAvulsa;

function parseBody(body: unknown): Selecionado[] {
  if (!body || typeof body !== "object") return [];
  const itens = (body as { itens?: unknown }).itens;
  if (!Array.isArray(itens)) return [];
  const out: Selecionado[] = [];
  for (const raw of itens) {
    if (!raw || typeof raw !== "object") continue;
    const tipo = (raw as { tipo?: unknown }).tipo;
    const id = (raw as { id?: unknown }).id;
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) continue;
    if (tipo === "pp") out.push({ tipo: "pp", parcelaId: id });
    else if (tipo === "avulsa") out.push({ tipo: "avulsa", contaAvulsaId: id });
  }
  return out;
}

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (!pode(session.activeRole, "financeiro.contas_pagar")) {
    return NextResponse.json(
      { error: "Sem permissão para baixar NFs." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body inválido." }, { status: 400 });
  }
  const itens = parseBody(body);
  if (itens.length === 0) {
    return NextResponse.json(
      { error: "Nenhum título selecionado." },
      { status: 400 },
    );
  }

  const parcelaIds = itens
    .filter((i): i is SelecionadoPP => i.tipo === "pp")
    .map((i) => i.parcelaId);
  const contaAvulsaIds = itens
    .filter((i): i is SelecionadoAvulsa => i.tipo === "avulsa")
    .map((i) => i.contaAvulsaId);

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  // PP: parcela → pedido_compra_id → anexos do pedido com documento_tipo = 'nota_fiscal'
  const anexosPP: Array<{
    arquivo_path: string;
    arquivo_nome_original: string | null;
    documento_numero: string | null;
    pedido_codigo: string | null;
    fornecedor_nome: string | null;
  }> = [];
  if (parcelaIds.length > 0) {
    const { data: parcelas, error: parcelasErr } = await supabase
      .from("pedidos_compra_parcelas")
      .select("pedido_compra_id")
      .eq("tenant_id", tenantId)
      .in("id", parcelaIds);
    if (parcelasErr) {
      return NextResponse.json(
        { error: `Falha ao carregar parcelas: ${parcelasErr.message}` },
        { status: 500 },
      );
    }
    const pedidoIds = Array.from(
      new Set((parcelas ?? []).map((p) => p.pedido_compra_id).filter(Boolean)),
    );
    if (pedidoIds.length > 0) {
      const { data: anexos, error: anexosErr } = await supabase
        .from("pedidos_compra_anexos")
        .select(
          "arquivo_path, arquivo_nome_original, documento_numero, pedido:pedidos_compra(codigo, fornecedor:fornecedores(nome, razao_social))",
        )
        .eq("tenant_id", tenantId)
        .eq("documento_tipo", "nota_fiscal")
        .in("pedido_compra_id", pedidoIds);
      if (anexosErr) {
        return NextResponse.json(
          { error: `Falha ao carregar NFs de PP: ${anexosErr.message}` },
          { status: 500 },
        );
      }
      for (const a of (anexos ?? []) as Array<Record<string, unknown>>) {
        const pedidoRaw = a.pedido as unknown;
        const pedido = Array.isArray(pedidoRaw)
          ? (pedidoRaw[0] as Record<string, unknown> | undefined)
          : (pedidoRaw as Record<string, unknown> | null);
        const fornecedorRaw = pedido?.fornecedor as unknown;
        const fornecedor = Array.isArray(fornecedorRaw)
          ? (fornecedorRaw[0] as { nome?: string | null; razao_social?: string | null } | undefined)
          : (fornecedorRaw as { nome?: string | null; razao_social?: string | null } | null);
        anexosPP.push({
          arquivo_path: a.arquivo_path as string,
          arquivo_nome_original: (a.arquivo_nome_original as string | null) ?? null,
          documento_numero: (a.documento_numero as string | null) ?? null,
          pedido_codigo: (pedido?.codigo as string | null | undefined) ?? null,
          fornecedor_nome:
            fornecedor?.razao_social ?? fornecedor?.nome ?? null,
        });
      }
    }
  }

  // Avulsa (inclui recorrência e folha): conta_avulsa_id → anexos com documento_tipo = 'nota_fiscal'
  const anexosAV: Array<{
    arquivo_path: string;
    arquivo_nome_original: string | null;
    documento_numero: string | null;
    conta_codigo: string | null;
    fornecedor_nome: string | null;
  }> = [];
  if (contaAvulsaIds.length > 0) {
    const { data: anexos, error: anexosErr } = await supabase
      .from("contas_avulsas_anexos")
      .select(
        "arquivo_path, arquivo_nome_original, documento_numero, conta:contas_avulsas(codigo, fornecedor:fornecedores(nome, razao_social))",
      )
      .eq("tenant_id", tenantId)
      .eq("documento_tipo", "nota_fiscal")
      .in("conta_avulsa_id", contaAvulsaIds);
    if (anexosErr) {
      return NextResponse.json(
        { error: `Falha ao carregar NFs avulsas: ${anexosErr.message}` },
        { status: 500 },
      );
    }
    for (const a of (anexos ?? []) as Array<Record<string, unknown>>) {
      const contaRaw = a.conta as unknown;
      const conta = Array.isArray(contaRaw)
        ? (contaRaw[0] as Record<string, unknown> | undefined)
        : (contaRaw as Record<string, unknown> | null);
      const fornecedorRaw = conta?.fornecedor as unknown;
      const fornecedor = Array.isArray(fornecedorRaw)
        ? (fornecedorRaw[0] as { nome?: string | null; razao_social?: string | null } | undefined)
        : (fornecedorRaw as { nome?: string | null; razao_social?: string | null } | null);
      anexosAV.push({
        arquivo_path: a.arquivo_path as string,
        arquivo_nome_original: (a.arquivo_nome_original as string | null) ?? null,
        documento_numero: (a.documento_numero as string | null) ?? null,
        conta_codigo: (conta?.codigo as string | null | undefined) ?? null,
        fornecedor_nome: fornecedor?.razao_social ?? fornecedor?.nome ?? null,
      });
    }
  }

  const totalAnexos = anexosPP.length + anexosAV.length;
  if (totalAnexos === 0) {
    return NextResponse.json(
      { error: "Nenhuma NF anexada nos títulos selecionados." },
      { status: 404 },
    );
  }

  const zip = new PizZip();
  const usados = new Set<string>();
  const falhas: string[] = [];

  function nomeArquivo(
    origem: string,
    codigo: string | null,
    fornecedor: string | null,
    numero: string | null,
    original: string | null,
  ): string {
    const partes: string[] = [origem];
    if (codigo) partes.push(slugify(codigo));
    if (fornecedor) partes.push(slugify(fornecedor));
    if (numero) partes.push(`nf${slugify(numero)}`);
    const base = partes.join("_").slice(0, 120) || "nf";
    const ext = (() => {
      if (original) {
        const m = original.toLowerCase().match(/\.([a-z0-9]{2,5})$/);
        if (m) return m[1];
      }
      return "pdf";
    })();
    let nome = `${base}.${ext}`;
    let n = 2;
    while (usados.has(nome)) {
      nome = `${base}_${n}.${ext}`;
      n += 1;
    }
    usados.add(nome);
    return nome;
  }

  for (const a of anexosPP) {
    const nome = nomeArquivo(
      "pp",
      a.pedido_codigo,
      a.fornecedor_nome,
      a.documento_numero,
      a.arquivo_nome_original,
    );
    const { data: arquivo, error: downErr } = await supabase.storage
      .from(BUCKET_PP)
      .download(a.arquivo_path);
    if (downErr || !arquivo) {
      falhas.push(nome);
      continue;
    }
    zip.file(nome, new Uint8Array(await arquivo.arrayBuffer()));
  }

  for (const a of anexosAV) {
    const nome = nomeArquivo(
      "avulsa",
      a.conta_codigo,
      a.fornecedor_nome,
      a.documento_numero,
      a.arquivo_nome_original,
    );
    const { data: arquivo, error: downErr } = await supabase.storage
      .from(BUCKET_AVULSA)
      .download(a.arquivo_path);
    if (downErr || !arquivo) {
      falhas.push(nome);
      continue;
    }
    zip.file(nome, new Uint8Array(await arquivo.arrayBuffer()));
  }

  if (usados.size === falhas.length) {
    return NextResponse.json(
      { error: "Nenhum arquivo pôde ser baixado." },
      { status: 500 },
    );
  }

  await logAuditEvent({
    acao: "titulo_pagar.nf_baixada",
    tenantId,
    entidadeTipo: "titulo_pagar",
    entidadeId: null,
    metadata: {
      total_pp: anexosPP.length,
      total_avulsa: anexosAV.length,
      falhas: falhas.length,
    },
  });

  const buffer = zip.generate({ type: "nodebuffer" });
  const hoje = new Date()
    .toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
    .replace(/\//g, "-");
  const nomeZip = `nfs-titulos-${hoje}.zip`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${nomeZip}"`,
      "Cache-Control": "no-store",
    },
  });
}
