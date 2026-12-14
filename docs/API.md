# Referência da API

Base URL de produção: **`https://api.pass.kentouryukai.com.br`** (domínio próprio mapeado na raiz).
O endereço `https://<api-id>.execute-api.us-east-1.amazonaws.com/kentouryukaipass-api` também funciona
(stage `kentouryukaipass-api`).

Todas as requisições e respostas são JSON. Envie `Content-Type: application/json`.
Rotas autenticadas exigem `Authorization: <TOKEN_PREFIX><accessToken>` (prefixo configurável por
ambiente, tipicamente `Bearer `). O HTTP API entrega os headers em minúsculas; os handlers leem
`Authorization` e `authorization`.

CORS: o API Gateway responde o preflight e libera `GET`, `POST`, `OPTIONS` com os headers
`Content-Type` e `Authorization` para as origens em `WEB_ORIGIN` (lida no `cdk deploy`).

Erro segue sempre o formato `{ "message": "<motivo>" }` (exceção: `429` do signin, com
`lastTokenTime` e `retryAfter`). Erro inesperado responde `500 { "message": "internal server error" }`
sem detalhes internos.

## Rotas

| Método | Caminho | Acesso |
| --- | --- | --- |
| POST | `/api/v1/users/signup` | pública |
| POST | `/api/v1/users/signin` | pública |
| POST | `/api/v1/users/auth` | pública |
| POST | `/api/v1/users/refresh-token` | pública (refresh token no corpo) |
| GET | `/api/v1/users/me` | praticante |
| POST | `/api/v1/users/profile` | praticante |
| POST | `/api/v1/users/profile/photo` | praticante |
| POST | `/api/v1/users/profile/document` | praticante |
| POST | `/api/v1/users/pay-card` | praticante |
| GET | `/api/v1/dojos` | pública (lista para escolher o dojo) |
| GET | `/api/v1/admins/me` | admin ou sensei |
| GET | `/api/v1/admins/users/pending` | admin ou sensei (escopo por dojo) |
| GET | `/api/v1/admins/users` | admin ou sensei (escopo por dojo) |
| POST | `/api/v1/admins/approve` | admin ou sensei (com travas) |
| POST | `/api/v1/admins/users/card-status` | **só admin** |
| GET | `/api/v1/admins/dojos` | **só admin** |
| POST | `/api/v1/admins/dojos` | **só admin** |
| POST | `/api/v1/admins/dojos/update` | **só admin** |
| POST | `/api/v1/admins/dojos/delete` | **só admin** (exclusão lógica) |
| GET | `/api/v1/admins/team` | **só admin** |
| POST | `/api/v1/admins/team` | **só admin** |
| POST | `/api/v1/admins/team/update` | **só admin** |
| POST | `/api/v1/admins/team/photo` | **só admin** (URL de envio da foto do sensei) |
| POST | `/api/v1/admins/team/delete` | **só admin** (remove o sensei: anonimiza) |
| POST | `/api/v1/admins/users/delete` | **só admin** (remove o praticante: anonimiza) |
| POST | `/api/v1/mercado-pago/webhook` | Mercado Pago (assinatura `x-signature`) |
| GET | `/api/v1/mercado-pago/return` | pública (retorno do checkout → site) |
| GET | `/api/v1/cards/validate` | pública (QR Code da carteirinha) |

"Admin ou sensei" = token com `isAdmin`. O papel (`admin`/`sensei`) e os dojos do sensei são lidos do
banco a cada requisição. "Só admin" responde `403 Only an admin can do this` para sensei.

---

## Autenticação

### POST `/api/v1/users/signup`

```json
{ "name": "João", "lastName": "Silva", "email": "joao@exemplo.com" }
```

Cria o praticante com status `pending` (e-mail normalizado em minúsculas).

- `201` → `{ "userId": "uuid" }` · `400` validação · `409` e-mail já cadastrado

### POST `/api/v1/users/signin`

```json
{ "email": "joao@exemplo.com" }
```

