import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar
} from 'drizzle-orm/pg-core';
import { admins } from './admins-schema';

// Dojos (escolas) da Kentouryukai. Cadastrados pelo admin; o praticante
// escolhe o dele na lista. Os senseis do dojo (dojo_senseis) só veem e analisam
// os praticantes dos dojos pelos quais respondem. Dojo sem sensei: só o
// admin. Ver src/shared/utils/adminScope.ts
export const dojos = pgTable(
  'dojos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    city: varchar('city', { length: 255 }).notNull(),
    isHeadquarters: boolean('is_headquarters').notNull().default(false),
    // Endereço completo (a cidade/UF fica em `city`). Nulos nos dojos
    // cadastrados antes de existir o endereço.
    zipCode: varchar('zip_code', { length: 8 }),
    street: varchar('street', { length: 255 }),
    number: varchar('number', { length: 20 }),
    complement: varchar('complement', { length: 255 }),
    neighborhood: varchar('neighborhood', { length: 255 }),
    // Exclusão lógica: dojo apagado some das listas e do cadastro, mas o
    // registro fica (praticantes antigos ainda apontam para ele).
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
  },
  (table) => [
    // O nome é único só entre os dojos ativos: o de um dojo apagado pode voltar
    uniqueIndex('dojos_name_idx')
      .on(table.name)
      .where(sql`${table.deletedAt} is null`)
  ]
);

// Senseis responsáveis por cada dojo. Um dojo pode ter vários senseis e um
// sensei pode responder por vários dojos.
export const dojoSenseis = pgTable(
  'dojo_senseis',
  {
    dojoId: uuid('dojo_id')
      .notNull()
      .references(() => dojos.id, { onDelete: 'cascade' }),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow()
  },
  (table) => [
    primaryKey({ columns: [table.dojoId, table.adminId] }),
    index('dojo_senseis_admin_idx').on(table.adminId)
  ]
);

export type Dojo = typeof dojos.$inferSelect;
export type NewDojo = typeof dojos.$inferInsert;
