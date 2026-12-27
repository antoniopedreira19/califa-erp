"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { onlyDigits } from "@/lib/utils";
import { proximoCodigoLivre } from "@/lib/codigos/cliente-curto";
import type { Cliente, ClienteProduto, ClientePortal } from "@/lib/types";
import { podeTrazer, type DonoDoCnpj } from "@/lib/clientes/cnpjs";
import { lerOutrosCnpjs, type OutroCnpj } from "@/lib/data/cnpjs-do-cliente";
import {
  clienteSchema,
  emailsExtrasSchema,
  telefonesExtrasSchema,
  marcasSchema,
  marcaLinhaSchema,
  portaisSchema,
  cnpjsSchema,
  HONORARIOS_PADRAO_FALLBACK,
  type MarcaLinha,
  type PortalLinha,
  type CnpjLinha,
} from "@/lib/validations/clientes";

export type ActionResult =
  | {
      ok: true;
      id?: string;
      /** Os outros CNPJs como ficaram gravados (só ao salvar a edição): a
       *  linha nova precisa do id, senão salvar de novo a criaria outra vez. */
      outrosCnpjs?: OutroCnpj[];
    }
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

/** Resumo do cliente que já usa o CNPJ digitado — o formulário mostra o
 *  aviso e oferece abrir o cadastro existente em vez de criar outro. */
export interface ClienteResumo {
  id: string;
  nome_fantasia: string;
  codigo_curto: string;
  status: "ativo" | "inativo";
}

/**
 * `honorariosVazioVale12`: na edição de um cadastro antigo, campo vazio cai
 * no padrão da agência em vez de barrar o salvamento. Na criação o campo é
 * obrigatório — quem cadastra o cliente decide o percentual dele.
 */
function extractInput(
  formData: FormData,
  { honorariosVazioVale12 = false }: { honorariosVazioVale12?: boolean } = {},
) {
  const honorarios =
    formData.get("percentual_honorarios_padrao")?.toString().trim() ?? "";

  return {
    nome_fantasia: formData.get("nome_fantasia")?.toString() ?? "",
    codigo_curto: formData.get("codigo_curto")?.toString() ?? "",
    razao_social: formData.get("razao_social")?.toString() ?? "",
    cnpj: formData.get("cnpj")?.toString() ?? "",
    email: formData.get("email")?.toString() ?? "",
    telefone: formData.get("telefone")?.toString() ?? "",
    observacoes: formData.get("observacoes")?.toString() ?? "",
    percentual_honorarios_padrao:
      honorarios === "" && honorariosVazioVale12
        ? String(HONORARIOS_PADRAO_FALLBACK)
        : honorarios,
  };
}

/**
 * Marcas, portais e contatos extras viajam como JSON num campo oculto:
 * são listas de tamanho livre, e `FormData` plano não dá conta sem
 * inventar convenção de nome tipo `marcas[0][nome]`.
 *
 * JSON quebrado é tratado como lista vazia — quem grava de verdade é o
 * schema logo abaixo, e um payload corrompido não pode derrubar a action.
 */
function lerLista<T>(formData: FormData, campo: string): T[] {
  const cru = formData.get(campo)?.toString();
  if (!cru) return [];
  try {
    const valor = JSON.parse(cru);
    return Array.isArray(valor) ? (valor as T[]) : [];
  } catch {
    console.error(`[clientes.${campo}] JSON inválido`);
    return [];
  }
}

/** Junta o parse do cliente com o das listas, devolvendo o primeiro erro
 *  no formato que o formulário já sabe exibir. */
function parsePayload(
  formData: FormData,
  opts?: { honorariosVazioVale12?: boolean },
):
  | {
      ok: true;
      cliente: ReturnType<typeof clienteSchema.parse>;
      emailsExtras: string[];
      telefonesExtras: string[];
      marcas: MarcaLinha[];
      portais: PortalLinha[];
      cnpjs: CnpjLinha[];
    }
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> } {
  const cliente = clienteSchema.safeParse(extractInput(formData, opts));
  if (!cliente.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: cliente.error.flatten().fieldErrors,
    };
  }

  const emails = emailsExtrasSchema.safeParse(
    lerLista<string>(formData, "emails_extras"),
  );
  if (!emails.success) {
    return { ok: false, message: emails.error.issues[0].message };
  }

  const telefones = telefonesExtrasSchema.safeParse(
    lerLista<string>(formData, "telefones_extras"),
  );
  if (!telefones.success) {
    return { ok: false, message: telefones.error.issues[0].message };
  }

  const marcas = marcasSchema.safeParse(lerLista(formData, "marcas"));
  if (!marcas.success) {
    return { ok: false, message: marcas.error.issues[0].message };
  }

  const portais = portaisSchema.safeParse(lerLista(formData, "portais"));
  if (!portais.success) {
    return { ok: false, message: portais.error.issues[0].message };
  }

  const cnpjs = cnpjsSchema.safeParse(lerLista(formData, "cnpjs"));
  if (!cnpjs.success) {
    return { ok: false, message: cnpjs.error.issues[0].message };
  }
  if (cnpjs.data.some((l) => l.ativo && !l.excluir && l.cnpj === cliente.data.cnpj)) {
    return { ok: false, message: "Há um CNPJ repetido neste cliente." };
  }

  return {
    ok: true,
    cliente: cliente.data,
    emailsExtras: emails.data,
    telefonesExtras: telefones.data,
    marcas: marcas.data,
    portais: portais.data,
    cnpjs: cnpjs.data,
  };
}

