# 335 — Linha vermelha depois do envio para faturamento

**Data:** 2026-12-18
**Status:** aceita e implementada em 18/12/2026. **Revista pela [337](337-errata-de-remanejamento-depois-do-envio.md) em 21/12/2026:** no job de envio único, o "Editar planilha" do job enviado abre a errata de remanejamento (que também aceita a linha vermelha). No mesmo dia o mensal também passou para a 337: o mês enviado remaneja valores, com a conta do mês igual.
**Quem decidiu:** Tiago, pelo protótipo "Editar planilha depois do envio"
(https://claude.ai/artifact/TuPrqQzVc7TjJt6YftyMh1, versão 2), aprovado com "pode implementar no sistema".
**Relaciona-se com:** [226](226-linha-vermelha-fora-da-errata-e-versao-aprovada-com-as-erratas.md) (a linha vermelha fora da errata),
[259](259-pagamentos-atrasados-em-job-encerrado.md) (o modo "só linha vermelha" do pagamento atrasado),
[279](279-nota-parcial-do-novo-faturamento-destrava-edicao-por-valor.md) (a porta do Novo faturamento).
**Migration:** nenhuma. A trava era só da aplicação: `adicionar_linhas_vermelhas_do_job` não confere o envio.

## O problema

Uma GP não conseguia mexer na planilha de um job já enviado para faturamento. O envio travava o "Editar
planilha" inteiro, e não só a errata: nem linha vermelha nova dava para criar. Mas a linha vermelha nasce
com orçado e planejado zerados e não muda o valor da nota. A geração de PP nunca travou.

## As regras

1. **Depois do envio para faturamento continua não havendo errata.** Orçado e planejado só mudam por errata,
   como hoje. Remanejar o orçado entre linhas com o faturamento igual foi prototipado e **ficou de fora**.
2. **O "Editar planilha" fica ativo e abre só para linha vermelha nova**, no mesmo modo do pagamento atrasado
   (259): as linhas que já existem não abrem, o "+ Novo item" e o "Novo grupo" somem, e fica só o
   "+ Linha vermelha" em cada agrupamento. Os parâmetros do job e o "mês que falta" também não abrem.
3. **Salvar põe a linha na planilha na hora.** Não é errata: o job não volta ao mural do financeiro, não segura
   PP e a PP da linha já pode ser gerada.
4. **AR não entra.** No AR o cliente reembolsa o repasse pela nota, e a nota já está fechada. O tipo some do
   seletor e o servidor recusa — o mesmo motivo da 259 no job já faturado.
5. **Quando vale.** No job de envio único, com o envio da produção (porta "envio"). No mensal, quando todos os
   meses já foram enviados (ou faturados pelo financeiro), o job inteiro abre só para linha vermelha; com parte
   dos meses enviados, a errata segue nos outros meses e o mês enviado recebe só linha vermelha nova.
6. A nota do Novo faturamento no job de envio único (porta "financeiro") continua como na 279: a errata segue
   aberta, com a trava por valor.

## Onde mora

- Tela: `app/(app)/jobs/[jobId]/realizado/job-realizado-section.tsx` (`soVermelhaPeloEnvio`, `modoSoVermelha`,
  `vermelhaNoMesEnviado`), `errata-barra.tsx` (`depoisDoEnvio`), `job-item-realizado-table.tsx` (o AR e a dica).
- Servidor: `gravarLinhasVermelhas` em `actions-errata.ts` — saiu a porta do envio; entrou a recusa do AR.

## Conferido no Sandbox em 18/12/2026

- TES-1014/26 (envio único, já faturado): "Editar planilha" ativo, só "+ Linha vermelha", células fechadas;
  a linha "Teste 335 linha vermelha depois do envio" (B) gravou sem errata, o job não foi ao mural e o
  faturamento previsto ficou em R$ 9.631,42; a linha aparece com "Gerar PP". O AR não aparece no tipo.
- TET-1002/26 (mensal, outubro enviado): outubro com só "+ Linha vermelha", novembro com a errata normal; a
  linha "Teste 335 vermelha no mes enviado" gravou em outubro, faturamento igual (R$ 89.203,55).
- TES-1024/26 (não enviado): errata normal, com "Novo item" e "Novo grupo".
