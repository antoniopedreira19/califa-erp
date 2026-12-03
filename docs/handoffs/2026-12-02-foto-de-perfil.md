# Foto de perfil no /perfil (2026-12-02)

> A pessoa troca a própria foto no **Editar** do /perfil, e ela aparece no cabeçalho do perfil e no avatar do rodapé da barra lateral. É a **mesma foto** do cadastro de boas-vindas. Regra completa na decisão [294](../decisions/294-foto-de-perfil-no-editar.md).

## O que muda pro negócio

- Quem já enviou a "Foto do perfil" no cadastro de boas-vindas (92 pessoas com login na produção em 02/12/2026) passa a aparecer com ela no cabeçalho e na barra lateral, sem fazer nada.
- No Editar, uma área "Foto de perfil" no topo do formulário: adicionar, trocar (com recorte) e remover. JPG, PNG ou WebP até 5 MB.
- Cada pessoa troca só a própria foto, sem aprovação do RH.

## Estado atual

- `lib/perfil/foto-de-perfil.ts` (+ teste): limites do arquivo e `urlDaFotoDePerfil` (HEIC fica nas iniciais).
- `app/(app)/perfil/foto-de-perfil.tsx`: `AvatarPerfil`, `CampoFotoPerfil` e o diálogo "Ajustar foto".
- `app/(app)/perfil/editar-meus-dados-drawer.tsx`: a área de foto no topo; ao salvar, sobe o JPEG e chama `definirMinhaFotoDePerfil`.
- `app/(app)/perfil/actions.ts` › `definirMinhaFotoDePerfil`: grava `colaboradores.foto_path` pela RPC `atualizar_meu_perfil_colaborador`, apaga as fotos anteriores e audita.
- `app/api/perfil/foto/route.ts`: serve a foto da própria pessoa, reduzida a 192×192 pelo Storage, com cache de um ano.
- `app/(app)/layout.tsx` + `components/sidebar.tsx`: o avatar do rodapé mostra a foto.
- `app/(app)/_boas-vindas/actions.ts` › `removerDocumentoDoMeuPerfil`: remover a foto pelo card Documentos também limpa `foto_path`.

## Teste no Sandbox

- Login de teste `colaborador@sandbox.local`, vinculado pela tela do RH ao colaborador fictício **COLABORADOR 901 EXEMPLO** (criado pela tela "Novo colaborador"). Entrada: `node .claude/sandbox/entrar-no-sandbox.mjs colaborador`.
- O papel dele está como **Produtor**, para mostrar a barra lateral (o papel Colaborador não tem barra lateral).

## Achado fora desta entrega

- ⚠️ **O Editar não grava contato, endereço, banco nem PIX para quem não é admin nem RH (2026-12-02).** `editarMeuPerfil` faz `update` direto em `colaboradores`, e o RLS (`colaboradores_update`) só aceita admin e RH: o update atinge 0 linhas, a janela fecha sem erro e nada muda. Reproduzido no Sandbox com o papel Colaborador (telefone). A foto não tem o problema porque grava pela RPC. Não corrigido aqui: é do módulo do Antonio.