Gera e envia por e-mail o código de 6 dígitos (10 minutos). Vale para praticante e admin/sensei
(a tabela `admins` é consultada primeiro).

- `200` → `{ "message": "Email verified successfully" }`
- `404` e-mail não encontrado
- `429` → `{ "reason": "Too many login attempts", "statusCode": 429, "lastTokenTime": "...", "retryAfter": "..." }`

Falha do Resend é só registrada no log (o código fica gravado) — ver `docs/TASKS.md`.

### POST `/api/v1/users/auth`

```json
{ "email": "joao@exemplo.com", "code": "123456" }
```

- `200` → `{ "accessToken": "...", "refreshToken": "..." }`
- `400` código fora do formato · `401` código inválido, usado, expirado ou de outro e-mail ·
  `404` usuário não encontrado

O código só vale para quem o pediu (`findValidToken` filtra por `userId`/`adminId`). Na fase de testes,
os códigos fixos de `TEST_LOGIN_CODE`/`TEST_ADMIN_LOGIN_CODE` também são aceitos (ver `CLAUDE.md`).

### POST `/api/v1/users/refresh-token`

```json
{ "refreshToken": "..." }
```

- `200` → novo par · `401` token inválido/expirado · `403` usuário `pending` ou `rejected` · `404`

---

## Praticante

### GET `/api/v1/users/me`

Dados do próprio praticante. Admins não têm registro em `users` e recebem `404`.

- `200` → `id`, `name`, `lastName`, `email`, `status`, `birthDate`, `city`, `cpf`, `phone`, `dojoId`,
  `dojo`, `rank`, `sensei`, `photoUrl`, `cardId`, `paymentDetails`, `documentPending` (há documento
  aguardando análise), `documentVerifiedAt`, `reviewedAt`, `rejectionCategory`, `rejectionNote`,
  `resubmittedAt`, `createdAt`, `updatedAt` e:

```json
{
  "validity": {
    "isValid": true,
    "reason": "valid",
    "paidAt": "2026-03-05T14:00:00.000Z",
    "validUntil": "2027-03-05T14:00:00.000Z"
  }
}
```

`reason`: `valid` · `expired` · `unpaid` · `not_approved` · `revoked`. Regra em `getCardValidity`.
`documentKey` nunca é devolvido.

### POST `/api/v1/users/profile`

Completa/atualiza o perfil e gera o `cardId` na primeira vez (depois é mantido — está no QR Code).

```json
{
  "birthDate": "1990-01-01",
  "city": "São Paulo/SP",
  "cpf": "52998224725",
  "dojoId": "uuid-do-dojo",
  "rank": "Preta",
  "sensei": "Sensei Tanaka",
  "phone": "11999999999",
  "photoUrl": "https://...",
  "documentKey": "documents/<userId>/<uuid>.jpg"
}
```

- `cpf` precisa ter dígitos verificadores válidos e é único por conta.
- `dojoId` vem de `GET /api/v1/dojos`. Clientes antigos podem mandar `dojo` (texto) no lugar; só é
  aceito se bater com o nome de um dojo cadastrado.
- `documentKey` é a chave devolvida por `POST /users/profile/document` depois do upload. Obrigatório
  para ir à análise, a menos que o documento já tenha sido conferido (`documentVerifiedAt`) e o CPF
  não tenha mudado.
- `rank` é normalizado (`"faixa preta"` → `"Preta"`). `phone` é gravado só com dígitos.
- Quando o perfil completo entra em análise (primeiro envio completo, reenvio após recusa ou
  alteração de dado impresso depois de aprovado), o praticante recebe o e-mail **"Cadastro enviado
  para análise"**. Falha no envio não afeta a resposta.

Respostas:

- `200` → `{ "message": "Created", "status": "pending", "sentToReview": true }`
- `400` validação, CPF inválido, chave de documento inválida ou upload não encontrado no S3
- `401` token inválido · `404` usuário não encontrado · `409` CPF já está em outra conta
- `422` `Choose a dojo from the list` (dojo inexistente) ou
  `Identity document (RG or CNH with CPF) is required` ou
  `Rank can only be changed by an administrator` (veja abaixo)

