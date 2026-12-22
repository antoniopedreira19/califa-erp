# 349 — Faturamento progressivo no mensal: trava por VALOR por mês (addendum da 279)

**Data:** 2026-12-22
**Status:** aceita e implementada em 22/12/2026 (Antonio).
**Quem decidiu:** Antonio, em 22/12/2026, a partir de caso real: errata preparada pela produção com delta R$ 0,00 no valor do job (reajuste salarial interno do time, que não muda o que o cliente paga), parada porque o botão "Revisar e enviar" vinha travado por "Todos os meses do job já foram enviados para faturamento". A ADR 279 flexibilizou o nacional em novembro, mas deixou o mensal com a trava binária por item 4 explícito ("no modelo mensal nada muda"). O caso mostrou que o padrão existe no mensal também — bastou uma errata interna depois de todos os meses virarem NF pra reproduzir o impasse.

## O problema

O mensal (Fee e Always On, decisão 078) fatura um mês por vez: cada mês tem a sua NF. A trava do "mês já enviado" (`mesesEnviadosDoJob`) é binária — qualquer linha em mês com NF congela aquele mês.

A ADR 337 abriu em 21/12/2026 a porta do "remanejamento" nesse mês enviado: a errata corrige VALORES das linhas que já existem, desde que **custo, faturamento e valor do mês fechem iguais no centavo**. Isso cobriu o caso do Tiago de "arrumar o rateio interno sem mudar o total do mês". Mas quando a errata **cresce** o mês — mesmo por motivo legítimo, como um custo que apareceu depois num mês já faturado — a equality da 337 recusa.

O caso aqui é uma variação disso: reajuste salarial de um colaborador do time depois que todos os meses do job já tinham NF emitida. A errata zera no total do job (reajuste interno compensado por outra linha), mas cada mês tem o seu delta. A equality da 337 recusa mês a mês; a trava da UI (`todosOsMesesEnviados`) nem deixa o GP abrir a errata pra ver o número.

Esse padrão vai se repetir: toda vez que o custo interno de um time muda retroativamente num job mensal que já virou NF por completo, cai aqui.

## A decisão

**A trava do mês enviado no mensal passa a ser por VALOR, não por EQUALITY.** Espelho do que a ADR 279 fez pro nacional, mas por mês.

Regras:

1. **Mês com NF emitida (envio virou NF ou NF do Novo faturamento):** trava POR VALOR. A errata passa desde que o faturamento do mês depois seja **≥ soma das NFs emitidas naquele mês** (centavo a centavo, com tolerância 0,005). Pode crescer; só é recusado se cai abaixo do já cobrado em NF.

2. **Mês enviado SEM NF ainda** (produção enviou, financeiro ainda não emitiu): trava POR EQUALITY da ADR 337 mantida. Custo, faturamento e valor do mês fecham iguais ao antes — o envio é o handshake antes da NF e não pode divergir da planilha enquanto o financeiro não emitiu.

3. **Mudança de tipo de custo em linha de mês enviado:** continua recusada pela ADR 337 (o tipo pesa na nota). Vale pros dois casos acima.

4. **Estrutura do mês enviado** (cancelar linha, criar linha com orçado, mexer na organização) continua recusada pela ADR 162 — a trava "estrutural" é independente da trava "por valor".

5. **UI do GP:** o ramo `todosOsMesesEnviados` do `motivoErrataTravada` sai. O botão "Revisar e enviar" fica destravado; o servidor confere mês a mês. O modo visual do mês enviado continua sendo o remanejamento (`soVermelhaPeloEnvio` / `modoRemanejar`) — o produtor edita só os valores das linhas existentes, como na ADR 337.

6. **Mensagem padronizada em caso de recusa por valor:**

   ```
   Outubro já tem nota emitida somando R$ 18.000,00. Esta errata faria
   o faturamento desse mês cair para R$ 16.500,00, abaixo do já emitido.
   Ajuste para o mês não valer menos do que já foi cobrado, ou peça o
   cancelamento da nota antes.
   ```

## Como fica na prática

**Caminho da produção (errata):**
- `actions-errata.ts` → `montarErrata`: no bloco `if (mesesRemanejados.size > 0)`, a conferência de equality vira duas:
  - Lê `notasEmitidasPorMesDoJob(tenantId, jobId)` uma vez antes do loop.
  - Pra cada mês remanejado: se `nf > 0`, confere `depois.faturamentoPrevisto ≥ nf - 0.005` (ADR 349). Senão, confere equality nos três números (ADR 337).
- `job-realizado-section.tsx`:
  - `motivoErrataTravada` perde o ramo `todosOsMesesEnviados`. `podeErrata` e `soVermelhaPeloEnvio` seguem iguais — a UI entra em modo remanejamento quando todos os meses estão enviados, é o modo certo.
  - `motivoDoMesEnviado` (validação client-side em tempo real que trava o botão "Confirmar errata") espelha a mesma bifurcação do servidor: lê `m.faturado` de `faturamentoMensal` como piso de NF do mês. Mês com NF (`m.faturado > 0`) vira trava por valor; mês enviado sem NF mantém equality. Sem isso, a produção fica presa na mensagem antiga de "remaneje até voltar ao mesmo valor" antes mesmo de tentar confirmar — foi o bug que apareceu em 22/12/2026 depois do commit do passo 1, com a AGP tentando aumentar linha de FREELAS em R$ 64,40 num mês já faturado.

