# 292 — O Novo faturamento com vários jobs, o tomador não informado e a nota de sócio sem rateio

**Data:** 2026-11-30
**Status:** aceita e implementada em 30/11/2026. Conferida no Sandbox (NFs 292-A, 292-B, 292-C e 292-D).
**Quem decidiu:** Tiago, em 30/11/2026, pelo protótipo interativo "Novo com vários jobs" (versões 1 a 5): "Ok, pode confirmar vamos fazer todas as recomendadas". Antes, pela sessão das NFs da planilha financeira: o mesmo job em dois meses na mesma NF (NF 63 da GoCrazy), o tomador não informado (NFs 6539 e 6540) e a nota de sócio pelo faturamento, sem PDF (NFs 51, 52, 66 e 67 da GoCrazy).
**Revê:** a [256](256-novo-faturamento-e-faturar-unificado.md) (o Novo cobria um job só e não se juntava com o envio do GP: "uma origem por nota"), a [265](265-mais-faturamento-um-formulario-so.md) e a [288](288-planilha-do-job-no-faturamento.md) (Integral × Parcial passa a ser de cada job no Novo). Aplica a [231](231-notas-de-socio-no-tipo-15.md), D4, ao faturamento.
**Migration:** `20261130940001_novo_faturamento_com_varios_jobs.sql`.

## O problema

O Novo faturamento cobria um job só. A NF que o cliente pede para vários jobs só saía quando cada job tinha um envio do GP esperando nota. Em 30/11/2026, seis NFs de vários jobs sem envio esperavam (R$ 346.876,19, 23 jobs), mais as de dois jobs mensais de um mesmo cliente e duas que juntavam um job com envio do GP e outro sem envio.

Três casos da mesma carga também não tinham caminho:

- a mesma NF faturando o mesmo job mensal em dois meses;
- a NF que a prefeitura emitiu com o tomador "não informado" (o Faturar só aceitava CNPJ ou exterior, e o banco trocava o CNPJ vazio pelo do cadastro do cliente);
- a nota de sócio (15.001) pelo faturamento, que é TD, sem rateio: a trava do banco recusava toda nota avulsa sem regional.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Vários jobs | No "+ Faturamento › Job", o primeiro job continua escolhido em cima. Embaixo da caixa dos jobs, **Adicionar job** traz os outros jobs do mesmo cliente na mesma empresa (gerencial). Cada job ganha a linha dele, como no Faturar do envio. O total da NF é a soma das linhas. |
| D2 | Mês por item | O job mensal (e a Mídia Off) escolhe o mês na própria linha. O mesmo job pode entrar de novo com outro mês; o mês já usado fica bloqueado. Cada item fecha o mês dele. |
| D3 | Job com envio do GP | Entra **pela parcela do envio, na mesma NF**, com o selo "Envio do GP" e o valor que o GP mandou. Cai a regra "uma origem por nota" da 256. O servidor acha as parcelas com saldo e reparte entre job e save, como no Faturar do envio. O job do envio não fica "faturado pelo financeiro". |
| D4 | Valor de cada job | **Cada job com o seu Integral × Parcial**, na linha. O "Ajustar valor" fica em cada linha no Integral (no Parcial, só "Planilha"). Caso real: na mesma NF, um job parcial e outro fechando o mês com R$ 0,02 de ajuste. |
| D5 | Empresa gerencial | Só jobs da mesma empresa (gerencial), como em toda nota de job. A lista diz quem ficou de fora por ser de outra empresa. |
| D6 | Saldo | Cada job abaixo do previsto volta à aba Faturamento com o saldo dele (no mensal, o do mês). Antes, a linha do saldo olhava só o primeiro job da nota. |
| D7 | Tomador não informado | O quadradinho de exterior vira o seletor **CNPJ · No exterior · Não informado**, em todo Faturar. "Não informado" grava a nota sem CNPJ e sem a marca de exterior, e a central de NFs não mostra o CNPJ do cliente no lugar. O envio do GP continua como está. |
| D8 | Nota de sócio | É "uma nota qualquer, só que sem job" (Tiago): Sem job, centro de custo 15.001, **sem rateio**. No lugar do rateio, a linha "Regional: Todas (TD), como na planilha"; as listas mostram TD. **Entra na Apuração** como qualquer nota. **O PDF é opcional** (Tiago: não há PDF dessas notas; os dados vêm das abas de faturamento da planilha): sem ele, a nota entra marcada e o PDF se anexa depois, como a NF da planilha da 276. A linha da DRE do imposto dessas notas fica para depois. |

## Implementação

- **Banco** (`20261130940001`):
  - `faturamento_itens.mes_referencia` e `previsto_do_mes`: o mês e o previsto do mês de cada item do Novo. As notas antigas guardam o mês só na nota; quem lê usa `coalesce(item, nota)`, então nada antigo foi regravado. A nota guarda o mês quando o Novo dela é de um job e um mês, como antes.
  - `faturamentos.tomador_nao_informado`, com a trava "sem CNPJ e sem exterior".
  - `emitir_faturamento`: vários jobs no Novo, o item do envio com parcela na mesma nota, o mês e o previsto por item, o envio pendente conferido por job e mês, o mesmo job e mês recusado duas vezes, o carimbo de cada job e o tomador não informado. Aceita o pedido antigo (o mês na nota).
  - Os leitores do Novo passam a olhar só o item **sem parcela do envio** e o mês do item: `job_faturamento_todo_enviado`, `novo_faturamento_do_job`, `envio_faturamento_guarda_escrita_direta` (sem isso, o GP não conseguiria mais enviar o job que entrou pelo envio numa nota mista), `gravar_parametros_da_errata`, `trava_do_cancelamento_do_job`, `cancelar_faturamento`, `save_rateio_das_notas`, `vw_fluxo_caixa` e `vw_job_rentabilidade` (mantida a opção `security_invoker`). As views e as funções em que só um trecho mudou foram trocadas por trecho, no próprio banco, com a conferência de que o trecho existe.
  - `exige_rateio_nota_avulsa`: exceção para a nota de sócio, como já havia para o save avulso.