**Graduação travada:** o aluno escolhe a `rank` no primeiro cadastro e pode corrigi-la enquanto nunca
foi aprovado. Depois da primeira aprovação (`documentVerifiedAt`, ou status `approved`/`revoked`) mandar
outra `rank` responde `422`: a faixa define a anuidade e vem impressa na carteirinha. Voltar para
`pending` por outra alteração não destrava. Hoje não existe tela/rota para o admin trocar a faixa.

Status depois de salvar:

- `rejected` → volta para `pending` com `resubmittedAt` (o motivo anterior fica para o admin ver).
- `approved` → volta para `pending` **só** se mudou dado impresso (`birthDate`, `cpf`, `dojo`, `rank`,
  `sensei`, `photoUrl`). Telefone e cidade não passam por nova análise.
- `pending` e `revoked` → mantêm o status.

### POST `/api/v1/users/profile/photo`

Sem corpo. URL pré-assinada para enviar a foto direto ao bucket público de fotos. A chave muda a cada
envio: `users/<userId>/profile-photo-<timestamp>.jpg`.

- `201` → `{ "photoUrl": "https://...", "uploadUrl": "https://..." }`

O cliente faz `PUT` em `uploadUrl` com `Content-Type: image/jpeg` (expira em 1 hora).

### POST `/api/v1/users/profile/document`

Sem corpo. URL pré-assinada para enviar a foto do RG/CNH ao bucket **privado** de documentos.

- `201` → `{ "documentKey": "documents/<userId>/<uuid>.jpg", "uploadUrl": "https://..." }`
- `500` bucket de documentos não configurado

O cliente faz `PUT` em `uploadUrl` (`image/jpeg`) e depois manda `documentKey` no `POST /users/profile`.

### POST `/api/v1/users/pay-card`

```json
{ "action": "generate-checkout" }
```

`action`: `create` | `generate-checkout` (geram a preferência) | `complete-payment` (usado pelo webhook).

- `200` → `{ "checkoutUrl": "https://...", "sandBoxUrl": "https://..." }`
- `403` usuário `pending`, `rejected` ou `revoked` · `404`

Pagamento aprovado grava `paymentDetails.paidAt` e `validUntil` (+12 meses). Com `WEB_APP_URL`, a
preferência volta para o site via `GET /mercado-pago/return`.

---

## Dojos (público)

### GET `/api/v1/dojos`

Lista para o praticante escolher o dojo (matriz primeiro, depois por nome).

- `200` → `{ "dojos": [{ "id": "uuid", "name": "Puro Impacto", "city": "São Paulo/SP", "isHeadquarters": true, "senseis": [{ "id": "uuid", "name": "Fulano de Tal" }] }] }`

`senseis` traz só `id` e `nome` dos responsáveis (o site usa para o praticante escolher o sensei do dojo;
lista vazia = dojo cuidado pelo presidente). Não expõe CPF, e-mail, telefone nem contagem de alunos.

---

## Admin e sensei

### GET `/api/v1/admins/me`

- `200` → `{ "id", "name", "lastName", "email", "role": "admin" | "sensei", "dojos": [{ id, name, city, isHeadquarters }] }`
  — admin recebe todos os dojos; sensei, só os dele.

### GET `/api/v1/admins/users/pending`

Query: `limit` (1–100, padrão 50), `offset`, `dojoId` (uuid, ou `none` = sem dojo, só admin) e
`rank` (faixa exata, ex.: `Branca`, `Preta`). Ordem: do mais antigo para o mais novo.

- `200` → `{ "users": [...], "total": 42, "limit": 50, "offset": 0 }`. Cada usuário traz
  `documentUrl` (link temporário de 15 min para o RG/CNH, quando há documento pendente) e
  `reviewBlockedBy` quando **este** admin não pode decidir: `black_belt` ou `own_profile`.
- `403` sensei filtrando dojo que não é dele

