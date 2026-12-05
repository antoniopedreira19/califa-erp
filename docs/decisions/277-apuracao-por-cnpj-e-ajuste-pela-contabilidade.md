# 277 — A Apuração por CNPJ e o ajuste pela contabilidade (o 4º trimestre inteiro no sistema)

**Data:** 2026-11-23
**Status:** aceita. Implementadas em 23/11/2026: a entrega 1 (Apuração por CNPJ), a 2a (saldo credor da contabilidade, rateio por gerencial na aprovação e a regional da nota avulsa) e a 2b (Guia da contabilidade). Falta a 3 (guia já paga pela planilha).
**Quem decidiu:** Tiago, em 23/11/2026, sobre o protótipo do Fiscal (versões 6 a 8): "Acho que podemos agrupar os impostos de cada um dos CNPJs, ou separá-los em filtros"; "Ambos"; sobre a função de ajuste, "precisamos incluir uma função onde podemos ajustar a apuração para o valor real dependendo do envio da contabilidade, até tudo estar sendo lançado pelo sistema"; "precisamos fechar 4T com tudo no sistema batendo com a planilha"; "o rateio dos impostos entre as regionais deverá ser feito por percentual da receita (fora o caso de Hitlab, que se trata de Hitlab, e GoCrazy, que corresponderá a São Sebastião da California)"; e "ok" às recomendações.
**Revê:** a [181](181-empresas-de-teste-e-apuracao-por-vencimento.md) (a lista única por vencimento com o seletor de CNPJ) e a [183](183-a-apurar-na-lista-e-conta-da-empresa-teste-presumido.md) (a coluna CNPJ das linhas "A apurar").
**Migration:** nenhuma na entrega 1; `20261123400002_saldo_credor_da_contabilidade.sql` na 2a; `20261123400003_guia_da_contabilidade.sql` na 2b.

## 1. A Apuração por CNPJ (entrega 1, implementada)

- **Botões de CNPJ** abaixo de "Mostrar" e "Competência", como os de competência: "Todos" e um por CNPJ com guia, cada um com a contagem do filtro "Mostrar". Substituem o seletor do canto direito.
- **Um bloco por CNPJ**, na ordem do cadastro, com a faixa do grupo (`FAIXA_GRUPO_LISTA`, a mesma da lista da Conciliação). Na faixa:
  - nome, CNPJ da matriz e regime;
  - o que vence primeiro, com o prazo;
  - quantas guias estão a aprovar e em curso, e quantas linhas "A apurar";
  - o total a aprovar, sob o Apurado;
  - "Aprovar as N pelo calculado", só daquele CNPJ.

  Clicar na faixa recolhe o bloco. Dentro do bloco, a ordem continua a de vencimento. O "Aprovar as N guias pelo valor calculado" do resumo continua valendo para todos.
- **A coluna CNPJ vira "Local"**: o município da guia de ISS ou "Federal". O CNPJ está na faixa.
- **O imposto por extenso**: "PIS não cumulativo" (6912) e "COFINS não cumulativa" (5856), em vez de "PIS" e "COFINS". O código do DARF vai numa linha menor, com a explicação na dica. O código é o número impresso na guia que diz à Receita qual imposto está sendo pago. O mesmo nome vale no diálogo do "Aprovar pelo calculado" e no filtro da coluna Guia.
- **Larguras**: o espaço da coluna CNPJ foi para Base, Débito e Apurado. As larguras foram medidas pelos maiores valores reais de 23/11/2026 (R$ 46.500.000,00 na base do IOF e R$ 2.661.685,92 no débito do IRPJ do 4º trimestre) na tela de 1.616 px. Antes, esses valores passavam da coluna.

## 2. O 4º trimestre inteiro no sistema (entregas 2 e 3)

As regras combinadas para lançar os impostos que foram pagos fora do sistema, até tudo sair pelo sistema batendo com a planilha:

1. **Todo imposto pago no 4º trimestre entra com o valor do DARF.** Inclui o de competência anterior: o ISS e o PIS/COFINS de setembro, pagos em outubro, e as cotas do IRPJ/CSLL do 3º trimestre.
   - Da competência outubro em diante, a guia é aprovada na Apuração pelo "Valor da guia (contabilidade)", com justificativa quando difere do calculado. Isso já existe.
   - O que o sistema não calcula entra como **"Guia da contabilidade"**, um botão na faixa do CNPJ. A guia entra aprovada, com o motivo, e vai para Impostos a Pagar.
2. **Saldo credor da contabilidade.** Ao aprovar o PIS ou a COFINS não cumulativos, o saldo credor que a contabilidade levou para o mês seguinte substitui o calculado. Hoje o mês seguinte parte do saldo calculado, mesmo quando a guia aprovada foi outra.
3. **Rateio.**
   - O valor de cada empresa gerencial é o da planilha, somando os trimestres do job. A "CMH" da planilha é a CCH do sistema.
   - Dentro de cada gerencial, as regionais dividem pela receita da competência da guia: o mês, ou o trimestre no IRPJ/CSLL.
   - Exceções: Hitlab → regional Hitlab; GoCrazy → SS da California. A "Distribuição de lucro" das guias da GoCrazy também vai para California · SS.
   - Antes de outubro, a receita vem das notas do histórico da planilha, que trazem a regional de cada job.
