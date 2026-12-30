# Handoff — Financeiro

Registro da implementação do módulo Financeiro, mais as decisões de modelagem e
de negócio tomadas junto com o time durante a execução.

| Parte | Design | Telas | Seções |
|---|---|---|---|
| **I** | `Abertura de Job.dc.html` | fila de abertura, conferência, formulário de registro financeiro | 1 a 10 |
| **I·rev** | revisão de 12/08 (sem design novo) | previsão de desembolso na calha PP, janelas 08/20, os dois números do fechamento | 11 a 14 |
| **II** | `Abertura de Job - Financeiro.dc.html`, aba "Jobs abertos" | lista de jobs abertos, job na visão do financeiro | 15 a 18 |
| **V** | `Abertura de Job - Telas Atuais.dc.html`, itens 02a e 03 | previsão de recebimento no formulário de abertura, planilha interna em leitura | 33 |
| **VI** | `Contas a Pagar - Titulos a Pagar.dc.html` | aba unificada de títulos a pagar, baixa por parcela, aprovação com data de pagamento | 34 |
| **VII** | `Contas a Receber - Faturamento Agrupado.dc.html` | NF cobrindo vários jobs, faturamento parcial e avulso, previsão de recebimento do título | 35 |
| **VIII** | `Fluxo de Caixa.dc.html` | matriz período × natureza com drill-down; as previsões da abertura entram no caixa | 36 |

> Contas a pagar, conciliação e lançamentos financeiros já existiam antes deste
> documento e não estão registrados aqui.

---

# Parte I — Abertura de Job no financeiro

**Data:** 2026-08-11
**Origem do design:** projeto Claude Design, arquivo `Abertura de Job.dc.html`.

---

## 1. O que o módulo resolve

O job nasce na produção com status `aguardando_abertura` e só passa a existir
para o financeiro depois que alguém do financeiro **confere os dados da produção
e completa o registro contábil**.

Até esta entrega essa aprovação era **um botão que só mudava o status**. Nenhum
registro contábil era criado: nem categoria, nem competência, nem previsão de
desembolso. O job entrava "aberto" sem nada que o financeiro pudesse usar.

---

## 2. As três telas

| Rota | O que faz |
|---|---|
| `/financeiro/abertura-de-job` | fila dos jobs aguardando abertura, com busca e resumo. ⚠️ **27/08/2026 (decisão 030):** a fila passou a ter **duas coortes** — a faixa **Erratas**, com jobs JÁ ABERTOS que uma errata devolveu para reconferência (botão "Revisar abertura", que abre o resumo da errata), e a faixa **Aberturas novas**, a de sempre. As faixas só aparecem quando as duas existem. |
| — resumo da errata | ⚠️ **Novo em 27/08/2026.** Descrição escrita pelo GP, faturamento e valor do job antes/depois, contagem de linhas afetadas, e "Revisar abertura" (era "Prosseguir para abertura" até 08/09/2026 — decisão 059). |
| — modal de conferência | dados vindos da produção, resumo real da planilha, observações, atalho para a Planilha Interna |
| `/financeiro/abertura-de-job/[jobId]` | formulário de registro financeiro, com rodapé fixo que bloqueia até estar completo. ⚠️ **27/08/2026 (decisão 030):** **salvar aqui É o que encerra a revisão de uma errata** — limpa `jobs.abertura_em_revisao` e libera o envio para faturamento. Não há botão separado de "confirmar revisão". |
| — depois de "Sim, abrir job" | ⚠️ **04/09/2026:** a confirmação volta para `/financeiro/abertura-de-job?aba=aguardando`, a fila. Antes ela empurrava para `/jobs/[id]?from=financeiro`, o detalhe do job no módulo Jobs — quem abre job costuma abrir vários em sequência e tinha de refazer o caminho de volta a cada um. É o mesmo destino que "Reprovar job" já usava. |

A rota antiga `/financeiro/jobs-aguardando-abertura` **virou redirect** — havia
links salvos e `revalidatePath` apontando para ela.

---

## 3. O que o financeiro registra

Sete colunas novas em `jobs`, criadas por
`20260811000002_abertura_job_financeiro.sql`:

| Coluna | Por quê |
|---|---|
| `nome_financeiro` | o financeiro renomeia o job **para o uso dele**, sem renomear o job da produção |
| `categoria_id` | classificação contábil (`categorias_dominio`, escopo `job`) |
| `competencia_trimestre` / `competencia_ano` | competência contábil, sugerida pelo início do job |
| `custo_previsto_total` | **cópia** do planejado dos itens de calha PP no instante da abertura (ver nota de 12/08 abaixo) |
| `data_abertura_financeiro` / `aberto_por` | carimbo de quem abriu e quando; não editável pela UI |

Mais a tabela `jobs_previsao_custo`: a **curva de desembolso** — em que datas o
custo previsto deve sair do caixa. Nasce com RLS, 4 policies, `GRANT` explícito
para `authenticated` e três índices.

⚠️ **Correção de regra (2026-08-12, decidida com o financeiro —
`docs/decisions/004-previsao-de-desembolso.md`).** A primeira versão somava o
planejado de **todos** os itens no custo previsto. Errado: itens de calha BV
(tipos A e D) são pagos pelo cliente direto ao fornecedor e nunca saem do caixa
da California. O que mudou:

1. **Custo previsto = planejado da calha PP** (AR, B, C, F, FI), lido de
   `REGRAS_TIPO_CUSTO.calha`. Job 100% A/D abre com custo **zero e sem curva**,
   com aviso na tela — estado legítimo, não erro.
2. **As datas da curva só podem ser janelas de pagamento** (dias 08 e 20,
   empurradas para o dia útil seguinte em fim de semana; feriado é pendência
   conhecida). O calendário trava, e a action revalida.
3. **A conferência e o formulário mostram os dois números** do fechamento
   (Faturamento previsto e Valor do Job), igual ao modal do envio — e a linha
   "Margem prevista" saiu: com o custo virando só desembolso, ela viraria "100%
   de margem" em job 100% A.
4. **`jobs.faturamento_previsto` passou a ser gravado no INSERT do envio**
   (`abertura-actions.ts`) — antes só a coluna `_abertura` era gravada e o job
   nascia nulo. Migration `20260812000001` recalculou os nulos e os custos já
   gravados (JOB-0008 foi a zero e perdeu a curva, corretamente).

---

## 4. As três decisões de modelagem que importam

**Dois nomes, não um sobrescrito.** O texto do design dizia que o nome gravado
"passa a valer no financeiro **e na página do job**". O time decidiu o
contrário: `nome` (produção) e `nome_financeiro` convivem. Sobrescrever
renomearia o job do GP sem aviso e sumiria com o termo pelo qual ele acha o job
no dia a dia. O custo é ambiguidade — mitigado mostrando o nome da produção como
linha secundária nas telas financeiras.

**O custo previsto é cópia, não soma em tempo real.** Vem de
`SUM(jobs_itens_orcado.total_planejado)`, mas fica **congelado** na coluna. Uma
errata posterior muda o planejado, e a previsão de caixa não pode ser reescrita
retroativamente.

**A curva não trava o realizado.** Ela alimenta o fluxo de caixa e o comparativo
com o planejado. PP e baixa seguem independentes dela.

---

## 5. O formulário

O custo previsto é **read-only**, com selo "Do planejado" e cadeado — vem da
planilha interna, não se digita. O subtítulo mostra a margem calculada. Os chips
de 50%/60% do protótipo saíram.

A curva de desembolso é editável e **tem que fechar com o total** (tolerância de
um centavo — ver `curva.ts`, que arredonda em centavos para dinheiro não
circular com cauda binária). O rodapé fixo bloqueia enquanto faltar campo, com a
mensagem dizendo o que falta.

Sem custo planejado na planilha, a abertura é bloqueada. Antes de implementar
isso foi verificado no banco que **nenhum job real seria travado** por essa
regra hoje.

---

## 6. Um bypass foi fechado

A página do job tinha um botão "Aprovar abertura" que levava o job direto para
`aberto`. Com os campos financeiros obrigatórios, esse caminho abriria jobs
**sem categoria, sem competência e sem custo previsto** — exatamente o buraco
que esta entrega veio fechar.

O botão virou link para o formulário novo, e a server action
`aprovarAberturaJob` foi removida.

---

## 7. Desvios do design, de propósito

- O texto do modal de reprovação dizia que a justificativa "é enviada na
  comunicação do job". Hoje ela só grava `motivo_rejeicao` — o texto foi
  reescrito para o que de fato acontece.
- O botão "Reiniciar" do cabeçalho é controle do protótipo e não entrou.

---

## 8. Verificação (2026-08-11)

`tsc --noEmit` e `next lint` limpos. Fluxo exercitado no navegador **até a
gravação real**, abrindo o JOB-0008:

| Campo | Valor gravado |
|---|---|
| `status` | `aberto` |
| `nome` (produção) | Teste Orçamento — **intacto** |
| `nome_financeiro` | Teste Orçamento |
| categoria · competência | Evento · 3T/2026 |
| `custo_previsto_total` | 8.000,00 |
| `data_abertura_financeiro` / `aberto_por` | 11/08 22:53 UTC · Tiago Mendonça |
| curva | 1 linha · 16/08/2026 · R$ 8.000,00 |

Auditoria gravou `job.aberto_no_financeiro` com competência, custo e número de
datas. Redirecionou para a página do job, que mostra "ABERTO" e custo planejado
de R$ 8.000,00 — o mesmo número. A fila voltou a zero com o empty state certo.

Confirmado que o custo previsto é **relido do banco na Server Action**: o valor
gravado veio de `SUM(total_planejado)`, não do formulário.

⚠️ Durante esta entrega o `.next` corrompeu (`Cannot find module for page`,
`ENOENT ... 0.pack.gz`) por rodar build com o dev server ligado. O conserto é
apagar `.next` e reiniciar. Ver a mesma armadilha na Entrega 16 do
`HANDOFF_ORCAMENTO.md`.

---

## 9. O que ficou aberto

1. **Aba "Jobs abertos"** — a barra de abas já está montada com a aba única e o
   badge de contagem, para a segunda encaixar sem retrabalho de layout.
2. **Páginas próprias do financeiro para o job**, com diferenças de coluna e,
   dentro de *Informações do Job*, previsões de pagamento e PPs.
3. **Faturamento.** Os chips de filtro por faturamento **não** entraram de
   propósito: chip de filtro promete filtrar, e ligado num campo inexistente
   retornaria zero jobs sempre — quem usa concluiria que o dado sumiu, não que a
   feature não existe. "Aguardando encerramento" ainda exigiria mexer no
   `job_status`, cujo fluxo de encerramento está bloqueado em `lib/types.ts`.
4. ~~**`jobs.observacoes`** grava e nenhuma tela lê~~ — desatualizado: o modal
   de conferência lê desde 11/08 ("Observações da produção").
5. **Integração da curva com o Fluxo de caixa** — ver seção 14: a tela da
   task015 ainda não lê `jobs_previsao_custo`.

---

## 10. Migrations

| Migration | O que faz |
|---|---|
| `20260811000002_abertura_job_financeiro.sql` | 7 colunas em `jobs`, tabela `jobs_previsao_custo` com RLS + 4 policies + GRANT + índices, escopo `job` em `categorias_dominio` |
| `20260811000003_categorias_dominio_job_seed.sql` | 5 categorias de job iniciais, idempotente |
| `20260812000001_previsao_desembolso_calha_pp.sql` | recalcula `custo_previsto_total` dos jobs abertos com a regra da calha PP, apaga curvas de desembolso zero e faz backfill de `faturamento_previsto` nulo |

---

# Revisão de 12/08 — previsão de desembolso, janelas de pagamento e os dois números

**Data:** 2026-08-12
**Regra de negócio:** `docs/decisions/004-previsao-de-desembolso.md`
**Origem:** revisão da entrega com o financeiro. Sem design novo — as mudanças
são de regra, não de layout.

---

## 11. Custo previsto passou a ser só o que a California desembolsa

A primeira versão somava o planejado de **todos** os itens no custo previsto.
Errado: itens de calha BV (tipos A e D) são pagos pelo cliente direto ao
fornecedor — esse dinheiro nunca sai do caixa da California e estaria inflando
o fluxo de caixa com desembolsos que não existem.

**A regra agora:** custo previsto = planejado dos itens de **calha PP**
(`AR`, `B`, `C`, `F`, `FI`). O planejado dos tipos A e D **continua existindo
como controle interno da planilha, mas nunca gera previsão de custo** — isso,
por decisão do financeiro, não muda nem em fase futura.

Onde a regra mora:

| Peça | Papel |
|---|---|
| `REGRAS_TIPO_CUSTO.calha` (`lib/calculos/versao-totais.ts`) | campo novo `"PP" \| "BV"`, na mesma matriz das demais regras por tipo — espelha a coluna Calha de `docs/decisions/003` e o trigger `bv_tipo_com_bv` do banco |
| `tipoGeraDesembolso()` / `TIPOS_CALHA_PP` | helpers derivados; tipo novo com `calha: "PP"` entra sozinho |
| `dados.ts` → `planilha_desembolso` | agregado separado do `planilha_planejado` (que segue sendo o total, controle interno) |
| Server Action | relê os itens do banco e refaz a soma com o filtro — não confia no formulário |

**Job 100% A/D abre com custo zero, sem curva e com aviso** ("Nenhum desembolso
previsto pela California") — é estado legítimo, não erro. A action valida a
simetria: custo zero exige curva vazia; custo positivo exige curva que some o
total. A auditoria ganhou `sem_desembolso` no metadata.

Junto com isso, a linha **"Margem prevista" saiu do formulário**: com o custo
virando só desembolso, ela diria "100% de margem" num job 100% A. Rentabilidade
tem casa própria (Resultado planejado, na página do job).

---

## 12. Janelas de pagamento e os dois números do fechamento

**Janelas.** A California paga em duas janelas por mês — **dia 08 e dia 20**,
empurrados para o dia útil seguinte quando caem em fim de semana. As datas da
curva agora só podem ser janelas: a sugestão automática já nasce nelas, o
calendário desabilita os demais dias (`DatePicker` ganhou o prop opcional
`dateDisabled`, aditivo), e a Server Action revalida — regra crítica não
depende do frontend. A matemática vive em `curva.ts`
(`proximaJanelaDePagamento`, `ehJanelaDePagamento`, `janelaSeguinte`).

> ⚠️ Feriado ainda não é tratado — não existe calendário de feriados no
> sistema. Quando existir, o ajuste entra em `ajustarParaDiaUtil`, num lugar só.

**Os dois números.** A conferência, o card "Dados da produção" do formulário e
o modal de confirmação passaram a mostrar **Faturamento previsto** (vermelho) e
**Valor total**, na mesma ordem e hierarquia do modal do envio de job — era a
única tela do fluxo que ainda mostrava um número só. O subtítulo do card "Valor
total do job", que dizia "Faturamento previsto do orçamento" (verdade até os
dois números se separarem), virou "Compromisso total do cliente, somando o que
ele paga direto ao fornecedor".

**`jobs.faturamento_previsto` corrigido nas duas pontas:** o INSERT do envio
(`abertura-actions.ts`) agora grava a coluna viva — antes só a `_abertura` era
gravada e todo job nascia nulo; a migration `20260812000001` recalculou os
nulos com a mesma fórmula determinística do backfill original.

**Abatimento por PP** (para a entrega do fluxo de caixa — as regras já estão
fechadas em `docs/decisions/004`): a PP é o título; quando um item ganha PP, o
planejado inteiro daquele item sai da previsão; o consumo é da data mais
próxima para as seguintes; saldo que passa da data rola para a próxima janela;
encerramento do job encerra o resíduo. Implementação recomendada e registrada:
**resíduo calculado na leitura**, nunca reescrevendo a curva da abertura.

---

## 13. Verificação (2026-08-12)

`tsc --noEmit` e `next lint` limpos. Matemática das janelas validada com casos
reais: 08/08/2026 (sábado) → 10/08; 20/09/2026 (domingo) → 21/09; 21/08 → 08/09.

Fluxo de **desembolso zero** exercitado no navegador até a gravação real,
abrindo o JOB-0009 (100% tipo A):

| Checagem | Resultado |
|---|---|
| Card "Custo previsto total" | R$ 0,00 · "Nenhum item de calha PP" |
| Bloco da curva | substituído pelo aviso âmbar; sem "Adicionar data" |
| Rodapé | "Tudo pronto. Este job não tem desembolso previsto pela California — abre sem curva." |
| Conferência | Faturamento previsto R$ 149,12 (vermelho) + Valor total R$ 1.149,12 |
| Gravação | `aberto`, Evento, 3T/2026, custo 0,00, **zero** linhas de curva |
| Auditoria | `job.aberto_no_financeiro` com `sem_desembolso: true` |
| Migration | JOB-0008 recalculado para custo 0,00 e curva apagada; `faturamento_previsto` do JOB-0009 backfilled (149,12) |

---

## 14. Integração pendente com o Fluxo de caixa (task015)

A task015 (paralela a esta revisão) criou a tela **Fluxo de caixa** sobre a
view `vw_fluxo_caixa` — que lê PPs, contas avulsas e lançamentos, mas **não lê
`jobs_previsao_custo`**. Ou seja: o "previsto" daquela tela hoje é título
emitido, não previsão de abertura.

A integração que falta é exatamente o que `docs/decisions/004` especifica: o
resíduo da curva (curva − planejado dos itens que já têm PP, consumido na ordem
das datas, rolado por janela) entra como camada de previsão por cima dos
títulos. Sem isso, o fluxo de caixa enxerga o desembolso só depois da PP
existir — some o horizonte entre a abertura do job e a emissão das PPs.

> ⚠️ **17/08/2026 — resolvido. Esta seção descreve um estado que não existe
> mais.** A migration `20260817000006_vw_fluxo_caixa_previsoes.sql` colocou o
> resíduo da curva na `vw_fluxo_caixa`, exatamente como a decisão 004 manda, e
> fez o mesmo do lado da entrada — que na época desta seção nem tinha regra
> escrita. Ver **seção 36** e `docs/decisions/018`.

---

# Parte II — Jobs abertos

**Data:** 2026-08-12
**Origem do design:** `Abertura de Job - Financeiro.dc.html`, aba "Jobs abertos"
e tela "Job aberto — visão do financeiro".

---

## 15. As duas telas

| Rota | O que faz |
|---|---|
| `/financeiro/abertura-de-job` | ganhou a **segunda aba**: lista dos jobs já abertos, agrupada por projeto |
| `/financeiro/jobs/[jobId]` | o job na visão do financeiro — somente leitura, focada em dinheiro |

A aba é estado de tela, não rota: as duas listas descem prontas do server
component, carregadas em `Promise.all`. Trocar de aba não refaz query, e as duas
contagens do cabeçalho ficam sempre verdadeiras. A aba inicial é "Jobs abertos"
quando a fila está vazia — que é o estado normal do dia a dia.

**Rota própria para o job, e não a página de Jobs**, porque as duas respondem a
perguntas diferentes: lá é a operação, aqui é o compromisso financeiro. Planilha
interna, erratas e comunicação continuam morando em `/jobs/[jobId]`, e daqui se
navega para lá — duplicar essas três seria criar duas telas caras para manter em
sincronia.

**Nenhuma migration.** Esta entrega é só leitura do que já existe.

---

## 16. O que saiu do design, e por quê

Três coisas do design **não** entraram, todas por falta de dado real por trás —
decisões tomadas com o time antes de codar:

1. **Chips e coluna de faturamento** (`Faturado` / `Aguardando faturamento`) e a
   linha de totais por faturamento. Não existe nada no banco que diga se um job
   foi faturado. Chip de filtro ligado em campo inexistente devolve zero linhas
   sempre, e quem usa conclui que o dado sumiu — não que a feature não existe.
   Entra junto de contas a receber. No lugar, o resumo mostra a contagem e o
   **valor total** dos jobs visíveis, que recalcula com os filtros.
2. **Badge "Aguardando encerramento".** `job_status` não tem esse estado e o
   fluxo de encerramento está registrado como bloqueado em `lib/types.ts`.
3. **Coluna "Situação" nas previsões de pagamento.** No design, a parcela vira
   "Pago" quando a data já passou — mas data que passa não paga nada. Pela
   decisão 004, a previsão é abatida quando a PP do item é emitida. Enquanto
   esse abatimento não existir de verdade, o card mostra o que sabe (data, valor
   e % do total) em vez de inventar um estado. Ver seção 18.

Duas colunas **entraram** no lugar das que saíram, porque agora há dado:
**Categoria** e **Competência**. O filtro "Ano" usa o **ano da competência**, o
eixo contábil, não o do calendário do job.

O KPI de topo segue a regra de 12/08 — **um número só, o Valor do Job** — e não
o "Faturamento previsto" que o design mostrava, anterior a essa regra.

---

## 17. Detalhes que valem registro

- **Nome duplo na lista.** A linha mostra o nome do financeiro e, quando difere,
  o da produção abaixo em cinza. A busca casa com os **dois**: quem procura pode
  lembrar do nome antigo, não do que o financeiro deu.
- **Grupos nascem abertos**, e o state guarda os *fechados* — evita semear o
  state com os ids dos projetos no mount. Com filtro ativo o grupo abre sempre:
  fechado, ele esconderia justamente o job que o filtro encontrou. Mesmo padrão
  de `/jobs`.
- **`aberto_por` não entra como embed.** A FK aponta para `auth.users`, não para
  `profiles`, então o PostgREST não enxerga relação por ali e devolve *"Could not
  find a relationship between 'jobs' and 'profiles'"*. O nome vem de uma consulta
  à parte por id (`profiles.id == auth.users.id`), em paralelo com a do
  realizado.
- **PPs rejeitadas e canceladas** aparecem na tabela, mas ficam **fora** do total
  e dos rodapés: não são compromisso nem desembolso. O rodapé separa o que já
  saiu do caixa (`pago`) do que está comprometido e ainda não pago
  (`em_avaliacao` + `aprovada`).

---

## 18. Verificação (2026-08-12)

`tsc --noEmit` e `next lint` limpos; `npm run build` compilou com as duas rotas
no bundle. No navegador, com dados reais:

| Checagem | Resultado |
|---|---|
| Lista | 10 jobs em 5 projetos, total R$ 2.649.570,15 |
| Filtro GP = Debora Brito | 2 jobs, total recalculado para R$ 537.749,98 |
| Job com curva e PP (JOB-0010) | previsão de 20/08 · R$ 11.760,00 (100%); PP-00007 rejeitada, fora do total ativo; margem R$ 12.316,81 · 51,2% |
| Job sem desembolso (JOB-0008) | card de previsões explica a calha BV; card de PPs mostra o vazio |
| Competência e abertura | preenchidas nas 10 linhas, efeito do backfill dos jobs legados |

---

## 19. O que ficou aberto

1. **Faturamento** — chips, coluna e totais, junto de contas a receber.
2. **Encerramento** — badge e chip, quando o fluxo existir.
3. **Abatimento da previsão por PP** — a coluna "Situação" do card de previsões
   e a integração com `vw_fluxo_caixa` (seção 14). As regras já estão fechadas em
   `docs/decisions/004-previsao-de-desembolso.md`.

---

# Parte III — Envio do job para faturamento

**Data:** 2026-08-13
**Escopo combinado com o time:** etapa 1 de 2. O **encerramento** (resumo de
fechamento, trava por PP/BV em aberto e job somente-leitura) ficou para a etapa
seguinte, por ser a que mais toca o módulo de Jobs.

---

## 20. O passo que faltava

Antes desta entrega não havia nada entre "job aberto" e "financeiro emite a
NF": a `vw_faturamento_pendente` listava **todo job aberto** com faturamento
previsto, e o financeiro descobria sozinho o que estava pronto. Faltavam
justamente as informações que só a produção tem — número da PO, CNAE a usar,
portal do cliente e o vencimento acordado.

Agora a produção **libera** o job, e é essa liberação que põe o job na fila.

| Tabela | Papel |
|---|---|
| `cliente_portais` | portais de fornecedor do cliente. **Vários por cliente** — decisão do time: certos clientes têm mais de um |
| `jobs_envio_faturamento` | a liberação: valor, PO, vencimento, CNAE, portal escolhido, quem enviou e quando. Um por job |

⚠️ **`vw_faturamento_pendente` mudou** (migration `20260813000018`): o ramo
`job` agora exige o envio, e passa a usar o **valor liberado** e o **vencimento
acordado** no lugar do previsto corrente e da data da abertura. O ramo `bv`
ficou intacto. Feita com `create or replace` e lista de colunas idêntica — a UI
da task016 não precisou mudar. **Consequência aceita pelo time: job aberto que
ainda não foi enviado some da aba Faturamento até alguém enviá-lo.**

---

## 21. Decisões

- **O valor vai travado.** Vem de `jobs.faturamento_previsto` (já com erratas) e
  é **relido no servidor** — valor de nota fiscal não vem do formulário. O
  campo é read-only, com selo "Do faturamento previsto".
- **Cópia, não referência.** `valor_faturado` é congelado no envio: errata
  posterior mudaria o valor que a produção declarou ter liberado.
- **CNAE é texto livre nesta fase**, por decisão do time — não existe cadastro
  de CNAE no projeto e criar um agora seria antecipar estrutura sem uso
  definido. Quando virar lista, o campo vira FK.
- **O portal guarda snapshot da URL** além da FK: se o cadastro mudar depois, o
  registro do envio continua dizendo para onde a nota devia ir. O servidor
  confere que o portal escolhido é **do cliente daquele job** — a lista do
  formulário não é garantia.
- **Envio é único por job** (unique em `job_id`) e **não tem DELETE**: é evento,
  não rascunho. NF parcial continua possível do lado do financeiro, onde
  `faturamentos` controla o saldo.
- **O encerramento só aparece depois do envio** — antes disso não há o que
  encerrar.

---

## 22. Abertura saiu da página do job

O bloco "Aprovação financeira" foi **removido** de `/jobs/[jobId]`: abrir e
rejeitar viraram ações exclusivas da Central Financeira, onde o modal de
conferência já tem as duas. Uma responsabilidade, um lugar. No lugar do bloco,
job aguardando abertura mostra só para onde ir.

Sobre "nenhuma PP enquanto o job não for aberto": **já estava valendo** nas duas
camadas — `checarGatesRealizado` (server) e `podeEditarRealizado` (UI) exigem
`aberto` ou `em_producao`. Verificado no navegador: JOB-0011, aguardando
abertura, não mostra "Gerar PP".

---

## 23. Verificação (2026-08-13)

`tsc --noEmit` e `next lint` limpos; `npm run build` compilou. Banco conferido
pelo MCP: 2 tabelas, 7 policies, `authenticated` com acesso, `anon` sem nenhum.

| Checagem | Resultado |
|---|---|
| JOB-0011 (aguardando) | sem "Abrir no financeiro", sem "Rejeitar", sem "Gerar PP"; aviso aponta para a Central Financeira |
| JOB-0010 (aberto) | "Enviar job para faturamento" aparece; encerramento escondido |
| Formulário | valor travado em R$ 21.076,81 (o previsto **após a errata**, não o valor do job); vencimento pré-preenchido com 25/08/2026 da abertura; "Enviar" bloqueado sem CNAE; aviso de portal não cadastrado |

---

## 24. O que falta desta frente

> ⚠️ **Atualizado em 13/08/2026.** Os quatro itens desta lista foram
> entregues — ver seções 25 a 27. O que sobrou está na seção 28.

1. **Cadastro de portais no cliente.** ✅ Entregue — `PortaisCard` em
   `/clientes/[id]`, com inativação em vez de exclusão.

   > ⚠️ **09/09/2026 — o `PortaisCard` saiu.** Os portais passaram a ser
   > editados dentro do próprio formulário de cliente, junto do resto do
   > cadastro, e agora podem ser criados **no mesmo envio** que cria o
   > cliente — antes só depois de ele existir. A regra de não excluir
   > continua igual: o "X" inativa, e a linha fica no formulário com a
   > opção de reativar. `portais-card.tsx` e `portais-actions.ts` ficaram
   > sem uso e **foram apagados em 09/09/2026**. Ver
   > [`docs/decisions/066-o-cliente-nasce-com-marcas-e-portais.md`](docs/decisions/066-o-cliente-nasce-com-marcas-e-portais.md).
2. **A gravação não foi exercitada de ponta a ponta.** ✅ Exercitada no
   JOB-0010 (seção 25).
3. **Etapa 2 — encerramento.** ✅ Entregue (seção 26).
4. **Jobs Abertos ganha a coluna de faturamento.** ✅ Entregue (seção 27).

---

## 25. Parte IV — o envio para faturamento, exercitado

O JOB-0010 foi enviado de ponta a ponta: `valor_faturado` R$ 21.076,81,
`numero_po` PO-2026-0042, vencimento 25/08/2026, CNAE preenchido, portal
"Coupa" do cliente gravado junto com a URL do momento do envio. A auditoria
registrou `job.enviado_para_faturamento`; o botão de envio sumiu da tela e o
de encerramento apareceu no lugar.

O `portal_url` é **cópia**, não referência: o cadastro do cliente pode mudar
de endereço depois, e o registro do envio não pode mudar junto.

---

## 26. Parte IV — encerramento

Regras completas em `docs/decisions/008-encerramento-do-job.md`. O resumo:

- **Só encerra job já enviado para faturamento.**
- **Trava por documento em aberto:** PP em `em_avaliacao`/`aprovada` ou BV em
  `a_negociar`/`confirmado` bloqueiam, e a tela diz **quais** — pelo código da
  PP e pelo item do BV.
- **Resumo de fechamento** antes de gravar: faturamento previsto na abertura ×
  Faturamento (o previsto de agora), desmembrado em custos orçados, honorários
  e encargos/impostos, mais custo realizado e **margem em valor e percentual**.
- **Job encerrado é congelado** — `jobEstaCongelado()` barra edição, PP, BV,
  realizado e errata, no servidor e na interface.

Dois achados no caminho:

1. **`atualizarJob` não tinha gate de status nenhum.** Job cancelado era
   editável. Ganhou a trava.
2. **O card de Status sumiria do job encerrado**, levando junto o registro do
   faturamento — a condição de render dependia só de haver transição ou envio
   pendente. Corrigido: com envio registrado o card fica, e uma frase explica o
   que "encerrado" significa.

**Onde a divergência aparece:** se uma errata mexer no job entre o envio e o
encerramento, o resumo mostra o valor enviado ao lado do faturamento atual e
manda confirmar com o financeiro. O sistema não escolhe qual foi para a nota.

### Verificação (2026-08-13)

`tsc --noEmit` e `next lint` limpos. Conferido no navegador, JOB-0010:

| Checagem | Resultado |
|---|---|
| Trava | "Este job ainda não pode ser encerrado. 1 BV ainda não recebido: Sinalização." — botão desabilitado |
| Faturamento previsto na abertura | R$ 19.684,81 (bate com `faturamento_previsto_abertura`) |
| Faturamento | R$ 21.076,81 (bate com `faturamento_previsto` e com o valor enviado — sem divergência) |
| Desmembramento | custos R$ 17.820,00 · honorários 12% R$ 2.138,40 · encargos 19,54% R$ 4.118,41 → Valor do Job R$ 24.076,81 |
| Margem | R$ 9.958,40 e 41,4% — igual ao "Resultado realizado" do cabeçalho |
| `levantarImpedimentos` (servidor) | rota temporária de leitura devolveu, para os 11 jobs, exatamente o que o SQL direto devolve |

> ⚠️ **Atualizado em 14/08/2026.** O encerramento foi executado de ponta a
> ponta no JOB-0009 — ver seção 29.

---

## 27. Jobs Abertos alinhado ao design

A lista passou a ter as colunas do design: **Código · Nome · Empresa ·
Projeto · Cliente · GP responsável · Abertura · Valor total · Faturamento**.
Saíram Categoria e Competência — não estão no design; os dois campos
continuam existindo no job e aparecem no detalhe do financeiro.

O projeto aparece **duas vezes** de propósito: na faixa do agrupamento e na
coluna. Com o grupo colapsado por um filtro, a linha vira resultado de busca
solto e "de que projeto é isso?" some.

**Chips:** ver seção 29 — o "Aguardando encerramento" do design saiu em
14/08/2026, e a esteira ganhou dois estados de dinheiro.

A tabela `faturamentos` é da outra frente (contas a receber) e está vazia
hoje — por isso "Faturado R$ 0,00". A ligação é polimórfica
(`origem_tipo`/`origem_id`), então não há embed possível: são queries rasas
em `Promise.all`, cruzadas em memória, como manda `docs/PERFORMANCE.md`.

---

## 28. Correção do valor do JOB-0001

`jobs.valor_total` do JOB-0001 estava em **R$ 1.000.000,00** sobre um único
item orçado de R$ 4.000,00 — resquício do campo de valor editável à mão que
o drawer teve antes de o fluxo estar estruturado (o campo já não existe; ver
comentário no topo de `app/(app)/jobs/actions.ts`).

O número correto sai de `calcularTotaisVersao`: 4.000 de custo + 520 de
honorários (13%) + 1.097,00 de imposto 19,53% "por dentro" = **R$ 5.617,00**
— exatamente o que `faturamento_previsto` e `valor_job_abertura` já
traziam. Só a coluna `valor_total` divergia.

Corrigido pela migration `20260814000001_corrige_valor_total_job_0001.sql`,
com guarda no `WHERE` que a torna idempotente e impede que toque em qualquer
outro job. **Autorizado pelo Tiago em 14/08/2026.**

**Conferência do universo inteiro antes de mexer:** a fórmula foi replicada
em SQL e rodada contra os 11 jobs. Os outros 10 batem ao centavo com o
gravado — o JOB-0001 era o único divergente. É o que dá confiança de que a
correção acerta o número, e não que a fórmula estivesse errada.

---

## 29. A esteira ganhou Liquidado e Inadimplente

Regras completas em `docs/decisions/009-esteira-do-faturamento.md`.

O chip "Aguardando encerramento" do design **saiu**: se sobrepunha a
"Faturado" e os dois devolviam o mesmo conjunto (decisão do Tiago,
14/08/2026). No lugar entraram os dois estados de dinheiro:

| Estado | Condição |
|---|---|
| Aguardando envio | sem `jobs_envio_faturamento` |
| Enviado | envio registrado, sem nota |
| Faturado | nota emitida, nada vencido |
| **Inadimplente** | nota emitida e parcela vencida em aberto |
| **Liquidado** | todas as parcelas recebidas |

Chips: **Todos · Aguardando faturamento · Faturado · Liquidado ·
Inadimplente**. "Aguardando faturamento" cobre os dois estados antes da
nota. Liquidado e Inadimplente entram no resumo **só quando existem** —
enquanto o módulo de recebimento não roda, a linha fica igual à do design.

O nome é **"Liquidado"**, e não "Recebido": o sistema já usa `recebido` para
BV e `pago` para PP, e um terceiro "recebido" no nível do job criaria
ambiguidade na tela onde os três aparecem.

A regra mora em `lib/calculos/esteira-faturamento.ts` como **função pura**,
de propósito: `faturamentos` e `titulos_receber` são da frente de contas a
receber, e conferir pela interface exigiria emitir nota no módulo do outro.

---

## 30. Bug corrigido: envio sem PO não funcionava

O campo "Número da PO" é opcional, mas o envio com ele **vazio** falhava,
mostrando ao usuário a mensagem crua do Zod em inglês: *"Expected string,
received null"*.

Causa: o drawer manda `null` quando o campo fica em branco, e o schema era
`z.string().optional()` — que aceita `undefined`, não `null`. Corrigido com
`.nullable()` em `numero_po`. Aproveitando, `portal_id` ganhou mensagem em
português no `.uuid()`, que era o outro caminho capaz de vazar inglês.

**Por que passou despercebido até agora:** os dois envios anteriores
(JOB-0010 e JOB-0001) tinham PO preenchida. O caso opcional só apareceu no
primeiro envio sem PO — exatamente o que o campo opcional existe para
permitir.

---

## 31. Verificação (2026-08-14)

`tsc --noEmit` limpo, `next lint` sem novidades (só os 2 warnings
pré-existentes de `combobox`/`multi-select`), `npm run build` compilou.

### Fluxo completo, JOB-0001

| Checagem | Resultado |
|---|---|
| Valor corrigido | R$ 5.617,00 no cabeçalho, no metadata e no valor de faturamento |
| Envio para faturamento | gravado: R$ 5.617,00, PO-2026-0001, venc. 14/08/2026, CNAE, sem portal (cliente não tem) |
| Trava do encerramento | "Este job ainda não pode ser encerrado. 1 PP sem baixa: PP-00001." — botão desabilitado |
| Resumo | custos R$ 4.000,00 · honorários 13% R$ 520,00 · encargos 19,53% R$ 1.097,00 → Valor do Job R$ 5.617,00 |
| Margem | R$ 2.520,00 e 44,9% — igual ao "Resultado realizado" do cabeçalho |

**O JOB-0001 não foi encerrado.** Para isso seria preciso dar baixa na
PP-00001, e a baixa chama `dar_baixa_pp`, que gera lançamento financeiro e
movimenta saldo de conta bancária — módulo de contas a pagar da outra
frente. Não entrei nele. O caminho feliz foi exercitado no JOB-0009, abaixo.

### Caminho feliz, JOB-0009

| Checagem | Resultado |
|---|---|
| Envio **sem PO** | gravou `numero_po: null` — o bug da seção 30, corrigido e conferido |
| Resumo sem trava | botão "Encerrar job" ativo |
| Números | custos R$ 1.000,00 · honorários 12% R$ 120,00 · encargos 19,53% R$ 29,12 → Valor do Job R$ 1.149,12 |
| Margem sem custo realizado | "—" nos dois campos, com a frase explicando que a conta apareceria como se a receita inteira fosse lucro |
| Encerramento | status `encerrado`, auditoria `job.encerrado` com `{faturamento: 149.12}` |
| Congelamento (interface) | botão "Editar" sumiu; planilha sem "Alterar orçado", sem calha de BV e sem "Gerar PP"; card de Status manteve o registro do faturamento e ganhou "Job encerrado — é histórico. Não aceita edição, PP nem BV." |
| Saiu da lista | Jobs Abertos foi de 10 para 9 |

### Congelamento no SERVIDOR, exercitado

A interface esconder o botão não prova nada — a regra tem que estar na
action. As três foram chamadas direto contra o JOB-0009 já encerrado, por
uma rota temporária, e **as três recusaram**:

| Action | Resposta |
|---|---|
| `atualizarJob` | "Job encerrado — não pode mais ser editado." |
| `cancelarBv` | "Job encerrado — o BV não pode mais ser alterado." |
| `encerrarJob` (de novo) | "Só job aberto pode ser encerrado. Este está em encerrado." |

O teste foi montado para **não gravar em nenhum cenário**, inclusive se a
trava tivesse falhado: `atualizarJob` recebeu os mesmos valores que já
estavam no banco, e `cancelarBv` rodou num item sem BV (a action pararia no
"BV não encontrado" antes de criar qualquer coisa).

Confirmado depois: `updated_at` do JOB-0009 continua no instante do
encerramento (04:55:07), sem rastro da tentativa das 06:47 — e a auditoria
registrou `acao_negada` com `{acao_tentada: "job.atualizado", motivo:
"status_bloqueia_edicao", status_atual: "encerrado"}`.

`cancelarBv` é a prova das três ações de BV: `salvarBv`, `confirmarBv` e
`cancelarBv` passam todas pelo mesmo `carregarContexto`, onde a trava mora.

### A esteira

10 casos rodados contra a função de produção (`classificarFaturamento`),
**10/10 corretos**: os cinco estados, parcela vencendo hoje, parcela paga
com atraso, e a mistura de paga + vencida.

### Jobs Abertos

| Checagem | Resultado |
|---|---|
| Resumo | 9 jobs abertos · Faturado R$ 0,00 · Aguardando faturamento R$ 1.209.838,03 · Valor total R$ 1.654.038,03 |
| Somas conferidas | R$ 1.209.838,03 = R$ 1.209.987,15 − R$ 149,12 (JOB-0009 encerrado). Valor total = R$ 2.649.570,15 − R$ 1.149,12 − R$ 994.383,00 (correção do JOB-0001) |
| Coluna | JOB-0001 e JOB-0010 com selo âmbar "ENVIADO"; os demais "AGUARDANDO ENVIO" |
| Chips | "Liquidado" e "Inadimplente" devolvem 0 jobs e R$ 0,00 — correto, `faturamentos` está vazia |

---

## 32. O que falta desta frente

1. **Liquidado e Inadimplente nunca foram vistos com dado real.** A regra
   está conferida em 10 casos, mas depende de `faturamentos` e
   `titulos_receber` receberem movimento pela frente de contas a receber.
2. **JOB-0001 segue aberto**, com a PP-00001 em avaliação. Encerrá-lo exige
   baixa no módulo de contas a pagar — decisão sua.
3. **Abatimento da previsão de desembolso pela PP** e integração com
   `vw_fluxo_caixa` (seção 14).
4. **Feriados na janela de pagamento.** Hoje o ajuste só empurra sábado e
   domingo (seção 12).

---

## 33. Previsão de recebimento e planilha em leitura na abertura (2026-08-17)

Itens **02 (versão 02a)** e **03** do catálogo
`Abertura de Job - Telas Atuais.dc.html`. Regra nova em
`docs/decisions/015-previsao-de-recebimento-na-abertura.md`.

> ⚠️ **Isto muda o formulário descrito nas seções 3 a 6.** Até aqui a
> abertura registrava **uma** previsão (a curva de desembolso). Agora são
> **duas**, em cards separados: "Previsão de recebimento" em cima,
> "Previsão de custos" embaixo. O selo de status do cabeçalho
> ("Conferido") **foi removido** — decisão do Tiago: é desnecessário.

### O card novo — Previsão de recebimento

Dois números no topo, os mesmos dois do fechamento do envio: **Valor
total do job** (compromisso do cliente) e **Faturamento previsto** (o que
a California recebe, com o selo "Do orçamento"). Abaixo, a tabela de
parcelas — mesma anatomia da curva de desembolso: `#`, data prevista,
valor, % do total, lixeira; "Distribuir igualmente" no cabeçalho,
"Adicionar parcela" no rodapé, e o chip verde/âmbar dizendo se a soma
fecha.

| | Curva de desembolso | Parcelas de recebimento |
|---|---|---|
| Fecha contra | `custo_previsto_total` (planejado da calha PP) | `jobs.faturamento_previsto` |
| Primeira data | janela de pagamento dentro do período do job | data prevista de faturamento do envio |
| Datas seguintes | próxima janela (08/20, ajustada) | +30 dias da anterior |
| Restrição de data | **só** janelas de pagamento | nenhuma — quem manda é o cliente |
| Total zero | abre sem curva (job 100% A/D) | abre sem previsão (nada a faturar) |

O total **não vem do formulário**: a action relê `faturamento_previsto`
do banco antes de conferir a soma, como já fazia com o custo previsto.

### Migration

`20260817000003_jobs_previsao_recebimento.sql` — aditiva, espelho exato
de `jobs_previsao_custo`: 9 colunas, `tenant_id`, RLS ligada, 4 policies
só para `authenticated` via `is_tenant_member`, 3 índices + PK + unique
`(job_id, ordem)`, trigger de `updated_at` e GRANT explícito. Tipo
`JobPrevisaoRecebimento` em `lib/types.ts`, no mesmo commit.

### O resto do quadro 02a

| Onde | O que mudou |
|---|---|
| Cabeçalho | selo de status removido; subtítulo passou a citar as duas previsões |
| Lateral | card novo **"Descritivo do Job"** — o texto que a produção escreveu no envio (`jobs.observacoes`), mais "Enviado por" (o `created_by` do job) e "Orçamento de origem" |
| Lateral | "Ver planilha interna" virou o bloco do protótipo: ícone, título e o resumo real da planilha (`N agrupamentos · N itens · orçado R$ X`) |
| Resumo do registro | ganhou **Faturamento previsto**, **Recebimentos** e **Margem prevista** (faturamento − custo, verde quando positiva) |
| Confirmação | linha "Recebimento" com `N× · primeira → última`, ao lado da linha da curva |

### Item 03 — planilha interna em leitura

Rota nova `/financeiro/abertura-de-job/[jobId]/planilha`, aberta pelo
bloco "Visualizar planilha interna" da lateral. É **a mesma planilha** da
aba Planilha Interna do job — `JobGrupoCard` e `JobTotaisCard`, os
mesmos componentes, sem cópia — com `editable` e `podeAcoes` em `false`:
sem edição de realizado, sem "Alterar orçado", sem trilha de BV/PP.
Cabeçalho com "Voltar para a abertura" e o selo "Somente leitura".

Job que já saiu da fila cai por redirect na planilha da página do job:
esta rota é passo do fluxo de abertura, não uma segunda casa da planilha.

### Fora do escopo, de propósito

- **Itens 01 e 04 a 07 do catálogo não foram tocados** — inclusive o
  diálogo de conferência da fila, que continua existindo (é por isso que
  o protótipo mostra "Em conferência" no cabeçalho e nós não mostramos
  selo nenhum).
- **02b** (card único "Previsões" com tabela unificada) foi avaliado e
  descartado pelo Tiago.
- **Contato de cobrança** (`jobs_contatos`, criado na entrega de
  17/08 do `HANDOFF_ORCAMENTO.md`) **continua invisível para o
  financeiro** — não entrou aqui. A decisão 012 aponta para esta tela e
  está errada; o destino segue em aberto.
- **Duas divergências conscientes do protótipo**, porque copiá-lo diria
  algo falso sobre o nosso dado: o subtítulo de "Valor total do job" no
  card de custos (o protótipo escreve "Faturamento previsto do
  orçamento", mas aqui os dois números são diferentes) e o rótulo
  "Descritivo do Job" no lugar de "Observações da produção" (nome que o
  campo passou a ter nas duas pontas em 17/08).

### Arquivos

`[jobId]/abertura-form.tsx`, `[jobId]/page.tsx`,
`[jobId]/planilha/page.tsx` (novo), `dados.ts`, `curva.ts`, `actions.ts`,
`lib/validations/abertura-financeiro.ts`, `lib/types.ts`.

## 34. Contas a Pagar: a aba "Títulos a Pagar" (2026-08-17)

Protótipo `Contas a Pagar - Titulos a Pagar.dc.html` (25 estados,
interativo). Regras novas em
`docs/decisions/016-titulos-a-pagar-e-baixa-por-parcela.md`.

> ⚠️ **Isto refaz a máquina de pagamento descrita antes deste
> documento.** Até aqui o financeiro aprovava a PP, salvava um "prazo
> financeiro" à parte e baixava a **PP inteira** num lançamento só. Agora
> a aprovação define a **data de pagamento** no mesmo ato, e quem se
> baixa é a **parcela**. Também fecha o adiamento explícito da decisão
> 014 §7.

### As três abas

`Pedidos de Produção (PPs)` · `Títulos a Pagar` · `Recorrências`. A aba
**"Lançamentos Avulsos" foi absorvida**: a avulsa virou um título de
origem `AVULSO` na lista unificada, e a criação passou a ser o botão
"+ Lançamento Avulso" de lá. As rotas de detalhe da avulsa continuam
funcionando. A tela abre em Títulos a Pagar — é o que o financeiro faz
todo dia.

### A lista unificada não tem tabela

Nasce de consulta sobre o que já existe, sem tabela-espelho:

| Chip de origem | Fonte |
|---|---|
| `PP-NNNNN` | `pedidos_compra_parcelas` de PP `aprovada` ou `pago` |
| `AVULSO` | `contas_avulsas` com `recorrente_id` nulo |
| `RECORRÊNCIA` | `contas_avulsas` com `recorrente_id` preenchido |

A recorrência não exigiu nada novo: `gerar_ocorrencias_recorrentes` já
materializava cada ocorrência como uma `contas_avulsas`.

Colunas: Data de pagamento (editável, **vermelha quando difere do
vencimento original**) · Venc. original · Título · Fornecedor · Job ·
Origem · Valor · Parcela `N/T` · Status · Dar baixa. Chips A pagar /
Pagos / Todas, segunda linha de ORIGEM, e faixa de resumo com Em aberto ·
Vencendo em 7 dias · Pagos hoje. Em "Todas", o que ainda precisa sair vem
antes do que já foi pago.

### Duas datas onde havia uma

- **Vencimento original** — o prazo negociado pela produção, impresso no
  PDF. Congelado na emissão.
- **Data de pagamento** — quando o financeiro paga. Nasce na aprovação e
  é repactuável pelo lápis.

O pop-up do lápis exibe **sempre** as duas, mais a **1ª data de
pagamento** já definida — que um trigger no banco congela, para a
promessa não depender da tela.

### PP parcelada: a data desloca todas pelo mesmo delta

Decisão do Tiago. Aprovar em 08/09 uma PP que vencia 01/09 · 01/10 ·
01/11 gera pagamentos em 08/09 · 08/10 · 08/11. Exercitado no banco antes
de liberar, com rollback.

### O formulário de aprovação da PP

| Antes | Agora |
|---|---|
| Bloco "Ações do financeiro" com "Prazo pagamento financeiro" + botão "Salvar prazo" | Campo único **"Data de pagamento" \*** — obrigatório, escolhido antes de aprovar |
| Prazo original numa linha da grade de dados | **Vencimento original em card âmbar destacado**, com o texto "Prazo negociado pela produção com o fornecedor" |
| Botão "Ver PDF" (ícone de olho, abre aba nova) | **"Visualizar documentos"** — PP e anexo(s) lado a lado, em overlay, com as ações de aprovar/rejeitar no rodapé |
| "Dar baixa" e "Cancelar baixa" no rodapé | Saíram. A baixa é da parcela e mora na aba Títulos |

PP fora da avaliação exibe o aviso "Esta PP já saiu da avaliação".
Na lista da aba, a coluna "Prazo Financeiro" virou **"Parcela"** (`1/3`).

### O modal de baixa

Um só, para as três origens. Data do pagamento · Conta que realizará o
pagamento (**sem conta padrão** — escolhida na mão toda vez) · **Centro
de custo do pagamento**, obrigatório.

**"Centro de custo" é o plano de contas (Tipo + Subtipo)** — decisão do
Tiago. Não existe centro de custo no banco, e a legenda do próprio
protótipo ("define onde o custo entra no DRE") descreve o que o plano de
contas já fazia. Vem sugerido pela origem quando ela tem plano, e a
escolha vai para o lançamento sem reescrever a classificação da avulsa.

### Lançamento avulso com dois botões

**Criar** lança a previsão em Títulos a Pagar. **Criar e dar baixa** cria
e abre o modal de baixa em seguida — o pagamento já aconteceu e vai
direto para a conciliação.

### O estorno saiu da UI

Decisão do Tiago: seguir o protótipo, que não tem estorno em lugar
nenhum. `estornarBaixaPP` e `cancelar-baixa-modal.tsx` continuam no
repositório, sem porta na tela — e o arquivo carrega a nota dizendo isso.
**Consequência assumida:** reverter baixa errada hoje exige intervenção
fora da tela.

### Migration

`20260817000004_titulos_a_pagar.sql` — aditiva: 5 colunas
(`data_pagamento` e `data_pagamento_primeira` em
`pedidos_compra_parcelas` e `contas_avulsas`, `pedido_compra_parcela_id`
em `lancamentos_financeiros`), 1 FK, 3 índices, 1 trigger, 3 funções
novas (`aprovar_pp_com_data`, `dar_baixa_pp_parcela`,
`dar_baixa_avulsa_com_plano`, todas `security definer` com `search_path`
fixo e **sem `EXECUTE` para `PUBLIC`**), `gerar_ocorrencias_recorrentes`
redefinida, e as views `vw_a_pagar` / `vw_fluxo_caixa` passando a
listar **uma linha por parcela em aberto** — sem isso o Fluxo de Caixa
nasceria concentrando num dia o que sai em três.

Nada removido: `prazo_pagamento_financeiro` virou espelho da 1ª parcela
(com comentário no banco), e `dar_baixa_pp` / `estornar_baixa_pp`
continuam existindo.

### Fora do escopo, de propósito

- **Contas a Receber e Fluxo de Caixa** não foram tocados (Telas 3.3 e
  3.4).
- **Contato de cobrança** (`jobs_contatos`) segue invisível para o
  financeiro — a lacuna da decisão 012 continua aberta.

---

## 35. Contas a Receber: faturamento agrupado, parcial e avulso (2026-08-17)

Protótipo `Contas a Receber - Faturamento Agrupado.dc.html`, mais o
arquivo `Contas a Receber - Faturamento - notas de implementacao.md` do
mesmo projeto. Regras novas em
`docs/decisions/017-faturamento-agrupado-parcial-e-avulso.md`.

> ⚠️ **Isto muda o formulário de emissão descrito antes deste
> documento.** Uma NF deixa de ser "uma nota, um job": passa a cobrir
> vários jobs do mesmo cliente, e pode cobrir só parte do saldo de cada
> um. **Tipo e Subtipo saíram do formulário de emissão** e passaram a ser
> pedidos na baixa do título. **Série saiu das telas** (continua no banco,
> com default `1`). E o título a receber ganhou uma **previsão de
> recebimento** editável, ao lado do vencimento.

### A nota virou cabeçalho + linhas

| Camada | Tabela | Responde |
|---|---|---|
| Cabeçalho | `faturamentos` | o que é esta nota |
| **Linhas** | **`faturamento_itens`** (nova) | **o que ela cobre, e por quanto de cada** |
| Recebimento | `titulos_receber` | como o dinheiro entra |

`faturamentos.origem_id` fica **vazio na nota agrupada** — quem quiser
saber o que a nota cobre lê `faturamento_itens`. Gravar "o primeiro job"
faria qualquer leitura futura atribuir a nota inteira a ele.

### A aba Faturamento agora tem uma linha por PARCELA

Tabela nova `jobs_envio_faturamento_parcelas`: ao enviar o job para
faturamento, **a produção informa em quantas notas ele será faturado**,
com valor e vencimento de cada parcela. Cada parcela é uma linha da aba,
faturada por sua própria NF.

Não confundir com `jobs_previsao_recebimento` (seção 33): aquela diz
*quando o dinheiro entra*, esta diz *em quantas notas o job sai*.

Colunas: Origem · Job/descrição · Cliente · Valor (da parcela) · Já
faturado · Saldo a faturar (com "total do job") · Parcela `N/T` ·
Vencimento · Ação. Chips de filtro **por cliente com contagem**, busca, e
faixa "A faturar".

**Notas já emitidas permanecem na aba**, em verde, com chip `FATURADO` e
botão `NF <número>` que reabre o mesmo formulário em **somente leitura**
(campos bloqueados, sem seletor total/parcial, sem lixeiras nem atalhos,
rodapé "Fechar", e **Visualizar NF** abrindo o PDF no próprio painel).

### Agrupado, parcial e avulso

- **Agrupado:** botão "Faturamento Agrupado" liga o modo de seleção
  (checkbox por linha + selecionar todos). Com mais de um cliente na
  seleção **o formulário não abre** — o erro sai na própria barra,
  nomeando os clientes. **BV nunca entra**: a contraparte dele é o
  fornecedor, e o checkbox fica desabilitado.
- **Parcial:** seletor `Valor integral` × `Faturamento parcial` no topo
  de "Jobs nesta NF". No parcial cada job ganha campo editável, botão
  `50% do valor`, selo "Parcial" e a linha "R$ X volta para a aba
  Faturamento", com resumo azul do que retorna. Valor acima do saldo
  bloqueia no cliente, na action **e** na RPC.
- **Avulso:** mesmo drawer, com cliente, valor total, job de referência
  (só rastreio — não consome saldo) e centro de custo obrigatório. Não
  altera saldo de nenhum job.

**Não existe NF programada.** O modelo "1 NF por parcela" foi avaliado no
protótipo e descartado; quem não quer faturar tudo agora usa o parcial.

### Aba Títulos a Receber

Colunas: ✎ Vencimento · Previsão de recebimento · Nota fiscal · Cliente ·
Jobs cobertos · Data de recebimento · Valor · Parcela · Status · Ação.
NF de vários jobs exibe o selo **"Agrupada · N jobs"** e a lista.

Três datas, e **duas são imutáveis**: o vencimento da NF e a 1ª previsão
registrada, as duas congeladas por trigger. O lápis muda só a previsão,
que aparece em **âmbar** quando difere do vencimento — e é ela que
`vw_fluxo_caixa` passou a ler.

A baixa pede **data do recebimento**, **conta bancária que recebeu** e
**centro de custo do recebimento** (o par Tipo + Subtipo). Título
recebido sempre tem data — invariante garantida no diálogo, no schema e
dentro da RPC.

**Estorno e cancelamento de NF não têm porta nesta tela**, seguindo o
protótipo e a mesma decisão da 016 §9. As actions continuam no
repositório.

### Migration `20260817000005_contas_a_receber_agrupado.sql`

Aplicada e conferida pelo MCP. Duas tabelas novas
(`jobs_envio_faturamento_parcelas` e `faturamento_itens`, ambas com RLS,
policies só para `authenticated` via `is_tenant_member`, índices e ACL
sem `anon`), 2 colunas em `titulos_receber`, 1 trigger,
`dar_baixa_titulo_com_plano` nova (`security definer`, `search_path`
fixo, **sem `EXECUTE` para `PUBLIC`**), `emitir_faturamento` e
`cancelar_faturamento` redefinidas, e as views `vw_faturamento_pendente`
(uma linha por parcela) e `vw_fluxo_caixa` (título pela previsão).

Backfill aditivo: os 3 envios existentes ganharam 1 parcela `1/1` com o
valor e a data que já tinham.

**Único item do lado destrutivo, autorizado pelo Tiago:** o CHECK
`chk_faturamento_origem` foi substituído por uma versão que aceita
`origem_id` nulo em job/BV. `faturamentos` tinha 0 linhas.

Lógica exercitada no banco com rollback: NF parcial de R$ 4.000 sobre uma
parcela de R$ 7.025,60 deixou saldo de R$ 3.025,60; cancelar a NF
devolveu os R$ 7.025,60; e um `update` forçando vencimento e 1ª previsão
para 1999 manteve as duas intactas.

### Fora do escopo, de propósito

- **Fluxo de Caixa** (Tela 3.4) não foi tocado.
- **Contato de cobrança** (`jobs_contatos`) segue invisível para o
  financeiro, por decisão do Tiago nesta sessão — a lacuna da decisão 012
  continua aberta.
- **O abatimento da previsão de recebimento da abertura** pelo título
  emitido continua sem regra escrita (pendência da seção 33 / decisão
  015). É a Tela 3.4 que vai precisar dela.

---

# Parte VIII — Fluxo de Caixa

**Data:** 2026-08-17
**Origem do design:** `Fluxo de Caixa.dc.html`, projeto Claude Design
`69342d83`. (O arquivo `Fluxo de Caixa - Tela Atual.dc.html`, no mesmo
projeto, é só o "antes".)

---

## 36. A tela virou matriz, e as previsões entraram no caixa

A tela anterior era uma lista de períodos com três colunas — previsto,
realizado, saldo acumulado. Ela respondia "quanto entra e quanto sai", mas
não respondia as duas perguntas que o financeiro faz de verdade: **de onde
vem esse previsto** e **quando o caixa aperta**.

A tela nova é uma **matriz período × natureza**: 3 colunas de passado mais
o horizonte, cada uma rotulada `REALIZADO`, `EM CURSO` (a fronteira do
hoje, destacada) ou `PREVISTO`. As linhas-mestre são Entradas, Saídas,
Líquido do período e Saldo projetado.

### As três camadas, que são o ponto da tela

Cada natureza se abre em três componentes, iguais em todas as colunas:

| Componente | O que é | De onde vem |
|---|---|---|
| Já movimentado nas contas | caixa efetivo, já baixado | `lancamentos_financeiros` |
| Títulos em aberto | documento emitido, ainda não pago | parcela de PP, conta avulsa aprovada, título a receber |
| Só previsão (abertura do job) | curva do job, ainda sem documento | `jobs_previsao_custo`, `jobs_previsao_recebimento`, parcelas do envio |

**Essa separação é a entrega.** Antes, "previsto" misturava título e
previsão — e previsão da abertura nem chegava à tela. Agora dá para ver
que R$ 300 mil de saída em outubro são R$ 100 mil de PP já emitida e
R$ 200 mil de curva que ainda pode mudar. São dois graus de certeza
diferentes, e decidir pagamento com eles somados é decidir no escuro.

Cada componente expande até o item, com descrição, data, regional e conta
bancária (ou "sem conta alocada").

### A regra mora no banco

A `vw_fluxo_caixa` ganhou a coluna `classe` (`movimento` / `titulo` /
`previsao`) e as linhas de previsão. **A tela não recalcula nada** — só
agrupa e soma. Consequência: o DRE e qualquer leitor futuro da view
recebem o abatimento e as rolagens prontos.

O que a view passou a fazer, e que ninguém fazia antes:

- **Saída:** resíduo da curva = curva da abertura − planejado dos itens que
  já têm PP, consumido da data mais próxima para a mais distante com piso
  em zero, e o que venceu sem virar PP rola para a próxima janela de
  pagamento. É a decisão 004, enfim implementada.
- **Entrada:** job **sem** envio para faturamento projeta pela previsão da
  abertura; job **com** envio projeta pelas parcelas do envio, menos o que
  já virou título. Previsão vencida sem NF é lida em hoje + 1. Era a
  lacuna que as decisões 015 e 017 registraram — agora é a **decisão 018**.
- **Regional:** rateio entra proporcional, o que fez a view emitir uma
  linha por regional nas origens rateadas.

### Conferência no banco (17/08/2026)

Resíduo da curva, batido job a job contra `curva − planejado dos itens com
PP`: JOB-0001 2.500 − 1.000 = **1.500**; JOB-0004 250.900 − 4.500 =
**246.400**; JOB-0010 11.760 − 0 = **11.760**; JOB-0013 65.000 − 40.000 =
**25.000** (a 1ª das 2 parcelas da curva zerou inteira, e só a 2ª aparece).

Rolagem: as previsões vencidas caíram todas em **20/08** (a próxima janela
de pagamento a partir de 17/08); a parcela de envio vencida do JOB-0001
caiu em **18/08** (hoje + 1); a do JOB-0010, com vencimento futuro em
25/08, ficou onde estava.

As **duas cópias da regra de janela** — `curva.ts` no TypeScript e
`fc_proxima_janela_pagamento` no SQL — foram comparadas em 6 datas,
incluindo os casos de fim de semana (08/11/2026 é domingo → 09/11;
20/12/2026 é domingo → 21/12). Concordam em todas.

### Saldo bancário: lido, não reconstruído

O protótipo reconstrói o saldo de abertura da janela a partir do saldo de
hoje. Aqui ele vem do razão, pela função nova `fc_saldos_por_conta(date)`:
saldo inicial cadastrado da conta + lançamentos até a data. O servidor
pede o saldo na véspera da âncora (4 meses atrás) e o cliente caminha daí
para frente — um número exato, e uma consulta só.

### Migrations

`20260817000006_vw_fluxo_caixa_previsoes.sql` — a `vw_fluxo_caixa`
redefinida com `create or replace` (as 13 colunas antigas no mesmo nome,
tipo e posição; `classe` e `regional_id` no fim), mais
`fc_ajusta_dia_util`, `fc_proxima_janela_pagamento` e
`fc_saldos_por_conta`. **Nenhuma linha de dado tocada.**

`20260817000007_fc_janelas_grant_public.sql` — correção. A 000006 revogou
`execute` de `public` nas três funções seguindo o padrão das RPCs do
projeto, e isso quebrou a leitura da view: o teste de `execute` é feito
contra quem consulta, não contra o dono da view, então qualquer papel que
leia `vw_fluxo_caixa` precisa executar a função de janela. As duas funções
de data voltaram ao `public` — são aritmética pura, sem acesso a tabela.
`fc_saldos_por_conta`, que lê dado, continua restrita a `authenticated`.

### Fora do escopo, de propósito

- **Filtro "Divisão" do protótipo removido** — o conceito não existe no
  banco. Decisão do Tiago (decisão 018 §5).
- **`security_invoker` nas views** — as três views do schema ignoram a RLS
  das tabelas de baixo. Ligar fecha numa linha e foi conferido que não
  quebraria nada; o Tiago colocou acessos na fase de cadastro de usuários,
  depois de todas as telas definidas.
- **Verificação no navegador** — não feita nesta sessão, por combinação:
  segue consolidada na etapa final de testes.
- **Contato de cobrança** (`jobs_contatos`) segue invisível para o
  financeiro; a lacuna da decisão 012 continua aberta.

---

## 37. O contato de cobrança ficou visível para o financeiro (P1)

**Data:** 2026-08-17

A Tela 1.6 criou `jobs_contatos` e passou a **exigir** ao menos um
contato de cobrança para enviar o job para abertura. Mas a leitura só
existia num lugar: o modal "Ver dados do job", na tela da versão — lado
do **orçamento**. Nenhuma tela do financeiro exibia o dado.

Ou seja: o campo era obrigatório, estava gravado e íntegro, e **quem
precisava cobrar não conseguia ver a quem cobrar**. A justificativa da
decisão 012 não se cumpria.

### Onde entrou

| Tela | Forma | Por quê ali |
|---|---|---|
| `abertura-de-job/conferencia-dialog.tsx` | caixa, no padrão do Descritivo | é o único momento de devolver o job por contato faltando ou e-mail torto, **antes** de assumi-lo |
| `financeiro/jobs/[jobId]` | seção própria | a referência do dia a dia, com o job já aberto |
| Contas a Receber · aba **Faturamento** | linha compacta sob a contraparte | quem cobrar ao lado de quem é cobrado, no momento em que a nota nasce |
| Contas a Receber · aba **Títulos a Receber** | linha compacta sob os jobs cobertos | é onde a cobrança de fato acontece |

As duas últimas **revertem** a decisão que o Tiago tinha tomado horas
antes, na sessão da Tela 3.3 (decisão 017: "contato de cobrança não entra
nesta tela"). Nota ⚠️ datada nas duas decisões, 012 e 017.

### Dois arquivos novos, e o motivo de existirem

`lib/data/contatos-cobranca.ts` e
`components/financeiro/contatos-cobranca.tsx`. São quatro telas lendo o
mesmo dado e desenhando o mesmo bloco — a alternativa era o mesmo
`select` e o mesmo JSX copiados quatro vezes, que é **exatamente** como as
cores das planilhas divergiram entre si
(`docs/09-identidade-visual-ui.md`). O componente tem duas
apresentações, `Caixa` e `Inline`, porque são dois contextos: diálogo e
tabela densa.

A query é uma só por tela, por lote de job ids, coberta pelo índice
`idx_jobs_contatos_job` — nada de N+1 por linha de tabela.

### Detalhes que valem registro

- **NF agrupada junta os contatos dos vários jobs**, deduplicados por
  e-mail (nome como reserva, quando não há e-mail). O mesmo contato
  respondendo por três jobs aparece uma vez.
- **BV não tem contato**, porque não tem job — a contraparte é o
  fornecedor.
- **Job anterior a 17/08/2026 não tem contato** e nunca terá: a exigência
  nasceu com a Tela 1.6 e não houve backfill. A tela diz "sem contato de
  cobrança" em vez de esconder a seção — ausência é informação.

### Sem migration

Nada mudou no banco. `jobs_contatos` já existia com RLS, policies e
índice; esta entrega é só leitura.

## 38. Verificação no navegador: três correções no financeiro (2026-08-18)

A etapa final de verificação do plano de telas percorreu a esteira
inteira com dado real — JOB-0015 aberto, PP-00009 de R$ 12.000,00 em 3
parcelas, NF 900123 agrupando duas parcelas com faturamento parcial. Ela
achou três coisas que as entregas 34 e 35 deixaram passar, e que este
item corrige. Migration
`20260818000001_baixa_por_parcela_e_data_aprovacao.sql`.

### ⚠️ A baixa por parcela estava bloqueada da SEGUNDA em diante

**Corrige a entrega 34.** A `20260805000003_lancamentos_financeiros.sql`
criou `uniq_baixa_ativa_por_pp`, único em
`lancamentos_financeiros(pedido_compra_id) where origem = 'pp_baixa'`,
numa época em que uma PP tinha uma baixa. A entrega 34 passou a inserir
**um lançamento por parcela** e não substituiu o índice: a 1ª parcela
baixava, e da 2ª em diante o Postgres recusava — com a mensagem crua
`duplicate key value violates unique constraint` chegando à tela. Na
prática, **PP parcelada nunca chegava a `pago`**.

O índice virou `uniq_baixa_ativa_por_parcela`, em
`(pedido_compra_parcela_id)`. A unicidade continua existindo, só que na
granularidade certa; o estorno segue funcionando porque troca a origem
para `pp_baixa_estornada` e sai do índice parcial. O índice antigo foi
recriado como caso de borda (`uniq_baixa_ativa_por_pp_sem_parcela`), para
lançamento de baixa sem parcela vinculada — que o fluxo atual não produz.

Conferido depois da correção: as parcelas 2/3 e 3/3 da PP-00009 baixaram
pela tela, a PP passou a `pago` na última, e ficaram 3 linhas em
`lancamentos_financeiros`.

⚠️ **Fora do escopo, e conhecido:** `estornar_baixa_pp` (estorno da PP
inteira) ainda pega `limit 1` dos lançamentos e devolve a PP a
`aprovada` sem limpar `pago_em` das parcelas. Desde a decisão 016 ela não
tem porta na interface; consertá-la exige decidir a semântica do estorno
com parcelas.

### ⚠️ Aprovar PP sem data de pagamento passava no servidor

**Corrige a entrega 34.** A decisão 016 fez da "Data de pagamento" o que
a aprovação decide. O caminho da tela sempre esteve certo
(`aprovarPPComData` → `aprovar_pp_com_data`, que exige a data e desloca
as parcelas). O furo era a action **legada** `aprovarPP`, que ficou sem
chamador na UI mas continua exposta pela rede: chamada direta, aprovava
com `prazo_pagamento_financeiro` nulo, e os títulos nasciam com data de
pagamento vazia e sem 1ª data registrada — quebrando a repactuação.

A trava entrou nos dois lugares: na RPC `aprovar_pp` (último portão) e na
action, para a mensagem chegar em português.

### A NF reaberta mostrava uma parcela em vez das que existem

**Corrige a entrega 35.** Em `faturar-drawer.tsx`, o modo leitura montava
**uma parcela sintética** com o total da nota. Uma NF emitida em 2×
reabria dizendo 1×, com o valor cheio — os títulos no banco estavam
certos, e a própria lista marcava a linha como `2x`, mas o formulário de
conferência contava outra história.

O `page.tsx` já carregava os títulos para contar as parcelas; agora leva
junto valor e vencimento de cada uma, em `FaturadoRow.parcelas`, e o
drawer usa essas. O fallback sintético sobrou só para nota antiga sem
título vinculado.

### Mensagem de erro da baixa

Violação de constraint deixou de vazar para o usuário: `mensagemDeBaixa`
em `actions-titulos.ts` traduz as que conhecemos, deixa passar o texto
das RPCs (que já é português) e cai numa frase genérica no resto,
mandando o original para o log do servidor.

### Cadastro: subtipos provisórios do plano de contas

A verificação esbarrou num impedimento que **não é de código**: a baixa
exige centro de custo com Tipo **e** Subtipo, e só 2 dos 15 tipos tinham
subtipo cadastrado. Na prática, toda baixa era obrigada a sair como
"05 · Despesa com Pessoal / Salário", inclusive a de um pedido de
produção.

Por decisão do Tiago (18/08/2026), os 13 tipos restantes ganharam **um
subtipo provisório `999 · Geral (provisório)`**, criado pela action
`criarSubtipo` — com validação e auditoria, não por SQL direto. O código
999 é proposital: deixa a faixa 001–099 livre para o plano de contas real
e marca na tela o que ainda é provisório. **Trocar por subtipos de
verdade é trabalho pendente do cadastro.**

## 39. As duas decisões do dia: estorno por parcela e saldo sem regional (2026-08-18)

Fecham as duas perguntas que a verificação deixou em aberto. Migration
`20260818000002_estorno_por_parcela.sql`.

### Estorno virou por parcela — e a versão antiga foi desarmada

A decisão 016 mudou a baixa para a parcela e **deixou o estorno para
trás**. O Tiago fechou a simetria: aprovar é por PP (e gera um título por
parcela), dar baixa e estornar são por parcela.

`estornar_baixa_pp_parcela` gera o lançamento reverso, devolve a parcela
para em aberto e traz a PP de `pago` de volta a `aprovada` — espelho
exato da baixa, que só promove a `pago` quando a última parcela cai. A
action é `estornarBaixaParcela`, em `actions-titulos.ts`, ao lado da
baixa que ela reverte; a antiga `estornarBaixaPP` **saiu** de
`actions.ts`.

A RPC velha `estornar_baixa_pp` não foi derrubada: ela agora levanta
exceção apontando para a substituta. Derrubar calaria um chamador; assim
ele é avisado. Também perdeu o `execute` para `public`, que arrastava
desde as 13 funções antigas.

**Por que ela era um perigo:** pegava `limit 1` dos lançamentos da PP,
criava um reverso e devolvia a PP a `aprovada` **sem limpar `pago_em` das
parcelas**. Numa PP de 3 parcelas pagas, o resultado seria uma PP
"aprovada" com as 3 parcelas ainda marcadas como pagas e um só lançamento
revertido.

**O estorno continua sem porta na UI**, como a decisão 016 mandou — o
protótipo não tem estorno em lugar nenhum. `cancelar-baixa-modal.tsx`
segue parado, mas agora aponta para a action certa e recebe uma
**parcela** em vez de uma PP: religá-lo é montá-lo em algum lugar.

**Ciclo exercitado ao vivo:** PP-00009 com as 3 parcelas pagas → estorno
da 3/3 (parcela em aberto, PP de volta a `aprovada`, original virou
`pp_baixa_estornada`, nasceu um `pp_estorno` de entrada) → nova baixa da
3/3 (PP de volta a `pago`). Parcelas 1 e 2 intactas o tempo todo.

### Fluxo de caixa: o saldo é da conta, nunca da regional

A verificação mostrou que, com filtro de regional, os indicadores partem
do saldo bancário inteiro. **Decisão do Tiago: está certo assim** — conta
bancária não tem regional, então o ponto de partida é escolhido pelo
filtro de CONTA ("Todas agregadas" ou uma conta específica), e o filtro
de regional recorta só os **fluxos**.

Nada mudou no código; ficou registrado em `docs/decisions/018` para não
ser "consertado" por engano depois.

## 40. O estorno voltou para a tela, no título já pago (2026-08-18)

Fecha o que a entrega 39 deixou pela metade: a semântica do estorno já
estava certa (por parcela), mas ele continuava sem porta na interface. O
Tiago pediu a porta de volta — "adicione a opção de fazer um estorno ao
clicar em um título sobre o qual já foi dado baixa, com um botão no
formulário aberto com o clique". **Revoga a parte da decisão 016 que
tirava o estorno da UI**; ver a segunda nota de 18/08 lá.

### O que abre no clique

`components/financeiro/baixa-registrada-dialog.tsx` — espelho em leitura
do `BaixaTituloDialog`. Em cima, os dados do título (origem, parcela,
venc. original, data de pagamento, valor). Embaixo, um bloco verde
**"Enviado para a conciliação"** com o que a baixa gravou: **pago em ·
conta · centro de custo**. É a conferência que antes só existia como
texto miúdo embaixo da descrição na tabela.

Abrem o diálogo: a **linha inteira** do título pago e o chip
**"Conciliação"**, que virou botão. Título em aberto **não** é clicável
na linha — as ações dele são o lápis da data e o "Dar baixa", e um
clique solto não pode disparar pagamento.

### O estorno em dois tempos

Dentro do formulário, primeiro aparece só o botão **"Estornar baixa"**.
Clicando nele é que surgem o campo de motivo (mínimo 10 caracteres) e o
**"Confirmar estorno"**, com um "Voltar" para desistir. É a ação mais
destrutiva da aba — desfaz dinheiro que já foi para a conciliação —,
então não fica a um clique de quem só queria conferir a baixa.

### A action

`estornarBaixaTitulo({origem, id, motivo})`, irmã de `darBaixaTitulo` e
com a mesma assinatura: origem `pp` cai em `estornarBaixaParcela`,
`avulso` e `recorrencia` em `estornarBaixaAvulsa`. A aba unificada não
precisa saber que por baixo existem duas tabelas — é a mesma escolha que
a baixa já fazia.

Sem migration: as duas RPCs já existiam (a de parcela nasceu na entrega
39). `cancelar-baixa-modal.tsx`, que estava parado esperando exatamente
isto, foi **removido** — o diálogo novo faz o que ele fazia e mais.

**Exercitado pela tela:** parcela 3/3 da PP-00009 → clique → "Estornar
baixa" → motivo curto manteve o confirmar desabilitado → motivo completo
liberou → estornada. Contadores acompanharam (Pagos 3→2, A pagar 1→2, Em
aberto R$ 6.000,00), a PP voltou a `aprovada` e o extrato ganhou o par
`pp_baixa_estornada` + `pp_estorno`.

---

## 41. A categoria do job passou a vir do orçamento (2026-08-19)

**Origem:** pedido do Tiago de 19/08 — *"O campo atual não existe e não
faz sentido."* Regra na
[decisão 019](docs/decisions/019-categoria-do-job.md).

O select **"Categoria do job"** da abertura oferecia um vocabulário
próprio do financeiro (`categorias_dominio`, escopo `job`: Ativação de
marca, Conteúdo · Digital, Evento, Fee mensal, Trade · PDV) que não
existia em nenhuma outra tela e que quem abria o job preenchia do zero.
Agora ele mostra **a categoria que a produção deu ao job no orçamento** —
escopo `orcamento`: Ativação, Conteúdo, Extra, Influencer.

### O que mudou nas telas da abertura

1. **Formulário de abertura** — o campo chega **pré-selecionado** com a
   categoria do orçamento e lista o mesmo vocabulário. Abaixo dele, a
   legenda "Vem do orçamento `NOV-0002/26-02`. Pode ser trocada aqui sem
   alterar o orçamento" — mesmo espírito da legenda do "Nome do job".
   Continua obrigatório para abrir.
2. **Pop-up "Conferir o job antes de abrir"** — linha **Categoria** entre
   "Produto" e "Cidade · Regional", com o mesmo valor.
3. **Painel "Dados da produção"** (coluna direita do formulário) — mesma
   linha, mesma posição, mas com o valor **do orçamento**, fixo. Ele não
   acompanha o select: se o financeiro trocar a categoria, o painel segue
   mostrando a que a produção mandou e o **"Resumo do registro"**, no pé
   da página, mostra a escolhida. É a mesma divisão que o nome do job já
   fazia entre as duas caixas.
4. **Botão do pop-up de conferência** — "Aprovar e preencher abertura"
   virou **"Preencher Abertura"**. Ele nunca aprovou nada: só navega para
   o formulário, e a aprovação é o "Abrir job no financeiro" lá no fim.

### Trocar aqui não mexe no orçamento

A troca grava em `jobs.categoria_id` e para por aí — mesmo padrão do
`nome_financeiro`. A Server Action passou a exigir escopo `orcamento`
(era `job`), além de tenant e `ativo`, que já conferia.

**Categoria inativada** entre o envio e a abertura deixa o campo vazio em
vez de pré-selecionar um id que o servidor recusaria: o rodapé volta a
pedir "Selecione a categoria do job", e o botão fica travado.

### A troca de vocabulário em si não pediu migration

`jobs.categoria_id` é FK solta para `categorias_dominio`, sem CHECK de
escopo — quem valida é a action. O que exigiu migration foi o passo
seguinte, na nota abaixo.

**Leitura sem custo novo:** `categoria_id` e o nome entram no embed de
`orcamento` que `SELECT_JOB_FILA` já fazia para pegar o código — nenhuma
query a mais na fila nem na tela de abertura.

**Verificação:** `tsc --noEmit` e `next lint` limpos. Exercitado no
navegador com o JOB-0014 (orçamento NOV-0002/26-02, categoria
**Ativação**): a conferência mostrou "Categoria · Ativação" e o botão
"Preencher Abertura"; o formulário abriu com "Ativação" selecionada e o
dropdown listando exatamente Ativação, Conteúdo, Extra e Influencer.
Nada gravado — o job segue em `aguardando_abertura`.

---

⚠️ **O escopo `job` foi apagado, no mesmo dia (2026-08-19).** O parágrafo
acima dizia que as 5 categorias ficariam no banco e que o destino delas
era assunto aberto — não é mais. O Tiago decidiu apagar, e a migration
`20260819000001_encerra_escopo_job_das_categorias.sql` fez em três passos:

1. **Os 12 jobs saíram de lá primeiro** — a FK é `ON DELETE RESTRICT`, o
   DELETE não passaria com eles apontando. Cada um herdou a categoria do
   orçamento dele: JOB-0005 a 0010, 0013 e 0015 (8) viraram **Ativação**;
   JOB-0001 a 0004 (4) ficaram **sem categoria**, porque ORC-0001/0002/0003
   e PEVETE-0002/26-01 são anteriores à obrigatoriedade de 17/08 e nunca
   tiveram uma. Nulo é estado legítimo aqui — perda aceita pelo Tiago, em
   vez de inventar valor.
2. **Uma trava** aborta a migration se sobrar algum job preso, com a
   contagem no erro, em vez de estourar FK no meio do DELETE.
3. **As 5 linhas foram apagadas.**

No código, `'job'` saiu do tipo `CategoriaDominioEscopo`, do Zod
(`lib/validations/categorias-dominio.ts`), do seletor do drawer e do
filtro da lista. **Cadastros › Categorias virou "(Projeto/Orçamento)"**, e
a descrição da tela agora diz que o job herda a categoria do orçamento.

**Conferido pelo MCP depois de aplicar:** `categorias_dominio` só tem
`projeto` (4) e `orcamento` (4); os 8 jobs migrados aparecem com
**Ativação · escopo orcamento** e os 4 antigos sem categoria.

---

## 42. Abertura de Job: projeto do financeiro, contas do job e as cinco abas (2026-08-20)

Design: `Abertura de Job - Financeiro.dc.html`.
Regra completa em [`docs/decisions/021`](../decisions/021-projeto-do-financeiro-e-edicao-da-abertura.md).
Migration: `20260820000011_projetos_financeiro_e_contas_do_job.sql`.

Duas telas mudaram: o **formulário de abertura** e o que abre ao **clicar
num job** na aba de jobs abertos.

### O que entrou no formulário de abertura

| Campo | O que é |
|---|---|
| **Projeto** * | Editável, com "+" para criar projeto ali mesmo. Arrumação do financeiro, invisível para a produção. ⚠️ **28/09/2026 (decisão 119):** o "+" só reserva o nome, e o projeto nasce com a abertura; com projeto escolhido, o "+" vira lápis e renomeia. Ver a nota de 2026-09-28 (5). |
| **Recebimento em** | Conta bancária de entrada do job, com saldo de hoje na opção |
| **Pagamento em** | Conta bancária de saída do job |

Mais o badge **Em conferência** no cabeçalho, a linha **Projeto** no
Resumo do registro e no modal de confirmação, e o subtítulo citando
projeto.

### ⚠️ A aba "Jobs abertos" virou "Visualizar Jobs"

E passou a **agrupar pelo projeto do financeiro**, não pelo da produção.
A coluna Projeto da linha acompanha (com fallback no da produção, para
job aberto antes da migration).

**A "Visão agregada" da faixa some** quando o grupo do financeiro junta
jobs de projetos de produção diferentes — aquela tela é da produção
(`/jobs/projeto/[id]`) e não existe um projeto único para onde apontar.

### ⚠️ A tela do job aberto virou casca de cinco abas

`/financeiro/jobs/[jobId]` deixou de ser resumo em cards:

**Abertura do Job · Informações do Job · Planilha Interna · Fluxo de
Caixa do Job · Comunicação.**

Três dessas abas são os **mesmos componentes** de `/jobs/[jobId]`. Para
isso o carregamento daquela página saiu dela e virou
`app/(app)/jobs/[jobId]/carregar-detalhe.ts`, chamado pelas duas telas. A
Planilha Interna entra sempre em leitura no financeiro (`editable=false`,
`podeAcoes=false`).

**A aba Abertura do Job é o próprio formulário**, em modo leitura, com o
botão **Editar registro**. `AberturaForm` passou a ter três modos:
`abertura` (fila), `leitura` e `edicao`.

### ⚠️ Cards que saíram desta tela

`PrevisoesCard`, `PpsCard` e o card "Contato de cobrança" não são mais
renderizados por `/financeiro/jobs/[jobId]` — o conteúdo deles agora vive
nas abas (previsões no formulário de abertura, PPs no Fluxo de Caixa e na
trilha da Planilha, contatos na ficha de Informações).
`app/(app)/financeiro/jobs/[jobId]/dados.ts`, `previsoes-card.tsx` e
`pps-card.tsx` ficaram **sem uso** e continuam no repositório à espera da
decisão do Tiago sobre removê-los.

### Editar registro: congela o consumido, libera o saldo

O consumo anda em ordem de data e a parcela que fica no meio **parte em
duas** — a fatia consumida trava (cadeado) e o resto segue editável. Vale
para a curva (consome PP) e para o recebimento (consome nota). Regra
única em `lib/calculos/previsao-congelada.ts`, usada pela tela e pela
Server Action.

Toda alteração vai para `audit_events`
(`job.registro_abertura_editado`), com de/para de cada campo e das duas
previsões. **Sem bloco de histórico na tela**, por decisão do Tiago.

### Conferência no banco (20/08/2026)

`projetos_financeiro`: 12 linhas espelhadas, RLS ligada, 3 policies,
`authenticated` com select/insert/update e `anon` sem nada. Os 16 jobs
com `projeto_financeiro_id` preenchido.

### Conferido no navegador

As cinco abas renderizam sem erro de console; `/jobs/[jobId]` segue
íntegra depois da extração do carregamento. A repartição do congelado foi
conferida contra JOB-0015 (12.000 🔒 + 6.000 🔒 + 6.000 livre) e JOB-0013
(37.500 🔒 + 2.500 + 25.000).

### ⚠️ Depois: o financeiro deixou de encaminhar para outros módulos (2026-08-20)

Regra do Tiago no mesmo dia: **o módulo financeiro não deve encaminhar a
telas de outros módulos**. Entrou a tela
**`/financeiro/projetos/[projetoId]`** — a visão agregada do projeto
dentro do próprio financeiro — e quatro links passaram a apontar para
dentro:

| Onde | Ia para | Vai para |
|---|---|---|
| Faixa de grupo, "Visão agregada" | `/jobs/projeto/[id]` | `/financeiro/projetos/[id]` |
| Ficha do job, card Projeto | `/orcamentos/[projetoId]` | `/financeiro/projetos/[id]` |
| Ficha do job, "Jobs do projeto" | `/jobs/[id]` | `/financeiro/jobs/[id]` |
| Conferência da fila, planilha interna | `/jobs/[id]?aba=planilha` | `/financeiro/abertura-de-job/[id]/planilha` |

**A visão agregada é a MESMA tela da produção**, no recorte do
financeiro: árvore dos jobs, cards, um bloco de planilha por job e Totais
consolidado. Os jobs vêm de `projeto_financeiro_id` e levam o
`nome_financeiro`. A montagem saiu da página da produção e virou
`app/(app)/jobs/projeto/[projetoId]/carregar-planilhas.ts`, usada pelas
duas.

⚠️ **Ela tem duas abas** (21/08/2026): *Planilha Interna agregada* e
*Fluxo de Caixa do Projeto*. O fluxo soma todos os jobs, cada sub-linha
abre por job, e uma barra filtra por job ou por conta bancária —
recalculando no cliente, sem ida ao servidor. Por isso o cálculo da
matriz virou função pura (`lib/calculos/fluxo-caixa-matriz.ts`) e o
componente (`components/financeiro/fluxo-caixa-jobs.tsx`) serve a aba do
job e a do projeto. **Prazos no agregado são a média** dos jobs que têm a
data.

⚠️ **Entram só os jobs da aba "Visualizar Jobs"** (`aberto`,
`em_producao`, `encerrado`). Job aguardando abertura não aparece na
agregada — tem aba própria.

**Exceção combinada:** "Orçamento aprovado" continua saindo para
Orçamentos — é o único destino sem equivalente aqui —, mas agora com
confirmação ("Sair para o módulo de Orçamentos?"), via
`components/financeiro/link-saida-de-modulo.tsx`.

**Pendência:** `contas-a-pagar/pp-drawer-financeiro.tsx` ainda aponta para
`/jobs/[id]`. Não mexido nesta rodada — o arquivo tem commits do Antonio.

A classificação da esteira de faturamento saiu de `dados-abertos.ts` e
virou `lib/data/faturamento-por-job.ts`, usada pela lista e pelo agregado
do projeto: duas cópias divergiriam na primeira nota cancelada.


---

## ⚠️ 21/08/2026 — a conferência da abertura passou a enxergar o BV

Regra completa em `docs/decisions/022-bv-liquido-e-realizado-por-pp.md`.

`/financeiro/abertura-de-job/[jobId]/planilha` carregava `bvsPorItem={{}}`,
com o comentário "job aguardando abertura não tem PP nem BV". **A metade
sobre o BV estava errada**: o BV nasce no ORÇAMENTO, antes da aprovação,
então um job na fila já pode ter BV lançado. Na prática o financeiro
conferia um custo planejado com a comissão ainda embutida — e é
exatamente nesta tela que o planejado congela.

Agora a tela carrega os BVs da versão e ganhou a chave **Bruto ⇄
Líquido**, num componente client (`PlanilhaConferencia`) porque a chave
vale para os grupos e para o card de Totais juntos.

`/financeiro/jobs/[jobId]` e `/financeiro/projetos/[projetoId]` herdaram a
chave junto: as duas reaproveitam os componentes da produção
(`JobRealizadoSection` e `PlanilhasDoProjeto`).

**Verificação:** `tsc --noEmit`, `next lint` e `npm run build` limpos.

**Conferência logada no navegador, 21/08/2026** — JOB-0012, na fila de
abertura: a chave aparece, "Somente leitura" continua no lugar, e o bloco
REALIZADO inteiro fica em travessão (total e quebra). Esse último ponto
foi um defeito achado NA conferência: o item `A` mostrava o orçado no
realizado antes de o job abrir, contra a regra "desde a abertura".
Corrigido com o flag `jobAberto`; job encerrado segue mostrando o
realizado, porque ali ele é histórico.

`/financeiro/jobs/[jobId]` conferido no JOB-0010: mesma planilha da
produção, mesma chave, e o resumo do cabeçalho com realizado R$ 7.000,00
— que é o número certo só porque `dados.ts` parou de somar a coluna crua
(ela zera os itens `A`).

Zero erros de console e zero rolagem horizontal.

### O BV confirmado cai na fila de faturamento (nada novo, mas agora alcançável)

A esteira do BV já existia inteira — `vw_faturamento_pendente` inclui
`itens_bv` com `situacao = 'confirmado'`, e `dar_baixa_titulo` fecha o
ciclo em `recebido`. O que faltava era **chegar até ela**: o botão
Confirmar da planilha nascia desabilitado. Com ele liberado, o caminho
Confirmar → fila de Faturamento → nota → título → baixa → `recebido`
passa a rodar de ponta a ponta.

⚠️ A fila propõe `bv.valor`, o **bruto**; a planilha desconta o
**líquido**. É intencional: a nota contra o fornecedor é pela comissão
cheia e o imposto sai de dentro dela; o que abate o custo do item é o que
sobra. Decisão 022, §8.


---

## ⚠️ 21/08/2026 — recolher agrupamento nas planilhas do financeiro

`/financeiro/abertura-de-job/[jobId]/planilha` (conferência),
`/financeiro/jobs/[jobId]` (Planilha Interna) e
`/financeiro/projetos/[projetoId]` (consolidada) ganharam o **"Recolher
todos"** e o **chevron por grupo**, no mesmo desenho do orçamento.

As duas primeiras herdaram de graça — reaproveitam `JobRealizadoSection`
e `JobGrupoCard` da produção. Na consolidada o botão entrou **dentro de
cada card de job**, agindo nos grupos daquele job.

Recolhido, o grupo mantém subtotal e rentabilidade à vista. Detalhe da
conferência: o "Somente leitura" continua no lugar, e o botão convive com
a chave Bruto ⇄ Líquido na mesma barra.

**Verificação:** conferido logado no JOB-0012 (fila de abertura) e no
JOB-0010 pelo financeiro. Ver o detalhamento no `HANDOFF_JOBS.md`.


---

## ⚠️ 21/08/2026 — `/financeiro/projetos/[projetoId]` estava em branco

Achado na conferência final, e é o tipo de defeito que **só abrir a rota
pega**: `tsc`, `next lint` e `npm run build` passavam todos.

A página passava `jobHref={(id) => \`/financeiro/jobs/${id}\`}` — uma
**função** — para `PlanilhasDoProjeto`, que virou client component nesta
sessão (ele hospeda o estado da chave Bruto ⇄ Líquido). Função não
atravessa a fronteira server → client: o React derrubava a árvore com
*"Functions cannot be passed directly to Client Components"* e a rota
renderizava vazia.

Funcionava antes porque `ProjetoTotaisCard` era server e a função nunca
cruzava nada. E `/jobs/projeto/[projetoId]` não quebrou porque não passa
`jobHref` — usa o default.

**Correção:** a prop virou `jobHrefBase`, uma **string**
(`"/financeiro/jobs"`), e a função é montada dentro do componente client,
onde é inofensiva. A regra da decisão de 20/08 — o financeiro não
encaminha para telas de outros — segue de pé: conferido que os links de
"Abrir job" apontam para `/financeiro/jobs/[id]`.

Varri os outros quatro componentes client criados/convertidos nesta
sessão (`PlanilhaVersao`, `PlanilhaConferencia`, `PlanilhasDoProjeto`,
`JobRealizadoSection`) atrás de props de função vindas de server
components: este era o único caso.

Na mesma conferência: os rótulos de coluna da visão agregada não
acompanhavam a chave — os valores trocavam, mas o cabeçalho continuava
"Total" em vez de "Total líquido". Corrigido nos dois cards.

---

## ⚠️ 2026-08-24 — A planilha de conferência acompanhou a tabela única

**Origem:** projeto Claude Design `69342d83`,
`Planilha Interna - Grupos Unificados.dc.html`. Regra transversal em
`docs/decisions/024-planilha-em-tabela-unica.md`.

A conferência da abertura (`/financeiro/abertura-de-job/[jobId]/planilha`)
e o job na visão do financeiro (`/financeiro/jobs/[jobId]`) mostram a
MESMA planilha da produção — então mudaram junto, sem decisão própria:
uma tabela só, agrupamento em linha, rentabilidade no vão de PLANEJADO e
REALIZADO, e **TOTAL DA PLANILHA** fechando a tabela.

Nada mudou no que estas telas permitem: a conferência segue leitura pura
(sem errata, sem BV, sem PP) e o realizado segue zerado antes da abertura.
O que era `JobGrupoCard` virou o próprio `JobItemRealizadoTable`, que
agora recebe todos os agrupamentos de uma vez.

O projeto do financeiro (`/financeiro/projetos/[projetoId]`) usa o mesmo
`PlanilhasDoProjeto` da produção e acompanhou a correção da visão
agregada — ver o handoff de Jobs.

**Verificação:** conferido logado em 24/08/2026 na conferência do JOB-0012.

---

## ⚠️ 2026-08-24 — "Visualizar Jobs" ganhou Recebimentos, Custos e o seletor de organização

**Origem:** projeto Claude Design `69342d83`,
`Abertura de Job - Financeiro.dc.html`. Regra transversal em
`docs/decisions/025-recebimentos-e-custos-na-lista-de-jobs.md`.

**Isto altera a tabela descrita na seção 27** (`Jobs Abertos alinhado ao
design`) e a coluna Faturamento da seção 29 continua exatamente como
estava — as duas colunas novas ficam à direita dela, não a substituem.

### As duas colunas novas

**Recebimentos** (verde) e **Custos** (grafite-vermelho) mostram o número
mais atual do job: movimentado + título + previsão em aberto, somados de
`vw_fluxo_caixa` pela view nova `vw_fluxo_caixa_job_totais`. Cada célula
traz uma segunda linha dizendo o que o número de cima não conta sozinho:

| segunda linha | quando |
| --- | --- |
| `62% recebido` / `40% realizado` | há movimento na conta |
| `nada recebido` / `sem realizado` | só previsão ou título, nada movimentado |
| `previsto na abertura` | fallback — o job não tem nada daquele lado no caixa |
| `sem previsão` | o total é zero |

O fallback e o porquê dele estão na decisão 025, seção 4. Em resumo: sem
ele, 9 dos 13 jobs de hoje nasceriam com Recebimentos R$ 0,00, porque são
anteriores à `jobs_previsao_recebimento`.

Os dois totais entraram na linha de resumo do topo (somando o que os
filtros deixaram visível) e nas faixas de projeto, somando os jobs do
grupo.

### O seletor "Organizar por"

Pastilha no canto direito da linha de resumo, mesma forma da chave
Bruto/Líquido da planilha:

- **Por projeto** (padrão) — a tela de sempre: faixa do projeto, jobs
  embaixo, "Visão agregada" na faixa.
- **Por job** — lista corrida, sem faixa, ordenada pela abertura mais
  recente. O **código do projeto vira link** para a visão agregada
  (`/financeiro/projetos/[id]`) — decisão do Tiago: sem a faixa, é por
  ele que se chega lá. Job sem projeto do financeiro mostra o código da
  produção como texto, porque essa tela não existe para ele.

O padrão continua "Por projeto": é a arrumação que o financeiro já tinha.
Os chips da esteira, os quatro filtros e a busca valem igual nas duas
visões — a base é a mesma lista filtrada.

### A coluna Empresa saiu

Das duas visões. Decisão do Tiago (24/08/2026): "Empresa não precisa ser
um campo visível em nenhum dos casos — sempre será a empresa
selecionada". O seletor de empresa não existe ainda e não entra agora,
então a coluna só ocupava largura. Saiu junto o embed
`empresa:empresas(...)` da query, que não tinha outro consumidor.

### Arquivos

- `supabase/migrations/20260824000001_vw_fluxo_caixa_job_totais.sql` — view nova
- `lib/data/caixa-por-job.ts` — leitura da view (novo)
- `app/(app)/financeiro/abertura-de-job/dados-abertos.ts` — campos novos e o fallback
- `app/(app)/financeiro/abertura-de-job/jobs-abertos-list.tsx` — as duas visões

**Verificação (2026-08-24, logado):** `npx tsc --noEmit` e `npm run lint`
limpos, `npm run build` passou. A view foi conferida pelo MCP — `SELECT`
só para `authenticated`, nada para `anon`.

Na tela, com os 13 jobs do tenant:

- os números batem job a job com a `vw_fluxo_caixa`. JOB-0015 sai com
  Recebimentos R$ 38.795,58 · `21% recebido` e Custos R$ 20.000,00 ·
  `80% realizado`; JOB-0004 cai no fallback e mostra R$ 513.673,17 ·
  `previsto na abertura`; JOB-0008 e JOB-0009, sem curva, mostram
  R$ 0,00 · `sem previsão`;
- os totais do topo fecham com a soma das faixas — Recebimentos
  R$ 1.418.462,11 e Custos R$ 717.460,00;
- as duas visões trocam pelo seletor, e os chips e filtros valem nas
  duas: com "Faturado" (zero jobs hoje) a lista corrida cai no mesmo
  empty state e os totais zeram;
- na visão Por job, o código do projeto abre
  `/financeiro/projetos/[id]` e o resto da linha abre
  `/financeiro/jobs/[id]` — conferidos os dois.

Console e log do servidor limpos. Uma correção saiu daqui: os códigos de
job e de projeto quebravam em duas linhas nas colunas mais estreitas —
`whitespace-nowrap` nos quatro pontos.

---

## ⚠️ 2026-08-26 — O fluxo de caixa do job perdia dinheiro em dois pontos

Investigação a partir de um sintoma do Tiago: a aba **Fluxo de Caixa do
Job** do JOB-0013 estava com a coluna Entradas inteira vazia e mostrava
R$ 25.000,00 de saída onde a abertura previa R$ 65.000,00. A tela e o
`lib/calculos/fluxo-caixa-matriz.ts` estavam certos — os dois furos eram
de leitura, na `vw_fluxo_caixa`.

Regras novas em [decisão 027](../decisions/027-pp-aprovada-e-a-composicao-do-fluxo-do-job.md).
Migrations `20260826000001`, `20260826000002` e `20260826000003`.

**1. PP em avaliação abatia a curva sem virar título.** `itens_com_pp`
aceitava tudo que não fosse cancelada/rejeitada; o branch da PP só
emitia `aprovada`/`pago`. Entre criar e aprovar, o custo sumia. No
JOB-0013 escondia R$ 40.000,00 (planejado do item da PP-00008, que está
`em_avaliacao`). Agora os dois filtros são o mesmo: **PP aprovada é
título**.

**2. Recebimento pago sumia do job.** `dar_baixa_titulo`,
`dar_baixa_titulo_com_plano` e `estornar_baixa_titulo` gravam o
lançamento **sem `job_id`** — as únicas três de oito RPCs de baixa que
não gravam. A linha "Já movimentado / Entradas" era estruturalmente
zero. O conserto não é preencher a coluna (uma nota soma vários jobs):
a view passa a ratear o lançamento por `titulo_receber_id` →
`fat_composicao`, a mesma régua da classe `titulo`. **Nenhuma RPC foi
tocada** — inclusive para não encostar nas que a outra frente reescreveu
em 25/08 (`20260825000002`, `20260825000005`).

**3. Composição do valor no hover/clique.** Toda célula da matriz abre a
lista dos documentos que a formam — as três sub-linhas, o total de cada
natureza, o **Líquido do período** e a contribuição por job da visão
agregada. É o que nomeia o estorno de PP como estorno *daquela* PP: ele
continua somando na linha de movimento (o número é o do extrato, por
decisão do Tiago), mas deixa de se passar por recebimento de cliente.
Coluna nova `vw_fluxo_caixa.origem_lancamento` carrega
`lancamentos_financeiros.origem` para isso.

No líquido — a única célula onde entrada e saída convivem — cada item sai
com sinal (`+` verde, `−` vermelho) e a cor do valor vem do sinal, não da
natureza. O **Saldo acumulado** ficou de fora: sendo soma corrida, a
composição dele seria a matriz inteira repetida em cada coluna.

**3b. "Curva de desembolso" agora é "Cronograma de desembolsos".** O mesmo
conceito tinha três nomes na interface. O nome único fica um nível abaixo
de "Previsão de custos", que já é o `<h2>` da seção que o contém no form
de Abertura do Job. Trocado na sub-linha da aba, no form de abertura
(bloco, subtítulo e 4 mensagens de erro) e na `descricao` do branch 6 da
view — que virou `Cronograma de desembolsos · JOB-0013 1/2`, no formato
do branch de recebimento. ⚠️ Como esse texto vem do banco, a tela geral
`/financeiro/fluxo-caixa` também passa a exibir o nome novo.

**4. Avulsa e desembolso saem do título do job.** Só PP abate a curva,
então avulsa/desembolso aprovados apareceriam como dívida a mais. No
recorte por job eles só entram depois da baixa; no Fluxo de Caixa geral
continuam como estão. Hoje não muda número: nenhuma das duas está
vinculada a job.

**5. "Saldo do job hoje" era o mês inteiro, com as três classes.** Isso
brigava com a rolagem da decisão 018 §3: a previsão do JOB-0013 rolou de
19/08 para 27/08 — amanhã, mas ainda em agosto —, e a coluna do mês a
trazia de volta. O card mostrava R$ 104.064,87 "já movimentados" num job
sem um centavo na conta. Agora soma só a classe `movimento`, por DATA e
até hoje, que é o que o subtítulo sempre prometeu. Título vencido e não
pago fica de fora (decisão do Tiago). `saldoFim` não muda.

**6. Backfill.** 8 dos 10 jobs abertos ganharam previsão de recebimento
(parcela única = `faturamento_previsto` em `data_prevista_faturamento`).
JOB-0001 e JOB-0002 ficaram sem — `data_prevista_faturamento` nula.

⚠️ **Os números da nota de 2026-08-24 acima envelheceram.** O JOB-0015
saía com Recebimentos R$ 38.795,58 · `21% recebido` e Custos
R$ 20.000,00 · `80% realizado`; depois destes consertos sai com
Recebimentos R$ 49.754,69 · `38% recebido` e Custos R$ 20.000,00 ·
`80% realizado`. O JOB-0013 saiu de R$ 25.000,00 para R$ 65.000,00 de
custo. Os totais do topo mudam na mesma proporção.

**Verificação (2026-08-26):** `npm run typecheck` e `npm run lint`
limpos. Banco conferido pelo MCP: soma dos lançamentos preservada ao
centavo depois do rateio e depois do rename (entrada R$ 18.959,11 e saída
R$ 16.000,00 em `lancamentos_financeiros` e na classe `movimento` da
view), `SELECT` só para `authenticated` nas duas views, backfill sem
sobrescrever nenhuma previsão existente.

O componente foi exercitado numa rota temporária sem sessão (removida em
seguida, junto da liberação no `isPublicRoute`) com os dados reais do
JOB-0015 mais um mês de líquido negativo montado de propósito. Conferidos
no navegador:

- a tabela não quebra com o `PopoverAnchor` no `<td>`;
- Entradas 08/2026 = R$ 18.959,11 abre em `NF 900123/1 · RECEBIMENTO DE
  TÍTULO` + 2 × `PP-00009 3/3 · ESTORNO DE PP` (fundo âmbar);
- Saídas 08/2026 = R$ 16.000,00 abre em 2 × `BAIXA DE PP` + 2 ×
  `BAIXA DE PP (ESTORNADA)` da mesma parcela 3/3 — que é a explicação do
  número dobrado que o Tiago decidiu manter;
- Líquido 09/2026 = −R$ 59.081,77 abre em `+ R$ 5.918,23` de faturamento
  previsto e `− R$ 40.000,00` / `− R$ 25.000,00` de
  `CRONOGRAMA DE DESEMBOLSOS`, nessa ordem, e a célula fica vermelha;
- hover abre com atraso, clique fixa, e dois popovers fixados convivem.

Duas correções saíram daí: o código do documento estava sendo truncado
por dividir a linha com o selo (foi para linha própria), e nas linhas de
previsão o selo e a descrição repetiam a mesma frase (a descrição some
quando é igual ao rótulo).

**A verificação logada, na tela real, fica com o Tiago.**

**Conferência logada (2026-08-26, Tiago logou e a sessão foi verificada
na tela real):** JOB-0013 saiu de Entradas vazias e R$ 25.000,00 de saída
para R$ 104.064,87 de entrada prevista e R$ 65.000,00 de saída, com os
prazos de recebimento (0 e 2 dias) que antes eram travessão; JOB-0015
passou a mostrar R$ 18.959,11 em "já movimentado" das Entradas — o
recebimento de R$ 10.959,11 que sumia mais os dois estornos —, e a
composição no hover nomeia cada um. Líquido do período abre com sinal. A
lista "Visualizar Jobs" bate: JOB-0015 com `R$ 49.754,69 · 38% recebido`
e `R$ 20.000,00 · 80% realizado`; JOB-0013 com `R$ 65.000,00 · sem
realizado`. Depois do conserto do saldo de hoje, JOB-0013 mostra R$ 0,00
e JOB-0015 segue em R$ 2.959,11. Console limpo.

⚠️ **Armadilha de dev que custou tempo aqui:** um `ReferenceError:
quantos is not defined` apareceu no console e derrubou a aba inteira pelo
error boundary. Não era bug no código — era chunk velho de HMR, do
instante em que a variável era usada antes de ser declarada. `tsc` passa
e o repo está correto; o que resolve é parar o dev server, apagar
`.next/cache/webpack` e subir de novo. Buffer de console também sobrevive
ao restart: confira numa aba nova antes de acreditar no erro.

## ⚠️ 24–27/08/2026 — o SAVE no financeiro

**Regra:** `docs/decisions/028-save-entre-jobs.md`, com as regras de fluxo
de caixa definidas pelo Tiago em 26/08/2026.
**Contexto:** ver os handoffs de Orçamentos e de Jobs, mesma data.

O save é crédito entre jobs. Para o financeiro ele aparece em cinco
lugares, e a régua é sempre a mesma: **job primeiro, depois o save**.

### 1. Conferência da abertura

A planilha de conferência (`/financeiro/abertura-de-job/[jobId]/planilha`)
ganhou a coluna SAVE e a quebra do fechamento. Sem isso o financeiro via
"Faturamento previsto R$ 125.512,61" e "Valor do Job R$ 68.348,45"
divergindo, e três linhas sem planejado, **sem nenhuma explicação na
tela**.

No formulário de abertura, o aviso de faturamento zero passou a
distinguir os dois motivos: *"o cliente paga o fornecedor direto"* (o de
sempre) e *"este job é pago com saldo em save de outro job — o cliente já
pagou por ele numa nota anterior"*.

### 2. Fila de faturamento

A linha do job de origem mostra a quebra sob o valor da parcela:
`job R$ 5.592,15 · save R$ 57.164,16`. Vem de `vw_faturamento_pendente`,
que ganhou `valor_proprio_da_parcela`, `valor_save_da_parcela`,
`saldo_proprio` e `saldo_save`.

### 3. A nota sai com dois itens

O drawer mostra a pastilha **Save** e a leitura "R$ 5.592,15 do job ·
R$ 57.164,16 em saldo de save". `emitir_faturamento` grava dois
`faturamento_itens` na MESMA nota:

| origem_tipo | origem_id | valor |
|---|---|---:|
| `job` | JOB-0020 | 5.592,15 |
| `save` | JOB-0020 | 57.164,16 |

O enum `faturamento_origem` ganhou o valor `save` e o CHECK
`chk_fat_item_origem` foi substituído para aceitá-lo — **o único item
destrutivo da frente**, aprovado pelo Tiago.

### 4. Fluxo de caixa

Três origens novas, todas somando o mesmo dinheiro de sempre:

| origem_tipo | O quê | job_id |
|---|---|---|
| `previsao_recebimento_save` / `titulo_save` / `lancamento_save` | saldo em save ainda sem dono | `null` |
| `..._save_consumido` | a parte já consumida, **na data em que o dinheiro entrou** | o job consumidor |
| as antigas | a parte própria do job | o job |

`vw_titulo_partes` concentra a régua "job primeiro" num lugar só: a
primeira parcela cobre a parte própria e o save ocupa o fim da fila; a
parcela que cruza a fronteira parte em duas.

### 5. Conciliação

A transação de baixa ganhou as pastilhas **Rateado** e **Save** e um
detalhe "De onde vem este dinheiro", com as origens somando o valor
lançado. Lançamento de origem única **não** ganha expansão.

### 6. Portão do cancelamento

`cancelar_faturamento` recusa cancelar nota cujo saldo em save já foi
consumido por job **encerrado** — o cancelamento reescreveria a margem de
um job que a decisão 008 declara congelado.

### Achados do teste ponta a ponta (27/08/2026)

1. **A expansão da conciliação nunca aparecia.** A consulta pedia
   `job:jobs!job_id(...)` embedado em `vw_lancamento_origens` — e o
   PostgREST não tem chave estrangeira para inferir join a partir de uma
   VIEW. O erro era silencioso (`data` vinha vazio) e a linha ficava sem
   expansão. Passou a resolver o nome do job numa segunda leitura.
2. **A fila não mostrava a quebra.** Os campos existiam no tipo e não
   eram renderizados.
3. **"Agrupada · 2 jobs" numa nota de um job só.** O badge contava
   ITENS de nota; a nota com save tem dois itens do mesmo job. Passou a
   contar jobs distintos (`qtd_jobs`), e a fila deixou de repetir o código
   do job na linha do faturado.

**Verificação:** conferido logado. JOB-0020 foi enviado em 2 parcelas
(R$ 62.756,30 + R$ 62.756,31); a 1ª ficou toda no job, a 2ª partiu em
`job R$ 5.592,15 + save R$ 57.164,16`; a NF 900500 saiu com os dois itens;
a baixa gerou quatro linhas no fluxo (job, save sem dono e duas do save já
consumido por JOB-0022), somando exatamente o título. `tsc`, `lint` e
`build` limpos.


---

## ⚠️ Conciliação — colunas (27/08/2026)

Duas mudanças na tabela de `/financeiro/conciliacao`, a pedido do Tiago:

**1. O dinheiro subiu.** A ordem passou a ser
`Data · Crédito · Débito · Saldo · Descrição · Fornecedor · Job · Tipo · Subtipo`.
Crédito, Débito e Saldo ficavam no fim da linha, e conferir valor contra
data obrigava a atravessar a tela inteira — que é o oposto de como se lê um
extrato bancário.

**2. "Tipo" mostrava o subtipo.** A coluna era uma só e renderizava
`tipo_codigo · subtipo_nome` — na tela, `05 · Salário`. O **05** é o código
do tipo (*Despesa com Pessoal*), mas o **Salário** é o nome do SUBTIPO, e o
nome do tipo não aparecia em lugar nenhum.

Agora são duas colunas, cada uma com o `código · nome` do seu nível do plano
de contas:

| | Antes (uma coluna "Tipo") | Agora |
|---|---|---|
| **Tipo** | `05 · Salário` | `05 · Despesa com Pessoal` |
| **Subtipo** | — | `001 · Salário` |

`LancamentoLinha` já carregava `tipo_nome` sem ninguém usar; o que faltava
era `subtipo_codigo`, acrescentado à query em `conciliacao/page.tsx`.

O subtipo aparece com o código curto (`001`), e não com o composto que o
Plano de Contas usa na árvore (`05.001`) — ao lado da coluna Tipo, repetir o
`05.` seria redundante.

**3. Coluna Regional**, à direita do Subtipo. A ordem final é
`Data · Crédito · Débito · Saldo · Descrição · Fornecedor · Job · Tipo · Subtipo · Regional`.

⚠️ **Não inventamos regra de regional aqui.** A coluna segue exatamente a
que o `vw_fluxo_caixa` já usava (migration `20260817000006`), para as duas
telas nunca discordarem sobre a mesma linha:

1. **Conta avulsa rateada manda.** É a única origem que se divide entre
   regionais.
2. **Sem rateio, a regional do JOB.**
3. **Sem job, a da EMPRESA.**

O passo 3 não é detalhe: os lançamentos de `titulo_baixa` (recebimento de
NF) têm `job_id` nulo, e sem o fallback metade do extrato ficaria com
travessão.

Quando a avulsa se divide entre **duas ou mais** regionais, a célula mostra
**"Rateada"** — o nome de uma só seria mentira, e a divisão com os
percentuais já vive no detalhe que o botão "Rateado" abre na própria linha.

**4. Coluna Origem** (28/08/2026), à direita da Regional. De onde o
lançamento veio, pelo identificador interno:

| Origem do lançamento | O que a coluna mostra |
|---|---|
| Pedido de Produção | `PP-00009` |
| Desembolso | `DES-00004` |
| Conta avulsa | `AV-00001` — **código novo**, ver abaixo |
| Recebimento de título | `NF 900123/1` |
| Manual | — |

A avulsa **ganhou código** (migration `20260828100001`). Era a única origem
sem identificador: `descricao` é texto livre, e duas avulsas diferentes
ficavam indistinguíveis. O código nasce nos dois caminhos de criação — a
avulsa manual (`actions-avulsas.ts`) e a ocorrência de recorrência, que é
gerada dentro da função `gerar_ocorrencias_recorrentes`.

O **recebimento não tem código interno**, e isso é deliberado: `faturamentos`
não tem `codigo`, e num título a receber a origem *é* a nota. Criar um
`FAT-` só faria a futura coluna Documento repetir esta.

Dois distintivos acompanham o código, sem substituí-lo:

- **Recorrente** — a avulsa nasceu de uma recorrência (assinatura,
  mensalidade). Chamar de "avulso" o que se repete todo mês confunde.
- **Cartão** (`Nubank ·4471`) — forma de PAGAMENTO, não origem. Fica ao
  lado do código de propósito: duas PPs iguais não podem aparecer
  diferentes só porque uma passou no cartão.

⚠️ **Armadilha desta query, para quem for mexer.** `titulos_receber` tem FK
para `lancamentos_financeiros` **nas duas direções**
(`lancamentos_financeiros.titulo_receber_id` e `titulos_receber.lancamento_id`),
então o embed precisa nomear a constraint
(`titulos_receber!lancamentos_financeiros_titulo_receber_id_fkey`). Sem
isso o PostgREST não escolhe e **a query inteira falha**.

O sintoma é traiçoeiro: a página lia `const { data } = await …` sem olhar o
erro, e o resultado era a tela dizer *"nenhum lançamento nesse período"* —
indistinguível de um período vazio de verdade. O erro passou a ser logado.

**5. Coluna Documento** (28/08/2026), à direita da Origem. O comprovante
fiscal — `NF 4471`, `Recibo 88` — como link que abre o arquivo.

### O cadastro que ela exigiu

Não existia. O único documento fiscal estruturado do sistema era a **NF de
saída** (`faturamentos.numero_nf` + `serie`), que só aparece em recebimento.
Do lado da despesa havia apenas `arquivo_path` + `arquivo_nome_original`: o
sistema sabia que tinha um PDF chamado `nota-fornecedor.pdf`, não que era
uma NF nº 4471.

Migration `20260828110001`: enum `documento_tipo` (`nota_fiscal`, `recibo`,
`boleto`, `contrato`, `outro`) e o par `documento_tipo` + `documento_numero`
nas **quatro** tabelas de anexo — PP, conta avulsa, desembolso e prestação
de contas de verba.

**Os campos ficam na LINHA DO ANEXO, não no título.** Uma PP pode ter NF,
boleto e contrato juntos; no título só caberia um, e os outros ficariam sem
identificação. O componente é um só
(`components/financeiro/documento-do-anexo-field.tsx`) para o rótulo e a
lista de tipos não divergirem entre as quatro telas — foi o que aconteceu
com as cores das planilhas.

A coluna mostra o primeiro anexo tipado como **comprovante fiscal**
(`DOCUMENTO_TIPOS_FISCAIS`: NF, recibo, fatura, apólice). Contrato, boleto,
guia e outros acompanham a compra, mas não são o documento que a
contabilidade procura. A fatura entrou na decisão 178 (locação de bens
móveis — fornecedor emite fatura, não NF); a apólice entrou na decisão 284
(seguro — seguradora emite apólice + boleto, nunca NF).

### Onde cada documento entra

| Origem | Quando o documento é informado |
|---|---|
| PP normal | Na emissão — o anexo já é obrigatório ali |
| **PP de Verba de Produção** | Na **prestação de contas**. A PP de verba sai sem anexo (ver HANDOFF_JOBS): ela é adiantamento, e a nota só existe depois que o responsável gasta |
| Conta avulsa | Na criação |
| Desembolso | Na criação |
| Recebimento | Já vinha pronto de `faturamentos` |

⚠️ **O link NÃO recebe bucket e caminho do cliente.** A action
`abrirDocumentoDoLancamento` recebe o **id do lançamento** e re-deriva o
arquivo no servidor. A versão óbvia — o cliente manda `{bucket, path}` e o
servidor assina — deixaria qualquer pessoa logada pedir URL assinada para
qualquer arquivo de qualquer tenant. São quatro origens em três buckets
(`pedidos-compra`, `desembolsos`, `contas-avulsas`, `faturamentos-nf`), e a
tentação de passar o par pronto é grande.

A URL vive 60 segundos e é gerada no clique, não com a página: assinada no
carregamento, ela venceria para quem deixa o extrato aberto.

**Ponta solta:** o tipo é **opcional**. Anexo antigo não tem o que
preencher, e nada obriga a preencher no novo — se ninguém preencher, a
coluna fica em travessão. Tornar obrigatório é uma linha em cada um dos
quatro formulários, quando o time decidir.


---

## ⚠️ Cartão: fechamento ≠ vencimento (28/08/2026)

Primeira fatia do módulo de Fatura de Cartão. `cartoes_credito` ganhou
`dia_fechamento_fatura`, e as duas datas passaram a ter papéis distintos:

- **FECHAMENTO** decide em QUAL fatura a compra cai.
- **VENCIMENTO** decide QUANDO essa fatura é paga.

### O bug que isso conserta

`proxima_fatura_cartao` usava o vencimento como fronteira: compra até o dia
do vencimento caía na fatura do mês, depois disso na seguinte. Só acerta
quando as duas datas coincidem.

No cartão comum — fecha 25, vence 5 — a conta errava **uma fatura inteira**:

| Compra | Antes | Agora |
|---|---|---|
| 10/08 (antes do fechamento) | 05/09 | 05/09 ✅ |
| 28/08 (depois do fechamento) | **05/09** ❌ | **05/10** ✅ |
| 28/12 (vira o ano) | 05/01 ❌ | 05/02 ✅ |

Isso já afetava as **recorrências**, que chamam esta função para decidir a
data de pagamento de cada ocorrência gerada.

### Duas implementações da mesma conta

⚠️ `proxima_fatura_cartao` (banco) e `proximaFatura` (`lib/cartoes/proxima-fatura.ts`)
calculam a mesma coisa e **precisam concordar**. A de TypeScript é o que o
usuário VÊ ao escolher o cartão no formulário; a do banco é o que fica
GRAVADO. Divergir entre elas é mostrar uma data e salvar outra.

As duas foram alteradas juntas, com os mesmos casos de referência
documentados no cabeçalho do arquivo TS.

### Compatibilidade

A coluna é anulável e a conta cai no comportamento antigo quando ela está
vazia — sem isso, cartão cadastrado antes de hoje passaria a receber `null`
e a recorrência quebraria. O **cadastro passou a exigir** o campo, então
todo cartão novo nasce correto; os antigos precisam ser editados uma vez.


---

## ⚠️ Cartão vira conta (28/08/2026)

Segunda fatia do módulo de Fatura de Cartão, e a decisão estrutural dele.

**Cada compra no cartão gera lançamento NA CONTA DO CARTÃO**, com o plano de
contas do item. Pagar a fatura será uma transferência banco → cartão. Assim
o DRE mantém a granularidade por item **e** o extrato bancário mostra um
débito só, igual ao banco.

A alternativa — a fatura virar UM lançamento com um plano de contas só —
faria a assinatura, o fornecedor e o material de escritório de dentro dela
virarem uma linha indistinta no DRE.

### Como o cartão vira conta

O cartão nasce com uma **conta espelho** em `contas_bancarias`
(`tipo = 'cartao_credito'`, `cartao_credito_id` preenchido), criada e
mantida pelo trigger `trg_conta_do_cartao`. Nome, banco, empresa e status
seguem o cartão nos dois sentidos — inativar o cartão inativa a conta.

**Trigger, e não action**, porque é invariante: cartão sem conta é um cartão
em que nenhuma compra pode ser lançada, e o erro só apareceria muito depois.

⚠️ **Por que espelho e não um segundo tipo de conta em paralelo:**
`lancamentos_financeiros.conta_bancaria_id` é NOT NULL, e Conciliação, fluxo
de caixa e saldo já sabem lê-lo. Um conceito paralelo obrigaria os três a
aprender que existe outra espécie de conta.

O cartão passou a ter **`empresa_id`** — a conta espelho precisa dele
(NOT NULL em `contas_bancarias`), e é o que impede o cartão de uma empresa
de pagar título da outra.

### ⚠️ Onde a conta do cartão aparece — e onde NÃO aparece

| Tela | Conta do cartão |
|---|---|
| **Conciliação** | **aparece** — é o extrato do cartão |
| Contas a Pagar | não |
| Contas a Receber | não |
| Fluxo de Caixa | não |
| Abertura de Job (contas do job) | não |
| Cadastro de Contas Bancárias | não |

Dinheiro **não sai nem entra** pela conta do cartão direto: o que ela recebe
é a compra; quem a zera é o pagamento da fatura. Toda tela que escolhe conta
para pagar ou receber filtra `tipo <> 'cartao_credito'`; o cadastro de
contas filtra `cartao_credito_id is null`, porque a conta do cartão nasce e
morre com o cartão e editá-la ali deixaria o cartão sem onde lançar.

**Ao criar tela nova que escolha conta bancária, decida em qual lado dessa
tabela ela cai.** O default seguro é excluir.

### Armadilha encontrada no teste

`contas_bancarias.tipo` é `text`, mas **não é livre**: `chk_conta_tipo_valido`
limitava a corrente/poupanca/investimento/caixa. A primeira criação de
cartão morreu com erro de constraint. O CHECK foi ampliado — ampliar é
aditivo, nenhuma linha existente deixa de passar.

### Estado atual

A conta existe e a Conciliação a abre (saldo zero, extrato vazio). **Nada
roteia compra para ela ainda** — isso é a fatia 3, junto com a fatura. Até
lá, pagamento no cartão continua debitando o banco como antes.

---

## ⚠️ A fatura de cartão, de ponta a ponta (28/08/2026)

Fecha a fatia 4. O que era "nada roteia compra para a conta do cartão"
agora é um ciclo inteiro, testado no navegador duas vezes.

### O ciclo

```text
compra no cartão  →  aba Cartão, dentro de uma fatura ABERTA
                     (nenhuma baixa individual aqui)
      ↓ Fechar fatura
cada item vira UM lançamento na conta do cartão, com o plano de contas DELE
+ a diferença para o valor cobrado vira um lançamento de ajuste classificado
+ a fatura desce para Títulos a Pagar como UM título (FC-00001)
      ↓ Baixar
saída no banco  +  entrada na conta do cartão  →  saldo do cartão volta a zero
```

**Uma baixa por fatura, não uma por item.** É a regra que o Tiago fixou em
28/08/2026: "caso venhamos a lançar uma avulsa no cartão ela deverá ser
encaminhada à aba de cartão para depois podermos dar baixa em toda a fatura
do cartão (uma baixa)".

### O que saiu da aba Cartão

**A seleção múltipla e o botão "Baixar" em lote foram removidos.** Eles
faziam exatamente o contrário: um lançamento no banco por item
selecionado. Com `dar_baixa_avulsa_com_plano` passando a recusar forma
cartão, aquele botão só terminaria em erro.

`baixa-lote-cartao-dialog.tsx` e `darBaixaLoteCartao` (em
`actions-cartao.ts`) ficaram órfãos — nada importava mais nenhum dos dois.

⚠️ **17/09/2026:** os dois arquivos foram **removidos do repositório**, com
autorização do Tiago. O dialog era o único importador de `actions-cartao.ts`,
e o arquivo inteiro existia só para `darBaixaLoteCartao` — saíram no mesmo
commit. A RPC `dar_baixa_lote_cartao` **continua no banco**: dropar objeto de
banco é destrutivo e a migration é de outra frente.

### Fechar: o ajuste é obrigatório quando há diferença

`fechar_fatura_cartao(fatura, valor_cobrado, ajuste_tipo, ajuste_subtipo,
ajuste_descricao)`. Se a soma dos itens não bate com o que o banco cobrou,
a RPC **recusa fechar sem plano de contas do ajuste**, e a mensagem já traz
os dois números e a diferença. IOF, anuidade e juros aparecem em toda
fatura e ninguém os lança; sem esse lugar a fatura nunca bateria com o
extrato.

O diálogo (`fechar-fatura-dialog.tsx`) só mostra Tipo/Subtipo quando existe
diferença, e aí eles são obrigatórios.

### Pagar: dois lançamentos, um par

`dar_baixa_fatura_cartao` grava saída no banco **e** entrada na conta do
cartão, ambos com o mesmo plano de contas — é uma transferência entre
contas, não uma despesa nova. A despesa já está nos lançamentos por item.

⚠️ **Para quem for construir o DRE:** não conte esse par como despesa. A
despesa do cartão são os lançamentos por item na conta do cartão, com o
plano de contas de cada compra. O par de pagamento existe para o extrato
bancário fechar e para o saldo do cartão voltar a zero.

⚠️ **Fatura de cartão não se paga com outro cartão.** Trava na RPC, e o
diálogo de baixa agora esconde "Cartão de Crédito" da forma de pagamento
(`BaixaTituloAlvo.semCartao`) em vez de oferecer um caminho que só dá erro.

### Três bugs que o teste achou — e um que não era meu

**1. A conta avulsa nunca era criada.** `criarContaAvulsa` não gravava
`aprovada_em`/`aprovada_por`, e `chk_avulsa_aprovada_consistente` (de
12/08/2026) exige os dois em toda linha. `contas_avulsas` estava **vazia**:
nenhuma avulsa jamais entrou pela tela desde então. O caminho de
recorrência do banco já carimbava os dois — só o insert da tela não.
Corrigido em `actions-avulsas.ts`.

**2. A compra entrava em fatura já fechada.** `fatura_aberta_do_cartao`
procurava a fatura da competência **sem olhar o status**. Lancei uma compra
depois de pagar a FC-00001 e ela caiu dentro da FC-00001 paga — a fatura
paga em 312,50 passou a ter 450,00 em itens, sem aviso nenhum. Agora a
busca exige `status = 'aberta'` e, se a competência já fechou, a compra
**rola para a seguinte**, como o banco faz. Migration `…200003`, com índice
único `(cartao_credito_id, competencia_fechamento)` de brinde.

**3. A compra caía uma competência atrasada.** Duas voltas do mesmo
cálculo: a tela, ao escolher o cartão, preenchia "Data prevista de
pagamento" com o **vencimento** da próxima fatura (05/10 para uma compra de
28/08); o gatilho lia esse campo como se fosse a data da compra e calculava
de novo, chegando na fatura que fecha em 25/10. Agora **a data da compra
escolhe a fatura** (`current_date`) e a data de pagamento é consequência —
o vencimento da fatura em que ela caiu. No drawer, o campo de data some
quando a forma é cartão e vira a frase "Vem da fatura".

⚠️ **Fica em aberto: não existe campo "data da compra".** Uma compra
lançada com atraso entra na fatura aberta do dia em que foi lançada, não na
do dia em que foi feita. Combinar com o Tiago se o financeiro precisa
lançar compra retroativa.

### Duas faturas abertas ao mesmo tempo

Acontece quando uma compra chega depois do fechamento e rola para a
competência seguinte. A faixa da aba Cartão passou a mostrar **uma por
fatura aberta**, em ordem de competência — antes mostrava só a primeira, e
a soma da faixa não batia com a da tabela.

### Arquivos

| Arquivo | O quê |
|---|---|
| `_/contas-a-pagar/actions-fatura-cartao.ts` | fechar (gate admin/financeiro + auditoria) |
| `_/contas-a-pagar/fechar-fatura-dialog.tsx` | soma × cobrado, diferença ao vivo, ajuste |
| `_/contas-a-pagar/titulos-cartao-list.tsx` | faixas de fatura aberta; sem seleção nem baixa |
| `_/contas-a-pagar/page.tsx` | faturas abertas (soma pelos itens) e fechadas (viram título) |
| `_/contas-a-pagar/actions-titulos.ts` | origem `fatura_cartao` → `dar_baixa_fatura_cartao` |
| `components/financeiro/baixa-titulo-dialog.tsx` | `semCartao` |
| `_/conciliacao/page.tsx` | Origem cai para o código da fatura quando não há documento |

---

## ⚠️ A conta bancária paga despesa de mais de uma empresa (28/08/2026)

**Mudança de regra, decidida pelo Tiago, que atravessa o financeiro
inteiro. Vale a pena ler antes de mexer em qualquer baixa.**

### Como era

`lancamentos_financeiros` tinha uma **FK composta**:

```sql
fk_lancamento_conta_empresa
FOREIGN KEY (conta_bancaria_id, empresa_id) REFERENCES contas_bancarias(id, empresa_id)
```

Todo lançamento tinha que carregar a empresa da conta em que caía. Na
prática: **uma conta bancária pertencia a uma empresa e só pagava despesa
dela.** A mesma regra estava escrita mais duas vezes, em texto, dentro de
`dar_baixa_pp` ("Conta bancária não pertence à empresa da PP.") e
`dar_baixa_avulsa_com_plano`.

### Como é

Quem diz a empresa da despesa é o **documento** — a PP, a avulsa, o item do
cartão —, não a conta de onde o dinheiro saiu. A FK foi derrubada e as duas
travas de texto saíram. As funções já gravavam `v_pp.empresa_id` /
`v_avulsa.empresa_id`; só a trava mudou, a origem do dado é a mesma.

### Por que ninguém tinha esbarrado

Só existe uma conta bancária real (California Santander, da CALIFÓRNIA) e
as 12 PPs são todas da mesma empresa. O primeiro documento de outra empresa
a chegar num lançamento foi uma avulsa da HITLAB no cartão, no teste de
28/08/2026, e ela estourou a FK. **Uma PP da HITLAB paga pela Santander
daria o mesmo erro hoje** — o cartão só foi o primeiro a chegar lá.

### ⚠️ O que ficou de fora, de propósito

A mesma trava de texto existe em mais **seis** funções:

`dar_baixa_avulsa`, `dar_baixa_pp_parcela`, `dar_baixa_titulo`,
`dar_baixa_titulo_com_plano`, `dar_baixa_desembolso_parcela`,
`dar_baixa_devolucao_verba`.

Sem a FK elas não quebram nada — só seguem recusando o cruzamento de
empresas nos caminhos delas. Cada uma é um caminho de pagamento com teste
próprio e merece uma passada própria. **Enquanto isso não for feito, o
sistema está incoerente:** cartão e as duas funções corrigidas aceitam
empresas cruzadas; as outras seis, não.

Migration `20260828200001_conta_bancaria_paga_de_varias_empresas.sql`.

---

## ⚠️ Data da compra, estorno, e fatura credora (29/08/2026)

Fecha as pontas de 28/08 e acrescenta o estorno. Regra completa na
[decisão 032](../decisions/032-data-da-compra-e-estorno-no-cartao.md).

### A trava de empresa saiu das seis últimas funções

`dar_baixa_avulsa`, `dar_baixa_pp_parcela`, `dar_baixa_titulo`,
`dar_baixa_titulo_com_plano`, `dar_baixa_desembolso_parcela` e
`dar_baixa_devolucao_verba`. O sistema deixou de estar incoerente.

⚠️ **A migration `20260829100001` é diferente das outras: ela faz um
patch cirúrgico.** Em vez de reescrever os corpos — o que congelaria o
código da outra frente dentro dela e desfaria calado qualquer coisa que o
Antonio mexesse depois —, ela pega `pg_get_functiondef` de cada uma,
recorta só o `if` da empresa por regex e recompila o resto idêntico. Se
alguma não estiver no formato esperado, **aborta**. Se você for repetir
essa técnica, mantenha o aborto: migration que não faz nada em silêncio é
pior que migration que quebra.

### `contas_avulsas.data_compra`

Quem escolhe a fatura. Vazio = hoje. No drawer, o campo só aparece quando
a forma é cartão — fora do cartão ninguém escolhe fatura — e substitui o
"Data de vencimento" (até 17/12/2026, "Data prevista de pagamento"), que no cartão é consequência.

Compra retroativa cuja competência já fechou rola para a competência
aberta seguinte. Testado: compra de 10/08 lançada em 28/08 criou a fatura
que fecha em 25/08 e vence em 05/09.

### `contas_avulsas.estorno_de_avulsa_id`

O estorno é uma avulsa de `natureza = 'entrada'` apontando para a compra.
Nasce pelo ícone ↩ na coluna Ação da aba Cartão — a partir da compra, que
é justamente o "apontar".

**O gatilho `avulsa_estorno_herda_da_compra` é quem manda.** Ele copia
empresa, plano de contas, job, fornecedor e cliente da compra e valida o
teto (valor da compra − já estornado). A action manda os mesmos valores
só porque as colunas são NOT NULL e o insert passa pelo PostgREST antes
de o gatilho rodar — a palavra final é do banco. O rateio de regional é
copiado pela action, num insert separado que não derruba o estorno se
falhar.

Duas travas de banco fecham o cerco: estorno só existe no cartão e é
sempre `entrada`; e crédito no cartão **sem** compra apontada não entra —
o que não vem de uma compra específica (IOF, anuidade, cashback) é o
ajuste do fechamento, que tem lugar próprio.

⚠️ **PARA O PARCELAMENTO:** o estorno aponta para a COMPRA, nunca para a
parcela. Compra em 3x estornada por inteiro = UM estorno do valor cheio,
com as parcelas já pagas seguindo pagas. Se o parcelamento re-apontar
para a parcela, quebra.

### Fatura credora

Soma da fatura agora é **com sinal** — em `fechar_fatura_cartao`, na
faixa da aba Cartão e nos totais. Somar estorno como positivo inflaria o
total e faria o fechamento pedir um ajuste que não existe.

Fatura que fecha em zero ou negativo **não vira título**: `page.tsx`
pula fatura fechada com `valor_cobrado <= 0`, e
`dar_baixa_fatura_cartao` recusa pagá-la. O crédito fica na conta do
cartão e abate a próxima.

### Testado no navegador (29/08/2026)

Compra de 150 → estorno parcial de 50 (fatura vai a 100) → estorno dos
100 restantes (fatura a 0, botão de estornar some) → fechamento mostra o
painel de fatura credora → fecha sem gerar título → saldo do cartão
segue zero. Teto do estorno barrado no cliente e no banco. Compra
retroativa cai na competência certa.

---

## ⚠️ A fatura volta atrás: reabrir e estornar (29/08/2026)

Fechar era porta de mão única. Se aparecesse compra retroativa depois do
fechamento, ou se o valor não batesse com o extrato, não havia o que
fazer. Agora a escada tem os dois sentidos:

```text
aberta  ⇄  fechada  ⇄  paga
        reabrir     estornar a baixa
```

### A diferença entre os dois — e por que ela importa

**REABRIR apaga.** Os lançamentos do fechamento são derivados: nascem
inteiros a partir dos itens, e nenhum corresponde a dinheiro que saiu do
banco (a fatura não foi paga). O fechamento seguinte os recria idênticos.
Contra-lançar aqui encheria o razão do cartão de pares +150/−150 a cada
correção, sem ganho nenhum.

**ESTORNAR contra-lança.** Aqui o dinheiro saiu de verdade, e o extrato
do banco também vai mostrar as duas pernas.

Fatura paga **não reabre direto**: estorna a baixa (volta para fechada) e
só então reabre. A RPC recusa e explica.

### `lancamentos_financeiros.papel_na_fatura`

`item` | `ajuste` | `pagamento` | `pagamento_estorno`. Null fora do cartão.

Existe porque reabrir precisa apagar **exatamente** o que o fechamento
criou, sem encostar no pagamento. Dava para deduzir por conta + origem +
forma de pagamento, e essa dedução quebraria em silêncio no dia em que
alguém mudasse qualquer um dos três. Migration com backfill do que já
existia.

### A fatura fechada voltou a ser visível

A aba Cartão agora lista abertas **e** fechadas. Antes, fatura fechada
sumia daqui e só existia como título em Títulos a Pagar — e a fatura
CREDORA, que não gera título, não existia em lugar nenhum depois de
fechada. A faixa da fechada diz "aguardando baixa em Títulos a Pagar" ou
"credora, nada a pagar", e traz o botão de reabrir.

### Bug corrigido: estornar a baixa da fatura não funcionava

`estornarBaixaTitulo` não tinha ramo para `fatura_cartao`, então a fatura
caía no caminho da conta avulsa com o id da FATURA e respondia "Conta
avulsa não encontrada". Entrou junto o preenchimento de "Pago em ·
conta · centro de custo" na conferência da baixa, que abria com três
travessões.

---

## 🔥 Regressão de 28/08 que eu mesmo causei — leia antes de mexer em FK

A migration `20260828200001` derrubou a FK COMPOSTA
`fk_lancamento_conta_empresa (conta_bancaria_id, empresa_id)` para soltar
a conta da empresa. **O que passou batido: aquela era a ÚNICA chave
estrangeira entre `lancamentos_financeiros` e `contas_bancarias`.**

Derrubá-la não soltou só a empresa — soltou a conta inteira.

**O que quebrou, por um dia:**

1. **Integridade.** Nada impedia um lançamento de apontar para uma conta
   inexistente. (Nenhuma linha ficou órfã; conferido antes de recriar.)
2. **PostgREST.** Sem FK ele não conhece a relação, e **todo** embed
   `conta:contas_bancarias(...)` a partir de lançamentos passou a
   responder `Could not find a relationship ... in the schema cache` —
   derrubando a query inteira, não só o embed. Na aba Títulos a Pagar
   isso apagou o "Pago em · conta · centro de custo" das linhas pagas.

Corrigido em `20260829120001`, com a FK simples que sempre deveria ter
existido ao lado da composta, mais índice em
`(conta_bancaria_id, data_movimento)` — o lado que a Conciliação varre.

⚠️ **A lição, para a próxima:** ao derrubar constraint da outra frente,
verifique o que MAIS ela sustentava. FK composta costuma ser duas regras
coladas no mesmo objeto, e o `\d` da tabela não avisa qual delas alguém
mais está usando. Rodar a tela depois da migration teria pego isto — eu
rodei a aba Cartão, não a Títulos a Pagar > Pagos.

---

## ⚠️ Compra parcelada no cartão (29/08/2026)

Uma compra em 3x cai em três faturas seguidas.

### Cada parcela é uma avulsa — não há tabela de parcelas

A PP tem `pedidos_compra_parcelas` porque é um documento só pago em
pedaços. No cartão é diferente: cada parcela **é** uma linha da fatura
daquele mês, com valor, competência e lançamento próprios. Uma tabela de
parcelas obrigaria o fechamento, a aba Cartão, os totais e a Conciliação
a unir duas fontes — e todas já sabem lidar com avulsa.

A compra em 3x nasce como **três avulsas irmãs**. A primeira é a CABEÇA
(`parcela_numero = 1`, `parcela_de_avulsa_id = null`); as outras apontam
para ela.

### ⚠️ A parcela anda por COMPETÊNCIA, não por mês de calendário

Primeira versão: parcela n com `data_compra` = compra + (n−1) meses, cada
uma escolhendo a fatura sozinha. **Errado**, e o primeiro teste pegou.
`fatura_aberta_do_cartao` ROLA a compra quando a competência dela já
fechou — e aí duas parcelas se encontram:

```text
compra 28/08 em 3x, fatura de setembro já paga
  parcela 1 → 25/09 (paga) → rola → 25/10   ← FC-00001
  parcela 2 → 25/10 (aberta)                ← FC-00001  ✗ mesma fatura
  parcela 3 → 25/11 (aberta)                ← FC-00002
```

Agora cada parcela é ancorada na competência da **anterior**: depois de
inserir a parcela n, lê-se a fatura que ela realmente recebeu, e a n+1
parte do dia seguinte ao fechamento dessa. Se essa também estiver
fechada, o rolamento leva adiante e a n+2 parte de onde a n+1 parou.

Migration `20260829130002`. Testado: R$ 100 em 3x → 33,34 + 33,33 + 33,33
em 25/10, 25/11 e 25/12.

### ⚠️ Ordem na action: parcelar vem DEPOIS do rateio

`parcelar_compra_cartao` copia o rateio de regional da cabeça para as
irmãs. Rodando antes do insert do rateio ela não achava nada para copiar,
e as parcelas nasciam sem regional enquanto a primeira tinha. Pego no
mesmo teste.

### Estorno de compra parcelada

Regra do Tiago: *"o estorno aconteceria inteiro e as parcelas continuariam
pagas"*. O estorno aponta para a **cabeça** e o teto é o **total do
grupo** — não o valor de uma parcela. O banco recusa estorno apontado
para uma parcela do meio, com mensagem dizendo qual é a primeira.

Na tela, o botão ↩ aparece em qualquer parcela mas sempre mira a cabeça,
e o diálogo diz "(compra em 3x)" com o total. Testado: estorno de R$ 100
numa compra 3x de 33,34+33,33+33,33 — o crédito caiu na fatura aberta e
as três parcelas seguiram "a pagar" nas faturas delas.

---

## Onde a fatura mora em cada status (confirmado em 29/08/2026)

Pergunta do Tiago, verificada rodando o ciclo inteiro na tela:

| Status da fatura | Aba Cartão | Títulos a Pagar |
|---|---|---|
| **aberta** | sim, com "Fechar fatura" | **não** |
| **fechada**, valor > 0 | sim, com "Reabrir fatura" | **sim**, como título único, "a pagar" |
| **fechada**, valor ≤ 0 (credora) | sim, com "Reabrir fatura" | **não** — não há o que pagar |
| **paga** | não | sim, "pago" |

O ciclo, medido:

```text
FC-00004 aberta ................ Títulos a Pagar: 2 · em aberto 6.000,00
  ↓ fechar por 220
FC-00004 fechada ............... Títulos a Pagar: 3 · em aberto 6.220,00
  ↓ reabrir
FC-00004 aberta ................ Títulos a Pagar: 2 · em aberto 6.000,00
  ↓ fechar de novo, agora por 240 (ajuste de 20 classificado)
FC-00004 fechada ............... Títulos a Pagar: 3 · em aberto 6.240,00
```

**O código não muda.** Volta como FC-00004, com o valor novo. E o razão do
cartão fica com exatamente dois lançamentos (item 220 + ajuste 20) — a
reabertura apagou os do primeiro fechamento, o segundo recriou. Sem
duplicata.

⚠️ **A única exceção ao "fechou, desceu":** a fatura credora. Ela fecha,
some da fila de pagamento e continua visível só na aba Cartão. Foi por
isso que a aba passou a listar fechadas — antes ela não existia em lugar
nenhum depois do fechamento.

### Ordem combinada das pendências (29/08/2026)

1. **PP paga no cartão** — o próximo. É o que falta para a fatura conter
   mais do que avulsa.
2. **Teste ponta a ponta da errata** — depois do ajuste da PP.
3. **Exportação contábil** — junto com a exportação das contas, quando o
   layout do sistema do contador estiver definido, para sair tudo de uma
   vez e do jeito certo. Não fazer por partes.

---

## ⚠️ PP paga no cartão (29/08/2026)

Última peça do cartão. A fatura passa a ter **duas fontes de item**:

```text
contas_avulsas          → compra avulsa, assinatura, estorno
pedidos_compra_parcelas → parcela de PP aprovada no cartão
```

Cada uma vira um lançamento próprio na conta do cartão, com o SEU plano de
contas. É a razão de o cartão ser uma conta: a granularidade do DRE
sobrevive à agregação da fatura.

### Quem escolhe, e quando

A forma de pagamento da PP é escolhida **na aprovação, pelo financeiro** —
quem abre a PP é a produção, e ela não decide por onde o dinheiro sai. O
drawer de aprovação ganhou "Como vai ser pago"; vazio mantém o
comportamento de sempre (decidir na baixa, parcela a parcela).

### ⚠️ Por que a PP no cartão precisa de plano de contas na aprovação

Na PP normal o plano é escolhido **na baixa**. Na PP no cartão **não
existe baixa individual** — ela sai na baixa da fatura inteira. Então o
plano tem que ser escolhido antes, e o único momento natural é a
aprovação, onde o financeiro já está escolhendo o cartão. Sem isso o
fechamento não teria como classificar o lançamento.

Por isso a constraint `chk_pp_cartao_coerente` exige tipo e subtipo
quando `forma_pagamento = 'cartao_credito'`.

**O tipo já vem preenchido em "02 · Custo Operacional"** assim que a forma
vira cartão. É a mesma convenção que a tela de baixa já usava — PP nasce
vinculada a job, e custo de job cai em Custo Operacional. Aqui ela só
chegou antes, porque no cartão não existe baixa onde escolher.

⚠️ **O subtipo fica em branco de propósito.** Ele é a escolha real do
financeiro; pré-preencher os dois faria a tela decidir sozinha e o
lançamento sairia classificado por default, sem ninguém ter olhado. O
tipo pode ser trocado — o default é atalho, não trava.

### Uma parcela, uma fatura — pela data DELA

A PP de 30/60/90 dias vira três itens em três faturas, pelo prazo que a
produção negociou com o fornecedor. Testado com a PP-00011 (12 parcelas
mensais de R$ 200): caíram em 12 competências seguidas.

⚠️ **Duas parcelas podem cair na MESMA fatura**, e está certo: se a
competência natural de uma delas já foi paga, ela rola para a próxima
aberta e pode alcançar a seguinte. Foi o que aconteceu no teste com as
parcelas 1/12 (09/09) e 2/12 (09/10) — setembro já estava pago.

Isso é diferente do parcelamento da compra avulsa, onde EU gero as datas e
por isso ancoro cada parcela na competência da anterior. Aqui as datas vêm
de fora, negociadas, e a regra é respeitá-las.

### Trava e reabertura

`dar_baixa_pp_parcela` recusa parcela que está numa fatura — mesma regra
da avulsa, mesmo patch cirúrgico. E na tela ela nem aparece em Títulos a
Pagar: a parcela roteada carrega `forma_pagamento = cartao_credito` e vai
para a aba Cartão.

Reabrir devolve os dois lados: a parcela volta a `pago_em = null` e a PP
que tinha virado 'pago' volta para 'aprovada'. A auditoria conta quantas.

### O que NÃO entra

**Estorno de parcela de PP.** Decidido em 29/08/2026 que fica de fora:
devolução de fornecedor numa PP paga no cartão entra como ajuste do
fechamento. A PP já tem devolução de verba, que é outra coisa, e misturar
as duas confundiria.

### Testado no navegador (29/08/2026)

PP-00011 (R$ 2.400 em 12x) aprovada no cartão → 12 parcelas em 12
faturas; FC-00001 fechada misturando 3 avulsas e 2 parcelas de PP →
5 lançamentos, cada um com seu plano de contas (avulsas em Material
escritório, PP em Alimentação); reaberta → 5 lançamentos apagados, 3
itens e 2 parcelas de PP devolvidos, PP de volta a 'aprovada', as quatro
pernas do pagamento antigo intactas.

PP-00003 aprovada no cartão com o tipo default: gravou `02 · Custo
Operacional` sem ninguém tocar no campo, com o subtipo escolhido à mão.


---

## ⚠️ 31/08/2026 — Contas a Receber, entrega 1: o CNAE chega ao drawer

**Regra:** `docs/decisions/033-a-descricao-da-nf-vem-do-gp-e-o-cnae-do-financeiro.md`.

Primeira de três entregas da reforma de Contas a Receber. Esta mexe só no
drawer "Faturar" e no banco; as tabelas das duas abas continuam como
estavam e vêm nas entregas 2 e 3.

### O drawer ganhou um campo

**"CNAE a ser utilizado"**, obrigatório, entre a linha do `Nº NF / Emissão`
e a `Descrição da NF` — a posição foi pedida pelo Tiago. Antes o CNAE era
pedido à produção no envio para faturamento; é classificação fiscal da
nota, então passou para quem a emite.

Texto livre, como já era no envio: não existe cadastro de CNAE no projeto.
A trava é do banco (`faturamentos.cnae` é `not null` com CHECK) e a RPC
`emitir_faturamento` recusa a emissão com mensagem em português antes de
qualquer escrita.

### A Descrição da NF agora vem da produção

| Caso | Como o campo nasce |
| --- | --- |
| Job único, envio com instrução do GP | preenchido com a instrução |
| Job único, envio antigo ou BV | nome do job (o que a tela sugeria antes) |
| **NF agrupada** | **em branco** |
| Avulso | em branco |

A agrupada nasce vazia de propósito: cada job tem a sua instrução, e
emendar as três produziria um texto que nenhum dos clientes pediu. O limite
do campo subiu de 200 para 2000 caracteres, para caber a instrução do GP.

### O botão de informações

`components/financeiro/info-faturamento-modal.tsx` — componente novo,
compartilhado, que as entregas 2 e 3 vão reusar nas tabelas. Quatro blocos:

| Bloco | De onde vem | Quando fica vazio |
| --- | --- | --- |
| Envio para faturamento · PO | `jobs_envio_faturamento.numero_po` | BV, e job sem PO |
| Descrição de NF | `jobs_envio_faturamento.descricao_nf` | envio anterior a 31/08/2026 |
| Composição do valor | `repartirEmJobESave` | só aparece com saldo em save |
| Contatos de cobrança | `contatosDeCobrancaPorJob` | job anterior a 17/08/2026 |

Nesta entrega ele aparece **dentro do drawer**, um por job da nota (na
agrupada, um por linha): a instrução do GP precisa ser legível na hora de
escrever a descrição. Item de save não ganha botão próprio — aponta para o
mesmo job do item próprio, e abriria o mesmo modal.

A **composição job × save** saiu da coluna Valor da fila de faturamento e
passou a viver aqui. Lá ela disputava espaço com o número que a coluna
existe para mostrar.

### Duas divergências do protótipo

O `Contas a Receber - Faturamento Agrupado.dc.html` **não tem** o campo de
CNAE no drawer nem o bloco de composição no modal. Os dois entraram por
decisão do Tiago em 31/08/2026 — nesses dois pontos é o protótipo que está
desatualizado.

**Verificação:** `tsc`, `lint` e `build` limpos; migrations aplicadas e
conferidas pelo MCP (colunas, CHECK, `not null`, backfill das duas notas e
a RPC gravando o CNAE). Conferência logada combinada para o fim das três
entregas.

---

## ⚠️ 31/08/2026 — Contas a Receber, entrega 2: a aba Faturamento

**Regra:** `docs/decisions/033-a-descricao-da-nf-vem-do-gp-e-o-cnae-do-financeiro.md`.

### O filtro de cliente virou combobox

A barra de chips não escala: com o cadastro real seriam dezenas de nomes
empilhados antes da busca. Agora é um campo de 290px onde se digita, com
dropdown de **5 nomes** e o rodapé `+ N clientes — continue digitando para
refinar`. Cada opção traz a contagem. O `X` limpa o filtro.

A contagem agora soma pendentes **e** faturados, porque o filtro atravessa
os dois. O `Chip` que servia à barra antiga foi removido — virou código
morto.

### Filtro novo: Tudo · A faturar · Faturados

Segmented control ao lado do combobox. As duas listas sempre conviveram na
mesma tabela (pendente em branco, faturada em verde); agora dá para olhar
uma de cada vez. Nasce em **Tudo**.

### O botão `i` fica na calha, e não numa coluna

O protótipo desenhou o `i` da aba Faturamento **dentro** da tabela, numa
coluna de 44px. O Tiago pediu fora da célula nas duas abas, como o "Gerar
PP" da planilha interna — vale a instrução dele.

A caixa da tabela reserva 46px com `mr-[46px]`, e a pílula mora numa `<td>`
de largura **zero**, posicionada em `absolute left-3`. É a mesma regra da
calha das planilhas: ela nunca alarga a tabela
(`app/(app)/_planilha/calha.tsx`).

### O que saiu das células

| Coluna | O que saiu | Para onde foi |
| --- | --- | --- |
| Cliente | `ContatosCobrancaInline` | botão `i` |
| Valor | quebra `job X · save Y` | botão `i`, bloco "Composição do valor" |

O campo `contatos` de `FaturamentoPendenteRow` foi removido: ficou órfão
quando o contato saiu da célula. Quem alimenta o modal é o `infoPorJob`.

### O BV passou a dizer de qual job saiu

`vw_faturamento_pendente` ganhou `job_id` e, no ramo do BV, `codigo` deixou
de ser nulo. O caminho é
`itens_bv.job_item_orcado_id → jobs_itens_orcado.job_id → jobs`, `LEFT
JOIN` para BV órfão continuar na fila sem código.

**`origem_id` não mudou** — continua sendo o id do BV. É ele que o item da
nota aponta e é por ele que a view sabe que o BV já foi faturado; confundir
os dois quebraria a emissão.

**O `i` do BV mostra o job e explica cada vazio** (decisão do Tiago): PO,
instrução do GP e contato de cobrança são todos do JOB, e o BV é cobrado do
FORNECEDOR. Nenhum se aplica, então em vez da frase genérica o modal diz
por que cada bloco está vazio.

### Clique na linha

| Situação | O que o clique faz |
| --- | --- |
| Linha pendente, modo normal | abre o formulário de faturar |
| Linha pendente, Faturamento Agrupado | marca/desmarca a linha |
| Linha pendente de BV, agrupado | nada — BV não agrupa |
| Linha faturada, modo normal | reabre o formulário em leitura |
| Linha faturada, agrupado | nada — o agrupamento só serve para faturar |

Os botões dentro da linha (checkbox, "Faturar", "NF ####", `i`) chamam
`stopPropagation`, senão o clique contaria duas vezes.

**Verificação:** `tsc`, `lint` e `build` limpos; view conferida pelo MCP
(colunas, `job_id` resolvido nos 6 BVs, `GRANT` para `authenticated` e nada
para `anon`). **Nenhum BV está `confirmado` na base hoje**, então o ramo do
BV foi conferido por query e não em tela. Conferência logada combinada para
o fim da entrega 3.

---

## ⚠️ 31/08/2026 — Contas a Receber, entrega 3: inadimplência e a aba Títulos

**Regra:** `docs/decisions/033-a-descricao-da-nf-vem-do-gp-e-o-cnae-do-financeiro.md`.

### A regra da inadimplência

1. Inadimplente é o título que passou do **vencimento** sem ser recebido. O
   vencimento nunca muda — quem anda é a previsão.
2. A previsão nasce igual ao vencimento e continua editável a qualquer
   momento.
3. Passou do vencimento e ninguém repactuou? A previsão rola sozinha para o
   **mesmo dia da semana na semana seguinte**, e volta a rolar toda semana
   enquanto o título não for pago.
4. O fato de ter atrasado sobrevive ao pagamento, para o relatório.

`titulos_receber.inadimplente_desde` guarda o ponto 4: um status sozinho
viraria `pago` na baixa e levaria a informação embora.

A rotina é `public.rolar_previsao_de_titulos_vencidos()`, no cron
`rolar-previsao-titulos-vencidos`, às **06:00 UTC** — mesmo horário do
`gerar-recorrentes-diario` que já existia, e não por acaso: às 03:00 de
Brasília a data UTC e a brasileira são a mesma, então `current_date` está
certo. A função é `security definer`, roda como `postgres` e teve o
`execute` **revogado** de `authenticated` e `anon`: é manutenção, não porta
de usuário.

**A pastilha da tela não depende da rotina.** "Inadimplente" e o "N dias de
atraso" derivam de `data_vencimento < hoje`. Se o cron falhar ou atrasar, a
tela continua certa; o que se perde é o registro histórico, que a execução
seguinte recupera.

### ⚠️ Ponto em aberto: `inadimplente` NÃO virou valor de enum

`titulo_receber_status` continua `em_aberto | pago | cancelado`. Medi o
alcance antes e o valor novo quebraria cinco objetos do banco e três do
código:

| Onde | O que aconteceria |
| --- | --- |
| `dar_baixa_titulo_com_plano` | recusa `status <> 'em_aberto'` → **a baixa pararia justamente no inadimplente** |
| `dar_baixa_titulo` | idem |
| `estornar_baixa_titulo` | devolve o título para `em_aberto`, não para inadimplente |
| `cancelar_faturamento` | compara com `em_aberto` |
| `vw_fluxo_caixa` | filtra `em_aberto` em 2 trechos → **o inadimplente sumiria do fluxo de caixa** |
| `actions.ts:346` | recusa repactuar previsão fora de `em_aberto` — o oposto da regra |
| `page.tsx` | contador da aba |
| `lib/types.ts` | o tipo |

Está aguardando decisão do Tiago. `inadimplente_desde` já entrega o
relatório sem tocar em nada disso.

### A aba

| Mudança | Detalhe |
| --- | --- |
| Chips de status | Todos · Em aberto · Inadimplentes · Recebidos, com contagem |
| Coluna Status | pastilha vermelha `Inadimplente` + `N dias de atraso` embaixo |
| Jobs cobertos | jobs **distintos**, sem repetição, e sem os contatos |
| Botão `i` | na calha, fora do frame, como na aba Faturamento |
| Botão da linha | "Baixar" virou **"Dar baixa"** |
| Linha recebida | ganhou o botão de olho: abre a baixa registrada, com o estorno em dois tempos |

O olho reabre a decisão 016 §9, que tinha tirado o estorno desta tela. É a
mesma reversão que Títulos a Pagar já tinha feito em 18/08/2026, agora do
lado de cá — a pedido do Tiago. **O protótipo mostra só o texto
"Conciliação" na linha recebida**: é o quarto ponto em que ele está
desatualizado.

`BaixaRegistradaDialog` ganhou `sentido?: "pagar" | "receber"`, que troca
só três frases — em Contas a Receber o dinheiro entra, e "Pago em" ou
"volta para A pagar" seriam mentira na tela. O padrão é `"pagar"`, então a
aba de origem não mudou em nada.

A repetição do job na coluna "Jobs cobertos" era real e aparecia em duas
notas de teste: a NF 900123 tem dois itens do JOB-0015 (dois faturamentos
parciais) e a NF 900500 tem um item de job e um de save do JOB-0020.

**Verificação:** `tsc`, `lint` e `build` limpos. Migration aplicada e
conferida pelo MCP: coluna, índice parcial, `execute` revogado e o cron
ativo rodando como `postgres` com privilégio de executar a função. A
aritmética da rolagem foi provada por query em cinco cenários (venceu
ontem, há 8 dias, há 30 dias, vence hoje, vence em 5 dias): sempre cai no
mesmo dia da semana, nunca no passado. **Não há título vencido na base**,
então a rotina não teve o que processar — a execução real fica para a
conferência logada.

---

## ✅ 31/08/2026 — verificação logada das três entregas

Conferido no navegador, logado, contra o banco real. O que passou:

### Aba Faturamento

| O quê | Resultado |
| --- | --- |
| Combobox de cliente | abre com `Todos os clientes 8 · Pevetech 2 · teste 1 · TESTE 5` (2+1+5 = 8, pendentes + faturados) |
| Digitar filtra | `peve` reduz a lista a Pevetech; selecionar deixa a tabela com as 2 linhas dela; o `X` limpa |
| Segmented control | Tudo 8 · A faturar 6 · Faturados 2 |
| Botão `i` na calha | fora do frame, `margin-right: 46px` medido no DOM; célula de largura zero |
| Clique na linha | abre o formulário; em Faturamento Agrupado **seleciona** em vez de abrir; linha faturada reabre "NF 900500 emitida" em leitura, e no agrupamento não seleciona |
| Contatos e quebra save | fora das células, no botão `i` |

### Drawer Faturar

Ordem dos campos confirmada: `Nº NF / Emissão` → **CNAE a ser utilizado \*** → `Descrição da NF \*` → Anexo. O CNAE nasce vazio e obrigatório.

O botão `i` de cada job abre **por cima** do drawer sem fechá-lo — os dois
diálogos ficam abertos ao mesmo tempo, que é o ponto: a instrução do GP
precisa ser legível enquanto se escreve a descrição.

### Aba Títulos a Receber

| O quê | Resultado |
| --- | --- |
| Chips | `Todos 3 · Em aberto 1 · Inadimplentes 0 · Recebidos 2`; filtrar por cada um devolve a contagem certa, e Inadimplentes mostra "Nenhum título com esse status." |
| Jobs cobertos | `JOB-0015 Teste Alterações Job 3` e `JOB-0020 A2 · Gera save`, **uma vez cada** — a duplicação e a pastilha falsa "Agrupada · 2 jobs" sumiram |
| Botão `i` | `NF 900123 · parcela 1/2 · TESTE`, com os dois contatos (Maria Cobrança e João Financeiro) que saíram da célula |
| Ação | "Dar baixa" na linha em aberto; olho na recebida |
| Baixa registrada | abre com **"Data de recebimento"** e **"Recebido em"**, e o aviso diz "O título volta para **Em aberto**" — o `sentido="receber"` funciona. O estorno NÃO foi confirmado |

### Teste ponta a ponta do envio (JOB-0016)

Enviado pelo formulário real, no projeto de teste:

1. O formulário de envio **não tem mais CNAE** e tem "Descrição a constar na nota fiscal", obrigatória.
2. Gravou `numero_po = PO-2026-TESTE-016`, `descricao_nf` com as duas linhas e **`cnae = null`** — a coluna aceita nulo, como a migration previu.
3. Na fila, o `i` do JOB-0016 mostra a PO e a instrução **com a quebra de linha preservada** (`whitespace-pre-line`).
4. O drawer Faturar abre com a Descrição da NF **pré-preenchida com o texto do GP**, e o CNAE vazio.

Sem erro no console. `tsc`, `lint` e `build` limpos.

### ⚠️ Um defeito encontrado e corrigido na conferência

A linha faturada da NF 900123 saía como **"Teste Alterações Job 3 + Teste
Alterações Job 3"**: a nota tem dois itens `job` do mesmo JOB-0015 (dois
faturamentos parciais) e o código já era deduplicado, mas a descrição não.
Corrigido. O item de save continua somando com `+`, porque ali ele tem
descrição própria e o `+` diz algo — "A2 · Gera save + Saldo em save".

### O que NÃO deu para exercitar em tela

Três casos não existem na base, e por isso ficaram provados só por query e
por código:

| Caso | Por quê | Como ficou provado |
| --- | --- | --- |
| Pastilha **Inadimplente** e a rolagem semanal | nenhum título vencido — os três vencem 17/09, 17/10 e 30/10 | aritmética conferida por query em 5 cenários (mesmo dia da semana, nunca no passado); cron ativo, rodando como `postgres`, com privilégio de executar a função |
| Linha de **BV** com o job | nenhum BV está `confirmado` | o join resolve o código do job nos 6 BVs da base |
| Bloco **Composição do valor** | o save do JOB-0020 já foi todo faturado na NF 900500, então `saldo_save = 0` em toda a fila | o bloco corretamente não aparece; a regra é a mesma de `repartirEmJobESave`, coberta por `scripts/conferir-save.ts` |

Criar o vencido exigiria emitir uma NF com data passada, e a emissão pede
anexo em PDF — que a conferência automatizada não consegue subir. Fica para
uma passada manual.

---

## ⚠️ Nota de 2026-09-01 — save nas telas do financeiro

O financeiro não tem card de Totais próprio: a conferência da abertura
reusa o do job e a visão de projeto reusa a das agregadas de Jobs. Então
as duas herdaram o que mudou lá. O que é específico daqui:

- ⚠️ **Revisto em 25/09/2026 (decisão 107): a coluna agora nasce recolhida
  quando nenhum job do projeto usa save, e tem liga-desliga no "Exibir".**
- **A visão agregada do projeto (`/financeiro/projetos/[id]`) ganhou a
  coluna Save, SEMPRE presente e sem liga-desliga.** Foi decisão do
  Tiago: é aqui que se confere o crédito entre jobs, e esconder a coluna
  esconderia justamente por que faturamento previsto e valor do job
  divergem. Nas telas de Orçamento e Jobs a coluna tem liga-desliga.
- **A divisão do fechamento por função do save** (save usado · save
  gerado · custos do job) existe nas duas telas, atrás do botão "Save" e
  **fechada por padrão**.
- **O save só é oferecido para consumo depois do envio para
  faturamento** — e o envio é o único gatilho. **O saldo não expira**:
  segue oferecido depois da nota emitida, depois do recebimento e depois
  do encerramento do job. A regra mora em `vw_saves_por_job` (migrations
  `20260901100001` e `20260901110001`) e está explicada na nota de
  2026-09-01 da decisão 028.

---

## ⚠️ Nota de 2026-09-02 — os dois cards de previsão viraram um, "Previsões"

**Isto muda a seção 33 e o formulário descrito nas seções 3 a 6.** Regra
em `docs/decisions/038-previsoes-em-tabela-unica.md`. Design de
referência: `Abertura de Job - Financeiro.dc.html` (projeto Claude Design
`69342d83`), layout **D · Uma tabela, dois blocos**.

Os cards "Previsão de recebimento" e "Previsão de custos" **não existem
mais como dois cards**. No lugar deles há um único card **"Previsões"**,
com:

- **Três tiles no topo** — Valor total do job (legenda "Fechamento do
  orçamento aprovado"), Faturamento previsto e Custo previsto total. O
  "Valor total do job" aparecia duas vezes, uma em cada card, com
  legendas diferentes; ficou a do orçamento aprovado.
- **As duas contas bancárias no mesmo cabeçalho** do card ("Recebimento
  em" e "Pagamento em"), lado a lado.
- **Uma tabela só, com dois blocos**: `PARCELAS DE RECEBIMENTO` (faixa
  verde) em cima e `CUSTOS · CRONOGRAMA DE DESEMBOLSOS` (faixa vermelha)
  embaixo. As linhas ganharam prefixo, `R01…` e `C01…`, porque agora
  dividem a mesma numeração.
- **O selo de conferência subiu para a faixa do bloco**, ao lado do botão
  "Distribuir" (que perdeu o "igualmente" — vira "Distribuir o saldo"
  quando há parcela congelada, como antes).
- **A soma de cada bloco virou linha da própria tabela**, ao lado de
  "Adicionar parcela" / "Adicionar data", com o % do total na coluna.
- **O card fecha com a margem prevista** e a contagem das linhas dos dois
  blocos.
- **Um parágrafo de rodapé só**, no lugar dos dois. Ele mantém as duas
  informações que estavam separadas: as janelas de pagamento (dias 08 e
  20) e o abatimento da previsão pela nota emitida e por cada PP emitida.

Nada mudou nos cálculos, nas validações do rodapé fixo, no congelamento
de parcela já consumida (`lib/calculos/previsao-congelada.ts`), nos
estados de faturamento zero / custo zero — que viraram linha de largura
total com fundo âmbar dentro da tabela — nem no que a tela grava.

**Vale nas três aparições**, porque é um componente só
(`abertura-de-job/[jobId]/abertura-form.tsx`): a abertura na fila
(modo `abertura`), a aba "Abertura" do job já aberto em leitura (modo
`leitura`) e a mesma aba destravada para editar (modo `edicao`), que é
por onde passa a revisão de errata.

**Fugimos do design em três pontos**, todos decididos pelo Tiago em
02/09/2026: o título é "Previsões" (o design escrevia "Previsão de
recebimento e de custos"); os rótulos dos blocos seguem os termos do
sistema, com "cronograma de desembolsos" e não "curva"; e o texto de
rodapé é o nosso, porque o do protótipo descrevia um comportamento de
curva de custos que não é o nosso.

---

## ⚠️ Nota de 2026-09-02 — PP gerada é invisível aqui; revisão de abertura trava o envio de PP

Regras em `docs/decisions/039` e `040`. O que muda para o financeiro:

- **A PP passa a nascer `gerada`, no job.** Só entra em Contas a Pagar
  (em avaliação) quando o GP a envia — `pedidos_compra.enviada_financeiro_em`
  e `enviada_financeiro_por` registram o envio; `emitida_por` continua
  sendo quem gerou. As 17 PPs existentes foram backfilladas com a data e
  o autor da geração, que era o único caminho até então.
- **Nada do financeiro vê PP gerada**: a leitura de Contas a Pagar
  (`contas-a-pagar/page.tsx`) e o card de PPs do job (`financeiro/jobs/
  [jobId]/dados.ts`) ganharam `.neq("status", "gerada")` — sem isso o chip
  "Todas" de Contas a Pagar mostraria a gerada —, e o consumo que congela
  a previsão da abertura (`abertura-de-job/consumo.ts`) exclui a gerada.
  `vw_a_pagar` e `vw_fluxo_caixa` já filtravam `aprovada`/`pago`.
- **`recalcular_realizado_do_item`** passou a excluir `gerada` além de
  `cancelada`. O realizado da planilha é só o que chegou ao financeiro.
- **O trigger `pp_valida_saldo_do_item` foi removido** (autorização do
  Tiago, 02/09/2026): não há mais teto por PP no banco.
- **Enquanto `jobs.abertura_em_revisao` estiver ligada, nenhuma PP chega
  aqui** — o envio é recusado no servidor. O status do job segue
  `aberto`; o que encerra a revisão continua sendo salvar a abertura
  (decisão 030).

**Verificado ao vivo (03/09/2026):** PP gerada não apareceu em Contas a
Pagar nem no card de PPs do job; a enviada (PP-00020) entrou em avaliação
com `enviada_financeiro_por` preenchido; com `abertura_em_revisao` ligada
no JOB-0016 o servidor recusou o envio mesmo chamado direto pelo console.
Achado na verificação: a leitura de `contas-a-pagar/page.tsx` não filtrava
status e mostraria a gerada no chip "Todas" — ganhou `.neq("status",
"gerada")`.

---

## O resumo do cabeçalho mostra o resultado operacional (2026-09-04)

⚠️ **Decisão 047.** Os resumos ancorados à direita do título em
`/financeiro/jobs/[jobId]` e `/financeiro/projetos/[projetoId]` deixaram
de mostrar o **custo** planejado e realizado: cada linha traz agora o
**resultado operacional** daquele cenário, em R$, com verde/vermelho pelo
sinal. O `rentab. %` que já fechava a linha continua no lugar — os dois
são o mesmo fato em unidades diferentes.

Nada mudou aqui em código: as duas telas consomem
[`components/resumo-resultado.tsx`](components/resumo-resultado.tsx), o
mesmo componente da produção, e a mudança foi dentro dele. A conta segue
`calcularResultadoOperacional(valorJob, imposto, custo − bvLíquido)`,
BV incluso como sempre esteve (decisão 022) — nenhum número do financeiro
mudou de valor, mudou o que o cabeçalho escolhe mostrar.

O custo continua visível onde se audita a conta: card de Totais, planilha
e a linha `− Custo planejado` do painel de Resultado.

## ⚠️ Nota de 2026-09-04 — a previsão de custo passou a ser por item (decisão 052)

O Cronograma de desembolsos deixou de perder o planejado inteiro de um
item assim que a primeira PP dele é aprovada. Agora cada item pesa:

- **item em aberto** → planejado − PPs que viraram título (piso zero);
- **item marcado** como "todas as PPs geradas" → só as PPs que ainda não
  são título (gerada, em avaliação, rejeitada).

Quem marca é a produção, na Planilha Interna do job. PP continua virando
título só na aprovação (decisão 027) — o que mudou é o abatimento da
curva, nas CTEs `pps_do_item` e `abatimento_curva` da `vw_fluxo_caixa`.

O abatimento também passou a ler o planejado da **cópia do job**
(`jobs_itens_orcado`), não da versão aprovada: pela versão, a errata
mudava a planilha e o fluxo seguia com o número velho, e a linha vermelha
ficava fora da conta.

**Efeito no dado existente:** a previsão de custo de todos os jobs subiu
no dia da migration (R$ 1.810.880 → R$ 1.822.880 no total), porque o
planejado não gasto de itens com PP aprovada voltou para a curva até
alguém marcar os itens.

## ⚠️ Nota de 2026-09-07 — Abertura de Job ganhou a aba "Calendário de Jobs" (decisão 053)

Design: `Calendario de Jobs.dc.html`. Regra completa em
[053](../decisions/053-calendario-de-jobs.md).

A barra de abas de `/financeiro/abertura-de-job` passou de **duas para
três**: "Jobs aguardando abertura", "Visualizar Jobs" e, agora,
"Calendário de Jobs" (`?aba=calendario`). A aba nova é **sem badge** de
propósito — ela mostra o MESMO conjunto de "Visualizar Jobs", e repetir o
número faria pensar que são coisas diferentes.

São duas visões do mesmo conjunto:

- **Eventos no mês** — grade mensal marcada pela `jobs.data_evento`. Cada
  célula traz no canto **quantos jobs estão ativos naquele dia**, e o
  clique abre os eventos da data;
- **Jobs ativos numa data** — tudo que corre entre `data_inicio_prevista`
  e `data_fim_prevista`, com busca, filtro por regional e GP,
  agrupamento e ordenação. A linha abre `/financeiro/jobs/[id]`, como na
  aba ao lado.

### ⚠️ Todo job passou a ter data de evento

O backfill `20260907100001` gravou `data_evento = data_fim_prevista` nos
**24 jobs** que estavam sem ela (a coluna só virou obrigatória em
27/08/2026). Decisão do Tiago: é build de teste, e em produção todo job
chegará com a data de verdade.

**A data do backfill não se distingue de uma informada pela produção** —
mesma coluna, sem marca de procedência. Quem for ler `data_evento` em
outra tela (conferência, detalhe do job) precisa saber disso.

### ⚠️ A cor do calendário é o SERVIÇO, não a categoria

O design colore por categoria; no dado real a categoria é "Evento" em 20
dos 25 jobs e a grade sairia de uma cor só. A legenda usa
`orcamentos.servico_id` (Always On, Ativação, Fee, Interno), preenchido
em 24 dos 25. A coluna **Categoria** continua na tabela — mudou só o que
a cor separa. A cor sai da ordem alfabética dos serviços presentes, não
de coluna no banco.

### ⚠️ `JobAberto` cresceu, e o serviço não vem por embed

`dados-abertos.ts` passou a trazer `data_evento`,
`data_inicio_prevista`, `data_fim_prevista` e `servico_nome`.

O serviço mora no **orçamento**, e é cruzado em memória por
`servicoPorOrcamento` (`lib/data/servicos.ts`), dentro do `Promise.all`
que já existia. **Não** por embed aninhado: `orcamentos` tem duas FKs
para `categorias_dominio`, e embed ambíguo no PostgREST derruba a query
inteira — a aba "Visualizar Jobs" voltaria vazia, em silêncio, por causa
de uma coluna que nem é dela.

### ⚠️ A página do job passou a aceitar `?aba=`

`/financeiro/jobs/[jobId]` abria sempre em "Abertura do Job". Agora
`?aba=` escolhe entre as cinco (`abertura`, `info`, `planilha`, `fluxo`,
`chat`), com o padrão inalterado quando o parâmetro falta ou vem
desconhecido.

Quem manda `?aba=info` (08/09/2026):

* o **calendário**, no pop-up do dia e na tabela de jobs ativos;
* a aba **"Visualizar Jobs"**, nas duas arrumações — por projeto e por
  job.

Em ambas a pergunta é que job é aquele, não o registro da abertura.

A **visão agregada do projeto** (`/financeiro/projetos/[projetoId]`, a
tela do "Visão agregada →") manda **`?aba=planilha`**, e não `info`:
quem está lendo a planilha consolidada e abre um job quer a planilha
daquele job, não a ficha. Vale para os três links da tela — árvore de
jobs do cabeçalho, "ABRIR JOB →" de cada bloco e os jobs do card de
Totais.

Os dois últimos saem do `rotaDoJob` de `planilhas-do-projeto.tsx`, que
ganhou um `jobHrefSuffix` opcional. ⚠️ Esse componente é COMPARTILHADO
com a visão agregada da produção, que não passa o sufixo e segue em
`/jobs/[id]?from=jobs` — conferido no navegador.

Por fim, o box **"Jobs do projeto"** da ficha (os jobs irmãos) manda
`?aba=info`, pelo `jobLinkSuffix` que a ficha já tinha. Ele mora dentro
da ficha, e quem pula de um irmão para o outro está comparando os jobs do
projeto. ⚠️ A ficha também é compartilhada: a produção calcula o próprio
sufixo a partir do `?from=` e não foi tocada.

**O mapa completo dos destinos, para não se perder:**

| De onde se clica | Abre o job em |
|---|---|
| Calendário (pop-up do dia e jobs ativos) | Informações do Job |
| "Visualizar Jobs" (por projeto e por job) | Informações do Job |
| Ficha → box "Jobs do projeto" | Informações do Job |
| Visão agregada do projeto (3 links) | **Planilha Interna** |
| URL direta, sem `?aba=` | Abertura do Job |

O helper `abaDaUrl` mora em `app/(app)/financeiro/jobs/[jobId]/abas.ts`,
e não no `job-financeiro-tabs.tsx`, que é `"use client"`. Server
component não consegue chamar função comum importada de módulo client —
o Next troca os exports por referências e estoura `is not a function` em
tempo de execução, sem o `tsc` reclamar.

## ⚠️ Nota de 2026-09-07 — Serviço no job e rateio de competência (decisão 055)

Design: `Abertura de Job - Servico e Rateio de Competencia.dc.html`. Regra
completa em [055](../decisions/055-servico-no-job-e-rateio-de-competencia.md).
Migration `20260907230001_servico_no_job_e_rateio_de_competencia.sql`.

O formulário "Registro no financeiro" (fila e aba "Abertura do Job")
mudou de grade: **Nome · Projeto / Categoria · Serviço / Data de abertura
· Competência**, e um bloco **"Rateio entre competências"** de largura
inteira quando há mais de um trimestre.

### ⚠️ Serviço virou campo do job

`jobs.servico_id` (FK para `categorias_dominio`, escopo `projeto`).
Obrigatório na abertura, pré-preenchido pelo orçamento de origem,
trocável sem alterar o orçamento — o mesmo contrato da categoria.
`JobNaFila` ganhou `servico_id`, `servico_nome` (o do job, com o do
orçamento como fallback) e `servico_producao_nome` (o do orçamento,
fixo, mostrado em "Dados da produção"). Ficha, "Visualizar Jobs" e
Calendário leem o do job primeiro.

**`jobs` agora tem DUAS FKs para `categorias_dominio`.** Todo embed
`categoria:categorias_dominio(...)` a partir de `jobs` precisa de
`!categoria_id` — sem a dica a query inteira volta vazia, em silêncio.

### ⚠️ Competência virou rateio

Tabela `jobs_competencias` (trimestre, ano, percentual): de 1 a N linhas
somando 100%, regravadas inteiras a cada edição, como as previsões.
`jobs.competencia_trimestre` / `competencia_ano` **seguem gravadas com a
primeira competência** (a mais antiga) — o filtro "Ano", a ficha e o
aviso das previsões continuam funcionando; o filtro "Ano" passou a casar
com **qualquer ano do rateio** (`JobAberto.competencia_anos`).

Só percentual, sem valor: quem consumir (relatório por trimestre, DRE)
aplica sobre a base que lhe interessa. Nenhuma tela calcula valor por
competência nesta entrega.

O payload das duas actions trocou `competencia_trimestre` /
`competencia_ano` por `competencias: [{trimestre, ano, percentual}]` e
ganhou `servico_id`. A auditoria grava `competencia` como texto
(`"3T/2026 50% · 4T/2026 50%"`) e `competencias` com as linhas.

---

# Contas a Pagar — o chat de PPs do financeiro (2026-09-08)

Decisão registrada em `docs/decisions/058-chat-de-pps-na-caixa-de-entrada-do-financeiro.md`.

### ⚠️ A aba "Pedidos de Produção (PPs)" ganhou um chat, e ele é multi-job

O balão flutuante do canto inferior direito é o mesmo do job, mas abre
uma **caixa de entrada**: uma conversa por job que já mandou PP ao
financeiro (`pedidos_compra.status <> 'gerada'` — 12 dos 31 jobs em
08/09), com busca por código, nome do job, cliente e projeto. Clicar numa
linha abre o fio daquele job; a seta do cabeçalho volta.

O FAB só renderiza com a aba de PPs ativa — ele é `fixed`, e escondê-lo
por CSS o faria flutuar sobre Títulos e Cartão. Como a tela abre em
"Títulos a Pagar", **o aviso de mensagem nova vive no badge ao lado do
título da aba**: ícone de balão + nº de chats com mensagem não lida, ao
lado do badge vermelho de "PPs em avaliação", que continua onde estava.

**Os dois badges contam coisas diferentes, de propósito:** no financeiro
o número é de CHATS com mensagem não lida; dentro do job, onde existe um
fio só, continua sendo o de MENSAGENS.

### ⚠️ A área da mensagem passou a vir da tela, não do papel

`areaDoPapel()` **não existe mais**. Em lugar dela, `AREA_PRODUCAO` e
`AREA_FINANCEIRO` (`lib/types.ts`), fixados por quem chama:

| Tela | Área gravada | Gate |
|------|--------------|------|
| `/jobs/[jobId]` — abas PPs e Comunicação | `producao` | `chat.enviar` |
| `/financeiro/contas-a-pagar` — chat de PPs | `financeiro` | `chat.enviar_financeiro` |
| `/financeiro/jobs/[jobId]` — aba Comunicação | `financeiro` | `chat.enviar_financeiro` |

`enviarMensagem` (Comunicação) ganhou um terceiro argumento `origem`, com
default `producao`. Ele **não é confiança no cliente**: cada origem
revalida o papel contra o gate do seu lado.

O papel `financeiro` passou a escrever — mas só pelo lado dele. Dentro do
módulo Jobs ele continua sem campo de escrita.

**As 5 mensagens anteriores a 08/09/2026 estão todas com
`area = 'financeiro'`**, inclusive as escritas pelo Jobs e a automática de
reabertura de item. Não foram corrigidas: sobrescrever valor existente é
mudança destrutiva. Quem for corrigir, faça migration própria.

### Carregamento (e por que não é `revalidatePath`)

- **Lista:** RPC `chat_pps_conversas(tenant)` (uma linha por job) + um
  `select` dos nomes dos jobs, ambos dentro do `Promise.all` que a página
  já tinha.
- **Fio:** sob demanda, ao abrir a conversa (`abrirThreadPPs`).
- **Nenhuma action do chat revalida a rota.** Recarregar PPs, títulos,
  cartões e recorrências a cada mensagem seria absurdo nesta página.

O estado mora em `ChatPPsProvider`, que envolve `ContasPagarTabs` e fica
montado **independente da aba ativa** — senão o badge da aba só apareceria
depois de a pessoa já ter clicado nela.

### ⚠️ Duas armadilhas do Realtime, as duas silenciosas

Custaram a verificação desta entrega e vão pegar a próxima assinatura:

1. **`filter` não funciona em coluna de enum.** `filter: "escopo=eq.pps"`
   descartou 100% dos eventos sem erro nenhum. O canal do job escapa
   porque filtra por `job_id` (uuid) e confere o escopo no JS.
2. **Assinar no mesmo tick do mount abre o canal como `anon`** — o token
   chega ao Realtime de forma assíncrona, e o RLS de `jobs_mensagens`
   descarta tudo. Diagnóstico:
   `select claims_role from realtime.subscription` tem que dizer
   `authenticated`. Correção: `await supabase.auth.getSession()` +
   `realtime.setAuth(token)` **antes** do `.subscribe()`.

### Verificação (2026-09-08, navegador logado)

**Chat de PPs no financeiro:** badge da aba e do FAB, lista com as 12
conversas na ordem certa (3 com mensagem no topo, 9 só com PP abaixo),
busca sem acento achando pelo projeto, fio aberto com os cards de PP,
envio pelos dois lados, reordenação da lista, realtime chegando com o
drawer aberto e o badge caindo de 4 para 3 na leitura.

**Área por tela de origem, exercitada nos QUATRO pontos de escrita**, com
o mesmo usuário administrador, conferindo `jobs_mensagens.area` no banco
a cada envio:

| Onde | Rótulo no "Enviando como" | `area` gravada |
|------|---------------------------|----------------|
| `/financeiro/contas-a-pagar` — chat de PPs | Financeiro | `financeiro` ✅ |
| `/jobs/[jobId]` — aba PPs | Produção | `producao` ✅ |
| `/jobs/[jobId]` — aba Comunicação | Produção | `producao` ✅ |
| `/financeiro/jobs/[jobId]` — aba Comunicação | Financeiro | `financeiro` ✅ |

A **mensagem automática de reabertura de item** também foi exercitada de
verdade (JOB-0016, "Nova PP para este item" → confirmar → cancelar o
formulário): gravou `producao`. O item foi remarcado como "todas as PPs
geradas" logo depois — remarcar não escreve no chat — e nenhuma PP foi
gerada.

Rotas abertas: `/financeiro/contas-a-pagar`, `/jobs/[jobId]` (Informações,
Planilha Interna, PPs, Comunicação), `/financeiro/jobs/[jobId]` (Abertura
e Comunicação), `/admin/usuarios/permissoes`.

⚠️ **Console: o `Cannot read properties of null (reading 'useContext')`
em `updateDehydratedSuspenseComponent` é HMR, não a aplicação.** Ele
apareceu em `/financeiro/jobs/[jobId]` depois de várias navegações no
mesmo dev server e **não se reproduz em aba nova** — duas cargas limpas
seguidas só trouxeram o aviso da extensão Trancy do Chrome
(`Extra attributes from the server: trancy-version`), que não é do
código. Zero erro de aplicação.

⚠️ **Resíduos do teste** (o Tiago decidiu em 08/09 deixar todos no banco):
duas mensagens de PPs e duas de Comunicação escritas pela UI no JOB-0015,
uma automática de reabertura a mais no JOB-0016, e **três inseridas por
SQL** no JOB-0029, JOB-0006 e JOB-0013 para exercitar o realtime — estas
aparecem como se fossem do Antonio Pedreira e começam com "MENSAGEM DE
TESTE DO REALTIME".

---

## ⚠️ Nota de 2026-09-08 — a baixa registrada sai da linha nas três abas, e o subtipo ganha linha própria

Pedido do Tiago, olhando a aba "Títulos a Receber" e depois estendido a
Contas a Pagar e à aba Cartão. Duas coisas, e as duas são de leitura da
tela — nada de banco, nada de regra.

### A coluna Ação da linha recebida é só o olho

Sai da linha o bloco **"Conciliação · conta · centro de custo"**. Ele
ocupava a metade direita da tabela para repetir, em corpo 11, o que o
botão de olho já abre por inteiro. A coluna Ação encolheu de `160px`
para `110px` — a largura que "Dar baixa" pede — e o que sobrou volta
para "Cliente" e "Jobs cobertos".

`TituloRow.conta_nome` / `centro_nome` **continuam existindo**: agora
servem só de alimento para o `BaixaRegistradaDialog`.

### Centro de custo e subtipo em linhas separadas

O modal mostrava `Centro de custo: 01 · Geral (provisório)` — o
**código do tipo** colado no **nome do subtipo**. "Receita", que é o
nome do tipo, não aparecia em lugar nenhum, e quem lia entendia que o
centro de custo era "Geral (provisório)".

Agora são duas linhas:

| Campo | Conteúdo |
| --- | --- |
| Centro de custo | `01 · Receita` — código e nome do **tipo** |
| Subtipo | `Geral (provisório)` — só o nome, como no seletor da baixa |

`BaixaRegistradaAlvo` ganhou **`subtipoNome?: string | null`**. O `?`
sobrou de quando só Contas a Receber mandava o campo; **no mesmo dia
Títulos a Pagar e a aba Cartão passaram a mandar também**, então hoje as
três abas mostram as duas linhas. O opcional fica como porta para
qualquer chamador novo que ainda não separe o par.

O `detalheBaixa` de `contas-a-receber/page.tsx` passou a devolver
`{ conta, centro, subtipo }`, com `centro` = tipo e `subtipo` = nome do
subtipo (ou `null`, que a tela mostra como `—`).

### ⚠️ Contas a Pagar e a aba Cartão, no mesmo dia

O mesmo pedido, aplicado às outras duas abas.

**A linha paga perdeu o subtítulo.** Em Títulos a Pagar era
`Pago em X · conta · centro de custo`; na aba Cartão,
`Pago em X · conta`. As duas ficavam numa segunda linha embaixo da
descrição, e as duas saíram — o olho da linha paga abre o
`BaixaRegistradaDialog` com tudo, inclusive o `Pago em`, que é a única
informação que a tabela não mostra em coluna própria (a coluna
`DATA PGTO.` é a data **vigente** de pagamento, não a da baixa).

**Aqui não houve mudança de largura de coluna**, ao contrário de Contas
a Receber: o texto era uma segunda LINHA dentro da coluna Título, não
uma coluna à parte. As linhas pagas ficaram mais baixas, e nada mais
se mexeu.

**O `BaixaInfo` de `contas-a-pagar/page.tsx`** virou
`{ pago_em, conta, centro, subtipo, forma_pagamento, cartao_credito_id }`
e serve às **quatro** origens de uma vez (parcela de PP, conta avulsa,
parcela de desembolso e devolução de verba). A fatura de cartão paga
pelo banco monta o par à parte, no bloco do `pagoBanco`, e também
ganhou `subtipo_nome`.

⚠️ **As duas queries de baixa precisaram do `nome` do tipo.** Elas
traziam só `tipo:plano_contas_tipos(codigo)`, porque o código era tudo
que o par concatenado usava. Sem o `nome`, "Centro de custo" ficaria em
`04 · undefined`. Agora as duas pedem `(codigo, nome)` — a de
`lancamentos_financeiros` e a que vem embutida em `faturas_cartao`.

`TituloRow` (o tipo compartilhado por Títulos a Pagar e Cartão) ganhou
`subtipo_nome: string | null`. `conta_nome` e `centro_nome` continuam lá:
não aparecem mais na linha, só alimentam o modal.

## ⚠️ Nota de 2026-09-08 — a revisão da abertura e as fotos (decisão 059)

- **`jobs_aberturas`**: uma foto por registro confirmado — a abertura
  (nº 1) e cada revisão de errata ou edição livre. Imutável (sem
  update/delete). Backfill: os 25 jobs já abertos ganharam a foto nº 1
  reconstituída do estado do dia, marcada `reconstituida`.
- **O mural chama "Revisar abertura"** (desde 14/10/2026 o botão da fila
  diz só "Revisar"; ver a nota dessa data), e o formulário abre editável
  (modo `revisao` do `AberturaForm`), com a errata e a abertura anterior
  na faixa do topo e "Ver abertura anterior". Termina em "Registrar
  revisão de abertura" → confirmação → **volta para a fila**. A trava das
  parcelas consumidas continua a mesma da edição.
- **A aba "Abertura do Job" lista as fotos** com "Visualizar" cada uma
  (`historico-abertura.tsx`). "Editar registro" continua, e agora também
  gera foto ("Revisão N · edição do registro").
- **Bug corrigido:** a tela lia `custo_previsto_total` (gravado na
  abertura) em vez da planilha de hoje. Job aberto só com custo A que
  recebia uma linha B por errata ficava com "nenhum item de calha PP" e
  sem como montar a curva — o servidor exigia uma curva que a tela não
  deixava criar. Agora `custoPrevisto` vem de `planilha_desembolso`.
- **No cabeçalho da página**, em revisão, o selo "Somente leitura" dá
  lugar a "Revisão da abertura pendente".
- **Verificado ao vivo em 08/09/2026 no JOB-0008** ("Teste Orçamento",
  em revisão desde a errata que incluiu "Produtor" em B): custo previsto
  passou de R$ 0,00 para R$ 3.500,00 na tela, a curva apareceu e fechou,
  o recebimento fechou em R$ 8.927,55, a revisão foi registrada, a página
  voltou para a fila, o job saiu do mural, o fluxo de caixa mostra
  R$ 3.500 de custo e R$ 8.927,55 de recebimento, e a aba lista "Abertura
  (reconstituída)" e "Revisão 1 · errata" com as fotos abrindo. Uma
  edição livre em seguida virou "Revisão 2 · edição do registro".

## ⚠️ Nota de 2026-09-08 — as previsões se redistribuem inteiras (decisão 061)

A trava que congelava a parte da curva já consumida por PP emitida (e a
da previsão de recebimento já consumida por nota) **caiu**, nos dois
caminhos: revisão de errata e "Editar registro". Não há mais cadeado nas
linhas, o "Distribuir o saldo" voltou a ser "Distribuir", e
`lib/calculos/previsao-congelada.ts` foi apagado.

**O caso que derrubou:** JOB-0029. Uma PP de R$ 10.000 num item planejado
em R$ 8.000 consumia mais que a curva inteira → todas as linhas
congelavam, e a comparação da fatia congelada recusava até acrescentar a
data que a errata exigia. O job não tinha como sair da revisão.

O total continua fechando com o custo previsto e o faturamento previsto.
`consumoDasPrevisoes` sobrevive só no metadata da auditoria da edição;
a página do job no financeiro deixou de chamá-la (uma query a menos).

**Verificado ao vivo em 08/09/2026 no JOB-0029**, que estava preso: sem
cadeados, "Distribuir" fechou a curva em 2 × R$ 8.000 (R$ 16.000, o custo
depois da errata) e o recebimento em R$ 27.273,52, a revisão foi
registrada, o job saiu do mural e o fluxo de caixa passou a mostrar
R$ 16.000 de previsão de custo. A foto nº 2 (`revisao_errata`) ficou
gravada.

---

# A conta bancária paga qualquer empresa (2026-09-09)

Decisão em `docs/decisions/064-a-conta-bancaria-paga-qualquer-empresa.md`.

### ⚠️ Nada deve FILTRAR conta bancária por empresa numa tela de baixa

O dropdown "Conta que realizará o pagamento" listava só contas da empresa
do título. Isso era resíduo da trava revogada em 29/08/2026
(`20260829100001`) — o banco já aceitava qualquer conta, a interface é que
não deixava chegar até ele. Sintoma: conta recém-cadastrada não aparece
como opção, sem mensagem nenhuma.

Saiu de quatro pontos (`baixa-titulo-dialog`, `baixa-recebimento-dialog`,
`avulsa/[id]/page.tsx` e o código morto `baixa-avulsa-dialog` — este último
removido do repo ainda em 09/09, ver a nota no fim deste arquivo). A baixa
em lote de cartão já estava certa — a atualização de 29/08 tinha parado nela.

A empresa que vai para o lançamento continua sendo a do **documento**.

### ⚠️ E a empresa saiu do cadastro — mas cuidado com a RLS

O campo "Empresa *" saiu do formulário, a coluna saiu da listagem e o
schema parou de exigi-la. **A coluna FICA no banco**, nullable, a pedido
do Tiago: vestígio para o caso de a agência voltar a dividir contas por
empresa. Quem já tinha, manteve; a conta-espelho do cartão continua
herdando a do cartão pelo trigger.

A primeira tentativa disso **falhou no teste de gravação**, e o motivo
importa: `contas_bancarias_select` e `_modify` chamam
`can_access_empresa_regional(auth.uid(), empresa_id, null)`, que compara
`e.id = p_empresa_id`. Com nulo, os dois `exists` dão **false** — a conta
não nasce e some para todo mundo. Isso chegou no mesmo dia pela frente do
Antonio (`20260909000001..4_empresa_members`).

A correção foi **nas duas policies desta tabela**, aceitando
`empresa_id is null` como "conta de todo mundo do tenant".
`can_access_empresa_regional` NÃO foi tocada: ela serve **13 tabelas**
(jobs, orcamentos, projetos, faturamentos, cartoes_credito…), quase todas
da outra frente. Antes de mexer em qualquer coluna que essa função use,
leia `pg_policies` da tabela.

⚠️ **Outra armadilha do mesmo tipo:** a listagem do cadastro usava
`empresas!inner`. Mantido, faria toda conta nova — sem empresa — sumir da
lista **em silêncio**. Qualquer embed de `empresas` a partir de
`contas_bancarias` tem que ser opcional daqui em diante.

### Pendência

`uniq_conta_id_empresa` (UNIQUE em `id, empresa_id`) é órfã: sobrou da FK
composta que caiu em 28/08 e não garante nada, porque `id` já é a PK. Fica
para faxina própria — derrubar constraint é destrutivo.

### Verificação (2026-09-09, navegador logado)

Dropdown de baixa listando as **três** contas ativas, incluindo a sem
empresa (era uma só); cadastro sem o campo Empresa, conta criada e gravada
com `empresa_id = null`; listagem do cadastro com as três (o `!inner`
teria escondido a nova) e `/financeiro/cadastros` contando 4 ativas;
seletor de conta **dentro da abertura de job** com as três; `avulsa/[id]`
com id inexistente respondendo **404 limpo**. Console sem erro de
aplicação — só o aviso da extensão Trancy.

⚠️ **O seletor da abertura de job ficou incoerente e foi corrigido no
mesmo commit.** `listarContasBancarias` montava o detalhe da linha com a
EMPRESA da conta — o que deixava as contas antigas mostrando empresa e as
novas mostrando outra coisa. Agora o detalhe é sempre **nome da conta +
agência**, e o embed `empresa:empresas(...)` saiu da query.

**Não exercitadas, por falta de dado:** o dialog de Contas a Receber
(zero títulos a receber — criar um exige emitir faturamento) e o caminho
"bom" de `avulsa/[id]` (zero contas avulsas — criar uma exige lançar
título com rateio de regional). Nos dois a mudança foi a mesma remoção de
recorte por empresa, e não valia criar lançamento financeiro de teste no
banco da agência para prová-la.

A conta "ZZ Conta Sem Empresa (teste)", criada para provar a gravação, foi
**apagada** a pedido do Tiago depois do teste — as cinco FKs que apontam
para `contas_bancarias` são todas `ON DELETE RESTRICT` e nenhuma tinha
vínculo com ela. Sem resíduo.

---

## ⚠️ Nota de 2026-09-09 — o `baixa-avulsa-dialog` saiu do repo

`components/financeiro/baixa-avulsa-dialog.tsx` foi **removido**. Era código
morto desde 17/08/2026 e só continuava no repo carregando uma cópia da lógica
de baixa (dropdown de conta bancária + data de pagamento) — foi por isso que
ele entrou no caminho da correção do filtro por empresa, algumas linhas acima:
a regra revogada precisou ser tirada dele também, só para não ficar espalhada.
O `557ef9b`, horas depois, ainda gastou uma passada nele para tirar a prop
`empresaId` que sobrou sem uso — e já anunciava a remoção em separado. É esta.

**Por que estava morto.** Nasceu inline na tela "A pagar" (`64216b6`,
task015, 12/08), foi extraído para `components/financeiro/` no `7c7e550`
(12/08) e chegou a ter dois consumidores — `avulsas-list.tsx` e a aba A
Receber (`cc8e64c`, 13/08). Os dois morreram no mesmo dia, **17/08**: o
`5f86ac0` apagou o `avulsas-list.tsx` inteiro em favor de
`titulos-pagar-list.tsx` (baixa por parcela, usando `baixa-titulo-dialog` e
`baixa-registrada-dialog`), e o `ca833cc` reescreveu a lista de A Receber
para `baixa-registrada-dialog`. Não foi esquecimento — foi substituição nas
duas pontas, por componentes que fazem mais.

**Onde está a baixa avulsa de verdade:**
`app/(app)/financeiro/contas-a-pagar/avulsa/[id]/baixar-avulsa-modal.tsx`,
consumido por `acoes-client.tsx` e pela `page.tsx` da mesma pasta.

⚠️ **Cuidado com plano velho.** O
`docs/superpowers/plans/2026-08-13-contas-a-receber-faturamento.md` (Task 11)
e o spec correspondente ainda trazem trecho de código mandando importar
`BaixaAvulsaDialog`. Esse plano foi superado pela implementação do `ca833cc`,
que foi por outro caminho. Se alguém reabrir o plano, o import não existe
mais — os dois documentos ganharam aviso de obsolescência no lugar.

### Verificação (2026-09-09, navegador logado)

Conferido com dev server **do próprio worktree** (o da 3000 serve o
checkout principal e não enxergaria a remoção — cwd confirmado por `lsof`
no `next-server`). Todas as rotas compilaram e responderam **200**:
`/financeiro`, `/financeiro/contas-a-pagar` (abas Títulos a Pagar e
Cartão), `/financeiro/contas-a-receber` (abas Faturamento e Títulos a
Receber), `/financeiro/cadastros/contas-bancarias`, e `avulsa/[id]` com id
inexistente dando **404 limpo**.

O que a remoção precisava provar foi provado no caminho vivo: a **baixa de
título abriu** (`baixa-titulo-dialog`, o componente que substituiu o
removido), com o dropdown listando as duas contas ativas sem recorte por
empresa. Fechada em **Cancelar**, sem gravar nada no banco.

Console de aba nova: só o aviso do React DevTools e o `trancy-version` da
extensão. **Zero erro de aplicação.** `tsc --noEmit` limpo; ESLint 0 erros
(os 2 avisos de `aria` em `components/ui/` são pré-existentes).

⚠️ **`npm run lint` não roda de dentro do worktree** — quebra em
`Plugin "@next/next" was conflicted`, porque o worktree fica dentro do
checkout principal e o ESLint acha os dois `.eslintrc.json`. Falha igual em
arquivo intocado, não tem relação com a mudança. Para ter sinal:
`npx eslint --no-eslintrc -c .eslintrc.json --resolve-plugins-relative-to . --ext .ts,.tsx app components lib`.
A raiz seria `"root": true` no `.eslintrc.json`, que é arquivo
compartilhado — não mexi.

---

# ⚠️ ACHADO GRAVE — `regional_id NOT NULL` quebrou baixa, avulsa e faturamento (2026-09-09)

**Não é desta frente.** Veio da migration
`20260908170000_regional_id_not_null.sql` (08/09, outra frente), que
tornou `regional_id` NOT NULL em três tabelas partindo da premissa —
escrita no próprio cabeçalho dela — de que *"a UI cascata
empresa->regional exige regional em toda tela de criacao"*. Essa premissa
não se confirma no código de escrita: quem grava não manda a coluna.

Encontrado ao tentar criar um lançamento avulso para conferir a tela
`avulsa/[id]`. O formulário não acusa nada; o erro só aparece no log do
servidor.

### O que está quebrado — e o que NÃO está

Nenhuma função menciona `regional_id`. O que separa quem falha de quem
passa é se ela **insere** numa das três tabelas que ganharam o NOT NULL.

⚠️ **Levante isso com `regexp_matches`, não com `like`.** Duas versões
anteriores desta seção estavam erradas porque o filtro era
`like '%insert into public.lancamentos_financeiros%'` — com o prefixo de
schema. Metade das funções escreve `insert into lancamentos_financeiros`
sem o `public.`, e essas deram falso negativo. Detectar chamada em cadeia
por `like '%nome_da_funcao%'` também erra: casa com a própria assinatura
em `create function`. A consulta correta:

```sql
select p.proname,
  (select count(*) from regexp_matches(pg_get_functiondef(p.oid),
     'insert\s+into\s+(public\.)?lancamentos_financeiros', 'gi')) as ins_lancamentos,
  (select count(*) from regexp_matches(pg_get_functiondef(p.oid),
     'insert\s+into\s+(public\.)?contas_avulsas', 'gi'))          as ins_avulsas,
  (select count(*) from regexp_matches(pg_get_functiondef(p.oid),
     'insert\s+into\s+(public\.)?titulos_receber', 'gi'))         as ins_titulos
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f'
order by 1;
```

**FALHAM — insert direto em `lancamentos_financeiros`** (cada uma precisa
da coluna; consertar uma NÃO conserta as outras):

`dar_baixa_titulo` · `dar_baixa_titulo_com_plano` · `dar_baixa_pp` ·
`dar_baixa_pp_parcela` · `dar_baixa_avulsa` ·
`dar_baixa_avulsa_com_plano` · `dar_baixa_desembolso_parcela` ·
`dar_baixa_devolucao_verba` · `dar_baixa_fatura_cartao` (2 inserts) ·
`fechar_fatura_cartao` (3 inserts)

E os estornos, que também gravam lançamento:
`estornar_baixa_titulo` · `estornar_baixa_pp_parcela` ·
`estornar_baixa_avulsa` · `estornar_baixa_desembolso_parcela` ·
`estornar_baixa_devolucao_verba` · `estornar_baixa_fatura_cartao`

**FALHAM — em cadeia:** `dar_baixa_lote_cartao` não insere, mas chama
`dar_baixa_avulsa*` (confirmado procurando `perform|select|= nome(`, que
não casa com a assinatura).

**FALHAM — pelas outras duas tabelas:**

| Fluxo | Tabela | Evidência |
|---|---|---|
| Criar conta avulsa (`criarContaAvulsa`) | `contas_avulsas` | log: `[avulsa.criar] null value in column "regional_id" … violates not-null constraint` |
| Parcelar compra no cartão (`parcelar_compra_cartao`) | `contas_avulsas` (2 inserts) | levantamento acima |
| Emitir faturamento (`emitir_faturamento`) | `titulos_receber` | levantamento acima |

**NÃO estão quebrados** — não inserem em nenhuma das três:
`aprovar_pp` · `aprovar_pp_com_data` · `aprovar_desembolso_com_data` ·
`estornar_baixa_pp`

⚠️ **A distinção que importa para o dia a dia: APROVAR PP e APROVAR
DESEMBOLSO continuam funcionando; PAGAR, ESTORNAR e FECHAR FATURA não.**
Quem olhar a linha do tempo da PP vai ver ela acender até "Aprovada" e
travar no pagamento. (Recorte apontado pela sessão do módulo de Jobs, que
entregou essa linha do tempo, e que também pegou os dois erros de método
descritos acima.)

Nas três tabelas a coluna é `NOT NULL`, **sem default e sem trigger** que
a preencha — conferido em `information_schema` e `pg_trigger`. Falha por
construção.

`lancamentos_financeiros` está **vazia** (0 linhas), então não há como
saber pelo dado se a baixa já funcionou algum dia; a prova da avulsa é
empírica (o log acima), a das demais é por leitura do código.

### O que NÃO fazer

Não "consertar" pegando qualquer regional. De onde ela vem é decisão de
negócio e muda por fluxo:

- a conta avulsa tem **rateio** de várias regionais (`Total: 100%`) — qual
  vai para a coluna singular?
- a baixa nasce de um título que já tem empresa; a regional viria do job,
  do documento ou do rateio?
- o faturamento cobre N jobs, que podem ser de regionais diferentes.

A alternativa oposta — soltar o NOT NULL de volta — é igualmente uma
decisão da frente que o colocou.

### RESOLVIDO em 09/09/2026 — `regional_id` voltou a ser nullable

Migration `20260909180001_regional_id_volta_a_ser_nullable.sql`, decisão
do Tiago depois do levantamento abaixo.

**O que a investigação mostrou.** A coluna singular `regional_id` não é a
fonte da regional — é o **último fallback**. Quem estabelece a ordem é a
própria `vw_fluxo_caixa`:

```sql
FROM contas_avulsas_regionais r        -- 1) o rateio tem prioridade
UNION ALL
COALESCE(j.regional_id, a.regional_id) -- 2) job  3) coluna singular
COALESCE(j.regional_id, l.regional_id)
```

A UI *exige* regional, como a spec da Fase 2A dizia — mas grava no
**rateio** (`contas_avulsas_regionais`, N regionais com percentual) e no
**job**, não na coluna. Tornar obrigatório o terceiro item da precedência
inverteu a hierarquia.

**Por que o sanity check da Fase 2A não pegou.** Ele foi
`count(*) where regional_id is null` → 0 nas três tabelas. Retornou zero
mesmo: **as três estão vazias**. Contar nulos em tabela vazia sempre dá
zero. ⚠️ Quando a tabela está vazia, o check tem que ser sobre o CÓDIGO
DE ESCRITA, não sobre o dado.

**Por que não preenchemos a coluna.** Exigiria tocar 16 funções e 2
actions e, pior, inventar dado: qual é a "regional" de uma avulsa rateada
50% NE / 50% SP? Qualquer escolha grava uma meia-verdade que o DRE por
regional — o motivo de tudo isso existir — leria errado. A view já faz a
conta certa com o rateio.

**Verificação (09/09/2026).** `information_schema` confirma `YES` nas
três. Duas sondas em bloco `do $$ … raise exception $$` (insert + rollback
proposital, sem gravar nada) devolveram `SONDA_OK` em `contas_avulsas` e
em `lancamentos_financeiros` — os dois caminhos que destravam,
respectivamente, a criação de avulsa e a baixa de título. `titulos_receber`
não foi sondada porque exige um `faturamento_id` e não há faturamento no
banco; a alteração ali foi a mesma linha.

⚠️ **O objetivo da Fase 2A ficou EM ABERTO até 10/09/2026.** Esta
reversão não entregou a garantia de que todo lançamento tem regional — só
desfez a tentativa que não funcionou. O desenho certo veio no dia
seguinte, com o Tiago, e está na nota datada ao fim desta seção: a trava
não é por tabela de lançamento, é no JOB. Ver decisão 069.

⚠️ **Não conferido na tela.** O formulário de conta avulsa não pôde ser
exercitado pela automação: os combos de regional, job, fornecedor e
cliente são Popover do Radix (`aria-haspopup="dialog"`) e não abrem por
evento sintético nem por clique de `ref` de forma confiável. É limitação
do ferramental, não do sistema. **Vale um teste manual do Tiago:** criar
uma conta avulsa e dar baixa num título.

⚠️ **A trava certa: a regional do job é a fonte (2026-09-10).** Decisão do
Tiago, registrada em `docs/decisions/069-a-regional-do-job-e-a-fonte.md` e
aplicada pela migration `20260910210001_regional_do_job_e_a_fonte.sql`. A
regra cabe em duas linhas:

    origem em job  ->  a regional é a do job, 100%, sem divisão
    sem job        ->  destrincha em N regionais (rateio da despesa)

Com isso a garantia deixa de precisar de check por tabela de lançamento:
**`jobs.regional_id` virou NOT NULL**, e quem nasce de job herda uma
regional que não pode faltar. Três dos cinco caminhos de escrita já
faziam exatamente isso — a avulsa e a recorrente com job já forçavam
rateio único de 100% na regional do job, e recusavam job sem regional.

O que o levantamento anterior não tinha achado, e esta entrega corrigiu:

1. **A baixa de título entrava no DRE sem regional.** `dar_baixa_titulo`
   grava o lançamento sem `job_id` e sem `regional_id`; a view derivava o
   job certo pelo título → `faturamento_itens` (CTE `lancamento_job`) mas
   descartava isso na hora da regional, que vinha de `lancamento_rateio`,
   cego para a derivação. **Toda receita realizada** saía sem regional.
   Agora os dois se encontram em `COALESCE(jlj.regional_id, lr.regional_id)`.
2. **O rateio do desembolso era gravado e nunca lido.** A view usava a
   regional do JOB do desembolso e ignorava `desembolsos_regionais`.
   Agora lê, com fator — e precisava ler mesmo, porque o desembolso
   deixou de ter job.
3. **A edição do job deixava limpar a regional** (`lib/validations/jobs.ts`
   + a opção "Sem regional" no drawer). Era o caminho que quebraria o
   NOT NULL — corrigido no mesmo commit. Varridos todos os caminhos de
   escrita em `jobs` antes de aplicar: 1 insert e 11 updates.

**Desembolso não se vincula mais a job** — "tudo do job deverá ser lançado
pelo job". CHECK `desembolso_nao_tem_job`; o campo saiu do formulário, do
detalhe e da validação; a coluna ficou no banco porque removê-la é
destrutivo.

Segue em aberto, e é o próximo lote: **como** o rateio é preenchido em
desembolso, recorrência e avulsa sem job; despesa sem job e sem rateio
(sai com regional nula, e não há trigger de soma 100 em
`desembolsos_regionais`); pagamento de fatura de cartão; e título com
origem `avulso`. O de origem `bv` **tem** job por trás
(`itens_bv.job_item_orcado_id` → `jobs_itens_orcado.job_id`) e foi
resolvido no dia seguinte — ver a nota de 11/09 logo abaixo.

⚠️ **A conciliação divergia num caso.** Ela lê `lancamentos_financeiros`
direto, não a `vw_fluxo_caixa`: o job derivado da baixa de título não
aparece ali, e a linha saía sem regional. O rateio do desembolso já foi
incluído no embed, e a precedência já é a nova. **Corrigido em 15/09 — nota
abaixo.**

⚠️ **O BV entrou na regra (2026-09-11).** Migration
`20260911100001_bv_se_associa_ao_job.sql`, a pedido do Tiago — o resto da
lista acima segue para o próximo lote.

O BV (bonificação de veiculação — a comissão que a agência recebe do
FORNECEDOR de mídia) faturava como origem própria e parecia não ter job.
Tem: `itens_bv.job_item_orcado_id` → `jobs_itens_orcado.job_id`, caminho
que a `vw_faturamento_pendente` **já percorria**. A `vw_fluxo_caixa` não:
o CTE `fat_composicao` resolvia o job só para `origem_tipo = 'job'`, então
o **título de BV saía sem job e sem regional — e a baixa dele também**,
porque `lancamento_job` deriva o job do lançamento a partir desse CTE.

Resolvido pelo elo direto, igual à `vw_faturamento_pendente`, para as duas
views contarem a mesma história. Conferido nos 8 BVs do banco antes de
escrever: os 5 com cópia no job têm o elo preenchido e a rota alternativa
(pelo `item_versao_id`) devolve o MESMO job; os 3 sem elo não têm cópia no
job nenhuma — são BVs de orçamento, cujo job ainda não existe. E só BV
`confirmado` chega ao faturamento, o que exige job aberto.

De quebra, `fat_composicao` passou a agrupar por job também no BV — uma
nota que misture faturamento de job e BV agora reparte o título certo
entre os jobs; antes o pedaço do BV caía todo no grupo nulo.

⚠️ **Rateio conferido e reforço do desembolso no banco (2026-09-15).**
Conferido tipo por tipo, da gravação à `vw_fluxo_caixa`: avulsa,
recorrente e desembolso sem job **já dividiam certo** — pela regional
escolhida ou pelos percentuais — inclusive nas parcelas do cartão, no
estorno de compra, nas ocorrências da recorrente e no fechamento da fatura
(um lançamento por compra). O Tiago encerrou a tarefa. O pagamento da
fatura é um par de transferência entre contas, sem regional: no DRE fica
fora, não é rateado.

Reforço aplicado pela migration `20260915200001_reforco_rateio_desembolso.sql`:
soma 100% em `desembolsos_regionais` (espelho da avulsa) e **rateio
exigido na aprovação do desembolso**. Na criação não dá: a tela grava
desembolso, parcelas e divisão em três requisições separadas. O estorno
(`pago` → `aprovada`) passa livre. Sonda com rollback: os cinco casos
comportaram-se como esperado, sem resíduo. Detalhe na decisão 069,
revisão de 15/09.

Avulsa e recorrente ficaram, nesse momento, garantidas só pelo
formulário: nascem aprovadas e a edição trocava a divisão em duas
requisições. Resolvido no mesmo dia — nota abaixo.

⚠️ **Avulsa e recorrente sem job, rateio na criação e recorrência 30 dias
antes (2026-09-15).** Decisão 082. Três regras do Tiago:

1. **Avulsa e recorrente não têm job**, como o desembolso: "tudo do job
   deverá estar contabilizado em sua planilha". O campo saiu dos dois
   drawers, dos detalhes, das validações e das ações; CHECK no banco. A
   página de Contas a Pagar deixou de buscar até 500 jobs só para o drawer.
2. **O rateio é definido na criação.** Despesa e rateio passaram a ser
   gravados numa transação só (`criar_conta_avulsa`,
   `criar_conta_recorrente` e as duas `substituir_rateio_*`, todas
   SECURITY INVOKER), e só por isso o banco consegue exigir: constraint
   triggers adiados impedem despesa sem nenhuma linha de rateio no fim da
   transação. O estorno de compra no cartão também nasce com o rateio da
   compra na mesma transação — antes a cópia podia falhar e deixar o
   estorno sem regional.
3. **A recorrência vira título 30 dias antes do vencimento** (entre "só a
   próxima", "virada do mês" e "30 dias", com exemplo por frequência). A
   tela gera na hora ao criar, editar e reativar; a rotina das 6h cobre o
   resto. O que vem depois é **previsão na `vw_fluxo_caixa`**, calculada na
   leitura ("Recorrência prevista"). Editar a recorrência muda as
   previsões e não os títulos já criados. No cartão, a ocorrência grava
   `data_compra` com o dia da cobrança — senão cairia na fatura errada.

Quatro migrations, `20260915210001` a `210004`. A **`210003` (sem job +
trava) só foi aplicada depois do push**, porque com o código antigo no ar
ela recusaria toda criação de avulsa. A `210002` alterou a
`vw_fluxo_caixa` pelo método da `20260915150003` — parte da definição
viva e acrescenta um ramo —, porque outras frentes a redefinem com
frequência. A `210004` fechou permissões apontadas pelos advisors,
inclusive `gerar_ocorrencias_recorrentes` (a rotina de todos os tenants),
que estava executável por `authenticated` contra o que a `20260831160001`
registrou.

No fluxo de caixa o grupo "Só previsão (abertura do job)" virou "Só
previsão (jobs e recorrências)", porque deixou de ser só da abertura.

**Conferido.** Sonda com rollback em 14 casos (trava, job barrado,
mensal, quinzenal, anual, data de fim, cartão, recorrência sem rateio,
sessão exigida) e, no navegador logado, pelos fluxos reais: drawers sem
Job; avulsa criada com rateio; recorrência criada com o título de 25/09
aparecendo na hora; 12 previsões no fluxo; edição de valor mudando as
previsões e mantendo o título; build, tsc e lint limpos.

**Dado de teste que ficou**, todo na Empresa Teste, regional Teste:
`AV-00001` (avulsa, R$ 1), a recorrência "Teste 069 — recorrência sem job"
(**pausada**, para a rotina não gerar mais nada) e a ocorrência `AV-00002`
(R$ 2, 25/09). Apagar é decisão do Tiago.

⚠️ **A regional da baixa de título na Conciliação (2026-09-15).** O
lançamento da baixa não tem job nem regional na tabela — `dar_baixa_titulo`
grava os dois nulos, e o job é derivado da nota. A tela já resolvia esse job
pela view `vw_lancamento_origens`, que é como a coluna Job mostra o link ou
"Múltiplos"; faltava levar a regional junto. Agora a mesma leitura traz
`jobs.regional`, e a regra fecha:

- uma regional só nas origens → o nome aparece na coluna;
- mais de uma → a divisão, com o percentual que cada regional representa do
  valor recebido;
- job direto ou rateio próprio (avulsa, desembolso) continuam mandando antes.

Nada de consulta nova: a regional sai da leitura que a tela já fazia, e Job
e Regional passam a concordar por construção.

Junto veio a migration `20260915220001`: a `vw_lancamento_origens` resolvia
o job só para item de origem `job` — a mesma omissão que a `vw_fluxo_caixa`
tinha com o BV até 11/09. Agora resolve o BV pelo caminho
`itens_bv.job_item_orcado_id` → `jobs_itens_orcado.job_id`, e as duas views
devolvem os mesmos jobs, regionais e valores.

**Conferido.** Sonda com rollback: com um item de BV acrescentado à nota, as
duas views devolveram `JOB-0010 (NE) 1,00 | JOB-0029 (Teste) 0,50 |
JOB-0033 (Teste) 0,50`, iguais entre si. E na tela, com baixa real do título
de teste (NF TESTE-ESTEIRA, R$ 2, que cobre JOB-0029 e JOB-0033): o detalhe
do lançamento mostra **Regional: Teste** e "De onde vem este dinheiro" com
os dois jobs de R$ 1,00. Antes mostrava travessão. `tsc`, lint e build
limpos.

⚠️ **O título de teste ficou PAGO.** A baixa foi feita pela tela para
exercitar o caso; para voltar ao estado anterior, é estornar pela
Conciliação ou pela aba Títulos a Receber.

---

## Fechamento da frente de 09/09/2026 — varredura final

Conferência de todas as rotas que esta frente tocou no dia, no navegador
logado, depois da reversão do `regional_id`.

| Rota | Resultado |
|---|---|
| `/financeiro/cadastros/contas-bancarias` | sem coluna Empresa, as contas listadas |
| `/financeiro/cadastros` | texto novo do card, contagem certa |
| `/financeiro/contas-a-pagar` | 5 abas com badges; dropdown de baixa lista contas de **empresas diferentes** |
| `/financeiro/contas-a-pagar` → chat de PPs | 3 conversas — exatamente os 3 jobs com PP enviada |
| `/financeiro/abertura-de-job/[jobId]` | seletor de conta uniforme (nome da conta em todas as linhas) |
| `/financeiro/contas-a-receber` | renderiza |
| `/financeiro/jobs/[jobId]` → Comunicação | "Enviando como **Financeiro**" |

Banco conferido em quatro pontos: `contas_bancarias.empresa_id` nullable,
`regional_id` nullable nas três tabelas, as duas policies de
`contas_bancarias` tolerando `empresa_id is null`, e a RPC
`chat_pps_conversas` de pé. Build, lint (só os 2 avisos pré-existentes de
`combobox`) e os 34 testes de permissão passando.

### ⚠️ O banco foi limpo em algum momento de 09/09

De 31 jobs para **6**; `contas_avulsas`, `titulos_receber`,
`lancamentos_financeiros` e `contas_avulsas_regionais` **zeradas**.

Isso reinterpreta duas coisas registradas mais acima nesta mesma seção:

- As tabelas vazias **não** significam "esse fluxo nunca rodou" — significam
  "os dados foram limpos". A conclusão sobre o `regional_id` não muda (ela
  vinha da leitura do código, não da contagem), mas o argumento "não há
  como saber pelo dado se a baixa já funcionou" tem essa causa.
- Ids de job citados em notas anteriores (JOB-0015, JOB-0016) **não
  existem mais**. Uma rota que devolva 404 com esses ids não é regressão.

### ⚠️ Drift de migrations deixado pelo vai-e-volta do dia

O banco registra duas migrations que **não têm arquivo no repositório**:

| Version | Nome | O que era |
|---|---|---|
| `20260909190110` | `conta_bancaria_deixa_de_ter_empresa` | 1ª tentativa de soltar o NOT NULL de `empresa_id` |
| `20260909190701` | `conta_bancaria_volta_a_exigir_empresa` | a reversão dela, no mesmo dia |

**As duas se anulam**, e o `20260909130001` refaz o efeito de forma
definitiva — então rodar o repositório do zero produz o estado atual. É
drift de histórico, não de schema. Não foram apagadas do
`supabase_migrations` porque remover registro é destrutivo.

Os prefixos dos arquivos também não batem com as `version` do banco: o
MCP `apply_migration` gera a version pelo horário da aplicação, não pelo
nome do arquivo. Vale saber ao comparar as duas listas.

### ⚠️ 404 transitório no dev server

`/financeiro/contas-a-pagar` devolveu 404 uma vez, depois de várias
navegações client-side seguidas na mesma aba. **Não reproduz em aba
nova** — carregou com as 5 abas e os badges. Mesmo padrão do
`useContext` de 08/09: é o dev server, não a aplicação. Aba nova é quem
decide.

### ✅ Fluxo completo exercitado na tela — e a correção de um diagnóstico meu

Eu havia registrado que os combos Popover do Radix eram "intestáveis por
automação". **Estava errado, e o erro custou várias tentativas.**

A sessão do módulo de Jobs desconfiou do diagnóstico com o argumento
certo: "funcionou duas vezes e depois parou" é assinatura de **hidratação
degradando**, não de componente resistente — e recomendou repetir com um
**controle na mesma bateria**. Refiz assim, e a verdade era outra:

1. **Controle 1** — aba de PPs (`<button onClick>` React) respondeu a
   `.click()` simples → a página ESTAVA hidratada.
2. **Controle 2** — botão "Lançamento Avulso" → drawer abriu com
   `.click()`.
3. **Controle 3** — "Adicionar regional" → **não** criou a linha. Não por
   hidratação: **é a cascata da Fase 2A**. Sem empresa escolhida, não há
   regional para listar.
4. Escolhida a empresa primeiro, `Adicionar regional` funcionou e o
   Popover de regional **abriu com `.click()` simples**
   (`aria-expanded=true`, `[data-radix-popper-content-wrapper]` presente).

⚠️ **A receita não é sobre o Radix.** Um `.click()` sintético comum basta
para Select e Popover; `PointerEvent` completo, clique por `ref` e
focus+Enter não são necessários. Para inputs controlados, o setter nativo
(`Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set`)
+ `new Event('input',{bubbles:true})`; e `new FocusEvent('focusout')` para
disparar `onBlur`, que ignora `new Event('blur')`.

⚠️ **O MESMO componente falhou por DUAS causas diferentes, no mesmo dia,
em duas frentes.** Vale registrar as duas porque o sintoma é idêntico:

| Caso | Causa | Sinal |
|---|---|---|
| Combo de regional (conta avulsa) | **pré-condição do campo** — a cascata da Fase 2A: sem empresa escolhida não há regional para listar | o resto da tela responde normalmente |
| Combobox de banco (form de fornecedor, outra frente) | **ambiente** — página não hidratada, `.next` corrompido por build sobre o dev server | nada na tela responde, nem um `onClick` trivial |

⚠️ **O controle é o que separa as duas.** Antes de culpar o componente,
acione na MESMA bateria um `<button onClick>` trivial da mesma tela (uma
aba, um toggle):

- **controle cai junto** → é o ambiente (limpe o `.next`, suba dev server
  novo, e não builde sobre ele — ver a nota de sessões paralelas);
- **controle passa e o combo não** → é pré-condição do próprio campo;
  procure de qual outro campo ele depende.

**O que o fluxo completo provou** (09/09/2026, tela, ponta a ponta):

| Passo | Resultado |
|---|---|
| Criar conta avulsa `AV-00001` (R$ 1, Empresa Teste, regional Teste 100%) | criada — `regional_id = null`, 1 linha de rateio |
| Abrir `avulsa/[id]` | carrega |
| Dropdown de conta na baixa | lista **as duas contas, de empresas diferentes** |
| Dar baixa com a "Conta Teste" (Empresa Teste) | `status = baixada`, `pago_em` gravado |
| Lançamento financeiro gerado | 1 linha, `origem = avulsa_baixa`, `regional_id = null`, empresa do **documento** |

Ou seja: a reversão do `regional_id` destravou a criação **e** a baixa, e
a correção do filtro por empresa vale nas duas telas. O lançamento nasceu
com a empresa do documento e a conta de pagamento de outra empresa — que
é exatamente a regra de 29/08.

A avulsa `AV-00001` e o lançamento dela eram dado de teste (R$ 1, Empresa
Teste) e foram **apagados em 10/09/2026** — ver "Resíduo removido", no fim
deste documento.

## ⚠️ Nota de 2026-09-09 — a PP passou a guardar os dados de pagamento (decisão 067)

**Nada no financeiro mudou hoje. Esta nota é o aviso de uma ponta solta
que sobra para este módulo.**

O campo de fornecedor da PP ganhou um lápis que abre o cadastro daquele
fornecedor (decisão
[067](../decisions/067-o-campo-de-fornecedor-busca-limpa-e-edita.md)).
Quem gera a PP passou a poder trocar banco, agência, conta e PIX de alguém
que já tem PP esperando pagamento aqui.

Para isso não virar pagamento na conta errada, a PP agora **fotografa** os
nove campos de pagamento: colunas `fornecedor_banco_codigo`,
`fornecedor_banco_nome`, `fornecedor_agencia`, `fornecedor_agencia_dv`,
`fornecedor_conta`, `fornecedor_conta_dv`, `fornecedor_tipo_conta`,
`fornecedor_pix_tipo`, `fornecedor_pix_chave` e
`dados_pagamento_congelados_em`, em `pedidos_compra` (migration
`20260909210001`, aditiva, com backfill das 16 PPs que já estavam aqui).
A foto sai junto do PDF, e enviada a PP nada mais a re-tira.

**Por que isso é seguro hoje:** este módulo nunca leu os dados bancários
do fornecedor — todas as consultas daqui pedem `id, nome, razao_social`.
Quem paga lê o **PDF da PP**, que já é uma foto congelada. A regra
continua valendo sem nenhuma mudança de código aqui.

**O que falta, quando esta frente quiser:** mostrar o **asterisco** ao
lado do título a pagar quando o cadastro do fornecedor mudou depois que a
PP tirou a foto. O cálculo já existe e é uma função pura —
`cadastroMudouDepoisDaFoto` em `lib/data/foto-pagamento-da-pp.ts`, que
recebe a linha da PP e os nove campos do cadastro atual (a constante
`COLUNAS_DE_PAGAMENTO` é o `select` pronto). `lerFoto` converte a foto
para o formato que uma tela de pagamento espera, caso o financeiro passe a
exibir a conta na própria tela em vez de só no PDF.

Não fiz aqui de propósito: `app/(app)/financeiro/**` é de outra frente e
está em obra — a regra de `CLAUDE.local.md` é combinar antes de escrever
por cima.

### ✅ FEITO em 2026-09-10 — o asterisco entrou nas duas telas do financeiro

Aprovado pelo Tiago. Onde acende:

| Tela | Onde |
|---|---|
| **Pedidos de Produção (PPs)** | ao lado do fornecedor. É aqui que mais importa: **aprovar é o passo em que ainda dá tempo de conferir a conta antes de o dinheiro sair** |
| **Títulos a Pagar** | ao lado do fornecedor, em cada parcela da PP |

Mesmo visual do lado do Job: `*` âmbar, `cursor-help`, `aria-label`, e um
tooltip que diz que a PP continua valendo pela foto e que o cadastro novo
vale para as próximas.

**Como foi ligado:** a consulta de PP passou a pedir as dez colunas da
foto; a de fornecedores, `COLUNAS_DE_PAGAMENTO`. O cálculo roda no
`page.tsx` (servidor) com `cadastroMudouDepoisDaFoto`, e só o booleano
`cadastro_do_fornecedor_mudou` chega ao cliente — conferido no HTML
renderizado: **zero ocorrências** de `banco_codigo`, `pix_chave`,
`agencia_dv`, `conta_dv` ou `tipo_conta`. Dado bancário não atravessa a
fronteira para desenhar um `*`.

O filtro de status e o caso "sem foto" **não são repetidos aqui** — a
função já devolve `false` para PP sem `dados_pagamento_congelados_em`
(verba de produção, ou anterior à 067) e para status fora de
`em_avaliacao`/`aprovada`/`pago`.

⚠️ **`cadastro_do_fornecedor_mudou` é obrigatório nos dois tipos, e as
quatro origens sem foto mandam `false` explícito.** Nasceu opcional em
`TituloRow`, o que parecia defensável (só `pp` preenche) e era o contrário
do que devia: **opcional desliga a própria proteção**. Um produtor que
esquecesse o campo devolveria `undefined` em silêncio, `undefined && …`
não pinta nada, e o asterisco sumiria com `tsc` limpo — o mesmo alçapão
que o `.map` já tinha aberto uma vez neste campo. Como obrigatório, o
compilador aponta as cinco origens de `titulos.push` uma a uma.

**Verificação (10/09/2026, ciclo completo).** Troquei a agência da PRIME
de `0001` para `9999` no cadastro e recarreguei: o asterisco acendeu nas
**11 parcelas da PP-00011** e na linha dela na aba de PPs, e **não**
acendeu em nenhuma das outras 14 linhas nem nas PPs de outros
fornecedores. Restaurei o cadastro para `0001` e o asterisco **apagou**.
Console sem erro de aplicação; build, lint e os 34 testes de permissão
passando.

Refeito depois de tornar o campo obrigatório, com o filtro "Todos" para
alcançar origem não-PP: 11 asteriscos, **todos** em parcelas da PP-00011;
o título de origem AVULSO na mesma lista **não** acendeu. Zero vazamento
de `banco_codigo`/`pix_chave`/`agencia_dv`/`conta_dv` no HTML.

## ⚠️ Nota de 2026-09-10 — o campo de fornecedor novo entrou em três telas daqui

Decisão [067](../decisions/067-o-campo-de-fornecedor-busca-limpa-e-edita.md),
parte 5, a pedido do Tiago. Mudou o **campo de fornecedor** de:

- `conta-avulsa-drawer.tsx` (Contas a Pagar → Títulos e Cartão, e `avulsa/[id]`)
- `conta-recorrente-drawer.tsx` (Contas a Pagar → Recorrências, e `recorrente/[id]`)
- `desembolso-drawer.tsx` (Desembolsos)

Nada de título, baixa, rateio, empresa ou plano de contas foi tocado.

O campo agora **busca por nome OU documento**, tem **✕ para zerar** e um
botão ao lado que é **"+"** com o campo vazio e **lápis** com alguém
escolhido — o mesmo da PP. O bloco inteiro é
`app/(app)/fornecedores/campo-fornecedor.tsx`: **tela nova usa o
componente, não copia o bloco.**

Três coisas para saber ao mexer nesses arquivos:

1. **O ✕ substituiu a opção "Nenhum"** da lista. O fornecedor continua
   opcional; o que mudou é como se volta ao vazio. `null` no componente,
   `"__none__"` no estado do drawer — a conversão está no call site.
2. **`cpf_cnpj` precisa estar declarado em CADA fronteira de prop.** Seis
   componentes intermediários diziam `Array<{ id, nome }>`; o dado
   atravessa em tempo de execução, mas some do tipo, e o próximo `.map` o
   descartaria de vez com `tsc` limpo — a mesma armadilha do asterisco.
3. **`id="fornecedor_id"` era duplicado** entre os drawers de avulsa e
   recorrência, que ficam montados ao mesmo tempo: o `<Label htmlFor>` de
   um apontava para o campo do outro. Viraram `avulsa-fornecedor` e
   `recorrente-fornecedor`. **Os campos de cliente e job da mesma tela têm
   o mesmo problema e continuam como estavam** — não estavam no escopo.

Contas a Receber ficou de fora de propósito: o campo de `faturar-drawer` é
`disabled` e só exibe o fornecedor do BV.

---

## ⚠️ Nota de 2026-09-10 — os `id` dos drawers de Contas a Pagar viraram únicos

A tela de Contas a Pagar monta o drawer de **conta avulsa** e o de **conta
recorrente** ao mesmo tempo. Os dois usavam os mesmos `id` de campo, e
`id` repetido é HTML inválido: `getElementById` e `<Label htmlFor>` pegam
sempre o **primeiro** do documento — o da avulsa, renderizada antes. Todo
rótulo do drawer de recorrência apontava para o campo da avulsa.

A sessão do módulo de Jobs topou com isso testando o campo de fornecedor
novo (decisão 067): um teste dela "falhou" e parecia bug no `contexto` da
recorrência, quando era o `getElementById` pegando o drawer errado. Ela
corrigiu o par do fornecedor no `037a8b1` e deixou o resto anotado. A
varredura completa achou **sete**, não dois:

`cliente_id` · `descricao` · `empresa_id` · `job_id` ·
`plano_conta_subtipo_id` · `plano_conta_tipo_id` · `valor`

Todos passaram a ser prefixados por drawer, no padrão que ela já tinha
usado: `avulsa-empresa`, `recorrente-valor`, e assim por diante.

⚠️ **O que isso NÃO era.** Registrado porque eu mesmo errei ao descrever:
o `empresa_id` duplicado **não corrompia a cascata empresa→regional**.
Foco não dispara `onValueChange` — a cascata só roda quando o VALOR muda,
e o valor vem do estado React, não do DOM. O defeito era de
`<Label htmlFor>`, leitor de tela e automação; nunca de dado. (A correção
veio da sessão de Jobs, antes de eu commitar.)

Nenhum `getElementById` do repositório usava os nomes antigos, e o payload
dos dois drawers é montado do estado React — por isso a renomeação é
inerte para gravação.

**Verificação (10/09/2026).** Com cada drawer aberto: zero `id` duplicado
no documento, zero `id` antigo, e os **8 rótulos de cada drawer apontando
para um campo do próprio drawer**.

### Ponta solta encontrada de passagem — um `<Label>` órfão

`conta-recorrente-drawer.tsx:893` tem `<Label htmlFor="data_fim">`
apontando para um id que **não existe**: o `DatePicker` recebe
`name="data_fim"`, e `components/ui/date-picker.tsx` só aceita `name`, não
`id`. É o único órfão dos dois drawers.

Não consertei: o conserto certo é o `DatePicker` passar a aceitar `id`, e
ele é componente compartilhado por todo o sistema — escopo maior do que a
renomeação aprovada. Fica anotado.

## ⚠️ Nota de 2026-09-10 — resíduo de teste removido do banco

A avulsa `AV-00001` e o lançamento dela foram **apagados** em 10/09/2026, a
pedido do Tiago. Ordem obrigatória, ditada pelas FKs: **lançamento
primeiro** (`lancamentos_financeiros.conta_avulsa_id` é `ON DELETE
RESTRICT`), depois a avulsa — o rateio, os anexos e o histórico caem por
`CASCADE`. Conferidas antes as sete dependências possíveis (parcela filha,
estorno de avulsa, estorno de lançamento, devolução de verba, título a
receber, anexo, histórico): todas zeradas. As quatro tabelas ficaram em
zero linhas e nada mais foi tocado. **Sem resíduo.**

## ⚠️ Nota de 2026-09-10 — a conferência de documentos volta a receber clique, e os anexos ganham número

Duas coisas na **"Visualizar documentos"** da aba Pedidos de Produção
(`documentos-pp-overlay.tsx`), a tela que põe o PDF da PP e o documento do
fornecedor lado a lado para o financeiro aprovar.

### 1. O "Fechar" não fechava — e nada ali clicava

O botão existia, estava desenhado, e não fazia nada. Tampouco os botões de
anexo ou o "Aprovar"/"Rejeitar" do rodapé daquela tela. O único jeito de
sair era acertar um ponto sem botão nenhum — que era o overlay do drawer
por baixo, e fechava a **PP inteira**.

**Causa.** A conferência era uma `<div class="fixed inset-0 z-[75]">` solta
na árvore da página, aberta por cima do drawer da PP. Drawer é modal do
Radix, e modal do Radix escreve `pointer-events: none` no `<body>`,
devolvendo `auto` só para o layer dele. Tudo que fica fora do portal vira
desenho. Medido no navegador antes da correção: `pointer-events: none`
computado no botão "Fechar", e `elementFromPoint` no centro dele devolvendo
o overlay do drawer — o clique atravessava a conferência e ia parar no que
estava atrás.

**Correção.** A conferência passou a ser montada pelo `FullscreenContent`,
primitivo novo em `components/ui/dialog.tsx`: `DialogPortal` do Radix +
conteúdo em tela cheia, sem `DialogOverlay` próprio (o conteúdo já pinta o
fundo; o overlay do Radix só somaria escuro sobre escuro). Com isso a
camada entra na pilha de layers — fica clicável, o ESC fecha só ela, e o
confirm de "Rejeitar", que monta depois, aparece por cima. O `z-50` é o
mesmo dos outros diálogos **de propósito**: quem ordena é a pilha, e subir
o `z` aqui esconderia justamente esse confirm.

O `window.addEventListener("keydown")` que a tela tinha para o ESC saiu: era
ele que, junto com o handler do Radix, fechava a conferência **e** o drawer
na mesma tecla.

⚠️ **Detalhe que não é decorativo.** O `FullscreenContent` entra com fade e
sai sem animação nenhuma. O Radix só desmonta conteúdo animado quando chega
o `animationend`, e navegador que não anima (aba em segundo plano, por
exemplo) nunca manda esse evento. Num diálogo comum isso deixaria um cartão
esquecido na tela; aqui deixaria uma **cortina opaca por cima do sistema
inteiro**. Reproduzido em aba oculta durante a verificação, com o nó preso
em `data-state="closed"`. O fade de saída não paga esse risco.

### 2. Os botões numerados dos anexos voltaram a funcionar

Eles já existiam a partir do segundo anexo, mas não clicavam (mesmo
defeito acima). O que mudou:

- **continuam aparecendo só quando há mais de um anexo** — chegaram a
  aparecer desde o primeiro, e o Tiago preferiu o comportamento antigo:
  com um anexo só, o nome dele na legenda já diz tudo (10/09/2026);
- **seguem a ordem de anexação**: `page.tsx` passou a ordenar por
  `created_at`, como já fazia com as parcelas e pelo mesmo motivo (o embed
  do PostgREST não garante ordem). O `created_at` fica no servidor: a tela
  usa a ordem, não a data;
- cada botão tem o **nome do arquivo** no `title`, e `aria-pressed` marca o
  que está aberto;
- o **olho** da lista de anexos do drawer abre a conferência já **naquele**
  anexo (`anexoInicial`), em vez de sempre no primeiro.

Trocar de anexo deixou de recarregar o PDF da PP: os dois lados têm effect
próprio, e o do anexo depende do **id**, não do objeto. Antes, clicar num
número refazia a URL assinada do pedido também — perdendo rolagem e zoom
justamente do documento contra o qual se está comparando.

**Verificação (10/09/2026).** Fluxo real em `/financeiro/contas-a-pagar`,
PP-00041, e uma rota de preview temporária (apagada) para o caso de vários
anexos, que não existe no banco hoje — nenhuma PP tem mais de um. Com
clique de mouse real: os eventos chegam ao botão (`pointerdown` →
`click`), o anexo troca, o PDF da esquerda não recarrega, o "Fechar" fecha
só a conferência e o drawer continua aberto e clicável. O confirm de
"Rejeitar" aberto dali aparece por cima e recebe foco. Console sem erro do
app. `tsc`, `next lint` e `npm run build` limpos.


## ⚠️ Nota de 2026-09-10 — a conferência ganhou tela cheia por documento, download e o visualizador sem miniaturas

Continuação da nota acima, no mesmo dia, depois que o Tiago usou a tela
corrigida. Tudo aqui é `documentos-pp-overlay.tsx` e o `FullscreenContent`.

### Clicar no documento não fecha mais nada

O relato era "qualquer clique nos documentos os fecha". Era o
`pointer-events: none` de novo: o clique atravessava o `<iframe>` e ia
parar no overlay do drawer, que descartava a PP. Corrigido pela camada,
mas a tela ficou **blindada por dentro** também: o `FullscreenContent`
cancela `onPointerDownOutside`, `onFocusOutside` e `onInteractOutside`.

O motivo é permanente, não defensivo à toa: **não existe "clicar fora"
numa camada que cobre a janela inteira**, então todo dismiss por fora é
falso positivo. E há um candidato certo a produzi-lo — clique dentro de um
`<iframe>` acontece em OUTRO documento, o navegador tira o foco do nosso,
e o Radix pode ler isso como interação externa. Sai pelo "Fechar" e pelo
ESC, e por mais nada.

### Zoom, impressão e download

Esses três **são do visualizador do navegador**, dentro do iframe — nunca
estiveram quebrados por si: estavam inertes junto com o resto da camada.

⚠️ **Errata da primeira redação desta nota.** Escrevi aqui que "o `+` do
zoom levou o documento de 75% para 83%" depois da correção. **Não foi
isso.** O visualizador recalcula o zoom sozinho quando o painel muda de
largura, e foi o que eu li — eu tinha acabado de expandir e recolher o
painel. Repetido com o alvo medido, o `+` dentro do iframe não reagiu aos
cliques da automação: eles chegam ao `<iframe>` (o foco do documento passa
para ele, medido), mas não são roteados até o processo do visualizador.
O que **está** provado, com clique real: na aba inteira, onde o PDF é o
documento principal, o `+` levou o zoom de 100% para 110%. Dentro do
iframe, o que se prova é que nada nosso bloqueia — `pointer-events: auto`,
`elementFromPoint` devolvendo o próprio iframe, e o foco entrando nele.

O que o visualizador não dá, e agora está no cabeçalho de cada painel:

- **Ver só este documento** (`Maximize2`) — o painel ocupa a conferência
  inteira e o outro some. Os dois iframes seguem **montados**: esconder é
  por CSS, porque desmontar jogaria fora página, zoom e rolagem de quem só
  quis ampliar o documento do lado por um instante.
- **Baixar o arquivo** — com o nome que a produção enviou. Não é um
  `<a download href={urlAssinada}>`: `download` é ignorado quando o arquivo
  mora em outro domínio, e URL assinada do Storage sempre mora — o link
  abriria o PDF de novo por cima da conferência. Busca o arquivo e serve um
  `blob:` local. Testado nos dois painéis, inclusive com nome acentuado e
  com vírgula.
- **Abrir em outra aba** — o documento sozinho, na aba inteira.

### O visualizador abre sem a coluna de miniaturas

`#navpanes=0&pagemode=none` no endereço do documento. A coluna comia um
terço de um painel que já é metade da tela; quem quiser as miniaturas as
traz de volta pelo ☰ do visualizador.

⚠️ **A pegadinha que quase virou conclusão errada.** Trocar o `#` de um
`<iframe>` que já carregou **não reabre o visualizador** — o documento fica
exatamente como estava. Testando assim, cheguei a registrar que "o Chrome
ignora os parâmetros de aparência", e cheguei a testar `<embed>` no lugar
do `<iframe>` atrás de uma saída que não era necessária. Recarregada a tela
inteira, o parâmetro funciona. **Para conferir parâmetro de PDF, recarregue
a página; nunca troque o `src` de um PDF já aberto.**

### Sobre trocar por um visualizador próprio (PDF.js)

O Tiago perguntou se não seria melhor. **Recomendação: não agora.** O
histórico de defeitos desta tela — clique que fecha, zoom que não responde,
botão inerte — **não tem nenhum caso causado pelo visualizador do
navegador**: todos foram da camada em volta. Trocar o visualizador teria
corrigido zero deles, ao custo de reimplementar zoom, paginação, busca,
seleção de texto, impressão e acessibilidade que hoje vêm prontos e
atualizados pelo navegador. A troca se justifica quando o pedido for
**alterar o documento ou o próprio ato de ler** — carimbar divergência
sobre a nota, sincronizar a rolagem dos dois documentos, comparar página a
página. Aí o visualizador nativo trava, e o PDF.js passa a valer o peso.

### Registro da verificação ao vivo (10/09/2026)

Bateria no Chrome do Tiago, em `/financeiro/contas-a-pagar` com a PP-00041
e numa rota de preview temporária (apagada) para o caso de três anexos,
que não existe no banco — nenhuma PP tem mais de um.

**Com entrada real (mouse ou teclado):**

- "Ver só este documento" e "Voltar ao lado a lado" — o painel vai a tela
  cheia e volta, com os dois iframes preservados;
- "Baixar o arquivo" nos dois painéis — os arquivos chegaram ao disco, com
  o nome original, inclusive o do anexo, que tem acento e vírgula;
- "Abrir em outra aba" — o PDF abriu sozinho numa aba, e ali o `+` do zoom
  levou de 100% para 110%;
- "Rejeitar" — o confirm abriu POR CIMA da conferência e recebeu o
  ponteiro; "Voltar" fechou só ele, com a conferência intacta;
- **clique dentro do documento** — o foco passa para o `<iframe>` e as duas
  camadas seguem abertas. Era exatamente o que descartava a PP antes;
- ESC — fecha só a conferência; o drawer fica aberto e volta a receber
  ponteiro;
- "Fechar" — com o foco no botão, `Enter` fechou só a conferência e
  devolveu o drawer clicável.

**Fora do alcance da automação:** os controles DENTRO do iframe (zoom,
girar, imprimir) e o clique de mouse no canto superior direito da janela,
que o zoom da janela de automação não alcançava. O que sustenta os
primeiros é o parágrafo da errata acima; o "Fechar" foi provado por
teclado, como está na lista.

**Sem efeito colateral:** a PP-00041 continuou `em_avaliacao`, sem
rejeição e com o `updated_at` do dia anterior — a bateria não escreveu
nada no banco. Console sem erro do app (o único é `trancy-version`, de uma
extensão do navegador). `tsc`, `next lint` e `npm run build` limpos.

## ⚠️ Nota de 2026-09-10 — a PP passou a nascer em Custo Operacional (decisão 068)

O centro de custo da PP só existia quando ela ia para o cartão. Fora disso
o campo ficava nulo e a tela de Títulos a Pagar mostrava "Custo
Operacional" por um `??` no servidor — bom para exibir, **inútil para
somar**, e o Tiago vai destrinchar a previsão de fluxo de caixa por centro
de custo.

Agora o carimbo é do banco: um trigger `before insert` põe o tipo `02` em
toda PP que nasce sem ele, porque `job_id` é `NOT NULL` e toda PP é custo
de job. As 26 PPs que estavam com o campo vazio foram preenchidas — o
backfill só tornou explícito o que a tela já exibia. **O subtipo continua
vazio de propósito**: quem escolhe é a baixa, onde o campo já vem com o
tipo pré-selecionado e aberto para revisão.

O `??` de `page.tsx` ficou como rede de segurança, com o comentário
atualizado para dizer que não é mais ele que decide. A PP do cartão não
mudou: lá a aprovação escolhe tipo e subtipo, e sobrescreve.

Detalhes, motivo do subtipo ficar de fora e o registro da verificação em
`docs/decisions/068-a-pp-nasce-em-custo-operacional.md`.

## ⚠️ Nota de 2026-09-10 — o "Aprovar" virou pop-up, e o formulário saiu do drawer

Primeira parte da reforma da aprovação da PP, desenhada com o Tiago em
10/09/2026 (as duas seguintes: a tela da PP com o dossiê à direita, e a
auditoria da aprovação).

### O defeito

O "Aprovar" da conferência lado a lado **não aprovava**. Ele chamava a
mesma função do drawer e, sem a data de pagamento, ela escrevia o aviso
DENTRO do drawer — que naquele momento estava atrás da tela cheia. O
clique funcionava; a resposta é que ficava escondida.

### O que mudou

O formulário (data de pagamento, forma, e os três campos do cartão) **saiu
do drawer** e virou `aprovar-pp-dialog.tsx`. Os dois botões — o do drawer e
o da conferência — abrem o mesmo pop-up, e o erro aparece nele, na camada
de quem clicou.

O botão passou a se chamar **"Seguir para a aprovação"**. O anterior
prometia aprovar e às vezes não aprovava; este diz o que faz.

**No pop-up só entra decisão.** Fornecedor, job, serviço e parcelas ficam
na tela de trás — repeti-los faria dele um segundo drawer, que é a
redundância que o Tiago apontou e que motivou o desenho todo. Do pedido
ficam código e valor, para ninguém aprovar a PP errada. Fora do cartão, uma
faixa informa que o centro de custo é Custo Operacional (decisão 068) e que
o subtipo é escolhido na baixa.

No drawer, no lugar do formulário, ficou uma linha dizendo onde a data
passou a ser escolhida — um drawer que perde campos sem explicar parece
defeito.

### ⚠️ A escala de `z` virou explícita (e a regra anterior estava errada)

Na entrega da manhã eu escrevi, aqui e em `docs/09-identidade-visual-ui.md`,
que bastava deixar tudo em `z-50` porque "quem ordena é a pilha de layers
do Radix". **Não ordena.** O React insere os portais na ordem da ÁRVORE,
não na ordem em que abrem: o pop-up entrou no DOM ANTES da tela cheia que
o abriu e, com o mesmo `z-50`, ficou **atrás do `<iframe>` do documento** —
visível, e sem receber clique. Medido no navegador, não deduzido.

A escala que passa a valer:

| Camada | `z` |
| --- | --- |
| Drawer e diálogos comuns | `z-50` |
| Tela cheia (`FullscreenContent`) | `z-[55]` |
| Diálogo aberto de dentro dela | `z-[60]`, véu junto |

`DialogContent` e `ConfirmDialog` ganharam `overlayClassName` /
`contentClassName` para isso: subir só o cartão deixaria o véu atrás, e o
diálogo flutuaria sobre uma tela que não escureceu.

### De passagem: HTML inválido no ConfirmDialog

O `DialogDescription` do Radix renderiza `<p>`, e metade das telas passa
`description` com `<p>` e `<div>` dentro — o React acusava erro de
hidratação no console a cada rejeição. Texto simples continua em `<p>`;
conteúdo montado agora vira `<div>` pelo `asChild`, sem mudar aparência nem
`aria-describedby`. Defeito pré-existente, corrigido porque aparecia no
fluxo desta entrega.

**Verificação (10/09/2026).** Pelos dois caminhos, no navegador: o pop-up
abre do drawer e da conferência; "Aprovar" sem data mostra o aviso NO
Pop-up (o drawer e a conferência ficam limpos); o pop-up fica em `z-60`
sobre a conferência em `z-55`, com o botão "Aprovar" acessível ao
`elementFromPoint`; o confirm de "Rejeitar" aberto da conferência também
sobe e recebe o ponteiro. Console sem aviso de hidratação depois da
correção. **A aprovação em si não foi executada**: a única PP em avaliação
no banco é de job real (IMC Stella Artois) e aprovar criaria títulos de
verdade — o caminho gravado é o mesmo `aprovarPPComData` de antes, que não
foi tocado. `tsc`, `next lint` e `npm run build` limpos.

## ⚠️ Nota de 2026-09-10 — a PP virou uma tela só: pedido, documento e dossiê

Segunda parte da reforma da aprovação. **O drawer da PP deixou de
existir**: clicar na linha em "Pedidos de Produção" abre direto a tela
cheia, com o pedido em PDF, o documento anexo e o dossiê da PP na coluna
da direita. Vale para QUALQUER status — ver o documento de uma PP paga é
pedido corriqueiro.

### Por que uma tela só

O desenho passou por três rodadas com o Tiago, e o que ele derrubou importa
tanto quanto o que ficou:

- **drawer + pop-up** (minha primeira proposta): o pop-up repetia
  fornecedor, valor e vencimento e virava um segundo drawer. *"Estou
  achando difícil justificar um drawer com informações presentes nas PPs e
  que apareceram novamente no pop-up."* A redundância mudava de lugar em
  vez de acabar;
- **obrigar a passar pela conferência** (minha segunda): obriga a ABRIR a
  tela, não a LER o documento. Trava que não trava, e atrapalha todo dia.

Com uma tela só não há o que duplicar, e a decisão acontece onde estão as
provas — antes o financeiro decidia numa tela e conferia em outra.

### O dossiê (`pp-dossie.tsx`)

Coluna de 310px à direita — o lado onde o painel de detalhe da PP sempre
morou, e onde a mão já procura. Traz o que o drawer trazia: estado
(cancelada/rejeitada/paga, com motivo), fornecedor ou responsável, **origem
no job** (job, projeto e cliente, com link), **serviço** e especificações,
valor, quantidade, vencimento original, parcelas, anexos, quem emitiu, e a
prestação de contas da verba de produção.

Duas coisas novas, pedidas pelo Tiago:

- **recolhe** para uma calha de 34px, e os dois documentos tomam o espaço
  (793px → 931px cada, medido). A calha guarda o rótulo e o caminho de
  volta;
- **abas Dados e Chat.** O fio do job — o mesmo do balão que já existe em
  Contas a Pagar, um por job — divide o espaço do dossiê em vez de pedir
  largura nova. A bolinha de não lidas fica na aba. O balão do canto
  continua onde estava; o chat só ganhou uma segunda porta, aberta na PP
  que motivou a conversa.

Expandir um documento esconde o dossiê junto: ali a tela inteira é do
documento.

### O que saiu do repositório

`pp-drawer-financeiro.tsx` e `documentos-pp-overlay.tsx` foram apagados. O
que eles faziam está em `pp-tela.tsx` (tela, documentos, ações) e
`pp-dossie.tsx` (a coluna). O `AprovarPPDialog` continua como estava.

**Verificação (10/09/2026).** No navegador, na lista real: clicar na linha
abre a tela em `z-[55]` com três painéis; o dossiê traz origem no job,
serviço, valor, quantidade, vencimento original, anexos e emissão; as abas
Dados/Chat alternam e o chat carrega o fio do job com os cards de PP;
recolher leva as colunas a `931px 931px 34px` e voltar devolve os 310px;
expandir o anexo deixa uma coluna de 1920px; o pop-up de aprovação abre em
`z-[60]` por cima; fechar volta à lista sem camada aberta. Console sem erro
do app. `tsc` e `next lint` limpos nos arquivos desta entrega.

⚠️ **O `npm run build` ficou de fora desta rodada, de propósito.** Outra
sessão está com um dev server na porta 3000 a partir deste mesmo working
tree, e rodar build sobre ele corrompe o `.next` — aconteceu hoje, e a
página ficou sem hidratar até o servidor se recuperar sozinho
([[build-quebra-dev-server]] vale para sessões paralelas também, não só
para a própria). O build entra no teste completo combinado com o Tiago.

## ⚠️ Nota de 2026-09-11 — a aprovação passou a registrar com QUAL documento (decisão 070)

Terceira e última parte da reforma da aprovação da PP.

Quem aprovou e quando já estavam gravados (`aprovada_por`, `aprovada_em`,
e o evento `pedido_compra.aprovada`). O que faltava era **com qual
documento** — e é isso que `pedidos_compra.anexos_na_aprovacao` passa a
guardar, lido ANTES do RPC de aprovação.

**O registro é menor do que eu vendi, e isso está registrado.** O Tiago
apontou que PP aprovada trava, e o código confirma: editar e reenviar só
aceitam `gerada` ou `rejeitada`. Sobram dois casos, ambos reais: provar
que uma PP foi aprovada **sem documento nenhum**, e cobrir o ciclo
desaprovar → reenviar com outro anexo → aprovar de novo.

Na tela, o dossiê ganhou a seção **Histórico**: emitida, enviada ao
financeiro, rejeitada, aprovada, paga e cancelada — cada uma com data e
pessoa — e, quando há aprovação, o quadro "Documentos na aprovação". Ele
distingue **três** coisas que não podem virar uma só: `null` (aprovada
antes do registro existir), `[]` (aprovada sem documento, em vermelho) e a
lista do que foi conferido. O antigo grupo "Emitida" saiu: virou a
primeira linha do histórico, para não dizer a mesma coisa duas vezes.

⚠️ **Sem backfill, de propósito.** Para as PPs aprovadas antes disso não
existe registro do que estava anexado naquele momento; preencher com a
lista atual seria fabricar uma prova. Pelo mesmo motivo não simulei os
estados `[]` e lista com um `UPDATE` numa PP real — eles nascem na
primeira aprovação nova, no teste completo.

**Verificação (11/09/2026).** Coluna e comentário conferidos pelo MCP. Na
PP-00011 (aprovada em 28/08), a tela mostra o histórico com as três linhas
e o texto "Não registrado" no quadro dos documentos; o rodapé não traz
botões de ação, porque ela não está em avaliação. `tsc` e `next lint`
limpos nos arquivos desta entrega. Detalhes e o tamanho honesto do
registro em `docs/decisions/070-a-pp-congela-os-documentos-da-aprovacao.md`.

## ⚠️ Nota de 2026-09-11 — o card de PP no chat esconde a descrição

O fio de PPs mostrava, em cada card, `código · serviço · fornecedor`. O
serviço é a parte longa — "Produtora de Campo em Recife no Job de Stella
Artois" — e na coluna de 310px do dossiê ele quebrava em várias linhas,
afastando as mensagens umas das outras e tornando o fio ilegível.

Agora o resumo é `código · fornecedor`, igual ao que os cards de estado
terminal (paga, rejeitada, cancelada) já usavam — a inconsistência era
só do card de emissão. **A descrição virou `detalhe` e aparece ao
expandir o card**, onde tem a largura toda e quebra à vontade. O resumo
também ganhou `line-clamp-2`, para nome de fornecedor comprido não
esticar o card fechado.

Vale para os DOIS lados do fio (o balão do financeiro e a aba de PPs do
job): é a mesma conversa, montada pelo mesmo `job-chat-pps.ts` e
desenhada pelo mesmo `components/chat/thread-pps.tsx`.

⚠️ **Segunda passada, no mesmo dia.** 138px ainda era muito: o Tiago pediu
que o card fechado mostrasse **só o ícone, o código da PP e o valor**.
Título, "Automático · data" e contraparte desceram também para a expansão,
e o código virou campo próprio (`codigo`) em vez de sair grudado no resumo.
O card fechado agora é **uma linha de 49px**; expandido vai a 212px com
tudo.

**E a coluna parou de encolher.** A raiz do dossiê não tinha `flex-1`:
com a aba Dados o conteúdo longo a esticava, mas ao abrir o Chat ela
desabava para o tamanho do "Carregando o fio…" — uma tirinha no canto,
que só crescia quando as mensagens chegavam. Agora ela tem a altura da
tela desde o primeiro quadro.

**Verificação (11/09/2026).** No dossiê da PP-00041: card fechado com
49px mostrando "PP-00030 · R$ 2.000,00"; expandido em 212px com "PP
emitida", data, fornecedor, descrição, prazo e quem emitiu. A coluna
mede 979px no instante em que o Chat abre (ainda em "Carregando o fio…")
e os mesmos 979px depois de carregado — igual aos painéis dos
documentos.

## ✅ Teste ponta a ponta da reforma da PP — 11/09/2026

Feito no `0-0001/26 · Projeto Teste`, JOB-0029, pelos fluxos reais da tela,
com a **Conta Teste** na baixa. Cobre as três entregas: o carimbo de Custo
Operacional (068), o pop-up de aprovação e a tela com dossiê, e a
auditoria dos documentos (070).

**O caminho, na ordem em que foi percorrido:**

1. **Anexo** — PP-00024 estava `gerada` e sem NF; o painel do item trazia
   "Anexe a NF antes de enviar" com o botão travado. Anexei um PDF pela
   tela, e o anexo gravou (437 bytes).
2. **Envio** — o botão destravou e a PP foi para `em avaliação`.
3. **A tela nova** — clicar na linha em Contas a Pagar abriu a tela cheia
   com os três painéis: pedido, o anexo recém-enviado (legenda
   `nota-fiscal-teste-001.pdf`) e o dossiê com origem no job e histórico.
4. **Aprovação pelo pop-up** — `z-[60]` sobre a tela, data 25/09/2026
   escolhida no calendário, aprovada.
5. **O que foi gravado:** status `aprovada`; tipo **02 · Custo
   Operacional** com **subtipo nulo**; parcela reagendada para 25/09; e
   `anexos_na_aprovacao` com `[{nome: "nota-fiscal-teste-001.pdf",
   tamanho_bytes: 437}]`.
6. **O histórico na tela** — "Emitida · Enviada ao financeiro · Aprovada",
   cada uma com data e pessoa, e o quadro "Documentos na aprovação"
   mostrando o arquivo conferido. Rodapé sem ações, porque a PP saiu da
   avaliação.
7. **Baixa** — o diálogo abriu com **"02 · Custo Operacional" já
   preenchido** e o subtipo em aberto, exatamente como a decisão 068
   previu. Escolhi Conta Teste, PIX e o subtipo 999.
8. **O lançamento:** PP `pago`, conta **Conta Teste**, forma `pix`, tipo
   `02`, subtipo `999`, R$ 4.000,00.

⚠️ **O que NÃO foi exercitado:** o estado `[]` de `anexos_na_aprovacao` —
"aprovada sem documento nenhum". Ele só nasce numa PP de verba de
produção, que é a única que envia sem NF; cheguei a montar uma no painel
do item e desisti no formulário, cancelando sem gerar (nenhuma PP órfã
ficou no banco). O caminho que grava é o mesmo que acabou de gravar a
lista — `(anexos ?? []).map(...)` devolve `[]` quando não há anexo —, mas
o ramo da tela que escreve "Aprovada sem nenhum documento anexado" segue
sem ter rodado com dado real.

`tsc`, `next lint` e `npm run build` limpos.

---

## ⚠️ Nota de 2026-09-14 — a esteira do faturamento reconhece a nota pelos itens (decisão 075)

Regra, evidências e as escolhas do Tiago na
[075](../decisions/075-a-esteira-reconhece-a-nota-pelos-itens.md). O
envio atômico e o card da home estão no `HANDOFF_JOBS.md`, nota de mesma
data.

### O que estava errado

`lib/data/faturamento-por-job.ts` achava a nota de um job por
`faturamentos.origem_id` — que fica **nulo em toda nota com mais de um
item** (017 §2). Job faturado em NF agrupada, em nota com saldo em save ou
em nota com duas parcelas dele continuava **Enviado** na lista de jobs do
financeiro. E um job em duas notas perdia uma delas (o mapa guardava uma
por job).

### O que mudou

| Arquivo | O quê |
|---|---|
| `lib/calculos/esteira-faturamento.ts` | `consolidarNotasDoJob`: parte do job somada, números "101 · 102", nota inteira decide a situação, recebido rateado |
| `lib/calculos/esteira-faturamento.test.ts` | 9 casos com os números do Projeto Teste |
| `lib/data/faturamento-por-job.ts` | lê `faturamento_itens` (tipos `job` e `save`, nota emitida) em vez de `faturamentos.origem_id` |

Quem lê: `/financeiro/abertura-de-job` › Visualizar Jobs (situação, coluna
Faturamento, "NF …", chips e totais de Liquidado/Inadimplente). A visão do
projeto importa só `STATUS_NA_LISTA` de `dados-abertos.ts` e não usa a
esteira.

### Conferido

NF agrupada simbólica **`TESTE-ESTEIRA`** (R$ 2,00: R$ 1,00 do JOB-0029 +
R$ 1,00 do JOB-0033) emitida pela aba Faturamento. Com o código antigo, os
dois jobs apareciam **ENVIADO**; com o novo, **FATURADO · R$ 1,00 · NF
TESTE-ESTEIRA** cada um. Console sem erro.

⚠️ **Essa NF e o título de R$ 2,00 ficam no banco** — não há cancelamento
na tela. O saldo dos dois jobs segue na aba Faturamento.

### Pendências registradas (não mexidas)

- Ainda casam nota e job por `origem_id`: `financeiro/jobs/[jobId]/page.tsx`
  (badge e prazo; `.maybeSingle()` **erra com duas notas**),
  `financeiro/jobs/[jobId]/fluxo-do-job.ts` (prazos) e
  `abertura-de-job/consumo.ts` (abatimento da previsão de recebimento).
  ⚠️ **Fechadas em 15/09/2026** — nota "as três leituras pendentes da 075",
  no fim deste arquivo.
- "NF agrupada só com jobs de um mesmo cliente" (017 §7) não é conferido
  nem em `emitirFaturamento` nem em `emitir_faturamento`. ⚠️ **Fechada no
  mesmo dia** — ver a nota da decisão 079, no fim deste arquivo.

## ⚠️ Nota de 2026-09-14 — PP urgente na aprovação e nos títulos, vencimento neutro no dossiê, e as janelas saem da curva (decisão 077)

### O que mudou

- **Lista de aprovação** (`pedidos-compra-list.tsx`): as urgentes em
  avaliação sobem para o topo, com faixa vermelha e a divisória "Demais
  PPs". A etiqueta "Urgente" aparece em avaliação e aprovada.
- **Tela da PP:** etiqueta no cabeçalho (`pp-tela.tsx`); no dossiê
  (`pp-dossie.tsx`), o bloco da justificativa abre a aba Dados, com quem
  marcou e quando. O "Vencimento original" perdeu o amarelo: cinza neutro,
  com o selo "✓ janela do dia 08/20" ou "fora das janelas".
- **Títulos a Pagar:** o título de PP urgente sobe para o topo dos a pagar,
  com a etiqueta e a justificativa embaixo da descrição, até ser pago.
- **Pop-up de aprovação:** não mudou — a data continua livre (pergunta 3a).
- **`abertura-de-job/curva.ts`:** as janelas de pagamento foram para
  `lib/calculos/janelas-pagamento.ts`; `curva.ts` reexporta os mesmos nomes
  e o comportamento é idêntico.

### Armadilhas

- `urgente` e `urgente_justificativa` são **obrigatórios** em `TituloRow`,
  pelo mesmo motivo do asterisco da decisão 067: toda origem que não é PP
  manda `false`/`null` explícito. As 5 montagens em `page.tsx` já mandam.
- `pedidos_compra` ganhou mais uma FK para `profiles` (`urgente_por`). Todo
  embed de `profiles` a partir da PP precisa da dica de coluna
  (`profiles!urgente_por(nome)`) — já precisava, mas vale lembrar.

### Conferido

PP-00058 (Projeto Teste · JOB-0029, verba urgente) em avaliação no topo da
lista com faixa, etiqueta e "Demais PPs"; tela com etiqueta, justificativa
e "✓ janela do dia 20"; aprovada com pagamento em 16/09; título no topo de
Títulos a Pagar com etiqueta e justificativa. Detalhe completo na decisão
077. Ficou de dado de teste: PP-00058 aprovada, com título a pagar.

## ⚠️ Nota de 2026-09-14 — verba sem documento na aprovação fica neutra, e duas regras para depois

### O que mudou

No dossiê, em Histórico › "Documentos na aprovação", a PP de **verba de
produção** aprovada sem anexo mostra "Aprovada sem documento — PP de verba
de produção." em cinza. Fora da verba continua o vermelho "Aprovada sem
nenhum documento anexado." — lá é alerta de verdade.

Na prática só a verba chega à aprovação sem documento: o envio exige a NF
fora da verba, e o reenvio exige anexo. Em 14/09/2026 nenhuma PP de
fornecedor estava no financeiro sem anexo; a única aprovada sem documento
era a PP-00058 (verba, Projeto Teste).

### Pendências registradas (não implementadas)

1. **PP aprovada que não deve seguir:** o financeiro **apenas reprova**
   (Tiago, 14/09/2026) — não cancela direto nem desaprova para "em
   avaliação". A produção não cancela PP aprovada; fala com o financeiro. O
   fluxo, em Títulos a Pagar, está por desenhar, incluindo o destino do
   título a pagar já criado.
2. **Verba de produção e encerramento do job:** as NFs da verba precisam
   estar anexadas, e qualquer saldo não justificado por documento,
   estornado, para o job poder encerrar. **O que existe hoje:** a prestação
   de contas (`fecharPrestacaoVerba`) exige ao menos uma NF e o valor gasto,
   e a sobra vira devolução (`pp_verba_devolucoes`, que aparece em Títulos a
   Pagar). **O que falta:** `levantarImpedimentos`
   (`app/(app)/jobs/[jobId]/actions-encerramento.ts`) não olha prestação nem
   devolução — só PP gerada, em avaliação ou aprovada, BV em aberto, envio
   ao faturamento, saldo a faturar e itens sem marcação. Uma verba paga sem
   prestação de contas, ou com devolução ainda não baixada, não impede
   encerrar.

## ⚠️ Nota de 2026-09-14 — a revisão da abertura mostra todas as erratas pendentes (decisão 059)

| Arquivo | O quê |
|---|---|
| `abertura-de-job/dados.ts` | `RevisaoDeErrata` passa a ter `erratas: ErrataDaRevisao[]` e os totais da primeira à última; `revisoesPendentes` (duas queries para a fila inteira) e `revisaoPendenteDoJob` substituem `revisaoDeErrata`; job em revisão fica na faixa "Erratas" mesmo sem conseguir ler as erratas |
| `abertura-de-job/resumo-errata-dialog.tsx` | "Resumo das N erratas" com o efeito somado e a lista |
| `abertura-de-job/[jobId]/historico-abertura.tsx` | faixa da revisão com todas; histórico e foto em leitura com `foto.erratas` |
| `abertura-de-job/fotos.ts` · `lib/types.ts` | `FotoDaAbertura.erratas` (lista) no lugar de `errata` — as da janela entre a foto anterior e esta |
| `abertura-de-job/actions.ts` | auditoria com `erratas_ids` |
| `financeiro/jobs/[jobId]/page.tsx` | lê a revisão pendente pelo job |
| `jobs/[jobId]/realizado/actions-errata.ts` · `save-errata-actions.ts` | `abertura_revisao_desde` só é gravado na primeira errata pendente |

### Armadilhas

- **"Pendente" é janela de data, não coluna.** Quem criar um caminho que
  grave foto em `jobs_aberturas` sem ser abertura ou revisão fecha a
  janela e esconde erratas ainda não conferidas.
- **`abertura_revisao_errata_id` continua sendo só a última.** Não use
  para listar o que a revisão trata.

Junto, a pedido do Tiago: o card "versões aguardando revisão" da home do
GP (`lib/home/carregar.ts`) usava `orcamentos!inner` a partir de
`versoes_orcamento` — o mesmo embed ambíguo da errata — e voltava 300
(contagem vazia). Virou `orcamentos!orcamento_id!inner`; conferido no
navegador com a mesma consulta: 200 e 1 versão, contra 300 da antiga.

## ⚠️ Nota de 2026-09-14 — Fee e Always On no financeiro (decisão 078, entrega 3)

Regras em [078](../decisions/078-orcamento-mensal-fee-e-always-on.md), seção "Entrega 3".

- **Abertura do job mensal:**
  - a previsão de recebimento é uma linha por mês com faturamento, no valor do mês (travado);
  - o financeiro informa o "Dia do recebimento" e cada mês cai nesse dia do mês seguinte; a data de cada linha segue editável;
  - `conferirRecebimentoPorMes` (em `abertura-de-job/actions.ts`) relê o faturamento dos meses (`lerFaturamentoMensalPeloJob`), confere uma linha por mês e grava `mes` e `valor_save`, na abertura e na edição/revisão;
  - no mensal, a soma é conferida mês a mês, não contra o total do job (há centavos de arredondamento).
- **Contas a receber:**
  - a fila mostra o mês da linha (`mes_referencia`) e "total do mês";
  - PO e instrução da nota no botão `i` e na gaveta de faturar saem da chave do mês (`chave-info.ts`);
  - a chave só do job junta as POs dos meses para a nota já emitida.
- **Esteira:**
  - `classificarFaturamento` e `consolidarNotasDoJob` ganharam `faltaFaturar`: o job mensal com mês não enviado ou não faturado inteiro fica em "faturado", nunca em "liquidado";
  - `faturamentoPorJob` calcula isso pelos meses da previsão de recebimento.
- **Página do job no financeiro:**
  - as notas passam a ser lidas pelos itens (decisão 075); o `.maybeSingle()` antigo dava erro com mais de uma nota;
  - o selo considera os envios por mês;
  - "aguardando encerramento" só aparece com todos os meses enviados.
- **Prazos do job** (`carregarPrazosDosJobs`): notas pelos itens. ⚠️ **Mudou em 15/09/2026:** a "primeira emissão" e o "último recebimento com a previsão dos meses sem nota" deram lugar à emissão e ao vencimento médios, e o mensal segue a mesma regra dos outros jobs — nota "as três leituras pendentes da 075", no fim deste arquivo.
- **Home do GP:** "prontos pra faturar" e "prontos pra encerrar" são contados em memória, por mês.

## ⚠️ Nota de 2026-09-14 — a nota fiscal só cobre jobs de um mesmo cliente, conferido no banco (decisão 079)

Regra, evidências e a escolha do Tiago na
[079](../decisions/079-a-nota-fiscal-so-cobre-jobs-de-um-cliente.md). A
decisão nasceu 076 e foi renumerada antes de subir, porque a 076 já era da
importação da versão. Os comentários internos de `emitir_faturamento` no
banco ficaram dizendo "076" até 15/09/2026, quando a
`20260915000001_emitir_faturamento_comentario_079.sql` os trocou por 079 —
só o comentário, a lógica é a mesma.

### O que estava errado

A regra da 017 §7 só existia na aba Faturamento, e **comparava os clientes
pelo nome**. O cadastro tem dois clientes "teste": com os dois na fila, a
tela abriria a nota agrupada, e o drawer gravaria tudo no cliente da
primeira linha. Nem a action nem a RPC conferiam. Simulação com rollback:
a RPC aceitou nota Pevetech com JOB-0029 (Pevetech) + JOB-0010 ("teste").

### O que mudou

| Arquivo | O quê |
|---|---|
| `supabase/migrations/20260914000002_nf_agrupada_so_de_um_cliente.sql` | `emitir_faturamento` recusa item de `job`/`save` cujo cliente (pelo job do item **e** pelo job da parcela) não é o `cliente_id` da nota, ou cujo job não é do tenant |
| `app/(app)/financeiro/contas-a-receber/faturamento-list.tsx` | `clientesSelecionados` agrupa por `cliente_id`; homônimos aparecem com os jobs de cada um na mensagem |

A action `emitirFaturamento` **não mudou**: a recusa da RPC chega à tela
como "Falha ao emitir: Uma nota fiscal cobre apenas jobs de um mesmo
cliente: JOB-0010 é do cliente teste, e a nota é do cliente Pevetech." Pôr
uma consulta própria na action repetiria a mesma conferência (escolha do
Tiago).

### Conferido

- Banco, como `authenticated` e com rollback: clientes misturados
  **recusados**; mesmo cliente (JOB-0029 + JOB-0033) **aceito**; item do
  JOB-0029 com a parcela do JOB-0010 **recusado**. Nenhuma nota ficou (segue
  só a `TESTE-ESTEIRA`).
- Função viva: SECURITY DEFINER, `search_path=public`, `execute` para
  `authenticated` e não para `anon`. Advisors sem alerta novo.
- Navegador, aba Faturamento › Faturamento Agrupado, sem emitir nota:
  JOB-0010 + JOB-0029 → chip "2 clientes diferentes" e o erro nomeando
  "teste; Pevetech…", formulário não abre; JOB-0029 + JOB-0033 → chip com o
  nome do cliente e o formulário abre (fechado sem emitir). Os homônimos não
  puderam ser exercitados: só um "teste" tem job na fila.
- `tsc`, `next lint` e `npm run build` limpos.

### Pendências registradas (não mexidas)

- A RPC não recusa BV misturado com job (só a action), não confere a role
  de quem chama e não compara a empresa emissora com a do job. ⚠️ **BV e
  perfil fechados em 15/09/2026** (nota seguinte); a empresa emissora segue
  aberta.
- Os dois clientes "teste" duplicados continuam no cadastro. ⚠️ **O sem CNPJ
  virou "Teste 22" em 15/09/2026** (nota seguinte).

## ⚠️ Nota de 2026-09-15 — só admin e financeiro emitem, e o BV só sai em nota do próprio fornecedor (decisão 080)

Regras, evidências e as escolhas do Tiago na
[080](../decisions/080-quem-emite-a-nota-e-quem-confirma-o-bv.md). A parte
de "quem confirma o BV" está no `HANDOFF_JOBS.md`, nota de mesma data.

### O que estava errado

`emitir_faturamento` só conferia se quem chama é do tenant. Chamada direta
pela API: o "GP Teste" emitiu nota; um BV entrou na nota da Pevetech, com
job ou sozinho; e o BV da AIRBNB entrou na nota de outro fornecedor. Todas
aceitas (simulação com rollback).

### O que mudou

| Onde | O quê |
|---|---|
| `supabase/migrations/20260915000002_emitir_faturamento_perfil_e_bv.sql` | a RPC exige role `administrador` ou `financeiro` ativa no tenant da nota; BV só como item único de nota de BV; BV do tenant e do fornecedor da nota |
| cadastro de clientes (dado, sem código) | cliente `93afec64` "teste" (sem CNPJ, código `teste22`) → **"Teste 22"**, marca principal junto; auditoria `cliente.editado`. Por SQL, porque a tela exige CNPJ |

A action `emitirFaturamento` não mudou: as recusas chegam como "Falha ao
emitir: …".

### Conferido

- Depois, com rollback: GP Teste **recusado**; Financeiro Teste **aceito**;
  job + BV, BV sozinho na nota do cliente e BV de outro fornecedor
  **recusados**; BV na nota do próprio fornecedor **aceito**; clientes
  misturados (079) seguem **recusados**.
- Função viva com as três travas, SECURITY DEFINER, `execute` para
  `authenticated` e não para `anon`. Advisors sem alerta novo.
- Cliente e marca "Teste 22"; o outro "Teste" intacto; auditoria gravada.
- `tsc`, `next lint`, `npm run build` e `lib/permissoes.test.ts` (35/35)
  limpos.

### Pendências registradas (não mexidas)

- As outras RPCs SECURITY DEFINER do financeiro seguem conferindo só o
  tenant (baixas, estornos, aprovar PP, cancelar nota, cartão).
- A RPC não exige BV `confirmado`; `emitido_por` vem do payload.
- Empresa emissora da nota × empresa do job, sem regra.

## ⚠️ Nota de 2026-09-15 — as três leituras pendentes da 075: selo, prazos e consumo pelos itens

Regras, evidências, números e as escolhas do Tiago na nota de 15/09 da
[075](../decisions/075-a-esteira-reconhece-a-nota-pelos-itens.md). Sem
migration.

### O que estava errado

- **Selo da página do job:** a 078 já lia as notas pelos itens, mas a página
  mantinha uma cópia da classificação da lista, com o mensal lido pelos
  meses da planilha em vez dos da previsão. Com o código de 14/09, o
  JOB-0029 aparecia ENVIADO na página e FATURADO na lista.
- **Prazos:** usavam a primeira emissão e o último vencimento. O Projeto
  Teste mostrava 25 / 0 / 25 dias com a nota já emitida.
- **Consumo da abertura:** o recebimento gravado na auditoria de "Editar
  registro" somava o total das notas pelo cabeçalho — R$ 0,00 no JOB-0029.

### O que mudou

| Arquivo | O quê |
|---|---|
| `lib/data/faturamento-por-job.ts` | `notasEmitidasDosJobs(tenantId, jobIds?)`: notas pelos itens com os títulos, usada pela esteira, pelo selo, pelos prazos e pelo consumo; `faturamentoPorJob` aceita `jobIds` e filtra também envios, save e meses da previsão |
| `lib/calculos/prazos-do-job.ts` + `.test.ts` | prazos por emissão e vencimento médios ponderados pela parte do job; sem nota, data prevista → última parcela prevista; mensal com a mesma regra |
| `financeiro/jobs/[jobId]/page.tsx` | selo de `faturamentoPorJob` com o filtro do job; "aguardando encerramento" do mensal sem mudança |
| `financeiro/jobs/[jobId]/fluxo-do-job.ts` | `carregarPrazosDosJobs` sobre `notasEmitidasDosJobs` e a regra nova |
| `components/financeiro/fluxo-caixa-jobs.tsx` | subtítulos dos cards: "abertura → faturamento", "faturamento → recebimento", "abertura → recebimento" |
| `abertura-de-job/consumo.ts` | recebimento = parte do job nas notas emitidas |

### Armadilhas

- **A média é em centavos e dias inteiros.** Em ponto flutuante, 27,5 dias
  vira 27,4999… e o arredondamento cai no dia anterior. Não troque por
  `Math.round(soma / pesos)`.
- **`faturamentoPorJob` com `jobIds` precisa filtrar a previsão de
  recebimento também.** Sem isso, a contagem de meses do mensal sai do
  tenant inteiro e o `faltaFaturar` nunca bate.
- **Com `jobIds`, os títulos são lidos depois das notas** (por
  `faturamento_id`); sem filtro, em paralelo e do tenant inteiro. Uma
  chamada a mais só no caminho filtrado.

### Conferido

Dev server do worktree, sem gravar nada: JOB-0029 FATURADO e 13 / 16 / 29;
JOB-0033 FATURADO e 4 / 16 / 20; JOB-0034 (mensal, sem nota) ENVIADO e
108 / 20 / 128, como antes; média do Projeto Teste 9 / 16 / 25; Visualizar
Jobs igual; recebimento da auditoria R$ 1,00 pelo banco. Console sem erro.
Testes (18), `tsc`, `next lint` e `npm run build` limpos.

## ⚠️ Nota de 2026-09-15 — o financeiro aprova a prestação da verba, e o saldo vira estorno de verba (decisão 081)

A nota de 14/09 sobre verba descrevia o fluxo antigo (o financeiro fechava a
prestação). Dela continua valendo só a pendência do encerramento.

### O que mudou

- **Aprovação:** filtro "Prestações" na aba Pedidos de Produção, com Enviada em,
  Verba, Gasto e Saldo. A tela cheia mostra "Documentos da prestação" no painel
  do meio, o bloco da prestação no dossiê e o rodapé "Reprovar prestação" /
  "Seguir para a aprovação". O pop-up é `aprovar-prestacao-dialog.tsx` (data
  prevista da devolução).
- **Actions** (`prestacao-verba-actions.ts`): `aprovarPrestacaoVerba` e
  `reprovarPrestacaoVerba`. O `fecharPrestacaoVerba` e o
  `prestar-contas-dialog.tsx` saíram.
- **Títulos a Pagar:** status "Aguardando prestação" com filtro próprio; o
  título pago da verba mostra a situação. O estorno de verba aparece com −R$,
  abate as somas (`valorComSinal`) e já nasce no centro de custo da PP; a baixa
  diz "Baixar estorno de verba".
- **Banco:** migrations `20260915150001`–`150003`. `fechar_prestacao_verba_pp`
  foi removida; o realizado desconta só prestação aprovada; o rótulo "Estorno de
  verba" está nas views, na baixa e no estorno da baixa.

### Armadilhas

- **O estorno é negativo só nas telas.** No banco segue positivo e, na baixa,
  entrada — é o dinheiro voltando, e a conciliação bate com o extrato (decisão
  081, pergunta 8a). Não afrouxe `chk_valor_positivo` dos lançamentos.
- A prestação e os documentos só se gravam pelas funções: as policies de
  INSERT direto saíram.
- `fechada_em` / `fechada_por` significam "enviada (a última vez) / por quem".
- **Verba sem gasto** (migration `20260915170001`): a prestação pode ir sem
  documento, com gasto R$ 0,00, só com "não houve gasto" marcado. O pop-up e o
  dossiê dizem "Sem gasto", e o estorno aprovado é a verba inteira.
  `enviar_prestacao_verba` ganhou `p_sem_gasto`; a assinatura de dois
  argumentos saiu.
- **Encerramento do job:** a verba paga que não está "Concluída" trava o
  encerramento (081 §7). O estorno pendente conta: o job só fecha depois da
  baixa do estorno aqui em Títulos a Pagar.

## ⚠️ Nota de 2026-09-15 — o financeiro reprova a PP aprovada, e ela volta para a produção (decisão 083)

A produção não cancela PP aprovada — ela já é título a pagar (decisão 027) —,
e agora existe o caminho de volta: **o financeiro reprova**.

### O que mudou

- **Tela cheia da PP** (`pp-tela.tsx`), status aprovada: rodapé com
  "Reprovar PP" e o pop-up de motivo (mín. 10 caracteres). O dossiê da
  aprovada deixou de dizer "sem ação do financeiro nesta tela".
- **Action** `reprovarPPAprovada` (`actions.ts`), sobre a RPC
  `reprovar_pp_aprovada`. A `desaprovarPP` e a RPC `desaprovar_pp` saíram:
  devolviam para "em avaliação", não tinham tela e deixavam parcela paga,
  fatura de cartão e datas da aprovação para trás.
- **O que a reprovação desfaz:** datas de pagamento (inclusive a primeira,
  por uma exceção nova na trigger `congela_data_pagamento_primeira`), forma,
  cartão, plano de contas e os documentos congelados na aprovação. O
  vencimento negociado com o fornecedor fica.
- **O que ela recusa:** parcela já paga (estorne a baixa antes) e parcela em
  fatura de cartão que não esteja aberta (reabra a fatura antes).
- **Migrations:** `20260915230001_pp_aprovada_volta_para_a_producao.sql` e
  `20260915230002_primeira_data_sai_com_a_aprovacao_desfeita.sql`.

### Armadilhas

- **A PP reprovada vira `rejeitada`**, e não um status novo — é a mesma caixa
  da rejeição de quem estava em avaliação. Quem lê status de PP não precisa
  aprender nada novo; quem conta pendência, sim: rejeitada agora trava o
  encerramento do job (decisão 083, 8b).
- O papel é conferido **dentro** da função do banco, além da action: a RPC é
  executável por qualquer usuário autenticado.
- **Verba reprovada volta corrigida** (083 §6): a produção corrige a verba
  rejeitada na aba de PPs, inclusive trocando o responsável, e ela reaparece
  aqui em "Em avaliação" — não é mais "cancele e emita outra".

## ⚠️ Nota de 2026-09-15 — o ajuste da fatura do cartão vira compra da fatura, com rateio (decisão 084)

A diferença entre a soma das compras e o valor cobrado pelo banco **não é mais
um lançamento solto**. Ela nasce como conta avulsa do cartão, com plano de
contas e rateio de regional, e entra no fechamento como qualquer outra compra.

O que muda no diálogo **Fechar fatura**:

- havendo diferença, aparece o primeiro item já montado — valor igual à
  diferença e rateio **sugerido** na proporção em que as regionais gastaram
  nesta fatura (avulsa pelo rateio dela, parcela de PP pela regional do job);
- **Adicionar item** abre outra linha, para quando o que faltou foram várias
  compras que ninguém registrou; cada uma com descrição, plano de contas,
  valor e rateio próprios;
- o rodapé mostra "Falta distribuir R$ X" / "Diferença distribuída ✓", e o
  botão de fechar só libera quando a soma dos itens fecha a diferença;
- fatura sem nenhum item com regional abre a linha **em branco** — não há de
  onde sugerir, e aí o financeiro diz de quem é;
- diferença **para baixo** é recusada com a orientação de estornar a compra:
  crédito no cartão só existe apontando para a compra que ele desfaz.

Reabrir não ganhou regra nova: os itens do ajuste são compras da fatura,
voltam para `aprovada` com as outras e podem ser editados ou apagados na
lista.

O par de lançamentos do **pagamento** da fatura (saída no banco, entrada na
conta espelho) segue sendo transferência: sem regional e fora do DRE. Quem
entra no DRE são as compras, uma a uma — e agora também o ajuste.

A assinatura antiga de `fechar_fatura_cartao` (`p_ajuste_tipo_id`,
`p_ajuste_subtipo_id`, `p_ajuste_descricao`) ficou no banco até o deploy de
d229bbf e saiu em `20260916100001_fechar_fatura_sem_a_assinatura_antiga.sql`
(16/09/2026). Só existe a assinatura com `p_ajustes`.

## ⚠️ Nota de 2026-09-16 — as telas do financeiro perderam a largura própria (decisão 085)

Contas a Pagar (era `max-w-7xl`, 1280px), Job e Projeto no financeiro (eram `max-w-[1452px]` com `min-[1600px]:mr-6`), Contas a Receber e Fluxo de Caixa (eram `max-w-[1560px]`) não têm mais `max-w` nem `mx-auto` no container: ocupam a largura do layout, cujo teto subiu no mesmo dia de 1600 para 1680px (1616px de conteúdo, em janela a partir de ~1756px).

Medido em viewport de 1840px: as cinco telas com 1616px e sem rolagem horizontal. Em Títulos a Pagar, nenhuma célula truncada (o fornecedor "PRIME COMUNICACAO E MARKETING" cortava em 1280). A matriz do Fluxo de Caixa (1555px) passou a caber inteira, sem rolar dentro da caixa.

**Ficaram de fora**, como pendência do Tiago: Desembolsos (1280px) e Cartões de Crédito (1024px), telas da frente do Antonio, e os detalhes de conta avulsa, recorrência e desembolso (1280px), que são páginas de leitura.

## ⚠️ Nota de 2026-09-16 — camada dos seletores, pop-up de aprovar PP e filtro de regionais

### O que mudou

- **`PopoverContent` e `SelectContent` em `z-[70]`** (`components/ui/popover.tsx`,
  `components/ui/select.tsx`). Estavam em `z-50` e abriam ATRÁS de diálogo
  `z-[60]`: no pop-up de aprovar PP a data de pagamento não era clicável com o
  mouse. A regra está em `docs/09-identidade-visual-ui.md`, seção "Camada por
  cima de um modal".
- **Pop-up de aprovar PP** (`aprovar-pp-dialog.tsx`): "Como vai ser pago",
  cartão, tipo e subtipo usam o `Select` do sistema, e não mais `<select>`
  nativo. O título ganhou `pr-8`, porque o "X" de fechar cobria o valor da PP.
- **Filtro de regionais múltiplo** na lista de PPs
  (`components/ui/multi-select-regionais.tsx`), no desenho do de empresas, sem
  "Aplicar": vale a cada clique. O filtro de empresas do cabeçalho já era
  múltiplo.

### Armadilhas

- `<select>` nativo dentro de diálogo era contorno do bug de camada. Não é mais
  necessário — use o `Select` do sistema.
- O "Decidir na baixa" é valor vazio no estado; o Radix não aceita item com
  `value=""`, por isso o pop-up usa o rótulo `DECIDIR` e traduz para `""`.

## ⚠️ Nota de 2026-09-16 — Títulos a Pagar: cabeçalho alinhado ao conteúdo e o nome do job na coluna Job

**Alinhamento.** Todos os cabeçalhos da tabela eram centralizados (`text-center` na `<tr>` do `<thead>`), mas Título e Fornecedor alinham à esquerda e Valor à direita. Com a página mais larga (decisão 085), o "TÍTULO" ficou visivelmente solto sobre o texto da coluna. Agora `<th>` de Título, Fornecedor e Job é `text-left`, e o de Valor é `text-right` — o mesmo que a aba Cartão já fazia. A regra ficou em `docs/09-identidade-visual-ui.md`, seção "Alinhamento do cabeçalho de tabela".

**Job.** A coluna mostra código e nome (`JOB-0010 MICHELOB - IMC 2026`), como a aba de PPs. `TituloRow.job_nome` é obrigatório: PP e estorno de verba mandam o nome do job; avulsa, recorrência, desembolso e fatura mandam `""`. A busca também encontra o título pelo nome do job.

**Larguras.** Job foi de 8% para 12%; Data Pgto. (10 → 9%) e Parcela (6 → 5%) cederam, e Título foi de 21 para 19%. Fornecedor segue em 15%.

Conferido em 16/09/2026, viewport de 1840px: o texto do cabeçalho começa no mesmo pixel do conteúdo em Título (437), Fornecedor (744) e Job (982), e Valor termina junto (1446); o fornecedor "PRIME COMUNICACAO E MARKETING" aparece inteiro e o job quebra em duas linhas. Em 1440px, alinhado igual; o fornecedor longo trunca com reticências (e o nome inteiro no `title`), como antes, e o botão Baixar cabe na coluna.

A aba **Cartão** segue mostrando só o código do job — o pedido foi para Títulos a Pagar.

## ⚠️ Nota de 2026-09-16 — a nota avulsa nasce com rateio de regional (decisão 086)

A nota fiscal sem job (**Faturamento avulso**, em Contas a Receber) entrava no
fluxo de caixa e no DRE sem regional: pela 069 a regional da receita vem do
job da nota, e a avulsa não tem job. Agora ela leva **rateio de regional**,
definido na emissão, como a despesa sem job (082).

O que muda na tela:

- depois de **Empresa emissora** aparece **Rateio de regional**, o mesmo editor
  das despesas; ele só oferece as regionais da empresa escolhida, e trocar de
  empresa limpa as que não são dela;
- a emissão recusa regional em branco e soma diferente de 100%;
- **o "Job de referência" saiu do faturamento avulso**: não era gravado em
  lugar nenhum, e receita de job sai pela nota do job;
- a nota reaberta em leitura mostra a divisão; na **Conciliação**, o detalhe
  do recebimento mostra a divisão em "Regional".

No banco: tabela `faturamentos_regionais` (só leitura para o app; a escrita é
de `emitir_faturamento`), travas de "só nota avulsa" e "soma 100", e
`vw_fluxo_caixa` dividindo o título previsto e a baixa (com o estorno) pelo
rateio da nota.

**Pendências desta nota:**

- ~~`20260916110002_nota_avulsa_exige_rateio.sql` — a trava que **exige**
  rateio na nota avulsa — só é aplicada depois do deploy deste código.~~
  Aplicada em 16/09/2026, depois do deploy de ff395c7: nota avulsa sem rateio
  não entra mais, e o rateio dela não pode ser zerado.
- ~~Dados de teste: a nota **TESTE-086** (R$ 1.000,00, Pevetech, parcela 1
  recebida na Conta Teste) e o PDF de teste no storage `faturamentos-nf`.~~
  Apagados em 16/09/2026 (nota, títulos, lançamento, item, rateio e os dois
  PDFs).

## ⚠️ Nota de 2026-09-16 — o job encerrado continua na fila e no fluxo de caixa (decisão 087)

Regra completa em `docs/decisions/087-faturamento-e-encerramento-correm-separados.md`.

- **`vw_faturamento_pendente`**: o braço de job aceita `aberto`, `encerrado` e
  `finalizado`. O job encerrado entra na fila "como os outros jobs"; o
  finalizado entra para a nota cancelada ser reemitida.
- **`vw_fluxo_caixa`**: as quatro partes de recebimento previsto de job valem
  para encerrado e finalizado; o cronograma de desembolsos segue só com aberto
  e em produção.
- **`cancelar_faturamento`**: a trava da nota com save consumido por job
  encerrado vale também para finalizado.
- **Gatilho novo em `faturamento_itens`** (AFTER INSERT): a nota que zera o saldo
  de um job encerrado grava `finalizado`. A `emitir_faturamento` não foi tocada.
  Cancelar a nota não devolve o job a encerrado — o financeiro emite outra.
- **Cabeçalho do job no financeiro**: o selo segue o status (era sempre azul) e
  "Aguardando encerramento" passou a marcar o job aberto já todo faturado.
- **"Visualizar Jobs"** lista também os finalizados.

As três alterações de banco foram feitas por troca de trecho na definição viva,
com contagem de âncoras, como a da decisão 086 no mesmo dia.

## ⚠️ Nota de 2026-09-16 — teste real do financeiro com a 087

Detalhes na 087 §6 ("Teste real de ponta a ponta"). Tudo pelas telas, na
Empresa Teste e na Conta Teste:

- **Abertura** do JOB-0007; **aprovação e baixa** de PP normal (PP-00067) e de
  PP de verba (PP-00068); **aprovação da prestação** e **baixa do estorno** da
  verba; **notas e recebimentos** do JOB-0007, dos dois BVs e dos três meses do
  JOB-0034. As notas de teste têm número sem dígito (`TESTE-FINALIZA-…`,
  `TESTE-BV-…`) para não mexer na sugestão do próximo número.
- **Conciliação** da Conta Teste em 16/09: saldo final R$ 398.809,42, as nove
  linhas com job, centro de custo e empresa. **Fluxo de caixa** geral e do job
  batem; o save da nota do JOB-0007 fica na linha "saldo em save" (decisão 028).
- **Corrigido:** a planilha da abertura (`abertura-de-job/[jobId]/planilha`)
  passou a trazer a alíquota dos BVs, como o job e o orçamento.
- **Observado:** "Editar registro" aparece na Abertura do Job de um job
  encerrado ou finalizado, e o servidor recusa ao salvar. Já era assim antes.

## ⚠️ Nota de 2026-09-18 — a conciliação começa pela lista de contas (091)

`/financeiro/conciliacao` não abre mais no extrato da primeira conta. Sem
`?conta=`, a rota agora é a **lista de todas as contas**: faixa de
consolidado (saldo, entradas, saídas, resultado, lançamentos do período),
saldo por tipo de conta e por empresa com percentual, e uma tabela
agrupada por empresa contábil com subtotal. Clicar na linha abre o extrato
de sempre, já com o período — a rota é a mesma, então os
`revalidatePath("/financeiro/conciliacao")` e os links com `&highlight=`
continuam valendo.

Três coisas que mudaram junto, detalhadas na
[decisão 091](../decisions/091-a-conciliacao-comeca-pela-lista-de-contas.md):

- **A conta-espelho do cartão saiu** da lista e do consolidado — fatura é
  passivo, não saldo em banco. A conciliação era a última tela do
  financeiro que ainda a mostrava. Por link direto (`?conta=<id>`) o
  extrato dela continua abrindo. **Pendente:** levar a conciliação do
  cartão para a aba Cartões de Contas a Pagar (fatura × conta que pagou,
  expansível nos itens).
- **Conta inativa aparece na lista, com selo, mas fora de toda soma** — o
  saldo dela sai em cinza e uma linha diz o que ficou de fora.
- **Os agregados vêm da função `conciliacao_resumo_contas`** (migration
  `20260918100001`), uma linha por conta, somada no Postgres.

Conferido na tela, logado: lista com as 10 contas ativas (saldo
consolidado R$ 498.309,42, batendo com o SQL), clique abrindo o extrato da
Conta Teste com as 29 linhas, troca de período, busca, link direto da
conta do cartão e `?conta=` inválido caindo na lista.

## ⚠️ Nota de 2026-09-18 — o cartão vai virar confirmação na baixa (093)

Decisão tomada, **ainda não implementada**: o cartão escolhido na aprovação
da PP (ou no cadastro da avulsa) passa a ser **intenção**, que alimenta a
previsão de fluxo de caixa; o item só entra na fatura quando o pagamento é
confirmado, e nesse momento a forma ainda pode mudar. Hoje é o contrário —
`rotear_pp_para_cartao` na aprovação e o gatilho `avulsa_entra_na_fatura` no
cadastro já amarram o item à fatura, e desfazer passa por reabrir fatura ou
reprovar a PP.

A [decisão 093](../decisions/093-o-item-entra-na-fatura-na-confirmacao-do-pagamento.md)
detalha o que a implementação precisa resolver junto: a previsão continuar
caindo no vencimento da fatura sem gravar vínculo, o gesto de confirmar não
se chamar "baixa" (ele não tira dinheiro do banco) e o fechamento passar a
listar os itens previstos que ninguém confirmou.

Levantamento que ficou registrado no caminho: quem marca os itens como
pagos é o **fechamento** da fatura, não a baixa; e a parcela deixada como
"decidir na baixa" ainda aceita cartão como forma na baixa, gerando saída
direta da conta bancária sem passar por fatura.

## ⚠️ Nota de 2026-09-20 — 093, Entrega 1: a baixa é a porta da fatura

Implementada e testada de ponta a ponta (branch
`feat/cartao-confirma-na-baixa-093`, migration
`20260920100001_o_item_entra_na_fatura_na_baixa.sql`). O que muda para quem
mexe no módulo:

- **Aprovar PP com cartão não roteia mais.** Grava forma, cartão e plano
  na PP; a parcela vai para Títulos a Pagar sem fatura.
  `rotear_pp_para_cartao` é legado.
- **A baixa com forma "cartão" é o que coloca o item na fatura** — pela
  data do pagamento informada, via `cartao_lancar_item` (lançamento
  `item` na conta-espelho, sem conta bancária). O dialog de baixa já vem
  com a forma e o cartão da intenção.
- **Fechar não marca mais item como pago**; soma lançamentos `item`/`ajuste`
  + o legado pendente. **Reabrir desfaz só os ajustes.** Estorno de baixa
  de item em fatura aberta tira o item da fatura; fatura fechada exige
  reabrir antes.
- **Estorno de compra** vira lançamento de entrada na fatura aberta na
  hora (gatilho AFTER INSERT).
- `TituloRow` ganhou `forma_prevista` e `cartao_previsto_id`;
  `BaixaRegistradaAlvo` ganhou `viaCartao` — os três obrigatórios.

Tudo exercitado no Projeto Teste (agora **PEV-0007/26**, renumerado pela
092) com o cartão ZZ Teste Fatia 2: a tabela do que foi conferido está na
[093 §8c](../decisions/093-o-item-entra-na-fatura-na-confirmacao-do-pagamento.md).
⚠️ **20/09/2026, mais tarde — Entrega 2 no ar (mesma branch).** A aba
Cartão virou capa + fatura como extrato (093 §9): `cartao-tab.tsx`,
`cartao-capa.tsx`, `cartao-fatura.tsx`, `fatura-extrato.tsx`; rota de
exportação em `/api/financeiro/cartao/faturas/[id]/export`;
`titulos-cartao-list.tsx` saiu. O mapeador de linha do extrato da
Conciliação agora mora em `lib/data/lancamento-linha.ts` e é o mesmo da
fatura (`lib/data/fatura-cartao-extrato.ts`). A aba viaja em `?tab=`;
`lerTab` fica em módulo puro (`contas-pagar-tab-url.ts`).

⚠️ **20/09/2026, à noite — Entrega 3 no ar (mesma branch): a 093 está
completa.** A conciliação abre o pagamento da fatura em dois níveis
(centro de custo → itens; `agruparPorCentro` em
`lib/data/fatura-cartao-extrato.ts`, `LinhasDaFatura` em
`conciliacao-list.tsx`). A `vw_fluxo_caixa` (migration 20260920100003)
projeta PP e avulsa com cartão por `proxima_fatura_cartao`, tira delas o
legado já roteado e ganha o ramo `fatura_cartao` (aberta/fechada, no
vencimento, por regional). A tela do Fluxo de caixa exclui a conta-espelho
do escopo "todas" (`contasCartaoIds`). Tudo em 093 §10.

⚠️ **20/09/2026, antes do push — teste geral no código integrado (093
§11).** Rebase sobre o main do Antonio (folha mensal), ciclo completo na
Empresa Teste com cartão próprio ("ZZ Teste Empresa Teste"): recorrência,
avulso, desembolso e PP baixados no cartão, fatura FC-00005 fechada e paga
pela Conta Teste, conciliação e fluxo conferidos. Ficou registrado que o
desembolso não tem intenção de cartão na aprovação (o fluxo o projeta pela
data do título até a baixa) e que a FC-00004 do ZZ Fatia 2 está vazia por
efeito colateral de consulta.

⚠️ **20/09/2026, depois do push — os dois pontos acima foram resolvidos
(093 §12, migration 20260920100004):** o desembolso ganhou
`forma_pagamento`/`cartao_credito_id` (aprovação pede a intenção, a baixa
vem pré-preenchida, o fluxo projeta pela fatura); `fatura_aberta_do_cartao`
virou leitura `stable` sem efeito colateral e a escrita passou a se chamar
`garantir_fatura_aberta_do_cartao` (chamada por `cartao_lancar_item` e pelo
legado `rotear_pp_para_cartao`). A FC-00004 vazia foi apagada.

⚠️ **20/09/2026, acabamentos da 093 (§13):** a baixa de parcela de PP abre
com o **subtipo** da aprovação (a consulta de PPs da página não trazia
`plano_conta_tipo_id`/`plano_conta_subtipo_id`); o toast da baixa no
cartão nomeia a fatura em que o item entrou **de fato** — `darBaixaTitulo`
agora devolve `fatura` (código e competência; `null` fora do cartão), lida
do lançamento criado, porque a competência da data pode já ter fechado; o
badge da aba Cartão conta fatura aberta com o fechamento já passado, no
fuso de São Paulo; `cartao` e `competencia` ficam na URL ao trocar de aba;
e o filtro por "forma prevista" em Títulos a Pagar foi **descartado**
(093 §6) — a pergunta que ele responderia é do Fluxo de caixa. Testado com
a PP-00078 do Projeto Teste, que entrou na FC-00006.

## ⚠️ Nota de 2026-09-22 — faixa Saves e aprovação de save pela revisão da abertura (decisão 099)

Regra completa em `docs/decisions/099-aprovacao-de-save.md`.

### O que mudou

- **Fila da Abertura de Job:** faixa "Saves · N" com os pedidos que aguardam
  (gera ou consome), botão "Revisar" (era "Aprovar save"/"Aprovar consumo"
  até 14/10/2026; o pop-up continua "Aprovar save"). O job cuja
  revisão pendente é SÓ de save aparece só nessa faixa; com errata de valores
  também, aparece nas duas. O resumo ganha " · N saves a aprovar".
- **Aprovar = registrar a revisão:** o pop-up leva a
  `/financeiro/jobs/[jobId]?aba=abertura&aprovarSave=<id>`. A revisão mostra a
  faixa "Aprovação de save · revisão da abertura" e o botão "Aprovar save e
  registrar revisão". Os números do formulário já são os de depois da
  aprovação. `editarRegistroDaAbertura(…, aprovarSaveId)` aprova primeiro
  (RPC `decidir_pedido_save`) e só então registra.
- **Recusa** (`save-actions.ts`): justificativa de 10+ caracteres; pedido
  feito no job aberto não mexe nos espelhos e fecha a revisão sozinho quando
  era a única pendência; pedido que o financeiro já contava é **errata de
  save** — a RPC recebe `p_errata` (migration 20260922140007), grava a
  errata e põe o job em revisão, com os espelhos recalculados.
- **Modo destaque:** o pop-up de aprovação leva à planilha do job com
  `?aba=planilha&aprovarSave=<id>`; a linha do pedido aparece realçada, com
  a faixa "Em aprovação na Abertura de Job: {grupo · item} — linha destacada
  abaixo." e o botão "Voltar para a aprovação". O `aprovarSave` viaja com o
  link: sem ele, registrar a revisão não aprovaria nada.
- **Custo previsto da revisão** sai de `custoPrevistoDoFinanceiro`: linha com
  pedido de save do job aberto que ainda aguarda entra com o
  `planejado_antes_save`; o pedido que está sendo aprovado fica de fora.
- **Abertura:** `abrirJobNoFinanceiro` enfileira os saves e consumos do job
  (`save_enviar_pendentes`, momento `abertura` ou `reenvio`) depois de abrir.
- **Conferência:** bloco "Saves deste job · N".
- **Fluxo de caixa:** `vw_fluxo_caixa` lê a linha como o financeiro vê
  (`vw_itens_orcado_financeiro`, `vw_saves_consumos_financeiro`): um pedido de
  job aberto que aguarda não move dinheiro de save.
- **Previsão por mês (Fee e Always On):** `lerFaturamentoPorMesDoJob` recebe
  `contar` — a parte de save do mês não conta save que aguarda, e na revisão
  que aprova conta o aprovado.
- **Links:** a abertura e a planilha da abertura não redirecionam mais para
  `/jobs`: job aberto vai para `/financeiro/jobs/[id]`, devolvido ou
  cancelado volta para a fila.

### Armadilhas

- **Permissão de aprovar e recusar** é `jobs.abrir_financeiro` (a mesma de
  registrar a abertura). Não existe chave própria.
- **Saldo só de save aprovado** (`vw_saves_por_job`, `disponivel` já sem as
  reservas). O MCP consultando como `postgres` não vê as reservas.
- **Nota já emitida (regra 21 da 099)** — redividir job × save nos títulos em
  aberto depois da aprovação ou retirada — **não está implementada**.
- O "reenvio" é detectado pela auditoria; se não achar, o pedido nasce como
  `abertura` (só muda o rótulo do histórico).
- No modelo mensal a régua abre no mês corrente: se a linha destacada for de
  outro mês, é preciso trocar de mês para vê-la (o `aprovarSave` sobrevive).
- O dossiê da PP (`contas-a-pagar/pp-dossie.tsx`) linkava para `/jobs`;
  passou a apontar para a página do job no financeiro.

## ⚠️ Nota de 2026-09-23 — aprovação de save: correções da conferência final (decisão 099 §5)

- **Conferência da abertura:** o bloco "Saves deste job" passou a aparecer
  (`listarFilaDeAbertura` não lia `status`, e o filtro de quem aguarda
  abertura nunca casava).
- **Autor do pedido que nasce no registro da abertura** (`abertura` e
  `reenvio`): quem marcou a linha ou gravou o consumo, não o financeiro que
  registrou. O pop-up "Aprovar save" e a faixa da revisão mostram esse nome.
- **Mensal:** aprovar, recusar (pedido já contado), cancelar (idem) ou
  retirar save regrava a parte de save dos meses já enviados
  (`jobs_envio_faturamento.valor_save`). É o número de que
  `vw_faturamento_pendente` e `vw_fluxo_caixa` tiram a divisão próprio ×
  save da parcela do mês.
- O financeiro não pede save nem envia legado pela API num job aberto
  (`save_pode_mexer_no_job`). ⚠️ Na cópia do job devolvido a escrita segue
  direta por desenho (099 §6): quem marcou o save ali é o que a abertura
  registra como autor.
- O autor do pedido só vale se o perfil existe; senão cai para o próximo
  candidato e, no fim, para quem registra a abertura (`20260922140009`).
- **Encaixe com a decisão 100 (merge de 23/09/2026):** no
  `editarRegistroDaAbertura`, as conferências da 100 (impostos previstos e
  contas obrigatórias) rodam ANTES da aprovação do save — a aprovação é
  gravação, e nada pode falhar depois dela sem o registro. `impostoDoJob`
  ganhou `contar` e passa as linhas por `itensParaOFinanceiro`: a página
  da revisão (`/financeiro/jobs/[jobId]`) e a action usam o mesmo número,
  com o pedido que a revisão aprova contado. Conferido no navegador em
  23/09/2026: consumo do JOB-0040 aprovado pela revisão (faturamento e
  impostos com o pedido contado, o pedido anterior `substituido`) e
  primeira abertura do JOB-0043 com save gerado (cronograma de impostos
  fechando e o pedido nascendo no momento `abertura`).
- **Testado como financeiro de verdade** em 23/09/2026 (o GP Teste Claude
  com o papel trocado pela tela de usuários e devolvido no fim, autorizado
  pelo Tiago): fila, conferência, reprovação, registro, aprovação de save e
  de consumo, recusa de pedido já contado com errata, e o registro da
  revisão que a recusa abre.

## ⚠️ Nota de 2026-09-23 — a abertura prevê os impostos, e a margem vira Rentabilidade (decisão 100)

O registro da abertura e a planilha interna mostravam números diferentes,
porque a abertura não descontava os impostos (JOB-0036: margem de
R$ 69.000,12 contra resultado operacional de R$ 40.681,60, e a diferença
era o imposto de R$ 28.318,52). Regra completa na
[100](../decisions/100-previsao-de-impostos-na-abertura.md).

### O que mudou

- **Terceiro bloco nas Previsões:** "Impostos · cronograma de
  recolhimento". Nasce com uma linha por parcela de recebimento, no valor
  proporcional e **sem data**. A soma fecha com o imposto da versão
  aprovada (internacional: imposto brasileiro + int. taxes, sem os custos
  de transação).
- **Quarto card:** "Impostos previstos". **Terceira conta:** "Impostos
  em".
- **As três contas são obrigatórias quando a previsão delas existe**, na
  abertura e na edição do registro. Até aqui, recebimento e pagamento eram
  opcionais.
- **"Margem prevista" virou "Rentabilidade"** = faturamento − custos −
  impostos, com a conta por extenso e um selo que compara com o resultado
  operacional planejado da planilha interna.
- **A foto do registro** (059) guarda conta, cronograma e total de
  impostos, e o "Visualizar" mostra os três.
- **Banco:** `jobs.conta_impostos_id`, tabela `jobs_previsao_impostos` e
  três colunas em `jobs_aberturas` (migration `20260923160001`).
- **Código:** o total sai de `impostoDoJob`
  (`abertura-de-job/imposto-previsto.ts`), lido pela página e pela action;
  `sugerirImpostos` fica em `curva.ts`; `conferirImpostos` e
  `conferirContasObrigatorias` ficam em `actions.ts`.

### O que ficou de fora

- **Fluxo de Caixa e abatimento.** A previsão de impostos não entra na
  `vw_fluxo_caixa` e nada a consome. Isso chega com o módulo fiscal, que
  vai transformar o tributo calculado pelo contas a receber e pelo contas
  a pagar em título, com baixa.
- **Custos de transação do internacional:** decisão adiada.

### Armadilhas

- **Job aberto antes de 23/09/2026 não tem cronograma nem conta de
  impostos.** Ao editar o registro dele, a barra vai pedir data e conta
  antes de salvar, e também as contas de recebimento e de pagamento, se
  estiverem vazias (JOB-0039 e JOB-0040 do TES-0001/26 estão assim).
- **Rentabilidade diferente da planilha não é erro** quando o job tem
  itens pagos direto pelo cliente: a abertura olha o caixa, a planilha
  olha o valor do job (JOB-0032: R$ 40.800,00 contra R$ 39.600,00).
- **A action de abrir não foi exercitada na tela:** não havia job de teste
  aguardando abertura. Ela usa as mesmas conferências e a mesma gravação
  da edição, e a edição foi testada gravando no JOB-0032.

## ⚠️ Nota de 2026-09-25 — faixa do projeto no job e na agregada do financeiro (decisão 106)

- A primeira linha de `/financeiro/jobs/[jobId]` e de
  `/financeiro/projetos/[projetoId]` é a **faixa do projeto**
  (`components/faixa-do-projeto.tsx`), no projeto do FINANCEIRO: o voltar
  para Visualizar Jobs, a aba Visão agregada e uma aba por job da lista
  (`STATUS_NA_LISTA`) — os mesmos da agregada — e o job aberto, sempre.
  Tudo dentro do módulo.
- Job sem projeto do financeiro (anterior à migration 20260820000011) não
  tem agregada: nele fica o "Voltar para Visualizar Jobs" de antes.
  ⚠️ **Revisto em 27/09/2026 (decisão 108):** nos dois casos o voltar é o
  botão "Voltar" e leva à página anterior; Visualizar Jobs é a reserva.
- **Entre jobs, a aba de seção se mantém** (o `?aba=` que as abas do job já
  gravavam). Da agregada, o job abre na Planilha Interna; com a agregada no
  **Fluxo de Caixa do Projeto**, abre no **Fluxo de Caixa do Job**, e a
  volta cai na agregada no fluxo.
- As abas da agregada (`projeto-tabs.tsx`) passaram a gravar `?aba=fluxo`
  com `replaceState`. A árvore de jobs usa `LinkDoJobNaAgregada`, que leva
  aonde a aba do job na faixa levaria.
- **Cabeçalho: o card de resumo não cobre mais o título.** Com a janela
  estreita (largura útil abaixo de ~950–1020 px) o card "Valor do job /
  Resultado Op." cobria o nome do job ou do projeto — defeito antigo, já na
  produção. O bloco do título tinha `min-w-0 flex-1` (base 0), e a linha
  nunca quebrava; agora tem `min-w-[18rem] flex-1`, e quando os dois não
  cabem o card desce para a linha de baixo, como na agregada de Orçamentos.
  Em 1838 px nada muda; o card desce abaixo de ~1150 px. Vale para a página
  do job e a agregada, em Jobs e no Financeiro.

## ⚠️ Nota de 2026-09-24 — rateio da nota com o save, relatório de rentabilidade e ajustes da aprovação de save

### Regra 21: o rateio da nota acompanha o save ([decisão 102](../decisions/102-rateio-da-nota-acompanha-o-save.md))

- Quando o save muda depois da nota emitida, `save_rateio_das_notas`
  refaz os itens `job`/`save` das notas do job pela regra "job primeiro,
  save por último", com a conta de `vw_faturamento_pendente`. O save
  maior do que falta receber se apropria de parte do que já foi recebido.
- Roda dentro de `save_gravar_totais` (aprovar, recusar pedido já contado,
  cancelar, retirar). Auditoria: `faturamento.rateio_save_refeito`.
- Títulos, baixas e fluxo de caixa acompanham sozinhos: tudo deriva dos
  itens da nota.

### Relatório de rentabilidade ([decisão 103](../decisions/103-rentabilidade-separa-o-save.md))

- `vw_job_rentabilidade` tira a parte de save do faturamento do job que o
  gera e soma a receita migrada no job que consome (a conta do fluxo de
  caixa). As linhas são lidas como o financeiro vê. Jobs sem save não
  mudam. A view é da frente de relatórios; a mudança foi decidida pelo
  Tiago em 24/09.

### Aprovação de save (decisão 099 §7)

- **Cabeçalho do job** (`/financeiro/jobs/[jobId]`): valor do job,
  resultado planejado e card de Erratas pela conta do financeiro
  (`resumoComoOFinanceiroVe`). Um pedido que aguarda não mexe neles; o
  planejado que um "gerar save" zerou volta na conta.
- **Mês no pedido do mensal:** fila, pop-up de aprovação, bloco "Saves
  deste job" e card da Comunicação mostram "Outubro de 2026 · Agrupamento
  1" (`grupoDoPedido`, campo calculado `mes_do_pedido`).
- **Revisão:** errata de pedido cancelado ou recusado aparece marcada
  ("pedido cancelado", "save recusado") na lista da revisão e no resumo da
  fila (`ErrataDaRevisao.pedidoQueNaoVale`).
- **Fila:** o resumo mostra só o que existe. Sem job, sai o "0 jobs na
  fila · R$ 0,00".
- **Home** do financeiro e do administrador: o card "Jobs aguardando
  abertura" soma os saves a aprovar, e o subtítulo separa os dois.

### Dado de teste

- O envio de outubro do JOB-0034 ("TESTE 099 — NÃO EMITIR NOTA") foi
  removido. Não havia nota sobre ele, e ele saiu da fila do contas a
  receber.

## ⚠️ Nota de 2026-09-25 — "Sem faturamento" e o serviço do job na abertura (decisão 105)

- **Esteira** (`faturamentoPorJob`): situação nova `sem_faturamento`, selo
  "Sem faturamento" (contorno neutro), para todo job com faturamento
  previsto zero e sem consumo de save pendente — o Interno, o de custo só
  direto ao fornecedor e o pago só com save (que antes aparecia
  "Faturado"). Fica fora do filtro "Aguardando faturamento". Vale para
  "Visualizar Jobs" e para o cabeçalho do job.
- **Abertura e "Editar registro":** o Serviço só oferece os do mesmo lado do
  Interno que o orçamento (`servicosDoLado`; `conferirServico` recusa); a
  Categoria, só as do mesmo modelo de planilha (o "Editar registro" passou
  a filtrar também). No banco, `job_servico_e_categoria_seguem_a_planilha`.
- **"Dados da produção":** "Recebimento em: Sem recebimento" no job sem
  faturamento; a conferência da fila idem.
- **Prazos do job:** sem faturamento, "—", fora da média do projeto.
- **Conferido:** JOB-0047 na abertura (Serviço só "Interno", Categoria só
  Always On e Fee), aberto com a Conta Teste, "R$ 0,00 · Sem faturamento"
  na lista, "Aberto · Sem faturamento · Aguardando encerramento" no
  cabeçalho e, depois do encerramento, "Finalizado · Sem faturamento".

---

## ⚠️ Nota de 2026-09-27 — botão Voltar (decisão 108)

- **Todas as telas do financeiro** trocaram o link cinza pelo botão
  contornado "Voltar", com o destino num balão. **Contas a Pagar e Fluxo
  de Caixa ganharam o voltar** (reserva: Central Financeira).
- **O voltar leva à página anterior.** O job no financeiro volta para onde
  foi aberto: Contas a Pagar (aba PPs), Calendário, Fila, Visualizar Jobs,
  Conciliação. A recorrência volta para Contas a Pagar na aba
  Recorrências; a conta avulsa aberta pela recorrência volta para ela.
  Aberta por um card da Home, a tela volta para a Central Financeira, e
  não para a Home.
- **Conciliação e fatura do cartão** abrem o job do financeiro
  (`/financeiro/jobs/…`), e não mais o da produção com `?from=financeiro`.
- **"Ver versão aprovada"** (planilha do job) e o **"Projeto"** da ficha de
  job sem projeto do financeiro pedem a confirmação de saída de módulo. Do
  orçamento aberto assim, o voltar traz de volta ao job do financeiro.
- **Barra da revisão da abertura:** "Voltar para a fila" virou "Voltar",
  com o mesmo destino do botão do topo (a fila, ou Visualizar Jobs para
  quem veio de lá).
- **"Voltar para a aprovação"** na planilha do job virou **"Ir para a
  aprovação"**: é troca de aba, não voltar.
- **Excluir conta avulsa ou recorrência** volta para onde a pessoa estava.
- **Contas a Pagar:** a troca de aba passou a escrever a URL com
  `replaceState(null, …)` — com o `history.state` no argumento o Next não
  repassava a aba ao `useSearchParams`. E a busca e o "só abertas" da capa
  do Cartão sobrevivem à ida e volta da fatura.
- ~~**Pendente:** na fila, "Visualizar planilha interna" do formulário de
  abertura troca de página, e o que foi digitado e não salvo se perde ao
  voltar (R3 do mapeamento).~~ Resolvido na decisão 111 — ver a nota
  seguinte.

## ⚠️ Nota de 2026-09-27 — abertura de job com as abas do job (decisão 111)

- **Abrir job no financeiro** (`/financeiro/abertura-de-job/[jobId]`)
  ganhou as cinco abas do job aberto, abaixo do cabeçalho de sempre:
  Abertura do Job (o formulário, igual ao de antes), Informações do Job,
  Planilha Interna, Fluxo de Caixa do Job e Comunicação. Mesmos componentes
  e mesmo carregamento da página do job no financeiro.
- **Trocar de aba não apaga o preenchimento**, e cada aba volta ao ponto da
  página em que a pessoa estava. "Visualizar planilha interna" agora troca
  para a aba Planilha Interna, em vez de abrir a rota da conferência.
- **A barra de ação** segue só na aba Abertura do Job, como na revisão.
- **Sair com alteração não gravada pergunta antes** ("Sair sem abrir o
  job?"): Voltar do topo, menu lateral, links das abas e as saídas para
  Orçamentos (estas depois da confirmação de saída de módulo). Recarregar
  ou fechar a aba dispara o aviso do navegador. Sem alteração, sai direto.
- **Aba Informações antes da abertura:** projeto da produção, categoria do
  orçamento, "Definida na abertura" e "Ainda não aberto no financeiro";
  jobs do projeto sem os devolvidos e cancelados.
- **Aba Fluxo de Caixa sem lançamento:** aviso de que o fluxo começa na
  abertura.
- **Não mudou:** a página do job já aberto (leitura, edição, revisão,
  aprovação de save) e as actions de gravação.

## ⚠️ Nota de 2026-09-28 — busca no campo Projeto da abertura (decisão 111 §7)

- **O campo Projeto** do formulário da abertura ganhou busca: a lista abre
  com o cursor no campo de busca, filtra por nome e código (sem acento), o
  Enter escolhe o primeiro e a lista rola quando é longa.
- **Sugestão:** o texto de fundo da busca traz o projeto do financeiro do
  último job aberto no mesmo projeto da produção ("Sugestão: Stella Artois
  Unificado — último job deste projeto (JOB-0031)"). Não vem escolhido.
  Sem job anterior aberto, ou com o projeto fora da lista, o fundo é
  "Digite o nome ou o código do projeto".
- A busca vale também na edição e na revisão do registro; a sugestão, só na
  abertura.

## ⚠️ Nota de 2026-09-28 — job não aberto não existe no financeiro, e só PP enviada aparece (decisão 113)

- **O financeiro só vê job que ele abriu**, fora a fila de abertura. O
  devolvido e o cancelado antes da abertura não aparecem em tela nenhuma.
- **Página do job** (`/financeiro/jobs/[jobId]`): o devolvido e o cancelado
  antes da abertura vão para `/financeiro/abertura-de-job?aba=aguardando`,
  como a página da abertura já fazia. Até aqui os dois abriam a página
  inteira (JOB-0033 e JOB-0050, conferidos no navegador).
- **"Jobs do projeto" na ficha:** o mesmo filtro da faixa
  (`STATUS_NA_LISTA`, mais o próprio job). Antes, não tinha filtro.
- **Só PP enviada ao financeiro** (`enviada_financeiro_em` preenchido),
  além do `status <> 'gerada'` da decisão 039. Até aqui, a PP cancelada sem
  nunca ter sido enviada aparecia. Vale para:
  - Contas a Pagar › PPs: "Canceladas" de 6 para 2, "Todas" de 43 para 39
    (saíram PP-00092, PP-00047, PP-00046 e PP-00042);
  - a caixa de entrada do chat de PPs (`chat_pps_conversas`, migration
    `20260928100001`): de 8 para 7 conversas, sai o JOB-0040, que não tinha
    mensagem;
  - o fio de PPs do job (`carregarThreadPPs` e `montarThreadChatPPs`, que é
    o mesmo da produção) e a trava de envio de mensagem do chat;
  - a lista de PPs da página do job (`financeiro/jobs/[jobId]/dados.ts`).
- **A consulta de PPs do Contas a Pagar é do Antonio.** O Tiago autorizou
  a mudança em 28/09/2026; entrou só o filtro, com comentário.
- **Fica como está:** save consumido por job ainda não aberto continua no
  fluxo de caixa e na planilha do job de origem (sem caso em 28/09/2026).

## ⚠️ Nota de 2026-09-28 (3) — o código do job vira [SIGLA]-[SEQ]/[AA], e o projeto do financeiro leva F (decisão 114)

**No ar desde 28/09/2026:** migrations `20260928200001` e
`20260928200002` (destrutivas) aplicadas na hora combinada com a frente do
Antonio, e o código publicado logo depois (`3305751`).

- Todo job aparece no financeiro com o código novo (`AMB-1006/26` no lugar
  de `JOB-0036`). A fila e o Visualizar Jobs também acham pelo código
  anterior; a ficha mostra "Código anterior".
- Visualizar Jobs, a visão agregada do financeiro, os irmãos na ficha e o
  seletor de jobs de Contas a Receber passam a ordenar pela criação.
- **Contas a Pagar** busca só pelo código atual do job.
- **Projeto do financeiro:** `F` no lugar do primeiro zero, mesmo número
  (`AMB-0004/26` → `AMB-F004/26`), em sequência própria como antes. Os 17
  existentes trocam; o código de antes fica em
  `projetos_financeiro.codigo_anterior`, aparece no cabeçalho da página do
  projeto e vale na busca do campo Projeto da abertura. O projeto da
  produção leva `P` (`AMB-P006/26`), e os dois nunca mais têm o mesmo
  código.

## ⚠️ Nota de 2026-09-28 (4) — "Editar orçado" na Planilha Interna do job (decisão 115)

- **Botão "Editar orçado"** na Planilha Interna do job no financeiro, no
  lugar em que a produção tem o "Realizar errata". Administrador e
  financeiro; desde a abertura (a tela "Abrir job no financeiro") até a
  primeira nota emitida, parcial ou total, ou o encerramento, o que vier
  antes (no mensal, a trava da nota é por mês: só o mês com nota trava).
  No encerrado e no finalizado o botão aparece travado, com o motivo.
  Edita R$ Unit., QT e D/M do orçado e, desde 08/10/2026, o tipo de custo
  (ver a nota de 2026-10-09). Linha com PP abre; linha com save não.
- ⚠️ **Na abertura (28/09, depois da primeira entrega):** o botão passou a
  existir também na aba Planilha da tela da abertura, a pedido do Tiago.
  Ali o formulário da aba Abertura do Job acompanha a edição: faturamento,
  imposto e custo previstos novos, o preenchimento mantido, e as parcelas
  de recebimento já montadas andando na proporção de cada uma (no mensal,
  o valor novo de cada mês). No job aberto, a aba Abertura do Job relê as
  previsões depois de uma edição, em vez de mostrar os valores antigos até
  recarregar (migration `20260928300004`).
- **Barra "Edição do orçado"** no rodapé e pop-up "Confirmar alteração do
  orçado", com "Motivo da alteração" obrigatório e o antes → depois do que
  acompanha. Durante a edição, o selo "Somente leitura" do cabeçalho vira
  "Editando orçado".
- **Vale na hora**, sem aprovação e sem revisão da abertura. Acompanham, na
  mesma transação: valor do job, faturamento previsto e parte de save; a
  previsão de recebimento; os recolhimentos de imposto; e o envio para
  faturamento ainda sem nota (valor e parcelas). Cada parcela na proporção
  dela, com a mesma data. **A curva de desembolso não acompanha**, nem no
  serviço Interno, em que o planejado segue o orçado: quem ajusta é o
  financeiro, no Editar registro da aba Abertura do Job.
- **Card "Alterações do Financeiro"** na aba Informações do Job (também na
  tela da abertura), depois do de Erratas, só depois da primeira alteração.
- **Banco:** `jobs_alteracoes_financeiro` e `jobs_alteracoes_financeiro_itens`,
  imutáveis, e a função `registrar_alteracao_do_financeiro`, que aceita o
  job na fila da abertura, aberto ou em produção, e recusa o resto
  (migrations `20260928300001` a `20260928300004`; a `300002` ligou a curva
  do Interno e a `300003` a desligou, deixando as colunas `curva_*` sem
  uso).
- **Dado de teste**, em pares (o teste e o desfazer): 6 entradas no
  TES-1013/26, 4 no TES-1002/26, 2 no TES-1009/26 e 2 no TES-1014/26. O
  TES-1014/26 (orçamento TES-P001/26-14, aprovado e enviado para o teste)
  ficou na fila da abertura.

## ⚠️ Nota de 2026-09-28 (5) — o projeto do financeiro nasce com o job, tem nome único e se renomeia pelo lápis (decisão 119)

**Isto revoga o "+" que gravava o projeto na hora, da seção 42.**

- **O "+" do campo Projeto não grava mais nada.** Ele reserva o nome no
  formulário; a linha aparece no combo com o selo **Novo** no lugar do
  código. O projeto nasce no clique em "Abrir job no financeiro", "Salvar
  alterações" ou "Registrar revisão de abertura", junto com o job. Se a
  gravação falhar, a action apaga o projeto que acabou de criar.
- **O "+" vira lápis** quando há projeto escolhido, como no campo de
  fornecedor, e o ✕ no campo devolve o "+". Num projeto que já existe, o
  lápis renomeia **na hora**, para todos os jobs dele, sem esperar a
  abertura. Num projeto novo, só troca o nome reservado.
- **Nome único no sistema inteiro**, sem distinguir maiúscula, acento ou
  espaço. O "+" e o lápis avisam antes, dizendo qual projeto, e de que
  cliente, já usa o nome.
- **Projeto que fica sem job some.** Quando o financeiro troca o projeto do
  único job de um projeto, o banco apaga o projeto antigo e registra na
  auditoria. A foto da abertura guarda o rótulo do projeto, e o histórico
  mostra "Código · Nome (projeto apagado)".
- **Job encerrado ou finalizado fica no projeto para sempre** e aparece
  dentro dele no Visualizar Jobs. Só job aberto ou em produção troca de
  projeto, e mudar de status nunca tira o job do projeto.
- **Limpeza de 28/09/2026:** 13 projetos do financeiro sem job apagados. O
  AMB-F012/26 "Michelob - IMC NE" voltou em seguida, porque era de uma
  abertura em curso (AMB-1008/26). Ficaram 9 projetos, sem nome repetido;
  todos têm job, menos o AMB-F012/26, que ganha o dele quando o AMB-1008/26
  for aberto.

## ⚠️ Nota de 2026-09-29 — Faturamento por nota do envio, CNPJ e CNAE sugerido (decisão 123)

**Isto revoga "uma linha por parcela do envio" da aba Faturamento.**

- **Uma linha por nota do envio.** A view segue por parcela; a tela junta as
  parcelas de cada nota. A coluna Parcela virou **Nota** (1/2, "2 venc."),
  o vencimento mostra "até …" quando há mais de um, e o CNPJ da nota
  aparece embaixo do cliente.
- **Faturar de uma nota do envio:** nasce com um título a receber por
  vencimento, o descritivo da nota na descrição e o CNAE sugerido pelo GP
  como **texto de fundo** do "CNAE a ser utilizado" — sem preencher (D3).
- **Faturamento Agrupado** recusa CNPJs diferentes antes de abrir, e o banco
  recusa de novo (`emitir_faturamento`).
- **A nota emitida guarda o CNPJ** (`faturamentos.cnpj_tomador`). As notas
  anteriores a 29/09/2026 ficam sem, porque saíram para o CNPJ do cadastro.
- **Botão `i`:** CNPJ, CNAE sugerido, descritivo da nota e os anexos da PO,
  que também aparecem em Títulos a Receber.

## ⚠️ Nota de 2026-09-25 — a coluna Save nasce recolhida (decisão 107)

**Isto revoga o primeiro tópico da nota de 2026-09-01.**

- **Agregada do projeto:** a coluna Save deixou de ser sempre presente. Ela
  nasce aberta quando algum job do projeto gera ou consome save, e
  recolhida quando nenhum usa. O menu "Exibir" (Save · Orçado · Planejado ·
  Realizado) passou a aparecer aqui também, igual à agregada de Jobs.
- **Conferência da abertura:** a coluna, que sem save nem existia, agora
  nasce recolhida na alça lateral e abre pela alça. Job Interno segue sem
  coluna e sem alça (a página passou a ler `investimento_interno` do
  serviço do orçamento).
- **Planilha do job no financeiro:** já seguia a regra (o financeiro não
  passa o saldo do cliente), e não mudou.

## ⚠️ Nota de 2026-09-29 — o código do orçamento sai do financeiro (decisão 121)

- **Conferência e abertura do job:** "Vem do orçamento…" e "Orçamento de
  origem" mostram o nome do orçamento. `orcamento_codigo` virou
  `orcamento_nome` em `abertura-de-job/dados.ts`, e saiu de
  `financeiro/jobs/[jobId]/dados.ts`, onde ninguém o lia.
- **Ficha do job:** mesma mudança da produção (ver HANDOFF_JOBS).

## ⚠️ Nota de 2026-09-29 — cancelar e estornar baixa, nas duas pontas (decisão 120)

**Isto substitui o "Estornar baixa" do popup do olho, religado em 18/08 e
estendido a Contas a Receber em 31/08.**

- **Popup do olho** (Títulos a Receber, Títulos a Pagar e a fatura do
  cartão): o cartão da baixa tem **Estornar** e **Cancelar esta baixa**.
  O componente é o mesmo nas três telas
  (`components/financeiro/baixa-registrada-dialog.tsx`), e as ações das
  duas pontas estão em `app/(app)/financeiro/actions-baixa-registrada.ts`.
- **Cancelar** apaga o lançamento da baixa — sem linha nova no extrato —,
  devolve o título a Em aberto / A pagar e leva junto os estornos da baixa.
  Fatura de cartão paga volta para Fechada. Item de cartão só sai de fatura
  aberta (regra de antes).
- **Estornar** registra uma transação nova (data, conta, valor, motivo);
  o título continua pago. A linha da lista mostra "estornado R$ X" sob o
  valor, e o popup lista cada estorno com data, conta e motivo. Não existe
  estorno de item pago no cartão nem de pagamento de fatura: o botão
  aparece desabilitado, com o motivo.
- **Detalhe da conta avulsa:** o "Cancelar baixa" de lá também passou a
  cancelar de verdade (`cancelarBaixaAvulsa`), mantendo a opção de pausar a
  recorrência.
- **Saíram do código** as actions que faziam o reverso:
  `estornarBaixaTitulo` (receber e pagar), `estornarBaixaParcela`,
  `estornarBaixaDesembolsoParcela`, `estornarBaixaDevolucaoVerba`,
  `estornarBaixaFaturaCartao` e `estornarBaixaAvulsa` (virou
  `cancelarBaixaAvulsa`). As RPCs antigas continuam no banco, sem chamador.
- **Desembolso:** o cancelamento da parcela de desembolso usa a função nova
  `cancelar_baixa_desembolso_parcela`; a antiga
  (`estornar_baixa_desembolso_parcela`) estava quebrada e não foi mexida.
  O Tiago autorizou a mudança nessa ponta e avisa o Antonio.
- **Permissão:** as funções novas exigem administrador ou financeiro no
  próprio banco, e gravam o log de auditoria na mesma transação
  (`*.baixa_cancelada`, `lancamento_financeiro.estorno_de_baixa`).
- **Conciliação sem mudança nenhuma**, por pedido do Tiago.
- **Conferido no navegador (29/09/2026), logado como administrador:**
  NF 1 do TES-1001/26 recebeu baixa na Conta Teste, ganhou um estorno de
  R$ 1.000,00 (a linha mostrou "estornado R$ 1.000,00", o popup listou o
  estorno com o motivo) e teve a baixa cancelada — voltou a Inadimplente, sem
  nenhum lançamento, e o log gravou o cancelamento com o estorno apagado. Na
  PP-00083 (TES-1008/26), estorno de R$ 2.500,00 como entrada, cancelamento
  (PP de volta a aprovada) e a baixa refeita igual à original (24/09, PIX,
  Conta Teste, 02 · Geral). Fatura FC-00003 e item de cartão da FC-00004: o
  Estornar aparece desabilitado com o motivo, e cancelar item de fatura
  fechada é recusado com "Reabra a fatura…". A trava de valor acima do saldo
  e a de motivo curto funcionaram na tela.
- **Corrigido na conferência:** a recusa do servidor fechava o formulário do
  popup e perdia o motivo digitado; o popup agora só se reinicia quando muda
  o título.

## ⚠️ Nota de 2026-09-29 (2) — o "Código anterior" sai do cabeçalho do projeto

- A página do projeto do financeiro não mostra mais o "Código anterior" da
  decisão 114, como na produção (decisão 122, §6).
- `projetos_financeiro.codigo_anterior` e a busca pelo código antigo
  continuam.

## ⚠️ Nota de 2026-09-29 (3) — recebimento avulso, transferência e rendimento em Títulos a Receber (decisão 124)

- **Botão "Recebimento avulso"** em Contas a Receber › Títulos a Receber,
  com três tipos (`contas-a-receber/recebimento-avulso-dialog.tsx`) e o
  rodapé "Criar / Criar e dar baixa" do lançamento avulso do pagar.
- **Recebimento avulso e rendimento** são contas avulsas de natureza
  entrada (`contas_avulsas.tipo_entrada`), com código AV. Aparecem na mesma
  lista das notas (coluna Nota fiscal mostra o código AV; a de jobs, a
  descrição), abrem a baixa geral (`baixa-recebimento-dialog.tsx`, agora
  com o resumo montado por quem chama) e o olho da decisão 120. Rendimento:
  só conta Investimento, um por conta e mês, centro de custo fixo, sem
  estorno. Avulso e rendimento em aberto não ficam "Inadimplente" — isso é
  só da nota.
- **Transferência** mora em `transferencias_contas` (código TR) e, feita,
  vira duas linhas sem empresa e sem plano (opção A). O "Dar baixa" da que
  nasceu a transferir só pede a data (`transferir-dialog.tsx`); o olho
  mostra as duas contas e cancela as duas linhas juntas; não tem estorno.
- **Fora de Títulos a Receber:** Títulos a Pagar e `vw_a_pagar` não trazem
  mais as avulsas de entrada; a conciliação mostra as linhas de
  transferência (a consulta do extrato deixou de usar `!inner` no plano);
  o fluxo de caixa consolidado filtra as duas origens de transferência.
- **Conferido no navegador (29/09/2026):** AV-00005 (Empresa Teste) criado
  em aberto, baixado na Conta Teste, estornado em R$ 20,00 e cancelado;
  TR-00001 (Conta Teste → Teste) criada e feita, conferida no extrato,
  cancelada, efetivada pelo "Dar baixa" e cancelada de novo; trava de CNPJ
  diferente; formulário do rendimento sem gravar (as duas contas de
  aplicação são reais).
- **Excluir** (aprovado em 29/09): lixeira na calha da linha em aberto que
  não vem de nota, com confirmação; o baixado cancela a baixa antes.
  Conferido apagando os dois títulos de teste (AV-00005 e TR-00001) — o
  banco ficou sem nenhum título nem linha de teste.

## ⚠️ Nota de 2026-09-29 (4) — o código antigo sai do sistema (decisão 126)

- **Fila, Jobs abertos e campo Projeto da abertura:** a busca acha só pelo
  código atual.
- **Ficha do job** (conferência e Visualizar Jobs): o "Código anterior"
  saiu.
- **`projetos_financeiro.codigo_anterior`** foi esvaziado (migration
  `20260929700001`) e saiu de `ProjetoFinanceiroOpcao`. A coluna saiu do banco
  no mesmo dia (migration `20260929700002`).
- **PDF da PP** que o financeiro abre: só "Job: <código>", sem projeto. As
  47 PPs existentes foram refeitas, com o mesmo número, a mesma data de
  emissão e a mesma foto bancária (ver HANDOFF_JOBS).
- **Não mudou:** o dossiê da PP em Contas a Pagar (`pp-dossie.tsx`) segue
  mostrando o código do projeto como linha secundária, abaixo do código do
  job.

## ⚠️ Nota de 2026-09-29 (5) — baixa parcial e impostos retidos (decisão 125, entrega 3a)

- **Banco (as duas pontas):** o documento aceita várias baixas e só vira
  pago quando a soma delas (líquido + retidos) chega ao valor. A baixa
  segue sendo o lançamento, com o **líquido**; os retidos moram em
  `baixas_retencoes`. Funções novas `baixar_titulo_receber`,
  `baixar_conta_avulsa`, `baixar_parcela_pp` e `cancelar_baixa_lancamento`;
  as `dar_baixa_*` e `cancelar_baixa_*` antigas delegam (baixam o que falta
  / cancelam a mais recente). Sem os índices de uma baixa viva por título,
  parcela e avulsa. `vw_a_pagar` e `vw_fluxo_caixa` projetam só o que falta.
- **Títulos a Receber:** situação **Parcial** (chip próprio), linha com
  "recebido · falta" e retidos, diálogo com o bloco "Valor a dar baixa"
  (`components/financeiro/valor-da-baixa.tsx`) e popup do olho com um
  cartão por baixa, cada um com Estornar e Cancelar, e "Dar baixa no
  restante". Leitura das baixas em `lib/data/baixas-do-documento.ts`.
- **Títulos a Pagar ainda não mudou na tela** (entrega 3b): o popup usa o
  formato novo com uma baixa só. O banco já aceita a parcial e a retenção
  no pagar, e já recusa onde só cabe o valor inteiro (folha, PP de verba,
  cartão, remessa).
- **Home:** "previsto a receber" desconta as baixas parciais.
- **Conferido no navegador (29/09/2026)** no TES-1001/26 NF 1 2/2 e num
  recebimento avulso de teste, tudo desfeito no fim. Detalhe na decisão 125.

## ⚠️ Nota de 2026-09-29 (6) — baixa parcial e impostos retidos em Títulos a Pagar (decisão 125, entrega 3b)

- **Títulos a Pagar:** chip "Parciais", linha parcial ("pago · falta",
  retidos "a recolher"), resumo com o que falta e os pagos por baixa na data
  dela, diálogo de baixa com o bloco "Valor a dar baixa" e popup com
  "Baixar o restante". Regras de onde cabe parcial/retenção em
  `motivoSemParcialDa` e no `alvoBaixa` de `titulos-pagar-list.tsx`.
- **Página:** lê todas as baixas (com retidos), os itens de remessa CNAB e a
  última retenção por fornecedor. `TituloRow` ganhou `baixas`, `baixado`,
  `em_remessa`, `eh_verba` e `parte_id`, obrigatórios em todas as origens.
- **Detalhe da avulsa:** "Baixas registradas" e estado parcial; travas de
  editar/excluir/cancelar nas actions (a exclusão agora barra a parcial
  antes de apagar os anexos do Storage).
- **Remessa CNAB:** leva só o que falta (P5).
- **Não mexido:** o `PpsCard` do financeiro de jobs, que soma PP paga pelo
  status, não é usado em tela nenhuma.
- **Conferido no navegador (29/09/2026)** com um lançamento avulso de teste
  (excluído no fim) e a PP-00083, restaurada igual à original.

## ⚠️ Nota de 2026-09-29 (7) — PP com pagamento fora do cadastro (decisão 127)

- **Dossiê da PP** (`pp-dossie.tsx`): três linhas abaixo do fornecedor —
  "Fora do cadastro" com o meio, a chave (ou agência e conta) inteira, o
  motivo que a produção informou.
- **Aprovar** (`aprovar-pp-dialog.tsx`): uma linha obrigatória, "Aprovar
  pagamento fora do cadastro: <chave>". `aprovarPPComData` exige a marcação e
  a grava antes da RPC `aprovar_pp_com_data` (não tocada); a CHECK
  `pp_fora_do_cadastro_aprovado` barra qualquer outro caminho.
- **Remessa CNAB:** a PP fora do cadastro é recusada na geração, com o motivo
  "Pagamento fora do cadastro: pague pelo PDF." (`resolverOrigem` em
  `actions-cnab.ts`, autorizado pelo Tiago). O resto do módulo segue lendo o
  cadastro ao vivo.
- **O PDF** que o financeiro abre é o de sempre, com a chave escolhida no
  campo da chave.
- `PPRow.pagamento_fora_do_cadastro` (obrigatório).

## ⚠️ Nota de 2026-09-29 (8) — recebimento antes da NF (decisão 130, entrega 4)

- **Banco:** origem nova `recebimento_antes_nf` no lançamento; tabela
  `recebimentos_antes_nf` (presa à nota do envio ou ao BV, com o
  lançamento); `registrar_recebimento_antes_nf` e
  `cancelar_recebimento_antes_nf`. `emitir_faturamento`,
  `cancelar_faturamento`, `cancelar_baixa_lancamento` e `vw_fluxo_caixa`
  editadas pela definição publicada (a nota do envio desconta o recebido no
  fluxo). Os CHECKs de origem de `lancamentos_financeiros` ganharam o ramo.
- **Aba Faturamento:** botão de registrar na linha da nota e do BV, selo
  "Recebido antes da NF · R$ X" (abre a lista com o cancelamento), total na
  faixa de resumo. Diálogos em `recebimento-antes-nf-dialog.tsx`, actions em
  `actions-recebimento-antes-nf.ts`, chave `nota:<id>`/`bv:<id>` em
  `chave-info.ts`.
- **Faturar:** parcela 1 travada com o recebido; o resto sai dos vencimentos
  abatidos em ordem. Corrigido de passagem: o calendário da parcela não
  acompanhava o "2×/3×/6×".
- **Títulos a Receber:** marca "Antes da NF" nas baixas da parcela 1
  (`BaixaDoTitulo.antesDaNf`, obrigatório; `false` nas baixas montadas à mão
  do pagar, do cartão e da transferência).
- **Em aberto:** não há cancelamento de NF na tela (o E6 está só no banco);
  apagar BV ou job com recebimento esperando a nota dá o erro cru da FK.
- **Conferido no navegador (29/09/2026)** no TES-1013/26 (NF TESTE-130,
  emitida e cancelada) e no BV do TES-1001/26; nada ficou esperando a nota.

## ⚠️ Nota de 2026-09-29 (9) — categoria "em breve" no combo da abertura (decisão 131)

- O combo "Categoria do job" (abertura e revisão) segue oferecendo as
  categorias do mesmo modelo de planilha do orçamento — resposta do Tiago:
  manter. Com o serviço Mídia, Mídia On entra entre as nacionais.
- **Mídia Off** (`em_breve`) aparece no fim do combo, travada, com o selo
  "Em breve"; `conferirCategoriaDoJob` recusa se ela chegar ao servidor.

## ⚠️ Nota de 2026-09-30 (1) — folha de setembro paga pela remessa (decisão 132)

- **Aprovar folha não mexe mais no salário do cadastro.** A comparação de
  texto (`"12000"` × `"12000.00"`) fazia toda aprovação reabrir o salário com
  o valor da folha; agora compara como número e não propaga nada.
- **Um título por pessoa**, com o rateio de regional dentro (antes, um por
  regional: 2 ou 4 PIX para a mesma pessoa).
- **Pagamento na aprovação:** a seção "Pagamento" do painel mostra a chave e
  a conta que a remessa vai usar e deixa informar ou corrigir; grava no
  cadastro do colaborador.
- **"Devolver para a aprovação"** no título de folha (Títulos a Pagar e página
  do título): apaga o título e reabre a linha. Na página do título, substitui
  "Editar" e "Excluir".
- **Aba Folhas de Pagamento:** selo e filtro de contratação (CLT e estágio em
  âmbar), coluna Pagamento, total do filtrado.
- **Remessa:** filtro por origem; "Marcar todos" marca só o visível com dado.
- **Papel financeiro:** lia o colaborador pela tabela, que a RLS só abre a
  administrador e RH — nome "—", aprovação e remessa falhando. Agora lê e
  grava pelas funções `colaboradores_pagamento` e
  `atualizar_pagamento_colaborador`.
- **Valor com centavos ×100 na aprovação** (`linhaFolhaSchema` tratava o
  ponto decimal como milhar): o AV-00005 de R$ 524.848,00 veio daí, não de
  digitação. Corrigido e testado no navegador; `npm run test:folha`.
- **Aba Folhas de Pagamento, revista no mesmo dia:** nome de A a Z por
  padrão (cabeçalhos Colaborador e Valor ordenam), filtro de regionais igual
  ao da aba de PPs, com as linhas de mais de uma regional num grupo só,
  "Hub · várias regionais" (nome da lista de colaboradores do RH); o painel
  mostra banco, tipo de conta e a forma que a remessa vai usar. Decisão 132,
  §10.
- **Aba aberta antes da publicação fica na versão antiga:** a Vercel mantém
  a aba na publicação em que ela abriu, e as ações dela rodam o código
  antigo. Em 30/09 o Tiago viu a aba de folha sem a seção Pagamento às 03:17,
  dez minutos depois da publicação. Antes de aprovar, recarregar a página.
- **Financeiro sem acesso à Ventura — resolvido:** o "todas" da tela de
  usuários não vale para empresa criada depois. A migration
  `20260930100005` deu a Ventura aos cinco usuários do financeiro. Gerentes
  de produção e produtores seguem sem ela, e empresa nova repete o problema
  (decisão 132, §8).
- Dados da folha de setembro e dos pagamentos: decisão 132, §5.

## ⚠️ Nota de 2026-09-30 (2) — a conferência da abertura mostra só o código do job

- No pop-up "Conferir o job antes de abrir", a linha **Projeto** passou a
  mostrar só o nome do projeto (antes, "nome · código"). O único código do
  pop-up é o do job, na linha **Código**. Pedido do Tiago; o mesmo vale
  para o pop-up do orçamento (ver `HANDOFF_ORCAMENTO.md`, nota de
  2026-09-30 (2)).
- O painel "Dados da produção" da tela de abertura
  (`abertura-form.tsx`) seguiu com "nome · código" até a nota (3) abaixo,
  que o igualou (decisão 135).

## ⚠️ Nota de 2026-09-30 (3) — "Dados da produção" só com o nome do projeto; GP e produtor escolhidos no envio (decisão 135)

- O painel **Dados da produção** da tela de abertura mostra o projeto só
  pelo nome, como os pop-ups de conferência. O único código do painel é o
  do job.
- O **GP e o produtor** que chegam na abertura passam a ser os que a
  produção escolheu no formulário de envio, que agora deixa trocá-los. A
  troca vai também para o orçamento. Detalhes no `HANDOFF_ORCAMENTO.md`,
  nota de 2026-09-30 (4), e na decisão 135.

## ⚠️ Nota de 2026-10-01 — a folha volta a ter baixa pela lista, e não vai para o cartão (revisão da decisão 125)

- **"Baixar" e lápis de data das linhas de folha em Títulos a Pagar voltaram
  a funcionar.** De 21/09 a 01/10 a action recusava a origem "folha" e a tela
  mostrava a mensagem do zod, em inglês. Até 01/10 nenhuma baixa de folha
  tinha sido registrada (17 títulos "A pagar").
- **Folha não se paga com cartão de crédito** (Tiago): na folha, o diálogo
  oferece só PIX, Transferência e Boleto, e `baixar_conta_avulsa` recusa o
  cartão (migration `20261001100001`).
- Os diálogos de baixa e de baixas registradas chamam o título de "Folha de
  pagamento"; a auditoria grava `origem: "folha"`; origem desconhecida
  responde em português.
- Código: `origemSchema` de `actions-titulos.ts` e `titulos-pagar-list.tsx`.
  Conferido sem gravar nada (não existe folha de teste): console com id
  inexistente, diálogo aberto numa linha real sem confirmar, e a trava do
  cartão num bloco SQL desfeito no fim. Detalhes na decisão 125, "Revisão de
  2026-10-01".

## ⚠️ Nota de 2026-10-01 (2) — quem enviou cada coisa aparece para o financeiro (decisão 136, parte 2)

- **Fila de abertura:** a coluna "Enviado" virou "Enviado por" — nome e
  quando. Na linha de errata, o autor e a data da errata mais recente (antes
  era a data de criação do job); na de save, quem pediu; selo "Reenvio"
  quando o job voltou depois da devolução.
- **Conferência:** faixa "Enviado por X em data às hora". No reenvio, quem
  reenviou, o primeiro envio e a caixa "Devolvido pelo Financeiro em …" com
  a justificativa, que não é mais apagada no reenvio.
- **Reprovar** diz quem enviou e que qualquer GP corrige; **recusar save**
  diz quem pediu o save.
- **Tela de abertura:** "Enviado por" com data e hora; no reenvio,
  "Reenviado por" e "Primeiro envio".
- **Faturamento:** a linha do job diz quem enviou para faturamento; a do
  BV, quem confirmou; a nota já faturada, quem enviou cada job. O painel
  Faturar ganhou a faixa do envio, e o apoio da descrição da NF cita o nome.
- **Página do job:** a ficha mostra as etapas com data, hora e autor (envio
  para abertura, abertura, envio para faturamento, encerramento), e o topo
  diz quem enviou para faturamento.
- Migration `20261001400002` (colunas novas em `jobs` e `itens_bv`, coluna
  nova no fim da `vw_faturamento_pendente`). Ver decisão 136, §3.1.

## ⚠️ Nota de 2026-10-01 (3) — histórico de eventos da PP e quem enviou cada uma (decisão 136, parte 3)

- **Lista de PPs:** coluna nova "Enviada por" — nome, data e hora do último
  envio, e o selo "Reenviada" quando a PP voltou depois de rejeitada. No
  filtro "Prestações", quem enviou a prestação.
- **Histórico da PP:** um evento por linha, com hora, vindo da tabela nova
  `pedidos_compra_eventos` (escrita só por gatilho). A rejeição fica com a
  justificativa e não some mais no reenvio.
- **Aprovar PP** e **aprovar prestação:** faixa com quem enviou (ou
  reenviou) e quando; embaixo, quem emitiu / o responsável pela verba e o GP
  responsável do job.
- `enviada_financeiro_em/por` continuam sendo o PRIMEIRO envio (o chat conta
  o prazo por eles); o último sai de `ultimoEnvioDaPP`
  (`lib/data/eventos-da-pp.ts`).
- Migration `20261001400003`. Ver decisão 136, §3.2.

## ⚠️ Nota de 2026-10-01 (4) — cargo de quem escreveu nos chats (decisão 136, parte 4)

- O balão das mensagens mostra "Nome · Cargo" na Comunicação do job e no
  chat das PPs. A área ("Produção"/"Financeiro") continua ao lado da hora.
- O cargo é gravado no envio por gatilho (`jobs_mensagens.autor_papel`,
  migration `20261001400004`); quem muda de papel depois não reescreve o que
  já escreveu. As mensagens antigas receberam o cargo atual do autor.
- Ver decisão 136, §3.3. Com esta parte a decisão 136 está entregue.

## ⚠️ Nota de 2026-10-01 (5) — pagamento fora do cadastro na baixa e na remessa (decisão 137)

- **Tela da PP:** o cartão "Fora do cadastro" diz "Pedido por X · data hora".
- **Dar baixa:** na PP fora do cadastro, o cartão "Pagar fora do cadastro"
  logo abaixo do título (meio, chave ou conta, motivo, quem pediu).
- **Exportar remessa Santander:** coluna "Dados de pagamento" em todas as
  linhas (chave no PIX; banco, agência e conta no TED, acompanhando o
  seletor). A PP fora do cadastro pode ser marcada e o arquivo paga pela
  chave ou conta da PP, com o fornecedor do cadastro como favorecido —
  revisão da 127, que a recusava.
- Lista de PPs e Títulos a Pagar não mudaram (o Tiago recusou os selos).
- Remessa de verdade com a PP fora do cadastro ainda não foi gerada; a troca
  tem teste (`npm run test:cnab-fora`). PP de teste: PP-00102 (TES-1001/26),
  aprovada e a pagar.

## ⚠️ Nota de 2026-10-02 — baixa em lote e a aba Títulos na conciliação (decisão 140)

- **Títulos a Pagar e Títulos a Receber:** coluna de seleção, barra escura
  ("N títulos selecionados · Saem/Entram R$ X") e o diálogo "Dar baixa em N
  títulos" (`components/financeiro/baixa-em-lote.tsx`). Uma data, uma conta e
  uma forma para todos; cada título é baixado pela Server Action de sempre
  (`app/(app)/financeiro/actions-baixa-em-lote.ts`), pelo valor em aberto.
- Fora do lote, com o motivo na caixa: fatura, devolução de verba,
  previsto no cartão, PP fora do cadastro (137), **desembolso** (o tipo dele
  se escolhe na baixa), rendimento e transferência. O servidor recusa as
  origens fora da lista (`ORIGENS_PAGAR_NO_LOTE` / `ORIGENS_RECEBER_NO_LOTE`).
  A folha também ficava fora até 06/10/2026 (ver a nota daquele dia).
- **Conciliação de uma conta:** abas Extrato | Títulos (`&aba=titulos`). A
  aba Títulos é igual para qualquer conta; "Baixar" e o lote abrem com a
  conta da conciliação escolhida (`contaInicial` / `contaPadrao`).
- As consultas de Contas a Pagar e a Receber moraram nas páginas até hoje;
  agora estão em `contas-a-pagar/dados-dos-titulos.ts` e
  `contas-a-receber/dados-dos-titulos.ts`, usadas também pela aba.
  `conciliacao/alvos-da-baixa.ts` repete a regra de quem entra no lote —
  mudou numa lista, muda lá.
- Testado no TES-P001/26 (NF 1, parcelas 1/2 e 2/2) com a Conta Teste: lote
  pela lista, baixa e lote pela aba, cancelamento pelo olho.

## ⚠️ Nota de 2026-10-02 (2) — módulo fiscal, entrega 1: cadastro de impostos, Faturar, envio, aprovação da PP e fornecedor (decisão 139)

- **Banco:** `fiscal_regimes`, `fiscal_estabelecimentos`, `fiscal_cnaes`,
  `fiscal_feriados`, `fiscal_parametros` (carregadas com a planilha de
  impostos), `pedidos_compra_retencoes`; colunas novas em `faturamentos`
  (`estabelecimento_id`, `fiscal_cnae_id`), `pedidos_compra` (`nf_*`,
  `credito_pis_cofins_*`) e `fornecedores` (`regime_tributario` e
  companhia). Funções `registrar_nf_da_pp` e `registrar_fiscal_da_nota`
  (admin/financeiro). Leitura do cadastro: `lib/fiscal/cadastro.ts`;
  cálculos e datas: `lib/fiscal/calculos.ts` e `lib/fiscal/datas.ts`.
- **Faturar:** "Empresa (gerencial)" + **CNPJ emissor** + Nº NF por CNPJ +
  CNAE em lista do CNPJ + "Impostos desta nota". A emissão faz duas
  chamadas: `emitir_faturamento` e depois `registrar_fiscal_da_nota` — se a
  segunda falhar, a nota já saiu e o formulário só deixa fechar.
- **Envio para faturamento:** CNAE sugerido vira lista (grava o texto com o
  subitem em `cnae_sugerido`).
- **Aprovação da PP:** a NF do fornecedor (data, valor, CNPJ tomador) é
  registrada pelo financeiro na coluna "Dados da PP"; o pop-up ganhou
  Retenções na fonte e Crédito de PIS/COFINS. `aprovarPPComData` recusa PP
  com anexo de tipo NF sem a NF registrada.
- **Baixa:** a parcela de PP abre com as alíquotas da aprovação
  (`lerRetencaoDaAprovacao`).
- **NF do fornecedor nos títulos:** campo obrigatório `nf_numero` no
  `TituloRow` de Títulos a Pagar (só a PP preenche, com o número registrado
  na aprovação; as outras origens mandam `null`). A linha mostra "NF 602"
  embaixo do título; o lote (`paraOLote` e a cópia `paraOLoteAPagar`) e a
  aba Títulos (`linhas-da-aba.ts`) mostram "PP-00110 · NF 602".
- **Cuidados:** os 38 fornecedores estão sem regime (retenção abre ligada
  para todos); a remessa CNAB continua pagando o bruto; o modal
  `cancelar-faturamento-modal.tsx` não está ligado a nenhuma tela (a NF de
  teste TESTE-139 foi cancelada pela action, no console).
- Testado no TES-P001/26: NF TESTE-139 (emitida e cancelada), PP-00110
  aprovada com NF 602 e retenções (deixada A pagar, para a demonstração).

## ⚠️ Nota de 2026-10-02 (3) — módulo fiscal, entrega 2: Apuração, Impostos a Pagar e a guia na conciliação (decisão 141)

- **Seção Fiscal** em `/financeiro/fiscal` (abas Apuração e Impostos a
  Pagar; `app/(app)/financeiro/fiscal/`). A guia é calculada por
  `lib/fiscal/apuracao.ts` sobre os fatos de `lib/fiscal/apuracao-fatos.ts`;
  a aprovação grava `fiscal_aprovacoes` e cria `impostos_a_pagar` (+ rateio)
  pela função `aprovar_guia_fiscal`.
- **Baixa da guia** (`baixar_imposto`): um lançamento por parte do rateio
  + um de multa e juros, origem `imposto_baixa`, com `imposto_a_pagar_id`.
  O Extrato agrupa (`lib/data/imposto-extrato.ts`); quem listar lançamentos
  um a um vê N linhas por guia. Cancelar (`cancelar_baixa_imposto`) apaga
  os lançamentos.
- **Anexos** no bucket `impostos` (`<tenant>/guias|comprovantes|correcoes/`).
- **Fluxo de caixa** (`lib/fiscal/fluxo-fiscal.ts`) passa a mostrar o
  cronograma de impostos da abertura (decisão 100) nos jobs reais; previsão
  vencida cai no dia seguinte (a confirmar com o Tiago).
- **Imposto de teste:** "TESTE do sistema (02/10) — não pagar" (PIS,
  setembro/2026, R$ 10,00, Empresa Teste · Teste), A pagar, deixado para a
  demonstração; apagar só com o OK do Tiago (não há cancelamento de título).

## ⚠️ Nota de 2026-10-02 (4) — fiscal: ajustes da tarde (decisão 141 §6)

- **"No fiscal" voltou à baixa em lote** (`components/financeiro/baixa-em-lote.tsx`).
  O diálogo que parecia travar já estava fechado: com o painel do navegador
  de teste escondido, a animação de saída do Radix não roda e o elemento
  fica na tela com `data-state="closed"`. Em teste de diálogo, olhe o
  `data-state`.
- **Aba Títulos da conciliação:** a baixa de NF mostra "CNPJ emissor"
  (`fat_cnpj_emissor` em `TituloRow`, obrigatório; `null` nas avulsas e nas
  notas de antes do módulo fiscal). A coluna Empresa é gerencial nos
  títulos e a PJ nos impostos — documentado, pergunta aberta (141 §5.8).
- **Número da aba Apuração** sempre visível: `contarGuiasAAprovarNoBanco`
  num `Suspense` quando a aba Impostos a Pagar está aberta.
- **Aviso depois de emitir a NF:** `emitirFaturamento` devolve `apuracao`
  (`ApuracaoDaEmissao`) e o texto sai de `avisoDaApuracao`
  (`lib/fiscal/faturar.ts`, com testes). A leitura de `fiscal_aprovacoes`
  só roda em mês encerrado.
- **Dias federais editáveis** (`pis_cofins_dia`, `retencoes_dia`) pela aba
  Vencimentos. Quem lê o dia lê pela vigência no último dia da competência:
  o motor, o "No fiscal", `diaDoPisCofins(cad, emissao)` e
  `vencimentoDasGuiasFederais`. Não leia o parâmetro pela primeira linha.

## ⚠️ Nota de 2026-10-03 — "Novo CNPJ emissor" no cadastro de impostos (decisão 139 §6)

- **Botão** na aba CNPJs (`cadastro-impostos.tsx`): abre o
  `EstabelecimentoDialog` com `estab={null}` — os campos da edição,
  precedidos de Empresa contábil, Tipo, Município, UF e Nome do
  estabelecimento. O lápis continua abrindo o mesmo diálogo, sem mudança.
- **Server Action** `criarEstabelecimento` (`actions.ts`): trava
  admin/financeiro, `novoEstabelecimentoSchema` e
  `problemaDoNovoEstabelecimento` (`lib/validations/fiscal-cadastro.ts`, com
  testes); o diálogo roda os dois antes de enviar. Auditoria
  `fiscal_estabelecimento.criado` com a linha criada; `ordem` = maior + 1.
- **`EmpresaDoCadastro` ganhou `ativo`** (obrigatório): a página lê
  `empresas_contabeis.ativo`, e só as ativas entram na lista do diálogo.
- **Sem migration.** O banco trava nome e CNPJ repetidos, mas não uma
  matriz por PJ (não há índice único no papel): essa trava é só do
  servidor, e duas pessoas cadastrando a matriz ao mesmo tempo ainda
  passariam.

## ⚠️ Nota de 2026-10-03 (2) — remessa de teste PE000031 cancelada

- A PE000031 (02/10, 17:04, conta California Santander, R$ 15.300,00) tinha
  só as 4 PPs de teste do TES (PP-00079, PP-00102, PP-00110, PP-00111) e não
  foi transmitida. Cancelada com o OK do Tiago pela migration
  `20261003100001_cancela_remessa_31_de_teste.sql` (status + auditoria, como
  a PE000029). Enquanto ativa, ela travava a baixa dessas PPs e tirava delas
  a retenção da aprovação (a remessa paga o bruto, pergunta 139 §5.2).
- **Para testes:** gerar remessa com PP de teste trava o TES do mesmo jeito;
  se for preciso, cancelar logo depois.

## ⚠️ Nota de 2026-10-03 (3) — pontos remanescentes do protótipo fiscal (decisão 142)

- **"<PJ> · a apurar no recebimento":** `lib/fiscal/a-apurar.ts` (funções
  puras, com testes) + `a-apurar-dados.ts` (os títulos em aberto das notas
  das PJs no presumido pelo caixa e o já baixado, por
  `vw_baixado_por_documento`). Entra na aba Apuração (`dados.ts`) e no fluxo
  (`saidasAApurar`, origem `a_apurar`). O IRPJ/CSLL projetado chama o motor
  (`guiasIrpjCsllDoTrimestre`) com e sem os recebimentos previstos; o motor
  passou a exportar as regras que a projeção usa, sem mudar o cálculo.
- **Novo CNPJ emissor:** ver a nota (1) de hoje.
- **Fornecedor:** `regime_consulta`, `regime_desde` e `regime_consultado_em`
  gravados a cada consulta do CNPJ (migration `20261002100800`);
  `declaracao_simples_path` ganhou tela e o bucket privado `fornecedores`
  (`<tenant>/declaracoes/`). O arquivo gravado nunca sai do bucket pela
  tela; o que subiu e não foi salvo sai.
- **Arquivos de teste que ficaram:** 1 PDF em `fornecedores/<tenant>/declaracoes/`
  e os comprovantes de 02/10 em `impostos` (o Tiago preferiu deixar).

## ⚠️ Nota de 2026-10-03 (4) — abertura do ANI-1001/26 desfeita

- O orçamento ANI-P002/26-01 (Always On) foi aprovado e enviado com um mês
  só (outubro), quando deveria cobrir o trimestre, e o job ANI-1001/26 foi
  aberto no financeiro em 02/10. A pedido do Tiago, a migration
  `20261003300001_desfaz_abertura_ani_1001.sql` o devolveu à produção
  (`rejeitado_financeiro`, sem motivo escrito: já combinado com a GP).
- **Saiu o que a abertura gravou:** nome financeiro, projeto do financeiro,
  contas, competência, custo previsto, data e autor da abertura; as três
  previsões (desembolso, recebimento, impostos), o rateio e o registro nº 1
  da aba Abertura. O projeto do financeiro ANI-F001/26 só tinha este job e
  foi apagado pelo gatilho da 119 (`projeto_financeiro.apagado_sem_job`).
  Tudo o que saiu está no metadata do evento `job.abertura_desfeita`.
- **Ficou:** código, planilha do job, as 2 PPs geradas (PP-00100 e
  PP-00101, não enviadas ao financeiro), contato de cobrança, orçamento em
  `job_criado` e a v1 aprovada.
- **Depois, pela tela (decisão 128), também a pedido do Tiago:** mudar os
  meses é mudar o orçado. Por isso as 2 PPs foram canceladas na aba de PPs
  e a v1 teve a aprovação cancelada. O orçamento e a v1 estão em
  `em_revisao`, e o job está `cancelado` com `codigo_reservado`. Falta só a
  GP: incluir novembro e dezembro ("Editar meses" / "Copiar itens de outro
  mês"), aprovar e enviar. O job volta como ANI-1001/26, o cancelado vira
  ANI-1001/26-C1, e a produtora gera as PPs de novo, com número novo.
  Depois o financeiro abre de novo e recria o projeto do financeiro.
- Nenhuma tela desfaz abertura (116/117); a guarda do banco barra
  `aberto → rejeitado_financeiro` para quem está logado. Se acontecer de
  novo, o mesmo padrão serve, com as mesmas travas (sem lançamento, nota,
  envio ao faturamento, errata, save ou PP enviada).

## ⚠️ Nota de 2026-10-04 — guia própria do 12.08 e CSLL 6012 (decisão 144)

- **12.08 no lucro real:** o PIS e a COFINS das notas no 12.08 saem em guias
  próprias, "PIS cumulativo · DARF 8109" e "COFINS cumulativa · DARF 2172"
  (chaves `pis_cum|<PJ>|AAAA-MM` e `cofins_cum|…`), sem crédito. Antes, o
  débito delas entrava na guia 6912/5856 e o crédito o abatia. A guia não
  cumulativa ficou com o resto (notas fora do 12.08, créditos, estornos,
  saldo credor), com a mesma chave de antes. Presumido (Hitlab) não mudou.
- **CSLL do lucro real trimestral:** DARF 6012 (era 6773, o do ajuste anual).
- Sem migration e sem dado a corrigir: nenhuma nota real no 12.08 e nenhuma
  guia aprovada até 04/10.

## ⚠️ Nota de 2026-10-04 (2) — remessa pelo líquido, complementar e DARF mínimo (decisão 145)

- **Remessa CNAB:** a parcela de PP com retenção na aprovação sai pelo
  líquido; o item guarda `retido` e `retencoes` (migration
  `20261004100001`). A baixa da parcela em remessa é do que falta, e o
  líquido dela tem de ser o que o banco pagou (`baixar_parcela_pp` confere
  pelo `_item_da_remessa`). Remessa que pagou o valor cheio segue sem
  retenção, como antes. **Para testes:** gerar remessa com PP de teste trava a
  PP até cancelar a remessa (não há tela de cancelar).
- **Complementar:** vence no vencimento legal da guia original
  (`vencimentoDaComplementar`), não mais 5 dias depois da aprovação.
- **DARF mínimo:** guia federal abaixo de R$ 10,00 fica zerada e passa para a
  guia seguinte do mesmo código (`aplicarDarfMinimo`).

## ⚠️ Nota de 2026-10-04 (3) — guia sem notas e LC 224 (decisão 145, itens 6 e 7)

- **Guia aprovada que perde os fatos** (notas canceladas depois): não some
  mais; sai zerada, como diferença para menos, com `AVISO_SEM_FATOS`. O que
  fazer é à mão: em Impostos a Pagar, o título em aberto ganhou "Cancelar
  imposto" (status `cancelado`, motivo de 10 caracteres,
  `cancelar_imposto_a_pagar`, migration `20261004100002`). Pago não se
  cancela. Quem lê `impostos_a_pagar` filtra `status = 'a_pagar'`.
- **LC 224 na Hitlab:** `lc224DoTrimestre` segue a IN RFB 2.305 (art. 15,
  redação da IN 2.306): limite de R$ 1,25 mi por trimestre com a sobra do ano,
  ajuste no 4º trimestre (com a dedução do pago a mais) e a CSLL só desde
  abril/2026. A receita de jan–set/2026 vem de `fiscal_receitas_anteriores`
  (Cadastros › Impostos › Parâmetros; só admin e financeiro leem, migrations
  `20261004100003` e `20261004100004`). **Ainda vazia:** até o financeiro
  informar, vale o limite do próprio trimestre, e a guia avisa.

## ⚠️ Nota de 2026-10-04 (4) — crédito pelo rateio proporcional (decisão 146)

- **O crédito de PIS/COFINS não olha mais o job.** Toda NF de fornecedor PJ
  com tomador no lucro real dá o crédito cheio no mês da emissão; a guia não
  cumulativa tira a parte da receita do mês no 12.08 numa linha só
  (`rateio_credito`, "Parte do 12.08 na receita do mês"), pela receita das
  notas emitidas no mês em todos os CNPJs da PJ (Lei 10.833/2003, art. 3º,
  § 8º, II). Saíram o "a confirmar", o estorno do job faturado no 12.08 e a
  leitura das notas de saída dos jobs no Aprovar PP.
- A estimativa de IRPJ/CSLL do lucro real usa o crédito de cada mês já com o
  rateio do mês. Guia não cumulativa sem nota no mês reparte pelas empresas
  dos jobs dos custos com crédito (a aprovação com valor precisa do rateio).
- Mês sem receita nenhuma: o crédito fica inteiro (sem receita do 12.08 a
  tirar) — **confirmar com a contabilidade**, junto do método declarado na
  EFD-Contribuições de 2026 (0110), que vale para o ano inteiro.
- Sem migration e sem dado a corrigir: nenhuma nota real com CNAE fiscal e
  nenhuma guia aprovada até 04/10. O grupo da memória guardada nas aprovações
  passou de `estorno` para `rateio_credito`; não havia aprovação gravada.

## ⚠️ Nota de 2026-10-06 — folha no lote e uma origem por lote (revisão da decisão 140)

- **A folha entra na baixa em lote.** A caixa dizia "Folha tem baixa
  própria", mas a baixa dela é a do avulso (`baixar_conta_avulsa`); o lote
  já paga só o valor inteiro e nunca no cartão. O centro de custo é o da
  folha (Despesa com Pessoal), não o do lote. Saiu de `motivoForaDoLote`
  (Títulos a Pagar) e da cópia `motivoForaDoLoteAPagar`
  (`conciliacao/alvos-da-baixa.ts`).
- **Uma origem por lote** (pedido do Tiago em 05/10/2026): origem = chip da
  tela (PP, Avulso, Folha, Recorrência; Nota fiscal, Recebimento avulso;
  Imposto). O primeiro marcado desliga os de outra origem; o cabeçalho
  marca todos da origem já marcada e, sem nada marcado numa lista com várias
  origens, fica desligado pedindo a escolha. O schema do lote recusa o
  misto. `useSelecao` agora recebe `{ chave, origem }` (`elegivelDoLote`) e
  devolve `cabecalho` pronto para `CaixaDoCabecalho`; a regra pura é
  `selecaoPorOrigem` (`lib/financeiro/baixa-em-lote.ts`), com teste.
- Conferido no navegador sem gravar (Títulos a Pagar e aba Títulos da
  conciliação) e a trava do servidor pelo console. Ver decisão 140, §6.
- **Risco em aberto:** lote de 112 folhas numa chamada só pode passar do
  tempo da função na Vercel (sem `maxDuration` no projeto). O que já baixou
  fica, o resto volta para a lista; não duplica. Sugestão: mandar em partes.


## ⚠️ Nota de 2026-10-06 (2) — a abertura do mensal chega com as datas de recebimento de cada mês (decisão 149)

- **Fee e Always On**: a produção agora envia uma data de recebimento por
  mês (`jobs.recebimento_previsto_por_mes`). Na abertura, as "Parcelas de
  recebimento" nascem com essas datas — até aqui nasciam vazias, esperando
  o "Dia do recebimento" (`recebimentoEnviadoPorMes` em `curva.ts`). O
  financeiro continua mudando cada data à vontade.
- "Dados da produção" e o diálogo de conferência da fila mostram
  "Recebimento de outubro", "Recebimento de novembro"… no lugar do
  "Recebimento em" (`linhasDoRecebimentoEnviado` em `formatos.ts`).
- Fee e Always On enviados daqui em diante não têm data de evento: não
  aparecem marcados num dia da grade do Calendário de Jobs (seguem
  contando como ativos entre início e fim). Ver decisão 149.

## ⚠️ Nota de 2026-10-07 — a NF do fornecedor com cadastro próprio (decisão 152)

- A NF do fornecedor virou cadastro próprio (`notas_fiscais_fornecedor`),
  identificado por fornecedor + número. Uma nota pode cobrir mais de uma
  PP; cada PP guarda a sua parte (`pedidos_compra_anexos.nf_valor_na_pp`).
- **A nota conta uma vez só, pelo total**, quando a 1ª PP que a traz é
  aprovada. A 2ª PP mostra "Registrada na aprovação da PP-…" e o crédito
  "já na apuração". As retenções da PP (CSRF, IRRF) usam a parte dela.
- Na aprovação, os dados de cada NF vêm preenchidos pela produção e são
  editáveis; a correção vale para todas as PPs da nota.
  `registrar_notas_fiscais_da_pp` substitui `registrar_nf_da_pp` (que fica
  no banco sem uso). As colunas `pedidos_compra.nf_*` ficam como histórico.
- A Apuração lê as notas registradas: uma nota conta enquanto ao menos uma
  PP aprovada ou paga a cobre.
- Rejeitar e reprovar PP: a produção agora cancela e refaz a PP, com outro
  código (decisão 153). Os textos dos dois diálogos mudaram.
- Pendência pedida pelo Tiago para depois desta entrega: mapear as PPs com
  mais de uma NF anexada ainda não registradas, para registro retroativo.

## ⚠️ Nota de 2026-10-07 (2) — save na abertura: aviso do job aberto, custo zero do save e a Rentabilidade da planilha

Achados no protótipo da aprovação do save dentro da abertura, testados no TES.

- **Aviso do job aberto pago por save.**
  - **Antes:** `financeiro/jobs/[jobId]/page.tsx` montava o `AberturaForm` sem `saveConsumido`, que era opcional e valia 0. O job aberto pago com saldo de save de outro job dizia "Todo o valor deste job é pago diretamente pelo cliente ao fornecedor".
  - **Agora:** a página soma `jobs_itens_orcado.save_consumido` dos itens que já carrega, como faz a página da abertura. A prop virou obrigatória, e o `tsc` acusa quem esquecer de passá-la.
- **Custo zero explicado pelo save.**
  - Prop nova obrigatória `linhasDoSave` (`linhasDoSave(itens)` em `abertura-de-job/dados.ts`; a linha cancelada não conta).
  - **Job todo em save:** o cartão de custo diz "Todas as linhas estão em save — o custo nasce no job que consumir o saldo.", e o aviso âmbar explica que o serviço acontece no job que consumir o saldo.
  - **Save com itens de calha BV:** um texto que cita os dois.
  - **Sem save:** fica o texto de antes.
  - Os textos foram escolhidos pelo Tiago na sessão "Corrigir o aviso de save no job aberto". O trabalho dela foi terminado e registrado aqui.
- **Rentabilidade = valor do job − impostos − custo planejado**, a conta do resultado operacional planejado da planilha (Tiago, 07/10/2026; revisão da decisão 100 §4).
  - A prop `resultadoPlanilha` saiu. Entrou `rentabilidade: { valorJob, deducoes, custoPlanejado }`.
  - A conta por extenso no rodapé das Previsões mostra os três números. O selo "Bate com… / Planilha interna: …" saiu.
- **Testado no dev do worktree, logado como administrador:**
  - TES-1007/26 (todo em save): texto novo do custo e Rentabilidade R$ 0,00;
  - TES-1004/26 (consome R$ 1.000): Rentabilidade R$ 1.600,00 · 22,99%, igual ao "Resultado op. (planejado)" do cabeçalho (R$ 1.600,00 · 23,0%);
  - abertura do TES-1012/26: R$ 32.000,00 = 139.182,30 − 27.182,30 − 80.000,00.
- **Conferido na tela em 08/10/2026** no TES-1023/26, o job aberto pago só por save (ver a nota de 2026-10-08). Até ali o aviso "pago com saldo em save" do job aberto tinha sido conferido só pelo valor que a página passa ao formulário, porque não havia no banco um job aberto com faturamento zero e consumo de save.

## ⚠️ Nota de 2026-10-07 (3) — o save que vem com o job é aprovado na abertura (decisão 155)

- **Formulário "Abrir job no financeiro":**
  - bloco novo "Saves deste job · N", logo depois das Previsões, com o resumo por tipo, o selo do modo inteiro (decisão 154) e as linhas (recolhidas em 3 quando passam de 5);
  - uma caixa por tipo presente, "Aprovar save gerado" e "Aprovar consumo de save". Sem as caixas marcadas, o "Abrir job no financeiro" não libera, e o rodapé diz o que falta;
  - na confirmação, a linha "Saves aprovados com a abertura" e o botão "Sim, abrir job e aprovar os saves".
- **`abrirJobNoFinanceiro(jobId, payload, { gera, consumo })`:**
  - confere as caixas contra as linhas do job ANTES de abrir, e recusa com a mesma mensagem do rodapé;
  - depois de abrir, chama `save_aprovar_na_abertura` (migration `20261007950001`), que cria os pedidos e os aprova numa transação só. A auditoria é `save.pedido.aprovado` com `na: "abertura"`;
  - se a aprovação falhar, os pedidos vão para a faixa Saves pelo caminho de antes, e a mensagem avisa.
- **Atalho "Visualizar planilha do {código}"** para cada job de origem do consumo, logo abaixo do "Visualizar planilha interna". Ele abre a Planilha Interna do outro job em pop-up, em leitura (`planilha-da-origem.tsx`, por streaming).
- **Job aberto:** o mesmo bloco em leitura, com "Aprovado por {nome} em {data}" e a situação de cada pedido.
- **Conferência da fila e marca na linha:**
  - o texto passou a "São aprovados junto com a abertura do job, no formulário de abertura…";
  - a linha da fila ganhou "Orçamento inteiro em save", "Orçamento inteiro pago pelo saldo do {código}" ou "N linhas com save".
- **Testado** em TES-1023/26 (consumo) e TES-1024/26 (gera inteiro). Detalhes na decisão 155.

## ⚠️ Nota de 2026-10-07 (4) — o ISS da NF já registrada trava na aprovação (decisão 152)

- Na aprovação de uma PP cuja NF outra PP já registrou, o ISS das retenções
  vem com a alíquota daquela aprovação e não se edita; com ISS acima de
  zero, "Reter na fonte" não desliga.
- O servidor confere: `registrar_notas_fiscais_da_pp` recusa, com retenção,
  ISS diferente do da nota (migration `20261007300005`).

## ⚠️ Nota de 2026-10-07 (5) — fornecedor: declaração do Simples só na página, e "Lucro Real ou Presumido" (decisão 142 §5)

- **O cadastro rápido** (o "+" da PP, o do BV e o pop-up do veículo) não
  mostra mais a caixa "Declaração de optante recebida" nem o "Arquivo da
  declaração". Os dois ficam só na página do cadastro. Editar pelo pop-up
  não apaga o que o cadastro tem.
- **"Normal (Lucro Real ou Presumido)" virou "Lucro Real ou Presumido"** no
  cadastro, no dossiê da PP, no pop-up de aprovação e no aviso âmbar de
  "Alterado manualmente". O valor gravado continua `normal`.
- **A nota azul do regime normal saiu.** Simples e MEI mantêm a deles.
- **Motivo:** os dois arquivos de declaração gravados até hoje eram outra
  coisa (a DANFE da Dome e um print da consulta do CNPJ da Alecal).
- Sem migration. Conferido no `/fornecedores/novo`, no "+" da PP do
  TES-1014/26 e na PP-00132.

## ⚠️ Nota de 2026-10-07 (6) — financeiro na tela de fornecedores; nota do Simples fora do cadastro rápido (decisão 142 §5)

- **O financeiro ganhou a tela de Fornecedores:** pode criar, editar,
  inativar, e marcar e anexar a declaração do Simples
  (`cadastros.fornecedores.editar` = administrador e financeiro). O cadastro
  rápido da PP continua fora para ele. Sem migration: a RLS já liberava.
- **A nota azul do Simples saiu do cadastro rápido**, junto com a
  declaração. O MEI mantém a dele.
- **Os arquivos errados da Dome e da Alecal saíram dos cadastros** pelo ✕
  da página. Ficaram no bucket, e a auditoria registra "retirado".
- Não houve teste logado como financeiro (falta a senha). Conferido na
  matriz de permissões e no `test:permissoes`.

## ⚠️ Nota de 2026-10-07 (7) — financeiro em Clientes e Veículos; aviso de mercadoria na aprovação da PP (decisão 142 §5)

- **O financeiro ganhou a tela de Clientes:** cria, edita, inativa e
  reativa (`cadastros.clientes.editar` = administrador e financeiro). O
  cadastro rápido do projeto continua só com administrador e GP.
- **Veículos de mídia** já gravavam pelas actions de fornecedores, então o
  financeiro tem acesso desde a nota (6). A matriz de permissões ganhou a
  linha deles.
- **Aprovar PP:** com "Reter na fonte" ligado, um aviso âmbar diz que a
  retenção só vale para serviço e que nota de mercadoria (DANFE, NF-e) não
  tem retenção de PIS/COFINS/CSLL, IR nem ISS. Na prática, isso só acontece
  no Lucro Real ou Presumido e no sem regime: no Simples e no MEI a chave
  já fica travada.
- Sem migration. Conferido na PP-00132 (aviso aparece e some), na PP-00135
  (MEI, sem aviso) e na matriz.

## ⚠️ Nota de 2026-10-07 (8) — a retenção da aprovação da PP começa desligada (decisões 139 e 142 §5)

- **"Reter na fonte" não vem mais ligado no Lucro Real ou Presumido** (nem no
  sem regime). Antes vinha ligado, com PIS 0,65%, COFINS 3%, CSLL 1% e IRRF
  1,5%. Agora o financeiro liga e preenche caso a caso, olhando a nota.
- **Ligar abre a grade de alíquotas em branco**, com o aviso de mercadoria,
  "Nenhum imposto informado" e o "Repetir as da PP anterior (mesmo
  fornecedor)".
- **Continua igual:** Simples/MEI e cartão ficam travados sem retenção. A NF
  que outra PP já registrou com ISS retido nasce com a chave ligada, só com
  aquele ISS (decisão 152). Esse caso não tinha PP para testar na tela.
- A baixa do título só repete o que a aprovação decidiu: não mudou.
- Conferido na PP-00132, fechada sem aprovar.

## ⚠️ Nota de 2026-10-07 (9) — NF corrigida pela produção; a parte vai até o valor da PP (revisão da decisão 152)

- **A produção corrige a NF da PP em avaliação** sem o financeiro aprovar:
  a parte da PP sempre, e os dados da nota enquanto ela não foi registrada.
  O financeiro também pode, pelo mesmo botão na página do job.
- **Aprovar PP:** quando a NF foi corrigida depois do envio, uma faixa âmbar
  "NF corrigida por … em …" com o que mudou aparece logo abaixo de "Enviada
  por". O histórico da PP ganhou o evento "NF corrigida" (sem aspas: o
  texto é do sistema).
- **A soma das partes das notas numa PP vai até o valor da PP** também na
  aprovação: a tela barra ("A NF nesta PP (R$ …) passa do valor da PP") e o
  banco confere de novo (`_conferir_partes_da_nota`).
- Conferido na PP-00142 do TES-1014/26, fechada sem aprovar.

## ⚠️ Nota de 2026-10-07 (10) — o CNPJ da PP e a nota em outro CNPJ (decisão 156)

- A PP tem CNPJ próprio (`estabelecimento_id`), separado da empresa
  gerencial. O quadro da nota no Contas a Pagar mostra "CNPJ da PP"; a nota
  em outro CNPJ ganha uma frase vermelha, e o pop-up de aprovação, uma
  faixa vermelha. O CNPJ tomador sugerido é o da PP.
- **Cadastros › Impostos › CNPJs emissores**: o diálogo do CNPJ ganhou
  "Cabeçalho do PDF da PP" (endereço, telefone, e-mail, inscrições), e a
  aba ganhou o quadro "CNPJ da PP por regional" (SS → GoCrazy).
- Falta preencher os dados da GoCrazy, e a baixa ainda não confere a conta
  contra o CNPJ da PP (pendências da decisão 156).

## ⚠️ Nota de 2026-10-08 — aviso do job aberto pago por save conferido na tela

Fecha o "Fica para depois" da nota de 2026-10-07 (2). O código é o do
`b3c0be05`; nada mudou nele.

- **O job de teste:** TES-1023/26 · Teste aviso job pago por save, do
  orçamento `TES-P001/26-26`. Nasceu pelos fluxos da tela:
  - uma linha Cenografia tipo B de R$ 5.000,00, toda paga pelo save do
    TES-1007/26;
  - faturamento previsto R$ 0,00, valor do job R$ 6.959,12, custo previsto
    R$ 4.000,00;
  - aberto no financeiro em 07/10, com o consumo aprovado na abertura
    (decisão 155). O saldo do TES-1007/26 foi todo consumido.
- **Conferido logado como administrador, em `/financeiro/jobs/[id]`:**
  - **TES-1023/26:** a página manda `saveConsumido: 5000` ao formulário.
    O bloco de recebimento diz "Este job é pago com saldo em save de outro
    job — o cliente já pagou por ele numa nota anterior…", e o "pago
    diretamente pelo cliente ao fornecedor" não aparece.
  - **TES-1024/26** (orçamento inteiro em save): o cartão de custo e o
    aviso âmbar mostram o texto de "Todas as linhas estão em save".
- **Continua sem conferir na tela:** o texto de save junto com itens de
  calha BV. Não há job assim no banco.

## ⚠️ Nota de 2026-10-09 — "Editar orçado" troca também o tipo de custo (revisão da decisão 115)

Pedido do Tiago em 08/10/2026, com o AMB-1029/26 na tela "Abrir job no
financeiro". Regra completa na §9 da decisão 115.

- **A coluna Tipo abre no "Editar orçado"**, na abertura e no job aberto,
  com a mesma lista da errata (A a FI). Só na linha **sem nada lançado**:
  sem PP (qualquer situação), sem PP a emitir e sem BV; cancelados não
  contam. Na linha com lançamento o Tipo não abre, e o motivo aparece ao
  passar o mouse. Os valores da linha com PP continuam abrindo (P2).
  Interno, linha vermelha, cancelada, com save e mês com nota seguem
  fechados.
- **Acompanham** os números do job, a previsão de recebimento, os impostos
  e o envio sem nota, como na edição de valor. A curva de desembolso não:
  quando o tipo entra ou sai dos que geram PP, o pop-up avisa quanto o
  custo previsto mudou e onde ajustar a curva.
- **O registro:** o pop-up mostra o de → para do tipo; o card "Alterações
  do Financeiro" ganha o selo "Tipo de custo" e o de → para na coluna Tipo;
  o fio da Comunicação diz "Tipo de custo · item: A · Direto → A ·
  Repasse".
- **Banco:** migration `20261008800001` — coluna
  `jobs_alteracoes_financeiro_itens.tipo_custo_para` (as 32 linhas antigas
  receberam o próprio tipo), função `lancamentos_nas_linhas_do_job`
  (SECURITY DEFINER, porque a RLS das PPs filtra por empresa) e
  `registrar_alteracao_do_financeiro` gravando o tipo e recusando a troca
  com lançamento e no Interno.
- **Conferido:** no TES-1013/26, B → A e de volta, pela tela, com os números
  batendo ao centavo com a conta feita antes (faturamento R$ 1.391,82 →
  R$ 149,12, envio e recebimento acompanhando, carimbo do envio intacto);
  no TES-1014/26, a trava na linha com PP; no AMB-1029/26, o pop-up da
  Flávia de A para AR (R$ 3.303,72 → R$ 8.803,72; custo previsto
  +R$ 5.500,00), descartado sem gravar; no banco, com rollback, as recusas
  com PP e no Interno e a gravação na fila da abertura.
- **Na abertura, de ponta a ponta (TES-1025/26, criado para o teste):** com
  o recebimento já dividido em R$ 100.000,00 + R$ 42.620,85, o Item 2 foi
  de A para B. O formulário da aba Abertura do Job acompanhou sem
  recarregar — parcelas R$ 113.069,96 + R$ 48.191,38, impostos
  R$ 20.713,20 + R$ 8.828,14, custo previsto R$ 94.000 — e a curva pediu
  "Falta R$ 10.000,00", fechada pelo "Distribuir". O job foi aberto e
  gravou as previsões e a foto nº 1 com os números novos. O job ficou
  aberto, no projeto TES-F001/26.

## ⚠️ Nota de 2026-10-09 (2) — PP por boleto, fornecedor sem conta nem PIX (decisão 161)

- **Cadastro de fornecedor e de veículo**: conta e PIX deixaram de ser abas
  e viraram dois blocos sempre à vista, e entrou a marcação **"Sem conta nem
  PIX no cadastro"** (`fornecedores.sem_dados_pagamento`, migration
  `20261009200001`, com CHECK que impede conta ou PIX junto da marcação).
  Marcada, o salvar grava conta e PIX vazios; a auditoria leva a marcação.
  A página "Novo fornecedor" diz "o pagamento" em vez de "uma forma de
  pagamento". Na lista de Veículos, o veículo marcado não mostra o selo
  "Sem pagamento".
- **PP por boleto no financeiro**: o cartão "Fora do cadastro" mostra
  "Boleto · Pagar pelo boleto anexado" e a aprovação continua pedindo a
  marcação "Aprovar pagamento fora do cadastro". A foto do pagamento é o
  cadastro, e o asterisco da 067 não acende. O motivo só aparece nas PPs
  antigas.
- **Remessa**: a parcela de PP por boleto não aparece na lista da remessa e
  `resolverOrigem` a recusa ("pague pelo boleto anexado") — o gerador não
  tem o segmento J. `aplicarForaDoCadastroNaRemessa` lança erro se um boleto
  chegar até ela (`npm run test:cnab-fora` cobre).

## ⚠️ Nota de 2026-10-09 (3) — Verba de Alimentação e Verba de Transporte (decisão 164)

- **Listas e dossiê:** "Verba de Alimentação — Fulano" / "Verba de
  Transporte — Fulano" no lugar de "Verba de Produção — …"; o rótulo do
  dossiê é "Titular da verba" (ou "Titular da verba (terceiro)").
  `dados-dos-titulos.ts` lê `tipo_verba`, `verba_titular_tipo` e
  `verba_titular_nome`, e `responsavel_nome` passa a ser quem recebe a verba
  (o responsável na produção, o titular nas outras).
- **Títulos a Pagar:** a parcela da verba paga a uma pessoa mostra "Verba —
  Fulano" (antes "—"), como o estorno já mostrava.
- **Aprovação da prestação:** a referência diz "Titular da verba: …" na
  alimentação e no transporte.
- **Pagamento:** a verba paga a uma pessoa não traz meio de pagamento — o
  financeiro escolhe em "Como vai ser pago", como na verba de produção. A
  verba de um terceiro traz o pagamento do fornecedor (cadastro, chave
  aleatória ou boleto) e pode ir na remessa; sem retenção, como toda verba.
- ⚠️ **Revisto pela decisão 171 (2026-10-14):** a PP de verba paga a um
  colaborador do RH passa a trazer no PDF a conta e o PIX da ficha do RH; a
  verba de produção também tem titular. Ver a nota de 2026-10-14.

## ⚠️ Nota de 2026-10-09 (4) — Regime e CNAE obrigatórios no cadastro de fornecedor (decisão 166)

- O cadastro de fornecedor e de veículo exige, na pessoa jurídica, o
  **regime tributário** — Lucro Real e Lucro Presumido agora são opções
  separadas; o legado "Lucro Real ou Presumido" (`normal`) não se escolhe
  mais (revisto em 15/10/2026 pela decisão 179: de novo uma opção só,
  "Lucro Presumido ou Real") — e o **CNAE** (`fornecedores.cnae`, a lista inteira do IBGE em
  `lib/fiscal/cnaes.ts`, com busca). A consulta do CNPJ preenche o CNAE
  principal e, no Simples e no MEI, o regime.
- O cadastro antigo (sem CNAE) abre com o regime vazio na tela, "Antes: …"
  embaixo e os campos que faltam em vermelho; o banco guarda o regime antigo
  até alguém salvar.
- **Aprovação da PP**: o regime continua vindo do cadastro. Real e
  Presumido aparecem pelo nome ("Lucro Real", "Lucro Presumido") e seguem a
  regra de retenção do regime normal (`nf-da-pp.ts`, `calculos.ts`). Desde
  15/10/2026 (decisão 179), "Lucro Presumido ou Real".
- Em 09/10/2026, os 31 fornecedores sem regime que tinham PP lançada
  receberam o regime pela consulta do CNPJ (15 Simples, 9 MEI, 7 "Lucro Real
  ou Presumido"); os 9 que já tinham bateram com a consulta. Migration
  `20261009500002`.

## ⚠️ Nota de 2026-10-10 — Filtro e ordem pelo título da coluna nas listas do financeiro e nos cadastros (decisão 165)

- **A regra** está na decisão 165: o título da coluna filtra e ordena (o
  cartão da aba PPs), os filtros de cima continuam e valem antes, a lista
  guarda a intenção ("só estes" × "todos menos estes", inclusive o grupo
  inteiro da árvore), e filtros e ordem ficam na aba do navegador, por tela.
  A conta mora em `lib/calculos/filtro-de-coluna.ts` (12 testes:
  `node --import tsx --test lib/calculos/filtro-de-coluna.test.ts`); o
  gancho é `useFiltrosDeColuna` em `components/ui/filtro-de-coluna.tsx`.
- **Telas:** Abertura de Job (fila, Visualizar Jobs nas duas arrumações,
  Calendário › Jobs ativos numa data — o Select "Ordenação" saiu), Contas a
  Pagar (Títulos, PPs, Desembolsos, Recorrências, Folhas, capa e fatura do
  Cartão), Contas a Receber (Faturamento e Títulos), Conciliação (contas,
  planilha do banco e títulos), Fiscal (Apuração e Impostos) e os cadastros
  de Clientes, Fornecedores e Veículos. Desembolsos, Recorrências, Folhas,
  Clientes e Fornecedores são da frente do Antonio; o Tiago autorizou.
- **Comportamento que mudou:** na Apuração, "Aprovar as N guias pelo valor
  calculado" aprova só as guias visíveis (antes, a competência inteira). Os
  totais de Visualizar Jobs e o subtotal das contas bancárias seguem o
  filtro; os resumos de caixa não. A planilha do banco e a fatura do cartão
  ganham o rodapé "Total do filtro". Trocar conta, período ou fatura zera.
- **Larguras:** Títulos a Pagar, Parcela 5% → 6% e Título 16% → 15%;
  Calendário, Custo previsto 118 px e Valor do job 114 px.
- **Conferido no navegador (logado como administrador):**
  - Visualizar Jobs: desmarcar "Aguardando envio" no Faturamento deixou 8
    de 58, os totais acompanharam, e o filtro seguiu no "Por job".
  - Títulos a Pagar: sem "PPs" na Origem, "Pagos" mostrou 1 de 11 (só o
    título que não é PP); "só Avulsos" não mostrou nada em "Pagos" (nenhum
    avulso pago). PPs: sem "Em avaliação", o chip "Aprovadas" mostrou as 17.
  - Cartão ZZ Teste: Fornecedor filtrado mostrou "Total do filtro · 0 de 2
    itens"; a competência anterior abriu sem filtro.
  - Conciliação (Conta Teste): sem setembro, 1 de 3 lançamentos com "Total
    do filtro"; trocar o "de" zerou. Títulos filtraram pelo Tipo.
  - Fiscal, Contas a Receber, Calendário, fila, Clientes, Fornecedores
    ("incompletos" na busca do Nome achou 7 de 54) e Veículos filtraram,
    ordenaram e limparam.
  - Recorrências e Folhas não têm dado no banco hoje; ficaram conferidas
    só no protótipo (https://claude.ai/artifact/KG3njc42J14gkMDfepzRtP).

## ⚠️ Nota de 2026-10-10 (2) — três defeitos de tela antigos, achados na decisão 165

- **Títulos a Pagar:** no título parcialmente pago, "pago R$ … · falta
  R$ …" passava da coluna Valor e invadia a Parcela (a célula é `nowrap`).
  Agora a linha quebra entre as partes, nunca no meio de um valor; o mesmo
  para "… retidos · a recolher". Conferido no protótipo montado com o
  código do worktree (não há título parcial nem com retenção no banco hoje):
  as duas linhas terminam dentro da coluna e o "1/2" fica livre.
- **Calendário de Jobs › Jobs ativos numa data:** Regional, GP e
  Agrupamento ocupavam uma linha inteira cada (Combobox e Select são
  `w-full` e o campo não tinha largura). Agora 180, 220 e 190 px, na mesma
  linha da busca. E a faixa do grupo ("Todos os jobs ativos · 6") parava
  antes da coluna Evento: era um `<button>`, que não estica como `div`;
  ganhou `w-full`. Conferido logado: os quatro campos na mesma linha e a
  faixa com a largura do cabeçalho.

## ⚠️ Nota de 2026-10-10 (3) — GP, produtor e freelancer editam o fornecedor pendente (revisão da decisão 166)

- Enquanto o cadastro do fornecedor estiver pendente para gerar PP (sem
  regime, com o legado "Lucro Real ou Presumido" ou sem CNAE), quem gera PP
  edita o cadastro inteiro pelo lápis do campo Fornecedor da PP — conta e
  PIX inclusive. Completo, só administrador e financeiro alteram, como antes.
- O aviso das PPs já no financeiro ao trocar conta ou PIX (decisão 067) vale
  para eles também: a PP enviada continua pagando pela foto que guardou.

## ⚠️ Nota de 2026-10-13 — Abertura do job de Mídia Off (decisão 167)

- O job de Mídia Off chega à fila de abertura. Os números são os da conta
  da mídia: **custo previsto** = as notas dos veículos em A · Repasse ("…que
  a California paga — no A · Direto o veículo cobra do cliente"; zero no job
  só com A · Direto, que abre sem curva); **impostos previstos** = alíquota ×
  honorários ("…sobre os honorários"); **recebimento** = uma parcela por mês,
  com o faturamento de cada mês.
- `custoPrevistoDoFinanceiro`, `abrirJobNoFinanceiro` e `impostoDoJob`
  leem a mídia por `lerMidiaDoJob` / `lerFechamentoMidiaDoJob`
  (`lib/data/midia-do-job.ts`). A aba Planilha Interna da abertura e do job
  no financeiro mostra a planilha da mídia, só leitura.
- O "Editar orçado" não vale para o job de mídia nesta entrega (o servidor
  recusa; a tela não mostra).
- O envio de faturamento do job de mídia chega por mês, e o do último mês
  encerra o job junto.
- **Relatórios de Rentabilidade e de Faturamento** (`vw_job_rentabilidade`,
  migration `20261013500002`): no job de mídia, imposto = alíquota ×
  honorários (o realizado, nos meses enviados) e custo = as PPs do
  repasse; o A · Direto fica fora do custo. Os outros jobs não mudaram
  (59 linhas conferidas iguais). O job de mídia **sem A · Repasse** mostra o
  resultado mesmo sem custo (coluna `resultado_sem_custo`, migration
  `20261013500003`; `computarResultado`): TES-1027/26 = R$ 675,95 e 80,5%
  (÷ faturamento, a base do relatório). Com Repasse, "—" até a PP do
  repasse. O Tiago revisa a base do % quando tratar dos relatórios.

## ⚠️ Nota de 2026-10-13 — Cancelamentos na Abertura de Job (decisão 169)

- **Faixa "Cancelamentos"** no topo da fila "Jobs aguardando abertura",
  antes de erratas e aberturas novas, com o botão "Revisar" (era
  "Revisar cancelamento" até 14/10/2026)
  (`cancelamento-na-fila.tsx`, dados em `cancelamentos.ts`). A contagem da
  aba e o resumo ("1 cancelamento a decidir") somam os pedidos.
- **Pop-up de revisão:** quem pediu e o motivo, dados do job com a regional,
  "O que o cancelamento desfaz" (recebimento, custo e impostos previstos, e o
  projeto financeiro que fica inativo) e "Visualizar job", que abre
  `/financeiro/jobs/[jobId]?aba=planilha&revisar=…` na Planilha Interna, com
  a faixa do pedido. O Voltar de lá reabre o pop-up (`?revisar=` na fila).
- **Recusar** pede justificativa; **Aprovar** abre a confirmação com a
  observação opcional. A aprovação (`aprovar_cancelamento_do_job`) põe o job
  em `cancelado`, deixa as previsões gravadas (o fluxo de caixa já ignora o
  cancelado), inativa o projeto financeiro sem outro job vivo e guarda a foto
  do que saiu das contas.
- **Visualizar Jobs** e a página do job no financeiro mostram o selo
  "Cancelamento solicitado" enquanto o pedido está pendente.
- O card da Central Financeira (`app/(app)/financeiro/page.tsx`) **não** conta
  os pedidos: ficou de fora de propósito.

## ⚠️ Nota de 2026-10-14 — A edição do orçado na fila da abertura entra no valor inicial (revisão da decisão 115)

Pedido do Tiago em 13/10/2026, com o AMB-1030/26: o financeiro ajustou
R$ 0,89 numa linha um minuto antes de abrir o job, e o cabeçalho mostrou
"inicial R$ 229.998,76" × "atual R$ 230.000,00". Regra completa na §10 da
decisão 115.

- **Na fila da abertura**, a edição do orçado leva junto a foto da
  abertura (`valor_job_abertura`, `faturamento_previsto_abertura`): o job
  abre com o valor editado, e o cabeçalho, o card de Erratas e o
  Resultado op. (planejado) partem dele. **Depois da abertura**, nada muda:
  a edição aparece como "atual", como antes.
- **O "inicial" da tela** é a versão aprovada com as edições da fila
  aplicadas (`itensDaVersaoComAsEdicoesDaFila`), na conta do job e no
  orçado de cada linha na abertura.
- **Banco:** migration `20261013800001` — `registrar_alteracao_do_financeiro`
  grava a foto quando o job está em `aguardando_abertura`, e o retroativo
  nos 10 jobs que tiveram edição na fila (8 reais e 2 de teste), autorizado
  pelo Tiago: AMB-1006, 1007, 1008, 1029 e 1030, ANI-1011, ASO-1004,
  EDU-1001 (todos /26) ficaram com um valor só no cabeçalho.
- **Conferido:** a conta, com as funções do código sobre os dados do
  banco, reproduz o valor gravado ao centavo nos 10; a função, por
  simulação desfeita no TES-1012/26 (fila: a foto anda) e no TES-1013/26
  (aberto: a foto fica); a tela, logada, no AMB-1030/26, TES-1025/26,
  TES-1014/26 (a errata continua dividindo) e AMB-1008/26.
- **Em aberto:** no AMB-1008/26 o planejado das 5 influenciadoras zeradas na
  fila (R$ 20.450,00) continua no custo planejado, e o Resultado op.
  (planejado) foi de R$ 54.596,80 para R$ 31.290,10.

## ⚠️ Nota de 2026-10-14 — A conta do RH na PP do colaborador, e a verba de produção com titular (decisão 171)

- **PDF da PP de verba paga a um colaborador do RH:** ganha o bloco "DADOS
  BANCÁRIOS DO TITULAR DA VERBA PARA PAGAMENTO" (banco, agência, conta, tipo
  de conta, nome, CPF, tipo e chave PIX), com os dados da ficha do RH no
  momento da geração. O financeiro paga por ele: a ficha do RH continua
  fechada para o papel financeiro. Sem conta nem PIX no RH, e no freela, o
  bloco não sai e o financeiro decide em "Como vai ser pago", como antes.
- **A cópia mora na PP** (colunas da foto do fornecedor + `verba_titular_cpf`),
  tirada por um gatilho do banco. O asterisco da decisão 067 não se aplica
  (é só do cadastro de fornecedor).
- **Remessa:** continua só para PP com fornecedor (decisão do Tiago: "não
  agora"). A verba do colaborador é paga manualmente.
- **Verba de produção:** passa a ter titular (colaborador, freela ou
  terceiro), como as outras. Dossiê e aprovação da prestação dizem
  "Titular da verba"; as verbas de produção anteriores seguem "Responsável
  pela verba".
- **PDFs refeitos em 14/10/2026:** PP-00160 (em avaliação) e PP-00165
  (gerada), do DEE-1001/26 — só o bloco de pagamento entrou.

## ⚠️ Nota de 2026-10-14 — PP enviada pelo Produtor Responsável (decisão 174)

- O GP pode liberar o Produtor Responsável de um job para enviar PPs ao
  financeiro. Nesses jobs, "Enviada por" pode trazer o nome do produtor, e
  ele também corrige a NF da PP em avaliação
  (`corrigir_notas_fiscais_da_pp` aceita a chave).

## ⚠️ Nota de 2026-10-14 — O financeiro edita o planejado na fila da abertura (revisão da decisão 115)

Pedido do Tiago em 14/10/2026, a partir do AMB-1008/26. Regra completa na
§11 da decisão 115.

- **Na fila da abertura**, o "Editar orçado" abre também R$ Unit., QT e D/M
  do planejado. **Depois da abertura**, ele continua travado (decisão 151):
  a célula mostra o motivo, e a action e o banco recusam. Interno, save,
  linha vermelha e cancelada ficam fechados.
- **O pop-up** passa a "O que muda na planilha", com o planejado de → para
  na cor do Planejado. **O card** "Alterações do Financeiro" ganha o selo
  "Planejado" e o de → para embaixo do valor orçado. **O fio da
  Comunicação** diz "Planejado · item: de → para".
- **O custo previsto acompanha; o cronograma de desembolsos não:** o
  formulário da abertura mostra "Falta"/"Sobra" com o "Distribuir", e a
  abertura só confirma com a soma batendo.
- **Banco:** `20261014600001` (planejado de → para no histórico, nulo nas
  alterações antigas; função grava e recusa fora da fila) e
  `20261014600002` (AMB-1008/26: D/M do planejado das 5 influenciadoras de
  1 para 0, conferidas com o Tiago, registrado no card em nome dele).
- **Conferido:** AMB-1008/26 na tela (planejado R$ 51.740,10, 18,3%); de
  ponta a ponta no TES-1029/26, criado para o teste e deixado na fila
  (Item 2 de outubro de R$ 8.000,00 para R$ 7.000,00; custo previsto
  R$ 35.000,00, cronograma com "Sobra de R$ 1.000,00"); TES-1013/26, aberto,
  com o planejado travado; recusa do banco por simulação desfeita.

## ⚠️ Nota de 2026-10-14 — A fila da Abertura de Job em grade fixa, com altura única (decisão 036)

Regra completa na nota de 14/10/2026 da decisão 036.

- **Toda linha da fila tem 64 px**: grade fixa (`ColunasDaFila`), no
  máximo duas linhas por célula, "…" com o texto inteiro ao passar o mouse.
  O código do job não quebra mais.
- **Colunas:** Código · Job · Projeto · Cliente · GP · Enviado por · Valor
  total · Abertura. O Valor total foi para antes do botão, alinhado à
  esquerda.
- **Botões de 92 × 32 px:** "Revisar" (cancelamento, save e errata) e
  "Abrir job", com a ação inteira na dica; o título "Abertura" centralizado
  sobre eles. O filtro do título lista "Revisar save", "Revisar consumo",
  "Revisar errata" e "Abrir job".
- **Selos da coluna Job** em pílula de 18 px ("Pedido de cancelamento",
  "Nenhum valor alterado"), com a frase inteira na dica.
- Código em `fila-celulas.tsx` (novo), `fila-list.tsx` e
  `cancelamento-na-fila.tsx`. Os pop-ups não mudaram.

## ⚠️ Nota de 2026-10-15 — Troca do GP ou do produtor aparece na Comunicação (decisão 176)

- A produção troca o GP e o Produtor Responsáveis de job aberto sem passar
  pelo financeiro. A troca aparece como card automático na Comunicação do
  job, também no lado do financeiro ("Produtor Responsável trocado · Fulano
  → Ciclano · por Beltrano").

## ⚠️ Nota de 2026-10-15 (2) — O pop-up de aprovar PP em seções, com rodapé fixo (desenho; decisões 139, 142 §5 e 152 sem mudança de regra)

Escolhido pelo Tiago no protótipo "Retenções no Contas a Pagar" (opção B,
revisada em 14/10). O pop-up tinha texto demais e, com a retenção ligada,
passava da altura da tela: 1.249 px de conteúdo. **Nenhuma regra mudou**:
os mesmos estados, contas, travas e mensagens de `aprovar-pp-dialog.tsx`.

- **Três blocos numa caixa.**
  - O pagamento vem sem título; os rótulos dos campos já dizem.
  - "Retenções na fonte" tem a chave à direita. O título é o rótulo dela, e
    a chave não repete "Reter na fonte".
  - "Crédito de PIS/COFINS" vem sempre aberto.
- **Ligar a chave abre a grade de alíquotas direto**, com o retido e o
  líquido embaixo; desligar recolhe. Saíram o "Ajustar alíquotas" e a frase
  de resumo. O "Repetir as da PP-…" fica acima da grade.
- **As guias viraram uma tabela:** guia, valor, apuração e vencimento.
- **Os textos de explicação viraram dica (ícone ⓘ):**
  - viraram dica: o da data, o do centro de custo, o do cartão, o da
    regra do crédito e o das guias;
  - o aviso de mercadoria virou o selo "Só para serviço";
  - a trava do Simples/MEI e a do cartão viraram o selo "Retenção travada"
    / "Cartão: sem retenção", com a regra na dica.
- **O crédito que a regra não dá fica explicado à vista.** É o caso do CNPJ
  tomador no lucro presumido (Hitlab): a linha diz o porquê, e não há
  caixa para marcar.
- **Rodapé fixo:** Cancelar e Aprovar sempre à vista; só o meio rola. Com a
  retenção aberta e as guias, o meio passa a rolar (cerca de 1.030 px de
  conteúdo para ~900 px de tela).
- **O foco ao abrir vai para o primeiro campo, não para uma dica.** Focada,
  a dica abria o tooltip sozinha, e o Esc fechava só ele.
- **Conferido:**
  - logado como administrador nas PP-00148 e PP-00132 (TES-1014/26):
    retenção, grade, guias, cartão, Cancelar, Esc e Fechar, sem aprovar
    nada;
  - os 19 casos do protótipo com este componente, incluindo uma aprovação
    completa com retenção e a NF contra a Hitlab.

## ⚠️ Nota de 2026-10-15 (3) — "Fornecedor pessoa física" entre os motivos de não gerar crédito (decisão 139)

- O crédito de PIS/COFINS da aprovação não confere se o fornecedor é pessoa
  física. O Tiago decidiu não travar: pessoa física pode chegar a emitir
  nota de pessoa jurídica.
- A lista do "Não gera crédito" ganhou "Fornecedor pessoa física", antes de
  "Outro". O servidor aceita o motivo novo (`MOTIVOS_SEM_CREDITO`, conferido
  em `lib/validations/nf-da-pp.ts`); o banco só exige motivo preenchido.

## ⚠️ Nota de 2026-10-15 (4) — "Lucro Presumido ou Real" numa opção só no regime do fornecedor (decisão 179, revê a 166)

- O regime tributário do fornecedor e do veículo volta a ter três opções:
  **Lucro Presumido ou Real** (`normal`), Simples Nacional e MEI. A Receita
  não diz se é Real ou Presumido, e a retenção da PP é a mesma.
- A consulta do CNPJ passa a preencher o regime nos três casos ("nenhum
  dos dois" é Lucro Presumido ou Real). Só falha de consulta deixa o campo
  para escolher à mão.
- "Lucro Presumido ou Real" é regime completo: não trava mais a PP. Os 6
  cadastros antigos com esse regime continuam pendentes só pelo CNAE.
- Migration `20261015900001`: os 4 cadastros com Lucro Real ou Lucro
  Presumido (BOA MUSICA BRASIL, Mercado Livre, JK INGRESSOS e Fornecedor
  Teste) passaram a `normal`, e a CHECK `chk_fornecedor_regime` aceita só
  `normal`, `simples` e `mei`.
- Na aprovação da PP (Contas a Pagar), o regime aparece como "Lucro
  Presumido ou Real" (`textoDoRegime`, `rotuloCurtoDoRegime`).

## ⚠️ Nota de 2026-10-15 (5) — O optante do Simples pode ter o ISS retido na aprovação da PP (decisão 180, revê a 139)

- No pop-up "Aprovar PP", a chave "Reter na fonte" do fornecedor do
  Simples deixou de ficar travada. Ligada, só o ISS se preenche, na alíquota
  da nota; PIS, COFINS, CSLL e IRRF ficam com cadeado (IN 459). O selo "Só
  ISS" explica a regra na dica.
- O MEI continua travado ("MEI: sem retenção na fonte.").
- `aprovarPPComNotaFiscal` passou a conferir o regime do fornecedor e
  recusa federal de Simples e qualquer retenção de MEI
  (`retencaoForaDoRegime`, em `lib/fiscal/nf-da-pp.ts`).
- A baixa não mudou: ela repete a retenção da aprovação e segue editável à
  mão, sem conferir regime.

## ⚠️ Nota de 2026-10-16 — a empresa emissora da PP segue o documento (revisão da decisão 156)

- **A empresa emissora (o CNPJ da PP, quem paga) é a do documento do
  fornecedor** — NF, fatura ou recibo. A produção não precisa mais
  confirmar "nota em outro CNPJ": a PP passa para o CNPJ do documento, com
  o PDF refeito e o passo "Empresa emissora trocada" na linha do tempo do
  dossiê. Fatura e recibo agora dizem "Contra qual CNPJ".
- **15 PPs antigas trocadas em 16/10/2026** (migration `20261015970001`,
  confirmada pelo Tiago): PP-00141 e PP-00145 → GoCrazy; PP-00043, PP-00090
  e PP-00045 → California; PP-00049 → GoCrazy; os cachês PP-00069 a
  PP-00077 (AMB-1001/26) → California, que já os tinha pago em 08/10 pela
  conta California Santander. Os PDFs antigos ficaram.
- **Para o financeiro conferir:** a PP-00090 foi aprovada em 15/10 sem a
  retenção do ISS de R$ 300 que a NF 7408 traz (tomadora California,
  Salvador). As PPs ainda não pagas desta lista devem sair da conta do CNPJ
  novo — o sistema ainda não confere a conta (pendência 2 da decisão 156).
- **Ainda sem regra:** se, na aprovação, o financeiro registrar um tomador
  diferente do da produção, a empresa emissora não segue sozinha; a frase
  vermelha "A nota está no CNPJ…" continua no dossiê e na aprovação.

## ⚠️ Nota de 2026-10-16 (2) — Empresas de teste no fiscal e a Apuração na ordem de vencimento (decisão 181)

- **Duas PJs de teste** no cadastro de impostos, com CNPJ fictício e a marca
  nova `empresas_contabeis.de_teste`: Empresa Teste (88.888.888/0001-91,
  lucro real, CNAEs da California) e Empresa Teste Presumido
  (77.777.777/0001-91, presumido pelo caixa, CNAEs da Hitlab). A Empresa
  Teste gerencial ganhou as regionais Teste 2 e Teste 3; as três regionais
  de teste têm a Empresa Teste como CNPJ padrão da PP.
- **Os projetos TES foram para a Empresa Teste/Teste** com orçamentos,
  jobs, PPs, notas, títulos e lançamentos, e o CNPJ de tudo isso para a PJ
  de teste (migration `20261016600002`, com o OK do Tiago). As NFs 602, 603
  e 9001 saíram da Apuração da California. A NF 34 (AMB-1016/26) é real e
  ficou na GoCrazy.
- **Apuração em lista, na ordem de vencimento**, com Competência e
  Trimestre em colunas; competência e situação viraram filtros rápidos
  (padrão "Em aberto") e o CNPJ ganhou atalho igual ao de regional da aba
  PPs. O prazo ("em 16 dias", "venceu há 1 dia") aparece nas guias a
  aprovar.
- **Na PJ de teste, a guia em curso se aprova**, com o pop-up "Aprovar antes
  do fim da competência?". Nas PJs reais, só depois do fechamento — a regra
  está também no servidor.
- **Conferido em 16/10/2026** no Chrome, com os dados reais: o PIS de
  outubro/2026 da Empresa Teste foi confirmado em curso (R$ 0,00, sem
  título).

## ⚠️ Nota de 2026-10-16 (3) — A empresa em destaque na lista da Conciliação (revisão da decisão 091)

Regra completa na seção 8 da decisão 091.

- **Faixa da empresa em grafite claro** (`FAIXA_GRUPO_LISTA`, o mesmo tom da
  linha do agrupamento das planilhas) sobre **linhas brancas** — antes a
  tabela não tinha fundo e faixa e linha saíam no mesmo cinza.
- **O subtotal foi para a faixa**; a linha "Subtotal · <empresa>" saiu. O
  total geral fecha com o fio grosso (`TOTAL_LISTA`).
- **Empresas em ordem alfabética** por padrão, na tabela e no quadro
  "Saldo por empresa"; na tabela, a ordem pelo título da coluna continua
  mandando quando escolhida. O "Saldo por tipo de conta" segue por saldo.
- "Ativa" sem pílula, traços mais claros, colunas de largura fixa.
- Código em `hub-tabela.tsx` e duas constantes novas em
  `_planilha/blocos.ts`. O resto da página (faixa do consolidado e as
  quebras do saldo) não mudou.
- **Conferido em 16/10/2026** no navegador, logado como administrador, em
  1960 px, com os dados reais: ordem alfabética, busca ("santander" → 3
  contas, subtotal do filtro batendo), ordem pelo título "Saldo atual",
  limpar filtro e o clique na linha abrindo o extrato com o período. A
  conta inativa foi vista só no protótipo (não há conta inativa no banco).

## ⚠️ Nota de 2026-10-16 (4) — Ecossistema California × Teste na lista da Conciliação (revisão da decisão 091)

Regra completa na seção 9 da decisão 091.

- **Seletor de visão** ao lado do período: "Ecossistema California" (padrão)
  mostra só as empresas reais; "Teste" só as de teste
  (`empresas_contabeis.de_teste`, decisão 181). Consolidado, quebras e
  tabela seguem a visão; a conta de teste não soma mais no saldo da
  agência.
- A visão vai na URL (`?visao=teste`) e sobrevive à troca de período e à
  ida e volta do extrato.
- A separação é pela empresa da conta, não pelo nome. **A conta "Teste"**
  (0001 / 12345-6, criada em 24/09), que estava na California, **foi para a
  Empresa Teste** no mesmo dia, a pedido do Tiago, pelo cadastro de contas
  bancárias (auditoria `conta_bancaria.atualizada`): os 4 lançamentos dela
  eram todos de documentos da Empresa Teste. `empresa_id` seguiu vazio, e
  saldo inicial e data não mudaram. Depois disso: Ecossistema com
  −R$ 473.835,01 em outubro; Teste com 2 contas e R$ 125.421,77.
- "Total geral · 1 conta ativa" no singular.
- **Conferido em 16/10/2026** logado, com os dados reais: Ecossistema com
  −R$ 432.803,24 e 17 lançamentos em outubro (as 3 empresas numa linha no
  quadro "Saldo por empresa"); Teste com a Conta Teste, R$ 84.390,00; troca
  para "Mês anterior" mantendo Teste; extrato e Voltar de volta à visão
  Teste.

## ⚠️ Nota de 2026-10-16 (5) — O adiantamento conta na emissão da nota; ajustes da lista da Apuração (decisão 182)

- **Recebimento antes da nota:** a Apuração passa a contá-lo na data de
  emissão da nota (IN RFB 1.700, art. 223, §2º), com a retenção do cliente
  junto. Na Hitlab, PIS, COFINS, IRPJ e CSLL do adiantamento vão para o mês
  (e o trimestre) da nota. A memória de cálculo mostra os dois dias. A
  leitura traz as baixas de todas as notas com CNPJ emissor, de qualquer
  data.
- **Lista:** o olho sai quando há botão de ação; a diferença mostra só
  "+R$ X" ou "−R$ X" (o sentido na dica); "saldo credor" e "calculado"
  quebram linha dentro da coluna.
- **Pendências registradas na 182 §3:** receita jan–set/2026 da Hitlab
  (LC 224), rendimento de aplicação no presumido, a Hitlab reter como
  tomadora e a forma do "a apurar no recebimento" (protótipo A/B).

## ⚠️ Nota de 2026-10-16 (6) — "A apurar no recebimento" como linhas da lista; conta da Empresa Teste Presumido (decisão 183)

- **Apuração:** no presumido pelo caixa, cada PIS/COFINS (por mês do
  recebimento previsto) e IRPJ/CSLL (por trimestre) que ainda vai nascer é
  uma linha "A apurar" na data de vencimento (`a-apurar.tsx`:
  `projecoesDe`, `LinhaProjecao`, `DialogoAApurar`). Chip "A apurar"; entra
  em "Em aberto" e "Todas"; segue CNPJ e competência; sai com filtro de
  coluna. O resumo ganha o total a apurar; o cartão do fim da página saiu.
- **Hoje no banco não há linha "A apurar":** a Hitlab não tem nota com CNPJ
  emissor e as 3 da Empresa Teste Presumido estão canceladas.
- **Migration 20261016600003:** "Conta Teste Presumido" (Banco Teste,
  corrente, R$ 100.000,00 em 01/09/2026) — aparece na Conciliação, visão
  Teste.
- **Pendências (183 §4):** receita jan–set/2026 e guias de IRPJ/CSLL do 1º
  ao 3º trimestre da Hitlab (LC 224), rendimento de aplicação no presumido,
  a Hitlab reter como tomadora.

## ⚠️ Nota de 2026-10-16 (7) — O Faturar redesenhado: drawer que abre a nota, "Faturar", job de referência e CNPJ do tomador (decisão 184)

- **`faturar-drawer.tsx` reescrito** pelo protótipo aprovado (modelo C,
  versão 5): drawer de 700 px com seções numeradas (Cliente e job / Jobs
  nesta NF · Valor e classificação · Nota fiscal · Parcelas); a área de
  arrastar o PDF no fim da seção Nota fiscal; anexado, o mesmo
  `DialogPrimitive.Content` vai a `w-full` e a nota abre à esquerda
  (`PainelDocumento` com o `blob:` do arquivo, `semBaixar`). Botão
  "Faturar"; toast "NF X faturada · <CNPJ emissor> · …".
- **Empresa (gerencial), regional e cliente** vêm do job, numa faixa
  travada (`FaixaDoJob`); BV mostra "Fornecedor" e a empresa do job do BV.
- **Avulsa:** "Referente a um job" (empresa, regional e cliente do job;
  rateio 100% na regional dele) ou "Sem job" (como antes).
- **CNPJ do tomador** nas duas notas (fora o BV) com "Tomador no exterior,
  sem CNPJ"; na de job nasce com o do envio e avisa quando diverge.
- **Competência não é campo;** sai a frase das retenções do quadro de
  impostos.
- **Leitura** ("NF X emitida") inalterada, em `nota-emitida-drawer.tsx`.
- **Página:** consulta nova dos jobs (`jobsDoFaturar`, aberto a
  finalizado, com empresa, regional e cliente) e `cnpjsPorCliente`
  (cadastro + já usados); `clientes` passa a ler o `cnpj`.
- **Banco** (migrations 20261016700001–700003): `faturamentos.tomador_exterior`
  e `job_referencia_id`; `emitir_faturamento` grava o CNPJ do formulário e
  recusa nota de job/BV fora da empresa do job e avulsa referente a job fora
  da empresa, do cliente ou da regional dele.
- **Testado** no TES-P001/26 (TESTE-184A/B/C emitidas e canceladas pela
  action). Pendências na 184 §5: imposto da exportação, avulsa na
  rentabilidade do job, conta da receita.

## ⚠️ Nota de 2026-10-16 (8) — O nome do financeiro no título e no registro da abertura (revisão da decisão 021)

- **Defeito:** desde 20/08 a página do job no financeiro mostrava o nome
  da PRODUÇÃO no título, no campo "Nome do job" da aba Abertura, na ficha
  de Informações, na planilha e no fluxo. `carregarJobParaAbertura`
  (`abertura-de-job/dados.ts`) não lia `jobs.nome_financeiro`.
- **Dano:** "Editar registro" e a revisão de errata abriam com o nome da
  produção, e salvar sem retocar o campo sobrescrevia o nome do
  financeiro. Aconteceu em AMB-1019/26 e ANI-1002/26, ambos em 07/10.
- **Conserto:** `JobNaFila.nome_financeiro` (obrigatório); título, ficha,
  planilha, fluxo e o estado do formulário usam
  `nomeDoJobNoFinanceiro()`. "Dados da produção" segue com `nome`. O campo
  Projeto já estava certo.
- **Dado:** AMB-1019/26 restaurado pelo "Editar registro" com o nome da
  foto da abertura, idêntico byte a byte (foto 3, 16/10, só o nome mudou
  na auditoria). ANI-1002/26 restaurado em 17/10, também pelo "Editar
  registro", com "Ânima - Vídeo Institucional Unicuritiba 3T 2026": a
  correção que a Priscila gravou às 15:41 de 07/10 (foto 2), aprovada pelo
  Tiago. A abertura tinha gravado "… Unisociesc …", nome do ANI-1003/26.
- **Conferido em 17/10:** os 9 "de → para" de nome na auditoria batem byte
  a byte com as fotos. AMB-1002/26, AMB-1003/26, AMB-1014/26, DEE-1001/26
  e DEE-1002/26 foram renomeados por alguém e já estão com o nome da
  última foto. Nenhum job ficou com o nome da produção por cima de um nome
  do financeiro.

## ⚠️ Nota de 2026-10-16 (9) — "Exportar Excel" na aba Visualizar Jobs da Abertura de Job

- **O quê:** botão **Exportar Excel** no canto superior direito da aba
  Visualizar Jobs (linha dos chips). Baixa um `.xlsx` com um job por linha
  e cada informação numa coluna (22): código, job, nome na produção,
  status, código e nome do projeto do financeiro, cliente, GP, regional,
  marca, abertura, valor total, faturamento, situação do faturamento, NF,
  vencimento em aberto, recebimentos, recebido, situação dos recebimentos,
  custos, custos realizados e situação dos custos. Valores em R$ e datas
  como número/data do Excel; cabeçalho congelado, filtro do Excel ligado
  e linha de total com `SUBTOTAL(109)`, que acompanha o filtro.
- **O que sai é o que a tela mostra:** chips, filtros de cima e filtros
  dos títulos aplicados, na ordem da arrumação escolhida (por projeto ou
  por job). Grupo recolhido não esconde job do arquivo. Com filtro, o
  arquivo se chama "Jobs no financeiro (filtrado) - DD-MM-AAAA.xlsx".
- **Como:** gerado no navegador, das linhas que a página já tem — nenhuma
  leitura nova do banco. `exportar-lista.ts` e o ExcelJS só descem no
  clique (import dinâmico), para não pesar no carregamento da tela. As
  notas "62% recebido" / "previsto na abertura" saíram para
  `notas-de-caixa.ts`, usado pela lista e pela exportação.
- **Sem regra nova:** nenhum número é calculado de outro jeito; é a mesma
  linha da tela, desmontada em colunas. Por isso não tem decisão numerada.

## ⚠️ Nota de 2026-10-17 (1) — o save no cartão "Dados da produção" da abertura (revisão da decisão 155)

- **O quê:** o cartão "Dados da produção", na coluna da direita do
  formulário da abertura e do job aberto, ganhou o save abaixo do valor
  total, como o envio da produção já mostrava: "Total gerado em save" e
  "Consumo de save", separados do valor total por um traço, em grafite
  (`SAVE.textoApagado`). Cada linha só aparece quando passa de zero; job
  sem save fica como era.
- **Os números:** "Total gerado em save" = orçado das linhas vivas em save
  da cópia do job (`totalGeradoEmSave`, em `abertura-de-job/dados.ts`, a
  mesma soma de `totais.save.totalSaveGerado` do envio). "Consumo de save"
  = o `saveConsumido` que o formulário já recebia. As duas páginas
  (`abertura-de-job/[jobId]` e `financeiro/jobs/[jobId]`) passam a prop
  nova `saveGerado`, obrigatória como a `saveConsumido`.
- **Conferido no dev do worktree, como administrador:** TES-1002/26
  (R$ 10.000,00 gerado e R$ 1.000,00 consumido), TES-1024/26 (só gera,
  R$ 10.000,00), TES-1023/26 (só consome, R$ 5.000,00) e TES-1006/26 (sem
  save, sem as linhas) — os mesmos valores da soma no banco.


## ⚠️ Nota de 2026-10-17 (2) — datas de registro no dia de Brasília

Mesma causa da nota de 2026-10-17 (2) do `HANDOFF_JOBS.md`: `timestamptz`
formatado com `iso.slice(0, 10)` mostra o dia em UTC, e o que é registrado
depois das 21h de Brasília aparecia com o dia seguinte. Correção só de
exibição, pelas funções `formatDiaBr`, `diaIsoBr` e `formatDataEHoraBr`
de `lib/formatar-data-hora.ts`. Sem migration, nenhum dado mudou.

- **Abertura de Job → Visualizar Jobs:** coluna "Abertura" nas duas
  organizações, o filtro dela e a coluna "Abertura" do **Exportar Excel**.
  13 de 84 jobs mudam de dia. Ex.: AMB-1023/26 a AMB-1027/26, abertos entre
  23:07 e 23:25 de 06/10, saíam em 07/10.
- **Contas a Pagar → PPs:** "Emissão" e, no filtro Prestações, "Enviada em"
  (célula e filtro).
- **Dossiê da PP** (`pp-dossie.tsx`): "Marcado por … ·" da urgência,
  cancelada, rejeitada e as datas da prestação (enviada, aprovada,
  reprovada). Ali o dia vinha de UTC e a hora do relógio local, e a
  urgência da PP-00215 (22:43 de 15/10) saía "16/10/2026 22:43".
- **Fiscal → Impostos:** "cancelado" na lista e a data das correções de
  valor (baixa registrada e "Correções anteriores").
- **Fora:** a coluna "Criação" da aba Desembolsos é da frente do Antonio e
  segue cortando em UTC (ver "Em aberto" na nota do Jobs). ⚠️ **Resolvido
  em 2026-10-19:** ver a nota de 2026-10-19 (3).

## ⚠️ Nota de 2026-10-17 (3) — PP de reembolso e o desgaste por km (decisão 187)

- **Cadastros → "Reembolso de veículo próprio"**
  (`/financeiro/cadastros/reembolso`): o desgaste do veículo por km
  (R$ 0,40), tabela `financeiro_parametros`. Só administrador e financeiro
  gravam (tela, action e RLS); auditoria `financeiro_parametro.atualizado`
  com o valor anterior e o novo. Vale para as PPs novas — cada PP guarda o
  desgaste com que nasceu.
- **Contas a Pagar:** selo "Reembolso" na lista de PPs (e na busca),
  "Reembolso — Nome" nos títulos; no dossiê, o bloco "Reembolso" (tipo e
  resumo dos deslocamentos) e os comprovantes com tipo, número, data e
  valor. O reembolso não tem prestação de contas: o bloco não aparece e a
  aprovação sem documento não o trata como verba.
- Os comprovantes **não viram nota fiscal** do módulo fiscal; o reembolso
  fica fora da retenção e da remessa, como a verba.

## ⚠️ Nota de 2026-10-19 (1) — a empresa do job em "Dados da produção" e na conferência da fila

- **O quê:** a linha **Empresa**, logo abaixo de Projeto, no painel "Dados
  da produção" do formulário da abertura (fila, revisão, job aberto) e no
  pop-up "Conferir o job antes de abrir" da fila. Pedido do Tiago num
  comentário do protótipo "Save na Abertura" (19/10/2026).
- **O dado:** `jobs.empresa_id`, que o gatilho `enforce_empresa_from_projeto`
  copia do projeto — nome fantasia, ou a razão social. `JobNaFila` ganhou
  `empresa_nome` (obrigatório), lido no mesmo select da fila com o embed
  `empresa:empresas!jobs_empresa_id_fkey(...)`; nenhuma consulta nova.
- **Sem regra nova:** só exibição, por isso sem decisão numerada. A mesma
  linha entrou no envio da produção (ver `HANDOFF_ORCAMENTO.md`, nota de
  2026-10-19).
- **Conferido no dev do worktree, como administrador:** TES-1029/26
  (aguardando abertura) mostrou "Empresa · Empresa Teste" no painel e na
  conferência da fila.

## ⚠️ Nota de 2026-10-19 (2) — O que chega do envio em lote (decisão 188, entrega 1)

A produção passou a enviar vários jobs de um cliente e de uma empresa de uma
vez, com as notas que o cliente pediu (uma nota pode juntar jobs; um job pode
ser dividido entre notas). Regra completa na decisão 188.

- **Na fila de faturamento, por enquanto nada muda de forma:** cada job do lote
  chega com o seu envio, e cada parte dele numa nota do lote é uma nota do envio
  do job (com o CNPJ ou "exterior", o descritivo e os vencimentos). As partes de
  uma mesma nota do cliente têm o mesmo CNPJ e se juntam pelo Faturamento
  Agrupado, como hoje.
- **O rastro já está gravado:** `jobs_envio_faturamento_notas.lote_nota_id`
  aponta para a nota do lote (`envios_faturamento_lote_notas`: tomador, CNPJ,
  valor, rateio), e o lote guarda a observação da produção para o financeiro.
- **Entrega 2 (a fazer):** a fila e o Faturar mostram a nota do lote de uma vez,
  com as partes dos jobs já juntas e a observação.

## ⚠️ Nota de 2026-10-19 (3) — a coluna "Criação" dos Desembolsos no dia de Brasília

Fecha a pendência da nota de 2026-10-17 (2). Pedido do Tiago em
19/10/2026. A tela é da frente do Antonio (`desembolsos-list.tsx`, commit
`bbd8a29`), e só a coluna "Criação" mudou.

- **Antes:** a célula cortava o `created_at` (`timestamptz`) com
  `iso.slice(0, 10)`, que é o dia em UTC. Um desembolso criado depois das
  21h de Brasília aparecia com o dia seguinte. O filtro da mesma coluna já
  usava o dia de Brasília desde 17/10, e os dois divergiam.
- **Agora:** a célula usa `formatDiaBr` (`lib/formatar-data-hora.ts`), como
  o filtro. O `formatDate` local, que só servia a essa coluna, saiu.
- **Conferido** no dev do worktree, como administrador: o único desembolso
  (14:11 de 22/09) sai 22/09/2026. Não há desembolso criado à noite no
  banco. O caso noturno foi conferido pela função, com o servidor em UTC.

## ⚠️ Nota de 2026-10-19 (4) — "Saves deste job" no idioma das Previsões, quem consome o crédito e as planilhas em pop-up (revisão da decisão 155)

- **O desenho:** opção B do protótipo "Save na Abertura"
  (https://claude.ai/artifact/AtKiRyEVgWMfAz7vAyorkG), aprovada pelo
  Tiago, com as escolhas do "Planilhas do save". Detalhes na decisão 155,
  nota de 2026-10-19.
- **Bloco:** blocos de resumo (save gerado, consumo, saldo do cliente
  antes → depois na abertura; "Livre do crédito" no job aberto) e uma tabela
  só, com uma faixa por tipo. A caixa "Aprovar…" fica na faixa; no job
  aberto, o selo da situação. A trava de abrir o job não mudou.
- **Quem consome:** a faixa "Consumido por", no job aberto que gerou save,
  lê os pedidos de consumo aprovados que têm o job nas origens
  (`saves_aprovacoes.origens`, filtro jsonb como texto). O livre vem da
  `vw_saves_por_job` (`disponivel`, com `consumido` e `reservado_aprovacao`).
- **Planilhas em pop-up, lidas sob demanda:** `planilha-em-leitura.tsx` +
  `planilha-em-leitura-actions.ts` (administrador ou financeiro) servem o
  "Visualizar planilha interna", o atalho da origem e o ícone de cada linha.
  `planilha-da-origem.tsx` saiu, e as páginas não montam mais a planilha da
  origem a cada visita. Os pop-ups abrem o Resultado em "Planejada"
  (`resultadoInicial` em `JobRealizadoSection` → `JobTotaisCard` →
  `PainelResultado.visaoInicial`) e, no mensal, sem a régua de meses.
- **Tabela em layout automático:** o bloco não é planilha; com colunas
  fixas, numa tela de 1024 px o item sumia.
- **Conferido no dev do worktree, como administrador:**
  - TES-1001/26 (gerou R$ 10.000,00): "Livre do crédito R$ 8.000,00 ·
    R$ 2.000,00 consumidos por 2 jobs" e a faixa "Consumido por" com
    TES-1002/26 e TES-1004/26 (R$ 1.000,00 cada, abertos em 21/09 e 22/09).
    O pop-up do TES-1002/26 (mensal) abriu em "Planejada", sem a régua.
  - TES-1002/26 (gera e consome do TES-1001/26): as duas faixas, o atalho
    "Visualizar planilha de origem do save (TES-1001/26)" e a planilha
    interna em pop-up, sem trocar de aba.
  - TES-1023/26 (só consome) e TES-1024/26 (inteiro em save): selo
    "Aprovado com a abertura" na faixa.
  - O modo de abertura (caixas na faixa) foi visto no TES-1002/26 por uma
    rota de preview temporária, que não foi para o commit: não havia job
    com save na fila. As caixas marcam e o rodapé segue a trava de antes.
  - tsc, lint e build limpos.


## ⚠️ Nota de 2026-10-19 (5) — A nota do envio em lote na fila e no Faturar (decisão 188, entrega 2)

- **Na fila (aba Faturamento):** as partes dos jobs de uma mesma nota do lote
  viram **uma linha só**, com o selo "Lote": os nomes dos jobs com "+" (em
  até duas linhas), os códigos, o mês, "Enviado em lote por", o tomador
  (quando não é o próprio cliente) e o CNPJ da nota. A coluna Nota mostra a
  posição no lote ("1/18") e os vencimentos contam as datas, não as parcelas.
  O Fee de 18 notas e 4 jobs deixa de ser 72 linhas e vira 18.
- **No Faturar:** "Faturar a nota 1 de 18 do lote", com os jobs da nota, o
  tomador debaixo do CNPJ, o descritivo da nota já na Descrição da NF, a
  observação do envio no quadro de quem enviou e uma parcela por vencimento
  (a soma das partes que vencem no dia). Faturamento parcial e remover um job
  seguem como no agrupado; o que sobra volta como linha do lote.
- **No botão `i`:** a PO de cada job, os contatos de todos e a **Observação do
  envio** (bloco novo, só quando existe).
- **O número da aba** passa a contar as linhas da fila (`chaveDaLinhaDaFila`,
  em `chave-info.ts`), não as parcelas. Vale também para a nota de um job com
  vários vencimentos, que contava cada vencimento.
- **Dado:** `page.tsx` lê, numa segunda onda junto dos contatos, a nota do lote
  das notas pendentes (`jobs_envio_faturamento_notas.lote_nota_id` →
  `envios_faturamento_lote_notas` → `envios_faturamento_lote`). A view
  `vw_faturamento_pendente` não mudou; nenhuma migration.
- **Pendente:** a linha do lote não tem o botão de **recebimento antes da NF**.
  O recebido se prende a uma nota de job (`recebimentos_antes_nf.envio_nota_id`)
  e a nota do lote é de vários; o que já estiver registrado numa parte entra
  na parcela 1 do Faturar, como antes. Como receber antes pela nota do lote é
  decisão a tomar.
- **Testado:** no TES-P001/26, a nota 1 do lote (TES-1002, TES-1004 com save e
  TES-1014, 2 vencimentos) abriu com R$ 123.866,54 em 2 × R$ 61.933,27; a
  emissão pelo banco, em transação desfeita, gravou 7 itens (o save do TES-1004
  em item próprio) e 2 títulos, tirou as partes da nota 1 da fila e deixou a
  nota 2. tsc, lint e build limpos. Protótipo com as telas reais e dados
  fictícios: https://claude.ai/artifact/7iJvNnkZgsSEX9uCC6ATY5

## ⚠️ Nota de 2026-10-19 (6) — o "hoje" de Brasília nas datas que gravam ou marcam situação

O "hoje" do sistema era o de UTC em dois lugares: no código
(`new Date().toISOString().slice(0, 10)`, no servidor e no navegador) e no
banco (`current_date`, com o banco em `TimeZone = UTC`). Das 21h à
meia-noite de Brasília, os dois já são o dia seguinte. A auditoria de
19/10/2026 achou 32 ocorrências no código (Jobs e Financeiro) e 16 funções
e 2 views no banco. O Tiago escolheu a recomendação: no código, o que grava
dado ou marca situação; no banco, só os estornos.

- **Código** (`hojeEmSaoPauloIso()`, de `lib/calculos/janelas-pagamento.ts`):
  - **Remessa CNAB** e **Aprovar desembolso:** a "Data de pagamento" vinha
    preenchida com amanhã.
  - **Código do projeto do financeiro** sem data de início: em 31/12 depois
    das 21h, o código sairia com o ano seguinte (`/27` em vez de `/26`).
  - **Reativar recorrência:** a que vence amanhã contava como vencida e
    tinha a próxima data recalculada.
  - **"Inadimplente"** (`faturamentoPorJob`, a lista Visualizar Jobs e a
    página do job no financeiro): a nota que vence hoje já marcava o job.
    Na página do job, só a inadimplência mudou. ~~O `hoje` da página segue o
    de UTC porque alimenta o fluxo, que acompanha a `vw_fluxo_caixa`.~~
    ⚠️ **Desde 2026-10-21**, o `hoje` da página e a view são os de Brasília:
    ver a nota de 2026-10-21 (1).
- **Banco** (migration `20261019700001`): função nova
  `public.hoje_em_sao_paulo()`, par do `hojeEmSaoPauloIso()`. As 7 funções
  que lançam estorno (`estornar_baixa_avulsa`, `_desembolso_parcela`,
  `_devolucao_verba`, `_fatura_cartao`, `_pp_parcela`, `_titulo` e o gatilho
  `avulsa_estorno_lanca_no_cartao`) trocaram o seu único `current_date` por
  ela. Antes, o estorno feito à noite caía no extrato do dia seguinte e não
  batia com o do banco na conciliação. A troca foi feita sobre a definição
  no ar: o md5 de cada função depois da migration é igual ao da definição
  anterior com só essa troca. Dono (`postgres`), `security definer` e
  GRANTs ficaram como estavam. Algumas funções são da frente do Antonio
  (o estorno do cartão); a mudança foi autorizada pelo Tiago.
- **Conferido:** com o relógio parado às 23:30 de 31/12 e o processo em UTC,
  o código antigo dava `2027-01-01` e o novo dá `2026-12-31`. No banco, o
  instante da errata do TES-1014/26 (23:54 de 08/10) dá 08/10 em Brasília e
  09/10 em UTC. No dev do worktree, como administrador e sem gravar nada:
  Aprovar desembolso e Exportar remessa Santander abrem com 19/10/2026;
  Visualizar Jobs e a página do job no financeiro carregam sem erro.
- **Ficaram em UTC, de propósito ou para depois:** ⚠️ **Os três primeiros
  itens passaram para o dia de Brasília em 2026-10-21**, autorizados pelo
  Tiago: ver a nota de 2026-10-21 (1). Ficam os "certos como estão".
  - **Fluxo de caixa e "Saldo hoje":** o código acompanha a `vw_fluxo_caixa`,
    que usa `current_date`. Mudar um lado sem o outro faz os dois
    discordarem à noite.
  - **Filtros "vencidas" do Contas a Pagar e do Contas a Receber, contagem
    de vencidos na entrada do Financeiro, home:** só contagem e filtro, sem
    gravar nada. Os arquivos são da frente do Antonio.
  - **No banco:** a data da compra padrão da fatura do cartão
    (`avulsa_entra_na_fatura`), o resumo da conciliação, o cálculo da
    próxima data da recorrência e a `vw_fluxo_caixa`. As duas rotinas
    agendadas (recorrentes e rolagem da previsão) rodam às 06:00 UTC, 03:00
    em Brasília, e não são afetadas.
  - **Certos como estão:** 7 lugares fazem conta de data em UTC de propósito
    (`Date.UTC`, `T12:00:00Z`), e o calendário (`DatePicker`) devolve a
    meia-noite local.

## ⚠️ Nota de 2026-10-19 (7) — pop-up do job mensal no Trimestre e o teste de ponta a ponta da decisão 155

- **Corrige a nota (4):** no job mensal, o pop-up de planilha não mostra
  mais a planilha corrida, sem régua. Abre no Trimestre (meses empilhados,
  "Totais do trimestre"), e na Mídia Off na Campanha. A régua e o
  "Abrir {mês}" trocam de mês dentro do pop-up, sem navegar.
- **Como:** `JobRealizadoSection` ganhou `mesNoLugar` (o mês fica num
  estado local em vez da URL); `ReguaMeses` ganhou `onSelecionar` (o bloco
  vira botão) e `TrimestreEmpilhado` ganhou `onAbrir`. Na Mídia Off, o
  mesmo pelo `doJob.noLugar` de `PlanilhaMidia`. Sem essas props, tudo
  segue com links, como antes: a aba Planilha Interna não mudou.
- **Teste de ponta a ponta**, pelas telas, no TES-P001/26 (orçamento "ZZ
  Teste 155 save na abertura", job **TES-1030/26**): Brindes gera
  R$ 5.000,00 e Transporte consome R$ 2.000,00 do TES-1001/26.
  - Enquanto o job aguardava, o TES-1001/26 mostrou os R$ 2.000,00
    "reservados".
  - Na abertura, a trava andou caixa por caixa, e "Sim, abrir job e
    aprovar os saves" deixou os dois pedidos `aprovado` (momento
    `abertura`), com a auditoria `save.pedido.aprovado`.
  - Depois, o TES-1001/26 passou a listar o TES-1030/26 em "Consumido
    por", e o reservado sumiu. Detalhes na decisão 155.
- **Desempenho no dev:** cada pop-up levou de 3 a 10 s para carregar a
  planilha (Server Action + `carregarDetalheDoJob` completo). Não foi
  medido no build de produção.

## ⚠️ Nota de 2026-10-19 (8) — A conferência da prestação da verba e a NF da loja no fiscal (decisão 189)

- **Drawer "1 · Enxuto"** (`pp-dossie.tsx`, só na verba): a lista dos
  documentos da prestação com os dados do selecionado ao lado da imagem
  (abrem sozinhos; a seta fecha e reabre, e cada documento lembra), os totais
  no pé e o Histórico depois — sem "Documentos na aprovação" e sem o resumo do
  topo. Os CNPJs em linha inteira nos 310 px.
- **Correção pelo financeiro:** `corrigirDocumentoPrestacao`
  (`prestacao-verba-actions.ts`) grava ao sair do campo; a tela (`pp-tela.tsx`)
  guarda as correções por cima da linha (os totais, o rodapé e o pop-up usam
  elas) e relê a lista ao fechar. O tipo não se corrige: quem discordar
  reprova.
- **Aprovar** (`aprovar-prestacao-dialog.tsx`): a linha das NFs que vão para
  o cadastro de notas e o crédito de PIS/COFINS de cada uma, com o "Não gera
  crédito" e o motivo da PP normal. `aprovar_prestacao_verba` procura o
  emitente pelo CNPJ (ou o cria, sem dados de pagamento) e registra a nota com
  `registrada_na_pp_id` = a verba; sem ISS retido. Fatura e cupom não entram.
- **Apuração** (`lib/fiscal/apuracao-fatos.ts`): a nota que não é anexo de PP
  entra pela verba que a registrou, sem os pagamentos dela. Teste novo em
  `apuracao-fatos.test.ts`.
- **Fila:** o filtro "Prestações" passou a se chamar "Prestação de Contas"; o
  rascunho da produção não aparece em lugar nenhum do financeiro
  (`prestacaoEnviada`, em `dados-dos-titulos.ts`).
- **Conferido em 19/10/2026 (PP-00261, TES-1001/26):** o filtro mostrou 0
  enquanto a produção juntava documentos e 1 depois do envio; a NF corrigida
  de R$ 1.180,00 para R$ 1.200,00 refez a soma (R$ 1.736,40, saldo
  R$ 1.263,60) e gravou a auditoria; a reprovação com motivo voltou à
  produção; na aprovação, "Não gera crédito" sem motivo foi recusado, e com
  motivo aprovou: o fornecedor "ZZ FERRAGENS TESTE 189 LTDA" (CNPJ
  fictício de teste) nasceu sem dados de pagamento, a NF 4521
  entrou no cadastro de notas registrada pela PP-00261 (tomador Empresa
  Teste, sem crédito, motivo gravado, sem ISS) e aparece na memória da COFINS
  de out/2026 da Empresa Teste; o cupom não criou fornecedor. O estorno de
  −R$ 1.263,60 (data prevista 26/10) foi baixado na Conta Teste. Pelo banco,
  numa transação desfeita: o GP não corrige documento, o freela de fora não
  alcança a PP e `anon` não executa as funções novas.

## ⚠️ Nota de 2026-10-21 (1) — o fluxo de caixa, três funções e as contagens de vencidos no dia de Brasília

Termina o que a nota de 2026-10-19 (6) deixou em UTC. Das 21h à meia-noite de
Brasília, o banco (`current_date`) e o servidor da Vercel já estão no dia
seguinte. O Tiago autorizou a lista inteira em 21/10/2026, inclusive a função e
os arquivos da frente do Antonio.

- **Banco** (migration `20261021300001`):
  - **`vw_fluxo_caixa`:** eram 16 `current_date`, não 1. Todos viraram
    `(select public.hoje_em_sao_paulo())`: a rolagem da previsão vencida
    (Cronograma de desembolsos, Previsão de recebimento, Faturamento previsto
    e as mesmas nas fatias de save) e a Recorrência prevista (rolagem e
    horizonte de 12 meses). A `vw_fluxo_caixa_job_totais`, que lê dela,
    acompanha.
  - **O único `current_date` de três funções:** `avulsa_entra_na_fatura` (a
    compra no cartão sem data da compra escolhia a fatura pelo dia de amanhã),
    `conciliacao_resumo_contas` (o "Saldo atual" da Conciliação já somava o
    movimento datado de amanhã) e `calcular_proxima_data_inicial`, da frente
    do Antonio. Por ela, a recorrência mensal do dia 22 criada às 22h de 21/10
    começava em 22/11, e não em 22/10.
  - **Por que `(select …)`:** com o `set search_path`, a função não é embutida
    no plano e custa 5,4 µs por linha (1,16 s em 200 mil linhas, contra 73 ms
    do `current_date`). Com o `select`, ela roda uma vez por consulta.
  - **Como:** a mesma técnica da `20261019700001`, com a troca sobre a
    definição no ar e a conferência dentro da migration. A migration foi
    ensaiada antes numa transação desfeita.
- **Código** (`hojeEmSaoPauloIso()`):
  - **Fluxo:** Fluxo de caixa, página do job, página do projeto e abertura no
    financeiro, `fluxo-do-job.ts`, o saldo de hoje do seletor de conta
    (`lib/data/contas-bancarias.ts`) e a data das avulsas a receber sem data
    na aba Títulos da Conciliação.
  - **Na página do job e na abertura**, o mesmo `hoje` também dá a competência
    e o ano sugeridos, e as datas sugeridas da curva e do recebimento quando o
    job não tem data. Essas datas são gravadas, e agora também são de Brasília.
  - **Frente do Antonio:** o filtro "vencidas" do Contas a Pagar e do Contas a
    Receber, a contagem de inadimplentes da Central Financeira (agora bate com
    o "Inadimplente" do Visualizar Jobs) e a home: cartões de vencidas,
    indicadores do mês e "há 15 dias".
  - **Conciliação** (`hub-periodo.ts`): "Mês atual", "Mês anterior", "Últimos
    90 dias" e "No ano".
- **Conferido:**
  - **Banco, de dia:** com o dia de UTC igual ao de Brasília (02h40 de 21/10),
    o resultado não mudou (mesmo md5 antes e depois): as 329 linhas da
    `vw_fluxo_caixa`, a `vw_fluxo_caixa_job_totais`, o resumo da Conciliação e
    a próxima data da recorrência. Desfeita a troca, as três funções voltam ao
    md5 de antes, e a view ao texto de antes. Dono, `security definer`,
    GRANTs (`authenticated`, nada para `anon`) e o comentário da view não
    mudaram.
  - **Banco, à noite:** numa cópia temporária da view com o dia fixo, às 23h30
    de 21/10 o UTC punha 4 previsões de recebimento e 2 fatias de save em
    23/10. O dia de Brasília as deixa em 22/10.
  - **Código, com `TZ=UTC` e o relógio parado:**
    - Às 22h30 de 21/10, o "hoje" antigo dava 22/10, e o novo dá 21/10.
    - Às 23h30 de 31/10, o mês da home e o "Mês atual" da Conciliação eram
      novembro, e agora são outubro.
    - Às 23h30 de 31/12, o "No ano" ia de 01/01/2027 a 01/01/2027, e agora
      cobre 2026 inteiro.
    - De dia, o antigo e o novo batem. Com `TZ=America/Sao_Paulo`, o fuso do
      Mac, o novo dá o mesmo.
  - **Navegador** (dev do worktree, como administrador, sem gravar nada):
    - As 12 telas tocadas abrem sem erro, e o servidor não registrou nenhum:
      Fluxo de caixa, as páginas do job (TES-1014/26, aba Fluxo), do projeto
      e da abertura (TES-1012/26) no financeiro, Contas a Pagar e a Receber
      com "vencidas", Central Financeira, home, a Conciliação nos 4 períodos e
      a aba Títulos.
    - "Últimos 90 dias" vai de 24/07/26 a 21/10/26.
    - Os números batem com o banco no dia de Brasília. Na Central, o Contas
      a Receber mostra 21 pendentes (19 a faturar + 2 vencidos). Na home, são
      12 contas a pagar e 2 a receber vencidas.
- **Fica como está:**
  - As views `freelancers_com_status` (10 `current_date`) e
    `freelancers_lookup` (2), da frente do Antonio.
  - Na home, o `created_at` é comparado com `"…T00:00:00"` sem fuso, e o mês
    de cadastros começa às 21h do último dia do mês anterior. Só registro.

## ⚠️ Nota de 2026-10-21 (2) — o PDF da NF emitida só para administrador e financeiro

- **Por quê:** o bucket `faturamentos-nf` (PDF da NF do Contas a Receber)
  pedia só que a pessoa fosse do tenant, para abrir, anexar e apagar. A tela
  esconde a NF de quem não tem o menu Financeiro, mas o banco não escondia:
  com o próprio login e o console do navegador, RH, gerente de projeto,
  produtor e freelancer (87 pessoas ativas) listavam, baixavam e podiam
  apagar os 20 PDFs. O Tiago autorizou em 21/10/2026.
- **O que mudou:** migration `20261021500001_faturamentos_nf_storage_so_admin_e_financeiro.sql`.
  As três policies do bucket passam a pedir `is_tenant_admin` ou
  `is_tenant_financeiro` do tenant da pasta, a mesma regra do bucket
  `impostos`. Nenhum código mudou: `uploadNfPdf`, `urlAnexoNf` e
  `abrirDocumentoDoLancamento` já eram só de administrador e financeiro, e
  nenhuma tela do job abre o PDF da NF.
- **Conferido:**
  - **Banco** (`authenticated`, `begin read only`): administrador e
    financeiro veem os 20 PDFs e passam nas regras de anexar e apagar. RH,
    gerente de projeto, produtor e freelancer veem 0 e são recusados ao
    anexar. Os buckets `fornecedores` e `envios-faturamento` seguem como
    estavam.
  - **API real do Storage**, com os logins de teste de produtor, freelancer
    e GP: a lista do bucket volta vazia e o link assinado de uma NF do
    TES-1013/26 é recusado ("Object not found"). Os dois buckets de controle
    continuam listando. As sessões foram encerradas.
  - **Não conferido na tela como administrador ou financeiro:** não há login
    de teste desses papéis. A regra deles é a mesma do `impostos`, que já
    está em uso.
- **Fica como está:** a tabela `faturamentos` (Task 016) continua mostrando
  número e valor das notas a quem tem acesso à empresa. A declaração do
  Simples (`fornecedores`) e o anexo da PO (`envios-faturamento`) aguardam a
  decisão do Tiago.

## ⚠️ Nota de 2026-10-21 (3) — a declaração do Simples: quem abre, anexa e apaga (revisão da decisão 142)

- **Por quê:** o bucket `fornecedores` pedia só que a pessoa fosse do
  tenant. Qualquer login, inclusive o RH, listava, anexava e apagava
  declarações pelo console do navegador.
- **O que mudou:** migrations `20261021500002` e `20261021500003`. Abrir e
  anexar: quem cadastra fornecedor (administrador, financeiro, gerente de
  projeto, produtor e freelancer). Apagar: só administrador e financeiro,
  porque o arquivo tirado do cadastro fica no bucket como comprovante
  (decisão 142 §2). Regras e conferência na decisão 142 §6. Só comentários
  mudaram no código (`fornecedores/actions.ts`).
- **Na tela, nada muda:** a produção continua sem o campo da declaração no
  cadastro rápido e no lápis da PP (decisão 142 §5).

## ⚠️ Nota de 2026-10-21 (4) — a empresa do job nos pop-ups de aprovar save e de cancelamento da fila

- **Completa a nota de 2026-10-19 (1):** a linha **Empresa**, logo abaixo
  do Projeto, tinha entrado em "Dados da produção", na conferência da fila e
  no envio da produção, mas não nos outros dois pop-ups da fila. Agora entra
  também no **"Aprovar save"** e no **"Cancelar o job…?"**. O Tiago achava
  que já estava no sistema e pediu para colocar.
- **Dado:** o mesmo embed da conferência
  (`empresa:empresas!jobs_empresa_id_fkey(nome_fantasia, razao_social)`,
  nome fantasia ou razão social), em `listarSavesNaFila` (`dados.ts`,
  `SaveNaFila.empresaNome`) e em `listarCancelamentosNaFila`
  (`cancelamentos.ts`, `CancelamentoNaFila.empresaNome`). A página passa os
  dois objetos inteiros (`...s`, `...c`) aos pop-ups.
- **Conferido no dev do worktree, como administrador, sem gravar nada:**
  - "Aprovar save" do TES-1030/26 mostrou "Empresa · Empresa Teste". Não
    havia pedido aguardando: um desvio temporário na leitura da fila listou
    o pedido já aprovado; ficou fora do commit.
  - "Cancelar o job ESC-1001/26?" mostrou "Empresa · Agência California".
    Só aberto e fechado: o pedido continua pendente.
  - tsc, lint e build limpos.

## ⚠️ Nota de 2026-10-22 (1) — as linhas da errata com borda vermelha na revisão da abertura (revisão da decisão 185)

- **O quê:** com o job em revisão depois de uma errata, a planilha do job no
  financeiro mostra as linhas que a errata mudou com uma borda vermelha de
  2px em volta da linha inteira, sem fundo — a mesma do design do módulo
  Suprimentos. Vale na aba Planilha Interna e no pop-up do "Visualizar
  planilha interna" do formulário em revisão. Do protótipo de 17/10, o
  Tiago escolheu só o destaque: sem faixa, sem selo e sem lista na faixa da
  revisão.
- **Quais linhas:** as de `linhasAlteradasNaRevisao` (decisão 185) — as
  mesmas que travam o envio de PP. Alterada, nova e cancelada; a errata que
  só reorganiza não destaca nada. Registrada a revisão, o destaque some.
- **Código:** token `ERRATA.linhaEmRevisao` (`_planilha/blocos.ts`); prop
  `linhasDaRevisao` em `JobRealizadoSection`, `JobItemRealizadoTable`,
  `AberturaForm` e `PopUpDaPlanilha`; a página `financeiro/jobs/[jobId]`
  lê as linhas junto da revisão. A linha do pedido de save em aprovação
  continua em âmbar, e a versão antiga do histórico não destaca a revisão.

## ⚠️ Nota de 2026-10-22 (2) — a exceção no fechamento do internacional na abertura (decisão 206)

- Quando a versão aprovada do job internacional tem **exceção no
  fechamento** (int. taxes, impostos BR ou custo de transação fora do
  padrão, registrados pelo administrador), o financeiro vê:
  - na **fila**, o selo "Exceção no fechamento" na coluna Job (a dica traz
    as taxas);
  - na **conferência** que a linha abre e na página **"Abrir job no
    financeiro"**, a faixa âmbar com cada taxa e o padrão ao lado, o motivo,
    quem e quando;
  - no pop-up **"Abrir … no financeiro?"**, a linha da exceção.
- Dado: `JobNaFila.excecao_fechamento`, lido no `SELECT_JOB_FILA` pelo embed
  `versao_excecao:versoes_orcamento!jobs_versao_orcamento_aprovada_id_fkey(…, excecao_por:profiles!excecao_fechamento_por(nome))`.
- Conferido com o TES-1031/26 (teste, não aberto; envio cancelado depois).

## ⚠️ Nota de 2026-10-23 (1) — Resultado de Job, e as colunas novas de Visualizar Jobs (decisão 207)

- **Central Financeira:** cartão novo **Resultado de Job**, o segundo da
  grade, ao lado de Abertura de Job (de Contas a Pagar em diante, todos
  descem uma casa). Rota `/financeiro/resultado-de-job`, sem abas: a lista
  de jobs do financeiro.
- **As duas listas** (Resultado de Job e a aba Visualizar Jobs da Abertura)
  terminam em **Valor do Job · Faturamento · Rentabilidade**. Saíram
  Recebimentos e Custos — da tabela, da faixa do projeto, da linha de
  totais e do Excel. O Faturamento perdeu o selo da esteira (os chips de
  cima continuam filtrando pela situação) e mantém o número da NF.
- **Rentabilidade = a do job:** valor do job − impostos − custo planejado,
  na conta do financeiro, em R$ (grafite) e em % do valor do job. É o
  número do registro da abertura e do "Resultado Op. (Planejado)" do
  cabeçalho do job. Conta em lote em `lib/data/rentabilidade-dos-jobs.ts`,
  com as mesmas funções da página; o par R$ e % em `rentabilidadeDoJob`
  (`lib/calculos/abertura-do-job.ts`), que o formulário da abertura passou
  a usar.
- `JobAberto` ganhou `rentabilidade` e `rentabilidade_pct` (nulos sem a
  conta). `JobsAbertosList` recebe `tela: "abertura" | "resultado"`: cada
  tela guarda os próprios filtros dos títulos, tem o seu texto de lista
  vazia e o seu nome de arquivo do Excel. `notas-de-caixa.ts` foi apagado
  (só servia às colunas que saíram).
- Conferido logado em 23/10/2026: nove jobs (nacional, save, faturado em
  parte, Mídia Off, mensal, zerado) com a Rentabilidade igual à da página
  do job, ao centavo e no %.
- **Fica para depois:** o relatório Rentabilidade de Jobs ainda usa outra
  conta (ver decisão 207, "Fora desta decisão").

## ⚠️ Nota de 2026-10-23 (2) — a planilha do job no financeiro abre as PPs de cada linha (decisão 208)

- Na aba Planilha Interna de `/financeiro/jobs/[jobId]` (a mesma seção da
  produção), toda linha com PP tem a seta que abre as PPs embaixo dela, uma
  por sublinha: "↳ PP-00214 · Pago — serviço", com R$ Unit., QT, D/M e
  Total no Realizado. "Exibir › PPs abertas em todas as linhas" abre todas.
- No financeiro a sublinha é só leitura (não há o painel de PPs da
  produção). No "Editar orçado" as PPs ficam fechadas.
- **Conferido** no TES-1014/26; ver
  [decisão 208](../decisions/208-pps-em-sublinhas-na-planilha-interna.md).

## ⚠️ Nota de 2026-10-23 (3) — a PP no cartão corporativo (decisão 209)

- A PP do cartão corporativo não tem fornecedor: lista de PPs, títulos e
  aprovação mostram "Cartão corporativo — {plataforma}"; o dossiê mostra a
  plataforma e o link da compra (abre em aba nova) e "Cartão corporativo: a
  PP vai sem nota" no lugar do documento anexo.
- Aprovar: "Como vai ser pago" abre em **Cartão de Crédito**, travado, com o
  tipo em Custo Operacional; o financeiro escolhe o cartão e o subtipo. O
  servidor recusa outra forma, e a CHECK `pp_cartao_corporativo_aprovada`
  repete a regra (a intenção é gravada antes da RPC de aprovação).
- Sem retenção nem nota: anexar a NF depois, pelo financeiro, é fase futura.
- **Conferido** com a PP-00397 (TES-1001/26) aprovada no cartão "ZZ Teste
  Empresa Teste", com o título em Títulos a Pagar. Ver
  [decisão 209](../decisions/209-pp-no-cartao-corporativo.md).

## ⚠️ Nota de 2026-10-26 (1) — o histórico da planilha: as tabelas e a tela de carga (decisão 211, A1)

- Seis tabelas de histórico, só de leitura para admin e financeiro e escritas
  só pelas funções da carga: `historico_cargas`, `historico_movimentos`,
  `historico_notas`, `historico_jobs`, `historico_rateio_regional` e
  `historico_saldos`. Elas não tocam lançamentos, contas nem relatórios.
- Tela nova em **Financeiro › Cadastros › Histórico da planilha**, com cartão
  em Cadastros do Financeiro (só para admin e financeiro). Ela lê o pacote
  (.json do script `empacotar.ts`) no navegador e mostra período, linhas e
  somas. Ela avisa as contas que faltam cadastrar e a carga ativa do mesmo
  período, que vai ser substituída, e envia em partes. A lista mostra as
  cargas com a situação; a ativa se desfaz e a incompleta se descarta, e o
  registro fica.
- O banco liga os textos aos cadastros (a conta é obrigatória; o resto fica
  como texto quando não tem par), recusa período depois de 30/09/2026 e
  movimento fora do período, e confere linhas e somas ao concluir. Concluir,
  desfazer e descartar auditam.
- **Conferido** com uma carga pequena (BB California, janeiro de 2023):
  entrou, foi refeita e desfeita, e uma carga recusada no meio foi
  descartada. As tabelas estão vazias; a primeira carga é a A2. Ver
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-26 (2) — a primeira carga do histórico da planilha (decisão 211, A2)

- Duas contas novas em Cadastros › Contas bancárias, com saldo inicial 0 em
  01/10/2026 e empresa contábil California; o saldo de 30/09 entra na
  virada:
  - **Fundo Fixo California:** tipo caixa.
  - **BB Americas:** conta corrente do Banco do Brasil Americas, em dólar na
    vida real. O extrato OFX dela não vai bater com o histórico, que está em
    reais.
- A 1ª carga (01/01/2023 a 30/06/2026) está ativa: 56.713 movimentos em 11
  contas, 3.222 notas, 3.586 jobs, o rateio e os saldos. Ela ainda não aparece
  em tela nenhuma além da lista de cargas: a Conciliação é a A3, os relatórios
  são a A4.
- **Conferido:** contagens, somas e o movimento de cada conta mês a mês são
  os do pacote. O saldo de 30/06 bate com o da planilha em 8 das 11 contas;
  nas outras três, a diferença são as frações de centavo que a planilha guarda
  (R$ 2,33 na California Santander). Ver
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-26 (3) — o histórico da planilha no Extrato da Conciliação (decisão 211, A3)

- Antes de a conta começar no sistema (a data do saldo inicial dela), o
  Extrato mostra o histórico da planilha numa seção própria, só para leitura.
  Ela usa a mesma grade e os mesmos quatro cartões, e o saldo parte da
  abertura da carga. O ⓘ diz a aba e a linha da planilha.
- Período todo antes do início: só o histórico. Período que atravessa: o
  histórico, uma nota com o saldo em que ele termina e o saldo inicial do
  sistema, e os lançamentos do sistema embaixo. Período sem histórico numa
  conta que tem: uma faixa com atalhos para o primeiro e o último mês.
- O filtro de período agora acompanha a mudança de período por link e pelo
  voltar do navegador (antes ficava na data anterior).
- **Conferido** na California Santander (março de 2024 e junho a agosto de
  2026), no Fundo Fixo California (maio de 2025, igual ao saldo da planilha)
  e na BB GoCrazy antes do histórico. Ver
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-26 (4) — o filtro de período da Conciliação anda mês a mês (decisão 211, A3)

- **Datas pela URL:** as datas "De" e "Até" do filtro seguem a URL e
  acompanham os atalhos e o voltar do navegador. O `DatePicker` ganhou um
  `value` opcional, controlado; sem ele, os outros usos seguem como estavam.
- **Setas e "Mês atual":** as setas ‹ › andam um mês inteiro a partir do mês
  do "De", e "Mês atual" volta ao padrão.
- **O histórico:** o mês é a unidade de navegação, e o limite de 3.000 linhas
  fica como proteção, sem paginação.
- O filtro é do Antonio: os ajustes foram aprovados pelo Tiago, combinados com
  ele, em 26/10/2026. Ver
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-26 (5) — a DRE do histórico em Relatórios (decisão 211, A4)

- **Onde:** Relatórios › "DRE do histórico" (`/relatorios/dre-historico`),
  cartão só para admin e financeiro. Empresa (Agência California, CCH, Hitlab,
  Ventura) e ano (2023 a 2026) pela URL; linhas da DRE da planilha × quatro
  trimestres e o ano.
- **Regra:** `lib/historico-financeiro/dre.ts` (com testes). Uma regra só por
  linha no lugar das fórmulas da planilha: receita crédito − débito; custo e
  despesa débito − crédito; todas as contas, menos as próprias de outra
  empresa (a Santander Hitlab só na DRE da Hitlab); bonificação depois do
  imobilizado em todas.
- **Banco:** função `historico_dre` (migrations `20261026100003` e
  `20261026100004`), SECURITY DEFINER com a trava de admin e financeiro, 0,2 s.
- **Só o realizado (Tiago, 26/10/2026):** sem as previsões que a DRE da
  planilha soma; elas entram no sistema na virada do 4T (Trilha B). Em 2025,
  por isso, a receita da California fica R$ 2,12 milhões abaixo da planilha.
- **Conferência:** `scripts/historico-financeiro/conferir-dre.ts`. Com tudo o
  que a planilha tem, 2023 a 2025 batem, menos quatro células explicadas pela
  própria planilha. Ver
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-26 (6) — a faixa de Hoje uma vez só na aba Títulos da Conciliação (revisão da decisão 195)

- **O quê:** a faixa "Hoje" da Conciliação › Títulos saía duas vezes — no
  topo, com os vencidos, e de novo no fim da lista —, e o console acusava a
  chave repetida `2026-10-26` em `PlanilhaDeTitulos`. A causa era o título a
  pagar sem data prevista (em 26/10, a AV-00003 e a AV-00004, testes da
  remessa Santander, R$ 0,05 cada): a ordem o punha por último, e o
  agrupamento por dia o contava como hoje.
- **Regra (Tiago, 26/10/2026, opção A):** o sem data entra na faixa de Hoje,
  como o vencido, e a lista ordena pela mesma data que agrupa. O saldo
  previsto o desconta hoje; o saldo no fim da lista não muda. O filtro de
  vencimento continua contando pelo vencimento do documento: o sem data só
  aparece em "Todos".
- **Código:** `ordenarPorDia` em `lib/financeiro/planilha-de-titulos.ts`, com
  dois testes novos; `comSaldoPrevisto` recebe o `hoje`. Contas a Receber,
  que usa `ordenarLinhas`, não muda. Ver a "Revisão de 26/10/2026" da
  [decisão 195](../decisions/195-planilhas-de-titulos-e-extrato-nas-mesmas-colunas.md).

## ⚠️ Nota de 2026-10-26 (7) — o resultado por regional do histórico em Relatórios (decisão 211, A4)

- **Onde:** Relatórios › "Resultado por regional do histórico"
  (`/relatorios/regional-historico`), cartão só para admin e financeiro.
  Empresa (California ou CCH), ano e período (ano ou trimestre) pela URL; as
  linhas das abas Gerencial × as regionais, "Sem regional" e o Total.
- **Regra (Tiago, 26/10/2026):** o lançamento com regional entra na regional
  dele, o TD se rateia pelo percentual do ano da planilha e o resto fica sem
  regional; a coluna Total é a DRE do histórico. As exceções da planilha (o TD
  ÷4) ficam documentadas e não se reproduzem. O rateio de cada ano aparece na
  tela, com a célula de origem.
- **Código:** `lib/historico-financeiro/regional.ts` (com testes) e a função
  `historico_regional` (migrations `20261026100005` a `20261026100007`). As
  peças de filtro dos dois relatórios do histórico estão em
  `app/(app)/relatorios/_historico/filtros.tsx`.
- **Conferência:** `scripts/historico-financeiro/conferir-regional.ts`. A
  California de 2023 a 2025 bate com as abas Gerencial, menos as exceções. Ver
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-26 (8) — o resultado por regional pela divisão de cada job (decisão 211, A4)

- **O que mudou:** o relatório "Resultado por regional do histórico" segue a
  DRE regional da planilha (as abas "DRE Califa Regional" e "DRE CMH
  Regional" do Fechamento). O faturamento e o custo operacional se dividem
  pelas partes de cada job (o grupo "RATEIO %" das abas Res. Jobs); o imposto
  é o teórico (a alíquota "Imp Real %" do job); o benefício do ISS e do PERSE
  (o teórico menos o imposto pago, Tipo CT) entra depois do lucro líquido,
  rateado pelo faturamento de cada regional no trimestre. A última linha
  continua fechando com a DRE do histórico.
- **Banco:** `historico_jobs` ganhou `rateio_regional` (jsonb) e
  `imposto_teorico_percentual`; a carga lê os dois do pacote, e
  `historico_regional` devolve o REC e o CO divididos (`pelo_job`) com o
  imposto teórico (`teorico`). Migrations `20261026100008` e `20261026100009`.
  A 1ª carga foi refeita pela tela com o pacote novo.
- **Pacote:** a tabela de jobs tem duas colunas a mais: o pacote antigo não
  passa mais na tela (gere de novo pelo `empacotar.ts`).
- **Projetos proprietários (Tiago, 26/10/2026):** a Copa (jobs com "COPA" na
  coluna REGIONAL da Res. Jobs 2026) e os projetos da CCH ("CMH" na Res. Jobs
  CMH 2026) saem das linhas de cima e entram num bloco abaixo do resultado,
  somados só no lucro após investimento, como no Fechamento: a Copa metade NE
  e metade SP, os da CCH na Doca. Migration `20261026100010`; a divisão fica em
  `EMPRESAS_DO_REGIONAL.projetos`. Projeto novo precisa entrar lá.
- **Conferência:** `conferir-regional.ts --fechamento`. De 2023 a 2025, as duas
  empresas batem com a DRE regional do Fechamento, menos os trimestres em que a
  planilha faz o benefício job a job e a CCH de 2023. Ver
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).
- **Nas linhas da CMH, "NE" é a Doca e "SP" é a Agency** (Tiago, 26/10/2026):
  `codigosDoLancamento` em `lib/historico-financeiro/regional.ts` (só a coluna
  Reg, não a divisão dos jobs) e o de-para de regionais, para as próximas
  cargas.

## ⚠️ Nota de 2026-10-26 (9) — a data prevista de pagamento obrigatória no Pagamento avulso (revisão da decisão 082)

- **O quê:** no Pagamento avulso (Contas a Pagar e "Novo lançamento" da
  Conciliação), a "Data prevista de pagamento" (desde a decisão 331, "Data de vencimento") passou a ser obrigatória ao
  criar e ao editar: rótulo com asterisco, sem vir preenchida, e o servidor
  recusa sem ela ("Informe a data prevista de pagamento."). No cartão nada
  muda (a data vem da fatura), e aberto da Conciliação automática o
  formulário segue vindo com a data da linha do banco.
- **Por quê:** era o único caminho de um título a pagar ficar sem data (nota
  6 deste dia). As outras origens nascem com data ou a recebem na aprovação.
- **A AV-00003 e a AV-00004** (testes da remessa Santander, R$ 0,05, sem
  data) entravam em toda remessa nova — estavam até nas remessas reais 25 e
  32. Não foram pagas: excluídas pela tela em 26/10/2026, com a autorização
  do Tiago (avulsa não tem "cancelar"). Os itens das remessas ficam como
  histórico.
- **Trava no banco (Tiago, 26/10/2026):** o CHECK
  `chk_avulsa_a_pagar_tem_data` em `contas_avulsas` recusa a avulsa a pagar
  fora do cartão sem data (migration `20261026700001`). Testado em
  transação desfeita: sem data recusada, com data aceita, apagar a data
  recusado.
- **Código:** `lib/validations/conta-avulsa.ts`, com teste novo, e
  `conta-avulsa-drawer.tsx`. Ver a "Revisão de 26/10/2026" da
  [decisão 082](../decisions/082-a-despesa-sem-job-nasce-com-rateio-e-a-recorrencia-vira-titulo-30-dias-antes.md).
## ⚠️ Nota de 2026-10-26 (10) — a rentabilidade dos jobs do histórico em Relatórios (decisão 211, A4)

- **Onde:** Relatórios › "Rentabilidade dos jobs do histórico"
  (`/relatorios/rentabilidade-historico`), cartão só para admin e financeiro.
  Empresa, ano, período (o ano ou a coluna T) e visão (cliente, marca ou job)
  pela URL.
- **Regra (Tiago, 26/10/2026):** as duas contas das abas Res. Jobs. O resultado
  é a receita do job (Tipo REC) menos o imposto das notas emitidas e o custo
  (Tipo CO); a rentabilidade é o resultado menos o fee líquido, que a planilha
  separa por dentro da receita menos o imposto, pelo percentual de cada job
  (12% na California, 15% na CCH). A coluna se chama "Fee (planilha)": não é o
  honorário orçado. Vale só para o histórico; os jobs novos seguem os
  honorários das planilhas internas.
- **Banco:** `historico_jobs.fee_percentual`, o índice
  `idx_historico_movimentos_job` e a função `historico_rentabilidade_jobs`
  (migration `20261026100011`). A 1ª carga foi refeita pela tela com o fee de
  cada job; a recarga levou também o de-para da CMH (Reg "NE" = Doca, "SP" =
  Agency).
- **Investimentos da CCH fora (Tiago, 26/10/2026):** as sete linhas da aba Res.
  Jobs CMH que são investimentos (Doca, Tipo CMH DOC; Makkna, Tipo CMH MK)
  ficam com custo zero no relatório dos jobs; o valor segue na DRE como
  "Investimento Doca" e "Makkna". O custo do job é o Tipo CO.
- **Código e conferência:** `lib/historico-financeiro/rentabilidade.ts` (com
  testes) e `scripts/historico-financeiro/conferir-rentabilidade.ts`. De 2023 a
  2025, a California bate com as abas Res. Jobs em quase todos os jobs; as
  exceções da planilha (os investimentos da CCH listados como jobs, as fórmulas
  da CCH de 2025 e 2026 e da Hitlab) estão na
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-26 (11) — o faturamento dos jobs do histórico em Relatórios (decisão 211, A4)

- **Onde:** Relatórios › "Faturamento dos jobs do histórico"
  (`/relatorios/faturamento-historico`), cartão só para admin e financeiro,
  com os filtros da rentabilidade do histórico (agora em
  `app/(app)/relatorios/_historico/jobs.ts`).
- **Regra (Tiago, 26/10/2026):** as notas do job, o par do Faturamento de
  Jobs. O histórico não tem o valor contratado, então a tela compara o
  faturado (as notas emitidas do job, em qualquer data) com o recebido (as
  notas com data de recebimento na planilha) e mostra o a receber. Na visão
  por job, a situação: Recebido, Parcial, A receber ou Sem nota. O recebido é
  o da nota, não o banco: a receita do banco por job está na rentabilidade.
- **Banco:** a função `historico_faturamento_jobs` (migration
  `20261026100012`), só de leitura, com a trava de admin e financeiro.
- **Código e conferência:** `lib/historico-financeiro/faturamento.ts` (com
  testes) e `scripts/historico-financeiro/conferir-faturamento.ts`, que refaz o
  SUMIFS da coluna IMPOSTO com o valor da nota. Batem 2.688 de 2.712 jobs; os
  24 que diferem estão na
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-26 (12) — o faturamento do histórico por CNPJ emissor (decisão 211, A4)

- **Visão padrão "CNPJ"** em `/relatorios/faturamento-historico`, como as abas
  de Faturamento da planilha:
  - uma linha por emissor, com o valor de cada mês pela data de emissão e o
    faturado, o recebido e o a receber do ano;
  - as notas fora de job somam no total e aparecem marcadas;
  - o CNPJ abre a lista das notas dele.
- **Filtro "Emissor"** nas visões por cliente, marca e job.
- **Banco:** `historico_faturamento_notas` e o `historico_faturamento_jobs`
  com as somas por emissor (migration `20261026100013`).
- Detalhes na
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-26 (13) — o pacote do 3T do histórico, preparado e sem carga (decisão 211, A5)

- **Contrato do pacote:** a coluna "Ano Comp." dos movimentos passa de 20
  para 120 caracteres (`lib/historico-financeiro/pacote.ts`), porque duas
  linhas do 3T trazem uma anotação digitada nela. Sem migration: o banco
  guarda `text`. A tela de carga só aceita o pacote do 3T depois do deploy.
- **Pipeline:** a lista de pendências da padronização cobre a 1ª carga e o 3T,
  com a carga de cada uma, e a planilha de revisão mostra a carga.
- **3T na versão de 25/10:** E1, E2 e E3 rodadas e o pacote montado
  (7.325 movimentos, 385 notas), sem carga. A 1ª carga não muda. As 9
  pendências do 3T são de um job que falta nas abas Res. Jobs. Detalhes na
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## Código do projeto do financeiro sem a sigla — 23/10/2026 (decisão 210)

Aplicada em 26/10/2026 (migration `20261023950001`, destrutiva, na hora
combinada com a frente do Antonio). O projeto do financeiro passa a `F-NNNN/AA`
(`AMB-F004/26` → `F-0001/26`), pela ordem de criação; ano = o da criação do
projeto, não mais o do início do job. Os rótulos da foto da abertura trocam
o código (152 de 154; os 2 de projeto apagado ficam). 80 projetos viraram
`F-0001/26` … `F-0080/26`. Novo registro
`codigos_de_projeto_financeiro_usados`: o número de projeto apagado sem job
não volta. Detalhes em `HANDOFF_ORCAMENTO.md` e na decisão 210.

## Marca, empresa e regional no registro da abertura — 26/10/2026 (decisão 214)

- **Registro no financeiro:** duas linhas novas depois de Categoria e
  Serviço — Empresa | Regional e Cliente (travado) | Marca. Marca, empresa
  e regional chegam com as do job; o financeiro troca na abertura e no
  "Editar registro", e a troca vale para o job inteiro. A regional segue a
  empresa; a marca tem o "+" para cadastrar outra do cliente.
- **Empresa do job ≠ empresa do projeto** passa a ser possível (resposta
  do Tiago: "Só o job"). Trocar a empresa do projeto não mexe mais em job
  já aberto.
- **Resumo lateral, conferência e foto do histórico** mostram marca,
  empresa e regional.
- **Relatórios de Rentabilidade e Faturamento** filtram pela marca do job
  (`jobs.produto_id`), não mais pela do projeto; com o preenchimento, o
  resultado de hoje não mudou.
- **Conferência:** no TES-1030/26 (P-0006/26), como administrador: troca
  para Hitlab (regional escolhida sozinha), salvar (job Hitlab com projeto
  em Empresa Teste; foto nº 2 com os três campos), volta para Empresa Teste
  (regional em branco até escolher "Teste"), salvar (foto nº 3). "+" da
  marca aberto e fechado sem cadastrar. Fila do TES-1029/26 com os campos
  preenchidos. Relatório de Rentabilidade abre normal. tsc limpo.

## Cliente do job no financeiro — 26/10/2026 (decisão 215)

- O cliente que a fila, a abertura, os jobs abertos, contas a pagar e a
  receber, o fluxo de caixa e os relatórios mostram é o do job
  (`jobs.cliente_id`, o do orçamento), e não mais o do projeto. Hoje os
  dois são iguais em todos os jobs; passam a diferir em projeto com
  orçamentos de clientes diferentes.
- `emitir_faturamento`, `enviar_job_para_faturamento`,
  `enviar_lote_para_faturamento`, `vw_faturamento_pendente` e
  `vw_fluxo_caixa` leem o cliente do job (mesmo resultado de antes,
  conferido).

## ⚠️ Nota de 2026-10-26 (14) — Mídia System: marcar na abertura, "Liberar NFs" e conferir a NF na prestação (decisão 216)

- **Abertura:** caixa "Mídia System" no fim do "Registro no financeiro"
  (também no "Editar registro"; trava depois que há PP sem NF ou depois da
  liberação). No job aberto, o mesmo campo mostra o estado e o botão
  **"Liberar NFs"**, com a lista das PPs que foram sem NF. Não volta atrás.
- **Contas a Pagar:** a PP sem NF é aprovada e paga como qualquer PP. Depois
  da liberação, a NF chega pelo chip "Prestação de Contas", com aprovar e
  reprovar da verba — **sem saldo nem estorno** (`valor_devolvido = 0`).
  **Primeiro a PP, depois a prestação:** com a PP ainda em avaliação, a tela
  diz "Aprove a PP antes da prestação" e o banco recusa a ordem inversa.
- **Fiscal:** a NF entra no cadastro de notas na aprovação da prestação,
  como a NF da verba (crédito de PIS/COFINS no mês da emissão). A PP paga
  sem NF **sai sem retenção** — risco aceito pelo Tiago.
- **Conferido** no TES-1029/26 (P-0006/26): NF 9216 da PP-00572 no cadastro
  de notas, realizado do item intacto. Ver
  [decisão 216](../decisions/216-midia-system.md).

## ⚠️ Nota de 2026-10-27 (1) — o 3T de 2026 carregado no histórico (decisão 211, A5)

- **Carga "3T 2026"** (01/07 a 30/09/2026, planilha de 25/10) feita pela
  tela, a pedido do Tiago: 7.325 movimentos, 385 notas, 3.586 jobs, 41 saldos
  e 40 linhas de rateio, ativa ao lado da 1ª carga. O banco conferiu com o
  pacote, e os 26 grupos de conta por mês são iguais.
- **Relatórios do histórico:** passam a ir até 30/09/2026. Os números dos
  anos anteriores podem mudar: o job soma o que recebeu e pagou em qualquer
  data, e a DRE soma pela competência.
- **Extrato da Conciliação:** o histórico aparece antes da data do saldo
  inicial de cada conta. Hoje essa data é 01/08 na California Santander e
  11/09 em oito contas, então o fim do 3T fica escondido até o saldo inicial
  passar para 01/10, com o saldo do extrato de 30/09 (próximo passo, com os
  saldos que o Tiago vai mandar).

## ⚠️ Nota de 2026-10-27 (2) — saldo inicial da BB California e da California Santander em 01/10 (decisão 211, A5)

- **Conta bancária e conciliação** agora respondem ao Tiago, e não à frente
  do Antonio (Tiago, 27/10/2026).
- **As duas contas correntes começam em 01/10/2026 com R$ 0,00,** como o
  extrato do banco: a aplicação automática (Rende Fácil e ContaMax) vai virar
  conta de investimento à parte. A BB California mudou pela tela. A California
  Santander mudou pela migration `20261027100001`, porque a tela trava saldo
  inicial de conta com lançamento. Era R$ 100.000,00 em 01/08. Na Santander,
  as 8 baixas de PP de agosto e setembro ficaram antes do início.
- **No Extrato,** setembro mostra o histórico da planilha até 30/09 e outubro
  começa em R$ 0,00. Detalhes na
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## O código do projeto sai das telas — 27/10/2026 (decisão 217)

- Fila de abertura: a coluna "Projeto · Cliente", o funil e o "Ordenar de A
  a Z" usam só o nome; a busca deixa de casar o código do projeto (continua
  com o do job). "Aprovar save" e "Cancelar o job" mostram o nome do
  projeto (o do financeiro, no cancelamento).
- Visualizar Jobs e Resultado de Job: grupo e coluna "Projeto" só com o
  nome, que é o link para o projeto do financeiro; funil e ordem pelo nome;
  grupos na ordem de criação do projeto (`projeto_criado_em`, era o código).
  O Excel perde a coluna "Código do projeto".
- Formulário da abertura: campo, opções do combo (ordenadas pela criação),
  lápis, "+", dica, resumo e diálogo de confirmação sem código; busca do
  combo só pelo nome; erro de nome repetido "…com este nome no cliente X".
- Histórico da abertura: a foto mostra só o nome; no projeto apagado, o
  código do rótulo gravado é cortado na hora de mostrar (`semCodigoNoRotulo`).
- Página do projeto do financeiro e faixa do job no financeiro: só o nome.
- Contas a Pagar, tela da PP (Origem no job): "projeto · cliente".
- **Conferência (27/10/2026):** no Chrome, logado como administrador, no
  `P-0006/26 · Teste` e nos jobs TES do projeto: um verificador procurou
  `P-`/`F-NNNN/AA`, "código do projeto" e "nome ou o código" no texto
  visível, nas dicas e nos placeholders de cada tela e pop-up — zero em
  todas. Prints de antes e depois na página
  https://claude.ai/artifact/V2i6P4pthYtNJahKEAnWJG.

## A folha ainda não aprovada no fluxo de caixa — 27/10/2026 (decisão 218)

- `vw_fluxo_caixa` ganha o ramo `previsao_folha` (migration
  `20261027100002`): a linha da folha em rascunho, enviada ou pendente de
  correção, sem título, entra como "Folha prevista · MM/AAAA", somada por
  empresa e regional, sem nome. Data: a prevista da linha; vazia, dia 03 do
  mês seguinte. Só competências a partir de 10/2026; vencida vai para a
  próxima janela de pagamento. Ao aprovar, o título entra e a previsão sai.
- Rótulo "Folha prevista" na composição da célula (`fluxo-caixa-matriz.ts`).
- ⚠️ **A aprovação e a folha automática (2026-10-27).** No código da frente
  do Antonio, com autorização do Tiago: a aprovação da linha grava o título
  na mesma data da previsão (`dataDePagamentoDaFolha`, era o último dia do
  mês); a geração do "Gerar folha" passa para o banco
  (`gerar_folha_da_competencia`, migration `20261027100003`), e a rotina
  `gerar-folhas-automaticas` (pg_cron, 03:00 de Brasília) gera a folha do
  mês seguinte uma vez, 30 dias antes do pagamento: a 11/2026 nasce em
  03/11. Detalhes na
  [decisão 218](../decisions/218-folha-prevista-no-fluxo-de-caixa.md).

## ⚠️ Nota de 2026-10-27 (3) — contas de aplicação e as contas da Hitlab e da Go Crazy em 01/10 (decisão 211, A5)

- Quatro contas de investimento novas, pela tela, com o saldo do extrato de
  30/09 em 01/10: Santander ContaMax California (R$ 14.648,13), BB Rende
  Fácil California (R$ 132.975,94), Santander ContaMax Hitlab (R$ 32.827,98)
  e Santander ContaMax GoCrazy (R$ 68.516,98). Sem agência e conta: o OFX é o
  da conta corrente.
- Santander GoCrazy e Santander Hitlab começam em 01/10 com R$ 0,00 (eram
  11/09): a GoCrazy pela tela, a Hitlab pela migration `20261027100006`
  (tem baixas, só de 14/10). Agência e conta preenchidas na BB California,
  na Santander GoCrazy e na Santander Hitlab, para a importação do extrato
  reconhecer a conta.
- Detalhes na
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-27 (4) — a cauda do histórico: outubro dos jobs até o 3T (decisão 211, A6)

- **Carga `cauda`** (migration `20261027100007`, `empacotar.ts --cauda`):
  depois do corte, só os movimentos e as notas dos jobs até o 3T que não
  existem no sistema. Carregada pela tela: 01/10 a 25/10, 1.058 movimentos,
  R$ 4.418.507,94, 54 notas. A cauda nova substitui a ativa.
- **Conciliação** (migration `20261027100008`): a linha do extrato se
  concilia "do histórico" (`conciliar_linha_pelo_historico`), sem
  lançamento; o motor da aba Banco acha a cauda antes dos títulos (mesmo dia
  e valor) e depois deles (até 5 dias e somas do dia), e resolve sozinho na
  importação. Saldo do fechamento, do resumo e o saldo anterior contam a
  cauda.
- **Extrato e fluxo de caixa** (migrations `20261027100009` e `100010`): a
  cauda entra no Extrato na ordem do dia e no fluxo como realizado; o fluxo
  lê a view página a página (passou de mil linhas).
- Detalhes na
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## ⚠️ Nota de 2026-10-28 (1) — a regra do extrato que vira transferência (decisão 211, A5)

- `extrato_regras.conta_destino_id` (migration `20261028100001`): a regra
  com conta de destino cria e efetiva uma transferência entre contas no
  sentido do sinal da linha, liga a perna da conta corrente à linha do banco,
  e o Desfazer apaga as duas pernas. `criar_regra_de_transferencia` confere
  conta ativa, outra conta, mesmo CNPJ e não cartão.
- Aba Banco: "Lembrar como regra" com "Transfere para outra conta"; atalho
  "Criar uma regra para este histórico" na linha sem correspondência; a
  linha da regra de transferência diz "Transferência feita pela regra".
- Motor: a linha que uma regra descreve não procura a cauda do histórico.
- Cinco regras criadas (aplicação e resgate da California Santander e da
  Santander GoCrazy, BB Rende Fácil) e 42 transferências feitas nos
  extratos de outubro. Detalhes na
  [decisão 211](../decisions/211-importacao-do-historico-da-planilha-financeira.md).

## Os parâmetros do job na abertura — 28/10/2026 (decisão 224)

- Na aba **Planilha Interna** de "Abrir job no financeiro", embaixo de
  "Planilha do job · …", a linha de parâmetros da versão: Honorários e
  Impostos (nacional e mensal); Fee, Int. taxes, Impostos BR, Int.
  transaction costs e o câmbio (internacional); Honorários + base, Veículo e
  Impostos (Mídia Off). "Editar" → Salvar → pop-up com o de → para, o impacto
  e o motivo obrigatório.
- Grava no job (`jobs_parametros`); a versão aprovada não muda. O valor do
  job, o faturamento previsto e a foto da abertura acompanham, e o
  formulário da aba Abertura do Job lê os números novos.
- Na página do job aberto (`/financeiro/jobs/[jobId]`), a linha fica com o
  cadeado; no internacional, o **"Editar câmbio"** continua (até o
  encerramento).
- O registro vai para **Alterações do Financeiro** como "Parâmetros do job".
- Teste: TES-1036/26 (ZZ Teste 224 parâmetros internacional, P-0006/26),
  criado pelos fluxos da tela: fee 12 → 13%, int. taxes 18,02 → 0,37%, custo
  de transação 0 → R$ 550 na fila (valor do job R$ 64.514,85 → 54.109,67);
  aberto com esses números; câmbio 5,40 → 5,60 na fila e 5,60 → 5,65 depois
  da abertura. Mudar o fee depois da abertura: recusado pela função do banco
  (simulação desfeita).

## ⚠️ Nota de 2026-10-28 (2) — a regra do histórico antes do título (decisão 199)

- Motor (`lib/conciliacao/motor.ts`): a regra do histórico passou de passo 6
  (depois dos títulos) para 2b, logo depois de "saiu e voltou". A linha cujo
  histórico casa com uma regra vai pela regra mesmo quando um título tem o
  mesmo valor; a baixa feita à mão que bate continua antes da regra.
- O caso: duas tarifas de R$ 250,00 na California Santander ("TAR PIX PGTO
  FORNEC", 21/10) recebiam a sugestão de duas PPs de verba de R$ 250,00, e a
  regra "TAR" não chegava a elas. Lançadas pela regra depois da mudança.
- Regras novas, criadas pela tela com o Tiago:
  - BB California, "TAR" → 04 · Custo Fixo · Tarifa bancária, Agência
    California: três tarifas de outubro, R$ 738,60;
  - BB California, "COBRANCA DE I.O.F." → 07 · Despesa Administrativa ·
    Outros, Agência California, onde a planilha lançou o IOF de outubro
    (R$ 5.599,01);
  - Santander GoCrazy, "TAR" → 04 · Custo Fixo · Tarifa bancária, Agência
    California, regional SS: 12 tarifas, R$ 406,00.
- Nas contas da California e da GoCrazy, a empresa gerencial é a
  California; na Hitlab, Hitlab; CCH não tem conta. A tarifa da California
  Santander e do BB vai sem regional ("TD", rateada); a da GoCrazy vai para
  SS, como a planilha (ver a nota 3).

## ⚠️ Nota de 2026-10-28 (3) — a regional na regra do extrato (decisão 211)

- Migration `20261028300001`: `extrato_regras.regional_id` (opcional; vazio
  é o "TD" da planilha). `criar_regra_do_extrato` ganha `p_regional_id`
  (confere que a regional é da empresa da regra) e `lancar_pela_regra`
  grava a regional no lançamento.
- "Lembrar como regra": campo **Regional**, "Todas (TD, pelo rateio)" por
  padrão, com as regionais da empresa escolhida. A regra mostra a regional
  no centro ("04 · Custo Fixo · Tarifa bancária · SS").
- O Tiago mudou a decisão da nota 2 ("Na verdade vamos fazer como a
  planilha. Colocando as tarifas da conta GO CRAZY como SS."): a regra "TAR"
  da GoCrazy e as 12 tarifas que ela lançou receberam SS pela migration
  (só o campo vazio, com auditoria `extrato.regra_regional`).

## ⚠️ Nota de 2026-10-28 (4) — "PIX DEVOLVIDO" também é devolução (decisão 211)

- O Santander escreve a volta do PIX como "DEVOLUCAO DE PIX" ou "PIX
  DEVOLVIDO". O motor (`formaDoHistorico`) e `registrar_saiu_e_voltou`
  (migration `20261028300002`) passam a aceitar os dois.
- 29 pares "saiu e voltou" na California Santander (R$ 183.170,40), todas
  as devoluções de outubro. Nas duas "NAO EFETUADA" de 08/10 (R$ 350 e
  R$ 1.200), a saída do dia estava ligada à cauda: desfeita a ligação de
  uma de cada valor e feito o par (o extrato não diz qual favorecido ficou
  sem o PIX).

## ⚠️ Nota de 2026-10-28 — parâmetros do job também depois da abertura (decisão 224)

- Na página do job aberto, o "Editar" da linha de parâmetros vale para
  qualquer modelo, com as regras do "Editar orçado": até a primeira nota
  emitida ou o encerramento. A previsão de recebimento, os recolhimentos de
  imposto e o envio ainda sem nota acompanham. Com nota, cadeado; o câmbio
  do internacional segue até o encerramento.
- Migration `20261028400001` (só tira a recusa "só o câmbio" da função).
- Teste no TES-1036/26 (fee 13 → 14% com o job aberto). Ver a
  [decisão 224](../decisions/224-parametros-do-job-na-abertura.md).

## ⚠️ Nota de 2026-10-28 (5) — conciliar em conjunto (decisão 211)

- Migration `20261028300003`: `conciliar_em_conjunto(p_linha_ids,
  p_lancamento_ids)` liga várias linhas do banco a várias baixas sem linha da
  mesma conta quando a soma bate ao centavo e cada linha recebe ao menos uma
  baixa (a baixa com os juros, e as partes da mesma guia, contam como uma).
  `conciliada_como = 'conjunto'` e o mesmo `grupo` nas linhas; o Desfazer
  solta o conjunto inteiro, e `lancamento_desliga_a_linha` também, quando
  uma baixa dele é cancelada.
- Aba Banco: em "Baixa no sistema, sem linha no banco", o botão "Conciliar
  em conjunto com linhas do banco" abre o diálogo com as linhas pendentes e
  as baixas sem linha até 7 dias da baixa; só confirma com a soma batendo.
- Usado nos 4 PIX de 14/10 da Santander Hitlab contra as 5 PPs do job
  AMB-1002/26 (dois conjuntos, R$ 197.176,80).

## ⚠️ Nota de 2026-10-28 (6) — "Editar orçado": tipo da linha com PP e data do faturamento que nasce (revisão da decisão 115)

- No "Editar orçado" da Planilha Interna, a linha com PP ou PP a emitir
  passa a trocar de tipo, mas só entre AR, B, C, F e FI (a lista só mostra
  esses, e o `title` da célula diz por quê). BV segue travando. A PP não
  muda.
- O job (ou o mês do mensal) sem parcela de previsão de recebimento, em que
  a alteração faz entrar faturamento, não recusa mais: o pop-up pede a data
  de cada mês ("Meses sem previsão de recebimento: informe a data") e cria a
  parcela com o valor que entra. Na fila da abertura, nada muda.
- Migration `20261028600001` (função nova `travas_do_tipo_nas_linhas_do_job`
  e `registrar_alteracao_do_financeiro` com a trava nova e o
  `recebimento_novo`).
- Origem: o UER-1002/26, Always On da Universal aberto com as 35 linhas em
  F · Interno, que o financeiro vai corrigir para A · Repasse com os
  honorários zerados (parâmetros do job, decisão 224). Teste no TES-1035/26,
  desfeito. Ver a §12 da
  [decisão 115](../decisions/115-o-financeiro-edita-o-orcado-do-job.md).

## O projeto do financeiro com jobs de clientes diferentes — 29/10/2026 (decisão 228)

- O campo Projeto da abertura e do "Editar registro" deixa de filtrar pelo
  cliente do job: busca em todos os projetos abertos, em dois grupos
  ("deste cliente" em cima, "de outros clientes" embaixo). Cada linha mostra
  os clientes dos jobs do projeto, e a busca acha também pelo cliente.
- O servidor (`conferirProjetoEContas` em `abertura-de-job/actions.ts`) deixa de
  recusar "O projeto escolhido é de outro cliente". O "+" com nome repetido
  manda escolher o projeto na lista.
- `/financeiro/projetos/[id]`: o card "Cliente" vira a lista dos clientes
  dos jobs ("Clientes" quando há mais de um).
- `listarProjetosFinanceiro` (`lib/data/projetos-financeiro.ts`) traz os
  clientes de cada projeto numa consulta enxuta aos jobs, em paralelo; o
  resumo "A, B e mais N" fica em `lib/resumo-dos-clientes.ts`, sem import de
  servidor, porque o combo é componente de cliente.
- Sem migration. A reclassificação retroativa (Fair Culture & Business em
  nove projetos, Festa Debut em três) fica com o financeiro, pelo "Editar
  registro". Ver a [decisão 228](../decisions/228-projeto-do-financeiro-com-jobs-de-clientes-diferentes.md).

## ⚠️ Nota de 2026-10-30 — "Projeto unificado", só da empresa do job (revisão da decisão 228)

- O campo Projeto da abertura e do "Editar registro" passa a se chamar
  "Projeto unificado" e lista só os projetos da empresa escolhida no job.
  A empresa do projeto é a dos jobs dele, fora o job em edição
  (`empresas` em `ProjetoFinanceiroOpcao`; `listarProjetosFinanceiro`
  recebe o id do job). Trocar a empresa tira o projeto de outra empresa.
- `conferirProjetoEContas` recusa projeto com job de outra empresa.
- Sem migration. Ver a §§7–11 da
  [decisão 228](../decisions/228-projeto-do-financeiro-com-jobs-de-clientes-diferentes.md).

## O câmbio fechado no recebimento do job internacional — 29/10/2026 (decisão 229)

- Contas a Receber › Faturamento: no job internacional (modelo
  `internacional`, moeda e cotação de compra na versão aprovada), o
  "Registrar recebimento antes da NF" abre o formulário do câmbio:
  valor na moeda e cotação (preenchidos com o job), bruto em R$, IOF (0,38%
  sugerido), tarifa, líquido e variação cambial. `cambioPorJob` vem do
  `page.tsx`; a action é `registrarRecebimentoCambio`
  (`actions-recebimento-antes-nf.ts`) → RPC
  `registrar_recebimento_antes_nf_cambio`.
- Três lançamentos do job: o bruto (`recebimento_antes_nf`), o IOF e a
  tarifa (origem nova `cambio_custo`, em 16 · Despesas de câmbio). A
  variação fica em `recebimentos_antes_nf.variacao_cambial` e soma no saldo
  da primeira parcela da nota: fila (`vw_faturamento_pendente.variacao_cambial`,
  mostrada debaixo do saldo), Faturar, fluxo de caixa,
  `saldoAFaturarDoJob` e a trilha de faturamento do job
  (`FaturamentoDoEnvioUnico.variacaoCambial`).
- Cancelar o recebimento apaga os três lançamentos. Uma vez por nota.
- Testado no TES-1036/26 (P-0006/26): envio pela página do job, câmbio a
  5,05 com tarifa (três lançamentos, previsão do envio zerada para o
  usuário), cancelamento, câmbio a 5,35 (+R$ 1.574,55, acima do envio) e a
  emissão da nota pelo convertido numa transação desfeita (fila zerada,
  parcela 1 paga). O recebimento a 5,35 ficou registrado como dado de teste.
- ⚠️ Das 22h23 às 22h27 (horário de Brasília) de 29/10/2026 as duas FKs
  novas de `recebimentos_antes_nf` para `lancamentos_financeiros` deixaram
  ambíguos o embed `lancamento:lancamentos_financeiros(...)` do Contas a
  Receber e o `antes_nf:recebimentos_antes_nf(id)` das baixas; a migration
  `20261029950004` as tirou. Ver a
  [decisão 229](../decisions/229-cambio-fechado-no-recebimento-do-internacional.md).

## ⚠️ Nota de 2026-10-30 (2) — os jobs de cada projeto unificado no campo e no painel (decisão 228 §12)

- Opção A+B do protótipo "Projetos e Jobs": o "N jobs ▾" em cada linha da
  lista do campo Projeto unificado e o painel "Ver todos os projetos
  unificados e os jobs de cada um", no pé da lista
  (`abertura-de-job/[jobId]/projetos-unificados.tsx`).
- `ProjetoFinanceiroOpcao.jobs` vem da mesma consulta aos jobs que já dava
  clientes e empresas (sem consulta nova); o job em edição fica de fora.
- Testado em 30/10 com o TES-1013/26: levado de "Testes Sistema" para
  "Teste Always On" pelo painel, conferido na visão agregada e devolvido
  pela lista. A recusa de projeto de outra empresa foi testada pela action
  com o payload do TES-1036/26, sem gravar.

## ⚠️ Nota de 2026-10-30 (3) — "Editar planilha" e a revisão da abertura junto (decisão 115, §13)

- O "Editar orçado" virou **"Editar planilha"** e abre também os parâmetros
  do job (decisão 224), que perderam os botões próprios — menos na Mídia
  Off e com a planilha travada pela nota.
- **Com o job aberto nada acompanha sozinho.** "Continuar para a abertura"
  leva o rascunho à aba Abertura do Job, em revisão sobre os números novos
  (`preverAlteracaoComRevisao`); o rodapé "Registrar alteração e revisão"
  fica embaixo de todas as abas e grava a alteração e o registro juntos
  (`registrarAlteracaoComRevisao` → `editarRegistroDaAbertura` com a foto
  `revisao_financeiro`, migration `20261030300001`). O envio sem nota
  continua acompanhando. Na fila, como antes.
- Revisão da abertura (esta e a da errata): linha com R$ 0,00 pede
  confirmação e é apagada no registrar.
- Teste no TES-1029/26 (P-0006/26), desfeito; ficaram 4 alterações de
  teste no histórico dele.

## ⚠️ Nota de 2026-10-30 (4) — a cauda ampliada: competência até o 3T (decisão 211)

- A cauda do histórico passa a ter, além dos jobs até o 3T fora do sistema,
  todo movimento de outubro sem job, do DRE, com competência até o 3T (folha
  de setembro, impostos, custos fixos, avulsas, imobilizado), fora
  empréstimo e mútuo (`movimentoDaCauda`). No sistema fica só o 4T.
- Migration `20261030400001`: `historico_concluir_carga`, na troca de cauda,
  passa a ligação com o banco do movimento antigo para o novo de mesma
  digital, conta e valor, em vez de soltar todas as linhas do banco.
- Textos da tela (Histórico, aba Banco, Extrato, fluxo de caixa) dizem
  "competência até o 3T".

## ⚠️ Nota de 2026-10-30 (5) — a soma do histórico só junta o mesmo favorecido (decisão 211)

- `lib/conciliacao/historico.ts`: a soma de várias linhas da cauda (mesmo
  job, todas do dia, duas a três) passa a exigir o mesmo favorecido; a linha
  sem favorecido só casa sozinha. A cauda traz o `fornecedor` para o motor.
- Imposto retido na fonte pelo cliente ("… retido na fonte"): nunca casa com
  saída; entra no recebimento do mesmo cliente, a nota mais as retenções
  dela (`notaComRetencoes`).
- 29 ligações antigas que somavam favorecidos diferentes foram desfeitas;
  14 recebimentos ligados à nota mais as retenções; a regra nova ligou mais 24.

## ⚠️ Nota de 2026-10-30 (6) — as devoluções de empréstimo na cauda (decisão 211)

- `movimentoDaCauda`: o grupo EMP entra na cauda com data até
  `EMPRESTIMO_NO_EXTRATO_ATE` (21/10). As devoluções de 25/10 ficam de fora
  até aparecerem no extrato; aí a data anda e o pacote sai de novo.
- O mútuo (MÚTUO INT) continua fora: a função própria está em protótipo,
  aguardando o Tiago.
- Os juros de 25/10 têm competência 3T e seguem na cauda, sem linha no banco.

## ⚠️ Nota de 2026-10-30 (7) — o 4T até 25/10 pelo histórico, passo a passo (decisão 211)

- O único DRE do sistema lê só as cargas do histórico: o que é lançado como PP
  ou conta avulsa não aparece nele. O DRE do sistema continua por fazer.
- A descrição da planilha traz o código da PP ("PP00141"). Use esse código para
  casar: favorecido e valor iguais podem ser o pagamento do mês seguinte.
- 13 PPs aprovadas baixadas contra 10 linhas do banco. 17 linhas seguem com PP
  em avaliação, aguardando aprovação.

## ⚠️ Nota de 2026-10-30 (8) — as PPs já pagas que estavam em avaliação (decisão 211)

- **O que mudou:** 19 PPs aprovadas pelo fluxo de sempre e baixadas contra 17 linhas da California Santander (R$ 423.551,20), com autorização do Tiago. Sem mudança de código.
- **Notas:** as 10 PPs com NF usaram os dados que o GP digitou; os PDFs não foram abertos. Foram pagas pelo valor cheio, então nenhuma retenção foi registrada.
- **Correção:** a PP-00194 foi para a linha de 21/10 (estava na de 20/10). A linha de 20/10 voltou a pendente.
- **Em aberto:** a PP-00264 tem os valores das parcelas trocados no sistema, e a parcela de R$ 1.241,60 paga em 23/10 não tem linha própria no extrato.

## ⚠️ Nota de 2026-10-30 (9) — a carga só DRE (decisão 211)

- **O que mudou:** o histórico tem um terceiro tipo de carga, `so_dre`, para o que já foi pago pelo sistema. Conta no DRE, no regional e na rentabilidade, e não no saldo, no extrato nem na conciliação.
- **Carregada:** "Outubro 2026 · só DRE", 85 linhas, −R$ 1.043.805,56 (55 de PP baixada e 30 de tarifa e taxa).
- **A lista** vem da conferência com o banco, em `<versão>/so-dre/linhas.json`, fora do git. Gere com `empacotar.ts --so-dre`.
- **Regra:** a mesma linha não pode estar na cauda e no só DRE. O empacotador e o banco recusam.
- **Índice:** `uq_historico_cargas_ativa_periodo` passou a incluir o tipo.

## ⚠️ Nota de 2026-10-31 — a ordem do resto de outubro e as transferências com a XP (decisão 211)

- **Ordem:** transferências; mútuo; linhas sem job; linhas soltas; empréstimo de 25/10; por último, os jobs dentro e fora do sistema.
- **Transferências:** 8 linhas do banco registradas e conciliadas, de TR-00058 a TR-00065. Sem mudança de código.
- **Atenção:** a XP California e a XP GoCrazy ficam negativas até o saldo inicial entrar pelo extrato.
- **Linha de chegada:** a diferença final entre banco e sistema tem de ser a dos jobs reservados, com os valores na decisão 211.

## ⚠️ Nota de 2026-10-31 (2) — Mútuo entre empresas (decisão 230)

- **O que mudou:** o mútuo entra pelo Novo lançamento, pela linha do banco e pela tela nova Financeiro › Mútuos entre empresas. Mora em `transferencias_contas`, com `tipo = 'mutuo'`.
- **Pernas:** duas entre CNPJs do grupo; uma com empresa de fora (`fornecedores.empresa_de_fora`). Tipo 12 · 998 Mútuo interno, regional TD.
- **Conciliação:** seção nova "Mútuo entre empresas", com "Lançar mútuo", e "IOF do mútuo" no "Lançar avulso".
- **Fluxo de caixa:** linhas (−) e (+) Mútuo interno; o mútuo a transferir aparece como previsto.
- **Extrato:** a perna traz a outra empresa como fornecedor e o trimestre do Tipo.
- **Saldo de abertura:** carregado por SQL em `mutuos_saldo_abertura`, sem valores no repositório.
- **Apuração do IOF:** uma guia por CNPJ que emprestou e por mês, só para empresa de fora, a partir de outubro. Vale o valor da guia, e o calculado fica ao lado. Código em `lib/fiscal/iof-mutuo.ts`.
- **Impostos a Pagar:** o detalhe do título em aberto ganhou "Corrigir o valor".

## ⚠️ Nota de 2026-11-02 — o IOF que já está no histórico (decisão 230)

- **O que mudou:** a guia de 15/10 da GoCrazy, do mútuo com a Community, continua como linha do histórico e agora soma no IOF do par. `mutuos_iof_historico` marca a linha do banco, e `vw_mutuos_iof_historico` traz o valor dela.
- **Sem contar duas vezes:** nenhum movimento foi criado ou alterado. DRE, fluxo de caixa e saldo não mudam.
- **Abertura:** o IOF pago da abertura GoCrazy × Community volta ao valor de 30/09. O total da tela não muda.

## ⚠️ Nota de 2026-11-02 (2) — a guia presa à linha do banco e o trimestre do histórico (decisões 230 e 211)

- **Guia:** a marcação passou da digital da planilha para a linha do banco. Editar a linha na planilha não tira mais a guia do IOF pago. A digital fica só como registro.
- **Índice:** a FK do pagador de `mutuos_iof_historico` ganhou índice.
- **Extrato:** as linhas do histórico mostram o trimestre do Tipo da planilha, e não o da data. Só muda a coluna: saldo, fluxo e DRE ficam iguais. Vale para as 1.661 linhas da cauda, e 1.652 delas mudam de trimestre.

## ⚠️ Nota de 2026-11-02 (3) — a cauda e o só DRE até o extrato de cada conta (decisão 211)

- **O que mudou:** a cauda leva também o DRE sem job do 4T, e as duas cargas vão até o extrato de cada conta (`so-dre/cortes.json`). Base: a planilha de 01/11.
- **Só DRE:** passa a ter também "a planilha diz, o sistema ainda não tem". São 322 linhas: 97 com caixa no sistema e 225 sem, estas listadas à parte em `so-dre/linhas-sem-caixa.json`.
- **Cuidados:** job não lançado sai do só DRE e vai para a cauda. A futura DRE do sistema precisa de corte, ou as baixas somam com essas linhas.
- **Carga:** primeiro a cauda, depois o só DRE. A lista do só DRE sai da conferência com o banco e precisa ser refeita a cada planilha: o `id` muda, e a `digital` muda se data, texto, fornecedor, Tipo ou job mudarem.

## ⚠️ Nota de 2026-11-02 (4) — Notas de sócio no Tipo 15 (decisão 231)

- **Plano:** o Tipo 15 passa a Ambos e ganha o subtipo 15.001 "Notas de sócio". Regra em `lib/financeiro/notas-de-socio.ts` e, no banco, em `_eh_notas_de_socio`.
- **Conciliação:** seção nova "Empresa de fora". O PIX de quem tem esse cadastro não aparece mais como "Devolução de mútuo": a linha pergunta em "Lançar". O "Lançar avulso" das outras linhas de crédito também oferece Notas de sócio, já preenchido.
- **Recebimento avulso:** com esse subtipo, pede o número da nota (`contas_avulsas.numero_nf`) e não pede rateio. O número vai para a descrição.
- **Pagamento avulso:** no mesmo subtipo, também sem rateio, ao criar e ao editar.
- **Regional:** Extrato e Títulos mostram TD. A trava do rateio (`exige_rateio_conta_avulsa`, `criar_conta_avulsa`, `substituir_rateio_conta_avulsa`) abre exceção só para este subtipo.
- **Empresa:** `banco.conta.empresaId` traz a gerencial do CNPJ da conta, e a nota já abre com ela.
- **Conferido:** funções em transação desfeita; tela real na Conta Teste, com extrato simulado: criar, baixar, conciliar, desfazer, editar e excluir. As 4 linhas do arquivo `teste-notas-de-socio.ofx` ficaram ignoradas nessa conta.
- **Planilha:** segue diferente na linha da DRE (DIV-001). Ver a decisão.

## ⚠️ Nota de 2026-11-02 (5) — as linhas soltas, pelo favorecido do dia inteiro (decisão 211)

- **Achado:** a linha do banco é sempre a soma das linhas de **um** favorecido no mesmo dia. As "somas de favorecidos diferentes" vinham de pares ligados só pelo valor: a linha da planilha ficava presa a outra linha do banco, de mesmo valor ou de outro dia. Banco e planilha batem por dia depois de soltar 40 ligações de data errada.
- **Refeito na California Santander e na GoCrazy:** pareamento do mês inteiro por favorecido (programação inteira, `scipy`), conferido contra o que estava gravado: 115 linhas desfeitas e 137 religadas (136 conferidas iguais ao plano; a outra é a da migration abaixo). Nenhuma linha segue ligada a outra data. Também: 8 somas do mesmo favorecido (BB, California Santander, Hitlab), a nota com retenção de 13/10 e a PP-00406 na linha de 23/10 (estava na de 20/10).
- **Migration `20261102500001`:** na troca da cauda, a linha do banco que perde parte das linhas da planilha voltava a pendente com a outra parte presa, e nem conciliar nem desfazer resolviam. A conclusão da cauda agora solta essa parte. A linha da GoCrazy (ordem 3) recuperou a ligação de 30/10.
- **As 210 pendentes têm motivo:** 171 esperam os jobs do 4T (o par está no só DRE) e 19 têm parte no só DRE; 10 diferem em 1 ou 2 centavos; 5 só fecham em conjunto (3 TEDs de 14/10 e 2 créditos do BB de 20/10); 4 sem classificação; 1 sem explicação (−R$ 4.200 de 26/10). A conciliação pelo histórico exige soma exata e uma linha só: centavos e conjunto esperam o Tiago.

## ⚠️ Nota de 2026-11-02 (6) — o registro de divergências com a planilha (decisão 211)

- **Pedido do Tiago (31/10):** toda diferença do sistema em relação à planilha no histórico documentada num lugar só, explicável para a gestão. Ficou em `docs/divergencias-sistema-planilha.md`: DIV-001 a DIV-042, cada uma com valor, causa, qual número vale e uma frase para a gestão. Só "omissão da planilha" com a fórmula ou o texto da célula como prova.
- **Conferência (planilha de 01/11, cargas de 02/11):** DRE, regional, rentabilidade e faturamento, célula a célula, decompostos em planilha − previsões − falta carregar − regra = sistema. A soma fecha nas 25.927 células, e nenhuma diferença de regra ficou sem explicação. A coluna do sistema é igual ao banco: 66.112 linhas e os mesmos 1.013 agregados da DRE.
- **3T:** as 64.038 linhas até 30/09 estão no sistema com valor, data, Tipo e job iguais; 24 só têm texto diferente (DIV-029).
- **Achados novos com prova:** espaço sobrando no texto da aba Santander, que o SUMIFS deixa de fora (DIV-015, seis casos); TOTAL CO da Hitlab sem a coluna do PayPal (DIV-027); um job em duas linhas por espaço no nome (DIV-028); crédito no Tipo CO somado como receita (DIV-026).
- **Repositório público:** o registro tem só totais. A tabela mensal do repasse aos sócios e as linhas da planilha ficam fora. O comparador temporário é uma página privada, sem as linhas; a versão com as linhas é um arquivo local, fora do git.
- **Decisão 211:** os códigos DIV foram postos ao lado das frases, sem reescrever o texto, com uma nota datada sobre os R$ 630.000.

## ⚠️ Nota de 2026-11-02 (7) — As previsões da planilha no sistema (decisão 232)

- **Carga nova, tipo `previsao`:** as 3.044 previsões da planilha de 01/11 (R$ 70,4 mi de entradas e R$ 54,4 mi de saídas), carregadas pela tela de Cadastros › Histórico da planilha. Pacote com `empacotar.ts --previsoes`.
- **Antes de acontecer, não somam:** saldo, Extrato, fluxo de caixa, regional e rentabilidade leem só a previsão ligada ao banco. A DRE do histórico ganha o seletor "Só realizado / Com previsões" (`historico_dre` com `p_previsoes`; a versão de três argumentos segue e chama a nova com falso).
- **Conciliação:** depois da cauda e dos títulos, a linha do banco posterior ao dia da planilha procura a previsão de mesmo valor na conta, de 10 dias antes da data prevista em diante, sem limite de atraso (revisto no mesmo dia, para a previsão vencida não se perder). Só a única se resolve sozinha. Ligada, a previsão fica com a data do banco (gatilho `trg_historico_previsao_na_data_do_banco`; a prevista fica em `data_prevista`), e o Desfazer devolve a data prevista.
- **Troca de versão:** a mesma previsão herda a ligação; a já ligada que a versão nova não traz continua; a cauda que a traz como realizada herda a ligação, e a previsão sai.
- **Conferido:** o realizado não mudou (DRE, regional, rentabilidade, saldos, resumo e fluxo iguais antes e depois); com previsões, a DRE de 2026 dá planilha − regra − falta carregar em cada empresa e trimestre. A tela da DRE e a conciliação da California Santander conferidas no navegador.


## ⚠️ Nota de 2026-11-02 (8) — a carga até 01/11 e a California Santander até 31/10 (decisão 211)

- **Cargas novas, pela tela de Cadastros › Histórico da planilha:** cauda (1.930 linhas, −R$ 4.133.840,82) e só DRE (384 linhas, +R$ 2.918.161,32) até 01/11 em todas as contas, da planilha de 01/11. O que vem depois do extrato de cada conta fica "a conciliar" até o extrato chegar.
- **Empacotador:** `EMPRESTIMO_NO_EXTRATO_ATE` passa a 28/10, a data em que as duas devoluções de empréstimo aparecem no extrato da California Santander.
- **Conferido:** o banco devolve os mesmos 1.017 agregados da simulação, que zerava o "falta carregar" em 2026. 1.632 ligações herdadas.
- **Conciliação da California Santander:** 63 pares e 5 somas do mesmo dia e fornecedor pela ação Conciliar, e a TR-00068 (XP California → California Santander, R$ 3.300.001,04, 28/10) ligada à linha do banco. Sobram 50 linhas de 27 a 31/10: 40 esperam o job do 4T; as outras estão nas DIV-043, DIV-044 e DIV-045.
- **Três linhas de 26/10 ignoradas** com o OK do Tiago ("Pode ignorar"): duas repetidas pelo extrato novo com outro texto e a de R$ 4.200,00, que só o extrato parcial tinha (DIV-042). Cada uma guarda o motivo, e a auditoria registra `extrato.linha_ignorada`.
- **Esperando o Tiago:** o extrato da ContaMax de outubro, que explica o saldo do extrato de 31/10.

## ⚠️ Nota de 2026-11-02 (9) — a aba Banco não quebra mais depois de importar um extrato (decisão 029)

- **O erro:** depois de importar um extrato, a aba Banco da Conciliação parava com "Cannot read properties of undefined (reading 'id')", e só voltava recarregando a página. No grupo de linhas iguais (mesmo dia e valor, mais títulos que linhas), a tela guarda o título escolhido para cada linha. A importação faz o motor rodar de novo, e ele pode dar a outra linha o título que estava marcado ali: o grupo continuava com as mesmas linhas, mas a escolha guardada apontava para um título que tinha saído dele.
- **A correção:** a chave do grupo (`chaveDoGrupo`, em `banco-tabela.tsx`) passa a incluir, além das linhas, o título marcado em cada uma e os títulos para trocar. Quando qualquer um deles muda, o grupo recomeça da escolha do motor. Uma troca feita pelo "Trocar…" continua valendo enquanto os dados do grupo não mudam.
- **Conferido:** com os dados reais da California Santander, montando a tabela fora da página, sem gravar nada no banco. Antes da correção, o mesmo erro; depois, os 8 grupos com mais títulos que linhas mostram o título novo, sem erro. O "Trocar…" segue funcionando na página.

## ⚠️ Nota de 2026-11-03 — as previsões da planilha no fluxo de caixa (decisão 232)

- **O que entrou:** a `vw_fluxo_caixa` ganhou o ramo `previsao_planilha` (classe `previsao`), com as previsões da planilha que o sistema ainda não prevê. Ficam de fora:
  - os jobs do sistema;
  - a folha (DP) dos meses com folha no sistema;
  - o imposto sem job de competência do 4T em diante, que vale o do Fiscal;
  - o mútuo a transferir já cadastrado.
- **A previsão ligada ao banco** passa a contar como realizada no fluxo, como o saldo já contava.
- **Na carga de 01/11:** 2.433 previsões, com R$ 52,20 mi de entradas e R$ 44,14 mi de saídas.
- **Na tela:** a linha virou "Só previsão (jobs, recorrências e planilha)", e a descrição da página cita a planilha.
- **Migrations:** `20261103100001` e `20261103100002`. A segunda corrige o nulo do Tipo vazio.
- **Decidido (Tiago, 03/11):** as saídas "Salário" do Tipo CO em novembro e o imposto dos jobs do 4T ficam como estão até os jobs entrarem no sistema.

## ⚠️ Nota de 2026-11-03 (2) — a revisão do financeiro pelo protótipo (decisão 234)

- **Faturar:** Nº da PO e anexo da PO, opcionais, na avulsa (abaixo do job ou do cliente) e na nota de job (um par por job, já com o que veio do envio). Ficam no registro do faturamento: `faturamentos_po` e `faturamentos_po_anexos`. O anexo novo sobe por `uploadPoPdf` para o bucket `faturamentos-nf`; o do envio vai por referência.
- **Resultado de Job e Visualizar Jobs:** Empresa e Regional depois da Rentabilidade; "Por projeto" sem a coluna Projeto.
- **Conciliação:** o extrato do banco (OFX) só aparece na Conciliação automática. O Extrato perdeu a coluna Banco, a faixa vermelha e o botão de importar; os Títulos perderam a faixa verde e o sinal nas linhas. O botão de importar foi para o topo da Automática.
- **Planilha de títulos:** Descrição em até 2 linhas, origem numa linha, o texto inteiro ao passar o mouse quando cortado; na Conciliação › Títulos, a coluna é "Fornecedor".
- **Conciliação automática:** a fila dividida (opção E do protótipo): uma tabela, uma divisão por tipo, ações Conciliar / Revisar / Lançar / Cancelar baixa com a dica de cada uma, lupa à vista, "Agrupar lançamentos" no lugar do "Conciliar em conjunto", achado sozinho e com pop-up novo.
- **Fora:** o "Save do cliente" aguarda a aprovação de um protótipo próprio.
- **Migration:** `20261103700001` (aditiva).

## ⚠️ Nota de 2026-11-03 (3) — os custos fixos como recorrências (decisão 235)

- **O que entrou:** 133 recorrências mensais no Contas a Pagar, R$ 454.963,59 por mês. São os CF, DA e DM do 4T da relação de custos fixos de 27/10: Agência California 109 (inclui a Go Crazy, regional SS), CCH 21 e Hitlab 3. Os 133 títulos de novembro já nasceram aprovados (dias 04, 08, 10 e 20).
- **Sem fornecedor:** só 3 dos 73 estavam cadastrados. A descrição leva "descrição · fornecedor" da planilha. Até alguém ligar o fornecedor, o título não sai por remessa.
- **Rateio TD:** pela tabela `empresas_rateios_regionais` de 2026, a mesma da folha.
- **Previsão da planilha:** a recorrência guarda `previsao_chave` (md5 de fornecedor e descrição normalizados). A `vw_fluxo_caixa` tira do ramo `previsao_planilha` a previsão de mesma empresa, Tipo e chave, de competência igual ou posterior ao trimestre em que a recorrência nasceu. As contas de outubro com data em novembro ficam. Recorrência criada pela tela nasce sem chave e não tira nada.
- **Gravado pela ação da tela**, com auditoria, a partir de um pacote local. O repositório não tem nenhuma linha da relação, porque as descrições têm nomes.
- **Pendente:** a data de fim de duas linhas de R$ 75.000,00 que a planilha não prevê em janeiro, e o cadastro dos 70 fornecedores.
- **Migration:** `20261103800001` (aditiva).

## ⚠️ Nota de 2026-11-05 — a Conciliação automática: divisões fechadas, extrato novo, tudo conciliado e o período do extrato (decisão 239)

- **Divisões:** nascem fechadas, sempre (revisto em 06/11: a tela não lembra mais as que a pessoa abriu, e o extrato novo não abre nada; ver as notas abaixo).
- **Cabeçalho:** o "marcar todas" saiu; no lugar, expandir / recolher todas.
- **Tudo conciliado:** faixa verde com o próximo passo (fechar e importar a partir de …) e o botão de importar; "Fechada até …" quando já fechou.
- **Período:** na Automática, os Conciliados e o "N de M conciliados" são do período do último extrato, não do De/Até.
- **Importar:** o texto da área ficou numa linha.
- **Conferido:** na Conta Teste (fechadas, lembrar a aberta, expandir/recolher, "no extrato de 30/10 a 30/10/2026"); a faixa verde e o extrato novo, no protótipo. Sem migration.

## ⚠️ Nota de 2026-11-06 — o extrato novo chega com as divisões fechadas (revê a 239, ponto 2)

- O extrato que o navegador ainda não tinha mostrado não abre mais as divisões com linhas dele, e a faixa azul "acabou de chegar" saiu. Ao chegar, ele fecha todas e esquece as que estavam abertas; nas visitas seguintes, a tela volta a lembrar o que a pessoa abriu.
- Pedido do Tiago (06/11), revendo o fluxo no protótipo: o título e a contagem de cada divisão já dizem o que há para fazer.
- Saiu `LinhaDoBanco.importacaoId`, que só servia a isso. Sem migration.

## ⚠️ Nota de 2026-11-06 — as divisões abrem sempre fechadas (revê a 239, ponto 1)

- A Conciliação automática não lembra mais as divisões abertas: ao abrir a aba, ao sair e voltar, ao trocar de conta e ao chegar extrato, todas aparecem fechadas. As chaves `conciliacao.divisoes-abertas.<conta>` e `conciliacao.extrato-visto.<conta>` que ficaram nos navegadores são apagadas na primeira visita.
- Pedido do Tiago (06/11): "ao sair e voltar os agrupamentos devem ocultar suas linhas novamente". Sem migration.

## ⚠️ Nota de 2026-11-06 — o job entra e sai do Interno pelo "Editar registro" (decisão 240)

- **O que mudou:** no "Editar registro" do job aberto, o campo Serviço passou a listar o Interno, e o serviço de um job Interno pode voltar para os outros. A troca pede confirmação num pop-up ("Hoje → Ao salvar": tipo de custo só com as siglas, planejado e faturamento). Na fila de abertura nada mudou.
- **Entrar:** todas as linhas viram FI, o planejado passa a ser o orçado, o BV em negociação é cancelado, o faturamento e os impostos vão a zero, e o desembolso segue o orçado. **Sair:** FI vira B, o planejado fica, e o recebimento e os impostos voltam a pedir datas.
- **O orçamento vai junto** (exceção à 055, só para o Interno): a RPC `trocar_job_de_lado_do_interno` troca o serviço do orçamento (todas as versões), converte as linhas do job e grava os espelhos, numa transação, logo antes de o registro ser regravado. Na auditoria ficam `job.servico_interno_trocado` e `troca_do_interno` no `job.registro_abertura_editado`.
- **Bloqueiam a entrada** (`bloqueios_do_job_para_o_interno`): linha em save, pedido de save aguardando, BV confirmado ou recebido, envio para faturamento, nota emitida, recebimento registrado. A e D não bloqueiam.
- **Conferido (06/11) no TES-1035/26:** entrou (B → FI, planejado 8.000 → 10.000, faturamento 13.918,23 → 0, previsões de recebimento e de impostos apagadas, custo 10.000) e saiu (FI → B, faturamento 13.918,23 de volta, recebimento e impostos em 2 parcelas), tudo conferido no banco. Como combinado, o planejado do teste ficou em 10.000, não volta a 8.000. Os bloqueios dos 20 jobs TES foram conferidos no banco; o pop-up de bloqueio não foi visto na tela (o navegador travou por falta de memória).
- **Fora:** Always On → Ativação fica como já está no sistema (decisão do Tiago).
- **Migrations:** `20261105800001` e `20261106800001` (conserto: a soma dos motivos quebrava com `text[] || 'texto'`), aditivas.

## ⚠️ Nota de 2026-11-06 — a fila da Conciliação automática pelo que se faz (decisão 243)

- **Divisões:** 5 no lugar das 14 — Corrigir, Prontos para conciliar, Conferir, Lançar avulso · Não há no sistema, Conciliados. O motivo de cada linha vai na Situação ("Título exato", "Juros e multa", "Retenção na fonte"…). "Baixa à mão" virou "Já baixado".
- **Colunas:** Data | Descrição no banco | Valor | Situação | No sistema · Descrição | Fornecedor | Job | Tipo | TRI | Reg | Ação, com os filtros por coluna (decisão 165) e o corte entre Situação e No sistema. Tipo pelas siglas da planilha (REC, CO, CF…, MÚTUO INT, o nome da outra conta na transferência, ESTORNO); TRI como no Extrato.
- **Sem expandir:** o porquê, o centro de custo, o texto inteiro, o dono do CNPJ e as partes do agrupamento ficam nas dicas. Saíram as caixas de seleção; "Conciliar os N" de Prontos concilia tudo da divisão, em série.
- **Linhas iguais:** o sistema não escolhe mais o título; cada linha tem o seletor, e as colunas se preenchem ao escolher.
- **Job:** o código, e o nome do financeiro na dica, também em Títulos (as quatro planilhas) e no Extrato; a planilha usava o nome da produção nas PPs e nas notas.
- **Defeito corrigido junto:** a consulta das baixas ligadas mandava todos os ids num `.in()` só e falhava ("Bad Request") na California Santander, com ~1.400 conciliadas; agora vai em lotes de 150.
- **Conferido:** na Conta Teste e na California Santander (1.622 linhas, 1.347 das 1.405 conciliadas com Tipo; as 58 sem são saiu e voltou, fora da DRE), Contas a Pagar e Contas a Receber abrindo, o seletor das linhas iguais preenchendo as colunas (sem conciliar), a dica do job com o nome do financeiro em Títulos e no Extrato. Sem migration.

## ⚠️ Nota de 2026-11-06 — nada se concilia sozinho (decisão 244, revê a 201)

- A Conciliação automática não concilia mais nada sem clique: a baixa já lançada que bate, a linha da planilha, a tarifa pela regra, o título certo e a remessa ficam em **Prontos para conciliar**, e o "Conciliar os N" resolve a divisão inteira, em série.
- Saiu o aviso "N resolvidas sozinhas · Desfazer". As linhas que já se resolveram sozinhas antes continuam marcadas "Conciliado sozinho", com o Desfazer de cada linha.
- Até hoje, 304 das 1.820 linhas importadas tinham se resolvido sozinhas (201 da planilha, 54 tarifas, 49 baixas já lançadas). Sem migration; a RPC `marcar_linhas_avaliadas` fica sem uso.

## ⚠️ Nota de 2026-11-06 — as contas com extrato recomeçam em 03/11 (decisão 211)

- **Recomeço** (migration `20261106900001`, destrutiva, confirmada pelo Tiago): California Santander, BB California, Santander GoCrazy e Santander Hitlab, com as aplicações delas (ContaMax e Rende Fácil), começam em 03/11/2026 com o saldo do banco no fim de 02/11. As correntes ficam em R$ 0,00; as aplicações, com o saldo de 30/09 mais os movimentos de outubro dos extratos. Cada troca está na auditoria `conta_bancaria.atualizada`. As outras contas não mudaram.
- **A fila do financeiro começa no início da conta:** `banco-dados.ts` tira a linha pendente de antes de `saldo_inicial_data`, e `_condicoes_do_fechamento` (migration `20261106900002`) conta as pendentes e as baixas sem linha só do início em diante.
- **Os extratos de 03/11 entraram pela tela:**
  - California Santander: 43 linhas novas, as aplicações de 26 a 30/10 e as 38 de 03/11;
  - BB California: 8 novas;
  - Santander GoCrazy: 10 novas;
  - Santander Hitlab: nenhuma.
  No BB, 2 das novas repetem, com outro texto, linhas já importadas antes do início (−R$ 36.755,00 em 23/10 e R$ 300.000,00 em 26/10). Ficam fora da fila e do saldo.
- **O fim do período do OFX vai até a última linha** (`lib/conciliacao/ofx.ts`, com teste): o Santander mandou o extrato "de 01/10 a 31/10" com as linhas e o saldo de 03/11. O quadro comparava o saldo do banco de 03/11 com o do sistema de 31/10 e mostrava R$ 876.460,67 de diferença. Reimportado, o extrato vai de 01/10 a 03/11, e a diferença é a das 38 linhas a conciliar.
- **Falta:** o rendimento de outubro das aplicações (vem com o extrato delas) e o extrato das contas sem extrato no sistema.


## ⚠️ Nota de 2026-11-09 — save avulso: o save faturado sem job (decisão 247)

- **Faturar → "Save avulso"** (entre "Referente a um job" e "Sem job"): cliente, empresa, **Nome do save**, valor da NF, **Honorários (%)** (do cadastro do cliente) e **Imposto (%)**; o **crédito do cliente** é o principal da nota, NF × (1 − imposto) ÷ (1 + honorários). Centro de custo 01 · Receita e subtipo **Save** (novo), travados. Sem rateio de regional: a regional é a do job que consumir.
- A nota sai como avulsa e o save avulso nasce junto, numa transação só (`emitir_faturamento_save_avulso`). A NF com o save já consumido não se cancela.
- **Aba nova "Créditos de save"**: lista por cliente com o save avulso e os saves de jobs (Crédito, Consumido, Reservado, Saldo); o ícone de cada origem abre os jobs que consumiram, pelo nome do financeiro.
- **Na abertura** (faixa Saves e bloco "Saves deste job"), o consumo de save avulso aparece como "do save “Nome”", e o saldo do cliente soma os saves avulsos.
- **Receita migrada:** a parte da NF do save avulso que um job consome (consumo ÷ crédito × NF) entra no faturamento do job na `vw_job_rentabilidade` e divide o título no `vw_fluxo_caixa` (migration `20261109940003`), como no save de job. Aprovação da versão, abertura e errata de save conferidas pela tela no TES-1038/26.
- **Conferido:** NF TESTE-247 emitida pela tela (Empresa Teste, cliente Teste): crédito R$ 8.621,79, 01 · Receita · Save, sem rateio. Migrations `20261109940001` e `20261109940002`.

## ⚠️ Nota de 2026-11-09 — o "Exibir" do Resultado de Job e o prazo de pagamento (decisão 248)

- **Resultado de Job e Visualizar Jobs:** colunas Serviço e Status (sem "Cancelamento solicitado"), "Recolher todos" em "Por projeto" e o "Exibir", que liga e desliga 27 colunas por grupo, guardado por tela no navegador.
- **Custo e Impostos:** o planejado até o realizado ser assegurado, quando ele troca (custo linha a linha, pelas PPs concluídas; impostos pelo faturamento do job). A Rentabilidade continua no planejado.
- **Fluxo de Caixa do Job:** o 4º prazo, Pagamento (abertura → data média dos pagamentos), e os saldos e prazos numa faixa só.
- **Títulos de duas linhas:** nas colunas de valor, as duas linhas começam no mesmo ponto, em todas as listas com filtro por coluna.
- **Banco:** `vw_fluxo_caixa_job_datas` (migration `20261109950001`, aditiva), uma linha por job; a lista não lê as linhas cruas do fluxo.

## ⚠️ Nota de 2026-11-09 — a conta corrente com a aplicação automática numa linha só (decisão 249)

- **O par:** `contas_bancarias.conta_corrente_id` liga a aplicação automática (ContaMax, Rende Fácil) à corrente dela (migration `20261109960001`, aditiva). Uma aplicação por corrente, com gatilho que confere tipo e tenant. Os 4 pares vieram das regras de transferência do extrato. As XP ficam sem par.
- **Conciliação → lista de contas:** o par vira uma linha, "{corrente} · corrente + {aplicação}", com saldo, entradas, saídas e lançamentos somados. A coluna da esquerda abre e recolhe, e o clique na linha também. Abertas, a corrente e a aplicação aparecem recuadas, cada uma com o "›" para o extrato. Os pares chegam fechados.
- **Cadastro da conta de investimento:** campo "Aplicação automática da conta", com as correntes livres.
- **Importação:** na corrente com aplicação, o extrato sem nenhuma aplicação ou resgate em dia fechado é recusado (`lib/conciliacao/aplicacao-automatica.ts`, com teste). Conferido com o extrato de 31/10 da California Santander no formato novo.
- **Fica para depois:** o rendimento mensal das aplicações, pelo extrato da aplicação.

## ⚠️ Nota de 2026-11-10 — o subtipo único completa o centro de custo (decisão 251, revê a 068)

- **O problema:** a PP nasce só com o tipo 02 (decisão 068), e a conciliação marcava toda PP como "Sem centro de custo", sem baixa de um clique nem lote. O 02 tem um único subtipo ativo, "Geral (provisório)", o que as 135 baixas de PP já gravaram.
- **A regra:** o título com tipo e sem subtipo, cujo tipo tem exatamente um subtipo ativo, fica com o centro completo por esse subtipo (`lib/financeiro/subtipo-unico.ts`, com teste). Aplicada em `montarTitulosAPagar`: Títulos a Pagar, aba Títulos e Conciliação automática. A baixa de um por um já abre com o subtipo escolhido.
- **Só na leitura:** nenhuma PP é gravada e não há migration. Com um segundo subtipo ativo no tipo, a regra se desliga e a baixa volta a pedir a escolha.
- **Conferido** na California Santander, de 01/11 a 06/11, contra a produção: Prontos para conciliar de 0 para 45, "Sem centro de custo" de 78 para 0.

## ⚠️ Nota de 2026-11-11 — "Reverter aprovação" no Contas a Pagar (decisão 253, revê a 083)

- **Títulos a Pagar:** o "Reverter" embaixo da data prevista (e no ⓘ; até 16/12/2026, um ↺ sem nome abaixo do lápis) reverte a aprovação de PP, desembolso e folha **antes da baixa**. O pop-up pede o destino, "Voltar para avaliação" ou "Rejeitar", e o motivo (mínimo 10 caracteres). A remessa não trava a PP e o desembolso; a folha mantém a trava que já tinha.
- **Tela da PP aprovada:** "Reverter aprovação" no rodapé, no lugar do "Reprovar PP" (que virou a saída "Rejeitar"). **Pedidos de Desembolsos:** "Reverter aprovação" ao lado de "Cancelar".
- **Banco:** `reverter_aprovacao_pp` e `reverter_aprovacao_desembolso` (migration `20261111500001`, aditiva). A volta para avaliação desfaz o que a aprovação gravou (datas, forma, cartão, centro, prazo, foto dos anexos, "fora do cadastro") e põe o motivo no evento "Aprovação desfeita" da PP.
- **Conferido no Sandbox:** PP-00102 voltou para avaliação pela tela e foi reaprovada (pediu de novo o "fora do cadastro"); PP-00111 rejeitada pela tela. Desembolso, papel de GP e a saída "Rejeitar" da folha, em transação desfeita.

## ⚠️ Nota de 2026-11-11 — a Conciliação automática dia a dia (decisão 254, revê a 199, a 234, a 239 e a 243)

- **O problema:** o motor casava a linha do banco com título de valor igual em qualquer data (e baixa até 3 dias), o que ligou baixas a PIX errados; o pagamento de várias PPs num PIX só ficava "sem linha no banco"; e a fila única da conta não dava para conferir.
- **A tela:** um dia por vez. Barra de dias com o que falta em cada um; no dia sem pendências, o cadeado fecha a conciliação até ele (o fechamento da 205). A tabela segue a ordem do extrato, com o saldo do banco depois de cada linha, e cada linha do banco tem ao lado os lançamentos do sistema que a compõem: retirar (×), adicionar e trocar no próprio lugar, sem gravar nada até o Conciliar. Status: Pronto, A definir e Faltando. Mover um lançamento que já está em outra linha pede confirmação.
- **O motor:** a correspondência só vale no mesmo dia. O que é de outra data entra pela escolha da pessoa ("Em outras datas") ou pela mudança de data. As baixas do mesmo fornecedor no dia que somam a linha, numa combinação só, entram como uma ligação; a soma da contraparte vai até 6 títulos.
- **Mudar a data** pelo lápis de "Só no sistema": o título que a aba Títulos já edita, a baixa ainda sem linha do banco e a previsão da planilha (o ajuste sobrevive à carga nova). **Fica para depois:** desembolso, fatura, guia, estorno e transferência em aberto.
- **Retirar este extrato:** só o último arquivo da conta, por admin e financeiro, com motivo quando há conciliação a desfazer; desfaz como o "Desfazer" de cada linha e o arquivo pode ser importado de novo.
- **O De/Até** saiu desta aba, que passou a ler os dias em aberto inteiros (antes, só as resolvidas do período do último extrato).
- **Código e banco:** `dia-a-dia.tsx`, `dia-a-dia-tabela.tsx` e `actions-dia-a-dia.ts` no lugar de `fila-dividida.tsx`; `lib/conciliacao/dia-a-dia.ts` (com teste); migrations `20261111600001_conciliacao_dia_a_dia.sql` (aditiva) e `20261111600002` (só os comentários: a decisão nasceu 253 e foi renumerada). O saldo por linha parte do saldo que `condicoes_do_fechamento` confere.
- **Conferido** no Sandbox, pela tela, com 14 linhas de todo tipo numa conta de teste com saldo inicial (combinação, agrupado, par, correção, regra, juros, retenção, parcial com dois títulos, avulso, ignorar, fechar e reabrir o dia, desfazer cada tipo, retirar o extrato). O roteiro e os quatro acertos que ele pediu estão na decisão. Sem dado no Sandbox para mútuo e previsão da planilha.
- **Correção de baixa desfeita não prende o extrato** (revisto em 11/11, migration `20261111700001`): ao retirar, a correção fica no histórico do título sem a linha do banco (`baixa_correcoes.extrato_linha_id` aceita nulo só na desfeita). A correção em vigor e o IOF de mútuo continuam prendendo.
- **O cadeado avisa o saldo que não bate antes do clique** (revisto em 11/11, migration `20261111800001`): `saldos_dos_dias_em_aberto` devolve o saldo de cada dia em aberto pela conta do fechamento; com diferença, o cadeado fica desligado com o motivo e o dia mostra a faixa de aviso (`avisoDoSaldo` em `lib/conciliacao/dia-a-dia.ts`).
- **`_condicoes_do_fechamento` sem acesso direto** (11/11, migration `20261111900001`): a função interna não confere papel e estava com EXECUTE para `authenticated`, apesar do REVOKE da migration que a criou. Retirado de novo. Outras funções internas `_...` SECURITY DEFINER seguem abertas a `authenticated` e precisam de revisão uma a uma (algumas são usadas por policy).


## ⚠️ Nota de 2026-11-12 — fornecedores sem o corte de 1.000 (decisão 255)

- O cadastro de fornecedores passou de 3 mil com a carga da planilha de 12/11. As telas que leem a lista inteira (Contas a Pagar, Conciliação — títulos e remessa —, Contas a Receber, desembolso, conta avulsa e recorrência) leem página a página (`lib/supabase/todas-as-linhas.ts`); antes o PostgREST cortava em 1.000 sem aviso, e a PP de um fornecedor depois do milésimo perderia nome e conta no financeiro.
- O campo de fornecedor (conta avulsa, recorrência e desembolso) busca no servidor enquanto se digita, como o da PP.

## ⚠️ Nota de 2026-11-15 — a recorrência da planilha assume o item de vez (revisão da decisão 235)

- **O erro:** a `vw_fluxo_caixa` só tirava a previsão da planilha enquanto a recorrência estava ativa e dentro da `data_fim`. As duas recorrências de R$ 75 mil pararam sozinhas depois do título de dezembro, e a previsão delas voltou: novembro e dezembro contavam R$ 150 mil a mais cada um.
- **Agora:** basta a recorrência ter `previsao_chave` (mesma empresa, mesmo Tipo e competência a partir do trimestre em que ela nasceu). Pausada, encerrada ou excluída com títulos, a previsão continua fora. Só volta se a recorrência for apagada de vez, e isso só acontece com a que nunca gerou título.
- **Conferido:** saíram 4 previsões, R$ 300 mil no total, e nada mais mudou.
- **Na tela:** pausar não cancela o título que já nasceu.
- **Migration:** `20261115800001`.

## ⚠️ Nota de 2026-11-15 — a PP paga diz que está paga, e a lista de PPs ganha o job e a linha da prestação (decisão 257, revê a 081)

- **"Pago <data>":** toda PP paga e todo título pago mostram o dia embaixo do selo ("Pago 03/11/2026"), na lista de PPs e em Títulos a Pagar. Em Títulos a Pagar, a verba mostra o selo da prestação com a data embaixo.
- **Selo da verba com nome curto:** A prestar · Prestação · Reprovada · A devolver · Concluída. O nome inteiro fica no filtro da coluna Status e na dica.
- **Lista de PPs, a linha da prestação:** a verba paga fica "Pago", e a prestação vira outra linha da mesma PP, logo embaixo, a partir do envio pela produção — uma só por PP (reprovada e reenviada, volta a "Prestação"). Valor = comprovado e sobra; Enviada por = quem enviou; Status = Prestação, Reprovada (dia), A devolver (dia previsto), **Devolvido** (dia, selo novo) ou Concluída (dia da aprovação). No filtro Prestação de Contas, a própria linha é a da prestação.
- **Lista de PPs, colunas:** Código, Valor, Parcela, Fornecedor, Prazo original, Enviada por, Job, **Abertura do job**, **Faturamento**, Status e o ícone da planilha; a Emissão saiu. O Faturamento é a esteira de Visualizar Jobs (`faturamentoPorJob`), lida no mesmo `Promise.all` da página. O ícone abre a Planilha Interna do job no pop-up de leitura da abertura, com a linha da PP na borda vermelha.
- **Atenção:** em 15/11 nenhum job com PP está faturado pelo sistema (1 nota emitida no tenant, sem job) — a coluna só mostra Faturado quando as notas forem emitidas por ele.
- **Sem migration.**

## ⚠️ Nota de 2026-11-15 — a lista de PPs sem o corte de 1.000 (amplia a decisão 255)

- A lista de PPs do Contas a Pagar parava nas 1.000 mais recentes: com 1.045 enviadas, as 45 mais antigas (08/09 a 05/10) e os títulos delas sumiam da lista e de Títulos a Pagar, sem aviso.
- Ela, a aba Títulos da Conciliação e a remessa agora leem as PPs página a página (`todasAsLinhas`, ordem por `created_at` e `id`).
- No mesmo dia, antes do limite: as baixas, os estornos e a `vw_a_pagar` (335, 0 e 398) também leem página a página, no Contas a Pagar, na aba Títulos da Conciliação e na remessa — uma baixa depois da milésima deixaria o título pago como "a pagar".

## ⚠️ Nota de 2026-11-15 — "+ Faturamento": o Novo faturamento e o Faturar unificado (decisão 256, revê a 184 e a 130)

- **"+ Faturamento"** no lugar de "Faturamento avulso": **Novo faturamento** (o financeiro fatura o job com o valor negociado, no lugar do envio da produção) ou **Faturamento avulso** (como antes).
- **Novo faturamento:** fecha o envio da produção mesmo abaixo do previsto; o resto fica como linha de saldo na fila, que abre o Novo faturamento com o saldo. Job com envio do GP esperando nota trava e leva ao Faturar do envio. No mensal e na Mídia Off, a nota leva o mês e fecha só o envio dele. No job que gera save, a nota sai dividida (job e save, o save limitado ao previsto). NF cancelada reabre o envio; o job finalizado volta a encerrado.
- **Um Faturar só**, pop-up centralizado no molde do envio, para envio, Novo faturamento e avulso. **Impostos desta nota** desde a abertura, zerados; as **deduções** (repasse, custo AR) saem só da base do ISS, com a sugestão proporcional à nota e a conta à vista; **CBS e IBS** sobre o líquido, gravados na nota (parâmetros `cbs` e `ibs` no cadastro de impostos). **Retenções do cliente** no Faturar; a baixa e a conciliação abrem com elas.
- **Recebimento antes da NF** registrado na conciliação ("Novo lançamento"), escolhendo o job: com envio, vai para a nota do envio; sem envio, fica preso ao job, e o Faturar associa. A fila só mostra.
- **Faturamento Agrupado** só de um cliente, com a barra fixa no rodapé.
- **Apuração:** a guia de ISS usa a base sem as deduções; PIS, COFINS, IRPJ e CSLL seguem sobre o total.
- **Migration:** `20261115900001_novo_faturamento.sql` (colunas e funções; duas regras mais largas, autorizadas).

## ⚠️ Nota de 2026-11-15 — o rateio de regional fecha no centavo (fluxo de caixa)

- **O erro:** a `vw_fluxo_caixa` arredondava cada pedaço do rateio de regional sozinho. A baixa da AV-00026 (R$ 4.069,86, SP 30 / NE 25 / RJ 25 / NO 20) saía como 4.069,87 no fluxo de 03/11 da Santander, um centavo acima do extrato. No previsto, 24 avulsas de recorrência e 170 ocorrências futuras tinham ±0,01.
- **Regra (Tiago, 15/11):** cada pedaço continua arredondado ao centavo, e a diferença fica com a regional de **maior percentual**; no empate, a primeira em ordem alfabética. Vale para o realizado (lançamento, incluindo a parte em save) e para o previsto (avulsa, parcela de desembolso, título e recorrência). A SP da AV-00026 ficou com 1.220,95.
- **Na tela:** o card "Rateio de regional" da avulsa e da recorrência usa a mesma regra (`lib/calculos/rateio-regional.ts`). Antes, ele jogava a diferença na última linha, numa ordem que o banco não garante: mostrava NO 813,96 enquanto o fluxo mostrava 813,97.
- **Conferido:** todo lançamento realizado soma, na view, o próprio valor (a migration confere isso antes de terminar). Mudaram 195 linhas, todas em 1 centavo, e nenhuma ganhou ou perdeu linha. A conciliação de 03/11 da Santander fecha com diferença zero. No Sandbox, a AV-00006 (R$ 4.069,86, mesmo rateio, criada pela tela) mostra o mesmo valor por regional no card e na view.
- **Fora:** fatura de cartão e folha previstas (somam por regional antes de arredondar) e as views de DRE e rentabilidade.
- **Migration:** `20261115950001`.

## ⚠️ Nota de 2026-11-16 — a lista de PPs em grade fixa (revisão da decisão 257)

- **O erro:** a lista de PPs publicada em 15/11 manteve a largura automática do protótipo. Com os nomes reais, a tabela foi a 1.887 px numa caixa de 1.615 px com `overflow-hidden`:
  - Faturamento, Status e o ícone da planilha sumiam;
  - as linhas tinham até quatro linhas de texto.
- **Agora:**
  - `table-fixed` + `colgroup` (`ColunasDasPPs`), com Fornecedor e Job dividindo o que sobra.
  - Teto de duas linhas: Fornecedor e Job com `TruncateTooltip linhas={2}`, e o nome de quem enviou numa linha.
  - Urgente embaixo do código, junto do selo Verba/Reembolso.
  - Caixa `relative overflow-x-auto`, com mínimo de 1.520 px.
- **`TruncateTooltip`:** ganhou `children`, para o conteúdo com formatação (o código do job em mono); o cartão segue mostrando o `text`.
- **Regra nova** em `docs/09-identidade-visual-ui.md` ("Listas com texto livre") e no `CLAUDE.md`: protótipo aprovado não prova a tela. Antes do push, confira com o dado real mais longo, na largura do Tiago.
- **Sem migration.**

## ⚠️ Nota de 2026-11-16 — a PP urgente na lista de PPs: seção "Urgentes", sem etiqueta (revisão da 257 e da 077)

- **Lista de PPs:** a etiqueta "Urgente" saiu da linha. A seção "URGENTES · N" no topo junta as urgentes em avaliação **e aprovadas**; até aqui, só as em avaliação subiam.
- **Justificativa:** no `title` do código.
- **Selo Verba/Reembolso:** volta para logo embaixo do código.
- **Coluna Código:** 168 → 112 px.
- **Decidido** pelo Tiago num protótipo de duas opções (A, só a seção; B, etiqueta ao lado do código).
- **Não mudam:** a tela da PP e Títulos a Pagar.
- **Sem migration.**

## ⚠️ Nota de 2026-11-16 — quantas PPs em cada regional e empresa (decisão 258)

- **Seletor de regionais da aba PPs:** ao lado de cada regional, quantas PPs ela tem no chip escolhido. Em cima, o que o número conta ("PPs em avaliação"…).
- **Seletor de empresas do cabeçalho:** o mesmo por empresa, só com a aba PPs à vista.
- **Regra:** a mesma do número do chip, sem a busca. Cada seletor ignora a própria seleção; o de empresa respeita as regionais marcadas.
- **Empresas não marcadas:** uma leitura leve no mesmo `Promise.all` traz só empresa, status, regional e prestação em avaliação. Não roda quando todas estão marcadas.
- **Novo:** `components/ui/contagem-nos-seletores.tsx` (provider entre a lista e o cabeçalho). Os dois seletores ganharam as props opcionais `contagens` e `legenda`.
- **Sem migration.**

## ⚠️ Nota de 2026-11-16 — pagamentos atrasados em job encerrado ou finalizado (decisão 259)

- **Planilha Interna do job fechado:** "Liberar pagamentos atrasados" (competência dos novos lançamentos e motivo obrigatório). Depois: selo "Pagamentos atrasados liberados" e "Concluir pagamentos atrasados" (o financeiro conclui sozinho, mesmo sem a produção). Com a conclusão da produção: "Conclusão pedida · 4T/26" e "Confirmar conclusão". Concluída, a planilha trava e o "Liberar" volta para uma liberação nova.
- **Lista de PPs:** tag "Atrasado · 4T/26" embaixo do código, no lugar de Verba/Reembolso/Cartão; o cartão corporativo ganhou a tag "Cartão". A busca por coluna acha os dois.
- **Tela da PP:** selo "Pagamento atrasado · 4T/2026" no cabeçalho; "Tipo da PP" (Verba, Reembolso ou Cartão corporativo) como primeiro campo do painel Dados, em toda PP que não é normal.
- **PDF da PP:** linha "Pagamento atrasado: competência 4T/2026".
- **Migration** `20261116600001_pagamentos_atrasados.sql` (tabela `jobs_pagamentos_atrasados`, marcas na PP e na linha, gatilhos e funções).

## ⚠️ Nota de 2026-11-16 — o Faturar "em pé", a lista do Faturamento pela situação e o recebimento antes da NF no Recebimento avulso (decisão 260, revê a 256)

- **Faturar:**
  - 1.080 px (860 px com o PDF), Nota fiscal em duas colunas, campos de 36 px;
  - as deduções na linha do emissor: (−) Deduções · = Base do ISS · ISS, com "Usar o custo AR" e a conta no ⓘ;
  - o quadro "Impostos desta nota" com 360 px, só com os números e o resto no ⓘ.
- **Lista da aba Faturamento:**
  - grade fixa, com no máximo duas alturas por linha e o texto cortado inteiro ao passar o mouse;
  - colunas Job (código, origem ou nº da NF, mês e o nome do financeiro), Cliente, Empresa, Valor, Já faturado, A faturar, Parcela, Vencimento, Enviado por, Situação e Planilha Interna; sem Descrição e sem Ação.
- **Chips:** A faturar · Faturados · A receber · Recebidos · Inadimplentes · Todos. O recebido em parte vira mais de uma linha (`situacao-da-nota.ts`); em Todos, os pedaços da nota vêm juntos.
- **Filtro de CNPJ emissor** no lugar do filtro de Cliente.
- **Nome do job no financeiro:** sempre o que o financeiro deu (decisão 243), na lista, nas notas, no Faturar e no recebimento antes da NF.
- **Recebimento antes da NF:** é o primeiro cartão do Recebimento avulso, com os campos logo abaixo do job. O item da conciliação abre o mesmo cartão.
- **Pendência (D16):** registrar o recebimento antes da NF direto da linha do extrato, na conciliação bancária, como o "Lançar avulso". Fica para um segundo momento.
- **Sem migration.**

## ⚠️ Nota de 2026-11-16 — a baixa de PP paga antes de a conta começar no sistema (decisão 261)

- **O caso:** PP aprovada e paga por fora, antes do saldo inicial da conta, com o pagamento já no histórico da planilha. A baixa comum recusa a data.
- **Novo caminho:** `baixarParcelaPeloHistorico` (Contas a Pagar, admin ou financeiro) → RPC `baixar_parcela_pp_pelo_historico`. Baixa a parcela na data e na conta da linha do histórico (mesmo dia, soma igual ao que falta), e liga a linha à baixa (`historico_movimentos.lancamento_id`). Ainda sem botão na tela.
- **Saldo e conciliação:** não se movem; contam a partir do saldo inicial. `_conta_da_baixa` só aceita a data anterior com a liberação desta RPC, na mesma transação.
- **Extrato:** a linha do histórico mostra o código da PP, e a baixa ligada sai da parte do sistema naquele período.
- **Aplicado:** 9 PPs do DEE-1001/26 (10 parcelas), de 21/07 a 08/10, na California Santander.
- **Migration** `20261116800001_baixa_pelo_historico.sql`.

## ⚠️ Nota de 2026-11-16 — a nota do envio em lote traz o CNAE e os vencimentos dela (decisão 263)

- O envio em lote passou a mandar o **vencimento, as parcelas e o CNAE de cada nota** (antes eram os mesmos para todas). A fila e o Faturar já liam por nota: a nota do lote chega com as parcelas e o "Sugerido pelo GP" dela.
- O envio só pede o CNPJ. O **nome do tomador** vem quando o CNPJ é o do cliente (ou o de um envio copiado); com outro CNPJ, vem vazio. O tipo (`tomador_nome` em `faturamento-list.tsx` e `page.tsx`) passou a `string | null`, e o Faturar mostra "Veio do envio em lote de …", sem "Tomador:" vazio.

## ⚠️ Nota de 2026-11-16 — Conciliação automática: acertar a linha e conciliar no fim, centro de custo na linha, fechamento por mês e recebimento antes da NF pela linha (decisão 262)

- **Parte 1 (no main em `1519fb52`):** a linha vem vazia; a sugestão do sistema é a 1ª opção do "Adicionar lançamento", e a linha da planilha de uma PP ou de um custo fixo não é oferecida (vem o título). O ajuste da diferença é escolhido embaixo da linha, inclusive "Corrigir o valor do título" (`corrigir_valor_do_titulo_pela_linha`). O acerto de cada linha fica no banco (`conciliacao_acertos`) até "Conciliar" ou "Conciliar tudo o que foi acertado". Sem a coluna Status: filtros Pendentes, A completar, A conciliar e Conciliadas. Tipo e Subtipo são campos de busca em qualquer lançamento (`conciliacao_centros`, `trocar_centro_dos_lancamentos`, `trocar_centro_das_previsoes`). O quadro do dia mostra os débitos e os créditos. Migration `20261116950001_conciliacao_acerto_e_centro_na_linha.sql`.
- **Parte 2, o fechamento por mês:** o dia não fecha mais (✓ no lugar do cadeado; o dia fechado sai da barra). A **linha dos meses**, acima da barra de dias, mostra os meses fechados, o "Reabrir" do último e cada mês aberto com "Fechar outubro" (`fechar_conciliacao` até o fim do mês, sem mudança no banco). A dica do botão diz o que falta. "Reabrir outubro" chama `reabrir_mes_da_conciliacao`: setembro continua fechado se já tinha sido fechado alguma vez (coluna `reabertura_de`); se não, a conta fica toda aberta. No Extrato e nos Títulos, a faixa "Os meses" substitui o banner do fechamento; na Conciliação automática, a faixa sai. Migration `20261116960001_conciliacao_reabrir_mes_a_mes.sql`.
- **Correção da parte 1:** o aviso do "Conciliar" de uma linha (e do "Conciliar tudo" sem falha) saía em vermelho, como erro; agora sai em verde (`avisarOk`).
- **Parte 3, o recebimento antes da NF pela linha:** no ⋯ da linha de entrada da Conciliação automática, "Recebimento antes da NF": a data, o valor e a conta vêm da linha, escolhe-se o job (ou o BV) e o centro de custo, e "Registrar e conciliar" grava e concilia numa transação (`registrar_recebimento_antes_nf_pela_linha`). O internacional continua no Recebimento avulso. O Desfazer da linha cancela o recebimento (`_cancelamento_da_baixa` ganhou o caso `recebimento_antes_nf`). Migration `20261116970001_conciliacao_recebimento_antes_nf_pela_linha.sql`.

## ⚠️ Nota de 2026-11-16 — Conciliação: sem o seletor Ecossistema × Teste; contas de teste no Sandbox (revisão da decisão 091)

Regra completa na seção 10 da decisão 091. A nota de 2026-10-16 (4) vale só como história.

- **O seletor "Ecossistema California × Teste" saiu** da lista de contas da Conciliação: ela mostra todas as contas do tenant aberto. Teste mora no Sandbox, e o tenant já separa.
- **As contas "Teste" e "Conta Teste Presumido" foram para o Sandbox** (migration `20261116980001_contas_de_teste_para_o_sandbox.sql`). Tinham ficado na produção na mudança de 10/11, sem empresa visível (grupo "—"), somando R$ 127.809,53 no consolidado. Na produção: 15 contas, consolidado de −R$ 3.567.042,48 em 16/11. No Sandbox, a "Teste" passou a contar os próprios lançamentos (R$ 41.031,77).
- **Pendente com o Tiago:** os cartões "ZZ Teste Empresa Teste" e "ZZ Teste Fatia 2" seguem na produção, com 8 PPs reais apontando para eles.

## ⚠️ Nota de 2026-11-16 — Extrato contínuo com o ajuste de abertura (revisão da decisão 211, A3)

Regra completa na seção "O Extrato contínuo e o ajuste de abertura" da decisão 211.

- **Nas oito contas do recomeço de 03/11** (`contas_bancarias.saldo_inicial_do_banco`), o Extrato é um só, com um conjunto de cartões e saldo contínuo: antes do início, o histórico da planilha (período e cauda) e as baixas do sistema com data anterior; na véspera, a linha **"Ajuste de abertura · diferença a identificar"** (âmbar, fora do DRE), que leva o saldo ao saldo inicial do banco.
- **O ajuste é calculado** (`extrato_antes_do_inicio`): diminui sozinho quando o que falta entra no histórico ou uma baixa antiga é ligada à linha da planilha. O saldo de hoje, a lista da Conciliação, o fechamento e o DRE não mudam.
- Em 16/11: R$ 2.485.246,11 a identificar nos quatro pares (California Santander + ContaMax R$ 701.469,62; BB + Rende Fácil R$ 1.690.482,00; GoCrazy R$ 145.270,69; Hitlab −R$ 51.976,20).
- As outras contas (sem o saldo do banco) seguem com os dois blocos até receberem o saldo do extrato.
- **Migration** `20261116980002_ajuste_de_abertura_no_extrato.sql`.

## ⚠️ Nota de 2026-11-16 — cartões de teste inativados na produção

- **"ZZ Teste Empresa Teste" e "ZZ Teste Fatia 2" inativados** (migration `20261116980003_inativar_cartoes_de_teste_na_producao.sql`, OK do Tiago), o mesmo que o "Inativar" do cadastro, com a auditoria `cartao_credito.inativado`. As contas-espelho seguiram pelo gatilho.
- Estavam ativos na produção e oito PPs reais foram aprovadas neles: PP-00044, PP-00210 (paga), PP-00824, PP-00950, PP-00272, PP-00719, PP-01084 e PP-01192. Nada nelas mudou: na baixa das 7 aprovadas, o diálogo não pré-escolhe mais o cartão de teste e o financeiro escolhe o certo.
- **Pendente com o Tiago:** a PP-00210 (R$ 8.000,00) está paga na fatura aberta FC-00002 do "ZZ Teste Fatia 2"; falta decidir o cartão certo dela.

## ⚠️ Nota de 2026-11-16 — Fundo Fixo California passa a Investimento

- O tipo da conta "Fundo Fixo California" mudou de **caixa** para **investimento** (migration `20261116980004_fundo_fixo_como_investimento.sql`, pedido do Tiago: a conta não é usada no dia a dia como caixa). Auditado como a edição do cadastro.
- Na lista da Conciliação, o grupo "Caixa" sumiu (não há outra conta do tipo) e o fundo entra em "Investimento". Ele passa a ser opção de conta de aplicação no rendimento do recebimento avulso. Pagar, baixar e conciliar seguem iguais.
- O saldo continua −R$ 911,20 até o saldo inicial ser informado (a planilha diz R$ 46.088,59 em 30/09).

## ⚠️ Nota de 2026-11-17 — baixa de PP pelo histórico aceita parcial (revisão da decisão 261)

- `baixar_parcela_pp_pelo_historico` aceita linhas que somem menos que o que falta: a baixa é parcial, uma por dia de pagamento (migration `20261117100001_baixa_pelo_historico_parcial.sql`).
- Usada na PP-00298: a baixa única de 05/11 (sem linha do banco) foi cancelada e refeita em 01/10 e 05/10, como na planilha; o pagamento foi para antes do início da conta e o ajuste de abertura da California Santander passou a R$ 2.409.607,84.
- PP-00634 (12/11, R$ 4.500): a linha do banco estava ligada à linha da planilha (sem o código da PP) e a baixa tinha sido dada à mão depois, contando duas vezes. A linha foi ligada à baixa.

## ⚠️ Nota de 2026-11-17 — Conciliação automática: a PP reconhecida na linha da planilha sem o código certo (revisão da decisão 262, D2)

- A linha da planilha que é de uma PP aberta deixa de ser oferecida também quando o código vem sem hífen ("PP00634", "PP 634") e quando não há código mas o valor e o titular batem (nome mais curto é o começo do outro, até 20 dias da data prevista, par único). No lugar dela vem a PP.
- Motivo: o caso da PP-00634 em 16/11 (conciliada pela linha da planilha sem código; baixa dada à mão depois, pagamento em dobro).
- Código em `lib/conciliacao/planilha-de-titulo.ts` (8 testes).

## ⚠️ Nota de 2026-11-17 — o pedido de desembolso com comprovante e a NF no cadastro de notas (decisão 264)

Regra completa na decisão 264. Substitui o fluxo antigo de desembolsos (drawer de criação, lista com botões na linha, página de detalhe).

- **Módulo Desembolsos** (`/financeiro/desembolsos`): só os pedidos de quem está usando, em qualquer papel (a RLS também). Formulário vertical em quatro partes, com a empresa e a regional da alocação no RH (`minha_alocacao_vigente`), a data de pagamento pela regra da PP (janelas, prazo de envio, quarta de exceções com urgência e justificativa) e o comprovante obrigatório com as peças do anexo da PP. Rejeitado → "Corrigir" fora da tabela → reenvio com o mesmo código. O endereço antigo `/financeiro/desembolsos/[id]` redireciona para a tela do pedido (o financeiro, para a aba do Contas a Pagar).
- **Contas a Pagar › Desembolsos:** grade fixa (Código, Valor, Parcela, Descrição, Quem recebe, Enviado por, Regional, Pagamento, Status), seção "Urgentes", filtro por coluna. O clique abre a tela cheia (comprovante + dados); o rodapé rejeita, segue para a aprovação (data, forma e cartão) ou reverte.
- **NF:** reconhecida pelo número no cadastro único (152) e somada no saldo da nota entre PPs e desembolsos; registrada no controle de notas na aprovação. O formulário da PP também passa a ver os desembolsos que usam a nota, sem oferecer "Corrigir a DES-…".
- **Banco:** `salvar_pedido_de_desembolso` e `aprovar_pedido_de_desembolso`; gatilho `trg_desembolso_status_pelo_papel` (só o financeiro decide; sem comprovante não se aprova). Arquivos no bucket `pedidos-compra` (o bucket `desembolsos` nunca existiu). Migrations `20261117300001` a `20261117300003`.
- **Home:** os cartões "Desembolsos em avaliação" levam à aba do Contas a Pagar.
- **Ficam para a etapa do controle de NFs:** retenções e crédito de PIS/COFINS na aprovação, a NF do reembolso no cadastro e a correção da NF pelo financeiro.
- **Conferido no Sandbox** (GP, produtor e admin): envio com NF, rejeição, correção e reenvio, aprovação com o título em Títulos a Pagar e a nota registrada, reembolso com cupom fiscal; no banco, a NF sem saldo, o GP aprovando o próprio pedido, a mudança de status pela API e o pedido sem comprovante são recusados.


## ⚠️ Nota de 2026-11-18 — "+ Faturamento" com um formulário só (decisão 265, revê a 256 e a 184)

- **Sem o menu:** o "+ Faturamento" abre direto o formulário "Faturamento", com o vínculo em cima: **Job** (o Novo faturamento da 256, sem mudança de regra), **Save avulso** ou **Sem job**. A avulsa "referente a um job" saiu (extra de job ganha orçamento próprio); o servidor recusa `job_referencia_id`. A linha de saldo continua abrindo o "Novo faturamento" direto no job.
- **Produção:** as NFs 6468 (AMB-1061/26), 6376 (AMB-1042/26) e 6475 (AMB-1058/26), lançadas como avulsa referente a um job, viraram Novo faturamento (migration `20261118400001`, autorizada pelo Tiago). Os jobs ficaram faturados; o AMB-1058/26 tem saldo de R$ 20.741,02 na fila. O "antes" está na auditoria.
- **Fica de fora:** a Rentabilidade (`vw_job_rentabilidade`, da outra frente) conta o realizado pelo envio do GP e não vê nenhum Novo faturamento.
- **Conferido no Sandbox:** o formulário nas três escolhas, a linha de saldo do TES-1006/26 e as travas da planilha (abaixo, no HANDOFF_JOBS).


## ⚠️ Nota de 2026-11-18 — o Novo faturamento substitui o envio em todos os contextos (decisão 265, seção 7)

- **Regra do Tiago:** onde o sistema mede o faturamento do job pelo envio do GP, a nota do Novo faturamento conta igual.
- **Fluxo de caixa:** o que o Novo faturamento cobriu sai da previsão de recebimento do job (antes, previsão e título entravam juntos: R$ 927.741,02 em dobro na produção, nos AMB-1042/26, AMB-1058/26 e AMB-1061/26). O AMB-1058/26 fica com a previsão do saldo, R$ 20.741,02.
- **Rentabilidade e Relatório de Faturamento:** o realizado soma as notas do Novo faturamento; os três jobs AMB deixam de sair "Não Faturado".
- **Telas do financeiro:** situação do faturamento do mensal (Abertura › Abertos), selo "Aguardando encerramento" (só com o job coberto), etapa "Faturado pelo financeiro" no cabeçalho do job, trava do "Editar orçado" no servidor.
- **Banco:** migration `20261118400003` (`vw_job_rentabilidade`, `vw_fluxo_caixa`, `trava_do_cancelamento_do_job`, `save_rateio_das_notas`), conferida antes numa transação desfeita.


## ⚠️ Nota de 2026-11-18 — Job de Pagamentos criado pelo financeiro (decisão 266)

- **Visualizar Jobs:** botão "Criar Job de Pagamentos" ao lado dos filtros; o "Exportar" desceu para a linha da busca. O pop-up cria o job já aberto, sem orçamento visível e sem fila: Nome, Projeto unificado, Abertura; Código previsto, Serviço e Categoria "Pagamentos"; Empresa (é também o cliente), Regional, Competência; Descritivo do Job. Sem cliente, marca, GP e produtor.
- **Clientes:** cada empresa aponta para o seu cliente (`empresas.cliente_id`). CCH e Ventura ganharam cliente (CCH e VEN); o cliente CAL passou a "Agência California", com o mesmo código e os mesmos jobs.
- **Editar registro:** sem o campo Marca; serviço, categoria e empresa travados; o servidor recusa marca e troca de empresa no job de pagamentos.
- **Sem curva de desembolso** (Tiago): o job de pagamentos não tem previsão de custos, com qualquer planejado. O custo só entra no fluxo de caixa quando a PP vira título; a conta de pagamento fica opcional. O servidor recusa curva nesse job.
- **Banco:** migration `20261118700001` (aditiva), com `criar_job_de_pagamentos` e `salvar_planilha_do_job_de_pagamentos`.
- **Conferido no Sandbox:** TES-1039/26 criado pelo pop-up, aviso na lista, fora de Orçamentos, e o "Editar registro" salvo sem marca e sem curva (foto nº 3; a curva de R$ 1.800,00 da foto nº 2, de um teste anterior à regra, saiu pelo mesmo salvar).

## ⚠️ Nota de 2026-11-18 — o fluxo de caixa voltou a mostrar entradas e realizado

- **Sintoma:** o Fluxo de caixa da produção abria só com parte das saídas; entradas, títulos e realizado vinham vazios. O caixa por job (Exibir e o fluxo do job) dava erro desde pelo menos 10/11.
- **Causa:** `proxima_fatura_cartao` lia o cartão como o usuário. O cartão de teste "ZZ Teste Empresa Teste" ficou no tenant da produção com a empresa que foi para o Sandbox: ninguém da produção o enxerga, a função levantava exceção e derrubava a `vw_fluxo_caixa` (e as views do fluxo por job) inteira. Não veio da decisão 265: a view anterior falhava igual.
- **Correção:** a função lê o cartão como dona (`security definer`), migration `20261118400004`. Conferido como o usuário da produção: a view responde em 1,6 s, as views por job voltaram, e o fluxo mostra os títulos das NFs 6376, 6468 e 6475 e só o saldo de R$ 20.741,02 do AMB-1058/26 como previsão.
- **Pendente:** o cartão certo das 5 PPs da produção no cartão de teste (PP-00044, PP-00210, PP-00397, PP-00824, PP-00950).


## ⚠️ Nota de 2026-11-19 — o "+" do Projeto unificado no Criar Job de Pagamentos (decisão 266)

- **Pedido do Tiago:** criar o projeto unificado pelo pop-up, como na abertura de job, sem precisar escolher um que já existe.
- **Agora:** ao lado do campo, o "+" abre "Criar projeto para este job" (nome conferido na hora, "Criar e vincular"); com o projeto escolhido vira lápis (o novo troca o nome reservado; o que já existe é renomeado na hora, para todos os jobs dele); o ✕ do campo limpa e devolve o "+". O "Criar projeto …" da busca da lista confere o nome do mesmo jeito. Trocar a empresa tira só o projeto de outra empresa; o novo fica.
- **Conferido no Sandbox:** nome repetido recusado ("Já existe um projeto com este nome…"), lápis, ✕, busca, e o TES-1040/26 criado com o projeto novo F-0039/26.



## ⚠️ Nota de 2026-11-22 — "Parcial" na situação do faturamento e "Liquidado" vira "Recebido" (decisão 268)

- **Antes:** no envio único, o job faturado em parte (parcela do envio sem nota, ou Novo faturamento abaixo do previsto) saía "Faturado" e virava "Liquidado" com os títulos pagos, mesmo com saldo por faturar.
- **Agora:** "Parcial" quando as notas somam menos que o previsto (R$ 0,05 de tolerância; no mensal, o que já foi enviado ou faturado pelo financeiro). Ordem: Inadimplente > Parcial > Faturado > Recebido. "Liquidado" passa a "Recebido".
- **Onde:** selo do cabeçalho do job no financeiro (com a dica "Faturado parcialmente: R$ X de R$ Y · falta R$ Z"), filtros e resumo da Abertura › Abertos (filtro "Parcial" entre Faturado e Recebido), coluna "Faturamento do job" das PPs do Contas a Pagar e a exportação da Abertura. Barra da produção e Contas a Receber ficam como estão.
- **Conferido no Sandbox:** TES-1006/26 "Parcial" antes e depois da baixa do título da NF 248 (R$ 80.000,00). Sem migration.

## ⚠️ Nota de 2026-11-23 — a NF da prestação da verba entra no cadastro de notas no envio (decisão 269, revê a 189)

- No envio (e no reenvio) da prestação ao financeiro, cada NF dos documentos é ligada à nota do cadastro único (fornecedor pelo CNPJ do emitente, nota pelo fornecedor + número), como na PP e no desembolso. Antes, só na aprovação.
- O saldo da nota soma também as prestações enviadas e aprovadas: passou da nota, o envio é recusado com a mensagem de onde ela já está. A correção de uma NF pelo financeiro religa e confere de novo. A aprovação continua igual (acha a nota e a registra).
- A lista de usos da nota mostra "PP-xxxxx · prestação" com `tipo` = `prestacao`; o anexo da PP não oferece corrigir a prestação.
- As 9 NFs das prestações que estavam em avaliação na produção foram ligadas na migration `20261123300001` (a `20261123300002` só acerta o rótulo).
- **Conferido no Sandbox:** reenvio da prestação da PP-00951 com NF pelo produtor (nota no cadastro) e o aviso "Esta NF já está em PP-00951 · prestação" no formulário do desembolso do GP; saldo e correção testados no banco em transação desfeita.

## ⚠️ Nota de 2026-11-23 — o "Recebimento antes da NF" do "Lançar avulso" usa a linha do banco (revisão da decisão 262, D11)

- **Antes:** pela linha de entrada, "Lançar avulso" › cartão "Recebimento antes da NF" vinha com a data de hoje e a conta em branco, e gravava sem conciliar a linha. Só o item próprio do ⋯ usava a linha.
- **Agora:**
  - o cartão traz a data, a conta e o valor da linha, sem edição;
  - "Registrar e conciliar" grava e concilia, como o item do ⋯ (mesma action, mesma função do banco);
  - o Desfazer cancela o recebimento;
  - o internacional só traz a data e a conta (editáveis), registra como antes e se concilia depois, pela sugestão.
- **Confirmado pelo Tiago:** pagamento e recebimento avulso continuam sem job.
- Sem migration. Conferido no Sandbox: Conta Teste 253, linha de R$ 1.500,00 de 06/11, TET-1002/26, registrar e conciliar, e o Desfazer, que cancelou o recebimento.

## ⚠️ Nota de 2026-11-23 — a baixa com data antes do início da conta (decisão 270, revê a 261)

- **Antes:** toda baixa recusava data anterior ao início da conta no sistema ("Data do pagamento é anterior à data do saldo inicial da conta."). Para escapar do erro, o financeiro deu baixa com data de novembro em pagamentos de outubro (PP-00298, PP-00153, PP-00301), e o saldo do sistema ficou abaixo do banco.
- **Agora:** o mesmo "Confirmar baixa" aceita a data antiga em todas as baixas (PP, avulsa, recorrência, título a receber, desembolso, estorno de verba, fatura, imposto, recebimento antes da NF, lote e estorno de baixa). O pop-up mostra a faixa âmbar "Pagamento antes do início da conta no sistema (dd/mm/aaaa): a baixa vai para o período antes do início e não muda o saldo nem a conciliação", e o rodapé diz que a baixa "fica a conciliar com o histórico da planilha". O saldo e a conciliação contam do início da conta; no Extrato contínuo a baixa entra antes do início e o ajuste de abertura se recalcula.
- **Fechamento:** a trava do mês fechado vale só a partir do início da conta; a baixa antiga entra mesmo com novembro fechado.
- **Conciliação do histórico:** `ligarBaixaAoHistorico` (sem botão) liga a baixa antiga às linhas da planilha do mesmo dia, conta e valor. Ligada a linha do período ou da cauda, a baixa deixa de contar duas vezes no Extrato antes do início; a linha do só DRE não aparece no Extrato, e a ligação fica só registrada.
- **Conferido no Sandbox:** PP-00102 baixada em 15/09 na Conta Teste 253 (início em 01/10), com a faixa e o rodapé novos. Migration `20261123600001_baixa_antes_do_inicio_da_conta.sql`.


## ⚠️ Nota de 2026-11-23 — Conciliação: a linha da planilha de PP já paga não é mais oferecida (revisão da decisão 262, D2)

- Paga a PP, a linha da planilha dela voltava a ser oferecida (e proposta pelo motor) para outra linha do banco de mesmo valor, e a PP contava duas vezes. Em 17/11 foram 19 linhas assim; os dados foram corrigidos em 23/11.
- Agora a saída da planilha cujas PPs citadas estão todas pagas sai das previsões e da cauda no carregamento da conta (`banco-dados.ts`, `ppsPagasDaPlanilha`). Continuam a duplicidade, a devolução, o estorno, o PIX não efetuado, a linha com PP ainda aberta e a numeração antiga da planilha.
- Código em `lib/conciliacao/planilha-de-titulo.ts` (`eDePpPaga`, 11 testes). Sem migration.
- Em aberto: travar ou avisar a baixa à mão de PP cuja linha da planilha já está conciliada.

## ⚠️ Nota de 2026-11-23 — várias baixas numa linha da planilha (revisão da decisão 270)

- **Antes:** a linha da planilha guardava uma baixa só (`historico_movimentos.lancamento_id`). Um PIX que pagou duas verbas da mesma pessoa (uma linha, duas PPs) não se ligava.
- **Agora:** a ligação mora em `historico_movimento_baixas` (par linha × baixa): várias baixas numa linha, ou várias linhas numa baixa, com a mesma conta, o mesmo dia e as somas iguais. `ligarBaixaAoHistorico` recebe `lancamento_ids`. O Extrato mostra os códigos de todas as PPs na linha ("PP-00178, PP-00185") e não repete as baixas.
- **Dados:** as 14 ligações existentes foram para a tabela; a coluna antiga ficou obsoleta (remoção espera o OK do Tiago).
- **Conferido** na produção em transação desfeita (PP-00178 + PP-00185 na linha de R$ 1.800,00 de 14/10) e nos casos da 261 de 21/07. Migration `20261123600003_varias_baixas_numa_linha_da_planilha.sql`.

## ⚠️ Nota de 2026-11-23 — o DRE conta a previsão paga por baixa do sistema (revisão da decisão 270)

- **Antes:** o DRE do histórico (e o Resultado por regional e a Rentabilidade dos jobs do histórico) só contava a previsão da planilha ligada ao banco. O pagamento conciliado com a baixa do sistema deixava a previsão solta, fora do DRE: no 4T, cerca de R$ 1,2 mi a menos de custo na California Santander.
- **Agora:** conta também a previsão ligada a uma baixa conciliada (`historico_movimento_baixas`) ou de mesma conta, dia e valor de uma linha do banco conciliada só com lançamentos do sistema (`_historico_previsoes_pagas`). Nada é gravado; o saldo e o Extrato não mudam. CO 4T de −4.615.469,29 para −5.720.239,25.
- **Fluxo de Caixa:** as mesmas previsões já pagas saíram do ramo "previsao_planilha" da `vw_fluxo_caixa` (eram 59, R$ 3,27 mi, previstas de 24/11 a 08/12); a exclusão pela recorrência (decisão 235) continua. Migrations `20261123600004_dre_conta_previsao_paga_pelo_sistema.sql` e `20261123600005_fluxo_sem_previsao_paga_pelo_sistema.sql`.

## ⚠️ Nota de 2026-11-23 — a previsão paga casada baixa a baixa e a NF recebida líquida (revisão da decisão 270)

- **Antes:** a previsão paga só casava pela linha inteira do banco. Ficavam fora do DRE o PIX de várias PPs (69 baixas, −267.750,67), os custos fixos pagos juntos (13 baixas, −195.353,76) e a NF 6116, recebida líquida e lançada na planilha pelo bruto e pelas retenções, que saiu do DRE quando a linha do banco passou da planilha para a baixa.
- **Agora:** casa também baixa a baixa (mesma conta, dia da linha do banco e valor da baixa). `ligarBaixaAoHistorico` liga a baixa já conciliada às previsões da mesma conta de qualquer dia, quando a soma bate; a NF 6116 já está ligada. REC 4T voltou a 16.505.869,66; CO 4T −5.987.759,92; CF 4T −556.324,06.
- Migration `20261123600006_previsao_paga_baixa_a_baixa_e_nf_liquida.sql`.

## ⚠️ Nota de 2026-11-23 — a seção Notas Fiscais na Central Financeira (decisão 271)

- **Nova tela:** `/financeiro/notas-fiscais`, abas Emitidas e Tomadas (`?aba=tomadas`), navegador de período abrindo em "Tudo", visão Impostos e exportação. Só administrador e financeiro.
- **Emitidas** junta `faturamentos` e o histórico da planilha (cargas ativas); a nota nos dois (6116) sai uma vez, pela do sistema. O tipo `NotaEmitida` estende `FaturadoRow` para abrir o mesmo painel do Contas a Receber; o resumo da coluna é `recebimentoNaLista`.
- **Tomadas** lê o cadastro único de notas e os anexos de PP, desembolso e prestação com `nota_fiscal_id`; reembolso fora.
- **Lista em 200 linhas por vez** (`useLimiteDeLinhas` em `comum.tsx`): com "Tudo" as emitidas são ~3.680.
- **Leitura da NF pela IA:** `lib/ia/ler-nota-tomada.ts` (schema estrito, recusa arquivo de outra nota ou outro emitente; 5 testes) e a Server Action `lerNotasTomadas` (4 notas por chamada, em paralelo; a página tem `maxDuration = 60`). Grava pela RPC `gravar_leitura_da_nota`. Localmente não lê: o `.env.local` não tem `OPENAI_API_KEY` (só a Vercel).
- **Conferido:** produção em leitura (as duas abas, painéis, peso da página) e Sandbox (painéis, barra de leitura com a falha mostrada); a RPC testada como admin e como GP do Sandbox em transação desfeita. Na versão publicada, a leitura da NF 603 do Sandbox gravou e entrou na auditoria (~US$ 0,0006 por nota).
- Migrations `20261123800001_nota_tomada_dados_da_leitura.sql` e `20261123800002_gravar_leitura_da_nota.sql`.
- **CNAE × código do serviço:** a IA punha o item da LC 116 ("17.06.01") no CNAE. Esquema v2 (`lib/ia/versao-nota-tomada.ts`): CNAE só com 7 dígitos (`cnaeLido`), código do serviço em `codigo_servico` (`codigoServicoLido`, migration `20261123800003`). Nota lida com outra versão do esquema conta como não lida (`leituraEAtual`).
- **Produção lida em 23/11:** 476 de 508 notas (US$ 0,88); as 32 recusadas têm o número ou o emitente diferente do PDF e esperam o "Editar registro" (ponto 6).

## ⚠️ Nota de 2026-11-23 — Recorrências: uma lista só, a conta que varia e o custo fixo no banco (decisão 272)

- **Antes:** a aba era um cadastro sem os títulos, com página de detalhes à parte, drawer estreito e rateio por percentuais; não havia onde guardar o documento do pagamento; a Conciliação só sugeria o título de custo fixo no valor exato e no dia do vencimento.
- **Agora:** uma lista só com as colunas do cadastro (Código REC, Valor, …, Status, Ações), o status do próximo título (Aguardando conta, A pagar, Atrasado, Sem extrato, A conciliar, Pago) com filtro, e a faixa de resumo. Detalhes e formulário num pop-up (o endereço `/recorrente/[id]` redireciona). Regional simples (uma ou "Todas (TD, pelo rateio)" da tabela da empresa), sem conta de pagamento. Conta que varia: título estimado até "Lançar a conta". Documento por título, com pendência. Pausar/Encerrar decidem o título em aberto. Editar leva a mudança ao título já gerado e em aberto (opção A, sem aprovação). Mudar o dia não gera dois títulos no mesmo mês.
- **Conciliação:** o título de recorrência é sugerido de 12 dias antes a 5 depois do vencimento, com 20% de tolerância na conta que varia e peso pelo texto do débito automático (`lib/conciliacao/custo-fixo.ts`); a linha diz o motivo. Nada se concilia sozinho.
- **Banco:** `20261123700001_recorrencia_codigo_e_conta_que_varia.sql` (código REC com gatilho, `valor_variavel`, `texto_no_extrato`, `valor_estimado`, `conta_lancada_em`, gerador).
- **Conferido** no Sandbox (criar, conta que varia com TD e débito automático, lançar a conta com fatura, editar com o título em aberto e mudança de dia, anexar e tirar documento, pausar, reativar, encerrar, link antigo, "Nova recorrência" da Conciliação) e nos testes de `lib/conciliacao/custo-fixo.test.ts` e do motor.
- **Falta:** forma de pagamento das 96 ativas sem forma, marcar as que variam e os débitos automáticos, e o cadastro dos fornecedores pagos por PIX/TED.

## ⚠️ Nota de 2026-11-23 — "Editar registro" das NFs tomadas (decisão 271, ponto 6)

- **Tela:** botão "Editar registro" na aba Tomadas (`edicao-do-registro.tsx`): só nota em avaliação; número, emissão, valor e CNPJ tomador; rodapé + pop-up com motivo. Histórico no painel da nota, ícone na NF e "NF corrigida no controle de notas" no histórico do desembolso.
- **Banco:** `notas_fiscais_fornecedor_alteracoes` + RPC `alterar_registro_das_notas` (migration `20261123800004`); `_desfazer_registro_das_notas` chamado nas duas reversões e o `corrigir_notas_fiscais_da_pp` levando desembolso e prestação (migration `20261123800005`).
- **PP:** `seguirDocumentoNasPPs` (em `actions-pp.ts`) refaz o CNPJ e o PDF de cada PP da nota depois de gravar.
- **Em aberto:** as 4 notas registradas sem documento aprovado (de antes da mudança na reversão) — corrigir pede o OK do Tiago.

## ⚠️ Nota de 2026-11-23 — a leitura das NFs tomadas pelo texto do PDF (decisão 271, leitura v4)

- **O quê:** além da leitura por imagem (IA), o texto do PDF (`pdf-parse`) dá número, emissão, valor e CNPJ do emitente sem IA (`lib/ia/texto-da-nf.ts`). A chave de acesso (44/50 dígitos, com DV) é a primeira fonte do CNPJ e completa o número; os rótulos cobrem DANFSe, NFS-e de São Paulo, NFS-e municipais e DANFE. Imagem e texto discordam → vale o texto e a nota guarda a discordância; sem texto → a divergência aparece como "só pela leitura da imagem".
- **Banco:** `leitura_imagem`, `leitura_texto`, `leitura_texto_bruto`, `leitura_discordancias`, `leitura_so_imagem` (migration `20261123800010`). O texto bruto guardado serve para refazer os rótulos sem baixar o PDF de novo.
- **Releitura:** o botão "Ler as N notas pela IA" relê tudo; a imagem vem do cache (`nf_extracao_cache`, esquema v3), sem custo.

## ⚠️ Nota de 2026-11-23 — Mídia Off: encerrar a veiculação antes e estender mexem na previsão (decisão 275)

- **O que muda para o financeiro:** quando o GP encerra uma veiculação antes do fim ou estende, os espelhos do job (`valor_total`, `faturamento_previsto`) passam a ser os de hoje; os da abertura não mudam.
- **Previsão de recebimento:** o mês muda pela diferença do faturamento dele (`jobs_previsao_recebimento`, como na edição do orçado pelo financeiro, decisão 224). A extensão para mês novo cria a previsão dele, no mesmo dia e na mesma distância do último mês.
- **Previsão de impostos:** muda pela diferença do imposto do job, espalhada pelas parcelas. A de desembolso não acompanha.
- **Sem revisão da abertura** e sem travar o envio (Tiago, 23/11/2026, "Ajusta sozinha"). Quem fez e quando fica no registro do job (`jobs_midia_alteracoes`) e na auditoria (`midia.veiculacao_encerrada` / `midia.veiculacao_estendida`).
- **Conferido no Sandbox:** TES-1026/26 — novembro R$ 1.601,60 → R$ 1.144,00; janeiro/2027 criado em 10/02/2027 com R$ 8.748,39.

## ⚠️ Nota de 2026-11-23 — a NF presa ao job da planilha e a carga das NFs da planilha (decisão 276)

- **Banco:** `faturamento_itens.job_planilha_chave/job_planilha_nome`, `faturamentos_passagens_da_planilha`, `jobs_da_planilha_com_nf`, `passar_nf_da_planilha_ao_job`, `_previsao_de_nf_lancada` na `vw_fluxo_caixa` e `emitir_faturamento` gravando as colunas (`20261123950001`); regra (c) de `_historico_previsoes_pagas` — a previsão REC e as retenções que citam a NF paga contam no DRE (`950002`); `anexar_pdf_da_nota` (`950003`); número 275 → 276 no texto aplicado (`950004`).
- **Emissão:** `emitirFaturamento` aceita `job_planilha_chave/nome` nos itens e `sem_pdf` (só a NF da planilha); a NF antiga leva o CNAE mesmo antes do cadastro, sem CBS/IBS. Gaveta da NF: "Sem PDF" com "Anexar PDF"; o item aparece como "Job da planilha".
- **Abertura:** sugestão do nome (`lib/calculos/nfs-da-planilha.ts`), linha "NFs da planilha" na confirmação e `passarNfsDaPlanilhaAoJob` (`abertura-de-job/nfs-da-planilha.ts`) depois de abrir; no mensal, o mês anterior ao da emissão e, se ele não é do job, o da emissão (`mesDaNotaNoJob`).
- **Conciliação:** regra 0 de `donosDaPlanilha` (a linha que cita a NF é do título) e `nfsPagasDaPlanilha` + `eDeNfPaga` em `banco-dados.ts`; `HistoricoDoMotor.nfs`.
- **Carga (produção, 23/11):** 208 NFs (R$ 27,62 mi), 35 baixas e 32 linhas do banco trocadas da planilha para as baixas; DRE do 4T igual. Scripts em `tmp/nfs-planilha/` (fora do git). Conferido antes no Sandbox (TESTE-275A–G, TES-1012/26 aberto com o nome da planilha).
- **Mensais (regra nova do mês):** 12 emitidas, 10 baixas e 10 linhas do banco trocadas; DRE do 4T igual.
- **Pelo envio do GP:** 15 NFs (R$ 697.296,17) faturadas pela parcela do envio; 7 baixas e 7 linhas do banco trocadas; DRE do 4T igual.
- **Segunda parte (recebidas antes de 03/11):** 14 NFs (R$ 5,79 mi) e a 2ª parcela da 4946; 16 baixas pela data da planilha, 15 ligadas às linhas dela (decisão 270); DRE só no 4T de 2025 (+R$ 8.000 da 4946, que faltavam desde a primeira parte); Paypal zerado pela 6393.
- **Recomendações sem o financeiro:** 6485 do NOM-1001 pelo envio de novembro; cliente em 18 jobs da planilha (`20261123950005`) e 10 NFs emitidas (R$ 1,77 mi; a 29 da GoCrazy com a baixa de 01/09 ligada à planilha); DRE igual.
- **Regras aprovadas (Saving, emissão 2027, retenção na linha; "só o presente"):** 21 NFs (R$ 1,67 mi). Das 21, 11 foram recebidas desde 03/11: 11 baixas e 9 linhas do banco trocadas. As outras 10 estão em aberto. O "crédito do ISS da Ambev" era a devolução do ISS de 01/10, que não precisou de avulso. DRE idêntico. A 6151 foi ligada depois de `20261123950006`, que aceita, antes do início, a linha da planilha já conciliada com uma linha do banco também anterior ao início. Desfazer por lote testado no Sandbox. Placar semanal em `tmp/nfs-planilha/placar/placar.sql`. As devoluções de ISS à Ambev lançadas no CT (26 linhas, R$ 131.291,61 em 31/01/2027) voltaram ao fluxo (`20261123950007`); quem reescrever a `vw_fluxo_caixa` inteira mantém a condição.
- **Falta:** a 6384 do NOM-1001 (o GP corrige o envio) e as 4 do AMB-1055 (mês); as 6 da segunda parte (13, 5549, 2478–2480 e 6405) e a 2327. Com os XMLs (24/11): Mercado Livre (EBAZAR × Mercado Pago), a 6235 (dois clientes), os clientes sem cadastro (com as 6498, 6500 e 6501), a 6357 (tipo do imposto retido), a 6496 e a 6497 (mês do fee da Warner) e as de vários jobs.

## ⚠️ Nota de 2026-11-23 — a emissão da NF 6479 corrigida (vencimento lançado na emissão)

- **O caso:** a NF 6479 da California (AMB-1073/26, R$ 300.000,00) foi emitida pelo Faturar em 19/11 com a emissão 01/03/2027 — a data do vencimento. A planilha do financeiro tem 18/11/2026. Com a data errada, os impostos da nota iam para a apuração de março/2027 e a receita saía do 4º trimestre.
- **Corrigido** pela migration `20261123400001_emissao_da_nf_6479.sql`, com o OK do Tiago: emissão 18/11/2026, título em 01/03/2027 sem mudança, evento `faturamento.emissao_corrigida` na auditoria (de → para e motivo). Conferido no banco.
- **Não há tela** para corrigir a emissão de uma NF emitida (o "Editar registro" da 271 é das tomadas).
- **Pendência (outro módulo, para depois):** no Faturar, pedir confirmação ("Tem certeza?") quando a emissão cair fora do mês corrente — futura, como aqui, ou passada. A carga da 276 também deixou de fora 10 NFs com emissão em 2027: conferir se são o mesmo engano.

## ⚠️ Nota de 2026-11-23 — Mídia Off: o BV aparece com nome na fila e a data do job acompanha a extensão (decisões 274 e 275)

- **`vw_faturamento_pendente`:** o BV da linha sem item (Mídia Off) passa a se chamar "BV — praça · agrupamento · MM/AAAA" (o veículo já está na contraparte). Só a expressão da descrição do BV mudou; colunas, ordem, tipos e a parte do job ficaram idênticas (migration `20261123500005`, conferida com contagem, soma e hash antes e depois). O Tiago pediu a correção ("corrija") em 23/11/2026.
- **`jobs.data_fim_prevista`:** a extensão da veiculação empurra o fim previsto do job até o último dia no ar dela (nunca encurta) — o calendário de jobs passa a mostrar a campanha inteira (migration `20261123500006`).
- **Conferido no Sandbox:** TES-1026/26 — BV de R$ 960 na fila como "BV — Salvador/BA · OOH · Outdoor · 9 x 3 m (lona) · 12/2026"; PP-00958 do repasse aprovada e baixada; período do job 01/11/2026 → 22/01/2027.

## ⚠️ Nota de 2026-11-23 — a Apuração por CNPJ (decisão 277, entrega 1)

- **Apuração:** botões de CNPJ (no lugar do seletor) e um bloco por CNPJ, com a faixa do grupo (CNPJ, regime, vence primeiro, a aprovar, em curso, "Aprovar as N pelo calculado" só do CNPJ; clicar recolhe). A coluna CNPJ virou "Local" (município ou "Federal"). O imposto por extenso ("PIS não cumulativo", "COFINS não cumulativa") e o código do DARF numa linha menor, com a dica do que ele quer dizer (`NomeDaGuia`, `NOME_DO_CODIGO` em `apuracao/ui.tsx`).
- **Larguras** refeitas pelo maior valor real de 23/11 (base do IOF R$ 46,5 mi, débito do IRPJ R$ 2,66 mi), que passavam da coluna.
- **A fazer (277 §2):** entrega 2 (Guia da contabilidade, saldo credor da contabilidade, rateio por gerencial e regionais pela receita) e entrega 3 (guia já paga ligada às linhas da planilha, DARF opcional). Depois, as 52 guias do 4º trimestre conferidas com a planilha.

## ⚠️ Nota de 2026-11-23 — o ajuste pela contabilidade na aprovação (decisão 277, entrega 2a)

- **Saldo credor da contabilidade:** `fiscal_aprovacoes.saldo_credor_contabil` + RPC `definir_saldo_credor_contabil` (migration 20261123400002). Informado na aprovação do PIS/COFINS não cumulativos ou depois, na guia aprovada; o mês seguinte parte dele (`calcularApuracao`).
- **Rateio por empresa gerencial** no painel da aprovação: o valor de cada gerencial e as regionais pela regra de `lib/fiscal/rateio-gerencial.ts` (receita da competência; regional padrão do CNPJ — GoCrazy → SS; empresa de uma regional só; sem receita, regional escolhida). O lote "pelo calculado" segue com o rateio do sistema.
- **Nota avulsa** entra no rateio pelas regionais dela (`faturamentos_regionais`), não mais "sem regional".
- Conferido no Sandbox (Empresa Teste): saldo da contabilidade gravado e usado em novembro; título com rateio em duas gerenciais. Faltam a 2b (Guia da contabilidade) e a 3 (guia já paga pela planilha).

## ⚠️ Nota de 2026-11-23 — a Guia da contabilidade (decisão 277, entrega 2b)

- **"+ Guia da contabilidade"** na faixa de cada CNPJ da Apuração: a guia que o sistema não calcula (competência antes de outubro/2026, filial sem nota, imposto fora da apuração) entra aprovada com o valor da contabilidade, o motivo e o rateio por gerencial; as regionais pela receita do período (notas do sistema de outubro em diante; antes, `historico_notas` + regional do job da planilha — `lib/fiscal/receita-do-periodo.ts`).
- **Banco** (migration 20261123400003): `impostos_a_pagar.da_contabilidade` + RPC `lancar_guia_da_contabilidade` (por cima do `criar_imposto_avulso`; origem continua `avulso`).
- Conferido no Sandbox (Empresa Teste): PIS set/2026 e IOF nov/2026 lançados, em "Aprovadas" e em Impostos a Pagar. Falta a entrega 3 (guia já paga, ligada às linhas da planilha).


## ⚠️ Nota de 2026-11-23 — paga no histórico (decisão 277, entrega 3)

- **A guia paga fora do sistema** sai de A pagar **sem lançamento**: o pagamento já está no histórico da planilha, por onde o DRE e o fluxo contam (dar baixa contaria duas vezes). DARF e comprovante opcionais. Opção A, escolhida pelo Tiago em 23/11, com o nome "paga no histórico".
- **Banco** (migration 20261123400004): `impostos_a_pagar.pago_no_historico`; `chk_imposto_pago_consistente` aceita o pago sem comprovante só com a marca; RPC `marcar_imposto_pago_no_historico` (auditoria `fiscal.imposto_pago_no_historico`); `cancelar_baixa_imposto` desfaz a marca.
- **Onde:** Impostos a Pagar (detalhes, e o link "Já foi paga e está no histórico da planilha?" na baixa); a caixa "Já foi paga" na Guia da contabilidade e no painel de aprovação (só guia de um título). A tela confere com as linhas de imposto do histórico na conta e no dia (`lib/fiscal/pago-no-historico.ts`; "PIS CRÉDITO" soma no "PIS").
- **Status:** "Pago dd/mm · no histórico" na planilha de títulos (`LinhaDaPlanilha.pagoNoHistorico`, obrigatório; falso fora do imposto).
- Conferido no Sandbox (marcar, desfazer, guia da contabilidade já paga, aprovação já paga; zero lançamentos). Próximo: as 52 guias do 4º trimestre, uma a uma com a planilha.

## ⚠️ Nota de 2026-11-23 — a troca de carga do histórico preserva as ligações (fechamento do 3T)

- Migration `20261123980001_troca_de_carga_preserva_ligacoes.sql`, aplicada:
  `historico_concluir_carga` passa a ligação com a baixa
  (`historico_movimento_baixas`) para a linha nova da versão seguinte, pela
  digital, conta e valor ou pela herdeira pelo conteúdo, e recusa a troca se
  alguma ligação ficaria sem linha (antes, sumia em cascata). A cauda herda a
  ligação com o banco também pelo conteúdo, como as previsões. O retorno e a
  auditoria ganham `baixas_herdadas`.
- Motivo: unificar as cargas do histórico numa versão só para o fechamento
  do 3T (decisão 211, seção de 23/11).

## ⚠️ Nota de 2026-11-23 — ajustes depois da carga do 4T (decisão 277 §6)

- **Mútuos:** a guia de IOF paga no histórico que é o mesmo pagamento do IOF do histórico (mesmo CNPJ e valor) não soma de novo (`guiasDeIofAContar`).
- **Rateio por gerencial:** a sugestão acompanha o valor da guia até a pessoa mexer (Guia da contabilidade e aprovação).
- **Conferência do pago no histórico:** "tributo" saiu das palavras de imposto.
- Carga da produção (23/11): 12 Guias da contabilidade de set/3T pagas no histórico (R$ 761.400,80); o resto aguarda o Tiago (ver 277 e a memória do fiscal).

## ⚠️ Nota de 2026-11-25 — a regional trocada na linha da conciliação (decisão 280)

- **Conciliação automática:** a coluna Reg virou campo de busca, como o Subtipo (lançamento na linha, sugestão e Só no sistema). Opções: as regionais ativas da empresa do lançamento e o **TD** (a tabela de rateio da empresa, do ano do lançamento), quando a empresa tem a tabela completa. Largura: Reg 44→56 px, a descrição do sistema cede 12.
- **O que é de job não troca** (PP, estorno de verba, nota de job, recebimento antes da NF): a célula mostra a regional com a dica da 069. Também não trocam folha, notas de sócio, save avulso, imposto, fatura, transferência e mútuo.
- **Grava no documento ao conciliar** (escolha do Tiago): rateio do avulso (recorrência: só a ocorrência), da nota avulsa, do desembolso; regional da baixa manual (TD = sem regional); regional da linha da planilha (TD = `regional_todas`). Rascunho em `conciliacao_regionais` até o Conciliar, como o centro de custo.
- **Banco** (migration `20261125600001`): `conciliacao_regionais`, `salvar_regional_da_conciliacao`, `trocar_regional_pela_conciliacao` (travas no banco, período fechado, auditoria `*.regional_alterada`). Leitura: `banco-dados.ts` traz o rascunho, a tabela TD e a empresa de cada baixa e linha da planilha.


## ⚠️ Nota de 2026-11-26 — a ligação mista na conciliação (decisão 281)

- A linha do banco que paga, num PIX só, títulos do sistema e itens que só existem na planilha agora concilia: `conciliada_como = 'misto'`, RPC `conciliar_linha_mista(linha, lançamentos, linhas da planilha)` e a ação `conciliarMisto` com `movimentoIds`.
- A baixa de cada PP da linha mista se liga sozinha à linha da planilha que cita a PP (`historico_movimento_baixas`); sem par único, a linha concilia e a tela avisa.
- Desfazer, a baixa cancelada (`lancamento_desliga_a_linha`) e a carga desfeita (`_historico_apagar_linhas`) soltam os dois lados.
- Na tela, o "Adicionar lançamento" oferece planilha e sistema juntos; com ajuste (juros, retenção, parcial) a linha ainda pede a baixa completa antes.
- Migration `20261126300001`. Testada no Sandbox (Conta Teste, 20/10): título + planilha, baixa + planilha pela tela, retenção, desfazer e baixa cancelada.


## ⚠️ Nota de 2026-11-27 — a equipe no "Criar Job de Pagamentos" e na página do job (decisão 282)

- **Formulário:** campo **Equipe** logo abaixo do Descritivo do Job, opcional, com o "+ Adicionar pessoas" e a chave "Envia PP" de cada produtor. Grava na mesma transação do job (`criar_job_de_pagamentos(p_equipe)`).
- **Página do job no Financeiro:** o botão Equipe do job de pagamentos ao lado dos selos do cabeçalho; o financeiro vê e muda a equipe e a chave também em jobs já abertos.

## ⚠️ Nota de 2026-11-29 — o avulso pela linha do banco e a retenção no "Quanto e quando" (decisão 286)

- **Conciliação:** pela linha do banco, o "Lançar avulso" (saída) e o "Recebimento avulso" (entrada) só criam; o título volta na linha já escolhido (`aba-banco.tsx` → `noAcerto` → `dia-a-dia-tabela.tsx`, candidato `t:<chave>`), e o "Conciliar" faz a baixa e a conciliação. "Retido R$ X · Editar" na linha reabre o formulário em edição (`contaAvulsaParaEditar`).
- **Formulário** (`conta-avulsa-drawer.tsx`): "Retenções na fonte" dentro de "Quanto e quando", com a grade da aprovação da PP (`components/financeiro/retencoes-na-fonte.tsx`, usada pelos dois). Com NF: destrinchada (IA ou diferença com o banco). Sem NF: o ajuste `NAO_DESTRINCHADO` (total + motivo), fora do fiscal.
- **Baixa:** o lote (`montarChamadas`, `aliquotasDasParcelas`) e o diálogo de baixa (`valor-da-baixa.tsx`) aplicam a retenção do lançamento ao avulso; a remessa (`titulos-da-remessa.ts`, `actions-cnab.ts`) paga o avulso com retenção pelo líquido.
- **Banco** (migrations `20261129950002` e `20261129950003`): `contas_avulsas_retencoes.motivo`, `NAO_DESTRINCHADO` nas duas tabelas de retenção, `salvar_documentos_da_conta_avulsa` refeita, `_retencoes_total_do_avulso` e `baixar_conta_avulsa` com a regra da remessa da PP.
- Conferido no Sandbox: AV-00012 (ajuste de R$ 245,50, Conta Teste 19/10) e AV-00013 (NF 9281, retenção de R$ 393,19, Conta Teste 20/10; guias 5952 e 1708 no Fiscal de out/2026).

## ⚠️ Nota de 2026-11-23 — o lançamento avulso em pop-up, com documentos e retenção (decisão 285)

- **Formulário** (`conta-avulsa-drawer.tsx`, mesmo componente para criar e editar): pop-up centralizado como o Faturar; regional obrigatória (uma regional ou TD pela `empresas_rateios_regionais`, em `lib/financeiro/rateio-da-regional.ts`; "Rateio antigo (manter)" na edição); documentos com tipo e leitura pela IA (`useAnexosEmEdicao` com o bucket `contas-avulsas`); a seção de retenção só aparece com "+ A NF tem retenção". O contexto (tomadores, TD, anexos e retenções gravados) vem de `contextoDoLancamentoAvulso`.
- **Banco** (migration `20261123990001`): colunas da NF em `contas_avulsas_anexos`, `notas_fiscais_fornecedor.registrada_na_avulsa_id`, `contas_avulsas_retencoes`, `salvar_documentos_da_conta_avulsa` (criar e editar chamam depois do insert/update), `_soltar_notas_da_conta_avulsa` + gatilho na exclusão; `notas_fiscais_do_fornecedor`, `_conferir_partes_da_nota` e `_desfazer_registro_das_notas` veem o avulso.
- **Baixa:** `BaixaTituloDialog` abre com a retenção do lançamento pela chave `avulso-<id>-n` (`contaAvulsaDaChave` + `lerRetencaoDoLancamentoAvulso`), em Títulos a Pagar e na Conciliação. `darBaixaAvulsa` (página do avulso) recusa o avulso com retenção.
- **Notas Fiscais › Tomadas:** origem AV; o PDF abre pelo bucket da tabela (`BUCKET_DA_TABELA`).
- **Fiscal:** `apuracao-fatos.ts` traz a nota só de avulso com `avulsa: true, sem_credito: true` e os pagamentos das baixas `avulsa_baixa`; `apuracao.ts` pula o crédito e o custo dela.
- Conferido no Sandbox: AV-00011 (TD, NF 9278, retenção 6,15%, baixa abrindo com líquido R$ 1.877,00) e AV-00012 (SP, NF 9279, excluído: nota solta). A leitura pela IA só roda na Vercel.

## ⚠️ Nota de 2026-11-29 — os projetos da CCH no regional do histórico seguem o Fechamento de cada trimestre

- Relatórios › Resultado por regional do histórico: os projetos da CCH saíam
  sempre 100% na Doca. Agora a divisão de cada trimestre é a do Fechamento:
  na Doca, menos no 3T 2026, todo na Agency (R$ 73.615,51). Decisão do Tiago
  (29/11): no histórico, a planilha é a referência (DIV-018, decisão 211).
- Código: `ProjetoProprietario.porTrimestre` e `divisaoDoProjeto` em
  `lib/historico-financeiro/regional.ts`, com teste. Conferido com o Fechamento
  de 23/11: a linha 252 da DRE CMH Regional bate no 3T, e o resto do regional
  ficou igual.

## ⚠️ Nota de 2026-11-30 — a Planilha Interna editável no faturamento e o Novo faturamento como o envio (decisão 288)

- **Contas a Receber › Faturamento:**
  - o ícone da planilha na linha a faturar de um job abre editável (`PopUpDaPlanilha` com `paraFaturar`);
  - o Faturar tem "Planilha" e "Ajustar valor" ao lado do job (`BotoesDaPlanilha`); o "Ajustar valor" só aparece no Valor integral e na nota que encerra o saldo do job no envio — no lote também, na última nota aberta do job (`saldoNoEnvio`, da lista);
  - o pop-up do ajuste (`ajuste-ao-valor-dialog.tsx`) leva à planilha com a faixa preenchida.
- **Planilha:** a faixa "Ajustar ao valor a faturar" (`FaixaDoAjuste`, `sugerirAjusteAoValor`) põe a diferença no rascunho, na linha de maior rentabilidade (`ajusteNoRascunho` na seção). Gravar avisa quem abriu (`onAlteracaoGravada`), e "Confirmar e faturar" segue para o Faturar.
- **Pop-up de confirmação da alteração do financeiro (em todos os lugares):** sem os textos explicativos, com "Vale na hora, sem aprovação" no rodapé; pelo faturamento, os botões são "Confirmar" e "Confirmar e faturar".
- **Faturar:** as parcelas da nota se refazem quando a planilha muda com o formulário aberto (`parcelasDasLinhas`). Antes, a soma ficava no valor antigo.
- **Novo faturamento:** Valor integral × Faturamento parcial ("50% do valor"; o "Tudo o que falta" saiu). O job já enviado vira o Faturar do envio, com o job trocável em cima (`trocarNovo`, `doNovo`, a chave `chaveDoFormulario`).
- **A conta do "Editar planilha" do financeiro** saiu da página do job para `app/(app)/financeiro/jobs/[jobId]/edicao-do-financeiro.ts`, usada também pelo pop-up.
- Conferido no Sandbox:
  - TET-1005/26 a R$ 138.000,00 e R$ 138.500,00 (Item 6);
  - nota 1/3 do lote 263, com as parcelas acompanhando e sem o "Ajustar valor" (os jobs têm saldo em outras notas);
  - nota 1/2 do lote de out/26, com o "Ajustar valor" só nos jobs inteiros nela;
  - TES-1008/26 e TET-1004/26 no Novo faturamento.

## ⚠️ Nota de 2026-11-30 — o resultado por regional do histórico com previsões

- Relatórios › Resultado por regional do histórico ganha o filtro "Mostrar":
  "Só realizado" (como antes: a previsão entra só depois de ligada ao banco ou
  paga) e "Com previsões" (todas as previsões da planilha, como a DRE e como o
  Fechamento soma). O endereço leva `&previsoes=1`.
- Banco: migration `20261130980001_regional_do_historico_com_previsoes.sql`
  (`historico_regional` de 4 argumentos; a de 3 chama esta com falso; só
  `authenticated`). Conferido com o dado real: CCH 3T com previsões, receita
  igual à DRE e projetos na Agency.

## ⚠️ Nota de 2026-11-30 — o histórico recarregado pela planilha de 29/11 (fechamento do 3T)

- As cinco cargas do histórico agora são da versão de 29/11 da planilha
  financeira (decisão 211, "Recarregado em 30/11"). A DRE do 3T com
  previsões bate com o Fechamento de 30/11 nas quatro empresas, menos os
  R$ 4.800,00 da California (DIV-056, a corrigir na planilha).
- Banco: migration `20261130980002_troca_passa_a_baixa_pelo_conteudo.sql`
  (`historico_concluir_carga` passa a ligação com a baixa também pelo
  conteúdo). As 88 ligações com baixa, as 1.642 da cauda com o banco e as
  945 das previsões passaram.
- Quem recarregar as previsões (conciliação) recarrega também a cauda e o só
  DRE pela mesma versão, para as cargas não ficarem em versões misturadas.
- Exceção de competência (DIV-057): o custo da linha 41884 da Conta Santander
  Califórnia vai para o 4T, pela competência do job (decidido pelo Tiago em
  30/11). Migration `20261130980003_custo_da_linha_41884_no_4t.sql` e
  `COMPETENCIA_DECIDIDA` em `padronizar.ts`; a regra geral continua o Tipo.

## ⚠️ Nota de 2026-11-30 — abertura e rentabilidade do job de mídia digital (decisão 287)

- **Modelo da abertura:** `dados.ts` traz `modelo_efetivo_orcamento` (pela planilha escolhida); `modelo_planilha_orcamento` fica para os combos de categoria. Imposto previsto, envio em lote, contas a receber e a exportação leem o efetivo.
- **Previsões:** custo previsto = notas dos veículos em A · Repasse e das plataformas em B; imposto previsto com o do digital por fora (`imposto_do_digital`). Textos dos cards ajustados.
- **`vw_job_rentabilidade`:** o modelo efetivo no lugar de `cat.modelo_planilha`; imposto previsto e realizado do digital linha a linha; custo realizado das linhas B das plataformas pelas PPs, como o A · Repasse.
- **Conferido no Sandbox (TET-1009/26):** recebimento previsto R$ 8.178,58, custo previsto R$ 5.000,00, impostos R$ 1.597,28, rentabilidade R$ 1.581,30 (8,70%).

## ⚠️ Nota de 2026-11-30 — a previsão paga pela PP antes do valor (decisão 289)

- **Banco:** `_historico_previsoes_pagas` casa primeiro pela PP citada na planilha (a linha do banco inteira, ou a baixa de PP já conciliada, até 31 dias, a mais próxima) e só depois pelo valor, como antes (`20261130970001`). Sem trava de "PP diferente" no valor: a planilha erra o código da PP às vezes.
- **Efeito:** o "Com previsões" do DRE e do regional não muda; mudam o realizado, a rentabilidade dos jobs e o fluxo. Em 30/11, 701 linhas pagas (eram 694) antes da conciliação refeita; 726 depois.
- **Conciliação refeita na California Santander (30/11, pelas ações da tela, login do Tiago):** desfeitas as ligações e baixas por valor que prendiam linhas de PIX em lote; refeitos pelo fornecedor inteiro os PIX de 09/11, 23/11 e 24/11 (planilha, mistas e baixas), mais a Cortina (PP-01410 + PP-01402; o "PP01412" da planilha é a PP-01402) e a PHC (as 6 PPs de 25/11). Pendentes de 09 a 24/11: 59 linhas (−1.274.449,75) → 48 (−376.460,93).
- **Ficam para depois:** Alecal, Sodexo e Ambicap (PPs em avaliação), Arena (PP-00630 com outro valor; PP-00626 rejeitada), Community (PP-00723 de 2.000 paga por 1.754), XPTO (−33.400; a planilha cita a PP-00864, que é de outro fornecedor) e as linhas de 09/11 com mais de um candidato do mesmo valor (pedem o comprovante do lote).

## ⚠️ Nota de 2026-11-30 — o Fluxo de caixa abre em segundos, não em 40 s

- **Sintoma:** `/financeiro/fluxo-caixa` levava ~30–40 s na produção. A página lia a `vw_fluxo_caixa` em 8 páginas de mil linhas, em série, e cada página recalculava a view inteira (~5 s). O Fiscal rodava em paralelo (~1,7 s) e não pesava.
- **Banco:** `20261130990001_fluxo_de_caixa_calcula_uma_vez.sql` — `_historico_previsoes_pagas` com o `prev_nf` materializado (2,68 → 0,22 s); na view, os CTEs do centavo do rateio calculados uma vez e a `_previsao_de_nf_lancada` só na linha REC com job (4,80 → 1,28 s). `20261130990002_fluxo_de_caixa_numa_leitura.sql` — RPC `fluxo_caixa_do_periodo`, que devolve a janela da página num JSON só; só o tenant de quem chama, só `authenticated`.
- **Página:** `page.tsx` chama a RPC no lugar do laço de páginas. Nada muda na tela: a view inteira, a janela da página (md5) e a tabela (+6 e +12 meses com tudo aberto, e com o filtro da CCH) conferidas iguais antes e depois, na produção, só lendo. A página na produção: ~40 s → 2,9–3,1 s (5,3 s na primeira abertura, com a função fria). Detalhes e números no caso 9 de `docs/PERFORMANCE.md`.
- **Quem reescrever** a view ou a função precisa manter o `materialized` e a pergunta antes da `_previsao_de_nf_lancada` (o topo da 990001 explica).
- **Risco levado ao Tiago (corrigido no mesmo dia, nota abaixo):** a `vw_fluxo_caixa` não tem `security_invoker` e é do `postgres`, que ignora RLS — quem estava logado lia, pelo PostgREST, o fluxo de qualquer tenant (o Tiago, sem vínculo no Sandbox, via 166 linhas de lá). A RPC nova checa o tenant.

## ⚠️ Nota de 2026-11-30 — a vw_fluxo_caixa só mostra o próprio tenant

- **Banco:** `20261130990003_fluxo_de_caixa_so_do_proprio_tenant.sql` — a view passa a ser a mesma consulta, embrulhada em `tenant_id in (select current_tenant_ids())` para quem entra pela API (`authenticated`/`anon`); `service_role` e o banco direto seguem vendo tudo. `vw_fluxo_caixa_job_totais` e `_job_datas` herdam o filtro. Pedido do Tiago ("prepare a correção com a prova por usuário").
- **Prova por usuário (antes de aplicar, transações desfeitas, uma foto por lote):** as 226 identidades (224 vínculos, o perfil sem vínculo e um usuário inventado) leram a view atual e a nova como elas mesmas: zero divergências dentro dos próprios tenants; fora deles, nada. Perderam acesso só o Sandbox (às ~7.450 linhas da California), os 7 vínculos inativos e quem não tem vínculo. Tempo igual (RPC da página ~1,6 s, views do job ~0,3 s).
- **Dentro do tenant a view já varia por usuário, e continua igual:** ela usa `vw_itens_orcado_financeiro` e `vw_titulo_partes` (security_invoker). Em 30/11: colaborador 7.459 linhas, GP e produtor 7.724, administrador, financeiro e freelancer 7.725.
- **Fica para decidir (decidido no mesmo dia, nota "só para quem tem o financeiro"):** freelancer e colaborador leem o fluxo de caixa da empresa inteira pela API (é o que a view entrega a qualquer vínculo ativo). As outras views do mesmo alerta do Supabase foram olhadas no mesmo dia (nota abaixo).

## ⚠️ Nota de 2026-11-30 — Contas a pagar, Faturamento pendente e consumos de save só do próprio tenant

- **Vazamento:** `vw_a_pagar`, `vw_faturamento_pendente` e `vw_saves_consumos_financeiro` também eram do `postgres`, sem filtro por quem lê: qualquer logado (inativo e sem vínculo inclusive) lia pela API as 419 contas a pagar, os 43 envios esperando nota e os consumos de save dos dois tenants.
- **Banco:** `20261130990004_views_do_financeiro_so_do_proprio_tenant.sql` — o mesmo embrulho da 990003 nas três (`authenticated`/`anon` só nos próprios tenants; `service_role` e banco direto veem tudo), sobre a definição viva, mantendo o comentário de cada view.
- **Prova por usuário (antes de aplicar):** as 226 identidades leram a versão atual e a nova de cinco views — as três e as duas que leem a de saves por dentro (`vw_fluxo_caixa`, `vw_job_rentabilidade`): zero divergências dentro dos próprios tenants; fora deles, nada. Tempo igual ou menor. As cinco funções que leem a `vw_faturamento_pendente` (recebimento antes da NF, `emitir_faturamento`, NF da planilha) seguem iguais no tenant de quem chama.
- **Telas conferidas na produção (Tiago):** Contas a pagar, Contas a receber, Central financeira e Home abrem iguais; todas já filtravam por `tenant_id`.
- **Já não vazavam:** `vw_lancamento_origens` e `vw_equipe_do_lider`. As demais do alerta são de outra frente e foram levadas ao Tiago na conversa.

## ⚠️ Nota de 2026-11-30 — o fluxo de caixa só para quem tem o financeiro

- **Decisão do Tiago (30/11):** "O fluxo de caixa fica no módulo financeiro, então só deve poder ser lido àqueles que têm acesso a ele." No sistema, o acesso ao financeiro é o papel: administrador e financeiro (`financeiro.fluxo_caixa`, `sidebar.financeiro`); todas as páginas que leem o fluxo ficam em `/financeiro` e já redirecionavam os outros papéis.
- **Banco:** `20261130990005_fluxo_de_caixa_so_para_quem_tem_o_financeiro.sql` — no embrulho da 990003, `current_tenant_ids()` virou os tenants em que quem lê é administrador ou financeiro (`current_tenant_ids_com_papel`). As views do job (`_job_totais`, `_job_datas`) herdam; a RPC `fluxo_caixa_do_periodo` checa o mesmo. `service_role` e banco direto seguem vendo tudo.
- **Prova por usuário (antes de aplicar):** as 226 identidades: os 12 administradores e os 3 do financeiro ativos com as mesmas linhas de antes nos tenants em que têm o papel; os outros 207 vínculos ativos (GP, produtor, colaborador, RH, freelancer), os inativos e quem não tem vínculo passam a ler 0. Nenhuma tela muda.
- **Conferido na produção (Tiago):** Fluxo de caixa, financeiro do job e Abertura de job abrem com os dados.

## ⚠️ Nota de 2026-11-30 — a DRE consolidada do histórico em Relatórios

- Relatórios ganha o cartão "DRE consolidada do histórico" (`/relatorios/consolidada-historico`, admin e financeiro): as DREs do histórico da California, da CCH, da Hitlab e da Ventura lado a lado, com o total. Filtros: ano, período (ano ou trimestre) e "Só realizado / Com previsões".
- **O total vai até o lucro líquido**, o corte da consolidada do Fechamento (linha 187). Um botão expande o que vem abaixo em cada empresa, até o reinvestimento no caixa, sem total (decidido pelo Tiago em 30/11: a versão híbrida). Regra na decisão 211, seção "A DRE consolidada em Relatórios".
- Sem migration: lê `historico_dre`, como a DRE do histórico; a conta fica em `lib/historico-financeiro/consolidada.ts` (teste em `consolidada.test.ts`).
- Conferido na produção, 3T de 2026 com previsões: total de R$ 5.403.537,24, cada empresa igual à DRE do histórico dela. A diferença para o Fechamento (R$ 5.635.280,40) está na DIV-054.

## ⚠️ Nota de 2026-11-30 — os relatórios do Fechamento em Relatórios

- Cinco cartões novos em Relatórios, depois da DRE consolidada (admin e financeiro): Consolidada por regional, Faturamento por serviço, Imposto e benefício por regional, SG&A por regional e Projetos proprietários do histórico. O Tiago aprovou o protótipo com as opções recomendadas ("Seguir as recomendadas"). Regra na decisão 211, seção "Os relatórios do Fechamento em Relatórios".
- **O Resultado por regional também muda:** na California, a despesa de marketing, a administrativa, a comercial, a receita financeira e os juros vão todos pelo percentual do ano, mesmo com regional, como o Fechamento. O total de cada linha não muda; muda a divisão entre as regionais.
- **Imposto da Hitlab:** pela alíquota de cada job na planilha (IMPOSTO ÷ TOTAL RECEITA das abas Res. Jobs HTLB), como o Fechamento; Ventura pelo imposto pago.
- Banco (aditivo): `20261130980004_historico_imposto_da_planilha_por_job.sql` (coluna `historico_jobs.imposto_planilha_percentual`, preenchida nas cargas ativas pela planilha de 29/11, e gravada pela carga daqui em diante) e `20261130980005_historico_fechamento.sql` (função `historico_fechamento`, só `authenticated`). O pacote das próximas cargas leva a coluna nova: pacote montado antes precisa ser remontado.
- Conferido na produção, 3T de 2026 com previsões: Total R$ 5.403.537,24; cada coluna bate com a linha 187 do Fechamento, menos as divergências já registradas (DIV-054, 055, 057 e 058).

## ⚠️ Nota de 2026-11-30 — outubro no sistema: o pagamento de job do 4T sem PP vai para a cauda

- Regra nova do empacotamento (`pagamentoDeJobForaDoSistema`): a linha de
  custo operacional de job do 4T de 2026 sem PP do sistema, ou de job só da
  planilha, entra na cauda de outubro (conta no saldo do Extrato antes do
  início). O que o sistema já pagou segue no só DRE pela lista. Recarga de
  30/11: 160 linhas, −R$ 1.472.752,66; DRE igual, ligações herdadas.
- Baixas de outubro ligadas à planilha (16), 8 PPs aprovadas baixadas pela
  planilha, NFs 5916 e 6022 recebidas e três recebimentos em dobro corrigidos
  (5932, 6068, 6024). Registro completo na decisão 211, "Outubro no sistema".
- O "Ajuste de abertura" é o líquido do que falta de outubro: sobe com
  pagamento, desce com recebimento.

## ⚠️ Nota de 2026-11-30 — a cópia do bloco de tributos de 30/10 da GoCrazy sai do histórico (DIV-069)

- A planilha tem o bloco de 30/10 da aba Santander Go Crazy duas vezes; o banco
  pagou uma. A padronização descarta a cópia pela digital
  (`LINHAS_DUPLICADAS_DECIDIDAS`) e a cauda de outubro foi recarregada sem ela.
  O lucro do 3T caiu R$ 227.461,78 na California, R$ 58.354,44 na CCH e
  R$ 46.256,32 na Hitlab; o Fechamento segue com a cópia até a planilha ser
  corrigida.

## ⚠️ Nota de 2026-11-30 — as 10 transferências de outubro que a tela recusava

- Migration `20261130980010`: varreduras de 26 a 30/10 (corrente ↔ ContaMax e
  Rende Fácil) e o resgate da XP GoCrazy de 30/10, criadas como a regra do
  banco cria, sem a trava de data anterior ao início da conta (decisão do
  Tiago, "Migration única"). TR-00124 a TR-00133, ligadas às linhas do banco.
  `_efetivar_transferencia` segue recusando data antes do início: a exceção foi
  só esta. Detalhe e o que falta de outubro na decisão 211.

## ⚠️ Nota de 2026-11-30 — histórico: job do sistema pelo retrato novo, nome repetido vira pendência, 6222/6233 na cauda

- Refaça `tmp/historico-planilha/sistema/jobs.txt` antes de cada padronização
  (README de `scripts/historico-financeiro`): o retrato de 25/10 deixava 99
  chaves sem job. Nome repetido no sistema não casa sozinho: vai para
  `JOB_DECIDIDO` (`padronizar.ts`). Migration `20261130980011` religou os
  períodos e as previsões; cauda e só DRE recarregados.
- `LINHAS_NA_CAUDA_DECIDIDAS` (`lib/historico-financeiro/empacotar.ts`): as
  linhas do 4T das NFs 6222 e 6233 vão para a cauda até a NF de vários jobs
  existir no sistema. Detalhe na decisão 211.
- 30/11, mais tarde: PPs de outubro pagas por fora baixadas pela planilha
  (128, 134, 137, 161, 503, 509, 518) e 16 pagamentos do 3T sem PP levados à
  cauda pela digital (`LINHAS_NA_CAUDA_DECIDIDAS`). Detalhe na decisão 211.

## ⚠️ Nota de 2026-11-30 — pagamento a maior, busca e saldo do banco × conciliado (decisão 290)

- **Parte 1 (tela e leitura):** busca em todas as colunas no "Adicionar lançamento" (valor de qualquer jeito, "Qualquer data", chips Em aberto · Baixados · Planilha Fin · A recuperar, até 300) e no "Associar"; os ajustes da diferença num botão só, "Fechar a diferença de R$ X"; a faixa "Saldo no banco · Saldo conciliado · Diferença" nas três abas da conta e a coluna "Saldo no banco" na lista das contas, pela função `saldos_banco_e_conciliado` (`20261130995001`). O R$ 0,00 dos OFX diários do Santander é real (Contamax).
- **Parte 2 (pagamento a maior):** "Pago a mais" ao lado de "Juros e multa": o excesso vira "02 · Pagamento a maior" (sem job, custo na DRE) e fica a recuperar do fornecedor (recebimento avulso); devolução (parcial ou total) pela linha de entrada; "Abater do valor a recuperar" no pagamento seguinte; "Encerrar" sem despesa nova; "Os juros eram pago a mais" na linha conciliada com juros. Tabela `pagamentos_a_maior` e funções em `20261130995002`; correções do Desfazer em `995004` e `995005`.
- **O subtipo "998 · Pagamento a maior" fica fora da regra do subtipo único (decisão 251)** pela coluna `plano_contas_subtipos.uso_especifico`. Ele nasceu **inativo** (`995003`): ativar com `20261130995006` **só depois do deploy** do código; ativo antes, o código antigo deixaria as PPs sem o "Geral (provisório)" automático.
- ⚠️ **Vários títulos no pagamento a maior (2026-12-01).** `registrarPagoAMaisPelaLinha` aceita `lancamentoIds` (baixas já feitas sem linha) além dos `itens`; o excesso é a linha menos a soma de todos. Só a ação mudou; o diálogo da tela segue com um título. Conferido no Sandbox (AV-00014 → AV-00018).
- **Quem mexer no `desfazer_conciliacao`:** o pagamento a maior sai DEPOIS de listar as baixas a cancelar; apagar a saída antes aciona `trg_lancamento_desliga_a_linha` e a baixa do título fica sem cancelar (o topo da `995005` explica).

## ⚠️ Nota de 2026-11-30 — o TD do lançamento avulso para o financeiro (decisão 285)

- "Todas (TD)" aparecia desabilitada para o papel financeiro no lançamento avulso: a tabela `empresas_rateios_regionais` só era legível por administrador e rh. O mesmo valia para o TD das recorrências e para a regional na linha da Conciliação.
- `20261130993001_financeiro_le_a_tabela_de_rateio.sql` (aplicada e conferida em 30/11): o financeiro passa a ler a tabela; gravar continua com administrador e rh.
- Conferido no Sandbox: avulso sem nenhum anexo cria normalmente (AV-00014).

## ⚠️ Nota de 2026-11-30 — os achados do avulso (285) e o recebimento avulso (decisão 293)

- **Avulso a pagar (285):**
  - editar no cartão não apaga mais a data;
  - a NF da compra parcelada vale pelo total da compra (`20261130993002`, aplicada e conferida);
  - a forma de pagamento é conferida na tela;
  - aviso "AV-x lançado em Títulos a Pagar" ao criar.
- **Recebimento avulso (293):**
  - regional = uma ou Todas (TD), também no rendimento, sem rateio livre;
  - centro de custo com qualquer tipo ativo: a devolução de fornecedor reduz o custo;
  - o servidor confere o centro de custo e a regional da empresa;
  - auditoria com regional, rateio, centro de custo e "Recebido de";
  - trocar de cartão não apaga o que veio da linha do banco.
- **Conferido no Sandbox:** AV-00015 (recebimento, TD, tipo 02) e AV-00016 (aviso de sucesso).
- **Não exercitados pela tela:** o cartão (sem cartão ativo no Sandbox), o rendimento e a troca de cartão pela linha do banco.

## ⚠️ Nota de 2026-12-01 — INSS retido no imposto avulso (revê a 141)

- O imposto avulso ganhou "INSS retido de fornecedores" (`INSS_RET`), que a baixa grava em 02 · Custo Operacional (repasse), como ISS, CSRF e IRRF retidos; antes só cabia em "Outro" (03 · Custo Tributário). Migration `20261201960001` (trava do tributo + `baixar_imposto`), aplicada e conferida.
- Conferido no Sandbox: guia de 70,00 + 7,70 de juros, baixa (02 · 999 e 11 · 999) e conciliação na linha do banco.

## ⚠️ Nota de 2026-12-02 — pagamento em dobro num PIX à parte (revê a 290)

O ⋯ da linha de saída na Conciliação ganhou "Pagamento em dobro": o título já
pago em outro PIX, com o mesmo valor, e a linha inteira vira pagamento a maior a
recuperar do fornecedor (02 · Pagamento a maior, sem job). A baixa do título não
muda. Migration `20261202960001` (funções `titulos_pagos_do_mesmo_valor` e
`registrar_pago_em_dobro_pela_linha`), ações em `conciliacao/actions-dia-a-dia.ts`,
pop-up `DialogoPagoEmDobro` em `conciliacao/pago-a-mais-dialogos.tsx`. Ver a
[290](../decisions/290-pagamento-a-maior-busca-e-saldos-na-conciliacao.md).


## ⚠️ Nota de 2026-12-02 — previsão da devolução opcional no pagamento a maior (revê a 290)

Nos três caminhos do pagamento a maior (pago a mais, pagamento em dobro e "os
juros eram pago a mais"), a previsão da devolução passou a ser opcional e abre
vazia. Sem data, o valor fica a recuperar (Contas a Receber e aba Títulos com
"sem previsão"), fora do fluxo de caixa e do saldo previsto. Migration
`20261202960002` (as três funções sem a trava da previsão); ações em
`conciliacao/actions-dia-a-dia.ts`; pop-ups em `conciliacao/pago-a-mais-dialogos.tsx`;
`foraDoSaldo` em `lib/financeiro/planilha-de-titulos.ts`; `sem_previsao` em
`contas-a-receber/dados-dos-titulos.ts`. Ver a
[290](../decisions/290-pagamento-a-maior-busca-e-saldos-na-conciliacao.md).

## ⚠️ Nota de 2026-12-04 — previsão da planilha com NF ou PP já no sistema sai do fluxo (revê a 276)

O Fluxo de caixa contava em dobro a NF a receber que a planilha ainda previa numa linha sem job (233 previsões, R$ 22,6 mi até 06/2027) e 2 PPs aprovadas (R$ 11.200). A função `_historico_previsoes_com_titulo` (migration `20261204960001`) tira do ramo `previsao_planilha` da `vw_fluxo_caixa` a linha cuja primeira NF citada está emitida na mesma empresa, ou cuja primeira PP está aprovada ou paga, quando o valor cabe (até 101%). A view é trocada sobre a definição viva, como na 950007: quem a reescrever inteira mantém a condição. Ver a [276](../decisions/276-nf-presa-ao-job-da-planilha.md).


## ⚠️ Nota de 2026-12-04 — Conciliação automática: leitura mais curta, mesmo resultado

A aba Conciliação automática e os Títulos da conciliação leem o mesmo que antes, de outro jeito: só as PPs com parcela em aberto fora do cartão (eram lidas as 935 aprovadas e pagas para usar 204), leituras que não dependem umas das outras em paralelo, ligados e "como no Extrato" numa leitura só, páginas 3 de cada vez. Nada muda na tela: a saída foi comparada campo a campo, antiga × nova, nas 4 contas com extrato da produção e no Sandbox logado. Ganho modesto (~4,6–5,0 s → ~4,3 s nas duas leituras juntas); o que pesa agora é o volume (1.710 linhas do extrato e ~1.200 lançamentos por abertura), que fica para a fase 2. Detalhes e medições: `docs/PERFORMANCE.md`, case study 10.

## ⚠️ Nota de 2026-12-04 — o Extrato da conciliação não lê mais o banco inteiro

O Extrato rodava o carregador inteiro da Conciliação automática só para o número do selo da aba. Agora usa `contarPendentesDoBanco` (`app/(app)/financeiro/conciliacao/banco-dados.ts`), com a mesma regra: linhas nem conciliadas nem ignoradas desde o início da conta, ou "novo" sem extrato importado. Conferido nas 19 contas ativas: o mesmo número. A aba Títulos continua lendo o banco inteiro, porque roda o motor para as sugestões. Ver `docs/PERFORMANCE.md`, case study 10.

## ⚠️ Nota de 2026-12-04 — a Conciliação automática lê o "como no Extrato" por uma função

Fornecedor, job, regional, tipo, trimestre e subtipo de cada lançamento da Conciliação automática vêm agora da função `conciliacao_como_no_extrato` (migrations `20261204970001` e `20261204970002`), e não mais da leitura inteira do Extrato em lotes. Na tela, nada muda: os campos e a ordem dos lançamentos ligados foram comparados, antigo × novo, em todos os lançamentos e em todas as contas (produção e Sandbox). **A função repete a regra de `montarLinhasDeLancamentos` (`lib/data/lancamento-linha.ts`)**: quem mudar lá como se chega a um desses campos muda a função também. Ver `docs/PERFORMANCE.md`, case study 10.

## ⚠️ Nota de 2026-12-04 — a Conciliação automática não trava mais o navegador por segundos

Abrir a Automática da California Santander travava o navegador num quadro de 3,6 s. Quase tudo era `donosDaPlanilha` (`lib/conciliacao/planilha-de-titulo.ts`), que normalizava os textos de novo a cada par linha da planilha × título. Agora cada texto é normalizado uma vez, com as buscas na mesma ordem; `somaDias` do motor guarda o resultado. A tela, o motor e os donos saem idênticos (comparados nos dados reais). Ver `docs/PERFORMANCE.md`, case study 10.

## ⚠️ Nota de 2026-12-05 — save a consumir no relatório, Relatório de Faturamento e fluxo de caixa (feito em 24/09, chegou ao main só agora)

O commit de 24/09 ficou numa branch local e nunca foi para o main; a migration
`20260924100007` já estava aplicada desde 24/09 (achado na varredura de
pushes pendentes de 30/11). Até aqui o Relatório de Faturamento mostrava o
valor sem o save.

- **Relatório de rentabilidade** ([decisão 103](../decisions/103-rentabilidade-separa-o-save.md) §4):
  linhas "Save a consumir · JOB-XXXX" por job de origem, dentro do
  cliente/marca. Entram no Faturamento (o total volta a bater com o
  faturado) e não no Result. Op nem no Rent %. `vw_job_rentabilidade`
  ganhou `save_a_consumir_previsto`/`_realizado`
  (`20260924100007`); `BasesAgregadas.saveAConsumir` e
  `faturamentoComSave` em `lib/relatorios/rentabilidade.ts`. Teste no
  `scripts/testar-rentabilidade.ts` (seção 11).
- **Relatório de Faturamento:** a decisão 103 tinha mudado os números dele
  sem querer — ele lê a mesma view. Voltou aos valores cheios pelas
  colunas `faturamento_previsto_bruto`/`_realizado_bruto`. Quem ler
  `vw_job_rentabilidade` para faturamento (e não para rentabilidade) deve
  usar as `_bruto`.
- **Fluxo de caixa:** no detalhe das linhas, o save de um mesmo título
  consumido por dois jobs virava uma linha só, com o total e o nome do
  primeiro job ("consumido por JOB-0040 · R$ 2.784", quando eram R$ 1.392
  para o JOB-0040 e R$ 1.392 para o JOB-0034). A chave que junta o rateio
  por regional numa linha por documento passou a levar a descrição
  (`fluxo-caixa-view.tsx`). O rateio continua juntando: ele repete a
  descrição do documento.

## ⚠️ Nota de 2026-12-07 — Exportar XLSX na aba Títulos a Pagar (decisão 298)

A aba Títulos a Pagar ganhou o botão **Exportar XLSX** na barra de cima. Ele aparece em todos os status, inclusive Pagos, e abre um modal que confirma a quantidade e os filtros. Com títulos marcados, o modal oferece "Só os marcados".

O arquivo traz as linhas da tela, na ordem da tela, com 62 colunas: identificação, datas, valores e retenções, vínculos, fornecedor, pagamento e auditoria. A aba "Sobre a exportação" registra os filtros e os totais. O Saldo em aberto leva o estorno de verba negativo e bate com o "Em aberto".

**Arquivos:**
- `exportar-xlsx-dialog.tsx`: o botão e o modal (desde 21/12/2026 em `components/financeiro/`, comum a Contas a Receber; ver a nota da 341).
- `_exportar-contas-a-pagar-xlsx.ts`: as colunas e o arquivo (os formatos e helpers vêm de `lib/financeiro/exportar-xlsx.ts` desde 21/12/2026).
- `actions-exportar-xlsx.ts`: a Server Action, só leitura.

**Mudanças em arquivos que já existiam:**
- `titulos-pagar-list.tsx`: monta o resumo dos filtros e chama a exportação.
- `page.tsx`: passa a empresa do cabeçalho em texto.
- `components/ui/filtro-de-coluna.tsx`: o hook passa a devolver `emTexto`, com os filtros e a ordem dos títulos em texto.
- `lib/auth/audit.ts`: evento `contas_pagar.exportada_xlsx`.

O "Exportar planilha" da barra de seleção (Antonio, 03/12) não mudou. Ver a [298](../decisions/298-exportar-xlsx-contas-a-pagar.md).

## ⚠️ Nota de 2026-12-07 — Movimentação da conta na Conciliação (decisão 299)

A conta da Conciliação ganhou a aba **Movimentação**, entre Extrato e Títulos: o realizado (lançamentos e a cauda da planilha) e o previsto (só os títulos em aberto da `vw_fluxo_caixa`), com o saldo linha a linha. Filtros de situação, entrada/saída, busca e 10, 25, 50 ou 100 por página, todos no banco: a tela recebe só a página aberta.

- **Conta padrão do previsto:** entrada na BB California, saída na California Santander (`movimentacao_contas_padrao`). O Financeiro troca a conta de um título pelo botão ⇄ (`movimentacao_conta_prevista`); a baixa continua escolhendo a conta real.
- **Atrasado** fica na data em que venceu; o que ficou em aberto antes do período entra no saldo anterior.
- **Conciliar na mão:** duplo clique no lançamento "A conciliar" (`conciliacoes_manuais`, auditado); de novo, desfaz. Recusa o ligado ao extrato e o período fechado.

**Arquivos novos:** `movimentacao.tsx`, `movimentacao-dados.ts`, `movimentacao-tipos.ts` e `actions-movimentacao.ts` em `app/(app)/financeiro/conciliacao/`; migration `20261207400001_movimentacao_da_conta.sql`.
**Mudanças em arquivos que já existiam:** `abas-da-conta.tsx` (a aba), `page.tsx` (a leitura da aba) e `lib/types.ts` (as três tabelas).

**Pendente com o Tiago:** o extrato importado depois de uma conciliação na mão ainda não aponta para o lançamento em "Prontos para conciliar", e o "Saldo conciliado" da faixa de cima ainda não conta o conciliado na mão. Ver a [299](../decisions/299-movimentacao-da-conta.md).

## ⚠️ Nota de 2026-12-07 — Movimentação: Valor, Saldo e Saldo previsto, e o lápis (decisão 299, item 9)

A grade da Movimentação passou a seguir o Omie: **Valor** (uma coluna, a saída em vermelho com o sinal) no lugar de Crédito e Débito, **Saldo** só do realizado e **Saldo previsto** com o realizado e o previsto. No fim da linha, o **lápis** abre a tela da avulsa (`/financeiro/contas-a-pagar/avulsa/<id>`) ou o desembolso (`?tab=desembolsos&abrir=<id>`); onde não há tela de edição (PP, NF, fatura, devolução de verba, baixa sem documento), o **ⓘ** abre o detalhe do Extrato, em preto só nesta aba.

**Arquivos:** `movimentacao.tsx`, `movimentacao-tipos.ts`, `movimentacao-dados.ts` e a migration `20261207400002_movimentacao_saldo_realizado.sql` (a leitura devolve `saldo_realizado`, `avulsa_id` e `desembolso_id`). Nenhuma outra tela mudou.

## ⚠️ Nota de 2026-12-07 — a importação do extrato reconhece a linha que o Santander reescreve (revisão da decisão 198)

O Santander muda o histórico do pagamento entre o extrato do dia
(`… TIT D - 000001`) e o definitivo (`… TIT AAAA.CCCCCCCCCC`), e muda o
FITID. A digital não reconhecia a linha, e ela entrava de novo: em 16/11, na
California Santander, 3 linhas a mais (−R$ 209.685,34 no saldo das linhas).
Agora `importarExtrato` reconhece o par provisória `- 000001` × definitiva do
mesmo dia, valor e documento, uma para uma, entre as linhas da conta que o
arquivo não traz; a reconhecida não entra, e a tela avisa com um chip
âmbar que lista dia, valor e os dois históricos. Lote de vários pagamentos
(`- 000002` em diante) e o BB ficam de fora. Sem migration: a RPC
`importar_extrato` é a mesma. As 3 linhas já repetidas de 16/11 na produção
não mudaram (ficam com a sessão de conciliação). Ver a
[198](../decisions/198-importacao-do-extrato-ofx.md), regra 4.

## ⚠️ Nota de 2026-12-08 — a Conciliação automática mostra só a pendência real (decisão 301)

A Automática da California Santander mostrava pendência em quase todos os
dias de agosto a dezembro, com as três contas batendo com o banco. Três
causas, e só a última era pendência de verdade:

- **Antes do início da conta:** a leitura das baixas sem linha começava no
  extrato mais antigo (02/08), não em `saldo_inicial_data` (03/11). Agosto a
  outubro somem da barra de dias e dos meses (Santander 105 baixas, BB 17,
  GoCrazy 8); o fechamento do banco já não as contava.
- **Dias depois do extrato completo:** não contam mais como dias a conciliar
  nem como faltas do mês; o mês só com eles diz "aguardando o extrato".
- **"Trocar pela baixa"** no ⋯ da baixa sem linha: passa para a baixa a linha
  do banco ligada só à planilha do mesmo pagamento (PP citada ou nome do
  favorecido; nunca só valor e data; nunca o PIX que voltou) e prende a
  previsão à baixa (`trocarPlanilhaPelaBaixa`).

**Arquivos:** `banco-dados.ts`, `dia-a-dia.tsx`, `dia-a-dia-tabela.tsx`,
`actions-conciliacao.ts`, `planilha-da-baixa.ts` (novo) e
`lib/conciliacao/dia-a-dia.ts`, com testes. Sem migration.

**Pendente com o Tiago e o financeiro:** baixas da folha de 30/11 a 03/12 na
Santander com valor diferente do PIX (13º), com PIX que voltou ou sem
pagamento no banco; PP-00721/00724 (0,12 de diferença em 11/11) e PP-00891.

**Feito na produção no mesmo dia (OK do Tiago):** 6 trocas pelo "Trocar pela
baixa" na Santander (3 PJs de 03/12 e as verbas PP-01641/01639/01645, que
passaram de 04/12 para 24/11, a data do banco). E a migration
`20261208301001_apaga_linhas_duplicadas_16_11_santander.sql` apagou as 3
linhas duplicadas de 16/11 (−R$ 209.685,34), que estavam ignoradas mas, pela
regra 4 da 205, contavam no saldo do banco: os dias de 03/11 a 13/11 diziam
"saldo não bate". Auditoria `extrato.linhas_duplicadas_apagadas`.


## ⚠️ Nota de 2026-12-08 — Conciliação flexível, primeira entrega (decisão 302)

Do protótipo "Conciliação flexível" (v16), aprovado pelo Tiago, a parte que
não depende das regras em aberto:

- **D ou C ao lado do Valor do sistema**, na cor do valor; débito ou crédito
  negativo (devolução do fornecedor, estorno ao cliente) em âmbar.
- **Data do sistema com 144 px**: "13/11 → 11/11" não invade mais o Valor
  (Descrição do banco 220 → 198; a tabela continua com 1.588 px).
- **"Já na linha 11/11 · − R$ 9.750,00"**, em vermelho, no lançamento já
  escolhido em outra linha; clicar continua pedindo a confirmação.
- **"Juntos fecham a conta"** no "Adicionar lançamento": combinações do mesmo
  fornecedor que fecham a linha, com "ver os N" e "Usar os N".
- **PPs sem título** (não enviada, em avaliação, rejeitada) na lista, com
  cadeado: não entram na linha. Na em avaliação, "Abrir a PP para aprovar"
  abre a tela da PP do Contas a Pagar com a data de pagamento já na do banco.

**Arquivos:** `dia-a-dia-tabela.tsx`, `valor-dc.tsx`, `juntos-fecham.ts`,
`pp-sem-titulo-dados.ts`, `pp-sem-titulo.tsx`, `actions-pp-sem-titulo.ts`,
`titulos-dados.ts`, `aba-banco.tsx`, `fila-da-conta.tsx`; no Contas a Pagar,
`pp-tela.tsx` e `aprovar-pp-dialog.tsx`. Sem migration.

**Conferido no Sandbox:** a lista com 6 PPs sem título, o aviso, a aprovação
da PP-00957 pela conciliação (data 02/12 já preenchida; depois revertida para
"em avaliação" pelo "Reverter aprovação"), o "Já na linha" e o
"30/11 → 02/12" dentro da coluna. O Sandbox não tem combinação que feche
uma linha: o "Juntos fecham a conta" foi conferido no protótipo e por teste
da função.

**Aguardam o Tiago (6 regras):** centavos, retenção sem NF na PP, deixar a
diferença para depois, pago a mais com vários títulos, recorrência corrigida
para frente, usar só uma parte da planilha.

## ⚠️ Nota de 2026-12-08 — Plano de contas novo ao lado do atual, entrega 1 (decisão 304)

O plano de contas atual continua sendo o que classifica os lançamentos. Entraram quatro cadastros de consulta, em tabelas novas: o plano novo (`plano_novo_tipos`, `plano_novo_subtipos`), o de-para do atual para o novo (`plano_depara_atual`) e o plano contábil (`plano_contabil_contas`). A tela Financeiro › Cadastros › Plano de contas ganhou abas: Atual, Novo (em validação), De-para, Contábil e Ponte.

- **Nada muda em lançamento, relatório ou formulário.** As tabelas `plano_contas_*`, `lancamentos_financeiros` e `contas_avulsas` não foram tocadas.
- A lista de abas mora em `lib/financeiro/plano-novo.ts`, e não no componente de tela: a página (servidor) lê a mesma lista, e uma constante exportada de arquivo `"use client"` quebra a página ao abrir, com `tsc` e lint limpos.
- Próximas entregas e o que está em aberto: `docs/decisions/304-plano-de-contas-novo-ao-lado-do-atual.md`.

## ⚠️ Nota de 2026-12-08 — De-para da planilha para o plano novo, entrega 2 (decisão 304)

Entrou `plano_depara_planilha`: cada par Grupo + Cod do histórico da planilha aponta para um subtipo do plano novo e para a linha da DRE. Os 190 pares de 08/12 estão cobertos. A tela do plano de contas ganhou a aba "De-para planilha → novo", só de leitura.

- **O Cod é normalizado** (`lower(btrim(coalesce(cod, '')))`). A soma da entrega 3 tem de normalizar igual, senão o par não casa.
- **Par novo no histórico** (um Cod que a planilha passe a usar) não tem linha no de-para: a soma da entrega 3 precisa tratar o par sem de-para, e a aba mostra só os pares cadastrados.
- **`sem_destino`** tem `subtipo_novo_id` nulo e a linha da DRE na própria linha do de-para. O custo tributário sem imposto identificado fica em Impostos sobre o faturamento, como na DRE de hoje.
- Nenhum relatório mudou.

## ⚠️ Nota de 2026-12-12 — Plano novo, revisão 2: o tipo é a linha da DRE (decisão 304)

O plano novo foi recodificado para seguir a DRE gerencial do documento do plano de contas: 13 tipos (um por linha da DRE) e 98 subtipos. O SG&A é só o total dos tipos 05, 06 e 07. O plano atual não foi tocado.

- **Os códigos do plano novo mudaram todos**, menos os de Despesa com pessoal. O código de 08/12 fica em `plano_novo_subtipos.codigo_anterior`, e a aba Novo mostra "antes NN.NNN". Nada fora da tela de cadastro lia esses códigos.
- **`plano_depara_planilha.tipo_novo_id`** diz em que tipo o par soma, mesmo sem subtipo. A soma da entrega 3 deve agrupar por ele, e não pela `linha_dre` (os três tipos abaixo da DRE têm a mesma linha).
- **`como = 'servico'`** (REC · Job): `subtipo_novo_id` é nulo e o subtipo sai do serviço do job da linha (`historico_jobs.servico_id`): Ativação, Mídia, Fee ou Always On. Linha sem job ou job sem serviço fica só no total do Faturamento.
- **`como = 'sem_destino'`** aparece na tela como "Só o total". O custo tributário do histórico fica todo no tipo 02; o tipo 10 (IR e CSLL) fica vazio no histórico.
- Os tipos 03 (Benefícios fiscais) e 08 (Depreciação e amortização) não recebem lançamento por enquanto.
- Nenhum relatório mudou.


## ⚠️ Nota de 2026-12-26 — DRE por empresa nos dois planos, entrega 3 (decisão 304)

A DRE por empresa ganhou o seletor "Plano de contas: Atual × Novo (em validação)" (`?plano=novo`). O plano atual não mudou em nada, nem lê o plano novo.

- **O plano novo soma as mesmas linhas da DRE de hoje** (sigla da empresa, grupos do modelo dela em `MODELOS_DA_DRE`, sem as contas próprias de outra empresa). Mudou o modelo de uma empresa em `dre.ts`? O plano novo acompanha sozinho.
- **O reinvestimento no caixa tem de ser igual nos dois planos.** O teste `dre-plano-novo.test.ts` cobre; a tela avisa em vermelho se não fechar.
- **`historico_dre_plano_novo` repete o filtro de `historico_dre`** (cargas ativas, previsões pagas ou todas). Mudou o filtro de uma? Mude o da outra junto, senão a conferência deixa de fechar.
- **Par sem de-para** (código novo na planilha) entra no total do tipo do grupo (`TIPO_NOVO_DO_GRUPO`, em `lib/financeiro/plano-novo.ts`) e aparece no rodapé. Grupo novo na planilha precisa entrar nessa lista.
- **O serviço da receita casa pelo nome do subtipo** ("Receita de job · Fee" com o serviço "Fee"). Criado o serviço "Conteúdo", ele passa a abrir sozinho.
- A consolidada e a DRE por regional continuam só no plano atual (entrega 4).


## ⚠️ Nota de 2026-12-27 — Consolidada e DRE por regional nos dois planos, entrega 4 (decisão 304)

O filtro "Plano de contas" vale nas três abas da DRE e acompanha a troca de aba: `plano` é campo obrigatório de `FiltrosDaDre` (`_dre/abas.tsx`), e `hrefDaDre` o põe no endereço.

- **Página nova da DRE** tem de ler `planoDoEndereco(params)` e passar `plano` nos filtros, senão a escolha se perde ao passar por ela.
- **A regional no plano novo não rateia de novo:** reagrupa as linhas de `montarRegional` (pela chave: CFR, CFG, DPR…) nos tipos. Linha nova no modelo de `regional.ts` precisa entrar em `nosDaFonte` (`regional-plano-novo.ts`), senão o lucro após investimento deixa de fechar e a tela avisa.
- **O que muda de tipo pelo de-para** (tarifa bancária, código em outro grupo) vem de `historico_regional_plano_novo`, que repete o filtro de `historico_regional`. A divisão por regional sai de `montarRegional` rodado só sobre essas linhas. REC, CO e CT ficam de fora.
- **`TabelaEmArvore`** (`_dre/tabela-em-arvore.tsx`) é a tabela das duas visões: recebe `NoEmColunas` (um valor por coluna). A DRE por empresa tem a dela (`tabela-dre-nova.tsx`), por causa dos trimestres e da conferência.
- Os detalhes da regional (Serviço, Imposto, SG&A, Projetos) não têm plano novo: só levam o `plano` no endereço.

## ⚠️ Nota de 2026-12-09 — Paginação na aba Títulos a Pagar

Com 700+ títulos a lista virava rolagem infinita. A aba **Títulos a Pagar** ganhou paginação embaixo da tabela (`paginacao-da-lista.tsx`): "Mostrando 1–50 de 726 títulos", o seletor **Por página** (25, 50, 75, 100; padrão 50) e Anterior / números / Próxima, no visual da paginação de Fornecedores.

- A paginação corta **só o que a tabela desenha**. O resumo (Em aberto, Vencendo em 7 dias, Pagos este mês), os contadores dos chips, o **Exportar XLSX** e o "marcar todos" da baixa em lote seguem sobre a lista filtrada inteira.
- Empresa, status, origem, busca, período "Pago em", filtro de coluna ou a troca do "Por página" voltam para a página 1. Se a lista encolher (baixa dada), a página fica presa à última que existe.
- A caixa de marcar vazia ficou clara (55%) só nesta lista; a desligada desce para 20% para não se confundir com ela. A caixa é compartilhada (`components/financeiro/baixa-em-lote.tsx`) e não foi mexida: as outras telas seguem como eram.
- **Pendente, resolvido em 17/12/2026 nesta aba** (decisão 328: o rodapé de totais soma todos os filtrados): a linha **Total** do rodapé soma só a página exibida. Ela é calculada dentro de `components/financeiro/planilha-de-titulos/planilha.tsx` (compartilhado com Conciliação, Contas a Receber e Impostos); somar todos os filtrados pede uma prop opcional ali, ainda não combinada.

## ⚠️ Nota de 2026-12-09 — Paginação levada a PPs, Notas fiscais e Títulos a Receber

A paginação de Títulos a Pagar (25, 50, 75, 100 por página; padrão 50) foi para mais quatro listas. O componente saiu de `contas-a-pagar/` para `components/financeiro/paginacao-da-lista.tsx`, e as cinco listas usam o mesmo.

- **Contas a Pagar → PPs:** pagina a lista inteira, urgentes primeiro. A faixa **Urgentes · N** abre a página que começa no meio delas, e **Demais PPs** aparece só na página em que elas terminam. Contagens dos chips, "marcar todas", o lote e a fila da aprovação seguem sobre todas as filtradas.
- **Notas fiscais → Tomadas e Emitidas:** o "Mostrar mais 200" (`MaisLinhas` / `useLimiteDeLinhas`, apagados de `notas-fiscais/comum.tsx`) virou paginação, nas visões Notas e Impostos. O total do pé da visão Impostos, o resumo e o Exportar Excel seguem somando todas as notas do filtro.
- **Contas a Receber → Títulos a Receber:** como Títulos a Pagar. Chips, seleção e "marcar todos" do lote seguem sobre todos os filtrados.
- **Correção no hook `usePaginacao`** (vale também para Títulos a Pagar): voltar a um filtro já usado trazia de volta a página em que se estava nele. Agora qualquer troca de filtro leva à página 1.
- **Pendente, igual a Títulos a Pagar:** em Títulos a Receber a linha **Total** da planilha soma só a página exibida (`planilha-de-titulos/planilha.tsx`).
- Ficaram de fora, por agruparem as linhas (falta decidir se a página conta grupos ou linhas): Faturamento, People, Recorrentes, Abertura de job, Conciliação e Mútuos. **Resolvido na nota seguinte: a página conta linhas.**

## ⚠️ Nota de 2026-12-09 — Paginação por linha nas listas agrupadas

O Gustavo decidiu: nas listas com grupo, **a página conta linhas da tabela, não grupos**. Quando um grupo começa numa página e termina na outra, a faixa dele se repete no topo da página seguinte, com a contagem e o total do grupo inteiro. O corte mora em `fatiarGrupos` (`components/financeiro/fatiar-grupos.ts`, com teste), usado ao lado de `usePaginacao`.

- **Contas a Receber → Faturamento:** a lista é corrida; pagina por linha. Uma nota com linhas juntas (recebido antes da NF, partes do recebimento) pode ficar dividida entre duas páginas. A seleção do Faturamento Agrupado e o resumo seguem sobre todas.
- **Contas a Pagar → People:** cada pagamento é uma linha; o híbrido recolhido também. Ao abrir um híbrido, as partes aparecem na página do pai (a página não muda). Seleção e barra de aprovação sobre todos os filtrados.
- **Contas a Pagar → Recorrências:** por linha; com "Agrupar", a faixa do subtipo ou da empresa se repete na página que continua o grupo.
- **Abertura de job → Jobs aguardando abertura:** por linha, nas faixas Cancelamentos, Saves, Erratas e Aberturas novas, nessa ordem.
- **Abertura de job → Visualizar Jobs** (e **Resultado de Job**, que usa a mesma lista): "Por job", cada job é uma linha. "Por projeto", o projeto aberto conta os jobs dele, e o recolhido conta 1 (a faixa). Recolher ou abrir projeto não muda de página; filtro, busca e a troca de arrumação voltam para a 1.
- **Conciliação → Extrato:** por linha; a faixa da folha aberta conta os pagamentos, a recolhida conta 1. O saldo é o do extrato inteiro, o "Total do filtro" soma todos, e as linhas previstas (lilás) ficam só na última página. O `&highlight=` leva à página da linha.
- **Conciliação → Títulos:** por linha. A faixa do dia soma o dia inteiro, mesmo quando o dia fica dividido entre duas páginas: prop nova e opcional `linhasDasFaixas` em `planilha-de-titulos/planilha.tsx` (sem ela, nada muda nas outras telas). A linha **Total** segue somando só a página (decisão do Gustavo: deixar como está).
- **Mútuos:** por linha (o saldo da planilha e cada movimento); a faixa do par se repete. "Depois deste" é sempre o saldo corrido do par inteiro. O Sandbox não tem mútuo: na tela, só a lista vazia foi conferida.

## ⚠️ Nota de 2026-12-10 — Títulos a Pagar é a primeira aba de Contas a Pagar

- **Ordem da barra:** Títulos a Pagar → Pedidos de Produção (PPs) → Pedidos de Desembolsos → Recorrências → People → Cartão. Antes, Títulos era a 5ª.
- **Aba padrão não mudou:** sem `?tab=` na URL, a tela já abria em Títulos a Pagar desde 17/08/2026 (`contas-pagar-tabs.tsx`). O `?tab=` continua mandando (links diretos, F5, "← Voltar").
- Só a ordem dos botões mudou: dados, contadores e consultas ficaram iguais.

## ⚠️ Nota de 2026-12-10 — o título da recorrência abre no pop-up (decisão 305)

- **Aba Recorrências:** o código do título (AV-…) na tabela do pop-up da recorrência deixou de levar à página `/avulsa/[id]`. O clique troca o conteúdo do pop-up pelo título, com "‹ Voltar à recorrência" no topo. Ações iguais às da página (Editar, Baixar, Excluir, Cancelar baixa); a lista ao fundo se atualiza sem perder filtros, página e rolagem. Excluir volta à recorrência.
- **A página `/avulsa/[id]` continua** para Conciliação e Fechamento de benefícios do RH. Página e pop-up usam `avulsa/[id]/corpo-do-titulo.tsx` (desenho) e `avulsa/[id]/carregar-titulo.ts` (carga); o pop-up chama `recorrencias/actions-titulo.ts`.
- Os botões de `acoes-client.tsx` ganharam `onFechou` (Editar, Baixar, Cancelar baixa) e `onExcluido` (Excluir), opcionais: sem eles, a página se comporta como antes.

## ⚠️ Nota de 2026-12-10 — baixa em lote de 192 PPs pelo planilhão até 09/12

- **O que foi feito:** 192 parcelas de PP (R$ 784.542,41) foram baixadas por migration (`20261210900002_baixa_lote_pps_planilhao_ate_0912.sql`), não pela tela. Entraram só as linhas com Confiança "Seguro" da planilha de conciliação Sistema x Planilhão (export de 10/12/2026), conferidas contra o banco no mesmo dia.
- **Como:** pela mesma função da tela (`baixar_parcela_pp`), em nome do Gustavo, na California Santander, com a data e o valor do planilhão, em Custo Operacional · Geral (provisório), por PIX. Uma trava pulava a linha que tivesse mudado desde a conferência (paga, com lançamento ou com valor diferente); nenhuma foi pulada.
- **Para achar o lote depois:** a auditoria `pedido_compra.parcela_paga` leva `lote = planilhao_ate_20261209` e o ID da conciliação (`conciliacao_id`).
- **Ensaio antes:** no Sandbox (`20261210900001_ensaio_sandbox_baixa_lote_planilhao.sql`), com uma linha de valor errado de propósito para provar a trava.
- **Ficaram de fora, para conferência manual:** 10 já baixadas antes do lote; 3 com o valor do planilhão já lançado como baixa parcial (PP-01228, PP-01496, PP-01903); 2 com diferença de R$ 0,01 (PP-01132, PP-00236); 17 na remessa CNAB 44, ainda sem retorno. As linhas "Alta" e "Revisar" não foram tocadas.
- **Para desfazer uma baixa:** o cancelamento normal na tela.

## ⚠️ Nota de 2026-12-10 — a Conciliação automática lê as linhas do banco um dia por vez

- **O que mudou:** a aba deixou de carregar todas as linhas do extrato desde o início da conta a cada abertura e a cada clique (na California Santander, 2.422 linhas, 1,9 MB dos 4,8 MB, ~1.700 novas por mês). A página traz as pendentes de qualquer data, as linhas do dia aberto e um resumo por dia dos outros. **A informação na tela é a mesma**: linhas, ordem, saldo depois de cada linha, "N de M linhas conciliadas", totais, barra de dias (o dia sem pendência continua com ✓), meses e faltas foram comparados, antigo × novo, em cada dia em aberto das contas com extrato (produção e Sandbox).
- **O que a pessoa nota:** ao ir para um dia que ainda não veio, "Carregando as linhas de dd/mm…" por um instante; o dia vizinho já vem adiantado, e a seta troca na hora. "Todos os dias" carrega tudo só quando clicado. Quem chega pela aba ou recarrega a página continua começando no primeiro dia em aberto.
- **"Trocar pela baixa"** (08/12): a busca da linha ligada só à planilha passou para o servidor (`conciliacao_linhas_para_troca`, pelo valor das baixas sem linha); a regra (PP citada, nome do favorecido, 3 dias, o PIX que voltou) continua em `planilha-da-baixa.ts`.
- **Banco:** migration `20261210950001_conciliacao_linhas_por_dia.sql`, três funções só de leitura (SECURITY INVOKER). Nenhuma tabela, view ou policy mudou.
- **Não mudam:** a aba Títulos, o selo de pendentes das abas e o Extrato.
- **O dia aberto** fica num cookie da conta (`conc_dia_<conta>`), para a releitura depois de cada ação já trazer as linhas dele; sai junto com a aba. O endereço não muda.
- Arquivos: `conciliacao/banco-dados.ts`, `linhas-por-dia.ts` (novo), `usar-linhas-por-dia.ts` (novo), `dia-a-dia.tsx`, `dia-a-dia-tabela.tsx`, `motor-da-conta.ts`, `planilha-da-baixa.ts`, `page.tsx`, `app/api/financeiro/conciliacao/linhas-dos-dias/route.ts` (novo), `lib/conciliacao/dia-a-dia.ts`. Ver `docs/PERFORMANCE.md`, case study 11.
- **Na produção, depois do deploy (10/12):** a resposta de dados da aba na California Santander foi de 4,8 MB para 2,6 MB num dia comum (3,0 MB no maior dia, 371 linhas); um dia que não veio adiantado chega em 0,45 a 0,95 s.
- **Não entraram aqui:** os próximos passos da lentidão (previsões da planilha, baixas a pagar e fornecedores, conciliar sem refazer a página).

## ⚠️ Nota de 2026-12-10 — a Conciliação automática relê a página uma vez por gesto

- **O que mudou:** desfazer, ignorar, ligar à baixa, lançar pela regra, o PIX que voltou, conciliar em conjunto, mudar data, fechar o mês, importar e retirar extrato montavam a página inteira duas vezes (a ação devolvia a página e a tela pedia a releitura). O "Conciliar tudo o que foi acertado" e o "Conciliar os N" montavam uma página por linha (7 linhas, 7 páginas em 14 s, visto na produção em 09/12). Agora a ação só grava, e a tela relê uma vez no fim.
- **Na tela, nada muda:** os mesmos avisos, a mesma contagem do dia, o mesmo estado depois da ação. Conferido no Sandbox (desfazer, ignorar, conciliar tudo) e nos registros do banco (uma página por gesto).
- **Como:** `conciliacao/releitura.ts` e `conciliacao/actions-sem-releitura.ts` (as mesmas ações, sem o `revalidatePath`). Quem chama por ali **relê a página no fim** (`router.refresh()`); sem isso a tela fica com o dado velho. As outras telas e o "Conciliar" de uma linha não mudaram.
- **Não entrou:** as ações de outros módulos abertas pelos diálogos da aba (baixa real, cancelar baixa, avulso, mútuo) ainda montam a página duas vezes; e cada gesto ainda relê a página inteira uma vez. Ver `docs/PERFORMANCE.md`, case study 12.

## ⚠️ Nota de 2026-12-10 — o dia com muitas pendentes não trava mais o navegador

- **O que acontecia:** na Conciliação automática, abrir (ou reler, depois de cada ação) um dia com muitas linhas pendentes travava o navegador: 12 a 15 s no dia 08/12 da California Santander (234 pendentes). Na Santander GoCrazy, a Automática e a aba Títulos travavam mais de um minuto (o motor levava ~80 s).
- **Causas:** a lista do "Adicionar lançamento" de cada linha pendente e a do "Associar" de cada linha só no sistema eram montadas com o pop-up fechado; cada valor em reais criava um formatador novo; e o motor testava uma a uma todas as combinações de 2 a 6 títulos da mesma contraparte (82 títulos no mesmo dia na GoCrazy).
- **Na tela, nada muda:** o HTML da tabela saiu idêntico, antes × depois, em quatro telas com dados reais, e a saída do motor também (as mesmas sugestões, os mesmos textos, o mesmo "há N combinações possíveis").
- **Arquivos:** `conciliacao/dia-a-dia-tabela.tsx`, `valor-dc.tsx`, `planilha-da-baixa.ts`, `motor-da-conta.ts`, `lib/conciliacao/motor.ts`, `lib/conciliacao/combinacoes.ts` (novo), `lib/conciliacao/custo-fixo.ts` e `lib/format.ts` (o `formatBRL` de todo o sistema passou a usar um formatador só; o texto que sai é o mesmo). Ver `docs/PERFORMANCE.md`, case study 13.
- **Na produção, depois do deploy (10/12):** trocar para o dia 08/12 da Santander foi de 12–15 s para 2,1 s; a Automática da GoCrazy abre sem travar (maior quadro de 0,1 s). Os 2,1 s que sobram são o navegador criando as 482 linhas do dia; menos que isso pede mostrar menos linhas de uma vez.

## ⚠️ Nota de 2026-12-10 — os diálogos da Conciliação automática também releem a página uma vez só

- **O que mudou:** os diálogos que a aba abre com ações de outros módulos montavam a página duas ou três vezes: "Lançar avulso" pela linha (três), a baixa real pelo diálogo, cancelar a baixa, o recebimento avulso, o mútuo, o IOF, a baixa do imposto e mudar a data do título (duas). Agora, uma.
- **Na tela, nada muda:** os mesmos avisos e o mesmo estado depois de cada ação.
- **Como:** `lib/releitura.ts` (o `revalidarCaminho`, um `revalidatePath` que respeita a tela que relê sozinha) passou a ser usado por oito módulos de ações: `contas-a-pagar/actions-titulos.ts` e `actions-avulsas.ts`, `contas-a-receber/actions.ts`, `actions-recebimento-avulso.ts` e `actions-recebimento-antes-nf.ts`, `actions-baixa-registrada.ts`, `fiscal/impostos/actions.ts` e `mutuos/actions.ts`. **Para as outras telas, essas ações revalidam como sempre.** Só a Conciliação automática avisa que relê sozinha: pelas ações de `conciliacao/actions-sem-releitura.ts` e pelo cookie `conc_sem_releitura`, gravado enquanto um diálogo de outro módulo está aberto na aba.
- **Conferido no Sandbox:** "Lançar avulso" pela linha (1 ação + 1 releitura, antes 3 páginas). Os outros diálogos usam o mesmo mecanismo e não foram exercitados no navegador. Ficou no Sandbox o título de teste AV-00021 (Conta Teste, 17/10, R$ 100,40, em aberto).
- Ver `docs/PERFORMANCE.md`, case study 14.

## ⚠️ Nota de 2026-12-10 — abrir diálogo e mostrar aviso não redesenham mais a tabela da Conciliação automática

- **O que acontecia:** qualquer mudança na aba (abrir ou fechar um diálogo, um aviso aparecer ou sumir) redesenhava a tabela inteira do dia. No dia de 234 pendentes, 2 s de tela travada por vez.
- **Agora:** a tabela só redesenha quando um dado dela muda. No dia de 482 linhas, o diálogo abre em 0,19 s (servidor local). **Na tela, nada muda.**
- **Junto:** a aba não começa outra ação enquanto uma está em curso, mesmo que o clique chegue antes de os botões desligarem.
- **Ainda redesenham todas as linhas:** o "Trabalhando…" de cada ação e as mudanças da própria tabela (escolher lançamento, abrir linha, filtrar). Ver `docs/PERFORMANCE.md`, case study 15.

## ⚠️ Nota de 2026-12-10 — na Conciliação automática, cada linha só redesenha quando ela muda

- **O que acontecia:** todo gesto dentro da tabela (abrir uma linha, escolher um lançamento, trocar o filtro) redesenhava todas as linhas do dia: de 0,5 a 0,9 s por gesto no dia de ~500 linhas. Cada ação redesenhava tudo duas vezes.
- **Agora:** só a linha mexida redesenha (0,02 s para abrir uma linha, 0,06 s no filtro, no servidor local). O "ocupado" desliga os botões sem redesenhar as linhas. **Na tela, nada muda.**
- **Para quem mexer em `dia-a-dia-tabela.tsx`:** as linhas (`LinhaDoBanco`, `LinhaSoNoSistema`, `LinhaConciliada`) são memorizadas. Não passe a elas função, objeto ou lista criados no desenho da tabela: operação nova entra em `OperacoesDaLinha` (`ops`); dado que muda a cada acerto e só interessa com uma lista aberta vai por `useAoVivo`. As linhas não leem `p.pending` (o tipo não deixa): o "ocupado" vem do `OcupadoCtx`. Ver `docs/PERFORMANCE.md`, case study 16.
- **Continua igual:** quando os dados chegam depois de uma ação, todas as linhas redesenham uma vez.

## ⚠️ Nota de 2026-12-10 — a lista do "Adicionar lançamento" abre mais rápido na Conciliação automática

- **O que acontecia:** a lista desenha até 300 lançamentos, e cada um montava 4 dicas (o texto inteiro ao passar o mouse): 1.200 dicas por abertura, desenhadas duas vezes. Em algumas linhas a lista levava mais de 1 s para abrir.
- **Agora:** a dica só é montada quando o mouse chega no texto, e a largura das colunas da lista é medida uma vez. A lista de 300 lançamentos desenha em 35–85 ms (antes 250–480 ms) no servidor local. **Na tela, nada muda:** a dica aparece como antes.
- **Para quem mexer:** `TxtPassivo` (em `dia-a-dia-tabela.tsx`) é a dica preguiçosa; as outras células usam a `Dica` compartilhada, que não foi mexida. Ver `docs/PERFORMANCE.md`, case study 17.

**13/12/2026 (OK do Tiago):** a migration
`20261213301001_apaga_lotes_duplicados_08_12_santander.sql` apagou 7 linhas
provisórias de lote de 08/12 da California Santander (−R$ 1.291.232,55): o
arquivo parcial do dia trouxe cada remessa numa linha ("TIT D - 000152") e o
completo trouxe os mesmos pagamentos um a um. A importação reconhece a linha
reescrita uma a uma (revisão da 198), mas não o lote. Sem elas, 08/12 fecha em
zero. Auditoria `extrato.linhas_duplicadas_apagadas`.

## ⚠️ Nota de 2026-12-14 — a PP de verba também aceita o pagamento diferente (decisão 308)

- **O que mudou:** a verba ganha o que a 307 deu às outras PPs, menos a retenção: **"Verba paga a menos"** (o desconto, com outro nome), baixa parcial com motivo e arredondamento até R$ 2,00 pela linha do banco.
- **A prestação de contas é sobre o que foi pago:** o teto dos documentos e o saldo a devolver saem da verba paga (a PP menos o ajuste das baixas), no banco (`_verba_paga`) e nas telas (gaveta "Prestar contas", tela da PP, "Aprovar prestação").
- **Depois de a prestação ir ao financeiro,** a diferença da baixa não se registra mais.
- **Banco:** `20261214500001_verba_paga_diferente.sql` (só funções). Nenhuma verba tinha ajuste na aplicação.
- **No main em 22/12/2026,** revista sobre o motivo na linha (307, entrega 3), os juros no Realizado (309) e a folha (311).
- **Corrigido junto:** a baixa parcial escrita na linha do banco era recusada para qualquer título ("O banco não pagou menos que o título.").
- **Em aberto:** a verba paga a mais acima de R$ 2,00 (pergunta ao Tiago).

## ⚠️ Nota de 2026-12-13 — desconto do fornecedor, arredondamento e motivo da parcial (decisão 307)

- **O que mudou:** a diferença entre o título e o que foi pago fica na própria baixa, e a PP nunca muda de valor.
  - **Desconto do fornecedor:** caixa nova na baixa (Títulos a Pagar e "Completar" pela linha do banco) e opção no "Fechar a diferença": quita o título com menos, com motivo obrigatório.
  - **Arredondamento:** na Conciliação automática, até R$ 2,00 para mais ou para menos, a linha já chega com "✓ Arredondamento" e concilia num clique, sem juros, sem valor a recuperar e sem motivo.
  - **Baixa parcial com motivo:** combinado em partes, pago a menos por erro ou outro. Pela linha do banco, a parcial de um título só passa a ir pelo "Completar".
  - **O pago na PP:** bloco "Pago" na tela da PP, linha embaixo do valor na aba de PPs, "No Realizado do item" no painel e a marca na sublinha da planilha. A produção vê só o pago e o desconto; o motivo é do financeiro.
- **Realizado (regra B):** a soma das PPs menos o desconto e o arredondamento; juros fora; o que falta pagar dentro.
- **Junto (achado no teste):** o acerto guardado da linha recusava "Pago a mais" e "Abater" desde a 290 ("Entrada inválida."). Agora aceita esses e os novos.
- **Banco:** migrations `20261213900001` a `900003`. Conferido no Sandbox (Conta Teste 253); o extrato de teste foi retirado e o Sandbox voltou ao estado de antes.
- **Em aberto:** a baixa pelo histórico (261) ainda não aceita desconto nem arredondamento; a PP-01100 e a PP-01130 continuam com os valores editados em 16/11 (voltar ao da produção pede o OK do Tiago).

**14/12/2026 (OK do Tiago):** a migration
`20261214301001_baixas_de_08_12_na_conta_certa.sql` passou para a California
Santander 92 baixas de PP (R$ 313.892,73) que o financeiro lançou em 08/12 na
"Santander ContaMax California", a conta da aplicação automática, de onde não sai
pagamento a fornecedor. Muda só a conta (valor, data, forma, retenções e PP
iguais); as duas contas são da mesma empresa contábil. Auditoria
`lancamento_financeiro.conta_corrigida`. A ligação com as linhas do banco é feita
depois, pela Conciliação.

**14/12/2026 (OK do Tiago, "Sim, faça os 3"):** as migrations
`20261214301002_ambicap_paga_a_menos_pontual.sql` e
`20261214301003_remove_correcao_pontual_ambicap.sql` repetem a correção pontual
de 12/12 só para a PP-01385 (paga 1.887,00 de 2.000,00) e a PP-01386 (1.471,45
de 1.765,39), quitadas pelo valor cheio com a diferença como retenção
NAO_DESTRINCHADO; a função foi usada uma vez pelo navegador e removida. No mesmo
acerto: a PP-02076 fechou pelo arredondamento (decisão 307), as PPs em avaliação
pagas foram aprovadas com a data real e as rejeitadas/canceladas foram refeitas
(PP-02400 a 02408) e conciliadas nas linhas de 08/12.

**14/12/2026 (decisão 307, entrega 2, aprovada pelo Tiago):** o arredondamento de até
R$ 2,00 também no recebimento (NF a receber e recebimento avulso), pela linha de entrada
da Conciliação. A receita do job (`vw_job_rentabilidade.faturamento_realizado`) passa ao
valor recebido; imposto e `faturamento_realizado_bruto` continuam pela NF. Migration
`20261214900001_arredondamento_no_recebimento.sql`. Conferido no Sandbox e desfeito.

**14/12/2026 (decisão 307, entrega 3, aprovada pelo Tiago):** na Conciliação automática, a
sugestão pelo arredondamento (passo 5b do motor, título a até R$ 2,00, já preenchido na
linha) e o "Conciliar" no lugar do "Completar": motivo do pago a mais, do desconto e da
parcial escrito na linha, juros num clique em qualquer forma (`juros_e_conciliar`), e a NF
com o centro da nota ou o padrão pela origem (job 01·Geral, save 01·Save, BV 02·Geral). O
"Completar" fica só na retenção. Migration `20261214900002_juros_e_diferenca_pela_linha.sql`.
Conferido no Sandbox e desfeito.

**14/12/2026 (decisão 310, aprovada pelo Tiago no protótipo):** na Conciliação, o saldo da
conta inteira. A faixa virou "Saldo atual no banco · Saldo atual no sistema · Diferença"
(o sistema é o conciliado mais as baixas sem linha). A conta com aplicação automática
(ContaMax, Rende Fácil) soma a aplicação dos dois lados, com a divisão embaixo; a aplicação
pelo banco sai das varreduras do extrato da corrente. A Conciliação automática ganhou o
bloco "Saldo no fim do dia" à direita do quadro e abre no dia mais recente. Os dias de mês
fechado ficam na barra, só para consulta. Migration
`20261214960001_saldo_da_conta_com_a_aplicacao.sql` (funções novas de leitura). Conferido
na produção só lendo (Santander e GoCrazy) e no Sandbox; o dia de mês fechado foi
conferido com um fechamento simulado só no navegador, porque nenhuma conta tem mês fechado.

## ⚠️ Nota de 2026-12-14 — fornecedor só pelo CNPJ, de dentro da recorrência (decisão 312)

**14/12/2026 (decisão 312, aprovada pelo Gustavo no protótipo):** na recorrência
(Contas a Pagar → Recorrências), o "+" do campo Fornecedor abre "Novo fornecedor pelo
CNPJ": com o CNPJ, a Receita preenche razão social, endereço, regime e CNAE; e-mail e
telefone vêm dela quando houver e são opcionais; conta e PIX ficam para depois, pelo
lápis. "Cadastro completo" abre o formulário de sempre com o CNPJ digitado. Com
fornecedor sem conta nem PIX, a recorrência avisa que o título não sai pela remessa.
Só na recorrência: PP, conta avulsa, desembolso, BV e a página de fornecedores seguem
no cadastro completo, e a PP continua recusando o cadastro incompleto (decisão 255).
Sem migration. Conferido no Sandbox (REC-00003, Telefônica Brasil pelo CNPJ da matriz).

## ⚠️ Nota de 2026-12-14 — o chip "Sem fornecedor" das recorrências segue a aba escolhida

**14/12/2026 (pedido do Gustavo):** o número do chip "Sem fornecedor" (Contas a Pagar →
Recorrências) somava as ativas e as pausadas sem fornecedor, qualquer que fosse a aba, e
não batia com a lista: na aba Ativas da produção mostrava 116, e a lista tinha 95 (os
outros 21 eram pausadas). Agora ele conta só as sem fornecedor da aba escolhida (Ativas,
Pausadas, Encerradas ou Todas), como os contadores do "Próximo título". Em
`recorrentes-list.tsx` (`conta.semFornecedor` usa `passaStatus`). Conferido no Sandbox:
Ativas 1, Encerradas 1, Todas 2, e a lista com o chip ligado mostra as mesmas 2.

**14/12/2026 (pedido do Gustavo, na sequência):** o chip "Pago sem documento" das
recorrências segue a mesma regra: conta só as recorrências da aba escolhida que têm
pagamento sem o documento da cobrança (`conta.semDocumento` usa `passaStatus`). O quadro
"Pagos sem documento" da faixa de resumo não mudou (ele conta títulos, de todas as
recorrências). Conferido no Sandbox com a baixa do AV-00026 (REC-00003, sem anexo):
Ativas 1, Encerradas 0, Todas 1.

**15/12/2026 (pedido do Gustavo):** a Coelba como fornecedor em todos os lançamentos de
recorrência com "Coelba" na descrição. As 2 recorrências ativas foram pela tela; as 10
inativas, os 27 títulos em aberto delas e o AV-00060 (já baixado) foram pela migration
`20261215900001_coelba_nas_recorrencias_inativas.sql`, porque a tela não edita recorrência
inativa nem título baixado, e não salva título sem forma de pagamento. Só preencheu
`fornecedor_id` vazio, com a linha no histórico de cada título.

**15/12/2026 (pedido do Gustavo):** a Publiweb como fornecedor nas 4 recorrências "Sistema ·
Publi Web". O cadastro e as 2 ativas foram pela tela; as 2 inativas, os 2 títulos em aberto
delas e os 8 já baixados foram pela migration
`20261215900002_publiweb_nas_recorrencias_do_sistema.sql` (só preenche `fornecedor_id`
vazio, com o histórico de cada título).

**15/12/2026 (pedido do Gustavo):** CEPEDI e Sabesp como fornecedores nas 5 recorrências que
os citam na descrição. Os cadastros, as recorrências e os 11 títulos em aberto foram pela
tela; os 3 já baixados foram pela migration
`20261215900003_cepedi_e_sabesp_nos_titulos_baixados.sql` (só preenche `fornecedor_id`
vazio, com o histórico de cada título).

**15/12/2026 (pedido do Gustavo):** EDP SP como fornecedor na REC-00128. O cadastro, a
recorrência e os 2 títulos em aberto foram pela tela; o já baixado (AV-00133) foi pela
migration `20261215900004_edp_no_titulo_baixado.sql` (só preenche `fornecedor_id` vazio,
com o histórico do título).

**15/12/2026 (pedido do Gustavo):** Ogunjá e Yellow Self Storage como fornecedores nas
recorrências de storage. Os cadastros, a REC-00007, a REC-00118 e os 2 títulos em aberto
foram pela tela; os 3 já baixados e a REC-00011 (inativa) foram pela migration
`20261215900005_ogunja_e_yellow_storage.sql` (só preenche `fornecedor_id` vazio, com o
histórico de cada título).

## ⚠️ Nota de 2026-12-15 — aprovar e reverter PPs em lote (decisão 313)

- **Em avaliação:** com duas ou mais PPs marcadas, **Aprovar N PPs** abre uma confirmação (data de pagamento, lista, o que fica de fora e por quê) e aprova todas. A fila de 20/11/2026 ficou em **Conferir uma a uma**.
- **Com nota fiscal:** entra com o que a produção informou, sem retenção. Cartão corporativo, pagamento fora do cadastro, nota incompleta ou com leitura divergente e nota com ISS já retido em outra PP ficam de fora.
- **Aprovadas:** ganhou as caixas de seleção e **Reverter N aprovações** (volta para Em avaliação, um motivo só). O aviso depois de aprovar traz **Desfazer** por 10 segundos.
- **Código:** regra em `lib/financeiro/aprovacao-em-lote.ts`, usada pela tela e pelo servidor; actions em `actions-pps-em-lote.ts`, que reaproveitam as individuais, de 10 em 10 e com uma releitura só no fim.
- **Conferido no Sandbox:** 13 PPs num lote (12 aprovadas em 8,5 s; a PP-00258 falha porque a nota dela aponta para um usuário que não existe mais, caso que só há no Sandbox), reversão pela lista e pelo Desfazer, e as PPs devolvidas ao estado inicial.

## ⚠️ Nota de 2026-12-15 — trava da remessa na reversão da PP (decisão 314)

- **Uma a uma** (tela da PP e ↺ de Títulos a Pagar): a PP numa remessa não cancelada mostra o arquivo e só se reverte marcando que ele não foi nem será enviado ao banco. A confirmação vai no histórico, junto do motivo, e na auditoria.
- **Em lote:** a PP em remessa fica de fora, com o motivo. O servidor recusa sem a confirmação.
- **Desembolso** continua sem a trava (253, D1). A folha já bloqueava.
- **Sandbox:** ganhou a conta "Santander Teste 314" e a remessa PE000011 (PP-00952 e PP-00953), criadas pela tela para o teste. As PPs voltaram para Em avaliação.

⚠️ **O Resumo no topo da Central Financeira (2026-12-15), decisão 315.** A Central abre com
o saldo, os próximos 10 dias, o a pagar e o a receber de hoje e os maiores atrasos
(`app/(app)/financeiro/_resumo/`). Cada nome e valor leva à lista já recortada
(`?vence=`, `?grupo=`, `?titulo=`), com a barra "Mostrando" e o "Ver todos". O Resumo e
as listas filtram pela mesma função, `casaRecorte` (`lib/financeiro/resumo.ts`): mudar a
regra num lado só faria o total da lista divergir do número clicado. Origem nova em Títulos
a Pagar ou a Receber entra também em `_resumo/carregar.ts`. Conferido no Sandbox: os 34
links dos 10 dias somaram o número clicado.

O "Saldo em bancos" da Home somava o `saldo_inicial` das contas. Desde 15/12/2026 ele é o
saldo atual, pela mesma função do Resumo (`lib/data/saldo-em-contas.ts`).

O aviso "Contas a receber vencidas" da Home contava pela previsão, que a rotina diária rola
para a frente, e dava sempre zero (o cartão nem aparecia). Desde 15/12/2026 conta pelo
vencimento, notas e recebimentos avulsos, e abre a lista com `?vence=atrasados`.

O aviso "Contas a pagar vencidas" abria `?filtro=vencidas`, que só cortava os avulsos e as
recorrências: as PPs em dia continuavam na lista. Desde 15/12/2026 também abre
`?vence=atrasados`, e a contagem é a dos títulos dessa lista (antes, a de `vw_a_pagar`, sem
a fatura de cartão fechada).

A fatura entra com o cartão embutido (`!inner`) na lista, no Resumo e na Home: fatura de
cartão que a RLS não mostra fica fora dos três. Há uma assim na produção, a FC-00004, sobra
de teste: o cartão é da California e a empresa dele, do Sandbox. O aviso "Faturas de cartão
aguardando pagamento" da Home ainda a conta.

⚠️ **Projetos proprietários no plano novo (2026-12-15), decisão 304.** Entraram 01.008
(faturamento) e 04.003 (custo) em `plano_novo_subtipos`, e a coluna `subgrupo` ("Faturamento
de jobs", "Custo de jobs"), que nenhuma tela mostra ainda. É só a referência: não há marca de
projeto proprietário no projeto, no job nem na nota, e as duas linhas não recebem valor. No
histórico, a marca é `historico_jobs.regional_planilha` (COPA ou CMH).

⚠️ **Histórico dos cartões de crédito (2026-12-15), decisão 316.** A aba Cartão ganhou o botão
"Histórico" (`?tab=cartao&historico=1`): os lançamentos das faturas que vencem a partir de
jan/2023, por fatura ou todos juntos, com Tipo e Subtipo do plano de contas editáveis um a um ou
em lote. A planilha entra por Financeiro › Cadastros › Histórico dos cartões. **Fica fora da DRE,
do fluxo de caixa e da conciliação**: o pagamento dessas faturas já está em
`historico_movimentos`, e somar os itens duplicaria a despesa. Tabelas `historico_cartoes_*`,
leitura e conferência em `lib/historico-cartoes`. A planilha real entrou na produção em
15/12/2026 (9.989 lançamentos, R$ 9.433.171,28); ela tem nomes de pessoas e só entra pela tela.
A data da compra também se corrige no lançamento, com o filtro "Sem data" (`historico_cartoes_datas`).

⚠️ **O banco do Previsto x Realizado (2026-12-15), decisão 317, entrega 1 de 3.** Três tabelas
novas (`orcamento_financeiro_versoes`, `_valores`, `_justificativas`), que só administrador e
financeiro leem. Ninguém grava direto: a escrita passa por `orcamento_financeiro_criar_versao`,
`_fechar_versao`, `_gravar` e `_justificar`, que recusam versão fechada e auditam. O plano novo
ganhou `natureza` (304). Ainda não há tela. No Sandbox, 2026 tem o Original e o Revisado 1 do
teste, com valores de exemplo.

⚠️ **A tela do Previsto x Realizado (2026-12-15), decisão 317, entrega 2 de 3.** Em Relatórios,
para administrador e financeiro (`app/(app)/relatorios/previsto-realizado/`). As contas puras
ficam em `lib/relatorios/previsto-realizado.ts`, com testes; a soma do dinheiro, na função
`_previsto_realizado_itens`, que a grade e o painel leem. Título ou baixa de origem nova entra
nela. Ainda sem digitar o orçamento (entrega 3) e sem "Com previsões".

## ⚠️ Nota de 2026-12-15 — a previsão de impostos da abertura por tributo (decisão 318)

- **Abertura e Editar registro:** o bloco "Impostos · cronograma de recolhimento" nasce com cada nota prevista (parcela de recebimento) destrinchada em ISS, PIS, COFINS, IRPJ e CSLL, pela composição dos 19,53% das abas de faturamento da Planilha Fin. O IRPJ e a CSLL mostram as 3 cotas lado a lado na mesma linha (o modo C do protótipo).
- **Vencimentos:** pelo mês de faturamento da nota (faixa "Faturada em"): ISS no dia de Salvador, PIS/COFINS no dia 25 e IRPJ/CSLL no último dia útil dos 3 meses do trimestre seguinte. A 2ª nota em diante nasce sem mês. Sem CNPJ nenhum: o título do Faturar substitui a previsão.
- **Internacional:** IR (int. taxes) e IOF em linhas próprias, com data à mão. Alíquota fora dos 19,53: a diferença sai do ISS.
- **Dado:** `jobs_previsao_impostos.tributo`, `cota`, `nota` e `mes_faturamento` (migration `20261215950001`, aplicada ainda como "314"; a `20261215950002` só troca o número nos comentários). Jobs antigos continuam com as linhas como estavam; **Refazer pelas notas** as destrincha.
- **Fluxo de caixa:** "Recolhimento de impostos · ISS · <job>", "… · IRPJ 1/3 · …".
- **Conferido no Sandbox:** TES-1004/26 refeito e salvo (tributos, cotas e mês voltaram do banco; fluxo do job com IRPJ + CSLL de jan a mar/2027) e TES-1036/26 (internacional e 2ª nota sem mês), sem salvar.

⚠️ **A Home do Financeiro e do administrador (2026-12-16), decisão 320.** Pendências com valor,
caixa, faturamento, próximos dias e atalhos (`app/(app)/home/_financeiro/`). Atrasos, saldo previsto
e previsto do mês saem do Resumo da Central (315), que ganhou `quantidadeEmAtraso` e `mes`. Origem
nova em Títulos a Pagar ou a Receber entra em `_resumo/carregar.ts` e vale para as duas telas. O
administrador vê a mesma tela com mais dois cards: jobs pendentes de envio para faturamento e
orçamentos parados.

⚠️ **A Data de vencimento em Títulos a Pagar (2026-12-16), decisão 321.** Coluna nova à esquerda da
Data prevista, com o "venceu há X dias" nela. O lápis fica ao lado da data prevista, e o "Reverter",
escrito embaixo. Na `PlanilhaDeTitulos`, é a prop `colunaVencimento` (com `aoReverter`); só Contas a
Pagar a liga. Coluna nova nessa grade pede conferir a Descrição: ela é a que absorve a largura.

⚠️ **Várias NFs por linha da folha (2026-12-16), decisão 322.** A aba People aceita vários arquivos por
linha. A revisão lê todos, e a aprovação registra cada NF com a sua retenção por
`registrar_nfs_e_retencoes_da_folha`; com um arquivo só, continua a da 311. O título guarda a soma, como
alíquota de 8 casas, e a retenção de cada nota fica em `contas_avulsas_anexos.nf_retencoes`: a Apuração
divide a baixa por ela (`lib/fiscal/retencao-por-nota.ts`). Quem criar outro caminho que retenha por nota
precisa preencher essa coluna, senão a baixa vai inteira para a primeira nota. Linha com mais de um
arquivo, ou com o CNPJ do emissor não lido, não entra no lote.

⚠️ **Datas previstas pela planilha, em lote (2026-12-16).** 30 títulos a pagar ficaram com a data
prevista da planilha do financeiro pela migration `20261216700001`, com uma auditoria
`titulo_pagar.data_repactuada` por título (`via: migration`). Foi por migration porque cada data salva
pelo lápis relê o Contas a Pagar inteiro: com 12 seguidas, a página quebrou e o banco reiniciou às
18h48 (coincidência forte, causa não provada; a pressão de memória é a da decisão 278). Mudar muitas
datas de uma vez pede um lote que releia a tela uma vez só; ainda não existe.

⚠️ **O resgate do BB que entrou duas vezes e o FITID do BB (2026-12-16), decisão 198 revista.** O
OFX da BB California de 16/12 trouxe de novo o resgate do Rende Fácil de 03/12 (R$ 100.000,00), com
o histórico "BB RENDE FÁCIL - RENDE FACIL" no lugar de "BB RENDE FÁCIL": o FITID era o mesmo, mas a
digital (que tem o histórico) não o reconheceu. A regra conciliou a cópia como a TR-00156, repetindo
a TR-00141, e a conta passou a mostrar −R$ 100.000,00 de diferença em todos os dias desde o início
(o saldo do banco dos dias se calcula para trás a partir do saldo do último arquivo). Corrigido com o
OK do Tiago pela migration `20261216900001_bb_resgate_de_0312_duplicado.sql` (TR-00156 desfeita como
o "Desfazer" da tela, linha repetida apagada, os dois passos na auditoria com `via: migration`). Até
04/12 a BB California e o Rende Fácil voltaram a bater em zero. Para não repetir, a importação do BB
reconhece a linha com o mesmo dia, valor e FITID (`mesmoFitid`), e o aviso da linha reconhecida
deixou de falar só do Santander. Conferido no Sandbox, na conta "BB Teste".

⚠️ **As duas linhas repetidas de outubro do BB (2026-12-17), decisão 198.** As cópias de −R$ 36.755,00
(23/10) e R$ 300.000,00 (26/10), que o extrato de 06/11 trouxe com outro texto e o mesmo FITID e que
estavam só ignoradas desde então, foram apagadas com o OK do Tiago pela migration
`20261217100001_bb_linhas_repetidas_de_outubro.sql` (travas: ignorada, sem conciliação, sem nada
ligado, original conciliada; `extrato.linha_repetida_apagada` na auditoria). A BB California ficou com
142 linhas e nenhum FITID repetido; os saldos dos dias e do Rende Fácil ficaram iguais aos de antes.

⚠️ **As duas transferências de R$ 180,00 no sentido errado (2026-12-22).** Em 16/12, o resgate de
R$ 180,00 do Rende Fácil de 04/12 foi lançado à mão duas vezes ao contrário (BB California → Rende
Fácil): a TR-00153, a transferir, e a TR-00154, com baixa e sem linha do banco. A certa é a TR-00155,
criada pela regra. Com o OK do Tiago, a migration
`20261222900001_bb_transferencias_de_180_no_sentido_errado.sql` cancelou a baixa da TR-00154 e excluiu
as duas, como a tela faria (auditoria com `via: migration`); a BB California subiu R$ 180,00 e o Rende
Fácil desceu R$ 180,00. Aplicação e resgate se conciliam pela regra do extrato, nunca à mão.
No mesmo dia, o PIX de R$ 500.000,00 de 15/12, do BB para a Santander, virou a TR-00174, ligada às duas
linhas do banco (`20261222900002_pix_500_mil_bb_para_santander_1512.sql`, pelas funções da tela).
A TR-00074 (R$ 1.000.000,00, 03/11, BB → Santander), parada "a transferir", foi excluída com o OK do
Tiago (`20261222900003_exclui_tr_00074_repetida.sql`): o PIX dela já estava conciliado nas duas contas
pelo histórico, e a baixa o repetiria.
A previsão do Visa de 07/12 (Cartao 0386) foi de R$ 49.912,74 para R$ 43.912,74, o valor do banco e da
planilha atual (`20261222900004_previsao_do_visa_0712_no_valor_certo.sql`), e a linha foi conciliada pela
tela. A BB California + Rende Fácil bate com o banco até 15/12.
A NF 6125 (R$ 18.485,82) teve a baixa em 22/09 pela tela, antes do início da conta (decisão 270), e foi
ligada às 4 linhas da planilha (`20261222900007_baixa_da_nf_6125_ligada_a_planilha.sql`). O pagamento
repetido de 23/09, devolvido em 17/11, segue só no histórico.

⚠️ **Transferência e mútuo no lançamento avulso a pagar (2026-12-17), decisão 324.** O pop-up de
criação do avulso a pagar ganhou os cartões "Pagamento avulso", "Transferência entre contas" e "Mútuo
entre empresas" (Títulos a Pagar, menu Novo lançamento e linha de saída da Conciliação; no cartão de
crédito, não). Pela linha de saída, a transferência nasce com a conta, a data e o valor da linha e entra
nela já escolhida (como o avulso da 286); o mútuo usa o modo "linha" do formulário de mútuo e concilia
na hora. Entre CNPJs diferentes, a transferência oferece "Lançar como mútuo", e o mútuo no mesmo CNPJ
oferece "Lançar como transferência". Sem migration: as funções do banco são as do Recebimento avulso e
dos Mútuos. Código em `contas-a-pagar/transferencia-e-mutuo-no-avulso.tsx`.

## ⚠️ Nota de 2026-12-17 — envio de save em lote na faixa Saves (decisão 325)

- **Uma linha por envio:** os pedidos que a produção mandou juntos (mesmo
  `lote_id`) aparecem como "Envio de N linhas", com o valor somado. O pop-up
  "Aprovar save" lista as linhas do envio.
- **Aprova-se ou recusa-se o envio inteiro:** a aprovação é a revisão da
  abertura de sempre (`decidir_lote_save`, com os espelhos contando todos os
  pedidos do envio); a recusa volta todas as linhas, com uma justificativa
  só. Na planilha do job no financeiro, as linhas do envio vêm destacadas.
- Na Comunicação do job, a recusa de um envio é um cartão só.

⚠️ **O título que fecha no centavo, o CNPJ pela raiz e a previsão que rola com o banco (2026-12-17),
decisão 326.** O caso da NF 6446: a TED de 11/12 não achava o título, porque a previsão tinha rolado
para 21/12 sem olhar o banco e o motor comparava o CNPJ inteiro (matriz × filial). Mudou:
(1) no "Adicionar lançamento" da Conciliação automática, o título que fecha a linha no centavo
aparece sempre em "Fecha a conta", mesmo fora dos ± 7 dias; (2) "inadimplente" (a receber) e
"vencido" (a pagar) no lugar de "em aberto" quando o título já estava vencido na data do banco, com a
data ainda a da previsão e o vencimento, o atraso e a distância por extenso na dica preguiçosa
(`TxtPassivo`, caso 17 de docs/PERFORMANCE.md); (3) o motor compara o CNPJ pela raiz, lê o CNPJ
alfanumérico com dígito verificador e ganhou o passo 6, a sugestão média do título de outra data com
o valor exato e o CNPJ da mesma empresa; (4) a rotina diária só rola a previsão com o dia dela sem
pendência no banco, e agora também no a pagar (parcelas de PP e de desembolso, avulsos), pela
migration `20261217600001`. Ficaram fora da rolagem, até o Tiago decidir, as 76 ocorrências de
recorrência vencidas em dias já conciliados. Rolagem conferida no Sandbox
(`rolar_previsoes_vencidas(tenant)`): as três PPs de 08/10 foram para 17/12 e a de 20/11, com o dia
ainda pendente, ficou.

⚠️ **A previsão de impostos da abertura, revista (2026-12-17), decisão 318.** Toda nota nasce sem
mês e sem datas, também a do mensal. O calendário de cada tributo só aceita os dias de vencimento
(ISS: dia de qualquer CNPJ ativo do cadastro fiscal), e a data do ISS, do PIS ou da COFINS diz o mês
e preenche o resto. O % é sobre o valor da nota (cada nota soma 19,53%). Com várias notas, a faixa de
cada uma recolhe as linhas dela (`CabecalhoDaNota` em `impostos-por-tributo-ui.tsx`). Os dias do ISS
saem de `issPossiveis` (`calendario-fiscal-da-abertura.ts`, todos os estabelecimentos ativos); CNPJ
novo no cadastro fiscal entra sozinho no calendário. Sem migration.

⚠️ **O extrato sem lacuna e sem linha repetida (2026-12-17), decisão 327.** Revê a 198 no
reconhecimento da linha já importada, depois do resgate do BB de 03/12 que entrou em dobro (+ R$ 100
mil). Tudo mora na RPC `importar_extrato` (migration `20261217800001`):
(1) o arquivo que traz dia depois do último dia completo da conta tem de começar até o próximo dia
útil bancário (seg–sex menos feriado nacional); senão é recusado, sem gravar nada, com o que falta e
de que dia baixar (aviso vermelho, `ChipDaLacuna`); reimportar o passado passa sempre;
(2) em cada dia e valor entra só o que o arquivo tem a mais que o sistema, e a linha com o histórico
reescrito pelo banco é reconhecida; isso substitui `reescritasPeloBanco` e `mesmoFitid`, que saíram
de `lib/conciliacao/ofx.ts`;
(3) o que o sistema tem a mais que o extrato completo só avisa (`ChipDasSobras`); não há botão de
apagar;
(4) o OFX sem movimento entra e cobre o dia;
(5) uma importação por vez em cada conta;
(6) a checagem "sem linha no banco" do fechamento vai do primeiro extrato ao último dia completo.
Em aberto: a primeira importação de conta nova e a rede do "dia que não fecha em zero". Conferido
pela tela no Sandbox (BB Teste).

⚠️ **Visões em Títulos a Pagar (2026-12-17), decisão 328.** Cada pessoa monta e salva a visão dela:
colunas e ordem, filtros (com Status e Origem), filtro do título das colunas, títulos por página e
lista ou cards. O seletor, o menu e os botões Colunas e Filtros ficam no topo da lista; o painel é um
drawer à direita. Seis visões do sistema moram no código; as da pessoa, em `visoes_grid` (só ela vê), e
a que abre primeiro, em `visoes_grid_padrao` (migration `20261217900001`).
- **Muda na tela:** a coluna Ação é fixa à direita; um rodapé com Selecionado, Total, Pago e Em aberto
  soma todos os filtrados, no lugar da linha de total (o item pago no cartão fica fora: a fatura já
  conta); e o "Vencendo em 7 dias" do resumo conta pelo vencimento, não mais pela data prevista.
- **O código:** `contas-a-pagar/visao/` (as regras em `modelo.ts`, com teste). Coluna nova é uma linha no
  catálogo; dado que só a visão mostra vai em `TituloRow.visao`, obrigatório em todas as origens.
- **Compartilhados:** `PlanilhaDeTitulos` (prop `visao`) e `useFiltrosDeColuna` (`controlado`) são opcionais;
  Conciliação › Títulos, Contas a Receber e Impostos a Pagar seguem como eram.
- O Exportar XLSX continua completo, e o resumo dele leva a visão e os filtros.

⚠️ **Data prevista em lote em Títulos a Pagar (2026-12-17), decisão 329.** A barra da seleção ganhou
"Alterar data": uma data só para todos os marcados, com a lista deles no pop-up e o aviso de quantos ficam
depois do vencimento. Cada título passa por `repactuarDataPagamento`, a mesma action do lápis (travas e
auditoria iguais), de 10 em 10 e com uma releitura no fim. Quem falha continua marcado e no pop-up, com o
motivo. Código em `contas-a-pagar/alterar-data-em-lote-dialog.tsx` e `actions-data-em-lote.ts`. Sem migration.

⚠️ **"Data de vencimento" no lançamento avulso (2026-12-17), decisão 331.** O campo "Data prevista de
pagamento" mudou de nome no formulário (criar e editar), nos detalhes do título e no histórico de mudanças,
para dizer o mesmo que a coluna de Títulos a Pagar. Só o rótulo: a coluna continua
`contas_avulsas.data_prevista_pagamento`, e a data prevista do lápis é `data_pagamento`. Sem migration.

⚠️ **O período da visão não se perde no botão de Status (2026-12-17), decisão 328.** Em "Atrasados",
clicar em Pagos, Todos ou Aguardando prestação apagava o filtro, e voltar para A pagar listava todos os
títulos em aberto. Agora ele fica suspenso (`periodoValendo`, em `visao/modelo.ts`) e volta junto.

⚠️ **O histórico dentro do cartão (2026-12-17), decisão 334.** Na aba Cartão, o cartão cadastrado
mostra as faturas da planilha do próprio final e dos finais que substituiu
(`cartoes_credito.finais_anteriores`, em Cadastros › Cartões de Crédito). A regra é pura, em
`lib/historico-cartoes/no-cartao.ts`; no mesmo mês, a fatura do sistema vence. A capa ganhou a
miniatura com a cor do banco e a bandeira (`components/financeiro/marca-do-cartao.tsx`) e separa
Ativos de Encerrados. A lista do histórico é uma só para a aba (`useHistoricoDosCartoes`). A soma
por fatura entra no `Promise.all` da página (uma linha por fatura, ~230). Nada disso entra na DRE,
no fluxo de caixa ou na conciliação.

⚠️ **"Devolver errata" na revisão da abertura (2026-12-17), decisão 333.** No resumo da errata, na fila, e no
rodapé da revisão: devolve a revisão inteira com motivo, sem limite de vezes. O job continua na fila com o selo
"Devolvida, aguardando Produção", e a errata que chega depois aparece como "Reenvio". Registrar a revisão com a
errata devolvida encerra a devolução. Pedido de save fica fora: tem a recusa própria (099). Regra em
`lib/calculos/devolucao-da-errata.ts`; a escrita é só pela função `devolver_errata_do_job`.

## ⚠️ Nota de 2026-12-20 — compra no cartão: parcelamento de volta e só pela fatura (decisão 285)

- **Parcelamento:** a compra no cartão em 2x ou mais voltou a funcionar. Estava quebrada desde 20/09 porque exigia a fatura, que desde a decisão 093 só existe depois da baixa. Cada parcela vence um mês depois da anterior, no dia de vencimento do cartão.
- **Só pela fatura:** o lançamento avulso ou a recorrência com cartão previsto só se paga pela fatura. A baixa no cartão continua e leva o item à fatura. O banco recusa a baixa por conta. A Conciliação automática não oferece essas compras para as linhas do banco. O "Lançar avulso" pela linha não oferece o cartão. A baixa em lote e a remessa respeitam a regra. Para pagar de outro jeito, troca-se a forma no lançamento.
- **Banco:** migration `20261220960001` (aplicada e conferida) e `20261212960001`, o cartão de teste do Sandbox.
- **Fica para depois:** PP e desembolso com cartão previsto, e a conciliação do cartão (previsões × fatura), pedida pelo Tiago como próximo passo.

## ⚠️ Nota de 2026-12-20 — juros e multa da baixa no Realizado do item (revisão da 307)

**14/12/2026, levado ao main em 20/12 (revisão da regra B da 307, aprovada pelo Tiago):** os juros e a multa da baixa
da PP entram no Realizado do item (desde a 309 são custo do job). Conta nova: PPs − desconto
− arredondamento + juros. A produção passa a ver os juros no pago da PP ("Sim, vê os juros").
Gatilho `trg_lancamento_juros_*` recalcula o item quando os juros nascem, somem, mudam ou são
reclassificados. Recalculados os 7 itens com juros (8 juros em 6 jobs, R$ 617,60); o Seguro do
AMB-1041/26 e o Catering do GOO-1011/26 passaram do orçado. Migration
`20261214950001_juros_da_baixa_no_realizado_do_item.sql`.

## ⚠️ Nota de 2026-12-20 — saldo informado pelo banco, na conta de aplicação sem extrato (decisão 336)

- **Onde:** Conciliação, na conta de aplicação sem OFX (ContaMax, Rende Fácil, XP). No lugar do "Nenhum extrato importado", a faixa mostra o último saldo informado, o do sistema no mesmo dia e a diferença, com o botão **"Informar saldo do banco"**.
- **O diálogo:** data, saldo do aplicativo do banco e comprovante (obrigatório). A diferença vira ajuste já conciliado na mão: positiva = Rendimento de aplicação (um por conta e mês); negativa = saída com o centro de custo escolhido. Acima de 2% do saldo, recusa e lista as linhas da planilha do financeiro sem lançamento no sistema. A opção ligada concilia na mão, junto, o que a conta tem "A conciliar" até a data.
- **Banco:** migration `20261220970001` (aplicada e conferida): tabela `saldos_informados` e as funções `previa_do_saldo_informado`, `informar_saldo_do_banco` e `saldo_informado_da_conta`.
- **Conferido no Sandbox** na conta "XP Teste": recusa acima do limite, rendimento com a transferência conciliada junto e ajuste de saída.

## ⚠️ Nota de 2026-12-21 — devolver a errata desfazendo e a trava do Novo faturamento (decisão 338)

- **Onde:** Abertura de Job, pop-up "Devolver errata": "Os números da errata" — continuam valendo (333) ou voltam ao que eram, com a prévia do que volta no job. Desfeita, o job vai para a faixa "Erratas devolvidas" até a correção (342) e a errata volta pronta para a Produção.
- **Novo faturamento:** `emitirFaturamento` recusa os jobs da nota com errata esperando revisão ou errata pronta parada (função `jobs_com_errata_ativa`, que responde pelo financeiro sem expor a pronta), como o envio do GP já fazia.
- **Banco:** migration `20261221880001` (aplicada e conferida): colunas em `jobs_erratas` e `jobs_erratas_devolucoes`; funções `desfazer_errata_do_job`, `tirar_devolucao_do_destaque`, `registrar_errata_substituindo_pronta`, `jobs_com_errata_ativa`; a 333 (`devolver_errata_do_job`) pula a errata desfeita.
- **Conferido no Sandbox** no TES-1012/26 (ver a decisão).

## ⚠️ Nota de 2026-12-21 — selo "Faturado parcialmente" na faixa Erratas (decisão 339)

- **Onde:** Abertura de Job, faixa Erratas da fila. O job cuja errata muda o faturamento e que já tem nota emitida
  abaixo do previsto (caso da 279) ganha o selo vermelho claro "Faturado parcialmente", com a dica de quanto já saiu
  em nota e para onde a errata leva o previsto.
- **Dados:** `listarFilaDeAbertura` lê as notas só dos jobs em revisão (`notasEmitidasDosJobs`, uma leitura);
  regra em `faturadoParcialmenteDaErrata`. Sem migration.

## ⚠️ Nota de 2026-12-21 — rendimento pela Conciliação da corrente (decisão 340)

- **Onde:** Conciliação automática da corrente com aplicação (Santander California, GoCrazy, BB): embaixo do "Saldo no fim do dia", o último saldo informado da aplicação e o botão **"Informar saldo"**, que abre o diálogo da 336 na data do dia.
- **O diálogo (também pela conta da aplicação):** empresa, regional, centro e subtipo preenchidos (California, TD, 10 · 001) e editáveis; com lançamento "A conciliar" na aplicação até a data, só o resumo e tudo travado (sai o "Conciliar também"); o aviso de 2% só ao clicar em Confirmar; textos curtos.
- **Banco:** migration `20261221890001` (aplicada e conferida): `informar_saldo_do_banco` recusa com pendência e aceita o centro no rendimento; `saldos_dos_dias_da_conta` traz a conta e o saldo informado da aplicação.

⚠️ **A empresa do cartão passou a ser obrigatória (2026-12-21).** Em Cadastros › Cartões de Crédito,
"Empresa do cartão" saiu de opcional: as policies de `cartoes_credito` só aceitam o cartão de uma
empresa a que a pessoa tem acesso, e o cartão sem empresa era recusado com erro de RLS, mesmo para o
administrador. A opção "Nenhuma em especial" saiu, e o cartão novo já vem com a primeira empresa da
lista (a principal). Continua só informativa: o cartão paga despesa de qualquer empresa.

## ⚠️ Nota de 2026-12-21 — Exportar XLSX e Data de vencimento em Títulos a Receber (decisão 341)

- **Onde:** Contas a Receber, aba Títulos a Receber. Coluna **Data de vencimento** à esquerda da prevista (como a 321), com o Status nos 120 px (`statusLargo`), e o botão **Exportar XLSX** ao lado do "Recebimento avulso", com o mesmo modal de Contas a Pagar.
- **O arquivo:** as linhas filtradas, todas as páginas, na ordem da tela; 46 colunas; a transferência entre contas fica fora dos totais, como no rodapé; o "Total do saldo a receber" da aba "Sobre a exportação" é o Total da tela.
- **Arquivos novos:** `lib/financeiro/exportar-xlsx.ts` (motor comum), `components/financeiro/exportar-xlsx-dialog.tsx` (o modal, que saiu de `contas-a-pagar/`), `contas-a-receber/_exportar-contas-a-receber-xlsx.ts` e `contas-a-receber/actions-exportar-xlsx.ts` (só leitura).
- **Mudanças em arquivos que já existiam:** `contas-a-receber/titulos-list.tsx`; `contas-a-pagar/_exportar-contas-a-pagar-xlsx.ts` e `titulos-pagar-list.tsx` (helpers e modal do lugar comum, sem mudar o arquivo); `planilha-de-titulos/planilha.tsx` e `colunas.ts` (`statusLargo`); `lib/auth/audit.ts` (`contas_receber.exportada_xlsx`).
- **Sem migration.** Conferido no Sandbox (ver a decisão).

⚠️ **O "Registrar" da transferência cabe na coluna Ação (2026-12-21).** Na planilha de títulos (Contas a Receber e Conciliação › Títulos), o botão "Registrar" e o ⓘ somavam 122 px numa coluna de 120 e cortavam o ⓘ. O botão da transferência passou a ter 6 px de folga lateral, no lugar de 8 px; o "Baixar" e a distância até o ⓘ não mudaram. Conferido no Sandbox: 120 de 120 px, nenhuma célula estoura.

⚠️ **As erratas devolvidas numa faixa própria (2026-12-21), decisão 342.** Na fila da Abertura de Job, a faixa
"Erratas devolvidas, aguardando Produção" fica logo abaixo de "Erratas": a com números mantidos (333, selo "Números
mantidos", ainda dá para revisar) e a desfeita (338, selo "Números desfeitos", botão "Ver job"). A desfeita voltou a
entrar na fila, até a correção: `listarFilaDeAbertura` a busca por `devolucoesDesfeitasPendentes`. Com dois selos na
linha, o segundo fica só com o ícone. Sem migration.

## ⚠️ Nota de 2026-12-21 — Carteira Flash por carga (decisão 344)

- **Estado:** no ar, com o aval do Tiago. Migration aplicada e conferida (coluna, RLS, policy, grants só para `authenticated`, índices, triggers, funções). Conferido no Sandbox: conta "Carteira Flash Teste" cadastrada pela tela; carga TR-00003 de R$ 150 pagando uma avulsa de R$ 100,40 (sobra R$ 49,60); verba de transporte PP-00968 de R$ 30 paga pela sobra (fica R$ 19,60); trava da baixa em lote quando a sobra não cobre; data futura bloqueada; no Santander só a transferência de R$ 150 a conciliar; na Carteira entradas 150, saídas 130,40, saldo 19,60; o GP não vê o Contas a Pagar.
- **Modelo:** o Flash é uma conta (`contas_bancarias.controla_por_carga`, marcada em Cadastros › Contas bancárias, só em conta corrente). A carga é uma transferência banco → Flash (fora do DRE, conciliada no banco contra o PIX). Cada verba de PP ou avulso pago pelo Flash é uma baixa na conta Flash ligada à carga (`carteira_alocacoes`); a soma das baixas de uma carga não passa do valor dela (sobra = carga − baixas vivas).
- **Banco (migration `20261221970001`):** coluna, tabela de ligação com RLS, trava da soma, trava diferida em `lancamentos_financeiros` (baixa na conta Flash sem carga é recusada, também imposto e fatura de cartão), view `vw_cargas_da_carteira`, funções `carteira_baixar` e `carregar_no_flash` (data do PIX hoje ou passada; uma empresa por carga).
- **Telas:** Contas a Pagar › Títulos a Pagar ganha "Carregar no Flash" (na barra da seleção e pela Carteira) e o botão "Carteira Flash" ao lado do Exportar XLSX, que só aparecem com uma conta marcada. Na baixa em lote, a conta Flash pede "Carga do Flash" e grava por `darBaixaNaCarteira` (sem mudar `actions-baixa-em-lote.ts`).
- **Arquivos novos:** `lib/financeiro/carteira-flash.ts` (+ teste), `contas-a-pagar/actions-carga-flash.ts`, `carga-flash-dialog.tsx`, `carteira-flash-dialog.tsx`. **Mudanças:** `titulos-pagar-list.tsx`, `components/financeiro/baixa-em-lote.tsx`, cadastro de contas (`conta-bancaria-drawer.tsx`, `actions.ts`, `lib/validations/contas-bancarias.ts`), `lib/types.ts` (`ContaBancaria.controla_por_carga`), `lib/auth/audit.ts`, `fiscal/impostos/aba-impostos.tsx` (conta com a marca em `false`).
- **Subtipo (decisão 251):** a PP nasce sem subtipo; as ações do Flash completam com o único subtipo ativo do tipo (`lib/financeiro/subtipo-unico.ts`) e, quando o tipo tem mais de um, o pop-up pede o "Centro de custo dos pagamentos", como a baixa em lote.
- **Fica para depois:** o "Baixar" da linha abre a baixa em lote e já pede a carga; outros caminhos de baixa na conta Flash (pela Conciliação, por exemplo) são recusados pelo banco sem carga. Fase 3, a importação do extrato do Flash na conta Flash, depende de uma amostra real do arquivo.

## ⚠️ Nota de 2026-12-22 — "Juntos fecham a conta" só com o que está livre e soma exata (revisão da decisão 302)

Dois defeitos vistos na tela real (Santander, 09/12) e corrigidos:

- a combinação oferecia lançamento já escolhido em outra linha e, usada, o
  tirava de lá sem a confirmação de mover;
- a combinação com até R$ 1,00 de diferença vinha acima do lançamento que
  fecha exato, e não havia ajuste que a fechasse (o arredondamento da 307 é
  de um título só).

**Arquivos:** `juntos-fecham.ts` (com teste novo, `juntos-fecham.test.ts`) e
`dia-a-dia-tabela.tsx`. Sem migration.

**Conferido no Sandbox** (conta "Teste", 02/12, duas linhas de R$ 50,00): a
combinação aparece, "Usar os 2" fecha a primeira linha, na segunda ela some e
os dois mostram "Já na linha"; conciliada com um clique e desfeita. Os avulsos
AV-00036 e AV-00037 (R$ 20 + R$ 30) ficaram em aberto lá, para testes futuros.

⚠️ **Desfazer baixa em lote (2026-12-22), decisão 348.** Em Títulos a Pagar e em Títulos a Receber, os
títulos já baixados ganham caixa, e a barra da seleção mostra "Desfazer baixa em N". O pop-up lista cada
baixa (o título pago em partes perde todas), avisa quantas linhas do banco voltam a pendente na
Conciliação e pede um motivo só. A baixa num período fechado fica de fora; cartão, fatura,
transferência e rendimento seguem pelo olho. Cada baixa passa pelo `cancelarBaixa` de sempre
(`actions-desfazer-baixa-em-lote.ts`). O lote é só de baixados ou só de em aberto. Sem migration.

## ⚠️ Nota de 2026-12-23 — arredondamento com dois ou mais títulos na linha (decisão 307, entrega 4)

A linha do banco que paga (ou recebe) vários títulos com diferença de centavos passa a
conciliar pelo "✓ Arredondamento", como a de um título. O limite de R$ 2,00 é do total da
linha; a diferença inteira entra no título de **maior valor** (no empate, o **último**) e os
outros baixam cheios. Mesma origem em todos (a trava do lote), pagamento e recebimento, a mais
e a menos, mesmo "Desfazer".

**Arquivos:** `lib/financeiro/diferenca-na-baixa.ts` (`repartirArredondamento`, com teste),
`actions-dia-a-dia.ts` (`arredondarEConciliar` aceita N itens) e `dia-a-dia-tabela.tsx`.
**Migration:** `20261223100001_arredondamento_em_varios_titulos.sql`
(`arredondar_baixas_e_conciliar`, função nova; a de um título fica no banco).

**Conferido no Sandbox** (Conta Teste 253, 11/11, extrato retirado no fim): dois avulsos a
menos, duas PPs a mais, dois aluguéis iguais (empate), duas NFs a receber a mais e um título só.
Detalhe na decisão 307.

⚠️ A nota de 22/12 acima diz que "o arredondamento da 307 é de um título só": deixou de valer.
O "Juntos fecham a conta" segue sugerindo só a soma exata.

⚠️ **Ocultar os valores (2026-12-23), decisão 350.** A Home do Financeiro e do administrador e a
Central Financeira ganharam o botão "Mostrar valores" / "Ocultar valores". Os valores em R$ começam
ocultos quando o sistema é aberto; a escolha vale para as três telas na mesma aba. Valor novo em R$
nessas telas passa por `<Valor texto={...} />` (`components/valores-ocultos.tsx`).

⚠️ **Resumo da Central: Receber em cima, Pagar embaixo (2026-12-23).** Os dois quadros do dia trocaram de lugar, a pedido do Gustavo (decisão 315). Nada mais mudou.

⚠️ **A Base Completa em Contas a Pagar (2026-12-23), decisão 355.** Aba nova depois de Cartão: todos os
lançamentos a pagar, de todos os status e de todo o histórico, uma linha por parcela, só para consultar e
exportar. Entram as PPs e os desembolsos em avaliação, rejeitados e cancelados (`montarPedidosForaDoTitulo`);
fica de fora só a PP ainda no job. A aba busca os dados só quando é aberta (`actions-base-completa.ts`): a
página não ficou mais pesada. As visões da 328 viraram por tela (`TELA_TITULOS`, `TELA_BASE` em
`visao/modelo.ts`), e as da Base ficam em `visoes_grid` com `tela = base_completa` (migration
`20261223980001`). `PlanilhaDeTitulos` ganhou `somenteLeitura` e `visao.soConsulta`; sem eles, nada muda.

## ⚠️ Nota de 2026-12-23 — "Baixar" e "Cancelar a baixa" na Movimentação (decisão 356)

A Movimentação da conta ganhou a baixa e o cancelamento na própria linha, sem sair da tela:

- **"Baixar"** no previsto e no atrasado: abre a mesma baixa da aba Títulos (a pagar, a receber ou transferência), com a conta da tela já escolhida. A linha vira "A conciliar" na data do pagamento.
- **"Cancelar a baixa" (↶)** no "a conciliar": pede o motivo e usa o `cancelarBaixa` de sempre; o título volta a Previsto ou Atrasado. Só aparece onde as outras telas já cancelam (título a receber, avulsa, PP, desembolso, devolução de verba, fatura, transferência). O conciliado (na mão ou pelo extrato) se desfaz antes.

**Arquivos novos:** `baixa-da-linha.tsx` e `cancelamento-da-linha.ts` (com teste) em `app/(app)/financeiro/conciliacao/`.
**Mudanças:** `actions-movimentacao.ts` (`lerBaixaDaLinha`, `cancelarBaixaDaLinha`), `movimentacao-dados.ts` e `movimentacao-tipos.ts` (o campo `cancelavel`), `movimentacao.tsx` (os botões; coluna de ação de 84 para 140 px). Sem migration.

**Atenção ao desempenho:** o "Baixar" lê pela função da aba Títulos (`carregarTitulosDaConciliacao`), a leitura pesada dela, só no clique. No Sandbox abre em cerca de 1 s; na produção deve ser mais lento. Ler só o título pedido mexe no arquivo da aba Títulos, da frente do Tiago: fica para combinar.

⚠️ **Movimentação: o lápis abre um pop-up e o selo diz só "Conciliado" (2026-12-23), decisão 356.** O lápis da avulsa e do desembolso não leva mais a outra tela: abre o documento num pop-up por cima da Movimentação (`documento-da-linha.tsx`), com o desenho do título da aba Recorrências ou a tela do desembolso. O "na mão" saiu do selo "Conciliado" (por ora toda conciliação é na mão); quem e quando ficam na dica do selo. A nota acima, que diz que o lápis "abre" a tela de edição, deixou de valer.

⚠️ **Movimentação: o lápis abre direto a edição (2026-12-23), decisão 356.** A nota acima, do lápis em pop-up, deixou de valer: o lápis da avulsa prevista abre direto a gaveta do "Editar" (`ContaAvulsaDrawer`), sem tela no meio. Título de folha e de baixa parcial avisam por que não se editam; a linha realizada mostra o ⓘ; o desembolso previsto tem o olho "Ver o desembolso".

⚠️ **A Base Completa em partes (2026-12-23), decisão 355.** Em uma resposta só, a base da Agência California
(3.831 lançamentos, 7,6 MB) passava do limite de 4,5 MB da Vercel, e a página quebrava ao abrir a aba. Agora
`dados-da-base.ts` lê em partes (avulsos de 500, PPs de 300, o resto numa só), e a tela pede de 4 em 4. A
maior parte tem 1 MB. A ação `carregarBaseCompleta` virou `carregarParteDaBase`.

⚠️ **People: filtro por competência e por valor (2026-12-23), decisão 357.** Na aba People de Contas a Pagar, Competência e Valor ganharam o funil no título da coluna (`useFiltrosDeColuna`, controlado, sem guardar no navegador): Competência em lista de meses, Valor em faixa de / até. A seta de ordem do Valor saiu (ordena pelo funil); a ordem do funil e a do Colaborador se desligam uma à outra.

## ⚠️ Nota de 2026-12-23 — Conferência da conta sem extrato (decisão 358)

Na Movimentação da conta corrente, a faixa do topo passou a ser a **conferência**: o saldo do banco informado num dia (com comprovante), o saldo do sistema no mesmo dia, a diferença e quanto falta conciliar, com **"Informar saldo do banco"** e **"Fechar até dd/mm"**. As outras abas seguem com a faixa do extrato.

- **Sem ajuste automático** na conta corrente: a diferença fica registrada e só impede o fechamento. A conta de aplicação segue com o ajuste de até 2% (decisão 336).
- **O saldo se informa a qualquer momento**, mesmo com lançamento a conciliar e com extrato importado.
- **Fecha** até o dia mais recente em que o saldo bate ao centavo e nada está a conciliar; as linhas do extrato pendentes não impedem. O registro e o "Reabrir" são os do fechamento de sempre (decisão 205).

**Arquivos novos:** `conferencia-da-conta.tsx`, `conferencia-dados.ts` (com teste) e `actions-conferencia.ts` em `app/(app)/financeiro/conciliacao/`. **Mudança:** `page.tsx` (a faixa na aba Movimentação).
**Migrations:** `20261223990001_conferencia_da_conta_sem_extrato.sql` (`informar_saldo_da_conta`, `conferencia_da_conta`, `fechar_conciliacao_pelo_saldo`, `_a_conciliar_ate`) e `20261223990002_conferencia_dia_que_fecha.sql`. Nenhuma função existente mudou.

## ⚠️ Nota de 2026-12-27 — Vários CNPJs por cliente (decisão 362)

Filial e subsidiária são o mesmo cliente. O cadastro ganhou "+ Adicionar CNPJ" (tabela `cliente_cnpjs`), e quem fatura escolhe o CNPJ do tomador entre os do cliente, no Faturar e na nota sem job (`components/clientes/cnpj-da-nota.tsx`). A nota nasce com o mesmo CNPJ de antes, e o job segue vinculado ao cliente, sem guardar CNPJ. Cliente de um CNPJ só não vê diferença. No "Já usados" da nota avulsa ficam só os que não estão no cadastro. Migration `20261227400001_cnpjs_do_cliente.sql`.

## ⚠️ Nota de 2026-12-28 — selo "Planilha importada" na Abertura de Job (decisão 363)

- **Onde:** fila (faixas de erratas) e resumo da errata. Marca a errata feita com "Importar planilha" na edição do job. Só aviso.
- **Mudou junto:** o selo "Faturado parcialmente" (339) passou de vermelho a laranja.
- **Dados:** `jobs_erratas.com_importacao`, já gravada desde a 363; entra na leitura que a fila já fazia. Sem migration.

## ⚠️ Nota de 2026-12-28 — as avulsas do Contas a Pagar sem o corte de 1.000 (amplia a decisão 255)

- **O erro:** a lista de avulsas do Contas a Pagar (avulso, recorrência e folha) era lida de uma vez, da data prevista mais antiga para a mais nova. Com 1.352 avulsas na Agência California, a leitura parava na milésima, de 23/12/2026, e os 344 títulos de 2027 (a folha de 03/01 e 05/01 inclusive) sumiam de Títulos a Pagar sem aviso. O Financeiro aprovava a folha e não achava o título.
- **A correção:** a leitura passou a ser página a página (`todasAsLinhas`, mesma ordem de antes, com `id` no fim para desempatar). Nada mais mudou na tela.
- **Fica de olho:** a aba Títulos da Conciliação lê só as avulsas não baixadas (592 hoje), ainda abaixo do limite, e não foi mexida.
## ⚠️ Nota de 2026-12-23 — aprovar a PP com condição negociada, parcela a parcela (decisão 364)

- **O que mudou:** a PP com condição negociada com o fornecedor chega com o selo "negociada" (cinza) embaixo do
  prazo original na lista de PPs; no dossiê, o selo "condição negociada", a marca do dia não útil em cada
  parcela e o quadro com a justificativa e o comprovante. No pop-up "Aprovar", a data única dá lugar à lista
  das parcelas: só a que cai em dia não útil pede a data de pagamento (dia útil, entre a anterior e a
  seguinte); as outras ficam nas datas negociadas. Aprovar chama `aprovar_pp_negociada` com uma data por
  parcela.
- **Corrige o que está escrito acima:** "a data escolhida desloca todas as parcelas pelo mesmo número de
  dias" (`aprovar_pp_com_data`) continua valendo para a PP de sempre; a negociada é recusada por ela,
  inclusive na aprovação em lote (decisão 313).
- **Arquivos:** `contas-a-pagar/datas-negociadas.tsx`, `aprovar-pp-dialog.tsx`, `actions-titulos.ts`
  (`datas_das_parcelas`), `pp-tela.tsx`, `pp-dossie.tsx`, `pedidos-compra-list.tsx`, `dados-dos-titulos.ts`.

## ⚠️ Nota de 2026-12-29 — rejeição da PP-02277 desfeita por migration (exceção)

- **O que mudou:** a PP-02277 (R$ 6.200,00, job AMB-1046/26), rejeitada sem querer em 14/12, voltou para
  "Em avaliação" para o financeiro aprovar e dar a baixa. Migration `20261229100001_pp_02277_rejeicao_desfeita`:
  o inverso exato da `rejeitarPedidoCompraFinanceiro` (`status`, `rejeitada_em`, `rejeitada_por` e
  `motivo_rejeicao`), só nessa PP. A rejeição continua na linha do tempo; a volta aparece como "Rejeição desfeita", com o motivo
  (era "Reenviada ao financeiro" até a `20261229100004`), e há o evento de auditoria
  `pedido_compra.rejeicao_desfeita`. Realizado sem mudança.
- **Segundo caso, no mesmo dia:** PP-02481 (R$ 1.200,00, job AMB-1042/26, rejeitada em 15/12 com "PP e NF não
  batem"), pela `20261229100002_pp_02481_rejeicao_desfeita`, no mesmo molde, com uma trava a mais: recusa se a
  PP já tiver reemissão em `pedidos_compra_a_emitir`.
- **Depois:** o próprio financeiro desfaz a rejeição pela tela da PP (decisão 365, nota abaixo).

## ⚠️ Nota de 2026-12-29 — "Desfazer rejeição" da PP no Contas a Pagar (decisão 365)

- **O que mudou:** na tela da PP rejeitada, o financeiro (ou o admin) tem o botão "Desfazer rejeição" no rodapé,
  com motivo obrigatório (10 a 500 caracteres). A PP volta para "Em avaliação" e a tela continua aberta, com
  "Rejeitar" e "Seguir para a aprovação". Vale para a rejeitada na avaliação e para a reprovada depois de aprovada.
  Depois que a produção reemite (o que cancela a rejeitada), o botão some.
- **Histórico:** evento novo `rejeicao_desfeita` ("Rejeição desfeita"; na linha do tempo da produção, "Rejeição
  desfeita pelo financeiro"), com o motivo. As PP-02277 e PP-02481 passaram de "Reenviada ao financeiro" para ele
  (`20261229100004`).
- **Corrige o que está escrito acima:** "não há tela que desfaça rejeição de PP" deixou de valer.
- **Também mudou:** a lista de PPs do Contas a Pagar passa à tela a versão recarregada da PP aberta, e não mais a
  cópia guardada no clique. Antes, uma ação que deixava a tela aberta continuava mostrando o estado antigo.
- **Banco:** `desfazer_rejeicao_pp(p_pp_id, p_motivo)` (`20261229100003`), `security definer`, EXECUTE só para
  `authenticated`.
- **Arquivos:** `contas-a-pagar/actions-desfazer-rejeicao.ts` (novo), `pp-tela.tsx`, `pedidos-compra-list.tsx`,
  `jobs/[jobId]/pps/ver-pp-drawer.tsx`, `lib/data/eventos-da-pp.ts`, `lib/types.ts`, `lib/auth/audit.ts`.
- **Conferido no Sandbox** (PP-00989, job TES-1048/26): rejeitada e desfeita duas vezes pela tela como admin; a
  tela passa para "Em avaliação" e o histórico mostra as duas rejeições e os dois "Rejeição desfeita". Como GP, a
  linha do tempo do job mostra os mesmos passos, sem botão. A PP ficou em avaliação, como estava.

⚠️ **74 pagamentos da ContaMax passam para a California Santander (2026-12-29).** As baixas de 22 a 28/12
lançadas em 29/12 na "Santander ContaMax California" (72 de PP, 1 avulsa e 1 de juros, R$ 326.483,48) foram
para a corrente, confirmado pelo Gustavo: nenhum pagamento sai da aplicação automática (decisão 249). Mudou só
a conta. É o mesmo engano de 08/12 (migration `20261214301001`); a decisão 367 tira a ContaMax da baixa.
**Migration:** `20261229110001_baixas_de_22_a_28_12_na_conta_certa.sql`. **A conferir:** cinco pagamentos de
22/12 (R$ 16.900,00) podem estar também na planilha antiga ligada ao banco, contando duas vezes no saldo.

## ⚠️ Nota de 2026-12-29 — quem aprovou a condição negociada (decisão 366)

- **O que mudou:** a PP com condição negociada pode passar por Aprovações antes de gerar (regra ligada em Aprovações ›
  Configurações). A tela da PP no Contas a Pagar mostra, no quadro da condição, "Aprovada em Aprovações por … ·
  data", e o histórico ganha o evento "Condição negociada aprovada em Aprovações" (`condicao_aprovada`). A aprovação
  do financeiro não muda: ele aprova o pagamento e ajusta só a parcela em dia não útil.
- **Arquivos:** `contas-a-pagar/pp-dossie.tsx`, `lib/data/eventos-da-pp.ts`, `lib/types.ts` (`PPEventoTipo`).

⚠️ **A aplicação automática sai da lista de contas da baixa (2026-12-29), decisão 367.** ContaMax e Rende
Fácil (conta com `conta_corrente_id`) não aparecem mais na baixa a pagar, a receber, em lote, da guia, da
avulsa e no recebimento antes da NF; aberta de dentro da aplicação, a baixa vem com a corrente. O rendimento
continua na própria aplicação. A regra mora em `lib/financeiro/contas-da-baixa.ts`: lista nova de contas de
baixa passa por ela. A trava é só da tela; no banco, fica para combinar.

⚠️ **Movimentação: sistema e banco separados (2026-12-29), decisão 368.** Na conta corrente, os saldos
saíram do topo para um pé fixo com os selos Sistema e Banco, e "Mais informações" explica a conta e a
diferença. A tabela mostra os números sem "R$" e o saldo de cada dia. O título em aberto diz "conta
sugerida" ou "conta escolhida", e a troca é ali. Sem migration e sem mudança de regra. A sugestão
por empresa veio na decisão 369.

⚠️ **Conta por empresa e a Conciliação sem as outras abas (2026-12-29), decisão 369.** Em Cadastros do
financeiro › Contas por empresa se escolhe por onde cada empresa paga e recebe. Vale para o que vence do dia
da mudança em diante (`movimentacao_contas_da_empresa`, uma linha por vigência). A conta abre direto na
Movimentação, com o "Novo lançamento" nela. Extrato, Títulos e Conciliação automática ficaram ocultos, não
apagados: abrem pelo endereço, com `&aba=extrato`, `&aba=titulos` ou `&aba=banco`. A Remessa Santander está
na aba Títulos, também oculta. Link novo para a conta não leva `aba`: sem ela, é a Movimentação. (A Conciliação
automática voltou como "OFX" em 30/12/2026, decisão 375.)

⚠️ **A Conciliação em duas telas, e a corrente com a aplicação numa conta só (2026-12-29), decisão 370.** A
entrada é Contas (por empresa, com pendências, saldo do sistema, do banco e diferença), e "Conciliar" abre o OFX
(até 30/12/2026 abria a Movimentação, decisão 375). Os valores abrem ocultos. A corrente com aplicação automática (`conta_corrente_id`: ContaMax e
Rende Fácil) aparece somada, e o movimento entre as duas fica recolhido. "Informar saldo" pede os dois saldos:
se a soma bate ou sobra até 2%, o banco lança a transferência automática e o rendimento (ou o "Complemento do
rendimento", do segundo em diante no mês); acima disso só registra, e a conta não fecha. Fechar e reabrir valem
para as duas. Migration `20261229130001`, só funções. `hub.tsx`, `hub-tabela.tsx` e `hub-resumo.tsx` ficaram
sem uso. **A conferir em produção:** a soma da California Santander com a ContaMax está negativa no sistema.

⚠️ **O rendimento de outubro entra no saldo inicial do Rende Fácil (2026-12-29), DIV-079.** O BB Rende Fácil
California começa em 03/11 com R$ 595.999,84 (era R$ 595.978,67): faltavam os R$ 21,17 de rendimento de
31/10, que já contavam no DRE e não no saldo. A corrente não mudou. Migration
`20261229140001_rende_facil_rendimento_de_outubro_no_saldo_inicial.sql`, com o OK do Gustavo e do Tiago.

⚠️ **Recebimentos de 18 a 20/12 saem da BB California (2026-12-29).** A BB não teve movimento nesses dias; os
atrasados caíam nela pela conta padrão de recebimentos do grupo (decisão 299). A conta sugerida de 23 deles
(22 títulos e 1 avulso, R$ 1.162.185,65) passou para a California Santander, como o ⇄ da linha faz. Valor, datas e
saldo não mudaram. Migration `20261229150001_recebimentos_de_18_a_20_12_saem_da_bb.sql`, com o OK do Gustavo.

⚠️ **Trocar a conta prevista em lote (2026-12-29), decisão 371.** Na Movimentação, os lançamentos previstos e
atrasados têm caixa de seleção, e a barra escura leva todos para outra conta de uma vez, ou de volta à sugerida.
A seleção vale entre páginas e filtros da mesma conta. Troca todos ou nenhum, até 500, com auditoria de cada um.
Migration `20261229160001_trocar_conta_prevista_em_lote.sql`, só uma função. A barra se apoia na altura do pé
fixo pelo id `pe-da-conciliacao`: quem mexer no pé precisa manter o id.

⚠️ **Data prevista em lote na Movimentação (2026-12-29), decisão 372.** A barra da seleção ganhou "Alterar data":
uma data para todos os marcados, a pagar e a receber juntos. Cada um passa pela action do lápis dele
(`repactuarDataPagamento` ou `repactuarPrevisaoRecebimento`), com a auditoria de sempre. Desembolso, devolução de
verba e fatura de cartão não mudam e ficam na lista com o motivo. Sem migration.

⚠️ **Juros e multa na baixa por PIX e transferência (2026-12-30), decisão 373.** "+ Juros e multa" aparecia só no
boleto; agora aparece também no PIX e na transferência, em PP, avulso e recorrência. No cartão continua fora. A regra
mora em `lib/financeiro/juros-na-baixa.ts`, lida pela tela e pela action. Sem migration. Os juros seguem no centro do
título (decisão 309). **Em aberto:** como entram na DRE, que o Gustavo valida com o Tiago; e a correção de baixa pela
Conciliação, em que o banco ainda só transforma a diferença em juros no boleto (decisão 200).

⚠️ **Saldo inicial da Santander ContaMax California corrigido (2026-12-30).** A conta começa em 03/11 com
R$ 413.479,15 (era R$ 414.229,23, R$ 750,08 a menos), valor informado pelo Gustavo, com o acordo do Tiago. A corrente
continua começando em R$ 0,00. O valor antigo batia com a Fin de 01/12, e não há no sistema movimento de R$ 750,08 que
explique a diferença. Migration `20261230130001_contamax_saldo_inicial_corrigido.sql`.

⚠️ **Importar a planilha de movimentações (2026-12-30), decisão 374.** A Movimentação ganhou "Importar planilha": o
modelo do Excel sai com as listas do cadastro, e a prévia mostra se cada linha cria um lançamento já pago, transfere,
dá baixa num título em aberto ou já está lançada. Grava tudo ou nada, até 300 linhas por vez, já conciliado por
padrão. Título com imposto retido, desembolso e fatura continuam só pela tela. Só casa com título sugerido para a
conta aberta. Migration `20261230120001_importar_movimentacoes.sql`, só uma função.

⚠️ **O OFX é a tela principal de conciliar (2026-12-30), decisão 375.** A Conciliação automática voltou com o nome
"OFX", entre Contas e Movimentação, e é ela que abre pelo clique na conta e pelo "Conciliar". A Movimentação fica como
plano B, à mão. Só a tela mudou, sem migration. Extrato e Títulos seguem ocultos. **Atenção ao usar as duas na mesma
conta:** a transferência automática lançada pelo "Informar saldo" só é reaproveitada pelo OFX com o mesmo dia e valor;
senão, a regra do extrato cria outra.