function mapDbError(msg: string): string {
  if (msg.includes("uniq_clientes_cnpj_por_tenant")) {
    return "Já existe um cliente com este CNPJ neste tenant.";
  }
  if (msg.includes("clientes_cnpj_only_digits")) {
    return "CNPJ deve conter apenas dígitos.";
  }
  if (msg.includes("uniq_clientes_codigo_curto_por_tenant")) {
    return "Já existe um cliente com este código.";
  }
  if (msg.includes("clientes_emails_extras_sem_vazio")) {
    return "E-mail adicional em branco. Remova a linha vazia.";
  }
  if (msg.includes("clientes_telefones_extras_sem_vazio")) {
    return "Telefone adicional em branco. Remova a linha vazia.";
  }
  return "Não foi possível salvar. Tente novamente.";
}

function mapMarcaDbError(msg: string): string {
  if (msg.includes("uniq_cliente_produto_nome")) {
    return "Há duas marcas com o mesmo nome neste cliente — os nomes precisam ser diferentes, inclusive do nome fantasia.";
  }
  if (msg.includes("uniq_cliente_produto_codigo")) {
    return "Código de marca repetido. Salve de novo.";
  }
  if (msg.includes("produto_padrao_protegido")) {
    return "A marca principal acompanha o nome fantasia e não pode ser alterada aqui.";
  }
  return "Não foi possível salvar as marcas.";
}

function mapPortalDbError(msg: string): string {
  if (msg.includes("uniq_cliente_portal_nome")) {
    return "Há dois portais com o mesmo nome neste cliente.";
  }
  return "Não foi possível salvar os portais de fornecedor.";
}

function mapCnpjDbError(msg: string): string {
  if (msg.includes("cliente_cnpj_com_nota")) {
    return "Já saiu nota para um destes CNPJs: ele não pode ser excluído nem trocar de número. Inative-o.";
  }
  if (msg.includes("uniq_cliente_cnpj") || msg.includes("cliente_cnpj_igual_ao_principal")) {
    return "Há um CNPJ repetido neste cliente.";
  }
  return "Não foi possível salvar os outros CNPJs.";
}

/**
 * Já existe cliente com este CNPJ neste tenant? A tela pergunta ao sair
 * do campo, antes de a pessoa preencher o resto do cadastro. Inativo
 * também conta: o CNPJ é um só, e o caminho é reativar o cadastro.
 */
export async function buscarClientePorCnpj(
  cnpj: string,
  excludeId?: string,
): Promise<{ existe: true; cliente: ClienteResumo } | { existe: false }> {
  const digits = onlyDigits(cnpj ?? "");
  if (digits.length !== 14) return { existe: false };

  const session = await requireSession();
  const supabase = createClient();

  let query = supabase
    .from("clientes")
    .select("id, nome_fantasia, codigo_curto, status")
    .eq("tenant_id", session.activeTenant.id)
    .eq("cnpj", digits)
    .limit(1);
  if (excludeId) query = query.neq("id", excludeId);

  const { data, error } = await query.maybeSingle();
  if (error) return { existe: false };

  if (!data) {
    // Cadastro novo com o CNPJ de uma filial ou subsidiária que já está em
    // outro cliente (decisão 362): é o mesmo cliente. Na edição não se
    // aplica: o mesmo CNPJ pode estar em dois clientes ("Usar nos dois").
    if (excludeId) return { existe: false };
    const { data: outro } = await supabase
      .from("cliente_cnpjs")
      .select("cliente:clientes!inner(id, nome_fantasia, codigo_curto, status)")
      .eq("tenant_id", session.activeTenant.id)
      .eq("cnpj", digits)
      .eq("ativo", true)
      .eq("cliente.status", "ativo")
      .limit(1)
      .maybeSingle<{ cliente: ClienteResumo }>();
    return outro ? { existe: true, cliente: outro.cliente } : { existe: false };
  }

  return {
    existe: true,
    cliente: {
      id: data.id,
      nome_fantasia: data.nome_fantasia,
      codigo_curto: data.codigo_curto,
      status: data.status as ClienteResumo["status"],
    },
  };
}

/** De quem mais é este CNPJ, entre os clientes ativos do tenant. */
async function lerDonoDoCnpj(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  cnpj: string,
  excetoId: string | null,
): Promise<DonoDoCnpj | null> {
  const { data, error } = await supabase.rpc("dono_do_cnpj", {
    p_tenant_id: tenantId,
    p_cnpj: cnpj,
    p_exceto: excetoId,
  });
  if (error) {
    console.error("[clientes.dono_do_cnpj]", error.message);
    return null;
  }
  return ((data ?? []) as DonoDoCnpj[])[0] ?? null;
}

/**
 * Um dos outros CNPJs do cadastro já é de outro cliente? A tela pergunta
 * quando os 14 números ficam completos (decisão 362).
 *
 * `podeTrazer`: o outro cadastro não tem job, nota nem orçamento, e quem está
 * logado pode inativar cliente. Sem isso, o CNPJ só pode ficar nos dois.
 */
export async function conferirOutroCnpj(
  cnpj: string,
  clienteId?: string,
): Promise<{ dono: DonoDoCnpj; podeTrazer: boolean } | null> {
  const digits = onlyDigits(cnpj ?? "");
  if (digits.length !== 14) return null;
  const session = await requireSession();
  const dono = await lerDonoDoCnpj(createClient(), session.activeTenant.id, digits, clienteId ?? null);
  if (!dono) return null;
  return {
    dono,
    podeTrazer: podeTrazer(dono) && pode(session.activeRole, "cadastros.clientes.inativar"),
  };
}

