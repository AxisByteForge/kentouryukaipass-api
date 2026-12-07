import {
  boolean,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar
} from 'drizzle-orm/pg-core';
import { admins } from './admins-schema';

// Dojos (escolas) da Kentouryukai. Cadastrados pelo presidente; o praticante
// escolhe o dele na lista. O admin responsável (sensei) só vê e analisa os
// praticantes dos dojos pelos quais responde. Dojo sem responsável: só o
// presidente. Ver src/shared/utils/adminScope.ts
export const dojos = pgTable(
  'dojos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    city: varchar('city', { length: 255 }).notNull(),
    isHeadquarters: boolean('is_headquarters').notNull().default(false),
    responsibleAdminId: uuid('responsible_admin_id').references(
      () => admins.id,
      { onDelete: 'set null' }
    ),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
  },
  (table) => [
    uniqueIndex('dojos_name_idx').on(table.name),
    index('dojos_responsible_admin_idx').on(table.responsibleAdminId)
  ]
);

export type Dojo = typeof dojos.$inferSelect;
export type NewDojo = typeof dojos.$inferInsert;
