# AGENTS.md

Instruções para agentes de IA trabalhando neste repositório (`CLAUDE.md` apenas importa este arquivo com `@AGENTS.md`).
Documentação de apoio em `docs/`. **Este arquivo é a fonte de verdade sobre como o código funciona hoje.**
Última revisão geral: 2026-12-08.

## O que é

`kentouryukaipass-api` — API serverless do **Kentouryukai Pass**, carteirinha digital dos praticantes de
karatê da Kentouryukai. Cobre cadastro, login por código de e-mail, perfil do praticante com documento
(RG/CNH), aprovação por admins e senseis de cada dojo, pagamento da anuidade via Mercado Pago e validação
pública da carteirinha por QR Code.

- Produto e regras de negócio: `docs/PRD.md`.
- O site que consome esta API: `../kentouryukaipass-web` (React + Vite; tem o próprio `CLAUDE.md`).
- O app mobile antigo (`ifkpass-mobile`) **é responsabilidade do dono do projeto**; não mexa nele.

## Como trabalhar neste projeto (combinado com o dono)

- **Responda em português do Brasil.**
- O nome do produto é **Kentouryukai Pass** (não "IFK Pass"). A frente da carteirinha mostra
  "IFK - Kyokushin International Federation of Karate" e a logo IFK Brazil **de propósito** (filiação).
- Trabalhe na branch **`develop`** (nos dois repositórios). **Nunca commite em `main`.**
- Commits em Conventional Commits, com o trailer `Co-Authored-By: Claude <noreply@anthropic.com>`.
- **Deploy (API ou site) e qualquer alteração no banco de produção só com o "pode" explícito do dono**,
  a cada vez. Implemente, teste, commite e pergunte antes de publicar/aplicar.
- Push só quando o dono pedir/autorizar.
- **Nunca imprima segredo** (valores do SSM, `.env`, códigos de login de teste) em resposta, log ou commit.
  Scripts que precisam de segredo leem direto do SSM/`.env` sem ecoar.
- Não digite os códigos de login de teste no site de produção pelo navegador.
- **Mercado Pago está em produção (dinheiro real).** Não gere pagamentos de teste em produção.
- Não use fotos de pessoas reais em dados de teste.
- Antes de concluir qualquer alteração: `npm run lint && npm test && npm run build:prod`.

## Stack real

| Item | Tecnologia |
| --- | --- |
| Runtime | Node.js ≥ 24, TypeScript ESM, bundle CJS via `tsup` |
| Compute | **Uma única** AWS Lambda (`kentouryukaipass-api`) atrás de API Gateway HTTP API (proxy) |
| Banco | **PostgreSQL (Neon)** + Drizzle ORM (`postgres-js`) |
| Auth | **JWT próprio RS256** (`jsonwebtoken`) — código de 6 dígitos por e-mail, sem senha |
| E-mail | Resend (domínio `pass.kentouryukai.com.br`) |
| Storage | S3: bucket público de fotos + bucket **privado** de documentos (URL pré-assinada) |
| Pagamento | Mercado Pago Checkout Pro (REST via `fetch`) |
| Segredos | SSM Parameter Store (`/kentouryukaipass/prod/*`) |
| Agendamento | EventBridge (limpeza diária) |
| IaC | AWS CDK em `iac/` |
| Testes | Vitest (≈290 testes) |
| Lint/Format | **Biome** |

> ⚠️ **Não existe Cognito, DynamoDB, ESLint, Prettier ou Terraform neste projeto.**
> Se alguma documentação antiga mencionar isso, está errada — o código é a referência.

## Comandos

```bash
npm test                  # suíte completa (Vitest)
npm run lint              # Biome format --write
npm run build:prod        # build minificado + tsc --noEmit (único type-check completo)

npm run db:generate       # gera migration a partir dos schemas Drizzle (ver "Migrations" abaixo)
npm run db:studio         # Drizzle Studio

npm run lambda:local .vscode/payloads/<arquivo>.json   # invoca a Lambda localmente

npm run cdk:diff          # diff da infra
npm run cdk:deploy        # build:prod + deploy (pede confirmação de IAM)
npx cdk deploy --all --require-approval never          # deploy sem prompt (depois do build:prod)

npm run secrets:push      # envia segredos do .env para o SSM (ou -- NOME)
npm run secrets:reload    # força a Lambda a reler os segredos
```

## Arquitetura em 30 segundos