4. **Guia paga no histórico.** A guia já paga fora do sistema sai de A pagar com a data e a conta do pagamento, sem lançamento: o pagamento já está no histórico da planilha, que é por onde o DRE e o fluxo de caixa contam. Não nasce outro débito, para o pagamento não contar duas vezes. Nesse caminho, o PDF do DARF e o comprovante são opcionais. A ideia inicial (ligar a baixa às linhas da planilha) não serve: as linhas de 04/11 e 10/11 já estão conciliadas com o banco pelo histórico, e as de 20/11 esperam o extrato. O Tiago escolheu esta opção (A) em 23/11 e o nome "paga no histórico" (não "paga pela planilha").
5. **IRPJ e CSLL da California que somam zero** na planilha (as três cotas do 3º trimestre: os créditos anulam e não houve DARF) ficam fora do Fiscal.

O inventário das 52 guias do 4º trimestre (de 01/10 a 31/12, com o valor por gerencial) foi lido da planilha de 23/11. Ele fica fora do git, por ter os valores do financeiro.

## 3. Entrega 2a (implementada)

- **Saldo credor da contabilidade.**
  - `fiscal_aprovacoes.saldo_credor_contabil` guarda o saldo.
  - A RPC `definir_saldo_credor_contabil(tenant, chave, valor)` grava ou limpa o saldo. Ela só aceita admin e financeiro, só a guia de PIS ou COFINS não cumulativos já aprovada, e registra auditoria (`fiscal.saldo_credor_contabil`).
  - Ao aprovar, o campo "Saldo credor para o mês seguinte (contabilidade)" aparece no painel. Na guia já aprovada, o saldo se informa ou se corrige depois, com a opção de voltar ao calculado.
  - O motor (`calcularApuracao`) faz o mês seguinte partir do saldo da contabilidade, e a memória diz "o saldo que a contabilidade levou do mês anterior". A linha mostra "saldo credor R$ X (contabilidade)".
- **Rateio por empresa gerencial na aprovação.**
  - O painel tem o valor de cada gerencial (a sugestão vem do rateio do sistema) e, abaixo, as regionais pela regra.
  - O servidor confere e monta o rateio com `rateioPorGerencial` (`lib/fiscal/rateio-gerencial.ts`). As regras vêm do banco, por `carregarRegrasDoRateio`:
    - a regional padrão do CNPJ (`empresas_contabeis.regional_padrao_id`; a GoCrazy aponta para SS) leva a parte da gerencial do CNPJ inteira;
    - a empresa de uma regional só vai inteira para ela;
    - sem receita no período, a regional é escolhida;
    - a parte sem regional da receita fica fora da divisão.
  - O "Aprovar pelo calculado" (o lote) continua com o rateio do sistema.
- **A nota avulsa entra pelo rateio de regionais dela** (`faturamentos_regionais`, decisão 086). Até aqui ela caía na empresa, sem regional. Isso pesava porque as notas da planilha carregadas pela 276 são avulsas, com a regional do job da planilha.
- **Conferido no Sandbox** (Empresa Teste), pela tela, logado como admin:
  - A COFINS de outubro foi confirmada com o saldo da contabilidade de R$ 1.000,00 (o calculado era R$ 1.368,00). A COFINS de novembro passou a partir dele: o apurado foi de R$ 4.780,24 para R$ 5.148,24.
  - A COFINS de novembro foi aprovada com R$ 4.000,00 na Empresa Teste (pela receita, regional Teste) e R$ 1.148,24 na Agência California (sem receita no CNPJ, regional escolhida). O título nasceu com essas duas partes.
  - Testes do fiscal: 189 passando, incluindo o motor, a nota avulsa e as regras do rateio. `tsc`, lint e build limpos.

## 4. Entrega 2b (implementada; substituída pela §12 em 05/12): a Guia da contabilidade

- **"+ Guia da contabilidade"** fica na faixa de cada CNPJ. Todo CNPJ tem a faixa, mesmo sem guia no filtro, para lançar por ela.
- **O diálogo** pede:
  - o imposto, com o código do DARF do regime do CNPJ;
  - o município, no ISS;
  - a competência, de julho/2026 até hoje, ou o trimestre e a cota no IRPJ/CSLL;
  - o vencimento, o valor e o motivo (mínimo de 10 caracteres);
  - o rateio por empresa gerencial.
- **A divisão entre regionais** vem da receita do período, lida no servidor (`lib/fiscal/receita-do-periodo.ts`). De outubro/2026 em diante, vem das notas do sistema. Antes, vem das notas do histórico da planilha (`historico_notas`, só a carga ativa e sem as canceladas), pela regional do job da planilha: `regional_id` ou a divisão `rateio_regional`, cujo código é o nome da regional (AGE = Agency, DOC = Doca).
- **A guia que o sistema já calcula** (mesmo CNPJ, competência e código, ou município no ISS) não se lança por aqui: o diálogo manda aprovar pela lista.
- **No banco:** `impostos_a_pagar.da_contabilidade` e a RPC `lancar_guia_da_contabilidade`. A RPC cria pelo `criar_imposto_avulso`, com as mesmas travas, marca a guia e registra a auditoria `fiscal.guia_da_contabilidade`. A origem continua `avulso`, então fluxo, conciliação, DRE e baixa a tratam como já tratavam.
- **Na Apuração**, a guia aparece no bloco do CNPJ, em "Aprovadas" e "Todas", como "guia da contabilidade · sem cálculo no sistema · Aprovada". A competência dela entra nos botões de competência. Em Impostos a Pagar, ela fica para a baixa.
- **Conferido no Sandbox** (Empresa Teste), pela tela:
  - PIS não cumulativo de setembro/2026, de R$ 2.450,00, sem receita no histórico do Sandbox, com a regional escolhida (Teste).
  - IOF do mútuo de novembro/2026, de R$ 1.000,00, com a regional pela receita das notas de novembro (Teste).
  - As duas guias aparecem em "Aprovadas" e em Impostos a Pagar, com o rateio e a auditoria no banco.
  - 191 testes do fiscal passam; `tsc`, lint e build limpos.

