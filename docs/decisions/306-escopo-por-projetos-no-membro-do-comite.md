# 306 — Escopo por projetos no membro do Comitê de Aprovações

**Data:** 2026-12-11
**Status:** implementada em 2026-12-11.
**Quem decidiu:** Antonio. Pedido em 2026-12-11.
**Revê:** a [223](223-comite-de-aprovacoes.md): "quem é membro decide em tudo" vira "quem é membro decide no escopo dele".
**Migrations:** `20261211010001_comite_membro_escopo_por_projetos.sql`, `20261211010002_comite_pedido_guarda_protege_projeto_id.sql`.

## O problema

Até aqui o Comitê era tudo-ou-nada: quem estava em `comite_membros` via e decidia **todos** os pedidos do tenant. Felipe Berber, por exemplo, deveria decidir só nos projetos em que participa — não na caixa inteira. Além disso, projetos sensíveis (cliente novo, valor alto, confidencialidade por contrato) pedem o contrário: restringir quem decide.

A única forma de "convidar alguém pro Comitê" era dar acesso total. Isso forçava o Financeiro a uma escolha binária entre "dá acesso a tudo" ou "não deixa participar".

## As três opções consideradas

**A. Derivado da Equipe do projeto.** O membro é marcado como "restrito" sem lista explícita. Em runtime, "projetos do Felipe" = `equipe_do_projeto(projeto)` contém ele. Zero manutenção adicional. Mas é rígido: não dá para dizer "é da Equipe de 10 projetos, mas só decide em 3". Além disso, a troca do produtor de um job reconfigurava silenciosamente a caixa do Comitê — surpresa sem pedido.

**B. Lista escolhida manual.** O cadastro do Comitê tem seletor de projetos sem relação com a Equipe. Totalmente flexível, mas vira uma lista paralela a ser mantida: projeto novo, Felipe entra na Equipe, alguém precisa lembrar de ir no Comitê e acrescentar.

**C. Híbrido — escolhida.** O default do seletor é a Equipe do usuário (projetos onde ele é criador, GP, produtor ou acréscimo manual de equipe). O Financeiro ajusta nesse seletor: marca, desmarca, acrescenta outros. A lista final é salva e vira a verdade em runtime. A Equipe só alimenta o default visual; não é lida em runtime para decidir acesso.

Escolhida C: zero cadastro extra no caso comum (Felipe = Equipe dele), permite ajuste fino ("Equipe + 2 projetos" ou "Equipe menos 1") e a regra de acesso em runtime permanece simples — lê só `comite_membros_projetos`.

## O que mudou no modelo

- **`comite_membros.escopo text`** — coluna nova com valores `'todos'` (default, igual ao comportamento anterior) ou `'projetos'`. Backfill implícito pelo `default 'todos'`: toda linha existente continua com escopo total, sem UPDATE explícito. Zero regressão.

- **`comite_membros_projetos (membro_id, projeto_id, tenant_id)`** — tabela nova com PK composta em `(membro_id, projeto_id)` e FKs `on delete cascade` para `comite_membros`, `projetos` e `tenants`. Linha só existe quando o membro tem escopo `'projetos'`. Projeto excluído ou membro removido limpa as filhas automaticamente pela cascata.

- **`comite_pedidos.projeto_id`** — coluna denormalizada nova, setada por trigger `before insert` lendo `orcamentos.projeto_id` (tipo `versao`) ou `jobs.projeto_id` (tipo `pp`). Backfill feito na mesma migration para linhas existentes. Evita função escalar dentro do `exists` da policy, eliminando nested loop nos 300+ pedidos da caixa.

- **`pode_decidir_no_comite(p_tenant_id, p_pedido_id default null)`** e **`is_comite_membro(p_tenant_id, p_pedido_id default null)`** — funções com assinatura ampliada. Sem `pedido_id` (compatibilidade com chamadas que apenas verificam "vê o módulo?"), retornam `true` para admin e para qualquer membro. Com `pedido_id`, cruzam o escopo do membro com o `projeto_id` denormalizado do pedido.

