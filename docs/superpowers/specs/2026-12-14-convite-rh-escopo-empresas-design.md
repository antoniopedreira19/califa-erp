# Convite do RH com escopo de empresas e regionais

## Intent e por quê

Hoje o fluxo **RH → Colaboradores → [id] → Convidar acesso** coleta só email + role. Qualquer colaborador convidado por essa tela entra no tenant com visibilidade a **todas as empresas** (comportamento default do `is_tenant_member`), independente de onde ele está alocado. Pra restringir por empresa/regional, hoje o RH depende de um admin entrar no `admin/usuarios` e ajustar — fluxo paralelo, duas telas, duas pessoas.

O objetivo é fechar isso dentro do próprio RH: ao convidar o colaborador, o escopo de acesso já vem **pré-preenchido pela alocação viva dele** e o RH ajusta se quiser antes de enviar. Depois do convite, o Card de Acesso espelha o Admin e deixa o RH editar o escopo também.

Por que agora: o módulo de folha e de RH já é operado principalmente pelo RH, e o Admin virou gargalo pra uma decisão que o próprio RH tem a informação pra tomar (ele acabou de cadastrar a alocação do colaborador).

## Goals

- Expor o `AcessoEmpresasEditor` dentro do `ModalConvidarAcesso` do RH, abaixo da seleção de role.
- Default do editor vem da **alocação ativa do colaborador** (as empresas do pacote vigente, com regionais quando houver rateio regional explícito).
- Fallback default "todas" quando o colaborador ainda não tem pacote de alocação ativo.
- Após o convite, o Card de Acesso do RH ganha um botão "Editar acesso a empresas" que abre o mesmo editor e chama a mesma action de persistência.
- Vinculação a profile existente (`vincularColaboradorAProfileExistente`) também grava o escopo escolhido no mesmo momento.
- Esconder o editor quando `role === "administrador"` (admin tem bypass, igual ao `admin/usuarios`).

## Non-goals

- Não mudamos RLS de `empresa_members`. As policies seguem admin-only; o RH escreve via service client no server action, com autorização Express de `rh.colaboradores.editar`.
- Não mexemos nas tabelas `empresa_members`, `colaboradores_alocacoes*` nem em `tenant_members`.
- Não tocamos no modal de **alterar role** do RH — role e escopo são decisões separadas; o escopo tem sua própria entrada pelo botão novo.
- Não alteramos o fluxo Admin → Usuários. Continua existindo como a interface canônica pra edição em massa e pra casos que o RH não tem gate.
- Não vinculamos escopo automaticamente a mudanças de alocação. Se a alocação do colaborador muda depois, o escopo é editado manualmente pelo RH (ver anti-goal abaixo).

## Anti-goals (o que torna isso um fracasso mesmo se tecnicamente funcionar)

- **Qualquer deriva automática de escopo ↔ alocação depois do convite.** Uma mudança de alocação propagar silenciosamente pro escopo quebra a expectativa do RH; o default só é aplicado uma vez, na abertura do modal. Edições depois são explícitas.
- **O editor aparecer pro administrador.** Role administrador tem bypass em `can_access_empresa_regional`; mostrar o editor sugere que a escolha ali tem efeito e ela não tem.
- **O default puxar alocação encerrada.** Só o pacote vigente (`data_inicio <= hoje < data_fim OR data_fim IS NULL`) conta.
- **Fluxo sem alocação dar erro.** Colaborador novo sem alocação ainda cadastrada precisa poder ser convidado — cai no fallback "todas".

## Constraints

- A RLS de `empresa_members` é admin-only para INSERT/UPDATE/DELETE (ver [20260909000001_empresa_members.sql](../../supabase/migrations/20260909000001_empresa_members.sql)). Mantemos isso; o server action do RH escreve com `createServiceClient()`, respeitando o padrão do projeto (autorização em código via `checarPermissao`, RLS como defesa em profundidade).
- Service client exige `SUPABASE_SERVICE_ROLE_KEY` no ambiente. O guard-rail do admin `convidarUsuario` serve de modelo e deve ser replicado.
- A integridade da tabela já é garantida pelas triggers `ck_empresa_members_regional_bate_empresa` e `ck_empresa_members_amplo_xor_restrito`. Não precisamos re-validar no server action.
- `empresa_members` tem constraint UNIQUE em `(user_id, empresa_id, regional_id)` com `NULLS NOT DISTINCT` — é seguro usar o padrão `delete + insert` do admin (`atualizarPermissoes`).

