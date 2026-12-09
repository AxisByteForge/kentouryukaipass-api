# Plano de Criação — Frontend (`ifkpass-web`)

> **Documento histórico (dezembro de 2026).** Este plano foi executado: o site existe em
> `../kentouryukaipass-web` e está no ar em `https://pass.kentouryukai.com.br`. Nomes como
> "IFK Pass" e `ifkpass-*` são da época. Para o estado atual do site, leia
> `../kentouryukaipass-web/CLAUDE.md`; para a API, `docs/API.md`.

## Objetivo

Criar o site **mobile-first** (`ifkpass-web`) do IFK Pass para funcionar em qualquer dispositivo
(iOS, Android e desktop) direto pelo navegador, consumindo a `ifkpass-api`.

- **Referência visual da carteirinha:** `../carteirinha.html` (na raiz do workspace, fora de `ifkpass-api/`).
- **Assets disponíveis na raiz:** `logo_blue.JPG`, `logo_red.JPG`, `card.JPG`, `frontend-assets/`.

---

## Stack recomendada

| Item | Escolha | Por quê |
| --- | --- | --- |
| Framework | **React + Vite + TypeScript** | Gera bundle estático puro (`dist/`), ideal para **AWS S3 + CloudFront** sem custo de servidor |
| Estilização | **Tailwind CSS** | Mobile-first rápido e consistente |
| Roteamento | **React Router** | Separação limpa entre rotas públicas, praticante e admin |
| Validação | **Zod** | Mesmos contratos de schema da `ifkpass-api` |
| Lint/Format | **Biome** | Mesmo padrão da API |
| Impressão/PDF | CSS `@media print` | Reaproveita a estrutura já iniciada em `carteirinha.html` |

---

## Fase 0 — Pré-requisitos na `ifkpass-api`

Antes de integrar o frontend em produção (ou em paralelo com o setup), a API precisa de:

1. **CORS no API Gateway (`HttpApi`)** em `iac/stacks/ifkpass-api-stack.ts`:
   - Configurar `corsPreflight` liberando `GET`, `POST`, `OPTIONS` e headers `Content-Type`, `Authorization`.
2. **CORS no bucket S3 de fotos** (`PROFILE_BUCKET_NAME`):
   - Permitir `PUT` (upload via `uploadUrl` pré-assinada) e `GET` (exibição da foto na carteirinha) a partir da origem do site.
3. **Endpoint `GET /api/v1/users/me`** (autenticado):
   - Retornar perfil do praticante, `status` (`pending` | `approved` | `rejected`), `cardId`, `photoUrl`, `paymentDetails` e validade.
4. **Regra de validade da carteirinha:**
   - Definir e expor a data/mês de validade (`MM/AAAA`) usada no campo `VALIDADE` de `carteirinha.html`.
5. **Segurança crítica (`docs/TASKS.md`):**
   - Vincular o código de 6 dígitos ao `userId`/`adminId` em `findValidToken`.
   - Validar assinatura (`x-signature`) do webhook do Mercado Pago.

---

## Fase 1 — Setup do projeto `ifkpass-web`

- Criar `../kentouryukaipass-web` (irmão de `kentouryukaipass-api/`).
- Configurar Vite + React + TypeScript + Tailwind + Biome.
- Configurar variáveis de ambiente (`VITE_API_BASE_URL`).
- Implementar camada HTTP (`apiClient`):
  - Envio automático do header `Authorization: Bearer <accessToken>`.
  - Renovação automática via `POST /api/v1/users/refresh-token` ao receber `401`.
  - Armazenamento seguro de sessão e controle de rotas (pública, praticante, `isAdmin`).
- Copiar e organizar os assets (`logo_blue.JPG`, `logo_red.JPG`, `card.JPG`) em `src/assets/` ou `public/`.

---

## Fase 2 — Autenticação (Passwordless)

1. **Cadastro (`POST /api/v1/users/signup`):**
   - Formulário com `name`, `lastName`, `email`.
2. **Login (`POST /api/v1/users/signin`):**
   - Informar e-mail para receber código de 6 dígitos.
   - Tratar `429` exibindo contagem regressiva baseada em `retryAfter`.
3. **Verificação (`POST /api/v1/users/auth`):**
   - Input de 6 dígitos (`email` + `code`).
   - Salvar `accessToken` e `refreshToken` e redirecionar conforme papel (`isAdmin` → painel admin; usuário → dashboard/perfil).

---

## Fase 3 — Jornada do Praticante (Mobile-first)

1. **Perfil (`POST /api/v1/users/profile`):**
   - Campos: `birthDate`, `city`, `cpf`, `dojo`, `rank` (select com as 7 faixas válidas, na ordem: Branca, Laranja, Azul, Amarela, Verde, Marrom, Preta), `sensei`, `phone`.
   - Máscaras de CPF, telefone e data no input, enviando no formato esperado pela API.
2. **Upload de foto (`POST /api/v1/users/profile/photo`):**
   - Chamar API para obter `uploadUrl` e `photoUrl`.
   - Fazer `PUT` direto no S3 com `Content-Type: image/jpeg` e preview imediato.
   - Enviar `photoUrl` ao salvar/atualizar o perfil.
3. **Acompanhamento de status (`GET /api/v1/users/me`):**
   - Exibir estado claro: `pending` (aguardando aprovação), `rejected` (cadastro recusado) ou `approved`.
4. **Pagamento (`POST /api/v1/users/pay-card`):**
   - Disponível apenas quando `status === 'approved'` e `!paymentDetails?.alreadyPaid`.
   - Chamar `{ action: "generate-checkout" }` e redirecionar para `checkoutUrl`.
   - Tela de retorno pós-checkout reconsultando `GET /api/v1/users/me`.

---

## Fase 4 — Carteirinha Digital

Baseada fielmente no layout de `../carteirinha.html`:

- **Campos exibidos:**
  - Logo IFK / Kentouryukai + kanji `空手道`
  - Foto do praticante (`photoUrl`)
  - `Nome`, `Nasc.`, `Cidade`, `CPF`, `Dojo`, `Nº registro` (`cardId`), `Graduação` (`rank`), `Sensei / Shihan` (`sensei`)
  - Assinatura (`SHIHAN JEOVALDO BARRETO — PRESIDENTE DA INTERNATIONAL FEDERATION KENTOURYUKAI KARATE`)
  - `VALIDADE` (`MM/AAAA`)
- **Comportamento mobile-first:**
  - Visualização adaptada para tela estreita de celular, com opção de visualização em modo cartão e botão de imprimir / salvar PDF (`@media print`).
  - Liberar carteirinha ativa somente quando `status === 'approved'` e `paymentDetails?.alreadyPaid === true`.

---

## Fase 5 — Painel Administrativo (`isAdmin === true`)

1. **Lista de pendentes (`GET /api/v1/admins/users/pending`):**
   - Paginação (`limit`, `offset`) e exibição dos dados do praticante + foto.
2. **Aprovação/Rejeição (`POST /api/v1/admins/approve`):**
   - Ações claras de **Aprovar** (`approved`) e **Rejeitar** (`rejected`) com confirmação antes de enviar.

---

## Fase 6 — Deploy estático na AWS

- Build de produção (`npm run build`) gerando arquivos estáticos.
- Hospedagem em **AWS S3 + CloudFront** (ou **AWS Amplify**) com HTTPS.
- Apontar domínio próprio (ex.: `.com.br` no Registro.br) para o CloudFront e configurar o mesmo domínio no **Resend** (`RESEND_FROM_EMAIL`) para envio de códigos em produção.
