# 347 — A foto do colaborador é servida pronta, sem Storage Image Transformations

**Data:** 2026-12-22
**Status:** aceita e implementada em 22/12/2026.
**Quem decidiu:** Daniel, no incidente que tirou o ERP do ar na tarde de 22/12/2026.
**Relaciona-se com:** [294](294-foto-de-perfil-no-editar.md) (a foto de perfil é o documento `tipo = 'foto'` em `colaboradores_documentos`).

## O problema

O Supabase Pro inclui 100 **imagens-origem transformadas** por ciclo de cobrança. Transformação aqui é o `?transform={width,height,resize}` do `storage.download`: o Storage redimensiona o arquivo on-the-fly. As duas rotas que servem o avatar (`/api/perfil/foto` e `/api/rh/colaboradores/[id]/foto`) pediam a miniatura 192×192 por aí, uma vez por imagem-origem por ciclo.

Em 22/12/2026, na véspera do fim do ciclo, o contador foi de 100 para **101**. Com Spend Cap ligado (padrão do plano Pro), o Supabase cortou o acesso ao projeto inteiro em vez de cobrar o excedente — Postgres, Auth, Data API, Storage, tudo passou a responder 522 do Cloudflare. O middleware do Vercel ficou travado esperando o Auth e devolveu 504 em qualquer rota autenticada. Overage real: **US$ 0,005**. Tempo fora: ~1h30.

Causa raiz do uso alto: o cadastro de boas-vindas aceita a foto original do celular (até 8 MB), e as rotas resolviam o tamanho pedindo redução ao Storage. Cada colaborador aberto na ficha somava 1 na cota. 105 colaboradores com foto, ~100 aparecendo nas telas no mês.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Zero transformação em runtime | As rotas `/api/perfil/foto` e `/api/rh/colaboradores/[id]/foto` servem o arquivo **direto** do bucket, sem `transform`. O contador do Supabase não sobe mais com uso normal. |
| D2 | Foto nasce pequena no upload | O "Editar foto" do /perfil já gerava JPEG 400×400 no canvas (294); o cadastro de boas-vindas agora faz o mesmo em `upload-documento-cliente.ts` quando o MIME é JPG/PNG/WebP. HEIC/HEIF continua subindo original e a UI mostra iniciais (não dá pra decodificar no canvas). |
| D3 | 400×400 é o tamanho único | Antes a rota reduzia pra 192×192 pedindo ao Storage. Como o Editar já produzia 400×400 (dobra a escala do avatar da sidebar), ficamos com esse tamanho pra tudo. `object-cover` na tag `<img>` resolve o encaixe. |
| D4 | Fotos legadas entram num backfill | As ~100 fotos antigas (originais de até 8 MB no bucket) são encolhidas por `scripts/encolher-fotos-legadas.ts`, que usa `sharp` no servidor. Idempotente (pula quem já é menor que 400×400), preserva o `foto_path` (não invalida cache do navegador). Precisa `SUPABASE_SERVICE_ROLE_KEY` porque escreve em pasta de outro colaborador. |
| D5 | Spend Cap desligado | A trava do plano, que cortava o projeto quando passava de 100 imagens, ficou desligada. Overage vira centavos na fatura em vez de outage. |

## Implementação

- `app/api/perfil/foto/route.ts`, `app/api/rh/colaboradores/[id]/foto/route.ts`: removido o `transform` do `.download()`. Serve o arquivo bruto; `Cache-Control: private, max-age=31536000, immutable` continua igual (URL versionada por `?v=<nome do arquivo>` já cuida da invalidação).
- `lib/perfil/upload-documento-cliente.ts`: `encolherFotoParaAvatar()` carrega o arquivo em `createImageBitmap`, redimensiona em canvas 400×400 modo "cover" e retorna um `File` JPEG com qualidade 88%. Roda só quando `tipo === 'foto'` e o MIME está em `MIMES_REDIMENSIONAVEIS`. Se falhar decodificação, cai pro arquivo original (fallback silencioso — a UI vai mostrar iniciais pra foto quebrada).
- `scripts/encolher-fotos-legadas.ts`: dry-run por padrão, `--vale` pra aplicar, `--colaborador=<id>` pra testar um. Usa `sharp` com `.rotate()` (respeita EXIF), `fit: "cover"`, `mozjpeg: true`. Atualiza `arquivo_tamanho_bytes` e `mime_type` em `colaboradores_documentos` depois do upload. Usa `upsert: true` no mesmo path.
- `package.json`: `sharp ^0.33.5` em devDependencies, script `encolher:fotos-legadas` via `node --env-file=.env.local --import tsx`.

Nenhuma migration de banco. `foto_path` continua guardando um path só; `colaboradores_documentos` continua com uma linha por foto. O arquivo no bucket é que troca, no mesmo caminho.

## Conferido em 22/12/2026

- Supabase: desligar Spend Cap + restart do compute reviveu todos os serviços (health check zerou). `select now()` passou às 17:19 BRT, ~1h20 após o início do 522.
- Typecheck limpo após `npm install sharp`.
- Lint sem warnings nas rotas e no cliente alterados.
- Backfill: **não rodado** ainda. O script existe, está idempotente, mas espera janela de operação. Enquanto não rodar, as fotos legadas de 8 MB seguem no bucket — o cache de 1 ano do navegador segura o impacto.

## Fica de fora

- O backfill real das ~100 fotos legadas (D4). Rodar `npm run encolher:fotos-legadas` (dry-run) → revisar → `-- --vale`.
- Alerta de uso por email no painel do Supabase, para avisar quando alguma cota passar de 80% em vez de bater em 100% calado. Vale configurar na próxima sessão.
- Revisão das cotas do plano no próximo ciclo (reset em 24/12/2026): ver se vale subir o Pro, trocar o padrão de servir imagem ou nada.
- A auditoria das vulnerabilidades reportadas pelo `npm install sharp` (24 issues, nenhuma do `sharp`; dívida antiga de outras deps). Task separada.
