# 20 — Folha Mensal (subsistema do módulo RH)

## Objetivo

Materializar a Camada 2 do modelo do RH (snapshot por competência) num fluxo operacional real: o RH gera a folha do mês, revisa, envia para o financeiro; o financeiro aprova linha a linha ou tudo de uma vez, com opção de reprovar com motivo. Aprovar propaga mudanças de alocação/salário para a Camada 1, tornando-as a nova verdade viva do colaborador.

Substitui a rotina atual de digitar a folha em planilha e passar por e-mail para o financeiro. Zero variáveis, zero cálculo automático — o valor a pagar é sempre informado pelo RH.

## Referências

- `03-modelo-de-dados.md` — desenho original das tabelas esqueleto
- `00-descoberta.md` §6.2 — Camada 1 vs Camada 2
- `supabase/migrations/20260916000008_rh_folhas_esqueleto.sql` — esqueleto criado no MVP
- `supabase/migrations/20260916000006_rh_alocacoes.sql` — precedente do constraint trigger de soma=100 (deferrable initially deferred)

## Decisões (rodada única de discovery — 2026-09-18)

### D1. Escopo dos colaboradores incluídos

Ao gerar a folha da competência `Y-M`, entram **todos os colaboradores que estiveram ativos em qualquer dia** do intervalo `[Y-M-01, Y-M-31]`. Isso cobre:

- Colaborador admitido no meio do mês (a folha registra ele).
- Colaborador demitido no meio do mês (a folha final registra ele).
- Colaborador ativo o mês inteiro (padrão).

Colaborador com `status='inativo'` cuja `data_encerramento < Y-M-01` fica de fora.

### D2. Valor da folha é manual, sistema só sugere

`folhas_pagamento.salario_base` **não é derivado**. É o valor que o RH quer efetivamente pagar naquele mês, digitado manualmente. O sistema apenas sugere um default ao gerar: o salário vigente na Camada 1 na data de geração.

Isso resolve automaticamente os cenários difíceis:

- Admissão no meio do mês → RH decide se paga cheio ou pro-rata.
- Demissão no meio do mês → RH digita salário + rescisão como um único valor.
- Aumento no meio do mês → RH decide se paga o novo ou o antigo (ou proporcional).
- Bônus/adicional pontual → RH soma direto no valor.

Nenhum cálculo pro-rata acontece no banco. Toda decisão está registrada no valor final da linha.

### D3. Alocação da folha é snapshot da Camada 1 + edição

Ao gerar uma linha da folha, o sistema copia as alocações vigentes atuais do colaborador (`colaboradores_alocacoes` com `data_fim IS NULL`) para `folhas_pagamento_alocacoes`. Cada linha da folha tem N linhas de alocação somando 100%.

O RH pode editar antes de enviar. O financeiro pode editar até aprovar (D8).

### D4. Uma folha por competência por tenant

Unique constraint `(tenant_id, competencia_ano, competencia_mes, colaborador_id)` no `folhas_pagamento`. Não existe "folha extra", "folha do 13º", "folha de férias" — se precisar pagar 13º ou rescisão, entra como valor manual dentro da folha do mês. Se um dia precisarmos separar por tipo, é migration aditiva (`tipo_folha` enum).

### D5. Estados por linha, não pela folha inteira

Cada linha de `folhas_pagamento` tem seu próprio `status`. A "folha do mês" é a agregação `WHERE competencia_ano=X AND competencia_mes=Y`. Menos tabela, menos código, e reflete a realidade: linhas caminham em ritmos diferentes (uma pode ser reprovada e voltar pro RH enquanto as outras já foram aprovadas).

Enum `folha_linha_status`:

```
rascunho ─(RH envia)─▶ enviada
                        │
                        ├─(fin aprova)──▶ aprovada ─(fin marca paga)─▶ paga
                        │
                        └─(fin reprova + motivo)──▶ pendente_correcao
                                                       │
                                                       └(RH corrige + reenvia)──▶ enviada
```

Estado inicial ao gerar: `rascunho`. Estados terminais só o `paga`.