## Approaches consideradas

**A. RH convida com "todas", Admin ajusta no `admin/usuarios`.** Esforço mínimo (zero código novo), mas mantém o gargalo atual: duas telas, duas pessoas, operacional ruim e sem valor novo.

**B. (escolhida) RH define escopo no convite, com default inferido da alocação viva.** Reusa `AcessoEmpresasEditor`, `atualizarPermissoes` e as actions existentes. Dá autonomia ao RH e aproveita que ele acabou de cadastrar a alocação. Esforço concentra em UI (passar empresas/regionais pro modal, carregar alocação como default), um server action de inferência de default, extensão de `convidarColaborador` e `vincularColaboradorAProfileExistente` pra aceitar escopo, e um novo card/modal de edição pós-convite.

**C. Escopo 100% derivado da alocação, sem UI.** Mais simples ainda, mas quebra casos reais (analista cross-empresa que não está alocado em todas, mas precisa ver mais de uma). E cria dependência tácita (escopo muda quando alocação muda) que vai confundir o RH quando ajustar alocação e o acesso mudar sem ele saber.

Escolhida: **B**.

## Partes decididas (o how)

### 1. Modal de convidar

`ModalConvidarAcesso` ([app/(app)/rh/colaboradores/[id]/modal-convidar-acesso.tsx](../../app/(app)/rh/colaboradores/[id]/modal-convidar-acesso.tsx)) recebe duas props novas:

- `empresas: Pick<Empresa, "id" | "razao_social" | "nome_fantasia">[]` — todas as empresas ativas do tenant.
- `regionais: Pick<Regional, "id" | "nome" | "empresa_id">[]` — todas as regionais ativas do tenant.
- `escopoInicial: { escopo: "todas" | "personalizado"; empresas: AcessoEmpresa[] }` — default inferido da alocação viva do colaborador (ver seção 3).

Estado interno novo:

```ts
const [escopo, setEscopo] = React.useState<AcessoEscopo>(escopoInicial.escopo);
const [empresasEscolhidas, setEmpresasEscolhidas] = React.useState<AcessoEmpresa[]>(
  escopoInicial.empresas,
);
```

Posição: abaixo do Select de role, antes da caixinha "O colaborador vai receber um email...". Esconder bloco inteiro quando `role === "administrador"`.

Quando `emailJaExiste` (o cenário de profile já ter conta), o editor continua visível e o escolhido é enviado pra `vincularColaboradorAProfileExistente` (ver seção 2).

### 2. Server actions

Duas assinaturas alteradas, uma nova.

