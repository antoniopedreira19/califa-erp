# 322 — Várias NFs por lançamento de People

**Data:** 2026-12-16
**Status:** aceita e implementada em 16/12/2026, conferida no Sandbox.
**Quem decidiu:** Gustavo, pelo protótipo "People · Várias NFs por lançamento"
(https://claude.ai/artifact/Tvkp9JTkELaqhUSgJ8baGK, v2), a partir de um pedido da liderança do Financeiro. O
Tiago deu o OK nos seis pontos que revêem a 311, informado pelo Gustavo em 16/12/2026.
**Relaciona-se com:** [311](311-retencao-na-fonte-na-folha.md) (a retenção da folha, que a parte 2 revê),
[285](285-lancamento-avulso-formulario-documentos-e-retencao.md) (o avulso já aceita várias notas),
[152](152-nf-do-fornecedor-com-cadastro-proprio.md) e
[271](271-controle-unico-de-nfs-os-seis-pontos.md) (cadastro de notas),
[220](220-decimo-terceiro-integracao-folha-pagamento.md) (13º na folha).
**Migrations:** `20261216100001_varias_nfs_por_lancamento_anexos.sql` (parte 1, aplicada em 16/12/2026) e
`20261216100002_varias_nfs_por_lancamento_aprovacao.sql` (parte 2, aplicada em 16/12/2026) e
`20261216100003_varias_nfs_por_lancamento_nf_corrigida.sql` (parte 3, aplicada em 16/12/2026).

## O problema

Cada lançamento de People (folha mensal, férias, abono, 13º e rescisão) aceitava um arquivo só. A trava
estava em quatro lugares: o índice único `uniq_nf_anexos_escopo`, o caminho fixo no Storage, a action que
substituía o anexo e as telas, com "Substituir NF". No 13º e na folha de dezembro há quem emita mais de
uma nota para o mesmo pagamento.

## O que vale

1. **Sem teto de arquivos por lançamento.** Só PDF, com limite por arquivo. O envio é um a um: se um
   falhar, os outros ficam salvos. Dá para escolher vários de uma vez ou aos poucos.
2. **Toda NF é do CNPJ do cadastro do colaborador.** A IA lê o emissor no envio; nota de outro CNPJ é
   recusada, com os dois CNPJs na mensagem. Vale também para uma nota só e para o anexo feito pelo RH. É
   uma mudança pontual: aceitar mais de um CNPJ por pessoa fica para depois, se precisar.
   - Sem CNPJ no cadastro, as notas do lançamento se comparam entre si.
   - Documento que não é NF (recibo, contrato) não passa por essa conferência.
3. **Se a IA não ler o emissor** (arquivo ilegível, leitura fora do ar ou dígito verificador inválido), a
   nota entra e nada é dito a quem anexou. Quem confere é o Financeiro: "Conferir CNPJ" na lista, aviso na
   revisão e na conferência da aprovação. Não trava.
4. **Todas as NFs são registradas na aprovação**, cada uma com número, emissão, valor e CNPJ tomador, e
   cada uma com a sua retenção. A linha continua gerando um título só.
   - NF incompleta ou repetida trava até corrigir ou mudar o tipo do arquivo.
   - Soma diferente do esperado só avisa. O esperado é o bruto: valor a pagar mais o desconto de
     benefícios.
   - Com um arquivo só, a aprovação é a da 311.
5. **Aprovação em lote:** linha com mais de um arquivo, ou com emissor não lido, sai do lote e é aprovada
   uma a uma.
6. **Depois da aprovação**, o colaborador não remove arquivo. Pode anexar outro, que fica marcado "Após a
   aprovação" e não entra em Notas Fiscais; para registrar, o Financeiro devolve a linha.
7. **NF anexada antes desta regra** e de outro CNPJ: aviso ao Financeiro na revisão, sem travar.

## Os pontos que revêem a 311 (OK do Tiago)

| # | Ponto | Como fica |
|---|---|---|
| 1 | Remover o índice único `uniq_nf_anexos_escopo` | Sai; entram um índice comum e um único por arquivo |
| 2 | Retenção por nota, no lugar de uma alíquota por imposto no pagamento | Cada NF tem a sua |
| 3 | Base da retenção | Com várias NFs, o valor de cada nota. Com uma, segue o valor a pagar (311); com desconto de benefícios, os dois resultados diferem |
| 4 | Retenção "sem destrinchar" | Não aparece quando há várias NFs |
| 5 | Soma das NFs diferente do esperado | Avisa, não trava |
| 6 | Apuração | A baixa se divide entre as notas pelo que cada uma reteve; antes, ia toda para a primeira |

## Implementação

**Parte 1 — anexos.** Colunas `arquivo_hash`, `documento_tipo`, `emissor_cnpj` e `emissor_lido_em` em
`colaboradores_nf_anexos`; `nf_anexos` nas views do perfil e da aba People, com uma linha por lançamento;
caminho próprio por arquivo no Storage; trava de remoção no banco. Telas: perfil (quadro e histórico),
People, ficha do colaborador, férias, rescisão e o ZIP de NFs.

**Parte 2 — aprovação.** `registrar_nfs_e_retencoes_da_folha` registra todas as NFs e soma as retenções no
título; a da 311 segue para a linha com um arquivo só. `contas_avulsas_anexos.nf_retencoes` guarda a
retenção de cada nota, e `lib/fiscal/retencao-por-nota.ts` divide a baixa na Apuração. Baixa, remessa e
conciliação não mudaram. ⚠️ Todas recalculam os reais pela alíquota do título, que tinha 4 casas: a soma de
duas notas errava 1 centavo. Passou a 8.

**Leitura do emissor.** Pelo texto do PDF e pela IA (`lib/nf/leitura-da-nf.ts`, `lib/nf/emissor-da-nf.ts`).
As duas discordando, vale a que bate com o cadastro; nenhuma batendo, conta como não lida. Limite de 4 MB
por arquivo: a Vercel recusa envio acima de 4,5 MB.

As três partes foram ao ar juntas.

**Parte 3 — a NF corrigida.** Achado no teste: devolver a linha e aprovar de novo com outro valor de NF
mantinha o valor antigo em Notas Fiscais, e a guia do ISS saía por ele. A nota sem registro e sem documento
passa a ser corrigida; a que outro documento usa, com dados diferentes, para a aprovação com a explicação.
A função da 311 (uma NF só) tem o comportamento antigo.

## Conferido no Sandbox (16/12/2026)

Com o COLABORADOR 901 EXEMPLO e CNPJs de teste:

- **Envio:** vários arquivos, um a um; recusa de outro CNPJ, arquivo repetido, que não é PDF e acima de
  4 MB; remover; histórico. Com a IA fora do ar, a nota entra e nada é dito a quem anexa.
- **Aprovação:** R$ 250 com duas NFs de CNPJs tomadores diferentes e um arquivo que não é NF: um título, os
  três arquivos nele, ISS numa nota e IRRF na outra.
- **Baixa e Apuração:** a baixa abriu com o retido das duas; o IRRF saiu na guia do segundo CNPJ.
- **Devolver e aprovar de novo** com outro valor: a nota acompanha. NF já registrada com outros dados: para
  com a explicação, sem título solto.
- **Férias e rescisão:** duas NFs aceitas e a de outro CNPJ recusada. A aprovação da rescisão ficou só no
  teste automático: o envio dela ao financeiro não passou (abaixo).

Não conferido: a leitura dos dados da NF pela IA na revisão, porque a chave da IA não está nesta máquina. A
leitura é a mesma da 311, que já roda na produção.

## Achados de passagem

- **Ficha do colaborador:** a busca da NF é só por mês e ano, sem o tipo do lançamento, e falha com duas
  NFs no mês (45 pessoas em dezembro, em 16/12). O anexo por ali também falha para quem tem mais de uma
  folha no mês. Corrigido na parte 1.
- **Limite de envio:** a tela dizia 10 MB, mas o padrão das Server Actions é 1 MB. Passou a 4,5 MB no
  `next.config.js`, e a NF avisa 4 MB. Termo, distrato e guia da rescisão ainda dizem 10 MB.
- **Rescisão:** a aprovação não achava a NF anexada da rescisão. Corrigido (`escopoDaLinhaDaFolha`).
- **Envio da rescisão:** recusa com "Colaborador sem alocação ativa" quem tem a alocação só nos itens, sem
  empresa no registro principal (2 das 212 vigentes em 16/12). Fora desta decisão; avisar o Antonio.
- **Função da 311:** aprovar de novo, com outro valor, uma linha de uma NF só usa o mesmo trecho que deixava
  o valor antigo em Notas Fiscais. Fora desta decisão; avisar o Tiago.
- **Híbrido na lista People:** no 13º e nas férias, a parte PJ e a parte CLT dividem o mesmo lançamento, e
  os mesmos arquivos aparecem nas duas: a contagem da linha-pai usa só a parte PJ. Na folha mensal não
  dividem, e a linha-pai diz "Pendente" mesmo com a NF da parte PJ. Em 16/12 nenhuma linha estava assim;
  fora desta decisão.
