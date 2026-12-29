/**
 * Tipos compartilhados do domínio ERP California.
 * Espelham os enums e tabelas criados pela migration da Task 001.
 */

import type { DeslocamentosDoReembolso, ReembolsoTipo } from "@/lib/calculos/reembolso";
import type { LiberacaoPagamentosAtrasados } from "@/lib/pagamentos-atrasados";

export type AppRole =
  | "administrador"
  | "gerente_producao"
  | "financeiro"
  | "produtor"
  | "freelancer"
  | "rh"
  | "colaborador";

export type TenantStatus = "ativo" | "inativo";

export type TenantMemberStatus = "ativo" | "inativo";

export interface Tenant {
  id: string;
  nome: string;
  slug: string;
  status: TenantStatus;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  nome: string;
  email: string;
  role: AppRole;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface TenantMember {
  id: string;
  tenant_id: string;
  user_id: string;
  role: AppRole;
  status: TenantMemberStatus;
  created_at: string;
  updated_at: string;
}

export interface TenantMembership {
  tenant: Tenant;
  role: AppRole;
  status: TenantMemberStatus;
}

export interface SessionContext {
  profile: Profile;
  memberships: TenantMembership[];
  /** Tenant "ativo" — no MVP é sempre o primeiro (Agência California). */
  activeTenant: Tenant;
  /** Role do usuário dentro do tenant ativo. */
  activeRole: AppRole;
  /**
   * Empresas "ativas" — subconjunto de `empresas` derivado do cookie
   * `active_empresa_ids`. Array vazio = "todas selecionadas" (sem
   * filtro efetivo em queries).
   */
  activeEmpresas: Empresa[];
  /** Todas as empresas ativas do tenant. Alimenta o multi-select. */
  empresas: Empresa[];
  /**
   * Empresas que o user tem permissao de ver (backfill dá amplo a todo
   * mundo no dia 1). Substitui `empresas` na maioria dos consumidores.
   * Admin do tenant vê todas as ativas do tenant automaticamente (bypass).
   */
  empresasVisiveis: Empresa[];
  /**
   * Por empresa, quais regionais o user pode ver.
   *   - "all": acesso amplo (regional_id=NULL em empresa_members)
   *   - string[]: restrito às regionais listadas
   * Se uma empresa nao aparece no mapa, o user nao tem acesso.
   */
  regionaisVisiveisPorEmpresa: Record<string, "all" | string[]>;
}

export function isAdmin(role: AppRole): boolean {
  return role === "administrador";
}

export function roleLabel(role: AppRole): string {
  switch (role) {
    case "administrador":
      return "Administrador";
    case "gerente_producao":
      // O identificador do banco continua `gerente_producao` (enum em uso);
      // o rótulo virou "Gerente de Projeto" em 18/09/2026, a pedido do
      // Tiago — é o nome que a agência usa.
      return "Gerente de Projeto";
    case "financeiro":
      return "Financeiro";
    case "produtor":
      return "Produtor";
    case "freelancer":
      return "Freelancer";
    case "rh":
      return "RH";
    case "colaborador":
      return "Colaborador";
  }
}

// ---------- Task 002: clientes e fornecedores ----------

export type TipoPessoa = "fisica" | "juridica" | "estrangeira";

/** Rotulo curto do tipo de pessoa pra badges nas listas. */
export function tipoPessoaLabel(tp: TipoPessoa): string {
  return tp === "fisica" ? "PF" : tp === "juridica" ? "PJ" : "EX";
}
export type CadastroStatus = "ativo" | "inativo";

// ---------- Task fornecedor-dados-completos: endereço, banco, PIX ----------

export type TipoContaBancariaFornecedor = "corrente" | "poupanca" | "pagamento";
export type PixTipoChave = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";

/** O meio que uma PP troca quando não paga pelo cadastro (decisão 127).
 *  Desde a decisão 161 (09/10/2026) a tela oferece chave aleatória (`pix`)
 *  e `boleto`; desde a 227 (29/10/2026), também `guia` (taxa, licença ou
 *  alvará de órgão público); desde 16/11/2026, também `link` (link de
 *  pagamento que o fornecedor manda — Mercado Pago, Stripe, PagSeguro…).
 *  `conta` fica para o legado (nenhuma PP o usou). */
export type MeioForaDoCadastro = "pix" | "conta" | "boleto" | "guia" | "link";

/** Os meios pagos pelo documento anexado: sem dado digitado, fora da
 *  remessa, e o envio ao financeiro exige o anexo do tipo do meio. O boleto
 *  pede também a nota (decisão 161); a guia, não (decisão 227). */
export type MeioPeloAnexo = "boleto" | "guia";

export function meioPeloAnexo(meio: string | null | undefined): MeioPeloAnexo | null {
  return meio === "boleto" || meio === "guia" ? meio : null;
}

/**
 * O pagamento fora do cadastro de uma PP, como as telas o leem (decisão
 * 127): o meio trocado, o motivo e SÓ os dados desse meio — o outro meio
 * continua o do cadastro, no documento e na foto. Montado no servidor por
 * `lerPagamentoForaDoCadastro` (`lib/data/foto-pagamento-da-pp.ts`).
 */
/** Quem pediu o pagamento fora do cadastro e quando (decisão 137): o
 *  último evento `fora_do_cadastro` do histórico da PP. */
export interface PedidoForaDoCadastro {
  por_nome: string | null;
  em: string;
}

export interface PagamentoForaDoCadastroDaPP {
  meio: MeioForaDoCadastro;
  /** Opcional desde a decisão 161: o motivo é o meio que o fornecedor
   *  escolheu. As PPs anteriores guardam o que foi digitado. */
  motivo: string | null;
  pix_tipo: PixTipoChave | null;
  pix_chave: string | null;
  banco_codigo: string | null;
  banco_nome: string | null;
  agencia: string | null;
  agencia_dv: string | null;
  conta: string | null;
  conta_dv: string | null;
  tipo_conta: TipoContaBancariaFornecedor | null;
  /** 16/11/2026: a URL do link de pagamento, quando `meio === "link"`. */
  pagamento_link: string | null;
}

export type UF =
  | "AC" | "AL" | "AP" | "AM" | "BA" | "CE" | "DF" | "ES" | "GO"
  | "MA" | "MT" | "MS" | "MG" | "PA" | "PB" | "PR" | "PE" | "PI"
  | "RJ" | "RN" | "RS" | "RO" | "RR" | "SC" | "SP" | "SE" | "TO";

// ---------- Task 009: empresas (múltiplos CNPJs por tenant) ----------

export interface Empresa {
  id: string;
  tenant_id: string;
  razao_social: string;
  nome_fantasia: string | null;
  cnpj: string;                  // 14 dígitos
  inscricao_estadual: string | null;
  inscricao_municipal: string | null;
  logradouro: string;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string;
  uf: UF;
  cep: string;                   // 8 dígitos
  telefone: string | null;       // 10 ou 11 dígitos
  email: string | null;
  local_pagamento: string | null;
  instrucoes_nf: string | null;
  principal: boolean;
  ativo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Cliente {
  id: string;
  tenant_id: string;
  nome_fantasia: string;
  codigo_curto: string;
  razao_social: string | null;
  cnpj: string | null;
  email: string | null;
  telefone: string | null;
  /** E-mails adicionais, além de `email`. Sem rótulo e sem ordem
   *  explícita: a ordem do array é a que a tela mostra (09/09/2026). */
  emails_extras: string[];
  /** Telefones adicionais, além de `telefone`. Só dígitos, como o
   *  principal. */
  telefones_extras: string[];
  observacoes: string | null;
  status: CadastroStatus;
  /** Percentual de honorários padrão do cliente. É com ele que toda versão
   *  de orçamento do cliente nasce; o campo fica travado nas telas de
   *  criação e só `administrador` altera, pelo "Editar" da versão. Mudar
   *  aqui não mexe em versões já criadas. */
  percentual_honorarios_padrao: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Fornecedor {
  id: string;
  tenant_id: string;
  tipo_pessoa: TipoPessoa;
  nome: string;
  /** Faz mútuo com o grupo sem ter conta no sistema (decisão 230). */
  empresa_de_fora?: boolean;
  razao_social: string | null;
  cpf_cnpj: string | null;
  email: string | null;
  telefone: string | null;
  observacoes: string | null;
  status: CadastroStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;

  // Endereço estruturado (Task fornecedor-dados-completos)
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: UF | null;

  // Dados bancários
  banco_codigo: string | null;
  banco_nome: string | null;
  agencia: string | null;
  agencia_dv: string | null;
  conta: string | null;
  conta_dv: string | null;
  tipo_conta: TipoContaBancariaFornecedor | null;

  // PIX
  pix_tipo: PixTipoChave | null;
  pix_chave: string | null;

  // Módulo fiscal (02/10/2026): regime tributário, da consulta do CNPJ.
  regime_tributario: RegimeTributarioFornecedor | null;
  /** O regime que a consulta do CNPJ indicou (decisão 142): Simples, MEI
   *  ou `normal` (nenhum dos dois: "Lucro Presumido ou Real", decisão 179).
   *  Diferente de `regime_tributario` = alterado manualmente. */
  regime_consulta: RegimeTributarioFornecedor | null;
  /** A data de opção pelo Simples ou pelo MEI que a consulta trouxe
   *  ("AAAA-MM-DD"); nula no regime normal ou sem a data (decisão 142). */
  regime_desde: string | null;
  /** O dia da consulta que deu `regime_consulta`, valha ou não o regime
   *  gravado (até a decisão 142, só quando o gravado era o indicado). */
  regime_consultado_em: string | null;
  declaracao_simples_recebida: boolean;
  /** O arquivo da declaração de optante do Simples, no bucket privado
   *  `fornecedores` (`<tenant>/declaracoes/<uuid>-<nome>`, decisão 142). */
  declaracao_simples_path: string | null;
  /** Decisão 161: sem conta nem PIX fixos — a cada PP o fornecedor manda
   *  um boleto ou uma chave aleatória. Marcado, conta e PIX ficam vazios
   *  (CHECK `fornecedores_sem_dados_pagamento_vazio`). */
  sem_dados_pagamento: boolean;
  /** Decisão 166: a subclasse do CNAE 2.3 (7 dígitos, sem pontuação),
   *  obrigatória na pessoa jurídica. Nula = cadastro anterior a 09/10/2026,
   *  que ainda não passou pela revisão: a PP dele não é gerada. */
  cnae: string | null;
}

// ---------- Task 007: projetos ----------

export type ProjetoStatus = "ativo" | "arquivado";

export interface Projeto {
  id: string;
  tenant_id: string;
  empresa_id: string;
  codigo: string;
  nome: string;
  /** Saiu do formulário no handoff de 30/07/2026; a coluna e os dados
   *  gravados continuam (a busca da lista ainda casa por campanha). */
  campanha: string | null;
  categoria_id: string | null;
  /** LEGADO desde a decisão 215 (26/10/2026): o cliente é do orçamento
   *  (`Orcamento.cliente_id`) e do job. Os projetos anteriores guardam o
   *  que tinham; os novos ficam sem. Não ler para saber o cliente de um
   *  job ou orçamento. */
  cliente_id: string | null;
  /** LEGADO desde a decisão 215, como `cliente_id`. Marca que o JOB leva ao financeiro (`cliente_produtos`), copiada para
   *  `jobs.produto` no envio para abertura. Desde a decisão 133
   *  (30/09/2026) o projeto aceita mais de uma marca: as escolhidas vivem
   *  em `projeto_marcas`, e esta coluna guarda a única escolhida ou, com
   *  mais de uma, a marca geral do cliente (`padrao`, PRD-01) — ver
   *  `lib/marcas-do-projeto.ts`. Nullable no banco por causa dos projetos
   *  anteriores a 06/08/2026; obrigatória no formulário. */
  produto_id: string | null;
  /** Compatibilidade: primeiro responsável selecionado. A lista completa
   *  vive em `projeto_responsaveis`. Não confundir com `created_by`, que
   *  registra quem cadastrou o projeto. Nulo só no projeto de pagamentos
   *  (decisão 266), que nasce por baixo do job de pagamentos. */
  responsavel_id: string | null;
  /** Projeto da produção do job de pagamentos (decisão 266): fica fora de
   *  Orçamentos. */
  de_pagamentos: boolean;
  /** Compatibilidade: primeira regional selecionada. A lista completa vive
   *  em `projeto_regionais`. */
  regional_id: string | null;
  /** Legado: Cidade saiu do formulário do projeto em 06/08/2026 e passou a
   *  ser informada no orçamento. A coluna e os dados continuam. */
  cidade_id: string | null;
  status: ProjetoStatus;
  data_inicio_prevista: string;
  data_fim_prevista: string | null;
  descricao: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export function projetoStatusLabel(s: ProjetoStatus): string {
  switch (s) {
    case "ativo":
      return "Ativo";
    case "arquivado":
      return "Arquivado";
  }
}

// ---------- Task 003: orçamentos ----------

export type OrcamentoStatus =
  | "rascunho"
  | "em_revisao"
  | "enviado_cliente"
  | "aprovado"
  | "job_criado"
  | "recusado"
  | "cancelado";

export interface Orcamento {
  id: string;
  tenant_id: string;
  empresa_id: string;
  projeto_id: string;
  codigo: string;
  nome: string;
  status: OrcamentoStatus;
  versao_aprovada_id: string | null;
  categoria_id: string | null;
  /** Cliente e marca do orçamento (decisão 215): saíram do projeto. O job
   *  herda os dois (`jobs.cliente_id`, mantido pelo banco, e
   *  `jobs.produto_id`). */
  cliente_id: string;
  produto_id: string | null;
  /** Serviço do job deste orçamento. Desceu do projeto em 02/09/2026 e lê
   *  `categorias_dominio` com escopo `projeto` — lista diferente da
   *  `categoria_id` acima, que usa escopo `orcamento`. */
  servico_id: string | null;
  /** Contexto escrito já no orçamento. Pré-preenche o Descritivo do envio
   *  para abertura (`jobs.observacoes`), onde segue editável. */
  descritivo: string | null;
  /** Uma das regionais cadastradas no projeto. */
  regional_id: string | null;
  cidade_id: string | null;
  /** Vira `jobs.responsavel_id` na abertura. */
  gp_responsavel_id: string | null;
  /** Vira `jobs.produtor_id` na abertura. */
  produtor_id: string | null;
  data_inicio_prevista: string | null;
  data_fim_prevista: string | null;
  /** Decisão 118: o orçamento arquivado sai da visão agregada e das abas
   *  do projeto, e fica só leitura até o Reativar. Não é status — o status
   *  de antes fica intacto. Nulo = ativo. */
  arquivado_em: string | null;
  arquivado_por: string | null;
  /** Uuid do rascunho da visão agregada que criou o orçamento. O índice
   *  único impede o mesmo rascunho de virar dois orçamentos (06/10/2026).
   *  Nulo quando nasceu por outro caminho. Só o servidor grava. */
  chave_rascunho: string | null;
  /** Decisão 287: a planilha escolhida no serviço Mídia. Nula = a da
   *  categoria (ver `modeloEfetivoDaPlanilha`). Com `tradicional`, o
   *  planejado é o orçado (trigger `planejado_espelha_orcado`). */
  planilha_midia: PlanilhaDaMidia | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Status que não se escolhem mais (decisão 117, 28/09/2026). Eram do
 *  campo Status do "Editar orçamento", que saiu: o status passou a ser só
 *  do sistema. Continuam no enum do banco; o orçamento que ainda estiver
 *  num deles volta a `rascunho` no Reativar. */
export const ORCAMENTO_STATUS_MANUAIS_ANTIGOS: OrcamentoStatus[] = [
  "enviado_cliente",
  "recusado",
  "cancelado",
];

export function orcamentoStatusLabel(s: OrcamentoStatus): string {
  switch (s) {
    case "rascunho":
      return "Rascunho";
    case "em_revisao":
      return "Em revisão";
    case "enviado_cliente":
      return "Enviado ao cliente";
    case "aprovado":
      return "Aprovado";
    case "job_criado":
      return "Job criado";
    case "recusado":
      return "Recusado";
    case "cancelado":
      return "Cancelado";
  }
}

// ---------- Task 004: versões e itens ----------

export type VersaoOrcamentoStatus =
  | "rascunho"
  | "em_revisao"
  | "enviada_cliente"
  | "aprovada"
  | "reprovada"
  | "substituida"
  | "cancelada";

/** Espelha o enum `public.tipo_custo` no Postgres, na mesma ordem.
 *  `A` = A · Direto e `F` = F · Externo — as letras "cruas" ficaram com o
 *  comportamento que já era o delas antes da subdivisão, então os dados
 *  gravados não precisaram de backfill.
 *  As alavancas de cálculo de cada tipo estão em `REGRAS_TIPO_CUSTO`
 *  (lib/calculos/versao-totais.ts). */
export type TipoCusto = "A" | "AR" | "B" | "C" | "D" | "F" | "FI";

export interface VersaoOrcamento {
  id: string;
  tenant_id: string;
  orcamento_id: string;
  numero_versao: number;
  nome: string | null;
  status: VersaoOrcamentoStatus;
  /** Moeda dos VALORES da planilha. Segue **BRL inclusive no orçamento
   *  internacional**: lá os valores continuam sendo digitados em reais, e
   *  só a coluna calculada está na moeda de fora. É este campo que vai
   *  para `formatCurrency` na planilha inteira. */
  moeda: string;
  /** Taxa de câmbio de `moeda`. Segue 1. **A conversão do internacional
   *  não passa por aqui** — é `cambio_compra`. */
  taxa_cambio: number;
  /** Código ISO da moeda estrangeira da planilha internacional: "USD",
   *  "GBP". `null` fora dela. Aparece no cabeçalho da coluna calculada e
   *  na cadeia de faturamento. */
  moeda_estrangeira: string | null;
  /** Taxa de **compra** — a única que converte (decisão 072). Na planilha
   *  modelo é `B15`, a cotação do dia menos 0,20. */
  cambio_compra: number | null;
  /** No orçamento internacional este campo é o **FEE** — mesmo lugar na
   *  cadeia, outro nome na tela. */
  percentual_honorarios: number;
  percentual_imposto: number;
  /** Int. taxes retidas no exterior, em gross-up sobre (base de imposto +
   *  fee). 18,02% na planilha modelo. **Zero fora do internacional**, e é
   *  esse zero que faz o fechamento nacional continuar o de sempre. */
  percentual_int_taxes: number;
  /** Custos de transação internacional, em BRL. Entram depois do total
   *  recebido no exterior e não compõem base de imposto. */
  int_transaction_costs: number;
  /** Cotação do dia. Registro de conferência — quem converte é
   *  `taxa_cambio`. */
  cambio_cotacao: number | null;
  /** Taxa de venda. Só registro; não entra em conta nenhuma. */
  cambio_venda: number | null;
  /** Data da cotação registrada em `cambio_cotacao`. */
  cambio_data: string | null;
  /** Exceção no fechamento do internacional (decisão 206): por que esta
   *  versão sai do padrão (int. taxes 18,02%, impostos BR 19,53%, sem custo
   *  de transação). Nulo = versão no padrão. Só o administrador grava. */
  excecao_fechamento_motivo: string | null;
  excecao_fechamento_por: string | null;
  excecao_fechamento_em: string | null;
  /** Orçamento de save INTEIRO (decisão 154, que revê a 028 §10): todas as
   *  linhas geram save e a linha nova já nasce em save. Liga e desliga só
   *  pelo menu "Save" (`versao_save_gerar_tudo` / `versao_save_retirar_tudo`);
   *  ligado, uma linha não sai do save sozinha. */
  save_por_padrao: boolean;
  /** Orçamento que CONSOME o saldo de um job inteiro (decisão 154): toda
   *  linha consome o próprio orçado desse job, e o valor que passaria do
   *  saldo não grava. Exclui `save_por_padrao`. Nulo = sem esse modo. */
  save_consumo_job_id: string | null;
  /** Orçamento que consome um SAVE AVULSO inteiro (decisão 247), como o
   *  `save_consumo_job_id` faz com o saldo de um job. Exclui os outros dois
   *  modos. Nulo = sem esse modo. */
  save_consumo_avulso_id: string | null;
  /** Só Mídia Off (decisão 147): a parte do negociado que fica com o
   *  veículo, em %. 80 nas planilhas de referência. Nos outros modelos fica
   *  no padrão e ninguém lê. */
  percentual_veiculo: number;
  /** Só Mídia Off (decisão 147): sobre o que correm os honorários — o
   *  negociado ou o líquido do veículo (contrato da AMBEV). */
  base_honorarios: BaseHonorariosMidia;
  /** Decisão 287: a base dos honorários nos meios digitais da planilha de
   *  mídia — a nota da plataforma (a verba) ou o veiculado. */
  comissao_digital_base: "nota" | "veiculado";
  aprovado_em: string | null;
  aprovado_por: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Base dos honorários da Mídia Off (decisão 147). */
export type BaseHonorariosMidia = "negociado" | "liquido";

/** Como o meio da Mídia Off é comprado (decisão 147): grade de inserções
 *  por dia (TV e rádio) ou período (OOH, DOOH, portais). */
export type FormaDeCompraMidia = "grade" | "periodo";

export interface VersaoOrcamentoGrupo {
  id: string;
  tenant_id: string;
  versao_orcamento_id: string;
  nome: string;
  ordem: number;
  /** Mês do grupo no modelo mensal (`versoes_orcamento_meses`). `null` nos
   *  modelos nacional e internacional. Os itens herdam o mês pelo grupo —
   *  não existe mês no item (decisão 078). */
  mes_id: string | null;
  /** Só Mídia Off (decisão 147): o meio do grupo ("TV Fechada"), a forma
   *  de compra e o formato. O grupo de mídia é um meio num mês; o nome é
   *  "meio · formato", e meio + formato identificam o meio na versão.
   *  `null` nos outros modelos. */
  meio: string | null;
  forma_compra: FormaDeCompraMidia | null;
  formato: string | null;
  created_at: string;
  updated_at: string;
}

/** Um mês da versão de orçamento do modelo mensal (decisão 078). De 1 a 3
 *  por versão, todos no mesmo trimestre civil — o banco confere. */
export interface VersaoOrcamentoMes {
  id: string;
  tenant_id: string;
  versao_orcamento_id: string;
  /** Primeiro dia do mês de referência, `YYYY-MM-01`. */
  mes: string;
  /** Decisão 219: a errata do job que incluiu o mês na versão aprovada
   *  (o mês que faltou no trimestre). `null` no mês do orçamento. */
  incluido_na_errata_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Categoria {
  id: string;
  tenant_id: string;
  nome: string;
  ativo: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

export interface VersaoOrcamentoItem {
  id: string;
  tenant_id: string;
  versao_orcamento_id: string;
  grupo_id: string;
  ordem: number;
  planilha_origem: string | null;
  item: string;
  tipo_custo: TipoCusto;
  valor_unitario_orcado: number;
  quantidade_orcada: number;
  dias_meses_orcado: number;
  total_orcado: number;
  /** Categoria (opcional). Vive por versão, criada via botão "Nova
   *  categoria" ou auto-preenchida pelo import da col B da planilha. */
  categoria_id: string | null;
  valor_unitario_planejado: number;
  quantidade_planejada: number;
  dias_meses_planejado: number;
  total_planejado: number;
  /** BV líquido congelado na aprovação da versão — quanto o PLANEJADO
   *  deduz na vista Líquido. `null` enquanto a versão está aberta: aí a
   *  dedução é calculada na hora, a partir do BV vigente. Depois da
   *  aprovação o BV ainda muda (na planilha do job), e o planejado NÃO
   *  pode acompanhar — por isso o congelamento. */
  bv_liquido_planejado: number | null;

  /** A linha gera SAVE: o cliente paga nesta nota, o serviço não acontece
   *  neste projeto e o valor vira crédito dele para um projeto seguinte.
   *  Sai da base do VALOR DO JOB e permanece na do FATURAMENTO
   *  (docs/decisions/028-save-entre-jobs.md). */
  em_save: boolean;
  /** Quanto desta linha é pago por saldo de save de outro job. Sai da base
   *  do FATURAMENTO — já foi faturado lá — e fica na do VALOR DO JOB.
   *  Mantida por trigger a partir de `saves_consumos`; não escrever à mão. */
  save_consumido: number;
  /** Quem marcou a linha como save, e quando (decisão 099). Preenchidos por
   *  trigger; `null` na linha sem save e no save marcado antes de 22/09/2026. */
  save_marcado_por: string | null;
  save_marcado_em: string | null;
  /** O planejado que o save zerou, para devolver quando o save sai da linha
   *  (recusa, cancelamento ou retirada). Preenchido por trigger. */
  planejado_antes_save: PlanejadoAntesDoSave | null;
  /** Legado do modelo antes de haver tabela de fornecedores por item.
   *  Mantido nullable no banco; não é mais usado nas telas. */
  fornecedor_id: string | null;
  /** Legado; não é mais usado nas telas. */
  observacoes: string | null;
  // ---- Só Mídia Off (decisão 147). Nos outros modelos ficam nulos.
  // Na linha de mídia, o ORÇADO é o NEGOCIADO: `valor_unitario_orcado` é o
  // unitário negociado; `quantidade_orcada`, as inserções (grade, somadas
  // pelo banco) ou a quantidade (período); `dias_meses_orcado`, 1 (grade)
  // ou os períodos. O veículo é `fornecedor_id`, o programa ou ponto é
  // `item`, e o tipo (A · Direto ou A · Repasse) é `tipo_custo`.
  praca: string | null;
  /** Grade: a peça (A, B…). */
  peca: string | null;
  formato: string | null;
  /** Grade: inserções por dia do mês do grupo, `{ "3": 2 }`. */
  insercoes_por_dia: Record<string, number> | null;
  /** Período: início e fim da veiculação (`YYYY-MM-DD`). */
  data_inicio: string | null;
  data_fim: string | null;
  /** Período: o que é um período ("mês", "bissemanas"…). */
  unidade_periodo: string | null;
  valor_unitario_tabela: number | null;
  /** Desconto sobre a tabela, em % (0 a 100). */
  percentual_desconto: number | null;
  /** Dado do veículo que não entra na conta (faces, impacto). */
  detalhe: string | null;
  /** Decisão 287: a conta da linha na planilha de mídia — 'plataforma' ou
   *  'programatica' (verba + honorários) e nulo (80/20). Quem grava é o
   *  banco, pelo meio do agrupamento. */
  conta_midia: "plataforma" | "programatica" | null;
  /** Decisão 287: o % retido pela plataforma (0 a 100), herdado do
   *  cadastro do veículo; nulo = sem %. */
  percentual_retido: number | null;
  /** Decisão 287: CPM (R$) e CTR (%) da linha digital — só informam. */
  cpm: number | null;
  ctr: number | null;
  created_at: string;
  updated_at: string;
}

/** Os campos de Mídia Off de uma linha que não é de mídia, para quem monta
 *  um `VersaoOrcamentoItem` fora do banco (linha provisória, rascunho). */
export const CAMPOS_DE_MIDIA_VAZIOS = {
  praca: null,
  peca: null,
  formato: null,
  insercoes_por_dia: null,
  data_inicio: null,
  data_fim: null,
  unidade_periodo: null,
  valor_unitario_tabela: null,
  percentual_desconto: null,
  detalhe: null,
  conta_midia: null,
  percentual_retido: null,
  cpm: null,
  ctr: null,
} as const satisfies Pick<
  VersaoOrcamentoItem,
  | "praca"
  | "peca"
  | "formato"
  | "insercoes_por_dia"
  | "data_inicio"
  | "data_fim"
  | "unidade_periodo"
  | "valor_unitario_tabela"
  | "percentual_desconto"
  | "detalhe"
  | "conta_midia"
  | "percentual_retido"
  | "cpm"
  | "ctr"
>;

/** O fornecedor que é veículo de mídia (decisão 147): os meios que ele
 *  vende — o primeiro é o principal — e a praça. */
export interface VeiculoMidia {
  id: string;
  tenant_id: string;
  fornecedor_id: string;
  meios: string[];
  praca: string | null;
  /** Decisão 287: o % que a plataforma digital retém da verba (0 a 100);
   *  as linhas novas da planilha herdam. Nulo = sem %. */
  percentual_retido: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Status editáveis manualmente. `aprovada` é setada pela ação de
 *  aprovação (Fase E). */
export const VERSAO_STATUS_EDITAVEIS: VersaoOrcamentoStatus[] = [
  "rascunho",
  "em_revisao",
  "enviada_cliente",
  "reprovada",
  "substituida",
  "cancelada",
];

export function versaoStatusLabel(s: VersaoOrcamentoStatus): string {
  switch (s) {
    case "rascunho":
      return "Rascunho";
    case "em_revisao":
      return "Em revisão";
    case "enviada_cliente":
      return "Enviada ao cliente";
    case "aprovada":
      return "Aprovada";
    case "reprovada":
      return "Reprovada";
    case "substituida":
      return "Substituída";
    case "cancelada":
      return "Cancelada";
  }
}

/** Rótulos curtos dos tipos de custo (aparecem em tabelas/badges). */
export function tipoCustoLabel(t: TipoCusto): string {
  switch (t) {
    case "A":
      return "A · Direto";
    case "AR":
      return "A · Repasse";
    case "B":
      return "B · Bi-trib.";
    case "C":
      return "C · Sem honor.";
    case "D":
      return "D · Interno";
    case "F":
      return "F · Externo";
    case "FI":
      return "F · Interno";
  }
}

// ---------- BV por item (bonificação do fornecedor) ----------

/**
 * Onde mora o item a que o BV se refere — e, portanto, por qual chave
 * ele é gravado.
 *
 * São dois espaços de id diferentes, e confundi-los foi exatamente o bug
 * da decisão 071: a planilha do job mandava o id da CÓPIA para uma action
 * que procurava na VERSÃO, e o Salvar respondia "Item não encontrado."
 * com a lista aparecendo certa na tela. Por isso a chave é marcada, e
 * não uma string solta.
 *
 * - `versao`: `versoes_orcamento_itens.id` — a linha existe no orçamento
 *   aprovado. É o caminho da tela de Orçamentos e o da maioria das
 *   linhas do job.
 * - `job`: `jobs_itens_orcado.id` — a linha só existe na planilha do
 *   job. É o caso da linha nascida de errata, que a decisão 073 passou a
 *   aceitar.
 */
export type ChaveItemBv =
  | { espaco: "versao"; id: string }
  | { espaco: "job"; id: string };

/**
 * A chave como o DIALOG a carrega — os dois espaços do servidor mais o
 * rascunho.
 *
 * No editor de rascunho o item ainda não existe no banco: o BV vive no
 * estado do React e a chave é a da linha local, que só o adaptador
 * entende. Ela nunca chega a uma Server Action, e é por isso que fica
 * fora de `ChaveItemBv` em vez de virar mais um caso lá dentro.
 */
export type ChaveBvNoDialog =
  | ChaveItemBv
  | { espaco: "rascunho"; id: string };

/** Situação da negociação do BV com o fornecedor.
 *  `cancelado` zera o valor para efeito de conta — o registro fica no
 *  item como histórico do que foi negociado e caiu. */
export type BvSituacao =
  | "a_negociar"
  | "confirmado"
  | "recebido"
  | "cancelado";

export const BV_SITUACOES: BvSituacao[] = [
  "a_negociar",
  "confirmado",
  "recebido",
  "cancelado",
];

export function bvSituacaoLabel(s: BvSituacao): string {
  switch (s) {
    case "a_negociar":
      return "A negociar";
    case "confirmado":
      return "Confirmado";
    case "recebido":
      return "Recebido";
    case "cancelado":
      return "Cancelado";
  }
}

/** BV de um item de custo tipo A: a parcela que o fornecedor devolve à
 *  California. Registro único por item (`uniq_bv_item`), compartilhado
 *  entre a tela de Orçamentos e a de Jobs — as duas apontam para o mesmo
 *  item da versão. */
export interface ItemBv {
  id: string;
  tenant_id: string;
  /** Chave do BV na planilha do ORÇAMENTO. `null` no BV de linha nascida
   *  de errata, que desde a decisão 073 se endereça só pela cópia do job. */
  item_versao_id: string | null;
  /** Chave do BV na planilha do JOB. Preenchida na criação do BV e no
   *  envio para abertura; é por ela que a planilha do job lê (27/08/2026). */
  job_item_orcado_id: string | null;
  /** Opcional no orçamento: dá pra lançar o valor antes de fechar com
   *  quem. Fica em falta destacada no acompanhamento do job. */
  fornecedor_id: string | null;
  valor: number;
  prazo_repasse: string | null;
  /** Alíquota do imposto DESTE BV, em pontos percentuais (19.53 =
   *  19,53%). `null` enquanto se negocia; obrigatória para confirmar, que
   *  é o envio ao contas a receber (decisão 062, 08/09/2026).
   *
   *  Não alimenta a planilha: o REALIZADO desconta o BV **bruto**. Ela
   *  serve ao que o financeiro emite, e ao líquido que o formulário
   *  mostra. Antes de 08/09/2026 a alíquota vinha do job. */
  percentual_imposto: number | null;
  situacao: BvSituacao;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ---------- Task 004 fase F: importação de planilha ----------

export interface OrcamentoImportacao {
  id: string;
  tenant_id: string;
  orcamento_id: string;
  versao_orcamento_id: string | null;
  /** Nulo desde a decisão 129 (29/09/2026): o arquivo importado é
   *  descartado logo depois da importação. */
  arquivo_path: string | null;
  arquivo_nome_original: string;
  arquivo_tamanho_bytes: number;
  aba_origem: string | null;
  linhas_lidas: number;
  linhas_importadas: number;
  linhas_ignoradas: number;
  warnings: ImportacaoWarning[];
  created_by: string | null;
  created_at: string;
}

/** Aviso emitido pelo parser da planilha durante o preview / importação. */
export interface ImportacaoWarning {
  /** Linha 1-based do XLSX onde o problema apareceu. */
  linha: number;
  /** Coluna (letra) opcional para navegação. */
  coluna?: string;
  /** Mensagem legível pelo admin. */
  motivo: string;
  /** Severidade: 'ignorada' = linha descartada; 'ajuste' = importada com fallback. */
  severidade: "ignorada" | "ajuste";
}

// ---------- Categorias de domínio (projeto + orçamento) ----------

/**
 * O escopo 'job' existiu até 19/08/2026 como vocabulário só do
 * financeiro. A decisão 019 fez a categoria do job ser a do orçamento, e
 * a migration `20260819000001` apagou as linhas — ver o handoff do
 * financeiro.
 */
export type CategoriaDominioEscopo = "projeto" | "orcamento";

/**
 * Qual fechamento a versão do orçamento desta categoria usa.
 *
 * **É este campo, e nunca o nome, que decide a conta.** `categorias_dominio`
 * é lista que o usuário edita em /orcamentos/categorias; casar a cadeia
 * internacional com a string "Internacional" quebraria no dia em que
 * alguém renomeasse a categoria (decisão 072).
 *
 * Categoria com modelo ≠ `nacional` é travada no banco pelo trigger
 * `trg_categoria_modelo_proprio_travado`: nome, escopo e o próprio modelo
 * só mudam por migration. Ativar e desativar seguem livres.
 *
 * Modelo novo é **valor novo neste union + valor novo no enum do
 * Postgres** — mudança aditiva nos dois lados.
 *
 * `mensal` (decisão 078): Fee e Always On. A versão tem de 1 a 3 meses do
 * mesmo trimestre civil, cada um com seus grupos; o fechamento de cada mês
 * é o nacional.
 *
 * `midia_off` (decisão 147): Mídia Off. A versão tem os meses da campanha
 * inteira (sem a trava do trimestre), e cada mês tem os seus meios — um
 * grupo por meio, em grade de inserções ou por período. A conta é a da
 * mídia (`lib/calculos/midia-off.ts`), não a nacional.
 */
export type CategoriaModeloPlanilha =
  | "nacional"
  | "internacional"
  | "mensal"
  | "midia_off";

/** Decisão 287: no serviço Mídia, a planilha escolhida no orçamento — a de
 *  mídia (modelo `midia_off`) ou a tradicional, que desde a decisão 300 é a
 *  planilha mensal do Fee e do Always On (modelo `mensal`). Nula nos
 *  orçamentos de antes e nos de outros serviços: vale a da categoria.
 *  `orcamentos.planilha_midia`. */
export type PlanilhaDaMidia = "midia" | "tradicional";

/** O modelo da planilha de um orçamento (decisão 287): a escolha do serviço
 *  Mídia e, sem ela, o da categoria. A mesma regra do banco
 *  (`modelo_efetivo_da_planilha`). */
export function modeloEfetivoDaPlanilha(
  planilhaMidia: PlanilhaDaMidia | string | null | undefined,
  modeloDaCategoria: CategoriaModeloPlanilha | null | undefined,
): CategoriaModeloPlanilha {
  if (planilhaMidia === "midia") return "midia_off";
  // Decisão 300: a tradicional da Mídia tem meses, Total e faturamento por
  // mês, como o Fee e o Always On.
  if (planilhaMidia === "tradicional") return "mensal";
  return modeloDaCategoria ?? "nacional";
}

/** O mesmo, a partir do embed do orçamento —
 *  `orcamento:orcamentos(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha))`.
 *  Quem lê o job pelo orçamento tem de pedir os DOIS campos no select. */
export function modeloDoOrcamentoEmbutido(
  orcamento:
    | {
        planilha_midia?: string | null;
        categoria?: { modelo_planilha?: string | null } | null;
      }
    | null
    | undefined,
): CategoriaModeloPlanilha {
  return modeloEfetivoDaPlanilha(
    orcamento?.planilha_midia,
    (orcamento?.categoria?.modelo_planilha ?? null) as CategoriaModeloPlanilha | null,
  );
}

export interface CategoriaDominio {
  id: string;
  tenant_id: string;
  escopo: CategoriaDominioEscopo;
  nome: string;
  ativo: boolean;
  modelo_planilha: CategoriaModeloPlanilha;
  /** Categoria de orçamento que só vale para UM serviço (decisão 078):
   *  preenchida, o orçamento com esta categoria precisa ter este serviço,
   *  e o serviço só aceita as categorias exclusivas dele. Nas categorias
   *  de escopo `projeto` (os serviços) é sempre `null`. */
  servico_exclusivo_id: string | null;
  /** Serviço (escopo `projeto`) de investimento interno da California
   *  (decisão 105): o orçamento só aceita custo FI, o planejado acompanha o
   *  orçado e não há save. Hoje só o serviço Interno. Nas categorias de
   *  escopo `orcamento` é sempre `false`. */
  investimento_interno: boolean;
  /** Categoria exclusiva de outro serviço que TAMBÉM vale para o serviço
   *  de investimento interno (decisão 105). Hoje só a Always On. */
  aceita_servico_interno: boolean;
  /** O serviço e a categoria Pagamentos (decisão 266): do sistema, só do
   *  job de pagamentos. Não aparecem para escolha nem no cadastro. */
  job_de_pagamentos: boolean;
  /** Categoria que aparece nas listas, travada, e não pode ser escolhida:
   *  o modelo de planilha dela ainda está em construção (decisão 131). Hoje
   *  só a Mídia Off. Escrita só por migration. */
  em_breve: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export function categoriaDominioEscopoLabel(e: CategoriaDominioEscopo): string {
  switch (e) {
    case "projeto":
      return "Projeto";
    case "orcamento":
      return "Orçamento";
  }
}

// ---------- Regionais ----------

export interface Regional {
  id: string;
  tenant_id: string;
  empresa_id: string;
  nome: string;
  ativo: boolean;
  /**
   * Falso = regional só de folha (a AMBEV, centro de custo da equipe que o
   * cliente reembolsa): vale no RH, na folha e no financeiro, mas nunca é
   * opção em projeto, orçamento ou job. O banco recusa. Decisão 134.
   */
  disponivel_em_projetos: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ---------- Cidades ----------

/** Origem do registro. `ibge` = importado da API pública; `manual` = criado
 *  pelo usuário. Cidade IBGE sempre tem `uf` e `ibge_codigo` (constraint). */
export type CidadeFonte = "manual" | "ibge";

/** Cadastro próprio (não é o texto livre de `jobs.cidade`): o projeto
 *  referencia por FK para padronizar o dado. Combobox do orçamento
 *  aceita seleção da lista local e sugestões da API do IBGE
 *  (ver `lib/data/ibge-municipios.ts`). */
export interface Cidade {
  id: string;
  tenant_id: string;
  nome: string;
  ativo: boolean;
  /** UF de 2 letras (RJ, BA...). Null em cidades manuais legadas sem estado. */
  uf: string | null;
  /** Código IBGE de 7 dígitos. Null quando `fonte='manual'`. */
  ibge_codigo: string | null;
  fonte: CidadeFonte;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ---------- Produtos do cliente ----------

/** Escopo é o CLIENTE, não o tenant: cada cliente tem sua própria lista,
 *  gerenciada dentro da tela dele. O código é sequencial por cliente. */
export interface ClienteProduto {
  id: string;
  tenant_id: string;
  cliente_id: string;
  nome: string;
  codigo: string;
  ativo: boolean;
  /** Produto que representa a marca do cliente — a matriz, quando não há
   *  outras marcas no guarda-chuva. Existe um por cliente, nasce junto
   *  com ele e não pode ser apagado, inativado nem renomeado à mão: o
   *  nome acompanha o nome fantasia. Trigger `trg_cliente_produtos_padrao`
   *  garante isso no banco, não só na server action. */
  padrao: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Marca escolhida num projeto (decisão 133). Uma linha por par; a marca
 *  que o job leva fica em `projetos.produto_id`. */
export interface ProjetoMarca {
  id: string;
  tenant_id: string;
  projeto_id: string;
  produto_id: string;
  created_at: string;
}

// ---------- Jobs ----------

/**
 * `em_producao` continua no enum do banco mas saiu do fluxo: ele nunca
 * separou nada — todos os gates de negócio aceitavam `aberto` OU
 * `em_producao` de forma idêntica, e a única diferença era ser um degrau
 * obrigatório até o encerramento. Job aberto pelo financeiro fica
 * "Aberto" até ser encerrado.
 */
export type JobStatus =
  | "aguardando_abertura"
  | "rejeitado_financeiro"
  | "aberto"
  | "em_producao"
  | "encerrado"
  | "cancelado"
  | "finalizado";

export interface Job {
  id: string;
  tenant_id: string;
  empresa_id: string;
  codigo: string;
  projeto_id: string;
  orcamento_id: string;
  versao_orcamento_aprovada_id: string;
  nome: string;
  produto: string | null;
  /** NOT NULL no banco desde 10/09/2026 (decisão 069): a regional do job é
   *  a FONTE da regional de tudo que nasce dele — PP, avulsa, título,
   *  previsão, save. Job sem regional não existe mais. */
  regional_id: string;
  cidade: string | null;
  data_inicio_prevista: string | null;
  data_fim_prevista: string | null;
  /** GP responsável, herdado do orçamento na abertura. Nulo só no job de
   *  pagamentos (decisão 266; o banco cobra pela
   *  `chk_jobs_gp_vazio_so_no_de_pagamentos`). */
  responsavel_id: string | null;
  /** Produtor responsável, herdado do orçamento na abertura. */
  produtor_id: string | null;
  /** Job de pagamentos (decisão 266): criado pelo financeiro já aberto,
   *  sem GP nem produtor, cliente = a própria empresa; do Interno só o "não
   *  fatura" — planejado livre, orçado zero e linhas sem errata. */
  de_pagamentos: boolean;
  /** Decisão 174: o Produtor Responsável envia PPs deste job ao
   *  financeiro, como o GP. Muda só pela Equipe (GP ou administrador), e
   *  trocar o produtor desliga. */
  produtor_envia_pp: boolean;
  produtor_envia_pp_por: string | null;
  produtor_envia_pp_em: string | null;
  valor_total: number | null;
  /**
   * O que a California emite nota: Σ(AR, B, C) + honorários + imposto.
   * Difere de `valor_total` pelos principais que o cliente paga direto ao
   * fornecedor (A, D, F). Gravado no envio do job e atualizado por errata.
   */
  faturamento_previsto: number | null;
  /** Quanto de `faturamento_previsto` é saldo em save — o principal das
   *  linhas em save mais honorários e imposto proporcionais. Espelho
   *  escrito pelo TypeScript, como o de cima: a `vw_fluxo_caixa` usa este
   *  número para dividir a previsão de recebimento entre "recebimento do
   *  job" e "recebimento do save" (docs/decisions/028). */
  faturamento_save_previsto: number;
  /** Valor do job congelado na abertura — base do card de Erratas. */
  valor_job_abertura: number | null;
  /** Faturamento previsto congelado na abertura — base do card de Erratas. */
  faturamento_previsto_abertura: number | null;
  /**
   * Uma errata mexeu no orçado depois que o financeiro já tinha aberto o
   * job. O status NÃO muda — ele segue aberto e a produção segue emitindo
   * PP e BV. O que reabre é a conferência: previsão de recebimento, curva
   * de desembolso e competência foram calculadas sobre números que a
   * errata acabou de mudar. Enquanto isto for `true`, o job volta ao mural
   * de abertura e o envio para faturamento fica fechado (27/08/2026).
   */
  abertura_em_revisao: boolean;
  /** Quando a errata devolveu o job ao mural. */
  abertura_revisao_desde: string | null;
  /** Errata que devolveu o job ao mural. */
  abertura_revisao_errata_id: string | null;
  /** Decisão 216: job auditado pelo cliente pela Mídia System. Enquanto
   *  `midia_system_liberado_em` é nulo, a PP vai ao financeiro sem NF; só
   *  o financeiro marca e libera. */
  midia_system: boolean;
  midia_system_liberado_em: string | null;
  midia_system_liberado_por: string | null;
  /** Data do EVENTO, informada no envio do job. Obrigatória no
   *  formulário desde 27/08/2026; nula nos jobs abertos antes disso e, desde
   *  a decisão 149, no Fee e no Always On, que não têm evento. */
  data_evento: string | null;
  /** Data prevista para o RECEBIMENTO, informada no envio do job. A
   *  coluna segue `data_prevista_faturamento`: só o rótulo da tela virou
   *  "Data prevista para recebimento", em 27/08/2026. No modelo mensal
   *  (decisão 149) é a data do primeiro mês com faturamento. */
  data_prevista_faturamento: string | null;
  /** Modelo mensal (decisão 149): a data prevista de recebimento de cada
   *  mês, informada no envio — `{ "AAAA-MM-01": "AAAA-MM-DD" }`. Nula fora
   *  do mensal. Pré-preenche as parcelas da abertura no financeiro. */
  recebimento_previsto_por_mes: Record<string, string> | null;
  /**
   * Contexto livre da produção, lido no modal de conferência do financeiro.
   * Aparece na tela como **Descritivo do Job** desde 17/08/2026 — a coluna
   * e o campo continuam `observacoes` (só o rótulo mudou).
   */
  observacoes: string | null;
  status: JobStatus;
  /** Quando a produção enviou o job para encerramento (decisão 087). */
  encerrado_em: string | null;
  /** Quem enviou o job para encerramento (decisão 087). */
  encerrado_por: string | null;
  /** Quando o job ficou encerrado E com todo o faturamento enviado — e
   *  virou `finalizado`. Quem marca é o banco: no encerramento, se o envio
   *  já estiver completo, ou no envio que completa um job encerrado
   *  (decisão 094, que tirou a nota desta conta — era a 087). */
  finalizado_em: string | null;
  /** Quando todo o faturamento previsto do job ficou enviado para
   *  faturamento — no mensal, o último mês. Carimbo do banco; nulo enquanto
   *  falta enviar, e sempre nulo no job sem faturamento. É o que vira o selo
   *  "Em faturamento" (`jobStatusExibido`, decisão 094). */
  faturamento_enviado_em: string | null;
  motivo_rejeicao: string | null;
  /** Quando o financeiro devolveu o job (decisão 136). Não é apagado no
   *  reenvio: a conferência do reenvio mostra a devolução. */
  devolvido_em: string | null;
  /** Quem fez o último envio para abertura, e quando (decisão 136) — o
   *  primeiro ou o reenvio. O primeiro envio é `created_by`/`created_at`. */
  enviado_abertura_por: string | null;
  enviado_abertura_em: string | null;
  /** Job cancelado pelo "Cancelar aprovação" da devolução (decisão 128): o
   *  código dele volta no próximo envio do mesmo orçamento. */
  codigo_reservado: boolean;
  /**
   * Nome do job NO FINANCEIRO. Quando nulo, vale `nome` (o da produção).
   * São dois nomes de propósito: o financeiro renomeia para o uso dele
   * sem renomear o job do GP. Use `nomeDoJobNoFinanceiro()`.
   */
  nome_financeiro: string | null;
  /**
   * Categoria do job (categorias_dominio, escopo 'orcamento'). Herdada do
   * orçamento de origem na abertura, onde o financeiro pode trocá-la sem
   * alterar o orçamento. Nulo é estado legítimo: os 4 jobs mais antigos
   * vieram de orçamentos anteriores à obrigatoriedade da categoria e
   * ficaram sem uma na migração de 19/08/2026.
   */
  categoria_id: string | null;
  /**
   * Serviço do job (categorias_dominio, escopo 'projeto': Always On,
   * Ativação, Fee, Interno). Herdado do orçamento de origem na abertura,
   * onde o financeiro pode trocá-lo sem alterar o orçamento — mesmo
   * contrato de `categoria_id`. Vazio enquanto o job está na fila: aí
   * vale `orcamentos.servico_id` (decisão 055, 07/09/2026).
   */
  servico_id: string | null;
  /**
   * PRIMEIRA competência do rateio (a mais antiga). O rateio completo
   * mora em `jobs_competencias` (decisão 055): o job pode ter de 1 a N
   * competências somando 100%. Estas duas colunas seguem gravadas para o
   * filtro "Ano", a ficha e o aviso das previsões não quebrarem.
   */
  competencia_trimestre: number | null;
  competencia_ano: number | null;
  /**
   * Cópia, no instante da abertura, do planejado dos itens de calha PP
   * (AR, B, C, F, FI) — só o que a California desembolsa. Itens A e D
   * são pagos direto pelo cliente e ficam fora (docs/decisions/004).
   * Zero é legítimo: job 100% A/D abre sem curva. Errata posterior NÃO
   * reescreve — a previsão de caixa não é retroativa.
   */
  custo_previsto_total: number | null;
  data_abertura_financeiro: string | null;
  aberto_por: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Uma linha da view `vw_job_rentabilidade`: um job, com todas as bases
 * agregadas prontas pra fórmula gerencial rodar em memória.
 *
 * A view soma os itens; a fórmula de Result.Op continua em
 * `lib/calculos/versao-totais.ts`. Ver spec 2026-08-28.
 */
export interface LinhaJobRentabilidade {
  job_id: string;
  tenant_id: string;
  empresa_id: string;
  regional_id: string | null;
  cliente_id: string;
  marca_id: string | null;
  job_codigo: string;
  job_nome: string;
  data_abertura_financeiro: string;

  faturamento_previsto: number;
  imposto_previsto: number;
  faturamento_realizado: number;
  imposto_realizado: number;
  custo_realizado: number;
  bv_realizado: number;
  /** Decisão 167: job de Mídia Off sem A · Repasse — o resultado aparece
   *  mesmo sem custo (o A · Direto fica fora do custo do relatório). */
  resultado_sem_custo: boolean;

  /** Save que este job gerou e nenhum job consumiu ainda — a linha "Save a
   *  consumir" do relatório (decisão 103, 24/09/2026). Não é receita de
   *  job nenhum até ser consumido. */
  save_a_consumir_previsto: number;
  save_a_consumir_realizado: number;
  /** O que a nota cobra, save incluído. É o que o Relatório de Faturamento
   *  lê: `faturamento_previsto`/`_realizado` acima são os de rentabilidade,
   *  sem o save (decisão 103). */
  faturamento_previsto_bruto: number;
  faturamento_realizado_bruto: number;
  /** Honorários do job (08/12/2026): no sistema, os itens orçados dos tipos
   *  A, AR, B, D e F (fora do save) × o percentual de honorários do job (no
   *  internacional, o Fee); nulo na Mídia Off. No histórico, o FEE LÍQUIDO da
   *  planilha (coluna Y das abas Res. Jobs). Rentabilidade sem honorários =
   *  resultado − honorários. */
  honorarios_previstos: number | null;
  /** De onde vem a linha: o job do sistema ou um job das abas Res. Jobs do
   *  histórico que não está no sistema (cada job entra uma vez só). */
  origem: "sistema" | "historico";
}

/**
 * Tipo de contato do job. Hoje a aplicação só grava 'cobranca' — quem
 * recebe a cobrança no cliente. O CHECK do banco já aceita 'pagamento'
 * para não exigir migration se o contato de pagamento voltar à mesa
 * (a ideia foi descartada em 17/08/2026 — docs/decisions/012).
 */
export type JobContatoTipo = "cobranca" | "pagamento";

/**
 * Contato informado no modal "Enviar job para abertura", uma linha por
 * pessoa. É contato DO JOB, não do cadastro do cliente: muda de job para
 * job (praça, evento, área que aprovou a verba), por isso é digitado na
 * abertura em vez de herdado de `clientes`.
 */
export interface JobContato {
  id: string;
  tenant_id: string;
  job_id: string;
  tipo: JobContatoTipo;
  nome: string;
  /** Telefone — o único campo opcional da linha. */
  numero: string | null;
  email: string;
  /** Posição no formulário: o primeiro é o contato principal na prática. */
  ordem: number;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

/** Outro CNPJ do cliente (filial ou subsidiária), para a nota sair nele. O
 *  principal fica em `clientes.cnpj` (decisão 362). */
export interface ClienteCnpj {
  id: string;
  tenant_id: string;
  cliente_id: string;
  /** Só os 14 números. */
  cnpj: string;
  nome: string;
  ativo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Um portal de fornecedor do cliente, onde a NF é lançada. */
export interface ClientePortal {
  id: string;
  tenant_id: string;
  cliente_id: string;
  nome: string;
  url: string;
  ativo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * A liberação do job pela produção para o financeiro faturar.
 *
 * Um por job — ou, nos jobs do modelo mensal (Fee e Always On, decisão
 * 078), um por MÊS (`mes`). Enquanto não existe, o job (ou o mês) não
 * aparece na fila de faturamento — a `vw_faturamento_pendente` exige este
 * registro.
 */
export interface JobEnvioFaturamento {
  id: string;
  tenant_id: string;
  job_id: string;
  /** Cópia do `faturamento_previsto` no instante do envio. */
  valor_faturado: number;
  numero_po: string | null;
  /** O vencimento mais cedo das parcelas do envio. */
  data_faturamento: string;
  /**
   * Como o GP quer que a nota seja descrita — o texto que o cliente exige
   * ver na NF. Nulo nos envios anteriores a 31/08/2026 e nos posteriores à
   * decisão 123 (29/09/2026), que guardam o descritivo em cada nota
   * (`JobEnvioFaturamentoNota.descritivo`).
   */
  descricao_nf: string | null;
  /**
   * Histórico: até 31/08/2026 o CNAE era pedido à produção aqui. Saiu do
   * formulário de envio — o CNAE que vale para a nota é o de
   * `Faturamento.cnae`, informado pelo financeiro na emissão.
   */
  cnae: string | null;
  portal_id: string | null;
  /** Snapshot da URL: o cadastro do portal pode mudar depois. */
  portal_url: string | null;
  enviado_em: string;
  enviado_por: string | null;
  /** Mês de referência (primeiro dia) no modelo mensal. Nulo no envio
   *  único dos outros jobs. */
  mes: string | null;
  /** Parte do `valor_faturado` que é receita de save do mês. Só nos
   *  envios com mês; nos outros vale `jobs.faturamento_save_previsto`. */
  valor_save: number | null;
  /** Decisão 188: o envio em lote de que este envio faz parte. Nulo no
   *  envio pela página do job. */
  lote_id: string | null;
  created_at: string;
  updated_at: string;
  /** Decisão 295: soft-delete de rejeição. Preenchido quando financeiro/admin
   *  rejeita o envio antes da emissão da NF. */
  rejeitado_em: string | null;
  /** Quem rejeitou (FK → profiles). */
  rejeitado_por: string | null;
  /** Motivo legível que o GP verá ao abrir o job. Mínimo 10 caracteres. */
  motivo_rejeicao: string | null;
}

/**
 * Envio em lote para faturamento (decisão 188): vários jobs de um mesmo
 * cliente e de uma mesma empresa, enviados de uma vez pela lista de Jobs.
 * Cada job continua com o seu `JobEnvioFaturamento` (com `lote_id`).
 */
export interface EnvioFaturamentoLote {
  id: string;
  tenant_id: string;
  cliente_id: string;
  empresa_id: string;
  /** O mês dos jobs mensais do lote; nulo sem mensal. */
  mes: string | null;
  /** Recado da produção para o financeiro; não sai na nota. */
  observacao: string | null;
  portal_id: string | null;
  portal_url: string | null;
  enviado_por: string | null;
  enviado_em: string;
  created_at: string;
}

/** Como a nota do lote se divide entre os jobs. */
export type RateioDaNotaDoLote = "proporcional" | "job" | "manual";

/**
 * Uma nota que o cliente pediu num envio em lote (decisão 188). A parte de
 * cada job nela é uma `JobEnvioFaturamentoNota` com `lote_nota_id`.
 */
export interface EnvioFaturamentoLoteNota {
  id: string;
  tenant_id: string;
  lote_id: string;
  ordem: number;
  tomador_nome: string | null;
  /** Só dígitos, 14. Nulo no tomador no exterior (184). */
  cnpj: string | null;
  tomador_exterior: boolean;
  valor: number;
  cnae_sugerido: string | null;
  descritivo: string | null;
  rateio: RateioDaNotaDoLote;
  created_at: string;
}

/**
 * Uma parcela do faturamento do job — um vencimento de uma nota do envio.
 *
 * Informada pela produção no envio (decisão do Tiago, 17/08/2026). Até a
 * decisão 123 (29/09/2026) cada parcela era uma nota própria; desde então
 * ela é um vencimento DA NOTA a que pertence (`nota_id`): "uma nota,
 * vários vencimentos". Continua sendo a unidade de saldo do financeiro —
 * a NF emitida a consome, total ou parcialmente. Não confundir com
 * `JobPrevisaoRecebimento`, que diz quando o dinheiro entra.
 */
export interface JobEnvioFaturamentoParcela {
  id: string;
  tenant_id: string;
  envio_id: string;
  job_id: string;
  /** Decisão 123: a nota do envio a que este vencimento pertence. */
  nota_id: string;
  ordem: number;
  valor: number;
  /** Vencimento acordado com o cliente para esta parcela. */
  data_vencimento: string;
  created_at: string;
  updated_at: string;
}

/**
 * Uma nota fiscal do envio para faturamento (decisão 123, 29/09/2026).
 *
 * O valor da nota é a soma das parcelas dela — não há coluna de valor.
 * O CNPJ é do cliente tomador (campo livre no envio, nasce com o do
 * cadastro); CNAE sugerido e descritivo são opcionais. No Faturar o CNAE
 * sugerido aparece como texto de fundo, sem preencher (D3).
 */
export interface JobEnvioFaturamentoNota {
  id: string;
  tenant_id: string;
  envio_id: string;
  job_id: string;
  ordem: number;
  /** Só dígitos, 14. Nulo quando o GP marca o tomador no exterior (184). */
  cnpj: string | null;
  /** Decisão 184: "Tomador no exterior, sem CNPJ" — a nota vai sem CNPJ. */
  tomador_exterior: boolean;
  cnae_sugerido: string | null;
  descritivo: string | null;
  /** Decisão 188: a nota do lote de que esta é a parte do job. */
  lote_nota_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Arquivo da PO anexado no envio (decisão 123). Bucket `envios-faturamento`. */
export interface JobEnvioFaturamentoAnexo {
  id: string;
  tenant_id: string;
  envio_id: string;
  job_id: string;
  /** `{tenant}/{job}/{uuid}-{nome}` no bucket `envios-faturamento`. */
  path: string;
  nome_arquivo: string;
  mime_type: "application/pdf" | "image/png" | "image/jpeg";
  tamanho_bytes: number;
  created_by: string | null;
  created_at: string;
}

/** A PO registrada no faturamento (decisão 234): uma na nota avulsa (sem
 *  job), uma por job (e mês) na nota de job. Imutável, como a nota. */
export interface FaturamentoPo {
  id: string;
  tenant_id: string;
  faturamento_id: string;
  job_id: string | null;
  /** O mês do envio na planilha mensal (`chaveInfoDoEnvio`). */
  mes: string | null;
  numero_po: string | null;
  created_by: string;
  created_at: string;
}

/** Arquivo da PO registrada no faturamento (decisão 234): o do envio por
 *  referência (bucket `envios-faturamento`), o anexado no Faturar no bucket
 *  `faturamentos-nf`. */
export interface FaturamentoPoAnexo {
  id: string;
  tenant_id: string;
  faturamento_po_id: string;
  envio_anexo_id: string | null;
  bucket: "envios-faturamento" | "faturamentos-nf";
  path: string;
  nome_arquivo: string;
  mime_type: "application/pdf" | "image/png" | "image/jpeg";
  tamanho_bytes: number | null;
  created_by: string;
  created_at: string;
}

/** Uma data da curva de desembolso do job. */
export interface JobPrevisaoCusto {
  id: string;
  tenant_id: string;
  job_id: string;
  ordem: number;
  data_prevista: string;
  valor: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Uma parcela da previsão de recebimento do job — o outro lado da curva
 * de desembolso, gravado na mesma abertura. A soma das parcelas fecha com
 * `jobs.faturamento_previsto`.
 *
 * Previsão não é título: quando a NF sai, nasce um `titulos_receber` que
 * ABATE esta previsão na leitura do fluxo de caixa. Nada aqui é apagado
 * pelo faturamento.
 */
export interface JobPrevisaoRecebimento {
  id: string;
  tenant_id: string;
  job_id: string;
  ordem: number;
  data_prevista: string;
  valor: number;
  /** Mês de referência no modelo mensal (decisão 078): uma linha por mês,
   *  que o envio daquele mês substitui no fluxo de caixa. Nulo nos outros
   *  jobs. */
  mes: string | null;
  /** Receita de save do mês dentro de `valor`. Só nas linhas com mês. */
  valor_save: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * O nome que o financeiro vê. Cai para o nome da produção enquanto o job
 * não tiver sido aberto (ou se quem abriu não renomeou).
 */
export function nomeDoJobNoFinanceiro(job: {
  nome: string;
  nome_financeiro?: string | null;
}): string {
  const financeiro = job.nome_financeiro?.trim();
  return financeiro && financeiro.length > 0 ? financeiro : job.nome;
}

/** "3T/2026" — vazio enquanto a competência não tiver sido registrada. */
export function competenciaLabel(
  trimestre: number | null,
  ano: number | null,
): string {
  if (!trimestre || !ano) return "—";
  return `${trimestre}T/${ano}`;
}

/**
 * Uma linha do rateio de competência do job (`jobs_competencias`,
 * decisão 055): o percentual do reconhecimento contábil do job que cai
 * neste trimestre. As linhas de um job somam 100.
 */
export interface JobCompetencia {
  trimestre: number;
  ano: number;
  percentual: number;
}

// ---------- Fotos da abertura (decisão 059) ----------
// Cada registro da abertura confirmado no financeiro vira uma linha em
// `jobs_aberturas`, imutável: a abertura e cada revisão de errata ou
// edição do registro depois dela. É o que a aba "Abertura do Job" lista
// e o que a revisão mostra como "a abertura anterior".

/** `revisao_financeiro`: a revisão registrada junto com a alteração do
 *  financeiro no "Editar planilha" (revisão das decisões 115 e 224,
 *  30/10/2026). */
export type TipoFotoAbertura = "abertura" | "revisao_errata" | "edicao" | "revisao_financeiro";

export interface LinhaPrevisaoFoto {
  data_prevista: string;
  valor: number;
}

/** Linha de imposto da foto, com o tributo para a tela ("ISS", "IRPJ 1/3"),
 *  nulo nas fotos anteriores à decisão 318 e na linha incluída à mão. */
export interface LinhaImpostoFoto extends LinhaPrevisaoFoto {
  rotulo: string | null;
}

/** Uma foto, já com os nomes resolvidos para a tela. */
export interface FotoDaAbertura {
  id: string;
  /** 1 = a abertura; 2, 3, … = cada revisão ou edição depois dela. */
  numero: number;
  tipo: TipoFotoAbertura;
  /** Foto nº 1 montada do estado atual na migration, não do dia da
   *  abertura — vale para todo job aberto antes de 08/09/2026. */
  reconstituida: boolean;
  registradoEm: string;
  registradoEmLabel: string;
  registradoPorNome: string | null;
  /** As erratas que esta revisão tratou, da mais antiga à mais recente —
   *  as registradas entre a foto anterior e esta (decisão do Tiago,
   *  14/09/2026). Vazia na abertura e na edição livre do registro. */
  erratas: { id: string; titulo: string }[];
  nomeFinanceiro: string | null;
  projetoLabel: string | null;
  contaRecebimentoLabel: string | null;
  contaPagamentoLabel: string | null;
  /** Conta dos impostos (decisão 100). Nula também nas fotos anteriores a
   *  23/09/2026 — `impostos` nulo é o que distingue as duas. */
  contaImpostosLabel: string | null;
  categoriaNome: string | null;
  servicoNome: string | null;
  /** Marca, empresa e regional registradas (decisão 214). Nulas nas fotos
   *  anteriores a 26/10/2026. */
  marcaNome: string | null;
  empresaNome: string | null;
  regionalNome: string | null;
  competencias: JobCompetencia[];
  curva: LinhaPrevisaoFoto[];
  recebimento: LinhaPrevisaoFoto[];
  /** Cronograma de impostos. Nulo = foto anterior à previsão de impostos
   *  (decisão 100, 23/09/2026); vazio = job sem imposto a recolher. */
  impostos: LinhaImpostoFoto[] | null;
  valorJob: number | null;
  faturamentoPrevisto: number | null;
  custoPrevisto: number | null;
  impostoPrevisto: number | null;
}

/** "Abertura", "Revisão 1 · errata", "Revisão 2 · edição do registro",
 *  "Revisão 3 · alteração do financeiro". */
export function rotuloDaFoto(foto: FotoDaAbertura): string {
  if (foto.numero === 1 || foto.tipo === "abertura") return "Abertura";
  const ordinal = `Revisão ${foto.numero - 1}`;
  if (foto.tipo === "revisao_financeiro") return `${ordinal} · alteração do financeiro`;
  return foto.tipo === "revisao_errata"
    ? `${ordinal} · errata`
    : `${ordinal} · edição do registro`;
}

/** Ordena o rateio por ano e trimestre — a ordem em que a tela lista. */
export function ordenarCompetencias<T extends { trimestre: number; ano: number }>(
  linhas: T[],
): T[] {
  return [...linhas].sort((a, b) =>
    a.ano === b.ano ? a.trimestre - b.trimestre : a.ano - b.ano,
  );
}

/**
 * "3T/2026" para um job de competência única, "3T/2026 50% · 4T/2026 50%"
 * para um job rateado. É o texto das fichas, dos resumos e da auditoria.
 */
export function rateioLabel(linhas: JobCompetencia[]): string {
  if (linhas.length === 0) return "—";
  const ordenadas = ordenarCompetencias(linhas);
  if (ordenadas.length === 1) {
    return competenciaLabel(ordenadas[0].trimestre, ordenadas[0].ano);
  }
  return ordenadas
    .map(
      (c) =>
        `${competenciaLabel(c.trimestre, c.ano)} ${formatPercentualRateio(c.percentual)}`,
    )
    .join(" · ");
}

/** "50%" / "33,33%" — sem casas quando o percentual é inteiro. */
export function formatPercentualRateio(pct: number): string {
  const arredondado = Math.round(pct * 100) / 100;
  return `${arredondado.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}

/**
 * "3º tri · 2026" — a forma por extenso, usada na ficha do job no módulo de
 * Jobs (handoff "Job · Informações — Cabeçalho", 19/08/2026). A Central
 * Financeira segue com `competenciaLabel`, que é compacta porque lá o campo
 * divide linha com outros seis. Mora aqui junto da irmã para as duas nunca
 * divergirem por descuido.
 */
export function competenciaLabelLongo(
  trimestre: number | null,
  ano: number | null,
): string {
  if (!trimestre || !ano) return "—";
  return `${trimestre}º tri · ${ano}`;
}

/**
 * Não existe troca de status "livre" do job. Cada mudança tem a sua action,
 * com as travas dela: abrir e devolver (`abrirJobNoFinanceiro`,
 * `rejeitarAberturaJob`), cancelar o envio antes da abertura
 * (`cancelarEnvioParaAbertura`) e encerrar (`encerrarJob`). A tabela
 * `JOB_STATUS_TRANSICOES` e a action `atualizarStatusJob`, que aceitavam
 * `aberto → cancelado` sem conferir nada, saíram em 28/09/2026 (revisão
 * da decisão 020).
 *
 * Encerrar exige nenhuma PP, BV, verba ou item em aberto, e passa pelo
 * fechamento. A PP aprovada com nota não conta como em aberto (decisão 343,
 * `ppTravaEncerramento`).
 *
 * ⚠️ Desde 16/09/2026 (decisão 087) o encerramento NÃO espera o
 * faturamento: nem o envio, nem a nota. `finalizado` é quem marca o fim das
 * duas coisas, e quem o grava é o banco. Desde 20/09/2026 (decisão 094) as
 * "duas coisas" são o encerramento e o ENVIO para faturamento completo — a
 * nota saiu da conta.
 */
export const ENCERRAMENTO_INDISPONIVEL =
  "Encerre pelo resumo de fechamento, na barra de ações do rodapé";

/** PP que ainda não saiu do caixa — impede o encerramento do job.
 *  A gerada entra (02/09/2026): é um rascunho que ninguém enviou nem
 *  cancelou, e o job não fecha com pendência solta.
 *  A rejeitada entra (decisão 083, 15/09/2026): ela volta a ser pendência da
 *  produção, que cancela e refaz (decisão 153) ou só cancela — e é para onde
 *  vai a PP aprovada que o financeiro reprova. Só a cancelada não é
 *  compromisso. */
export const PP_STATUS_EM_ABERTO: PPStatus[] = [
  "gerada",
  "em_avaliacao",
  "aprovada",
  "rejeitada",
];

/**
 * A PP impede o encerramento do job? (decisão 343, 21/12/2026)
 *
 * Trava toda PP de `PP_STATUS_EM_ABERTO`, menos a APROVADA que já tem nota:
 * o financeiro aceitou o título e o documento fiscal está no job, como uma
 * prestação de contas. Ela segue a pagar no Contas a Pagar depois do
 * encerramento. "Nota" é qualquer anexo de `DOCUMENTO_TIPOS_FISCAIS`
 * (nota fiscal, recibo, fatura, apólice).
 *
 * A gerada e a rejeitada continuam travando: são pendências da produção, e
 * o job encerrado não deixa enviar nem cancelar PP. A em avaliação também:
 * se o financeiro a reprovasse depois do encerramento, ela ficaria
 * rejeitada num job congelado.
 *
 * Exceção (decisão 343, mesma data): a PP do REPASSE da Mídia Off segue a
 * regra da 273, aprovada pelo Tiago: o job de mídia só encerra com ela
 * paga. `repasseDaMidiaOff` é obrigatório — quem chama diz se a PP é de
 * linha com repasse (`linhaComRepasse`) num job de modelo `midia_off`; o
 * A · Repasse do job comum não entra.
 */
export function ppTravaEncerramento(
  pp: {
    status: PPStatus;
    anexos: readonly { documento_tipo: DocumentoTipo | null }[] | null;
  },
  repasseDaMidiaOff: boolean,
): boolean {
  return travaDaPPNoEncerramento(pp, repasseDaMidiaOff) !== null;
}

/** Por que a PP trava o encerramento: `"em_aberto"` (sem baixa, ou o
 *  repasse da Mídia Off ainda não pago), `"sem_nota"` (aprovada sem
 *  documento fiscal) ou `null` (não trava). Decisão 343. */
export function travaDaPPNoEncerramento(
  pp: {
    status: PPStatus;
    anexos: readonly { documento_tipo: DocumentoTipo | null }[] | null;
  },
  repasseDaMidiaOff: boolean,
): "em_aberto" | "sem_nota" | null {
  if (!PP_STATUS_EM_ABERTO.includes(pp.status)) return null;
  if (pp.status !== "aprovada" || repasseDaMidiaOff) return "em_aberto";
  return ppTemNota(pp.anexos) ? null : "sem_nota";
}

/** A PP tem documento fiscal anexado (decisão 343)? */
export function ppTemNota(
  anexos: readonly { documento_tipo: DocumentoTipo | null }[] | null,
): boolean {
  return (anexos ?? []).some(
    (a) => a.documento_tipo !== null && DOCUMENTO_TIPOS_FISCAIS.includes(a.documento_tipo),
  );
}

/** "1 PP em aberto (PP-1)" e "2 PPs aprovadas sem nota (PP-2, PP-3)": as
 *  PPs que travam o encerramento, em frases (decisão 343). A aprovada que
 *  trava só pela falta da nota ganha a frase própria; o repasse da Mídia
 *  Off ainda não pago segue "em aberto", como antes. */
export function frasesDasPPsQueTravam(
  pps: readonly { codigo: string; semNota: boolean }[],
  codigos: (lista: string[]) => string = (l) => l.join(", "),
): string[] {
  const semNota = pps.filter((p) => p.semNota);
  const emAberto = pps.filter((p) => !p.semNota);
  const frases: string[] = [];
  if (emAberto.length > 0) {
    frases.push(
      `${emAberto.length === 1 ? "1 PP em aberto" : `${emAberto.length} PPs em aberto`} (${codigos(emAberto.map((p) => p.codigo))})`,
    );
  }
  if (semNota.length > 0) {
    frases.push(
      `${semNota.length === 1 ? "1 PP aprovada sem nota" : `${semNota.length} PPs aprovadas sem nota`} (${codigos(semNota.map((p) => p.codigo))})`,
    );
  }
  return frases;
}

/** BV que ainda não foi recebido — impede o encerramento do job. */
export const BV_SITUACAO_EM_ABERTO: BvSituacao[] = [
  "a_negociar",
  "confirmado",
];

/**
 * Job encerrado é histórico: não aceita edição, PP nova, BV novo nem
 * lançamento de realizado. A regra mora aqui para as telas e as actions
 * lerem do mesmo lugar. O finalizado é encerrado e enviado para faturamento
 * — congelado do mesmo jeito (decisões 087 e 094).
 *
 * O ENVIO PARA FATURAMENTO não é edição: continua aceito no job encerrado,
 * que pode ter sido fechado antes de ser faturado (`jobAceitaEnvioParaFaturamento`).
 */
export function jobEstaCongelado(status: JobStatus): boolean {
  return (
    status === "encerrado" || status === "finalizado" || status === "cancelado"
  );
}

/**
 * Job cancelado antes da abertura (decisão 113): a produção cancelou o
 * envio (`cancelarEnvioParaAbertura`), o orçamento voltou a `aprovado` e o
 * job deixa de existir nas telas — da produção e do financeiro. A linha
 * fica no banco, com o código JOB-NNNN queimado. "Antes da abertura" é não
 * ter `data_abertura_financeiro`: o cancelamento depois da abertura (sem
 * tela hoje) não entra nesta regra.
 *
 * O módulo de Jobs vai além (decisão 163): lá NENHUM job cancelado aparece,
 * antes ou depois da abertura, e o filtro é `status <> 'cancelado'`. Este
 * recorte fica para quem precisa distinguir os dois casos — o financeiro,
 * o save e as travas do projeto (116 e 122).
 */
export function jobCanceladoAntesDaAbertura(job: {
  status: JobStatus | string;
  data_abertura_financeiro: string | null;
}): boolean {
  return job.status === "cancelado" && !job.data_abertura_financeiro;
}

/**
 * O mesmo recorte para consultas: `.or(FILTRO_SEM_CANCELADO_ANTES_DA_ABERTURA)`
 * numa consulta de `jobs` deixa de fora o cancelado antes da abertura. Numa
 * consulta que embute o job, use `{ referencedTable: "<apelido do embed>" }`.
 */
export const FILTRO_SEM_CANCELADO_ANTES_DA_ABERTURA =
  "status.neq.cancelado,data_abertura_financeiro.not.is.null";

/**
 * O job aberto pelo financeiro e ainda não encerrado. O `em_producao` legado
 * conta como aberto, como em todas as outras travas (ver `JobStatus`).
 *
 * Até 22/09/2026 o encerramento, o envio para faturamento e a revisão da
 * abertura aceitavam só `aberto`: um job que ainda estivesse em
 * `em_producao` via o botão "Enviar job para encerramento" e o servidor
 * recusava, sem nenhuma saída pela tela. Nenhum job está nesse status hoje.
 */
export const JOB_STATUS_ABERTO: JobStatus[] = ["aberto", "em_producao"];

export function jobEstaAberto(status: JobStatus): boolean {
  return JOB_STATUS_ABERTO.includes(status);
}

/**
 * Onde o job ainda pode ser enviado para faturamento (inteiro, ou um mês
 * no modelo mensal). Desde 16/09/2026 (decisão 087) faturamento e
 * encerramento correm separados: o job encerrado ainda não faturado
 * continua enviando. O finalizado já foi todo enviado (decisão 094).
 */
export function jobAceitaEnvioParaFaturamento(status: JobStatus): boolean {
  return jobEstaAberto(status) || status === "encerrado";
}

/**
 * Onde o job está na fila de faturamento do financeiro — o mesmo filtro da
 * `vw_faturamento_pendente` (migration 20260916170003). O finalizado entra
 * porque, desde a decisão 094, ele é o job encerrado e ENVIADO: as notas
 * dele ainda podem estar por emitir (ou ser canceladas e reemitidas).
 */
export const JOB_STATUS_NA_FILA_DE_FATURAMENTO: JobStatus[] = [
  "aberto",
  "encerrado",
  "finalizado",
];

/**
 * Onde o REALIZADO pode ser lançado. Desde 17/08/2026 inclui os dois
 * status de pré-abertura: a produção começa a gastar antes de o
 * financeiro abrir o job, e esconder a planilha até lá obrigava a
 * anotar valores fora do sistema. O que a abertura libera é o que tem
 * consequência financeira — ver `jobAceitaAcoesPlanilha`.
 */
export function jobAceitaRealizado(status: JobStatus): boolean {
  return (
    status === "aberto" ||
    status === "em_producao" ||
    status === "aguardando_abertura" ||
    status === "rejeitado_financeiro"
  );
}

/**
 * Errata e BV: só com o job já aberto pelo financeiro. São as ações que
 * mexem no orçado ou comprometem comissão — antes da abertura o job
 * ainda pode ser devolvido, e nada disso pode ter saído.
 *
 * ⚠️ **O Pedido de Produção saiu daqui em 08/09/2026** (decisão 056).
 * Gerar PP passou a valer na pré-abertura; o que continua preso ao job
 * aberto é o ENVIO ao financeiro. Ver `jobAceitaGerarPP` e
 * `jobAceitaEnvioDePP`.
 */
export function jobAceitaAcoesPlanilha(status: JobStatus): boolean {
  return status === "aberto" || status === "em_producao";
}

/**
 * Onde a PP pode ser GERADA, editada e cancelada.
 *
 * Inclui os dois status de pré-abertura desde 08/09/2026 (decisão 056),
 * pela mesma razão que abriu o realizado em 17/08: a produção começa a
 * contratar antes de o financeiro abrir o job, e obrigá-la a esperar
 * fazia o pedido nascer fora do sistema.
 *
 * A PP gerada não é compromisso de pagamento: ela fica no job, não conta
 * no realizado (`recalcular_realizado_do_item` ignora `gerada`) e o
 * financeiro não a vê. O que compromete é o envio — e esse continua
 * esperando a abertura, em `jobAceitaEnvioDePP`.
 */
export function jobAceitaGerarPP(status: JobStatus): boolean {
  return (
    status === "aberto" ||
    status === "em_producao" ||
    status === "aguardando_abertura" ||
    status === "rejeitado_financeiro"
  );
}

/**
 * Onde a PP pode ser ENVIADA ao financeiro (e a rejeitada, reenviada).
 *
 * Só com o job já aberto: o envio põe a PP na fila de aprovação e ela
 * vira título a pagar. Um job que o financeiro ainda não abriu — ou que
 * ele devolveu — pode não acontecer.
 *
 * A trava mora em `barrarEnvioDePP` (`realizado/actions-pp.ts`). A marca
 * `jobs.abertura_em_revisao` fechava a mesma porta (decisões 040 e 185) até
 * a 238 (05/11/2026): a errata não trava mais o envio de PP.
 */
export function jobAceitaEnvioDePP(status: JobStatus): boolean {
  return status === "aberto" || status === "em_producao";
}

/**
 * O status que a TELA mostra (decisão 094, 20/09/2026). "Em faturamento" não
 * existe no banco: é o job `aberto` cujo faturamento já foi todo enviado ao
 * financeiro (`jobs.faturamento_enviado_em`, carimbado por gatilho — no
 * mensal, só no último mês enviado). O status gravado continua `aberto`
 * porque a produção continua: PP, realizado e BV seguem liberados, e nenhuma
 * trava de `aberto` precisa conhecer o selo.
 *
 * O par dele é o `encerrado` (encerrado sem o envio completo). Com as duas
 * ações feitas o banco grava `finalizado`. O módulo Jobs não olha a nota:
 * se o job foi faturado é controle do financeiro.
 *
 * "Cancelamento solicitado" (decisão 169, 13/10/2026) segue a mesma ideia:
 * é o job aberto com um pedido de cancelamento no financeiro
 * (`jobs_cancelamentos` pendente). O status gravado continua `aberto` até a
 * aprovação; quem para o job enquanto isso são os gatilhos do banco.
 */
export type JobStatusExibido = JobStatus | "em_faturamento" | "cancelamento_solicitado";

export function jobStatusExibido(
  status: JobStatus,
  faturamentoEnviadoEm: string | null,
  cancelamentoPendente = false,
): JobStatusExibido {
  if (cancelamentoPendente && (status === "aberto" || status === "em_producao")) {
    return "cancelamento_solicitado";
  }
  return status === "aberto" && faturamentoEnviadoEm !== null
    ? "em_faturamento"
    : status;
}

export function jobStatusLabel(s: JobStatusExibido): string {
  switch (s) {
    case "cancelamento_solicitado":
      return "Cancelamento solicitado";
    case "em_faturamento":
      return "Em faturamento";
    case "aguardando_abertura":
      return "Aguardando abertura";
    case "rejeitado_financeiro":
      return "Rejeitado pelo financeiro";
    case "aberto":
      return "Aberto";
    case "em_producao":
      return "Em produção";
    case "encerrado":
      return "Encerrado";
    case "cancelado":
      return "Cancelado";
    case "finalizado":
      return "Finalizado";
  }
}

/**
 * Cor do selo de status do job — um lugar só desde 16/09/2026 (decisão
 * 087). Eram cinco cópias da mesma função, uma por tela, e o `encerrado`
 * mudou de cor junto com a chegada do `finalizado`: verde passou a ser do
 * job faturado E encerrado; o encerrado que ainda espera nota é violeta,
 * como já era a marca de status na lista de jobs do financeiro.
 */
export function jobStatusBadgeClasses(status: JobStatusExibido): string {
  switch (status) {
    // Âmbar mais forte que o do "Em produção" (que saiu do fluxo): o job
    // está parado, esperando o financeiro (decisão 169).
    case "cancelamento_solicitado":
      return "border-amber-300 bg-amber-50 text-amber-800";
    case "aberto":
      return "border-blue-200 bg-blue-50 text-blue-700";
    // Laranja: a única cor da paleta de selos ainda livre que não se confunde
    // com o azul do aberto nem com o violeta do encerrado (decisão 094).
    case "em_faturamento":
      return "border-orange-200 bg-orange-50 text-orange-700";
    case "em_producao":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "encerrado":
      return "border-violet-200 bg-violet-50 text-violet-700";
    case "finalizado":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "cancelado":
      return "border-slate-200 bg-slate-100 text-slate-500";
    case "aguardando_abertura":
      return "border-yellow-200 bg-yellow-50 text-yellow-700";
    case "rejeitado_financeiro":
      return "border-red-200 bg-red-50 text-red-700";
  }
}

/**
 * Realizado de um item do job.
 *
 * ⚠️ Desde 21/08/2026 NADA aqui é digitado. A linha nasce zerada no envio
 * para abertura (ela é a âncora que a PP referencia) e os quatro números
 * são reescritos pelo trigger `trg_pp_recalcula_realizado` a cada PP
 * emitida, editada ou cancelada:
 *
 * - `total_realizado` — soma das PPs não canceladas;
 * - `quantidade_realizada` — soma das quantidades dessas PPs;
 * - `valor_unitario_realizado` — total ÷ quantidade;
 * - `dias_meses_realizado` — 1 quando há PP, 0 quando não há.
 *
 * Item `A` e `D` nunca geram PP, então a linha deles fica em zero e a
 * aplicação lê o ORÇADO no lugar (`realizadoBrutoDoItem`). Não tente ler
 * o realizado de um item direto desta tabela sem passar por lá.
 */
export interface JobItemRealizado {
  id: string;
  tenant_id: string;
  job_id: string;
  /** Chave antiga: o item da VERSÃO. `null` na âncora da linha criada por
   *  errata, que não existe na versão. Fica como rede — quem chaveia hoje
   *  é `job_item_orcado_id`. */
  item_id: string | null;
  /** Linha da planilha do job a que este realizado pertence (27/08/2026). */
  job_item_orcado_id: string | null;
  valor_unitario_realizado: number;
  quantidade_realizada: number;
  dias_meses_realizado: number;
  total_realizado: number;
  /** Quando alguém confirmou que TODAS as PPs deste item já foram
   *  geradas (decisão 052). Null = item em aberto: a previsão de custo
   *  dele segue ancorada no planejado. Marcado, o item passa a valer o
   *  que as PPs dizem. */
  pps_concluidas_em: string | null;
  /** Quem confirmou. Some junto com a data quando o item é reaberto. */
  pps_concluidas_por: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ---------- Task 010: Pedidos de Produção ----------
// Tabela e colunas seguem `pedidos_compra` por compatibilidade; o nome
// visível ao usuário é "Pedido de Produção", igual ao PDF emitido.

/** Os tipos de verba (decisão 164) — e o reembolso (decisão 187), que mora
 *  no mesmo campo: é "não fornecedor" como a verba (titular, baixa inteira,
 *  sem NF de fornecedor, fora da remessa), mas não é adiantamento — não
 *  presta contas nem devolve saldo. `ehReembolso` separa os dois. */
export type TipoVerba = "producao" | "alimentacao" | "transporte" | "reembolso";

/** A PP de reembolso (decisão 187): despesas ou veículo próprio. */
export function ehReembolso(pp: { tipo_verba?: TipoVerba | string | null } | null | undefined): boolean {
  return pp?.tipo_verba === "reembolso";
}

/** De onde vem o titular da verba: um colaborador do RH, um freela (lista
 *  provisória) ou um terceiro com cadastro de fornecedor. Desde a decisão
 *  171 vale para os três tipos de verba. */
export type TitularDaVerbaTipo = "colaborador" | "freela" | "fornecedor";

/** O tipo da verba de uma PP; null fora da verba. A verba gravada antes da
 *  decisão 164 (sem `tipo_verba`) é de produção. */
export function tipoDaVerba(pp: {
  verba_producao?: boolean | null;
  tipo_verba?: TipoVerba | null;
}): TipoVerba | null {
  if (!pp.verba_producao) return null;
  return pp.tipo_verba ?? "producao";
}

/** "Verba de Produção", "Verba de Alimentação", "Verba de Transporte". */
export function rotuloDaVerba(tipo: TipoVerba): string {
  if (tipo === "reembolso") return "Reembolso";
  return tipo === "alimentacao"
    ? "Verba de Alimentação"
    : tipo === "transporte"
      ? "Verba de Transporte"
      : "Verba de Produção";
}

/** O nome da verba no meio da frase: "verba de alimentação". */
export function rotuloDaVerbaMinusculo(tipo: TipoVerba): string {
  return rotuloDaVerba(tipo).toLowerCase();
}

/** A verba de produção gerada antes da decisão 171 (14/10/2026): o
 *  dinheiro ia para um RESPONSÁVEL, usuário do sistema, e a PP não tem
 *  titular. Desde a 171 as três verbas têm titular (colaborador, freela ou
 *  terceiro) — então "sem titular" é o sinal da verba antiga. As telas a
 *  mostram como foi gravada: "Responsável". */
export function verbaDeResponsavel(pp: {
  verba_producao?: boolean | null;
  verba_titular_tipo?: TitularDaVerbaTipo | null;
  verba_titular_nome?: string | null;
}): boolean {
  return pp.verba_producao === true && !pp.verba_titular_tipo && !pp.verba_titular_nome;
}

/** O nome do campo de quem recebe a verba: "Titular da verba", ou
 *  "Responsável" na verba de produção anterior à decisão 171. */
export function rotuloDeQuemRecebeAVerba(pp: {
  verba_producao?: boolean | null;
  tipo_verba?: TipoVerba | null;
  verba_titular_tipo?: TitularDaVerbaTipo | null;
  verba_titular_nome?: string | null;
}): string {
  if (ehReembolso(pp)) return "Titular do reembolso";
  return verbaDeResponsavel(pp) ? "Responsável" : "Titular da verba";
}

/** O nome de quem recebe a verba: o titular guardado na PP, ou o
 *  responsável da verba de produção anterior à decisão 171. */
export function nomeDeQuemRecebeAVerba(pp: {
  verba_producao?: boolean | null;
  tipo_verba?: TipoVerba | null;
  verba_titular_nome?: string | null;
  responsavel?: { nome?: string | null } | null;
}): string | null {
  if (!tipoDaVerba(pp)) return null;
  return pp.verba_titular_nome ?? pp.responsavel?.nome ?? null;
}

export interface PedidoCompra {
  id: string;
  tenant_id: string;
  codigo: string;
  item_realizado_id: string;
  job_id: string;
  fornecedor_id: string | null;
  /** A empresa GERENCIAL — a do job (RLS, relatórios, fluxo de caixa). */
  empresa_id: string;
  /** O CNPJ da PP (decisão 156): sai no PDF, é o tomador esperado da NF e
   *  o CNPJ da conta que paga. Independente da gerencial. */
  estabelecimento_id: string | null;
  servico: string;
  /** O trio que forma o valor, espelhando as colunas do item na planilha:
   *  valor = valor_unitario × quantidade × dias_meses (01/09/2026). O
   *  unitário é o CONTRATADO nesta PP e pode diferir do orçado do item —
   *  o teto é o saldo em R$, não o unitário. */
  valor_unitario: number;
  quantidade: number;
  dias_meses: number;
  especificacoes: string | null;
  valor: number;
  prazo_pagamento: string;
  pdf_path: string;
  /** Quem GEROU a PP. Desde 02/09/2026 gerar não envia — ver
   *  `enviada_financeiro_por`. */
  emitida_por: string | null;
  /** Quando e por quem a PP saiu de `gerada` e entrou no financeiro
   *  (02/09/2026). Nulos enquanto gerada. */
  enviada_financeiro_em: string | null;
  enviada_financeiro_por: string | null;
  /** "Pronta para envio" (decisão 160): o produtor ou o freelancer conferiu
   *  os documentos no painel do item e deixou a PP para o GP enviar. A PP
   *  segue "gerada"; a marca fica depois do envio, como registro. Null na
   *  PP que ninguém deixou pronta. */
  pronta_para_envio_em: string | null;
  pronta_para_envio_por: string | null;
  /** Decisão 173: a última edição da PP gerada — quando e quem, gravados
   *  pelo gatilho `trg_pp_carimba_edicao`. Null na PP nunca editada. */
  editada_em: string | null;
  editada_por: string | null;
  /** A FOTO dos dados de pagamento do fornecedor, tirada no envio ao
   *  financeiro (decisão 067, 09/09/2026). O financeiro paga por ela, e
   *  não pelo cadastro ao vivo: desde que o campo de fornecedor ganhou o
   *  lápis, o cadastro pode mudar depois do envio. Nulos enquanto a PP
   *  não foi enviada. Ver `lib/data/foto-pagamento-da-pp.ts`. */
  fornecedor_banco_codigo: string | null;
  fornecedor_banco_nome: string | null;
  fornecedor_agencia: string | null;
  fornecedor_agencia_dv: string | null;
  fornecedor_conta: string | null;
  fornecedor_conta_dv: string | null;
  fornecedor_tipo_conta: TipoContaBancariaFornecedor | null;
  fornecedor_pix_tipo: PixTipoChave | null;
  fornecedor_pix_chave: string | null;
  /** Quando a foto foi tirada — o instante do envio. Null = sem foto. */
  dados_pagamento_congelados_em: string | null;
  /** Decisão 127: a PP paga fora do cadastro — a foto acima é o cadastro
   *  com este meio trocado. Null = paga pelo cadastro. */
  pagamento_fora_do_cadastro_meio: MeioForaDoCadastro | null;
  pagamento_fora_do_cadastro_motivo: string | null;
  /** 16/11/2026: a URL do link de pagamento, quando `meio === "link"`.
   *  Null nos demais meios. */
  pagamento_fora_do_cadastro_link: string | null;
  /** A marcação "Aprovar pagamento fora do cadastro". PP fora do cadastro
   *  só vira aprovada com ela (CHECK `pp_fora_do_cadastro_aprovado`). */
  pagamento_fora_do_cadastro_aprovado_por: string | null;
  pagamento_fora_do_cadastro_aprovado_em: string | null;
  /** Decisão 209: a PP que o financeiro paga no cartão de crédito da
   *  empresa. Sem fornecedor (`fornecedor_id` nulo): a plataforma e o link
   *  da compra no lugar dele. CHECKs `pp_cartao_corporativo` e
   *  `pp_cartao_corporativo_aprovada`. */
  cartao_corporativo: boolean;
  cartao_plataforma: string | null;
  cartao_link: string | null;
  /** Decisão 216: foi ao financeiro sem anexo com o job Mídia System em
   *  auditoria. Depois da liberação, presta contas da NF na prestação da
   *  verba (`lib/calculos/midia-system.ts`). */
  sem_nf_na_auditoria: boolean;
  // Verba (subtipo de PP — adiantamento com prestação de contas). Desde a
  // decisão 164 o booleano vale para os três tipos de verba.
  verba_producao: boolean;
  responsavel_verba_id: string | null;
  /** Decisão 164: producao, alimentacao ou transporte. Null fora da verba
   *  (e na verba de produção gravada pela versão anterior). */
  tipo_verba: TipoVerba | null;
  /** Decisão 164: na alimentação e no transporte, de onde vem o titular. */
  verba_titular_tipo: TitularDaVerbaTipo | null;
  verba_colaborador_id: string | null;
  verba_freela_id: string | null;
  /** O nome do titular no momento da PP (desde a decisão 171, nas três
   *  verbas; nulo na verba de produção anterior, que tem responsável). */
  verba_titular_nome: string | null;
  /** Decisão 171: o CPF do colaborador titular, copiado da ficha do RH pelo
   *  banco junto com a conta e o PIX (nas colunas `fornecedor_*` da foto).
   *  Nulo para freela, terceiro e fora da verba. */
  verba_titular_cpf: string | null;
  /** Decisão 187: na PP de reembolso (`tipo_verba = "reembolso"`), despesas
   *  ou veículo próprio. Null fora do reembolso. */
  reembolso_tipo: ReembolsoTipo | null;
  /** Decisão 187: no reembolso de veículo próprio, a conta (consumo, preço
   *  do litro, desgaste por km da data da PP e os deslocamentos). */
  reembolso_deslocamentos: DeslocamentosDoReembolso | null;
  // Fase 2
  status: PPStatus;
  prazo_pagamento_financeiro: string | null;
  cancelada_por: string | null;
  cancelada_em: string | null;
  motivo_cancelamento: string | null;
  // Ciclo de avaliação do financeiro
  /** Quando o financeiro aprovou — a PP virou título a pagar (027). */
  aprovada_em: string | null;
  aprovada_por: string | null;
  pago_em: string | null;
  pago_por: string | null;
  rejeitada_por: string | null;
  rejeitada_em: string | null;
  motivo_rejeicao: string | null;
  /** Pagamento urgente, marcado pela produção (decisão 077). */
  urgente: boolean;
  /** Obrigatória quando urgente — mínimo de 10 caracteres, garantido pela
   *  constraint `pedidos_compra_urgente_justificada`. */
  urgente_justificativa: string | null;
  urgente_por: string | null;
  urgente_em: string | null;
  /** Decisão 364: datas e valores das parcelas negociados com o
   *  fornecedor, fora das janelas. O financeiro aprova parcela a parcela
   *  (`aprovar_pp_negociada`). Justificativa obrigatória (mín. 20
   *  caracteres, constraint `pedidos_compra_condicao_negociada_justificada`). */
  condicao_negociada: boolean;
  condicao_negociada_justificativa: string | null;
  condicao_negociada_por: string | null;
  condicao_negociada_em: string | null;
  /** Decisão 259: a liberação de pagamentos atrasados em que a PP nasceu
   *  (job fechado). Posta pelo banco. Nula na PP de sempre. */
  pagamento_atrasado_id: string | null;
  /** Decisão 259: gerada com "Sim, concluir PPs atrasadas" — leva a
   *  conclusão ao financeiro junto com ela. */
  conclui_pagamentos_atrasados: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Ciclo de vida da PP.
 *
 * Nasce `gerada` (02/09/2026): fica no job, editável, até alguém enviá-la
 * ao financeiro. O envio a leva a `em_avaliacao`, e dali ela termina em
 * `pago`, `rejeitada` ou `cancelada`. Até 02/09/2026 gerar e enviar eram
 * o mesmo clique e a PP nascia direto em avaliação.
 *
 * `rejeitada` não é terminal de verdade: a produção cancela e refaz, e a
 * PP nova toma o lugar dela (decisão 153; até 07/10/2026 a própria PP era
 * corrigida e reenviada). Por isso ela continua contando no realizado do
 * item até ser cancelada — quem tira uma PP do item é só o cancelamento.
 *
 * `gerada` é invisível para o financeiro e não congela a previsão da
 * abertura (decisão 039) — mas CONTA no realizado do item desde
 * 11/09/2026 (decisão 074): é dinheiro que o GP já comprometeu com o
 * fornecedor, e deixá-la de fora fazia um job inteiro de PPs geradas
 * aparecer na planilha como se nada tivesse sido feito.
 */
export type PPStatus =
  | "gerada"
  | "em_avaliacao"
  | "aprovada"
  | "pago"
  | "rejeitada"
  | "cancelada";

/** A PP já chegou ao financeiro? Gerada e cancelada, não.
 *
 *  ⚠️ Recorte do FINANCEIRO, e só dele: a trava da errata (decisão 040) e
 *  o consumo que congela a previsão da abertura. O realizado do item e o
 *  "Em PPs emitidas" do painel saíram daqui em 11/09/2026 (decisão 074) e
 *  passaram a usar `somaDasPPsNaoCanceladas`, que enxerga a gerada. Antes
 *  de reaproveitar esta função, confira de qual dos dois lados a sua
 *  pergunta está. */
export function ppChegouAoFinanceiro(s: PPStatus): boolean {
  return s !== "gerada" && s !== "cancelada";
}

export function ppStatusLabel(s: PPStatus): string {
  switch (s) {
    case "gerada":
      return "Gerada";
    case "em_avaliacao":
      return "Em avaliação";
    case "aprovada":
      return "Aprovada";
    case "pago":
      return "Pago";
    case "rejeitada":
      return "Rejeitado";
    case "cancelada":
      return "Cancelada";
  }
}

/** PP gerada, em avaliação ou rejeitada pode ser cancelada — paga, não. */
export function podeCancelarPP(s: PPStatus): boolean {
  return s === "gerada" || s === "em_avaliacao" || s === "rejeitada";
}

/** Os eventos de `pedidos_compra_eventos` (decisão 136) — o check da
 *  tabela, na mesma ordem. */
export type PPEventoTipo =
  | "emitida"
  | "urgente"
  | "urgencia_retirada"
  | "fora_do_cadastro"
  | "enviada"
  | "envio_desfeito"
  | "rejeitada"
  | "reenviada"
  | "aprovada"
  | "aprovacao_desfeita"
  | "reprovada"
  | "paga"
  | "baixa_desfeita"
  | "cancelada"
  | "prestacao_enviada"
  | "prestacao_reenviada"
  | "prestacao_reprovada"
  | "prestacao_aprovada"
  // Decisão 246 (06/11/2026): a produção cancelou o envio da prestação.
  | "prestacao_envio_cancelado"
  // Revisão da decisão 152 (07/10/2026): a NF corrigida com a PP em
  // avaliação, sem aprovar. O `motivo` diz o que mudou.
  | "nf_corrigida"
  // Decisão 173 (13/10/2026): a PP gerada, ainda no job, foi editada.
  | "editada"
  // Revisão da decisão 156 (16/10/2026): a empresa emissora mudou — pelo
  // documento ou na edição. O `motivo` diz de qual para qual.
  | "emissora_trocada"
  // Decisão 365 (29/12/2026): o financeiro desfez a rejeição; a PP voltou
  // para avaliação. O `motivo` diz por quê.
  | "rejeicao_desfeita"
  // Decisão 366 (29/12/2026): a condição negociada foi aprovada em
  // Aprovações antes de gerar. `por` e `em` são de quem decidiu.
  | "condicao_aprovada";

/**
 * Um evento do histórico da PP (decisão 136): quem fez o quê e quando.
 * Escrito pelo banco — os gatilhos da PP e, na correção da NF, a RPC
 * `corrigir_notas_fiscais_da_pp`; a aplicação lê. Montado por
 * `lib/data/eventos-da-pp.ts`.
 */
export interface PPEvento {
  evento: PPEventoTipo;
  por_nome: string | null;
  em: string;
  /** Veio de uma coluna de data, sem hora (baixa anterior ao histórico):
   *  a tela mostra só o dia. */
  so_data: boolean;
  motivo: string | null;
}

// ---------- Erratas: orçado próprio do job ----------

/**
 * Cópia do item orçado que pertence ao job. Nasce igual ao item da versão
 * aprovada e só muda por errata — a versão aprovada em si continua sendo o
 * registro do que o cliente aprovou.
 */
export interface JobItemOrcado {
  id: string;
  tenant_id: string;
  job_id: string;
  /** Item de origem na versão aprovada. `null` na linha criada por errata,
   *  que não existe na versão — a versão é o registro do que o cliente
   *  aprovou, e a errata fica registrada SOBRE ele. */
  item_versao_id: string | null;
  /** Linha que só recebe REALIZADO, por PP. Orçado e planejado ficam
   *  zerados, e o banco garante isso (`chk_jio_linha_vermelha_zerada`). */
  linha_vermelha: boolean;
  /** Errata que criou esta linha. `null` na linha vinda da versão. */
  errata_origem_id: string | null;
  /** O agrupamento da VERSÃO — a âncora do agrupamento do job (decisão
   *  162). O banco o mantém igual à âncora de `job_grupo_id`, e é dele que
   *  sai o mês da linha. Para mostrar a planilha, use `job_grupo_id`. */
  grupo_id: string;
  /** O agrupamento do job em que a linha aparece (`jobs_grupos`, decisão
   *  162). A errata o troca; a versão aprovada não muda. */
  job_grupo_id: string;
  ordem: number;
  item: string;
  tipo_custo: TipoCusto;
  categoria_id: string | null;
  valor_unitario_orcado: number;
  quantidade_orcada: number;
  dias_meses_orcado: number;
  total_orcado: number;
  valor_unitario_planejado: number;
  quantidade_planejada: number;
  dias_meses_planejado: number;
  total_planejado: number;
  created_at: string;
  updated_at: string;
}

/**
 * Item como a Planilha Interna consome.
 *
 * ⚠️ `id` mudou de significado em 27/08/2026. Antes ele era o id do item na
 * VERSÃO; agora é o id da CÓPIA do job (`jobs_itens_orcado.id`) — a mesma
 * coisa que `orcado_id`, que continua aqui só para o código antigo não
 * quebrar. Foi a errata na planilha que forçou a mudança: uma linha criada
 * ali não tem item de versão nenhum, e `jobs_itens_realizado` /
 * `itens_bv` precisavam de uma chave que existisse em toda linha.
 *
 * `item_versao_id` é o que sobrou da chave antiga, e serve a quem
 * realmente precisa falar com a versão aprovada (o BV, hoje).
 */
export interface ItemPlanilhaJob {
  id: string;
  orcado_id: string;
  /** `null` quando a linha nasceu de uma errata. */
  item_versao_id: string | null;
  /** Linha vermelha: orçado e planejado zerados, só recebe PP. */
  linha_vermelha: boolean;
  /** Decisão 259: a linha vermelha criada na liberação de pagamentos
   *  atrasados (job fechado). Nula nas outras linhas. Obrigatório: quem
   *  monta o item manda `null` explícito. */
  pagamento_atrasado_id: string | null;
  grupo_id: string;
  ordem: number;
  item: string;
  tipo_custo: TipoCusto;
  categoria_id: string | null;
  valor_unitario_orcado: number;
  quantidade_orcada: number;
  dias_meses_orcado: number;
  total_orcado: number;
  valor_unitario_planejado: number;
  quantidade_planejada: number;
  dias_meses_planejado: number;
  total_planejado: number;
  /** Cópia de `versoes_orcamento_itens.bv_liquido_planejado` feita no
   *  envio para abertura. Editar o BV na planilha do job não mexe aqui:
   *  o valor novo só se materializa no REALIZADO, e só na confirmação. */
  bv_liquido_planejado: number | null;

  /** A linha gera SAVE: o cliente paga nesta nota, o serviço não acontece
   *  neste projeto e o valor vira crédito dele para um projeto seguinte.
   *  Sai da base do VALOR DO JOB e permanece na do FATURAMENTO
   *  (docs/decisions/028-save-entre-jobs.md). */
  em_save: boolean;
  /** Quanto desta linha é pago por saldo de save de outro job. Sai da base
   *  do FATURAMENTO — já foi faturado lá — e fica na do VALOR DO JOB.
   *  Mantida por trigger a partir de `saves_consumos`; não escrever à mão. */
  save_consumido: number;
  /** Linha CANCELADA por errata (decisão 151, 07/10/2026). A errata não
   *  apaga mais linha: ela fica na planilha com o orçado zerado, e o
   *  planejado da abertura continua contando. Não recebe PP nem BV, e as
   *  PPs dela ficam dadas por concluídas. `null` na linha viva.
   *  Obrigatório: quem monta a linha diz explicitamente que ela não está
   *  cancelada. */
  cancelada_em: string | null;
  /** O orçado da linha na ABERTURA do job (decisão 151, entrega 2): a base
   *  da rentabilidade planejada. Vem da versão aprovada; 0 na linha criada
   *  por errata. `null` = a tela não tem a foto da abertura (conferência
   *  antes da abertura, exportação): vale o orçado de hoje. Obrigatório
   *  pelo mesmo motivo de `cancelada_em`. */
  orcado_abertura: number | null;
  /** A linha virou SAVE depois da abertura (não estava em save na versão
   *  aprovada). Decisão 151, resposta do Tiago em 07/10/2026: o planejado
   *  dela continua contando no lado planejado — o loader devolve nela o
   *  planejado de antes do save, e a conta não o zera. `false` em toda
   *  linha que não seja esse caso, e nas telas sem a foto da abertura. */
  save_depois_da_abertura: boolean;
  /** Decisão 287: a conta da linha na planilha de mídia (plataforma ou
   *  programática; nulo = 80/20) e o % retido pela plataforma (0 a 100).
   *  Obrigatórios: quem monta a linha manda `null` fora do digital — o
   *  fechamento da mídia faria a linha digital fechar como 80/20. */
  conta_midia: "plataforma" | "programatica" | null;
  percentual_retido: number | null;
}

/** O planejado da linha antes de ela virar save (decisão 099). */
export interface PlanejadoAntesDoSave {
  valor_unitario: number;
  quantidade: number;
  dias_meses: number;
}

/** Aprovação de save (decisão 099): cada linha do job que gera ou consome
 *  save vira um pedido que o administrador ou o financeiro decide. Espelha
 *  os enums `save_aprovacao_tipo` e `save_aprovacao_situacao`. */
export type SaveAprovacaoTipo = "gera" | "consome";
export type SaveAprovacaoSituacao =
  | "aguardando"
  | "aprovado"
  | "recusado"
  | "retirado"
  | "substituido";
/** De onde o pedido veio. `job_aberto` é a errata de save, que o financeiro
 *  só passa a contar na aprovação; os demais ele já contava desde a abertura. */
export type SaveAprovacaoMomento =
  | "abertura"
  | "job_aberto"
  | "legado_botao"
  | "legado_migracao"
  | "reenvio";

/** Uma origem de consumo, como o banco guarda nos pedidos: o job que gerou
 *  o save OU o save avulso (decisão 247) — sempre uma das duas chaves. */
export interface OrigemDeSave {
  job_origem_id?: string;
  save_avulso_id?: string;
  valor: number;
}

/** Linha de `vw_saves_avulsos` (decisão 247): o save avulso, faturado sem
 *  job pelo financeiro, e o saldo dele. `credito` é o principal da nota:
 *  `valor_nf × (1 − imposto) ÷ (1 + honorários)`. */
export interface SaveAvulso {
  id: string;
  tenant_id: string;
  cliente_id: string;
  empresa_id: string | null;
  faturamento_id: string;
  nome: string;
  numero_nf: string | null;
  data_emissao: string | null;
  valor_nf: number;
  percentual_honorarios: number;
  percentual_imposto: number;
  credito: number;
  /** Consumo aprovado (linha do job com pedido aprovado). */
  consumido: number;
  /** Consumo de rascunho: avisa, não segura saldo (decisão 028). */
  reservado: number;
  /** Segurado por versão aprovada, linha do job e pedidos aguardando. */
  reservado_aprovacao: number;
  disponivel: number;
  created_at: string;
}

/** Linha de `saves_aprovacoes`. O cliente só lê: tudo nasce e muda pelas
 *  RPCs `save_pedir`, `save_enviar_pendentes`, `decidir_pedido_save`,
 *  `cancelar_pedido_save` e `save_retirar`. */
export interface SaveAprovacao {
  id: string;
  tenant_id: string;
  job_id: string;
  /** `null` quando a linha foi removida: o pedido é histórico. */
  job_item_orcado_id: string | null;
  item_descricao: string;
  grupo_nome: string | null;
  tipo: SaveAprovacaoTipo;
  situacao: SaveAprovacaoSituacao;
  momento: SaveAprovacaoMomento;
  /** Gera: o orçado da linha (o crédito). Consome: a soma das origens. */
  valor: number;
  origens: OrigemDeSave[];
  /** Consumo da linha logo antes do pedido; a recusa volta a ele. */
  origens_antes: OrigemDeSave[];
  valor_job_antes: number | null;
  valor_job_depois: number | null;
  faturamento_previsto_antes: number | null;
  faturamento_previsto_depois: number | null;
  /** Edição de consumo aprovado: o pedido aprovado que esta substitui. */
  substitui_id: string | null;
  /** Errata de save que o pedido gerou (só `job_aberto`). */
  errata_id: string | null;
  enviado_por: string | null;
  enviado_em: string;
  decidido_por: string | null;
  decidido_em: string | null;
  justificativa: string | null;
  retirado_por: string | null;
  retirado_em: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobErrata {
  id: string;
  tenant_id: string;
  job_id: string;
  /** A "Descrição da errata" do pop-up. Era um título curto ao lado de uma
   *  `justificativa` opcional; desde 27/08/2026 é o único texto da errata,
   *  e é obrigatório (decisão 030). */
  titulo: string;
  custo_orcado_antes: number;
  custo_orcado_depois: number;
  valor_job_antes: number;
  valor_job_depois: number;
  /** `null` nas erratas anteriores a 11/08/2026: o faturamento previsto
   *  daquele momento não é reconstituível. */
  faturamento_previsto_antes: number | null;
  faturamento_previsto_depois: number | null;
  created_by: string | null;
  created_at: string;
  /** Decisão 159: quem preparou a errata que o GP enviou (a errata pronta
   *  para envio). `null` na errata feita e enviada pela mesma pessoa. O
   *  autor continua em `created_by`. */
  preparada_por: string | null;
  /** Decisão 162: o que a errata mudou na organização da planilha, com os
   *  nomes daquele momento. `null` na errata que não mexeu nela. */
  estrutura: MudancaDeEstrutura[] | null;
  /** Decisão 233: {de, para} dos parâmetros do job que a errata mudou, e
   *  os rótulos de → para como o pop-up os mostrou (congelados, como os
   *  nomes da organização). `null` na errata que não mexeu neles. */
  parametros: ParametrosDaErrata | null;
  /** Decisão 338: o financeiro devolveu a errata desfazendo. Não vale mais
   *  no job; fica no histórico, riscada. `null` na errata que vale. */
  desfeita_em: string | null;
}

/** Um agrupamento da Planilha Interna do job (`jobs_grupos`, decisão 162).
 *  Nasce como cópia do agrupamento da versão aprovada; a errata o renomeia,
 *  cria outros e tira o que ficou vazio (`removido_em`). */
export interface JobGrupo {
  id: string;
  tenant_id: string;
  job_id: string;
  /** A âncora na versão aprovada: o agrupamento copiado, ou um do mesmo
   *  mês. As linhas do agrupamento levam esta âncora em `grupo_id`. */
  grupo_versao_id: string;
  mes_id: string | null;
  nome: string;
  ordem: number;
  criado_na_errata_id: string | null;
  /** Decisão 226 (29/10/2026): quem criou o agrupamento fora da errata, junto
   *  de linhas vermelhas. Nulo nos da versão e nos criados por errata. */
  criado_por: string | null;
  removido_em: string | null;
  removido_na_errata_id: string | null;
  created_at: string;
  updated_at: string;
}

/** O que a errata fez com a linha. `removida` só existe no histórico:
 *  desde a decisão 151 (07/10/2026) a errata CANCELA a linha em vez de
 *  apagá-la. */
export type ErrataAcao = "alterada" | "nova" | "removida" | "cancelada";

export function errataAcaoLabel(a: ErrataAcao): string {
  switch (a) {
    case "nova":
      return "Nova";
    case "removida":
      return "Removida";
    case "cancelada":
      return "Cancelada";
    default:
      return "Alterada";
  }
}

export interface JobErrataItem {
  id: string;
  tenant_id: string;
  errata_id: string;
  job_item_orcado_id: string | null;
  /** `alterada` em tudo que foi gravado antes de 27/08/2026 — até ali a
   *  errata só sabia corrigir linha que já existia. */
  acao: ErrataAcao;
  /** A linha criada é vermelha (só realizado, por PP). */
  linha_vermelha: boolean;
  grupo_id: string | null;
  item_nome: string;
  grupo_nome: string;
  tipo_custo_de: TipoCusto;
  tipo_custo_para: TipoCusto;
  valor_unitario_de: number;
  valor_unitario_para: number;
  /** QT e D/M passaram a ser editáveis em 27/08/2026. `null` nas erratas
   *  anteriores, em que os dois ficavam como aprovados. */
  quantidade_de: number | null;
  quantidade_para: number | null;
  dias_meses_de: number | null;
  dias_meses_para: number | null;
  total_de: number;
  total_para: number;
  /** PLANEJADO da linha, antes e depois. A errata passou a corrigir o
   *  planejado junto com o orçado em 07/09/2026 (decisão 054); `null` nas
   *  erratas anteriores, que não o tocavam. Em A e D o "para" é o espelho
   *  do orçado, gravado pelo trigger `planejado_espelha_orcado`. */
  valor_unitario_planejado_de: number | null;
  valor_unitario_planejado_para: number | null;
  quantidade_planejada_de: number | null;
  quantidade_planejada_para: number | null;
  dias_meses_planejado_de: number | null;
  dias_meses_planejado_para: number | null;
  total_planejado_de: number | null;
  total_planejado_para: number | null;
  /** Efeito deste item no valor do job. */
  efeito_valor_job: number;
  /** Efeito no faturamento previsto. `null` nas erratas antigas. */
  efeito_faturamento_previsto: number | null;
}

/** Errata com os itens e o autor, como o card do histórico precisa. */
/** A devolução de uma errata pelo financeiro (decisão 333), já numerada. */
export interface DevolucaoDaErrata {
  id: string;
  /** A última errata da revisão quando foi devolvida. */
  errataId: string;
  motivo: string;
  porNome: string;
  /** ISO. */
  em: string;
  /** 1ª, 2ª, 3ª… da mesma revisão da abertura. */
  vez: number;
  /** Decisão 338: a devolução desfez as erratas (os números voltaram). */
  desfez: boolean;
  /** Decisão 338: a errata pronta que voltou para a Produção. */
  prontaId: string | null;
  /** Decisão 338: a faixa saiu do destaque na página do job. ISO. */
  tiradaDoDestaqueEm: string | null;
}

export interface JobErrataComItens extends JobErrata {
  autor_nome: string | null;
  /** Nome de quem preparou (decisão 159). `null` quando `preparada_por` é. */
  preparada_por_nome: string | null;
  itens: JobErrataItem[];
}

// ---------- Errata pronta para envio (decisão 159) ----------
// O produtor faz a errata e a deixa PRONTA PARA ENVIO; um GP (ou o
// administrador) a revisa e envia ao financeiro. Até o envio a pronta não
// mexe no job. Uma por job (`jobs_erratas_prontas`).

/** O que a errata decide, sem a descrição — o formato que vai à action
 *  `registrarErrata` e o que a pronta guarda em `conteudo`. */
export interface ConteudoErrata {
  alteracoes: Array<{
    job_item_orcado_id: string;
    valor_unitario: number;
    quantidade: number;
    dias_meses: number;
    tipo_custo: TipoCusto;
    valor_unitario_planejado: number;
    quantidade_planejada: number;
    dias_meses_planejado: number;
  }>;
  novas: Array<{
    grupo_id: string;
    item: string;
    tipo_custo: TipoCusto;
    linha_vermelha: boolean;
    valor_unitario: number;
    quantidade: number;
    dias_meses: number;
    valor_unitario_planejado: number;
    quantidade_planejada: number;
    dias_meses_planejado: number;
  }>;
  /** Linhas que a errata cancela (decisão 151). */
  cancelamentos: string[];
  /** Decisão 162: a organização da planilha. Ausente (ou nula) quando a
   *  errata não mexe nela — e na pronta gravada antes de 09/10/2026. */
  estrutura?: EstruturaDaErrata | null;
  /** Decisão 219: os meses do trimestre que a errata inclui no job
   *  (`chave` = `mes-novo:AAAA-MM`, que os agrupamentos novos levam no
   *  `mes_id`). A pronta gravada antes de 27/10/2026 não tem o campo: quem a
   *  lê usa `?? []`. Obrigatório pelo mesmo motivo dos `parametros`: a
   *  leitura da pronta esqueceu este campo em silêncio, o GP reabria a
   *  errata sem os meses novos e o envio era recusado com "O mês do
   *  agrupamento novo não é deste job." (17/11/2026, COL-1001/26). */
  meses_novos: Array<{ chave: string; mes: string }>;
  /** Decisão 233: os parâmetros do job como a errata os deixa. Nulo quando
   *  ela não mexe neles. Obrigatório: quem remonta o conteúdo campo a campo
   *  (a leitura da pronta) não pode esquecê-lo em silêncio. */
  parametros: ParametrosPedidosDoJob | null;
  /** Decisão 363: a errata usou "Importar planilha". Falso na pronta
   *  gravada antes de 28/12/2026. Obrigatório pelo mesmo motivo. */
  com_importacao: boolean;
}

/** Os parâmetros do job que uma errata mudou (decisão 233). */
export interface ParametrosDaErrata {
  de: ParametrosDoJobGravados;
  para: ParametrosDoJobGravados;
  campos: Array<{ rotulo: string; de: string; para: string }>;
}

/** Os parâmetros do job que a tela pede (decisões 224 e 233): o
 *  `ParametrosDoJobGravados` sem compra e venda, que saem da cotação. */
export interface ParametrosPedidosDoJob {
  percentual_honorarios: number;
  percentual_imposto: number;
  percentual_int_taxes: number;
  int_transaction_costs: number;
  moeda_estrangeira: string | null;
  cambio_cotacao: number | null;
  cambio_data: string | null;
  percentual_veiculo: number;
  base_honorarios: "negociado" | "liquido";
}

/** O que a errata decide sobre a ORGANIZAÇÃO da planilha (decisão 162).
 *  As chaves provisórias seguem a posição na lista: `nova:N` é a N-ésima
 *  linha de `novas`, `grupo-novo:N` o N-ésimo de `grupos_novos`. Os
 *  agrupamentos que ficam vazios saem sozinhos: quem decide é o servidor. */
export interface EstruturaDaErrata {
  grupos_novos: Array<{ chave: string; nome: string; mes_id: string | null }>;
  grupos_renomeados: Array<{ grupo_id: string; nome: string }>;
  /** Decisão 252: as linhas que já existiam e ganham nome novo. A pronta
   *  gravada antes de 10/11/2026 não tem o campo — quem a lê usa `?? []`. */
  itens_renomeados: Array<{ item_id: string; nome: string }>;
  /** A sequência inteira das linhas, agrupamento por agrupamento. `null`
   *  quando nenhuma linha mudou de lugar. */
  ordem: Array<{ item: string; grupo: string }> | null;
}

/** Uma mudança na organização da planilha (decisão 162), como o pop-up, o
 *  histórico e o financeiro a mostram. Os nomes ficam congelados. */
export type MudancaDeEstrutura =
  | { tipo: "grupo_novo"; chave: string; nome: string }
  | { tipo: "grupo_renomeado"; chave: string; de: string; para: string }
  | { tipo: "grupo_removido"; chave: string; nome: string }
  | { tipo: "item_movido"; chave: string; item: string; de: string; para: string }
  /** Decisão 252: o item (a linha que já existia) com nome novo. `chave` é
   *  o id da linha no job. */
  | { tipo: "item_renomeado"; chave: string; de: string; para: string }
  | { tipo: "ordem"; chave: string; grupo: string };

/** A errata pronta para envio do job, como a página a recebe. */
export interface ErrataPronta {
  id: string;
  conteudo: ConteudoErrata;
  /** Opcional para quem prepara; o GP escreve ou corrige no envio. */
  descricao: string | null;
  /** "2 linhas alteradas · 1 linha nova", gravado junto. */
  resumo: string;
  preparadaPorNome: string;
  /** ISO. A última gravação — quem editou a pronta passa a ser o autor. */
  preparadaEm: string;
  /** A conta no momento em que foi deixada pronta. No envio vale a conta
   *  de novo, com a planilha de então. */
  valorJob: { antes: number; depois: number };
  faturamento: { antes: number; depois: number };
  /** Decisão 338: a pronta voltou da devolução desfeita pelo financeiro —
   *  o motivo e quem devolveu. `null` na pronta preparada pela Produção. */
  daDevolucao: { motivo: string; porNome: string } | null;
}

// ---------- Cancelamento de job aberto (decisão 169) ----------
// A produção pede, o financeiro aprova ou recusa na Abertura de Job. Tabela
// `jobs_cancelamentos`; a escrita é só pelas funções `*_cancelamento_do_job`.

export type SituacaoDoCancelamento = "pendente" | "retirado" | "recusado" | "aprovado";

/** Uma linha de `jobs_cancelamentos`, com os nomes de quem agiu. */
export interface CancelamentoDoJob {
  id: string;
  jobId: string;
  situacao: SituacaoDoCancelamento;
  motivo: string;
  solicitadoPorNome: string;
  /** ISO. */
  solicitadoEm: string;
  retiradoEm: string | null;
  retiradoPorNome: string | null;
  decididoPorNome: string | null;
  decididoEm: string | null;
  /** Recusa: a justificativa do financeiro. Aprovação: a observação. */
  justificativa: string | null;
  avisoDispensadoEm: string | null;
  /** Foto, na aprovação, do que saiu das contas. Nulos antes dela. */
  recebimentoPrevisto: number | null;
  custoPrevisto: number | null;
  impostosPrevistos: number | null;
  /** O nome, não o código: o código do projeto não aparece (27/10/2026). */
  projetoFinanceiroInativadoNome: string | null;
}

// ---------- Alterações do financeiro (decisão 115) ----------
// O "Editar orçado" da Planilha Interna do job no financeiro: os valores do
// orçado, sem aprovação. Tabela própria, e não `jobs_erratas`: errata é o
// que devolve o job ao mural de abertura, e a alteração do financeiro não
// passa por revisão nenhuma.

/** Uma data e um valor — parcela de recebimento ou recolhimento de imposto,
 *  como a alteração guardou o antes e o depois. */
export interface PrevisaoDaAlteracao {
  data_prevista: string;
  valor: number;
}

/** O envio para faturamento que a alteração acompanhou (job enviado e ainda
 *  sem nota). `mes` só no modelo mensal. */
export interface EnvioDaAlteracao {
  mes: string | null;
  valor_faturado: number;
  parcelas: Array<{ data_vencimento: string; valor: number }>;
}

export interface JobAlteracaoFinanceiro {
  id: string;
  tenant_id: string;
  job_id: string;
  /** O "Motivo da alteração" do pop-up: obrigatório. */
  motivo: string;
  custo_orcado_antes: number;
  custo_orcado_depois: number;
  valor_job_antes: number;
  valor_job_depois: number;
  faturamento_previsto_antes: number;
  faturamento_previsto_depois: number;
  recebimento_antes: PrevisaoDaAlteracao[];
  recebimento_depois: PrevisaoDaAlteracao[];
  impostos_antes: PrevisaoDaAlteracao[];
  impostos_depois: PrevisaoDaAlteracao[];
  /** Vazio quando o job ainda não tinha envio para faturamento. */
  envio_antes: EnvioDaAlteracao[];
  envio_depois: EnvioDaAlteracao[];
  /** Os parâmetros do job antes → depois (decisão 224). Nulo nas
   *  alterações só de linhas. */
  parametros: { de: ParametrosDoJobGravados; para: ParametrosDoJobGravados } | null;
  created_by: string | null;
  created_at: string;
}

/** Os parâmetros do job como `jobs_parametros` os grava (decisão 224). */
export interface ParametrosDoJobGravados {
  percentual_honorarios: number;
  percentual_imposto: number;
  percentual_int_taxes: number;
  int_transaction_costs: number;
  moeda_estrangeira: string | null;
  cambio_cotacao: number | null;
  cambio_compra: number | null;
  cambio_venda: number | null;
  cambio_data: string | null;
  percentual_veiculo: number;
  base_honorarios: string;
}

export interface JobAlteracaoFinanceiroItem {
  id: string;
  tenant_id: string;
  alteracao_id: string;
  /** Nulo se a linha sumiu depois (uma errata a removeu). */
  job_item_orcado_id: string | null;
  item_nome: string;
  grupo_nome: string;
  /** Mês da linha no modelo mensal (decisão 078); nulo nos outros. */
  mes: string | null;
  /** O tipo de custo ANTES da alteração. */
  tipo_custo: TipoCusto;
  /** O tipo DEPOIS (revisão da decisão 115, 08/10/2026); igual a
   *  `tipo_custo` quando só o valor mudou. */
  tipo_custo_para: TipoCusto;
  valor_unitario_de: number;
  valor_unitario_para: number;
  quantidade_de: number;
  quantidade_para: number;
  dias_meses_de: number;
  dias_meses_para: number;
  total_de: number;
  total_para: number;
  /** O PLANEJADO da linha, de → para (revisão da decisão 115, 14/10/2026:
   *  o financeiro o edita com o job na fila da abertura). Nulo nas linhas
   *  gravadas antes disso, quando o histórico não guardava o planejado. */
  valor_unitario_planejado_de: number | null;
  valor_unitario_planejado_para: number | null;
  quantidade_planejada_de: number | null;
  quantidade_planejada_para: number | null;
  dias_meses_planejado_de: number | null;
  dias_meses_planejado_para: number | null;
  total_planejado_de: number | null;
  total_planejado_para: number | null;
  efeito_valor_job: number;
  efeito_faturamento_previsto: number;
  created_at: string;
}

/** Alteração com os itens e o autor, como o card precisa. */
export interface JobAlteracaoFinanceiroComItens extends JobAlteracaoFinanceiro {
  autor_nome: string | null;
  itens: JobAlteracaoFinanceiroItem[];
}

// ---------- Comunicação do job ----------

export type ChatArea = "producao" | "financeiro";
export type ChatEscopo = "geral" | "pps";

export function chatAreaLabel(a: ChatArea): string {
  return a === "financeiro" ? "Financeiro" : "Produção";
}

/**
 * A área de quem fala vem da TELA DE ORIGEM, não do papel (decisão 058,
 * 08/09/2026). Escreveu por `/jobs` → "Produção"; escreveu por
 * `/financeiro/**` → "Financeiro".
 *
 * Antes vinha do papel (`areaDoPapel`), e isso quebrava no caso mais
 * comum da agência: 19 dos 20 usuários são `administrador`, e o mapa
 * antigo carimbava administrador como "Financeiro" — então mensagem
 * escrita dentro do Job saía rotulada como se fosse do financeiro.
 *
 * Ninguém se passa pelo outro time porque a área NÃO vem do cliente: cada
 * Server Action fixa a sua e valida o papel contra o gate daquele lado
 * (`chat.enviar` para Produção, `chat.enviar_financeiro` para Financeiro).
 */
export const AREA_PRODUCAO: ChatArea = "producao";
export const AREA_FINANCEIRO: ChatArea = "financeiro";

export interface JobMensagem {
  id: string;
  tenant_id: string;
  job_id: string;
  autor_id: string;
  /** Cargo do autor no momento do envio, gravado por gatilho (decisão
   *  136). Null só se o autor não tinha vínculo com o tenant. */
  autor_papel: AppRole | null;
  area: ChatArea;
  escopo: ChatEscopo;
  texto: string;
  created_at: string;
}

/** Tom do valor exibido no card automático. */
export type ChatTom = "positivo" | "negativo" | "neutro" | "texto";

export interface ChatLinha {
  texto: string;
  valor: string;
  tom: ChatTom;
}

/**
 * Um item da thread. Cards de sistema são montados na leitura a partir de
 * `jobs` e `jobs_erratas` — não existem como registro.
 */
export type ItemChat =
  | {
      tipo: "sistema";
      id: string;
      icone:
        | "folder-open"
        | "file-pen-line"
        | "tags"
        | "file-text"
        | "check-circle"
        | "x-circle"
        | "ban"
        // A troca do GP ou do Produtor Responsável (decisão 176).
        | "users";
      cor: "azul" | "verde" | "bege" | "vermelho";
      titulo: string;
      quando: string;
      resumo: string;
      valor: string | null;
      valorTom: Exclude<ChatTom, "texto">;
      linhas: ChatLinha[];
      /** Texto que a pessoa escreveu — hoje só a descrição da errata. Vem
       *  em bloco próprio, entre aspas, porque é a única parte do card que
       *  não foi derivada de número (27/08/2026). */
      /** O texto que uma pessoa escreveu no card, com o rótulo da caixa:
       *  "Descrição da errata", ou "Justificativa do financeiro" na recusa
       *  de save (decisão 099). */
      descricao?: { rotulo: string; texto: string; autor: string | null } | null;
      /**
       * O que o card descreve por extenso — na PP, o serviço. Fica FORA do
       * `resumo` e só aparece quando o card é expandido: um serviço de duas
       * linhas empurrava as mensagens para longe umas das outras e tornava
       * o fio ilegível na coluna estreita do dossiê (Tiago, 11/09/2026).
       */
      detalhe?: string | null;
      /**
       * Identificador curto do que o card trata — na PP, o código. Quando
       * existe, é ELE que o card fechado mostra, junto do valor; título,
       * data e contraparte ficam para a expansão. Card fechado precisa
       * caber numa linha (Tiago, 11/09/2026).
       */
      codigo?: string | null;
      /** Consequência que não está nos números. Na errata: o job voltou ao
       *  mural de abertura. */
      nota?: string | null;
      /** ISO, só pra ordenar a thread. */
      em: string;
    }
  | {
      tipo: "pessoa";
      id: string;
      autor: string;
      /** "Gerente de Projeto", "Administrador"… ao lado do nome (decisão
       *  136). A área, ao lado da hora, é o lado de onde a mensagem saiu. */
      cargo: string | null;
      area: ChatArea;
      quando: string;
      texto: string;
      em: string;
    };

/**
 * Uma parcela do Pedido de Produção — um vencimento próprio, com valor
 * próprio e (desde a Tela 2.3) documento próprio.
 *
 * PP sem parcelamento tem exatamente UMA parcela, 1/1: não existe PP sem
 * parcela, nem no legado (a migration `20260817000002` backfillou todas).
 * É isso que deixa as listas e o PDF tratarem os dois casos igual.
 *
 * `pago_em` / `pago_por` são da baixa por parcela, que a Tela 3.2
 * ("Títulos a Pagar") passou a fazer: quem se baixa é a parcela, e a PP
 * só vira `pago` quando a última é quitada.
 */
export interface PedidoCompraParcela {
  id: string;
  tenant_id: string;
  pedido_compra_id: string;
  numero: number;
  /**
   * Vencimento ORIGINAL — o prazo que a produção negociou com o
   * fornecedor, impresso no PDF. Nunca muda depois da emissão.
   */
  data_vencimento: string;
  valor: number;
  pdf_path: string | null;
  /**
   * Quando o financeiro vai pagar ESTA parcela. Nasce na aprovação da PP
   * (`aprovar_pp_com_data`, que desloca todas pelo mesmo delta) e é
   * repactuável pelo lápis da aba Títulos a Pagar. Diferente de
   * `data_vencimento` = título repactuado, exibido em vermelho.
   * Nulo enquanto a PP está em avaliação.
   */
  data_pagamento: string | null;
  /**
   * A primeira data de pagamento já definida. Congelada por trigger no
   * banco — repactuar não a altera. É metade do histórico que o pop-up
   * de edição exibe (a outra metade é `data_vencimento`).
   */
  data_pagamento_primeira: string | null;
  pago_em: string | null;
  pago_por: string | null;
  /** 44 dígitos do código de barras do boleto que paga esta parcela.
   *  Preenchido quando forma_pagamento da PP é 'boleto'. Adicionado em
   *  21/09/2026 pelo módulo pgto-remessa (fase 4.3). */
  codigo_barras: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

/** Um anexo da PP como o job o carrega (decisões 152 e 153). */
export interface AnexoDaPPNaLista {
  id: string;
  /** Onde o arquivo está no bucket (o envio regrava a lista inteira). */
  arquivo_path: string;
  arquivo_nome_original: string;
  arquivo_tamanho_bytes: number;
  arquivo_mimetype: string;
  created_at: string;
  documento_tipo: DocumentoTipo | null;
  documento_numero: string | null;
  /** A nota do cadastro, a partir do envio. */
  nota_fiscal_id: string | null;
  nf_data_emissao: string | null;
  nf_valor: number | null;
  nf_tomador_estabelecimento_id: string | null;
  nf_valor_na_pp: number | null;
}

/**
 * O formulário da PP como a PP a emitir guarda (decisão 153): o mesmo
 * formato que a geração valida (`dadosSchema` de `actions-pp.ts`).
 */
export interface DadosDaPPAEmitir {
  /** A empresa gerencial: a do job (a geração confere de novo). */
  empresa_id: string;
  /** O CNPJ da PP (decisão 156). Opcional porque a PP a emitir salva antes
   *  de 07/10/2026 não o tem: o formulário e a geração usam o padrão do job. */
  estabelecimento_id?: string | null;
  /** Vencimento da 1ª parcela. */
  prazo_pagamento: string;
  servico: string;
  valor_unitario: number;
  quantidade: number;
  dias_meses: number;
  especificacoes: string | null;
  urgente: boolean;
  urgente_justificativa: string | null;
  parcelas: Array<{ data_vencimento: string; valor: number }>;
  /** Decisão 364: a condição negociada com o fornecedor (só com 2+
   *  parcelas). O comprovante é o anexo do tipo `negociacao`. Ausente na PP
   *  a emitir salva antes dela. */
  condicao_negociada?: { justificativa: string } | null;
  verba_producao: boolean;
  fornecedor_id: string | null;
  responsavel_verba_id: string | null;
  /** Decisão 164. Ausentes na PP a emitir salva antes dela (= produção). */
  tipo_verba?: TipoVerba | null;
  verba_titular_tipo?: TitularDaVerbaTipo | null;
  /** O colaborador ou o freela escolhido (o terceiro vai em fornecedor_id). */
  verba_titular_id?: string | null;
  /** Decisão 187: o tipo do reembolso e, no veículo próprio, a conta. */
  reembolso_tipo?: ReembolsoTipo | null;
  deslocamentos?: DeslocamentosDoReembolso | null;
  /** Decisão 193: o PIX ou a conta digitados para o titular que não paga
   *  pelo cadastro (freela sem PIX completo, colaborador sem conta no RH).
   *  Null quando paga pelo cadastro; ausente na PP a emitir salva antes. */
  pagamento_do_titular?: PagamentoDoTitular | null;
  /** Decisão 193: o servidor diz, ao salvar, se o titular paga pelo
   *  cadastro (ficha do RH ou PIX do cadastro de freelas). A revisão lê
   *  daqui. Ausente na PP a emitir salva antes. */
  titular_paga_pelo_cadastro?: boolean | null;
  /** Decisão 209: a plataforma e o link do cartão corporativo. Null fora
   *  dele; ausente na PP a emitir salva antes. */
  cartao_corporativo?: { plataforma: string; link: string } | null;
  /** Decisão 127, no formato do envio (`pagamentoParaEnvio`). */
  pagamento_fora_do_cadastro: {
    meio: MeioForaDoCadastro;
    motivo: string | null;
    pix_tipo: PixTipoChave | null;
    pix_chave: string | null;
    banco_codigo: string | null;
    agencia: string | null;
    agencia_dv: string | null;
    conta: string | null;
    conta_dv: string | null;
    tipo_conta: TipoContaBancariaFornecedor | null;
    /** 16/11/2026: a URL do link de pagamento, quando `meio === "link"`. */
    pagamento_link: string | null;
  } | null;
}

/**
 * Decisão 193: o PIX ou a conta do titular da verba (ou do reembolso) que não
 * paga pelo cadastro, digitado na PP. Já normalizado por
 * `pagamentoDoTitularSchema`: o meio que não foi escolhido vai nulo.
 */
export interface PagamentoDoTitular {
  meio: "pix" | "conta";
  pix_tipo: PixTipoChave | null;
  pix_chave: string | null;
  banco_codigo: string | null;
  banco_nome: string | null;
  agencia: string | null;
  agencia_dv: string | null;
  conta: string | null;
  conta_dv: string | null;
  tipo_conta: TipoContaBancariaFornecedor | null;
}

/** Um anexo da PP a emitir: vira anexo da PP quando ela é gerada. */
export interface PPAEmitirAnexo {
  id: string;
  arquivo_path: string;
  arquivo_nome_original: string;
  arquivo_tamanho_bytes: number;
  arquivo_mimetype: string;
  documento_tipo: DocumentoTipo | null;
  documento_numero: string | null;
  nf_data_emissao: string | null;
  nf_valor: number | null;
  nf_tomador_estabelecimento_id: string | null;
  nf_valor_na_pp: number | null;
  created_at: string;
}

/**
 * PP a emitir (decisão 153, 07/10/2026): o formulário da PP salvo antes de
 * gerar. Sem código, fora do realizado ("Em PPs a emitir" é um número à
 * parte), invisível ao financeiro. O id é o que a PP terá ao ser gerada.
 */
export interface PPAEmitir {
  id: string;
  job_id: string;
  item_realizado_id: string;
  empresa_id: string;
  verba_producao: boolean;
  fornecedor_id: string | null;
  responsavel_verba_id: string | null;
  /** Decisão 164 (as colunas da tabela; nulas fora da verba nova). */
  tipo_verba: TipoVerba | null;
  verba_titular_tipo: TitularDaVerbaTipo | null;
  verba_titular_nome: string | null;
  /** Decisão 209 (as colunas da tabela). */
  cartao_corporativo: boolean;
  cartao_plataforma: string | null;
  servico: string;
  valor: number;
  dados: DadosDaPPAEmitir;
  /** "Esta é a última PP deste item?" — vale quando gerar. */
  ultima_pp_do_item: boolean | null;
  /** A PP rejeitada que esta refaz, com o motivo da rejeição. */
  refaz: { id: string; codigo: string; motivo_rejeicao: string | null } | null;
  criada_por_nome: string | null;
  created_at: string;
  updated_at: string;
  /** Na ordem em que foram anexados. */
  anexos: PPAEmitirAnexo[];
}

/** PP com os campos que as telas de lista mostram junto. */
/**
 * Decisão 236: o custo pago pelo sócio de uma joint venture (a Robotech, nos
 * jobs da Ventura). Entra no realizado do item ao lado das PPs, mas não é
 * PP: sem código, sem título, sem financeiro. Tabela `jobs_custos_do_socio`.
 */
export interface CustoDoSocio {
  id: string;
  job_id: string;
  item_realizado_id: string;
  /** O nome do sócio na hora do lançamento ("Robotech"). */
  socio: string;
  descricao: string;
  /** Quem o sócio pagou, em texto livre: não precisa estar no cadastro. */
  fornecedor_nome: string | null;
  valor_unitario: number;
  quantidade: number;
  dias_meses: number;
  valor: number;
  /** Data do gasto (AAAA-MM-DD). */
  data_gasto: string;
  comprovante_path: string | null;
  comprovante_nome: string | null;
  observacao: string | null;
  /** Nome de quem registrou. */
  registrado_por: string | null;
  created_at: string;
}

export interface PedidoCompraNaLista extends PedidoCompra {
  emitida_por_nome: string | null;
  /** Quem enviou ao financeiro. Nulo enquanto gerada (02/09/2026). */
  enviada_financeiro_por_nome: string | null;
  /** A LINHA da planilha que a PP paga, e o bloco dela. Juntos são a
   *  origem da PP no job — a coluna "Origem no job" da aba de PPs
   *  (09/09/2026). Nulos só se a âncora do realizado sumir. */
  item_nome: string | null;
  grupo_nome: string | null;
  /** Sempre ao menos uma, ordenada por `numero`. */
  parcelas: PedidoCompraParcela[];
  /** Na ordem em que foram anexados. O tipo, o número e a NF de cada um
   *  (decisão 152) entram no envio ao financeiro. */
  anexos: AnexoDaPPNaLista[];
  /** A PP rejeitada que esta substitui ("Cancelar e refazer", decisão 153).
   *  Null na PP comum. Obrigatório, como os campos abaixo. */
  substitui: string | null;
  /** Quem deixou a PP pronta para envio (decisão 160). Obrigatório: null
   *  na PP sem a marca. */
  pronta_para_envio_por_nome: string | null;
  /** Perfil do responsável pela verba, quando verba_producao = true. */
  responsavel?: { nome: string | null } | null;
  /** O ASTERISCO da decisão 067: o cadastro do fornecedor mudou de banco,
   *  agência, conta ou PIX DEPOIS que esta PP tirou a foto. A PP continua
   *  valendo pela foto — a marca só avisa que o cadastro de hoje já não é
   *  o que este pedido diz. Calculado no servidor comparando campo a
   *  campo (`lib/data/foto-pagamento-da-pp.ts`), para o dado bancário não
   *  precisar atravessar a fronteira até o cliente. */
  cadastro_do_fornecedor_mudou: boolean;
  /** Decisão 127: o meio trocado nesta PP, para a ficha mostrar e o
   *  formulário de edição voltar preenchido. Null = paga pelo cadastro.
   *  Obrigatório pelo mesmo motivo do campo abaixo. */
  pagamento_fora_do_cadastro: PagamentoForaDoCadastroDaPP | null;
  /** Prestação de contas da verba (decisão 081). Null fora da verba ou
   *  enquanto a produção não enviou. Obrigatório, e não opcional: campo
   *  opcional em tipo de linha deixa o `.map` descartá-lo em silêncio. */
  prestacao: PrestacaoDaVerba | null;
  /** Estorno de verba criado na aprovação, quando sobrou saldo. */
  devolucao: DevolucaoDaVerba | null;
  /** Histórico de eventos da PP (decisão 136): a linha do tempo do "Ver
   *  PP". Obrigatório pelo mesmo motivo da prestação acima. */
  eventos: PPEvento[];
  /** Decisão 259: a liberação da PP de pagamento atrasado (a competência
   *  e o motivo). Nula na PP de sempre; obrigatória pelo mesmo motivo. */
  pagamento_atrasado: LiberacaoPagamentosAtrasados | null;
}

/**
 * A prestação de contas da verba como as telas a leem — a produção (aba de
 * PPs), o financeiro (aprovação e Títulos a Pagar) e o chat de PPs. Um
 * formato só, montado por `lib/data/prestacao-da-verba.ts`.
 */
export interface PrestacaoDaVerba {
  id: string;
  status: PPVerbaPrestacaoStatus;
  valor_gasto: number;
  valor_devolvido: number;
  enviada_em: string;
  enviada_por_nome: string | null;
  motivo_reprovacao: string | null;
  reprovada_em: string | null;
  reprovada_por_nome: string | null;
  aprovada_em: string | null;
  aprovada_por_nome: string | null;
  /** Na ordem em que foram anexados. */
  documentos: DocumentoDaPrestacao[];
}

/**
 * Um documento da prestação (decisão 189). Entra um a um, salvo como
 * rascunho antes do envio — por isso quase tudo pode faltar. A regra do que
 * cada tipo exige mora em `lib/calculos/prestacao-da-verba.ts` (e no banco,
 * em `_faltas_do_documento_da_prestacao`). As prestações anteriores à 189
 * têm só tipo (NF ou recibo), número e valor; os campos novos vêm nulos.
 */
export interface DocumentoDaPrestacao {
  id: string;
  arquivo_nome_original: string;
  arquivo_tamanho_bytes: number;
  arquivo_mimetype: string;
  created_at: string;
  /** Nulo no rascunho recém-anexado. */
  documento_tipo: DocumentoTipo | null;
  documento_numero: string | null;
  /** Emissão (NF, fatura, cupom) ou data do gasto. "AAAA-MM-DD". */
  documento_data: string | null;
  /** Nulo no rascunho e em boleto e contrato (anexos de apoio, sem valor). */
  valor: number | null;
  /** NF e fatura: o CNPJ tomador (cadastro de impostos). */
  tomador_estabelecimento_id: string | null;
  /** Só dígitos: CNPJ do emitente (NF, fatura, cupom) ou CPF/CNPJ de quem
   *  recebeu (recibo). */
  emitente_documento: string | null;
  /** Razão social do emitente, ou quem recebeu (recibo). */
  emitente_nome: string | null;
  /** Tipo "outro": o que o documento é. */
  descricao: string | null;
  /** A NF que a aprovação registrou no cadastro de notas do fiscal. */
  nota_fiscal_id: string | null;
}

export interface DevolucaoDaVerba {
  id: string;
  valor: number;
  /** Data prevista da devolução, escolhida pelo financeiro na aprovação. */
  data_pagamento: string;
  pago_em: string | null;
}

/**
 * Onde a verba de produção está depois de paga (decisão 081). É uma camada
 * por cima do status "pago" da PP — o status da PP não muda, e quem lê
 * "pago" (fluxo de caixa, encerramento) continua lendo.
 */
export type SituacaoVerba =
  | "aguardando_prestacao"
  | "prestacao_em_avaliacao"
  | "prestacao_reprovada"
  | "devolucao_pendente"
  | "concluida";

export function situacaoDaVerba(pp: {
  verba_producao: boolean;
  /** O reembolso (decisão 187) não presta contas: sem situação de verba. */
  tipo_verba?: TipoVerba | null;
  status: PPStatus;
  prestacao: Pick<PrestacaoDaVerba, "status" | "valor_devolvido"> | null;
  devolucao: Pick<DevolucaoDaVerba, "pago_em"> | null;
}): SituacaoVerba | null {
  if (!pp.verba_producao || ehReembolso(pp) || pp.status !== "pago") return null;
  // O rascunho (decisão 189) é a produção juntando documentos: para o
  // resto do sistema, a prestação ainda não foi enviada.
  if (!pp.prestacao || pp.prestacao.status === "rascunho") return "aguardando_prestacao";
  if (pp.prestacao.status === "em_avaliacao") return "prestacao_em_avaliacao";
  if (pp.prestacao.status === "reprovada") return "prestacao_reprovada";
  if (Number(pp.prestacao.valor_devolvido) > 0 && !pp.devolucao?.pago_em) {
    return "devolucao_pendente";
  }
  return "concluida";
}

export function situacaoVerbaLabel(s: SituacaoVerba): string {
  switch (s) {
    case "aguardando_prestacao":
      return "Aguardando prestação";
    case "prestacao_em_avaliacao":
      return "Prestação em avaliação";
    case "prestacao_reprovada":
      return "Prestação reprovada";
    case "devolucao_pendente":
      return "Devolução pendente";
    case "concluida":
      return "Concluída";
  }
}

/** A próxima ação é da produção. O filtro "Aguardando prestação" junta as
 *  duas situações (decisão 081, pergunta 4a); o chip da linha diferencia. */
export function verbaAguardaProducao(s: SituacaoVerba | null): boolean {
  return s === "aguardando_prestacao" || s === "prestacao_reprovada";
}

/** Verba paga cuja prestação de contas ainda não foi aprovada — por enviar,
 *  em avaliação ou reprovada. Trava o encerramento do job (decisão 081,
 *  pergunta 10a). A verba ainda sem baixa não passa por aqui: ela já trava
 *  como PP em aberto.
 *
 *  ⚠️ Desde 22/09/2026 o **estorno do saldo por baixar**
 *  (`devolucao_pendente`) não trava mais. Regra do Tiago: o encerramento
 *  espera as pendências da PRODUÇÃO, e depois da aprovação a verba não volta
 *  para ela (o banco só reprova prestação em avaliação). A baixa do estorno é
 *  do financeiro, e `dar_baixa_devolucao_verba` não olha o status do job. */
export function verbaPendenteNoEncerramento(s: SituacaoVerba | null): s is Exclude<SituacaoVerba, "concluida"> {
  return (
    s === "aguardando_prestacao" ||
    s === "prestacao_em_avaliacao" ||
    s === "prestacao_reprovada"
  );
}

export interface PedidoCompraAnexo {
  id: string;
  tenant_id: string;
  pedido_compra_id: string;
  arquivo_path: string;
  arquivo_nome_original: string;
  arquivo_tamanho_bytes: number;
  arquivo_mimetype: string;
  created_by: string | null;
  created_at: string;
  documento_tipo: DocumentoTipo | null;
  documento_numero: string | null;
  /**
   * Decisão 152: o anexo do tipo NF aponta para a nota (`notas_fiscais_fornecedor`)
   * a partir do envio ao financeiro (ou da aprovação, nas PPs anteriores).
   */
  nota_fiscal_id: string | null;
  /** O que a produção informou da NF; depois da ligação, valem os dados da nota. */
  nf_data_emissao: string | null;
  nf_valor: number | null;
  nf_tomador_estabelecimento_id: string | null;
  /** A parte da nota que é desta PP (a nota pode cobrir mais de uma PP). */
  nf_valor_na_pp: number | null;
}

export interface PPVerbaDevolucao {
  id: string;
  tenant_id: string;
  empresa_id: string;
  prestacao_id: string;
  pedido_compra_id: string;
  valor: number;
  data_pagamento: string;
  data_pagamento_primeira: string;
  pago_em: string | null;
  pago_por: string | null;
  lancamento_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Estado da prestação de contas da verba (decisão 081). O "rascunho"
 *  (decisão 189) nasce no primeiro documento salvo e só a produção o vê: o
 *  financeiro recebe a prestação no envio. */
export type PPVerbaPrestacaoStatus = "rascunho" | "em_avaliacao" | "reprovada" | "aprovada";

export interface PPVerbaPrestacao {
  id: string;
  tenant_id: string;
  pedido_compra_id: string;
  /** Soma dos valores dos documentos — nunca passa do valor da PP. */
  valor_gasto: number;
  /** Saldo não comprovado; vira estorno de verba só na aprovação. */
  valor_devolvido: number;
  /** Quando e quem ENVIOU a prestação (a última vez). O nome vem do
   *  desenho de 26/08/2026, em que o financeiro "fechava" a prestação. */
  fechada_em: string;
  fechada_por: string;
  status: PPVerbaPrestacaoStatus;
  motivo_reprovacao: string | null;
  reprovada_em: string | null;
  reprovada_por: string | null;
  aprovada_em: string | null;
  aprovada_por: string | null;
  /** A foto dos documentos na aprovação. Desde a decisão 189 leva também a
   *  data, o tomador, o emitente, a descrição e a NF registrada; boleto e
   *  contrato vêm sem valor. */
  documentos_na_aprovacao: Array<{
    id: string;
    nome: string;
    documento_tipo: DocumentoTipo;
    documento_numero: string | null;
    valor: number | null;
    documento_data?: string | null;
    tomador_estabelecimento_id?: string | null;
    emitente_documento?: string | null;
    emitente_nome?: string | null;
    descricao?: string | null;
    nota_fiscal_id?: string | null;
  }> | null;
}

export interface PPVerbaPrestacaoAnexo {
  id: string;
  tenant_id: string;
  prestacao_id: string;
  arquivo_path: string;
  arquivo_nome_original: string;
  arquivo_tamanho_bytes: number;
  arquivo_mimetype: string;
  created_by: string | null;
  created_at: string;
  /** Os 7 tipos do sistema desde a decisão 189 (antes, só NF e recibo).
   *  Nulo no rascunho recém-anexado. */
  documento_tipo: DocumentoTipo | null;
  documento_numero: string | null;
  /** Quanto este documento comprova. Nulo no rascunho e em boleto e
   *  contrato, que não somam (decisão 189). */
  valor: number | null;
  documento_data: string | null;
  tomador_estabelecimento_id: string | null;
  emitente_documento: string | null;
  emitente_nome: string | null;
  descricao: string | null;
  nota_fiscal_id: string | null;
  updated_at: string;
}

/**
 * Rótulo da contraparte de uma PP.
 *
 * Quando é verba, o "fornecedor" é quem recebe a verba, e o rótulo vira
 * "Verba de Produção — {Nome do responsável}" (ou "Verba de Alimentação —
 * {titular}", decisão 164). No cartão corporativo (decisão 209), que não
 * tem fornecedor, "Cartão corporativo — {plataforma}". Nas PPs normais,
 * retorna a razão social ou o nome do fornecedor.
 *
 * Centraliza a decisão para garantir que qualquer lista de PP exiba o
 * mesmo texto — sem divergência entre contas-a-pagar, chat e painel.
 */
export function nomeContraparteBRPP(pp: {
  verba_producao?: boolean | null;
  tipo_verba?: TipoVerba | null;
  verba_titular_nome?: string | null;
  fornecedor?: { nome?: string | null; razao_social?: string | null } | null;
  responsavel?: { nome?: string | null } | null;
  /** Decisão 209. Toda consulta de PP que usa este nome precisa trazer as
   *  duas colunas — sem elas, o cartão sai com o nome vazio. */
  cartao_corporativo?: boolean | null;
  cartao_plataforma?: string | null;
}): string {
  const tipo = tipoDaVerba(pp);
  if (tipo) {
    const nome = nomeDeQuemRecebeAVerba(pp) ?? "sem titular";
    return `${rotuloDaVerba(tipo)} — ${nome}`;
  }
  if (pp.cartao_corporativo) return nomeDoCartaoCorporativo(pp.cartao_plataforma);
  return pp.fornecedor?.razao_social ?? pp.fornecedor?.nome ?? "";
}

/** Decisão 209: o nome do quarto tipo de PP, na tela e no PDF. */
export const ROTULO_CARTAO_CORPORATIVO = "Cartão corporativo";

/** Decisão 209: "Cartão corporativo — Mercado Livre", no lugar do fornecedor. */
export function nomeDoCartaoCorporativo(plataforma: string | null | undefined): string {
  const p = (plataforma ?? "").trim();
  return p ? `${ROTULO_CARTAO_CORPORATIVO} — ${p}` : ROTULO_CARTAO_CORPORATIVO;
}

export const PP_ANEXO_MIMETYPES_ACEITOS = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type PPAnexoMimetype = (typeof PP_ANEXO_MIMETYPES_ACEITOS)[number];

// ---------- Documento do anexo (28/08/2026) ----------

/**
 * Que documento um anexo é.
 *
 * Vive na LINHA DO ANEXO, e não no título: uma PP pode ter NF, boleto e
 * contrato juntos, e no título só caberia um deles. É o que alimenta a
 * coluna Documento da Conciliação.
 *
 * Acrescentar valor aqui é aditivo — o enum começou no conjunto mínimo
 * que o time nomeou. A fatura entrou na decisão 178 (15/10/2026): na
 * locação de bens móveis o fornecedor emite fatura, não NF, e a produção
 * marcava o arquivo como Recibo. O contrato de locação é o "Contrato".
 * A guia entrou na decisão 227 (29/10/2026): taxa, licença ou alvará de
 * órgão público, paga sem NF. A apólice entrou na decisão 284 (27/11/2026):
 * seguro, em que a seguradora emite apólice + boleto, nunca NF.
 */
export const DOCUMENTO_TIPOS = [
  "nota_fiscal",
  "recibo",
  "fatura",
  "apolice",
  "boleto",
  "guia",
  "contrato",
  "outro",
] as const;

/** Os tipos das listas de anexo. O cupom fiscal (decisão 187) é tipo
 *  válido, mas por enquanto só os comprovantes do reembolso o oferecem
 *  (`TIPOS_DE_COMPROVANTE`, em `lib/calculos/reembolso.ts`). A negociação
 *  (decisão 364) é o comprovante da condição negociada com o fornecedor:
 *  entra só pelo campo próprio, nunca pela lista de tipos. */
export type DocumentoTipo = (typeof DOCUMENTO_TIPOS)[number] | "cupom_fiscal" | "negociacao";

/** Rótulo curto, como aparece na coluna e no chip. */
export function documentoTipoLabel(t: DocumentoTipo): string {
  switch (t) {
    case "nota_fiscal":
      return "NF";
    case "recibo":
      return "Recibo";
    case "fatura":
      return "Fatura";
    case "apolice":
      return "Apólice";
    case "boleto":
      return "Boleto";
    case "guia":
      return "Guia";
    case "contrato":
      return "Contrato";
    case "cupom_fiscal":
      return "Cupom fiscal";
    case "negociacao":
      return "Negociação";
    default:
      return "Outro";
  }
}

/**
 * Os tipos que valem como comprovante FISCAL da despesa. A coluna
 * Documento mostra o primeiro anexo que cai aqui — contrato e boleto
 * acompanham a compra, mas não são o documento que a contabilidade
 * procura. A fatura faz o papel da nota onde não há NF, como na locação
 * (decisão 178): conta aqui e vale como "a nota" da PP paga por boleto (161).
 * A apólice faz o mesmo papel para o seguro (decisão 284): a seguradora
 * emite apólice + boleto, nunca NF de serviço.
 */
export const DOCUMENTO_TIPOS_FISCAIS: readonly DocumentoTipo[] = [
  "nota_fiscal",
  "recibo",
  "fatura",
  "apolice",
];

/** O documento de um anexo, como as telas o consomem. */
export interface DocumentoDoAnexo {
  tipo: DocumentoTipo | null;
  numero: string | null;
}

export const PP_ANEXO_TAMANHO_MAX_BYTES = 8 * 1024 * 1024;
export const PP_ANEXOS_TAMANHO_TOTAL_MAX_BYTES = 25 * 1024 * 1024;

/** Mínimo da justificativa de PP urgente — o mesmo do motivo de rejeição
 *  (decisão 077, pergunta 7a). A constraint `pedidos_compra_urgente_justificada`
 *  repete o número no banco. */
export const PP_URGENTE_JUSTIFICATIVA_MIN = 10;

// ---------- Empresas contábeis (PJ real por CNPJ) ----------

/**
 * Pessoa jurídica contábil. Distinta de `empresas` (gerencial): a
 * California tem 3 PJs contábeis (California LTDA, Hitlab LTDA, GoCrazy
 * LTDA) que não batem 1:1 com as empresas gerenciais.
 *
 * Toda conta bancária pertence a uma PJ contábil (obrigatório).
 */
export interface EmpresaContabil {
  id: string;
  tenant_id: string;
  razao_social: string;
  /** A gerencial dos lançamentos sem documento deste CNPJ (decisão 230). */
  empresa_gerencial_id?: string | null;
  /** A regional do que este CNPJ paga sem documento. Vazia é TD. */
  regional_padrao_id?: string | null;
  /** IOF do mútuo: true fica junto dele; false entra em Custo Tributário. */
  iof_do_mutuo_abaixo_do_lucro?: boolean;
  nome_fantasia: string | null;
  cnpj: string; // sempre 14 dígitos, sem máscara
  ativo: boolean;
  /** Endereço fiscal do CNPJ — vai no header do arquivo CNAB como
   *  identificação do titular do débito. Adicionado em 21/09/2026 pelo
   *  módulo pgto-remessa. */
  endereco_logradouro: string | null;
  endereco_cidade: string | null;
  endereco_cep: string | null;
  endereco_uf: string | null;
  /** PJ de teste (decisão 181): CNPJ fictício para os testes; a guia em
   *  curso dela se aprova antes do fechamento e ela fica fora dos
   *  demonstrativos consolidados. */
  de_teste: boolean;
  created_at: string;
  updated_at: string;
}

// ---------- Task 011: contas_bancarias (lançamentos_financeiros) ----------

export type TipoContaBancaria =
  | "corrente"
  | "poupanca"
  | "investimento"
  | "caixa";

export const tipoContaBancariaLabel = (t: TipoContaBancaria): string =>
  ({
    corrente: "Conta corrente",
    poupanca: "Poupança",
    investimento: "Investimento",
    caixa: "Caixa",
  })[t];

export interface ContaBancaria {
  id: string;
  tenant_id: string;
  /** PJ contábil (CNPJ) dona da conta. Obrigatório. */
  empresa_contabil_id: string;
  /**
   * VESTÍGIO (09/09/2026), mantido para o caso de a agência voltar a
   * dividir contas por empresa. A conta NÃO pertence a uma empresa: paga
   * documento de qualquer uma, e a empresa que vai para o lançamento é a
   * do DOCUMENTO.
   *
   * Nulo em toda conta cadastrada a partir de 09/09/2026; preenchido nas
   * antigas e na conta-espelho do cartão, que herda do cartão pelo
   * trigger. **Nada deve FILTRAR conta por este campo** — foi o que
   * escondeu uma conta recém-cadastrada na baixa de títulos.
   */
  empresa_id: string | null;
  nome: string;
  banco: string;
  agencia: string | null;
  /** DV da agência (adicionado em 21/09/2026 pelo módulo pgto-remessa). */
  agencia_dv: string | null;
  numero_conta: string | null;
  /** DV da conta corrente (adicionado em 21/09/2026). */
  numero_conta_dv: string | null;
  tipo: TipoContaBancaria;
  /** Decisão 344: conta-carteira (Flash). Toda saída de baixa nela sai de uma
   *  carga (transferência para a conta) e a soma das baixas de uma carga não
   *  passa do valor dela. */
  controla_por_carga: boolean;
  saldo_inicial: string; // numeric vem como string do Supabase — parse com Number(...)
  saldo_inicial_data: string; // YYYY-MM-DD
  /** O saldo inicial veio do extrato do banco (recomeço de 03/11/2026). Só
   *  nela o Extrato junta o histórico antes do início e mostra o ajuste de
   *  abertura (`extrato_antes_do_inicio`). Marcada por migration. */
  saldo_inicial_do_banco: boolean;
  ativo: boolean;
  ordem: number;
  /** Na conta de aplicação automática (ContaMax, Rende Fácil): a conta
   *  corrente que ela acompanha. A lista da Conciliação mostra as duas numa
   *  linha só (decisão 249). Nula no resto. */
  conta_corrente_id: string | null;
  /** Convênio Santander "Pagamento a Fornecedores" contratado pra
   *  esta conta (20 pos alfanumérico). Adicionado em 21/09/2026 pelo
   *  módulo pgto-remessa (ADR 004). Nulo bloqueia geração de remessa
   *  a partir desta conta. */
  convenio_cnab_santander: string | null;
  /** Próximo sequencial de arquivo a usar. Começa em 11. Incrementado
   *  atomicamente pelo gerador. Cada conta tem série independente. */
  sequencial_arquivo: number | null;
  created_at: string;
  updated_at: string;
}

// ---------- Task 011: plano de contas (tipos + subtipos) ----------

export type NaturezaPadraoTipo = "entrada" | "saida" | "ambos";

export interface PlanoContaTipo {
  id: string;
  tenant_id: string;
  codigo: string;
  nome: string;
  natureza_padrao: NaturezaPadraoTipo;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface PlanoContaSubtipo {
  id: string;
  tenant_id: string;
  tipo_id: string;
  codigo: string;
  nome: string;
  ativo: boolean;
  /** Decisão 290: o subtipo de um uso do sistema ("pagamento_a_maior"); fica fora da regra do subtipo único. */
  uso_especifico: string | null;
  created_at: string;
  updated_at: string;
}

// ---------- Decisão 304: o plano de contas novo, ao lado do atual ----------
export type LinhaDreDoPlanoNovo =
  | "faturamento"
  | "impostos_faturamento"
  | "beneficios_fiscais"
  | "custo_operacional"
  | "sga_pessoal"
  | "sga_gerais"
  | "sga_comercial"
  | "depreciacao_amortizacao"
  | "resultado_financeiro"
  | "ir_csll"
  | "abaixo_da_dre";

/** Revisão 2 (12/12/2026): cada tipo é uma linha da DRE gerencial; o SG&A é o total dos três tipos `sga_*`. */
export interface PlanoNovoTipo {
  id: string;
  tenant_id: string;
  codigo: string;
  nome: string;
  /** A linha da DRE gerencial que o tipo é. */
  linha_dre: LinhaDreDoPlanoNovo;
  /** Observação curta do cadastro ("Soma no SG&A", "Calculado, não recebe lançamento"). */
  nota: string | null;
  ativo: boolean;
}

export interface PlanoNovoSubtipo {
  id: string;
  tenant_id: string;
  tipo_id: string;
  codigo: string;
  nome: string;
  /** A linha da DRE gerencial em que o subtipo soma: a do tipo. */
  linha_dre: LinhaDreDoPlanoNovo;
  /** A abertura dentro do tipo ("Faturamento de jobs"); nula quando o subtipo fica direto no tipo. */
  subgrupo: string | null;
  /** De que lado do caixa fica; "ambos" segue o sentido do dinheiro. Nula: não passa pelo caixa (benefícios fiscais, depreciação). */
  natureza: "entrada" | "saida" | "ambos" | null;
  /** Observação curta do cadastro. */
  nota: string | null;
  /** O código na versão de 08/12/2026 do plano novo; só para a validação. */
  codigo_anterior: string | null;
  /** A conta contábil padrão (a ponte); texto, porque várias ainda são regra ou "a decidir". */
  ponte_contabil: string | null;
  /** O código da planilha do financeiro de onde o subtipo vem. */
  origem_planilha: string | null;
  /** Não existe no plano atual. */
  novo: boolean;
  ativo: boolean;
}

/** Uma versão do orçamento do Previsto x Realizado (decisão 317). Só a última do ano pode estar aberta. */
export interface OrcamentoFinanceiroVersao {
  id: string;
  tenant_id: string;
  ano: number;
  /** 0 é o Original; 1, 2... são as revisões. */
  numero: number;
  status: "aberta" | "fechada";
  copiada_de: string | null;
  motivo: string | null;
  criada_por: string;
  created_at: string;
  fechada_por: string | null;
  fechada_em: string | null;
}

/** O previsto de um subtipo num mês, inteiro ou por empresa e regional. Escrita só por `orcamento_financeiro_gravar`. */
export interface OrcamentoFinanceiroValor {
  id: string;
  tenant_id: string;
  versao_id: string;
  /** O dia 1º do mês ("2027-01-01"). */
  mes: string;
  subtipo_id: string;
  natureza: "entrada" | "saida";
  /** Nula: o grupo todo. */
  empresa_id: string | null;
  /** Nula: pelo rateio do ano. */
  regional_id: string | null;
  /** Negativo quando reduz o lado (o BV, dentro do custo). */
  valor: number;
  atualizado_por: string;
  atualizado_em: string;
}

/** A justificativa de um subtipo no mês; vale para o mês, não para a versão. */
export interface OrcamentoFinanceiroJustificativa {
  tenant_id: string;
  mes: string;
  subtipo_id: string;
  natureza: "entrada" | "saida";
  texto: string;
  atualizado_por: string;
  atualizado_em: string;
}

/** De um subtipo do plano atual para um subtipo do plano novo; com mais de um alvo, a escolha é do financeiro. */
export interface PlanoDeparaAtual {
  id: string;
  tenant_id: string;
  subtipo_atual_id: string;
  subtipo_novo_id: string;
  ordem: number;
}

/** De onde vem o destino de um par Grupo + Cod da planilha no plano novo. */
export type ComoChegaDaPlanilha = "direto" | "servico" | "outro_tipo" | "outros" | "a_revisar" | "sem_destino";

/** De um par Grupo + Cod da planilha do financeiro para o plano novo. */
export interface PlanoDeparaPlanilha {
  id: string;
  tenant_id: string;
  grupo: string;
  /** Normalizado (minúsculo, sem espaço nas pontas); vazio é "". */
  cod: string;
  /** Nulo quando não há subtipo novo que sirva (`sem_destino`: só o total do tipo) ou quando ele sai do serviço do job (`servico`). */
  subtipo_novo_id: string | null;
  /** O tipo novo em que o par soma: o do subtipo ou, sem subtipo, o do grupo. */
  tipo_novo_id: string;
  linha_dre: LinhaDreDoPlanoNovo;
  como: ComoChegaDaPlanilha;
}

/** Quantas linhas do histórico um par Grupo + Cod tem (função `plano_depara_planilha_uso`). */
export interface UsoDoParDaPlanilha {
  grupo: string;
  cod: string;
  linhas: number;
  linhas_recentes: number;
}

export interface PlanoContabilConta {
  id: string;
  tenant_id: string;
  codigo: string;
  nome: string;
  /** Sintética agrupa; analítica recebe lançamento. */
  sintetica: boolean;
  ordem: number;
  ativo: boolean;
}

// ---------- Decisão 290: o pagamento a maior pela conciliação ----------
export interface PagamentoAMaior {
  id: string;
  tenant_id: string;
  empresa_id: string;
  fornecedor_id: string | null;
  extrato_linha_id: string | null;
  origem: "pago_a_mais" | "juros_reclassificados";
  /** O título pago a mais, como a tela mostra ("PP-00830"). */
  titulo_ref: string;
  titulo_lancamento_id: string | null;
  saida_avulsa_id: string;
  recuperar_avulsa_id: string | null;
  valor: number;
  motivo: string;
  juros_antes: Record<string, unknown> | null;
  encerrado_em: string | null;
  encerrado_por: string | null;
  motivo_encerramento: string | null;
  criado_por: string;
  created_at: string;
}

// ---------- Task 011: lançamentos financeiros ----------

export type NaturezaLancamento = "entrada" | "saida";

export type OrigemLancamento =
  | "pp_baixa"
  | "pp_baixa_estornada"
  | "pp_estorno"
  | "avulsa_baixa"
  | "avulsa_baixa_estornada"
  | "avulsa_estorno"
  | "titulo_baixa"
  | "titulo_baixa_estornada"
  | "titulo_estorno"
  | "desembolso_baixa"
  | "desembolso_baixa_estornada"
  | "desembolso_estorno"
  | "pp_devolucao_verba"
  | "pp_devolucao_verba_estornada"
  | "pp_devolucao_verba_estorno"
  | "manual"
  // As duas pernas da transferência entre contas (decisão 124): sem
  // empresa e sem plano de contas, fora do DRE e do fluxo consolidado.
  | "transferencia_saida"
  | "transferencia_entrada"
  | "mutuo_saida"
  | "mutuo_entrada"
  // O recebimento antes da NF (decisão 130), enquanto a nota não sai. Na
  // emissão ele vira `titulo_baixa` da parcela 1.
  | "recebimento_antes_nf"
  // A baixa de uma guia de imposto (módulo fiscal, entrega 2): uma linha
  // por parte do rateio, mais a multa e os juros, todas com
  // `imposto_a_pagar_id`. A conciliação as mostra como uma linha só.
  | "imposto_baixa"
  // Os juros e a multa pagos numa baixa de PP ou de avulsa (decisão 196):
  // um lançamento à parte, no centro do título (decisão 309), ligado à baixa por
  // `juros_de_lancamento_id`. Guarda as chaves do documento, mas nunca o
  // quita: toda soma do baixado filtra por `pp_baixa`/`avulsa_baixa`.
  | "juros_baixa"
  // O pagamento que o banco devolveu no mesmo dia (decisão 200): a saída e
  // a devolução, fora do DRE, sem empresa e sem plano, como as pernas de
  // uma transferência. Só a Conciliação automática grava.
  | "devolucao_bancaria"
  // O IOF e a tarifa do câmbio fechado no recebimento antes da NF do job
  // internacional (decisão 229): saídas da conta, com job, em 16 · Despesas
  // de câmbio, ligadas ao recebimento (`recebimentos_antes_nf.iof_lancamento_id`
  // e `tarifa_lancamento_id`). Cancelar o recebimento apaga os três.
  | "cambio_custo";

export interface LancamentoFinanceiro {
  id: string;
  tenant_id: string;
  /** Nulo só na perna de transferência entre contas (decisão 124). */
  empresa_id: string | null;
  /** Nulável no banco: a regional mora no job, no rateio do documento ou
   *  na nota (decisão 069); o lançamento só a guarda quando não há outra
   *  fonte. Corrigido em 21/10/2026 (decisão 195): o tipo dizia `string`. */
  regional_id: string | null;
  conta_bancaria_id: string;
  data_movimento: string; // YYYY-MM-DD
  valor: string; // numeric — Number(...)
  natureza: NaturezaLancamento;
  descricao: string;
  /** Nulos só na perna de transferência entre contas (decisão 124). */
  plano_conta_tipo_id: string | null;
  plano_conta_subtipo_id: string | null;
  fornecedor_id: string | null;
  cliente_id: string | null;
  job_id: string | null;
  pedido_compra_id: string | null;
  /**
   * Parcela de PP que este lançamento quitou (Tela 3.2). Nulo quando o
   * lançamento não veio de baixa de parcela — avulsa, título a receber,
   * manual, e as baixas de PP inteira anteriores a 17/08/2026.
   */
  pedido_compra_parcela_id: string | null;
  conta_avulsa_id: string | null;
  /**
   * Desembolso que este lançamento quitou (via desembolso_baixa) ou estornou.
   * Nulo em outras origens.
   */
  desembolso_id: string | null;
  /**
   * Parcela do desembolso que este lançamento quitou. Nulo em lançamento
   * que não veio de baixa de parcela de desembolso.
   */
  desembolso_parcela_id: string | null;
  /**
   * Devolução de verba que este lançamento quitou (via pp_devolucao_verba)
   * ou estornou. Nulo em outras origens.
   */
  pp_verba_devolucao_id: string | null;
  /**
   * Forma de pagamento efetivamente usada na baixa. Nulo em lançamentos
   * anteriores a 25/08/2026 e em origem 'manual' sem forma definida.
   */
  forma_pagamento: FormaPagamento | null;
  /** Cartão usado quando forma = cartao_credito. */
  cartao_credito_id: string | null;
  estorno_de_lancamento_id: string | null;
  /** Motivo do estorno de uma baixa (decisão 120). Só nas linhas
   *  `*_estorno` criadas por `estornar_valor_da_baixa`; o estorno antigo
   *  guardava o motivo na descrição. */
  motivo_estorno: string | null;
  /** A transferência entre contas de que esta linha é uma perna. */
  transferencia_id: string | null;
  /** O imposto a pagar que esta linha paga (origem `imposto_baixa`). */
  imposto_a_pagar_id: string | null;
  /** O título a receber que esta linha recebeu (origem `titulo_baixa`). */
  titulo_receber_id: string | null;
  /** A fatura do cartão de que a linha é item, ajuste ou pagamento
   *  (decisão 093). */
  fatura_cartao_id: string | null;
  /** O papel na fatura: `item`, `ajuste`, `pagamento` ou `pagamento_estorno`.
   *  Nulo fora do cartão. */
  papel_na_fatura: string | null;
  /** Só na origem `juros_baixa`: a baixa cujos juros e multa esta linha
   *  paga (decisão 196). Cancelar a baixa apaga os juros junto. */
  juros_de_lancamento_id: string | null;
  /** A linha do extrato do banco a que este lançamento está ligado
   *  (decisão 199): conciliado é ter a linha. Várias baixas podem ir numa
   *  linha só (remessa, soma de títulos, guia com rateio, a baixa e os
   *  juros dela). Só a aba Banco da Conciliação grava. */
  extrato_linha_id: string | null;
  /** Decisão 307: o que a baixa quita além do dinheiro, com o sinal.
   *  Positivo: título quitado com menos (desconto do fornecedor ou
   *  arredondamento a menos). Negativo: arredondamento a mais (o banco pagou
   *  até R$ 2,00 a mais e o lançamento leva o valor do banco). Nulo sem ajuste. */
  ajuste_valor: number | string | null;
  /** Decisão 307: `desconto` | `arredondamento` (com ajuste) ou o motivo da
   *  baixa parcial `combinado` | `erro` | `outro` (sem ajuste). */
  diferenca_tipo: "desconto" | "arredondamento" | "combinado" | "erro" | "outro" | null;
  /** Decisão 307: o motivo da diferença (só admin e financeiro veem). */
  diferenca_motivo: string | null;
  origem: OrigemLancamento;
  criado_por: string;
  created_at: string;
}

// ---------- Task 029: conciliação com o banco (decisões 198 e 199) ----------

/** Um arquivo OFX importado numa conta (`extrato_importacoes`). */
export interface ExtratoImportacao {
  id: string;
  tenant_id: string;
  conta_bancaria_id: string;
  arquivo_nome: string;
  /** BANKID: "033" no Santander. */
  banco_id: string | null;
  /** ACCTID, como o arquivo diz. */
  conta_no_arquivo: string | null;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  /** Quando o banco gerou o arquivo (DTSERVER). */
  gerado_em: string | null;
  /** LEDGERBAL: o saldo que o banco informa. */
  saldo_banco: number | null;
  saldo_em: string | null;
  qtd_movimentos: number;
  qtd_novos: number;
  importado_por: string;
  created_at: string;
}

/** Como a linha se resolveu sozinha na importação (decisão 201). */
export type ResolucaoSozinha = "manual" | "titulo" | "remessa" | "regra" | "historico";

/** Um movimento do extrato do banco, sem repetir (`extrato_linhas`; a
 *  view `vw_extrato_linhas` traz o `conciliada`). */
export interface ExtratoLinha {
  id: string;
  tenant_id: string;
  conta_bancaria_id: string;
  /** A primeira importação que trouxe a linha. */
  importacao_id: string;
  /** Conta | data | centavos | histórico normalizado | posição entre os
   *  iguais: reconhece a linha na reimportação (decisão 198). */
  digital: string;
  data: string;
  /** Com sinal: o que sai do banco é negativo. */
  valor: number;
  tipo: string | null;
  historico: string;
  documento: string | null;
  fitid: string | null;
  ordem: number;
  ignorada_em: string | null;
  ignorada_por: string | null;
  motivo_ignorada: string | null;
  resolvida_sozinha: ResolucaoSozinha | null;
  /** A avaliação única da automação na importação (decisão 201). */
  avaliada_em: string | null;
  /** Alguém desfez: a linha não se resolve mais sozinha. */
  sem_auto: boolean;
  /** Como a linha se conciliou (decisão 200). Nulo na pendente e na
   *  ignorada. */
  conciliada_como: ConciliadaComo | null;
  conciliada_em: string | null;
  conciliada_por: string | null;
  /** O que o desfazer precisa: as datas de antes, a correção, a regra. */
  desfazer: { datas?: Array<{ id: string; de: string }>; correcao_id?: string; regra_id?: string; transferencia_id?: string } | null;
  /** As linhas que se resolveram juntas e se desfazem juntas. */
  grupo: string | null;
  created_at: string;
}

/** Ligacao: a baixa já existia. Baixa e avulso: nasceu na conciliação. */
export type ConciliadaComo = "ligacao" | "baixa" | "avulso" | "regra" | "par" | "correcao" | "historico" | "conjunto" | "misto";

/** A baixa feita à mão corrigida pela conciliação (`baixa_correcoes`). */
export interface BaixaCorrecao {
  id: string;
  tenant_id: string;
  /** Nula só na correção já desfeita cujo extrato foi retirado (decisão 254). */
  extrato_linha_id: string | null;
  documento_origem: "pp_baixa" | "avulsa_baixa" | "titulo_baixa";
  documento_id: string;
  lancamento_antes_id: string;
  lancamento_id: string;
  de: { data: string; principal: number; juros: number; total: number };
  para: { data: string; principal: number; juros: number; total: number };
  motivo: string;
  corrigida_por: string;
  created_at: string;
  desfeita_em: string | null;
  desfeita_por: string | null;
}

/** A linha com a situação, como `vw_extrato_linhas` a devolve. */
export interface ExtratoLinhaComSituacao extends ExtratoLinha {
  /** Tem lançamento ligado. */
  conciliada: boolean;
}

/** Uma regra do histórico ("TAR" → tarifa bancária), `extrato_regras`. */
export interface ExtratoRegra {
  id: string;
  tenant_id: string;
  /** `null` vale para todas as contas. */
  conta_bancaria_id: string | null;
  /** O começo do histórico normalizado. */
  padrao: string;
  plano_conta_tipo_id: string;
  plano_conta_subtipo_id: string;
  empresa_id: string;
  usos: number;
  ativa: boolean;
  criada_por: string | null;
  created_at: string;
}

/** O fechamento da conciliação de uma conta (`conciliacao_fechamentos`,
 *  decisão 205). Um ativo por conta: com ele, o caixa da conta até `ate`
 *  não muda até reabrir. As linhas inativas são o histórico — as reabertas
 *  (com o motivo) e as que um fechamento mais adiante substituiu. */
export interface ConciliacaoFechamento {
  id: string;
  tenant_id: string;
  conta_bancaria_id: string;
  ate: string;
  fechado_em: string;
  fechado_por: string;
  reaberto_em: string | null;
  reaberto_por: string | null;
  motivo_reabertura: string | null;
  ativo: boolean;
  /** Decisão 262: o registro que nasceu do "Reabrir" do mês seguinte aponta para o registro reaberto. */
  reabertura_de: string | null;
}

/** As condições do fechamento (`condicoes_do_fechamento`, decisão 205):
 *  até onde dá para fechar — o último dia completo dos extratos — e, nesse
 *  dia, as linhas do banco pendentes, os lançamentos sem linha do banco e os
 *  dois saldos. `ate` nulo: nenhum extrato importado. */
export interface CondicoesDoFechamento {
  ate: string | null;
  linhas_pendentes?: number;
  sem_linha?: number;
  /** Nulo quando o extrato não informou o saldo. */
  saldo_banco?: number | null;
  saldo_sistema?: number;
  diferenca?: number | null;
}

/** O saldo de um dia em aberto (`saldos_dos_dias_em_aberto`, decisão 254),
 *  pela mesma conta do fechamento: o cadeado do dia avisa antes do clique.
 *  Desde a decisão 310 vem de `saldos_dos_dias_da_conta`: todo dia do extrato
 *  (também os de mês fechado e o em andamento), com a aplicação do par. */
export interface SaldoDoDiaEmAberto {
  data: string;
  /** Nulo quando o extrato não informou o saldo. Só a corrente. */
  saldo_banco: number | null;
  /** Só a corrente. */
  saldo_sistema: number;
  /** Banco menos sistema, da corrente; nulo sem o saldo do banco. */
  diferenca: number | null;
  /** A aplicação automática do par (decisão 249) no fim do dia; nula sem par (decisão 310). */
  aplicacao: AplicacaoDoDia | null;
}

/** A aplicação automática de uma conta corrente (ContaMax, Rende Fácil) num
 *  dia: pelo banco (as varreduras do extrato da corrente) e pelo sistema. */
export interface AplicacaoDoPar {
  nome: string;
  banco: number;
  sistema: number;
}

/** A aplicação do par num dia do "Saldo no fim do dia" (decisão 340): com a
 *  conta que aceita saldo informado (a única do par, ativa e sem extrato; nula
 *  sem ela, e aí a tela não mostra o botão) e o último saldo informado dela
 *  até o dia. */
export interface AplicacaoDoDia extends AplicacaoDoPar {
  conta_id: string | null;
  banco_da_conta: string | null;
  informado: { data: string; valor: number } | null;
}

// ---------- Decisão 211: o histórico da planilha financeira ----------

/** carregando → ativa → substituída ou desfeita; carregando → descartada. */
export type SituacaoDaCargaHistorico = "carregando" | "ativa" | "substituida" | "desfeita" | "descartada";

/** `periodo`: a planilha de um período até 30/09/2026. `cauda`: depois do
 *  corte, só os movimentos e as notas dos jobs até o 3T que não existem no
 *  sistema (decisão 211, A6). `so_dre`: depois do corte, as linhas já pagas
 *  pelo sistema, que contam no resultado e não no saldo. `previsao` (decisão
 *  232): o que a planilha prevê para depois da exportação; conta no saldo e no
 *  resultado só depois de ligado a uma linha do banco. */
export type TipoDaCargaHistorico = "periodo" | "cauda" | "so_dre" | "previsao";

export type TabelaDoHistorico = "rateio" | "saldos" | "jobs" | "notas" | "movimentos";

/** Uma carga do histórico (`historico_cargas`, decisão 211, A1): um pacote
 *  carregado pela tela Financeiro › Cadastros › Histórico da planilha. */
export interface HistoricoCarga {
  id: string;
  tenant_id: string;
  nome: string;
  tipo: TipoDaCargaHistorico;
  periodo_de: string;
  periodo_ate: string;
  /** O dia em que a planilha foi baixada. */
  planilha_versao: string;
  planilha_arquivo: string;
  planilha_sha256: string;
  pacote_arquivo: string;
  pacote_sha256: string;
  /** O que o pacote declara: as linhas de cada tabela e, nos movimentos e nas notas, a soma do valor. */
  esperado: Record<TabelaDoHistorico, { linhas: number; soma?: string }>;
  /** As linhas que estavam no banco ao concluir ou ao descartar. Vazio enquanto carrega. */
  gravado: Partial<Record<TabelaDoHistorico, number>>;
  situacao: SituacaoDaCargaHistorico;
  criada_por: string;
  created_at: string;
  concluida_em: string | null;
  concluida_por: string | null;
  /** Desfeita, substituída ou descartada. */
  encerrada_em: string | null;
  encerrada_por: string | null;
  substituida_por: string | null;
}

/** Uma carga da planilha dos cartões (`historico_cartoes_cargas`, decisão 316). */
export interface HistoricoCartoesCarga {
  id: string;
  tenant_id: string;
  arquivo: string;
  arquivo_sha256: string;
  linhas: number;
  soma: number;
  /** Lançamentos de faturas que venceram antes de jan/2023: ficaram de fora. */
  ignorados: number;
  /** A primeira e a última fatura, pelo vencimento. Nulas até concluir. */
  vencimento_de: string | null;
  vencimento_ate: string | null;
  situacao: SituacaoDaCargaHistorico;
  criada_por: string;
  created_at: string;
  concluida_em: string | null;
  encerrada_em: string | null;
  encerrada_por: string | null;
}

/** Um movimento do extrato de uma conta na planilha (`historico_movimentos`). */
export interface HistoricoMovimento {
  id: string;
  tenant_id: string;
  carga_id: string;
  conta_bancaria_id: string;
  data: string;
  /** Com sinal: o que entra é positivo. */
  valor: number;
  /** O crédito e o débito como a planilha mostra, com o sinal dela. */
  credito_planilha: number | null;
  debito_planilha: number | null;
  classe: "dre" | "transferencia" | "estorno" | "sem classificação";
  empresa_id: string | null;
  empresa_nome: string | null;
  sigla_planilha: string | null;
  grupo: string | null;
  cod: string | null;
  competencia_trimestre: number | null;
  competencia_ano: number | null;
  plano_conta_tipo_id: string | null;
  plano_conta_subtipo_id: string | null;
  plano_codigo: string | null;
  regional_id: string | null;
  regional_nome: string | null;
  /** TD: de todas as regionais; só o relatório por regional rateia. */
  regional_todas: boolean;
  regional_planilha: string | null;
  /** `historico_jobs.chave`. */
  job_chave: string | null;
  job_nome: string | null;
  job_coluna: "job" | "evento" | null;
  tipo_planilha: string | null;
  descricao: string | null;
  fornecedor: string | null;
  parcela: string | null;
  documento: string | null;
  observacao: string | null;
  contrapartida: string | null;
  coluna_jobs: string | null;
  coluna_evento: string | null;
  coluna_reg: string | null;
  coluna_reg_cmh: string | null;
  dre_extra: string | null;
  ano_comp: string | null;
  aba: string;
  linha: number;
  digital: string;
  /**
   * Decisão 261: a baixa do sistema que esta linha registra — a PP paga
   * antes de a conta começar no sistema (`baixar_parcela_pp_pelo_historico`).
   * Cancelar a baixa desliga.
   */
  lancamento_id: string | null;
  created_at: string;
}

/** Uma nota fiscal da planilha (`historico_notas`). */
export interface HistoricoNota {
  id: string;
  tenant_id: string;
  carga_id: string;
  empresa_id: string | null;
  empresa_nome: string;
  empresa_por: string | null;
  estabelecimento: string;
  numero: string;
  situacao: "emitida" | "cancelada";
  classe: "job" | "distribuição de lucro" | "sem job";
  emissao: string | null;
  competencia_trimestre: number | null;
  competencia_ano: number | null;
  vencimento: string | null;
  recebimento: string | null;
  valor: number | null;
  deducao: number | null;
  valor_tributavel: number | null;
  iss: number | null;
  pis: number | null;
  cofins: number | null;
  csll: number | null;
  ir: number | null;
  adicional_ir: number | null;
  retencoes: number | null;
  total_impostos: number | null;
  job_chave: string | null;
  job_nome: string | null;
  coluna_job: string | null;
  cliente: string | null;
  municipio: string | null;
  cnae: string | null;
  obs: string | null;
  observacao: string | null;
  aba: string;
  linha: number;
  created_at: string;
}

/** Um job das abas de resultado da planilha (`historico_jobs`). */
export interface HistoricoJob {
  id: string;
  tenant_id: string;
  carga_id: string;
  /** A chave que os movimentos e as notas usam ("evento:NOME DO JOB 1T 2026"). */
  chave: string;
  nome: string;
  empresa_id: string | null;
  empresa_nome: string;
  aba: string;
  linha: number;
  ano: number;
  trimestre: "1T" | "2T" | "3T" | "4T" | null;
  projeto: string | null;
  cliente_id: string | null;
  cliente_planilha: string | null;
  marca_id: string | null;
  marca_planilha: string | null;
  servico_id: string | null;
  servico_planilha: string | null;
  gp: string | null;
  data_inicio: string | null;
  regional_id: string | null;
  regional_nome: string | null;
  regional_todas: boolean;
  regional_planilha: string | null;
  regional_por: string | null;
  /** "Copa": marcador, não regional. */
  marcador: string | null;
  status_planilha: string | null;
  codigo_antigo: string | null;
  /** O job do sistema, quando existe. */
  job_id: string | null;
  job_codigo: string | null;
  /** O motivo de ficar fora dos relatórios de resultado ("Copa sem lançamento"). */
  fora_do_resultado: string | null;
  outras_abas: string | null;
  /** A parte de cada regional no job, pelo código da planilha ({ NE: 0.25, SP: 0.75 }); nulo quando a planilha não divide. */
  rateio_regional: Record<string, number> | null;
  /** A alíquota teórica do job ("Imp Real %"), em fração. */
  imposto_teorico_percentual: number | null;
  /** O percentual de fee do job na planilha (a coluna depois de "FEE LÍQUIDO"), em fração. */
  fee_percentual: number | null;
  created_at: string;
}

/** Um percentual do rateio do TD (`historico_rateio_regional`). */
export interface HistoricoRateioRegional {
  id: string;
  tenant_id: string;
  carga_id: string;
  ano: number;
  /** Nulo: o ano inteiro. */
  trimestre: number | null;
  empresa_id: string;
  /** Nulo: todos os grupos que a planilha rateia. */
  grupo: string | null;
  regional_id: string | null;
  regional_nome: string;
  percentual: number;
  /** "Gerencial 24, linha 135". */
  origem: string;
  created_at: string;
}

/** O saldo da planilha no fim de um mês, por conta (`historico_saldos`). */
export interface HistoricoSaldo {
  id: string;
  tenant_id: string;
  carga_id: string;
  conta_bancaria_id: string;
  /** O primeiro dia do mês. */
  mes: string;
  saldo_planilha: number | null;
  /** Nulo no mês de abertura, que fica antes do período. */
  movimento: number | null;
  abertura: boolean;
  created_at: string;
}

// ---------- Task 008: contas a receber (faturamento) ----------

/** Origem da NOTA. Continua com três valores: a nota é do job, do BV ou
 *  avulsa — nunca "de save". */
export type FaturamentoOrigemTipo = "job" | "bv" | "avulso";

/** Origem de um ITEM da nota. Aqui existe `save`, e é o que separa o
 *  faturamento próprio do job do saldo em save que a mesma nota cobre
 *  (docs/decisions/028-save-entre-jobs.md). Espelha o enum
 *  `faturamento_origem` do Postgres, que tem os quatro. */
export type FaturamentoItemOrigemTipo = FaturamentoOrigemTipo | "save";
export type FaturamentoStatus = "emitido" | "cancelado";
export type TituloReceberStatus = "em_aberto" | "pago" | "cancelado";

export function faturamentoStatusLabel(s: FaturamentoStatus): string {
  return s === "emitido" ? "Emitido" : "Cancelado";
}

export function tituloReceberStatusLabel(s: TituloReceberStatus): string {
  switch (s) {
    case "em_aberto":
      return "Em aberto";
    case "pago":
      return "Pago";
    case "cancelado":
      return "Cancelado";
  }
}

export interface Faturamento {
  id: string;
  tenant_id: string;
  empresa_id: string;
  origem_tipo: FaturamentoOrigemTipo;
  /**
   * Origem única da nota, quando existe. NULO em NF agrupada (vários
   * jobs) e em avulso — nesses casos a verdade está em
   * `faturamento_itens`.
   */
  origem_id: string | null;
  cliente_id: string | null;
  fornecedor_id: string | null;
  numero_nf: string;
  /** Fora das telas desde a Tela 3.3; continua gravada, default "1". */
  serie: string;
  data_emissao: string;
  valor_total: number;
  descricao: string;
  /**
   * Classificação fiscal usada na emissão, informada pelo financeiro no
   * drawer "Faturar". Texto livre — não existe cadastro de CNAE no
   * projeto. Antes de 31/08/2026 era pedido à produção no envio.
   */
  cnae: string;
  /**
   * CNPJ para o qual a nota saiu, só dígitos (decisão 123). Desde a 184 é
   * o do campo "CNPJ do tomador" do Faturar (nasce com o do envio, ou com
   * o do cadastro do cliente na avulsa). Nulo nas notas anteriores a
   * 29/09/2026 — que saíram para o CNPJ do cadastro —, nas de BV e nas de
   * tomador no exterior.
   */
  cnpj_tomador: string | null;
  /** Decisão 184: tomador no exterior, nota sem CNPJ do tomador. */
  tomador_exterior: boolean;
  /** Decisão 292: o tomador não informado, como a prefeitura permite — sem
   *  CNPJ e sem a marca de exterior. */
  tomador_nao_informado: boolean;
  /** Decisão 184: o job a que a nota AVULSA se refere (empresa, regional e
   *  cliente são os dele). Não consome saldo de faturamento do job. */
  job_referencia_id: string | null;
  /** Decisão 256: nota do Novo faturamento — o financeiro faturou o job sem
   *  o envio da produção (fecha o envio, mesmo abaixo do previsto). */
  faturado_pelo_financeiro: boolean;
  /** Decisão 256: o mês (dia 1) que o Novo faturamento fatura no job mensal
   *  e na Mídia Off; nulo nos outros. Decisão 292: com vários jobs (ou o
   *  mesmo job em dois meses) o mês fica em cada item, e este fica nulo —
   *  leia `coalesce(item.mes_referencia, nota.mes_novo_faturamento)`. */
  mes_novo_faturamento: string | null;
  /** Decisão 256: o previsto do mês no dia da nota (fecha o mês no envio). */
  previsto_do_mes: number | null;
  /** Decisão 256: o repasse (custo AR) que sai da base do ISS. */
  valor_deducoes: number;
  /** Decisão 256: as alíquotas que o cliente retém na fonte, informadas no
   *  Faturar; a baixa abre com elas. */
  retencoes_previstas: RetencaoPrevista[];
  /** Decisão 256: CBS e IBS (reforma tributária, fase de teste), sobre o
   *  líquido (total − ISS − PIS − COFINS); registro, sem guia. Nulos nas
   *  notas anteriores. */
  aliquota_cbs: number | null;
  valor_cbs: number | null;
  aliquota_ibs: number | null;
  valor_ibs: number | null;
  /** Módulo fiscal (02/10/2026): o CNPJ emissor e o CNAE escolhidos na
   *  lista do cadastro de impostos. Nulos nas notas anteriores. */
  estabelecimento_id: string | null;
  fiscal_cnae_id: string | null;
  anexo_nf_path: string;
  /**
   * Preenchido só no faturamento avulso (campo "Centro de custo" do
   * formulário). Em job/BV é nulo: a classificação que vale para o DRE é
   * a escolhida na baixa do título.
   */
  plano_conta_tipo_id: string | null;
  plano_conta_subtipo_id: string | null;
  status: FaturamentoStatus;
  cancelado_em: string | null;
  cancelado_por: string | null;
  motivo_cancelamento: string | null;
  emitido_em: string;
  emitido_por: string;
}

/**
 * O que uma NF cobre, e por quanto — uma linha por job ou BV.
 *
 * É o que sustenta ao mesmo tempo a NF agrupada (vários jobs numa nota) e
 * o faturamento parcial (valor menor que o saldo da parcela).
 */
export interface FaturamentoItem {
  id: string;
  tenant_id: string;
  faturamento_id: string;
  origem_tipo: FaturamentoItemOrigemTipo;
  origem_id: string | null;
  /** Parcela do envio consumida. Só existe em item de job. */
  envio_parcela_id: string | null;
  valor: number;
  /** Decisão 292: o mês do item do Novo faturamento (nulo no item do envio
   *  e no job que não fatura por mês; nas notas antigas, está na nota). */
  mes_referencia: string | null;
  /** Decisão 292: o previsto do mês no dia da nota. */
  previsto_do_mes: number | null;
  created_at: string;
}

export interface TituloReceber {
  id: string;
  tenant_id: string;
  empresa_id: string;
  regional_id: string;
  faturamento_id: string;
  numero_parcela: number;
  valor: number;
  /** O que a nota diz. Imutável depois de emitida — trigger no banco. */
  data_vencimento: string;
  /** Quando o financeiro espera receber. Repactuável pelo lápis. */
  data_previsao_recebimento: string | null;
  /** Primeira previsão registrada. Congelada por trigger. */
  data_previsao_recebimento_primeira: string | null;
  /**
   * Dia em que o título passou do vencimento sem ser recebido
   * (`data_vencimento + 1`). Gravada uma vez pela rotina diária
   * `rolar_previsao_de_titulos_vencidos` e nunca limpa: sobrevive à baixa,
   * para o relatório conseguir listar quem atrasou. Nula em título que
   * nunca atrasou.
   *
   * A pastilha "Inadimplente" da tela NÃO sai daqui — ela deriva de
   * `data_vencimento < hoje`, para não depender de a rotina ter rodado.
   */
  inadimplente_desde: string | null;
  status: TituloReceberStatus;
  pago_em: string | null;
  pago_por: string | null;
  conta_bancaria_recebimento_id: string | null;
  lancamento_id: string | null;
  cancelado_em: string | null;
  cancelado_por: string | null;
  created_at: string;
}

// ---------- Forma de pagamento e cartões (20/08/2026) ----------

export type FormaPagamento =
  | "pix"
  | "transferencia"
  | "boleto"
  | "cartao_credito"
  | "debito_automatico";

export const formaPagamentoLabel = (f: FormaPagamento): string =>
  ({
    pix: "PIX",
    transferencia: "Transferência",
    boleto: "Boleto",
    cartao_credito: "Cartão de Crédito",
    debito_automatico: "Débito Automático",
  })[f];

export type BandeiraCartao =
  | "visa"
  | "master"
  | "elo"
  | "amex"
  | "hipercard"
  | "outra";

export const bandeiraCartaoLabel = (b: BandeiraCartao): string =>
  ({
    visa: "Visa",
    master: "Mastercard",
    elo: "Elo",
    amex: "American Express",
    hipercard: "Hipercard",
    outra: "Outra",
  })[b];

export interface CartaoCredito {
  id: string;
  tenant_id: string;
  nome: string;
  banco: string;
  bandeira: BandeiraCartao;
  ultimos_4_digitos: string;
  /** Os finais que este cartão substituiu: as faturas deles no histórico
   *  aparecem dentro deste cartão (decisão 334). */
  finais_anteriores: string[];
  dono: string;
  dia_vencimento_fatura: number;
  /** Dia em que a fatura FECHA — decide em qual fatura a compra cai.
   *  `null` em cartão cadastrado antes de 28/08/2026; a conta cai no
   *  comportamento antigo, que usava o vencimento como fronteira. */
  dia_fechamento_fatura: number | null;
  /** Empresa dona do cartão, quando faz sentido dizer. NÃO restringe: o
   *  cartão paga despesa de qualquer empresa, como as contas bancárias
   *  fazem. A empresa de cada despesa vem do item (28/08/2026). */
  empresa_id: string | null;
  ativo: boolean;
  created_at: string;
  created_by: string | null;
  updated_at: string;
}

// ---------- Task 012: contas_avulsas ----------

export type ContaAvulsaStatus = "aprovada" | "baixada";

export const contaAvulsaStatusLabel = (s: ContaAvulsaStatus): string =>
  ({
    aprovada: "Aprovada",
    baixada: "Baixada",
  })[s];

export type FrequenciaRecorrencia = "quinzenal" | "mensal" | "anual";

export const frequenciaRecorrenciaLabel = (f: FrequenciaRecorrencia): string =>
  ({
    quinzenal: "Quinzenal",
    mensal: "Mensal",
    anual: "Anual",
  })[f];

export interface ContaAvulsaRecorrente {
  id: string;
  tenant_id: string;
  /** REC-00001, por tenant (decisão 272). O gatilho preenche na criação. */
  codigo: string;
  empresa_id: string;
  descricao: string;
  valor: string; // numeric → string do supabase-js
  fornecedor_id: string | null;
  cliente_id: string | null;
  // Sem `job_id` desde 15/09/2026 (decisão 069): a coluna existe no banco,
  // barrada por CHECK, e a regional vem só do rateio.
  plano_conta_tipo_id: string;
  plano_conta_subtipo_id: string;
  frequencia: FrequenciaRecorrencia;
  dia_do_mes: number | null;
  dia_quinzena_1: number | null;
  dia_quinzena_2: number | null;
  dia_do_ano_dia: number | null;
  dia_do_ano_mes: number | null;
  proxima_data: string; // YYYY-MM-DD
  data_fim: string | null; // YYYY-MM-DD
  forma_pagamento: FormaPagamento | null;
  cartao_credito_id: string | null;
  // md5 de fornecedor|descrição da planilha: tira a previsão da planilha do
  // fluxo (decisão 235). Nulo na recorrência criada pela tela.
  previsao_chave: string | null;
  /** A conta varia todo mês: o título nasce estimado, "Aguardando conta" (decisão 272). */
  valor_variavel: boolean;
  /** Débito automático: o começo do histórico do banco (decisão 272). */
  texto_no_extrato: string | null;
  ativo: boolean;
  criado_por: string;
  created_at: string;
  updated_at: string;
}

export interface ContaAvulsa {
  id: string;
  tenant_id: string;
  /** `AV-00001`. Identifica a avulsa na coluna Origem da Conciliação —
   *  `descricao` é texto livre e não serve de identificador. `null` nas
   *  linhas anteriores a 28/08/2026. */
  codigo: string | null;
  empresa_id: string;
  regional_id: string;
  descricao: string;
  valor: string; // numeric → string do supabase-js
  natureza: NaturezaLancamento;
  /**
   * Vencimento ORIGINAL — a data informada na criação (ou a data da
   * ocorrência, quando gerada por recorrência). A partir da Tela 3.2 é a
   * coluna "Venc. original" da aba Títulos a Pagar.
   */
  data_prevista_pagamento: string | null; // YYYY-MM-DD
  /** Data de pagamento vigente, repactuável. Nasce igual à original. */
  data_pagamento: string | null; // YYYY-MM-DD
  /** Primeira data de pagamento definida. Congelada por trigger. */
  data_pagamento_primeira: string | null; // YYYY-MM-DD
  status: ContaAvulsaStatus;
  fornecedor_id: string | null;
  cliente_id: string | null;
  /** Destinatário quando a origem é folha ou repasse direto a
   *  colaborador. Adicionado em 21/09/2026 pelo módulo pgto-remessa
   *  (ADR 002) — complementa (não substitui) fornecedor_id/cliente_id:
   *  no fluxo de folha, colaborador_id é preenchido e fornecedor_id
   *  fica null. */
  colaborador_id: string | null;
  /** Preenchido quando esta avulsa foi materializada por uma linha de
   *  folha_pagamento aprovada. Aponta pra folhas_pagamento.id. */
  folha_id: string | null;
  /** 44 dígitos do código de barras do boleto que paga esta avulsa.
   *  Preenchido quando forma_pagamento é 'boleto'. Adicionado em
   *  21/09/2026 pelo módulo pgto-remessa (fase 4.3). */
  codigo_barras: string | null;
  // Sem `job_id` desde 15/09/2026 (decisão 069): a coluna existe no banco,
  // barrada por CHECK, e a regional vem só do rateio.
  plano_conta_tipo_id: string;
  plano_conta_subtipo_id: string;
  pago_em: string | null;
  pago_por: string | null;
  conta_bancaria_baixa_id: string | null;
  recorrente_id: string | null;
  /** Título de recorrência que varia: o valor ainda é a estimativa (decisão 272). */
  valor_estimado: boolean;
  /** Quando a conta do mês foi lançada nesse título (decisão 272). */
  conta_lancada_em: string | null;
  forma_pagamento: FormaPagamento | null;
  cartao_credito_id: string | null;
  /**
   * O dia em que a compra aconteceu. É ele que escolhe a fatura do
   * cartão; vazio significa hoje. Não confundir com
   * `data_prevista_pagamento`, que no cartão é CONSEQUÊNCIA — o
   * vencimento da fatura em que a compra caiu (29/08/2026).
   */
  data_compra: string | null;
  /**
   * A compra que este lançamento estorna, quando ele é um estorno.
   *
   * Aponta para a COMPRA, nunca para a parcela: uma compra em 3x
   * estornada por inteiro é UM estorno do valor cheio, e as parcelas já
   * pagas continuam pagas — o crédito cai na fatura aberta do dia do
   * estorno. Se o parcelamento re-apontar isso para a parcela, quebra.
   *
   * Quando preenchido, o banco força `natureza = 'entrada'` e copia
   * empresa, plano de contas, job, fornecedor e cliente da compra: um
   * estorno com plano diferente do da compra não se anula no DRE, e
   * anular é a razão de ele existir.
   */
  estorno_de_avulsa_id: string | null;
  /**
   * Compra parcelada no cartão. A primeira parcela é a CABEÇA
   * (`parcela_numero = 1`, `parcela_de_avulsa_id = null`) e as outras
   * apontam para ela; cada uma tem `data_compra` um mês à frente, e por
   * isso cai sozinha na competência seguinte.
   *
   * Não há tabela de parcelas: cada parcela É uma avulsa, porque cada uma
   * é uma linha da fatura daquele mês, com valor e lançamento próprios.
   * O estorno se prende à cabeça e mede o teto pelo grupo.
   */
  parcela_numero: number;
  parcela_total: number;
  parcela_de_avulsa_id: string | null;
  /**
   * Título de Títulos a Receber (decisão 124): a mesma tabela guarda o
   * recebimento avulso e o rendimento de aplicação, sempre natureza
   * `entrada`. `null` é a conta avulsa do contas a pagar, como sempre.
   */
  tipo_entrada: TipoEntradaAvulsa | null;
  /** Rendimento: a conta de aplicação em que ele entra (a baixa só pode
   *  ser nela). `null` fora do rendimento. */
  conta_bancaria_prevista_id: string | null;
  /** Rendimento: o mês, sempre no dia 1 ("2026-09-01"). Um por conta e
   *  por mês. `null` fora do rendimento. */
  competencia: string | null;
  /** Número da nota, nas notas de sócio (decisão 231). `null` nas outras. */
  numero_nf: string | null;
  criado_por: string;
  created_at: string;
  updated_at: string;
}

export type TipoEntradaAvulsa = "recebimento_avulso" | "rendimento";

// ---------- Decisão 125: baixa parcial e impostos retidos ----------

/** Os impostos que podem ser retidos na fonte. Decisão 361 (24/12/2026): o
 *  INSS (Lei 8.212/1991, art. 31: 11% na cessão de mão de obra) entra na
 *  retenção feita ao pagar fornecedor; a 125 o tinha deixado de fora (D6 1a).
 *  Na retenção que o CLIENTE faz na nossa nota ele não entra: use
 *  `IMPOSTOS_RETIDOS_PELO_CLIENTE`. */
export type ImpostoRetido = "ISS" | "PIS" | "COFINS" | "CSLL" | "IRRF" | "INSS";

/** Decisão 286: o ajuste sem NF — o total retido, sem destrinchar, fora do
 *  fiscal. Só no lançamento avulso sem NF e na baixa dele. */
export const NAO_DESTRINCHADO = "NAO_DESTRINCHADO" as const;
export type ImpostoDaRetencao = ImpostoRetido | typeof NAO_DESTRINCHADO;
/** O nome na tela: o ajuste sem NF não é um imposto. */
export function rotuloDoImpostoRetido(imposto: string): string {
  return imposto === NAO_DESTRINCHADO ? "Ajuste sem NF" : imposto;
}

/** Decisão 256: a retenção que o cliente faz, informada no Faturar
 *  (`faturamentos.retencoes_previstas`). O valor se refaz: o ISS sobre a
 *  base de cálculo (o total menos as deduções), os federais sobre o total. */
export interface RetencaoPrevista {
  imposto: ImpostoRetido;
  /** Em %. */
  aliquota: number;
}

/** Uma linha de `baixas_retencoes`: o imposto retido numa baixa. */
export interface RetencaoDaBaixa {
  /** Decisão 286: `NAO_DESTRINCHADO` é o ajuste sem NF (só o valor; sem alíquota). */
  imposto: ImpostoDaRetencao;
  /** Em %, com até 4 casas. Nula quando só o valor foi informado. */
  aliquota: number | null;
  valor: number;
  /** Decisão 311: o motivo da retenção sem destrinchar na baixa da folha. */
  motivo?: string;
}

/** Na ordem em que a baixa mostra. `nota` vai ao lado do nome. */
export const IMPOSTOS_RETIDOS: ReadonlyArray<{
  imposto: ImpostoRetido;
  dica: string;
  nota: string | null;
}> = [
  { imposto: "ISS", dica: "Imposto sobre serviços, retido para o município.", nota: null },
  { imposto: "PIS", dica: "Retenção de PIS na fonte.", nota: null },
  { imposto: "COFINS", dica: "Retenção de COFINS na fonte.", nota: null },
  { imposto: "CSLL", dica: "Retenção de CSLL na fonte.", nota: null },
  { imposto: "IRRF", dica: "Imposto de renda retido na fonte.", nota: "IR retido (antecipa o IRPJ)" },
  {
    imposto: "INSS",
    dica: "Contribuição previdenciária retida na cessão de mão de obra (11% do valor da nota; Lei 8.212, art. 31).",
    nota: null,
  },
];

/** Decisão 361: o que o cliente pode reter na nossa nota (Faturar e baixa
 *  do recebimento): os mesmos de antes, sem o INSS. */
export const IMPOSTOS_RETIDOS_PELO_CLIENTE = IMPOSTOS_RETIDOS.filter((i) => i.imposto !== "INSS");

// ---------- Tela 3.2: título a pagar (visão unificada) ----------

/**
 * De onde o título veio. Não é coluna de banco: a aba "Títulos a Pagar"
 * não tem tabela própria (decisão do plano: sem tabela-espelho). Ela
 * nasce da união de duas fontes, e a origem se deduz assim:
 *
 *   pp                 → parcela de `pedidos_compra_parcelas` de PP aprovada
 *   avulso             → `contas_avulsas` sem `folha_id` nem `recorrente_id`
 *   folha              → `contas_avulsas` com `folha_id` preenchido
 *                        (materialização de folha aprovada — ADR 002)
 *   recorrencia        → `contas_avulsas` com `recorrente_id` preenchido
 *                        (a ocorrência que `gerar_ocorrencias_recorrentes` cria)
 *   desembolso         → parcela de `desembolsos_parcelas` de desembolso aprovado
 *   pp_devolucao_verba → linha de `pp_verba_devolucoes` (título negativo:
 *                        entrada quando o gerente devolve saldo da verba)
 */
export type OrigemTitulo =
  | "pp"
  | "avulso"
  | "folha"
  | "recorrencia"
  | "desembolso"
  | "pp_devolucao_verba"
  /** Fatura de cartão FECHADA. Ela desce para Títulos a Pagar como UM
   *  título — os itens de dentro dela nunca aparecem ali, senão a tela
   *  teria dezenas de linhas para uma única baixa (28/08/2026). */
  | "fatura_cartao";

export const origemTituloLabel = (o: OrigemTitulo, ppCodigo?: string | null): string =>
  o === "pp" ? (ppCodigo ?? "PP")
    : o === "avulso" ? "AVULSO"
    : o === "folha" ? "FOLHA"
    : o === "recorrencia" ? "RECORRÊNCIA"
    : o === "desembolso" ? "DESEMBOLSO"
    : o === "fatura_cartao" ? "FATURA CARTÃO"
    : "DEVOLUÇÃO VERBA";

/** Status de uma fatura de cartão. */
export type FaturaCartaoStatus = "aberta" | "fechada" | "paga" | "cancelada";

export interface FaturaCartao {
  id: string;
  tenant_id: string;
  cartao_credito_id: string;
  codigo: string;
  /** A linha de corte desta fatura — decide o que entra nela. */
  competencia_fechamento: string;
  data_vencimento: string;
  status: FaturaCartaoStatus;
  /** O que o banco cobrou. Informado no fechamento. */
  valor_cobrado: number | null;
  fechada_em: string | null;
  fechada_por: string | null;
  created_at: string;
  created_by: string | null;
}

/** `a_pagar` enquanto não há baixa; `pago` depois dela. */
export type TituloPagarStatus = "a_pagar" | "pago";

export interface ContaAvulsaAnexo {
  id: string;
  tenant_id: string;
  conta_avulsa_id: string;
  arquivo_path: string;
  arquivo_nome_original: string;
  arquivo_tamanho_bytes: number;
  arquivo_mimetype: string;
  created_by: string | null;
  created_at: string;
  /** Que documento é o arquivo (28/08/2026). */
  documento_tipo: DocumentoTipo | null;
  documento_numero: string | null;
  /** Decisão 285: na NF, os dados dela e a ligação com o cadastro de notas. */
  nf_data_emissao: string | null;
  nf_valor: number | null;
  nf_tomador_estabelecimento_id: string | null;
  /** A parte da NF nesta conta quando ela cobre outro documento; nula = a nota inteira. */
  nf_valor_na_conta: number | null;
  nota_fiscal_id: string | null;
}

/** Decisão 285: uma retenção na fonte decidida no lançamento avulso. */
export interface ContaAvulsaRetencao {
  id: string;
  tenant_id: string;
  conta_avulsa_id: string;
  imposto: ImpostoDaRetencao;
  aliquota: number;
  /** Decisão 286: o motivo do ajuste sem NF (`NAO_DESTRINCHADO`). */
  motivo: string | null;
  criado_por: string;
  created_at: string;
}

export interface ContaAvulsaHistorico {
  id: string;
  tenant_id: string;
  conta_avulsa_id: string;
  campo_alterado: string;
  valor_anterior: string | null;
  valor_novo: string | null;
  alterado_por: string;
  alterado_em: string;
}

// ---------- Task 014: rateio regional de contas avulsas ----------

export interface ContaAvulsaRateio {
  id: string;
  tenant_id: string;
  conta_avulsa_id: string;
  regional_id: string;
  percentual: string;  // numeric → string do supabase-js
  created_at: string;
}

export interface ContaAvulsaRecorrenteRateio {
  id: string;
  tenant_id: string;
  recorrente_id: string;
  regional_id: string;
  percentual: string;
  created_at: string;
}

/** Linha de rateio no cliente (com percentual como número — o form).
 *  Fonte-verdade: schema Zod em lib/validations/conta-avulsa.ts. */
export type { RateioLinhaInput } from "@/lib/validations/conta-avulsa";

// ---------- Desembolsos (20/08/2026) ----------

export type DesembolsoStatus =
  | "em_avaliacao"
  | "aprovada"
  | "pago"
  | "rejeitada"
  | "cancelada";

export const desembolsoStatusLabel = (s: DesembolsoStatus): string =>
  ({
    em_avaliacao: "Em avaliação",
    aprovada: "Aprovada",
    pago: "Pago",
    rejeitada: "Rejeitada",
    cancelada: "Cancelada",
  })[s];

export interface Desembolso {
  id: string;
  tenant_id: string;
  codigo: string;
  empresa_id: string;
  descricao: string;
  valor: string; // numeric → string
  status: DesembolsoStatus;
  fornecedor_id: string | null;
  cliente_id: string | null;
  job_id: string | null;
  data_prevista_pagamento: string | null;
  motivo_rejeicao: string | null;
  motivo_cancelamento: string | null;
  criado_por: string;
  aprovada_por: string | null;
  aprovada_em: string | null;
  rejeitada_por: string | null;
  rejeitada_em: string | null;
  cancelada_por: string | null;
  cancelada_em: string | null;
  pago_em: string | null;
  pago_por: string | null;
  created_at: string;
  updated_at: string;
  /** Intenção de pagamento registrada na aprovação (decisão 093, §12).
   *  Cartão aqui não amarra a fatura — isso é da baixa. */
  forma_pagamento: FormaPagamento | null;
  cartao_credito_id: string | null;
  /** Decisão 264: quem recebe — o fornecedor, ou reembolso a quem pediu. */
  favorecido_tipo: "fornecedor" | "reembolso" | null;
  /** Decisão 264: o último envio ao financeiro e o reenvio do rejeitado. */
  enviado_em: string | null;
  reenviado_em: string | null;
  /** Decisão 264: pagamento urgente (libera a quarta de exceções), com justificativa. */
  urgente: boolean;
  urgente_justificativa: string | null;
}

/** Um comprovante do pedido de desembolso (decisão 264): o arquivo, o tipo
 *  e, na NF, os dados da nota e a parte dela neste pedido; no reembolso, a
 *  data e o valor do gasto. */
export interface DesembolsoAnexo {
  id: string;
  tenant_id: string;
  desembolso_id: string;
  arquivo_path: string;
  arquivo_nome_original: string;
  arquivo_tamanho_bytes: number;
  arquivo_mimetype: string | null;
  documento_tipo: DocumentoTipo | null;
  documento_numero: string | null;
  nf_data_emissao: string | null;
  nf_valor: string | null;
  nf_tomador_estabelecimento_id: string | null;
  /** A parte da NF neste pedido (null = a nota inteira). */
  nf_valor_no_pedido: string | null;
  /** A nota do cadastro único (`notas_fiscais_fornecedor`), ligada no envio. */
  nota_fiscal_id: string | null;
  criado_por: string;
  created_at: string;
}

export interface DesembolsoParcela {
  id: string;
  tenant_id: string;
  desembolso_id: string;
  numero: number;
  data_vencimento: string;
  data_pagamento: string | null;
  data_pagamento_primeira: string | null;
  valor: string;
  pago_em: string | null;
  pago_por: string | null;
  created_at: string;
  updated_at: string;
}

// ---------- Módulo RH (2026-09-16) ----------
//
// Fundação do módulo de Recursos Humanos. Ver docs/modulos/rh/*.
// Todas as tabelas têm RLS gate `is_tenant_admin(tenant_id) OR
// is_tenant_rh(tenant_id)` — só administrador e rh acessam.

export type TipoContratacao =
  | "pj"
  | "mei"
  | "clt_recibo"
  | "clt"
  | "estagio"
  | "socio";

/** Rótulo canônico do tipo de contratação, como o produto chama na California:
 *  - clt_recibo vira "Híbrido" (quem está no sistema é a parte PJ; a parte CLT
 *    vem da contabilidade). Em telas que precisam diferenciar as duas pernas
 *    (lista do financeiro, tabela de linhas de folha), use a origem da folha
 *    pra sufixar "Híbrido · PJ" / "Híbrido · CLT". */
export function tipoContratacaoLabel(tipo: TipoContratacao): string {
  switch (tipo) {
    case "pj":
      return "PJ";
    case "mei":
      return "MEI";
    case "clt_recibo":
      return "Híbrido";
    case "clt":
      return "CLT";
    case "estagio":
      return "Estágio";
    case "socio":
      return "Sócio";
  }
}

/**
 * Indica se, pro tipo de contratação, o colaborador emite NF ao receber
 * férias. PJ e MEI emitem pelo valor cheio; clt_recibo emite só a parte
 * RPA (parte PJ do híbrido). CLT puro, estagiário e sócio recebem pela
 * folha/contabilidade, sem NF. */
export function emitiNfDeFerias(tipo: TipoContratacao): boolean {
  return tipo === "pj" || tipo === "mei" || tipo === "clt_recibo";
}

/** Catálogo tenant-wide de níveis de cargo (hierarquia, não faixa salarial). */
export interface Nivel {
  id: string;
  tenant_id: string;
  codigo: string;
  descricao: string | null;
  ordem: number | null;
  ativo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Cadastro mestre de colaboradores. Dados fixos que não mudam com
 *  alocação (Camada 1) nem com folha (Camada 2). */
export interface Colaborador {
  id: string;
  tenant_id: string;
  nome: string;
  /** E-mail corporativo (California). Usado como principal em UI. */
  email: string | null;
  /** E-mail pessoal — coluna nova em 29/09/2026 pra suportar os dois
   *  emails que o CSV do RH traz. Opcional; UI mostra apenas se houver. */
  email_pessoal: string | null;
  telefone: string | null;
  tipo_contratacao: TipoContratacao;
  /** Regime de desconto de benefícios. Default herdado do tipo_contratacao
   *  via trigger no banco; ver `BeneficiosDescontamEm`. */
  beneficios_descontam_em: BeneficiosDescontamEm;
  /** CPF do colaborador — 11 dígitos. Sempre obrigatório no cadastro
   *  novo (decisão 2026-09-25). 20 legados ainda podem estar null. */
  cpf: string | null;
  /** CNPJ da razão social — 14 dígitos. Obrigatório app-level quando
   *  tipo_contratacao é pj ou clt_recibo. Null pros demais tipos. */
  cnpj: string | null;
  funcao: string;
  nivel_id: string | null;
  data_nascimento: string | null;
  area: string | null;
  data_admissao: string;
  data_encerramento: string | null;
  status: CadastroStatus;
  /** Dados bancários e PIX — mesmo shape que `fornecedores` já usa.
   *  Todos nullable: pré-folha o cadastro pode estar incompleto. O gate
   *  de completude é o gerador CNAB, não o cadastro. Adicionado em
   *  21/09/2026 pelo módulo pgto-remessa (fase 4). */
  banco_codigo: string | null;
  banco_nome: string | null;
  agencia: string | null;
  agencia_dv: string | null;
  conta: string | null;
  conta_dv: string | null;
  tipo_conta: TipoContaBancariaFornecedor | null;
  pix_tipo: PixTipoChave | null;
  pix_chave: string | null;
  /** RG do colaborador. Texto livre (RG varia por estado). Obrigatório
   *  no cadastro novo desde 29/09/2026 (task 007). */
  rg: string | null;
  /** Razão social do PJ (nome empresarial). Obrigatório app-level
   *  quando tipo_contratacao é pj ou clt_recibo. */
  razao_social: string | null;
  /** Natureza jurídica do PJ. Ver lib/rh/naturezas-pj.ts pros textos
   *  usados no contrato. Obrigatório app-level quando é PJ. */
  pj_natureza: PjNatureza | null;
  /** Decisão 311 (14/12/2026): o regime do CNPJ do PJ pela consulta na
   *  Receita (`normal` = Lucro Presumido ou Real). Define o que a aprovação
   *  da folha pode reter: Simples, só ISS; MEI, nada; sem regime, não retém. */
  regime_tributario: RegimeTributarioFornecedor | null;
  /** Desde quando no Simples ou no MEI, pela mesma consulta. */
  regime_desde: string | null;
  /** O dia da consulta do CNPJ que gravou o regime. */
  regime_consultado_em: string | null;
  /** Endereço — 7 campos. Complemento é opcional; resto entra como
   *  pendência Nível 2. */
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  /** Líder direto — qualquer profile do sistema. Opcional. Adicionado
   *  em 2026-09-29 (task 007). */
  lider_id: string | null;
  /** Vínculo opcional com auth.users. Populado quando o colaborador
   *  recebe acesso ao sistema (role colaborador). Adicionado em
   *  2026-10-02 pelo subsistema de Férias (S1). */
  user_id: string | null;

  // ---- Dados complementares (wizard de boas-vindas, 16/11/2026) ----
  /** Apelido / nome social. Mostrado na UI quando preenchido. */
  nome_preferido: string | null;
  /** Cidade de origem (≠ endereço residencial). */
  cidade_origem: string | null;
  estado_civil: EstadoCivil | null;
  /** Flag; dados dos filhos continuam em `dependentes`. */
  possui_filhos: boolean | null;
  /** Quantos filhos a pessoa tem. Só preenchido quando possui_filhos=true.
   *  Opcional mesmo com flag true (RH pode não ter perguntado). 25/11/2026. */
  quantidade_filhos: number | null;
  vegetariano: boolean | null;
  restricao_alimentar: string | null;
  emergencia_nome: string | null;
  emergencia_parentesco: string | null;
  emergencia_telefone: string | null;
  hobbies: string | null;
  curiosidade: string | null;
  tamanho_camiseta: TamanhoCamiseta | null;
  etnia: Etnia | null;
  genero_identidade: GeneroIdentidade | null;
  orientacao_sexual: OrientacaoSexual | null;
  pcd: PcdOpcao | null;
  /** Texto livre quando pcd='sim'. */
  pcd_descricao: string | null;
  observacao_saude: string | null;
  /** Path do arquivo de foto no bucket `colaboradores-documentos`.
   *  Atalho — a linha também existe em `colaboradores_documentos`. */
  foto_path: string | null;
  /** Onde a pessoa mora fisicamente. Independente da regional de alocação
   *  — alguém em Hub pode morar em SP ou NE. Alimenta o filtro da lista
   *  e análise do RH (25/11/2026). */
  localizacao: ColaboradorLocalizacao | null;
  /** Timestamp de quando o colaborador completou o perfil pela primeira
   *  vez via wizard. Enquanto NULL, o modal aparece em toda sessão
   *  nova. */
  perfil_completado_em: string | null;

  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type EstadoCivil =
  | "solteiro"
  | "casado"
  | "uniao_estavel"
  | "divorciado"
  | "viuvo"
  | "separado";

export function estadoCivilLabel(e: EstadoCivil): string {
  switch (e) {
    case "solteiro":      return "Solteiro(a)";
    case "casado":        return "Casado(a)";
    case "uniao_estavel": return "União estável";
    case "divorciado":    return "Divorciado(a)";
    case "viuvo":         return "Viúvo(a)";
    case "separado":      return "Separado(a)";
  }
}

export type ColaboradorLocalizacao =
  | "SP"
  | "NE"
  | "NO"
  | "RJ"
  | "SC"
  | "BH"
  | "SSB";

export const COLABORADOR_LOCALIZACOES: ColaboradorLocalizacao[] = [
  "SP",
  "NE",
  "NO",
  "RJ",
  "SC",
  "BH",
  "SSB",
];

export function localizacaoLabel(l: ColaboradorLocalizacao): string {
  switch (l) {
    case "SP":  return "São Paulo";
    case "NE":  return "Salvador";
    case "NO":  return "Fortaleza";
    case "RJ":  return "RJ";
    case "SC":  return "Floripa";
    case "BH":  return "Belo Horizonte";
    case "SSB": return "São Sebastião/SP";
  }
}

export type TamanhoCamiseta = "pp" | "p" | "m" | "g" | "gg" | "xg" | "xxg";

export function tamanhoCamisetaLabel(t: TamanhoCamiseta): string {
  return t.toUpperCase();
}

export type Etnia =
  | "branca"
  | "preta"
  | "parda"
  | "amarela"
  | "indigena"
  | "prefiro_nao_informar";

export function etniaLabel(e: Etnia): string {
  switch (e) {
    case "branca":               return "Branca";
    case "preta":                return "Preta";
    case "parda":                return "Parda";
    case "amarela":              return "Amarela";
    case "indigena":             return "Indígena";
    case "prefiro_nao_informar": return "Prefiro não informar";
  }
}

export type GeneroIdentidade =
  | "mulher_cis"
  | "mulher_trans"
  | "homem_cis"
  | "homem_trans"
  | "nao_binario"
  | "outro"
  | "prefiro_nao_informar";

export function generoIdentidadeLabel(g: GeneroIdentidade): string {
  switch (g) {
    case "mulher_cis":           return "Mulher cisgênero";
    case "mulher_trans":         return "Mulher transgênero";
    case "homem_cis":            return "Homem cisgênero";
    case "homem_trans":          return "Homem transgênero";
    case "nao_binario":          return "Não-binário";
    case "outro":                return "Outro";
    case "prefiro_nao_informar": return "Prefiro não informar";
  }
}

export type OrientacaoSexual =
  | "heterossexual"
  | "homossexual"
  | "bissexual"
  | "assexual"
  | "pansexual"
  | "outro"
  | "prefiro_nao_informar";

export function orientacaoSexualLabel(o: OrientacaoSexual): string {
  switch (o) {
    case "heterossexual":        return "Heterossexual";
    case "homossexual":          return "Homossexual";
    case "bissexual":            return "Bissexual";
    case "assexual":             return "Assexual";
    case "pansexual":            return "Pansexual";
    case "outro":                return "Outro";
    case "prefiro_nao_informar": return "Prefiro não informar";
  }
}

export type PcdOpcao = "nao" | "sim" | "prefiro_nao_informar";

export function pcdOpcaoLabel(p: PcdOpcao): string {
  switch (p) {
    case "nao":                  return "Não";
    case "sim":                  return "Sim";
    case "prefiro_nao_informar": return "Prefiro não informar";
  }
}

export type ColaboradorDocumentoTipo =
  | "foto"
  | "cnpj"
  | "ccmei"
  | "rg_cnh"
  | "cpf"
  | "comprovante_residencia"
  | "pis"
  | "ctps"
  | "titulo_eleitor"
  | "contrato"
  | "outro";

export function colaboradorDocumentoTipoLabel(t: ColaboradorDocumentoTipo): string {
  switch (t) {
    case "foto":                   return "Foto";
    case "cnpj":                   return "Cartão CNPJ";
    case "ccmei":                  return "CCMEI";
    case "rg_cnh":                 return "RG, CNH ou CPF";
    case "cpf":                    return "CPF";
    case "comprovante_residencia": return "Comprovante de residência";
    case "pis":                    return "PIS";
    case "ctps":                   return "Carteira de Trabalho";
    case "titulo_eleitor":         return "Título de eleitor";
    case "contrato":               return "Contrato";
    case "outro":                  return "Outro";
  }
}

/** Documento pessoal anexado pelo colaborador (RG, CPF, CNPJ, CCMEI,
 *  comprovante, PIS, CTPS, título, foto). Metadado aqui, arquivo no
 *  bucket `colaboradores-documentos`. Vários por tipo (RG frente+verso,
 *  CTPS multi-página). */
export interface ColaboradorDocumento {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  tipo: ColaboradorDocumentoTipo;
  arquivo_path: string;
  arquivo_nome: string;
  arquivo_tamanho_bytes: number | null;
  mime_type: string | null;
  uploaded_by: string | null;
  uploaded_at: string;
  created_at: string;
  updated_at: string;
}

export type PjNatureza = "mei" | "me" | "ltda" | "eireli" | "slu";

export function pjNaturezaLabel(n: PjNatureza): string {
  switch (n) {
    case "mei":
      return "MEI";
    case "me":
      return "ME";
    case "ltda":
      return "LTDA";
    case "eireli":
      return "EIRELI";
    case "slu":
      return "SLU";
  }
}

export type ContratacaoStatus =
  | "rascunho"
  | "proposta_enviada"
  | "aceite_recebido"
  | "dados_completos"
  | "contrato_gerado"
  | "contrato_assinado"
  | "efetivada"
  | "recusada"
  | "desistiu"
  | "expirada";

export function contratacaoStatusLabel(s: ContratacaoStatus): string {
  switch (s) {
    case "rascunho":
      return "Rascunho";
    case "proposta_enviada":
      return "Aguardando aceite";
    case "aceite_recebido":
      return "Aguardando dados";
    case "dados_completos":
      return "Aguardando contrato";
    case "contrato_gerado":
      return "Aguardando assinatura";
    case "contrato_assinado":
      return "Pronta pra efetivar";
    case "efetivada":
      return "Efetivada";
    case "recusada":
      return "Recusada";
    case "desistiu":
      return "Desistiu";
    case "expirada":
      return "Link expirado";
  }
}

/** Pipeline de contratação. Isolado de Colaborador; converte quando
 *  status vira 'efetivada'. Task 007. */
export interface Contratacao {
  id: string;
  tenant_id: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;

  // Carta proposta
  nome: string;
  email: string;
  cargo: string;
  salario_proposto: string;
  data_admissao: string;

  // Interno RH
  empresa_id: string;
  regional_id: string | null;
  tipo_contratacao: TipoContratacao;
  nivel_id: string | null;
  area: string | null;
  pj_natureza: PjNatureza | null;
  /** Líder direto previsto pro candidato. Opcional. Migra pro
   *  colaborador na efetivação. */
  lider_id: string | null;

  // Dados coletados no aceite
  cpf: string | null;
  cnpj: string | null;
  razao_social: string | null;
  rg: string | null;
  telefone: string | null;
  data_nascimento: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  banco_codigo: string | null;
  banco_nome: string | null;
  agencia: string | null;
  agencia_dv: string | null;
  conta: string | null;
  conta_dv: string | null;
  tipo_conta: TipoContaBancariaFornecedor | null;
  pix_tipo: PixTipoChave | null;
  pix_chave: string | null;

  // Estado
  status: ContratacaoStatus;
  motivo_recusa: string | null;
  motivo_desistencia: string | null;

  // Datas
  proposta_enviada_em: string | null;
  aceite_em: string | null;
  dados_completados_em: string | null;
  contrato_gerado_em: string | null;
  contrato_assinado_anexado_em: string | null;
  efetivada_em: string | null;

  // Link público
  token: string;
  token_expira_em: string;

  // Anexos
  contrato_gerado_path: string | null;
  contrato_assinado_path: string | null;

  // Rastreio Resend — id da última mensagem enviada ao candidato.
  // Reenvio pelo "Renovar link" sobrescreve.
  email_proposta_message_id: string | null;

  // Conversão
  virou_colaborador_id: string | null;
}

/** Camada 1 — alocação vigente do colaborador. Novo modelo (2026-09-23):
 *  UMA linha vigente por colaborador (unique parcial em data_fim IS NULL).
 *
 *  Se `usa_rateio_empresa = false` → `regional_id` é obrigatório, 100% do
 *  custo cai naquela regional específica.
 *
 *  Se `usa_rateio_empresa = true` → `regional_id` é NULL, e o custo é
 *  expandido pela tabela `empresas_rateios_regionais` no snapshot da folha
 *  (uma linha em folhas_pagamento_alocacoes por regional do rateio).
 *
 *  Empresa sem rateio configurado no ano da competência: gerarFolha bloqueia
 *  a linha e pede configurar o rateio. */
export interface ColaboradorAlocacao {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  /** LEGADO: NULL em pacotes multi-empresa novos (empresa vive nos itens). */
  empresa_id: string | null;
  regional_id: string | null;
  /** LEGADO: NULL em pacotes multi-empresa novos (flag vive nos itens). */
  usa_rateio_empresa: boolean | null;
  data_inicio: string;
  data_fim: string | null;
  motivo: string | null;
  created_by: string | null;
  created_at: string;
}

/** Fatia por empresa dentro de um pacote de alocação multi-empresa.
 *  Soma de `percentual_empresa` por `alocacao_id` = 100 (trigger).
 *  Quando `usa_rateio_empresa = false`, deve haver regionais em
 *  `ColaboradorAlocacaoItemRegional` somando 100.
 *  Spec: docs/superpowers/specs/2026-10-28-alocacao-multi-empresa-design.md */
export type ColaboradorAlocacaoItem = {
  id: string;
  tenant_id: string;
  alocacao_id: string;
  empresa_id: string;
  percentual_empresa: number;
  usa_rateio_empresa: boolean;
  created_at: string;
};

/** Divisão regional de uma fatia de empresa (`ColaboradorAlocacaoItem`).
 *  Só existe quando `usa_rateio_empresa = false` no item pai.
 *  Soma de `percentual_regional` por `alocacao_item_id` = 100 (trigger). */
export type ColaboradorAlocacaoItemRegional = {
  id: string;
  tenant_id: string;
  alocacao_item_id: string;
  regional_id: string;
  percentual_regional: number;
  created_at: string;
};

/** Snapshot completo da alocação vigente de um colaborador — pacote + itens
 *  por empresa + regionais por item. Usado por server actions e UI de edição. */
export type AlocacaoVigenteSnapshot = {
  pacote: ColaboradorAlocacao;
  itens: Array<ColaboradorAlocacaoItem & {
    empresa_nome: string;
    regionais: Array<ColaboradorAlocacaoItemRegional & { regional_nome: string }>;
  }>;
};

/** Rateio anual das regionais de uma empresa. Editado 1×/ano pelo RH/admin.
 *  Regionais com 0% não têm linha. Soma de `percentual` por (empresa, ano)
 *  deve ser 100 — trigger deferrable garante. */
export interface EmpresaRateioRegional {
  id: string;
  tenant_id: string;
  empresa_id: string;
  ano_vigencia: number;
  regional_id: string;
  /** numeric(5,2) — chega como string do Supabase-js. Converter com Number. */
  percentual: string;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

/** Histórico salarial. Cada linha é uma mudança. Salário vigente =
 *  linha com data_fim IS NULL (unique parcial garante uma só). Este
 *  histórico já é a "movimentação salarial". */
export interface ColaboradorSalario {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  /** numeric(14,2) — chega como string do Supabase-js. Total mensal do contrato. */
  valor: string;
  /** Para `clt_recibo`: parcela paga como RPA pela California (gera folha interna).
   *  A parcela CLT é derivada = `valor - valor_recibo`.
   *  NULL para qualquer outro `tipo_contratacao`. CHECK garantido por trigger. */
  valor_recibo: string | null;
  data_inicio: string;
  data_fim: string | null;
  motivo: string | null;
  aprovado_por: string | null;
  created_by: string;
  created_at: string;
}

/** Escopo ao qual a NF está vinculada.
 *  Spec: docs/superpowers/specs/2026-10-26-quadro-nf-colaborador-design.md */
export type NfAnexoEscopo =
  | "folha_mensal"
  | "ferias_usufruto"
  | "ferias_abono"
  | "decimo_terceiro_p1"
  | "decimo_terceiro_p2"
  | "decimo_terceiro_adiantamento"
  | "rescisao"
  | "bonus";

/** Metadado do anexo de NF por (colaborador, competência).
 *  Arquivo em Storage no bucket 'colaboradores-nf', path
 *  {tenant_id}/{colaborador_id}/{ano}-{mes}.pdf. Reenvio sobrescreve.
 *  Spec: docs/superpowers/specs/2026-10-07-folha-anexo-nf.md */
export interface ColaboradorNfAnexo {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  competencia_ano: number;
  competencia_mes: number;
  arquivo_path: string;
  arquivo_nome: string;
  arquivo_tamanho_bytes: number;
  uploaded_by: string;
  uploaded_at: string;
  created_at: string;
  updated_at: string;
  escopo_tipo: NfAnexoEscopo;
  escopo_id: string | null;
}

/** Um arquivo do lançamento, como as views do quadro e da aba People e as
 *  telas do RH o devolvem (decisão 322: vários por lançamento). */
export interface NfAnexoDoLancamento {
  id: string;
  arquivo_nome: string;
  arquivo_tamanho_bytes: number;
  uploaded_at: string;
  /** O tipo que a IA leu no envio; null = não lido. */
  documento_tipo: DocumentoTipo | null;
  /** Quem emitiu, 14 dígitos; null com `emissor_lido_em` = não deu para ler. */
  emissor_cnpj: string | null;
  /** Null = anexo anterior à conferência do CNPJ. */
  emissor_lido_em: string | null;
}

/** Uma linha da view vw_nf_pendentes_colaborador.
 *  Representa uma NF que o colaborador precisa (ou já) emitiu para
 *  um evento de pagamento específico (folha mensal, férias, abono, 13°).
 *  Spec: docs/superpowers/specs/2026-10-26-quadro-nf-colaborador-design.md */
export type NfPendenteQuadro = {
  tenant_id: string;
  colaborador_id: string;
  escopo_tipo: NfAnexoEscopo;
  escopo_id: string | null;
  label: string;
  competencia_ano: number | null;
  competencia_mes: number | null;
  /** Líquido a receber (salario_base, já com benefícios descontados). */
  valor: string | null;
  prazo_anexo: string | null; // ISO date
  /** Null quando tipo != 'ferias'. 'usufruto' | 'abono' quando tipo = 'ferias'. */
  tipo_folha_ferias: 'usufruto' | 'abono' | null;
  nf_anexada: boolean;
  nf_anexo_id: string | null;
  nf_arquivo_nome: string | null;
  nf_uploaded_at: string | null;
  /** Todos os arquivos, do mais antigo ao mais novo. Os `nf_*` acima são o
   *  primeiro deles. */
  nf_anexos: NfAnexoDoLancamento[];
  /** Bruto = valor + desconto_beneficios. É o valor com que a NF deve ser emitida. */
  valor_bruto: string | null;
  /** Desconto de benefícios já abatido do salario_base (plano de saúde, VR, etc). */
  desconto_beneficios: string | null;
};

/** A linha do Quadro de NFs do perfil: traz também o status da folha, porque
 *  depois da aprovação o colaborador não remove mais arquivo. */
export type LinhaDoQuadroNf = NfPendenteQuadro & {
  folha_status: FolhaLinhaStatus;
  /** Quando o financeiro aprovou; o arquivo que chega depois não entra em
   *  Notas Fiscais. A view não traz: quem preenche é a página. */
  aprovada_em: string | null;
};

/** Uma linha da view vw_people_aprovar_financeiro.
 *  Extensão de NfPendenteQuadro com dados de contexto do colaborador,
 *  usada na aba People de /financeiro/contas-a-pagar.
 *  Spec: docs/superpowers/specs/2026-10-26-quadro-nf-colaborador-design.md */
export type PeopleAprovarItem = Omit<NfPendenteQuadro, "valor_bruto"> & {
  linha_id: string;
  tipo_contratacao: TipoContratacao;
  funcao: string | null;
  origem: FolhaOrigem | null;
  alocacao_resumo: string | null;
  /** Recibo em folhas_pagamento.anexo_url (bucket `recibos-ferias`). Hoje só
   *  CLT férias (origem=contabilidade) usa esse caminho — o recibo não entra
   *  em colaboradores_nf_anexos. Null quando não há anexo via folha. */
  folha_anexo_url: string | null;
};

/** Janela de pagamento: salários (dia 03 do mês seguinte) ou
 *  fornecedores (dia 08). Derivada de uploaded_at vs dia 25 do mês
 *  da competência em America/Sao_Paulo. */
export type JanelaPagamento = "salarios" | "fornecedores";

export interface NfJanela {
  janela: JanelaPagamento;
  /** ISO yyyy-mm-dd (dia 03 ou dia 08 do mês seguinte à competência). */
  data_prevista: string;
}

/** Camada 2 — snapshot da folha por competência. Uma linha = 1
 *  colaborador × 1 competência. Ver docs/modulos/rh/20-folha-mensal.md. */
export type FolhaLinhaStatus =
  | "rascunho"
  | "enviada"
  | "aprovada"
  | "pendente_correcao"
  | "paga"
  | "cancelada_rescisao";

export function folhaLinhaStatusLabel(s: FolhaLinhaStatus): string {
  switch (s) {
    case "rascunho":
      return "Rascunho";
    case "enviada":
      return "Enviada";
    case "aprovada":
      return "Aprovada";
    case "pendente_correcao":
      return "Pendente";
    case "paga":
      return "Paga";
    case "cancelada_rescisao":
      return "Cancelada por rescisão";
  }
}

/** Origem da linha de folha:
 *  - "california": gerada por gerarFolha a partir do cadastro (fluxo PJ: pj + mei + parte RPA do híbrido).
 *  - "contabilidade": importada do PDF "Relação Geral dos Líquidos" (fluxo CLT: clt + parte CLT do híbrido + estagio + socio). */
export type FolhaOrigem = "california" | "contabilidade";

/** Status do fluxo de rescisão. `rascunho` nasce ao inativar, migra pra
 *  `enviada_financeiro` quando o RH gera a avulsa e vira `paga` por
 *  trigger quando a avulsa é baixada. `cancelada` libera o slot
 *  (reativar colaborador antes de enviar).
 *  Ver supabase/migrations/20261124100001_rescisoes_tabela.sql. */
export type RescisaoStatus =
  | "rascunho"
  | "enviada_financeiro"
  | "paga"
  | "cancelada";

export function rescisaoStatusLabel(s: RescisaoStatus): string {
  switch (s) {
    case "rascunho":
      return "Rascunho";
    case "enviada_financeiro":
      return "Enviada";
    case "paga":
      return "Paga";
    case "cancelada":
      return "Cancelada";
  }
}

/** Causa do afastamento (código SEFIP/eSocial entre parênteses). Define
 *  quais verbas entram: aviso, férias/13º proporcionais, multa 40%. Ver
 *  supabase/migrations/20261221900001_rescisao_causa_aviso_descontos.sql. */
export type CausaAfastamento =
  | "sem_justa_causa"
  | "rescisao_indireta"
  | "pedido_demissao"
  | "acordo_mutuo"
  | "justa_causa"
  | "fim_contrato_exp"
  | "morte";

export function causaAfastamentoLabel(c: CausaAfastamento): string {
  switch (c) {
    case "sem_justa_causa":
      return "Sem justa causa (SJ2)";
    case "rescisao_indireta":
      return "Rescisão indireta (SJ3)";
    case "pedido_demissao":
      return "Pedido de demissão";
    case "acordo_mutuo":
      return "Acordo mútuo (art. 484-A)";
    case "justa_causa":
      return "Justa causa";
    case "fim_contrato_exp":
      return "Fim de contrato de experiência";
    case "morte":
      return "Falecimento";
  }
}

/** Regras aplicáveis por causa. Fonte-verdade do motor de cálculo. Cada
 *  flag liga uma verba/dedução. Edge cases (morte sem 1/3, acordo com
 *  50% de aviso) são tratados por `fatorAviso` + `fatorMulta`. */
export type RegrasCausa = {
  /** Aviso prévio é devido pelo empregador. */
  aviso: boolean;
  /** Fator que multiplica o aviso cheio. 0.5 no acordo mútuo. */
  fatorAviso: number;
  /** Férias proporcionais devidas. */
  feriasProp: boolean;
  /** 13º proporcional devido. */
  decimoProp: boolean;
  /** Multa FGTS devida (40% em SJ2/SJ3, 20% em acordo, 0 em PD/JC/FC). */
  fatorMulta: number;
  /** Aviso prévio é devido pelo colaborador ao empregador. Em pedido
   *  de demissão, se ele não cumpre os 30 dias legais, o empregador
   *  desconta os dias faltantes na rescisão. Mutuamente exclusivo com
   *  `aviso` (empregador paga vs colaborador deve). */
  avisoReavido: boolean;
};

export function regrasPorCausa(causa: CausaAfastamento): RegrasCausa {
  switch (causa) {
    case "sem_justa_causa":
    case "rescisao_indireta":
      return { aviso: true, fatorAviso: 1, feriasProp: true, decimoProp: true, fatorMulta: 0.4, avisoReavido: false };
    case "acordo_mutuo":
      return { aviso: true, fatorAviso: 0.5, feriasProp: true, decimoProp: true, fatorMulta: 0.2, avisoReavido: false };
    case "pedido_demissao":
      return { aviso: false, fatorAviso: 0, feriasProp: true, decimoProp: true, fatorMulta: 0, avisoReavido: true };
    case "fim_contrato_exp":
      return { aviso: false, fatorAviso: 0, feriasProp: true, decimoProp: true, fatorMulta: 0, avisoReavido: false };
    case "morte":
      return { aviso: false, fatorAviso: 0, feriasProp: true, decimoProp: true, fatorMulta: 0, avisoReavido: false };
    case "justa_causa":
      return { aviso: false, fatorAviso: 0, feriasProp: false, decimoProp: false, fatorMulta: 0, avisoReavido: false };
  }
}

/** Como o aviso prévio foi tratado. `indenizado` é o único que gera
 *  valor em dinheiro na rescisão e projeta avos. `trabalhado` não entra
 *  no bruto (já foi pago via folha do mês). `nao_aplicavel` é default
 *  em causas sem aviso. */
export type TipoAvisoPrevio =
  | "trabalhado"
  | "indenizado"
  | "dispensado"
  | "nao_aplicavel";

export function tipoAvisoPrevioLabel(t: TipoAvisoPrevio): string {
  switch (t) {
    case "trabalhado":
      return "Trabalhado";
    case "indenizado":
      return "Indenizado";
    case "dispensado":
      return "Dispensado";
    case "nao_aplicavel":
      return "Não aplicável";
  }
}

/** Dias de aviso pela Lei 12.506/2011: 30 + 3/ano completo, teto 90. */
export function diasAvisoLegal(dataAdmissao: string, dataAfastamento: string): number {
  const adm = new Date(dataAdmissao + "T00:00:00");
  const dem = new Date(dataAfastamento + "T00:00:00");
  let anos = dem.getFullYear() - adm.getFullYear();
  const antesAniv =
    dem.getMonth() < adm.getMonth() ||
    (dem.getMonth() === adm.getMonth() && dem.getDate() < adm.getDate());
  if (antesAniv) anos -= 1;
  const base = 30 + Math.max(0, anos) * 3;
  return Math.min(90, base);
}

/** Representação mínima de uma linha de `rescisoes`. Usada nos cards do
 *  perfil do colaborador — não inclui o snapshot completo de cálculo que
 *  a tela de /rh/rescisoes precisa. */
export interface RescisaoResumo {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  data_rescisao: string;
  status: RescisaoStatus;
  total_bruto: string | number | null;
  total_liquido: string | number | null;
  termo_quitacao_path: string | null;
  termo_quitacao_nome: string | null;
  termo_quitacao_tamanho_bytes: number | null;
  termo_quitacao_uploaded_at: string | null;
  termo_quitacao_uploaded_by: string | null;
}

/** Warnings emitidos pelo parser/importador do PDF da contabilidade. */
export interface FolhaImportacaoWarning {
  tipo:
    | "colaborador_nao_encontrado"
    | "secao_errada"
    | "tipo_incompativel"
    | "linha_ja_promovida"
    | "soma_divergente"
    | "cpf_invalido"
    | "valor_invalido"
    | "linha_nao_parseada";
  mensagem: string;
  cpf?: string;
  nome?: string;
  secao?: "empregados" | "estagiarios" | "contribuintes";
}

/** Totalizadores extraídos do rodapé do PDF da contabilidade (snapshot para auditoria). */
export interface FolhaImportacaoTotalizadores {
  empregados?: { linhas: number; total: string };
  estagiarios?: { linhas: number; total: string };
  contribuintes?: { linhas: number; total: string };
  total_empresa?: string;
}

/** Auditoria de uma importação do PDF "Relação Geral dos Líquidos". */
export interface FolhaImportacao {
  id: string;
  tenant_id: string;
  competencia_ano: number;
  competencia_mes: number;
  arquivo_nome: string;
  arquivo_hash: string;
  linhas_total: number;
  linhas_criadas: number;
  linhas_atualizadas: number;
  linhas_ignoradas: number;
  warnings: FolhaImportacaoWarning[];
  totalizadores_pdf: FolhaImportacaoTotalizadores;
  uploaded_by: string;
  uploaded_at: string;
}

export interface FolhaPagamento {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  competencia_ano: number;
  competencia_mes: number;
  /** Tipo da folha: "salario" (mensal), "ferias", "decimo_terceiro_1a_parcela",
   *  "decimo_terceiro_2a_parcela" ou "decimo_terceiro_adiantamento". */
  tipo: "salario" | "ferias" | "decimo_terceiro_1a_parcela" | "decimo_terceiro_2a_parcela" | "decimo_terceiro_adiantamento";
  /** Valor MANUAL que será pago. Não é vigente da Camada 1. */
  salario_base: string;
  status: FolhaLinhaStatus;
  origem: FolhaOrigem;
  /** Data de pagamento vinda do PDF da contabilidade. NULL em linhas california. */
  data_pagamento_prevista: string | null;
  /** Null exceto quando tipo='ferias'. Distingue folha de férias (usufruto) de folha de abono. */
  tipo_folha_ferias: 'usufruto' | 'abono' | null;
  /** Null exceto quando tipo='ferias'. FK para lancamentos_ferias. */
  lancamento_ferias_id: string | null;
  /** FK para decimo_terceiro_linhas. Preenchido nas parcelas 1ª e 2ª do 13°. */
  decimo_terceiro_linha_id: string | null;
  /** FK para decimo_terceiro_adiantamentos. Preenchido em adiantamentos de 13°. */
  decimo_terceiro_adiantamento_id: string | null;
  motivo_pendencia: string | null;
  enviada_em: string | null;
  enviada_por: string | null;
  aprovada_em: string | null;
  aprovada_por: string | null;
  reprovada_em: string | null;
  reprovada_por: string | null;
  data_pagamento: string | null;
  paga_em: string | null;
  paga_por: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type FolhaPagamentoAjusteTipo = "desconto" | "acrescimo";

/** Ajuste avulso aplicado numa linha de folha (ex: parcela de empréstimo da
 *  empresa, bônus pontual). Entra no cálculo do líquido enviado ao financeiro:
 *    liquido_a_pagar = salario_base - Σ descontos + Σ acréscimos
 *  `salario_base` continua sendo o valor contratado da folha (pós-férias, pós-
 *  benefícios); os ajustes ficam separados pra manter o rastro. */
export interface FolhaPagamentoAjuste {
  id: string;
  tenant_id: string;
  folha_pagamento_id: string;
  tipo: FolhaPagamentoAjusteTipo;
  descricao: string;
  valor: string; // numeric(14,2) → string do supabase-js, > 0
  created_at: string;
  created_by: string | null;
}

/** Snapshot da alocação (Camada 1) usada no rateio de uma folha.
 *  Editável pelo financeiro antes de aprovar. ESQUELETO no MVP. */
export interface FolhaPagamentoAlocacao {
  id: string;
  tenant_id: string;
  folha_id: string;
  empresa_id: string;
  regional_id: string;
  percentual: string;
  created_at: string;
}

// ---------- Módulo pgto-remessa: arquivos CNAB (fase 4.3, 21/09/2026) ----

export type CnabRemessaStatus =
  | "gerado"
  | "enviado_banco"
  | "processado"
  | "cancelado";

/** Cabeçalho de cada arquivo .REM gerado. Uma linha = um arquivo. */
export interface CnabRemessa {
  id: string;
  tenant_id: string;
  /** Conta bancária que sofre o débito consolidado. O convênio e o
   *  sequencial usados no arquivo saem desta conta (ADR 004). */
  conta_bancaria_id: string;
  /** Sequencial único por conta bancária. Começa em 11. */
  sequencial_arquivo: number;
  data_geracao: string;
  /** SHA256 hex do conteúdo do arquivo (240 bytes × N linhas). */
  hash_arquivo: string;
  /** Path no Supabase Storage. Null enquanto o upload não terminou. */
  path_storage: string | null;
  qtd_itens: number;
  valor_total: string; // numeric → string do supabase-js
  status: CnabRemessaStatus;
  gerado_por: string;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
}

export type CnabOrigemTipo = "pp" | "avulsa" | "recorrente" | "desembolso";
export type CnabDestinatarioTipo =
  | "fornecedor"
  | "colaborador"
  | "cliente";
export type CnabFormaPagamentoRemessa =
  | "boleto"
  | "pix"
  | "transferencia";

/** Cada título incluído em uma remessa. Amarra origem → arquivo. */
export interface CnabRemessaItem {
  id: string;
  tenant_id: string;
  remessa_id: string;
  origem_tipo: CnabOrigemTipo;
  /** Id da parcela/avulsa/desembolso. */
  origem_id: string;
  forma_pagamento: CnabFormaPagamentoRemessa;
  destinatario_tipo: CnabDestinatarioTipo;
  destinatario_id: string;
  valor: string; // numeric → string
  data_pagamento: string; // YYYY-MM-DD
  /** "Nosso número" atribuido pelo gerador — único dentro do convênio. */
  numero_documento_banco: string | null;
  /** Código de 2 dígitos do retorno CNAB (fase 2 do módulo). Null enquanto
   *  não processado. */
  ocorrencia_retorno: string | null;
  ocorrencia_data: string | null;
  created_at: string;
}

// ---------- Subsistema Férias (S1 2026-10-02) ----------
// Ver docs/modulos/rh/25-ferias.md e 26-ferias-modelo-de-dados.md.

/** Status derivado de cada período aquisitivo. Armazenado para performance;
 *  recalculado por fn_recalcular_status_periodo e por job diário. */
export type FeriasPeriodoStatus =
  | "incompleto"
  | "apto"
  | "em_alerta"
  | "vencido"
  | "regularizado"
  | "nao_habilitado"
  | "pago_rescisao";

/** Período aquisitivo + concessivo de um colaborador. Gerado automaticamente
 *  pelo trigger trg_colaboradores_gerar_ferias_periodos a partir da
 *  data_admissao, de admissão até current_date + 2 anos. */
export interface ColaboradorFeriasPeriodo {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  /** Ordem cronológica: 1 = primeiro período, 2 = segundo etc. */
  numero: number;
  aquisitivo_inicio: string;
  aquisitivo_fim: string;
  concessivo_inicio: string;
  concessivo_fim: string;
  /** Última data em que o colaborador pode COMEÇAR o gozo e ainda caberem
   *  30 dias dentro do concessivo. Fórmula: aquisitivo_fim + 11 meses
   *  (equivalente a concessivo_fim − 1 mês). É o campo que RH/contabilidade
   *  usam na prática como "data limite". Adicionado 2026-10-02. */
  data_limite_gozo: string;
  /** Padrão 30. Campo existe pra casos excepcionais (ex: proporcional ao sair,
   *  redução por falta — não usado no MVP). */
  dias_direito: number;
  status: FeriasPeriodoStatus;
  observacao: string | null;
  created_at: string;
  updated_at: string;
}

/** Tipo de lançamento de férias.
 *  - `usufruto`: dias de folga tirados.
 *  - `abono_combinado`: venda dentro do bloco (CLT clássico, até 10 dias).
 *  - `abono_avulso`: venda sem gozar (modelo PJ California, até 10 dias).
 *  - `abono_excepcional`: venda > 10 dias por acordo. */
export type FeriasLancamentoTipo =
  | "usufruto"
  | "abono_combinado"
  | "abono_avulso"
  | "abono_excepcional";

/** Status do lançamento. Fluxo real:
 *    aguardando_gestor → pendente_aprovacao → aprovado → nf_anexada → enviado_financeiro → concluido.
 *  Alternativas: reprovado, cancelado.
 *  `aguardando_gestor` nasce quando o colaborador tem líder direto
 *  (etapa 1 do fluxo em duas aprovações — ver 20261121200001).
 *  `aguardando_financeiro` existe no enum mas é valor morto desde
 *  20261026700007 — nada escreve nele (ver 20261113300001). */
export type FeriasLancamentoStatus =
  | "aguardando_gestor"
  | "pendente_aprovacao"
  | "aguardando_financeiro"
  | "aprovado"
  | "nf_anexada"
  | "enviado_financeiro"
  | "reprovado"
  | "cancelado"
  | "concluido";

/** Lançamento de usufruto de férias ou abono.
 *  Valores (valor_ferias, valor_um_terco, valor_abono, valor_total) só são
 *  preenchidos pra PJ e calculados na aprovação (S7). CLT recebe recibo da
 *  contabilidade e esses campos ficam null. */
export interface ColaboradorFeriasLancamento {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  /** FK obrigatória pro período aquisitivo de origem. Antes de 2026-11-25,
   *  abono_avulso aceitava null — corrigido pela migration 20261125800001. */
  periodo_id: string;
  tipo: FeriasLancamentoTipo;
  data_inicio: string;
  data_fim: string;
  /** TOTAL consumido do saldo = dias_folga + dias_abono. */
  dias: number;
  /** Dias vendidos dentro do bloco de férias. Só > 0 quando tipo = 'abono_combinado'. */
  dias_abono: number;
  status: FeriasLancamentoStatus;
  solicitado_por: string;
  aprovado_por: string | null;
  aprovado_em: string | null;
  motivo_reprovacao: string | null;
  observacao: string | null;
  /** Profile do líder direto que aprovou a etapa 1. NULL em lançamentos
   *  legados ou em "lançar direto" do RH. */
  aprovado_pelo_lider_por: string | null;
  aprovado_pelo_lider_em: string | null;
  /** True quando o RH aprovou a etapa 1 no lugar do líder (override). */
  aprovacao_lider_override: boolean;
  /** Motivo opcional do override do RH. UI não exige. */
  motivo_override_lider: string | null;
  /** True quando RH lança sem passar pelo fluxo de solicitação do colaborador
   *  (ex: histórico, excepcionalidade). Rastro de auditoria. */
  lancado_direto_por_rh: boolean;
  /** True quando o RH forçou o lançamento mesmo com o período sem saldo
   *  (retroativo em regularizado/nao_habilitado, antecipação combinada).
   *  Ligado pelo checkbox "Lançamento retroativo" da tela do RH; bypassa
   *  fn_valida_saldo_periodo. Ver migration 20261209010002. */
  saldo_override_rh: boolean;
  /** PJ: salário mensal usado como base de cálculo. */
  valor_base_remuneracao: string | null;
  valor_ferias: string | null;
  valor_um_terco: string | null;
  valor_abono: string | null;
  valor_total: string | null;
  recibo_url: string | null;
  recibo_gerado_em: string | null;
  /** FK pro título em contas_avulsas gerado na aprovação (PJ) ou rescisão. */
  conta_avulsa_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Motivo de encerramento de um vínculo trabalhista (CLT → PJ, demissão, etc.).
 *  Spec: docs/modulos/rh/70-vinculos-colaborador.md §5.1 */
export type VinculoMotivoEncerramento =
  | "rescisao_clt_para_novo_vinculo"
  | "demissao"
  | "pedido_demissao"
  | "fim_de_contrato"
  | "outro";

/** Vínculo trabalhista de um colaborador. Um colaborador pode ter N vínculos
 *  ao longo do tempo. Ex: alguém admitido CLT em 2024 que vira PJ em 2025 tem
 *  2 vínculos (CLT encerrado + PJ ativo).
 *  A **data base de contagem de férias** é `data_inicio` do vínculo ativo
 *  (função `fn_data_base_ferias`). Spec: docs/modulos/rh/70-vinculos-colaborador.md */
export interface ColaboradorVinculo {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  tipo_contratacao: TipoContratacao;
  data_inicio: string;
  /** Null = vínculo ativo. */
  data_fim: string | null;
  /** Só preenchido quando data_fim is not null. */
  motivo_encerramento: VinculoMotivoEncerramento | null;
  /** FK auto-referencial pro vínculo que originou este (típico em viradas de
   *  modalidade, onde o PJ ativo aponta pro CLT anterior encerrado). */
  vinculo_anterior_id: string | null;
  observacao: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}


// ---------- 13º Salário · Parte 1 (fundação, 21/10/2026) ----------
// Folha anual de 13º com snapshot do cadastro e campos calculados.
// Migration 20261021000001_decimo_terceiro_fundacao.sql. Enum nasce com
// apenas 'rascunho'; partes 3+ adicionam 'fechada_parcial_1',
// 'fechada_parcial_2' e 'concluida'.

export type DecimoTerceiroFolhaStatus =
  | "rascunho"
  | "fechada_parcial_1"
  | "fechada_parcial_2"
  | "concluida";

/** Folha de 13º do ano. Uma por (tenant, ano). Guarda só o cabeçalho;
 *  as linhas por colaborador ficam em DecimoTerceiroLinha. */
export interface DecimoTerceiroFolha {
  id: string;
  tenant_id: string;
  ano: number;
  status: DecimoTerceiroFolhaStatus;
  criada_em: string;
  criada_por: string | null;
  /** Timestamp da última rodada de recálculo. NULL até o 1º recálculo. */
  recalculada_em: string | null;
  recalculada_por: string | null;
  created_at: string;
  updated_at: string;
}

/** Linha da folha de 13º — uma por colaborador. Snapshot do cadastro no
 *  momento da criação da folha, campos calculados pela lib pura e
 *  overrides manuais quando o RH edita linha a linha. */
export interface DecimoTerceiroLinha {
  id: string;
  tenant_id: string;
  folha_id: string;
  colaborador_id: string;

  // Snapshot (puxado do cadastro na criação; não muda sozinho depois)
  snapshot_nome: string;
  snapshot_cpf: string | null;
  snapshot_tipo_contratacao: TipoContratacao;
  snapshot_funcao: string;
  snapshot_data_admissao: string;
  snapshot_salario: string;
  /** Snapshot da parte PJ do salário (= valor_recibo). NULL quando não híbrido.
   *  Pra híbrido: parte CLT = snapshot_salario - snapshot_valor_recibo. */
  snapshot_valor_recibo: string | null;
  snapshot_empresa_id: string | null;

  // Calculados (totais — soma de CLT + PJ quando híbrido)
  avos: number;
  total_adiantado: string;
  primeira_parcela: string;
  segunda_parcela: string;
  desconto_inss: string;
  desconto_irrf: string;
  total_bruto: string;
  total_liquido: string;

  // Breakdown do híbrido (só preenchido quando snapshot_tipo_contratacao='clt_recibo')
  parte_clt_primeira_parcela: string | null;
  parte_clt_segunda_parcela: string | null;
  parte_clt_desconto_inss: string | null;
  parte_clt_desconto_irrf: string | null;
  parte_clt_total_liquido: string | null;
  parte_pj_primeira_parcela: string | null;
  parte_pj_segunda_parcela: string | null;
  parte_pj_total_liquido: string | null;

  // Override manual
  editado_manualmente: boolean;
  salario_editado: string | null;
  avos_editado: number | null;
  obs: string | null;

  /** TRUE quando o colaborador teve mudança salarial no ano (Parte 4).
   *  Sinalização visual pro RH considerar retroativo via override manual. */
  teve_reajuste_no_ano: boolean;

  // Audit
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
}


/** Adiantamento de 13º pago ao colaborador durante o ano (Parte 2).
 *  Vinculado por (ano, colaborador). Soma de adiantamentos abate da
 *  1ª parcela do 13º do mesmo ano. */
export interface DecimoTerceiroAdiantamento {
  id: string;
  tenant_id: string;
  ano: number;
  colaborador_id: string;
  data: string;
  valor: string;
  obs: string | null;
  /** Quando true, quita o 13º inteiro: o colaborador não gera linha na folha do ano. */
  integral: boolean;
  conta_avulsa_id: string | null;
  created_at: string;
  created_by: string | null;
}

// Migration 20261217000001_bonus_fundacao.sql. Enum nasce com
// 'rascunho', 'parcial_enviada', 'enviada' e 'concluida'.

export type BonusFolhaStatus =
  | "rascunho"
  | "parcial_enviada"
  | "enviada"
  | "concluida";

export type BonusLinhaStatus =
  | "rascunho"
  | "enviada"
  | "aprovada"
  | "paga"
  | "devolvida";

/** Folha de bônus por competência. Uma por (tenant, ano, mês).
 *  Guarda só o cabeçalho; as linhas por colaborador ficam em BonusLinha. */
export interface BonusFolha {
  id: string;
  tenant_id: string;
  competencia_ano: number;
  competencia_mes: number;
  nome: string | null;
  status: BonusFolhaStatus;
  criada_em: string;
  criada_por: string | null;
  created_at: string;
  updated_at: string;
}

/** Linha da folha de bônus — uma por colaborador. Snapshot do cadastro no
 *  momento da criação da folha, multiplicador e cálculos do bônus. */
export interface BonusLinha {
  id: string;
  tenant_id: string;
  folha_id: string;
  colaborador_id: string;

  // Snapshot (puxado do cadastro na criação; não muda sozinho depois)
  snapshot_nome: string;
  snapshot_cpf: string | null;
  snapshot_tipo_contratacao: TipoContratacao;
  snapshot_funcao: string | null;
  snapshot_salario: string;

  // Cálculos
  multiplicador: string | null;
  valor_bruto: string;

  // Status e auditoria
  status: BonusLinhaStatus;
  observacao: string | null;
  enviada_em: string | null;
  enviada_por: string | null;
  observacao_financeiro: string | null;

  // Timestamps
  created_at: string;
  updated_at: string;
}

/** Tipo genérico de retorno para server actions do projeto. */
export type ActionResult<T = Record<string, never>> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

/** Input da action enviarSelecionadasDecimoTerceiro (envio parcial por linha).
 *  A parcela é escolhida pelo usuário via tab na UI — a action envia exatamente
 *  essa parcela de cada linha (sem decidir sozinha baseada no estado). */
export type EnviarSelecionadasInput = {
  folhaId: string;
  linhaIds: string[];
  parcela: 1 | 2;
};

/** Resultado da action enviarSelecionadasDecimoTerceiro. */
export type EnviarSelecionadasResult = ActionResult<{
  /** Linhas efetivamente enviadas (viraram folhas_pagamento) da parcela pedida. */
  enviadas: number;
  /** Linhas puladas por já estar em status terminal ou por valor=0 na parcela. */
  puladas: number;
  novo_status: DecimoTerceiroFolhaStatus;
}>;


// ---------- Módulo fiscal · entrega 1 (02/10/2026) ----------
// Cadastro de impostos (tabelas fiscal_*) e os dados que o Faturar, a
// aprovação da PP e o fornecedor passam a registrar. Migration
// 20261002100001_fiscal_cadastro_e_dados_da_nf.sql.

/** Decisão 179 (15/10/2026): `normal` é "Lucro Presumido ou Real", numa
 *  opção só — o que a consulta do CNPJ indica quando não é Simples nem MEI.
 *  Real e Presumido separados (decisão 166) saíram: a Receita não diz qual
 *  dos dois, e a retenção da PP é a mesma. */
export type RegimeTributarioFornecedor = "normal" | "simples" | "mei";

export type RegimeTributarioPJ = "lucro_real" | "lucro_presumido";

export type RegraDeVencimentoFiscal = "antecipa" | "prorroga" | "ultimo_util";

export interface FiscalRegime {
  id: string;
  tenant_id: string;
  empresa_contabil_id: string;
  regime: RegimeTributarioPJ;
  /** Lucro presumido pelo caixa: os tributos nascem no recebimento. */
  regime_caixa: boolean;
  vigencia_inicio: string;
  vigencia_fim: string | null;
  observacao: string | null;
  created_at: string;
  updated_at: string;
}

/** Um CNPJ que emite nota (matriz ou filial). */
export interface FiscalEstabelecimento {
  id: string;
  tenant_id: string;
  empresa_contabil_id: string;
  nome: string;
  /** 14 dígitos; nulo enquanto a filial não foi informada (fica inativa). */
  cnpj: string | null;
  papel: "matriz" | "filial";
  municipio: string;
  uf: string;
  iss_dia: number;
  iss_retido_dia: number;
  iss_regra: RegraDeVencimentoFiscal;
  ativo: boolean;
  ordem: number;
  observacao: string | null;
  /** O cabeçalho do PDF da PP (decisão 156). Município e UF são os de cima. */
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cep: string | null;
  telefone: string | null;
  email: string | null;
  inscricao_estadual: string | null;
  inscricao_municipal: string | null;
  created_at: string;
  updated_at: string;
}

/** Um CNAE de um CNPJ, com as alíquotas e a vigência. */
export interface FiscalCnae {
  id: string;
  tenant_id: string;
  estabelecimento_id: string;
  /** "82.30-0-01" */
  codigo: string;
  /** Subitem da LC 116 quando o CNAE se divide ("12.08", "17.10"). */
  subitem: string | null;
  descricao: string;
  aliquota_iss: number | null;
  aliquota_pis: number;
  aliquota_cofins: number;
  /** PIS/COFINS reduzidos e sem crédito (12.08; lucro presumido). */
  cumulativo: boolean;
  vigencia_inicio: string;
  vigencia_fim: string | null;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface FiscalFeriado {
  id: string;
  tenant_id: string;
  data: string;
  nome: string;
  /** Nulo = nacional. */
  municipio: string | null;
  created_at: string;
}

export interface FiscalParametro {
  id: string;
  tenant_id: string;
  chave: string;
  valor: number;
  descricao: string;
  vigencia_inicio: string;
  created_at: string;
  updated_at: string;
}

/**
 * Receita bruta recebida por PJ e trimestre antes do início da Apuração,
 * informada à mão: a sobra de limite e o ajuste do ano da LC 224/2025 no
 * lucro presumido (decisão 145, item 7).
 */
export interface FiscalReceitaAnterior {
  id: string;
  tenant_id: string;
  empresa_contabil_id: string;
  /** "2026-T1". */
  trimestre: string;
  receita_bruta: number;
  observacao: string | null;
  informado_por: string;
  created_at: string;
  updated_at: string;
}

/** Retenção na fonte prevista na aprovação da PP (alíquota por imposto). */
export interface PedidoCompraRetencao {
  id: string;
  tenant_id: string;
  pedido_compra_id: string;
  imposto: ImpostoRetido;
  aliquota: number;
  criado_por: string;
  created_at: string;
}

/**
 * NF de fornecedor, uma linha por nota (decisão 152, 07/10/2026). A mesma nota
 * (mesmo fornecedor + número sem zeros à esquerda) pode cobrir mais de uma PP:
 * cada anexo do tipo NF aponta para ela e guarda a sua parte. Conta UMA vez no
 * fiscal, pelo total, a partir de `registrada_em`.
 */
export interface NotaFiscalFornecedor {
  id: string;
  tenant_id: string;
  fornecedor_id: string;
  numero: string;
  numero_chave: string;
  data_emissao: string;
  valor: number;
  tomador_estabelecimento_id: string;
  registrada_em: string | null;
  registrada_por: string | null;
  registrada_na_pp_id: string | null;
  /** Decisão 264: o desembolso cuja aprovação registrou a nota. */
  registrada_no_desembolso_id: string | null;
  /** Decisão 285: o lançamento avulso que registrou a nota (nasce aprovado). */
  registrada_na_avulsa_id: string | null;
  iss_retido_aliquota: number | null;
  credito_pis_cofins_retirado: boolean;
  credito_pis_cofins_motivo: string | null;
  criada_por: string | null;
  created_at: string;
  updated_at: string;
  /** Decisão 271: o que a leitura ampliada da NF trouxe (nulo antes da leitura). */
  leitura_em: string | null;
  leitura_modelo: string | null;
  descricao_servico: string | null;
  /** O CNAE da própria nota (o do cadastro fica em `fornecedores.cnae`). */
  cnae: string | null;
  /** O código de tributação do serviço / item da LC 116, da leitura da NF (decisão 271). */
  codigo_servico: string | null;
  municipio_prestacao: string | null;
  /** Primeiro dia do mês de competência ("AAAA-MM-01"). */
  competencia: string | null;
  codigo_verificacao: string | null;
  /** As retenções destacadas na NF (conferência; o retido de fato fica na aprovação e na baixa). */
  retencoes: RetencaoDestacadaNaNf[];
}

/** Decisão 271: uma retenção que a NF tomada destaca. */
/**
 * Uma alteração do registro de uma NF tomada pelo financeiro (decisão 271,
 * ponto 6) — `notas_fiscais_fornecedor_alteracoes`, escrita só pela RPC
 * `alterar_registro_das_notas`.
 */
export interface NotaFiscalFornecedorAlteracao {
  id: string;
  tenant_id: string;
  /** Na junção (6b), passa para a nota que ficou. */
  nota_fiscal_id: string | null;
  fornecedor_id: string | null;
  antes: { numero: string; data_emissao: string; valor: number; tomador_estabelecimento_id: string | null; tomador: string | null };
  depois: { numero: string; data_emissao: string; valor: number; tomador_estabelecimento_id: string | null; tomador: string | null };
  /** A nota que já existia com o número novo, à qual esta foi juntada. */
  juntada_com: string | null;
  /** "alteracao": o registro mudou; "confirmacao": "O registro está certo" (o PDF foi lido errado). */
  tipo: "alteracao" | "confirmacao";
  documentos: Array<{ tipo: "pp" | "desembolso" | "prestacao"; id: string; codigo: string; pp_id?: string }>;
  motivo: string;
  alterada_por: string;
  alterada_em: string;
}

export interface RetencaoDestacadaNaNf {
  imposto: "ISS" | "IRRF" | "PIS" | "COFINS" | "CSLL" | "INSS";
  aliquota: number | null;
  valor: number;
}

/**
 * A NF do fornecedor registrada pelo financeiro na aprovação da PP, nas
 * colunas da própria PP. ⚠️ Histórico desde a decisão 152: as notas vivem em
 * `notas_fiscais_fornecedor`; aqui só `nf_registrada_*` continua sendo escrito
 * ("as notas desta PP foram conferidas").
 */
export interface NotaFiscalDaPP {
  nf_numero: string | null;
  nf_data_emissao: string | null;
  nf_valor: number | null;
  nf_tomador_estabelecimento_id: string | null;
  nf_registrada_por: string | null;
  nf_registrada_em: string | null;
  credito_pis_cofins_retirado: boolean;
  credito_pis_cofins_motivo: string | null;
}

// ---------------------------------------------------------------------------
// Módulo fiscal · entrega 2 (02/10/2026): aprovações da apuração e Impostos a
// Pagar. Migration 20261002100701. A guia em si é calculada
// (`lib/fiscal/apuracao.ts`); o banco guarda a aprovação e os títulos.
// ---------------------------------------------------------------------------

export type TributoFiscal = "ISS" | "PIS" | "COFINS" | "IRPJ" | "CSLL" | "ISS_RET" | "CSRF" | "IRRF" | "IOF" | "INSS_RET";

export interface FiscalAprovacao {
  id: string;
  tenant_id: string;
  /** `${prefixo}|${estabelecimento ou empresa contábil}|${competência}`. */
  chave: string;
  tributo: TributoFiscal;
  empresa_contabil_id: string;
  estabelecimento_id: string | null;
  /** "2026-10" ou "2026-T4". */
  competencia: string;
  periodo: "mensal" | "trimestral";
  data: string;
  valor_calculado: number;
  valor_guia: number;
  justificativa: string | null;
  /** Aprovação complementar, depois que o cálculo mudou. */
  diferenca: boolean;
  compensacoes_usadas: string[];
  cotas: unknown;
  memoria: unknown;
  rateio: unknown;
  guia_path: string | null;
  aprovada_por: string;
  aprovada_em: string;
  /**
   * Decisão 277: o saldo credor de PIS/COFINS não cumulativos que a
   * contabilidade levou para o mês seguinte. Nulo = vale o calculado.
   */
  saldo_credor_contabil: number | null;
  /**
   * Decisão 277 §9: IRPJ/CSLL do lucro real — o ajuste da base aprovado com a
   * guia (com sinal: negativo reduz), que vale para o par do mesmo CNPJ e
   * trimestre. Nulo = sem ajuste.
   */
  ajuste_base: number | null;
  ajuste_base_motivo: string | null;
}

export type OrigemImpostoAPagar = "apuracao" | "diferenca" | "avulso";
/** `cancelado`: título em aberto cancelado à mão, com motivo (decisão 145). */
export type StatusImpostoAPagar = "a_pagar" | "pago" | "cancelado";

export interface ImpostoAPagar {
  id: string;
  tenant_id: string;
  aprovacao_id: string | null;
  origem: OrigemImpostoAPagar;
  tributo: TributoFiscal | "OUTRO";
  /** "ISS próprio", "PIS", "IRPJ (com adicional)"… */
  titulo: string;
  /** Código do DARF; nulo na guia municipal. */
  codigo_receita: string | null;
  empresa_contabil_id: string;
  estabelecimento_id: string | null;
  competencia: string;
  rotulo_competencia: string;
  cota_numero: number | null;
  cota_total: number | null;
  juros_pct: number | null;
  descricao: string;
  vencimento: string;
  principal: number;
  juros: number;
  /** principal + juros (o que a guia cobra; corrigível). */
  valor: number;
  status: StatusImpostoAPagar;
  guia_path: string | null;
  pago_em: string | null;
  conta_bancaria_id: string | null;
  multa_juros: number;
  comprovante_path: string | null;
  baixado_por: string | null;
  baixado_em: string | null;
  /** Decisão 277: guia da contabilidade (lançada aprovada, origem avulso). */
  da_contabilidade: boolean;
  /** Decisão 277: pago no histórico da planilha — sem lançamento; guia e comprovante opcionais. */
  pago_no_historico: boolean;
  /** Decisão 145: o cancelamento à mão do título em aberto. Nulos fora dele. */
  cancelado_em: string | null;
  cancelado_por: string | null;
  motivo_cancelamento: string | null;
  criado_por: string;
  created_at: string;
  updated_at: string;
}

export interface ImpostoAPagarRateio {
  id: string;
  tenant_id: string;
  imposto_a_pagar_id: string;
  empresa_id: string;
  regional_id: string | null;
  valor: number;
  percentual: number;
  ordem: number;
}

export interface ImpostoAPagarCorrecao {
  id: string;
  tenant_id: string;
  imposto_a_pagar_id: string;
  de: number;
  para: number;
  justificativa: string;
  anexo_path: string | null;
  criado_por: string;
  created_at: string;
}

// ============================================================================
// Benefícios — Fase 1 (RH)
// Spec: docs/modulos/rh/50-beneficios.md
// Modelo: docs/modulos/rh/51-beneficios-modelo-de-dados.md
// Migration: 20261006000001_beneficios_fundacao.sql
// ============================================================================

export type BeneficioTipo = "saude" | "dental";
export type BeneficioModeloPreco = "faixa_etaria" | "flat";
export type BeneficioModoCusteio =
  | "rateado"
  | "integral_empresa"
  | "integral_empresa_com_upgrade";

/** Regime de desconto de benefícios do colaborador, pra decidir se o
 *  valor_colaborador dos vínculos dele desce pra linha PJ da folha.
 *  Nasce do tipo_contratacao (trigger faz o default no INSERT):
 *  - 'pj'    — pj/mei/socio/estagio: desconta cheio na linha PJ.
 *  - 'clt'   — clt/clt_recibo: contabilidade já descontou no CLT; não
 *              desconta nada no sistema.
 *  - 'split_titular_clt_deps_pj' — caso único (titular na CLT, deps na PJ):
 *              desconta só a proporção dos dependentes na linha PJ. */
export type BeneficiosDescontamEm =
  | "pj"
  | "clt"
  | "split_titular_clt_deps_pj";

export interface Beneficio {
  id: string;
  tenant_id: string;
  nome: string;
  operadora: string;
  tipo: BeneficioTipo;
  modelo_preco: BeneficioModeloPreco;
  percentual_empresa_titular: number;
  percentual_colaborador_dependentes: number;
  /** Preenchido quando modelo_preco='flat'. Para 'faixa_etaria' é null. */
  valor_flat: number | null;
  /** Benefício base para o modo integral_empresa_com_upgrade. Especial aponta pra Direto. */
  beneficio_base_id: string | null;
  codigo_externo: string | null;
  ativo: boolean;
  observacao: string | null;
  created_at: string;
  updated_at: string;
}

export interface BeneficioFaixaPreco {
  id: string;
  beneficio_id: string;
  idade_min: number;
  /** null = sem limite superior (ex: faixa 59+). */
  idade_max: number | null;
  valor: number;
  created_at: string;
  updated_at: string;
}

export interface Dependente {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  nome: string;
  cpf: string;
  data_nascimento: string;
  /** Livre no MVP: 'conjuge', 'filho', 'filha', 'pai', 'mae', 'irmao', 'irma', 'outro'. */
  parentesco: string;
  ativo: boolean;
  data_inicio: string;
  /** null = ativo. Preenchido quando dependente sai. */
  data_fim: string | null;
  observacao: string | null;
  created_at: string;
  updated_at: string;
}

export interface ColaboradorBeneficio {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  beneficio_id: string;
  modo_custeio: BeneficioModoCusteio;
  data_inicio: string;
  /** null = vigente. */
  data_fim: string | null;
  observacao: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ColaboradorBeneficioDependente {
  id: string;
  colaborador_beneficio_id: string;
  dependente_id: string;
  data_inicio: string;
  data_fim: string | null;
  created_at: string;
}

/**
 * Retorno da função SQL fn_beneficios_custo_mensal(ano, mes, colaborador_id).
 * Uma linha por vínculo ativo na competência.
 */
export interface BeneficioCustoMensalLinha {
  vinculo_id: string;
  beneficio_id: string;
  beneficio_nome: string;
  beneficio_tipo: BeneficioTipo;
  modo_custeio: BeneficioModoCusteio;
  percentual_empresa_titular: number;
  idade_titular: number;
  valor_integral_titular: number;
  valor_empresa_titular: number;
  valor_colaborador_titular: number;
  qtde_dependentes: number;
  valor_dependentes_total: number;
  /** Já reflete o override quando existe. Visão CONCEITUAL — o que o colaborador paga, independente de onde desconta. */
  valor_desconto_folha_total: number;
  /** O que o colaborador pagaria se não houvesse override. */
  valor_desconto_padrao: number;
  tem_override: boolean;
  override_motivo: string | null;
  /** Em qual folha o titular desconta. */
  desconto_titular_em: FolhaDescontoLado;
  /** Em qual folha os dependentes descontam. */
  desconto_deps_em: FolhaDescontoLado;
  /** Parte que de fato desconta na folha PJ do sistema. COMPAT: igual a `_mensalidade`. */
  valor_colaborador_folha_pj: number;
  /** Só a mensalidade do mês (sem retroativos). Spec retroativos. */
  valor_colaborador_folha_pj_mensalidade: number;
  /** Soma de retros pendentes que caem nesta competência de cobrança. */
  valor_colaborador_folha_pj_retro: number;
  /** Mensalidade + retro — o que de fato desce no `desconto_beneficios` da folha PJ. */
  valor_colaborador_folha_pj_total: number;
}

/** Enum binario do lado do desconto por parte (titular vs deps). */
export type FolhaDescontoLado = "pj" | "clt";

export function folhaDescontoLadoLabel(l: FolhaDescontoLado): string {
  return l === "pj" ? "Folha PJ (sistema desconta)" : "Folha CLT (contabilidade)";
}

export function regimeDescontoLabelCurto(args: {
  titular: FolhaDescontoLado;
  deps: FolhaDescontoLado;
}): string {
  if (args.titular === args.deps) return args.titular === "pj" ? "PJ" : "CLT";
  if (args.titular === "clt" && args.deps === "pj") return "Titular CLT · Deps PJ";
  return "Titular PJ · Deps CLT";
}

/**
 * Retorno de fn_beneficios_custo_mensal_tenant(tenant_id, ano, mes).
 * Agregado para os KPIs da página /rh/beneficios.
 */
export interface BeneficioKpisTenant {
  qtde_vinculos_saude: number;
  qtde_vinculos_dental: number;
  custo_total_empresa: number;
  custo_total_colaboradores: number;
}

/**
 * Fase 2 — Fechamento mensal.
 * Cabeçalho da competência fechada. Enquanto reaberto_em is null, está vigente
 * e aparece em vw_dre_despesa_pessoal_ajustada_mensal. Ver ADR 174 e spec 53.
 */
export interface BeneficioFechamentoMensal {
  id: string;
  tenant_id: string;
  ano: number;
  mes: number;
  fechado_em: string;
  fechado_por: string;
  reaberto_em: string | null;
  reaberto_por: string | null;
  observacao: string | null;
}

/**
 * Fase 2 — detalhe do fechamento. Uma linha por colaborador_beneficio ativo
 * na competência. Imutável após inserção (sem policy/grant de UPDATE).
 */
export interface BeneficioFechamentoLinha {
  id: string;
  tenant_id: string;
  fechamento_id: string;
  colaborador_beneficio_id: string;
  colaborador_id: string;
  beneficio_id: string;
  beneficio_nome: string;
  beneficio_operadora: string;
  beneficio_tipo: BeneficioTipo;
  modo_custeio: BeneficioModoCusteio;
  valor_titular: number;
  valor_dependentes_total: number;
  valor_integral: number;
  valor_empresa: number;
  valor_colaborador: number;
  qtd_dependentes_na_competencia: number;
  created_at: string;
}

/**
 * Fase 2 — leitura da view vw_dre_despesa_pessoal_ajustada_mensal.
 * Opção B.3 do ADR 174: o DRE deve consumir esta view (não contas_avulsas direto)
 * para separar parte-empresa (05.002 Benefícios) do repasse colaborador (05.015 Pessoal).
 */
export interface DreDespesaPessoalAjustadaMensal {
  tenant_id: string;
  ano: number;
  mes: number;
  valor_bruto_beneficios: number;
  valor_dre_beneficios: number;
  valor_dre_pessoal_ajuste: number;
  /** Total de bônus pagos na competência (folhas_pagamento tipo='bonus' status='paga'). Migration 20261217100010. */
  valor_bonus: number;
}

/**
 * Fase 3 — retorno da RPC aplicar_fechamento_beneficios.
 * Nota: aplicar NÃO cria mais avulsas (migrou pro enviarFolhaPJ como portão
 * único RH→Financeiro). Fica só com snapshot + folha reduzida.
 */
export interface AplicarBeneficiosResult {
  fechamentoId: string;
  totalEmpresa: number;
  totalColaborador: number;
  qtdVinculos: number;
  folhaLinhasAfetadas: number;
}

/** Fase 3 — linha da listagem de fechamentos em /rh/beneficios tab Fechamentos. */
export interface FechamentoRow extends BeneficioFechamentoMensal {
  fechado_por_nome: string | null;
  total_empresa: number;
  total_colaborador: number;
  valor_integral: number;
  qtd_vinculos: number;
}

/** Fase 3 — linha do fechamento enriquecida com dados do colaborador pra UI. */
export interface BeneficioFechamentoLinhaUI extends BeneficioFechamentoLinha {
  colaborador_nome: string;
  tipo_contratacao: TipoContratacao | null;
}

/** Fase 3 — payload da página de detalhe /rh/beneficios/fechamentos/[id]. */
export interface FechamentoDetalhe {
  cabecalho: FechamentoRow;
  por_operadora: Array<{
    operadora: string;
    qtd_vinculos: number;
    valor_integral: number;
    valor_empresa: number;
    valor_colaborador: number;
    avulsa_id: string | null;
    avulsa_codigo: string | null;
    avulsa_vencimento: string | null;
    avulsa_pago_em: string | null;
  }>;
  linhas: BeneficioFechamentoLinhaUI[];
}

/** Fase 3 — preview mostrado no confirm() do botão Aplicar descontos. */
export interface PreviewAplicacao {
  qtdVinculos: number;
  totalEmpresa: number;
  totalColaborador: number;
  totalIntegral: number;
  porOperadora: Array<{
    operadora: string;
    valorIntegral: number;
    qtdVinculos: number;
    dataVencimento: string;
  }>;
}

// ---------- Benefícios: retroativos (spec 2026-12-13-beneficios-retroativos) ----------

/**
 * Lançamento retroativo de operadora de benefício a descontar do colaborador
 * numa competência de cobrança específica. Entra em desconto_beneficios da
 * folha PJ via fn_beneficios_custo_mensal. Granularidade: por vínculo
 * (colaborador_beneficio), referenciando a competência_origem da cobrança.
 */
export interface BeneficioRetroativo {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  colaborador_beneficio_id: string;
  competencia_origem_ano: number;
  competencia_origem_mes: number;
  competencia_cobranca_ano: number;
  competencia_cobranca_mes: number;
  valor: number;
  motivo: string;
  cobrado_em_folha_id: string | null;
  created_at: string;
  created_by: string | null;
  updated_at: string | null;
  updated_by: string | null;
}

/**
 * Status derivado do retroativo:
 * - `pendente` — será cobrado na folha PJ assim que ela for atualizada.
 * - `cobrado` — já entrou em folhas_pagamento.desconto_beneficios.
 * - `informativo` — vínculo 100% CLT (titular+deps CLT): NÃO cai na folha PJ do
 *   sistema. Serve só como rastro de que a operadora cobrou esse retroativo;
 *   o desconto efetivo é feito pela contabilidade na folha CLT (por fora).
 */
export type BeneficioRetroativoStatus = "pendente" | "cobrado" | "informativo";

/** Retroativo com joins resolvidos pra exibição em listas da UI. */
export interface BeneficioRetroativoRow extends BeneficioRetroativo {
  colaborador_nome: string;
  tipo_contratacao: TipoContratacao;
  beneficio_nome: string;
  operadora: string;
  status: BeneficioRetroativoStatus;
  /** True quando vínculo tem desconto_titular_em=clt AND desconto_deps_em=clt. */
  informativo: boolean;
  created_by_nome: string | null;
}

// ---------- Leitura de NF por IA (spec 2026-10-08-ler-nf-por-ia) ----------

export interface NfExtracaoCache {
  id: string;
  tenant_id: string;
  hash_sha256: string;
  dados: unknown; // DadosBrutosNF; guardado como jsonb
  modelo: string;
  extraido_em: string;
}

/**
 * A leitura automática do anexo, logo que ele sobe (decisão 192, 19/10/2026):
 * a IA diz que documento é, o número e, na NF ou no
 * documento que diz o CNPJ, os dados dele. A tela pré-preenche só o que
 * estiver vazio e marca cada campo com o selo "IA" até alguém mexer nele.
 */
export type CampoLidoPelaIA = "tipo" | "numero" | "emissao" | "valor" | "tomador";

export interface DadosLidosDoDocumento {
  tipo: DocumentoTipo | null;
  /** O número do documento (na NF, o número da nota). */
  numero: string | null;
  /** Só na NF. */
  data_emissao: string | null;
  valor_total: number | null;
  /** O CNPJ da California contra o qual o documento foi emitido, já
   *  casado com o cadastro de CNPJs (null = não achou ou não diz). */
  tomador_estabelecimento_id: string | null;
  confianca_baixa: boolean;
  /** Decisão 285: na NF, as retenções na fonte que ela destaca (vazio fora
   *  da NF ou sem retenção). O lançamento avulso abre a retenção com elas.
   *  Opcional: os testes e a leitura da PP não precisam dela. */
  retencoes?: RetencaoLidaDaNf[];
}

/** Uma retenção que a NF destaca, como a leitura a devolve (alíquota em %,
 *  quando a nota a mostra; o valor em reais). */
export interface RetencaoLidaDaNf {
  imposto: ImpostoRetido;
  aliquota: number | null;
  valor: number;
}

/** O que a IA extrai da NF, já validado. Null = não identificado com
 *  segurança (nunca string vazia). */
export interface DadosExtraidosNF {
  numero_nf: string | null;
  data_emissao: string | null; // ISO YYYY-MM-DD
  valor_total: number | null;
  descricao_servico: string | null;
  tomador: {
    cnpj: string | null; // 14 dígitos
    razao_social: string | null;
    estabelecimento_id_match: string | null;
  };
  emissor: {
    cnpj: string | null; // 14 dígitos
    razao_social: string | null;
    fornecedor_id_match: string | null;
  };
  confianca_baixa: boolean;
}

// ============================================================================
// MÓDULO FREELANCERS (Task 011 em diante)
// ============================================================================
// Cadastro mestre de freelancer + catálogo de cargos do módulo. Contratos,
// solicitações, histórico e view de status vêm nas tasks das próximas fases.

export type TipoPagamentoFreelancer = "conta_bancaria" | "pix";

export type AcaoPrevistaFreelancer =
  | "contratar"
  | "renovar"
  | "manter"
  | "substituir"
  | "encerrar";

export type OrigemFreelancer = "manual" | "form_publico" | "migracao";

export interface Freelancer {
  id: string;
  tenant_id: string;

  // Identificação
  nome_social: string;
  nome_completo: string;
  cpf: string | null;
  rg: string | null;
  data_nascimento: string | null; // ISO YYYY-MM-DD

  // Contato
  email: string | null;
  celular: string | null;

  // Endereço estruturado
  cep: string | null;
  rua: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  /** Texto livre migrado do RH antigo (campo `endereco` lá). Fallback de
   *  leitura quando os campos estruturados estão vazios — não editável pelo
   *  form novo. Fica no banco como snapshot histórico. */
  endereco_legado: string | null;

  // Pessoa jurídica (par obrigatório: ou os dois null, ou os dois preenchidos)
  cnpj: string | null;
  razao_social: string | null;
  cartao_cnpj_url: string | null;

  // Pagamento
  tipo_pagamento: TipoPagamentoFreelancer | null;
  banco: string | null;
  agencia: string | null;
  conta: string | null;
  /** Decisão 212: corrente, poupança ou pagamento. Nulo = não informado. */
  tipo_conta: TipoContaBancariaFornecedor | null;
  pix_chave: string | null;
  /** Decisão 212: o tipo da chave. Com ele, a PP de verba do freela leva o
   *  PIX do cadastro automaticamente (decisão 193). Nulo = não informado. */
  pix_tipo: PixTipoChave | null;

  // Diversidade / saúde (opcional)
  cor_raca: string | null;
  identidade_genero: string | null;
  deficiencia: string | null;
  saude_obs: string | null;
  contato_emergencia: string | null;

  // Workflow
  acao_prevista: AcaoPrevistaFreelancer | null;
  origem: OrigemFreelancer;

  // Dono da relação com a pessoa (separado do responsavel por contrato — ver
  // migration 20261027900003). Nullable porque legados pré-backfill podem não
  // ter; forms novos exigem.
  responsavel_id: string | null;

  // Vínculo com auth.users — preenchido quando o freela ganha acesso ao ERP
  // pelo card "Acesso ao sistema" no perfil. Nullable porque a maioria dos
  // freelas nunca vai logar. Único por auth.users (uniq_freelancers_user_id).
  user_id: string | null;

  // Auditoria
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
}

export interface FreelancerCargo {
  id: string;
  tenant_id: string;
  nome: string;
  ativo: boolean;
  created_at: string;
  created_by: string | null;
}

// ----------------------------------------------------------------------------
// Contratos de freelancer (Task 015)
// ----------------------------------------------------------------------------

export type TipoFreelancerContrato = "mensal" | "periodo" | "diarias";
export type OrigemFreelancerContratoSistema = "califa_erp" | "ag_california_rh";

export interface FreelancerContrato {
  id: string;
  tenant_id: string;

  // Vínculos
  freelancer_id: string;
  /** Null em contratos legados migrados; nos novos, obrigatório — pode ser
   *  um `job_id` (produção) OU um `job_interno_id` (jobs internos do módulo
   *  Freelancers), mutuamente exclusivos (CHECK no banco). */
  job_id: string | null;
  job_interno_id: string | null;
  responsavel_id: string | null;

  // Dados do contrato (snapshot)
  nome_job: string;
  cargo: string | null;
  tipo: TipoFreelancerContrato;
  valor: number;
  data_inicio: string | null;
  data_termino: string | null;
  cidade: string | null;
  observacoes: string | null;

  // Operacional
  status_real: boolean;
  arquivo_url: string | null;
  minuta_url: string | null;

  // Distrato (antecipação de término)
  data_termino_original: string | null;
  distrato_minuta_url: string | null;
  distrato_arquivo_url: string | null;
  distrato_data_proposta: string | null;
  distrato_motivo: string | null;
  distrato_solicitado_em: string | null;
  distrato_solicitado_por: string | null;

  /** Preenchido quando o contrato foi encerrado via "Efetivar como colaborador":
   *  aponta pro colaborador criado em /rh/colaboradores. Null nos demais casos. */
  efetivado_colaborador_id: string | null;

  // Origem
  origem_sistema: OrigemFreelancerContratoSistema;

  // Auditoria
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
}

// ----------------------------------------------------------------------------
// View freelancers_com_status (Task 016)
// ----------------------------------------------------------------------------

/** Status derivado só do contrato (arquivos + datas). */
export type StatusContrato =
  | "sem_contrato"
  | "sem_minuta"
  | "sem_assinado"
  | "agendado"
  | "vigente"
  | "vencendo"
  | "vencido";

/** Status cruzado com `status_real` do contrato. */
export type StatusCalculado =
  | "regular"
  | "vencendo"
  | "irregular"
  | "sem_minuta"
  | "sem_assinado"
  | "pendente"
  | "limbo"
  | "agendado"
  | "encerrado";

// ----------------------------------------------------------------------------
// Solicitações de contratação (Task 020)
// ----------------------------------------------------------------------------

export type FreelancerSolicitacaoStatus =
  | "pendente"
  | "aprovada"
  | "rejeitada"
  | "cadastrada"
  | "finalizada"
  | "cancelada";

export interface FreelancerSolicitacao {
  id: string;
  tenant_id: string;
  token: string;
  /** Nullable desde a migração 20261026600002: solicitações legadas do RH antigo
   *  podem vir de um perfil que não existe no ERP. */
  solicitante_id: string | null;

  // Dados do freela proposto
  nome_freela: string;
  cpf_freela: string | null;

  // Dados do contrato pré-aprovado
  /** Nullable desde a migração 20261026600002: solicitações legadas apontavam
   *  pra jobs do RH antigo que não existem aqui. Nome do job como texto fica em
   *  `nome_job`. Em solicitação nova, mutuamente exclusivo com `job_interno_id`
   *  (CHECK no banco). */
  job_id: string | null;
  /** Alternativa a `job_id` pra solicitação que aponta pra job interno de
   *  freelancer (sem orçamento/projeto/cliente). CHECK no banco garante que só
   *  um dos dois está preenchido. */
  job_interno_id: string | null;
  /** Preservado da migração do RH antigo quando não há job_id FK equivalente. */
  nome_job: string | null;
  /** ID original no AgCaliforniaRH quando a solicitação veio por migração. */
  legado_id: string | null;
  cargo: string | null;
  valor: number;
  tipo: TipoFreelancerContrato;
  data_inicio: string;
  data_termino: string;
  cidade: string | null;
  observacoes: string | null;

  // Status + metadados
  status: FreelancerSolicitacaoStatus;
  aprovado_por: string | null;
  aprovado_em: string | null;
  expira_em: string | null;
  rejeitado_por: string | null;
  rejeitado_em: string | null;
  rejeicao_motivo: string | null;
  cancelado_por: string | null;
  cancelado_em: string | null;

  // Resultado do cadastro (preenchido quando status=cadastrada)
  freelancer_id: string | null;
  contrato_id: string | null;

  created_at: string;
  updated_at: string;
}

export interface FreelancerSolicitacaoMensagem {
  id: string;
  solicitacao_id: string;
  autor_id: string | null;
  texto: string;
  created_at: string;
}

export interface FreelancerSolicitacaoMensagemLeitura {
  solicitacao_id: string;
  user_id: string;
  last_read_at: string;
}

/** Resultado da RPC `get_freelancer_solicitacao_mensagens_nao_lidas()`. */
export interface FreelancerSolicitacaoNaoLidas {
  solicitacao_id: string;
  nao_lidas: number;
}

// ----------------------------------------------------------------------------
// Histórico de contratos (Task 026)
// ----------------------------------------------------------------------------

export interface FreelancerContratoHistorico {
  id: string;
  tenant_id: string;
  contrato_id: string;
  campo: string;
  valor_anterior: string | null;
  valor_novo: string | null;
  alterado_por: string | null;
  alterado_em: string;
}

/**
 * Linha da view `freelancers_com_status`: freelancer + contrato ativo +
 * status derivados. Todos os campos de contrato são nullable porque o
 * freelancer pode não ter contrato.
 *
 * Atenção: `responsavel_id` (sem prefixo) vem do contrato ativo e muda quando
 * o contrato muda. `freela_responsavel_id` vem direto de `freelancers` e é o
 * dono estável. Usa Omit<Freelancer, "responsavel_id"> pra não colidir com
 * o do contrato que a view expõe com o mesmo nome.
 */
export interface FreelancerComStatus extends Omit<Freelancer, "responsavel_id"> {
  contrato_id: string | null;
  contrato_origem_sistema: OrigemFreelancerContratoSistema | null;
  nome_job: string | null;
  cargo_contrato: string | null;
  valor: number | null;
  tipo: TipoFreelancerContrato | null;
  data_inicio: string | null;
  data_termino: string | null;
  cidade_contrato: string | null;
  status_real: boolean | null;
  arquivo_url: string | null;
  minuta_url: string | null;

  // Responsável do contrato ativo (join com profiles — muda quando contrato
  // muda; use `freela_responsavel_id` pra o dono estável da pessoa).
  responsavel_id: string | null;
  responsavel_nome: string | null;
  responsavel_email: string | null;

  // Job vinculado ao contrato ativo. `job_id` é COALESCE(contrato.job_id,
  // contrato.job_interno_id); `job_codigo` e `job_nome` idem com join nas
  // duas fontes. `job_origem` diz de onde veio ('producao' | 'interno' | null).
  job_id: string | null;
  job_codigo: string | null;
  job_nome: string | null;

  // Derivados
  status_contrato: StatusContrato;
  status_calculado: StatusCalculado;

  // Dono da relação com a pessoa (freelancers.responsavel_id + join). Usado
  // como fonte de verdade pra filtro "meus freelas" do GP/produtor.
  freela_responsavel_id: string | null;
  freela_responsavel_nome: string | null;
  freela_responsavel_email: string | null;

  /** Fonte do job vinculado ao contrato ativo. 'producao' = tabela `jobs`;
   *  'interno' = tabela `freelancer_jobs_internos`; null = sem job. */
  job_origem: "producao" | "interno" | null;

  /** True quando o contrato ativo é tipo='diarias' com duração < 30 dias
   *  (ambas as datas preenchidas). Nesses casos a view ignora as checagens
   *  de arquivo_url/minuta_url pra calcular `status_calculado` — a minuta
   *  é dispensada. Diária sem data_termino (aberta) retorna false porque
   *  a duração é desconhecida. False pra tipo != 'diarias'. */
  dispensa_documentos: boolean;
}

// ----------------------------------------------------------------------------
// Jobs internos de freelancer (migration 20261029000002)
// ----------------------------------------------------------------------------

/** Job interno de freelancer — rótulo pra agrupar contratos sem orçamento,
 *  projeto, cliente ou empresa. Isolado da tabela `jobs` de produção. */
export interface FreelancerJobInterno {
  id: string;
  tenant_id: string;
  nome: string;
  descricao: string | null;
  /** Soft delete: job arquivado some do picker, mas continua ligado aos
   *  contratos antigos pra preservar histórico. */
  arquivado_em: string | null;
  arquivado_por: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

// ----------------------------------------------------------------------------
// Rótulos de UI dos contratos
// ----------------------------------------------------------------------------

export const TIPO_CONTRATO_LABEL: Record<TipoFreelancerContrato, string> = {
  mensal: "Mensal",
  periodo: "Período",
  diarias: "Diárias",
};

/** Rótulos pt-BR dos campos do histórico de contratos. */
export const CAMPO_HISTORICO_LABELS: Record<string, string> = {
  nome_job: "Nome do job",
  cargo: "Cargo",
  tipo: "Tipo",
  valor: "Valor",
  data_inicio: "Data de início",
  data_termino: "Data de término",
  cidade: "Cidade",
  observacoes: "Observações",
  status_real: "Trabalhando",
  responsavel_id: "Responsável",
  job_id: "Job vinculado",
  arquivo_url: "PDF assinado",
  minuta_url: "Minuta DOCX",
  data_termino_original: "Data de término original",
  distrato_data_proposta: "Distrato — data proposta",
  distrato_motivo: "Distrato — motivo",
  distrato_minuta_url: "Distrato — minuta",
  distrato_arquivo_url: "Distrato — PDF assinado",
  distrato_solicitado_por: "Distrato — solicitante",
  distrato_solicitado_em: "Distrato — solicitado em",
};

/**
 * Linha de histórico já enriquecida com o nome do autor e o nome do job
 * do contrato (vindos de joins no server component).
 */
export interface FreelancerContratoHistoricoEntry
  extends FreelancerContratoHistorico {
  alterado_por_nome: string | null;
  contrato_nome_job: string | null;
}

// ---------------------------------------------------------------------------
// Kanban de fluxo de férias (/rh/ferias)
// Spec: docs/superpowers/specs/2026-10-27-rh-ferias-kanban-fluxo-design.md
// ---------------------------------------------------------------------------

export type ColunaFluxoFerias =
  | "pendente"
  | "em_andamento"
  | "enviada"
  | "parcial"
  | "finalizada";

export type RhFeriasFluxoRow = {
  lancamento_id: string;
  tenant_id: string;
  colaborador_id: string;
  colaborador_nome: string;
  tipo_contratacao: TipoContratacao;
  tipo_lancamento: FeriasLancamentoTipo;
  data_inicio: string;
  data_fim: string;
  dias: number;
  dias_abono: number;
  status_lancamento: FeriasLancamentoStatus;
  created_at: string;
  aprovado_em: string | null;
  motivo_reprovacao: string | null;
  observacao: string | null;
  folhas_total: number;
  folhas_clt_com_recibo: number;
  folhas_clt_total: number;
  folhas_pj_total: number;
  folhas_pj_com_nf: number;
  folhas_pagas: number;
  vencimento_mais_proximo: string | null;
  todas_pagas: boolean | null;
  todas_enviadas: boolean | null;
};

// ---------------------------------------------------------------------------
// Comitê de Aprovações (decisão 223 + 306)
// ---------------------------------------------------------------------------

export type ComitePedidoTipo = "versao" | "pp";
export type ComitePedidoStatus = "pendente" | "aprovado" | "devolvido" | "cancelado";

/**
 * Escopo de visibilidade de um membro do Comitê (decisão 306).
 * - 'todos': vê e decide todos os pedidos do tenant.
 * - 'projetos': vê e decide apenas pedidos dos projetos listados em
 *   `comite_membros_projetos`.
 */
export type EscopoComite = "todos" | "projetos";

/** `public.comite_config`. Sem linha, valem os padrões (`REGRAS_PADRAO_DO_COMITE`). */
export interface ComiteConfigRow {
  tenant_id: string;
  resultado_ligado: boolean;
  resultado_minimo: number | string;
  planejado_ligado: boolean;
  pp_ligado: boolean;
  linhas_vermelhas: boolean;
  tolerancia_ligada: boolean;
  tolerancia_valor: number | string;
  tolerancia_pct: number | string;
  admin_direto: boolean;
  /** Decisão 225: a versão com exceção no fechamento vai ao Comitê. */
  excecao_ligada: boolean;
  atualizado_por: string | null;
  updated_at: string;
}

/** `public.comite_membros` (decisão 306: campo `escopo` adicionado). */
export interface ComiteMembroRow {
  id: string;
  tenant_id: string;
  user_id: string;
  adicionado_por: string | null;
  escopo: EscopoComite;
  created_at: string;
}

/**
 * `public.comite_membros_projetos` — lista de projetos autorizados
 * para membros com escopo='projetos' (decisão 306).
 */
export interface ComiteMembroProjetoRow {
  membro_id: string;
  projeto_id: string;
  tenant_id: string;
  created_at: string;
}

/**
 * `public.comite_pedidos`. O `snapshot` é preenchido pelo banco: versão
 * `{ itens_acima, resultado_geral }`; PP `{ valor, orcado, planejado,
 * ja_em_pps, realizado, excesso, linha_vermelha }` (`numeric` chega como
 * número no jsonb).
 * Decisão 306: `projeto_id` denormalizado, preenchido por trigger no INSERT.
 */
export interface ComitePedidoRow {
  id: string;
  tenant_id: string;
  tipo: ComitePedidoTipo;
  projeto_id: string;
  orcamento_id: string | null;
  versao_orcamento_id: string | null;
  job_id: string | null;
  item_realizado_id: string | null;
  pp_a_emitir_id: string | null;
  status: ComitePedidoStatus;
  motivo: string;
  snapshot: Record<string, unknown>;
  enviado_por: string;
  enviado_em: string;
  decidido_por: string | null;
  decidido_em: string | null;
  comentario: string | null;
}

/** `public.comite_dupla_config` (decisão 354): a regra das duas aprovações
 *  nos jobs de Pagamentos Atrasados. Uma linha por tenant. */
export interface ComiteDuplaConfigRow {
  tenant_id: string;
  ligada: boolean;
  projeto_financeiro_id: string | null;
  obrigatorio_id: string | null;
  atualizado_por: string | null;
  updated_at: string;
}

/** `public.comite_dupla_outros` (decisão 354): basta um deles. */
export interface ComiteDuplaOutroRow {
  tenant_id: string;
  user_id: string;
}

/** `public.comite_pedidos_aprovacoes` (decisão 354): cada aprovação dada
 *  num pedido que pede duas, com a vaga que ocupou. */
export interface ComitePedidoAprovacaoRow {
  id: string;
  tenant_id: string;
  pedido_id: string;
  aprovado_por: string;
  vaga: "obrigatoria" | "outra";
  comentario: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Folha mensal: resumo dos dois cards (PJ/CLT)
// ver docs/superpowers/specs/2026-11-26-folha-pj-clt-fluxos-independentes-design.md
// ---------------------------------------------------------------------------

/** Contadores e totais agregados por origem de folha (pj ou clt). */
export interface ResumoFolhaOrigem {
  linhasRascunho: number;
  linhasPendenteCorrecao: number;
  linhasEnviadas: number;
  linhasAprovadas: number;
  linhasPagas: number;
  totalLiquido: number;             // soma de salario_base
  totalDescontoBeneficios: number;  // soma de desconto_beneficios (CLT fica 0)
  /** Count distinct colaborador_id com desconto_beneficios > 0 (sempre 0 em CLT). */
  colaboradoresComDesconto: number;
}

/** Shape completo retornado por `obterResumoCardsFolha`. */
export interface ResumoCardsFolha {
  pj: ResumoFolhaOrigem & {
    /** Soma de valor_colaborador da RPC — só preenchido quando snapshot não aplicado. */
    previewDescontoBeneficios: number | null;
    /** Contagem de linhas da RPC — só preenchido quando snapshot não aplicado. */
    previewQtdVinculos: number | null;
    /** Linhas PJ rascunho que já têm desconto_beneficios > 0 (reverteriam ao Desaplicar). */
    linhasRascunhoComDesconto: number;
    /** Linhas PJ rascunho sem desconto aplicado (seriam descontadas num novo Aplicar). */
    linhasRascunhoSemDesconto: number;
  };
  clt: ResumoFolhaOrigem;
  beneficios: {
    /** true quando existe fechamento vigente (reaberto_em is null). */
    aplicado: boolean;
    fechamentoId: string | null;
    /** true quando existe ao menos uma conta_avulsa ligada ao fechamento. */
    avulsasGeradas: boolean;
    /** true quando ao menos uma avulsa está paga (pago_em not null). */
    avulsaPaga: boolean;
    qtdVinculos: number;
    totalEmpresa: number;
    totalColaborador: number;
    totalIntegral: number;
  };
  /** Nome do primeiro benefício ativo com campo obrigatório faltando, ou null. */
  catalogoIncompleto: string | null;
}

// ---------------------------------------------------------------------------
// Envio de folha por origem
// Ref: docs/superpowers/specs/2026-11-26-folha-pj-clt-fluxos-independentes-design.md
// ---------------------------------------------------------------------------

/** Avulsa de operadora gerada pelo RPC gerar_avulsas_fechamento_beneficios. */
export interface AvulsaGerada {
  id: string;
  operadora: string;
  valor: number;
}

// ---------------------------------------------------------------------------
// Movimentação da conta (decisão 299). Leitura direta só para admin e
// financeiro; a escrita é pelas funções do banco.
// ---------------------------------------------------------------------------

/** A conta em que o título em aberto sem conta escolhida cai, por tenant. */
export interface MovimentacaoContasPadrao {
  tenant_id: string;
  conta_entrada_id: string;
  conta_saida_id: string;
  definido_em: string;
}

/** A origem do título na `vw_fluxo_caixa` (a chave da conta prevista). */
export type OrigemDoPrevisto =
  | "pp"
  | "avulsa"
  | "recorrente"
  | "desembolso"
  | "titulo"
  | "fatura_cartao"
  | "pp_devolucao_verba";

/** A conta escolhida pelo Financeiro para um título em aberto. */
export interface MovimentacaoContaPrevista {
  origem_tipo: OrigemDoPrevisto;
  origem_id: string;
  tenant_id: string;
  conta_bancaria_id: string;
  escolhida_por: string;
  escolhida_em: string;
}

/** O lançamento conciliado na mão, sem linha do extrato. */
export interface ConciliacaoManual {
  lancamento_id: string;
  tenant_id: string;
  conta_bancaria_id: string;
  conciliado_por: string;
  conciliado_em: string;
}

// ============================================================================
// SOLICITAÇÃO DE BENEFÍCIO (migration 20261208000001_solicitacao_beneficio)
// ============================================================================

export type SolicitacaoBeneficioStatus =
  | "pendente"
  | "aprovada"
  | "recusada"
  | "cancelada";

/**
 * Diferencia os dois fluxos de solicitação:
 * - `novo_vinculo`: pedido de um plano em que o colab ainda não é titular.
 *   Aprovação cria `colaborador_beneficio` novo via RPC.
 * - `adicionar_dependente`: colab já tem o plano, só quer incluir dep.
 *   Aprovação não cria vínculo — só insere linhas em
 *   `colaborador_beneficio_dependente` do vínculo-alvo.
 */
export type SolicitacaoBeneficioTipo = "novo_vinculo" | "adicionar_dependente";

/** Espelha a tabela `solicitacao_beneficio` — cabeçalho da solicitação. */
export interface SolicitacaoBeneficio {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  beneficio_id: string;
  tipo: SolicitacaoBeneficioTipo;
  colaborador_beneficio_id: string | null;
  status: SolicitacaoBeneficioStatus;
  motivo_recusa: string | null;
  modo_custeio_aprovado: BeneficioModoCusteio | null;
  data_inicio_aprovado: string | null;
  observacao_colaborador: string | null;
  observacao_rh: string | null;
  created_by: string;
  resolvido_por: string | null;
  resolvido_em: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Linha de `solicitacao_beneficio_dependente` quando o dependente já existe
 * no cadastro (`dependente_id` preenchido, campos de payload nulos).
 */
export interface SolicitacaoBeneficioDependenteExistente {
  id: string;
  solicitacao_id: string;
  dependente_id: string;
  nome: null;
  cpf: null;
  data_nascimento: null;
  parentesco: null;
  observacao: null;
  created_at: string;
}

/**
 * Linha de `solicitacao_beneficio_dependente` quando o dependente é novo
 * (sem cadastro prévio — `dependente_id` nulo, payload preenchido).
 * O dependente só é materializado em `dependentes` após aprovação do RH.
 */
export interface SolicitacaoBeneficioDependenteNovo {
  id: string;
  solicitacao_id: string;
  dependente_id: null;
  nome: string;
  cpf: string;
  data_nascimento: string;
  parentesco: string;
  observacao: string | null;
  created_at: string;
}

/**
 * União discriminada pela nulidade de `dependente_id`.
 * - `dependente_id !== null` → existente (referência a `dependentes`)
 * - `dependente_id === null` → novo (payload congelado na solicitação)
 */
export type SolicitacaoBeneficioDependente =
  | SolicitacaoBeneficioDependenteExistente
  | SolicitacaoBeneficioDependenteNovo;

/** Linha de lista: usada em `listarSolicitacoesDoColaborador` e `listarSolicitacoesDoTenant`. */
export interface SolicitacaoBeneficioLista {
  id: string;
  colaborador_id: string;
  colaborador_nome: string;
  beneficio_nome: string;
  beneficio_tipo: BeneficioTipo;
  tipo: SolicitacaoBeneficioTipo;
  colaborador_beneficio_id: string | null;
  status: SolicitacaoBeneficioStatus;
  motivo_recusa: string | null;
  qtde_dependentes: number;
  created_at: string;
  resolvido_em: string | null;
}

/** Detalhe completo: cabeçalho + lista normalizada de dependentes para o modal do RH. */
export interface SolicitacaoBeneficioCompleta extends SolicitacaoBeneficio {
  colaborador_nome: string;
  beneficio_nome: string;
  beneficio_tipo: BeneficioTipo;
  resolvido_por_nome: string | null;
  dependentes: Array<{
    nome: string;
    cpf: string;
    data_nascimento: string;
    parentesco: string;
    origem: "existente" | "novo";
  }>;
  /**
   * Declarações de saúde das pessoas que entram no plano.
   * null quando o benefício não exige DPS (ex: Bradesco Dental).
   * Array quando exige (1 titular + N dependentes); pode estar vazio em casos degenerados.
   */
  dps: DpsPessoa[] | null;
}

// ============================================================================
// DPS SULAMERICA (migration 20261208000002_dps_sulamerica)
// ============================================================================

/** 'S' = sim, 'N' = não — resposta a cada pergunta da DPS. */
export type DpsResposta = "S" | "N";

/**
 * Respostas às 25 perguntas da DPS.
 * Shape prático: { q1: 'N', q2: 'S', ..., q25: 'N' }
 */
export type DpsRespostas = Record<`q${number}`, DpsResposta>;

/**
 * Detalhamento livre das perguntas respondidas com 'S'.
 * Shape prático: { q2: "varizes nas pernas desde 2020" }
 * Apenas chaves com resposta 'S' precisam estar presentes.
 */
export type DpsDetalhes = Record<`q${number}`, string>;

/** Payload enviado pelo cliente ao server ao salvar a DPS de uma pessoa. */
export type DpsPessoaPayload = {
  pessoa_tipo: "titular" | "dependente";
  /** Índice no array de dependentes do payload da solicitação; null para o titular. */
  sbd_index: number | null;
  altura_cm: number;
  peso_kg: number;
  respondeu_tudo_nao: boolean;
  respostas: DpsRespostas;
  detalhes: DpsDetalhes;
  veracidade_aceita: boolean;
};

/** Shape devolvido pelo server para a UI de detalhe da DPS de uma pessoa. */
export type DpsPessoa = {
  pessoa_tipo: "titular" | "dependente";
  pessoa_nome: string;
  altura_cm: number;
  /** Supabase JS devolve numeric(5,2) como string; o mapping em solicitacao-beneficio.ts já faz o coerce. */
  peso_kg: number;
  imc: number;
  respondeu_tudo_nao: boolean;
  respostas: DpsRespostas;
  detalhes: DpsDetalhes;
  veracidade_aceita: boolean;
  /**
   * ISO 8601 — data/hora em que a declaração foi assinada.
   * null quando a coluna (timestamptz sem NOT NULL) não foi preenchida.
   * Consumidores devem tratar null com fallback na UI.
   */
  declarada_em: string | null;
};

/**
 * Benefício com flag de exigência de DPS.
 * Estende `Beneficio` apenas com `exige_dps`.
 */
export interface BeneficioComExigeDps extends Beneficio {
  exige_dps: boolean;
}

// =============================================================================
// Benefícios dos Sócios — fluxo paralelo manual
// Ver docs/modulos/rh/16-beneficios-socios.md
// =============================================================================

export type SociosParentesco = "titular" | "conjuge" | "filho" | "outro";

export interface SociosFamilia {
  id: string;
  tenant_id: string;
  titular_colaborador_id: string | null;
  titular_nome_externo: string | null;
  inicio_vigencia: string;
  fim_vigencia: string | null;
  ativo: boolean;
  obs: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
}

export interface SociosBeneficiario {
  id: string;
  tenant_id: string;
  familia_id: string;
  nome: string;
  cpf: string | null;
  data_nascimento: string;
  parentesco: SociosParentesco;
  inicio_vigencia: string;
  fim_vigencia: string | null;
  ativo: boolean;
  plano_nome: string | null;
  premio_base: number | null;
  valor_cobrado: number | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
}

export interface SociosBeneficioMensal {
  id: string;
  tenant_id: string;
  beneficiario_id: string;
  competencia: string;
  plano_nome: string;
  premio_base: number;
  valor_cobrado: number;
  obs: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
}

/**
 * Beneficiário com idade calculada no server (anos completos até hoje).
 * `lancamentos`, `total_premio` e `total_cobrado` mantidos por compat
 * com a tabela de cardFamilia; os totais hoje vêm direto das colunas
 * premio_base/valor_cobrado do beneficiário.
 */
export interface SociosBeneficiarioComLancamentos extends SociosBeneficiario {
  idade: number;
  lancamentos: SociosBeneficioMensal[];
  total_premio: number;
  total_cobrado: number;
}

/**
 * Família enriquecida devolvida por listarFamiliasComBeneficiarios:
 * beneficiários ativos na competência + totais já somados.
 */
export interface SociosFamiliaComBeneficiarios extends SociosFamilia {
  titular_label: string;
  titular_eh_colaborador: boolean;
  beneficiarios: SociosBeneficiarioComLancamentos[];
  qtde_pessoas: number;
  total_familia_premio: number;
  total_familia_cobrado: number;
}

/**
 * Escopo de acesso a empresas/regionais de um colaborador vinculado,
 * derivado de empresa_members + empresas ativas do tenant. Formato idêntico
 * ao usado pelo AcessoEmpresasEditor — camelCase nas chaves.
 */
export type EscopoColaboradorAtual = {
  escopo: "todas" | "personalizado";
  empresas: Array<{ empresaId: string; regionais: "all" | string[] }>;
};