```
API Gateway (HTTP API, proxy) → src/index.ts (tabela de rotas)
  → src/handlers/<rota>/     HTTP: valida com Zod, verifica JWT, traduz Either → resposta HTTP
    → src/services/<caso>/   regra de negócio pura, retorna Either<Failure, T>
      → src/infra/           Postgres/Drizzle, S3, Resend, Mercado Pago, JWT, SSM
         src/shared/         Either, Failure, utils, config
```

- `handlers` → `services` → `infra`. **Nunca o inverso.** Handler não contém regra de negócio.
- Handlers de admin novos usam `adminHandler` (`src/handlers/_shared/admin-handler.ts`): verifica token
  de admin, traduz Either → HTTP e trata ZodError.
- Detalhes e modelo de dados: `docs/ARCHITECTURE.md`. Contrato das rotas: `docs/API.md`.

## Convenções inegociáveis

1. **Either em vez de throw** para erro de negócio (`left({ reason, statusCode })` / `right(valor)`).
2. **Zod em todo input**, no handler. `ZodError` → `mapZodErrorToFailure`.
3. **Rota nova = entrada em `src/index.ts`.** Esquecer dá 404 silencioso.
4. **Imports com `@/`**, nunca `../../..`.
5. **Teste junto do código** (`<nome>.service.spec.ts`). Mocke `@/shared/lib/db`.
6. **Formatação é do Biome**: aspas simples, sem trailing comma, 2 espaços, largura 80.
7. **Nunca logue dado sensível.** `logger` redige `SENSITIVE_KEYS` (cpf, phone, email, tokens, códigos,
   documentKey/documentUrl…). Campo sensível novo entra lá.
8. **Segredo só via env/SSM.** `.env` é git-ignored e nunca deve ser commitado.
9. **Erro 500 nunca devolve a mensagem interna** (responde `internal server error`); a causa do
   Postgres vai para o log como `[handler] causa:`.

Guia completo: `docs/CONVENTIONS.md`.

## Regras de negócio que mais pegam

- **Status:** `pending | approved | rejected | revoked`. Status novo precisa ser tratado em
  `getCardValidity`, `pay-card` e `USER_STATUSES`. Validade só via `getCardValidity`.
- **`cardId`** é gerado uma vez e está impresso no QR Code — nunca o regenere.
- **`create-profile`**: recusado → `pending` (reenvio); aprovado → `pending` só se mudou dado impresso
  (`REVIEW_SENSITIVE_FIELDS` em `src/shared/utils/review.ts`). Trocar de dojo também volta para análise.
- **Documento com CPF (RG/CNH)** obrigatório para todos: sem ele o cadastro não vai para análise
  (`create-profile` → 422) nem é aprovado (`approve-user` → 422). Upload por URL pré-assinada
  (`POST /users/profile/document`) para o bucket **privado** `DOCUMENT_BUCKET_NAME` (nunca o das fotos).
  Chave `documents/<userId>/<uuid>.jpg`, conferida no S3 antes de gravar. O admin vê por link de 15 min
  (`documentUrl`). Ao aprovar, o arquivo é **apagado** e fica só `documentVerifiedAt`; recusa com motivo
  `document` também apaga. `documentKey` nunca sai na resposta (`withoutDocumentKey` → `documentPending`).
  Trocar o CPF exige documento novo. CPF passa por validação de dígitos e é único por conta.
- **Permissões de admin** (`admins.role`, regra em `src/shared/utils/adminScope.ts`):
  - `admin`: vê e decide tudo; único que cancela/reativa carteirinha e cadastra dojos e senseis.
  - `sensei`: só vê e decide praticantes dos dojos em que é responsável (tabela `dojo_senseis`; um dojo
    pode ter vários senseis e um sensei vários dojos). **Não decide faixa preta nem o próprio cadastro**
    (mesmo e-mail ou CPF) — esses ficam com o admin.
  - A permissão é lida do banco **a cada requisição** (`getAdminScope`), não do token: mudar dojo/papel
    vale na hora.
  - Aluno de outro dojo responde **404** na aprovação (não vaza que existe); faixa preta/próprio → 403.
  - Praticante sem dojo, ou de dojo sem sensei: só o admin vê. Só admins com papel `sensei` podem ser
    vinculados a um dojo (admin → 422, porque já vê tudo).
  - O valor antigo `president` no banco ainda é lido como `admin` (`toRole` em `admins-db.service.ts`).
  - Sensei é cadastrado com **CPF (validado) e telefone obrigatórios**; CPF não repete entre admins.