- **`equipe_do_usuario(p_user_id, p_tenant_id)`** — função canônica nova, retornando `setof uuid` (projeto_ids). Une `projetos.created_by`, `projeto_responsaveis.profile_id` (GP e produtor) e `orcamentos.produtor_id`. Alimenta o default do seletor na UI e fica disponível para outras frentes usarem a mesma verdade sem reescrever o UNION.

- **`comite_pedidos_select` (policy reescrita)** — filtra por escopo usando a coluna denormalizada: admin passa direto; membro `escopo='todos'` passa; membro `escopo='projetos'` só vê pedidos cujo `projeto_id` tem linha em `comite_membros_projetos` para ele.

- **Trigger `comite_pedido_guarda`** — passa a chamar `pode_decidir_no_comite(tenant_id, old.id)` no UPDATE para `'aprovado'`/`'devolvido'`, adicionando o `pedido_id` à validação. Projeto excluído que ainda tinha linha em `comite_membros_projetos` bloquearia a decisão — a FK `on delete cascade` evita o problema.

- **Policies de `comite_membros_projetos`** — SELECT para qualquer `is_tenant_member`; INSERT/DELETE só para quem tem `pode_decidir_no_comite(tenant_id)` (sem pedido — estamos decidindo quem é membro, não aprovando pedido). GRANT `select, insert, delete` para `authenticated`; nada para `anon`.

## Regras invariantes

- **Bypass de service role no trigger `comite_pedido_guarda` permanece como antes.** O bloco `auth.uid() is null` passa reto, consistente com o padrão do resto do sistema. Server Actions com service role são fronteira de confiança do próprio código. Se a política mudar um dia, muda em todo o banco junto. (Antonio, 2026-12-11.)

- **Projetos arquivados continuam no escopo.** Enquanto existir linha em `comite_membros_projetos` para aquele projeto, o membro decide — mesmo que o projeto esteja arquivado. Até o Financeiro tirar na mão. Menos surpresa que "arquivou = escopo evapora sozinho". (Antonio, 2026-12-11.)

- **Lista de projetos do membro é escolha do Financeiro, não espelho da Equipe.** Se Felipe sair da Equipe de um projeto que está no escopo dele, a linha no Comitê permanece. A Equipe só alimenta o default do seletor no formulário; não é lida em runtime.

- **Pedido de projeto sem membro no escopo cai para os admins.** Fluxo normal, sem aviso ("não é buraco"). O "basta um membro" da ADR 223 passa a ser lido como "basta um membro cujo escopo cobre aquele pedido".

- **Membro restrito só vê os pedidos do escopo.** O filtro é silencioso: o SELECT já devolve apenas o que o usuário pode decidir. Não acinzenta nem avisa sobre pedidos de fora.

## Interações

- **Admin** continua vendo tudo e decidindo tudo via `is_tenant_admin` — independente de escopo.
- **Freelancer** continua fora do Comitê.
- **Membro `escopo='todos'`** — comportamento idêntico ao anterior; nenhuma linha em `comite_membros_projetos` para ele.
- **Membro `escopo='projetos'`** — acesso restrito; qualquer tentativa de decidir pedido fora do escopo via RPC retorna erro 42501.
- **Auditoria:** `comite.membro_adicionado` passa a incluir `{ escopo, projetos_count }` no metadata; novo evento `comite.membro.escopo_alterado` com `{ antes, depois }`.

## UI

- **Botão "Adicionar"** no card Membros abre diálogo com seletor de usuário + componente `EditorEscopoMembro`. Radio "Em todos os projetos" (default) ou "Em projetos específicos". Quando "específicos": seção expandida com dois grupos — "Da Equipe dele (N)" pré-marcados e "Outros projetos" com busca. Botão "Adicionar" habilita só se houver ao menos 1 projeto selecionado no modo específico.
- **Cada membro na lista** exibe etiqueta de escopo: `Todos os projetos` (neutra, não clicável) ou `N projetos` (clicável, abre o mesmo editor pré-preenchido com a seleção atual).
- **Admin** sempre aparece com `Todos os projetos` neutro — a etiqueta explica que admin decide em tudo pela função, não por configuração; não é editável aqui.
