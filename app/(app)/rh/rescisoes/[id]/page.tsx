import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FileSignature } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type {
  CausaAfastamento,
  RescisaoStatus,
  TipoAvisoPrevio,
  TipoContratacao,
} from "@/lib/types";
import { RescisaoDetalhe } from "./_components/rescisao-detalhe";

export const dynamic = "force-dynamic";
// A IA lê cada NF no envio, antes de guardar (decisão 322).
export const maxDuration = 60;

type RescisaoRow = {
  id: string;
  status: RescisaoStatus;
  data_rescisao: string;
  causa_afastamento: CausaAfastamento | null;
  tipo_aviso_previo: TipoAvisoPrevio | null;
  dias_aviso_previo: number | null;
  dias_aviso_cumpridos: number | null;
  data_inicio_aviso_previo: string | null;
  salario_vigente: string | number | null;
  saldo_salario_dias: number | null;
  saldo_salario_valor: string | number | null;
  avos_ferias: number | null;
  valor_ferias: string | number | null;
  valor_um_terco_ferias: string | number | null;
  avos_decimo: number | null;
  valor_decimo_terceiro: string | number | null;
  valor_aviso_indenizado: string | number | null;
  avos_ferias_aviso: number | null;
  valor_ferias_sobre_aviso: string | number | null;
  valor_aviso_reavido: string | number | null;
  desconto_adiantamento_13: string | number | null;
  desconto_inss: string | number | null;
  desconto_inss_decimo: string | number | null;
  desconto_irrf: string | number | null;
  total_descontos: string | number | null;
  ajuste_valor: string | number;
  ajuste_motivo: string | null;
  total_bruto: string | number | null;
  total_liquido: string | number | null;
  enviada_em: string | null;
  paga_em: string | null;
  termo_quitacao_path: string | null;
  termo_quitacao_nome: string | null;
  termo_quitacao_tamanho_bytes: number | null;
  termo_quitacao_uploaded_at: string | null;
  termo_quitacao_pagina2_path: string | null;
  termo_quitacao_pagina2_nome: string | null;
  termo_quitacao_pagina2_tamanho_bytes: number | null;
  termo_quitacao_pagina2_uploaded_at: string | null;
  guia_encargos_path: string | null;
  guia_encargos_nome: string | null;
  guia_encargos_tamanho_bytes: number | null;
  guia_encargos_uploaded_at: string | null;
  colaborador: {
    id: string;
    nome: string;
    cpf: string | null;
    tipo_contratacao: TipoContratacao;
    data_admissao: string;
  } | null;
};