### D6. Motivo obrigatório na reprovação

Ao mudar para `pendente_correcao`, o financeiro **deve** informar `motivo_pendencia` (min 3 caracteres). Fica visível pro RH corrigir. RH corrige a linha e reenvia; ao reenviar, `motivo_pendencia` é limpo (mas fica no audit).

### D7. RH edita até enviar; depois só o financeiro

Quando `status = rascunho` ou `pendente_correcao` → só o RH edita (`salario_base`, `folhas_pagamento_alocacoes`).

Quando `status = enviada` → só o financeiro edita.

Quando `status = aprovada` ou `paga` → ninguém edita. Estados terminais são imutáveis pela UI (correções extraordinárias exigem admin via SQL, auditadas manualmente).

### D8. Aprovar propaga para a Camada 1

Ao aprovar uma linha (`status: enviada → aprovada`), se o financeiro alterou `salario_base` ou alguma linha de `folhas_pagamento_alocacoes` em relação ao que o RH mandou, o sistema **propaga a mudança para a Camada 1**:

- Fecha `colaboradores_salarios` vigente com `data_fim = data_aprovacao` e abre linha nova com o valor aprovado e `data_inicio = data_aprovacao + 1 dia` (`motivo = "Ajuste em folha " || competencia`).
- Faz swap atômico em `colaboradores_alocacoes` (fecha vigentes, abre novas com a alocação aprovada, `data_inicio = data_aprovacao + 1 dia`).
- `log_audit_event('colaborador.salario_mudou' / 'colaborador.alocacao_aberta')` com origem `folha_aprovada`.

Consequência prática: a próxima folha gerada nasce automaticamente com a alocação/salário que o financeiro aprovou. RH não precisa "confirmar" a mudança na Camada 1.

Cuidado com o `+1 dia`: se aprovar em 30/set com `data_inicio = 30/set` na nova alocação, e a folha de setembro (em rascunho aguardando envio) já tem a alocação antiga, gerar folha de outubro copiaria tudo certo. Se aprovar em 01/out e usar `data_inicio = 01/out`, a folha de outubro (se já foi gerada) precisaria ser regerada. `data_inicio = data_aprovacao + 1 dia` evita esse edge case: a mudança vale a partir do dia seguinte.

### D9. Sem variáveis no MVP

Nada de rubricas separadas (adiantamento, hora extra, bônus, comissão). Se precisar pagar qualquer coisa a mais, o RH soma no `salario_base` e explica no motivo. Se o dia virar problema, entra tabela filha `folhas_pagamento_rubricas` em fase futura — aditivo, sem quebrar nada.

### D10. Nada de integração com contas a pagar no MVP

Aprovar linha muda status e propaga pra Camada 1. **Não gera `contas_avulsas` automaticamente**. A integração com `vw_a_pagar` é a etapa seguinte — separada de propósito para validar o motor da folha antes de mexer no financeiro.

Fase futura: `aprovarLinha` também vai criar uma `conta_avulsa` para cada par (folha_linha, alocação), com valor rateado pelo `percentual`. Isso já foi previsto no `00-descoberta.md` §4.3.

## Estados da linha e transições permitidas

| De → Para | Quem executa | Server action |
|---|---|---|
| `rascunho → enviada` | RH | `enviarLinhaParaFinanceiro(id)` |
| `pendente_correcao → enviada` | RH | mesma action; limpa `motivo_pendencia` |
| `enviada → aprovada` | Financeiro | `aprovarLinha(id)` — dispara propagação (D8) |
| `enviada → pendente_correcao` | Financeiro | `reprovarLinha(id, motivo)` |
| `aprovada → paga` | Financeiro | `marcarLinhaPaga(id, data_pagamento)` |

Envio em lote:
- `enviarFolhaInteira(ano, mes)` — muda todas as linhas `rascunho` da competência para `enviada`.
- `aprovarFolhaInteira(ano, mes)` — aplica `aprovarLinha` em cascata para todas em `enviada`. Se alguma falhar (ex.: alocação com percentual != 100), retorna erro e reverte.

## Estrutura de UI

