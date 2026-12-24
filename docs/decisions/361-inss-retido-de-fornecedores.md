# 361 — INSS retido de fornecedores: do registro à Apuração e ao pagamento

**Data:** 2026-12-24
**Status:** implementada no branch `claude/inss-retido-no-fiscal-dd4341` e conferida no Sandbox; **aguarda o OK do Tiago** às escolhas da seção 4 antes de ir ao `main`. A migration (aditiva) já está aplicada.
**Quem pediu:** Tiago, em 24/12/2026: "incluir uma maneira de registrar as retenções, para que a gente possa fazer a apuração e o pagamento do INSS também", "no módulo fiscal e nos registros do nosso sistema".
**Revê:** a [125](125-baixa-parcial-e-impostos-retidos.md) (D6 1a: "INSS? Não, por enquanto") e completa a [141](141-modulo-fiscal-entrega-2.md) §7 (INSS retido só como imposto avulso).

## 1. O problema

No acerto do financeiro apareceram notas de fornecedor de vigilância (cessão de mão de obra) com cinco retenções: INSS 11%, IRRF 1%, CSLL 1%, COFINS 3% e PIS 0,65%. O sistema aceitava ISS, PIS, COFINS, CSLL e IRRF; o INSS não tinha onde ser registrado. Na prática a PP ficava aberta pelo valor cheio enquanto o banco pagava o líquido, e a guia do INSS não existia no Fiscal.

## 2. A regra (o que a lei diz)

- **Lei 8.212/1991, art. 31** (texto vigente, redação da Lei 11.933/2009): a contratante de serviço com cessão de mão de obra retém **11% do valor bruto da nota** e recolhe **até o dia 20 do mês seguinte ao da emissão da nota**, em nome da prestadora; sem expediente bancário no dia 20, **antecipa**. O § 4º lista limpeza, vigilância e segurança, empreitada e trabalho temporário.
- A reforma tributária (EC 132/2023, LC 214/2025) troca PIS, COFINS, ISS, ICMS e IPI por CBS, IBS e Imposto Seletivo. A contribuição previdenciária e esta retenção continuam.
- **Não conferido em texto oficial** (a página da Receita não abriu; vale o que a contabilidade confirmar): o código 1162 do DARF (a linha da retenção na DCTFWeb, com o R-2010 da EFD-Reinf), a redução da base por materiais e equipamentos previstos em contrato, o desconto de vale-transporte e alimentação, a alíquota de 3,5% da contratada na desoneração e os adicionais de 2, 3 e 4% (IN RFB 2.110/2022).

## 3. O que foi feito

### 3.1 Registro

- `ImpostoRetido` ganha `"INSS"` (`lib/types.ts`). A grade "Imposto · Alíquota · Valor" mostra a linha do INSS em todos os lugares da retenção a pagar: aprovação da PP, lançamento avulso e recorrência, aprovação da folha, baixa individual e em lote. A remessa CNAB desconta o INSS como desconta os outros.
- A alíquota começa em branco, como as outras. A base menor que o bruto (materiais, vale-transporte) se resolve digitando o valor: a alíquota gravada é a que sai dele.
- **Regime do fornecedor:** no Lucro Presumido ou Real, livre. No **Simples**, o INSS fica aberto ao lado do ISS (a retenção existe quando a atividade é do Anexo IV: vigilância, limpeza, construção; o sistema não sabe o anexo). No **MEI**, travado. Na **folha**, o colaborador do Simples continua só com o ISS (a regra do banco não mudou).
- **Recebimento e Faturar não ganham o INSS** (`IMPOSTOS_RETIDOS_PELO_CLIENTE`): as actions do recebimento recusam o imposto.
- A leitura do documento anexado (`documento-v3`) passa a pedir o INSS retido: o lançamento avulso e a folha, que já abrem a retenção com o que a nota destaca, recebem o INSS também.

### 3.2 Banco (migration `20261224800001_inss_retido_no_registro.sql`, aditiva)

- `pedidos_compra_retencoes`, `contas_avulsas_retencoes` e `baixas_retencoes` aceitam `'INSS'`; `fiscal_aprovacoes.tributo` aceita `'INSS_RET'` (`impostos_a_pagar` já aceitava desde a 141 §7).
- As seis funções que conferem a lista de impostos retidos (`_retencoes_total`, `registrar_nf_da_pp`, `registrar_notas_fiscais_da_pp`, `salvar_documentos_da_conta_avulsa`, `registrar_nf_e_retencoes_da_folha`, `registrar_nfs_e_retencoes_da_folha`) passam a aceitar `'INSS'`. A migration troca só a lista, a partir da definição viva de cada função, para não sobrescrever alteração de outra frente. Permissões intactas (`authenticated`, nada para `anon`).
- Nenhum dado existente foi tocado.

### 3.3 Fiscal

Como as outras retenções chegam ao Fiscal hoje:

