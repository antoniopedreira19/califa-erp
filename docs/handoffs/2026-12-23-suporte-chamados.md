# Suporte / Chamados internos (2026-12-23)

> Antes, dúvidas, erros e pedidos de ajuste chegavam por mensagem solta. Agora toda tela logada tem a aba "Ajuda", que abre um chamado com a tela de origem, e o Administrador atende numa fila em `/suporte`.

## O que muda pro negócio

Qualquer pessoa (fora do papel Colaborador) abre um chamado sem sair da tela onde está. O sistema guarda quem abriu, o perfil e a tela. O Administrador vê a fila, troca o status e responde na conversa; o usuário acompanha em "Meus chamados". A regra está na [decisão 352](../decisions/352-suporte-chamados-internos.md).

## Estado atual

- **Aba "Ajuda"** na borda direita (`components/suporte/botao-suporte.tsx`, montada em `app/(app)/layout.tsx`). O módulo vem pré-preenchido pela rota (`moduloDaRota` em `lib/suporte/chamados.ts`).
- **`/suporte`:** fila geral para o Administrador (contadores por status, filtros por status, módulo e prioridade, troca de status na linha); "Meus chamados" para os outros papéis. O painel do chamado carrega a conversa pela action `carregarChamado`.
- **Anexos:** PDF ou imagem, até 8 MB, no bucket privado `chamados-anexos` (`<tenant>/<chamado>/<id>.<ext>`). Sobem pelo navegador depois que o chamado ou a resposta existem (`enviarAnexos`); abrem por URL assinada de 5 minutos.
- Conferido no Sandbox com admin, GP e produtor: abertura com anexo, troca de status, resposta do suporte, volta automática para "Em atendimento", resolvido fechado para o usuário, e o GP sem acesso ao chamado do produtor nem pelo link direto. O chamado #1 de teste ficou no Sandbox.

## Decisões que vão importar amanhã

- **As regras de status vivem no banco** (`chamado_abrir`, `chamado_responder`, `chamado_trocar_status`, security definer). `authenticated` não tem insert nem update em `chamados` e `chamado_mensagens`: mudar o fluxo é mudar a função, não a tela.
- **Troca de status é uma linha da conversa** (`chamado_mensagens.tipo = 'status'`). A lista lê `qtd_mensagens` e `ultima_resposta_do_suporte`, mantidas por `chamado_responder`, para não carregar a conversa.
- **O número do chamado é global** (identity), não por tenant: o primeiro do Sandbox foi o #1 e a produção continua a sequência.
- **A tabela da lista tem largura mínima** (1.340 px na fila, 1.100 px em "Meus chamados"): abaixo disso a coluna Chamado, a única sem largura fixa, sumiria. Em tela estreita a caixa rola de lado.
- Auditoria: `suporte.chamado_aberto` e `suporte.status_alterado`.

## O que fica pra próxima sessão

- Não há aviso de resposta nova fora da tela `/suporte` (badge na aba ou e-mail). Entra se o time sentir falta.
