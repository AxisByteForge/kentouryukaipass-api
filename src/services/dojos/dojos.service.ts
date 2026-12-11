import { findAdminById } from '@/infra/database/repository/admins/admins-db.service';
import {
  createDojo,
  type DojoDbData,
  findDojoById,
  findDojoByName,
  listDojos,
  softDeleteDojo,
  updateDojo
} from '@/infra/database/repository/dojos/dojos-db.service';
import { requireAdminRole } from '@/services/admin-scope/admin-scope.service';
import { type Either, left, right } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';

export interface PublicDojo {
  id: string;
  name: string;
  city: string;
  isHeadquarters: boolean;
  /** Só id e nome dos senseis responsáveis (vazio: cuidado pelo presidente) */
  senseis: { id: string; name: string }[];
}

/** Lista para o praticante escolher o dojo (sem dados de admin). */
export const listPublicDojos = async (): Promise<
  Either<Failure, { dojos: PublicDojo[] }>
> => {
  const dojos = await listDojos();
  return right({
    dojos: dojos.map(({ id, name, city, isHeadquarters, senseis }) => ({
      id,
      name,
      city,
      isHeadquarters,
      senseis: senseis.map((sensei) => ({ id: sensei.id, name: sensei.name }))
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
    const admin = await findAdminById(id);
    if (!admin) return left({ reason: 'Sensei not found', statusCode: 404 });
    // Admin já vê todos os dojos: vinculá-lo a um dojo não teria efeito
    if (admin.role !== 'sensei') {
      return left({
        reason: 'Only senseis can be assigned to a dojo',
        statusCode: 422
      });
    }
  }
  return right(unique);
};

/** Endereço como chega do handler: CEP só dígitos; complemento opcional. */
export interface DojoAddressInput {
  zipCode?: string;
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
}

/** Complemento vazio vira nulo (apaga o que havia); ausente não muda nada. */
const addressFields = (input: DojoAddressInput) => ({
  zipCode: input.zipCode,
  street: input.street,
  number: input.number,
  neighborhood: input.neighborhood,
  complement:
    input.complement === undefined ? undefined : input.complement || null
});

export const createDojoAsAdmin = async (
  input: {
    adminId: string;
    name: string;
    city: string;
    senseiIds?: string[];
  } & Required<Omit<DojoAddressInput, 'complement'>> &
    Pick<DojoAddressInput, 'complement'>
): Promise<Either<Failure, DojoDbData>> => {
  const allowed = await requireAdminRole(input.adminId);
  if (allowed.isLeft()) return left(allowed.value);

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
    senseiIds: senseis.value,
    ...addressFields(input)
  });
  return right((await findDojoById(id)) as DojoDbData);
};

export const updateDojoAsAdmin = async (
  input: {
    adminId: string;
    dojoId: string;
    name?: string;
    city?: string;
    senseiIds?: string[];
  } & DojoAddressInput
): Promise<Either<Failure, DojoDbData>> => {
  const allowed = await requireAdminRole(input.adminId);
  if (allowed.isLeft()) return left(allowed.value);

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
    senseiIds: senseis.value,
    ...addressFields(input)
  });
  return right((await findDojoById(input.dojoId)) as DojoDbData);
};

/**
 * Exclusão lógica (só admin). Os praticantes continuam apontando para o dojo,
 * com o nome já impresso na carteirinha, mas ele some das listas e deixa de
 * valer: na próxima vez que salvarem o perfil precisam escolher outro dojo.
 * A matriz não pode ser apagada.
 */
export const deleteDojoAsAdmin = async (input: {
  adminId: string;
  dojoId: string;
}): Promise<Either<Failure, { message: string }>> => {
  const allowed = await requireAdminRole(input.adminId);
  if (allowed.isLeft()) return left(allowed.value);

  const dojo = await findDojoById(input.dojoId);
  if (!dojo) return left({ reason: 'Dojo not found', statusCode: 404 });
  if (dojo.isHeadquarters) {
    return left({
      reason: 'The headquarters dojo cannot be deleted',
      statusCode: 422
    });
  }
  await softDeleteDojo(dojo.id);
  return right({ message: 'Deleted' });
};

/** Lista completa (com senseis e nº de praticantes): só admin. */
export const listDojosAsAdmin = async (
  adminId: string
): Promise<Either<Failure, { dojos: DojoDbData[] }>> => {
  const allowed = await requireAdminRole(adminId);
  if (allowed.isLeft()) return left(allowed.value);
  return right({ dojos: await listDojos() });
};