### GET `/api/v1/admins/users`

Lista paginada em ordem alfabética, com a validade calculada e `reviewedByName` (quem decidiu).

Query: `status` (`pending` | `approved` | `rejected` | `revoked`), `search` (nome, e-mail ou `cardId`,
até 100 caracteres), `dojoId` (uuid ou `none`), `rank`, `card` (`valid` | `expired` | `unpaid`),
`reviewedBy` (uuid do admin), `limit` (1–100, padrão 20), `offset`.

- `200` → `{ "users": [{ ...perfil, "validity": { ... }, "reviewedByName": "..." }], "total": 47, "limit": 20, "offset": 0 }`
- `400` query inválida · `403` sensei filtrando dojo que não é dele

Sensei só recebe alunos dos dojos dele.

### POST `/api/v1/admins/approve`

```json
{
  "userId": "uuid",
  "status": "rejected",
  "rejectionCategory": "photo",
  "rejectionNote": "Foto escura, envie outra de frente"
}
```

- `status`: `approved` ou `rejected`.
- `rejectionCategory` (obrigatório na recusa): `photo`, `document`, `data_mismatch`, `rank_mismatch`,
  `not_recognized` ou `other`. `rejectionNote` (até 500) é obrigatório quando a categoria é `other`.
- Aprovar exige perfil completo **e** documento (pendente ou já conferido). Ao aprovar, o documento é
  apagado do S3 e fica `documentVerifiedAt`. Recusa com `document` também apaga o documento.
- Grava `reviewedBy` e `reviewedAt`.

Respostas:

- `200` → `{ "message": "User approved successfully" }` / `"User rejected successfully"`.
  Ao aprovar, o praticante recebe o e-mail **"Cadastro aprovado: pague a anuidade"**, com link para
  `/carteirinha` no site (falha no envio não desfaz a aprovação).
- `400` validação ou motivo ausente
- `403` sensei tentando decidir **faixa preta** ou **o próprio cadastro**
- `404` usuário não encontrado — ou aluno de dojo que não é do sensei (não revela que existe)
- `409` usuário não está `pending`
- `422` perfil incompleto ou sem documento

### POST `/api/v1/admins/users/card-status` — só admin

```json
{ "userId": "uuid", "action": "revoke", "reason": "Uso indevido em evento não autorizado" }
```

- `revoke`: só para `approved`; `reason` obrigatório (10–500). Status vira `revoked` e a validação
  pública passa a mostrar inválida na hora. Pagamento não é mexido. Motivo em `rejectionNote`.
- `reinstate`: só para `revoked`; volta para `approved` e limpa o motivo.

- `200` → `{ "message": "Card cancelled", "status": "revoked" }` · `400` · `403` sensei · `404` · `409`

### POST `/api/v1/admins/users/delete` — só admin

```json
{ "userId": "uuid" }
```

Remove um praticante **apagando os dados pessoais, de forma irreversível** (anonimização): nome (vira
`Removido`), e-mail (`removido-<id>@removido.invalid`, então a pessoa pode se cadastrar de novo), CPF,
telefone, nascimento, cidade, sensei, motivos de recusa, códigos de login e a **foto e o documento no S3**.
Ficam o `cardId`, dojo e faixa, quem revisou e o **registro de pagamento** (obrigação contábil). A conta
passa a `revoked` e some das listas, do login e da edição. `GET /cards/validate` de um QR Code antigo
responde `isValid: false`, `reason: "revoked"` **sem nenhum dado pessoal**.

Só o admin (presidente); sensei recebe `403`. Se apagar o arquivo no S3 falhar, a remoção vale mesmo assim
e a limpeza diária remove o arquivo órfão em até 24h.

- `200` → `{ "message": "Removed" }` · `400` · `403` sensei · `404` não existe ou já foi removido

### GET `/api/v1/admins/dojos` — só admin

