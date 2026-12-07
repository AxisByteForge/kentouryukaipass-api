import {
  createAdmin,
  findAdminByCpf,
  findAdminByEmail,
  findAdminById,
  listAdmins,
  updateAdmin
} from '@/infra/database/repository/admins/admins-db.service';
import { listDojos } from '@/infra/database/repository/dojos/dojos-db.service';
import { findUserByEmail } from '@/infra/database/repository/user/user-db.service';
import {
  getAdminScope,
  requireAdminRole
} from '@/services/admin-scope/admin-scope.service';
import { type Either, left, right } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import { type AdminRole, isAdminRole } from '@/shared/utils/adminScope';

export interface AdminMe {
  id: string;
  name: string;
  lastName: string;
  email: string;
  role: AdminRole;
  /** Dojos que este admin vê: todos (admin) ou os dele (sensei) */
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
  const visible = isAdminRole(scope.value)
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
  /** Só dígitos; vazio em cadastros antigos */
  cpf: string;
  phone: string;
  role: AdminRole;
}

const toListItem = ({
  id,
  name,
  lastName,
  email,
  cpf,
  phone,
  role
}: AdminListItem): AdminListItem => ({
  id,
  name,
  lastName,
  email,
  cpf,
  phone,
  role
});

/** O mesmo CPF não pode estar em dois acessos de admin/sensei. */
const cpfTaken = async (cpf: string, exceptId?: string) => {
  const other = await findAdminByCpf(cpf);
  return Boolean(other && other.id !== exceptId);
};

const CPF_TAKEN: Failure = {
  reason: 'Another administrator already uses this CPF',
  statusCode: 409
};

export const listAdminsAsAdmin = async (
  adminId: string
): Promise<Either<Failure, { admins: AdminListItem[] }>> => {
  const allowed = await requireAdminRole(adminId);
  if (allowed.isLeft()) return left(allowed.value);
  const admins = await listAdmins();
  return right({
    admins: admins.map(toListItem)
  });
};

/**
 * Cadastra um admin (o login é pelo código no e-mail, como o praticante).
 * O e-mail não pode ser de um praticante: o login de admin vem primeiro e
 * a pessoa perderia o acesso à própria carteirinha.
 */
export const createAdminAsAdmin = async (input: {
  adminId: string;
  email: string;
  name: string;
  lastName: string;
  /** Só dígitos, já validado no handler */
  cpf: string;
  phone: string;
  role: AdminRole;
}): Promise<Either<Failure, AdminListItem>> => {
  const allowed = await requireAdminRole(input.adminId);
  if (allowed.isLeft()) return left(allowed.value);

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

  if (await cpfTaken(input.cpf)) return left(CPF_TAKEN);

  const admin = await createAdmin({
    email,
    name: input.name.trim(),
    lastName: input.lastName.trim(),
    cpf: input.cpf,
    phone: input.phone,
    role: input.role
  });
  return right(toListItem(admin));
};

/** Atualiza nome, CPF e telefone de um sensei/admin (e-mail e papel não mudam). */
export const updateAdminAsAdmin = async (input: {
  adminId: string;
  memberId: string;
  name: string;
  lastName: string;
  cpf: string;
  phone: string;
}): Promise<Either<Failure, AdminListItem>> => {
  const allowed = await requireAdminRole(input.adminId);
  if (allowed.isLeft()) return left(allowed.value);

  if (!(await findAdminById(input.memberId))) {
    return left({ reason: 'Administrator not found', statusCode: 404 });
  }
  if (await cpfTaken(input.cpf, input.memberId)) return left(CPF_TAKEN);

  const updated = await updateAdmin(input.memberId, {
    name: input.name.trim(),
    lastName: input.lastName.trim(),
    cpf: input.cpf,
    phone: input.phone
  });
  if (!updated) {
    return left({ reason: 'Administrator not found', statusCode: 404 });
  }
  return right(toListItem(updated));
};