- **Contas a Receber:** `actions.ts` (itens com mês e `do_envio`, os meses de cada job, as parcelas do envio repartidas no servidor, a nota de sócio sem rateio e com `sem_pdf`, o tomador não informado), `faturar-drawer.tsx` (as linhas extras, o Adicionar job, o Integral × Parcial por linha, o seletor do tomador, a linha TD), `page.tsx` e `meses-do-novo-faturamento.ts` (a parte do job na nota, por item), `nota-emitida-drawer.tsx` e `faturamento-list.tsx` (tomador não informado e TD).
- **Outros leitores:** `lib/data/faturamento-por-job.ts`, `app/(app)/jobs/[jobId]/carregar-detalhe.ts` (a parte do job, por mês), `lib/data/planilha-de-titulos.ts` (TD no título da nota de sócio), `app/(app)/financeiro/notas-fiscais/dados.ts`, `lib/types.ts`.

## Conferido no Sandbox (30/11/2026)

- **NF 292-A** (R$ 90.414,32): TES-1029/26 inteiro, TES-1003/26 parcial (R$ 10.000,00), TES-1035/26 em outubro (o saldo de R$ 3.959,12) e em dezembro (R$ 5.000,00), tomador não informado. Quatro itens, cada mensal com o seu mês e o previsto do mês; um título; nota sem CNPJ e sem exterior. Na fila: o saldo do TES-1003/26 (R$ 38.017,89) e o do TES-1035/26 em dezembro (R$ 1.959,12). O TES-1035/26 ficou com todos os meses fechados.
- **NF 292-B** (R$ 10.631,42, nota mista): TES-1012/26 pelo Novo (R$ 1.000,00) e TES-1014/26 pelo envio do GP (as duas parcelas, R$ 4.815,71 cada, consumidas). O TES-1014/26 não conta como faturado pelo financeiro.
- **NF 292-C** (R$ 1.500,00): nota de sócio Sem job, 15.001, sem rateio. Passou pela trava do banco, o título ficou sem regional e a lista de títulos mostra TD. Registro fiscal feito (entra na Apuração).
- **NF 292-D** (R$ 2.500,00): nota de sócio sem PDF (o campo diz "opcional"); anexo vazio, sem rateio, registro fiscal feito. A avulsa de outro centro de custo continua pedindo o PDF e o rateio.
- O "Ajustar valor" de uma linha adicionada abre o pop-up do job daquela linha.

## Revisão de 12/12/2026: o envio rejeitado (ADR 295)

A ADR 295 (03/12) passou a rejeitar o envio do GP por soft-delete (`jobs_envio_faturamento.rejeitado_em`) e decidiu que toda leitura filtra o rejeitado. As leituras em TypeScript e a `vw_faturamento_pendente` foram filtradas, mas três peças que esta decisão mantém ainda somavam o envio rejeitado como enviado:

- `job_faturamento_todo_enviado`: o envio rejeitado contava como enviado e podia fechar (e carimbar) o job no Novo faturamento seguinte.
- `vw_job_rentabilidade`: o faturamento realizado somava o envio rejeitado (o GOO-1019/26 aparecia com R$ 185.184,19 realizados sem nenhuma NF); o save enviado e os meses da Mídia Off também.
- `vw_fluxo_caixa`: o job com envio rejeitado perdia a previsão de recebimento e mostrava as parcelas do envio rejeitado como entrada prevista; com o reenvio ou o Novo, o valor entraria duas vezes.

A migration `20261212940001_novo_faturamento_ignora_envio_rejeitado.sql` filtra `rejeitado_em is null` nas três. Conferido na produção: só o GOO-1019/26 mudou (realizado R$ 0,00; no fluxo, a previsão de recebimento de R$ 185.184,19 em 16/12 no lugar da parcela do envio rejeitado); a rentabilidade e o fluxo dos demais jobs saem idênticos; as views mantêm `security_invoker` e o GRANT só para `authenticated`.

O resto da decisão segue valendo: os filtros do Novo (`envio_parcela_id is null`, o mês por item), a emissão com vários jobs, o tomador não informado e a nota de sócio (o plano novo da decisão 304 mantém o 15.001 "Notas de sócio" ativo até a virada de janeiro de 2027; a ponte das notas de sócio para o plano novo está entre as "a decidir" da 304).

## Fica de fora

- **Recebido antes da NF do envio na nota mista:** o formulário do Novo não traz o recebimento já registrado na nota do envio do GP. Se houver, o banco recusa a emissão ("A parcela 1 desta nota precisa ser o que foi recebido antes da NF") e a nota sai pelo Faturar do envio.
- **A linha da DRE** do imposto das notas de sócio.
- **O envio do GP** continua sem o "tomador não informado".
- **Cancelar NF** continua sem botão (decisão 016 §9); a regra de reabrir o envio já olha só os jobs do Novo.