- `200` → `{ "dojos": [{ "id", "name", "city", "isHeadquarters", "zipCode", "street", "number", "complement", "neighborhood", "senseis": [{ "id", "name" }], "practitioners": 12 }] }`
- Dojos apagados (exclusão lógica) não aparecem. Os campos de endereço vêm `null` nos dojos criados
  antes de existir endereço.

### POST `/api/v1/admins/dojos` — só admin

```json
{
  "name": "Dojo Centro", "city": "Taubaté/SP", "senseiIds": ["uuid-do-sensei"],
  "zipCode": "12010-000", "street": "Rua das Flores", "number": "45",
  "complement": "Sala 2", "neighborhood": "Centro"
}
```

- Endereço completo obrigatório (`complement` é opcional). `zipCode` aceita com ou sem hífen e é
  guardado só com os 8 dígitos; a cidade/UF fica em `city`.
- `201` → o dojo (mesmo formato da lista)
- `400` validação (ex.: CEP sem 8 dígitos) · `404` sensei não encontrado · `409` já existe dojo ativo
  com esse nome · `422` `Only senseis can be assigned to a dojo` (admin já vê todos)

### POST `/api/v1/admins/dojos/update` — só admin

```json
{ "dojoId": "uuid", "name": "Novo nome", "city": "Taubaté/SP", "senseiIds": [], "street": "Rua Nova" }
```

Campos opcionais (inclusive os do endereço; o que não vier não muda). `senseiIds` informado
**substitui a lista inteira** (`[]` tira todos; o dojo fica com o admin). `complement: ""` apaga o
complemento. Renomear atualiza o nome impresso de todos os alunos do dojo.

- `200` → o dojo · `404` dojo ou sensei não encontrado · `409` nome repetido · `422` admin na lista

### POST `/api/v1/admins/dojos/delete` — só admin

```json
{ "dojoId": "uuid" }
```

Exclusão **lógica** (`deleted_at`): o dojo some da lista pública, das listas do admin e do escopo dos
senseis, e deixa de valer para cadastro. Os praticantes continuam apontando para ele (o nome já está
impresso na carteirinha) e, na próxima vez que salvarem o perfil, precisam escolher outro dojo
(`422 Choose a dojo from the list`). O nome pode ser reutilizado por um dojo novo. A matriz não pode ser
apagada.

- `200` → `{ "message": "Deleted" }` · `400` · `403` sensei · `404` dojo não existe ou já foi apagado ·
  `422` `The headquarters dojo cannot be deleted`

### GET `/api/v1/admins/team` — só admin

- `200` → `{ "admins": [{ "id", "name", "lastName", "email", "cpf", "phone", "role", "photoUrl" }] }`
  (`cpf`/`phone` só dígitos; vazios em cadastros antigos; `photoUrl` é `null` até enviarem a foto)

### POST `/api/v1/admins/team` — só admin

Cadastra um acesso (o site cadastra sempre `sensei`).

```json
{ "email": "sensei@exemplo.com", "name": "Marcos", "lastName": "Tanaka", "cpf": "529.982.247-25", "phone": "(11) 98765-4321", "role": "sensei" }
```

- `cpf` validado e gravado só com dígitos; `phone` com 10 ou 11 dígitos; `role` padrão `sensei`.
- `photoUrl` (opcional): a URL devolvida por `POST /admins/team/photo`. Só aceita URLs da pasta
  `senseis/` do bucket de fotos (outra → `400`).
- `201` → o membro · `400` validação · `409` e-mail já é de um admin, e-mail já é de um praticante
  (o login de admin vem primeiro e ele perderia a carteirinha) ou CPF já está em outro acesso

### POST `/api/v1/admins/team/update` — só admin

```json
{ "memberId": "uuid", "name": "Marcos", "lastName": "Tanaka", "cpf": "52998224725", "phone": "11987654321", "photoUrl": "https://…/senseis/<uuid>/photo-<ts>.jpg" }
```

E-mail e papel não mudam por aqui. `photoUrl` é opcional: ausente mantém a foto atual (não há remoção).

- `200` → o membro · `400` · `404` · `409` CPF já está em outro acesso

