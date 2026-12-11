# Adicionar dependente em plano existente

**Status:** proposta
**Data:** 2026-12-10
**Autor:** Antonio + Claude

---

## Intenção e motivação

Hoje um colaborador que já tem um plano ativo não consegue pedir inclusão de
dependente por conta própria. O modal "Solicitar benefício" filtra do catálogo
qualquer plano que ele já tem (`listarBeneficiosDisponiveisParaSolicitacao` em
[lib/queries/beneficios.ts:772](lib/queries/beneficios.ts#L772)), e `solicitacao_beneficio`
não tem semântica de "pedido de adição em vínculo que já existe". O único caminho
atual pra incluir um dependente é o RH fazer SQL direto ou editar pelo módulo de
cadastro de benefícios.

Exemplo real: Antonio tem SulAmerica, quer colocar o filho. Hoje ele precisa
procurar o RH; com essa feature ele mesmo abre a solicitação pelo /perfil e o
RH aprova na mesma fila que já usa pros outros pedidos.

## Objetivos

- Colab abre, pelo /perfil, pedido de adição de dependente num plano em que ele
  já é titular ativo.
- A solicitação cai na mesma fila que o RH já usa, lado a lado com os pedidos
  de plano novo. Aprovação / recusa / cancelamento seguem o mesmo fluxo.
- Quando o plano exige DPS (`beneficios.exige_dps=true`, hoje só SulAmerica),
  cada dependente que entrar no plano preenche sua própria DPS antes do envio.
  Bradesco Dental não exige, pelo flag; passo 3 é pulado.
- Dependentes que o colab já tem cadastrados em `dependentes` (porque entraram
  em outro plano ou foram cadastrados avulsos) podem ser reaproveitados sem
  precisar digitar CPF e data de novo. DPS mesmo assim é preenchida — é vida
  nova neste plano.

## Não-objetivos

- **Não mexer em nenhuma RPC existente.** `aprovar_solicitacao_beneficio` fica
  intocada e continua sendo chamada só pro caminho "novo vínculo".
- **Não mudar o fluxo de sócios.** A tela `/rh/beneficios/socios` é paralela e
  tem outro modelo (`socios_familias` / `socios_beneficiarios`) — fora de
  escopo.
- **Não implementar "remover dependente de plano"** nem "trocar modo de custeio
  de vínculo" por esse fluxo. Só adição.
- **Não migrar as 4 RPCs de custo** (`fn_beneficios_calcular_fechamento`, etc)
  pra um core compartilhado. Foi conversado como dívida técnica mas não entra
  nesta spec.

## Anti-objetivos (o que seria falha mesmo se tecnicamente funcionasse)

- Criar vínculo "duplicado" ou "fantasma" só pra pendurar o dependente. Ia
  disparar o trigger `fn_vinculo_valida_overlap` (acertadamente) e inflar a
  tabela com vínculos que não representam contrato real.
- Fluxo paralelo de solicitação (nova tabela `solicitacao_adicao_dependente`):
  classic stacking — duplicaria modal, tela de RH, auditoria, policies.
  Descartado explicitamente (ver "Abordagens consideradas").
- Deixar a aprovação do RH chamar RPC só quando dá, e silenciosamente pular
  quando não dá. A ramificação é explícita no server action.

## Restrições

- CLAUDE.md:
  - Toda tabela operacional com `tenant_id`, RLS planejada, auditoria em
    mutações críticas.
  - Migrations versionadas em `supabase/migrations/`, aplicadas pelo MCP,
    commitadas junto do código que depende delas.
  - Mudança destrutiva pede confirmação; esta é 100% aditiva.
  - Nada de dado pessoal real em código, teste, fixture ou commit.
- Decisão do usuário nesta conversa: **não mexer em RPCs**.
- Reaproveitar a UI atual do modal de solicitação (passos 2 e 3), não
  reimplementar.
- `exige_dps` fica como está no catálogo — hoje SulAmerica=`true`, Bradesco
  Dental=`false`.

## Abordagens consideradas

### A. Estender `solicitacao_beneficio` com `tipo` + `colaborador_beneficio_id`, server action TS pra aprovar adição *(escolhida)*

- Adiciona 2 colunas aditivas em `solicitacao_beneficio`.
- `aprovar_solicitacao_beneficio` continua intocada.
- Server action `aprovarSolicitacaoBeneficio` (TS) ramifica: `novo_vinculo`
  → chama RPC (comportamento atual); `adicionar_dependente` → faz os INSERTs
  em TS.
- Reaproveita 100% dos passos 2 e 3 do modal existente (extraindo em
  componentes compartilhados).

**Trade-off:** aprovação fica dividida entre RPC (um ramo) e TS (outro ramo).
Isso é aceitável porque o ramo TS é pequeno — só INSERT de dependentes em
tabelas filhas, sem recalcular custo nem gerar avulsas.

### B. Tabela paralela `solicitacao_adicao_dependente`

- Isolamento total: nova tabela, novas policies, nova action.
- Duplica a tela do RH (duas listagens pra consolidar), duplica o modal do
  colab, duplica auditoria.
- É exatamente o padrão de empilhamento criticado na conversa sobre as RPCs.

**Descartada.**

### C. Modificar a RPC `aprovar_solicitacao_beneficio` pra ramificar por tipo

- Logica de aprovação centralizada em plpgsql.
- Mas o usuário pediu explicitamente pra não mexer em RPCs nesta rodada.

**Descartada por restrição do usuário.**

## Design

### 1. Banco — migration aditiva

Arquivo novo em `supabase/migrations/` (prefixo cronológico atual):

```sql
-- 1. Nova coluna tipo (default 'novo_vinculo' pra preservar linhas antigas)
alter table solicitacao_beneficio
  add column tipo text not null default 'novo_vinculo'
    check (tipo in ('novo_vinculo', 'adicionar_dependente'));

-- 2. Vínculo-alvo, obrigatório quando tipo = 'adicionar_dependente'
alter table solicitacao_beneficio
  add column colaborador_beneficio_id uuid
    references colaborador_beneficio(id);

-- 3. Coerência tipo × vínculo-alvo
alter table solicitacao_beneficio
  add constraint sb_tipo_coerencia check (
    (tipo = 'novo_vinculo' and colaborador_beneficio_id is null)
    or
    (tipo = 'adicionar_dependente' and colaborador_beneficio_id is not null)
  );

-- 4. Índice pra lookup "quais solicitações pendentes afetam este vínculo"
create index idx_sb_colaborador_beneficio_id
  on solicitacao_beneficio(colaborador_beneficio_id)
  where colaborador_beneficio_id is not null;
```

- Não mexe em RLS das tabelas afetadas — as policies atuais já filtram por
  tenant + `is_colaborador_proprio` e continuam corretas (a coluna nova não
  afeta a lógica delas).
- Linhas históricas (`tipo` ausente) assumem `novo_vinculo` pelo default.
- `colaborador_beneficio_id` referencia `colaborador_beneficio` **sem CASCADE**
  (default `NO ACTION`). Isso é intencional: se alguém tentar deletar um
  vínculo que ainda tem solicitação de adição de dep pendente, falha —
  força decidir o que fazer com a solicitação antes.

### 2. Tipos em `lib/types.ts`

Novo enum `SolicitacaoBeneficioTipo = 'novo_vinculo' | 'adicionar_dependente'`.
Adicionar `tipo` e `colaborador_beneficio_id` na interface
`SolicitacaoBeneficio` (e suas variantes `SolicitacaoBeneficioDetalhe`,
`SolicitacaoBeneficioLista` conforme aparecem no projeto).

### 3. UI — `/perfil` card de Benefícios

**No `LinhaVinculo`** (componente interno em
[app/(app)/perfil/card-beneficios.tsx](app/(app)/perfil/card-beneficios.tsx)):

- Nova prop `onAdicionarDep: () => void`
- Botão pequeno à direita da linha, texto "+ Dep" ou ícone `UserPlus` com
  tooltip "Adicionar dependente"
- Estilo: outlined sutil, mesmo tom neutro, hover vermelho (padrão California)
- Critério de aparição: hoje `resumo.vinculos` só lista vínculos ativos
  (`data_fim is null`) do próprio colaborador, então o botão **sempre** aparece
  nas linhas renderizadas. Não precisa flag extra.

**Pré-requisito:** `VinculoResumo` hoje só tem `beneficio_nome`, `beneficio_tipo`,
`modo_custeio`, `qtde_dependentes_no_plano`. Precisa ganhar `id`
(do `colaborador_beneficio`), `beneficio_id`, `beneficio_operadora` e
`exige_dps` pra alimentar o modal. Expansão correlata em
`resumoBeneficiosDoColaborador` em [lib/queries/beneficios.ts](lib/queries/beneficios.ts)
— a função já lê `colaborador_beneficio` + `beneficios`, só precisa colocar os
campos no return. É mudança aditiva, não quebra consumidor atual.

**Novo componente `AdicionarDependenteModal`** em
`app/(app)/perfil/adicionar-dependente-modal.tsx`:

- Props: `open`, `onClose`, `vinculo` (contendo `id, beneficio_id, beneficio_nome, beneficio_tipo, exige_dps`),
  `dependentesExistentes` (filtrados: só os que NÃO estão no vínculo-alvo
  ainda), `colaboradorNome`, `colaboradorId`.
- 2 passos (ou 1 se `exige_dps=false`):
  - **Passo 1: Dependentes** — reusa `<PassoDependentes>` compartilhado.
    Obriga seleção de pelo menos 1 dep (existente ou novo). Não oferece
    "Só titular" porque nesse fluxo a seleção de dep é o motivo.
  - **Passo 2: Saúde (DPS)** — reusa `<PassoDps>` compartilhado. Lista só
    os dependentes selecionados (titular não entra). Mesma UX do redesenho
    anterior (25 perguntas sempre visíveis, default NÃO, contador no topo).
- Rodapé: Cancelar / Voltar / Próximo / Enviar — igual ao modal de nova
  solicitação.
- `useRascunhoDps({ beneficioId: vinculo.beneficio_id, colaboradorId })` já
  serve — chave do rascunho não conflita com uma solicitação de plano novo
  do mesmo plano porque na prática elas não coexistem (se já tem plano, não
  pede plano novo).

**Refatoração necessária:** extrair `Passo2` e `Passo3` + `FormNovoDependente`
do arquivo [solicitar-beneficio-modal.tsx](app/(app)/perfil/solicitar-beneficio-modal.tsx)
pra:
- `app/(app)/perfil/_passos-solicitacao/passo-dependentes.tsx`
- `app/(app)/perfil/_passos-solicitacao/passo-dps.tsx`

O modal antigo continua chamando esses componentes (zero regressão), e o
novo modal usa os mesmos.

### 4. Server action `solicitarAdicaoDependente`

Novo arquivo ou adição em
[app/(app)/rh/beneficios/solicitacoes/actions.ts](app/(app)/rh/beneficios/solicitacoes/actions.ts):

**Schema (Zod):**
```ts
{
  colaborador_beneficio_id: uuid,
  dependentes: array( // mesma shape do solicitar atual
    { dependente_id: uuid } | { nome, cpf, data_nascimento, parentesco }
  ).min(1),
  dps?: array(DpsPessoaPayload) // obrigatória se vínculo.exige_dps
}
```

**Validações no servidor:**
1. Resolve `colaborador_id` do session.
2. Carrega o vínculo-alvo (`colaborador_beneficio`) via SELECT: existe, mesmo
   tenant, `colaborador_id` bate, `data_fim IS NULL` (ativo).
3. Carrega o benefício (`beneficios`) via SELECT pra pegar `exige_dps`.
4. Se `exige_dps=true`: DPS obrigatória, cardinalidade bate com
   `dependentes.length` (titular NÃO entra), valida mesmas regras do
   `solicitarBeneficio` (respostas S têm detalhe, etc).
5. Dependentes novos: valida CPF duplicado dentro do tenant (igual ao fluxo
   existente).
6. Dependentes existentes: confere que `dependente.colaborador_id` bate com o
   solicitante E que o dep ainda não está em
   `colaborador_beneficio_dependente` desse vínculo (evita duplicata).

**Persistência (3 INSERTs sequenciais, mesmo padrão do `solicitarBeneficio`):**
- `solicitacao_beneficio_dependente.dependente_id` é nullable e `nome/cpf/data_nascimento/parentesco`
  também são (confirmado via MCP). A mesma linha aceita "dep existente" (só
  `dependente_id`) ou "dep novo" (dados inline + `dependente_id=null`). Sem
  mudança de schema necessária.
- INSERT em `solicitacao_beneficio` com `tipo='adicionar_dependente'`,
  `colaborador_beneficio_id` setado, `beneficio_id` preenchido com o do
  vínculo (pra listagem do RH ficar consistente), `status='pendente'`.
- INSERT em `solicitacao_beneficio_dependente` (linhas iguais ao fluxo
  existente).
- INSERT em `solicitacao_beneficio_dps_pessoa` se houver DPS. Sem linha do
  titular — só deps. `sbd_index` mapeia pra `sbdIds[i]` na ordem (mesmo
  padrão do `solicitarBeneficio`).
- `logAuditEvent('beneficio_solicitacao.criada', { tipo: 'adicionar_dependente', vinculo_id, ... })`.
  **Reutiliza a mesma AuditAction** — a distinção fica no metadata.
- `revalidatePath("/perfil")` e `revalidatePath("/rh/beneficios")`.

### 5. Aprovação — server action `aprovarSolicitacaoBeneficio` (edit)

Hoje a action lê a solicitação, chama a RPC, loga auditoria.

**Mudança:** antes de chamar a RPC, lê `solicitacao.tipo`. Ramifica:

**Ramo A — `tipo = 'novo_vinculo'` (comportamento atual, sem mudança):**
- Chama `aprovar_solicitacao_beneficio` RPC exatamente como hoje.
- Log de audit `beneficio_solicitacao.aprovada`.

**Ramo B — `tipo = 'adicionar_dependente'` (lógica nova em TS):**
- `modoCusteio` e `dataInicio` não fazem sentido — vínculo-alvo já tem modo
  e já vigora. O form do RH esconde esses campos quando
  `tipo='adicionar_dependente'` (ver item 6). Action aceita mesma assinatura
  mas ignora esses dois params no ramo B.
- `observacaoRh` **continua valendo** — grava normalmente em
  `solicitacao_beneficio.observacao_rh`.
- Carrega `solicitacao_beneficio_dependente` com `select("*")`.
- Pra cada linha SBD **com `dependente_id=null`** (dep novo): INSERT em
  `dependentes` (tenant, colaborador, nome, cpf, data_nasc, parentesco,
  `ativo=true`). Captura o id gerado.
- Pra cada linha SBD **com `dependente_id` set** (dep existente): usa o id
  direto. Verifica que o dep ainda pertence ao mesmo colaborador (defensivo).
- INSERT em `colaborador_beneficio_dependente`: 1 linha por dep, apontando
  pro `colaborador_beneficio_id` da solicitação, com
  `data_inicio = current_date` (mesmo padrão da RPC existente pra deps de
  vínculo novo — a vigência começa na data da aprovação).
- UPDATE `solicitacao_beneficio` SET `status='aprovada'`, `resolvido_em=now()`,
  `resolvido_por=session.profile.id`, `observacao_rh=observacaoRh`.
- `logAuditEvent('beneficio_solicitacao.aprovada', { tipo: 'adicionar_dependente', vinculo_id, qtde_deps })`.
- `revalidatePath` nas mesmas rotas.

**Recuperação de falha parcial (idempotência):** se o 2º INSERT em
`colaborador_beneficio_dependente` falhar depois do 1º criar `dependentes`,
a solicitação fica `pendente` (não escreve `aprovada` até o fim bem-sucedido).
Reaprovar re-roda a action — o ramo B começa detectando, pra cada linha SBD
com `dependente_id=null`, se já existe um `dependentes` row do mesmo
colaborador com o CPF daquela linha. Se existe, reusa o id em vez de criar
novo. O UNIQUE `uniq_cbd_ativo` sobre `(colaborador_beneficio_id, dependente_id)
where data_fim is null` (verificado em `20261006000001:229`) protege contra
duplicata final. Isso torna a aprovação idempotente sem precisar transação
plpgsql.

### 6. Tela `/rh/beneficios/solicitacoes`

**Recusa e cancelamento:** reusam as actions existentes sem mudança. Elas
tocam só `solicitacao_beneficio.status` e não mexem em
`colaborador_beneficio_dependente`, então são agnósticas de `tipo`.

**Listagem:**
- Chip de tipo ao lado do nome do benefício: "Novo plano" (azul claro, padrão)
  / "Adicionar dependente" (roxo claro, novo).
- Quando `tipo='adicionar_dependente'`, o nome do benefício é renderizado
  igual (via `beneficio_id` da linha, que agora também vem preenchido pro
  ramo B).

**Modal de detalhe (`modal-detalhe-solicitacao-beneficio.tsx`):**
- Se `tipo='novo_vinculo'`: UI atual intacta (plano, dependentes, DPS, form
  de aprovação com `modo_custeio` + `data_inicio`).
- Se `tipo='adicionar_dependente'`:
  - Topo mostra "Adicionar dependente em: **[Plano X]** (ativo desde dd/mm/aaaa, modo Y)".
  - Lista os dependentes a incluir (sem modo_custeio, sem data_inicio).
  - Form de aprovação: só botão "Aprovar" / "Recusar" + textarea de observação.
  - Mensagem curta do que vai acontecer: "Ao aprovar, N dependentes serão
    incluídos no plano X e aparecerão na próxima competência."

### 7. Auditoria

Reusa as AuditActions existentes:
- `beneficio_solicitacao.criada` — metadata ganha `tipo` e
  `colaborador_beneficio_id` quando aplicável.
- `beneficio_solicitacao.aprovada` — idem.
- `beneficio_solicitacao.recusada` / `cancelada` — idem.

**Nenhuma AuditAction nova.** A distinção fica no payload `metadata`. Isso
mantém o enum limpo e as queries de auditoria ("quantas aprovações saíram
hoje") funcionam sem agrupar dois eventos.

### 8. Query pra UI

`listarDependentesDoColaborador` já existe (retorna `DependenteComPlanos[]`
com `planos_incluidos` por dep). O novo modal filtra:
`dependentesExistentes.filter(d => !d.planos_incluidos.some(p => p.vinculo_id === vinculo.id))`.

Dep já no vínculo não aparece na lista, evitando duplicata.

## O que fica pro builder (menor escala)

- Texto exato do chip de tipo na listagem RH ("Adicionar dependente" vs
  "Inclusão de dependente"). Builder escolhe o mais natural em pt-BR.
- Cor exata do chip novo (sugestão: `bg-violet-100 text-violet-800` ou
  `bg-indigo-100 text-indigo-800`).
- Ícone do botão "+ Dep" na `LinhaVinculo`: `UserPlus` do lucide é o natural,
  mas builder pode usar `Plus` simples se ficar mais limpo no tamanho.
- Posicionamento exato do botão na linha — pode ser à direita absoluto ou
  logo após o `MODO_LABEL`. Builder escolhe pelo encaixe visual.
- Mensagem exata do confirm no modal de aprovação ramo B.
- Se `use-rascunho-dps` deve limpar o rascunho ao enviar (análogo ao
  `rascunho.limpar()` do fluxo atual) — builder segue o padrão.

## Riscos conhecidos

- **Dep órfão em caso de falha no segundo INSERT da aprovação TS.** Mitigação:
  idempotência descrita no § 5 (reaprovar detecta dep já criado por CPF e
  reusa). Risco efetivo baixo porque RLS já foi validada e dep "existe mas
  sem plano" é estado reversível.
- **Interação com fechamento mensal:** se o RH aprova no dia 05 mas o
  fechamento de benefícios do mês já foi feito no dia 02, o dep só aparece
  no fechamento seguinte. Comportamento correto (consistente com o que
  acontece hoje em qualquer mudança após fechamento).
- **Colaborador e RH criam duas solicitações paralelas no mesmo vínculo:** o
  schema não impede 2 solicitações pendentes. Se ambas aprovarem, o UNIQUE
  `uniq_cbd_ativo` sobre `(colaborador_beneficio_id, dependente_id) where
  data_fim is null` em `colaborador_beneficio_dependente` (confirmado em
  migration `20261006000001:229`) bloqueia a duplicata final no banco. A
  segunda aprovação retorna erro ao RH, sem efeito colateral.

## Plano de execução (resumo — vai para o plan)

1. Migration aditiva (tipo + colaborador_beneficio_id + check + índice)
2. Tipos em `lib/types.ts`
3. Extrair `PassoDependentes` e `PassoDps` em componentes compartilhados
4. Novo modal `AdicionarDependenteModal`
5. Novo server action `solicitarAdicaoDependente`
6. Botão "+ Dep" em `LinhaVinculo` + wiring no `CardBeneficios`
7. Edit em `aprovarSolicitacaoBeneficio` action (ramo B)
8. Edit em `modal-detalhe-solicitacao-beneficio` (view ramo B)
9. Chip de tipo na listagem RH
10. Teste manual end-to-end nos 4 casos:
    - SulAmerica + dep novo + DPS
    - SulAmerica + dep existente + DPS
    - Bradesco Dental + dep novo (sem DPS)
    - Bradesco Dental + dep existente (sem DPS)
