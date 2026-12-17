# 327 — O extrato sem lacuna e sem linha repetida

**Data:** 2026-12-17
**Status:** aceita em 17/12/2026 e implementada; revista em 17/12/2026 (a suspeita da CS em 03/11 conferida). Em aberto: a primeira importação de conta nova e a
rede do "dia que não fecha em zero" (ver "Pendente").
**Quem decidiu:** Tiago, pelo protótipo "Extrato sem lacuna e sem linha repetida"
(https://claude.ai/artifact/Y1f9KDhCVcGozztv4mKPGU, 17/12/2026).
**Migration:** `20261217800001_extrato_sem_lacuna_e_sem_linha_repetida.sql`.
**Revê:** a 198 (importação do extrato OFX) no reconhecimento da linha já importada.

## O problema

Dois buracos na importação do OFX da Conciliação automática:

- **Linha em dobro.** O resgate do BB Rende Fácil de 03/12/2026 veio como "BB RENDE FÁCIL" no
  extrato de 04/12 e como "BB RENDE FÁCIL - RENDE FACIL" no de 16/12. A digital da linha tem o
  histórico, não a reconheceu, e ela entrou de novo: R$ 100 mil a mais no saldo do BB. Já tinha
  acontecido em outubro (um resgate e uma TED) e acontece no Santander (do extrato do dia para o
  definitivo, "D - 000001" → "… 0001.0000000000"). A main tinha duas exceções para isso,
  `reescritasPeloBanco` (Santander) e `mesmoFitid` (BB), cada uma presa a um formato. O FITID do BB
  é data + sinal + centavos e não identifica a linha.
- **Dia pulado.** Nada impedia importar um arquivo que começa depois do último dia completo da
  conta. O que o banco lançou no meio ficava de fora sem ninguém perceber. Em toda a produção até
  15/12 aconteceu 3 vezes: CS 17/11 com o 16/11 pela metade; CS 03/12 sem 01 e 02/12; GoCrazy
  08–09/12 sem 04 e 07/12. Os três buracos foram preenchidos depois, à mão.

## Decisão

1. **Sem lacuna, trava dura e sem exceção.** "Completo até D" é o maior dia completo dos extratos
   da conta (`_dia_completo_da_importacao`: o arquivo gerado no próprio dia em que termina traz esse
   dia pela metade e vale até a véspera). O arquivo que traz algum dia depois de D tem de começar até
   o próximo dia útil bancário depois de D: segunda a sexta, menos os feriados nacionais
   (`fiscal_feriados` com `municipio is null`). O feriado municipal conta como dia útil, porque o
   banco lança nele (o 08/12 de Salvador teve 244 linhas).
   - Reimportar dias já completos passa sempre.
   - Recusado, nada é gravado. A tela diz o que falta e de que dia baixar: "Faltam o resto de 16/12
     e 17/12 na BB Teste: baixe o extrato a partir de 16/12." A dica do aviso explica até que dia a
     conta está completa e qual dia entrou pela metade.
2. **Sem linha repetida, por contagem.** Em cada dia e valor, entra só o que o arquivo tem a mais que
   o sistema. Primeiro se pareia a mesma linha (a mesma digital); o que sobra dos dois lados se pareia
   uma para uma, como a mesma linha com o histórico reescrito pelo banco. Ela aparece no aviso "1
   linha já estava no sistema com outro histórico do banco". Isso generaliza e substitui
   `reescritasPeloBanco` e `mesmoFitid`, que saíram de `lib/conciliacao/ofx.ts`.
3. **O que o sistema tem a mais só avisa.** Quando o extrato completo de um dia tem menos linhas de
   um valor do que o sistema, aparece o aviso âmbar "Em 03/12/2026, o sistema tem 1 linha a mais que
   o extrato do banco", com as linhas na dica. **Nada se apaga e não há botão de apagar**: o usuário
   poderia apagar a linha certa sem querer. Com a regra, uma linha nova não entra mais em dobro. O
   aviso existe para achar a que entrou antes dela. Essa linha sai por migration, com o OK do Tiago.
4. **O arquivo sem movimento vale.** Ele registra a importação e cobre os dias do período: "nenhum
   movimento em 12/11. O dia fica coberto pelo extrato." Antes, ele era recusado ("O arquivo não tem
   movimentos."), e o arquivo seguinte cairia na trava. Sem o período no arquivo, ele é recusado.
5. **Uma importação por vez em cada conta** (`pg_advisory_xact_lock`). Duas abas importando ao mesmo
   tempo contariam as mesmas linhas como novas.
6. **O fechamento usa o mesmo "completo até".** A checagem "lançamento sem linha no banco" vale do
   primeiro extrato da conta até o último dia completo, e não só dentro do período de cada arquivo.
   Antes, um dia sem extrato nenhum ficava de fora dela, e o fechamento passava por cima do buraco.
   Em 17/12, nenhuma conta da produção tinha dia útil sem extrato: o número não mudou em nenhuma.

## Onde mora

- **A regra é toda da RPC `importar_extrato`** (SECURITY DEFINER): a lacuna, a contagem, as sobras e
  o lock. A recusa por lacuna é uma exceção com a mensagem pronta e, no DETAIL, o JSON do que falta
  (`faltam`, `a_partir_de`, `completo_ate`, `inicio_do_arquivo`, `metade_hora`). Assim a tela de
  antes desta decisão também mostra a recusa. A action (`importarExtrato`, em
  `actions-conciliacao.ts`) lê o DETAIL e devolve `motivo: "lacuna"`.
- `_extrato_completo_ate(conta)` e `_proximo_dia_util_bancario(tenant, dia)` são as funções de
  apoio, sem GRANT para ninguém.
- A tela: `aba-banco.tsx` (o arquivo vazio, o aviso vermelho da recusa, as sobras) e
  `fila-da-conta.tsx` (`ChipDaLacuna`, `ChipDasSobras`).
- O Sandbox não tinha feriado nenhum: a migration copiou os 21 nacionais da produção.

## Conferido

- Na RPC, numa transação desfeita, na BB Teste do Sandbox, com o caso real do BB: a reimportação de
  01 a 16/12 com o resgate reescrito trouxe 1 linha nova e 1 reconhecida. O arquivo só de 18/12 foi
  recusado ("Faltam o resto de 16/12 e 17/12…"). O de 01 a 04/12 sem o resgate deu 1 sobra em 03/12.
  O vazio de 16/12 entrou, e o de 17/12 passou depois dele. O sem período foi recusado.
- Pela tela, no Sandbox (admin de teste, BB Teste): os mesmos quatro casos importados pelo botão
  "Importar extrato do banco (OFX)". As importações ficaram na conta; a recusa não gravou nada.

## Pendente

- **A primeira importação de conta nova** não tem trava (começar no início da conta). Há contas de
  investimento sem OFX, que vão ser conciliadas de outro jeito (baixa pelo histórico ou processo
  manual, a definir). Decidido em 17/12: não travar até isso existir.
- **A rede do "dia que não fecha em zero"** nas contas com aplicação automática (o 03/12 do BB teria
  dado + R$ 100 mil). O Tiago não tem certeza de que todo dia zera. Fica para quando houver essa
  confirmação. Se for feita, a soma do dia deixa de fora as linhas ignoradas: o 03/11 da California
  Santander só parecia não zerar por causa de 11 lotes provisórios ignorados (− R$ 1.184.140,57).

## Conferido depois (17/12/2026)

- **As 3 linhas de − R$ 13.000 da California Santander em 03/11/2026 não são repetidas.** São 3
  pagamentos reais: a PP-00656 (o PIX agendado que o extrato-pj de 31/10 já trazia com a data de
  03/11) e dois salários pagos por PAGFOR (doc 031103), conciliados pela planilha. Prova: sem os 11
  lotes provisórios ignorados, as 259 linhas de 03/11 somam R$ 0,00 (a conta zera todo dia com a
  aplicação automática), e a planilha do financeiro tem as mesmas 3 saídas nesse dia. Nada foi
  mexido.
