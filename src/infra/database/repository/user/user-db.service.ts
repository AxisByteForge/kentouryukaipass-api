import { and, asc, count, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/shared/lib/db';

import { UserDbData } from './user-db.interface';
import { User, users } from '../../schemas';

// Helper to convert User to UserDbData
const userDbData = (user: User): UserDbData => ({
  id: user.id,
  name: user.name || '',
  lastName: user.lastName || '',
  email: user.email || '',
  status: user.status || 'pending',
  createdAt: user.createdAt?.toISOString() || new Date().toISOString(),
  updatedAt: user.updatedAt?.toISOString() || new Date().toISOString(),
  cpf: user.cpf || undefined,
  phone: user.phone || undefined,
  birthDate: user.birthDate?.toISOString().split('T')[0] || undefined,
  city: user.city || undefined,
  dojo: user.dojo || undefined,
  rank: user.rank || undefined,
  sensei: user.sensei || undefined,
  photoUrl: user.photoUrl || undefined,
  documentKey: user.documentKey ?? undefined,
  documentVerifiedAt: user.documentVerifiedAt?.toISOString() ?? undefined,
  cardId: user.cardId || undefined,
  reviewedBy: user.reviewedBy ?? undefined,
  reviewedAt: user.reviewedAt?.toISOString() ?? undefined,
  rejectionCategory: user.rejectionCategory ?? undefined,
  rejectionNote: user.rejectionNote ?? undefined,
  resubmittedAt: user.resubmittedAt?.toISOString() ?? undefined,
  paymentDetails: user.paymentDetails as UserDbData['paymentDetails']
});

const toDateOrNull = (value: string | null) => (value ? new Date(value) : null);

/**
 * Contas com o CPF informado (só dígitos). Compara pelos dígitos para achar
 * também cadastros antigos gravados com máscara ("000.000.000-00").
 */
export const findUsersByCpf = async (
  cpfDigits: string
): Promise<UserDbData[]> => {
  const rows = await db
    .select()
    .from(users)
    .where(sql`regexp_replace(${users.cpf}, '\\D', '', 'g') = ${cpfDigits}`);
  return rows.map(userDbData);
};

export const findUserByEmail = async (
  email: string
): Promise<UserDbData | null> => {
  const user = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!user || user.length === 0) return null;

  return userDbData(user[0]);
};

export const findUserById = async (Id: string): Promise<UserDbData | null> => {
  const user = await db.select().from(users).where(eq(users.id, Id)).limit(1);

  if (!user || user.length === 0) return null;

  return userDbData(user[0]);
};

export const findUserByCardId = async (
  cardId: string
): Promise<UserDbData | null> => {
  const user = await db
    .select()
    .from(users)
    .where(eq(users.cardId, cardId))
    .limit(1);

  if (!user || user.length === 0) return null;

  return userDbData(user[0]);
};

export const createUserInDb = async (
  data: Partial<UserDbData>
): Promise<void> => {
  const insertData = {
    id: data.id,
    name: data.name || '',
    lastName: data.lastName || '',
    email: data.email || '',
    status: data.status || 'pending',
    cpf: data.cpf,
    phone: data.phone,
    birthDate: data.birthDate ? new Date(data.birthDate) : null,
    city: data.city,
    dojo: data.dojo,
    rank: data.rank,
    sensei: data.sensei,
    photoUrl: data.photoUrl,
    cardId: data.cardId,
    paymentDetails: data.paymentDetails || null,
    createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
    updatedAt: data.updatedAt ? new Date(data.updatedAt) : new Date()
  };

  await db.insert(users).values(insertData);
};

export const updateUser = async (
  id: string,
  data: Partial<UserDbData>
): Promise<void> => {
  // Build update object with only provided fields
  const updateData: Partial<User> = {};

  if (data.name !== undefined) updateData.name = data.name;
  if (data.lastName !== undefined) updateData.lastName = data.lastName;
  if (data.email !== undefined) updateData.email = data.email;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.cpf !== undefined) updateData.cpf = data.cpf;
  if (data.phone !== undefined) updateData.phone = data.phone;
  if (data.birthDate !== undefined)
    updateData.birthDate = data.birthDate ? new Date(data.birthDate) : null;
  if (data.city !== undefined) updateData.city = data.city;
  if (data.dojo !== undefined) updateData.dojo = data.dojo;
  if (data.rank !== undefined) updateData.rank = data.rank;
  if (data.sensei !== undefined) updateData.sensei = data.sensei;
  if (data.photoUrl !== undefined) updateData.photoUrl = data.photoUrl;
  if (data.documentKey !== undefined) updateData.documentKey = data.documentKey;
  if (data.documentVerifiedAt !== undefined)
    updateData.documentVerifiedAt = toDateOrNull(data.documentVerifiedAt);
  if (data.cardId !== undefined) updateData.cardId = data.cardId;
  if (data.reviewedBy !== undefined) updateData.reviewedBy = data.reviewedBy;
  if (data.reviewedAt !== undefined)
    updateData.reviewedAt = toDateOrNull(data.reviewedAt);
  if (data.rejectionCategory !== undefined)
    updateData.rejectionCategory = data.rejectionCategory;
  if (data.rejectionNote !== undefined)
    updateData.rejectionNote = data.rejectionNote;
  if (data.resubmittedAt !== undefined)
    updateData.resubmittedAt = toDateOrNull(data.resubmittedAt);
  if (data.paymentDetails !== undefined)
    updateData.paymentDetails = data.paymentDetails;

  // Always update updatedAt
  updateData.updatedAt = new Date();

  if (Object.keys(updateData).length === 0) return;

  await db.update(users).set(updateData).where(eq(users.id, id));
};

