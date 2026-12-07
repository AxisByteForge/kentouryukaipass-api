import { asc, count, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';

import { admins, dojos, users } from '../../schemas';

export interface DojoDbData {
  id: string;
  name: string;
  city: string;
  isHeadquarters: boolean;
  responsibleAdminId?: string;
  /** Nome do sensei responsável (só nas listas do admin) */
  responsibleName?: string;
  /** Praticantes vinculados (só nas listas do admin) */
  practitioners?: number;
}

const select = {
  id: dojos.id,
  name: dojos.name,
  city: dojos.city,
  isHeadquarters: dojos.isHeadquarters,
  responsibleAdminId: dojos.responsibleAdminId,
  responsibleName: sql<
    string | null
  >`nullif(trim(${admins.name} || ' ' || ${admins.lastName}), '')`
};

type Row = {
  id: string;
  name: string;
  city: string;
  isHeadquarters: boolean;
  responsibleAdminId: string | null;
  responsibleName: string | null;
  practitioners?: number;
};

const toData = (row: Row): DojoDbData => ({
  id: row.id,
  name: row.name,
  city: row.city,
  isHeadquarters: row.isHeadquarters,
  responsibleAdminId: row.responsibleAdminId ?? undefined,
  responsibleName: row.responsibleName ?? undefined,
  practitioners: row.practitioners
});

/** Matriz primeiro, depois por nome. */
export const listDojos = async (): Promise<DojoDbData[]> => {
  const practitioners = db
    .select({ dojoId: users.dojoId, total: count().as('total') })
    .from(users)
    .groupBy(users.dojoId)
    .as('practitioners');
  const rows = await db
    .select({
      ...select,
      practitioners: sql<number>`coalesce(${practitioners.total}, 0)::int`
    })
    .from(dojos)
    .leftJoin(admins, eq(admins.id, dojos.responsibleAdminId))
    .leftJoin(practitioners, eq(practitioners.dojoId, dojos.id))
    .orderBy(desc(dojos.isHeadquarters), asc(dojos.name));
  return rows.map(toData);
};

export const findDojoById = async (id: string): Promise<DojoDbData | null> => {
  const [row] = await db
    .select(select)
    .from(dojos)
    .leftJoin(admins, eq(admins.id, dojos.responsibleAdminId))
    .where(eq(dojos.id, id))
    .limit(1);
  return row ? toData(row) : null;
};

/** Para clientes antigos que ainda mandam o nome do dojo como texto. */
export const findDojoByName = async (
  name: string
): Promise<DojoDbData | null> => {
  const [row] = await db
    .select(select)
    .from(dojos)
    .leftJoin(admins, eq(admins.id, dojos.responsibleAdminId))
    .where(sql`lower(${dojos.name}) = lower(${name.trim()})`)
    .limit(1);
  return row ? toData(row) : null;
};

export const createDojo = async (data: {
  name: string;
  city: string;
  responsibleAdminId?: string | null;
}): Promise<string> => {
  const [row] = await db
    .insert(dojos)
    .values({
      name: data.name,
      city: data.city,
      responsibleAdminId: data.responsibleAdminId ?? null
    })
    .returning({ id: dojos.id });
  return row.id;
};

/**
 * Atualiza o dojo. Se o nome mudou, atualiza também o nome gravado nos
 * praticantes (é o que sai impresso na carteirinha).
 */
export const updateDojo = async (
  id: string,
  data: {
    name?: string;
    city?: string;
    responsibleAdminId?: string | null;
  }
): Promise<void> => {
  await db.transaction(async (tx) => {
    await tx
      .update(dojos)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(dojos.id, id));
    if (data.name !== undefined) {
      await tx
        .update(users)
        .set({ dojo: data.name, updatedAt: new Date() })
        .where(eq(users.dojoId, id));
    }
  });
};
