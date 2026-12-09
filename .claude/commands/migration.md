---
description: Altera o schema Drizzle e gera a migration correspondente
---

Mudança de schema pedida: **$ARGUMENTS**

1. Leia os schemas atuais em `src/infra/database/schemas/tables/` antes de editar.
2. Aplique a alteração no schema Drizzle. Colunas em `snake_case` no banco, propriedades em
   `camelCase` no TypeScript. Avalie se a mudança pede índice novo.
3. Rode `npm run db:generate` e mostre o SQL gerado em `drizzle/migrations/`.
4. **Pare e me mostre o SQL antes de aplicar.** Aponte explicitamente se a migration é destrutiva
   (drop de coluna/tabela, alteração de tipo, `NOT NULL` em tabela com dados) e o que acontece com
   os registros existentes.
5. Depois do meu OK, propague o efeito: interfaces `*DbData`, funções do repositório que montam
   insert/update, e os specs afetados.
6. Atualize a seção "Modelo de dados" de `docs/ARCHITECTURE.md`.
7. Rode `npm run lint && npm test && npm run build:prod`.
8. **Não rode `npm run db:migrate` em produção** (a tabela de controle do Drizzle está vazia e ele
   falha). Prepare a versão idempotente do SQL (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`) e só
   aplique no banco de produção com o meu OK, via script Node que lê `DATABASE_URL` do `.env`
   sem imprimi-la. Se a migration remove algo que a API no ar usa, divida em duas fases
   (cria/copia → deploy → remove).

Nunca edite uma migration já commitada — gere uma nova.
