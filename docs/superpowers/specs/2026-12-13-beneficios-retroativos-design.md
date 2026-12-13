# Benefícios: lançamento de retroativos a descontar do colaborador

**Data:** 2026-12-13
**Status:** aguardando aprovação
**Módulo:** RH → Benefícios
**Pré-requisitos de leitura:** [docs/modulos/rh/15-visao-integrada-do-fluxo.md](../../modulos/rh/15-visao-integrada-do-fluxo.md), [docs/modulos/rh/54-beneficios-integracao-folha.md](../../modulos/rh/54-beneficios-integracao-folha.md), [docs/decisions/174-beneficios-integracao-folha-e-dre.md](../../decisions/174-beneficios-integracao-folha-e-dre.md)

---

## 1. Intent e o porquê

Hoje, quando a fatura da Bradesco (e eventualmente da SulAmérica) chega com cobranças retroativas — típico cenário: um dependente entrou em agosto, a operadora só repercutiu a cobrança agora em dezembro — o módulo de Benefícios não tem onde registrar essa retroação. O catálogo e os vínculos descrevem só a mensalidade vigente; o fechamento mensal (`beneficio_fechamento_linha`) é um snapshot da mensalidade do mês, não uma soma de retros.

O único caminho hoje é a Kika abrir o drawer da linha de folha PJ e usar `folhas_pagamento_ajustes` (tipo `desconto`, descrição livre). Isso:

- **Não deixa histórico consultável.** "Quais retroativos aconteceram em 2026?", "Esse colaborador teve retro de Bradesco este ano?" vira query cruzada em texto livre.
- **Desvia o valor na DRE.** Ajuste genérico não entra em `folhas_pagamento.desconto_beneficios` → sai do radar da `vw_dre_despesa_pessoal_ajustada_mensal`. Perde o tratamento de "repasse" do [ADR 174](../../decisions/174-beneficios-integracao-folha-e-dre.md): o valor vai pra Despesa com Pessoal em vez de servir como abatimento da parte colaborador que infla Benefícios.
- **Não respeita o split por vínculo.** Em híbridos com `desconto_titular_em=clt` e `desconto_deps_em=pj`, a Kika precisa decidir sozinha de onde desconta. Erra, e o colaborador paga duas vezes ou nenhuma.
- **Perde a `competencia_origem`.** A descrição vira "Retro Bradesco ref. ago/26" se a Kika lembrar; não é dado estruturado, não vai pra relatório.

Este design introduz **entidade própria pra retroativo de benefício**, lançada no módulo de Benefícios, consumida pelo mesmo caminho da mensalidade (soma em `fn_beneficios_custo_mensal` → cai em `desconto_beneficios` da linha PJ → DRE correta via view existente → respeita os dois eixos de desconto do vínculo).

## 2. Goals

- RH registra um retroativo por colaborador+vínculo+competência_origem, pra ser cobrado numa competência_cobranca específica.
- O valor entra automaticamente no `desconto_beneficios` da linha PJ da competência_cobranca, via `fn_beneficios_custo_mensal`.
- Respeita `desconto_titular_em` e `desconto_deps_em` do vínculo (igual mensalidade).
- Tela de histórico consultável em `/rh/beneficios` (aba nova "Retroativos") + seção na página do colaborador.
- DRE de Pessoal/Benefícios continua correta sem mudança na view (`vw_dre_despesa_pessoal_ajustada_mensal` já trata `desconto_beneficios` como repasse).
- Audit trail de lançamento/edição/exclusão.
- Não quebra o invariante "snapshot `beneficio_fechamento_linha` = foto imutável da mensalidade do mês" (retro vive fora do snapshot).

## 3. Non-goals (ficam pra outra fase)

- **Lançamento em lote por operadora** (ex.: "aplicar reajuste retroativo de R$ X pra todos os vínculos SulAmérica"). Sempre colaborador individual (confirmado em brainstorm).
- **Detalhamento por dependente específico** (`colaborador_beneficio_dependente_id` no retroativo). A granularidade é o vínculo; se um dia precisar, adiciona coluna opcional sem migrar.
- **Fluxo de aprovação** antes do retroativo ir pra folha. Lançou → desconta na próxima ressincronização, igual mensalidade.
- **Notificação ao colaborador.** O colaborador vê o desconto no espelho da folha; não há aviso separado "você vai ter retroativo tal dia".
- **Casamento automático com fatura importada da operadora.** O RH digita o valor; validar contra fatura é outra fase.
- **Fluxo pro lado CLT** (via contabilidade externa). Retroativo que o colaborador tem no lado CLT é responsabilidade da contabilidade — ela importa com o valor já descontado no PDF.

## 4. Anti-goals (seria falha mesmo se tecnicamente funcionar)