/**
 * O código já é de outro cliente? O código vira o prefixo dos códigos de
 * projeto e de job, então a tela avisa antes de a pessoa terminar o
 * cadastro — o unique index por tenant é quem recusa de verdade.
 */
export async function buscarClientePorCodigo(
  codigo: string,
  excludeId?: string,
): Promise<{ existe: true; cliente: ClienteResumo } | { existe: false }> {
  const limpo = (codigo ?? "").trim();
  if (limpo === "") return { existe: false };

  const session = await requireSession();
  const supabase = createClient();

  // `ilike` sem curinga é igualdade sem diferenciar maiúscula — que é o
  // que o índice único faz. Mas `%` e `_` digitados no campo seriam
  // curinga de verdade e casariam com outro cliente, então escapam.
  const padrao = limpo.replace(/([\\%_])/g, "\\$1");

  let query = supabase
    .from("clientes")
    .select("id, nome_fantasia, codigo_curto, status")
    .eq("tenant_id", session.activeTenant.id)
    .ilike("codigo_curto", padrao)
    .limit(1);
  if (excludeId) query = query.neq("id", excludeId);

  const { data, error } = await query.maybeSingle();
  if (error || !data) return { existe: false };

  return {
    existe: true,
    cliente: {
      id: data.id,
      nome_fantasia: data.nome_fantasia,
      codigo_curto: data.codigo_curto,
      status: data.status as ClienteResumo["status"],
    },
  };
}

/**
 * O código curto que o cliente vai receber, já sem colisão (18/09/2026).
 *
 * O campo deixou de ser digitado: a sigla sai do nome fantasia pela regra
 * de `lib/codigos/cliente-curto.ts` e esta action escolhe o primeiro
 * candidato livre. Ler todos os códigos do tenant é barato (160 linhas de
 * uma coluna) e evita um ida-e-volta por tentativa.
 *
 * Continua sujeito a corrida, como os outros geradores do sistema: duas
 * pessoas cadastrando ao mesmo tempo podem pedir a mesma sigla, e quem
 * recusa é o índice `uniq_clientes_codigo_curto_por_tenant`.
 */
export async function sugerirCodigoCliente(
  nome: string,
  excludeId?: string,
): Promise<{ codigo: string }> {
  const session = await requireSession();
  const supabase = createClient();

  let query = supabase
    .from("clientes")
    .select("codigo_curto")
    .eq("tenant_id", session.activeTenant.id);
  if (excludeId) query = query.neq("id", excludeId);

  const { data } = await query;
  const ocupados = (data ?? [])
    .map((c: { codigo_curto: string | null }) => c.codigo_curto ?? "")
    .filter(Boolean);

  return { codigo: proximoCodigoLivre(nome, ocupados) };
}

/** PRD-02, PRD-03… a partir de quantas marcas o cliente já tem. Sujeito a
 *  corrida — o unique index captura a colisão. */
function codigoMarca(seq: number): string {
  return `PRD-${seq.toString().padStart(2, "0")}`;
}

/**
 * Quem cria cliente ou acrescenta marca: a tela (`cadastros.clientes.editar`,
 * admin e financeiro desde 07/10/2026, GP desde 10/11/2026) ou o cadastro rápido de dentro do
 * projeto (`.inline`, admin e GP).
 */
async function checarCriarCliente(
  session: Awaited<ReturnType<typeof requireSession>>,
): ReturnType<typeof checarPermissao> {
  if (pode(session.activeRole, "cadastros.clientes.editar")) return { ok: true };
  return checarPermissao(session, "cadastros.clientes.inline");
}

/**
 * `semRedirect`: o cadastro rápido de dentro do formulário de projeto
 * (17/09/2026). Ali não há para onde redirecionar — o dialog fecha e o
 * cliente novo precisa VOLTAR, com id, para ficar escolhido no campo.
 * A tela de clientes continua redirecionando, como sempre.
 */