**Caminho do financeiro (Editar planilha):** fica pra uma iteração seguinte. A ADR 279 mexeu no `montarAlteracao` nacional, mas o ramo mensal de lá (`actions-alteracao-financeiro.ts:601`) recusa qualquer alteração em mês com nota, sem conceito de remanejamento. Estender exige refatorar mais código do que a dor atual justifica. Documentado no final como débito conhecido.

## Implementação (todos no mesmo commit)

**Nenhuma migration.** A trava mora 100% no TypeScript — a função do banco `registrar_errata_do_job` só tem travas estruturais, não checa nota.

- `lib/data/envio-faturamento.ts`:
  - Nova função `notasEmitidasPorMesDoJob(tenantId, jobId): Promise<Map<string, number>>`. Dois caminhos: parcelas de envio mensal (`jobs_envio_faturamento_parcelas` → `jobs_envio_faturamento.mes`) e NF do Novo faturamento (`faturamentos.mes_novo_faturamento`). Mês nulo (envio ou NF do job inteiro) não entra.
  - Nova função `mensagemValorDoMesAbaixoDaNota(contexto, nomeDoMes, valorNovo, somaDasNotas)`: padroniza a frase de recusa, variação "errata" vs "edição".
  - Import de `createClient` acrescentado.
- `app/(app)/jobs/[jobId]/realizado/actions-errata.ts`:
  - Imports: `mensagemValorDoMesAbaixoDaNota`, `notasEmitidasPorMesDoJob`.
  - Bloco `if (mesesRemanejados.size > 0)` reescrito: lê `notasPorMes`, bifurca por `nf > 0.005` (ADR 349, por valor) ou `nf === 0` (ADR 337, equality).
- `app/(app)/jobs/[jobId]/realizado/job-realizado-section.tsx`:
  - `motivoErrataTravada`: ramo `todosOsMesesEnviados` removido. Comentário explicando que o servidor confere.

## O que fica de fora (deliberado)

- **`montarAlteracao` do financeiro no mensal.** A refatoração pra espelhar a ADR 279 no mensal pede mais código (hoje não tem conceito de "remanejamento no financeiro"). Deixado como débito até surgir caso real.
- **Trava por valor no CONSUMO de save mensal.** O consumo mensal (`MENSAGEM_CONSUMO_MES_JA_ENVIADO`) segue binário. Mesmo motivo: sem caso real.
- **Trava por valor nos parâmetros (hon./impostos/taxas).** Qualquer nota segue travando os parâmetros, como a ADR 279 manteve no item 3. Parâmetros mexem em todas as linhas de todos os meses — manter trava dura é mais seguro.
- **Validação cruzada mês × mês.** Se a errata cresce o mês X e encolhe o mês Y de modo que Y cai abaixo da NF de Y, a recusa aparece no mês Y (primeiro que falha na iteração ordenada). Mensagem clara — o produtor arruma e tenta de novo.
- **Hint na UI de "piso do mês R$ X, aumentar OK".** Hoje o produtor tenta e o servidor recusa com a frase que explica o piso. Deixar pra ver se gera reclamação.

## Como voltar atrás

Mudança 100% em TypeScript, sem migration. Reverter os 3 arquivos restaura a trava binária original. O código novo é aditivo — não apaga mensagens antigas, só deixa de usá-las em alguns ramos.

## Caso que motivou

Job mensal ("Errata pronta para envio · 2 linhas alteradas", R$ 537.509,78 → R$ 537.509,78, delta R$ 0,00), preparada pela produção em 21/12/2026 às 14:53 com a descrição "Reajuste salarial de colaborador do time". A errata mexia no salário de um Social Media compensando por outra linha, mantendo o total do job igual. Todos os meses do job já tinham NF emitida, e o botão "Revisar e enviar" vinha travado por "Todos os meses do job já foram enviados para faturamento: o valor das notas está congelado e não há mais errata". Com esta decisão, a errata passa na nova regra por mês — se cada mês que cresce não cai abaixo da NF daquele mês, libera.

## Relação com outras decisões

- **279** (Novo faturamento parcial destrava edição no nacional): esta ADR é o paralelo dela pro mensal. Mesma frase-raiz ("valor não cai abaixo das notas"), por mês em vez de por job.
- **337** (Errata de remanejamento depois do envio): esta ADR afrouxa o item 4 ("no modelo mensal nada muda"). A equality da 337 continua pros meses enviados sem NF ainda; vira "por valor" pros meses com NF.
- **265** (Novo faturamento fecha a porta como o envio): a 265 fecha a porta binariamente; a 279 abriu o nacional; esta 349 abre o mensal. A trilogia 265 → 279 → 349 cobre o espectro de "faturamento progressivo" nos dois modelos.
- **078** (Modelo mensal — Fee e Always On): define o modelo em que esta ADR aplica.
- **159** (Errata preparada pelo produtor, enviada pelo GP): a faixa "pronta para envio" continua funcionando igual — só o `travadoPor` do botão deixa de disparar pra `todosOsMesesEnviados`.
- **162** (Mês enviado: não cancela, não cria, não reorganiza): trava "estrutural" preservada. A trava por valor desta ADR é independente.