### `/rh/folhas` — lista de competências
- Tabela: Competência (`Out/2026`), Total de linhas, Rascunho, Enviada, Aprovada, Paga, Pendente
- Botão "Nova folha" — abre modal com dropdown de competência (default = mês atual, oferece últimos 3 meses e próximos 2)
- Clicar em competência → `/rh/folhas/[ano-mes]`
- Ordenação padrão: mais recente primeiro

### `/rh/folhas/[ano-mes]` — folha da competência
- Header com competência + total geral + botão "Enviar tudo" (só se houver rascunho)
- Filtros: status (Rascunho / Enviada / Aprovada / Pendente / Paga), empresa
- Tabela: Colaborador · Função · Alocação (resumo empresa/regional/%) · Salário base · Status · Ações
- Linha clicável → **drawer** com edição inline (só se o status permitir edição do lado atual — D7)
- Drawer permite editar `salario_base` (via `MoedaInput`) e a lista de alocações somando 100%
- Estados terminais (aprovada/paga) — drawer é read-only mas mostra tudo (inclusive quem aprovou/pagou)

### `/rh/folhas/[ano-mes]/pendencias` — atalho
- Filtro pré-aplicado por `status = pendente_correcao`
- Card destacado com motivo da pendência de cada linha
- Fluxo esperado: RH clica → corrige no drawer → botão "Reenviar linha"

### Card no hub `/rh`
Novo card "Folha do mês" ao lado do "Colaboradores". Mostra número de linhas em `pendente_correcao` no mês corrente (destaque quando > 0).

## Migration prevista

**Nome:** `YYYYMMDDHHMMSS_rh_folha_mensal.sql`

**Mudanças aditivas em `folhas_pagamento`:**
- Novo enum `folha_linha_status` (`rascunho, enviada, aprovada, pendente_correcao, paga`)
- ALTER column `status TYPE folha_linha_status USING status::folha_linha_status` (a coluna nasceu como text; nada foi inserido, cast trivial)
- ADD `motivo_pendencia text`
- ADD `enviada_em timestamptz`, `enviada_por uuid → profiles`
- ADD `aprovada_em timestamptz`, `aprovada_por uuid → profiles`
- ADD `paga_em date`, `paga_por uuid → profiles`
- ADD `data_pagamento date` (quando o financeiro planejou pagar)
- ALTER UNIQUE INDEX ampliado para `(tenant_id, competencia_ano, competencia_mes, colaborador_id)` (era só `(colaborador_id, ano, mes)`)

**Mudanças em `folhas_pagamento_alocacoes`:**
- Adiciona função `enforce_folha_alocacao_soma_100()`
- Adiciona constraint trigger `trg_folha_alocacao_soma_100` (deferrable initially deferred) — mesmo padrão do trigger de `colaboradores_alocacoes`.

**Grants adicionais em `folhas_pagamento` e `folhas_pagamento_alocacoes`:**
- SELECT/INSERT/UPDATE para `authenticated` já existe (do esqueleto)
- Financeiro entra na policy: `is_tenant_admin OR is_tenant_rh OR is_tenant_financeiro` para SELECT
- Escrita continua `is_tenant_admin OR is_tenant_rh OR is_tenant_financeiro` (ambos os lados escrevem em fases diferentes; a lógica de "quem escreve quando" é enforçada pelas server actions, não pela RLS — porque status é dinâmico)

Novo helper `is_tenant_financeiro(uuid)` no padrão de `is_tenant_rh`.

## Auditoria

Novas ações previstas em `AuditAction`:

| Ação | Metadata mínima |
|---|---|
| `folha.gerada` | `{ ano, mes, colaboradores_incluidos: N }` |
| `folha.linha.editada_rh` | `{ folha_id, campo, valor_anterior, valor_novo }` |
| `folha.linha.editada_financeiro` | `{ folha_id, campo, valor_anterior, valor_novo }` |
| `folha.linha.enviada` | `{ folha_id, competencia }` |
| `folha.linha.aprovada` | `{ folha_id, salario_aprovado, alocacoes_aprovadas, propagou_camada_1: bool }` |
| `folha.linha.reprovada` | `{ folha_id, motivo }` |
| `folha.linha.paga` | `{ folha_id, data_pagamento }` |