- **Dojo é lista** (`dojos`): o praticante manda `dojoId` no perfil; `users.dojo` guarda o nome impresso
  (renomear o dojo atualiza os alunos). Ainda aceita `dojo` em texto se bater com um nome cadastrado
  (apps antigos). A matriz é a **Puro Impacto** (São Paulo/SP), cuidada pelo presidente Jeovaldo.
- **`GET /cards/validate` é pública**: nunca adicione CPF, e-mail, telefone ou nascimento (há spec).
- **Webhook do Mercado Pago** valida `x-signature` (HMAC-SHA256, `verifyMercadoPagoSignature.ts`); sem
  secret recusa tudo (500, falha fechada). Aviso no formato antigo (IPN), pagamento inexistente ou sem
  usuário nosso respondem **200** e são ignorados (não-2xx faz o MP reenviar por dias).
- **Login:** `findValidToken(code, owner)` exige o dono do código — nunca busque só pelo valor.
  Códigos de teste (TEMPORÁRIO, `src/shared/utils/testLogin.ts`): `TEST_LOGIN_CODE`/`TEST_ADMIN_LOGIN_CODE`
  no SSM + `TEST_LOGIN_EMAILS`/`TEST_ADMIN_LOGIN_EMAILS` (hoje `*`) na Lambda. Desligar antes do lançamento.
- **Limpeza diária** (EventBridge 06:00 UTC, `{ job: 'daily-cleanup' }`): códigos usados/vencidos +24h,
  contas abandonadas (30 dias em `pending` sem CPF/foto/pagamento/revisão), fotos e documentos órfãos +24h.
  Fotos usam chave nova por upload **de propósito** (`users/<id>/profile-photo-<ts>.jpg`) — não mude para
  chave fixa. Se o banco não tiver nenhuma foto em uso, a etapa das fotos não apaga nada.

## Armadilhas técnicas

- `src/services/signin/signin-service.ts` — único service com hífen no nome. Não replique.
- `index.ts` faz `Promise.race` com `getRemainingTimeInMillis() - 2000` (408). A Lambda tem timeout
  de 900s no CDK, mas o API Gateway corta em 29s.
- O HTTP API entrega headers em **minúsculas**: leia `headers.Authorization ?? headers.authorization`.
- **`db` é criado no primeiro uso** (`src/shared/lib/db`): os segredos só existem depois de
  `load-secrets`. Nada pode ler segredo de `process.env` na importação de módulo.
- **Conexão ociosa com o Neon vira 500** ("Failed query"): o Neon encerra conexões paradas e a Lambda
  congelada não percebe. `getDb` descarta a conexão sem uso há mais de 1 min (`DB_IDLE_RESET_MS`) e o
  cliente usa `max: 1`. Não volte a criar o cliente uma vez só para sempre.
- **Migrations:** a tabela de controle `drizzle.__drizzle_migrations` do banco de produção está **vazia**,
  então `npm run db:migrate` tenta reaplicar a 0000 e falha (faz rollback, não estraga nada). Até isso
  ser corrigido (ver `docs/TASKS.md`), as migrations novas são geradas com `npm run db:generate`,
  commitadas, e aplicadas **manualmente** em produção com SQL idempotente (`IF NOT EXISTS`) via um script
  Node que lê `DATABASE_URL` do `.env` — sempre com o OK do dono. Mudança que remove coluna usada pela
  API no ar: aplique em duas fases (cria/copia → deploy da API → remove), como foi feito na 0008.
- Valores de anuidade: `src/shared/lib/config/pricing.ts` (env `PRICE_*`, `DISCOUNT_DEADLINE`).

## Produção

- Site `https://pass.kentouryukai.com.br` (endereço impresso no QR Code — não mude).
- API `https://api.pass.kentouryukai.com.br` (raiz, sem stage no caminho).
- Conta AWS `972210179301`, região `us-east-1`. Stacks: `kentouryukaipass-api` (este repo) e
  `kentouryukaipass-web` (site).
- DNS: zona Route 53 `kentouryukai.com.br` (`Z05944221UW8CNRHZNKRX`), domínio no registro.br; registros
  do Resend no mesmo lugar. `kentouryukai.com.br` e `www` redirecionam (301) para o `pass.`.
