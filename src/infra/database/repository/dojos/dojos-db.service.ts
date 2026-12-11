import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';

import { admins, dojoSenseis, dojos, users } from '../../schemas';

export interface DojoSensei {
  id: string;
  name: string;
}

/** Endereço completo do dojo (a cidade/UF fica em `city`). */
export interface DojoAddress {
  /** CEP, só dígitos */
  zipCode: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  neighborhood: string | null;
}

export interface DojoDbData extends DojoAddress {
  id: string;
  name: string;
  city: string;
  isHeadquarters: boolean;
  /** Senseis responsáveis (vazio: os alunos ficam com o admin) */
  senseis: DojoSensei[];
  /** Praticantes vinculados (só nas listas do admin) */
  practitioners?: number;
}

const select = {
  id: dojos.id,
  name: dojos.name,
  city: dojos.city,
  isHeadquarters: dojos.isHeadquarters,
  zipCode: dojos.zipCode,
  street: dojos.street,
  number: dojos.number,
  complement: dojos.complement,
  neighborhood: dojos.neighborhood
};

/** Dojo apagado (exclusão lógica) não aparece em nenhuma consulta. */
const active = isNull(dojos.deletedAt);

type Row = DojoAddress & {
  id: string;
  name: string;
  city: string;
  isHeadquarters: boolean;
  practitioners?: number;
};

/** Senseis de cada dojo, por nome. */
const senseisByDojo = async (
  dojoIds: string[]
): Promise<Map<string, DojoSensei[]>> => {
  const map = new Map<string, DojoSensei[]>();
  if (!dojoIds.length) return map;
  const rows = await db
    .select({
      dojoId: dojoSenseis.dojoId,
      id: admins.id,
      name: sql<string>`trim(${admins.name} || ' ' || ${admins.lastName})`
    })
    .from(dojoSenseis)
    .innerJoin(admins, eq(admins.id, dojoSenseis.adminId))
    .where(and(inArray(dojoSenseis.dojoId, dojoIds), isNull(admins.deletedAt)))
    .orderBy(asc(admins.name), asc(admins.lastName));
  for (const row of rows) {
    const list = map.get(row.dojoId) ?? [];
    list.push({ id: row.id, name: row.name });
    map.set(row.dojoId, list);
  }
  return map;
};

const withSenseis = async (rows: Row[]): Promise<DojoDbData[]> => {
  const senseis = await senseisByDojo(rows.map((row) => row.id));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    city: row.city,
    isHeadquarters: row.isHeadquarters,
    zipCode: row.zipCode,
    street: row.street,
    number: row.number,
    complement: row.complement,
    neighborhood: row.neighborhood,
    senseis: senseis.get(row.id) ?? [],
    practitioners: row.practitioners
  }));
};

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
    .leftJoin(practitioners, eq(practitioners.dojoId, dojos.id))
    .where(active)
    .orderBy(desc(dojos.isHeadquarters), asc(dojos.name));
  return withSenseis(rows);
};

export const findDojoById = async (id: string): Promise<DojoDbData | null> => {
  const rows = await db
    .select(select)
    .from(dojos)
    .where(and(eq(dojos.id, id), active))
    .limit(1);
  const [dojo] = await withSenseis(rows);
  return dojo ?? null;
};

/** Para clientes antigos que ainda mandam o nome do dojo como texto. */
export const findDojoByName = async (
  name: string
): Promise<DojoDbData | null> => {
  const rows = await db
    .select(select)
    .from(dojos)
    .where(and(sql`lower(${dojos.name}) = lower(${name.trim()})`, active))
    .limit(1);
  const [dojo] = await withSenseis(rows);
  return dojo ?? null;
};

/** Ids dos dojos pelos quais o admin responde. */
export const findDojoIdsBySensei = async (
  adminId: string
): Promise<string[]> => {
  const rows = await db
    .select({ id: dojoSenseis.dojoId })
    .from(dojoSenseis)
    .innerJoin(dojos, eq(dojos.id, dojoSenseis.dojoId))
    .where(and(eq(dojoSenseis.adminId, adminId), active));
  return rows.map((row) => row.id);
};

export const createDojo = async (
  data: {
    name: string;
    city: string;
    senseiIds?: string[];
  } & Partial<DojoAddress>
): Promise<string> =>
  db.transaction(async (tx) => {
    const [row] = await tx
      .insert(dojos)
      .values({
        name: data.name,
        city: data.city,
        zipCode: data.zipCode,
        street: data.street,
        number: data.number,
        complement: data.complement,
        neighborhood: data.neighborhood
      })
      .returning({ id: dojos.id });
    if (data.senseiIds?.length) {
      await tx
        .insert(dojoSenseis)
        .values(data.senseiIds.map((adminId) => ({ dojoId: row.id, adminId })));
    }
    return row.id;
  });

/**
 * Atualiza o dojo. Se o nome mudou, atualiza também o nome gravado nos
 * praticantes (é o que sai impresso na carteirinha). `senseiIds` informado
 * substitui a lista inteira de senseis.
 */
export const updateDojo = async (
  id: string,
  data: {
    name?: string;
    city?: string;
    senseiIds?: string[];
  } & Partial<DojoAddress>
): Promise<void> => {
  await db.transaction(async (tx) => {
    await tx
      .update(dojos)
      .set({
        name: data.name,
        city: data.city,
        zipCode: data.zipCode,
        street: data.street,
        number: data.number,
        complement: data.complement,
        neighborhood: data.neighborhood,
        updatedAt: new Date()
      })
      .where(eq(dojos.id, id));
    if (data.name !== undefined) {
      await tx
        .update(users)
        .set({ dojo: data.name, updatedAt: new Date() })
        .where(eq(users.dojoId, id));
    }
    if (data.senseiIds !== undefined) {
      await tx.delete(dojoSenseis).where(eq(dojoSenseis.dojoId, id));
      if (data.senseiIds.length) {
        await tx
          .insert(dojoSenseis)
          .values(data.senseiIds.map((adminId) => ({ dojoId: id, adminId })));
      }
    }
  });
};

/**
 * Exclusão lógica: o dojo some das listas e deixa de valer para cadastro, mas
 * o registro (e o vínculo dos praticantes) fica.
 */
export const softDeleteDojo = async (id: string): Promise<void> => {
  await db
    .update(dojos)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(dojos.id, id), active));
};
