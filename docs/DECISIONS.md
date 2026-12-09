# Registro de decisões (ADR)

Decisões técnicas com consequência duradoura. Formato enxuto: contexto, decisão, consequência.
Uma decisão revertida não é apagada — ganha o status `Substituída` e um link para a que a sucedeu.

As decisões anteriores a dezembro de 2026 foram documentadas depois do fato. As datas vêm do
histórico do Git — do commit em que a decisão apareceu no código, não da conversa que a originou.

---

## ADR-001 — Lambda única com roteamento interno

**Status:** Aceita · **Data:** 2026-01-30

**Contexto.** A API tem cerca de dez rotas e volume baixo. A alternativa natural seria uma Lambda
por rota, com o API Gateway roteando.

**Decisão.** Uma função Lambda (`ifkpass-api`) atrás de um API Gateway em modo proxy (hoje
`HttpApi` com rota catch-all `$default`; ver ADR-009), com a tabela de rotas em `src/index.ts`.

**Consequência.** Deploy simples e um só artefato; cold start compartilhado entre rotas.
Em troca, toda rota compartilha memória, timeout e permissões IAM, e um deploy ruim derruba a API
inteira. Rota nova exige lembrar de registrar na tabela — esquecer dá 404 silencioso.

---

## ADR-002 — Migração de Serverless Framework para AWS CDK

**Status:** Aceita · **Data:** 2025-10-29, consolidada em 2026-01-29

**Contexto.** O projeto nasceu no Serverless Framework. Mudanças no licenciamento e a vontade de
descrever a infraestrutura em TypeScript, com o mesmo tooling do resto do código, motivaram a troca.

**Decisão.** AWS CDK, com os stacks em `iac/` e entrada via `npx tsx iac/app.ts`.

**Consequência.** Infra tipada e versionada junto do código. O histórico da migração está em
`README-CDK.md`, que descreve a estrutura antiga `bin/`+`lib/` — hoje tudo vive em `iac/`.

---

## ADR-003 — PostgreSQL + Drizzle no lugar de DynamoDB

**Status:** Aceita · **Data:** 2025-11-04, consolidada em 2026-01-30

**Contexto.** O modelo inicial usava DynamoDB. Os acessos reais do produto são relacionais:
listar pendentes ordenado por data, paginar, contar total, relacionar código de acesso a usuário.
Tudo isso é desconfortável em DynamoDB sem GSIs e contadores artificiais.

**Decisão.** PostgreSQL com Drizzle ORM e `postgres-js`.

**Consequência.** Queries diretas, migrations versionadas e tipos inferidos do schema.
O custo é gerenciar conexão a partir de uma Lambda sem pooler (ver ADR-014), e a Lambda precisa
de rota de rede até o banco. Em produção o banco é o Neon (Postgres serverless).

---

## ADR-004 — Autenticação passwordless com JWT próprio

**Status:** Aceita · **Data:** 2026-02-01 · **Substitui:** Amazon Cognito

**Contexto.** A autenticação original usava Cognito com senha, e-mail de verificação e grupo de
administradores. Isso trouxe acoplamento forte, fluxo de recuperação de senha para manter e uma
experiência ruim para o público do app, que não quer criar mais uma senha.

**Decisão.** Login por código de 6 dígitos enviado por e-mail, com tokens JWT assinados pela
própria API (RS256, chaves RSA em base64 no ambiente). Administradores ficam numa tabela separada
e recebem `isAdmin` no payload do token.

**Consequência.** Fluxo mais simples para o usuário e controle total sobre o token.
Em contrapartida, passa a ser responsabilidade do projeto: rate limit, expiração, invalidação,
rotação de chaves e revogação — nada disso vem pronto. O rate limit atual não cobre admins
(ver `docs/TASKS.md`), e não há revogação de token emitido. Os admins/senseis ganharam papel
próprio depois (ADR-013).

---

## ADR-005 — `Either` em vez de exceções

**Status:** Aceita · **Data:** 2026-02-08

**Contexto.** Erro de negócio tratado com `throw` some do tipo de retorno: nada no compilador
lembra o handler de tratar o caso, e `try/catch` vira coletor genérico.

**Decisão.** Services retornam `Either<Failure, T>`, com `Failure = { reason, statusCode }`.
`throw` fica para falha inesperada, capturada no nível do roteador e convertida em 500.

**Consequência.** O compilador obriga o handler a decidir o que fazer com o erro, e o status HTTP
nasce junto da regra que o causou. O preço é verbosidade: todo handler repete o mesmo bloco de
desembrulho. Há um acoplamento consciente — a camada de negócio conhece status HTTP.

---

## ADR-006 — Mercado Pago Checkout Pro

**Status:** Aceita · **Data:** 2025-11-06, reescrita em 2026-01-30

**Contexto.** Era preciso cobrar a anuidade de praticantes no Brasil, com Pix, boleto e cartão,
sem assumir responsabilidade por dados de cartão.

