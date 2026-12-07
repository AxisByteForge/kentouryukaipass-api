# CLAUDE.md

Instruções para agentes de IA trabalhando neste repositório.
Documentação de apoio em `docs/`. **Este arquivo é a fonte de verdade sobre como o código funciona hoje.**

## O que é

`kentouryukaipass-api` — API serverless do **Kentouryukai Pass**, carteirinha digital dos praticantes de karatê da Kentouryukai.
Cobre cadastro, login por código de e-mail, perfil do praticante, aprovação por administradores
e pagamento da anuidade via Mercado Pago.

Produto e regras de negócio: `docs/PRD.md`.

## Stack real

| Item | Tecnologia |
| --- | --- |
| Runtime | Node.js ≥ 24, TypeScript ESM, bundle CJS via `tsup` |
| Compute | **Uma única** AWS Lambda (`kentouryukaipass-api`) atrás de API Gateway proxy |
| Banco | **PostgreSQL** + Drizzle ORM (`postgres-js`) |
| Auth | **JWT próprio RS256** (`jsonwebtoken`) — código de 6 dígitos por e-mail, sem senha |
| E-mail | Resend |
| Storage | S3 (URL pré-assinada para foto de perfil) |
| Pagamento | Mercado Pago Checkout Pro (REST via `fetch`) |
| IaC | AWS CDK em `iac/` |
| Testes | Vitest |
| Lint/Format | **Biome** |

> ⚠️ **Não existe Cognito, DynamoDB, ESLint, Prettier ou Terraform neste projeto.**
> Se alguma documentação antiga mencionar isso, está errada — o código é a referência.

## Comandos

```bash
npm test                  # suíte completa (Vitest)
npm run test:watch        # modo watch
npm run test:coverage     # cobertura
npm run lint              # Biome format --write

npm run build:dev         # build com sourcemap
npm run build:prod        # build minificado + tsc --noEmit (type-check real)

npm run db:generate       # gera migration a partir dos schemas Drizzle
npm run db:migrate        # aplica migrations
npm run db:studio         # Drizzle Studio

npm run lambda:local .vscode/payloads/<arquivo>.json   # invoca a Lambda localmente
npm run lambda:create-user                             # atalhos prontos por fluxo

npm run cdk:diff          # diff da infra
npm run cdk:deploy        # build:prod + deploy
```

**Antes de concluir qualquer alteração:** `npm run lint && npm test && npm run build:prod`
(`build:prod` roda `tsc --noEmit`; é o único passo que faz type-check completo).

## Arquitetura em 30 segundos

```
API Gateway (proxy) → src/index.ts (tabela de rotas)
  → src/handlers/<rota>/     HTTP: valida com Zod, verifica JWT, traduz Either → resposta HTTP
    → src/services/<caso>/   regra de negócio pura, retorna Either<Failure, T>
      → src/infra/           Postgres/Drizzle, S3, Resend, Mercado Pago, JWT
         src/shared/         Either, Failure, utils, config
```

Regras de dependência:

- `handlers` → `services` → `infra`. **Nunca o inverso.**
- Handler não contém regra de negócio. Service não conhece `APIGatewayProxyEvent`.
- Toda integração externa fica em `src/infra/`.

Detalhes e diagrama: `docs/ARCHITECTURE.md`.

## Convenções inegociáveis

1. **Either em vez de throw.** Services retornam `Either<Failure, T>` (`left({ reason, statusCode })` /
   `right(valor)`). Nunca lance exceção para erro de negócio — handlers só tratam `ZodError`.
2. **Zod em todo input.** Schema declarado no handler, `schema.parse(JSON.parse(event.body || '{}'))`,
   `ZodError` traduzido por `mapZodErrorToFailure`.
3. **Rota nova = entrada em `src/index.ts`.** Esquecer isso dá 404 silencioso.
4. **Imports com alias `@/`** (`@/services/...`), nunca `../../..`.
5. **Teste junto do código:** `<nome>.service.spec.ts` ao lado do `.service.ts`.
   Mocke `@/shared/lib/db` — `src/infra/**` e `src/handlers/**` estão fora da cobertura.
6. **Formatação é do Biome**, não sua: aspas simples, sem trailing comma, 2 espaços, largura 80.
7. **Nunca logue dado sensível.** Use `logger` de `@/shared/utils/logger` (já redige campos de senha).
8. **Segredo só via env.** Nada hardcoded; `.env` é git-ignored e nunca deve ser commitado.

Guia completo com exemplo de handler novo: `docs/CONVENTIONS.md`.

## Armadilhas conhecidas deste repo