export const updateUserStatus = async (
  Id: string,
  status: string
): Promise<void> => {
  await db
    .update(users)
    .set({
      status,
      updatedAt: new Date()
    })
    .where(eq(users.id, Id));
};

/**
 * Lista de praticantes para o admin: filtro opcional por status e busca por
 * nome, sobrenome, e-mail ou cardId (sem diferenciar maiúsculas). Ordem
 * alfabética por nome.
 */
export const findUsers = async ({
  status,
  search,
  limit = 20,
  offset = 0
}: {
  status?: string;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<{ data: UserDbData[]; total: number }> => {
  const conditions: SQL[] = [];
  if (status) conditions.push(eq(users.status, status));
  const term = search?.trim();
  if (term) {
    const pattern = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const match = or(
      ilike(sql`${users.name} || ' ' || ${users.lastName}`, pattern),
      ilike(users.email, pattern),
      ilike(users.cardId, pattern)
    );
    if (match) conditions.push(match);
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const [rows, totalResult] = await Promise.all([
    db
      .select()
      .from(users)
      .where(where)
      .orderBy(asc(users.name), asc(users.lastName))
      .limit(limit)
      .offset(offset),
    db.select({ count: count() }).from(users).where(where)
  ]);

  return {
    data: rows.map(userDbData),
    total: totalResult[0]?.count ?? 0
  };
};

export const findUsersByStatus = async (
  status: string,
  limit = 50,
  offset = 0
): Promise<{ data: UserDbData[]; total: number }> => {
  const [rows, totalResult] = await Promise.all([
    db
      .select()
      .from(users)
      .where(eq(users.status, status))
      .orderBy(asc(users.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: count() }).from(users).where(eq(users.status, status))
  ]);

  return {
    data: rows.map(userDbData),
    total: totalResult[0]?.count ?? 0
  };
};

/**
 * Limpeza diária: apaga contas abandonadas — criadas há mais de
 * `olderThanDays`, ainda em análise, nunca revisadas, sem CPF, sem foto e
 * sem pagamento. Quem tem histórico (aprovado, recusado, cancelado, pago)
 * nunca entra aqui. Os códigos de login da conta caem junto (cascade).
 */
export const deleteAbandonedUsers = async (
  olderThanDays = 30
): Promise<number> => {
  const deleted = await db
    .delete(users)
    .where(
      and(
        eq(users.status, 'pending'),
        sql`${users.reviewedAt} is null`,
        sql`${users.cpf} is null`,
        sql`${users.photoUrl} is null`,
        sql`coalesce((${users.paymentDetails}->>'alreadyPaid')::boolean, false) = false`,
        sql`${users.createdAt} < now() - make_interval(days => ${olderThanDays})`
      )
    )
    .returning({ id: users.id });
  return deleted.length;
};

/** Todas as fotos em uso (para não apagar nenhuma na limpeza do bucket). */
export const listPhotoUrls = async (): Promise<string[]> => {
  const rows = await db
    .select({ photoUrl: users.photoUrl })
    .from(users)
    .where(sql`${users.photoUrl} is not null`);
  return rows.map((row) => row.photoUrl as string);
};

/** Documentos aguardando conferência (para a limpeza do bucket privado). */
export const listDocumentKeys = async (): Promise<string[]> => {
  const rows = await db
    .select({ documentKey: users.documentKey })
    .from(users)
    .where(sql`${users.documentKey} is not null`);
  return rows.map((row) => row.documentKey as string);
};

/** Quantidade total de usuários (trava de segurança da limpeza de fotos). */
export const countUsers = async (): Promise<number> => {
  const [row] = await db.select({ count: count() }).from(users);
  return row?.count ?? 0;
};
