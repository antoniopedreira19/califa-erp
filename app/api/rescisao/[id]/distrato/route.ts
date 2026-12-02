import { NextRequest, NextResponse } from "next/server";
import extenso from "extenso";
import { requireSession } from "@/lib/auth/session";
import { pode } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import {
  gerarDistratoDocx,
  type DistratoDados,
} from "@/lib/rescisao/distrato-docx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function formatarCpf(v: string | null): string {
  if (!v) return "";
  if (v.length !== 11) return v;
  return `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6, 9)}-${v.slice(9)}`;
}

function formatarCnpj(v: string | null): string {
  if (!v) return "";
  if (v.length !== 14) return v;
  return `${v.slice(0, 2)}.${v.slice(2, 5)}.${v.slice(5, 8)}/${v.slice(8, 12)}-${v.slice(12)}`;
}

function formatarCep(v: string | null): string {
  if (!v) return "";
  if (v.length !== 8) return v;
  return `${v.slice(0, 5)}-${v.slice(5)}`;
}

function formatarData(iso: string): string {
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
}

function formatarEndereco(c: {
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  cep: string | null;
}): string {
  const partes: string[] = [];
  const rua = [c.logradouro, c.numero].filter(Boolean).join(", ");
  if (rua) partes.push(rua);
  if (c.complemento) partes.push(c.complemento);
  if (c.bairro) partes.push(c.bairro);
  const cidadeUf = [c.cidade, c.uf].filter(Boolean).join("/");
  if (cidadeUf) partes.push(cidadeUf);
  const cep = formatarCep(c.cep);
  if (cep) partes.push(`CEP ${cep}`);
  return partes.join(" - ");
}

function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .toLowerCase();
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.nf.anexar_qualquer")) {
    return NextResponse.json(
      { error: "Sem permissão para gerar distrato." },
      { status: 403 },
    );
  }

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const { data: resc } = await supabase
    .from("rescisoes")
    .select(
      `
      id,
      data_rescisao,
      total_liquido,
      colaborador:colaboradores!colaborador_id(
        id, nome, rg, cpf, cnpj, razao_social, funcao, data_admissao,
        cep, logradouro, numero, complemento, bairro, cidade, uf
      )
      `,
    )
    .eq("id", params.id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (!resc || !resc.colaborador) {
    return NextResponse.json(
      { error: "Rescisão não encontrada." },
      { status: 404 },
    );
  }

  const colab = resc.colaborador as unknown as {
    id: string;
    nome: string;
    rg: string | null;
    cpf: string | null;
    cnpj: string | null;
    razao_social: string | null;
    funcao: string | null;
    data_admissao: string;
    cep: string | null;
    logradouro: string | null;
    numero: string | null;
    complemento: string | null;
    bairro: string | null;
    cidade: string | null;
    uf: string | null;
  };

  const valor = Number(resc.total_liquido ?? 0);
  if (!(valor > 0)) {
    return NextResponse.json(
      {
        error:
          "Rescisão sem total líquido — recalcule antes de gerar o distrato.",
      },
      { status: 400 },
    );
  }

  const valorBr = valor.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const valorExtenso = extenso(valor.toFixed(2), { mode: "currency" }).toUpperCase();

  const dataRescisao = resc.data_rescisao as string;
  const [ano, mes, dia] = dataRescisao.split("-");

  const dados: DistratoDados = {
    nome: colab.nome,
    rg: colab.rg ?? "—",
    cpf: formatarCpf(colab.cpf),
    endereco: formatarEndereco(colab),
    razao_social: colab.razao_social ?? colab.nome,
    cnpj: formatarCnpj(colab.cnpj),
    funcao: colab.funcao ?? "—",
    data_admissao: formatarData(colab.data_admissao),
    data_rescisao: formatarData(dataRescisao),
    valor_br: valorBr,
    valor_extenso: valorExtenso,
    dia: String(parseInt(dia ?? "1", 10)),
    mes: MESES[parseInt(mes ?? "1", 10) - 1] ?? "",
  };

  let buffer: Buffer;
  try {
    buffer = await gerarDistratoDocx(dados);
  } catch (err) {
    console.error("[rh.rescisao.distrato.gerar]", err);
    return NextResponse.json(
      { error: "Falha ao gerar o documento." },
      { status: 500 },
    );
  }

  await logAuditEvent({
    acao: "rescisao.distrato_gerado",
    tenantId,
    entidadeTipo: "rescisao",
    entidadeId: resc.id as string,
    metadata: {
      colaborador_id: colab.id,
      valor_total: valor,
      ano,
    },
  });

  const filename = `distrato-${slugify(colab.nome)}-${dataRescisao}.docx`;

  // O tipo `BodyInit` do lib.dom.d.ts rejeita Node `Buffer`/`Uint8Array`
  // porque os ArrayBuffers do Node 20 marcam `ArrayBufferLike` com
  // `SharedArrayBuffer` por default. Um `Blob` costura o payload e
  // satisfaz o tipo sem copiar.
  const body = new Blob([buffer as unknown as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