- `src/services/signin/signin-service.ts` — único service com hífen no nome
  (`signin-service.ts`, não `signin.service.ts`). O spec segue o mesmo padrão.
- `index.ts` faz `Promise.race` com um timeout de `getRemainingTimeInMillis() - 2000`.
  Resposta 408 vem daí, não do API Gateway.
- A Lambda tem timeout de 900s no CDK, mas o API Gateway corta em 29s. O valor do CDK engana.
- `findValidToken(code, owner)` exige o dono do código (`{ userId }` ou `{ adminId }`).
  Nunca volte a buscar o código só pelo valor — isso permitia entrar na conta de outra pessoa.
- O webhook do Mercado Pago valida o header `x-signature` (HMAC-SHA256 com
  `MERCADO_PAGO_WEBHOOK_SECRET`, em `src/shared/utils/verifyMercadoPagoSignature.ts`).
  Sem o secret configurado ele recusa tudo (`500`) — falha fechada, de propósito.
- O HTTP API entrega headers em **minúsculas**: leia `headers.Authorization ?? headers.authorization`.
- `cardId` é gerado uma única vez e está impresso no QR Code da carteirinha — não o regenere.
- Validade da carteirinha só via `getCardValidity` (`src/shared/utils/getCardValidity.ts`).
- Status: `pending | approved | rejected | revoked`. `revoked` = carteirinha cancelada pelo admin
  (motivo em `rejectionNote`). Status novo precisa ser tratado em `getCardValidity`, `pay-card`
  e na lista `USER_STATUSES`.
- `create-profile` muda status: recusado → `pending` (reenvio); aprovado → `pending` só se mudou
  dado impresso (`REVIEW_SENSITIVE_FIELDS` em `src/shared/utils/review.ts`).
- `GET /api/v1/cards/validate` é **pública**: nunca adicione CPF, e-mail, telefone ou
  nascimento à resposta (há spec garantindo isso).
- **Limpeza diária** (EventBridge, 06:00 UTC) chama a mesma Lambda com `{ job: 'daily-cleanup' }`
  (`src/handlers/daily-cleanup`, `src/services/daily-cleanup`). Apaga: códigos de login usados/vencidos
  há +24h; contas abandonadas (30 dias em `pending`, sem CPF, foto, pagamento ou revisão); fotos em
  `users/` que nenhum usuário referencia, com +24h. Fotos usam chave única por upload **de propósito**
  (o upload vai ao S3 antes do "Salvar"; sobrescrever trocaria a foto de um aprovado sem revisão) —
  não mude para chave fixa. Se o banco não tiver nenhuma foto em uso, a etapa das fotos não apaga nada.
- **Permissões de admin** (`admins.role`, regra em `src/shared/utils/adminScope.ts`): `admin` vê e
  decide tudo; `sensei` só vê e decide praticantes dos dojos em que é responsável
  (tabela `dojo_senseis`: um dojo pode ter vários senseis e um sensei vários dojos; `senseiIds` na
  edição substitui a lista inteira; só admins com papel `sensei` entram, admin → 422, porque já vê tudo). Faixa preta e o próprio cadastro do
  sensei (mesmo e-mail ou CPF) só o admin decide. Cancelar/reativar carteirinha e cadastrar dojos e
  admins: só admin. A permissão é lida do banco a cada requisição (`getAdminScope`), **não** do token.
  Aluno de outro dojo responde 404 na aprovação (não vaza que existe). Praticante sem dojo ou de dojo sem
  responsável: só o admin vê.
- **Dojo é lista** (`dojos`): o praticante manda `dojoId` no perfil; `users.dojo` guarda o nome impresso
  (renomear o dojo atualiza os alunos). Ainda aceita `dojo` em texto se bater com um nome cadastrado
  (apps antigos). Trocar de dojo devolve o cadastro para análise do sensei novo.
- Handlers novos de admin usam `adminHandler` (`src/handlers/_shared/admin-handler.ts`): token de admin,
  Either → HTTP e ZodError.
- **Documento com CPF (RG/CNH)** é obrigatório para todos: sem ele o cadastro não vai para análise
  (`create-profile` → 422) nem é aprovado (`approve-user` → 422). Upload por URL pré-assinada
  (`POST /api/v1/users/profile/document`) para o bucket **privado** `DOCUMENT_BUCKET_NAME`
  (criado no CDK; nunca use o bucket público das fotos). Chave `documents/<userId>/<uuid>.jpg`,
  validada como do próprio usuário e conferida no S3 antes de gravar. O admin vê por link temporário
  de 15 min (`documentUrl` na lista de pendentes). Ao aprovar, o arquivo é **apagado** e fica só
  `documentVerifiedAt`; recusa com motivo `document` também apaga. `documentKey` nunca sai na resposta
  (`withoutDocumentKey` → `documentPending`). Trocar o CPF exige documento novo. Rede de segurança:
  limpeza diária de órfãos (+24h) e expiração de 90 dias no bucket. CPF passa por validação de dígitos.
