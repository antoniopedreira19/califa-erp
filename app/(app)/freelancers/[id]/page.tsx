import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Mail,
  MapPin,
  CreditCard,
  Building2,
  Heart,
  FileText,
  Plus,
  User,
  Contact,
  ArrowLeftRight,
} from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type {
  AppRole,
  Freelancer,
  FreelancerCargo,
  FreelancerContrato,
  TipoContaBancariaFornecedor,
} from "@/lib/types";
import { pode } from "@/lib/permissoes";
import { carregarAcessoColaborador } from "@/lib/auth/acesso-colaborador";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { CardAcessoFreelancer } from "./card-acesso";
import { HeroFreelancer } from "../_components/hero-freelancer";
import { AbasPerfil } from "../_components/abas-perfil";
import { BlocoInfo, Linha } from "../_components/bloco-info";
import { ContratoCard } from "../contratos/_components/contrato-card";
import { HistoricoContratoTimeline } from "../_components/historico-contrato-timeline";
import { NovaSolicitacaoDialog } from "../solicitacoes/_components/nova-solicitacao-dialog";
import {
  TransferirResponsavelDialog,
  type ResponsavelOption,
} from "../_components/transferir-responsavel-dialog";
import type { JobItem } from "../_components/job-picker";
import { formatCnpj, formatCep, formatCpf, formatDate, formatTelefone, initials } from "@/lib/utils";
import { PIX_TIPOS, chavePixLegivel } from "@/lib/pix";
import { jobsProPickerDeFreelancer } from "@/lib/data/jobs-pro-picker-de-freelancer";

const ROLES_RESPONSAVEL: AppRole[] = [
  "administrador",
  "rh",
  "financeiro",
  "gerente_producao",
  "produtor",
];

const TIPO_CONTA_ROTULO: Record<TipoContaBancariaFornecedor, string> = {
  corrente: "Conta corrente",
  poupanca: "Conta poupança",
  pagamento: "Conta de pagamento",
};

export const dynamic = "force-dynamic";

const PODE_EDITAR = new Set(["administrador", "rh", "financeiro"]);

