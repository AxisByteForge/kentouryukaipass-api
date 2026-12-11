import {
  pgTable,
  varchar,
  timestamp,
  uuid,
  index,
  uniqueIndex,
  jsonb
} from 'drizzle-orm/pg-core';
import { dojos } from './dojos-schema';

export const users = pgTable(
  'users',
  {
    // Primary Key
    id: uuid('id').primaryKey().defaultRandom(),

    // Auth & Login Data
    email: varchar('email', { length: 255 }).notNull().unique(),
    name: varchar('name', { length: 255 }).notNull(),
    lastName: varchar('last_name', { length: 255 }).notNull(),
    cpf: varchar('cpf', { length: 20 }),
    phone: varchar('phone', { length: 20 }),

    // Profile Data
    birthDate: timestamp('birth_date'),
    city: varchar('city', { length: 255 }),
    // dojoId decide quem analisa; dojo guarda o nome impresso na carteirinha
    // (atualizado junto quando o admin renomeia o dojo)
    dojoId: uuid('dojo_id').references(() => dojos.id, {
      onDelete: 'set null'
    }),
    dojo: varchar('dojo', { length: 255 }),
    rank: varchar('rank', { length: 255 }),
    sensei: varchar('sensei', { length: 255 }),
    photoUrl: varchar('photo_url', { length: 500 }),

    // Documento com CPF (RG/CNH) para conferência do admin. Fica no bucket
    // PRIVADO de documentos (DOCUMENT_BUCKET_NAME) só até a aprovação; aí é
    // apagado e fica registrado quando foi conferido.
    documentKey: varchar('document_key', { length: 500 }),
    documentVerifiedAt: timestamp('document_verified_at', {
      withTimezone: true
    }),

    // Payment Data
    cardId: varchar('card_id', { length: 255 }),
    paymentDetails: jsonb('payment_details'),

    // Status & Control
    status: varchar('status', { length: 50 }).notNull().default('pending'), // pending | approved | rejected | revoked

    // Review (aprovação/recusa pelo admin da federação)
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    rejectionCategory: varchar('rejection_category', { length: 50 }),
    rejectionNote: varchar('rejection_note', { length: 500 }),
    // Quando um cadastro recusado foi corrigido e voltou para análise
    resubmittedAt: timestamp('resubmitted_at', { withTimezone: true }),

    // Remoção do praticante: os dados pessoais são apagados (anonimização) e
    // este campo marca a conta como removida. Fica só o que a lei manda guardar
    // (pagamento) e o cardId, para o QR Code antigo mostrar "cancelada".
    deletedAt: timestamp('deleted_at', { withTimezone: true }),

    // Timestamps
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
  },
  (table) => [
    uniqueIndex('users_email_idx').on(table.email),
    uniqueIndex('users_card_id_idx').on(table.cardId),
    index('users_status_idx').on(table.status),
    index('users_dojo_id_idx').on(table.dojoId),
    index('users_created_at_idx').on(table.createdAt)
  ]
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