## 5. Entrega 3 (implementada): paga no histórico

- **No banco** (`20261123400004_imposto_pago_no_historico.sql`):
  - `impostos_a_pagar.pago_no_historico`.
  - A regra `chk_imposto_pago_consistente` aceita o pago sem comprovante só quando é no histórico. Para as linhas que já existiam, a regra é a mesma.
  - A RPC `marcar_imposto_pago_no_historico(imposto, data, conta, guia, comprovante)`: só admin e financeiro, só imposto A pagar, data até hoje (Brasília), as travas de conta da baixa (`_conta_da_baixa`). Não cria lançamento e registra a auditoria `fiscal.imposto_pago_no_historico`.
  - `cancelar_baixa_imposto` desfaz também a marca. O pago no histórico não tem lançamento a apagar.
- **Onde se marca:**
  - em Impostos a Pagar, nos detalhes do imposto ("Marcar como paga no histórico") e pelo link "Já foi paga e está no histórico da planilha?" do diálogo de baixa;
  - na Guia da contabilidade, com a caixa "Já foi paga": a guia entra aprovada e já paga;
  - no painel de aprovação, com a mesma caixa, só na guia de um título. Com cotas, cada cota se marca em Impostos a Pagar.
- **A conferência:** escolhidas a data e a conta, a tela lê as linhas de imposto do histórico da planilha naquele dia e naquela conta, agrupadas pela descrição (`lib/fiscal/pago-no-historico.ts`). O grupo que soma o valor da guia aparece como "bate com a guia". A linha de crédito ("PIS CRÉDITO") soma no grupo do imposto, porque a planilha abre o PIS e a COFINS não cumulativos em débito cheio menos crédito. Sem linha nenhuma, a tela avisa: marcar como paga um pagamento que não está no histórico tira a saída do DRE e do fluxo.
- **Como aparece:** o status do imposto em Impostos a Pagar diz "Pago dd/mm/aaaa · no histórico". O olho abre "Paga no histórico", com "Desfazer: voltar a A pagar". Na Apuração, a guia da contabilidade diz "paga no histórico".
- **Conferido no Sandbox** (Empresa Teste), pela tela, logado como admin:
  - O PIS de setembro foi marcado em Impostos a Pagar (sem linha no histórico do Sandbox, com o aviso). Depois foi desfeito, e voltou a A pagar.
  - A COFINS de setembro, de R$ 1.234,56, foi lançada como Guia da contabilidade já paga.
  - O ISS próprio de novembro, de R$ 2.431,01, foi aprovado já pago.
  - Nos três, nenhum lançamento, e a auditoria ficou no banco.
  - A trava de papel também funcionou: no meio do teste, outra sessão trocou o login do 127.0.0.1 para o GP do Sandbox, e a conferência respondeu "Apenas admin ou financeiro" (`acao_negada` no audit).
- **Conferido na produção, só leitura:** a regra da conferência acha o ISS de 04/11 (11 linhas, R$ 175.230,82, e o de R$ 9.787,91) e o PIS/COFINS de 20/11 (R$ 42.805,20 e R$ 338.470,20, débito menos crédito).
- Os testes de fiscal, financeiro e conciliação passam (368). `tsc` e lint estão limpos.
- **Retirada da tela em 25/11 (Tiago).** A marca serviu para registrar, pelo Claude, os pagamentos de antes do sistema: 24 guias na produção, pagas de 05/10 a 10/11. Nenhum usuário vai marcar guia como paga no histórico, e daqui em diante o imposto se paga pelo sistema (aprovar, dar baixa, conciliar). Saíram as três entradas da tela (painel de aprovação, Guia da contabilidade, Impostos a Pagar), as ações `marcarImpostoPagoNoHistorico` e `linhasDoHistoricoNoDia`, o `pago_no_historico` de `aprovarGuia` e `lancarGuiaDaContabilidade`, e `lib/fiscal/pago-no-historico.ts`.
  - **Ficou o que as 24 guias precisam:** a coluna, a trava, a RPC, o "no histórico" do status, o "Paga no histórico" no olho (com o desfazer), o DRE e o fluxo pelo histórico e o desconto do IOF nos mútuos.
  - **Um caso retroativo novo** se registra pelo banco, numa migration revisada, com a mesma RPC.

## 6. Ajustes depois da carga de 23/11 (implementados)

A carga das 12 guias pagas em outubro (feita pela tela, na produção) mostrou três defeitos:

- **Mútuos contava o IOF duas vezes.** A tela de mútuos soma o IOF do histórico (`mutuos_iof_historico`, pela linha do extrato) e soma também a guia de IOF paga. Uma guia paga no histórico pode ser o mesmo pagamento. Agora ela só soma quando o mesmo pagamento (mesmo CNPJ e valor) não foi contado por outro caminho: o IOF do histórico ou o lançamento ligado ao mútuo (`mutuos_iof`, caso do IOF de 15/10 da California) — `guiasDeIofAContar`, `lib/financeiro/mutuo.ts`. A guia baixada no sistema sempre soma.
- **A sugestão do rateio ficava em R$ 0,00** quando o valor da guia era digitado depois de a receita do período carregar. Agora, enquanto a pessoa não mexe no rateio, a sugestão refaz a conta com o valor da guia. Vale na Guia da contabilidade e no painel de aprovação.
- **A conferência trazia linhas que não são de imposto**: a palavra "tributo" aparece em descrição de serviço na planilha ("tributo" a uma banda). Ela saiu da lista de palavras.

