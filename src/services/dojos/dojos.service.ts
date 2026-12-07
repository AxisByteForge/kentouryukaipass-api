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

/** Senseis sem repetição; todos precisam existir como admin. */
const checkSenseis = async (
  senseiIds?: string[]
): Promise<Either<Failure, string[] | undefined>> => {
  if (senseiIds === undefined) return right(undefined);
  const unique = senseiIds.filter((id, i) => senseiIds.indexOf(id) === i);
  for (const id of unique) {
    if (!(await findAdminById(id))) {
      return left({ reason: 'Sensei not found', statusCode: 404 });
    }
  }
  return right(unique);
};

export const createDojoAsPresident = async (input: {
  adminId: string;
  name: string;
  city: string;
  senseiIds?: string[];
}): Promise<Either<Failure, DojoDbData>> => {
  const president = await requirePresident(input.adminId);
  if (president.isLeft()) return left(president.value);

  if (await findDojoByName(input.name)) {
    return left({
      reason: 'A dojo with this name already exists',
      statusCode: 409
    });
  }
  const senseis = await checkSenseis(input.senseiIds);
  if (senseis.isLeft()) return left(senseis.value);

  const id = await createDojo({
    name: input.name,
    city: input.city,
    senseiIds: senseis.value
  });
  return right((await findDojoById(id)) as DojoDbData);
};

export const updateDojoAsPresident = async (input: {
  adminId: string;
  dojoId: string;
  name?: string;
  city?: string;
  senseiIds?: string[];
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
  const senseis = await checkSenseis(input.senseiIds);
  if (senseis.isLeft()) return left(senseis.value);

  await updateDojo(input.dojoId, {
    name: input.name,
    city: input.city,
    senseiIds: senseis.value
  });
  return right((await findDojoById(input.dojoId)) as DojoDbData);
};

/** Lista completa (com senseis e nº de praticantes): só presidente. */
export const listDojosAsPresident = async (
  adminId: string
): Promise<Either<Failure, { dojos: DojoDbData[] }>> => {
  const president = await requirePresident(adminId);
  if (president.isLeft()) return left(president.value);
  return right({ dojos: await listDojos() });
};