export async function criarCliente(
  formData: FormData,
  opcoes?: { semRedirect?: boolean },
): Promise<ActionResult> {
  const session = await requireSession();
  // CRIAR aceita a tela (`editar`: Admin, Financeiro e GP) ou o gate largo
  // (`inline`, liberado em 18/09/2026: Admin e GP). Quem cria orcamento
  // precisa poder cadastrar o cliente que o orcamento pede — e cliente novo
  // nao mexe no cadastro de ninguem. Abrir o cadastro de um cliente que JA
  // existe (atualizarCliente) continua em `cadastros.clientes.editar`;
  // inativar e reativar, em `cadastros.clientes.inativar` (10/11/2026).
  const gate = await checarCriarCliente(session);
  if (!gate.ok) return gate;

  const payload = parsePayload(formData);
  if (!payload.ok) return payload;
  const { cliente, emailsExtras, telefonesExtras, marcas, portais, cnpjs } = payload;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("clientes")
    .insert({
      ...cliente,
      emails_extras: emailsExtras,
      telefones_extras: telefonesExtras,
      tenant_id: session.activeTenant.id,
      created_by: session.profile.id,
    })
    .select("id")
    .single();

  if (error) {
    console.error("[clientes.criar]", error.message);
    return { ok: false, message: mapDbError(error.message) };
  }

  await logAuditEvent({
    acao: "cliente.criado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "cliente",
    entidadeId: data.id,
    metadata: { nome_fantasia: cliente.nome_fantasia },
  });

  // Todo cliente nasce com o produto padrão: o que representa a marca do
  // cliente — a matriz, quando não há outras marcas no guarda-chuva. Ele
  // é imutável (ver trigger `trg_cliente_produtos_padrao`) e resolve de
  // saída o beco de cliente sem produto, já que Produto é obrigatório no
  // formulário de projeto desde 06/08/2026.
  //
  // Desde 17/09/2026 quem CRIA a PRD-01 é o banco, no trigger
  // `trg_clientes_marca_padrao`, na mesma transação do INSERT do cliente:
  // eram dois INSERTs sem transação, e o segundo falhando deixava cliente
  // sem marca — 150 dos 157 clientes ativos estavam assim. Aqui só
  // buscamos a marca que o trigger criou.
  //
  // O insert de reserva continua no código porque a action precisa rodar
  // certo também no minuto entre o deploy e a migration do trigger, e
  // porque o índice único `cliente_produtos_uma_padrao_por_cliente`
  // impede que os dois caminhos gerem duas padrões.
  //
  // Desde 09/09/2026 as marcas extras vêm no mesmo envio do formulário —
  // antes só dava para cadastrá-las depois, na tela de edição.
  let { data: produto, error: errProduto } = await supabase
    .from("cliente_produtos")
    .select("id")
    .eq("cliente_id", data.id)
    .eq("padrao", true)
    .maybeSingle();

  if (!errProduto && !produto) {
    ({ data: produto, error: errProduto } = await supabase
      .from("cliente_produtos")
      .insert({
        tenant_id: session.activeTenant.id,
        cliente_id: data.id,
        nome: cliente.nome_fantasia,
        codigo: "PRD-01",
        padrao: true,
        created_by: session.profile.id,
      })
      .select("id")
      .single());
  }

  revalidatePath("/clientes");

  // O cliente já está gravado — PostgREST não dá transação para desfazer.
  // Avisamos em vez de redirecionar em silêncio para um cliente que não
  // abre projeto.
  if (errProduto || !produto) {
    console.error(
      "[clientes.criar.produto_padrao]",
      errProduto?.message ?? "marca padrão não encontrada",
    );
    return {
      ok: false,
      message:
        "Cliente criado, mas a marca principal não foi. Cadastre uma marca na tela do cliente antes de abrir projetos.",
    };
  }

  await logAuditEvent({
    acao: "cliente_produto.criado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "cliente_produto",
    entidadeId: produto.id,
    metadata: {
      cliente_id: data.id,
      nome: cliente.nome_fantasia,
      codigo: "PRD-01",
      padrao: true,
      origem: "padrao_na_criacao_do_cliente",
    },
  });

  if (marcas.length > 0) {
    const linhas = marcas.map((m, i) => ({
      tenant_id: session.activeTenant.id,
      cliente_id: data.id,
      nome: m.nome,
      codigo: codigoMarca(i + 2), // PRD-01 é a principal
      ativo: m.ativo,
      created_by: session.profile.id,
    }));

    const { data: criadas, error: errMarcas } = await supabase
      .from("cliente_produtos")
      .insert(linhas)
      .select("id, nome, codigo");

    if (errMarcas) {
      console.error("[clientes.criar.marcas]", errMarcas.message);
      return {
        ok: false,
        message: `Cliente criado, mas as marcas extras não. ${mapMarcaDbError(errMarcas.message)} Cadastre-as na tela do cliente.`,
      };
    }

    for (const m of criadas ?? []) {
      await logAuditEvent({
        acao: "cliente_produto.criado",
        tenantId: session.activeTenant.id,
        entidadeTipo: "cliente_produto",
        entidadeId: m.id,
        metadata: {
          cliente_id: data.id,
          nome: m.nome,
          codigo: m.codigo,
          origem: "cadastro_do_cliente",
        },
      });
    }
  }

  if (portais.length > 0) {
    const { data: criados, error: errPortais } = await supabase
      .from("cliente_portais")
      .insert(
        portais.map((p) => ({
          tenant_id: session.activeTenant.id,
          cliente_id: data.id,
          nome: p.nome,
          url: p.url,
          ativo: p.ativo,
          created_by: session.profile.id,
        })),
      )
      .select("id, nome");

    if (errPortais) {
      console.error("[clientes.criar.portais]", errPortais.message);
      return {
        ok: false,
        message: `Cliente e marcas criados, mas os portais não. ${mapPortalDbError(errPortais.message)} Cadastre-os na tela do cliente.`,
      };
    }

    for (const p of criados ?? []) {
      await logAuditEvent({
        acao: "cliente_portal.criado",
        tenantId: session.activeTenant.id,
        entidadeTipo: "cliente",
        entidadeId: data.id,
        metadata: { portal_id: p.id, nome: p.nome, origem: "cadastro_do_cliente" },
      });
    }
  }

  const resCnpjs = await sincronizarCnpjs(supabase, session, data.id, cnpjs);
  if (!resCnpjs.ok) {
    return {
      ok: false,
      message: `Cliente criado, mas os outros CNPJs não. ${resCnpjs.message} Cadastre-os na tela do cliente.`,
    };
  }

  if (opcoes?.semRedirect) return { ok: true, id: data.id };

  redirect("/clientes");
}

