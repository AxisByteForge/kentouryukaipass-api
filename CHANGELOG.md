# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/);
versionamento segue [SemVer](https://semver.org/lang/pt-BR/).

O projeto ainda não tem releases marcadas com tag. As seções abaixo reconstroem a evolução a
partir do histórico do Git; as datas são as dos commits correspondentes.

## [Não publicado]

### 2026-12-14 — E-mails de acompanhamento do cadastro

- **"Cadastro enviado para análise"**: enviado quando o perfil completo entra na fila (primeiro envio
  completo, reenvio após recusa ou alteração de dado impresso depois de aprovado). Editar um cadastro
  que já estava em análise não reenvia.
- **"Cadastro aprovado: pague a anuidade"**: enviado ao aprovar, com botão para `/carteirinha` no site
  (o praticante entra com o código e paga por lá).
- Falha no envio só vai para o log (sem o endereço) e não desfaz o cadastro nem a aprovação
  (`src/services/notifications/notify-user.ts`). Templates em `src/infra/mail/resend.service.ts`,
  com layout comum ao e-mail do código.

### 2026-12-11 — Endereço e exclusão lógica de dojos, graduação travada

- **Endereço completo do dojo** (`zip_code`, `street`, `number`, `complement`, `neighborhood`; cidade/UF
  segue em `city`). Obrigatório ao criar; os dojos antigos ficam com `null` até serem editados.
- **Exclusão lógica de dojos** (`deleted_at`, `POST /admins/dojos/delete`): some das listas e do cadastro,
  mantém o vínculo dos praticantes; matriz não pode ser apagada. O nome só é único entre dojos ativos.
  Migration `0009_dojo_address_soft_delete`.
- **Graduação travada para o aluno** depois da primeira aprovação (`create-profile` → 422).
- **Remoção com anonimização** de sensei (`admins.deleted_at`, migration `0011_admin_soft_delete`,
  `POST /admins/team/delete`) e de praticante (`users.deleted_at`, migration `0012_user_removal`,
  `POST /admins/users/delete`, só presidente): apaga CPF, telefone, e-mail, foto e documento (inclusive no
  S3) de forma irreversível; o sensei mantém o nome ("Analisado por"), o aluno vira "Removido" e guarda só
  cardId, pagamento e dojo/faixa. O QR Code antigo mostra "cancelada" sem dados pessoais.
- **Foto do sensei** (`admins.photo_url`, migration `0010_sensei_photo`, `POST /admins/team/photo`): só no
  painel de senseis, para o presidente reconhecer cada um. Pasta `senseis/` do bucket de fotos.

### 2026-12-07 — Dojos, senseis e documento

- **Dojos cadastrados** (`dojos`) e escolha por `dojoId` no perfil; `GET /api/v1/dojos` público.
  Matriz: Puro Impacto (São Paulo/SP).
- **Papéis admin e sensei** (`admins.role`): sensei vê e decide só os alunos dos dojos dele;
  faixa preta e o próprio cadastro ficam com o admin; só o admin cancela carteirinha. Permissão
  lida do banco a cada requisição. Rotas `GET /admins/me`, `GET|POST /admins/dojos`,
  `POST /admins/dojos/update`, `GET|POST /admins/team`, `POST /admins/team/update`.
- **Vários senseis por dojo** (tabela `dojo_senseis`, migration `0008_dojo_senseis`, que substituiu
  `dojos.responsible_admin_id`). Só senseis podem ser vinculados (admin → 422).
- Papel `president` renomeado para `admin` (o valor antigo no banco é lido como admin).
- Sensei com **CPF** (validado, único) e **telefone** obrigatórios no cadastro.
- Filtros: `dojoId` e `rank` em `/admins/users/pending`; `dojoId`, `rank`, `card` e `reviewedBy`
  em `/admins/users`; `reviewBlockedBy` e `reviewedByName` nas respostas.
- **Documento com CPF (RG/CNH) obrigatório**: `POST /users/profile/document`, bucket privado,
  link de 15 min para o admin, apagado ao aprovar (`documentVerifiedAt`).
- Webhook responde 200 (ignora) para aviso IPN, pagamento inexistente e pagamento sem usuário.
- **Corrigido:** 500 "Failed query" depois de a Lambda ficar parada — conexão ociosa com o Neon é
  descartada após 1 min (`max: 1`). O 500 não devolve mais a mensagem interna do banco.

### 2026-12-04 — Produção

- Segredos no **SSM Parameter Store** (`/kentouryukaipass/prod/*`), carregados na primeira
  requisição; `npm run secrets:push` / `secrets:reload`. Role IAM reduzida ao mínimo.
- Domínios `pass.kentouryukai.com.br` (site) e `api.pass.kentouryukai.com.br` (API); e-mail do
  código com a marca, enviado pelo domínio próprio.
- Projeto renomeado para **Kentouryukai Pass** (stack `kentouryukaipass-api`).
- Valores da anuidade e prazo de desconto por variável de ambiente (`PRICE_*`, `DISCOUNT_DEADLINE`).
- Ordem das faixas do Kyokushin (Branca → Preta, sem Vermelha).
- Limpeza diária (EventBridge): códigos vencidos, contas abandonadas, fotos e documentos órfãos.
- Códigos de login fixos para a fase de testes (`TEST_*_LOGIN_*`, temporário).
- Recusa com motivo, reenvio, cancelamento/reativação de carteirinha, registro de quem decidiu.
- Logger redige e-mail, CPF, telefone, nascimento, tokens e chaves de documento.
- Um CPF por conta, com validação dos dígitos.
- Webhook do Mercado Pago valida `x-signature`.

### 2026-12-03

#### Adicionado

- Documentação para desenvolvimento assistido por IA: `CLAUDE.md` (e `AGENTS.md` apontando para
  ele), `docs/ARCHITECTURE.md`, `docs/CONVENTIONS.md`, `docs/PRD.md`, `docs/API.md`,
  `docs/DECISIONS.md` e `docs/TASKS.md`.
- `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md` e `.env.example`.
- Comandos de projeto em `.claude/commands/` para criar rota, revisar PR e gerar migration.
- `GET /api/v1/users/me` — perfil, status, `cardId`, pagamento e validade da carteirinha do
  usuário autenticado (consumido pelo site `ifkpass-web`).
- `GET /api/v1/cards/validate?cardId=` — rota **pública** de validação, aberta pelo QR Code do
  verso da carteirinha. Expõe só os dados da frente (sem CPF, e-mail, telefone ou nascimento).
- Validade da carteirinha: **12 meses a partir da aprovação do pagamento**. `paymentDetails`
  passa a guardar `paidAt` e `validUntil`; pagamentos antigos usam `paymentDetails.updatedAt`
  como data de pagamento (`src/shared/utils/getCardValidity.ts`).
- CORS no API Gateway (`corsPreflight`), com origens em `WEB_ORIGIN`.
- `back_urls` no checkout do Mercado Pago, apontando para `${WEB_APP_URL}/pagamento/retorno`.
- Índice único `users_card_id_idx` (migration `0004_card_id_unique_index`).

#### Alterado

- `README.md` reescrito: descrevia Cognito, DynamoDB, Terraform, autenticação por senha e rotas
  `/user/*` que não existem mais. Agora reflete Postgres + Drizzle, JWT próprio, login por código
  de e-mail e as rotas `/api/v1/*`.
- API Gateway trocado de REST API (`LambdaRestApi`) para HTTP API (`apigatewayv2.HttpApi`) em
  `iac/stacks/ifkpass-api-stack.ts`: mesma rota catch-all (proxy total para a Lambda), mesma URL
  base, zero mudança nos handlers (`payloadFormatVersion: VERSION_1_0`), custo de $1,00 em vez de
  $3,50 por milhão de requisições. Ver ADR-009 em `docs/DECISIONS.md`.

#### Corrigido

- `src/shared/utils/isDiscountAvailabre.ts` renomeado para `isDiscountAvailable.ts`
  (corrigido o erro de digitação no nome do arquivo). Imports e specs atualizados junto.
- **Segurança:** o código de login passou a ser vinculado ao usuário/admin dono dele.
  `findValidToken` filtra por `userId`/`adminId`; antes, um código válido de qualquer pessoa
  autenticava qualquer e-mail, inclusive de administrador.
- `markTokenAsUsed` marca o código pelo `id` do registro, não pelo valor — antes invalidava
  códigos iguais de outros usuários.
- `cardId` deixou de ser regerado a cada atualização de perfil, o que invalidaria o QR Code de
  carteirinhas já impressas.
- Gerar um novo checkout não apaga mais `paidAt`/`validUntil` de um pagamento já aprovado.
- Handlers autenticados aceitam o header `authorization` em minúsculas — o HTTP API entrega os
  headers assim, e só `Authorization` era lido.
- `npm run lint` não reformata mais os snapshots do Drizzle (`!drizzle` no `biome.json`).

---

## 2026-02-09

### Adicionado

- `GET /api/v1/admins/users/pending` — listagem paginada de cadastros aguardando aprovação.
- Campo `cardId` no usuário e em `paymentDetails`, usado como chave de idempotência do checkout.
- Resposta de `429` no signin passou a incluir `lastTokenTime` e `retryAfter`.

### Alterado

- Valores da anuidade: faixa Preta R$ 85 (com desconto) / R$ 105; demais faixas R$ 55 / R$ 85.

## 2026-02-08

### Adicionado

- `POST /api/v1/users/refresh-token`, revalidando o status do usuário antes de emitir novo par.

### Alterado

- Services migrados para o padrão `Either<Failure, T>`; erro de negócio deixou de usar `throw`.
- Configuração de JWT (expiração e prefixo do header) passou a vir de variáveis de ambiente.

## 2026-02-01

### Alterado

- **Autenticação reescrita para passwordless.** Login por código de 6 dígitos enviado por e-mail,
  com validade de 10 minutos, substituindo o fluxo com senha. Administradores passaram a viver em
  tabela própria, com `isAdmin` no payload do token.

### Removido

- Amazon Cognito e todo o fluxo de senha, verificação de e-mail e recuperação associado.

## 2026-01-30

### Alterado

- Roteamento consolidado em `src/index.ts` sob o prefixo `/api/v1`.
- Integração com Mercado Pago reescrita sobre `fetch`, sem SDK.
- Estrutura reorganizada em `handlers` / `services` / `infra` / `shared`.

## 2026-01-29

### Alterado

- ESLint + Prettier substituídos por **Biome**.
- Stacks CDK movidos para `iac/`.

## 2025-11

### Adicionado

- Pagamento da anuidade via Mercado Pago Checkout Pro, com webhook de confirmação.
- Schemas Drizzle para `users`, `admins` e `auth_tokens`.

### Alterado

- Persistência migrada de DynamoDB para **PostgreSQL com Drizzle ORM**.

## 2025-10

### Alterado

- Provisionamento migrado de Serverless Framework para **AWS CDK** (ver `README-CDK.md`).

## 2025-05

### Adicionado

- Versão inicial: cadastro de usuário, perfil, upload de foto em S3 e aprovação por administrador.