**Decisão.** Checkout Pro: a API cria uma preferência e devolve a URL; o pagamento acontece no
domínio do Mercado Pago. A confirmação chega por webhook. Integração feita direto com `fetch`,
sem o SDK oficial.

**Consequência.** Nenhum dado de cartão passa pela API. O `cardId` do usuário serve de chave de
idempotência na criação da preferência, e a confirmação é idempotente por `paymentId` + status.
Em troca, o projeto depende de um endpoint público para o webhook — protegido pela validação
de `x-signature` desde 2026-12-04.

---

## ADR-007 — Biome no lugar de ESLint + Prettier

**Status:** Aceita · **Data:** 2026-01-29

**Contexto.** A dupla ESLint + Prettier exigia várias dependências, plugins e configuração de
compatibilidade entre as duas.

**Decisão.** Biome como formatador e linter único (`biome.json`).

**Consequência.** Uma dependência, uma configuração e execução mais rápida. `typescript-eslint`
permanece no `package.json` sem uso efetivo — resquício a remover.

---

## ADR-008 — Documentação orientada a agentes de IA

**Status:** Aceita · **Data:** 2026-12-03

**Contexto.** O README descrevia Cognito, DynamoDB, Terraform e rotas `/user/*` que não existiam
mais. Qualquer agente de IA lendo o repositório partia de premissas erradas e gerava código
incompatível com a arquitetura real.

**Decisão.** `CLAUDE.md` na raiz como instrução operacional carregada automaticamente,
`AGENTS.md` como link simbólico para ele (padrão cross-tool, fonte de verdade única), e `docs/`
com arquitetura, convenções, produto, API, decisões e backlog. README volta a ser porta de
entrada humana e aponta para o resto.

**Consequência.** Um lugar por assunto, sem duplicação. O custo é manutenção: documentação que
descreve código precisa ser atualizada no mesmo PR que muda o código, senão repete o problema
que motivou esta decisão.

---

## ADR-009 — API Gateway HTTP API no lugar de REST API

**Status:** Aceita · **Data:** 2026-12-03 · **Substitui parcialmente:** ADR-001

**Contexto.** O `LambdaRestApi` (REST API) era usado só como porta de entrada HTTP — nenhum
recurso específico de REST API (usage plans, API keys, WAF, domínio customizado) estava em uso,
e todo o roteamento real já acontece dentro da própria Lambda (`src/index.ts`). REST API custa
$3,50 por milhão de requisições; HTTP API custa $1,00 — 71% mais barato — com latência um pouco
menor por ter menos overhead de processamento.

**Decisão.** Troca para `apigatewayv2.HttpApi` com uma única rota catch-all (`$default`) via
`HttpLambdaIntegration`, mantendo `payloadFormatVersion: VERSION_1_0`. Esse modo de
compatibilidade entrega o evento no mesmo formato que a REST API antiga (`event.httpMethod`,
`event.path`), então nenhum handler precisou mudar. Stage nomeado `ifkpass-api` (em vez do
`$default` implícito do `HttpApi`) para preservar a mesma URL base já em uso.

**Consequência.** Mesmo comportamento de proxy, custo por requisição menor, zero mudança de
código de negócio. Em troca, perde-se o acesso a recursos exclusivos de REST API (nenhum em uso
hoje) — se algum dia for preciso WAF ou API keys nativos do API Gateway, REST API volta a ser
necessário. Validado com `cdk synth`: rota `$default`, `AWS_PROXY`, `PayloadFormatVersion: "1.0"`
e permissão do Lambda para `arn:.../*/*` saem corretas no template sintetizado.

---

## ADR-010 — Site mobile-first (Web) no lugar de aplicativo nativo

**Status:** Aceita · **Data:** 2026-12-03

**Contexto.** O IFK Pass precisa atender praticantes e administradores em celulares (iOS e Android)
e desktop. Publicar e manter aplicativos nativos na App Store e Google Play traz custo de contas,
revisão de loja e ciclos mais lentos de entrega para o estágio atual do produto.

**Decisão.** Priorizar um **site mobile-first** acessível pelo navegador em todos os ambientes,
postergando aplicativos nativos nas lojas.

**Consequência.** Distribuição imediata via URL única, atualização instantânea e suporte a qualquer
dispositivo. Em contrapartida, a `ifkpass-api` e o bucket S3 de fotos passam a exigir configuração
explícita de CORS para chamadas vindas do navegador, além de um endpoint de leitura do próprio
usuário (`GET /api/v1/users/me`) para renderizar o status e a carteirinha no cliente.

---

## ADR-011 — Validade por pagamento e validação pública por QR Code

**Status:** Aceita · **Data:** 2026-12-03

**Contexto.** A carteirinha precisava de data de validade e de um jeito de terceiros (evento,
exame de faixa) conferirem se ela é verdadeira e está em dia. As alternativas eram validade fixa
no fim do ano ou contada do pagamento; e QR Code só com o código (conferência manual) ou com uma
rota pública de consulta.