| Retenção | Guia | Competência | Valor | Vencimento |
| --- | --- | --- | --- | --- |
| PIS, COFINS e CSLL | DARF 5952, por PJ | mês do **pagamento** | o retido nas baixas | dia 20 do mês seguinte, antecipa |
| IRRF | DARF 1708, por PJ | mês do **pagamento** | o retido nas baixas | dia 20 do mês seguinte, antecipa |
| ISS | guia municipal, por CNPJ tomador | mês da **emissão** da NF | alíquota da aprovação × nota | dia e regra do município |
| **INSS (novo)** | DARF 1162, por PJ | mês da **emissão** da NF | ver abaixo | dia 20 do mês seguinte, antecipa |

- **Guia "INSS retido de fornecedores"** (`inssret|<PJ>|<mês>`), por PJ, pela matriz. Uma linha na memória por PP (ou lançamento avulso), com a base, a alíquota e de onde veio.
- **De onde sai o valor:** a alíquota de INSS informada na **aprovação da PP** (ou no lançamento avulso; na folha, o valor da nota), sobre a parte da nota naquele documento. A guia existe antes do pagamento. **Sem INSS na aprovação**, vale o que as **baixas** do documento retiveram, ainda no mês da nota (é o caso da PP aprovada antes desta decisão).
- A guia aprovada vira imposto a pagar; a baixa grava em **02 · 999** (repasse do INSS retido, como na 141 §7), rateada pelas PPs de origem.
- **Fluxo de caixa:** a guia entra como as outras, e a parcela em aberto da PP entra pelo líquido (o INSS sai da parcela como o ISS retido já saía).
- O imposto avulso de INSS retido não repete a guia que a Apuração calcula (mesma trava dos outros, comparando pelo imposto).
- A aprovação da PP mostra a guia do INSS em "Guias que geram"; a baixa mostra o INSS no bloco "No fiscal".

## 4. Escolhas feitas, a confirmar com o Tiago

1. **Fonte do valor da guia.** Implementado: aprovação e, sem ela, a baixa (acima). Alternativas: (b) só o retido nas baixas, no mês da nota: a guia só aparece quando se paga, e nota paga depois do dia 20 nasce vencida; (c) pelo mês do pagamento, como o IRRF: mais simples, mas contra o art. 31.
2. **Código 1162 e DCTFWeb.** O DARF da DCTFWeb costuma vir único (INSS da folha, INSS retido e, desde 2024, IRRF e CSRF). No sistema cada guia é um título; no banco é um débito só, que a conciliação liga a vários títulos. A contabilidade confirma o código na primeira guia.
3. **INSS retido pelo cliente** na nossa nota: fora desta entrega.
4. **Aprovação da PP já preenchida pela leitura da nota:** não feita. A leitura ainda confunde o ISS devido com o ISS retido (levantamento de 05/12/2026); o financeiro preenche olhando a nota.
5. **Sugestão de retenção na conciliação** (`RETENCOES_COMUNS`): não ganhou combinação com INSS.

## 5. Conferido no Sandbox (24/12/2026)

Pelos fluxos da tela, com o usuário `admin@sandbox.local`, no job TES-1001/26 e notas fictícias com os valores das duas notas reais:

| | Caso 1 (NF 14002) | Caso 2 (NF 14200) |
| --- | --- | --- |
| PP | PP-00999, R$ 9.274,00, 1 parcela | PP-01000, R$ 9.900,00, 2 parcelas |
| Emissão da NF | 09/11/2026 | 02/12/2026 |
| INSS 11% | R$ 1.020,14 | R$ 1.089,00 |
| IRRF 1% · CSLL 1% | R$ 92,74 · R$ 92,74 | R$ 99,00 · R$ 99,00 |
| COFINS 3% · PIS 0,65% | R$ 278,22 · R$ 60,28 | R$ 297,00 · R$ 64,35 |
| Líquido pago | R$ 7.729,88 | R$ 4.125,82 + R$ 4.125,83 = R$ 8.251,65 |
| PP depois da baixa | paga | paga |
| Guia do INSS | novembro/2026, vence 18/12/2026 | dezembro/2026, vence 20/01/2027 |

- No caso 1, a guia foi aprovada (imposto a pagar de R$ 1.020,14) e baixada com guia e comprovante de teste: lançamento em 02 · 999, "DARF 1162 · INSS retido de fornecedores · novembro/2026".
- No caso 2, a primeira parcela saiu com o PIS de R$ 32,17 (o cálculo por alíquota) e foi ajustada para R$ 32,18 na baixa, como o banco pagou. O centavo é do arredondamento por parcela, que já existia.
- Testes: `apuracao.test.ts`, `apuracao-fatos.test.ts`, `no-fiscal.test.ts`, `nf-da-pp.test.ts` e os de validação ganharam os casos do INSS.

## 6. Fica de fora

- A retenção de INSS na nossa nota (item 3 da seção 4) e o INSS da folha de pagamento, que não é do Fiscal.
- A dispensa da retenção abaixo do valor mínimo do documento de arrecadação: é decisão de quem registra a nota.
