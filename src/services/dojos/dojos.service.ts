import { findAdminById } from '@/infra/database/repository/admins/admins-db.service';
import {
  createDojo,
  type DojoDbData,
  findDojoById,
  findDojoByName,
  listDojos,
  updateDojo
} from '@/infra/database/repository/dojos/dojos-db.service';
import { requirePresident } from '@/services/admin-scope/admin-scope.service';
import { type Either, left, right } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';

export interface PublicDojo {
  id: string;
  name: string;
  city: string;
  isHeadquarters: boolean;
}

/** Lista para o praticante escolher o dojo (sem dados de admin). */
export const listPublicDojos = async (): Promise<
  Either<Failure, { dojos: PublicDojo[] }>
> => {
  const dojos = await listDojos();
  return right({
    dojos: dojos.map(({ id, name, city, isHeadquarters }) => ({
      id,
      name,
      city,
      isHeadquarters
    }))
  });
};

const checkResponsible = async (
  responsibleAdminId?: string | null
): Promise<Failure | null> => {
  if (!responsibleAdminId) return null;
  const admin = await findAdminById(responsibleAdminId);
  return admin
    ? null
    : { reason: 'Responsible administrator not found', statusCode: 404 };
};

export const createDojoAsPresident = async (input: {
  adminId: string;
  name: string;
  city: string;
  responsibleAdminId?: string | null;
}): Promise<Either<Failure, DojoDbData>> => {
  const president = await requirePresident(input.adminId);
  if (president.isLeft()) return left(president.value);

  if (await findDojoByName(input.name)) {
    return left({
      reason: 'A dojo with this name already exists',
      statusCode: 409
    });
  }
  const invalid = await checkResponsible(input.responsibleAdminId);
  if (invalid) return left(invalid);

  const id = await createDojo(input);
  return right((await findDojoById(id)) as DojoDbData);
};

export const updateDojoAsPresident = async (input: {
  adminId: string;
  dojoId: string;
  name?: string;
  city?: string;
  responsibleAdminId?: string | null;
}): Promise<Either<Failure, DojoDbData>> => {
  const president = await requirePresident(input.adminId);
  if (president.isLeft()) return left(president.value);

  const dojo = await findDojoById(input.dojoId);
  if (!dojo) return left({ reason: 'Dojo not found', statusCode: 404 });

  if (input.name && input.name.toLowerCase() !== dojo.name.toLowerCase()) {
    const clash = await findDojoByName(input.name);
    if (clash) {
      return left({
        reason: 'A dojo with this name already exists',
        statusCode: 409
      });
    }
  }
  const invalid = await checkResponsible(input.responsibleAdminId);
  if (invalid) return left(invalid);

  await updateDojo(input.dojoId, {
    name: input.name,
    city: input.city,
    responsibleAdminId: input.responsibleAdminId
  });
  return right((await findDojoById(input.dojoId)) as DojoDbData);
};

/** Lista completa (com responsável e nº de praticantes): só presidente. */
export const listDojosAsPresident = async (
  adminId: string
): Promise<Either<Failure, { dojos: DojoDbData[] }>> => {
  const president = await requirePresident(adminId);
  if (president.isLeft()) return left(president.value);
  return right({ dojos: await listDojos() });
};