/**
 * Acrescenta UMA marca a um cliente que já existe — o "+" ao lado do campo
 * Marca no formulário de projeto (18/09/2026, decisão 089 §6).
 *
 * Deliberadamente estreita. `atualizarCliente` grava o cadastro inteiro e
 * por isso é do administrador; aqui o GP e o produtor só INSEREM uma linha
 * em `cliente_produtos`, e é essa diferença que justifica o gate
 * `cadastros.clientes.inline`. Nada de renomear, inativar ou tocar no
 * cadastro do cliente — quem precisa disso vai em `/clientes/<id>`.
 */
export async function adicionarMarcaAoCliente(
  clienteId: string,
  nome: string,
): Promise<
  | { ok: true; marca: { id: string; nome: string; codigo: string } }
  | { ok: false; message: string }
> {
  const session = await requireSession();
  const gate = await checarCriarCliente(session);
  if (!gate.ok) return gate;

  const parsed = marcaLinhaSchema
    .pick({ nome: true })
    .safeParse({ nome });
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.flatten().fieldErrors.nome?.[0] ??
        "Informe o nome da marca.",
    };
  }

  const supabase = createClient();

  // O cliente precisa ser deste tenant — a RLS já garante, mas sem esta
  // leitura um id de fora voltaria como "erro ao salvar" em vez de dizer
  // o que houve.
  const { data: cliente } = await supabase
    .from("clientes")
    .select("id")
    .eq("id", clienteId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{ id: string }>();

  if (!cliente) {
    return { ok: false, message: "Cliente não encontrado." };
  }

  // A numeração continua de onde parou, contando INATIVAS também: o
  // código é único por cliente, e reaproveitar número colide.
  const { data: existentes, error: errLista } = await supabase
    .from("cliente_produtos")
    .select("id")
    .eq("cliente_id", clienteId)
    .eq("tenant_id", session.activeTenant.id);

  if (errLista) {
    console.error("[clientes.marca_inline.listar]", errLista.message);
    return { ok: false, message: "Não foi possível ler as marcas do cliente." };
  }

  const { data, error } = await supabase
    .from("cliente_produtos")
    .insert({
      tenant_id: session.activeTenant.id,
      cliente_id: clienteId,
      nome: parsed.data.nome,
      codigo: codigoMarca((existentes?.length ?? 0) + 1),
      ativo: true,
      created_by: session.profile.id,
    })
    .select("id, nome, codigo")
    .single<{ id: string; nome: string; codigo: string }>();

  if (error) {
    console.error("[clientes.marca_inline.criar]", error.message);
    return { ok: false, message: mapMarcaDbError(error.message) };
  }

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${clienteId}`);
  return { ok: true, marca: data };
}

/**
 * O cadastro COMPLETO de um cliente, para o dialog de edição rápida abrir
 * preenchido — a lista que alimenta o campo do projeto traz só id, nome e
 * código (17/09/2026). Mesmo formato que a página de edição recebe.
 */
export async function carregarCliente(id: string): Promise<
  | {
      ok: true;
      cliente: Cliente;
      marcas: ClienteProduto[];
      portais: ClientePortal[];
      outrosCnpjs: OutroCnpj[];
      /** Já existe projeto deste cliente? É o que fecha o código curto —
       *  ele virou a sigla dos códigos de projeto, e trocá-lo depois
       *  deixa os antigos com uma sigla e os novos com outra. */
      temProjeto: boolean;
    }
  | { ok: false; message: string }
> {
  const session = await requireSession();
  const supabase = createClient();

  const [clienteRes, marcasRes, portaisRes, projetosRes, outrosCnpjs] = await Promise.all([
    supabase
      .from("clientes")
      .select("*")
      .eq("id", id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle(),
    supabase
      .from("cliente_produtos")
      .select("*")
      .eq("cliente_id", id)
      .eq("tenant_id", session.activeTenant.id)
      .order("codigo"),
    supabase
      .from("cliente_portais")
      .select("*")
      .eq("cliente_id", id)
      .eq("tenant_id", session.activeTenant.id)
      .order("nome"),
    // `head: true` — interessa só se existe alguma, não quais.
    supabase
      // Desde a decisão 215 o cliente é do orçamento: é ele que diz se o
      // cliente já tem trabalho (e código de job com a sigla dele).
      .from("orcamentos")
      .select("id", { count: "exact", head: true })
      .eq("cliente_id", id)
      .eq("tenant_id", session.activeTenant.id),
    lerOutrosCnpjs(supabase, session.activeTenant.id, id),
  ]);

  if (clienteRes.error || !clienteRes.data) {
    console.error("[clientes.carregar]", clienteRes.error?.message);
    return { ok: false, message: "Cliente não encontrado." };
  }

  return {
    ok: true,
    cliente: clienteRes.data as Cliente,
    marcas: (marcasRes.data ?? []) as ClienteProduto[],
    portais: (portaisRes.data ?? []) as ClientePortal[],
    outrosCnpjs,
    temProjeto: (projetosRes.count ?? 0) > 0,
  };
}

/**
 * Reconciliação de marcas na edição.
 *
 * Nada é apagado: jobs antigos apontam para a marca. Linha com `id` que
 * volta no envio é atualizada (nome e ativo); linha sem `id` é criada;
 * linha que existia no banco e não voltou é **inativada**, nunca deletada.
 * A marca padrão fica de fora — ela acompanha o nome fantasia.
 */
async function sincronizarMarcas(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  clienteId: string,
  marcas: MarcaLinha[],
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data: existentes, error } = await supabase
    .from("cliente_produtos")
    .select("id, nome, codigo, ativo, padrao")
    .eq("cliente_id", clienteId)
    .eq("tenant_id", tenantId);

  if (error) {
    console.error("[clientes.marcas.listar]", error.message);
    return { ok: false, message: "Não foi possível ler as marcas do cliente." };
  }

  const doBanco = (existentes ?? []) as {
    id: string;
    nome: string;
    codigo: string;
    ativo: boolean;
    padrao: boolean;
  }[];
  const comuns = doBanco.filter((m) => !m.padrao);
  const enviadosIds = new Set(marcas.map((m) => m.id).filter(Boolean));

  // Atualiza o que mudou de nome ou de status.
  for (const linha of marcas) {
    if (!linha.id) continue;
    const atual = comuns.find((m) => m.id === linha.id);
    if (!atual) continue;
    if (atual.nome === linha.nome && atual.ativo === linha.ativo) continue;

    const { error: errUp } = await supabase
      .from("cliente_produtos")
      .update({ nome: linha.nome, ativo: linha.ativo })
      .eq("id", linha.id)
      .eq("cliente_id", clienteId)
      .eq("tenant_id", tenantId);

    if (errUp) {
      console.error("[clientes.marcas.atualizar]", errUp.message);
      return { ok: false, message: mapMarcaDbError(errUp.message) };
    }
  }

  // Cria as novas, continuando a numeração PRD-NN.
  const novas = marcas.filter((m) => !m.id);
  if (novas.length > 0) {
    let proximo = doBanco.length + 1;
    const { error: errIns } = await supabase.from("cliente_produtos").insert(
      novas.map((m) => ({
        tenant_id: tenantId,
        cliente_id: clienteId,
        nome: m.nome,
        codigo: codigoMarca(proximo++),
        ativo: m.ativo,
      })),
    );
    if (errIns) {
      console.error("[clientes.marcas.criar]", errIns.message);
      return { ok: false, message: mapMarcaDbError(errIns.message) };
    }
  }

  // Sumiu do envio: inativa, não apaga.
  const removidas = comuns.filter((m) => m.ativo && !enviadosIds.has(m.id));
  for (const m of removidas) {
    const { error: errInat } = await supabase
      .from("cliente_produtos")
      .update({ ativo: false })
      .eq("id", m.id)
      .eq("cliente_id", clienteId)
      .eq("tenant_id", tenantId);
    if (errInat) {
      console.error("[clientes.marcas.inativar]", errInat.message);
      return { ok: false, message: mapMarcaDbError(errInat.message) };
    }
  }

  return { ok: true };
}

/** Mesma regra das marcas: envios de faturamento antigos apontam para o
 *  portal, então o que sai do formulário é inativado, não apagado. */
async function sincronizarPortais(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  clienteId: string,
  portais: PortalLinha[],
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data: existentes, error } = await supabase
    .from("cliente_portais")
    .select("id, nome, url, ativo")
    .eq("cliente_id", clienteId)
    .eq("tenant_id", tenantId);

  if (error) {
    console.error("[clientes.portais.listar]", error.message);
    return { ok: false, message: "Não foi possível ler os portais do cliente." };
  }

  const doBanco = (existentes ?? []) as {
    id: string;
    nome: string;
    url: string;
    ativo: boolean;
  }[];
  const enviadosIds = new Set(portais.map((p) => p.id).filter(Boolean));

  for (const linha of portais) {
    if (!linha.id) continue;
    const atual = doBanco.find((p) => p.id === linha.id);
    if (!atual) continue;
    if (
      atual.nome === linha.nome &&
      atual.url === linha.url &&
      atual.ativo === linha.ativo
    ) {
      continue;
    }

    const { error: errUp } = await supabase
      .from("cliente_portais")
      .update({ nome: linha.nome, url: linha.url, ativo: linha.ativo })
      .eq("id", linha.id)
      .eq("cliente_id", clienteId)
      .eq("tenant_id", tenantId);

    if (errUp) {
      console.error("[clientes.portais.atualizar]", errUp.message);
      return { ok: false, message: mapPortalDbError(errUp.message) };
    }
  }

  const novos = portais.filter((p) => !p.id);
  if (novos.length > 0) {
    const { error: errIns } = await supabase.from("cliente_portais").insert(
      novos.map((p) => ({
        tenant_id: tenantId,
        cliente_id: clienteId,
        nome: p.nome,
        url: p.url,
        ativo: p.ativo,
      })),
    );
    if (errIns) {
      console.error("[clientes.portais.criar]", errIns.message);
      return { ok: false, message: mapPortalDbError(errIns.message) };
    }
  }

  const removidos = doBanco.filter((p) => p.ativo && !enviadosIds.has(p.id));
  for (const p of removidos) {
    const { error: errInat } = await supabase
      .from("cliente_portais")
      .update({ ativo: false })
      .eq("id", p.id)
      .eq("cliente_id", clienteId)
      .eq("tenant_id", tenantId);
    if (errInat) {
      console.error("[clientes.portais.inativar]", errInat.message);
      return { ok: false, message: mapPortalDbError(errInat.message) };
    }
  }

  return { ok: true };
}

/**
 * Grava os outros CNPJs do cliente (decisão 362).
 *
 * Diferente das marcas e dos portais, o que não veio no envio fica como está:
 * sair do cadastro é sempre um pedido explícito (`excluir`), e o banco recusa
 * quando já saiu nota para o CNPJ.
 *
 * A linha se acha pelo id e, na falta dele, pelo número: repetir um
 * salvamento que falhou no meio não cria o CNPJ de novo.
 */
async function sincronizarCnpjs(
  supabase: ReturnType<typeof createClient>,
  session: Awaited<ReturnType<typeof requireSession>>,
  clienteId: string,
  linhas: CnpjLinha[],
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (linhas.length === 0) return { ok: true };
  const tenantId = session.activeTenant.id;

  const { data: existentes, error } = await supabase
    .from("cliente_cnpjs")
    .select("id, cnpj, nome, ativo")
    .eq("cliente_id", clienteId)
    .eq("tenant_id", tenantId)
    .returns<{ id: string; cnpj: string; nome: string; ativo: boolean }[]>();
  if (error) {
    console.error("[clientes.cnpjs.listar]", error.message);
    return { ok: false, message: "Não foi possível ler os outros CNPJs do cliente." };
  }

  // Antes de gravar qualquer coisa: os cadastros que vêm para este cliente
  // continuam sem nada preso a eles?
  const trazidos: DonoDoCnpj[] = [];
  for (const l of linhas) {
    if (!l.trazer_de || l.excluir) continue;
    const gate = await checarPermissao(session, "cadastros.clientes.inativar");
    if (!gate.ok) return gate;
    const dono = await lerDonoDoCnpj(supabase, tenantId, l.cnpj, clienteId);
    // Já ficou inativo num salvamento anterior: não há o que trazer.
    if (!dono) continue;
    if (dono.id !== l.trazer_de || !podeTrazer(dono)) {
      return {
        ok: false,
        message: `O cadastro ${dono.nome} já tem trabalho nele e não pode mais ser trazido. Recarregue a página.`,
      };
    }
    trazidos.push(dono);
  }

  const doBanco = existentes ?? [];
  const mudancas: Array<{ cnpj: string; o_que: "adicionado" | "alterado" | "inativado" | "reativado" | "excluido" }> = [];
  const falhou = (onde: string, msg: string) => {
    console.error(`[clientes.cnpjs.${onde}]`, msg);
    return { ok: false as const, message: mapCnpjDbError(msg) };
  };

  // Primeiro o que sai: o número pode voltar em outra linha do mesmo envio.
  for (const l of linhas) {
    const atual = l.excluir && l.id ? doBanco.find((x) => x.id === l.id) : null;
    if (!atual) continue;
    const { error: errDel } = await supabase
      .from("cliente_cnpjs")
      .delete()
      .eq("id", atual.id)
      .eq("cliente_id", clienteId)
      .eq("tenant_id", tenantId);
    if (errDel) return falhou("excluir", errDel.message);
    mudancas.push({ cnpj: atual.cnpj, o_que: "excluido" });
  }

  for (const l of linhas) {
    if (l.excluir) continue;
    const atual = l.id ? doBanco.find((x) => x.id === l.id) : doBanco.find((x) => x.cnpj === l.cnpj);
    if (!atual) {
      const { error: errIns } = await supabase.from("cliente_cnpjs").insert({
        tenant_id: tenantId,
        cliente_id: clienteId,
        cnpj: l.cnpj,
        nome: l.nome,
        ativo: l.ativo,
        created_by: session.profile.id,
      });
      if (errIns) return falhou("criar", errIns.message);
      mudancas.push({ cnpj: l.cnpj, o_que: "adicionado" });
      continue;
    }
    if (atual.cnpj === l.cnpj && atual.nome === l.nome && atual.ativo === l.ativo) continue;
    const { error: errUp } = await supabase
      .from("cliente_cnpjs")
      .update({ cnpj: l.cnpj, nome: l.nome, ativo: l.ativo })
      .eq("id", atual.id)
      .eq("cliente_id", clienteId)
      .eq("tenant_id", tenantId);
    if (errUp) return falhou("atualizar", errUp.message);
    mudancas.push({
      cnpj: l.cnpj,
      o_que: atual.ativo === l.ativo ? "alterado" : l.ativo ? "reativado" : "inativado",
    });
  }

  for (const dono of trazidos) {
    const { error: errInat } = await supabase
      .from("clientes")
      .update({ status: "inativo" })
      .eq("id", dono.id)
      .eq("tenant_id", tenantId);
    if (errInat) {
      console.error("[clientes.cnpjs.trazer]", errInat.message);
      return { ok: false, message: `O CNPJ veio, mas o cadastro ${dono.nome} continuou ativo. Inative-o em Clientes.` };
    }
    await logAuditEvent({
      acao: "cliente.inativado",
      tenantId,
      entidadeTipo: "cliente",
      entidadeId: dono.id,
      metadata: { origem: "cnpj_trazido_para_outro_cliente", cliente_id: clienteId },
    });
  }

  if (mudancas.length > 0) {
    await logAuditEvent({
      acao: "cliente.editado",
      tenantId,
      entidadeTipo: "cliente",
      entidadeId: clienteId,
      metadata: { campo: "outros_cnpjs", mudancas },
    });
  }
  return { ok: true };
}

export async function atualizarCliente(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "cadastros.clientes.editar");
  if (!gate.ok) return gate;

  const payload = parsePayload(formData, { honorariosVazioVale12: true });
  if (!payload.ok) return payload;
  const { cliente, emailsExtras, telefonesExtras, marcas, portais, cnpjs } = payload;

  const supabase = createClient();

  // Nome anterior, lido antes do update: é ele que identifica o produto
  // homônimo criado por padrão — ver abaixo. E o código curto anterior,
  // que é o que fica.
  const { data: anterior } = await supabase
    .from("clientes")
    .select("nome_fantasia, percentual_honorarios_padrao, codigo_curto")
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{
      nome_fantasia: string;
      percentual_honorarios_padrao: number;
      codigo_curto: string;
    }>();

  /**
   * O código curto NÃO muda numa edição. Nunca (18/09/2026).
   *
   * Duas razões, e a segunda sozinha já bastaria:
   *
   *  * com projeto, a sigla está dentro dos códigos já emitidos
   *    (`PEV-0001/26`), e o gerador conta os próximos a partir dela —
   *    trocá-la deixaria os antigos com uma sigla e os novos com outra;
   *  * sem projeto, o código ainda é uma escolha que alguém fez, e metade
   *    da base é apelido (EBAZAR.COM.BR é MEL). Regenerar pelo nome
   *    apagaria isso na primeira correção de acento.
   *
   * A tela mostra o campo em leitura; isto é a trava de verdade, porque
   * regra crítica não mora no frontend. Corrigir um código é trabalho de
   * migration, com o de/para à vista.
   */
  const codigoParaGravar = anterior
    ? anterior.codigo_curto
    : cliente.codigo_curto;

  const { error } = await supabase
    .from("clientes")
    .update({
      ...cliente,
      codigo_curto: codigoParaGravar,
      emails_extras: emailsExtras,
      telefones_extras: telefonesExtras,
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id);

  if (error) {
    console.error("[clientes.atualizar]", error.message);
    return { ok: false, message: mapDbError(error.message) };
  }

  // Honorários é condição comercial: mudança entra na auditoria com de/para.
  const honorariosMudou =
    anterior != null &&
    Number(anterior.percentual_honorarios_padrao) !==
      cliente.percentual_honorarios_padrao;

  await logAuditEvent({
    acao: "cliente.editado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "cliente",
    entidadeId: id,
    metadata: honorariosMudou
      ? {
          campo: "percentual_honorarios_padrao",
          de: Number(anterior!.percentual_honorarios_padrao),
          para: cliente.percentual_honorarios_padrao,
        }
      : undefined,
  });

  // O produto padrão é a marca do cliente, então o nome dele acompanha o
  // nome fantasia — sempre, sem exceção de "foi editado à mão": ninguém
  // consegue editá-lo (trigger `trg_cliente_produtos_padrao`). Só os
  // produtos comuns ficam intactos.
  //
  // Ordem importa: `clientes` já foi gravado acima, então o trigger vê os
  // dois nomes batendo e deixa passar.
  const nomeMudou =
    anterior != null && anterior.nome_fantasia !== cliente.nome_fantasia;

  if (nomeMudou) {
    const { error: errRename } = await supabase
      .from("cliente_produtos")
      .update({ nome: cliente.nome_fantasia })
      .eq("cliente_id", id)
      .eq("tenant_id", session.activeTenant.id)
      .eq("padrao", true);

    // Falha aqui não desfaz a edição do cliente. O caso esperado é
    // colisão com um produto comum que já usa o nome novo.
    if (errRename) {
      console.error("[clientes.atualizar.rename_produto]", errRename.message);
      return {
        ok: false,
        message:
          "Cliente renomeado, mas a marca principal continuou com o nome antigo — provavelmente já existe outra marca com esse nome neste cliente.",
      };
    }
  }

  // Antes das marcas e dos portais: um erro neles não deixa os CNPJs sem gravar.
  const resCnpjs = await sincronizarCnpjs(supabase, session, id, cnpjs);
  if (!resCnpjs.ok) {
    revalidatePath(`/clientes/${id}`);
    return { ok: false, message: resCnpjs.message };
  }

  const resMarcas = await sincronizarMarcas(
    supabase,
    session.activeTenant.id,
    id,
    marcas,
  );
  if (!resMarcas.ok) {
    revalidatePath(`/clientes/${id}`);
    return { ok: false, message: resMarcas.message };
  }

  const resPortais = await sincronizarPortais(
    supabase,
    session.activeTenant.id,
    id,
    portais,
  );
  if (!resPortais.ok) {
    revalidatePath(`/clientes/${id}`);
    return { ok: false, message: resPortais.message };
  }

  const outrosCnpjs = await lerOutrosCnpjs(supabase, session.activeTenant.id, id);

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${id}`);
  return { ok: true, id, outrosCnpjs };
}

export async function inativarCliente(id: string): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "cadastros.clientes.inativar");
  if (!gate.ok) return gate;
  const supabase = createClient();

  const { error } = await supabase
    .from("clientes")
    .update({ status: "inativo" })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id);

  if (error) {
    console.error("[clientes.inativar]", error.message);
    return { ok: false, message: "Não foi possível inativar." };
  }

  await logAuditEvent({
    acao: "cliente.inativado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "cliente",
    entidadeId: id,
  });

  revalidatePath("/clientes");
  return { ok: true, id };
}

export async function reativarCliente(id: string): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "cadastros.clientes.inativar");
  if (!gate.ok) return gate;
  const supabase = createClient();

  const { error } = await supabase
    .from("clientes")
    .update({ status: "ativo" })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id);

  if (error) {
    console.error("[clientes.reativar]", error.message);
    return { ok: false, message: "Não foi possível reativar." };
  }

  await logAuditEvent({
    acao: "cliente.editado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "cliente",
    entidadeId: id,
    metadata: { acao: "reativado" },
  });

  revalidatePath("/clientes");
  return { ok: true, id };
}