**Decisão.** Validade de **12 meses a partir da aprovação do pagamento**, gravada em
`paymentDetails.paidAt`/`validUntil` (sem nova coluna; `paymentDetails` é `jsonb`), com a regra
centralizada em `getCardValidity`. O QR Code do verso aponta para a página pública
`/validar/:cardId` do site, que consulta `GET /api/v1/cards/validate`. A rota devolve só os
dados impressos na frente, com CPF e nascimento omitidos. O `cardId` passou a ser estável
(gerado uma vez, índice único) porque está impresso.

**Consequência.** Qualquer celular valida a carteirinha sem app nem login, e uma foto de tela
não serve como prova porque a página mostra a hora da consulta. Em troca, a rota é pública e
enumerável apenas por `cardId` com UUID v4 (122 bits), o que torna a adivinhação inviável — mas
não há rate limit próprio. Mudar o `cardId` de alguém invalida o PDF impresso dessa pessoa.

---

## ADR-012 — Segredos no SSM Parameter Store

**Status:** Aceita · **Data:** 2026-12-04

**Contexto.** Os segredos (URL do banco, chaves JWT, tokens do Resend e do Mercado Pago) iam como
variável de ambiente em texto no stack, visíveis no console da Lambda e no template do CDK.

**Decisão.** SecureString no SSM em `/kentouryukaipass/prod/<NOME>` (lista em `iac/secrets.ts`).
A Lambda recebe só `SECRETS_PATH` e copia tudo para `process.env` na primeira requisição
(`load-secrets`). `npm run secrets:push` envia do `.env`; `secrets:reload` reinicia as instâncias.
Parâmetros SecureString padrão do SSM não têm custo por segredo, ao contrário do Secrets Manager.

**Consequência.** Segredo fora do template e do console. Em troca, nada pode ler segredo na
importação de módulo (o `db` passou a ser criado no primeiro uso), e trocar um segredo exige
`secrets:reload`.

---

## ADR-013 — Papéis admin/sensei lidos do banco e escopo por dojo

**Status:** Aceita · **Data:** 2026-12-07

**Contexto.** Com vários dojos, cada sensei deve aprovar só os próprios alunos, enquanto o
presidente vê tudo. Colocar papel e dojos no JWT faria uma mudança (trocar o sensei de dojo, tirar
um acesso) só valer quando o token expirasse.

**Decisão.** `admins.role` (`admin` | `sensei`) e a tabela N:N `dojo_senseis`. O token continua só
com `isAdmin`; `getAdminScope` lê papel e dojos do banco a cada requisição. Sensei não decide faixa
preta nem o próprio cadastro; aluno fora do escopo responde 404. Só senseis são vinculados a
dojos (admin já vê tudo). O papel inicial "presidente" foi fundido em "admin" (o valor antigo
continua sendo lido como admin).

**Consequência.** Mudança de permissão vale na hora, ao custo de uma consulta a mais por
requisição de admin. Dojo sem sensei fica com os admins, exibido como "Cuidado pelo presidente
Jeovaldo Pereira Barreto".

---

## ADR-014 — Descartar a conexão ociosa com o Postgres (Neon)

**Status:** Aceita · **Data:** 2026-12-07

**Contexto.** Depois de alguns minutos parada, a primeira consulta da Lambda falhava com
"Failed query": o Neon encerra conexões ociosas e a instância congelada não percebe; o erro do
banco ainda vazava SQL e parâmetros para o cliente.

**Decisão.** `getDb` recria o cliente quando a última consulta foi há mais de 1 min
(`DB_IDLE_RESET_MS`), com `max: 1`, `idle_timeout: 20`, `max_lifetime: 300` e `connect_timeout: 10`.
O roteador responde 500 genérico e loga a causa.

**Consequência.** Fim do erro intermitente, com o custo de reconectar após pausa (dezenas de ms).
Se a concorrência crescer, o próximo passo é o pooler do Neon.

---

## ADR-015 — PDF da carteirinha com imagens pintadas no canvas

**Status:** Aceita · **Data:** 2026-12-07 · **Repositório:** `kentouryukaipass-web`

**Contexto.** O PDF é gerado no navegador (`html-to-image` + `jspdf`). No celular (Safari iOS e
alguns Android), as imagens dentro do SVG/foreignObject não eram desenhadas: o PDF saía sem logo,
sem o kanji e sem a assinatura.

**Decisão.** Em `CardPdfExport.tsx`, as camadas de imagem são medidas (caixa, transform, origem,
opacidade, `object-fit`), escondidas durante a captura e pintadas direto no canvas depois; a foto
é pintada à parte. Se algo falhar, recaptura sem esconder.

**Consequência.** PDF completo independente do suporte do navegador a imagens em foreignObject.
Mudança de layout que envolva imagem precisa continuar compatível com essa medição (transform e
`object-fit` são lidos do CSS calculado).