## Fora do escopo do MVP da folha

- Geração automática de `contas_avulsas` na aprovação (fase seguinte).
- Emissão de holerite/recibo em PDF.
- Cálculo de encargos CLT (INSS, FGTS, IRRF).
- 13º salário como folha própria.
- Férias como folha própria.
- Rescisão como folha própria.
- Autoserviço do colaborador (consulta ao holerite).
- Aprovação multi-nível (financeiro → gerência → admin).
- Cronjob/notificação lembrando de gerar a folha.

## Ordem de rodadas de implementação

1. **Rodada 1** ✅ **entregue em 2026-09-18** — documentação (este arquivo) + migration `20260918000001` + card no hub + listagem `/rh/folhas` vazia com aviso de "geração em breve". Commit `fa2ab44`.
2. **Rodada 2** ✅ **entregue em 2026-09-18** — `gerarFolha` (idempotente, snapshot da Camada 1, pula colaboradores sem salário/alocação vigente e retorna quem foi pulado) + `editarLinhaFolhaRh` (só rascunho e pendente_correcao; swap atômico das alocações validado pelo constraint trigger) + modal "Nova folha" na listagem + `/rh/folhas/[competencia]` com tabela + drawer de edição. Commit `ac6ba2f`.
3. **Rodada 3** ✅ **entregue em 2026-09-18** — envio pro financeiro (RH), aba nova "Folhas de Pagamento" em `/financeiro/contas-a-pagar` entre Recorrências e Títulos a Pagar, drawer de aprovação/reprovação (com edição de valor e alocação antes de aprovar). Aprovação gera N `contas_avulsas` rateadas por alocação (`folha_id` FK adicionada — migration `20260918000002`), propaga edição pra Camada 1 (D5) e some da aba Folhas — vira título em Títulos a Pagar. Reprovação exige motivo e volta linha pra RH em `pendente_correcao`. Rodadas 3 e 4 fundidas conforme decisão de UI.

Cada rodada encerra com commit próprio.

## Atualizações pós-spec

Mudanças relevantes de desenho/UX que aconteceram depois da Rodada 3 e que impactam este subsistema. Mantém a spec original acima íntegra pra preservar o contexto da época.

- **2026-10-06** — Fluxo PJ/CLT separado: coluna `origem` em `folhas_pagamento` (`california` vs `contabilidade`), índice único incluindo origem. PJ gera internamente; CLT importa do PDF da contabilidade. Ver [`../../superpowers/specs/2026-11-26-folha-pj-clt-fluxos-independentes-design.md`](../../superpowers/specs/2026-11-26-folha-pj-clt-fluxos-independentes-design.md) e migration `20261006600006_folhas_pagamento_origem.sql`.
- **2026-10-21** — 13º integrado como tipo da folha (ADR 220); breakdown de parte CLT/parte PJ pro híbrido (migration `20261021000004`).
- **2026-10-27** — Folha do mês seguinte nasce sozinha às 03:00 BRT (cron), vira previsão no fluxo de caixa (ADR 218).
- **2026-11-13** — Folha mensal desconta dias de férias automaticamente na geração (migration `20261113200001`).
- **2026-11-24** — Rescisão como tipo da folha (`folha_tipo='rescisao'`, migration `20261124100003`).
- **2026-11-30** — Benefícios: regime de desconto por **vínculo** (não só por colaborador). Enum `beneficios_descontam_em` com `pj | clt | split_titular_clt_deps_pj`. Ver [`54-beneficios-integracao-folha.md`](54-beneficios-integracao-folha.md) e migrations `20261130120001` + `20261130999001`.
- **2026-12-03** — Refactor UX da folha:
  - Rótulo "Híbrido" padronizado via `tipoContratacaoLabel()` em `lib/types.ts` (antes dispersos em 4 maps locais como "CLT + Recibo"/"Recibo"). Na tabela da competência, a perna CLT do híbrido ganha o sufixo "Híbrido · CLT" (antes aparecia só como "CLT" e perdia contexto).
  - Server action `gerarFolha` tenta aplicar benefícios automaticamente logo depois de criar as linhas na jornada manual (passo 2 da timeline do card PJ continua disponível como fallback). Erros defensivos: `ja_vigente`, `sem_vinculos`, `catalogo_incompleto`. O cron noturno NÃO aplica (por design).
  - Selo âmbar "Sem pagamento" na linha do colaborador na tabela da competência quando o cadastro não tem PIX nem conta bancária completa. Substitui um drawer de pré-envio que foi experimentado e descartado por atrapalhar mais que ajudar.
  - [`15-visao-integrada-do-fluxo.md`](15-visao-integrada-do-fluxo.md) criado como mapa/portal do fluxo end-to-end — vocabulário canônico, jornadas, anti-patterns.
