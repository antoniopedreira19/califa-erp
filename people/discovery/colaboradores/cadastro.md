# Cadastro de colaborador

Funcionalidade 2 do módulo Colaboradores. Entendimento validado com o Antonio em 2026-12-04.

Rotas: `/rh/colaboradores/novo` e `/rh/colaboradores/novo?from_freelancer=<id>&data_admissao=<YYYY-MM-DD>`.

Este documento é temporário. Ao final do discovery do módulo Colaboradores, seu conteúdo será consolidado no documento único do módulo em `people/discovery/colaboradores.md`.

## Quem acessa

- **Administrador**
- **RH**

Financeiro, que lê a listagem, não pode cadastrar.

## Portas de entrada

A tela de cadastro tem duas portas:

1. **Novo colaborador** — a partir do botão vermelho no topo da listagem.
2. **Efetivar freelancer** — a partir da ficha de um freelancer. Abre a mesma tela com o parâmetro `from_freelancer=<id>` e, opcionalmente, `data_admissao=<YYYY-MM-DD>`. O título muda para "Efetivar como colaborador" e o botão "Voltar" aponta de volta para a ficha do freelancer.

## Pré-preenchimento vindo de freelancer

Quando a entrada é pela efetivação, o formulário já abre com:

- Nome, CPF, e-mail e telefone copiados do cadastro do freelancer.
- Função copiada do contrato vigente mais recente do freelancer.
- Data de admissão vinda do parâmetro de URL, se enviado; senão, a data de hoje.

Ao salvar, o contrato de freelancer vigente é encerrado automaticamente na data de admissão informada e qualquer minuta de distrato pendente é cancelada.

## CPF duplicado em efetivação

Se o CPF do freelancer já existir em colaboradores, o sistema **bloqueia a criação**. Mostra um toast em português claro informando qual colaborador já tem esse CPF cadastrado. O RH vai manualmente à ficha do colaborador existente e o reativa ou atualiza conforme o caso. Não é permitido duplicar colaborador por CPF.

## Blocos do formulário

### 1. Dados do colaborador

| Campo | Regra |
|---|---|
| Nome | obrigatório |
| Tipo de contratação | obrigatório. Opções no seletor: **PJ, Híbrido, CLT, Estágio** |
| CPF | obrigatório, 11 dígitos. Vale para qualquer tipo, inclusive PJ (é o CPF do sócio da PJ) |
| CNPJ | obrigatório quando o tipo é PJ ou Híbrido, 14 dígitos |
| Função | obrigatória, texto livre |
| Nível | opcional, lista dos níveis ativos com a opção "Sem nível definido" |
| Líder(es) direto(s) | opcional, lista dos membros ativos do tenant |
| E-mail | opcional |
| Telefone | opcional, 10 ou 11 dígitos |
| Data de admissão | obrigatória |

### 2. Informações pessoais

Todas opcionais. Texto exibido na tela: "Dados que o RH preenche no cadastro. O colaborador pode complementar/alterar depois no wizard do próprio perfil."

- E-mail pessoal.
- Localização (SP, NE, NO, RJ, SC, BH, SSB) — onde a pessoa mora, independente da regional de alocação.
- Tem filhos? (Sim ou Não).
- Quantos filhos? (número de 1 a 20, aparece apenas quando "Sim").

### 3. Alocação inicial

O colaborador nasce com 100% em **uma única empresa**, de uma das duas formas:

- Em uma **regional específica** da empresa.
- No **rateio da empresa** (Hub), quando o custo deve ser distribuído pelo rateio anual configurado da empresa, sem regional cravada.

Rateio entre múltiplas empresas é configurado depois, pela ficha do colaborador.

### 4. Salário inicial

Valor mensal em BRL, maior que zero.

**Para colaborador Híbrido (`clt_recibo`), o salário é informado em duas partes separadas:** parte CLT e parte Recibo (RPA). Essa regra vale em qualquer lugar do sistema onde se cadastra ou altera salário de colaborador Híbrido.

## O que acontece ao salvar

O servidor executa, nessa ordem:

1. Cria o colaborador.
2. Vincula os líderes escolhidos.
3. Cria o pacote de alocação inicial (empresa + regional ou Hub, 100%).
4. Registra o salário vigente desde a data de admissão.
5. Quando a origem é efetivação de freelancer, encerra o contrato do freelancer vigente.
6. Registra evento de auditoria.
7. Redireciona para a ficha do colaborador recém-criado.

Se qualquer passo essencial entre a criação do colaborador e o registro do salário falhar, o colaborador recém-criado é desfeito automaticamente, para não deixar cadastro parcial no banco.

Se a efetivação do contrato de freelancer falhar, o colaborador **não** é desfeito — o evento de falha fica registrado em auditoria para o RH resolver manualmente.

## Data de admissão

O campo nasce preenchido com a data de hoje apenas como conveniência da UI. O RH pode escolher **qualquer data** — passada, presente ou futura — conforme o caso real do colaborador.

## Pendências identificadas

Correções propostas em bloco ao final do discovery do módulo Colaboradores. Não implementar durante o discovery.

- **P-CAD-01 — Híbrido não pode ser cadastrado pelo form atual.** O formulário não oferece campo para a parte Recibo do salário. Como o trigger do banco exige esse valor para colaborador Híbrido, o cadastro falha. Precisa adicionar campo "Parte Recibo" visível quando o tipo é Híbrido.
- **P-CAD-02 — Formulário aceita apenas um líder direto.** A ficha do colaborador permite N líderes. A criação deve permitir também, desde o início.
- **P-CAD-03 — Formulário não bloqueia CPF duplicado em efetivação de freelancer.** Hoje apenas mostra um banner amarelo e deixa o RH prosseguir alterando o CPF. O comportamento correto é bloquear e redirecionar o RH para a ficha do colaborador existente, via toast em português claro.
- **P-CAD-04 — O valor `mei` existe no enum `tipo_contratacao` e não deveria.** MEI é uma forma de PJ; não faz sentido como tipo separado. Ninguém está cadastrado como MEI no banco atual. Remoção do enum exige migração destrutiva e confirmação explícita no momento da proposta.

## Nota de contexto futuro

A partir do ano que vem, a parte do salário do colaborador Híbrido hoje chamada de "Recibo" (RPA) passa a ser tratada como "PJ". Sem implicação imediata para o cadastro atual; registrado como contexto para quando chegar o momento da mudança.
