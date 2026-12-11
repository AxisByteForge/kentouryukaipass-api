import { asc, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import {
  ADMIN_ROLES,
  type AdminRole,
  type AdminScope
} from '@/shared/utils/adminScope';

import { Admin, admins, users } from '../../schemas';
import { findDojoIdsBySensei } from '../dojos/dojos-db.service';
import { AdminsDbData } from './admins-db.interface';

// 'president' era o nome antigo do papel 'admin' (aceito para não tirar o
// acesso de ninguém enquanto o banco é atualizado)
const toRole = (value: string | null | undefined): AdminRole => {
  if (value === 'president') return 'admin';
  return ADMIN_ROLES.includes(value as AdminRole)
    ? (value as AdminRole)
    : 'sensei';
};

const userDbData = (admin: Admin): AdminsDbData => ({
  id: admin.id,
  name: admin.name || '',
  lastName: admin.lastName || '',
  email: admin.email || '',
  cpf: admin.cpf || '',
  phone: admin.phone || '',
  role: toRole(admin.role),
  photoUrl: admin.photoUrl ?? null,
  createdAt: admin.createdAt?.toISOString() || new Date().toISOString()
});

export const findAdminByEmail = async (
  email: string
): Promise<AdminsDbData | null> => {
  const admin = await db
    .select()
    .from(admins)
    .where(eq(admins.email, email))
    .limit(1);

  if (!admin || admin.length === 0) return null;

  return userDbData(admin[0]);
};

export const findAdminById = async (
  id: string
): Promise<AdminsDbData | null> => {
  const admin = await db
    .select()
    .from(admins)
    .where(eq(admins.id, id))
    .limit(1);

  if (!admin || admin.length === 0) return null;

  return userDbData(admin[0]);
};

/**
 * Permissão atual do admin, lida do banco a cada requisição (não do token):
 * mudar o papel ou o dojo de alguém vale na hora, sem esperar o token vencer.
 */
export const findAdminScope = async (
  adminId: string
): Promise<AdminScope | null> => {
  const admin = await findAdminById(adminId);
  if (!admin) return null;
  return {
    adminId: admin.id,
    role: admin.role,
    email: admin.email,
    cpf: admin.cpf || undefined,
    dojoIds: await findDojoIdsBySensei(adminId)
  };
};

export const listAdmins = async (): Promise<AdminsDbData[]> => {
  const rows = await db
    .select()
    .from(admins)
    .orderBy(asc(admins.name), asc(admins.lastName));
  return rows.map(userDbData);
};

export const createAdmin = async (data: {
  email: string;
  name: string;
  lastName: string;
  cpf: string;
  phone: string;
  role: AdminRole;
  photoUrl?: string;
}): Promise<AdminsDbData> => {
  const [row] = await db.insert(admins).values(data).returning();
  return userDbData(row);
};

/** CPF guardado só com dígitos. */
export const findAdminByCpf = async (
  cpf: string
): Promise<AdminsDbData | null> => {
  const [row] = await db
    .select()
    .from(admins)
    .where(eq(admins.cpf, cpf))
    .limit(1);
  return row ? userDbData(row) : null;
};

export const updateAdmin = async (
  id: string,
  data: {
    name: string;
    lastName: string;
    cpf: string;
    phone: string;
    // ausente = mantém a foto atual
    photoUrl?: string;
  }
): Promise<AdminsDbData | null> => {
  const [row] = await db
    .update(admins)
    .set(data)
    .where(eq(admins.id, id))
    .returning();
  return row ? userDbData(row) : null;
};

export const updateUserStatus = async (
  id: string,
  status: string
): Promise<void> => {
  await db
    .update(users)
    .set({
      status,
      updatedAt: new Date()
    })
    .where(eq(users.id, id));
};
