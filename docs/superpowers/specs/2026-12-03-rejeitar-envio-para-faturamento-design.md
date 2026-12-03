# Rejeitar envio para faturamento (financeiro / admin)

**Data:** 2026-12-03
**Status:** Design proposto
**Quem pediu:** Financeiro (Daniel levou o pedido em 03/12/2026 depois do caso GOO-1019/26 enviado por engano).
**Quem aprova a quebra da regra:** pendente de Tiago (ver "Constraints"). A implementação descrita aqui depende do ok dele à quebra.

## Intenção e porquê

Hoje o GP tem um botão "Enviar para faturamento" que é **porta fechada**: enviou, foi. A trava está documentada em [lib/data/envio-faturamento.ts:15-22](lib/data/envio-faturamento.ts#L15-L22) e foi decisão do Tiago em 31/08/2026 ("a negociação com o cliente já terminou quando o job é enviado").

Na prática, envios por engano acontecem — job trocado, mês errado, valor errado — e o financeiro só consegue:
- **Ajustar valor** (dec. 288), que serve pra diferenças pequenas, não pra engano total;
- **Emitir a NF e cancelar depois** pela esteira, que é caro e aparece na contabilidade.

O financeiro pediu uma porta de volta: um botão **Rejeitar envio** acionável antes da emissão da NF, que desfaça o que o GP fez. Isso quebra a regra do Tiago de 31/08/2026 e vira a decisão nova 295.

## Objetivos

- Financeiro e admin conseguem rejeitar um envio ainda não emitido, com motivo obrigatório.
- A rejeição deixa o job no estado anterior ao envio: fila do financeiro limpa, planilha editável, save consumível, botão "Enviar" de volta no job.
- O GP fica sabendo que o envio foi rejeitado e por quê.
- O histórico da rejeição fica auditável — quem, quando, motivo — pra análise posterior ("quantos engano por mês, por GP").
- O botão só aparece quando a rejeição é possível (sem NF emitida, sem recebido antes).

## Não-objetivos

- Não rejeitar envio que já virou NF. Esse caminho é cancelamento de NF pela esteira, que já existe (dec. 016 §9).
- Não dar ao GP o botão de rejeitar o próprio envio. O fluxo é sempre pelo financeiro.
- Não reverter o "Ajustar valor" (dec. 288) ou alterações de planilha gravadas antes/durante o envio. A planilha fica como está; quem quiser revertê-la usa o Desfazer da planilha.
- Não rejeitar lote inteiro de uma vez no MVP. Rejeita 1 envio por vez; lote de 5 jobs com 1 errado vira 1 rejeição.
- Não notificar via email/WhatsApp. A notificação ao GP é dentro do sistema (badge + histórico do job).

## Anti-objetivos

- **Hard-delete que apaga o histórico.** Precisamos saber quantas rejeições aconteceram e por quê — pra saber se vale a pena mexer no fluxo de envio em si.
- **Rejeitar sem motivo.** O GP precisa entender o que corrigir pra reenviar certo.
- **Usar a lixeira já existente no drawer Faturar** (`title="Remover job desta NF"`). Ela significa "tirar este job desta NF em montagem" e continua.

## Constraints

- **Regra do Tiago (31/08/2026)** em [lib/data/envio-faturamento.ts:15-22](lib/data/envio-faturamento.ts#L15-L22): "Esta porta NÃO tem volta". Essa feature **quebra** essa regra. Antes de implementar, Daniel precisa confirmar com Tiago que a regra está revogada. Sem o ok, a feature para aqui.
- **Modelo mensal (dec. 078):** envio tem `mes` preenchido. Rejeição é por envio (= 1 mês), não contagia os outros meses do job.
- **Envio em lote (dec. 188):** cada job do lote tem seu `jobs_envio_faturamento`. Rejeita um envio sem afetar os outros do mesmo lote.
- **Esteira / Novo faturamento (dec. 256, 265):** a trava-por-valor da dec. 279 cobre o caso "NF parcial já emitida". Aqui ela não precisa ser renegociada — se tem NF emitida, o botão nem aparece.
- **RLS / permissão:** a RPC só executa pra `profiles.papel ∈ { admin, financeiro }` do tenant do envio.

## Abordagens consideradas

### A. Soft-delete por marca em `jobs_envio_faturamento` (**recomendada**)

Adiciona três colunas em `jobs_envio_faturamento`: `rejeitado_em`, `rejeitado_por`, `motivo_rejeicao`. Todas as leituras do envio passam a filtrar `rejeitado_em is null`. As portas (errata, save, trava por valor) passam a considerar soft-deletado como inexistente.

- **Prós:** histórico preservado, análise futura possível, auditoria natural, reversível em caso de erro (admin pode consultar/desrejeitar). Filtra em views e queries, não em código novo.
- **Contras:** toda query que usa `jobs_envio_faturamento` precisa ganhar o filtro `is null`. Risco de esquecer um lugar.

### B. Hard-delete em cascade

RPC apaga as 4 linhas (envio + parcelas + notas + anexos) e os arquivos do bucket, grava audit log separado com snapshot do que foi apagado.

- **Prós:** sem precisar mexer em query nenhuma — o envio simplesmente deixa de existir.
- **Contras:** perde a análise. O audit log é texto; não dá pra listar "últimas rejeições do mês" sem ficar fazendo parse de JSON. Snapshot no audit log não cobre bem FK (cnae, portal) se o cadastro mudar. Tiago historicamente prefere soft-delete pro que importa.

### C. Mover pra tabela paralela `jobs_envios_rejeitados`

RPC move as 4 linhas pra 4 tabelas-espelho (`_rejeitados`), apaga as originais.

- **Prós:** histórico separado, zero risco de ler envio rejeitado por engano.
- **Contras:** 4 tabelas-espelho só pra isso, migrations duplicadas sempre que mexer no modelo do envio.

### Escolha: A

Soft-delete bate com o padrão do projeto (`jobs.encerrado_em`, `orcamentos.arquivado_em` etc.). O risco de esquecer um filtro é real mas limitado — vou listar as queries atingidas na seção "Design".

## Design

### 1. Migration aditiva

Arquivo: `supabase/migrations/20261203XXXXXX_rejeitar_envio_para_faturamento.sql`

```sql
-- Decisão 295: envio para faturamento rejeitável por financeiro/admin.
-- Quebra a trava do Tiago de 31/08/2026 (revogada em DD/12/2026).

alter table public.jobs_envio_faturamento
  add column rejeitado_em timestamptz,
  add column rejeitado_por uuid references public.profiles(id) on delete set null,
  add column motivo_rejeicao text,
  add constraint chk_envio_rejeicao_coerente
    check (
      (rejeitado_em is null and rejeitado_por is null and motivo_rejeicao is null)
      or (rejeitado_em is not null and rejeitado_por is not null and motivo_rejeicao is not null
          and length(trim(motivo_rejeicao)) >= 10)
    );

create index idx_envio_rejeitado
  on public.jobs_envio_faturamento (job_id)
  where rejeitado_em is not null;

comment on column public.jobs_envio_faturamento.rejeitado_em is
  'Decisão 295: financeiro/admin pode rejeitar o envio antes da NF emitida. '
  'Soft-delete: linhas com este campo preenchido saem da fila e reabrem as '
  'portas do envio (errata, consumo de save, trava por valor). O lado Novo '
  'Faturamento (dec. 265) NÃO é tocado por esta rejeição.';

-- Permitir reenvio após rejeição: os UNIQUE indexes atuais impedem um
-- segundo envio do mesmo job (ou do mesmo job+mês). Depois de rejeitar o
-- GP precisa poder reenviar, então os unique passam a ignorar linhas
-- soft-deletadas.
drop index if exists public.uniq_envio_faturamento_job_sem_mes;
drop index if exists public.uniq_envio_faturamento_job_mes;

create unique index uniq_envio_faturamento_job_sem_mes
  on public.jobs_envio_faturamento (job_id)
  where mes is null and rejeitado_em is null;

create unique index uniq_envio_faturamento_job_mes
  on public.jobs_envio_faturamento (job_id, mes)
  where mes is not null and rejeitado_em is null;
```

**Verificado no banco antes de escrever:**
- `jobs_envio_faturamento_parcelas` existe (migration `20260817000005`).
- `jobs_envio_faturamento_notas` e `_anexos` existem (migration `20260929500001`).
- FK `faturamento_itens.envio_parcela_id → jobs_envio_faturamento_parcelas.id` existe — é como a RPC vai detectar "NF já emitida".
- `log_audit_event(p_acao, p_tenant_id, p_entidade_tipo, p_entidade_id, p_metadata jsonb)` aceita o payload descrito em (2) sem mudança de assinatura.

### 2. RPC `rejeitar_envio_faturamento`

Entrada: `envio_id uuid`, `motivo text`.
Saída: void (raise exception em qualquer violação).

Pré-condições (todas verificadas dentro da RPC, com mensagem legível pra cada falha):

| # | Check | Mensagem se falha |
|---|---|---|
| 1 | `auth.uid()` pertence a `profiles` com `papel in ('admin','financeiro')` do mesmo tenant do envio | "Apenas financeiro e admin podem rejeitar envios para faturamento." |
| 2 | Envio existe e `rejeitado_em is null` | "Este envio já foi rejeitado ou não existe mais." |
| 3 | Nenhuma `jobs_envio_faturamento_parcelas` do envio tem linha em `faturamento_itens` (= nenhuma NF emitida) | "Não dá pra rejeitar: a NF deste envio já foi emitida. Cancele a NF pela esteira." |
| 4 | Nenhum `recebimentos_antes_nf` concilado contra parcela deste envio | "Não dá pra rejeitar: este envio já recebeu adiantamento. Reverta o recebimento antes." |
| 5 | `length(trim(motivo)) >= 10` | "O motivo é obrigatório (mínimo 10 letras)." |

Efeito da RPC (dentro de 1 transação):
- Grava `rejeitado_em = now(), rejeitado_por = auth.uid(), motivo_rejeicao = motivo` em `jobs_envio_faturamento`.
- Grava na auditoria: `log_audit_event('envio_faturamento.rejeitado', { envio_id, job_id, codigo_job, valor_faturado, motivo })`.
- **Não apaga** parcelas, notas declaradas ou anexos — elas somem logicamente via filtro nas leituras.

### 3. Lugares que filtram `rejeitado_em is null`

Toda leitura hoje de `jobs_envio_faturamento` passa a ter esse filtro. Lista inicial (o builder valida na implementação rodando `grep -r jobs_envio_faturamento` no repo e cobrindo cada call site):

- [lib/data/envio-faturamento.ts:63-82](lib/data/envio-faturamento.ts#L63-L82) — `jobJaEnviadoParaFaturamento`: a porta da errata. **Importante:** essa função retorna `"envio"` OU `"financeiro"`. A rejeição só limpa o lado `"envio"`; o lado `"financeiro"` (NF do Novo Faturamento, dec. 265) segue intacto. Isso é por design (ver dialog condicional em §7).
- [lib/data/envio-faturamento.ts:89-109](lib/data/envio-faturamento.ts#L89-L109) — `mesesEnviadosDoJob`: a porta mensal. Mesma coisa: só os meses do envio rejeitado saem do set; meses fechados pelo Novo Faturamento ficam.
- `vw_faturamento_pendente`: a view que alimenta a fila `/financeiro/contas-a-receber`. Precisa passar a filtrar envios rejeitados.
- Função `novo_faturamento_do_job`: **sem mudança** — lê `faturamento_itens`, não o envio.
- Queries de carregar detalhe do job que mostram "Já enviado para faturamento" em `app/(app)/jobs/[jobId]/carregar-detalhe.ts`.

### 4. Server Action

Arquivo novo: `app/(app)/financeiro/contas-a-receber/actions-rejeicao-envio.ts`

Exporta `rejeitarEnvio({ envioId, motivo })` que chama a RPC, retorna `{ ok: true }` ou `{ ok: false, erro: string }`.

### 5. UI — lugar 1: fila de pendentes (triagem rápida)

Página: `/financeiro/contas-a-receber`, aba **Faturamento**.
Arquivo: `app/(app)/financeiro/contas-a-receber/faturamento-list.tsx`.

Local exato: na calha de 46 px à direita (ver [faturamento-list.tsx:1443-1450](app/(app)/financeiro/contas-a-receber/faturamento-list.tsx#L1443-L1450)), uma pílula nova do lado do ícone `(i)` já existente. Ícone: `XCircle` do lucide, cor `california-red` no hover.

Só aparece quando:
- Usuário tem papel `admin` ou `financeiro` (prop `podeRejeitar` passada pelo server component).
- Linha é de um envio real (`p.origem_tipo === 'job'` e `envio_parcela_id` preenchido).
- Nenhuma parcela do envio tem `nota_id` apontando pra `jobs_envio_faturamento_notas` já emitida (= NF saiu).

Clique abre o dialog (abaixo). Após sucesso: fecha o dialog, toast "Envio do {codigo_job} rejeitado", refresh da lista.

### 6. UI — lugar 2: drawer "Faturar" (quando já abriu pra faturar)

Arquivo: `app/(app)/financeiro/contas-a-receber/faturar-drawer.tsx`.
Local: no card de cada job em "O que esta nota cobre" ([faturar-drawer.tsx:2560-2568](app/(app)/financeiro/contas-a-receber/faturar-drawer.tsx#L2560-L2568)), à direita da lixeira existente.

Ícone: `XCircle` do lucide, 28×28, borda vermelha no hover, title "Rejeitar envio para faturamento".

Diferença da lixeira: a lixeira continua "tirar este job desta NF em montagem" (comportamento local ao drawer); o novo botão rejeita o envio de fato (gravação no banco). Posicionamento separado pra deixar claro.

### 7. Dialog de rejeição (shared)

Componente novo: `app/(app)/financeiro/contas-a-receber/rejeitar-envio-dialog.tsx`.

Conteúdo:
- Título: "Rejeitar envio para faturamento".
- Subtítulo: `{codigo_job} · {nome_job}` + `R$ {valor_faturado} · enviado por {enviado_por_nome} em {enviado_em}`.
- **Aviso em caixa amarela, com texto condicional** (resolvido com Daniel em 03/12/2026, Opção 1 das duas levantadas pelo revisor):
  - **Sem NF do Novo Faturamento aberta no job:** "Isso desfaz o envio, reabre a planilha e o save do job, e o job volta para a fila do GP com o motivo que você escrever abaixo."
  - **Com NF do Novo Faturamento aberta no job** (chamada `novoFaturamentoDoJob(jobId)` retorna `inteiro=true` ou meses coincidentes): "Isso desfaz **o envio**. A planilha e o save deste job seguem travados porque existe NF do Novo Faturamento sobre ele — pra editar a planilha, cancele aquela NF antes."
  - A RPC não muda: ela só limpa o lado envio. O texto condicional é 100% no frontend.
- Textarea "Motivo (obrigatório, o GP vai ler)" com `minLength=10` e contador de caracteres.
- Botões: `Voltar` (cinza) + `Rejeitar envio` (vermelho, desabilitado até 10 letras).

Form validation: Zod, mesma estrutura dos outros dialogs do módulo.

**Por que Opção 1 e não bloqueio:** rejeitar envio é uma operação independente do Novo Faturamento. Forçar o financeiro a cancelar a NF do Novo antes (Opção 2) adiciona fricção num caso onde tecnicamente dá pra resolver em uma operação só — rejeita o envio, deixa a NF do Novo em paz, e quem precisar editar a planilha cancela aquela NF depois, só se quiser.

### 8. Notificação ao GP

**Mecanismo escolhido (MVP):** aviso dentro do próprio job.

Arquivo: `app/(app)/jobs/[jobId]/page.tsx`. Carregar o último `jobs_envio_faturamento` do job (inclusive rejeitados) em `carregar-detalhe.ts`. Se o último é rejeitado e aconteceu depois do último login do GP, mostra uma **faixa vermelha** no topo da página do job:

```
⚠ Envio para faturamento de {valor} rejeitado por {quem} em {quando}
Motivo: {motivo}
[Entendi]  ← dispensa a faixa
```

Dispensar: grava em tabela nova `jobs_envio_rejeicao_dismiss (envio_id, user_id, dismissed_at)` seguindo o padrão `freelas_notificacoes_dismissed`.

**Não escopo deste MVP:** notificação global (sino no header), email, WhatsApp. Se o volume justificar, abre feature nova.

### 9. ADR 295

Arquivo novo: `docs/decisions/295-rejeitar-envio-para-faturamento.md`.

Conteúdo:
- Supersede o parágrafo "Esta porta NÃO tem volta" em [lib/data/envio-faturamento.ts:15-22](lib/data/envio-faturamento.ts#L15-L22).
- Cita a motivação: envios por engano aconteciam, o único caminho era cancelar NF (caro, aparece na contabilidade).
- Declara a regra: `admin` e `financeiro` podem rejeitar envio enquanto não houver NF emitida nem recebimento conciliado. Motivo obrigatório. GP recebe aviso no próprio job.
- Atualiza o comentário em `envio-faturamento.ts` apontando pra 295.

### 10. Atualização do código existente

- `lib/data/envio-faturamento.ts` ganha o filtro `rejeitado_em is null` nas duas queries, e o comentário do topo passa a apontar pra ADR 295.
- `lib/auth/audit.ts` ganha a action `"envio_faturamento.rejeitado"` na union.
- `lib/types.ts` ganha os 3 campos novos em `jobs_envio_faturamento` (manual, não é gerado — ver CLAUDE.md "O TypeScript não lê o banco").

## Fluxo de ponta a ponta (narrativa)

1. GP envia GOO-1019/26 pra faturamento por engano (valor R$ 185.184,19, 1 NF, vence 30/11).
2. Financeiro abre `/financeiro/contas-a-receber`, aba Faturamento. Vê a linha do GOO-1019.
3. Opção 1 — triagem rápida: clica no ícone ❌ na calha à direita. Dialog abre pedindo motivo.
4. Opção 2 — descobriu dentro: clica na linha, drawer "Faturar" abre. No card do GOO-1019, clica no ❌ ao lado da lixeira. Mesmo dialog.
5. Digita motivo: "Este envio foi feito por engano — o cliente só paga em janeiro e a NF não deve sair agora."
6. Clica "Rejeitar envio". RPC roda: valida permissões, confirma que não há NF emitida (pré-cond. 3 — no caso dele, verdadeiro), grava `rejeitado_em`, `rejeitado_por`, `motivo_rejeicao`, loga auditoria.
7. Toast: "Envio do GOO-1019/26 rejeitado". Lista atualiza — linha some.
8. GP (próximo acesso ao job GOO-1019): vê faixa vermelha no topo com o motivo. Clica "Entendi" ou corrige a planilha e clica "Enviar para faturamento" de novo. Envio novo nasce; o rejeitado fica no histórico.

## O que fica pro builder resolver

- Nome exato do ícone (`XCircle` vs `Ban` vs `XSquare`) — teste visual pra escolher.
- Ordem exata dos botões no card do drawer (lixeira → ❌, ou ❌ → lixeira).
- Rotular a coluna / chip no drawer: hoje decidi "Rejeitar envio para faturamento" como title; se ficar comprido, encurta pra "Rejeitar envio".
- Se a faixa vermelha no topo do job usa o componente `Alert` do shadcn ou um custom.

## Riscos e mitigações

- **Esquecer um filtro `rejeitado_em is null` em alguma query:** o builder roda `grep jobs_envio_faturamento` no repo inteiro e lista todos os call sites na PR; QA no Sandbox testa que um envio rejeitado some de todos os lugares.
- **Pré-condições 3 e 4 serem false-positive:** o teste no Sandbox cobre: criar envio, emitir NF parcial, tentar rejeitar (deve recusar com mensagem correta).
- **GP não ver o aviso (não entra no job):** aceitável pro MVP. Se virar problema, evolui pra sino do header.

## Migrations

| # | Arquivo | O que faz |
|---|---|---|
| 1 | `20261203XXXXXX_rejeitar_envio_para_faturamento.sql` | Campos de rejeição, constraint, índice, RPC, grants |
| 2 | `20261203XXXXXY_dismiss_rejeicao_envio.sql` | Tabela `jobs_envio_rejeicao_dismiss` + RLS |

Ambas são aditivas (não destrutivas), seguem o fluxo normal do MCP de `docs/FLUXO-BANCO.md`.

## Testes manuais no Sandbox

1. Criar envio novo pelo GP → confirmar que aparece na fila.
2. Rejeitar com motivo curto (< 10 chars) → esperar erro de validação.
3. Rejeitar com motivo OK → confirmar que: (a) sai da fila; (b) planilha volta a ser editável; (c) botão "Enviar" volta no job; (d) faixa vermelha aparece no job pro GP.
4. Tentar rejeitar envio já faturado em NF → esperar bloqueio com mensagem.
5. Caso mensal: rejeitar o envio de nov, confirmar que out e dez continuam como estavam.
6. Caso lote: rejeitar 1 dos 3 jobs do lote, confirmar que os outros 2 seguem.
7. Reenviar o job rejeitado → deve nascer envio novo normalmente.

## Próximos passos (depois da aprovação deste doc)

1. Builder check: um subagente revisa este doc do ponto de vista de implementação e aponta ambiguidades.
2. Daniel confirma com Tiago a quebra da regra de 31/08/2026.
3. Invocar `superpowers:writing-plans` pra decompor em passos executáveis.
4. Executar o plano.

