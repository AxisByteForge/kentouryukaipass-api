import {
  pgTable,
  varchar,
  timestamp,
  uuid,
  index,
  uniqueIndex
} from 'drizzle-orm/pg-core';

export const admins = pgTable(
  'admins',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    name: varchar('name', { length: 255 }).notNull(),
    lastName: varchar('last_name', { length: 255 }).notNull(),
    cpf: varchar('cpf', { length: 20 }),
    phone: varchar('phone', { length: 20 }),
    // Permissão: 'admin' vê e decide tudo; 'sensei' só os praticantes
    // dos dojos em que é responsável (ver ADMIN_ROLES em adminScope.ts)
    role: varchar('role', { length: 20 }).notNull().default('sensei'),
    // Foto do sensei (só aparece no painel do admin). Bucket público de fotos,
    // pasta `senseis/`.
    photoUrl: varchar('photo_url', { length: 512 }),
    // Exclusão lógica: sensei apagado perde o acesso e some das listas, mas o
    // registro fica (o nome dele segue em "analisado por" nos cadastros).
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow()
  },
  (table) => [
    uniqueIndex('admins_email_idx').on(table.email),
    index('admins_created_at_idx').on(table.createdAt)
  ]
);

export type Admin = typeof admins.$inferSelect;
export type NewAdmin = typeof admins.$inferInsert;
