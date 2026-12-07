# Backlog

Documento vivo. Ao concluir um item, mova para "Concluído" com a data; ao descobrir algo novo,
registre aqui em vez de deixar só no commit.

Legenda de prioridade: 🔴 crítico · 🟡 importante · 🟢 quando der

---

## Dívidas conhecidas

Levantadas na leitura do código em 2026-12-03. Itens resolvidos foram movidos para "Concluído".

### 🔴 Falha no envio do código por e-mail é ignorada (temporário)

O Resend sem domínio verificado só entrega para o e-mail do dono da conta. Para testar com
outros usuários, `signinUserService` grava o código em `auth_tokens` e, se o envio falhar,
só registra no log e responde `200`. Em produção real isso deixa o usuário sem código e sem
aviso. Verificar o domínio no Resend e voltar a tratar a falha como erro.

### 🟡 Rate limit de login não cobre administradores

`countRecentTokens(userId)` filtra apenas por `authTokens.userId`. Como o token de admin é gravado
com `userId: null` e `adminId` preenchido, a contagem é sempre 0 e o limite de 2 códigos/minuto
nunca se aplica a administradores.

### 🟡 Role IAM com permissões amplas e obsoletas

`iac/stacks/ifkpass-api-stack.ts` concede `dynamodb:*`, `rekognition:*`, `textract:*`, `bedrock:*`,
`cognito-idp:*`, `states:*`, `sqs:*`, `events:*`, `s3:*` e `logs:*` sobre `resources: ['*']`.
O projeto usa apenas S3 (um bucket) e CloudWatch Logs. Reduzir para o mínimo necessário.

### 🟡 Timeout da Lambda incoerente com o API Gateway

A função tem `timeout: 900s`, mas o API Gateway (HTTP API, assim como era na REST API) corta a
integração em até 29s. O guard interno de `src/index.ts` calcula a margem a partir do tempo
restante da Lambda, então o 408 interno praticamente nunca dispara — quem responde primeiro é o
API Gateway, com 504. Alinhar o timeout do CDK para ~29s torna o comportamento previsível.

### 🟡 Teste quebrado em `list-pending-users`

`npm test` falha em 1 de 136 testes (`src/services/list-pending-users/list-pending-users.service.spec.ts`).
O spec espera que uma falha do banco vire `left({ reason: 'Failed to fetch pending users', statusCode: 500 })`,
mas `listPendingUsers` não tem `try/catch` — o erro escapa do service e vira 500 genérico no roteador.

Decidir qual lado está certo: ou o service passa a capturar e retornar `left`, ou o spec muda para
esperar a exceção. A primeira opção é mais coerente com o padrão `Either` do resto do projeto.

### 🟡 Sem pool de conexões

`src/shared/lib/db/index.ts` cria o cliente `postgres-js` no load do módulo. Sob concorrência,
cada container quente segura conexões e o Postgres satura. Avaliar RDS Proxy, PgBouncer ou
`postgres({ max: 1 })` com driver serverless.

### 🟢 Erros variados

- `src/services/signin/signin-service.ts` — fora do padrão `*.service.ts` dos demais.
- `src/index.ts` — a tabela `routes` é tipada como `any`.
- `src/services/pay-card/pay-card.service.ts` — `user.paymentDetails as any`; já existe tipo
  em `UserDbData['paymentDetails']`.
- `src/handlers/webhook/index.ts` — único handler que não usa `Either` na borda nem o
  `mapZodErrorToFailure`; monta as respostas manualmente.
- Mensagens de erro misturam português e inglês (`"Erro ao criar preferência..."` vs `"User not found"`).
- `docker-compose.yml` usa `container_name: pagueopedagio-db` — resquício de outro projeto.
- `docker-compose.yml` depende de `DATABASE_USER`, `DATABASE_PASSWORD`, `DATABASE_NAME` e
  `DATABASE_PORT`, que a aplicação não usa (ela lê `DATABASE_URL`). Ambos os conjuntos estão
  documentados em `.env.example`.
- ~~Dependências sem uso~~ — removidas em 2026-12: `typescript-eslint`, `pino`, `bcrypt`,
  `argon2`, `jose`, `aws-lambda` (só os tipos eram usados, via `@types/aws-lambda`),
  `@aws-sdk/client-cognito-identity-provider`, `@aws-sdk/client-ses` e `@smithy/smithy-client`.
  `drizzle-kit`, `dotenv` e `unplugin-swc` passaram para `devDependencies` (só ferramentas).
- Alertas restantes do `npm audit`: `zod` 3 (corrige só no Zod 4, exige migrar os schemas) e
  ferramentas de desenvolvimento cuja correção é versão principal nova (`vitest` 5,
  `drizzle-kit`). Nenhum deles entra no bundle da Lambda além do `zod`.

