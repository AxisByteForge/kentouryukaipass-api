# Backlog

Documento vivo. Ao concluir um item, mova para "Concluído" com a data; ao descobrir algo novo,
registre aqui em vez de deixar só no commit. Última revisão: 2026-12-08.

Legenda de prioridade: 🔴 crítico · 🟡 importante · 🟢 quando der

---

## Antes do lançamento (limpeza da fase de testes)

- [ ] 🔴 **Desligar os códigos de login de teste**: apagar `TEST_LOGIN_CODE` e
      `TEST_ADMIN_LOGIN_CODE` do SSM (`/kentouryukaipass/prod/`), esvaziar
      `TEST_LOGIN_EMAILS`/`TEST_ADMIN_LOGIN_EMAILS` no `.env`, `npm run secrets:reload` e deploy.
- [ ] 🔴 **Apagar os dados fictícios do banco de produção**: praticantes `@example.com` (e os
      documentos/fotos deles no S3), senseis de teste (`teste.sensei.marcos@example.com`,
      `teste.sensei.paula@example.com`, "Teste admin nala") e os dojos fictícios
      (Centro, Zona Sul, Shinzen, Associação do Vale) e os de 2026-12-10 (Rio de Janeiro, Belo Horizonte,
      Curitiba, Salvador, Porto Alegre, Recife; senseis `teste.sensei.{carlos,ana,paulo,lucia,rafael}@example.com`). Manter só a **Puro Impacto** e os admins reais.
- [ ] 🟡 Completar CPF e telefone dos senseis reais cadastrados antes da regra (ex.: Ryan) — a tela
      de Senseis mostra o aviso "sem CPF/telefone".
- [ ] 🟡 Conferir no celular (Android e iPhone) o PDF da carteirinha: logo, kanji `空手道` e
      assinatura do presidente agora são pintados direto no canvas (correção de 2026-12-07).
- [ ] 🟡 App mobile antigo (`ifkpass-mobile`, responsabilidade do dono) precisa enviar `dojoId`
      no perfil — hoje só funciona se o texto do dojo bater com um nome cadastrado.

---

## Dívidas conhecidas

### 🟡 Controle de migrations do Drizzle vazio em produção

A tabela `drizzle.__drizzle_migrations` do banco de produção está vazia (o schema foi criado sem
passar pelo `migrate`). Por isso `npm run db:migrate` tenta reaplicar a `0000` e falha. As
migrations 0007 e 0008 foram aplicadas à mão com SQL idempotente. Correção: inserir em
`__drizzle_migrations` o `hash` (sha256 do arquivo `.sql`) e o `created_at` (`when` do
`meta/_journal.json`) de cada migration já aplicada (0000–0008), com o OK do dono, e voltar a usar
`npm run db:migrate`.

### 🟡 Falha no envio do código por e-mail é ignorada (temporário)

`signinUserService` grava o código em `auth_tokens` e, se o Resend falhar, só registra no log e
responde `200` (herança da época sem domínio verificado). Com o domínio `pass.kentouryukai.com.br`
configurado no Resend, voltar a tratar a falha como erro para o usuário não ficar sem código e
sem aviso.

### 🟡 Rate limit de login não cobre admins e senseis

`countRecentTokens(userId)` filtra apenas por `authTokens.userId`. O código de admin é gravado com
`userId: null` e `adminId` preenchido, então a contagem é sempre 0 e o limite de 2 códigos/minuto
nunca se aplica a admins e senseis. Mesmo problema em `getLastLoginTokenCreatedAt`.

### 🟡 Timeout da Lambda incoerente com o API Gateway

A função tem `timeout: 900s`, mas o API Gateway corta a integração em 29s. O guard interno de
`src/index.ts` calcula a margem a partir do tempo restante da Lambda, então o 408 interno
praticamente nunca dispara — quem responde primeiro é o API Gateway, com 504. Alinhar o timeout
do CDK para ~29s (a limpeza diária roda na mesma função; conferir que cabe).

### 🟢 Conexão com o banco

Mitigado em 2026-12-07 (`max: 1`, descarte da conexão ociosa > 1 min). Sob concorrência alta, cada
instância quente ainda abre a sua conexão. Se crescer, usar o pooler do Neon (`-pooler` na URL) ou
um driver HTTP serverless.

### 🟢 Erros variados

- `src/services/signin/signin-service.ts` — fora do padrão `*.service.ts` dos demais.
- `src/index.ts` — a tabela `routes` é tipada como `any`.
- `src/services/pay-card/pay-card.service.ts` — `user.paymentDetails as any`; já existe tipo
  em `UserDbData['paymentDetails']`.
