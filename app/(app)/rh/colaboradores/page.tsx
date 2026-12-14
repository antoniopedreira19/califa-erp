import Link from "next/link";
import { redirect } from "next/navigation";
import { Users, Plus, UserPlus, GraduationCap } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/empty-state";
import {
  ColaboradoresList,
  type ColaboradorRow,
  type EmpresaOpcao,
  type RegionalOpcao,
} from "./colaboradores-list";
import { avaliarPendencias } from "@/lib/rh/pendencias";
import { avaliarPeriodoExperiencia } from "@/lib/rh/periodo-experiencia";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";

export const dynamic = "force-dynamic";

const NOMES_MES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function competenciaAnterior(ano: number, mes: number): { ano: number; mes: number } {
  if (mes === 1) return { ano: ano - 1, mes: 12 };
  return { ano, mes: mes - 1 };
}

function janelaDoMes(ano: number, mes: number): { inicio: string; fim: string } {
  const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const ultimoDia = new Date(ano, mes, 0).getDate();
  const fim = `${ano}-${String(mes).padStart(2, "0")}-${String(ultimoDia).padStart(2, "0")}`;
  return { inicio, fim };
}

export default async function ColaboradoresPage() {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "rh" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_rh");
  }

  const supabase = createClient();

  const agora = new Date();
  const anoAtual = agora.getFullYear();
  const mesAtual = agora.getMonth() + 1;
  const diaAtual = agora.getDate();
  const hojeISO = `${anoAtual}-${String(mesAtual).padStart(2, "0")}-${String(diaAtual).padStart(2, "0")}`;
  const prev = competenciaAnterior(anoAtual, mesAtual);

  const jAtual = janelaDoMes(anoAtual, mesAtual);
  const jPrev = janelaDoMes(prev.ano, prev.mes);

  // Colaboradores + salários vigentes + alocações vigentes em paralelo —
  // docs/PERFORMANCE.md §B. Salário e alocação vigentes vêm separadamente
  // pra não gerar embed pesado e pra permitir filtrar `data_fim is null`
  // cirurgicamente.
  //
  // KPIs (ativos/admissões/demissões) são calculados no client a partir do
  // conjunto JÁ FILTRADO — assim os cards reagem aos filtros aplicados em
  // tela. O servidor só retorna a janela do mês atual e do anterior pra
  // delimitar o cálculo.
  //
  // Modelo multi-empresa (2026-10-28): a alocação vigente agora é um pacote
  // com N itens em colaboradores_alocacoes_itens. Buscamos:
  //   1) pacotes vigentes (data_fim IS NULL) → ids + colaborador_id
  //   2) itens desses pacotes → empresa_id, percentual, usa_rateio
  //   3) regionais primárias dos itens → regional_id, percentual
  // As 3 queries de alocação rodam sequencialmente (cada uma depende dos
  // IDs anteriores). As demais queries continuam em Promise.all.
  const [
    colaboradoresRes,
    salariosVigentesRes,
    pacotesVigentesRes,
    empresasRes,
    regionaisRes,
    niveisRes,
  ] = await Promise.all([
    supabase
      .from("colaboradores")
      .select(
        "id, nome, tipo_contratacao, funcao, status, data_admissao, data_encerramento, cpf, cnpj, email, telefone, nivel_id, data_nascimento, area, banco_codigo, agencia, conta, conta_dv, tipo_conta, pix_chave, tamanho_camiseta, user_id, perfil_completado_em, localizacao, genero_identidade, possui_filhos, nivel:niveis(id, codigo)",
      )
      .eq("tenant_id", session.activeTenant.id)
      .order("nome", { ascending: true }),
    supabase
      .from("colaboradores_salarios")
      .select("colaborador_id, valor")
      .eq("tenant_id", session.activeTenant.id)
      .is("data_fim", null),
    // Pacotes vigentes: apenas id + colaborador_id para lookup.
    // Itens e regionais são buscados sequencialmente depois (dependem
    // dos pacote IDs).
    supabase
      .from("colaboradores_alocacoes")
      .select("id, colaborador_id")
      .eq("tenant_id", session.activeTenant.id)
      .is("data_fim", null),
    supabase
      .from("empresas")
      .select("id, nome_fantasia")
      .eq("tenant_id", session.activeTenant.id)
      .order("nome_fantasia", { ascending: true }),
    supabase
      .from("regionais")
      .select("id, nome, empresa_id")
      .eq("tenant_id", session.activeTenant.id)
      .order("nome", { ascending: true }),
    supabase
      .from("niveis")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true),
  ]);

  if (colaboradoresRes.error) {
    console.error("[rh.colaboradores.page]", colaboradoresRes.error.message);
  }
  if (pacotesVigentesRes.error) {
    console.error("[rh.colaboradores.lista.pacotes]", pacotesVigentesRes.error.message);
  }

  // Mapa colaborador → salário vigente (BRL number).
  const salarioPorColaborador = new Map<string, number>();
  for (const s of (salariosVigentesRes.data ?? []) as {
    colaborador_id: string;
    valor: string | number;
  }[]) {
    salarioPorColaborador.set(s.colaborador_id, Number(s.valor));
  }

  // Mapas de lookup pra resolver empresa/regional das alocações.
  const empresaNomePorId = new Map<string, string>();
  for (const e of (empresasRes.data ?? []) as {
    id: string;
    nome_fantasia: string;
  }[]) {
    empresaNomePorId.set(e.id, e.nome_fantasia);
  }
  const regionalNomePorId = new Map<string, string>();
  for (const r of (regionaisRes.data ?? []) as {
    id: string;
    nome: string;
    empresa_id: string;
  }[]) {
    regionalNomePorId.set(r.id, r.nome);
  }

  // Queries sequenciais pra resolver itens e regionais da alocação multi-empresa.
  // Dependem dos pacote IDs obtidos acima.
  const pacoteIds = (pacotesVigentesRes.data ?? []).map((p) => p.id);
  const pacoteColabMap = new Map<string, string>(
    (pacotesVigentesRes.data ?? []).map((p) => [p.id, p.colaborador_id]),
  );

  const [itensAlocRes, regionaisItemRes] = await (async () => {
    if (pacoteIds.length === 0) return [{ data: [] }, { data: [] }];
    const itensRes = await supabase
      .from("colaboradores_alocacoes_itens")
      .select("id, alocacao_id, empresa_id, percentual_empresa, usa_rateio_empresa")
      .in("alocacao_id", pacoteIds)
      .eq("tenant_id", session.activeTenant.id)
      .order("percentual_empresa", { ascending: false });
    const itemIds = (itensRes.data ?? []).map((i) => i.id);
    if (itemIds.length === 0) return [itensRes, { data: [] }];
    const regRes = await supabase
      .from("colaboradores_alocacoes_itens_regionais")
      .select("alocacao_item_id, regional_id, percentual_regional")
      .in("alocacao_item_id", itemIds)
      .eq("tenant_id", session.activeTenant.id)
      .order("percentual_regional", { ascending: false });
    return [itensRes, regRes];
  })();

  // Por item_id: primeira regional (maior %)
  const regionalPorItem = new Map<string, string>();
  for (const r of (regionaisItemRes.data ?? []) as {
    alocacao_item_id: string;
    regional_id: string;
    percentual_regional: number;
  }[]) {
    if (!regionalPorItem.has(r.alocacao_item_id)) {
      regionalPorItem.set(r.alocacao_item_id, r.regional_id);
    }
  }

  // Por alocacao_id: lista de itens ordenados por percentual DESC (já vêm assim)
  const itensPorPacote = new Map<
    string,
    Array<{
      id: string;
      empresa_id: string;
      percentual_empresa: number;
      usa_rateio_empresa: boolean;
    }>
  >();
  for (const item of (itensAlocRes.data ?? []) as {
    id: string;
    alocacao_id: string;
    empresa_id: string;
    percentual_empresa: string | number;
    usa_rateio_empresa: boolean;
  }[]) {
    if (!itensPorPacote.has(item.alocacao_id)) {
      itensPorPacote.set(item.alocacao_id, []);
    }
    itensPorPacote.get(item.alocacao_id)!.push({
      id: item.id,
      empresa_id: item.empresa_id,
      percentual_empresa: Number(item.percentual_empresa),
      usa_rateio_empresa: item.usa_rateio_empresa,
    });
  }

  // Monta alocacaoPorColaborador com badge multi-empresa em empresa_nome.
  // empresa_id / regional_id / usa_rateio_empresa vêm do item primário (maior %).
  // empresa_nome: "{Emp1}" se 1 empresa, "{Emp1} + {Emp2}" se 2, "{Emp1} + N" se 3+.
  const alocacaoPorColaborador = new Map<
    string,
    {
      empresa_id: string;
      empresa_nome: string;
      regional_id: string | null;
      regional_nome: string | null;
      usa_rateio_empresa: boolean;
    }
  >();
  for (const [pacoteId, colaboradorId] of pacoteColabMap) {
    const itens = itensPorPacote.get(pacoteId);
    if (!itens || itens.length === 0) continue;
    const primario = itens[0];
    const empresaNomePrimario = empresaNomePorId.get(primario.empresa_id);
    if (!empresaNomePrimario) continue;

    // Badge de empresa: resumo compacto multi-empresa
    let empresaBadge: string;
    if (itens.length === 1) {
      empresaBadge = empresaNomePrimario;
    } else if (itens.length === 2) {
      const segundoNome = empresaNomePorId.get(itens[1].empresa_id) ?? itens[1].empresa_id;
      empresaBadge = `${empresaNomePrimario} + ${segundoNome}`;
    } else {
      empresaBadge = `${empresaNomePrimario} + ${itens.length - 1}`;
    }

    const regionalId = regionalPorItem.get(primario.id) ?? null;
    alocacaoPorColaborador.set(colaboradorId, {
      empresa_id: primario.empresa_id,
      empresa_nome: empresaBadge,
      regional_id: regionalId,
      regional_nome: regionalId ? regionalNomePorId.get(regionalId) ?? null : null,
      usa_rateio_empresa: primario.usa_rateio_empresa,
    });
  }

  const linhas: ColaboradorRow[] = ((colaboradoresRes.data ?? []) as any[]).map(
    (c) => {
      const aloc = alocacaoPorColaborador.get(c.id);
      const pendencia = avaliarPendencias({
        colaborador: {
          tipo_contratacao: c.tipo_contratacao,
          cpf: c.cpf,
          cnpj: c.cnpj,
          email: c.email,
          telefone: c.telefone,
          nivel_id: c.nivel_id,
          data_nascimento: c.data_nascimento,
          area: c.area,
          banco_codigo: c.banco_codigo,
          agencia: c.agencia,
          conta: c.conta,
          conta_dv: c.conta_dv,
          tipo_conta: c.tipo_conta,
          pix_chave: c.pix_chave,
        },
        temSalarioVigente: salarioPorColaborador.has(c.id),
        temAlocacaoVigente: alocacaoPorColaborador.has(c.id),
      });
      const experiencia =
        c.status === "ativo"
          ? avaliarPeriodoExperiencia(c.tipo_contratacao, c.data_admissao, hojeISO)
          : null;
      return {
        id: c.id,
        nome: c.nome,
        tipo_contratacao: c.tipo_contratacao,
        funcao: c.funcao,
        status: c.status,
        data_admissao: c.data_admissao,
        data_encerramento: c.data_encerramento,
        experiencia,
        nivel_codigo: c.nivel?.codigo ?? null,
        salario_vigente: salarioPorColaborador.get(c.id) ?? null,
        empresa_id: aloc?.empresa_id ?? null,
        empresa_nome: aloc?.empresa_nome ?? null,
        regional_id: aloc?.regional_id ?? null,
        regional_nome: aloc?.regional_nome ?? null,
        usa_rateio_empresa: aloc?.usa_rateio_empresa ?? false,
        localizacao: c.localizacao ?? null,
        genero_identidade: c.genero_identidade ?? null,
        possui_filhos: c.possui_filhos ?? null,
        pendencia_nivel: pendencia.nivel,
        pendencia_total: pendencia.total,
        pendencia_criticas: pendencia.criticas,
        pendencia_parciais: pendencia.parciais,
        tem_acesso: !!c.user_id,
        perfil_completado: !!c.perfil_completado_em,
        cpf: c.cpf ?? null,
        cnpj: c.cnpj ?? null,
        email: c.email ?? null,
        telefone: c.telefone ?? null,
        data_nascimento: c.data_nascimento ?? null,
        area: c.area ?? null,
        banco_codigo: c.banco_codigo ?? null,
        agencia: c.agencia ?? null,
        conta: c.conta ?? null,
        conta_dv: c.conta_dv ?? null,
        tipo_conta: c.tipo_conta ?? null,
        pix_chave: c.pix_chave ?? null,
        tamanho_camiseta: c.tamanho_camiseta ?? null,
      };
    },
  );

  // Opções pros filtros de empresa e regional. Empresas vêm da tabela real
  // pra cobrir também as que não têm ninguém alocado (raro, mas correto).
  const empresasOpcoes: EmpresaOpcao[] = ((empresasRes.data ?? []) as {
    id: string;
    nome_fantasia: string;
  }[]).map((e) => ({ id: e.id, nome: e.nome_fantasia }));

  const regionaisOpcoes: RegionalOpcao[] = ((regionaisRes.data ?? []) as {
    id: string;
    nome: string;
    empresa_id: string;
  }[]).map((r) => ({ id: r.id, nome: r.nome, empresa_id: r.empresa_id }));

  const niveisAtivosCount = niveisRes.count ?? 0;

  const nomeMesAnterior = `${NOMES_MES[prev.mes - 1].slice(0, 3)}/${prev.ano}`;

  // Com dados: o PageHeader (com o botão de exportar à esquerda de Níveis)
  // é renderizado pelo client junto com as KPIs/filtros, porque depende do
  // estado do filtro atual. O ramo "sem dados" mantém o PageHeader
  // simples aqui no servidor pra evitar um client bundle inútil.
  if (linhas.length === 0) {
    return (
      <div className="space-y-6">
        <BotaoVoltar reserva="/rh" />
        <PageHeader
          title="Colaboradores"
          description="Quadro atual da agência, valor total da folha e alocação por empresa e regional. Clique em um colaborador para ver o detalhe."
          icon={Users}
          topActions={
            <>
              <Link
                href="/rh/colaboradores/niveis"
                prefetch={false}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-[13px] font-semibold text-foreground shadow-sm hover:border-california-red/30 hover:text-california-red transition-all"
              >
                <GraduationCap className="h-3.5 w-3.5" />
                Níveis
                {niveisAtivosCount > 0 && (
                  <span className="text-xs font-medium text-muted-foreground">
                    ({niveisAtivosCount})
                  </span>
                )}
              </Link>
              <Link
                href="/rh/colaboradores/novo"
                prefetch={false}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-california-red px-3.5 text-[13px] font-semibold text-white shadow-sm hover:bg-california-red-hover hover:shadow-brand transition-all"
              >
                <Plus className="h-3.5 w-3.5" />
                Novo colaborador
              </Link>
            </>
          }
        />
        <EmptyState
          icon={UserPlus}
          title="Nenhum colaborador cadastrado ainda"
          description="Cadastre o primeiro colaborador para começar a alimentar o quadro da agência."
          action={
            <Link
              href="/rh/colaboradores/novo"
              prefetch={false}
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-5 py-2.5 text-sm font-semibold text-white hover:bg-california-red-hover transition-colors"
            >
              <Plus className="h-4 w-4" />
              Cadastrar colaborador
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <BotaoVoltar reserva="/rh" />
      <ColaboradoresList
        colaboradores={linhas}
        empresasOpcoes={empresasOpcoes}
        regionaisOpcoes={regionaisOpcoes}
        janelaMesAtual={jAtual}
        janelaMesAnterior={jPrev}
        nomeMesAnterior={nomeMesAnterior}
        niveisAtivosCount={niveisAtivosCount}
      />
    </div>
  );
}

