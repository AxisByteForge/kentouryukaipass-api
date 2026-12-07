import type { APIGatewayProxyResult } from 'aws-lambda';
import { z } from 'zod';
import {
  createDojoAsPresident,
  listDojosAsPresident,
  listPublicDojos,
  updateDojoAsPresident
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
  listDojosAsPresident(adminId)
);

const name = z.string().trim().min(2).max(255);
const city = z.string().trim().min(2).max(255);
// Lista completa dos senseis do dojo (substitui a anterior); [] = nenhum
const senseiIds = z.array(z.string().uuid()).max(20).optional();

const createSchema = z.object({ name, city, senseiIds });
const updateSchema = z.object({
  dojoId: z.string().uuid(),
  name: name.optional(),
  city: city.optional(),
  senseiIds
});

export const createDojo = adminHandler(async (event, adminId) => {
  const body = createSchema.parse(JSON.parse(event.body || '{}'));
  return createDojoAsPresident({ ...body, adminId });
}, 201);

export const updateDojo = adminHandler(async (event, adminId) => {
  const body = updateSchema.parse(JSON.parse(event.body || '{}'));
  return updateDojoAsPresident({ ...body, adminId });
});
