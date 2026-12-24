# 359 — "Fechar saldo", save com a edição aberta e a errata livre depois do envio

**Data:** 2026-12-24
**Status:** aceita e implementada em 24/12/2026, conferida no Sandbox no mesmo dia.
**Quem decidiu:** Tiago, pelo protótipo "Saldo do job" (https://claude.ai/artifact/SUCdRvTAvxMHU8tiYsRm6E, opção
"6 · Escolhida"), por escrito, por comentários no protótipo e por voz.
**Revê:** [337](337-errata-de-remanejamento-depois-do-envio.md) (depois do envio a errata deixa de ser só
remanejamento), [099](099-aprovacao-de-save.md) §15 (o save ficava parado com a edição aberta) e
[151](151-errata-nao-mexe-no-planejado-e-cancela-linha.md) (a linha cancelada nasce escondida).
**Revista por:** [360](360-liberacao-unica-da-errata-e-do-save.md) (uma aprovação só, e o fim da limitação abaixo).
**Relaciona-se com:** [238](238-errata-e-pp-sem-trava-mutua-so-o-comite.md) (orçado e PPs),
[325](325-save-em-lote.md) (save em lote), [338](338-devolver-errata-desfazendo.md) (devolver desfazendo) e
[349](349-faturamento-progressivo-no-mensal.md) (o mês com nota).
**Migrations:** `20261224600001_errata_com_saves`, `20261224600002_errata_com_saves_na_ordem`. Aditivas.

## O problema

Num job de verba fechada, a planilha sobe como estimativa e as linhas se acertam depois do envio para faturamento. O
valor do job não pode mudar, e a sobra precisa virar save. Até aqui a GP tinha de remanejar linha a linha até a conta
fechar no centavo, confirmar a errata, e só então marcar o save, um por um. Item novo e cancelamento eram recusados.

## As regras

1. **"Fechar saldo"** acerta uma linha para a conta fechar. São dois jeitos: voltar ao custo orçado de antes da edição,
   ou chegar a um faturamento previsto que a pessoa informa. Fica em três lugares, só com o "Editar planilha" aberto:
   - no "⋯" da linha, para ajustar a própria linha;
   - no último agrupamento, ao lado de "Linha vermelha", para criar a linha "Saldo do job" (tipo B, no fim dele);
   - na barra da edição, quando o custo orçado está diferente do de antes, também para criar a linha.
2. **O pop-up mostra a conta antes de aplicar** e tem a caixa "Gerar save nesta linha", desmarcada. A linha fica com a
   QT e os D/M que tinha se o unitário fechar no centavo; se não fechar, passa a 1 × 1 × o total.
3. **O orçado não fica abaixo das PPs** quando a regra do Comitê está ligada (238): o pop-up trava e diz o motivo, e o
   servidor recusa. Com a regra desligada, só avisa.
4. **O save se define com a edição aberta**, pelo "+" da coluna, pelo "⋯", pelo "Save em várias linhas" ou pela caixa
   do pop-up. Fica no rascunho e vai ao financeiro **junto com a errata, na mesma transação**: se um saldo não cobre ou
   a linha tem PP, nada é gravado. Sem errata, a barra oferece "Enviar o save ao financeiro". Linha que já tem save ou
   pedido gravado só muda com a edição fechada. O produtor, que deixa a errata pronta, não mexe no save.
5. **São duas aprovações, por enquanto:** a errata, que o financeiro revisa, e o pedido de save (um lote por tipo), que
   ele aprova. Juntar as duas numa liberação só é a próxima entrega, pedida pelo Tiago em 24/12.
6. **Depois do envio para faturamento a errata muda tudo:** valores, item novo, cancelar, tipo de custo, nome,
   agrupamentos e ordem. A única condição é a da 337: custo orçado, faturamento previsto e valor do job iguais aos de
   antes, no centavo. No mensal, a conta é do mês enviado; o mês com nota segue a 349 (não cai abaixo da nota).
   Continuam fechados os parâmetros do job e a linha vermelha de AR. "Liberar tudo por enquanto; as travas a gente pensa
   depois" (Tiago, 24/12).
7. **A linha cancelada nasce escondida** na planilha do job; "Exibir › Linhas canceladas" a mostra. Na errata, no
   financeiro, na revisão da abertura e na versão antiga do histórico ela continua à vista.
8. **Na tela:** o cancelar vira um ícone ao lado do "⋯"; o selo "cancelada" é vermelho cheio; "Novo item em TAXAS" vira
   "Novo item"; sai o texto ao lado de "Linha vermelha".

O "Fechar saldo" não aparece no Interno, no job de pagamentos nem na mídia, que não têm faturamento a fechar assim.

## Defeito corrigido junto

A janela "Confirmar errata" esticava com item de nome comprido (o cardápio do A&B) e escondia "Voltar" e "Confirmar
errata". O conteúdo do diálogo é uma grade, e faltava `min-width: 0` nos filhos.

## Limitação conhecida

**Devolver a errata desfazendo (338) é recusado** quando uma linha criada por ela tem pedido de save em aberto: a
função apagaria a linha, e o gatilho do save não deixa. A tela mostra "Esta linha tem save, consumo de save ou pedido
de save em aberto". Saída de hoje: devolver com "Continuam valendo", ou a produção cancelar o pedido antes. Já acontecia
com o save marcado depois da errata; agora é mais provável. Entra na entrega da liberação única.

## Onde mora

- Conta: `lib/calculos/fechar-saldo.ts` (`totalQueFecha`, `partesDoTotal`; `npm run test:fechar-saldo`).
- Tela: `fechar-saldo-dialog.tsx`, `acoes-da-linha.tsx`, `saves-na-edicao.ts` e `job-realizado-section.tsx`
  (`saveNaEdicao`, `savesDaEdicao`, `contaDoSaldo`, `acoesDaBarra`), em `app/(app)/jobs/[jobId]/realizado/`. O pop-up e
  o lote do save ganharam o modo `edicao` (`save-dialog.tsx`, `save-em-lote.tsx`).
- Servidor: `registrarErrata` recebe `saves`; `lib/data/saves-da-errata.ts` confere e monta os lotes sobre as linhas
  como a errata as deixa; `lib/data/save-do-job.ts` guarda as peças que eram do `save-errata-actions.ts`.
- Banco: `registrar_errata_com_saves` chama `registrar_errata_do_job` (que passou a devolver o id das linhas novas) e
  `save_pedir_lote`. `errata_de_save_vem_depois` põe a errata do save 1 ms depois da que a levou, porque o histórico, a
  revisão e a devolução leem as erratas por `created_at`.

## Conferido no Sandbox em 24/12/2026

- TES-1048/26 (envio único, com nota parcial): cancelar uma linha, baixar outra e criar a linha de saldo já em save,
  numa errata só, com os três números iguais; agrupamento novo com item novo; save sozinho pela barra; aprovação do save
  e registro da revisão pelo financeiro (valor do job de R$ 206.962,12 para R$ 203.204,20, faturamento igual).
- TES-1045/26 (não enviado): faturamento informado de R$ 3.000,00 e save de R$ 500,00 em parte de uma linha.
- TET-1002/26 (mensal, outubro enviado): item novo com save no mês enviado, com linha vermelha na mesma edição.
- PP: o pop-up trava a linha com R$ 700,00 em PPs que ficaria em R$ 100,00. Produtor: fecha saldo e não vê o save.