- **Entrar no `beneficio_fechamento_linha`.** O snapshot é "o que a operadora deveria cobrar da empresa neste mês"; misturar retro quebra a auditoria da fatura.
- **Criar mais uma avulsa de operadora automática.** O envio da folha PJ parou de criar avulsas de SulAmérica/Bradesco em 2026-12-03 ([changelog](../../modulos/rh/15-visao-integrada-do-fluxo.md#changelog-de-design)). A avulsa é 100% manual pelo Financeiro quando a fatura real chega — e já incluiria o retro da operadora naturalmente. Nada a fazer do lado contas a pagar.
- **Mexer em linha PJ fora de rascunho.** Reabrir folha enviada por causa de retroativo é churn; se já enviou, retro vai pra próxima competência.
- **Recalcular retros em `ressincronizar_salarios_pj` de forma que apague um retro já cobrado.** Retro cobrado (linha saiu de rascunho) é imutável como a folha.

## 5. Constraints (o que a base de hoje impõe)

- **`folhas_pagamento.desconto_beneficios`** é hoje "soma dos descontos de benefícios da linha PJ". Qualquer caminho que queira cair na DRE correta pelo [ADR 174](../../decisions/174-beneficios-integracao-folha-e-dre.md) **tem** que passar por ele.
- **`fn_beneficios_custo_mensal(ano, mes, colaborador_id)`** é a única fonte de "quanto desconta de benefícios na folha PJ" — chamada por `aplicar_fechamento_beneficios` (criação da linha) e `ressincronizar_salarios_pj` (atualização de rascunho). Retro tem que entrar aí.
- **`aplicar_fechamento_beneficios` é idempotente** ([migration 20261203200001](../../../supabase/migrations/20261203200001_aplicar_fechamento_beneficios_idempotente.sql)) e **só mexe em rascunho** ([migration 20261128200001](../../../supabase/migrations/20261128200001_beneficios_aplicar_desaplicar_por_rascunho.sql)). Retro herda essas regras.
- **`ressincronizar_salarios_pj` só toca rascunho** e preserva `folhas_pagamento_ajustes` ([migration 20261202970001](../../../supabase/migrations/20261202970001_ressincronizar_pj_respeita_ajustes.sql)). Retro deve ter o mesmo contrato: cobrado numa linha que saiu de rascunho = imutável.
- **PII:** retroativo é dado sensível (nome do colaborador + valor). RLS idêntica a `folhas_pagamento_ajustes`: SELECT/INSERT/UPDATE/DELETE pra `admin + rh + financeiro`, nada pra `anon`, nada pro colaborador. ([memoria feedback_rls_dados_pessoais])
- **Tenant:** `tenant_id` obrigatório; multi-tenant real (Agência California + Sandbox).
- **Toda tabela operacional:** FK pra `colaboradores` + `colaborador_beneficio` com `on delete restrict` (apagar vínculo com retro pendente é erro, não cascade silencioso).

## 6. Approaches

Três formas foram consideradas no brainstorm (13/12). Resumo abaixo pra registro; a escolha é A.

### A — Entidade nova `beneficio_retroativos` (ESCOLHIDA)

Tabela própria. Tela nova em `/rh/beneficios` (aba "Retroativos") + seção na página do colaborador. `fn_beneficios_custo_mensal` passa a somar `mensalidade + retros pendentes daquela competência_cobranca`. Cai em `desconto_beneficios` → DRE correta → split por vínculo funciona de graça.

- **Prós:** histórico limpo e consultável, rastreabilidade por `competencia_origem`, DRE 100% correta sem alterar a view, respeita os 2 eixos de desconto do vínculo sem código adicional, snapshot do fechamento permanece imutável, audit nativo.
- **Contras:** tabela nova + 1 fn alterada + UI própria (aba + lista + modal + seção no colab) + testes.

### B — Reusar `folhas_pagamento_ajustes` com `colaborador_beneficio_id` + `competencia_origem`

Adiciona colunas opcionais no `folhas_pagamento_ajustes`. Cadastro pelo drawer da linha de folha (como é hoje) ou atalho em `/rh/beneficios`. A view DRE aprende a desviar: ajuste com `colaborador_beneficio_id` conta como Benefícios, resto como Pessoal.

- **Prós:** reusa tabela e drawer que a Kika já conhece, 1 migration pequena.
- **Contras:** histórico fica diluído em N linhas de folha ("todos retros da Bradesco em 2026?" vira query cruzada), mistura conceitualmente dois tipos de ajuste, UI do drawer fica mais complexa, DRE precisa aprender lógica condicional (risco de regressão).

### C — Campo "valor extra na próxima" no `colaborador_beneficio`

Grava no próprio vínculo um valor pendente pra cobrar no próximo fechamento.

- **Descartada:** polui o modelo do vínculo (que é "o que está vigente"), não suporta múltiplos retros de operadoras diferentes esperando ao mesmo tempo sem virar lista aninhada, perde a `competencia_origem`, complica o fluxo de rescisão (o que fazer com o pendente se o colab for desligado?).

**Decisão:** A, por duas razões: (1) rastreabilidade com `competencia_origem` é o pedido original do usuário; só entidade própria modela isso de primeira. (2) A DRE do [ADR 174](../../decisions/174-beneficios-integracao-folha-e-dre.md) é frágil — já quebrou — e qualquer solução que exija mexer na view traz risco maior que uma tabela aditiva.

## 7. Como fica (a implementação)

### 7.1 Modelo de dados

**Nova tabela `beneficio_retroativos`:**

```sql
create table public.beneficio_retroativos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  colaborador_id uuid not null references public.colaboradores(id) on delete restrict,
  colaborador_beneficio_id uuid not null references public.colaborador_beneficio(id) on delete restrict,
  competencia_origem_ano int not null,
  competencia_origem_mes int not null check (competencia_origem_mes between 1 and 12),
  competencia_cobranca_ano int not null,
  competencia_cobranca_mes int not null check (competencia_cobranca_mes between 1 and 12),
  valor numeric(14,2) not null check (valor > 0),
  motivo text not null check (length(btrim(motivo)) > 0),
  -- rastreamento do efeito na folha
  cobrado_em_folha_id uuid references public.folhas_pagamento(id) on delete set null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  -- integridade semântica: origem não pode ser depois da cobrança
  constraint retroativo_origem_antes_cobranca check (
    (competencia_origem_ano * 100 + competencia_origem_mes) <=
    (competencia_cobranca_ano * 100 + competencia_cobranca_mes)
  )
);

create index retroativos_tenant_cobranca_idx
  on public.beneficio_retroativos
  (tenant_id, competencia_cobranca_ano, competencia_cobranca_mes);

create index retroativos_colaborador_idx
  on public.beneficio_retroativos (colaborador_id, tenant_id);

create index retroativos_vinculo_idx
  on public.beneficio_retroativos (colaborador_beneficio_id);

create index retroativos_cobrado_em_folha_idx
  on public.beneficio_retroativos (cobrado_em_folha_id)
  where cobrado_em_folha_id is not null;
```

**Comentários explicativos** (`comment on column`) em todas as colunas não-óbvias.

**RLS idêntica a `folhas_pagamento_ajustes`:**
- SELECT/INSERT/UPDATE/DELETE para `is_tenant_admin(tenant_id) OR is_tenant_rh(tenant_id) OR is_tenant_financeiro(tenant_id)`.
- Nenhum acesso pra `anon`.
- Colaborador **não** vê seus retros antes de aparecerem na folha (dado sensível entre RH e Financeiro).

**GRANT:**
```sql
grant select, insert, update, delete on public.beneficio_retroativos to authenticated;
```

### 7.2 Como entra na folha

**Alteração em `fn_beneficios_custo_mensal(p_ano, p_mes, p_colaborador_id)`**: retorno ganha **3 colunas separadas**, não 1 somada (crítico pra não contaminar o snapshot):

- `valor_colaborador_folha_pj_mensalidade` — o que já era `valor_colaborador_folha_pj` (só mensalidade do mês).
- `valor_colaborador_folha_pj_retro` — soma de retros pendentes dessa competência.
- `valor_colaborador_folha_pj_total` — soma das duas (campo de conveniência).

Consumers migram: `aplicar_fechamento_beneficios` grava **só `_mensalidade`** em `beneficio_fechamento_linha` (preserva o invariante do snapshot = foto da mensalidade) e **`_total`** em `folhas_pagamento.desconto_beneficios`. `ressincronizar_salarios_pj` grava `_total` em `desconto_beneficios`. O drawer da folha PJ lê as 3 colunas separadas pra fazer o breakdown.

CTE nova dentro da função (independente do filtro de vigência do vínculo, pra não perder retro de vínculo encerrado):

```sql
-- CTE nova: ignora data_fim do vinculo. O retro cobra do colab,
-- não do "vinculo vigente" — vinculo pode estar encerrado em dez/26
-- mas o retro ref. ago/26 continua devido.
retros_pendentes as (
  select
    r.colaborador_beneficio_id as vinculo_id,
    sum(r.valor) as valor_retro
  from public.beneficio_retroativos r
  join public.colaborador_beneficio cb on cb.id = r.colaborador_beneficio_id
  where r.colaborador_id = p_colaborador_id
    and r.competencia_cobranca_ano = p_ano
    and r.competencia_cobranca_mes = p_mes
    and r.cobrado_em_folha_id is null
    -- Split-aware: retro só cai no PJ se algum eixo for pj
    and (cb.desconto_titular_em = 'pj' or cb.desconto_deps_em = 'pj')
  group by r.colaborador_beneficio_id
)
```

**Casos de split:**
- `titular=pj, deps=pj` → retro cai na folha PJ.
- `titular=clt, deps=clt` → retro **não entra** na folha PJ. UI avisa no lançamento; o retro fica como pendente eterno (ou RH cancela pelo UI depois de resolver fora). `aplicar_fechamento_beneficios` nunca vai marcá-lo como cobrado.
- `titular=clt, deps=pj` ou `titular=pj, deps=clt` → retro cai na folha PJ (lado que tem `pj` paga). Regra conservadora: sempre que há algum lado em `pj`, retro vai pra PJ. Se algum caso real precisar de escolha explícita, revisita.

**Decisão aqui:** o retro herda a regra de split do vínculo. Se o vínculo é split (titular CLT + deps PJ), o retro é desconto genérico do vínculo (não sabemos se é "parte titular" ou "parte deps"), então cai onde tem `pj` em qualquer eixo. Casos possíveis:
- `titular=pj, deps=pj` → retro cai na folha PJ.
- `titular=clt, deps=clt` → retro **não entra** na folha PJ do sistema. UI avisa que esse retro não será cobrado automaticamente; RH deve tratar fora do sistema (encaminhar pra contabilidade).
- `titular=clt, deps=pj` ou `titular=pj, deps=clt` → retro cai na folha PJ (lado que tem `pj` paga).

A regra do split é conservadora: sempre que há **algum lado em pj**, o retro vai pra PJ. Alternativa era deixar RH escolher no lançamento — descartado por complexidade; se em algum caso real precisar escolher, revisita.

### 7.3 Marcação de "retro cobrado" e idempotência

Hoje `aplicar_fechamento_beneficios` e `ressincronizar_salarios_pj` consomem `fn_beneficios_custo_mensal` e atualizam `folhas_pagamento.desconto_beneficios`. Precisam, além disso, **marcar os retros como cobrados**:

- Em `aplicar_fechamento_beneficios` (criação): depois do UPDATE do `desconto_beneficios`, roda `UPDATE beneficio_retroativos SET cobrado_em_folha_id = fp.id WHERE colaborador_id = fp.colaborador_id AND competencia_cobranca = (fp.ano, fp.mes) AND cobrado_em_folha_id IS NULL`.
- Em `ressincronizar_salarios_pj` (atualização): mesma lógica.

**Idempotência de "Atualizar folha PJ".** A CTE de retros na `fn_beneficios_custo_mensal` filtra `cobrado_em_folha_id IS NULL`, mas depois do primeiro apply esse campo passa a ter valor — na segunda chamada, o retro sumiria do cálculo e `desconto_beneficios` cairia. Solução: a CTE de retros precisa receber contexto da linha atual e filtrar `cobrado_em_folha_id IS NULL OR cobrado_em_folha_id = linha_atual`. Como a função hoje não sabe "qual folha é essa", é mais limpo marcar `cobrado_em_folha_id` **no mesmo UPDATE** que grava `desconto_beneficios`, e depois rodar a função de novo não é problema — mas se roda, filtra por "ainda NULL" (vai somar 0) e aí o salario_base calculado sem retro daria errado. **Decisão real:** a soma do retro sai separada da chamada à `fn_beneficios_custo_mensal`:

1. `ressincronizar_salarios_pj` / `aplicar_fechamento_beneficios` chama a `fn_beneficios_custo_mensal` → recebe `_mensalidade` + `_retro` (o retro só tem valor se ainda não foi marcado como cobrado nessa execução).
2. Lê **separadamente** `SELECT sum(valor) FROM beneficio_retroativos WHERE cobrado_em_folha_id = fp.id` — retros já marcados nessa linha.
3. `desconto_beneficios = mensalidade + retro_novo + retro_ja_marcado_nessa_linha`.
4. UPDATE marca `cobrado_em_folha_id = fp.id` nos retros novos.

Assim a segunda chamada de "Atualizar folha PJ" encontra `retro_novo = 0` + `retro_ja_marcado = X` e devolve o mesmo total. Idempotente.

**Trigger para integridade:** quando uma linha de folha PJ sai de rascunho/pendente_correcao (status muda pra `enviada`/`aprovada`/`paga`/`cancelada_rescisao`), os retros `cobrado_em_folha_id = essa_linha` ficam **imutáveis**. Trigger `trg_retroativo_bloqueia_edit_se_folha_consolidada` em `beneficio_retroativos`:

```sql
create or replace function public.fn_retroativo_bloqueia_edit_se_folha_consolidada()
returns trigger language plpgsql as $$
declare
  v_status public.folha_linha_status;
begin
  if (TG_OP = 'UPDATE' or TG_OP = 'DELETE') and OLD.cobrado_em_folha_id is not null then
    select status into v_status
      from public.folhas_pagamento
     where id = OLD.cobrado_em_folha_id;
    -- permite edit/delete enquanto a folha está editável (RH ou Financeiro-reprovou)
    if v_status is not null and v_status not in ('rascunho','pendente_correcao') then
      raise exception 'retroativo_imutavel_folha_% (retro ja cobrado em folha % que esta % — Financeiro precisa reprovar primeiro)',
        v_status, OLD.cobrado_em_folha_id, v_status;
    end if;
  end if;
  return coalesce(NEW, OLD);
end;
$$;
```

**Reversão por rescisão.** `ressincronizar_salarios_pj` ganhou (migration 20261203995001) o Passo 0 que cancela linhas rascunho por rescisão (`status='cancelada_rescisao'`). Nesse mesmo bloco, ao cancelar, roda:

```sql
UPDATE beneficio_retroativos
   SET cobrado_em_folha_id = NULL
 WHERE cobrado_em_folha_id = v_folha_cancelada_id;
```

Assim o retro volta pra "pendente" e pode ser casado com a próxima folha aberta (ou com a rescisão, se aberta). Retro que não encontra folha nova pra casar aparece na aba como "pendente há N meses" — operação manual decide o destino.

### 7.4 Server actions

Arquivo novo: `lib/actions/beneficios/retroativos.ts`.

```typescript
// Lançar
export async function lancarRetroativo(input: {
  colaboradorId: string;
  colaboradorBeneficioId: string;
  competenciaOrigemAno: number;
  competenciaOrigemMes: number;
  competenciaCobrancaAno: number;
  competenciaCobrancaMes: number;
  valor: number;
  motivo: string;
}): Promise<{ ok: true; id: string } | { ok: false; message: string }>;

// Editar (só se cobrado_em_folha_id null OU folha ainda rascunho/pendente_correcao)
export async function editarRetroativo(input: {
  id: string;
  valor?: number;
  motivo?: string;
  competenciaCobrancaAno?: number;
  competenciaCobrancaMes?: number;
}): Promise<{ ok: true } | { ok: false; message: string }>;

// Excluir (mesmas regras do editar)
export async function excluirRetroativo(input: {
  id: string;
}): Promise<{ ok: true } | { ok: false; message: string }>;
```

Validações da `lancarRetroativo`:
- Permissão: role admin/rh/financeiro (reusa `requireSession()` + check de role).
- Vínculo pertence ao colaborador e ao tenant ativo.
- Vínculo está ativo (ou foi ativo na `competencia_origem`).
- `competencia_origem <= competencia_cobranca`.
- **Competência de cobrança precisa ter linha PJ desse colaborador em `rascunho` OU `pendente_correcao`.** Se não tem (não foi gerada ainda, ou já foi enviada/aprovada/paga/cancelada) → erro amigável: "Não há folha PJ aberta pra MM/AAAA deste colaborador. Gere/abra a folha da competência antes de lançar o retroativo, ou escolha outra competência onde a folha ainda não foi enviada." Mesmo quando a `competencia_cobranca` já tem retro **pendente** mas nenhuma folha aberta, erro — retro sem folha pra casar é lixo.
- Valor > 0, motivo não vazio.

**UI consequente:** o select de "Competência de cobrança" no modal é alimentado por `listarCompetenciasComLinhaPjEditavel({ tenantId, colaboradorId })` — só mostra competências onde esse colab tem linha PJ em `rascunho` ou `pendente_correcao`. Se a lista está vazia, o Select mostra empty state orientando: "Nenhuma folha PJ aberta pra este colaborador. Vá em /rh/folhas, gere/abra a folha da competência desejada, e volte." O default é a mais próxima no futuro (primeira da lista ordenada por `ano, mes`).

Após sucesso: revalida `/rh/beneficios?tab=retroativos`, `/rh/beneficios/colaborador/[id]`, e `/rh/folhas/YYYY-MM` da competência_cobranca.

**Audit:**
- `beneficio.retroativo.lancado` metadata `{ colaborador_id, vinculo_id, beneficio_nome, operadora, competencia_origem, competencia_cobranca, valor }`.
- `beneficio.retroativo.editado` metadata `{ retroativo_id, antes: {...}, depois: {...} }`.
- `beneficio.retroativo.excluido` metadata `{ retroativo_id, colaborador_id, valor, cobrado_em_folha_id }`.

### 7.5 Queries

Em `lib/queries/beneficios.ts`:

- `listarRetroativos({ tenantId, ano?, operadoraId?, colaboradorId?, status? })` → lista pra aba, join em `profiles` pra `created_by_nome`, join em `colaborador_beneficio` + `beneficios` pra operadora/plano, join em `colaboradores` pra nome. Devolve status derivado (`pendente` se `cobrado_em_folha_id is null`, `cobrado` senão).
- `listarRetroativosDoColaborador({ tenantId, colaboradorId })` → pra seção na página do colaborador.
- `contarRetroativosPendentes({ tenantId, ano, mes })` → badge na aba "Retroativos".

### 7.6 UI

**Aba nova em `/rh/beneficios`:** adiciona `"retroativos"` ao tipo `Tab` em [page.tsx:27](../../../app/(app)/rh/beneficios/page.tsx), no `NavBeneficios`, e carrega lista em paralelo. Componente novo `_components/tab-retroativos.tsx`:

```
PageHeader action: [Lançar retroativo]

[Filtros: ano | operadora | colaborador | status(pendente/cobrado)]

[Tabela table-fixed]
Colaborador | Vínculo (Operadora · Plano) | Ref. origem | Cobrança | Valor | Status | Lançado em | Ações
...
```

- Linha clicável abre modal de edição (se editável) ou modal de leitura (se já cobrado).
- Empty state quando não há retros no ano: "Nenhum retroativo lançado em {ano}. Use o botão 'Lançar retroativo' para registrar uma cobrança retroativa de operadora."

**Modal de lançamento** (`_components/modal-lancar-retroativo.tsx`):

Campos (nessa ordem):
1. Colaborador (Select com busca; já existe o `colaboradoresParaPicker` do quadro).
2. Vínculo (Select dependente do colaborador; mostra "Bradesco Dental", "SulAmérica 400", etc. — lista `colaborador_beneficio` ativo ou que esteve ativo na competência_origem).
3. Competência de origem (ano + mes).
4. Competência de cobrança (default: próxima competência que ainda está em rascunho pro colab; ajustável).
5. Valor (R$).
6. Motivo (textarea, obrigatório — ex.: "Inclusão de dep retroativa a ago/26", "Reajuste retroativo aplicado pela operadora").

Validação client-side mínima; validação dura na server action.

Preview na base do modal: "Isso vai descontar R$ XX,XX na folha PJ de dez/26 do colaborador Fulano, em cima do vínculo Bradesco Dental." Se o vínculo for `titular=clt, deps=clt`, preview adverte: "Este vínculo tem desconto 100% na CLT. O retroativo **não** será cobrado automaticamente na folha PJ — encaminhe pra contabilidade."

**Seção "Retroativos" na página do colaborador** (`/rh/beneficios/colaborador/[id]`): aba nova "Retroativos" em [tabs-nav.tsx](../../../app/(app)/rh/beneficios/colaborador/[id]/_components/tabs-nav.tsx). Componente `tab-retroativos-colab.tsx` lista os retros desse colab (pendentes + cobrados) e tem botão "Lançar retroativo" pré-preenchido com o colaborador.

**Drawer da folha PJ**: na linha "Desconto de benefícios", se houver retro cobrado na competência, mostra tooltip com breakdown:
```
Desconto de benefícios: R$ 1.284,50
  • Mensalidade:  R$ 1.142,20
  • Retro (Bradesco Dental · ref. ago/26): R$ 142,30
```
Esse breakdown vem de uma query auxiliar `obterBreakdownDescontoBeneficios(folha_pagamento_id)` que separa mensalidade (via `fn_beneficios_custo_mensal` sem retros) de retros (via tabela, filtrando `cobrado_em_folha_id = folha_id`).

### 7.7 Tipos (`lib/types.ts`)

```ts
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

// Para listagem na UI (com joins resolvidos)
export interface BeneficioRetroativoRow extends BeneficioRetroativo {
  colaborador_nome: string;
  tipo_contratacao: TipoContratacao;
  beneficio_nome: string;
  operadora: string;
  status: "pendente" | "cobrado";
  created_by_nome: string | null;
}
```

### 7.8 Permissões

| Ação | admin | rh | financeiro | colaborador | lider |
|---|---|---|---|---|---|
| Ver aba "Retroativos" | ✓ | ✓ | ✓ | ✗ | ✗ |
| Lançar retroativo | ✓ | ✓ | ✓ | ✗ | ✗ |
| Editar retroativo pendente ou em folha rascunho/pendente_correcao | ✓ | ✓ | ✓ | ✗ | ✗ |
| Editar retroativo já cobrado em folha enviada+ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Excluir retroativo (mesma regra de editar) | ✓ | ✓ | ✓ | ✗ | ✗ |
| Ver seus retros | ✗ | ✗ | ✗ | ✗ | ✗ |

### 7.9 Ordem de migrations

Duas migrations no mesmo PR, aplicadas em ordem:

**Migration 1 — Schema:** `20261213NNN001_beneficios_retroativos_tabela.sql`
1. CREATE TABLE `beneficio_retroativos` com constraints + comments.
2. CREATE INDEX nos 4 índices.
3. ENABLE RLS + 4 policies.
4. GRANT pra `authenticated`.
5. CREATE TRIGGER `trg_retroativo_bloqueia_edit_se_folha_enviada` (função + trigger).

**Migration 2 — Integração na folha:** `20261213NNN002_fn_beneficios_custo_mensal_com_retros.sql`
1. CREATE OR REPLACE `fn_beneficios_custo_mensal` adicionando CTE `retros_pendentes` e a soma no retorno (preserva assinatura pública — apenas valores nas colunas existentes mudam + coluna nova `valor_retroativo_folha_pj` como separada pra breakdown no drawer).
2. CREATE OR REPLACE `aplicar_fechamento_beneficios` adicionando UPDATE da marca `cobrado_em_folha_id` após o UPDATE em `folhas_pagamento`.
3. CREATE OR REPLACE `ressincronizar_salarios_pj` adicionando o mesmo UPDATE.

Mudança destrutiva: **zero.** Tudo aditivo (CTE nova, UPDATE extra, coluna nova no return).

### 7.10 Verificação pós-migration (via MCP)

- [ ] `beneficio_retroativos` existe com constraints e índices esperados.
- [ ] RLS ativo, 4 policies, GRANT correto, nada pra `anon`.
- [ ] `fn_beneficios_custo_mensal(ano, mes, colab)` devolve a nova coluna + soma correta quando há retro pendente.
- [ ] Teste end-to-end em sandbox:
  1. Lança retro pra colab X em vínculo Y, origem out/26, cobrança dez/26.
  2. "Atualizar folha PJ" de dez/26 — valor entra em `desconto_beneficios` e `salario_base` é reduzido na mesma proporção. `cobrado_em_folha_id` é setado.
  3. Enviar linha de dez/26 — tenta editar/apagar retro, bloqueia com mensagem explícita.
  4. Financeiro reprova → linha vira `pendente_correcao` → editar retro agora funciona.
  5. Reprovar + apagar retro + "Atualizar folha PJ" → `desconto_beneficios` volta ao valor sem retro.
  6. Lança retro pra colab com vínculo `titular=clt, deps=clt` → preview avisa, retro fica pendente sem cair em folha PJ (confirma na query).
  7. DRE do mês de cobrança: parte colaborador do retro vira repasse pra Pessoal (via view `vw_dre_despesa_pessoal_ajustada_mensal`), parte empresa segue 0 na folha porque retro é só do colab.

## 8. Review focus (casos que a spec implica mas nenhum teste automático cobre)

1. **Vínculo encerrado antes da cobrança.** Colab tem vínculo Bradesco com `data_fim = 2026-10-15`; em dez/26 chega retro ref. ago/26. O vínculo não está ativo em dez/26, mas o retro faz sentido. Decisão: a validação de "vínculo ativo" na server action é **ativo na `competencia_origem`** (não na `cobranca`). Builder valida.

2. **Colaborador encerrado antes da cobrança.** Colab foi desligado em nov/26; retro chega em dez. Pela regra de §7.4 (só permite competência com linha PJ em rascunho/pendente_correcao), a Kika precisa cobrar na folha de nov se ainda estiver aberta, ou tratar pela rescisão complementar (fora deste módulo). Se nenhuma dessas opções existe, o retro não entra — a Kika decide como cobrar fora do sistema (ex.: desconto na próxima folha de alguém ou abater de FGTS/verbas).

3. **Dois retros sobre o mesmo vínculo, mesma cobrança.** Ex.: ago/26 e set/26 cobrados em dez/26. Ambos entram, soma. Query `listarRetroativos` mostra como 2 linhas separadas; no drawer da folha, breakdown lista cada ref. origem.

4. **Retro com valor negativo (devolução).** Caso real raro: operadora cobrou a mais, vai estornar. Decisão: `valor > 0` no check, não aceita negativo. Pra devolução, use `folhas_pagamento_ajustes` tipo `acrescimo`. Esse caminho fica fora do módulo de retroativos porque não é desconto. Builder registra no doc do fluxo.

5. **Retro + ressincronização múltipla.** Kika lança retro, clica "Atualizar folha" 3 vezes. A marca `cobrado_em_folha_id` deve ser idempotente — depois do primeiro update, os seguintes não re-aplicam nem duplicam. Garantido pelo `WHERE cobrado_em_folha_id IS NULL`.

6. **Cancelamento de folha PJ por rescisão** ([migration 20261203995001](../../../supabase/migrations/20261203995001_ressincronizar_pj_rescisao_e_sem_rascunho.sql)): se a linha PJ da cobrança é cancelada por rescisão, §7.3 já prevê que o mesmo bloco que cancela a linha também faz `UPDATE beneficio_retroativos SET cobrado_em_folha_id = NULL WHERE cobrado_em_folha_id = linha_cancelada`. Retro volta a "pendente". Teste: ressincronizar competência X com retro cobrado, mudar `data_encerramento` do colab, ressincronizar de novo → linha vira `cancelada_rescisao` e o retro aparece pendente na aba.

## 8bis. Calls técnicas feitas após builder-check (2026-12-13)

Decisões consolidadas depois do subagente reler o doc. Trocam "builder decide" por decisão explícita:

1. **`fn_beneficios_custo_mensal` devolve 3 colunas separadas** (`_mensalidade`, `_retro`, `_total`) em vez de somar silenciosamente. Garante que o snapshot `beneficio_fechamento_linha` nunca contamine com retro. §7.2 atualizada.
2. **CTE de retros ignora `data_fim` do vínculo** (retro de vínculo encerrado continua devido). §7.2 atualizada.
3. **Split-aware no SQL:** CTE de retros só traz vínculo com `desconto_titular_em='pj' OR desconto_deps_em='pj'`. Vínculo 100% CLT não cai na folha PJ. §7.2 atualizada.
4. **Idempotência de "Atualizar folha PJ":** o retro já marcado nessa linha é somado de novo via query separada, não via CTE da fn. Evita o colapso do `desconto_beneficios` no segundo clique. §7.3 atualizada.
5. **Trigger permite edit/delete se status da folha é `rascunho` OU `pendente_correcao`**. Fluxo "Financeiro reprova → RH edita retro" funciona. §7.3 atualizada.
6. **Reversão por rescisão** (§7.3): o mesmo bloco que cancela a linha PJ (migration 20261203995001) desmarca o `cobrado_em_folha_id` dos retros daquela linha. Retro volta a "pendente".
7. **Só lança retro em competência com folha PJ aberta pra esse colab** (rascunho ou pendente_correcao). Confirmado pelo usuário em 2026-12-13. Sem estado "retro aguardando folha" — simplifica UI e elimina risco de órfão esquecido. §7.4 atualizada.

## 9. O que fica pro builder decidir

- Posicionamento exato da aba "Retroativos" em `NavBeneficios` (depois de "Fechamentos" ou depois de "Catálogo"?). Preferência: depois de "Fechamentos", porque é operação correlata.
- Nome exato da coluna no retorno de `fn_beneficios_custo_mensal` (`valor_retroativo_folha_pj`? `retro_folha_pj`?). Builder escolhe.
- Formato exato da mensagem de erro do trigger — "retroativo_imutavel_folha_{status}" vs código seco. Server action faz o mapeamento pra UI.
- Se o modal reaproveita componentes do modal de adicionar beneficiário ou é novo do zero — builder avalia reuso.

## 10. Changelog pós-doc

Quando este design virar código, atualizar:
- `docs/modulos/rh/15-visao-integrada-do-fluxo.md` — Changelog de design + seção de Benefícios.
- `docs/modulos/rh/50-beneficios.md` — mencionar retroativos como caminho pra discrepância fatura-vs-catálogo.
- `docs/modulos/rh/54-beneficios-integracao-folha.md` — seção nova "Retroativos" descrevendo integração com `desconto_beneficios`.

## 11. Critério de pronto

Fase pronta quando:

- [ ] 2 migrations aplicadas via MCP (schema + fn/trigger).
- [ ] Checklist §7.10 todo verde em sandbox.
- [ ] `lib/types.ts`, `lib/queries/beneficios.ts`, `lib/actions/beneficios/retroativos.ts` adicionados/atualizados.
- [ ] Aba "Retroativos" em `/rh/beneficios` funcionando (lista + filtros + modal lançar/editar/excluir).
- [ ] Seção "Retroativos" na página do colaborador funcionando.
- [ ] Breakdown no drawer da linha de folha PJ mostrando mensalidade + retros com ref. origem.
- [ ] 1 teste real em produção: Kika lança um retroativo da Bradesco contra um colab atual, confere que entra na folha de cobrança, Financeiro aprova, DRE do mês mostra o valor no bucket certo.
- [ ] Docs atualizados (§10).
- [ ] `tsc`, `lint`, `build` limpos.
- [ ] Commits em `main`, sem push automático.
