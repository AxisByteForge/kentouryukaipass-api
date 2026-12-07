import {
  createAdmin,
  findAdminByEmail,
  findAdminById,
  listAdmins
} from '@/infra/database/repository/admins/admins-db.service';
import { listDojos } from '@/infra/database/repository/dojos/dojos-db.service';
import { findUserByEmail } from '@/infra/database/repository/user/user-db.service';
import {
  getAdminScope,
  requirePresident
} from '@/services/admin-scope/admin-scope.service';
import { type Either, left, right } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import { type AdminRole, isPresident } from '@/shared/utils/adminScope';

export interface AdminMe {
  id: string;
  name: string;
  lastName: string;
  email: string;
  role: AdminRole;
  /** Dojos que este admin vê: todos (presidente) ou os dele (sensei) */
  dojos: Array<{
    id: string;
    name: string;
    city: string;
    isHeadquarters: boolean;
  }>;
}

/** Quem é o admin logado e o que ele vê (o site monta menus e filtros). */
export const getAdminMe = async (
  adminId: string
): Promise<Either<Failure, AdminMe>> => {
  const scope = await getAdminScope(adminId);
  if (scope.isLeft()) return left(scope.value);
  const admin = await findAdminById(adminId);
  if (!admin)
    return left({ reason: 'Administrator not found', statusCode: 403 });

  const all = await listDojos();
  const visible = isPresident(scope.value)
    ? all
    : all.filter((dojo) => scope.value.dojoIds.includes(dojo.id));

  return right({
    id: admin.id,
    name: admin.name,
    lastName: admin.lastName,
    email: admin.email,
    role: admin.role,
    dojos: visible.map(({ id, name, city, isHeadquarters }) => ({
      id,
      name,
      city,
      isHeadquarters
    }))
  });
};

export interface AdminListItem {
  id: string;
  name: string;
  lastName: string;
  email: string;
  role: AdminRole;
}

export const listAdminsAsPresident = async (
  adminId: string
): Promise<Either<Failure, { admins: AdminListItem[] }>> => {
  const president = await requirePresident(adminId);
  if (president.isLeft()) return left(president.value);
  const admins = await listAdmins();
  return right({
    admins: admins.map(({ id, name, lastName, email, role }) => ({
      id,
      name,
      lastName,
      email,
      role
    }))
  });
};

/**
 * Cadastra um admin (o login é pelo código no e-mail, como o praticante).
 * O e-mail não pode ser de um praticante: o login de admin vem primeiro e
 * a pessoa perderia o acesso à própria carteirinha.
 */
export const createAdminAsPresident = async (input: {
  adminId: string;
  email: string;
  name: string;
  lastName: string;
  role: AdminRole;
}): Promise<Either<Failure, AdminListItem>> => {
  const president = await requirePresident(input.adminId);
  if (president.isLeft()) return left(president.value);

  const email = input.email.trim().toLowerCase();
  if (await findAdminByEmail(email)) {
    return left({
      reason: 'An administrator with this e-mail already exists',
      statusCode: 409
    });
  }
  if (await findUserByEmail(email)) {
    return left({
      reason:
        'This e-mail belongs to a practitioner; use another e-mail for the admin access',
      statusCode: 409
    });
  }

  const admin = await createAdmin({
    email,
    name: input.name.trim(),
    lastName: input.lastName.trim(),
    role: input.role
  });
  return right({
    id: admin.id,
    name: admin.name,
    lastName: admin.lastName,
    email: admin.email,
    role: admin.role
  });
};
