# 313 — Aprovar e reverter PPs em lote, com uma confirmação só

**Data:** 2026-12-15
**Status:** aceita e implementada em 15/12/2026, conferida no Sandbox.
**Quem decidiu:** Gustavo, no protótipo "Aprovar PPs em lote"
(artifact https://claude.ai/artifact/M25asceMh1oeUYSr47TUfn, duas rodadas), com o
ok do Tiago e do Antonio informado por ele.
**Relaciona-se com:** a fila de aprovação de 20/11/2026 (sem decisão própria),
[093](093-o-item-entra-na-fatura-na-confirmacao-do-pagamento.md) (a forma de pagamento na aprovação),
[127](127-pp-com-pagamento-fora-do-cadastro.md) (pagamento fora do cadastro),
[139](139-modulo-fiscal-entrega-1.md) e [152](152-nf-do-fornecedor-com-cadastro-proprio.md) (a NF na aprovação),
[209](209-pp-no-cartao-corporativo.md) (cartão corporativo),
[253](253-reverter-aprovacao-no-contas-a-pagar.md) (reverter a aprovação),
[271](271-controle-unico-de-nfs-os-seis-pontos.md) (a leitura da NF).
**Migration:** nenhuma.

## O problema

Marcar várias PPs só montava uma fila: cada uma ainda abria e pedia data e
confirmação. O financeiro chega a aprovar 184 PPs num dia (05 e 14/12/2026), e em
15/12/2026 havia 501 em avaliação na produção.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Aprovar em lote | Com duas ou mais PPs marcadas, a barra mostra **Aprovar N PPs**, que abre uma confirmação e aprova todas. A fila continua em **Conferir uma a uma**; com uma PP só, **Seguir para aprovação** abre a PP, como antes |
| D2 | Data de pagamento | Escolhida na confirmação: **o prazo de cada PP** (as vencidas pedem uma data nova, uma para todas elas) ou **uma data para todas** |
| D3 | PP com nota fiscal | **Entra no lote**, com o que a produção informou, sem conferência nota a nota, **sem retenção na fonte** e com o crédito de PIS/COFINS no automático. Para reter ou tirar o crédito, a PP se aprova pela tela dela |
| D4 | O que fica de fora | Cartão corporativo (falta o cartão), pagamento fora do cadastro (pede autorização na PP), nota com dado faltando ou acima da PP, nota cuja leitura não bate com o informado, e nota que outra PP já registrou **com ISS retido**. A confirmação lista cada uma com o motivo; elas continuam em avaliação e marcadas |
| D5 | Cadastro que mudou | A PP entra, e a confirmação avisa (o asterisco da 067 e uma frase) |
| D6 | Forma de pagamento | O lote não pergunta: fica para a baixa |
| D7 | Uma falha | Não interrompe as outras. A que falhou fica na confirmação com o motivo e "Tentar de novo" |
| D8 | Reverter em lote | No filtro **Aprovadas**, a barra mostra **Reverter N aprovações**. Todas voltam para **Em avaliação**, com um motivo só (mínimo 10 caracteres), gravado em cada uma. PP com parcela paga ou numa remessa (314) fica de fora. **Rejeitar continua uma a uma** |
| D9 | Desfazer | O aviso depois de aprovar traz **Desfazer** por 10 segundos: abre a mesma confirmação da reversão com as PPs daquele lote |

## Números da decisão (produção, 15/12/2026)

- 501 em avaliação: 435 podiam ir em lote; 66 ficavam de fora pelo cartão ou pelo
  pagamento fora do cadastro.
- 363 tinham NF, todas com os dados preenchidos. Das 904 PPs com NF já aprovadas ou
  pagas, 1 teve retenção.
- 281 das 298 aprovadas estavam sem forma de pagamento escolhida.

## No código

- `lib/financeiro/aprovacao-em-lote.ts`: o que fica de fora (`motivoForaDoLote`), as
  notas como a aprovação recebe e a data de cada PP. A tela e o servidor usam a mesma
  função; testes ao lado.
- `actions-pps-em-lote.ts`: `aprovarPPsEmLote` relê as PPs do banco e chama, uma a uma,
  `aprovarPPComNotaFiscal` ou `aprovarPPComData`; `reverterPPsEmLote` chama
  `reverterAprovacao`. Travas, auditoria e histórico são os da aprovação individual.
- A tela manda de 10 em 10 (`PPS_POR_ENVIO`) e relê a página uma vez no fim
  (`semRevalidar`); `actions-reverter.ts` passou a usar `revalidarCaminho`.
- `aprovar-em-lote-dialog.tsx`, `reverter-em-lote-dialog.tsx`, a barra
  (`_components/barra-de-selecao-pps.tsx`) e a lista (`pedidos-compra-list.tsx`).
- `NotaDaLinhaPP` ganhou `leitura_divergente` (divergência da leitura sem confirmação).

## Riscos aceitos

- A nota vai sem conferência: um dado errado da produção, ou uma retenção devida, só
  aparece depois (Notas fiscais) ou na baixa.
- ~~O risco da 253 (D1) vale para o lote: a reversão não olha se o título já está num
  arquivo de remessa.~~ Resolvido no mesmo dia pela
  [314](314-trava-da-remessa-na-reversao-da-pp.md): a PP em remessa fica fora do lote.