## 7. A carga do 4º trimestre na produção (23/11, à noite)

Lançado pela tela, como o Tiago, com a planilha de 23/11 (o histórico foi recarregado no mesmo dia pela frente do fechamento do 3T):

- **Guias da contabilidade pagas no histórico** (competência de setembro e do 3º trimestre, pagas em outubro): ISS, ISS retido, PIS, COFINS, IRPJ/CSLL do 3º trimestre e IOF do mútuo da California, da GoCrazy e da Hitlab. Os PIS/COFINS de setembro da California foram pagos em quatro DARFs; todos entraram como não cumulativos (6912/5856), com a competência dos dois menores a confirmar no comprovante do Santander. O ISS pago ao Rio de Janeiro entrou no CNPJ da matriz.
- **Outubro, pela aprovação na Apuração, pago no histórico:** ISS de Salvador (R$ 175.230,82; o sistema calculou R$ 128.066,93) e de São Paulo (R$ 3.357,25; o sistema calculou R$ 9.651,33), com a diferença em análise. ISS retido de Salvador e de Fortaleza de outubro como Guia da contabilidade.
- **IOF do mútuo sem regional:** como o cálculo do sistema e a planilha, o IOF vai para a regional padrão do CNPJ que emprestou ou fica sem regional (`regrasDoCnpj(..., tributo)`).
- **Fica para depois:** as guias de outubro ainda não pagas esperam os DARFs da contabilidade (25/11); as cotas 2 e 3 do 3º trimestre da GoCrazy entram com a correção do fluxo de caixa (§8).

## 8. O fluxo de caixa conta imposto duas vezes (decidido em 23/11)

O fluxo soma as previsões de imposto da planilha e o que o Fiscal projeta (guias da Apuração e impostos a pagar). Em ISS, PIS e COFINS de novembro e dezembro, as duas fontes têm valores parecidos e se somam (cerca de R$ 370 mil por mês a mais). No IRPJ/CSLL do 4º trimestre, o Fiscal projeta cerca de R$ 1,56 milhão por mês de janeiro a março, contra cerca de R$ 288 mil na planilha: a estimativa do lucro real usa o lucro bruto dos jobs, sem as despesas da empresa.

**Decisão do Tiago (23/11), a opção A com o ajuste da base:**

- **ISS, PIS e COFINS:** a partir de novembro, o Fiscal é a única fonte. A previsão da planilha sai quando o Fiscal tem a guia daquele CNPJ (o da conta que paga), imposto e mês.
- **IRPJ e CSLL:** a planilha continua no fluxo até a guia ser aprovada. Aprovada, a guia deixa de ser previsão e vira título, e o título substitui a previsão da planilha daquele CNPJ e trimestre. Antes da aprovação, a estimativa do sistema não entra no fluxo.
- As cotas 2 e 3 do 3º trimestre da GoCrazy entram como Guia da contabilidade a pagar. Ainda não foi feito: as linhas da planilha ficam no fluxo com os mesmos valores.

**Implementado em 26/11** (`lib/fiscal/fluxo-fiscal.ts`, `fluxo-fiscal-dados.ts` e `app/(app)/financeiro/fluxo-caixa/page.tsx`):

- **Linhas de imposto da planilha:** são as previsões da carga ativa sem extrato, no centro tributário (03 ou 15), com o imposto lido da descrição (`tributoDaLinhaDaPlanilha`).
  - A "COFINS crédito" conta como COFINS.
  - A retenção sofrida ("Imposto retido na Fonte") e a restituição ficam de fora.
  - O CNPJ é o da conta que paga.
- **ISS, PIS e COFINS** (linhas de 01/11/2026 em diante): a linha sai quando o Fiscal põe no fluxo a guia do mesmo CNPJ, imposto e mês de vencimento, seja a estimativa da Apuração ou o título a pagar (`chavesDoFiscalNoFluxo`, `previsoesDaPlanilhaQueSaem`). O cumulativo do 12.08 conta junto do não cumulativo.
- **IRPJ e CSLL:**
  - Saem do fluxo a estimativa da Apuração (em curso, a aprovar e diferença) e a do "a apurar no recebimento".
  - O título a pagar tira a linha da planilha do mesmo CNPJ e trimestre. O trimestre é o anterior ao mês do pagamento (`trimestreDaCota`).
- **O que fica como estava:** o que foi pago (com extrato, ou pago no histórico, que o Fiscal não põe no fluxo) e o cronograma de impostos da abertura do job.
- **Efeito na produção** (26/11, `.claude/prototipos/fiscal/fluxo-regra-277-8.mts`, fora do git):
  - Em dezembro saem da planilha R$ 484.718,35 (ISS R$ 246.591,34, PIS R$ 42.608,67, COFINS R$ 195.518,34), e fica a estimativa do Fiscal para novembro.
    - O Fiscal calcula para novembro ISS de R$ 306.466,29, PIS de R$ 79.925,50 e COFINS de R$ 368.474,27 (com o cumulativo do 12.08), mais IOF.
    - O Fiscal sai acima da planilha, sobretudo pela parte cumulativa do 12.08, que a planilha não separa.
  - Sai a estimativa de IRPJ/CSLL do sistema: cerca de R$ 1,6 milhão por mês de janeiro a março de 2027.