- **2026-12-03** — Timeline PJ simplificada e contrato novo do "Atualizar folha":
  - Timeline PJ do card vira **2 passos**: Gerar/Atualizar → Enviar. O passo "Aplicar benefícios" e o link "Desaplicar" foram removidos da UI. Benefícios entram no fluxo automático do Gerar e do Atualizar.
  - **"Atualizar folha" (RPC `ressincronizar_salarios_pj`)** ganha novo contrato — enquanto a folha está **aberta** (tem rascunho), ao clicar deve refletir o estado atual do cadastro em todas as linhas rascunho:
    - Salário vigente (`colaboradores_salarios WHERE data_fim IS NULL`)
    - Pro-rata de férias (`fn_dias_ferias_na_competencia`)
    - Pro-rata de admissão/encerramento (`fn_dias_trabalhados_na_competencia`)
    - **Desconto de benefícios vigentes** (via `fn_beneficios_custo_mensal` — lê catálogo vivo e regime de desconto por vínculo), migration `20261203990001`
    - **Cancelamento automático de linha por rescisão** (regra agressiva: `data_encerramento <= último dia da competência` → linha vira `cancelada_rescisao`), migration `20261203995001`
  - Preserva **ajustes avulsos** em `folhas_pagamento_ajustes` (só soma, nunca altera).
  - **NÃO mexe em linhas fora de rascunho** (enviada/aprovada/paga/pendente_correcao ficam imutáveis). Linhas `pendente_correcao` são editadas item a item pelo drawer.
  - **Zero rascunho → aviso "0 folhas atualizadas, todas estão enviadas"**. A RPC curto-circuita e retorna `sem_rascunho: true`. A folha está fechada, nada a fazer.
  - Alerta âmbar fora da timeline se houver `linhasPendenteCorrecao > 0` com botão "Reenviar".
- **2026-12-03** — **Fim das avulsas automáticas de operadora no envio da folha PJ:**
  - Antes: `enviarFolhaPJ` chamava `gerar_avulsas_fechamento_beneficios` que criava 2 avulsas (SulAmérica + Bradesco) no financeiro, com valores lidos do snapshot `beneficio_fechamento_linha`.
  - Problema: o snapshot é congelado na aplicação inicial. Se o catálogo muda depois, a avulsa automática saía com valor antigo, divergindo da fatura real da operadora.
  - Agora: `enviarFolhaPJ` só marca as linhas PJ como enviada. **Não cria avulsa.** Quando a fatura real chega, o Financeiro abre `/financeiro/contas-a-pagar/avulsa` e cria manualmente com o valor real.
  - As 2 avulsas automáticas que existiam em Nov/26 (SulAmérica R$ 110.591,48 vencendo 05/12 + Bradesco R$ 1.128,80 vencendo 29/12, nenhuma paga) foram apagadas diretamente no banco (SQL em commit — não há lançamento ou remessa ligada) antes da mudança entrar em produção. Nenhuma avulsa de operadora automática existe daí em diante.
  - A RPC `gerar_avulsas_fechamento_beneficios` continua existindo no banco por enquanto (deprecated; não é mais chamada). Pode ser removida em uma migration futura depois de verificação.
