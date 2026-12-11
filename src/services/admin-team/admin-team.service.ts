import { randomUUID } from 'node:crypto';
import {
  createAdmin,
  findAdminByCpf,
  findAdminByEmail,
  findAdminById,
  findDeletedAdminByEmail,
  listAdmins,
  restoreAdmin,
  softDeleteAdmin,
  updateAdmin
} from '@/infra/database/repository/admins/admins-db.service';
import { getPresignedUploadUrl } from '@/infra/storage/s3.service';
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
  /** Foto no painel de senseis (nula se ainda não enviaram) */
  photoUrl: string | null;
}

const toListItem = ({
  id,
  name,
  lastName,
  email,
  cpf,
  phone,
  role,
  photoUrl
}: Omit<AdminListItem, 'photoUrl'> & {
  photoUrl?: string | null;
}): AdminListItem => ({
  id,
  name,
  lastName,
  email,
  cpf,
  phone,
  role,
  photoUrl: photoUrl ?? null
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
  photoUrl?: string;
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

  const data = {
    name: input.name.trim(),
    lastName: input.lastName.trim(),
    cpf: input.cpf,
    phone: input.phone,
    role: input.role,
    photoUrl: input.photoUrl
  };
  // E-mail de um acesso apagado: reativa o mesmo registro (o e-mail é único)
  const deleted = await findDeletedAdminByEmail(email);
  if (deleted) {
    const restored = await restoreAdmin(deleted.id, data);
    if (restored) return right(toListItem(restored));
  }
  const admin = await createAdmin({ email, ...data });
  return right(toListItem(admin));
};

/**
 * Exclusão lógica de um sensei (só admin). Ele perde o acesso na hora, sai das
 * listas e dos dojos (que ficam com o presidente); o nome dele continua em
 * "analisado por" nos cadastros que decidiu. Cadastrar o mesmo e-mail de novo
 * reativa o acesso. Admins não são apagados por aqui, nem a si mesmo.
 */
export const deleteAdminAsAdmin = async (input: {
  adminId: string;
  memberId: string;
}): Promise<Either<Failure, { message: string }>> => {
  const allowed = await requireAdminRole(input.adminId);
  if (allowed.isLeft()) return left(allowed.value);

  if (input.memberId === input.adminId) {
    return left({ reason: 'You cannot delete yourself', statusCode: 422 });
  }
  const member = await findAdminById(input.memberId);
  if (!member) {
    return left({ reason: 'Administrator not found', statusCode: 404 });
  }
  if (member.role !== 'sensei') {
    return left({ reason: 'Only senseis can be deleted', statusCode: 422 });
  }
  await softDeleteAdmin(member.id);
  return right({ message: 'Deleted' });
};

/** Atualiza nome, CPF e telefone de um sensei/admin (e-mail e papel não mudam). */
export const updateAdminAsAdmin = async (input: {
  adminId: string;
  memberId: string;
  name: string;
  lastName: string;
  cpf: string;
  phone: string;
  photoUrl?: string;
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
    phone: input.phone,
    photoUrl: input.photoUrl
  });
  if (!updated) {
    return left({ reason: 'Administrator not found', statusCode: 404 });
  }
  return right(toListItem(updated));
};

/** Prefixo público das fotos de sensei; só URLs daqui são aceitas ao salvar. */
export const senseiPhotoUrlPrefix = (bucket: string) =>
  `https://${bucket}.s3.amazonaws.com/senseis/`;

/**
 * URL pré-assinada para o admin enviar a foto de um sensei (bucket público de
 * fotos, pasta `senseis/`). A pasta é separada de `users/` de propósito: a
 * limpeza diária só apaga fotos órfãs de `users/`.
 */
export const createSenseiPhotoUpload = async (
  adminId: string
): Promise<Either<Failure, { photoUrl: string; uploadUrl: string }>> => {
  const allowed = await requireAdminRole(adminId);
  if (allowed.isLeft()) return left(allowed.value);

  const bucket = process.env.PROFILE_BUCKET_NAME as string;
  const key = `senseis/${randomUUID()}/photo-${Date.now()}.jpg`;
  return right(await getPresignedUploadUrl(key, bucket));
};