- Mensagens de erro misturam português e inglês.
- `docker-compose.yml` usa `container_name: pagueopedagio-db` — resquício de outro projeto — e
  depende de `DATABASE_USER`/`DATABASE_PASSWORD`/`DATABASE_NAME`/`DATABASE_PORT`, que a aplicação
  não usa (ela lê `DATABASE_URL`).
- `.env.example` não lista `DOCUMENT_BUCKET_NAME` (necessária para testar documento localmente).
- Alertas restantes do `npm audit`: `zod` 3 (corrige só no Zod 4) e ferramentas de desenvolvimento
  cuja correção é versão principal nova. Nenhum além do `zod` entra no bundle da Lambda.

---

## Próximos passos

### 🟡 Infraestrutura e processo

- [ ] CI no GitHub Actions: `lint` + `test` + `build:prod` em todo PR para `develop` e `main`.
- [ ] Alarme no CloudWatch para taxa de 5xx e falha do webhook.
- [ ] Bucket de fotos fora do CDK (CORS e policy configurados à mão): trazer para o stack.
- [ ] Ambientes separados (`dev`/`prd`) — hoje há um único stack, que é produção.

### 🟡 Produto

- [ ] Aviso de vencimento: a validade é de 12 meses por pagamento, mas ninguém é avisado antes.
- [ ] Avisar por e-mail a recusa/cancelamento (hoje o motivo aparece só na tela).
- [ ] Histórico de pagamentos — `paymentDetails` guarda só o estado atual.
- [ ] Cadastro de admin pelo site (hoje o site só cadastra senseis).

### 🟢 Qualidade

- [ ] Testes para os handlers (hoje excluídos da cobertura).
- [ ] OpenAPI gerado a partir dos schemas Zod, substituindo `docs/API.md` escrito à mão.
- [ ] Padronizar idioma das mensagens de erro da API.

---

## Concluído

- **2026-12-07** — Senseis com CPF (validado, único entre admins) e telefone; rota
  `POST /admins/team/update`.
- **2026-12-07** — Papéis reduzidos a **admin** e **sensei** (`president` legado lido como admin);
  só senseis podem ser vinculados a dojos; vários senseis por dojo (`dojo_senseis`, migration 0008).
- **2026-12-07** — Filtro por faixa na lista de pendentes (`rank`).
- **2026-12-07** — Erro 500 "Failed query" por conexão ociosa com o Neon: descarte da conexão parada
  e 500 sem vazar a mensagem do banco.
- **2026-12-07** — Dojos cadastrados e permissões por dojo (sensei vê só os dojos dele; faixa preta
  e o próprio cadastro ficam com o admin); `GET /dojos`, `GET /admins/me`, `/admins/dojos`,
  `/admins/team`; filtros de dojo, faixa, carteirinha e "analisado por" na lista de praticantes.
- **2026-12-07** — Documento com CPF (RG/CNH) obrigatório, em bucket privado, apagado após a análise.
- **2026-12-07** — Webhook do MP responde 200 para IPN, pagamento inexistente e pagamento sem usuário.
- **2026-12-04** — Segredos no SSM Parameter Store; role IAM reduzida ao mínimo (S3 dos dois buckets
  e `ssm:GetParametersByPath`); `list-pending-users` captura falha do banco (spec voltou a passar).
- **2026-12-04** — Domínios `pass.` / `api.pass.kentouryukai.com.br`, e-mail com a marca, valores da
  anuidade por env, ordem das faixas do Kyokushin, limpeza diária, códigos de login de teste,
  redação de dados pessoais no log, um CPF por conta, renomeação para Kentouryukai Pass.
- **2026-12-04** — 🔴 Webhook do Mercado Pago valida `x-signature` (HMAC-SHA256, tempo constante).
- **2026-12-03** — 🔴 Código de login vinculado ao dono (`findValidToken(code, owner)`).
- **2026-12-03** — Pré-requisitos do site: `GET /users/me`, CORS, validade de 12 meses,
  `cardId` estável, `GET /cards/validate` e `back_urls` do Mercado Pago.
- **2026-12-03** — Documentação para desenvolvimento assistido por IA (`CLAUDE.md`, `docs/`).
- **2026-12** — Dependências sem uso removidas (`typescript-eslint`, `pino`, `bcrypt`, `argon2`,
  `jose`, SDKs de Cognito/SES).
