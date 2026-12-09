---
description: Cria uma rota completa (service + handler + testes + registro) seguindo os padrões do repo
---

Crie uma rota nova no padrão deste repositório: **$ARGUMENTS**

Se o método HTTP, o caminho ou o nível de acesso (pública / usuário / admin) não estiverem claros
no pedido, pergunte antes de começar. Não invente contrato de API.

Siga exatamente esta ordem, consultando `docs/CONVENTIONS.md`:

1. **`src/services/<caso>/<caso>.service.interface.ts`** — `*ServiceRequest` e
   `*UseCaseResponse = Either<Failure, T>`.
2. **`src/services/<caso>/<caso>.service.ts`** — regra de negócio. Retorne `left({ reason, statusCode })`
   em cada caminho de erro e `right(...)` no sucesso. Nada de `throw` para erro de negócio.
   Acesso a dados só via `src/infra/database/repository/`.
3. **`src/services/<caso>/<caso>.service.spec.ts`** — cubra o sucesso e **cada** `left`.
   Comece com `vi.mock('@/shared/lib/db', () => ({ db: {} }))` e mocke os repositórios usados.
4. **`src/handlers/<rota>/index.ts`** — nesta ordem: `verifyToken` (se autenticada) →
   checagem de `isAdmin` (se admin) → schema Zod → service → desembrulho do `Either`.
   O `catch` trata apenas `ZodError` via `mapZodErrorToFailure` e repropaga o resto.
   Rota de admin: use `adminHandler` (`src/handlers/_shared/admin-handler.ts`) e decida admin ×
   sensei no service com `getAdminScope`/`requireAdminRole` (`src/shared/utils/adminScope.ts`).
5. **`src/index.ts`** — registre o par método/caminho na tabela `routes`. Sem isso a rota dá 404.
6. **`.vscode/payloads/<rota>-payload.json`** — payload de exemplo, e o atalho correspondente
   no `package.json`.
7. **`docs/API.md`** — documente request, response e todos os status possíveis.

Ao final rode `npm run lint && npm test && npm run build:prod` e mostre o resultado.
Se algum passo não fizer sentido para esta rota, diga qual e por quê em vez de pular em silêncio.