### POST `/api/v1/admins/team/delete` — só admin

```json
{ "memberId": "uuid" }
```

Remove um sensei **apagando os dados pessoais, de forma irreversível** (anonimização): CPF, telefone, foto
(também apagada do S3) e e-mail (vira `removido-<id>@removido.invalid`). O **nome fica**, só para o
"Analisado por X" dos cadastros que ele decidiu. Ele perde o acesso na hora (login, refresh e token),
some das listas e é solto dos dojos (que ficam com o presidente). O mesmo e-mail pode ser cadastrado de
novo, mas como um acesso novo. Só senseis são removidos (admin não), e ninguém remove a si mesmo.

- `200` → `{ "message": "Deleted" }` · `400` · `403` sensei · `404` não existe ou já foi removido ·
  `422` `Only senseis can be deleted` / `You cannot delete yourself`

### POST `/api/v1/admins/team/photo` — só admin

Sem corpo. URL pré-assinada (PUT, `image/jpeg`) para enviar a foto de um sensei ao bucket público de
fotos, na pasta `senseis/<uuid>/photo-<ts>.jpg` (separada de `users/`, que a limpeza diária varre).
Depois do envio, mande a `photoUrl` em `POST /admins/team` ou `/admins/team/update`. A foto só aparece no
painel do admin; fotos trocadas ficam no bucket (não há limpeza automática da pasta `senseis/`).

- `201` → `{ "photoUrl": "https://…", "uploadUrl": "https://…" }` · `403` sensei

---

## Pagamento e validação

### POST `/api/v1/mercado-pago/webhook`

`notification_url` da preferência. Ordem:

1. Aviso no formato antigo (IPN, `topic` sem `type`) → `200` ignorado (o MP manda os dois formatos;
   o novo, assinado, faz o trabalho).
2. Valida `x-signature`: HMAC-SHA256 com `MERCADO_PAGO_WEBHOOK_SECRET` sobre
   `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` (`data.id` da query, fallback `body.data.id`).
   Inválida → `401`; sem secret → `500`.
3. Sem id de pagamento → `400`.
4. Pagamento inexistente no MP ou sem usuário do sistema → `200` ignorado (não-2xx gera reenvio
   por dias).
5. Conclui via `payCard({ action: 'complete-payment' })` (idempotente por `paymentId` + status).

- `200` → `{ "message": "Payment synchronized successfully.", "result": {...} }`

### GET `/api/v1/mercado-pago/return`

`back_url` do checkout. Responde `302` para `${WEB_APP_URL}/pagamento/retorno`, repassando só
`status`, `collection_status`, `payment_id`, `collection_id`, `preference_id`, `merchant_order_id` e
`payment_type` (destino fixo, sem open redirect). `500` sem `WEB_APP_URL`.

### GET `/api/v1/cards/validate?cardId=<cardId>`

Pública, usada pela página `/validar/:cardId` (QR Code do verso).

- `200` → `cardId`, `isValid`, `reason`, `validUntil`, `name`, `lastName`, `photoUrl`, `rank`, `dojo`,
  `city`, `sensei`, `checkedAt`. **Nunca** CPF, e-mail, telefone, nascimento, `status` ou pagamento.
  `Cache-Control: no-store`.
- `400` `cardId` ausente ou fora do formato `KTY-<ano>-<uuid>` · `404`

## Mapeamento de status do Mercado Pago

| Status recebido | Status interno |
| --- | --- |
| `approved` | `approved` |
| `rejected`, `cancelled`, `refunded`, `charged_back` | `rejected` |
| `pending`, `in_process`, `in_mediation`, demais | `pending` |

## Respostas globais

| Código | Quando |
| --- | --- |
| `404 router not found` | Método + caminho não registrado em `src/index.ts` |
| `408 timeout` | Handler excedeu o tempo restante da Lambda menos 2s |
| `500 internal server error` | Erro inesperado (a causa vai só para o log) |

## Testando localmente

```bash
npm run lambda:local .vscode/payloads/create-user-payload.json
```