- **O fluxo estava quebrado desde 23/11 e voltou** (`20261126100003_fluxo_executa_as_funcoes_da_previsao.sql`, com o OK do Tiago).
  - A view chama `_historico_previsoes_pagas` e `_previsao_de_nf_lancada`, que nasceram sem EXECUTE para `authenticated`. O Postgres confere essa permissão em quem lê a view.
  - Por isso a página abria sem nenhuma linha da view: saldo projetado em −R$ 6,9 milhões, só as saídas do Fiscal.
  - A migration concede EXECUTE a `authenticated` (`anon` continua sem). A página voltou, mas leva uns 30 s para carregar.

## 9. O ajuste da base do lucro real (implementado)

O Tiago quer acertar o IRPJ/CSLL no sistema, sem passar pela planilha, enquanto o cálculo não estiver calibrado. Hoje a estimativa do lucro real não vê as despesas: no 4º trimestre da California, a base do sistema é de R$ 13,6 milhões, contra cerca de R$ 2,25 milhões na planilha. O motivo: R$ 16,96 milhões de faturamento contra só R$ 2,19 milhões de custo das NFs de fornecedor lançadas. Ele decidiu (23/11):

- **O ajuste entra na base, uma linha só:** "(−) Despesas e ajustes do Lucro Real" (ou "(+) Ajustes do Lucro Real"), por CNPJ e trimestre. Ela vale para o IRPJ e para a CSLL. O sistema refaz IRPJ 15% + adicional de 10% (acima de R$ 60 mil no trimestre) e CSLL 9%, menos as retenções.
- **Só fica registrado quando a guia é aprovada com ele.** Não é um lançamento parcial de imposto durante a apuração: o ajuste é um campo do formulário de aprovação, no pop-up da guia, com motivo obrigatório (10 caracteres) e a prévia das duas guias.
- **A outra guia do par herda.** Aprovado o IRPJ com o ajuste, a CSLL do trimestre já abre com ele no calculado, e a aprovação dela grava o mesmo ajuste. O banco também faz isso: `aprovar_guia_fiscal` herda o ajuste do par e recusa um ajuste diferente. Com o par aprovado sem ajuste, a outra guia só se ajusta pelo valor da guia.
- **A estimativa continua subindo com notas novas:** o ajuste é uma diferença em R$, não um valor fixo. O que entrar depois da aprovação volta como Diferença a aprovar, como sempre.
- **ISS, PIS e COFINS** se ajustam pelo valor da guia, como já era. O IRPJ/CSLL do presumido também: a base é presumida, sem despesas.

**Arquivos:**

- `supabase/migrations/20261123400005_ajuste_da_base_do_lucro_real.sql`: `fiscal_aprovacoes.ajuste_base` e `ajuste_base_motivo`, com a trava, e `aprovar_guia_fiscal` com `p_ajuste_base` e `p_ajuste_base_motivo` (default nulo).
- `lib/fiscal/apuracao.ts` (+ teste): `AjusteDaBase`, `LucroRealDaGuia` (`Guia.lucro_real`), `impostosDoLucroReal` (a conta da prévia), `chaveDoPar`, e o ajuste aprovado na base das duas guias. `calcularApuracao` ganhou a prévia do servidor (`previaDoAjuste`).
- `app/(app)/financeiro/fiscal/apuracao/aprovacao.ts` (+ teste): `validarAjusteDaBase`; o pedido leva o ajuste que a guia recalculada usou.
- `actions.ts`: `aprovarGuia` com `ajuste_base` (recalcula com a prévia antes de gravar). `memoria-dialog.tsx`: a seção do ajuste, o ajuste herdado e o ajuste na guia aprovada. `aba-apuracao.tsx`: "base ajustada" na coluna Base.
- `lib/fiscal/apuracao-fatos.ts`, `dados.ts` e `lib/types.ts`: os dois campos lidos do banco.

**Conferido no Sandbox (Empresa Teste, 4º tri/2026, aprovação antecipada da PJ de teste):**

- Ajuste de −R$ 50.000,00 sobre o lucro bruto de R$ 83.890,44. A prévia deu IRPJ de R$ 3.883,57 e CSLL de R$ 2.250,14, que batem com a conta à mão.
- O IRPJ foi aprovado com 3 cotas.
- A CSLL abriu com o ajuste herdado e foi aprovada com o mesmo ajuste (`ajuste_base_herdado` na auditoria).
- `tsc`, lint e os 220 testes do fiscal.

## 10. O rateio pela receita de cada regional, "TDs (REC)" (25/11, implementado)

O Tiago (25/11): "O rateio regional deve ser feito de acordo com a participação na receita de cada regional. Não deve ser um rateio arbitrário como está feito atualmente, e deve ficar registrado como TDs (REC)". Ele escolheu:

- **Onde vale:** só nos impostos do Fiscal.
- **Período da receita:** o da guia, ou seja, o mês; no IRPJ/CSLL, o trimestre. Substitui o rateio por gerencial do §3 (valor digitado por empresa gerencial, regional escolhida quando a gerencial não tinha receita) e a regra "GoCrazy → SS".

**Como ficou:**

- **ISS, PIS, COFINS, IRPJ e CSLL próprios:** o sistema divide a guia inteira pela receita de cada regional no período, sem valor digitado.
  - **Na aprovação,** vale o rateio do cálculo, pelas notas da guia (no ISS, as do município).
  - **Na Guia da contabilidade,** vale a receita do período nas notas do sistema ou, antes de outubro/2026, no histórico (no ISS, a do CNPJ do município).
  - **O que fica fora da participação:** a receita sem regional (nota sem job, ou histórico sem regional) e a parte que arredondaria a R$ 0,00.
  - **Sem receita de regional nenhuma no período,** a guia não se aprova nem se lança (a tela avisa).
