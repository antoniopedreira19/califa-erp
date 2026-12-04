# People — Discovery e documentação

Pasta destinada à documentação dos módulos sob responsabilidade do Antonio: RH, Freelancers e as integrações desses módulos com o Financeiro.

Toda documentação aqui dentro é **construída progressivamente a partir de discovery validado**. Nada é copiado automaticamente de outras pastas.

## Roadmap macro do discovery

Ordem acordada em 2026-12-04. Módulos abordados um por vez; cada módulo é concluído antes de iniciar o próximo.

### 1. Colaboradores — **em andamento**
Cadastro mestre da pessoa, dados pessoais, alocação, salário, níveis, liderança, acesso ao ERP, inativação/reativação, perfil do colaborador.

### 2. Benefícios
Catálogo (SulAmérica, Bradesco), vínculo colaborador↔benefício, dependentes, regime de desconto, fechamento mensal, snapshot, integração com folha e DRE. Independe de folha e férias.

### 3. Férias
Períodos aquisitivos e concessivos, solicitação pelo colaborador ou lançamento direto pelo RH, aprovação em duas etapas (líder → RH), recibo PJ, anexo de NF, envio pro financeiro.

### 4. Folha salarial mensal
Geração automática e manual, PJ/CLT/Híbrido, tipos de linha (salário, férias, 13º, rescisão), ajustes, ressincronização de salário, snapshot de alocação, envio e aprovação pelo financeiro, importação de folha CLT da contabilidade.

### 5. Décimo terceiro
Folha anual, 1ª e 2ª parcela, adiantamentos, split CLT/PJ no colaborador híbrido, integração com folha de salário e contas avulsas.

### 6. Rescisão
Rascunho criado na inativação do colaborador, edição, termo de quitação, envio pro financeiro, pagamento.

### 7. Freelancers
Cadastro, contratos, jobs internos, solicitações via token público, chat, distratos, efetivação de freelancer em colaborador. Subsistema paralelo com modelo próprio.

### 8. Contratações
Templates PJ, geração de PDF, assinatura, transformação em colaborador. Hoje sem documentação operacional.

### 9. Integração People × Financeiro
Como folhas, férias, 13º, rescisões e benefícios viram `contas_avulsas`; aprovação, reprovação e baixa; remessa CNAB; DRE de pessoal via `vw_dre_despesa_pessoal_ajustada_mensal`.

## Ordem — racional

- **Férias antes de Folha** porque Folha precisa descontar e incluir férias quando a linha é do tipo `ferias`.
- **Rescisão depois de 13º** porque a rescisão calcula avos proporcionais de 13º.
- **Freelancers e Contratações perto do fim** porque são paralelos e só tocam Colaboradores no momento da efetivação.
- **Integração Financeira fecha a sequência** porque consolida as saídas financeiras geradas por todos os módulos anteriores.

## Método

Para cada módulo, e dentro de cada funcionalidade do módulo:

1. Investigação profunda da interface, do código e do banco.
2. Apresentação do entendimento operacional atual.
3. Entrevista com o Antonio sobre as regras de negócio.
4. Perguntas complementares quando a resposta inicial não for suficiente.
5. Validação explícita do entendimento consolidado.
6. Documentação do conhecimento validado, distinguindo-o do comportamento implementado e de pendências.

Nenhum assunto avança sem confirmação explícita de que foi concluído.

## Estado atual

- Módulo em discovery: **Colaboradores**.
- Próxima funcionalidade: **Listagem de colaboradores**.
