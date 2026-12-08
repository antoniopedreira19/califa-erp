# 303 — Relatórios em três telas: DRE, Faturamento e Rentabilidade (sistema e histórico juntos)

## Status

Aceita em 2026-12-08. O Tiago aprovou no protótipo "Relatórios: hoje × proposta" (DLEBqYLc, 08/12/2026): "As 4 telas propostas", depois "Sim, juntar" (DRE e Por regional numa tela, com o nome DRE), a Rentabilidade unificada com as duas métricas (pela conversa lateral) e "Agora implemente as 3 telas de relatórios no sistema".

## Contexto

O módulo tinha 12 cartões. Vários eram o mesmo demonstrativo visto de outro ângulo: a DRE do histórico e a consolidada têm as mesmas linhas; o Resultado por regional é a consolidada por regional de uma empresa só; serviço, imposto e SG&A abrem uma linha da consolidada por regional, com as mesmas colunas e filtros. E havia duas Rentabilidades com números diferentes para 2026: a de Jobs (o sistema, antes dos honorários) e a do histórico (a planilha, depois do fee).

## Decisão

1. **Página inicial com três cartões:** DRE (só admin e financeiro), Faturamento e Rentabilidade.
2. **DRE**, em abas: **Consolidada** (abre por padrão), **Por empresa** e **Por regional**. Dentro de Por regional, o detalhe: **Resultado**, **Serviço**, **Imposto**, **SG&A** e **Projetos**. No Resultado, o filtro **Empresa**: Todas (a consolidada por regional) ou Agência California e CCH (o Resultado por regional da empresa, com o rateio dela). Cada aba continua sendo a página dela (`consolidada-historico`, `dre-historico`, `consolidada-regional-historico`, `regional-historico`, `servicos-historico`, `imposto-historico`, `sga-historico`, `projetos-historico`); a troca de aba leva o ano, o período e as previsões. `_dre/abas.tsx`.
3. **Faturamento**, em abas: **Contratado × faturado** (o relatório de Faturamento de Jobs, para todos) e **Notas por CNPJ** (as notas da planilha, mês a mês; só admin e financeiro, e o GP não vê a aba). `_faturamento/abas.tsx`.
4. **Rentabilidade**, uma tela só, com os jobs do sistema e os do histórico juntos:
   - **Cada job uma vez:** o job da planilha ligado a um job do sistema (`historico_jobs.job_id`) fica de fora, e valem os números do sistema. Em 08/12, 180 jobs de 2026 estavam ligados, um a um. Os outros entram com as contas da planilha (`contasDoJob`).
   - **Colunas:** Receita, Imposto, Custo (menos o BV), Resultado e %, **Honorários**, **Rentabilidade sem honorários** e %, Rep %.
   - **Honorários do sistema:** a soma dos itens orçados dos tipos A, AR, B, D e F, fora do save, vezes o percentual de honorários do job; é a conta do card de Totais. No internacional, o "Fee" é só o nome. Na Mídia Off fica vazio, até a regra ser decidida. Coluna nova `honorarios_previstos` na `vw_job_rentabilidade` (migration `20261208500001`).
   - **Honorários do histórico:** o FEE LÍQUIDO da planilha (coluna Y das abas Res. Jobs).
   - **Rentabilidade sem honorários** = resultado − honorários: o que o job rende só nas linhas.
   - **Previsto e Realizado** mudam só os jobs do sistema; no histórico, tudo é realizado. O período do job do sistema é a abertura financeira; o do histórico, a coluna T da aba.
   - **O grupo** (cliente, marca) soma as bases e faz a conta uma vez, como já fazia (spec §3.9). Job da planilha com o cliente ou a marca do cadastro entra no mesmo grupo dos jobs do sistema; sem cadastro, num grupo pelo texto.
   - **Origem:** na visão por job e nos jobs de cada grupo, a marca discreta "Sistema" ou "Histórico".
   - **Quem vê:** o GP vê só os jobs do sistema, como antes; admin e financeiro veem os dois.
   - Na visão por job, o job aparece uma vez (antes, a linha do grupo e a do job se repetiam).
   - O endereço antigo `/relatorios/rentabilidade-historico` leva para a tela nova, com o ano e a visão.

## Fora desta decisão

- Os 20 jobs do sistema com honorário zero (10 com 0%, 10 sem item com honorário) ficam como estão (Tiago, 08/12).
- A conta dos honorários da Mídia Off.
- A tela "Divergências com a planilha" do protótipo ficou só no protótipo; o registro continua em `docs/divergencias-sistema-planilha.md`.

## Arquivos

`app/(app)/relatorios/`: `page.tsx`; `_dre/abas.tsx` (novo); `_faturamento/abas.tsx` (novo); `_fechamento/pagina.tsx`; as páginas da DRE listadas acima; `faturamento/page.tsx`; `faturamento-historico/page.tsx`; `rentabilidade/` (`page.tsx`, `carregar-linhas.ts`, `carregar-historico.ts` novo, `secao-tabela.tsx`, `tabela-rentabilidade.tsx`); `rentabilidade-historico/page.tsx` (agora só redireciona). `lib/relatorios/rentabilidade.ts` (+ teste), `lib/types.ts` (`honorarios_previstos` e `origem`). Migration `supabase/migrations/20261208500001_honorarios_na_rentabilidade.sql`.