- **Retenções e IOF:** a retenção (ISS retido, CSRF, IRRF) segue as PPs de origem, como já era; na Guia da contabilidade, sem PP, divide pela receita. O IOF do mútuo vai para a empresa que emprestou, como já era.
- **Registro:**
  - O título ganha `impostos_a_pagar.rateio_pela_receita`, marcado por gatilho no ISS, PIS, COFINS, IRPJ ou CSLL que vem da Apuração ou da Guia da contabilidade.
  - A coluna REG mostra "TDs" com "(REC)" embaixo, e a dica mostra a divisão. A exportação escreve "TDs (REC)".
  - Com uma regional só, a REG mostra a sigla, e a dica diz "pela receita do período".
- **Saiu da tela:** o editor "Rateio por empresa gerencial" (`rateio-por-gerencial.tsx`). No lugar, a caixa só de leitura "Rateio · TDs (REC)" (`rateio-da-guia.tsx`), na aprovação e na Guia da contabilidade.

**As 18 guias de imposto sobre a receita da carga do 4T** (pagas no histórico, divididas por gerencial como na planilha) **não se regravam** (Tiago, 25/11). O "TDs (REC)" pela receita do sistema tiraria custo da CCH só porque faltam notas dela no sistema. No ISS de Salvador de outubro, a planilha dá 31% à CCH, e a receita do sistema daria 14%. A divergência vem da base de receita incompleta, não da regra. O antes e depois ficou em `.claude/prototipos/fiscal/rateio-pela-receita-24.mts` (fora do git). Mesmo que fossem regravadas, só mudaria o registro do título: o DRE e o fluxo dessas guias contam pela linha da planilha no histórico.

## 11. Outubro/2026 pela planilha (26/11, registrado pelo banco)

O Tiago (25/11): "precisamos registrar os custos tributários de outubro manualmente, lançando 'na mão' para que no futuro possamos fazer as coisas certas e pelo sistema ... agora só precisamos deixar o sistema consistente com a planilha e com a realidade da operação".

- **Como:** só outubro. De novembro em diante vale o "TDs (REC)" (§10).
  - Cada guia leva o valor da planilha (Fin 10, 25/11) e a divisão da planilha: o valor de cada gerencial e, dentro dela, as regionais pela receita (a regra do §3).
  - O registro foi feito pelo banco, sem tela nova: `supabase/migrations/20261126100001_impostos_de_outubro_pela_planilha.sql`. Ela chama `aprovar_guia_fiscal` e `lancar_guia_da_contabilidade` em nome do Tiago, com o pedido montado pelo código do sistema (`.claude/prototipos/fiscal/outubro-pela-planilha.mts`).
  - A marca "TDs (REC)" sai desses títulos.
  - A memória guardada na aprovação é só o calculado e o registro da planilha, com o motivo. A tela recalcula a memória completa.
- **O que entrou** (os outros de outubro já estavam: ISS de São Paulo, ISS retido de Salvador e de Fortaleza; a primeira aprovação do ISS de Salvador):
  - **ISS de Salvador:** a diferença de +R$ 2.509,17 foi aprovada sem guia complementar. O DARF pago, de R$ 175.230,82, já cobre o cálculo.
  - **ISS da GoCrazy:** R$ 19.277,90, pago em 23/11 pela conta da GoCrazy (paga no histórico). Fica na SS.
  - **PIS e COFINS da California:**
    - PIS de R$ 46.091,59 e COFINS de R$ 212.730,42 entram nas guias não cumulativas (6912/5856). As cumulativas (8109/2172) foram aprovadas com R$ 0,00, porque a planilha traz um valor só por imposto.
    - O valor é a soma das linhas da planilha menos as linhas de crédito. As linhas "Imposto retido na Fonte", da conta BB, são retenções sofridas e ficaram de fora.
    - Pagos em 24/11 pelo Santander da California, como na planilha recarregada em 26/11. O extrato dessa conta no sistema ainda vai só até 23/11.
  - **PIS e COFINS da GoCrazy:** as quatro guias foram aprovadas com R$ 0,00, porque na planilha os créditos zeram os débitos.
  - **IOF do mútuo:**
    - California: R$ 2.746,13, pago em 23/11. O extrato tem o débito "TRIB FEDERAL", conciliado com a linha da planilha.
    - GoCrazy: R$ 4.766,77, pago em 23/11.
    - Os dois ficam na SS, como na planilha.
  - **IRRF pago pela GoCrazy em 19/11:** uma Guia da contabilidade (DARF 1708) de R$ 20.318,94, paga no histórico.
    - São seis linhas da planilha: o aluguel do galpão SSB e as NFs 49, 50, 56, 57 e 58.
    - Divisão: SS R$ 1.527,31, NO R$ 492,89 e Doca R$ 18.298,74.
- **Ficou de fora:**
  - as linhas de ISS retido de 09/11 (frete de R$ 2.116,50 sem extrato; PP-00227, R$ 618,50; NF 1017 da GoCrazy, R$ 3.511,22);
  - o "IOF" de R$ 418,84 de 05/11, cobrança do banco, não guia;
  - as linhas de 03/11 que citam ISS em descrição de salário.