---

## Próximos passos

### 🟡 Infraestrutura e processo

- [ ] CI no GitHub Actions: `lint` + `test` + `build:prod` em todo PR para `develop` e `main`.
- [ ] Cobertura mínima no CI para `src/services/`.
- [ ] Ambientes separados (`dev`/`prd`) — hoje o stack é único e o stage é fixo em `ifkpass-api`.
- [ ] Segredos no AWS Secrets Manager em vez de variável de ambiente em texto no stack.
- [ ] Alarme no CloudWatch para taxa de 5xx e falha do webhook.
- [x] CORS no API Gateway (`corsPreflight` no `HttpApi`, origens em `WEB_ORIGIN`).
- [x] **CORS no bucket S3 de fotos** (fora do CDK, aplicado à mão com `put-bucket-cors`):
      `PUT`/`GET`/`HEAD` para o site publicado (`https://d3lc0odjrz2x9f.cloudfront.net`) e
      `http://localhost:5173`. Com domínio próprio, acrescentar em `AllowedOrigins`
      (a regra substitui a anterior inteira).
- [x] Leitura das fotos: o bucket já tem policy de leitura pública (`s3:GetObject` em `/*`).
- [ ] Bucket de fotos fora do CDK (CORS e policy configurados à mão): trazer para o stack.
- [x] `WEB_ORIGIN` (site publicado + localhost) e `WEB_APP_URL` (site publicado) no `.env`.
      Ao ter domínio próprio: trocar os dois, CORS do bucket e redeploy da API.

### 🟡 Produto

- [x] Rota de consulta da própria carteirinha (`GET /api/v1/users/me`).
- [x] Frontend web mobile-first — entregue em `../kentouryukaipass-web` conforme `../PLAN.md`
      (referência visual: `../carteirinha_frente.html` e `../carteitinha_verso.html`).
- [x] Data de validade da carteirinha — 12 meses a partir do pagamento (ver PRD e ADR-011).
- [ ] Aviso de vencimento: a validade já é de 12 meses por pagamento, mas ninguém é avisado
      antes de vencer.
- [x] Assinatura do admin na frente da carteirinha: scan (`../assinatura.jpeg`) tratado por
      `npm run assets` em `ifkpass-web/src/assets/assinatura-shihan.webp`.
- [ ] Histórico de pagamentos — `paymentDetails` guarda só o estado atual, sobrescrito a cada evento.
- [x] Registro de quem aprovou/rejeitou e quando (`reviewedBy`, `reviewedAt`), motivo da
      recusa, reenvio após correção e cancelamento/reativação da carteirinha.
- [ ] Avisar por e-mail a recusa/cancelamento (hoje o motivo aparece só na tela).

### 🟢 Qualidade

- [ ] Testes para os handlers (hoje excluídos da cobertura e sem spec próprio).
- [ ] OpenAPI gerado a partir dos schemas Zod, substituindo `docs/API.md` escrito à mão.
- [ ] Padronizar idioma das mensagens de erro da API.
- [ ] Substituir `console.log` do logger por `pino` — a dependência já está instalada e não é usada.

---

## Concluído

- **2026-12-04** — 🔴 Webhook do Mercado Pago valida `x-signature` (manifesto
  `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, HMAC-SHA256, comparação em tempo
  constante). Sem assinatura ou com assinatura inválida → `401`; sem secret → `500`.
  Não há janela de tempo sobre o `ts` (anti-replay): o handler é idempotente e consulta o
  pagamento no Mercado Pago antes de gravar.
- **2026-12-03** — 🔴 Código de login vinculado ao dono: `findValidToken(code, owner)` filtra
  por `userId`/`adminId`; `markTokenAsUsed` marca pelo `id` do registro. Specs cobrem código de
  outro usuário e código de usuário usado com e-mail de admin (ambos `401`).
- **2026-12-03** — Pré-requisitos do site mobile-first: `GET /api/v1/users/me`, CORS no
  `HttpApi`, validade de 12 meses (`paidAt`/`validUntil`), `cardId` estável, rota pública
  `GET /api/v1/cards/validate` e `back_urls` do Mercado Pago. Site em `../kentouryukaipass-web`.
- **2026-12-03** — `!drizzle` no `biome.json`: o lint não reformata mais os snapshots.
- **2026-12-03** — Documentação para desenvolvimento assistido por IA: `CLAUDE.md`, `AGENTS.md`,
  `docs/ARCHITECTURE.md`, `docs/CONVENTIONS.md`, `docs/PRD.md`, `docs/API.md`, `docs/DECISIONS.md`,
  `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md` e comandos em `.claude/commands/`.
  README reescrito para refletir a stack real (Postgres/Drizzle/JWT próprio), substituindo a
  descrição antiga baseada em Cognito e DynamoDB.
