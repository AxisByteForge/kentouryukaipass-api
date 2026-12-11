import type { APIGatewayProxyResult } from 'aws-lambda';
import { z } from 'zod';
import {
  createDojoAsAdmin,
  deleteDojoAsAdmin,
  listDojosAsAdmin,
  listPublicDojos,
  updateDojoAsAdmin
} from '@/services/dojos/dojos.service';
import { adminHandler, jsonResponse } from '../_shared/admin-handler';

/** Pública: a lista que o praticante usa para escolher o dojo. */
export const listDojosPublic = async (): Promise<APIGatewayProxyResult> => {
  const result = await listPublicDojos();
  return result.isLeft()
    ? jsonResponse(result.value.statusCode, { message: result.value.reason })
    : jsonResponse(200, result.value);
};

export const listDojosAdmin = adminHandler(async (_event, adminId) =>
  listDojosAsAdmin(adminId)
);

const name = z.string().trim().min(2).max(255);
const city = z.string().trim().min(2).max(255);
// Lista completa dos senseis do dojo (substitui a anterior); [] = nenhum
const senseiIds = z.array(z.string().uuid()).max(20).optional();

// CEP aceita "12345-678" e é guardado só com os 8 dígitos
const zipCode = z
  .string()
  .trim()
  .transform((value) => value.replace(/\D/g, ''))
  .pipe(z.string().length(8, 'CEP deve ter 8 dígitos'));
const street = z.string().trim().min(2).max(255);
const number = z.string().trim().min(1).max(20);
const neighborhood = z.string().trim().min(2).max(255);
// Complemento vazio apaga o que havia
const complement = z.string().trim().max(255).optional();

// Endereço completo é obrigatório no cadastro (complemento é opcional)
const createSchema = z.object({
  name,
  city,
  senseiIds,
  zipCode,
  street,
  number,
  neighborhood,
  complement
});
const updateSchema = z.object({
  dojoId: z.string().uuid(),
  name: name.optional(),
  city: city.optional(),
  senseiIds,
  zipCode: zipCode.optional(),
  street: street.optional(),
  number: number.optional(),
  neighborhood: neighborhood.optional(),
  complement
});
const deleteSchema = z.object({ dojoId: z.string().uuid() });

export const createDojo = adminHandler(async (event, adminId) => {
  const body = createSchema.parse(JSON.parse(event.body || '{}'));
  return createDojoAsAdmin({ ...body, adminId });
}, 201);

export const updateDojo = adminHandler(async (event, adminId) => {
  const body = updateSchema.parse(JSON.parse(event.body || '{}'));
  return updateDojoAsAdmin({ ...body, adminId });
});

export const deleteDojo = adminHandler(async (event, adminId) => {
  const body = deleteSchema.parse(JSON.parse(event.body || '{}'));
  return deleteDojoAsAdmin({ ...body, adminId });
});