- **Pagos (26/11):** o Tiago perguntou se esses impostos já não tinham saído na planilha. Tinham, e os três que a 20261126100001 deixou a pagar (PIS, COFINS e IOF da California) ficaram pagos no histórico pela `20261126100002_impostos_de_outubro_pagos_pela_planilha.sql`. Na produção não há mais imposto a pagar.
  - O débito "TRIB FEDERAL" de 19/11 da GoCrazy, de R$ 21.024,62, é o IRRF acima mais um INSS de R$ 705,68. O INSS não é imposto do Fiscal e já está na planilha, conciliado com o extrato.
  - As linhas de ISS retido de 09/11 são retenções de PP: custo do job, que a planilha já leva e que o Fiscal apura pela NF do fornecedor.
- **Conferido na produção:** as 13 guias de outubro estão aprovadas na Apuração, nenhuma a aprovar. Os títulos estão com a situação certa e o rateio fecha com o valor.

**Conferido no Sandbox** (Empresa Teste, logado como admin):

- O PIS de novembro foi aprovado com a caixa "TDs (REC)": 100% na regional Teste, porque a parte da receita sem regional ficou fora. O título nasceu com `rateio_pela_receita`.
- A Guia da contabilidade de setembro avisou "Sem receita do CNPJ no período". A de novembro, ISS de Salvador, dividiu pela receita do município.
- `tsc`, lint e os 300 testes do financeiro e do fiscal passam.

**Arquivos:**

- `supabase/migrations/20261125800001_imposto_rateado_pela_receita.sql`: a coluna e o gatilho.
- `lib/fiscal/rateio-gerencial.ts` (+ teste): `pelaReceita`, `pelaBase` e `rateioAutomatico`. Saiu `gerenciaisDaBase`.
- `app/(app)/financeiro/fiscal/apuracao/`:
  - `actions.ts`: `pedidoDa` com `pelaBase`; `aprovarGuia` sem `rateio_gerencial`; `lancarGuiaDaContabilidade` com `rateioAutomatico`; a receita do município no ISS.
  - `memoria-dialog.tsx`, `guia-da-contabilidade.tsx` e `rateio-da-guia.tsx` (novo); `aba-apuracao.tsx`.
- `lib/financeiro/planilha-de-titulos.ts` (+ teste): `rateioPelaReceita` na linha e `textoDaRegional(rateio, pelaReceita)`.
- `components/financeiro/planilha-de-titulos/planilha.tsx` e `colunas.ts`: a REG e a exportação.
- `app/(app)/financeiro/conciliacao/linhas-da-aba.ts` e `app/(app)/financeiro/fiscal/impostos/dados.ts`: a marca lida do banco.

## 12. Uma porta só: o Lançamento avulso de Impostos a Pagar (05/12, implementado)

**O problema:** a mesma coisa tinha duas portas no Fiscal. O "+ Guia da contabilidade", um link pequeno no bloco do CNPJ da Apuração, e o "Lançamento Avulso", o botão de Impostos a Pagar no padrão de Contas a Pagar e Contas a Receber. O formulário do avulso já dizia que servia para "uma guia que a contabilidade mandou e o sistema não calculou". A guia da contabilidade era um avulso com uma marca (`da_contabilidade`).

**A decisão do Tiago (05/12):** ficar só com o Lançamento avulso, que é o padrão do sistema, e tirar o "+ Guia da contabilidade" da Apuração. Antes de tirar, o avulso ganhou o que só a guia tinha:

- **O rateio do sistema** nos impostos sobre a receita (ISS, PIS, COFINS, IRPJ e CSLL): pela receita de cada regional no período, "TDs (REC)" (§10). Não há valor digitado: o quadro mostra a divisão, e o servidor a refaz ao gravar.
- **O IOF do mútuo** na lista (DARF 1150), com o rateio para a empresa gerencial do CNPJ.
- **A trava:** a guia que a Apuração já calcula (mesmo CNPJ, competência e código; no ISS, o município) não entra como avulso. O formulário avisa e não deixa criar; o servidor confere de novo.
- **A cota** no IRPJ e na CSLL trimestrais (o nome do título leva a cota).

As retenções (ISS retido, PIS/COFINS/CSLL retidos, IRRF, INSS retido) e o "Outro" continuam com o rateio manual. Elas seguem o documento de origem, que só quem lança conhece.

**Na Apuração**, todo lançamento avulso aparece no bloco do CNPJ como "lançamento avulso · sem cálculo no sistema · Aprovada". Antes, só os marcados como da contabilidade apareciam.

**No banco:** o gatilho `_imposto_rateio_pela_receita` passa a marcar também o avulso desses cinco impostos (migration `20261205120001`). As 16 guias da contabilidade já lançadas têm o rateio antigo, por empresa gerencial, e continuam sem a marca, como devem. A RPC `lancar_guia_da_contabilidade` fica no banco sem uso.

**Conferido:**

- **No Sandbox, pela tela:**
  - O PIS de novembro/2026 da Empresa Teste é bloqueado: a Apuração já o calcula.
  - O PIS de setembro/2026 mostra o quadro "TDs (REC)" com o aviso de que não há receita no período.
  - No IOF, sem empresa gerencial no Sandbox, o formulário avisa e não cria.
  - Na Apuração, os 3 avulsos aparecem no bloco do CNPJ, e o "+ Guia da contabilidade" não aparece mais.
