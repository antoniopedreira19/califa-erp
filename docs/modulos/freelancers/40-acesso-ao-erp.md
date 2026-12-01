# Acesso do Freelancer ao ERP — Spec

> **Status**: **IMPLEMENTADO** em 2026-12-01.
>
> Permite ao RH convidar um freelancer para logar no ERP, a partir do perfil
> dele em `/freelancers/[id]`. Papel é fixo em `freelancer`. Fluxo análogo
> ao de `/rh/colaboradores` (ver `docs/modulos/rh/35-vinculo-colaborador-usuario.md`),
> mas simplificado: só "Convidar", sem "Vincular existente" e sem "Alterar
> papel".
>
> Fonte-verdade do subsistema. Toda decisão nova entra aqui.

## 1. Contexto e motivação

Antes desta feature, o RH não conseguia dar login ao freelancer sem passar
pelo admin em `/admin/usuarios` — página restrita a `activeRole === "administrador"`.
Resultado: freelancer dependia de intervenção manual do admin pra usar o ERP
(`/perfil`, solicitações, acompanhamento do próprio contrato).

Objetivo: dar autonomia ao RH para convidar freelancer **direto do cadastro**,
sem abrir mão da separação de papéis (RH não deve conseguir, acidentalmente
ou não, promover ninguém a admin/financeiro/rh por essa porta).

## 2. Escopo

**Dentro:**
- Botão "Convidar" no card "Acesso ao sistema" do perfil do freelancer.
- Fluxo de convite via Supabase Auth com role hardcoded em `freelancer`.
- Reaproveitamento transparente de profile existente que já é `freelancer`
  (sem reenviar convite).
- Recusa de email já cadastrado com outro papel, com mensagem orientando a
  procurar admin.
- Reenviar convite pendente.
- Desvincular (zera `user_id`, mantém profile + membership).

**Fora:**
- Buscar profile por nome/email pra vincular manualmente (sem UI de search).
  Decisão tomada em conversa de 2026-12-01: cenários reais de "vincular
  existente" são raros e todos caem no guard de role. Convite trata o caso
  de email já conhecido automaticamente.
- Alterar papel do freelancer — role é travada em `freelancer`. Promoção
  pra outro papel é fluxo do `/admin/usuarios`.
- Importação em massa de acessos para a base atual de freelancers.

## 3. Infraestrutura usada

### 3.1. Banco

Migration [`20261201980001_freelancers_user_id_e_self_select.sql`](../../../supabase/migrations/20261201980001_freelancers_user_id_e_self_select.sql):

- `freelancers.user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL`.
- `UNIQUE INDEX uniq_freelancers_user_id ON freelancers(user_id) WHERE user_id IS NOT NULL` — garante 1:1 freela ↔ usuário.
- Policy `freelancers_select_proprio`: o próprio freela logado lê o próprio registro (`user_id = (SELECT auth.uid())`). Sem isso, as policies existentes (admin/rh/financeiro, responsavel) não cobrem o freela lendo o próprio cadastro.

### 3.2. Helpers compartilhados

Reutilizados de [`lib/auth/convidar.ts`](../../../lib/auth/convidar.ts):

- `verificarEstadoEmailNoTenant(email, tenantId)` — devolve `sem_profile`
  ou `com_profile` com role/membership.
- `enviarConviteNovoUsuario({ email, nome, redirectTo, tenantId })` — chama
  `supabase.auth.admin.inviteUserByEmail`. Trigger `handle_new_user` cria
  o profile.
- `garantirMembershipTenant({ userId, tenantId, role })` — cria/reativa
  membership, **preservando role existente**.

E de [`lib/auth/acesso-colaborador.ts`](../../../lib/auth/acesso-colaborador.ts):

- `carregarAcessoColaborador(userId)` — devolve `invited_at`,
  `last_sign_in_at`, `email_confirmed_at`. Apesar do nome, é genérico (lê
  `auth.users` via service client). Reutilizado aqui sem wrapper.

### 3.3. Permissão

Nova entrada em [`lib/permissoes.ts`](../../../lib/permissoes.ts):

```ts
"freelancers.acessos.editar": ["administrador", "rh"]
```

Validada via `checarPermissao(session, "freelancers.acessos.editar")` no topo
de cada server action, e via `pode()` puro no server component pra decidir
renderizar o card.

## 4. Decisões travadas

### 4.1. Role é hardcoded em `freelancer`

A server action `convidarAcessoFreelancer` **não aceita** `role` como
parâmetro. Internamente passa `"freelancer"` para `garantirMembershipTenant`.
Motivo: impedir que RH (ou um bug de UI) promova alguém a admin/financeiro/rh
pela porta do módulo de freelancer. Promoção legítima é via `/admin/usuarios`.

### 4.2. Guard contra vínculo com role diferente

Se o email informado no convite já tem profile com role ≠ `freelancer` no
tenant, a action **recusa** com mensagem clara:

> "O email X já tem conta no sistema com outro papel (admin). Fale com um
> administrador se precisar vincular este usuário ao freelancer."

Isso complementa o §4.1: sem este guard, mesmo com role hardcoded, a chamada
a `garantirMembershipTenant` preservaria o papel existente — um admin
continuaria admin — mas o registro de freelancer ficaria apontando pro
profile dele, poluindo a base e abrindo caminho pra confusão operacional.

### 4.3. Fluxo único "Convidar", sem "Vincular existente"

Diferente de `/rh/colaboradores` (onde há botão separado de vincular +
search box de profiles), aqui há apenas **um botão**. A action trata três
casos:

- **Email livre** → envia convite novo + cria membership + vincula `user_id`.
  Cenário: `"convite_enviado"`.
- **Email tem profile freelancer no tenant** → só anexa `user_id`, não
  reenvia convite (profile já ativo). Cenário: `"vinculado_ja_existia"`.
- **Email tem profile com outro papel** → recusa (guard §4.2).

Motivo da simplificação: nos cenários reais listados na conversa de design
(2026-12-01), "vincular existente" cai no guard na maioria dos casos ou é
cenário de dado sujo. Convite direto cobre o fluxo normal e, quando o
email coincide com profile freelancer, resolve sozinho.

### 4.4. Três estados do card

| Estado | Detecção | Ações |
|---|---|---|
| **Sem acesso** | `freelancers.user_id IS NULL` | Convidar (desabilitado se não tem email cadastrado) |
| **Convite pendente** | `user_id` setado + `auth.users.last_sign_in_at IS NULL` | Reenviar convite · Cancelar convite (= desvincular) |
| **Vinculado** | `user_id` setado + `last_sign_in_at IS NOT NULL` | Desvincular |

Note que **não existe botão "Alterar papel"** — role é travada (ver §4.1).

### 4.5. Sincronização de `freelancers.email`

Se o RH convida com email diferente do cadastrado em `freelancers.email`,
o cadastro é atualizado automaticamente ao vincular. Mesma lógica do fluxo
de colaborador (ver §4.6 de `docs/modulos/rh/35-vinculo-colaborador-usuario.md`).

### 4.6. Desvincular não remove acesso ao ERP

Desvincular zera `freelancers.user_id`, mas **não** desativa o profile
nem o membership no tenant. O usuário continua logando — só perde o
atalho "esse login = esse registro de freelancer". Pra realmente tirar
acesso ao ERP, admin usa `/admin/usuarios` (inativar membership).

## 5. Arquivos criados/alterados

```
supabase/migrations/20261201980001_freelancers_user_id_e_self_select.sql  (novo)
lib/types.ts                                                               (+ user_id em Freelancer)
lib/permissoes.ts                                                          (+ freelancers.acessos.editar)
lib/auth/audit.ts                                                          (+ 3 acoes de auditoria)
app/(app)/freelancers/[id]/actions-acesso.ts                               (novo — 3 server actions)
app/(app)/freelancers/[id]/card-acesso.tsx                                 (novo — UI do card)
app/(app)/freelancers/[id]/modal-convidar-acesso-freelancer.tsx            (novo — modal de convite)
app/(app)/freelancers/[id]/page.tsx                                        (injeção do card no perfil)
```

## 6. Auditoria

Três eventos novos em `AuditAction`:

- `freelancer.convite_enviado` — emitido ao enviar convite para email livre,
  ou ao reenviar. Metadata: `{ email, user_id, role: "freelancer", actor_user_id, reenvio? }`.
- `freelancer.acesso_vinculado_existente` — emitido quando o email já tinha
  profile freelancer e só anexamos o `user_id`. Metadata: `{ email, user_id, role_final, role_preservada, actor_user_id }`.
- `freelancer.acesso_desvinculado` — emitido ao zerar `user_id`. Metadata: `{ user_id_removido, actor_user_id }`.

## 7. Como testar manualmente

Pré-requisito: logado como `rh` ou `administrador`.

1. **Convite novo** — ir a `/freelancers/[id]` de um freela sem `user_id`,
   com email cadastrado. Clicar "Convidar". Confirmar email no modal e
   enviar. Estado muda pra "Convite pendente". O email chega via Resend.
2. **Convite p/ email já existente como freelancer** — mesmo passo acima
   com um email que já é profile `freelancer` do tenant. Toast indica
   "Usuário já existia no sistema — vinculamos a este freelancer". Não
   chega email novo.
3. **Convite p/ email já existente com outro papel** — tentar convidar com
   email de admin/rh/financeiro. Action recusa com mensagem clara. Nada é
   alterado.
4. **Reenviar** — em convite pendente, clicar "Reenviar convite". Chega
   email novo.
5. **Cancelar convite / Desvincular** — clicar "Cancelar convite" ou
   "Desvincular" + confirmar. `freelancers.user_id` volta a `NULL`.
   Estado do card volta a "Sem acesso".
6. **Permissão** — logar como `financeiro` ou `produtor` no mesmo freela;
   o card não aparece.