export default async function FreelancerPerfilPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { aba?: string };
}) {
  const session = await requireSession();
  const supabase = createClient();

  const abaInicial: "dados" | "contratos" | "historico" =
    searchParams.aba === "contratos" || searchParams.aba === "historico"
      ? searchParams.aba
      : "dados";

  const [freelancerRes, contratosRes, historicoRes, jobsCarregados, cargosRes] =
    await Promise.all([
      supabase
        .from("freelancers")
        .select("*")
        .eq("id", params.id)
        .eq("tenant_id", session.activeTenant.id)
        .maybeSingle(),
      // Sem embed de job/job_interno — lookup separado abaixo. O embed
      // polimórfico via PostgREST esbarra em cache de schema stale com
      // frequência (29/10/2026 travou a lista inteira de /solicitacoes).
      supabase
        .from("freelancer_contratos")
        .select("*")
        .eq("freelancer_id", params.id)
        .eq("tenant_id", session.activeTenant.id)
        .order("data_inicio", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("freelancer_contrato_historico")
        .select(
          "*, autor:profiles!alterado_por(nome), contrato:freelancer_contratos!contrato_id(nome_job, freelancer_id)",
        )
        .eq("tenant_id", session.activeTenant.id)
        .order("alterado_em", { ascending: false })
        .limit(200),
      jobsProPickerDeFreelancer(supabase, session.activeTenant.id),
      supabase
        .from("freelancer_cargos")
        .select("*")
        .eq("tenant_id", session.activeTenant.id)
        .eq("ativo", true)
        .order("nome", { ascending: true })
        .returns<FreelancerCargo[]>(),
    ]);

  const freelancer = freelancerRes.data as Freelancer | null;

  if (freelancerRes.error) {
    console.error("[freelancer.perfil]", freelancerRes.error.message);
  }
  if (!freelancer) {
    notFound();
  }

  // Lookup dos jobs (produção + internos) referenciados pelos contratos deste
  // freelancer. Query separada em vez de embed PostgREST.
  const contratosBrutos = (contratosRes.data ?? []) as any[];
  const jobIdsRef = Array.from(
    new Set(
      contratosBrutos
        .map((c) => c.job_id as string | null)
        .filter((id): id is string => !!id),
    ),
  );
  const jobInternoIdsRef = Array.from(
    new Set(
      contratosBrutos
        .map((c) => c.job_interno_id as string | null)
        .filter((id): id is string => !!id),
    ),
  );
  const [jobsLookupRes, jobsInternosLookupRes] = await Promise.all([
    jobIdsRef.length > 0
      ? supabase
          .from("jobs")
          .select("id, codigo, nome")
          .in("id", jobIdsRef)
      : Promise.resolve({ data: [] as any[], error: null }),
    jobInternoIdsRef.length > 0
      ? supabase
          .from("freelancer_jobs_internos")
          .select("id, nome")
          .in("id", jobInternoIdsRef)
      : Promise.resolve({ data: [] as any[], error: null }),
  ]);
  const jobsMapPerfil = new Map<string, { codigo: string; nome: string }>();
  for (const j of (jobsLookupRes.data ?? []) as any[]) {
    jobsMapPerfil.set(j.id, { codigo: j.codigo, nome: j.nome });
  }
  const jobsInternosMapPerfil = new Map<string, { nome: string }>();
  for (const j of (jobsInternosLookupRes.data ?? []) as any[]) {
    jobsInternosMapPerfil.set(j.id, { nome: j.nome });
  }

  const contratos = contratosBrutos.map((c) => {
    const jobProd = c.job_id ? jobsMapPerfil.get(c.job_id) : null;
    const jobInt = c.job_interno_id
      ? jobsInternosMapPerfil.get(c.job_interno_id)
      : null;
    return {
      ...(c as FreelancerContrato),
      // COALESCE: produção OU interno. Nunca os dois (CHECK no banco).
      // Internos não têm código.
      job_codigo: jobProd?.codigo ?? null,
      job_nome: jobProd?.nome ?? jobInt?.nome ?? null,
    };
  });

  // Filtra histórico só dos contratos deste freelancer (RLS já restringiu
  // por tenant). Nome do autor e do job vêm no join.
  const idsDosContratos = new Set(contratos.map((c) => c.id));
  const historico = ((historicoRes.data ?? []) as any[])
    .filter((h) => idsDosContratos.has(h.contrato_id))
    .map((h) => ({
      id: h.id as string,
      tenant_id: h.tenant_id as string,
      contrato_id: h.contrato_id as string,
      campo: h.campo as string,
      valor_anterior: h.valor_anterior as string | null,
      valor_novo: h.valor_novo as string | null,
      alterado_por: h.alterado_por as string | null,
      alterado_em: h.alterado_em as string,
      alterado_por_nome: h.autor?.nome ?? null,
      contrato_nome_job: h.contrato?.nome_job ?? null,
    }));

  // Agrupa histórico por contrato pra passar ao card
  const historicoPorContrato = new Map<
    string,
    typeof historico
  >();
  for (const h of historico) {
    const arr = historicoPorContrato.get(h.contrato_id) ?? [];
    arr.push(h);
    historicoPorContrato.set(h.contrato_id, arr);
  }

  // Quem aprovou cada contrato — vem da solicitação que originou o contrato.
  // Contratos legados (origem_sistema='ag_california_rh') não têm solicitação
  // no ERP, então ficam sem aprovador — nada a mostrar nesses casos.
  const aprovadorPorContratoId: Record<string, string> = {};
  if (contratos.length > 0) {
    const { data: solicRows } = await supabase
      .from("freelancer_solicitacoes")
      .select("contrato_id, aprovado_por")
      .in(
        "contrato_id",
        contratos.map((c) => c.id),
      )
      .not("aprovado_por", "is", null);
    for (const row of (solicRows ?? []) as Array<{
      contrato_id: string | null;
      aprovado_por: string | null;
    }>) {
      if (row.contrato_id && row.aprovado_por) {
        aprovadorPorContratoId[row.contrato_id] = row.aprovado_por;
      }
    }
  }

  // Resolve nomes dos profiles pra mostrar quem solicitou distrato + o
  // responsável de cada contrato + quem aprovou cada contrato. O
  // "responsável do freela" é o responsável do contrato vigente — não
  // existe dono-da-pessoa separado.
  const profileIds = new Set<string>();
  for (const c of contratos) {
    if (c.responsavel_id) profileIds.add(c.responsavel_id);
    if (c.distrato_solicitado_por) profileIds.add(c.distrato_solicitado_por);
  }
  for (const uid of Object.values(aprovadorPorContratoId)) {
    profileIds.add(uid);
  }
  let gpNomesPorId: Record<string, string> = {};
  let gpEmailsPorId: Record<string, string> = {};
  if (profileIds.size > 0) {
    const profilesRes = await supabase
      .from("profiles")
      .select("id, nome, email")
      .in("id", Array.from(profileIds));
    if (profilesRes.data) {
      for (const p of profilesRes.data as Array<{
        id: string;
        nome: string;
        email: string | null;
      }>) {
        gpNomesPorId[p.id] = p.nome;
        if (p.email) gpEmailsPorId[p.id] = p.email;
      }
    }
  }

  // Define o contrato "atual" (único): o primeiro que está vigente hoje.
  const hojeISO = new Date().toISOString().slice(0, 10);
  const contratoAtualObj = contratos.find(
    (c) =>
      c.status_real &&
      c.data_inicio !== null &&
      c.data_inicio <= hojeISO &&
      (c.data_termino === null || c.data_termino >= hojeISO),
  );
  const idAtual = contratoAtualObj?.id;
  const heroContratoAtual = contratoAtualObj
    ? {
        valor: contratoAtualObj.valor,
        tipo: contratoAtualObj.tipo,
        data_inicio: contratoAtualObj.data_inicio,
        data_termino: contratoAtualObj.data_termino,
        cidade: contratoAtualObj.cidade,
        cargo: contratoAtualObj.cargo,
        responsavel_nome: contratoAtualObj.responsavel_id
          ? (gpNomesPorId[contratoAtualObj.responsavel_id] ?? null)
          : null,
        status_real: contratoAtualObj.status_real,
      }
    : null;

  // Ordenação: atual > agendado (status_real + inicio no futuro) > encerrados
  const prioridade = (c: FreelancerContrato) => {
    if (c.id === idAtual) return 0;
    if (c.status_real && c.data_inicio && c.data_inicio > hojeISO) return 1;
    return 2;
  };
  const contratosOrdenados = [...contratos].sort((a, b) => {
    const pa = prioridade(a);
    const pb = prioridade(b);
    if (pa !== pb) return pa - pb;
    // Dentro da mesma prioridade: por data_inicio desc (nulls last)
    const da = a.data_inicio ?? "";
    const db = b.data_inicio ?? "";
    return db.localeCompare(da);
  });

  const podeEditar = PODE_EDITAR.has(session.activeRole);
  const isRh = podeEditar; // administrador/rh/financeiro

  // Transferir responsável: admin + rh + financeiro.
  const podeTransferirResp =
    session.activeRole === "administrador" ||
    session.activeRole === "rh" ||
    session.activeRole === "financeiro";

  const responsaveisDisponiveis: ResponsavelOption[] = [];
  if (podeTransferirResp) {
    // Query em duas etapas (sem embed PostgREST): a FK de tenant_members.user_id
    // aponta pra auth.users, nao pra profiles — profiles!inner retorna vazio.
    const { data: membros } = await supabase
      .from("tenant_members")
      .select("user_id")
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "ativo")
      .in("role", ROLES_RESPONSAVEL);
    const userIds = Array.from(
      new Set(
        ((membros ?? []) as Array<{ user_id: string }>).map((m) => m.user_id),
      ),
    );
    if (userIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, nome")
        .in("id", userIds)
        .eq("ativo", true)
        .order("nome", { ascending: true });
      for (const p of ((profiles ?? []) as Array<{
        id: string;
        nome: string;
      }>)) {
        responsaveisDisponiveis.push({ id: p.id, nome: p.nome });
      }
    }
  }

  // Responsável do freela = responsável do contrato vigente. Sem contrato
  // vigente, não existe responsável atual (o histórico fica nos contratos
  // encerrados).
  const responsavelAtualId = contratoAtualObj?.responsavel_id ?? null;
  const responsavelNome = responsavelAtualId
    ? (gpNomesPorId[responsavelAtualId] ?? null)
    : null;
  const responsavelEmail = responsavelAtualId
    ? (gpEmailsPorId[responsavelAtualId] ?? null)
    : null;

  const jobsNovaSolic: JobItem[] = jobsCarregados;
  const cargosNovaSolic = cargosRes.data ?? [];

  // Card "Acesso ao sistema" — só admin/rh. Quando o freela já tem user_id,
  // puxa dados do auth.users (invited_at, last_sign_in_at, email_confirmed_at)
  // e o nome do profile pra mostrar quem é o usuário vinculado.
  const podeVerAcesso = pode(session.activeRole, "freelancers.acessos.editar");
  let acessoFreela: Awaited<ReturnType<typeof carregarAcessoColaborador>> = null;
  let profileNomeFreela: string | null = null;
  if (podeVerAcesso && freelancer.user_id) {
    const [acessoRes, profileRes] = await Promise.all([
      carregarAcessoColaborador(freelancer.user_id),
      supabase
        .from("profiles")
        .select("nome")
        .eq("id", freelancer.user_id)
        .maybeSingle(),
    ]);
    acessoFreela = acessoRes;
    profileNomeFreela =
      (profileRes.data as { nome: string } | null)?.nome ?? null;
  }

  const botaoSolicitarContrato = (
    <NovaSolicitacaoDialog
      jobs={jobsNovaSolic}
      cargos={cargosNovaSolic}
      freelancer={{
        id: freelancer.id,
        nome: freelancer.nome_social,
        cpf: freelancer.cpf,
      }}
      trigger={
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-lg bg-california-red px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-california-red-hover transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          Solicitar novo contrato
        </button>
      }
    />
  );

  // "Efetivar como colaborador": só pra admin/rh (os únicos que podem
  // cadastrar colaborador em /rh/colaboradores) E só se existe contrato
  // vigente de freela (pessoa trabalhando agora). Encerramento acontece ao
  // salvar o colaborador — a página /rh/colaboradores/novo faz o resto.
  const podeEfetivar =
    (session.activeRole === "administrador" || session.activeRole === "rh") &&
    contratoAtualObj != null;
  const botaoEfetivar = podeEfetivar ? (
    <Link
      href={`/rh/colaboradores/novo?from_freelancer=${freelancer.id}`}
      prefetch={false}
      className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25 hover:border-emerald-400 transition-all"
    >
      <ArrowLeftRight className="h-3.5 w-3.5" />
      Efetivar como colaborador
    </Link>
  ) : null;

  const abaContratos = (() => {
    if (contratosOrdenados.length === 0) {
      return (
        <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-10 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-muted/50">
            <FileText className="h-5 w-5 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">
            Nenhum contrato ainda
          </p>
          <p className="mt-1 text-xs text-muted-foreground max-w-sm mx-auto">
            Freelancers precisam ter contrato pra registrar valor, cargo e
            período de trabalho em um job.
          </p>
          <div className="mt-4 inline-flex">{botaoSolicitarContrato}</div>
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {contratosOrdenados.map((c) => {
          // GP dono = responsável do contrato é o usuário atual E role é GP.
          const isGpDoContrato =
            c.responsavel_id === session.profile.id &&
            (session.activeRole === "gerente_producao" ||
              session.activeRole === "produtor");
          const canManage = isRh || isGpDoContrato;
          return (
            <ContratoCard
              key={c.id}
              contrato={c}
              isAtual={c.id === idAtual}
              historico={historicoPorContrato.get(c.id) ?? []}
              isRh={isRh}
              canManage={canManage}
              freelancerNome={freelancer.nome_social}
              gpNomesPorId={gpNomesPorId}
              aprovadorId={aprovadorPorContratoId[c.id] ?? null}
            />
          );
        })}
      </div>
    );
  })();
  const temContato = !!(freelancer.email || freelancer.celular);
  // "Estruturado útil" exige pelo menos rua — cidade sozinha não é endereço
  // (vários migrados do RH antigo têm só a cidade). Sem rua, preferimos
  // mostrar o `endereco_legado` que vem completo.
  const temEnderecoEstruturado = !!(
    freelancer.cep ||
    freelancer.rua ||
    freelancer.numero ||
    freelancer.complemento ||
    freelancer.bairro
  );
  const temEndereco = temEnderecoEstruturado || !!freelancer.endereco_legado;
  const temPessoaFisica = !!(
    freelancer.cpf || freelancer.rg || freelancer.data_nascimento
  );
  const temPj = !!(freelancer.cnpj && freelancer.razao_social);
  const temPagamento = !!(
    freelancer.tipo_pagamento ||
    freelancer.banco ||
    freelancer.pix_chave
  );
  const temDiversidade = !!(
    freelancer.cor_raca ||
    freelancer.identidade_genero ||
    freelancer.deficiencia ||
    freelancer.saude_obs ||
    freelancer.contato_emergencia
  );

  // Transferir só faz sentido com contrato vigente. Sem contrato, o freela
  // não tem responsável atual (e nada a transferir) — o botão some, o bloco
  // mostra "Sem contrato vigente".
  const temContratoVigente = contratoAtualObj != null;
  const blocoResponsavel = (
    <div className="rounded-2xl border border-border bg-white p-5 shadow-soft md:col-span-2">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-california-red/10 text-california-red">
            <User className="h-3.5 w-3.5" />
          </div>
          <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-foreground">
            Responsável
          </h3>
        </div>
        {podeTransferirResp && temContratoVigente && (
          <TransferirResponsavelDialog
            freelancerId={freelancer.id}
            freelancerNome={freelancer.nome_social}
            responsavelAtualId={responsavelAtualId}
            responsavelAtualNome={responsavelNome}
            responsaveisDisponiveis={responsaveisDisponiveis}
          />
        )}
      </div>
      {responsavelNome ? (
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-california-red/10 text-california-red text-xs font-bold shrink-0">
            {initials(responsavelNome)}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">
              {responsavelNome}
            </p>
            {responsavelEmail && (
              <p className="text-xs text-muted-foreground truncate">
                {responsavelEmail}
              </p>
            )}
          </div>
        </div>
      ) : temContratoVigente ? (
        <p className="text-sm text-muted-foreground">
          Contrato vigente sem responsável atribuído.
          {podeTransferirResp && " Use \"Transferir responsável\" acima."}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Sem contrato vigente — o responsável é definido por contrato.
        </p>
      )}
    </div>
  );

  const dadosPessoais = (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {podeTransferirResp && blocoResponsavel}
      {/* Linha 1: Contato | Pagamento */}
      {temContato && (
        <BlocoInfo icon={Mail} titulo="Contato">
          {freelancer.email && <Linha rotulo="Email" valor={freelancer.email} />}
          {freelancer.celular && (
            <Linha rotulo="Celular" valor={formatTelefone(freelancer.celular)} />
          )}
        </BlocoInfo>
      )}

      {temPagamento && (
        <BlocoInfo icon={CreditCard} titulo="Pagamento">
          {freelancer.tipo_pagamento && (
            <Linha
              rotulo="Tipo"
              valor={
                freelancer.tipo_pagamento === "pix" ? "PIX" : "Conta bancária"
              }
            />
          )}
          {freelancer.banco && <Linha rotulo="Banco" valor={freelancer.banco} />}
          {freelancer.agencia && (
            <Linha rotulo="Agência" valor={freelancer.agencia} />
          )}
          {freelancer.conta && <Linha rotulo="Conta" valor={freelancer.conta} />}
          {/* Decisão 212 */}
          {freelancer.tipo_conta && (
            <Linha rotulo="Tipo de conta" valor={TIPO_CONTA_ROTULO[freelancer.tipo_conta]} />
          )}
          {freelancer.pix_tipo && (
            <Linha
              rotulo="Tipo da chave"
              valor={PIX_TIPOS.find((t) => t.valor === freelancer.pix_tipo)?.rotulo ?? freelancer.pix_tipo}
            />
          )}
          {freelancer.pix_chave && (
            <Linha
              rotulo="Chave PIX"
              valor={chavePixLegivel(freelancer.pix_tipo, freelancer.pix_chave)}
            />
          )}
        </BlocoInfo>
      )}

      {/* Linha 2: Pessoa Física | Pessoa Jurídica */}
      {temPessoaFisica && (
        <BlocoInfo icon={Contact} titulo="Pessoa física">
          {freelancer.cpf && <Linha rotulo="CPF" valor={formatCpf(freelancer.cpf)} />}
          {freelancer.rg && <Linha rotulo="RG" valor={freelancer.rg} />}
          {freelancer.data_nascimento && (
            <Linha rotulo="Nascimento" valor={formatDate(freelancer.data_nascimento)} />
          )}
        </BlocoInfo>
      )}

      {temPj && (
        <BlocoInfo icon={Building2} titulo="Pessoa jurídica">
          <Linha rotulo="CNPJ" valor={formatCnpj(freelancer.cnpj!)} />
          <Linha rotulo="Razão social" valor={freelancer.razao_social} />
        </BlocoInfo>
      )}

      {/* Linha 3: Diversidade | Endereço */}
      {temDiversidade && (
        <BlocoInfo icon={Heart} titulo="Diversidade e saúde">
          {freelancer.cor_raca && (
            <Linha rotulo="Cor/raça" valor={freelancer.cor_raca} />
          )}
          {freelancer.identidade_genero && (
            <Linha rotulo="Gênero" valor={freelancer.identidade_genero} />
          )}
          {freelancer.deficiencia && (
            <Linha rotulo="Deficiência" valor={freelancer.deficiencia} />
          )}
          {freelancer.saude_obs && (
            <Linha rotulo="Observações" valor={freelancer.saude_obs} />
          )}
          {freelancer.contato_emergencia && (
            <Linha rotulo="Emergência" valor={freelancer.contato_emergencia} />
          )}
        </BlocoInfo>
      )}

      {temEndereco && (
        <BlocoInfo icon={MapPin} titulo="Endereço">
          {temEnderecoEstruturado ? (
            <>
              {freelancer.cep && <Linha rotulo="CEP" valor={formatCep(freelancer.cep)} />}
              {freelancer.rua && (
                <Linha
                  rotulo="Rua"
                  valor={
                    freelancer.numero
                      ? `${freelancer.rua}, ${freelancer.numero}`
                      : freelancer.rua
                  }
                />
              )}
              {freelancer.complemento && (
                <Linha rotulo="Complemento" valor={freelancer.complemento} />
              )}
              {freelancer.bairro && <Linha rotulo="Bairro" valor={freelancer.bairro} />}
              {freelancer.cidade && <Linha rotulo="Cidade" valor={freelancer.cidade} />}
            </>
          ) : (
            // Endereço só vem do RH antigo (texto livre). Mostramos como veio,
            // com nota pra deixar claro que o RH precisa migrar pros campos
            // estruturados quando editar a pessoa.
            <div className="space-y-1.5">
              <p className="text-sm whitespace-pre-line">
                {freelancer.endereco_legado}
              </p>
              <p className="text-[11px] text-muted-foreground italic">
                Endereço migrado do RH antigo. Preencha os campos estruturados
                ao editar.
              </p>
            </div>
          )}
        </BlocoInfo>
      )}

      {!temContato &&
        !temEndereco &&
        !temPessoaFisica &&
        !temPj &&
        !temPagamento &&
        !temDiversidade && (
          <div className="md:col-span-2 rounded-2xl border border-dashed border-border bg-muted/30 p-8 text-center">
            <p className="text-sm text-muted-foreground">
              Nenhum outro dado cadastrado.
            </p>
            {podeEditar && (
              <p className="text-xs text-muted-foreground/80 mt-1">
                Clique em &quot;Editar&quot; no topo para completar o perfil.
              </p>
            )}
          </div>
        )}
    </div>
  );

  return (
    <div className="space-y-6">
      <BotaoVoltar reserva="/freelancers/lista" />
      <HeroFreelancer
        freelancer={freelancer}
        podeEditar={podeEditar}
        contratoAtual={heroContratoAtual}
        botaoSolicitarContrato={botaoSolicitarContrato}
        botaoEfetivar={botaoEfetivar}
      />
      {podeVerAcesso && (
        <CardAcessoFreelancer
          freelancer={{
            id: freelancer.id,
            nome_social: freelancer.nome_social,
            email: freelancer.email,
            user_id: freelancer.user_id,
          }}
          acesso={acessoFreela}
          profileNome={profileNomeFreela}
        />
      )}
      <AbasPerfil
        defaultTab={abaInicial}
        dados={dadosPessoais}
        contratos={abaContratos}
        historico={<HistoricoContratoTimeline historico={historico} />}
      />
    </div>
  );
}
