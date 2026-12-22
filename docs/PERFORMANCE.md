# Performance — guia canônico do California ERP

**Performance é feature.** Regressões custam confiança do usuário mais do que qualquer nova funcionalidade agrega. Este documento é a fonte-verdade sobre o que degrada o sistema, como detectar e como corrigir. Toda mudança de UI ou backend deve considerar esses pontos antes de merge.

> **Se você é uma AI trabalhando neste repo**: leia esse documento antes de tocar em qualquer arquivo em `app/(app)/` ou `lib/supabase/`. Use o [checklist](#checklist-antes-de-merge) como filtro final.

---

## Targets aceitáveis

| Métrica | Bom | Ruim | Fatal |
|---|---|---|---|
| TTFB de navegação warm | < 300ms | 500-900ms | > 1s |
| TTFB de navegação cold (Vercel) | < 1s | 1-2s | > 2.5s |
| Content Download de RSC | < 300ms | 500-1500ms | > 2s |
| Query única no Postgres | < 50ms | 100-300ms | > 500ms |
| Cliente vê feedback (skeleton) | < 100ms | 300ms | não vê |

**Regra prática**: se qualquer request de RSC passa de 3s de forma consistente, PARE tudo — é bug estrutural, não "otimização depois".

---

## Catálogo de causas conhecidas

### A) Prefetch descontrolado (Next 14 App Router) ⚠️ ALTO RISCO

**Sintoma:** você abre uma página com várias listas ou `<Link>` visíveis e o Network mostra dezenas de requests RSC em background. Uma delas fica pendurada 10-30s.

**Causa:** o `<Link>` do Next faz prefetch automático **quando entra em viewport**. Em pages `force-dynamic`, o prefetch é "parcial" mas ainda dispara request no server; em pages sem `force-dynamic`, prefetch tenta materializar o RSC completo (queries incluídas). Uma lista com 5-10 links pode disparar 5-10 requests concorrentes que saturam o pool de serverless functions do Vercel.

**Detecção:** Chrome DevTools → Network → filtra por `_rsc` no nome. Se há requests que você não iniciou clicando, é prefetch.

**Fix padrão:**
- **`prefetch={false}`** no `<Link>` de listas grandes (5+ itens navegáveis).
- Cursor + `onClick` + `router.push` continuam funcionando para linha inteira clicável (regra UX universal).

**Casos históricos deste projeto:**
- Passo 4 do plano de perf (`6ba417e`) removeu `force-dynamic` — prefetch RSC full começou a saturar. Revertido em `f3ac25c`.
- Lista de versões (jul/2026) tinha `<Link>` em cada versão sem `prefetch={false}` — 33s de content download. Corrigido em `7b994f1`.

### B) Server round-trips em série ⚠️ ALTO IMPACTO

**Sintoma:** TTFB alto (500-1500ms) mesmo em query simples.

**Causa:** `requireSession()` → `loadSession()` fazia 3 queries encadeadas (`getUser` + `select profiles` + `select tenant_members`). Middleware chamava `getUser()` de novo. Total: 4 round-trips ao Supabase por navegação.

**Fix:**
- **RPC consolidada** — `public.get_session_context()` retorna profile + memberships + tenants em 1 shot. Já implementada em `20260727000001_perf_session_context_rpc.sql`.
- **Cache de sessão via `React.cache()`** — `loadSession` já é `cache()`d dentro de um request.

**Nunca:**
- Fazer `await getUser(); await from("profiles").select(); await from("tenant_members").select()` em série. Se precisar dos 3, faça `Promise.all` ou (preferido) crie uma RPC.

### C) N+1 queries / embed pesado

**Sintoma:** payload de resposta grande, Content Download alto, mesmo com poucas rows visíveis.

**Causa:** `.select("...embed:tabela(*)")` puxa arrays aninhados enormes. Ex.: lista de 4 versões com embed de itens gera JSON com 4 arrays de 40 itens = 160 objetos aninhados, mesmo que a UI só use `.length` e `.sum`.

**Detecção:** Response tab do Network → tamanho > 20KB pra listagem simples.

**Fix:**
- **Query separada agregada no client** — puxe só `versao_orcamento_id, total_orcado` num `.in([...])` e agregue com `Map`. Payload mínimo, mesma info.
- **RPC com sum agregado** — se for muito grande, use SQL: `SELECT versao_id, count(*), sum(total_orcado) FROM ... GROUP BY versao_id`.

**Nunca:**
- Usar embed só pra `.length` ou `.sum`. Puxe agregado.

### D) Cold start Vercel

**Sintoma:** TTFB varia — algumas requests 300ms, outras 1500ms sem padrão. Primeira request após inatividade sempre lenta.

**Causa:** Vercel Free/Hobby congela functions após uso. Cold start reativa a instância + carrega deps pesadas (ex.: ExcelJS ~500KB).

**Fixes possíveis:**
- Manter o código enxuto (menos deps = cold start mais rápido).
- **Edge runtime** onde possível (middleware, rotas leves). Cold start ~5x mais rápido.
- **Keep-warm cron** (`/api/health` acionado a cada 5min) — só se cold start virar problema recorrente.

**Detecção:** timing granular no server (console.log) — se `session` varia entre 100-1500ms sem lógica, é cold start.

### E) Payload de RSC gigante

**Sintoma:** Content Download > 1s pra menos de 10KB.

**Causa:** streaming do RSC serializa componentes lentamente OU o server está enrolando entre chunks (queries em série no meio do render).

**Fix:**
- Fazer todas as queries em paralelo (`Promise.all`) ANTES de qualquer renderização.
- Evitar `await` em series dentro de server components.
- Se tem componente pesado (drawer complexo), lazy-load com `dynamic()`.

### F) Sem `loading.tsx`

**Sintoma:** clique → nada acontece por 1-2s → página aparece.

**Causa:** Next segura URL antiga renderizada até nova terminar de gerar.

**Fix:** `app/(group)/loading.tsx` com skeleton (já temos em `app/(app)/loading.tsx`). Não resolve latência real, mas faz percepção parecer instantânea (~100ms).

### G) `force-dynamic` desnecessário

**Sintoma:** perde-se otimizações do Next (Partial Prerendering em Next 14+, cache RSC).

**Causa:** `export const dynamic = "force-dynamic"` explicitamente desabilita cache. Já ocorre implicitamente quando você usa `cookies()`/`headers()`.

**Fix:**
- Manter só quando necessário. Se removê-lo desatende alguma feature, é a página que precisa refatorar (usar `cookies()` sinaliza dynamic implicitamente e é mais correto).
- **Exceção**: se o Next tá fazendo prefetch RSC completo indesejado, `force-dynamic` funciona como "freio" — nesse caso, prefira `prefetch={false}` nos Links específicos e mantenha `force-dynamic` só onde de fato preciso.

**Caso histórico:** Passo 4 do plano de perf removeu `force-dynamic` de todas as pages — Next começou prefetch RSC full, sistema travou. Aprendemos: `force-dynamic` é uma defesa útil mesmo quando "redundante".

### H) RLS mal indexado / policy re-avaliando `auth.uid()` por linha

**Sintoma:** Supabase advisor acusa `auth_rls_initplan`. Query com muitos rows fica mais lenta que o esperado.

**Causa:** policies como `using (user_id = auth.uid())` re-executam `auth.uid()` por linha. Correto: `using (user_id = (select auth.uid()))`.

**Fix:** trocar `auth.uid()` por `(select auth.uid())` nas policies. Migration corretiva quando surgir.

**Detecção:** `mcp__supabase-write__get_advisors` type=performance.

**O mesmo vale para as NOSSAS funções de sessão, e o advisor não acusa.** `is_tenant_member(tenant_id)`, `is_tenant_admin/rh/financeiro(tenant_id)` e `session_role()` são `SECURITY DEFINER`: o Postgres não as "inlina", então dentro de uma policy rodam **uma vez por linha**, cada uma lendo `tenant_members` + `profiles`. Na policy, escreva:

| Em vez de | Use |
|---|---|
| `is_tenant_member(tenant_id)` | `tenant_id in (select current_tenant_ids())` |
| `is_tenant_admin(tenant_id)` | `tenant_id in (select current_tenant_ids_com_papel('administrador'))` |
| `is_tenant_rh(tenant_id)` / `is_tenant_financeiro(tenant_id)` | idem, com `'rh'` / `'financeiro'` |
| `session_role()` | `(select session_role())` |
| `can_access_empresa_regional((select auth.uid()), empresa_id, NULL::uuid)` | `coalesce(empresa_id in (select empresas_com_acesso_de_admin()) or empresa_id in (select empresas_do_membro()), false)` |
| `can_access_empresa_regional((select auth.uid()), empresa_id, regional_id)` | a forma de quatro conjuntos da migration `20261120100001` (admin, membro sem regional, linha sem regional, par empresa/regional) |
| `e_colega_de_tenant(id)` | `coalesce(id in (select colegas_de_tenant()), false)` |

**Atenção em tabela com dado pessoal** (freelancers, colaboradores, folhas, NFs de colaborador…): `tenant_id in (select current_tenant_ids())` sozinho libera a leitura para qualquer membro do tenant, exatamente como `is_tenant_member`. Use a forma com papel (`current_tenant_ids_com_papel('administrador' | 'rh' | 'financeiro')`). O `scripts/check-rls.sh`, no pre-commit, barra as duas formas sozinhas, em `create policy` e em `alter policy`.

O subselect que não cita a linha vira InitPlan e roda uma vez por consulta. Função que recebe coluna da linha continua por linha: troque por uma função que devolve o conjunto (como as acima) e compare a coluna com ele. Casos reais: [case study 4](#4-regras-de-leitura-checando-a-sessão-linha-por-linha-nov2026) e [case study 7](#7-lista-de-pps-do-contas-a-pagar-pagando-acesso-e-nomes-por-linha-nov2026).

### I) Server actions com N inserts em série

**Sintoma:** action lenta ao gravar múltiplos registros.

**Causa:** loop com `await supabase.from(...).insert(...)` em cada iteração = N round-trips.

**Fix:** `supabase.from(...).insert([...])` em bulk. Já usamos no `confirmarImportacao` (grupos, categorias, itens).

### J) Middleware fazendo trabalho pesado em toda request

**Sintoma:** TTFB base alto mesmo em rotas triviais.

**Causa:** middleware roda em cada request (matcher default). Se chamar Supabase/db, cada request paga.

**Fix atual:** middleware só chama `supabase.auth.getUser()` para renovar cookie — obrigatório pro Supabase SSR funcionar. Não adicionar mais nada aqui.

### K) `useEffect` client component lento na hydration

**Sintoma:** LCP alto no browser, drawer/modal demora pra abrir.

**Causa:** componente client pesado ou depende de fetch client-side sequential.

**Fix:** mais lógica em server component, `dynamic()` para componentes pesados, evitar cascatas de useEffect.

---

## Checklist antes de merge

Copie e cole isso em cada PR que toca em UI ou backend:

**UI:**
- [ ] Adicionei `<Link>` em lista? Se sim, considerei `prefetch={false}`? Se a lista tem 5+ itens navegáveis, é default.
- [ ] Row/card inteiro é clicável (regra UX) e ações inline usam `stopPropagation`?
- [ ] Tem `loading.tsx` cobrindo a rota (herda do `app/(app)/loading.tsx` a menos que precise específico)?
- [ ] Componentes pesados (Excel, calendários, editores) usam `dynamic()`?

**Backend / Server components:**
- [ ] Todas as queries independentes estão em `Promise.all`, não em série?
- [ ] Se puxa dados só pra contar/somar, uso query agregada (não embed)?
- [ ] Server action começa com `requireSession()` (para audit + cache dedupe) e faz `revalidatePath` no fim?
- [ ] Se cria RPC nova, foi checada com `get_advisors`?

**Migrations:**
- [ ] Toda tabela nova tem `GRANT select, insert, update, delete ... TO authenticated` (RLS ≠ GRANT).
- [ ] FKs importantes têm índice (`create index on tabela(fk_col)`).
- [ ] Policies RLS usam `(select auth.uid())`, não `auth.uid()` direto.
- [ ] Policies de SELECT usam `tenant_id in (select current_tenant_ids())` e `(select session_role())`, nunca `is_tenant_member(tenant_id)` ou `session_role()` soltos (seção H).

**Antes de commitar mudança de rota:**
- [ ] Rodei o smoke test manual: `/orcamentos` → `/orcamentos/[id]` → versão → voltar. Tempo aceitável em cada passo?

---

## Ferramentas de diagnóstico

1. **Chrome DevTools → Network** — filtre por `_rsc` (RSC prefetches) e `.js` (chunks). TTFB e Content Download são as duas métricas principais.
2. **Vercel → Functions → Runtime Logs** — `console.log("[timing]", ...)` no server aparece aqui. Padrão: `[<domínio>.<contexto>.timing] {json}`.
3. **`mcp__supabase-write__get_advisors`** — checa security + performance no schema. Rodar após qualquer migration.
4. **`mcp__supabase-write__execute_sql`** — simular sessão de usuário (`set local role authenticated; set local "request.jwt.claim.sub" = '<uuid>'`) para reproduzir queries com RLS.

---

## Histórico de regressões (case studies)

Case studies documentam decisões erradas. Sempre atualizar aqui quando algo travar.

### 1. Passo 4 de perf (jul/2026) — removi `force-dynamic` sem entender o efeito no prefetch

**Sintoma:** navegação levou 4-8s após deploy.

**Diagnóstico:** sem `force-dynamic`, Next fazia prefetch RSC completo (com queries) de todas as rotas visíveis. Vercel Free pool saturou.

**Fix:** revert `6ba417e` → `f3ac25c`.

**Aprendizado:** `force-dynamic` não é só sobre cache — funciona como freio de prefetch descontrolado. Só remover com `prefetch={false}` nos Links pra compensar.

### 2. Lista de versões (jul/2026) — Links de versão + embed pesado

**Sintoma:** RSC de 33.62s pra 2.9KB. Content Download absurdo.

**Diagnóstico:**
- Cada `<Link>` do card de versão fazia prefetch em viewport.
- Página do orçamento fazia embed puxando todos os itens de todas as versões pra somar total.
- Combinação: N prefetches concurrent × query pesada por prefetch.

**Fix (`7b994f1`):**
- `prefetch={false}` nos 2 `<Link>` do card de versão.
- Query separada agregada no client (só `versao_orcamento_id, total_orcado`).
- Timing granular pra medir.

**Aprendizado:** listas navegáveis com queries pesadas por trás precisam **sempre** de `prefetch={false}`.

### 3. Convite quebrado com service_role sem GRANT (jul/2026)

**Sintoma:** `permission denied for table profiles`.

**Diagnóstico:** service_role bypassa RLS mas **não** GRANT.

**Fix:** migration `20260725000001_grants_service_role.sql` com `ALTER DEFAULT PRIVILEGES`.

**Aprendizado:** RLS ≠ GRANT. Regra já registrada.

### 4. Regras de leitura checando a sessão linha por linha (nov/2026)

**Sintoma:** sistema lento à tarde; pergunta se precisava de máquina maior na Supabase (Small, 2 núcleos compartilhados, 2 GB). Em 16/11 foram ~1.300 requisições acima de 2 s; o pico (15h) teve páginas de 1.000 linhas do orçado levando 7–8 s.

**Diagnóstico:** não era a máquina. Banco de 203 MB inteiro em memória, 33 de 90 conexões, e a RPC leve `get_session_context` em ~20 ms de mediana até nos piores 15 minutos. As lentas eram leituras grandes, e o custo estava nas policies: 148 policies de SELECT chamavam `is_tenant_member`/`is_tenant_admin`/`is_tenant_rh`/`is_tenant_financeiro(tenant_id)` e `session_role()` sem subselect, uma vez por linha. `tenant_members` (106 linhas) teve 317 milhões de leituras de índice desde julho.

**Fix:** migration `20261116990001_rls_leitura_checa_sessao_uma_vez.sql`. Troca mecânica para a forma de conjunto (tabela da seção H), com a função nova `current_tenant_ids_com_papel`. Antes de aplicar, cada policy foi avaliada linha a linha com o texto antigo e o novo para 14 usuários (um por papel e situação, nos dois tenants): zero divergências. Ganho medido com o usuário administrador: página do orçado 187 → 6 ms, realizado 179 → 4 ms, itens de versão 175 → 4 ms, `historico_movimentos` 46 → 3 ms, `fornecedores` 41 → 3 ms; `pedidos_compra` e as views do financeiro ganharam ~1,8×. O resto delas é `can_access_empresa_regional` por linha.

**Aprendizado:** antes de trocar de máquina, compare uma consulta leve com as lentas no `edge_logs`; se a leve segue rápida no pico, o gargalo é consulta. E policy nova nunca chama função de sessão sem `(select ...)`.

### 5. Lista do extrato varrendo o histórico inteiro, duas vezes (nov/2026)

**Sintoma:** a lista da Conciliação (`vw_extrato_linhas` por conta) levava ~210 ms sozinha, média de 0,95 s e picos de 3,1 s sob carga, e não melhorou com o caso 4.

**Diagnóstico:** a coluna `conciliada` era `EXISTS(lançamentos) OR EXISTS(histórico)`. EXISTS dentro de OR não vira semi-join, e o Postgres escolheu a forma "hashed SubPlan": varreu os 70 mil movimentos de `historico_movimentos` (~83 ms) duas vezes por consulta, uma no filtro e outra na coluna, ignorando o índice parcial em `extrato_linha_id`.

**Fix:** migration `20261116990002_extrato_conciliada_pelo_indice.sql`. Cada EXISTS virou `coalesce((select true ... limit 1), false)`, uma subconsulta escalar, que não tem forma "hashed" e consulta o índice só para as linhas pedidas. Resultado conferido para 14 usuários: zero divergências. Lista 210 → 36 ms, pendentes dos Mútuos 154 → 41 ms; contagens do tenant inteiro ficaram iguais.

**Aprendizado:** em view, coluna calculada com `EXISTS ... OR EXISTS ...` sobre tabela grande merece um `explain analyze`. Se aparecer `hashed SubPlan` com `Seq Scan` na tabela grande, troque pela subconsulta escalar com `limit 1`.

### 6. Saldos dos dias em aberto recalculando tudo por dia (nov/2026)

**Sintoma:** `saldos_dos_dias_em_aberto` (Conciliação) levava ~27 ms por dia em aberto: 221 ms com 8 dias, e piorava a cada dia sem conciliar (média 0,6 s e picos de 1,8 s sob carga).

**Diagnóstico:** a função chamava `_condicoes_do_fechamento` uma vez por dia. Cada chamada refazia, desde o início da conta, as somas do extrato, dos lançamentos e da cauda do histórico, e ainda duas contagens que a tela não usa.

**Fix:** migration `20261116990003_saldos_dos_dias_em_aberto_numa_passada.sql`. Cada fonte é lida uma vez, agrupada por dia, e cada dia soma o que veio até ele. Conferido em todos os 78 dias de extrato das 6 contas com importação: jsonb idêntico. Conta principal, 29 dias: 392 → 10 ms.

**Aprendizado:** função que chama outra "por dia" (ou por item) dentro de um `lateral` repete o trabalho inteiro N vezes; calcule por conjunto. E CTE usada dentro de subconsulta correlacionada precisa de `as materialized`: sem isso o Postgres a reexecuta a cada linha (aqui, 96 ms em vez de 10).

### 7. Lista de PPs do Contas a Pagar pagando acesso e nomes por linha (nov/2026)

**Sintoma:** depois dos casos 4 a 6, a última rota lenta era a lista de PPs do financeiro (`SELECT_PP_DO_FINANCEIRO`, páginas de 1.000): ~200 chamadas por tarde, média 1,6 s, ~100 acima de 2 s.

**Diagnóstico:** medida por partes, a PP sozinha custava 40 ms; os anexos com nota somavam +470 ms, os eventos +270 ms, o job +120 ms e os 8 nomes de pessoas +110 ms. Todos pagavam as duas checagens que o caso 4 deixou por linha: `can_access_empresa_regional` (PPs, jobs, projetos, orçamentos, lançamentos…) e `e_colega_de_tenant` (profiles, em todo embed de nome).

**Fix:** migration `20261120100001_rls_acesso_empresa_e_colegas_uma_vez.sql`: 15 policies de SELECT passam a comparar a coluna com conjuntos calculados uma vez (funções novas `empresas_com_acesso_de_admin`, `empresas_do_membro`, `empresas_do_membro_sem_regional`, `empresas_e_regionais_do_membro`, `colegas_de_tenant`). Conferido antes de aplicar com os 210 usuários (406 mil linhas, zero divergências) e, para o vínculo por regional, que ninguém tem hoje, por tabela-verdade (81 combinações). Aplicada em 23/11 (prova refeita no dia com 213 usuários; depois de aplicar, mesma foto de quem vê o quê nas 15 tabelas). Lista de 1.000 PPs medida com as regras novas: ~1,07 s → 0,15 s (a PP sozinha 40 → 3 ms; com os anexos com nota 508 → 106 ms).

**Aprendizado:** embed de nome (`responsavel:profiles!…(nome)`) parece barato, mas passa pela policy de `profiles` em cada linha; numa lista com 8 nomes por item, é a policy dela que pesa. Quando um caminho da regra não aparece nos dados reais, prove por tabela-verdade.

### 8. Memory commitment SEVERE e `work_mem` baixo demais para as views pesadas (nov/2026)

**Sintoma:** uma produtora (produtora) relatando travamento recorrente ao usar Pedidos de Compra; o dashboard do Supabase marcando **Memory commitment SEVERE** com picos acima do limite e **Disk IO Balance 99%**. Nos logs, nada do lado dela: 3.633 requisições/dia, todas `2xx`, p95 ~200 ms — mas `storage.search` subindo para **20 s** em momentos de pico. Compute Small (2 GB RAM, 2 GB disk gp3), em sa-east-1.

**Diagnóstico:** `pg_stat_database` mostrava **1.287 GB em temp files acumulados** e **295.919 arquivos temporários** criados desde julho/2026. Cache hit ratio 100% (índices OK), pool folgado (6/90). O gargalo não era índice nem conexão: era `work_mem = 5 MB`, pequeno demais para as views e funções pesadas (`vw_saves_por_job`, `saldos_dos_dias_em_aberto` lendo 53 M blocos em 1.549 chamadas, `orcamento_esta_vazio` com máx 5,17 s). Cada vez que uma dessas query precisava de mais de 5 MB para sort/hash, o Postgres despejava o resultado parcial em disco — operação ~1000× mais lenta que RAM. Isso saturava os 3.000 IOPS do gp3, puxando o Disk IO Balance para 99%, e qualquer ação da uma produtora que passasse por `storage.search` + RLS + RPCs (abrir pedido de compra, visualizar anexos) congelava o browser. O pico de SSR dela (1.587 hits/h) não era anômalo (outros usuários faziam 3.247/h e não reclamavam), mas o fluxo dela concentrava as queries que mais dependem de `work_mem`.

**Fix:** ADR [278](decisions/278-work-mem-e-plano-de-mitigacao-memory-pressure.md). Etapa 1 aplicada em 2026-11-25:

```sql
alter database postgres set work_mem = '8MB';
```

Via MCP com o role `postgres`. `ALTER SYSTEM` é bloqueado pelo Supabase gerenciado (`42501: permission denied`); `ALTER DATABASE postgres` passa e persiste em `pg_db_role_setting`, aplicando-se a toda conexão nova. Zero downtime. Pior caso teórico de RAM: 90 × 8 × 2 = 1,44 GB em 2 GB, com margem. Baseline gravado (295.919 temp files, 1.287 GB, 15,28 M transações) para reavaliar em 24-48 h. Etapas 2-5 do plano (otimizar `saldos_dos_dias_em_aberto`, `orcamento_esta_vazio`, `trava_do_cancelamento_do_job`; materializar `vw_saves_por_job`; agregar RPCs do dashboard de job) ficam em aberto. Upgrade de compute para Medium (+~$60/mês, 4 GB RAM) fica reservado para quando couber ou se a Opção A não for suficiente.

**Aprendizado:** antes de concluir que "é o navegador da usuária" ou "é a máquina do Supabase", olhe `pg_stat_database.temp_bytes` e `temp_files` e compare com `work_mem`. Se o acumulado estiver na casa dos gigabytes em semanas, o `work_mem` está subdimensionado para o workload — mesmo que o "Memory usage" no dashboard pareça OK na média, os picos são em ops de sort/hash, não no uso constante. `ALTER SYSTEM` não funciona no Supabase gerenciado: use `ALTER DATABASE` ou o painel. E `Disk IO Balance` acima de 90% no dashboard é o alerta precoce de temp files saturando o gp3 — não espere o cliente reclamar.

Regra operacional nova: **scripts `do $f$` de auditoria que impersonam usuários e fazem `hashtext` em todas as tabelas** (como o visto em `pg_stat_statements` que levou 87 s) **não rodam em horário comercial**. Trava o DB enquanto executa.

### 9. Fluxo de caixa em 40 s: a view inteira recalculada a cada página de mil (nov/2026)

**Sintoma:** `/financeiro/fluxo-caixa` levava ~30–40 s para abrir na produção (26/11, depois que voltou a funcionar com a migration `20261126100003`).

**Diagnóstico (30/11, medido):** nos `edge_logs`, a página fazia **8 leituras em série** da `vw_fluxo_caixa` (offset 0 a 7000, 7.495 linhas na janela), cada uma de ~5 s (7–8 s sob carga). A ordenação é por colunas calculadas (`data_evento` sai de `CASE`, janela de pagamento, fatura do cartão), então **cada página recalcula a view inteira** e só depois corta as suas mil linhas. O Fiscal (`carregarFiscalDoFluxo`, ~1,7 s) e as outras leituras rodavam em paralelo e não pesavam. Dentro dos 5 s de cada leitura, `EXPLAIN ANALYZE` por ramo (`origem_tipo = ...` empurra o filtro para um ramo só):
- `_historico_previsoes_pagas(NULL)` **2,68 s**: o CTE `prev_nf` (usado uma vez) foi desdobrado dentro do join com as NFs pagas, e a regex `_numeros_de_nf` rodou para cada **par** previsão × NF (722 × 78, ~56 mil vezes, "Rows Removed by Join Filter: 54748");
- os CTEs do centavo do rateio (`avulsa_ajuste`, `titulo_ajuste`) desdobrados no lado de dentro de um nested loop: refeitos 217 e 221 vezes (**1,07 s** e **0,30 s**, `loops=217`);
- `_previsao_de_nf_lancada` (SECURITY DEFINER, não "inlina") chamada nas ~5 mil linhas da planilha (0,18 s), embora só possa dar verdadeiro na linha REC com job.

**Fix:**
- Migration `20261130990001_fluxo_de_caixa_calcula_uma_vez.sql`: `prev_nf as materialized` (com o filtro que o `casa` já aplicava), os cinco `*_ajuste AS MATERIALIZED` e `grupo = 'REC' AND job_chave IS NOT NULL AND _previsao_de_nf_lancada(...)`. Troca feita sobre a definição viva da view, só nos trechos. A view: 4,80 s → 1,28 s; a função: 2,68 → 0,22 s (ganham também `historico_dre`, `historico_regional`, `historico_rentabilidade_jobs` e as views do caixa por job).
- Migration `20261130990002_fluxo_de_caixa_numa_leitura.sql`: RPC `fluxo_caixa_do_periodo(tenant, início, fim, empresas)` que devolve a janela num JSON só (o teto de mil linhas não corta um valor escalar), com as mesmas colunas, filtros e ordem; checa o tenant de quem chama. A página troca o laço de páginas por ela.

**Conferência:** a view inteira (7.905 linhas, todos os tenants e datas, todas as colunas) idêntica antes e depois (`EXCEPT ALL` nos dois sentidos, em transação desfeita); a janela da página com o mesmo md5 das 8 páginas lidas antes (7.495 linhas); na tela, a produção (código antigo) e o dev (RPC) com a tabela idêntica — +6 e +12 meses com todos os grupos abertos (6.546 linhas) e com o filtro da CCH (1.326). Tempo na produção, só o banco: 8 × 4,8 s = 38,2 s → 8 × 1,17 s = 9,4 s com o código antigo → uma leitura de 1,5 s (3 MB de JSON) com a RPC. A página inteira na produção (Chrome, logado): ~40 s → 14,0 s com o banco corrigido e o código antigo → **2,9–3,1 s** depois do deploy (5,3 s na primeira, com a função fria da Vercel). A RPC vista da Vercel leva ~2,2 s e é agora o caminho mais longo; o Fiscal (~1,7 s) corre junto.

**Aprendizado:**
- View pesada com ordenação por coluna calculada **não se pagina com `range`**: cada página paga a view inteira. Leia numa vez só (RPC que devolve JSON) ou ordene por algo indexado.
- CTE usado **uma vez** é desdobrado pelo Postgres (PG 12+). Se ele carrega uma função cara (regex, SECURITY DEFINER) ou uma janela (`row_number() over`), e cai do lado de dentro de um join, o custo se multiplica. `AS MATERIALIZED` fixa o cálculo uma vez. Sinal no plano: `Rows Removed by Join Filter` na casa das dezenas de milhares, ou `loops=` igual ao número de linhas do ramo num `Subquery Scan`/`WindowAgg`.
- Para achar o ramo lento de uma view com `UNION ALL`, filtre por uma coluna constante do ramo (`origem_tipo = 'x'`) e meça um por um; o que sobra fixo em todos (~200 ms aqui) é o que não se poda (CTE comum, planejamento).

### 10. Conciliação automática: leituras em fila e volume que só cresce (dez/2026)

**Sintoma:** a aba Conciliação automática (`/financeiro/conciliacao?aba=banco`) e cada clique de conciliar ficavam lentos. Medido na produção em 04/12, na California Santander: **4,8 s** até a aba ficar pronta, sendo ~3,3 s de servidor, **3,9 MB** de dados para o navegador e ~1,5 s de navegador travado (frames de 1.021 e 467 ms). Cada ação de conciliar refaz a página uma vez (o RPC em si leva ~0,1 s). Não é render duplo: o `router.refresh()` depois de uma action com `revalidatePath` não renderizou duas vezes no log de um clique real. ⚠️ **Correção de 10/12/2026:** isso vale para o "Conciliar" de uma linha, que não chama `router.refresh()`; as outras ações da aba montavam a página duas vezes, e o "Conciliar tudo", uma por linha (case study 12).

**Diagnóstico:** ≈170 pedidos ao banco por abertura, em ondas que esperavam a anterior inteira (`carregarBancoDaConciliacao`: 4 rodadas), páginas lidas uma depois da outra (`todasAsPaginas`, `todasAsLinhas`), a leitura dos ligados e a "como no Extrato" pegando os mesmos lançamentos duas vezes, em série, e os títulos lendo as **935 PPs** aprovadas e pagas, com todos os detalhes (1,3–1,4 s), para usar **204**. O RLS das tabelas lidas já estava no formato `(select ...)`.

**Fix (fase 1, só a forma de ler):**
- `titulos-dados.ts`: só a PP com parcela em aberto fora do cartão (`abertas:pedidos_compra_parcelas!inner(id)` com `pago_em` e `fatura_cartao_id` nulos); `parcelas` continua com todas, para o "N de M".
- `banco-dados.ts`: cada leitura começa quando tem o que precisa (a cauda depois da conta, o saldo depois das importações, o mútuo depois das linhas, os acertos/centros/regionais logo de cara); ligados e "como no Extrato" numa leitura só, pela linha; páginas 3 de cada vez.
- `lib/supabase/todas-as-linhas.ts`: `todasAsLinhasEmParalelo` (novo, aditivo), usado nos fornecedores (~3.300) e nas baixas a pagar.

**Conferência:** a saída das duas funções, antiga e nova, comparada campo a campo nas 4 contas com extrato da produção (com e sem os dias em aberto) e nos títulos: **idêntica**; o mesmo logado como `admin@sandbox.local` (caminho com RLS). Tempo das duas leituras juntas, medido daqui contra o banco de produção, 5 rodadas: **~4,6–5,0 s → ~4,3 s**.

**Aprendizado:**
- Tirar a fila ajudou pouco porque o gargalo virou **trabalho no banco**: na máquina Small (2 núcleos), 20 pedidos pesados ao mesmo tempo levam 0,6–1,8 s cada. O que sobra é volume: 1.710 linhas do extrato (pendentes + resolvidas desde o último fechamento, para uma tela que mostra um dia), ~1.200 lançamentos com o embed do Extrato, histórico de 1,7 MB. Esse volume cresce a cada dia até o próximo fechamento — é a fase 2.
- `Promise.resolve(builder)` quando a mesma consulta do supabase-js é esperada por mais de um caminho: o builder refaz o pedido a cada `then`.

**Fase 2, primeira parte (04/12/2026): o Extrato não lê mais o banco inteiro.** Desde a decisão 234 o Extrato não mostra o extrato do banco, mas a página ainda rodava `carregarBancoDaConciliacao` inteiro (linhas, cauda, ~14 lotes de lançamentos, mútuos) só para o número do selo da aba Conciliação automática. Agora o Extrato chama `contarPendentesDoBanco`: duas contagens (`count: "exact", head: true`) com a mesma regra (pendente = nem conciliada nem ignorada, a partir do início da conta; "novo" sem importação). Conferido nas 19 contas ativas (produção e Sandbox): o mesmo número em todas; a parte do banco no Extrato caiu de 0,8–3,5 s para 0,1–0,5 s, medido daqui. Onde a CPU do banco vai numa abertura da Automática (`pg_stat_statements`): ~1,5 s no "como no Extrato" das linhas conciliadas (14 lotes × ~109 ms), ~0,5 s nas baixas a pagar dos Títulos (todas as baixas da história, ~174 ms por página); o resto é pequeno.

**Fase 2, segunda parte (04/12/2026): o "como no Extrato" numa consulta só.** Os sete campos que a Automática mostra de cada lançamento (fornecedor, job, quantos jobs, regional, tipo, trimestre, subtipo) saíam da leitura inteira do Extrato (`SELECT_LANCAMENTO_LINHA` + `montarLinhasDeLancamentos`) em lotes de 150, mais `vw_lancamento_origens` e jobs por lote. Agora vêm da função `conciliacao_como_no_extrato` (migrations `20261204970001` e `20261204970002`), SECURITY INVOKER, chamada por POST (os ids vão no corpo: acabou o limite de endereço que pedia os lotes) e paginada pelo corte de 1.000. A mesma consulta em SQL puro leva ~11 ms contra ~1,5 s de CPU das 14 consultas com embeds.

- ⚠️ **A regra está em dois lugares**: a função repete a de `montarLinhasDeLancamentos`. Os dois lados têm o aviso; quem mudar um muda o outro.
- **A ordem importa**: a leitura antiga devolvia os ligados de cada linha na ordem física da tabela (sem `ORDER BY`), e a tela mostra o subtipo e a descrição do primeiro que não é juros. A função devolve `ordem` (`row_number() over (order by ctid)`) e o código ordena por ela. Achado pela comparação de ponta a ponta, não pela de campos.
- **Conferência**: os sete campos de todos os 1.855 lançamentos dos dois tenants, antiga × função, sem diferença (inclui 71 rateados, 8 mútuos, 272 transferências, 9 com trimestre, 4 com vários jobs); o carregador inteiro, antigo × novo, nas 19 contas com e sem os dias em aberto, sem diferença; o mesmo logado como `admin@sandbox.local` (RLS). Fora disso só a ordem de `mutuo.partes`, que já variava entre duas leituras antigas seguidas (não vem desta mudança). Santander, medido daqui: carregador do banco ~3,0 s → ~1,9 s.

**Fase 3 (04/12/2026): o navegador travado.** Na produção, abrir a Automática da Santander travava o navegador num quadro só de **3,6 s** (`long-animation-frame`, agendador do React): a tela ficava pronta em 6,8 s. O motor sozinho é ~0,3 s. Para achar o resto, a aba foi renderizada em Node (`renderToString`, com os dados reais salvos e um substituto de `next/navigation`) com `--cpu-prof`: ~1,1 s de ~1,5 s estavam em `donosDaPlanilha` (`lib/conciliacao/planilha-de-titulo.ts`), que comparava 1.497 linhas da planilha × 815 títulos normalizando os dois textos (`normalize("NFD")` + duas regex) a CADA par. Fix: cada texto normalizado uma vez por chamada, a chave titular+descrição num `Map` com o primeiro título (o mesmo que o `find` achava), as partes do nome guardadas; e `somaDias` do motor guardado por data e deslocamento (pura). Conferência: HTML do render, saída inteira do motor e mapa de donos idênticos antes × depois nos dados reais; 69 testes de `lib/conciliacao`. Render em Node: **1.494 ms → ~260–400 ms**; `donosDaPlanilha` 1.072 ms → 33 ms.

**Aprendizado:** função de comparação "todos contra todos" com normalização dentro do laço é O(n×m) normalizações; com o volume da conciliação (milhares × centenas) passa de 1 s. Normalize uma vez, fora do laço; quando o laço é um `find` por chave, troque por `Map` do primeiro.

### 11. Conciliação automática: um dia por vez (dez/2026)

**Sintoma:** o volume do caso 10 continuou crescendo. Em 10/12, na California Santander, abrir a aba levava 6,6 a 12 s na produção, com **4,8 MB** de dados e ~107 pedidos ao banco de uma vez na máquina Small (2 núcleos). A aba carregava todas as linhas do extrato desde o início da conta (**2.422 linhas, 1,9 MB**, ~1.700 novas por mês) a cada abertura e a cada clique, para mostrar um dia. Nenhuma conta tem mês fechado, e fechar o mês foi descartado como solução (a empresa cresce).

**Fix:** a página traz as pendentes de qualquer data, as linhas completas só do dia aberto e um resumo por dia dos outros.
- Migration `20261210950001_conciliacao_linhas_por_dia.sql`, três funções só de leitura, SECURITY INVOKER: `conciliacao_resumo_dos_dias` (por dia: linhas, resolvidas, soma), `conciliacao_linhas_do_dia` (pendentes + o dia; sem dia, o primeiro do período aberto) e `conciliacao_linhas_para_troca` (as linhas de outros dias que o "Trocar pela baixa" procura, pelo valor das baixas sem linha).
- `banco-dados.ts`: com `diasAbertos`, o modo `dia`; a planilha ligada (`historico_movimentos` com linha do banco) vem só das linhas carregadas. `carregarLinhasDosDias` + a rota `GET /api/financeiro/conciliacao/linhas-dos-dias` entregam um dia quando a pessoa chega nele. A aba Títulos e o selo do Extrato usam os caminhos de antes.
- Tela (`dia-a-dia.tsx`, `usar-linhas-por-dia.ts`, `linhas-por-dia.ts`): a barra de dias e os meses saem do resumo; o saldo depois de cada linha parte do saldo do fim do dia (`saldoNoFimDoDia`: a base do fechamento andada pela soma dos dias); o dia vizinho é adiantado; "Todos os dias" carrega tudo só no clique. O motor não roda de novo quando um dia chega: a linha que chega é resolvida (`resultadoSemMotor`).

**Conferência:** antiga × nova nos dados reais (só leitura), nas contas com extrato da produção (Santander, GoCrazy, BB) e do Sandbox: para **cada dia em aberto** (25 na Santander), as linhas, a ordem, o saldo depois de cada linha (com a base em três dias diferentes e sem saldo), o "N de M", os totais, a barra de dias, os meses com as faltas e a troca pela baixa; mais o resultado do motor e os campos que não deviam mudar. **Sem diferença.** No navegador, logado no Sandbox: trocar de dia, desfazer, conciliar de novo, "Todos os dias", recarregar e trocar de aba.

**Medição (Santander, 10/12):**

| | Antes | Depois |
|---|---|---|
| Dados do banco na aba (carregador, do Mac) | 3.078 KB, sendo 1.889 de linhas | 1.171 KB num dia comum (08/12), 1.370 no primeiro dia (03/11, 270 linhas) |
| Resposta de dados da aba (RSC, servidor local) | 4,48 MB | 2,58 MB (dia comum) a 2,81 MB (03/11) |
| HTML da abertura (servidor local) | 5,83 MB | 3,97 MB |
| Tempo de servidor (RSC, servidor local) | ~4,0 s | ~3,5–3,7 s (dentro da variação) |
| Maior quadro travado na abertura (servidor local) | ~1,4 s | ~1,4–1,6 s (igual) |
| Trocar de dia | na hora (tudo na mão) | na hora no dia adiantado; no que não estava, um pedido (média de 471 ms nos 25 dias, direto no banco; 0,45–0,95 s na produção) |

O ganho é o tamanho e o fim do crescimento (a resposta deixou de depender do mês); no servidor local, o tempo de servidor e o travamento da abertura não mudaram, porque não vêm das linhas (títulos e motor).

**Na produção, depois do deploy (10/12, `54be715a`, mesmo método do caso 10, sessão logada, só leitura):**

| | Antes (10/12 de manhã) | Depois |
|---|---|---|
| Resposta de dados da aba (RSC) | 4,8 MB em 2,8–3,9 s | 2,60 MB num dia comum (08/12) e 2,98 MB no maior dia (09/11, 371 linhas), em 2,4–2,9 s |
| HTML da abertura | completo em 5,2 s | 3,4–4,0 MB (0,5 MB na rede), completo em 5,1–5,4 s |
| Tela visível / quieta | ~6,6 s / 8,1 s | 4,4–5,9 s / 5,7–6,8 s |
| Maior quadro travado na abertura | — | ~0,65 s (travado ao todo ~1,0 s) |
| Um dia pedido à parte | — | 0,45–0,95 s (23 a 376 KB); o primeiro pedido depois do deploy, 1,1 s |

As medidas de antes e de depois foram em horas diferentes do mesmo dia: a diferença de tempo de servidor (~0,5 s) pode ter carga do banco no meio. O tamanho não depende disso. Nenhuma releitura extra da página depois da abertura.

**Aprendizado:**
- **No Next 14, não troque o endereço (`history.replaceState`) com Server Action em curso.** O roteador acompanha o `replaceState` (vira `ACTION_RESTORE`), e a fila dele (`action-queue.js`) descarta a Server Action pendente e marca `needsRefresh`: sai uma releitura inteira da página. A primeira versão punha o dia aberto no endereço para a releitura depois de cada ação já trazer o dia; como a aba tem Server Action em curso quase sempre (o plano de contas ao abrir, o acerto de cada linha salvo enquanto a pessoa trabalha), cada abertura rendia uma segunda leitura de ~3 s. O dia aberto foi para um cookie da conta (`cookieDoDia`), gravado a cada troca de dia e apagado ao sair da aba; o endereço não muda.
- `components/top-progress-bar.tsx` acende em qualquer `replaceState` para endereço diferente do atual, mesmo sem navegação.
- **Dado adiantado não vai para o estado.** O dia vizinho guardado em `useState` redesenhava a tabela inteira ao chegar (quadro de ~280 ms no modo de desenvolvimento) sem mudar nada na tela. Fica num `ref`, e só o dia em que a pessoa está avisa a tela.
- **A tabela não desmonta enquanto o dia carrega** (fica escondida): ela guarda o que a pessoa acertou e ainda não conciliou, e remontar perderia isso até a próxima releitura.
- Compare o que a tela deriva (saldo de cada linha, barra, meses), não só os campos: é onde um dia a menos mudaria o resultado.

### 12. Conciliação automática: uma leitura da página por gesto (dez/2026)

**Sintoma:** cada ação da aba (desfazer, ignorar, ligar, lançar pela regra) e o "Conciliar tudo" pareciam mais lentos do que uma abertura. Nos registros do banco (edge logs, uma chamada de `condicoes_do_fechamento` por página montada):
- **"Desfazer" e as outras ações do `executar`/`rodar`: a página inteira montada duas vezes, ao mesmo tempo**, a ~0,8 s uma da outra (as ~100 consultas em dobro nos 2 núcleos).
- **"Conciliar tudo" de 7 linhas (produção, 09/12, 17h35): 7 páginas inteiras em 14 s**, uma por linha, com a conciliação seguinte disputando o banco com a página da anterior (`lancar_pela_regra` levou 1.075 ms no meio, contra 93 ms sozinha).

**Diagnóstico:** no Next 14, a Server Action que chama `revalidatePath` (de qualquer caminho) devolve na própria resposta a página em que a pessoa está, montada de novo (`action-handler.js`: `skipFlight: !pathWasRevalidated`). As ações da conciliação revalidam; a tela ainda chamava `router.refresh()` depois (duas montagens); e os laços (o "Conciliar tudo", o "Conciliar os N", a remessa grande em partes de 20, o "Retirar este extrato") chamam uma ação por item (uma montagem por item). O caso 10 tinha descartado o "render duplo" olhando só o "Conciliar" de uma linha, que chama a ação sem `router.refresh()` e por isso monta uma vez.

**Fix:** a ação grava sem montar a página, e a tela relê uma vez no fim do gesto.
- `lib/releitura.ts` (nasceu em `conciliacao/releitura.ts`): `semRevalidar(acao)` (um `AsyncLocalStorage`) e `aTelaRele()`; os três `revalidar()` das ações da conciliação não revalidam dentro dele.
- `conciliacao/actions-sem-releitura.ts`: as mesmas ações, com os mesmos argumentos, embrulhadas em `semRevalidar`. A aba (`aba-banco.tsx`, `dia-a-dia.tsx`) e o "Conciliar tudo" da tabela chamam por ali; `PropsDaFila.reler` dá à tabela a releitura do fim.
- As outras telas e o "Conciliar" de uma linha seguem como estavam (a ação revalida e a resposta traz a página: uma montagem).
- `router.refresh()` também esvazia o cache de páginas do navegador (`refresh-reducer.js`: `prefetchCache = new Map()`), que era o outro papel do `revalidatePath`; as telas do financeiro são `force-dynamic`, sem cache no servidor.

**Conferência (Sandbox, servidor local, e os registros do banco):** "Desfazer" e "Ignorar": 1 chamada da ação (resposta de 0 KB) + 1 releitura, contra 2 páginas antes; "Conciliar tudo" de 2 linhas: 2 chamadas + 1 releitura, contra 2 páginas. A tela termina com o mesmo estado (contagem do dia, linha conciliada, aviso). 1.488 testes, typecheck e lint limpos.

**O que não entrou:** as ações de outros módulos abertas pelos diálogos da aba (a baixa real, cancelar baixa, avulso, mútuo) continuavam trazendo a página na resposta, e a aba relia depois: duas montagens (resolvido no case study 14). E toda ação ainda relê a página inteira uma vez (~2,5 s na Santander); atualizar só o que mudou pede refazer como a aba guarda os dados.

**Aprendizado:**
- **`revalidatePath` numa Server Action monta a página atual na resposta.** Somado a um `router.refresh()`, são duas; num laço, uma por volta. Um gesto, uma leitura: ou a ação revalida e a tela não relê, ou a tela relê e a ação não revalida.
- Para contar montagens de uma página nos registros do banco, escolha uma consulta que ela faz uma vez só (aqui, `condicoes_do_fechamento`) e conte depois de cada ação.

### 13. Conciliação automática: o dia com muitas pendentes travava o navegador (dez/2026)

**Sintoma:** na produção, trocar para o dia 08/12 da California Santander (234 linhas do banco, todas pendentes; 482 linhas na tabela) travava o navegador **12 a 15 s num quadro só** (`long-animation-frame` de 15.319 e 11.874 ms), sem nenhum pedido ao servidor. O dia 03/11 (270 linhas, todas conciliadas) levava ~1 s. E o travamento se repetia a cada releitura da página naquele dia. Investigando, apareceu um segundo: na Santander GoCrazy o motor levava **79 a 82 s** para rodar (Automática e aba Títulos).

**Diagnóstico** (a tabela do dia desenhada em Node com os dados reais, `renderToString` + `--cpu-prof`, como na fase 3 do caso 10): 6,3 s de desenho, quase tudo em formatar número.
- **O conteúdo dos pop-ups era montado com eles fechados.** O JSX dentro do `PopoverContent` é criado pelo componente de fora a cada desenho, mesmo sem aparecer. Cada linha pendente montava a lista do "Adicionar lançamento" (até 300 lançamentos, cada um com valor formatado, mais contagens e o "juntos fecham a conta"), e cada linha "só no sistema" montava a lista do "Associar" com todas as pendentes do dia, formatando o valor de cada uma para a busca (248 × 234), mesmo com a busca vazia.
- **Um formatador novo a cada número.** `formatBRL` fazia `new Intl.NumberFormat(...)` a cada chamada, e `toLocaleString("pt-BR", {...})` faz o mesmo por dentro: montar o formatador custa dezenas de vezes mais do que formatar.
- **O "Trocar pela baixa"** testava o PIX que voltou (que compara a linha com todas as outras) antes dos testes baratos, para toda linha de toda baixa.
- **A busca de combinações do motor** (passo 4b: de 2 a 6 títulos da mesma contraparte que somam a linha) testava todas, uma a uma. Com 82 títulos da mesma contraparte vencendo no dia (GoCrazy), centenas de milhões por linha do banco.

**Fix (sem mudar o que a tela mostra):**
- `dia-a-dia-tabela.tsx`: a lista, as contagens e as combinações do "Adicionar lançamento" e a lista do "Associar" só são montadas com o pop-up aberto.
- `lib/format.ts` (`formatBRL`), `dia-a-dia-tabela.tsx`, `valor-dc.tsx`, `motor-da-conta.ts`, `lib/conciliacao/motor.ts` e `custo-fixo.ts`: um `Intl.NumberFormat` só por formato, criado uma vez.
- `planilha-da-baixa.ts`: os testes baratos antes do PIX que voltou.
- `lib/conciliacao/combinacoes.ts` (novo): quantas combinações há e a primeira, sem testar todas. Percorre os começos de até 3 valores e, para o resto, consulta uma tabela das somas de 1, 2 e 3 valores separadas pelo menor índice (de n⁶ para n³). A busca simples continua lá, como referência e para poucos valores.

**Conferência:** o HTML da tabela, antes × depois, **idêntico byte a byte** em quatro telas com dados reais (Santander 08/12 e 03/11 com a coluna Saldo, GoCrazy 09/12, Sandbox); a saída inteira do motor (resultados, textos, seções) idêntica nas quatro contas, inclusive o "há 200 combinações possíveis" da GoCrazy; a contagem rápida contra a busca simples em 60 casos sorteados; no Sandbox, pelo navegador, "Adicionar lançamento" (chips, contagens, "Qualquer data") e "Associar" (lista e busca) abertos. 1.494 testes.

**Medição (Node, dados reais):**

| | Antes | Depois |
|---|---|---|
| Desenhar a tabela do dia 08/12 da Santander | ~6.300 ms | ~200 ms |
| Motor, Santander | ~730 ms | ~120 ms |
| Motor, Santander GoCrazy | 78.800 a 82.000 ms | ~120 ms |

No navegador os números de antes eram cerca do dobro (12–15 s).

**Na produção, depois do deploy (10/12, `dcfd1c38`, sessão logada, só leitura):**

| | Antes | Depois |
|---|---|---|
| Trocar para o dia 08/12 da Santander (do clique até pintar) | 12,1 e 15,5 s | 2,1 s (duas medidas) |
| Trocar para o dia 03/11 (270 conciliadas) | ~1,0 s | ~0,9 s |
| Maior quadro travado ao abrir a Automática da Santander | ~650 ms | 157 ms |
| Abrir a Automática da Santander GoCrazy | motor de ~80 s (medido em Node) | maior quadro de 103 ms |

Os 2,1 s que sobram no dia de 234 pendentes são o navegador criando as 482 linhas da tabela (em Node o desenho leva 0,2 s). Baixar disso pede mostrar menos linhas de uma vez (paginar ou desenhar só o que está à vista), que muda a tela.

**Aprendizado:**
- **O filho de um `PopoverContent`/`DialogContent` fechado não aparece, mas o JSX dele é montado** a cada desenho de quem o escreve, com todos os `.map`, filtros e formatações. Numa linha de tabela, isso vezes o número de linhas. Monte só com o pop-up aberto (ou ponha o conteúdo num componente próprio).
- **`Intl.NumberFormat` e `toLocaleString` com opções: crie o formatador uma vez.** Num laço de milhares, a criação é o custo.
- **Busca de combinações cresce com n⁶.** "De 2 a 6 de até N" parece pequeno até um fornecedor ter 80 títulos no mesmo dia.
- Trocar de dia e reler a página são desenho de tela: meça o navegador (`long-animation-frame`, do clique a dois `requestAnimationFrame`) antes de culpar o servidor.

### 14. Conciliação automática: os diálogos de outros módulos também releem uma vez só (dez/2026)

**Sintoma:** depois do caso 12, sobraram os diálogos que a aba abre e que chamam ações de outros módulos. O "Lançar avulso" pela linha do banco montava a página **três vezes** (a resposta da ação com a página, a releitura do próprio formulário e a da aba); a baixa real pelo diálogo, cancelar a baixa, o recebimento avulso, o mútuo, o IOF, a baixa do imposto e mudar a data do título, **duas**.

**Diagnóstico:** essas ações são de módulos de outras telas (`contas-a-pagar`, `contas-a-receber`, `fiscal/impostos`, `mutuos`, `actions-baixa-registrada`) e chamam o `revalidatePath` direto. Umas a aba chama ela mesma (dá para embrulhar, como no caso 12); outras são chamadas por dentro de diálogos compartilhados (`ContaAvulsaDrawer`, `RecebimentoAvulsoDialog`, `BaixaImpostoDialog`, o formulário do mútuo), e a aba não tem como trocar a ação que eles importam.

**Fix:**
- `lib/releitura.ts` (saiu de `conciliacao/releitura.ts`): além do `semRevalidar`, o `revalidarCaminho`, um `revalidatePath` que não revalida quando a tela que chamou avisou que relê sozinha. Oito módulos de ações passaram a importá-lo no lugar do `revalidatePath` (uma linha em cada); para as outras telas, nada muda.
- Dois jeitos de avisar, só a Conciliação automática os usa:
  1. `semRevalidar`, para as ações que a aba chama direto (a baixa do título a pagar e a receber, do recebimento avulso e da transferência, cancelar a baixa, mudar a data do título), por `actions-sem-releitura.ts`.
  2. O cookie `conc_sem_releitura`, que a aba grava enquanto um diálogo de outro módulo está aberto nela e apaga quando ele fecha (e ao montar e ao sair). O servidor só o aceita com o pedido vindo da própria aba (`referer` com `aba=banco`).
- `aba-banco.tsx`: saíram duas releituras repetidas (o formulário do avulso já relê depois de criar e de salvar).

**Conferência (Sandbox, servidor local):** "Lançar avulso" pela linha: o cookie aparece com o formulário aberto e some ao fechar; criar = 1 ação com resposta de 0 KB + 1 releitura (antes, 3 páginas); o título entra na linha, com o aviso de sempre. A regra do `revalidarCaminho` (pula dentro do `semRevalidar`, revalida fora) tem teste. Os outros diálogos (baixa real, cancelar baixa, mútuo, IOF, imposto, editar avulso, mudar data) usam o mesmo mecanismo e **não foram exercitados no navegador**. 1.495 testes, typecheck e lint limpos.

**Aprendizado:**
- Ação chamada por dentro de componente compartilhado não se embrulha por quem o usa: o sinal tem de ir no pedido. Cookie com `path` da página e vida curta, gravado só enquanto o diálogo está aberto, e conferido com o `referer`, para um cookie esquecido não calar a revalidação de outra tela.
- Diálogo que relê por conta própria + tela que relê quando ele fecha = duas leituras. Um dos dois.

### 15. Conciliação automática: a tabela redesenhava inteira a cada mudança da aba (dez/2026)

**Sintoma:** no dia de 234 linhas pendentes (482 linhas na tabela), abrir um diálogo pela linha levava **2,0 s** na produção, com um quadro travado de 1.983 ms; no dia de 63 linhas, 0,4 s. O mesmo valia para fechar o diálogo e para cada aviso que aparecia ou sumia (o aviso some sozinho 7 s depois de cada ação: mais uma travada).

**Diagnóstico:** a `AbaBanco` guarda o estado dos diálogos e dos avisos, e qualquer mudança nela redesenhava a `ConciliacaoDiaADia` e a `TabelaDeComposicoes` inteiras. Nada da tabela tinha mudado, mas o que a aba passava nascia novo a cada desenho: o `contexto`, as `acoes`, os `avisos`, o botão de importar e várias funções.

**Fix (sem mudar a tela):**
- `aba-banco.tsx`: o que vai para a tela do dia tem identidade estável. `contexto` e `avisos` em `useMemo`; as ações e as funções por `useFuncaoEstavel`/`useAcoesEstaveis` (a mesma função a vida toda, que chama sempre a versão mais nova).
- `dia-a-dia.tsx` e `dia-a-dia-tabela.tsx`: `ConciliacaoDiaADia` e `TabelaDeComposicoes` em `React.memo`; as props que a tela monta para a tabela (`p`, `saldoBase`) em `useMemo`.
- `aba-banco.tsx`: `executar`, `rodar` e `emSerie` não começam outra ação com a aba ocupada (antes só os botões desligados seguravam isso).

**Conferência:** HTML da tabela idêntico antes × depois em três telas com dados reais; no Sandbox, desfazer e conciliar com o "Trabalhando…" e os botões desligados no clique, um segundo clique durante a ação ignorado, e o estado final certo. No dia de 482 linhas, pelo servidor local (modo de desenvolvimento, mais lento que a produção): o diálogo abre em **0,19 s** e fecha em 0,3 s, sem quadro travado. 1.495 testes.

**O que não entrou:** o "ocupado" (cada ação liga e desliga os botões de todas as linhas) e as mudanças da própria tabela (escolher um lançamento, abrir uma linha, filtrar) ainda redesenhavam todas as linhas (resolvido no case study 16; medido, eram 0,5 a 0,9 s por gesto no servidor local, e não os ~2 s estimados aqui).

**Aprendizado:**
- `React.memo` só vale com props estáveis: objeto, função ou JSX criado no desenho do pai derruba a memorização em silêncio. Para função chamada por gesto, uma referência fixa que chama a versão mais nova.
- **`useDeferredValue` não serve para adiar o "ocupado" de um `useTransition` com ação assíncrona:** o React segura as atualizações adiadas até a ação terminar, e os botões nunca chegavam a aparecer desligados. Testado e descartado.

### 16. Conciliação automática: cada linha só redesenha quando ela muda (dez/2026)

**Sintoma:** no dia de 234 linhas pendentes e 261 só no sistema (495 a 505 linhas na tabela), todo gesto DENTRO da tabela redesenhava todas as linhas: abrir ou fechar uma linha, **0,5 a 0,9 s**; trocar o filtro, 0,6 a 0,95 s; escolher um lançamento, o mesmo, duas vezes (a escolha e o "Acertos salvos às…"). Cada ação redesenhava tudo duas vezes (ao ligar o "ocupado" e quando os dados chegavam). E abrir a lista de lançamentos de uma linha redesenhava o campo "Adicionar lançamento" de TODAS as linhas (470 desenhos, 0,57 s). Medido no servidor local.

**Diagnóstico:** as três linhas (`LinhaDoBanco`, `LinhaSoNoSistema`, `LinhaConciliada`) recebiam, a cada desenho da tabela, coisas novas sem nada ter mudado nelas: uma dúzia de funções criadas no `.map`, a composição (`Comp`) remontada a cada acerto de qualquer linha, o mapa do que está em outra linha, a lista das pendentes e o `p` com o "ocupado" dentro. E o "um pop-up por vez" avisava todos os campos, abertos ou não.

**Fix (sem mudar a tela), tudo em `dia-a-dia-tabela.tsx`:**
- As três linhas em `React.memo`.
- **Operações:** as linhas recebem UM objeto (`ops`, o mesmo a vida toda); cada operação recebe a composição da linha e chama a função de agora da tabela (guardada num `ref` a cada desenho). Função velha não serve: `escolher` precisa ver o que está em outra linha AGORA.
- **Composição:** a `Comp` que sai igual à do desenho anterior continua sendo o mesmo objeto (`mesmaComp`, campo a campo; campo novo cai na comparação por referência, que no pior caso redesenha à toa).
- **"Ocupado":** sai do `p` das linhas (`PropsDaLinha = Omit<PropsDaFila, "pending">`, e o TypeScript acusa quem tentar ler) e chega aos botões por contexto (`OcupadoCtx`): só `AcaoDaLinha`, `Menu` e `BotaoDesfazer` redesenham.
- **O que só interessa com a lista aberta** (o que está em outra linha; as pendentes do "Associar"): a linha lê quando abre e é avisada se mudar com a lista aberta (`useAoVivo`/`useLido`, sobre `useSyncExternalStore`).
- **Um pop-up por vez:** só o pop-up aberto escuta os outros.

**Conferência:** HTML da tabela idêntico antes × depois em três telas com dados reais. No navegador, com um gatilho temporário que força o redesenho de todas as linhas: depois de cada gesto, a tela memorizada saiu **igual** à redesenhada por inteiro (Sandbox: escolher, mover um lançamento de uma linha para outra, abrir e fechar, retirar, associar, desfazer o acerto, os filtros, desfazer e conciliar; dia de 502 linhas, só leitura: abrir e fechar, os filtros). Contadores temporários: em cada gesto só a linha mexida redesenhou; no clique de uma ação, nenhuma (os botões desligam pelo contexto); quando os dados chegam, todas, uma vez. 1.495 testes.

**Medição (dia de 495 a 505 linhas, servidor local):**

| Gesto | Antes | Depois |
|---|---|---|
| Abrir ou fechar uma linha | 0,5 a 0,9 s | 0,02 s |
| Filtro "Pendentes" | 0,88 s | 0,06 s |
| Filtro "Todas", vindo de "Pendentes" | 0,6 a 0,95 s | 0,06 s |
| Abrir a lista de lançamentos (a primeira vez) | 0,57 s, 470 campos redesenhados | 0,28 s, 4 |
| Redesenhar todas as linhas (referência, na mesma sessão) | — | 0,5 a 1,3 s |

**Na produção** (mesma conta e dia, 507 linhas, na máquina do Tiago; o "antes" foi medido minutos antes de o deploy trocar a versão):

| Gesto | Antes | Depois |
|---|---|---|
| Abrir ou fechar uma linha | 0,7 a 0,9 s | 0,07 a 0,09 s |
| Filtro "Pendentes" | 4,3 s na primeira vez; 0,24 s na segunda | 0,28 a 0,30 s |
| Filtro "Todas" | 1,2 a 1,4 s | 0,3 a 0,6 s |
| Abrir a lista de lançamentos (três linhas) | 0,30 · 1,73 · 1,49 s | 0,14 · 1,42 · 0,69 s |
| "Lançar avulso" pela linha (case study 15; 482 linhas antes) | 2,0 s | 0,20 a 0,28 s |

A lista de lançamentos de algumas linhas ainda levava mais de 1 s para abrir: era o custo de montar a própria lista, não o redesenho das outras linhas (resolvido no case study 17).

**O que não muda:** quando os dados chegam depois de uma ação, todas as linhas redesenham uma vez (a página relida traz objetos novos); e voltar de "Conciliadas" para "Todas" monta de novo as linhas que tinham saído (1,1 s). Trocar o centro de custo ou a regional de um lançamento ainda redesenha essas células de todas as linhas (o contexto delas é um só).

**Aprendizado:**
- `React.memo` numa linha de lista só vale se NADA do que ela recebe nasce no `.map` do pai: função, objeto derivado, mapa "de todas as linhas". Um objeto de operações estável, que recebe a linha de volta, resolve as funções sem deixar função velha na mão da linha.
- Dado derivado remontado a cada desenho precisa manter a identidade quando o conteúdo é o mesmo, senão a memorização não pega.
- O que muda em todas as linhas ao mesmo tempo (o "ocupado") vai por contexto até a folha que usa, e sai das props.
- **A prova de que a memorização não deixou linha velha é comparar a tela com um redesenho forçado de tudo**, depois de cada gesto. `tsc`, testes e HTML inicial idêntico não pegam isso.

### 17. Conciliação automática: a lista do "Adicionar lançamento" montava 1.200 dicas a cada abertura (dez/2026)

**Sintoma:** na produção, a lista de lançamentos de algumas linhas levava mais de 1 s para abrir (1,4 a 1,7 s medidos), mesmo depois do case study 16. No servidor local, com 12 linhas do dia de 509: 0,4 a 0,7 s na maioria e de 1,2 a 5,3 s em quatro delas.

**Diagnóstico** (com `React.Profiler` e um rastreador temporários em volta da lista): as contas da lista (filtro, ordem, combinações) custavam menos de 1 ms. O tempo estava em DESENHAR a lista: até 300 lançamentos (o limite), 5.500 elementos, e cada lançamento com 4 textos cortados com dica (`TxtPassivo`, um `Tooltip` do Radix cada). Eram **1.200 dicas montadas por abertura**, e cada uma se redesenha uma vez logo depois de montar (a âncora da dica avisa a posição num efeito): duas passadas, 170–290 ms + 80–190 ms. Os casos de vários segundos eram as mesmas duas passadas numa máquina com a memória apertada.

**Fix (sem mudar a tela), em `dia-a-dia-tabela.tsx`:**
- `TxtPassivo` só monta a dica quando o mouse chega no texto. Antes disso é o mesmo `<span>`, com o mesmo `data-state="closed"` que a dica fechada punha (o HTML sai idêntico).
- As larguras das colunas da lista são medidas uma vez e valem para todas as listas da tabela (`largurasMedidas`). Antes cada lista media de novo a cada abertura e gravava um vetor novo, o que redesenhava a lista inteira.

**Conferência:** HTML da tabela idêntico antes × depois em três telas com dados reais; no Sandbox, a dica continua aparecendo ao passar o mouse (o texto inteiro, por cima da lista), as colunas da lista continuam embaixo das da tabela na primeira e na segunda lista abertas, e o "um pop-up por vez" segue valendo. 1.495 testes.

**Medição (dia de 509 linhas, servidor local, 12 linhas):**

| | Antes | Depois |
|---|---|---|
| Desenho da lista de 300 lançamentos | 170–290 ms + 80–190 ms (duas passadas) | 35–85 ms (uma) |
| Abrir a lista | 0,4 a 0,7 s; quatro de 1,2 a 5,3 s | 0,13 a 0,27 s; uma de 0,55 e uma de 1,3 s |

**Na produção** (mesma conta e dia, 509 linhas, na máquina do Tiago; 11 listas de 300 lançamentos por rodada, duas rodadas de cada versão, o "antes" medido minutos antes de o deploy trocar a versão):

| Abrir a lista de 300 lançamentos | Antes | Depois |
|---|---|---|
| Mediana (rodada 1 · rodada 2) | 1,30 s · 1,27 s | 0,44 s · 0,51 s |
| Mais rápida · mais lenta | 0,28 s · 4,1 s | 0,26 s · 3,9 s |
| Acima de 1 s | 18 de 22 | 4 de 22 |

A lista de 105 lançamentos abria em 0,09 s e continua (0,08 a 0,09 s). Os casos de vários segundos continuam aparecendo (cerca de 1 em cada 10 aberturas), antes e depois. Ao medir, a aba passa para segundo plano assim que a primeira lista abre, nas duas versões; as rodadas são comparáveis entre si, mas o número absoluto com a aba na frente pode ser outro.

**A `Dica` das outras células foi medida e não vale mexer.** As outras células usam a `Dica` de `components/ui/dica.tsx` (compartilhada com o resto do sistema): 775 na tabela de 509 linhas. Trocando-as por um botão simples, só para medir (servidor local): redesenhar todas as linhas cai de ~245 para ~220 ms (10%) e montar o dia de ~365 para ~310 ms (15%). O grosso do desenho da tabela não está nela: são 18.700 elementos e 1.516 pop-ups do Radix nas linhas (333 "Mais ações", 275 "Associar", 233 "Adicionar lançamento", 276 Tipo e 276 Subtipo).

**Aprendizado:**
- **Dica (tooltip) por célula custa caro em lista longa:** cada `Tooltip` do Radix monta vários componentes e se redesenha uma vez depois de montar. Em lista de centenas de itens, monte a dica só quando o mouse chegar.
- Estado gravado num efeito a cada abertura (`setX(novoVetor)`) redesenha tudo mesmo quando o valor é o mesmo: compare antes de gravar.
- O que custa numa lista nem sempre é a conta: aqui a conta dava menos de 1 ms e o desenho, centenas.

### 18. Campo calculado rodando por linha na lista de títulos avulsos (dez/2026)

**Sintoma:** a lista de títulos avulsos do Contas a Pagar (`SELECT_AVULSA_A_PAGAR`) levava de 4 a 8 s para todo usuário da produção desde 15/12. Em 22/12, 94 de 177 chamadas estouraram o limite de 8 s entre 10h e 12h50, as 30 conexões da API ficaram presas, a memória comprometida chegou a 3,6 GB numa máquina de 2 GB e o banco saiu do ar.

**Diagnóstico:** eram só 899 títulos. A consulta com as quatro ligações custava 21 ms; os outros 3,1 s vinham de `folha_com_nf`, que parece coluna no `select` mas é campo calculado do PostgREST (função `folha_com_nf(contas_avulsas)`), executado uma vez por linha. Dentro dela, `tenant_id in (select current_tenant_ids())` chamava uma função SQL de dentro de outra função SQL, que o Postgres planeja de novo a cada chamada: ~7 ms por título de folha.

**Fix:** migration `20261222980001_folha_com_nf_sem_custo_por_linha.sql`: a função passa a PL/pgSQL (plano guardado na sessão) e confere o vínculo direto em `tenant_members` + `profiles`. Ensaiada em transação desfeita: 3.100 ms → 79 ms, zero divergências contra a função antiga nas 955 linhas, em quatro situações de usuário.

**Aprendizado:**
- Campo calculado do PostgREST é função por linha: meça com `EXPLAIN (ANALYZE, BUFFERS)` na lista inteira antes de pôr num `select` de lista.
- Dentro de função chamada por linha, não chame `current_tenant_ids()` nem outra função SQL `security definer`: confira direto na tabela. Em policy, o `in (select …)` é calculado uma vez; dentro de função, não.
- O tempo de uma lista pode vir de um campo, não das ligações nem do volume: tire coluna por coluna antes de culpar a policy ou a máquina.

### 19. Lista de jobs do financeiro calculando o fluxo de caixa duas vezes (dez/2026)

**Sintoma:** em 22/12, 21 de 34 aberturas da lista de jobs do financeiro estouraram o limite de 8 s nas leituras `vw_fluxo_caixa_job_totais` e `vw_fluxo_caixa_job_datas` (mediana de 8,6 s). A tela não avisa: as colunas de caixa e de datas vêm em branco.

**Diagnóstico:** sozinha, cada view leva ~1,5 s: as duas agregam a `vw_fluxo_caixa` inteira (9.673 linhas), com o mesmo recorte. A lista lia as duas em paralelo, junto das outras leituras da tela, e o mesmo cálculo pesado rodava duas vezes ao mesmo tempo. Por ramo, o custo fixo da `vw_fluxo_caixa` é ~0,6 s (o CTE `save_alocado`/`save_fatias_ord`, calculado mesmo quando nenhum ramo o usa) e o ramo `previsao_custo` soma +0,7 s.

**Fix:** migration `20261222980002_fluxo_de_caixa_por_job_numa_leitura.sql`: view `vw_fluxo_caixa_job_resumo` com as colunas das duas e o mesmo recorte; `caixaEDatasPorJob` (`lib/data/caixa-por-job.ts`) faz uma leitura só. Ensaiada em transação desfeita contra as duas views, como quatro usuários: zero divergências.

**Aprendizado:**
- Duas views que agregam a mesma view pesada, lidas na mesma tela, pagam o cálculo duas vezes: junte as colunas numa leitura.
- `Promise.all` evita a fila, mas não o custo: leituras pesadas em paralelo disputam o mesmo processador e chegam juntas ao limite.
- Leitura que falha e devolve vazio em silêncio (`console.error` + mapa vazio) esconde a lentidão de quem usa: o sintoma vira "coluna em branco", não "erro".
- Em aberto: o custo fixo dos saves e o ramo `previsao_custo` dentro da `vw_fluxo_caixa`.

---

## Anti-padrões proibidos

- ❌ `await getUser(); await from("...").select();` sequencial. Use RPC ou `Promise.all`.
- ❌ `.select("...embed:tabela(*)")` só pra contar/somar. Faça query agregada.
- ❌ `<Link>` em lista de 5+ itens sem `prefetch={false}`.
- ❌ Carregar cadastro que **cresce** (cidades, fornecedores, categorias de item) inteiro num `<Select>`. Traga as primeiras N no servidor e busque o resto por digitação — ver `lib/data/cidades.ts` + `CidadeCombobox`. Para fornecedores, `buscar_fornecedores` + `Combobox` com `buscar` (decisão 255); lista que precisa mesmo de tudo lê página a página com `lib/supabase/todas-as-linhas.ts` — o PostgREST corta em 1.000 sem erro. "São só 2 linhas hoje" é o argumento que deixa a query sem `limit` numa página `force-dynamic`.
- ❌ Ler view pesada página a página (`range`) quando a ordem é por coluna calculada: cada página recalcula a view inteira ([case study 9](#9-fluxo-de-caixa-em-40-s-a-view-inteira-recalculada-a-cada-página-de-mil-nov2026)). Uma leitura só, por RPC que devolve JSON.
- ❌ `useEffect` que dispara fetch no mount de client component sem loading state.
- ❌ `new Intl.NumberFormat(...)` ou `toLocaleString("pt-BR", {...})` dentro de função chamada por linha de tabela: crie o formatador uma vez, no módulo ([case study 13](#13-conciliação-automática-o-dia-com-muitas-pendentes-travava-o-navegador-dez2026)). `formatBRL` já faz isso.
- ❌ Lista pesada montada dentro de `PopoverContent`/`DialogContent` de cada linha de uma tabela: o JSX é criado mesmo com o pop-up fechado. Só com ele aberto.
- ❌ Server Action com `revalidatePath` chamada num laço, ou seguida de `router.refresh()`: cada chamada monta a página inteira na resposta ([case study 12](#12-conciliação-automática-uma-leitura-da-página-por-gesto-dez2026)). Um gesto, uma leitura.
- ❌ `history.replaceState`/`pushState` (ou biblioteca que sincroniza a query string) numa tela com Server Action em curso: o roteador do Next 14 descarta a ação e relê a página inteira ([case study 11](#11-conciliação-automática-um-dia-por-vez-dez2026)). Estado que o servidor precisa na releitura vai em cookie.
- ❌ Campo calculado do PostgREST (função que recebe a linha da tabela) em `select` de lista sem medir, e função SQL `security definer` chamada de dentro dele ([case study 18](#18-campo-calculado-rodando-por-linha-na-lista-de-títulos-avulsos-dez2026)).
- ❌ `for (const x of items) { await supabase.from(...).insert(x); }`. Bulk sempre.
- ❌ `console.log` de debug esquecido em produção.
- ❌ `export const dynamic = "force-dynamic"` removido sem plano de compensação de prefetch.
- ❌ `if (!process.env.X)` checando env var crítica *no meio do código* sem guard-rail explícito.

---

## Padrões aprovados (recipes)

### Query agregada leve
```typescript
// Ao invés de embed pesado:
// .select("versoes.*, itens:versoes_itens(*)")

// Faça:
const { data: versoes } = await supabase.from("versoes").select("id, ...");
const { data: itens } = await supabase
  .from("versoes_itens")
  .select("versao_id, total")  // só o mínimo
  .in("versao_id", versoes.map(v => v.id));

const agg = new Map<string, number>();
for (const it of itens ?? []) {
  agg.set(it.versao_id, (agg.get(it.versao_id) ?? 0) + Number(it.total));
}
```

### Timing granular (temporário)
```typescript
const t0 = Date.now();
const session = await requireSession();
const tSess = Date.now();
// ... queries ...
console.log("[page.timing]", JSON.stringify({
  session: tSess - t0,
  total: Date.now() - t0,
}));
```

### Link em lista clicável
```tsx
<TableRow
  onClick={() => router.push(href)}
  role="link"
  tabIndex={0}
  className="cursor-pointer hover:bg-muted/50"
>
  <TableCell>
    <Link
      href={href}
      prefetch={false}                       // ← default em listas
      onClick={(e) => e.stopPropagation()}   // ← Ctrl+click funciona
    >
      {nome}
    </Link>
  </TableCell>
  {/* ... */}
</TableRow>
```