**`convidarColaborador`** ([app/(app)/rh/colaboradores/actions-acesso.ts](../../app/(app)/rh/colaboradores/actions-acesso.ts#L133)) passa a aceitar:

```ts
{
  colaborador_id: string;
  email: string;
  role: AppRole;
  escopo: "todas" | "personalizado";
  empresas_escolhidas: Array<{ empresa_id: string; regionais: "all" | string[] }>;
}
```

Fluxo:

1. Validação atual (email, role, gate, user_id vazio) — inalterada.
2. Envia convite + cria membership — inalterado.
3. **Novo:** se `role !== "administrador"`, materializa linhas em `empresa_members` reusando a mesma lógica de `atualizarPermissoes` (`escopo=todas` expande em uma linha `regional_id=null` por empresa ativa do tenant; `personalizado` monta as linhas conforme escolha). Via `createServiceClient()`.
4. Audit event `colaborador.convite_enviado` ganha `metadata.escopo` + `metadata.empresas`.

**`vincularColaboradorAProfileExistente`** aceita os mesmos campos e aplica a mesma materialização, substituindo as linhas vigentes do profile no tenant (`delete + insert`). Audit `colaborador.vinculado_a_usuario` recebe o escopo nos metadados.

**Novo: `atualizarEscopoColaborador`** com assinatura simétrica ao `atualizarPermissoes` do admin, porém com gate `rh.colaboradores.editar`:

```ts
async function atualizarEscopoColaborador(input: {
  colaborador_id: string;
  escopo: "todas" | "personalizado";
  empresas_escolhidas: Array<{ empresa_id: string; regionais: "all" | string[] }>;
}): Promise<Result>
```

Essa é a função chamada pelo botão "Editar acesso a empresas" do Card de Acesso.

**Função interna compartilhada.** Extrair a lógica de `delete + expand + insert` (hoje no corpo de `atualizarPermissoes` em [app/(app)/admin/usuarios/actions.ts](../../app/(app)/admin/usuarios/actions.ts#L528)) para um helper em `lib/auth/empresa-members.ts`:

```ts
export async function substituirEscopoEmpresaDoUsuario(opts: {
  service: SupabaseServiceClient;
  tenantId: string;
  userId: string;
  actorId: string;
  escopo: "todas" | "personalizado";
  entradas: Array<{ empresa_id: string; regionais: "all" | string[] }>;
}): Promise<{ ok: true } | { ok: false; message: string }>
```

Tanto `atualizarPermissoes` (admin) quanto `atualizarEscopoColaborador` + `convidarColaborador` + `vincularColaboradorAProfileExistente` (rh) consomem esse helper. Mantém comportamento idêntico entre as telas e evita drift.

### 3. Inferência do default de escopo

Novo helper `lib/auth/escopo-default-colaborador.ts`:

```ts
export async function inferirEscopoInicialColaborador(opts: {
  service: SupabaseServiceClient;
  tenantId: string;
  colaboradorId: string;
}): Promise<{
  escopo: "todas" | "personalizado";
  empresas: Array<{ empresa_id: string; regionais: "all" | string[] }>;
}>
```

Regra:

1. Busca a alocação **vigente** do colaborador em `colaboradores_alocacoes` (`tenant_id` + `colaborador_id` + `data_inicio <= today` + `(data_fim IS NULL OR data_fim > today)`). Se não houver, retorna `{ escopo: "todas", empresas: [] }`.
2. Para cada `colaboradores_alocacoes_itens` da alocação vigente:
   - Se `usa_rateio_empresa = true` → adiciona `{ empresa_id, regionais: "all" }` (o rateio é padrão da empresa, não escolha específica de regional).
   - Se `usa_rateio_empresa = false`:
     - Se houver linhas em `colaboradores_alocacoes_itens_regionais` para esse item → `{ empresa_id, regionais: [ids] }`.
     - Caso contrário (defensivo, não deve acontecer pela trigger de soma=100, mas se acontecer) → `{ empresa_id, regionais: "all" }`.
3. Retorna `{ escopo: "personalizado", empresas: [...] }`.

Chamado no `page.tsx` da rota `/rh/colaboradores/[id]` (server component) e passado como prop pro `CardAcesso` + `ModalConvidarAcesso`.

### 4. Card de Acesso: botão "Editar acesso a empresas"

`CardAcesso` ([app/(app)/rh/colaboradores/[id]/card-acesso.tsx](../../app/(app)/rh/colaboradores/[id]/card-acesso.tsx)) ganha:

- Prop nova: `escopoAtual: { escopo: "todas" | "personalizado"; empresas: AcessoEmpresa[] } | null` — vindo de `carregarEscopoColaborador` (análogo a `carregarPermissoes` do admin, mas via gate RH).
- Botão "Editar acesso a empresas" só visível no estado `vinculado` **E** `roleAtual !== "administrador"`.
- Botão abre um `ModalEditarEscopoAcesso` novo, que só contém o `AcessoEmpresasEditor` + confirmar/cancelar. Chama `atualizarEscopoColaborador`.

Exibição de resumo opcional no próprio card ("Acesso a 2 empresas" ou "Todas as empresas") — deixar como melhoria incremental, não obrigatório pra fase 1.

### 5. Carregamento no page server component

[app/(app)/rh/colaboradores/[id]/page.tsx] ganha, dentro do `Promise.all` já existente:

- Query `empresas` ativas do tenant.
- Query `regionais` ativas do tenant.
- Chamada a `inferirEscopoInicialColaborador` (para o default do modal de convite).
- Chamada a `carregarEscopoColaborador` (para o estado atual, caso já tenha user_id). Retorna `null` se `user_id IS NULL`.

Passados como props pro `CardAcesso` → `ModalConvidarAcesso` e pro `ModalEditarEscopoAcesso`.

### 6. Auditoria

- `colaborador.convite_enviado` — já existe; adicionar `metadata.escopo` e `metadata.empresas`.
- `colaborador.vinculado_a_usuario` — idem.
- `colaborador.escopo_alterado` — **novo**, disparado por `atualizarEscopoColaborador`. Metadata: `de` (snapshot antes), `para` (snapshot depois), `actor_user_id`. Antes/depois capturado antes do `delete + insert`.

### 7. Admin do tenant

Admin continua com bypass. Confirmar explicitamente:

- `convidarColaborador` com `role="administrador"`: pula a materialização de `empresa_members` (consistente com o `admin/usuarios`).
- `atualizarEscopoColaborador`: se o colaborador alvo tem role `administrador` em `tenant_members`, retorna `{ ok: false, message: "Administradores têm acesso a todas as empresas por padrão." }` (não mexe no banco).
- No `CardAcesso`, o botão "Editar acesso a empresas" fica **visível e desabilitado** quando `roleAtual === "administrador"`, com tooltip "Administradores têm acesso a todas as empresas por padrão." O botão sumir esconderia a decisão e confundiria o RH; desabilitar explica.

### 8. Fluxo de profile existente (substitui com opt-out)

Quando `verificarEstadoEmailNoTenant` devolve `com_profile`, o modal mostra o editor normalmente (já com o escopo escolhido pelo RH ou o default da alocação do colaborador em branco). Ao confirmar com "Vincular", o `vincularColaboradorAProfileExistente` **substitui** o escopo atual do profile no tenant usando `substituirEscopoEmpresaDoUsuario` — mesmo `delete + insert` do admin.

Pra proteger contra zerar permissões legítimas sem intenção, o modal nesse caminho exibe um **banner no topo** (no mesmo bloco âmbar do aviso de email duplicado):

> "O acesso a empresas desse usuário será redefinido para o escolhido abaixo."

E um segundo botão, ao lado de "Vincular":

> "Manter acesso atual"

que chama a mesma action com um flag `preservar_escopo_existente: true`. Nesse caminho, a action pula completamente a chamada a `substituirEscopoEmpresaDoUsuario` e deixa `empresa_members` intacto (só cria a membership e vincula user_id). Audit event recebe `metadata.escopo_preservado = true`.

### 9. Guard-rails na persistência

- **`escopo="personalizado"` com lista vazia** → `substituirEscopoEmpresaDoUsuario` retorna `{ ok: false, message: "Escolha pelo menos uma empresa ou mude para 'todas'." }`. Sem lista significa "colaborador sem nenhuma empresa visível" — estado operacional inviável; é melhor bloquear com mensagem clara do que deixar passar.
- **`escopo="todas"`** → expande em N linhas `regional_id=null` por empresa ativa do tenant, mesmo comportamento de `atualizarPermissoes`. Materializar vs. deixar vazio: materializamos, pra manter paridade com o admin e pra que o estado em `empresa_members` seja sempre auto-descritivo (uma leitura direta da tabela mostra o escopo real, sem precisar inferir pela ausência de linhas).

## Casos de borda

- **Colaborador sem alocação viva** → default "todas". Toast informativo opcional no modal ("Esse colaborador ainda não tem alocação. Mantemos acesso a todas as empresas por default — ajuste se quiser.").
- **Alocação com `usa_rateio_empresa=true` em uma empresa, `false` em outra** → a empresa com `true` entra como `regionais: "all"` e a outra com as regionais explícitas. Perfeitamente suportado pelo editor.
- **RH muda de ideia e marca "todas" depois de ter o default personalizado** → funciona (editor permite voltar ao radio "todas").
- **Profile existente com escopo já configurado** → ver seção 8 acima. Substitui por default, com banner e botão "Manter acesso atual" pra opt-out explícito.
- **Admin tenta mudar role do RH convidado pra administrador depois** → admin tem bypass, as linhas em `empresa_members` ficam lá sem efeito. Aceitável — se rebaixar de novo, voltam a valer. Não precisa limpar.

## O que fica pro builder

- Localização e nome do `ModalEditarEscopoAcesso`: proponho `app/(app)/rh/colaboradores/[id]/modal-editar-escopo.tsx`.
- Estrutura exata do helper `substituirEscopoEmpresaDoUsuario` — assinar e colocar em `lib/auth/empresa-members.ts` ou em `lib/permissoes-server.ts`. Primeira opção parece mais limpa (separar de `permissoes`).
- Testes unitários da função `inferirEscopoInicialColaborador`: 4 cenários (sem alocação, 1 empresa rateio padrão, 1 empresa com regionais explícitas, 2 empresas mistas).

## Fora de escopo desta tarefa

- Mudar RLS de `empresa_members` pra permitir RH escrever direto (seguimos com service client — menor superfície de risco).
- Adicionar coluna "Acesso" na lista `/rh/colaboradores`.
- Herdar automaticamente escopo quando a alocação muda.
- Permitir que o RH veja/edite escopo de colaboradores que ele próprio não pode editar (mesmo gate `rh.colaboradores.editar`).
