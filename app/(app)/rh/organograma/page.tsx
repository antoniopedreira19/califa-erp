import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { urlDaFotoDoColaborador } from "@/lib/perfil/foto-de-perfil";
import { areaDaLista } from "@/lib/rh/areas";
import { lideresAtivos, type PessoaOrg } from "@/lib/rh/organograma";
import { Organograma } from "./organograma";

export const dynamic = "force-dynamic";

type ColaboradorLinha = {
  id: string;
  nome: string;
  funcao: string;
  area: string | null;
  user_id: string | null;
  lider_id: string | null;
  foto_path: string | null;
  nivel: { codigo: string } | null;
};
type AlocacaoLinha = {
  colaborador_id: string;
  itens: {
    empresa_id: string;
    percentual_empresa: string | number;
    usa_rateio_empresa: boolean;
    regionais: { regional_id: string; percentual_regional: string | number }[];
  }[];
};

/**
 * Organograma de pessoas (decisão 323). Só leitura: quem lidera quem vem do
 * cadastro do colaborador, e é lá que se corrige.
 */
export default async function OrganogramaPage() {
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
  const [colaboradoresRes, vinculosRes, alocacoesRes, empresasRes, regionaisRes] = await Promise.all([
    supabase
      .from("colaboradores")
      .select("id, nome, funcao, area, user_id, lider_id, foto_path, nivel:niveis(codigo)")
      .eq("tenant_id", tenantId)
      .eq("status", "ativo")
      .order("nome"),
    // A RLS libera os vínculos para administrador e RH. O financeiro recebe
    // a lista vazia e vê a árvore pelo `lider_id`, sem os segundos líderes.
    supabase
      .from("colaboradores_lideres")
      .select("colaborador_id, lider_id, colaborador:colaboradores!inner(tenant_id, status)")
      .eq("colaborador.tenant_id", tenantId)
      .eq("colaborador.status", "ativo")
      .order("created_at"),
    supabase
      .from("colaboradores_alocacoes")
      .select(
        "colaborador_id, itens:colaboradores_alocacoes_itens(empresa_id, percentual_empresa, usa_rateio_empresa, regionais:colaboradores_alocacoes_itens_regionais(regional_id, percentual_regional))",
      )
      .eq("tenant_id", tenantId)
      .is("data_fim", null),
    supabase.from("empresas").select("id, nome_fantasia").eq("tenant_id", tenantId),
    supabase.from("regionais").select("id, nome").eq("tenant_id", tenantId),
  ]);
  for (const r of [colaboradoresRes, vinculosRes, alocacoesRes, empresasRes, regionaisRes]) {
    if (r.error) console.error("[rh.organograma.page]", r.error.message);
  }
  // Sem os colaboradores não há tela: melhor o erro do que "ninguém".
  if (colaboradoresRes.error) throw new Error("Não foi possível carregar o organograma.");

  const colaboradores = (colaboradoresRes.data ?? []) as unknown as ColaboradorLinha[];
  const colaboradorPorLogin = new Map(
    colaboradores.flatMap((c): [string, string][] => (c.user_id ? [[c.user_id, c.id]] : [])),
  );
  const vinculos = new Map<string, string[]>();
  for (const v of (vinculosRes.data ?? []) as unknown as { colaborador_id: string; lider_id: string }[]) {
    vinculos.set(v.colaborador_id, [...(vinculos.get(v.colaborador_id) ?? []), v.lider_id]);
  }
  const empresas = new Map(
    ((empresasRes.data ?? []) as { id: string; nome_fantasia: string }[]).map((e) => [e.id, e.nome_fantasia]),
  );
  const regionais = new Map(
    ((regionaisRes.data ?? []) as { id: string; nome: string }[]).map((r) => [r.id, r.nome]),
  );
  // Quem se divide entre empresas aparece na de maior percentual, como na
  // lista de Colaboradores.
  const alocacoes = new Map(
    ((alocacoesRes.data ?? []) as unknown as AlocacaoLinha[]).map((a) => {
      const item = [...a.itens].sort((x, y) => Number(y.percentual_empresa) - Number(x.percentual_empresa))[0];
      const regional = [...(item?.regionais ?? [])].sort(
        (x, y) => Number(y.percentual_regional) - Number(x.percentual_regional),
      )[0];
      return [
        a.colaborador_id,
        {
          empresa: item ? (empresas.get(item.empresa_id) ?? null) : null,
          regional: item?.usa_rateio_empresa ? "Hub" : regional ? (regionais.get(regional.regional_id) ?? null) : null,
        },
      ];
    }),
  );

  const pessoas: PessoaOrg[] = colaboradores.map((c) => ({
    id: c.id,
    nome: c.nome,
    funcao: c.funcao,
    // Grafia antiga ("CRIACAO") vira a da lista (decisão 330) só na tela: o
    // cadastro não é reescrito. A área fora da lista aparece como está.
    area: areaDaLista(c.area) ?? (c.area?.trim() || null),
    empresa: alocacoes.get(c.id)?.empresa ?? null,
    regional: alocacoes.get(c.id)?.regional ?? null,
    fotoUrl: urlDaFotoDoColaborador(c.id, c.foto_path),
    nivel: c.nivel?.codigo ?? null,
    lideres: lideresAtivos(c.lider_id, vinculos.get(c.id) ?? [], colaboradorPorLogin),
  }));

  return <Organograma pessoas={pessoas} />;
}