- **Conexão com o banco parada vira 500** ("Failed query"): o Neon encerra conexões ociosas e a Lambda
  congelada não percebe. `getDb` descarta a conexão sem uso há mais de 1 min (`DB_IDLE_RESET_MS`);
  não volte a criar o cliente uma vez só para sempre. Erro 500 responde só `internal server error`;
  a causa do Postgres vai para o log (`[handler] causa:`).
- O site que consome esta API fica em `../kentouryukaipass-web` (React + Vite).
- **Produção:** site `https://pass.kentouryukai.com.br` (é o endereço impresso no QR Code — não mude),
  API `https://api.pass.kentouryukai.com.br` (mapeada na raiz, sem o stage no caminho; o endereço
  `*.execute-api…/kentouryukaipass-api` também funciona). Domínio registrado no registro.br, DNS na zona
  Route 53 `kentouryukai.com.br` (`Z05944221UW8CNRHZNKRX`), onde também ficam os registros do Resend
  (`pass.kentouryukai.com.br`). `kentouryukai.com.br` e `www` redirecionam (301) para o `pass.`.

## Variáveis de ambiente

`DATABASE_URL`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY` (ambas base64 de chaves RSA), `JWT_EXPIRATION`,
`JWT_REFRESH_TOKEN_EXPIRATION`, `TOKEN_PREFIX`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`,
`PROFILE_BUCKET_NAME`, `DOCUMENT_BUCKET_NAME` (bucket privado dos documentos; em produção vem do
próprio CDK), `REGION`, `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_URL`, `MERCADO_PAGO_WEBHOOK_SECRET`,
`WEB_APP_URL` (retorno do checkout), `PRICE_COLORED`, `PRICE_COLORED_DISCOUNT`, `PRICE_BLACK`,
`PRICE_BLACK_DISCOUNT` e `DISCOUNT_DEADLINE` (anuidade e prazo do desconto, `MM-DD`; vazias usam os
padrões de `src/shared/lib/config/pricing.ts`). `WEB_ORIGIN` é lida só pelo CDK (origens do CORS).

**Segredos em produção ficam no SSM Parameter Store**, não nas variáveis da Lambda:
`DATABASE_URL`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `RESEND_API_KEY`, `MERCADO_PAGO_ACCESS_TOKEN`,
`MERCADO_PAGO_WEBHOOK_SECRET`, `TEST_LOGIN_CODE`, `TEST_ADMIN_LOGIN_CODE` — lista em `iac/secrets.ts`,
caminho `/kentouryukaipass/prod/<NOME>` (SecureString, grátis). A Lambda recebe só `SECRETS_PATH` e
`src/infra/secrets/load-secrets.ts` copia tudo para `process.env` na primeira requisição de cada
instância (antes de qualquer handler). Por isso **`db` é criado no primeiro uso** (`src/shared/lib/db`):
nada pode ler segredo de `process.env` na importação do módulo. Localmente (sem `SECRETS_PATH`) vale o `.env`.

- Cadastrar/atualizar a partir do `.env`: `npm run secrets:push` (ou `-- NOME` para um só).
- Mudou um segredo (console ou script)? A Lambda só relê ao reiniciar: `npm run secrets:reload`.
- Desligar os códigos de login de teste: apague os dois parâmetros `TEST_*_CODE` e rode `secrets:reload`.
- Segredo novo: adicione em `iac/secrets.ts` (nunca no `environment` do stack).

A configuração não secreta é repassada à Lambda em `iac/stacks/kentouryukaipass-api-stack.ts`.
**Variável nova precisa ser adicionada lá também**, senão existe local e some em produção.

## Git

- Branch de trabalho: `develop`. PRs de `develop` → `main`.
- Commits em **Conventional Commits** (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`).
- Não commite em `main` diretamente.

## Ao trabalhar aqui

- Leia o código antes de documentar ou afirmar comportamento. Este repo já teve documentação
  descrevendo uma arquitetura que não existia mais.
- Mudança de schema Drizzle exige `npm run db:generate` e commit da migration em `drizzle/migrations`.
- Não introduza dependência nova sem necessidade clara — o bundle inteiro vai para a Lambda.
- Ao mudar regra de negócio (valores, prazo de desconto, faixas), atualize `docs/PRD.md` no mesmo PR.
