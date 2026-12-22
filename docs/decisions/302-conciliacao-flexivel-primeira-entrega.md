# 302 — Conciliação flexível, primeira entrega: D/C, data, "já na linha", "juntos fecham a conta" e PP sem título

## Status

Aceita em 2026-12-08. O Tiago aprovou no protótipo "Conciliação flexível" (artifact v16, 08/12/2026: "Gostei, pode implementar"). Esta é a parte que não depende de regra de negócio em aberto; os ajustes novos da diferença (centavos, retenção sem NF na PP, deixar a diferença para depois, pago a mais com vários títulos, recorrência corrigida para frente, usar só uma parte da planilha) aguardam as 6 regras que o Tiago ainda decide.

**Revisão de 2026-12-22 (item 4, "Juntos fecham a conta").** Vista na tela real pela primeira vez (Santander, 09/12), a lista oferecia na linha de R$ 100,00 duas PPs já escolhidas na linha de R$ 320,00: como a combinação entra de uma vez, sem a confirmação de mover do item 3, usá-la as tiraria de lá sem aviso. E a soma delas, R$ 99,87, vinha acima do lançamento de R$ 100,00 exatos, sem jeito de fechar os R$ 0,13 (o arredondamento da 307 é de um título só). Agora só entra o que está livre, e só a soma exata.

## Contexto

Em 07/12/2026 o financeiro levou casos da conciliação que pediam muitos cliques: o PIX que paga várias PPs de uma vez, o lançamento de outra data cuja data "13/11 → 11/11" passava por cima do Valor (visto na produção em 01/12), o título já escolhido em outra linha que só se descobria clicando, e a PP que o banco pagou antes de virar título (em avaliação, rejeitada ou nem enviada), que não aparecia em lugar nenhum da conciliação.

## Decisão

1. **D ou C ao lado do Valor do sistema** (linha do banco, Só no sistema, linha conciliada e a lista do "Adicionar lançamento"). A letra vem do centro de custo: tipo de natureza `saida` = D, `entrada` = C; sem tipo, ou `ambos`, pelo sentido do dinheiro. Número e letra seguem a cor do valor (vermelho saída, verde entrada). Débito negativo (entrada num centro de despesa, como a devolução do fornecedor) e crédito negativo (saída num centro de receita, como o estorno ao cliente) ganham fundo âmbar, com a explicação na dica. `valor-dc.tsx`.
2. **A Data do sistema cabe "13/11 → 11/11" numa linha.** A coluna vai de 104 a 144 px; 18 px sobravam na caixa da tabela (1.570 de 1.588) e 22 saem da Descrição do banco (220 → 198). O Valor do sistema vai de 114 a 130 px para a letra, e a Descrição do sistema cede 16 (210 → 194). A soma continua 1.588: sem rolagem para os lados na tela do Tiago. Vale também para a linha da sugestão.
3. **O lançamento já escolhido em outra linha** continua na lista do "Adicionar lançamento" das outras linhas, depois dos livres da sua seção, com uma segunda linha curta e em vermelho: "Já na linha 11/11 · − R$ 9.750,00" (o histórico do banco na dica). Clicar continua pedindo a confirmação de mover. O que o sistema só sugeriu para outra linha fica como antes, sem marca.
4. **"Juntos fecham a conta"**: no topo da lista, as combinações de lançamentos do mesmo fornecedor que somadas fecham a linha (baixados e em aberto; a planilha fica de fora, ela tem a ligação mista da 281). Até 12 por fornecedor, de 2 a 5 juntos, ± 15 dias de cada um, até 5 dias de distância média; a soma fecha com o banco no centavo (até 22/12 aceitava até R$ 1,00 de diferença); as 2 melhores. Só entra o que está livre: o lançamento já escolhido em outra linha não é oferecido. Um clique na combinação põe todos na linha; "ver os N" abre cada um na grade, com a soma e "Usar os N". `juntos-fecham.ts`.
5. **PP sem título** (gerada, em avaliação, rejeitada) aparece na lista do "Adicionar lançamento", com a situação ("não enviada", "em avaliação", "rejeitada") e um cadeado, e o chip "PPs sem título". **Não entra na linha nem nas combinações**: só título aprovado é conciliado. O clique abre o aviso do que falta e de quem faz:
   - **Em avaliação** (financeiro): "Abrir a PP para aprovar" abre a mesma tela da PP do Contas a Pagar, com a data de pagamento já na da linha do banco. Aprovada, a tela fecha, a aba avisa e a PP passa a aparecer como "em aberto".
   - **Rejeitada** e **não enviada** (produção): o motivo da rejeição, ou que falta o envio; só "Ver a PP", em leitura.

## Fora desta decisão

- Os ajustes novos da diferença e o selo/filtro "Com pendência" do protótipo: aguardam as regras.
- "Já pagos" (pagamento em dobro de várias PPs pelo "Juntos fecham a conta"): fica no "Pagamento em dobro" de hoje.
- O "Lançar e completar depois" saiu do protótipo (o "Lançar avulso" pela linha, 286, cobre o caso).
- Sem migration: as PPs sem título são lidas com a sessão de quem abre (RLS de `pedidos_compra`), e a aprovação continua sendo `aprovarPPComData`/`aprovarPPComNotaFiscal`, com a trava do financeiro.

## Arquivos

`app/(app)/financeiro/conciliacao/`: `dia-a-dia-tabela.tsx`, `valor-dc.tsx` (novo), `juntos-fecham.ts` (novo), `pp-sem-titulo-dados.ts` (novo), `pp-sem-titulo.tsx` (novo), `actions-pp-sem-titulo.ts` (novo), `titulos-dados.ts`, `aba-banco.tsx`, `fila-da-conta.tsx`. `app/(app)/financeiro/contas-a-pagar/`: `pp-tela.tsx` e `aprovar-pp-dialog.tsx` (a data de pagamento sugerida e o fechamento pela conciliação).