export default async function RescisaoPage({
  params,
}: {
  params: { id: string };
}) {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "rh" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_rh");
  }

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const { data: rescRaw, error } = await supabase
    .from("rescisoes")
    .select(
      `
      id,
      status,
      data_rescisao,
      causa_afastamento,
      tipo_aviso_previo,
      dias_aviso_previo,
      dias_aviso_cumpridos,
      data_inicio_aviso_previo,
      salario_vigente,
      saldo_salario_dias,
      saldo_salario_valor,
      avos_ferias,
      valor_ferias,
      valor_um_terco_ferias,
      avos_decimo,
      valor_decimo_terceiro,
      valor_aviso_indenizado,
      avos_ferias_aviso,
      valor_ferias_sobre_aviso,
      valor_aviso_reavido,
      desconto_adiantamento_13,
      desconto_inss,
      desconto_inss_decimo,
      desconto_irrf,
      total_descontos,
      ajuste_valor,
      ajuste_motivo,
      total_bruto,
      total_liquido,
      enviada_em,
      paga_em,
      termo_quitacao_path,
      termo_quitacao_nome,
      termo_quitacao_tamanho_bytes,
      termo_quitacao_uploaded_at,
      termo_quitacao_pagina2_path,
      termo_quitacao_pagina2_nome,
      termo_quitacao_pagina2_tamanho_bytes,
      termo_quitacao_pagina2_uploaded_at,
      guia_encargos_path,
      guia_encargos_nome,
      guia_encargos_tamanho_bytes,
      guia_encargos_uploaded_at,
      colaborador:colaboradores!colaborador_id(
        id, nome, cpf, tipo_contratacao, data_admissao
      )
      `,
    )
    .eq("id", params.id)
    .eq("tenant_id", tenantId)
    .maybeSingle<RescisaoRow>();

  if (error) {
    console.error("[rh.rescisoes.detalhe]", error.message);
  }
  if (!rescRaw || !rescRaw.colaborador) {
    notFound();
  }

  // NF anexada pra essa rescisão (escopo='rescisao', escopo_id=rescisao.id).
  const { data: nfRows } = await supabase
    .from("colaboradores_nf_anexos")
    .select(
      "id, arquivo_nome, arquivo_tamanho_bytes, uploaded_at",
    )
    .eq("tenant_id", tenantId)
    .eq("colaborador_id", rescRaw.colaborador.id)
    .eq("escopo_tipo", "rescisao")
    .eq("escopo_id", rescRaw.id)
    .order("uploaded_at")
    .order("id");

  const rescisao = {
    id: rescRaw.id,
    status: rescRaw.status,
    data_rescisao: rescRaw.data_rescisao,
    causa_afastamento: rescRaw.causa_afastamento,
    tipo_aviso_previo: rescRaw.tipo_aviso_previo,
    dias_aviso_previo: rescRaw.dias_aviso_previo,
    dias_aviso_cumpridos: rescRaw.dias_aviso_cumpridos,
    data_inicio_aviso_previo: rescRaw.data_inicio_aviso_previo,
    salario_vigente:
      rescRaw.salario_vigente == null ? null : Number(rescRaw.salario_vigente),
    saldo_salario_dias: rescRaw.saldo_salario_dias,
    saldo_salario_valor:
      rescRaw.saldo_salario_valor == null
        ? null
        : Number(rescRaw.saldo_salario_valor),
    avos_ferias: rescRaw.avos_ferias,
    valor_ferias:
      rescRaw.valor_ferias == null ? null : Number(rescRaw.valor_ferias),
    valor_um_terco_ferias:
      rescRaw.valor_um_terco_ferias == null
        ? null
        : Number(rescRaw.valor_um_terco_ferias),
    avos_decimo: rescRaw.avos_decimo,
    valor_decimo_terceiro:
      rescRaw.valor_decimo_terceiro == null
        ? null
        : Number(rescRaw.valor_decimo_terceiro),
    valor_aviso_indenizado:
      rescRaw.valor_aviso_indenizado == null
        ? null
        : Number(rescRaw.valor_aviso_indenizado),
    avos_ferias_aviso: rescRaw.avos_ferias_aviso,
    valor_ferias_sobre_aviso:
      rescRaw.valor_ferias_sobre_aviso == null
        ? null
        : Number(rescRaw.valor_ferias_sobre_aviso),
    valor_aviso_reavido:
      rescRaw.valor_aviso_reavido == null
        ? null
        : Number(rescRaw.valor_aviso_reavido),
    desconto_adiantamento_13:
      rescRaw.desconto_adiantamento_13 == null
        ? null
        : Number(rescRaw.desconto_adiantamento_13),
    desconto_inss:
      rescRaw.desconto_inss == null ? null : Number(rescRaw.desconto_inss),
    desconto_inss_decimo:
      rescRaw.desconto_inss_decimo == null
        ? null
        : Number(rescRaw.desconto_inss_decimo),
    desconto_irrf:
      rescRaw.desconto_irrf == null ? null : Number(rescRaw.desconto_irrf),
    total_descontos:
      rescRaw.total_descontos == null ? null : Number(rescRaw.total_descontos),
    ajuste_valor: Number(rescRaw.ajuste_valor ?? 0),
    ajuste_motivo: rescRaw.ajuste_motivo,
    total_bruto:
      rescRaw.total_bruto == null ? null : Number(rescRaw.total_bruto),
    total_liquido:
      rescRaw.total_liquido == null ? null : Number(rescRaw.total_liquido),
    enviada_em: rescRaw.enviada_em,
    paga_em: rescRaw.paga_em,
    distrato: rescRaw.termo_quitacao_path
      ? {
          nome: rescRaw.termo_quitacao_nome ?? "distrato.pdf",
          tamanho_bytes: rescRaw.termo_quitacao_tamanho_bytes ?? 0,
          uploaded_at: rescRaw.termo_quitacao_uploaded_at,
        }
      : null,
    distrato_pagina2: rescRaw.termo_quitacao_pagina2_path
      ? {
          nome: rescRaw.termo_quitacao_pagina2_nome ?? "termo-quitacao-p2.pdf",
          tamanho_bytes: rescRaw.termo_quitacao_pagina2_tamanho_bytes ?? 0,
          uploaded_at: rescRaw.termo_quitacao_pagina2_uploaded_at,
        }
      : null,
    guia_encargos: rescRaw.guia_encargos_path
      ? {
          nome: rescRaw.guia_encargos_nome ?? "guia-encargos.pdf",
          tamanho_bytes: rescRaw.guia_encargos_tamanho_bytes ?? 0,
          uploaded_at: rescRaw.guia_encargos_uploaded_at,
        }
      : null,
    nfs: nfRows ?? [],
    colaborador: rescRaw.colaborador,
  };

  return (
    <div className="space-y-6 max-w-[1480px] mx-auto">
      <div className="flex items-center gap-3">
        <Link
          href="/rh/rescisoes"
          prefetch={false}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar
        </Link>
      </div>

      <header className="flex items-start gap-3">
        <div className="rounded-lg bg-california-red/10 p-2 mt-0.5">
          <FileSignature className="h-5 w-5 text-california-red" />
        </div>
        <div>
          <h1 className="text-2xl font-bold uppercase">
            {rescisao.colaborador.nome}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Rescisão de {formatarData(rescisao.data_rescisao)} · Admissão em{" "}
            {formatarData(rescisao.colaborador.data_admissao)}
          </p>
        </div>
      </header>

      <RescisaoDetalhe rescisao={rescisao} />
    </div>
  );
}

function formatarData(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
}