- **Na produção, só leitura** (`.claude/prototipos/fiscal/previa-avulso.mts`):
  - O PIS de setembro e o IRPJ do 3º trimestre da California dividem pela receita das 7 regionais no histórico.
  - O IOF vai para a empresa gerencial.
  - O PIS e o PIS/COFINS/CSLL retidos de novembro são bloqueados, porque a Apuração já os calcula.
- **Checagens:** 185 testes do fiscal passam; `tsc` e lint limpos.

**Arquivos:**

- `lib/fiscal/avulso-de-imposto.ts` (novo): `receitaDoPeriodo` (veio da Apuração), `previaDoAvulso` (trava e rateio) e `RATEIO_DO_SISTEMA`.
- `app/(app)/financeiro/fiscal/impostos/actions.ts`: `criarImpostoAvulso` com a trava e o rateio do sistema; `previaDoImpostoAvulso`.
- `app/(app)/financeiro/fiscal/impostos/dialogos.tsx`: o IOF, a cota, o quadro do rateio e o aviso da guia já calculada.
- `app/(app)/financeiro/fiscal/apuracao/`:
  - `actions.ts`: saíram `lancarGuiaDaContabilidade` e `previaDaReceitaDoPeriodo`.
  - `aba-apuracao.tsx`: saiu o botão.
  - `guia-da-contabilidade.tsx`: só a linha do avulso.
  - `dados.ts`: lê todo avulso.
- `supabase/migrations/20261205120001_avulso_de_imposto_pela_receita.sql`.

## Arquivos (entrega 1)

- `app/(app)/financeiro/fiscal/apuracao/aba-apuracao.tsx`: botões de CNPJ, blocos, faixa, lote por CNPJ, coluna Local e larguras.
- `app/(app)/financeiro/fiscal/apuracao/ui.tsx`: `NOME_DO_CODIGO`, `tituloPorExtenso`, `NomeDaGuia`, `cnpjBr`; o `nomeGuia` por extenso.
- `app/(app)/financeiro/fiscal/apuracao/a-apurar.tsx`: a linha "A apurar" no bloco (`semCnpj`) e com o nome por extenso.

## Conferido (entrega 1)

- Na produção, só leitura: três blocos (California, GoCrazy, Hitlab) e os botões de CNPJ com contagem.
  - O botão "GoCrazy" deixa só o bloco dela.
  - A faixa recolhe as 16 linhas da California.
  - O "Aprovar" do bloco da GoCrazy lista só as guias dela. Foi cancelado, sem aprovar.
  - Nenhuma célula passa da coluna.
- `tsc`, lint, os 181 testes do fiscal e o build.

## Arquivos (entrega 2a)

- `supabase/migrations/20261123400002_saldo_credor_da_contabilidade.sql`.
- `lib/fiscal/apuracao.ts` (+ teste): `AprovacaoFiscal.saldo_credor_contabil` e o saldo do mês seguinte.
- `lib/fiscal/apuracao-fatos.ts` (+ teste): o saldo da aprovação e a nota avulsa pelas regionais dela.
- `lib/fiscal/rateio-gerencial.ts` (+ teste) e `lib/fiscal/rateio-gerencial-dados.ts`: a regra e as regras lidas do banco.
- `app/(app)/financeiro/fiscal/apuracao/actions.ts`: `aprovarGuia` com `rateio_gerencial` e `saldo_credor_contabil`; `informarSaldoCredorDaContabilidade`.
- `app/(app)/financeiro/fiscal/apuracao/rateio-por-gerencial.tsx`, `memoria-dialog.tsx`, `aba-apuracao.tsx`, `dados.ts`, `aprovacao.ts`; `lib/types.ts`.

## Arquivos (entrega 2b)

- `supabase/migrations/20261123400003_guia_da_contabilidade.sql`.
- `lib/fiscal/receita-do-periodo.ts` (+ teste): a receita do período pelas notas do sistema ou pelo histórico.
- `app/(app)/financeiro/fiscal/apuracao/actions.ts`: `previaDaReceitaDoPeriodo` e `lancarGuiaDaContabilidade`.
- `app/(app)/financeiro/fiscal/apuracao/guia-da-contabilidade.tsx`: o diálogo e a linha; `aba-apuracao.tsx` (faixa, linhas, contagens, competências) e `dados.ts` (`guiasDaContabilidade`); `rateio-por-gerencial.tsx`.

## Arquivos (entrega 3)

- `supabase/migrations/20261123400004_imposto_pago_no_historico.sql`.
- `lib/fiscal/pago-no-historico.ts` (+ teste): a conferência com o histórico.
- `app/(app)/financeiro/fiscal/impostos/pago-no-historico.tsx`: o diálogo, os campos embutidos e a conferência; `actions.ts` (`marcarImpostoPagoNoHistorico`, `linhasDoHistoricoNoDia`); `dialogos.tsx` (o link na baixa, "Paga no histórico" e o desfazer); `aba-impostos.tsx`; `dados.ts`.
- `app/(app)/financeiro/fiscal/apuracao/`: `actions.ts` (`aprovarGuia` e `lancarGuiaDaContabilidade` com `pago_no_historico`), `memoria-dialog.tsx`, `guia-da-contabilidade.tsx`, `aba-apuracao.tsx`, `dados.ts` (as contas e a marca).
- `lib/financeiro/planilha-de-titulos.ts` (+ teste), `components/financeiro/planilha-de-titulos/planilha.tsx` e `app/(app)/financeiro/conciliacao/linhas-da-aba.ts`: o `pagoNoHistorico` da linha e o "no histórico" no status.
- `lib/types.ts`: `ImpostoAPagar.da_contabilidade` e `pago_no_historico`.
