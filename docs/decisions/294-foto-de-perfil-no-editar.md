# 294 — Foto de perfil no Editar do /perfil

**Data:** 2026-12-02
**Status:** aceita e implementada em 02/12/2026 (conferida no Sandbox e testada pelo Gustavo no mesmo dia).
**Quem decidiu:** Gustavo (02/12/2026), sobre o protótipo interativo do /perfil. Escolheu a foto "no topo do formulário" do Editar e respondeu as regras abaixo. Diante da foto que já existia no cadastro de boas-vindas, escolheu **"Sim, a mesma"**.
**Migrations:** nenhuma.
**Relacionadas:** o cadastro de boas-vindas (`app/(app)/_boas-vindas/`, migration `20261116700001_perfil_colaborador_dados_e_documentos.sql`), que já tinha a "Foto do perfil (opcional)".

## O problema

O cabeçalho do /perfil e o avatar do rodapé da barra lateral mostravam só as iniciais. O cadastro de boas-vindas já pedia uma "Foto do perfil", e na produção 93 colaboradores (92 com login) já a tinham enviado, mas ela não aparecia em nenhuma tela: era só um documento do tipo "Foto". Também não havia como trocar a foto depois do cadastro.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Onde se troca | No **Editar** do cabeçalho do /perfil, numa área "Foto de perfil" **no topo do formulário**, antes das abas. Adicionar, trocar (com recorte: arrastar e zoom no quadrado do avatar) e remover. Nada é gravado até "Salvar alterações"; Cancelar, X, Esc e clique fora descartam. |
| D2 | Quem troca | **Cada pessoa só troca a própria foto.** O RH não troca a foto de ninguém por esta tela. |
| D3 | Onde aparece | No **cabeçalho do /perfil** e no **avatar do rodapé da barra lateral**, por enquanto. Sem foto, ficam as iniciais. |
| D4 | Aprovação | **Nenhuma.** A foto aparece assim que a pessoa salva. |
| D5 | Arquivo | **JPG, PNG ou WebP, até 5 MB.** O navegador recorta em quadrado e envia um **JPEG de 400×400** (alguns KB). |
| D6 | Qual foto | **A mesma do cadastro de boas-vindas**: o documento tipo "foto" em `colaboradores_documentos` (bucket `colaboradores-documentos`), com o atalho `colaboradores.foto_path`. Quem já enviou a foto no cadastro aparece com ela no primeiro dia. Fica **uma foto só** por pessoa: ao trocar ou remover no Editar, as fotos anteriores (arquivo e linha) são apagadas. |
| D7 | Fotos antigas | Servidas reduzidas (192×192) pela transformação de imagem do Storage, em `/api/perfil/foto`, com cache de um ano (o nome do arquivo vai na URL e muda a cada envio). As 5 fotos em **HEIC** do cadastro não abrem no navegador: ficam as iniciais até a pessoa trocar a foto no Editar. |
| D8 | Remoção pelo card Documentos | Remover a foto pelo card "Documentos" também tira a foto do cabeçalho e da barra lateral (volta às iniciais). |

## Como funciona

- **Gravação:** o Editar sobe o JPEG com `uploadDocumentoDoMeuPerfil` (o mesmo do cadastro) e chama `definirMinhaFotoDePerfil` (`app/(app)/perfil/actions.ts`). Essa ação grava `foto_path` pela RPC `atualizar_meu_perfil_colaborador`, a mesma do cadastro: o RLS de `colaboradores` só deixa admin e RH atualizarem a linha direto. Auditoria: `perfil.foto_alterada` / `perfil.foto_removida`.
- **Leitura:** `/api/perfil/foto` devolve só a foto da própria pessoa logada (sem parâmetro de quem). A URL vem de `urlDaFotoDePerfil` (`lib/perfil/foto-de-perfil.ts`).
- **Barra lateral:** o layout lê `colaboradores.foto_path` em paralelo com a leitura do Comitê (uma linha, pelo índice de `user_id`).
- **Quem não tem cadastro de colaborador** (admin sem vínculo) continua com as iniciais e sem a área de foto, como já era sem o botão Editar.
