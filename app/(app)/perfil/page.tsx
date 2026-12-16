import { requireSession } from "@/lib/auth/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import type {
  Colaborador,
  ColaboradorDocumento,
  ColaboradorFeriasPeriodo,
  ColaboradorFeriasLancamento,
  Nivel,
  AppRole,
} from "@/lib/types";
import { carregarAcessoColaborador } from "@/lib/auth/acesso-colaborador";
import {
  resumoBeneficiosDoColaborador,
  listarBeneficiosDisponiveisParaSolicitacao,
  listarDependentesDoColaborador,
} from "@/lib/queries/beneficios";
import { listarSolicitacoesDoColaborador } from "@/lib/queries/solicitacao-beneficio";
import { HeroPerfil } from "./hero-perfil";
import { CardDadosPessoais } from "./card-dados-pessoais";
import { CardDadosBancarios } from "./card-dados-bancarios";
import { CardAcessoUsuario } from "./card-acesso-usuario";
import { CardBeneficios } from "./card-beneficios";
import { QuadroNf } from "./_components/quadro-nf";
import { CardDocumentos } from "./card-documentos";
import { CardMinhasFerias } from "./card-minhas-ferias";
import { CardMinhaEquipe } from "./card-minha-equipe";
import { BotaoEditarPerfilCompleto } from "./botao-editar-perfil-completo";
import { urlDaFotoDePerfil } from "@/lib/perfil/foto-de-perfil";
import type { LinhaDoQuadroNf } from "@/lib/types";
import { escopoDaLinhaDaFolha } from "@/lib/nf/escopo-da-folha";

export const dynamic = "force-dynamic";
// A IA lê cada NF no envio, antes de guardar (decisão 322).
export const maxDuration = 60;