- Buckets: fotos `kentouryukai-profile-photos` (público para leitura; CORS e policy configurados à mão,
  fora do CDK); documentos `kentouryukaipass-api-documents-972210179301` (privado, criado no CDK,
  SSE-S3, só HTTPS, expira em 90 dias).
- Logs: CloudWatch `/aws/lambda/kentouryukaipass-api` (`aws logs tail … --since 30m`).
- **Dados de teste em produção** (remover antes do lançamento, ver `docs/TASKS.md`): praticantes
  fictícios com e-mail `@example.com` e documentos falsos, senseis de teste
  `teste.sensei.marcos@example.com` / `teste.sensei.paula@example.com` (e `teste.sensei.{carlos,ana,paulo,lucia,rafael}@example.com`), e dojos fictícios
  (só a **Puro Impacto** é real).

## Variáveis de ambiente

`DATABASE_URL`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY` (base64 de chaves RSA), `JWT_EXPIRATION`,
`JWT_REFRESH_TOKEN_EXPIRATION`, `TOKEN_PREFIX`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`,
`PROFILE_BUCKET_NAME`, `DOCUMENT_BUCKET_NAME` (em produção vem do próprio CDK), `REGION`,
`MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_URL`, `MERCADO_PAGO_WEBHOOK_SECRET`, `WEB_APP_URL`,
`PRICE_COLORED`, `PRICE_COLORED_DISCOUNT`, `PRICE_BLACK`, `PRICE_BLACK_DISCOUNT`, `DISCOUNT_DEADLINE`,
`TEST_LOGIN_CODE`, `TEST_ADMIN_LOGIN_CODE`, `TEST_LOGIN_EMAILS`, `TEST_ADMIN_LOGIN_EMAILS`.
`WEB_ORIGIN` é lida só pelo CDK (origens do CORS).

**Segredos em produção ficam no SSM Parameter Store** (lista em `iac/secrets.ts`, caminho
`/kentouryukaipass/prod/<NOME>`, SecureString): `DATABASE_URL`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`,
`RESEND_API_KEY`, `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET`, `TEST_LOGIN_CODE`,
`TEST_ADMIN_LOGIN_CODE`. A Lambda recebe só `SECRETS_PATH`; `src/infra/secrets/load-secrets.ts` copia
tudo para `process.env` na primeira requisição de cada instância. Localmente vale o `.env`.

- Mudou um segredo? A Lambda só relê ao reiniciar: `npm run secrets:reload`.
- Desligar os códigos de teste: apague os dois `TEST_*_CODE` do SSM e rode `secrets:reload`.
- Segredo novo: `iac/secrets.ts`. Configuração não secreta nova: `environment` em
  `iac/stacks/kentouryukaipass-api-stack.ts` (senão existe local e some em produção) e `.env.example`.

## Ambiente de desenvolvimento

- Os dois repositórios ficam lado a lado numa mesma pasta. No computador principal do dono é um **WSL
  (Ubuntu)**: `~/workspaces/me/kentouryukai-pass/{kentouryukaipass-api,kentouryukaipass-web}`; em outras
  máquinas (ex.: macOS, `~/Documents/workspaces`) o caminho muda, mas a estrutura é a mesma.
  Na raiz da pasta ficam arquivos de referência **fora dos repositórios** (`PLAN.md`, layouts HTML da
  carteirinha, `assinatura.jpeg`, logos em PNG). Eles **não vêm no clone**: em outra máquina, copie-os
  do computador principal. Sem eles, `npm run assets` do site não funciona; o resto não depende deles.
- Node 24 via nvm. Em shells não interativos, exporte o PATH do nvm antes de `npm`/`npx`.
- Credenciais AWS configuradas no WSL (`aws` CLI) para deploy, SSM e logs.
- O `.env` não vai no Git: em outro computador, copie-o de forma segura ou recrie a partir de
  `.env.example` + valores do SSM.

## Ao trabalhar aqui

- Leia o código antes de documentar ou afirmar comportamento.
- Mudança de schema Drizzle: `npm run db:generate`, commit da migration e aplicação manual (ver acima).
- Não introduza dependência nova sem necessidade clara — o bundle inteiro vai para a Lambda.
- Mudou regra de negócio: atualize `docs/PRD.md`; mudou rota: `docs/API.md`; tudo no mesmo commit.
- Pendências e dívidas: `docs/TASKS.md`. Histórico: `CHANGELOG.md`. Decisões: `docs/DECISIONS.md`.
