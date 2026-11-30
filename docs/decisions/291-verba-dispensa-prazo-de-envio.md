# 291 — Verba dispensa a data-limite de envio ao financeiro

**Data:** 2026-11-30
**Status:** aceita e implementada em 30/11/2026.
**Quem decidiu:** Antonio (produto), confirmando com o Tiago o fluxo da verba.
**Revê:** a [157](157-prazo-de-envio-da-pp.md) (prazo de envio da PP) e a [172](172-quarta-de-excecoes-na-pp-urgente.md) §1 (a quarta fecha na sexta anterior).
**Relaciona-se com:** [077](077-o-prazo-da-pp-cai-em-janela-e-a-pp-pode-ser-urgente.md),
[187](187-pp-de-reembolso.md) (o reembolso grava `verba_producao`, então herda).
**Migration:** nenhuma. A trava mora nas Server Actions e no cálculo
puro — nada no banco.

## O problema

A PP de verba (produção, alimentação, transporte e o reembolso, que grava a
mesma flag) tem **dois pagamentos por mês pelo cartão Flash** nas quartas-feiras.
Pela 157, o financeiro recebe a PP comum até 15 dias antes da janela 08/20;
pela 172, a quarta de exceções fecha na sexta anterior. Para a verba, esse
prazo cortava fluxos reais: o GP só sabe quem paga o quê na véspera do
rolo, e precisa poder solicitar a PP **no dia** — até no próprio dia do
pagamento.

As 157 e 172 continuam valendo para a PP comum e para a urgente. A verba
tem o fluxo todo controlado pelo próprio responsável, não pelo calendário
do banco.

## A regra

- **Dia de pagamento** da verba: janela 08/20 ou qualquer quarta-feira
  futura (como hoje). A quarta em feriado nacional continua não existindo.
- **Parcelas (2ª em diante)**: só janela 08/20, pulando ao menos uma
  janela depois da anterior (como hoje — a quarta de exceções vale só para
  o 1º vencimento).
- **Prazo de envio ao financeiro**: **não há**. A PP de verba aceita envio
  em **qualquer dia** até o **próprio dia do vencimento**, inclusive.
  `hoje <= vencimento` basta.
- **Data no passado** continua recusada, em qualquer tipo de PP.
- **PP urgente sem verba** segue a 172: sexta anterior é a data-limite.

## Por que a quarta não é feriado nacional

Mesmo com a verba sem data-limite, o pagamento precisa cair num dia útil
— o banco não processa no feriado. Então `quartaDeExcecoesAberta` com
`semPrazoDeEnvio = true` continua recusando quarta em feriado nacional
(21/04/2027, por exemplo).

## O que o servidor confere

Nas mesmas portas da 172 — salvar a PP a emitir, gerar a PP, editar a PP
gerada e "Atualizar vencimento" — a `validarVencimentosNasJanelas` recebe
`semPrazoDeEnvio = ppDispensaPrazoDeEnvio({ verba })`. O `erroDoPrazoDeEnvio`
passa direto quando o flag está ligado e a data é >= hoje. O envio ao
financeiro usa o mesmo caminho e também aceita.

## Onde está

- `lib/calculos/janelas-pagamento.ts` — `ppDispensaPrazoDeEnvio`,
  `vencimentoAceitaEnvio` com o parâmetro `semPrazoDeEnvio`,
  `quartaDeExcecoesAberta` idem, `tipoDoPrazo` idem,
  `primeiraDataPossivelDoPrazo` idem. Testes em `janelas-pagamento.test.ts`
  (5 testes novos).
- `realizado/actions-pp.ts` — `validarVencimentosNasJanelas` e
  `erroDoPrazoDeEnvio` ganharam `semPrazoDeEnvio`; as 4 portas passam
  `ppDispensaPrazoDeEnvio({ verba: d.verba_producao })`; a geração da PP
  e o "Atualizar vencimento" também.
- `realizado/prazo-e-urgencia-pp.tsx` — `diaForaDaJanela`,
  `quartaMarcada` e `AvisoPrazoDeEnvioPerdido` aceitam o flag; o aviso
  nunca aparece em verba.
- `realizado/prazo-de-envio-pp.tsx` — `prazoDeEnvioPerdido` devolve `null`
  para `verbaProducao=true`; `EnvioAte` aceita `semPrazoDeEnvio` e mostra
  "Sem prazo: envie até dd/mm/aaaa." (na quarta, com o rótulo "Quarta de
  exceções" antes).
- `realizado/gerar-pp-drawer.tsx` — deriva `semPrazoDeEnvio` do
  `verbaProducao` e passa para as helpers do calendário, da legenda e dos
  dois checks (`gerar` e `editar`).
- `realizado/painel-pps-item.tsx` — o `prazoOk` da PP a emitir passa
  `verba_producao` para `vencimentoAceitaEnvio`.
- `pps/job-pps-section.tsx` — a trava do envio (`prazoDeEnvioPerdido`)
  recebe `verbaProducao`.

## O que NÃO mudou

- Janela 08/20 continua sendo o único dia de pagamento da PP comum.
- PP comum e PP urgente seguem as datas-limite da 157 e da 172.
- A quarta de exceções continua só no **1º vencimento** — parcelas
  seguintes só em janela.
- A regra das parcelas (pular ao menos uma janela depois da anterior)
  vale para toda PP.