export default async function PerfilPage() {
  const session = await requireSession();
  const supabase = createClient();

  // Carrega colab vinculado ao usuário logado. Pode ser null pra admin/rh
  // que ainda não tem cadastro de colaborador — mostramos uma versão
  // enxuta do perfil só com o hero + acesso ao sistema.
  const { data: colabData } = await supabase
    .from("colaboradores")
    .select(
      "*, nivel:niveis(id, codigo, descricao), lider:profiles!lider_id(id, nome)",
    )
    .eq("user_id", session.profile.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  const colab = colabData as unknown as
    | (Colaborador & {
        nivel: Pick<Nivel, "id" | "codigo" | "descricao"> | null;
        lider: { id: string; nome: string } | null;
      })
    | null;

  // Dados de acesso (auth.users) só precisam de service client.
  const acesso = await carregarAcessoColaborador(session.profile.id);

  // "Minha equipe" (ex-página /equipe): só aparece pra quem é líder de ao
  // menos 1 colaborador. Checagem roda pros dois branches (colab + enxuto)
  // porque admin/rh sem colab próprio ainda pode ser líder de alguém.
  // Busca os IDs direto da `vw_equipe_do_lider` (filtrada por auth.uid())
  // pra conseguir filtrar `colaboradores_ferias_lancamentos` explicitamente
  // — a RLS daquela tabela libera tudo do tenant pra admin/rh e vazaria.
  const { data: lideradosData } = await supabase
    .from("vw_equipe_do_lider")
    .select("colaborador_id");
  const lideradoIds = (lideradosData ?? []).map(
    (l: { colaborador_id: string }) => l.colaborador_id,
  );
  const souLider = lideradoIds.length > 0;

  // Branch: usuário SEM colaborador vinculado — perfil enxuto.
  if (!colab) {
    // Se é líder, mesmo sem colab próprio, mostramos o card no lado direito.
    const aguardandoVoce = souLider
      ? (
          await supabase
            .from("colaboradores_ferias_lancamentos")
            .select("id", { count: "exact", head: true })
            .in("colaborador_id", lideradoIds)
            .eq("status", "aguardando_gestor")
        ).count ?? 0
      : 0;
    const liderados = lideradoIds.length;

    return (
      <div className="space-y-6 max-w-6xl mx-auto">
        <HeroPerfil
          nome={session.profile.nome}
          email={session.profile.email ?? ""}
          role={session.activeRole as AppRole}
          colaboradorEditavel={null}
          fotoUrl={null}
        />

        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
            <h2 className="text-sm font-semibold text-amber-900">
              Seu login ainda não está vinculado a um cadastro de colaborador.
            </h2>
            <p className="mt-2 text-sm text-amber-800">
              Por isso, dados pessoais, bancários, férias e documentos não
              aparecem aqui. Se você acredita que isso é um erro, procure o
              RH para fazer o vínculo.
            </p>
          </div>

          <div className="space-y-5">
            <CardAcessoUsuario
              role={session.activeRole as AppRole}
              statusMembership="ativo"
              lastSignIn={acesso?.last_sign_in_at ?? null}
            />
            {souLider && (
              <CardMinhaEquipe
                liderados={liderados}
                aguardandoVoce={aguardandoVoce}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  // Dados específicos do colaborador — rodam em paralelo quando possível.
  const ehSocio = colab.tipo_contratacao === "socio";
  const service = createServiceClient();

  const hoje = new Date();
  const anoAtual = hoje.getFullYear();
  const mesAtual = hoje.getMonth() + 1;

  const [
    { data: periodosData },
    { data: lancamentosData },
    membershipRes,
    resumoBeneficios,
    solicitacoesBeneficios,
    beneficiosDisponiveis,
    dependentesDoColaborador,
    { data: linhasNfData },
    { data: folhasAprovadasData },
    { data: documentosData },
    aguardandoCountRes,
  ] = await Promise.all([
    ehSocio
      ? Promise.resolve({ data: [] })
      : supabase
          .from("colaboradores_ferias_periodos")
          .select("*")
          .eq("colaborador_id", colab.id)
          .order("numero", { ascending: true }),
    ehSocio
      ? Promise.resolve({ data: [] })
      : supabase
          .from("colaboradores_ferias_lancamentos")
          .select("*")
          .eq("colaborador_id", colab.id)
          .order("data_inicio", { ascending: false }),
    service
      .from("tenant_members")
      .select("role, status")
      .eq("tenant_id", session.activeTenant.id)
      .eq("user_id", session.profile.id)
      .maybeSingle(),
    ehSocio
      ? Promise.resolve(null)
      : resumoBeneficiosDoColaborador({
          tenantId: session.activeTenant.id,
          colaboradorId: colab.id,
          ano: anoAtual,
          mes: mesAtual,
        }),
    // Solicitações de benefício recentes (últimos 30 dias) para o CardBeneficios.
    listarSolicitacoesDoColaborador(
      session.activeTenant.id,
      colab.id,
      { apenasRecentes: true },
    ),
    // Planos ainda não contratados pelo colaborador (passo 1 do wizard).
    ehSocio
      ? Promise.resolve([] as Array<{ id: string; nome: string; operadora: string; tipo: import("@/lib/types").BeneficioTipo }>)
      : listarBeneficiosDisponiveisParaSolicitacao({
          tenantId: session.activeTenant.id,
          colaboradorId: colab.id,
        }),
    // Dependentes cadastrados do colaborador (passo 2 do wizard).
    ehSocio
      ? Promise.resolve([] as import("@/lib/queries/beneficios").DependenteComPlanos[])
      : listarDependentesDoColaborador({
          tenantId: session.activeTenant.id,
          colaboradorId: colab.id,
        }),
    // Quadro de NFs: todas as linhas da view filtradas por colaborador.
    supabase
      .from("vw_nf_pendentes_colaborador")
      .select("*")
      .eq("tenant_id", session.activeTenant.id)
      .eq("colaborador_id", colab.id)
      .order("competencia_ano", { ascending: false })
      .order("competencia_mes", { ascending: false }),
    // Quando cada lançamento foi aprovado: a NF que chega depois é marcada.
    supabase
      .from("folhas_pagamento")
      .select(
        "id, tipo, tipo_folha_ferias, lancamento_ferias_id, decimo_terceiro_linha_id, decimo_terceiro_adiantamento_id, rescisao_id, aprovada_em",
      )
      .eq("tenant_id", session.activeTenant.id)
      .eq("colaborador_id", colab.id)
      .eq("origem", "california")
      .eq("status", "aprovada"),
    // Documentos pessoais (wizard de boas-vindas + edição posterior).
    supabase
      .from("colaboradores_documentos")
      .select("*")
      .eq("tenant_id", session.activeTenant.id)
      .eq("colaborador_id", colab.id)
      .order("uploaded_at", { ascending: false }),
    // Card "Minha equipe" (só renderiza quando `souLider`). Filtro
    // explícito por `colaborador_id IN (lideradoIds)` — a RLS da tabela
    // libera tudo pra admin/rh e vazaria a contagem do tenant todo.
    souLider
      ? supabase
          .from("colaboradores_ferias_lancamentos")
          .select("id", { count: "exact", head: true })
          .in("colaborador_id", lideradoIds)
          .eq("status", "aguardando_gestor")
      : Promise.resolve({ count: 0 }),
  ]);

  const aprovadaEm = new Map<string, string | null>();
  for (const f of folhasAprovadasData ?? []) {
    const escopo = escopoDaLinhaDaFolha(f);
    if (escopo) aprovadaEm.set(`${escopo.escopo_tipo}|${escopo.escopo_id}`, f.aprovada_em);
  }
  const linhasQuadro = ((linhasNfData ?? []) as Omit<LinhaDoQuadroNf, "aprovada_em">[]).map(
    (l): LinhaDoQuadroNf => ({ ...l, aprovada_em: aprovadaEm.get(`${l.escopo_tipo}|${l.escopo_id}`) ?? null }),
  );

  const periodos = (periodosData ?? []) as ColaboradorFeriasPeriodo[];
  const lancamentos = (lancamentosData ?? []) as ColaboradorFeriasLancamento[];

  const membership = membershipRes.data as
    | { role: AppRole; status: "ativo" | "inativo" }
    | null;
  const roleReal = membership?.role ?? (session.activeRole as AppRole);
  const statusMembership = membership?.status ?? "ativo";

  const nLiderados = lideradoIds.length;
  const nAguardando = aguardandoCountRes.count ?? 0;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <HeroPerfil
        nome={colab.nome}
        email={colab.email ?? session.profile.email ?? ""}
        role={roleReal}
        tipoContratacao={colab.tipo_contratacao}
        funcao={colab.funcao}
        dataAdmissao={colab.data_admissao}
        fotoUrl={urlDaFotoDePerfil(colab.foto_path)}
        colaboradorEditavel={{
          id: colab.id,
          tenant_id: colab.tenant_id,
          telefone: colab.telefone,
          email_pessoal: colab.email_pessoal,
          cep: colab.cep,
          logradouro: colab.logradouro,
          numero: colab.numero,
          complemento: colab.complemento,
          bairro: colab.bairro,
          cidade: colab.cidade,
          uf: colab.uf,
          banco_codigo: colab.banco_codigo,
          banco_nome: colab.banco_nome,
          agencia: colab.agencia,
          agencia_dv: colab.agencia_dv,
          conta: colab.conta,
          conta_dv: colab.conta_dv,
          tipo_conta: colab.tipo_conta,
          pix_tipo: colab.pix_tipo,
          pix_chave: colab.pix_chave,
        }}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        {/* Coluna principal (esquerda) */}
        <div className="space-y-5 min-w-0">
          <CardDadosPessoais colaborador={colab} />
          <CardDadosBancarios colaborador={colab} />
          <QuadroNf
            colaboradorId={colab.id}
            tipoContratacao={colab.tipo_contratacao}
            linhas={linhasQuadro}
            alocacaoResumo={null}
          />
          {!ehSocio && (
            <CardMinhasFerias
              periodos={periodos}
              lancamentos={lancamentos}
              tipoContratacao={colab.tipo_contratacao}
            />
          )}
          <CardBeneficios
            resumo={resumoBeneficios}
            solicitacoes={solicitacoesBeneficios}
            beneficiosDisponiveis={beneficiosDisponiveis}
            dependentesExistentes={dependentesDoColaborador.map((d) => ({
              id: d.id,
              nome: d.nome,
              parentesco: d.parentesco,
              data_nascimento: d.data_nascimento,
              ativo: d.ativo,
              data_fim: d.data_fim,
              planos_incluidos_ids: d.planos_incluidos.map((p) => p.vinculo_id),
            }))}
            colaboradorNome={colab.nome}
            colaboradorId={colab.id}
          />
        </div>

        {/* Coluna lateral (direita, 320px fixo em desktop) */}
        <div className="space-y-5">
          <CardAcessoUsuario
            role={roleReal}
            statusMembership={statusMembership}
            lastSignIn={acesso?.last_sign_in_at ?? null}
          />
          {souLider && (
            <CardMinhaEquipe
              liderados={nLiderados}
              aguardandoVoce={nAguardando}
            />
          )}
          {colab.tipo_contratacao !== "socio" && (
            <CardDocumentos
              colaboradorId={colab.id}
              tenantId={session.activeTenant.id}
              tipoContratacao={colab.tipo_contratacao}
              documentos={(documentosData ?? []) as ColaboradorDocumento[]}
            />
          )}
          {colab.tipo_contratacao !== "socio" && (
            <div className="rounded-2xl border border-border bg-white p-5 shadow-soft">
              <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-foreground mb-3">
                Perfil completo
              </h3>
              <p className="text-[11px] text-muted-foreground mb-3">
                {colab.perfil_completado_em
                  ? "Seus dados pessoais, documentos e preferências."
                  : "Você ainda não completou seu perfil — abra pra terminar."}
              </p>
              <BotaoEditarPerfilCompleto />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
