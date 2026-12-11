import { z } from 'zod';
import {
  createAdminAsAdmin,
  createSenseiPhotoUpload,
  deleteAdminAsAdmin,
  getAdminMe,
  listAdminsAsAdmin,
  senseiPhotoUrlPrefix,
  updateAdminAsAdmin
} from '@/services/admin-team/admin-team.service';
import { ADMIN_ROLES } from '@/shared/utils/adminScope';
import { isValidCpf, onlyDigits } from '@/shared/utils/cpf';
import { adminHandler } from '../_shared/admin-handler';

export const adminMe = adminHandler(async (_event, adminId) =>
  getAdminMe(adminId)
);

export const listAdminTeam = adminHandler(async (_event, adminId) =>
  listAdminsAsAdmin(adminId)
);

const name = z.string().trim().min(2).max(255);
const lastName = z.string().trim().min(1).max(255);
// Guardados só com dígitos (aceita com ou sem máscara)
const cpf = z
  .string()
  .refine(isValidCpf, { message: 'Invalid CPF' })
  .transform(onlyDigits);
const phone = z
  .string()
  .transform(onlyDigits)
  .refine((value) => value.length >= 10 && value.length <= 11, {
    message: 'Invalid phone'
  });

// Só URLs da pasta `senseis/` do bucket de fotos (as que a própria API assinou)
const photoUrl = z
  .string()
  .trim()
  .max(512)
  .refine(
    (value) =>
      value.startsWith(
        senseiPhotoUrlPrefix(process.env.PROFILE_BUCKET_NAME as string)
      ),
    { message: 'Invalid photo URL' }
  )
  .optional();

const deleteSchema = z.object({ memberId: z.string().uuid() });

const createSchema = z.object({
  email: z.string().trim().email().max(255),
  name,
  lastName,
  cpf,
  phone,
  role: z.enum(ADMIN_ROLES).default('sensei'),
  photoUrl
});

const updateSchema = z.object({
  memberId: z.string().uuid(),
  name,
  lastName,
  cpf,
  phone,
  photoUrl
});

export const createAdminMember = adminHandler(async (event, adminId) => {
  const body = createSchema.parse(JSON.parse(event.body || '{}'));
  return createAdminAsAdmin({ ...body, adminId });
}, 201);

export const updateAdminMember = adminHandler(async (event, adminId) => {
  const body = updateSchema.parse(JSON.parse(event.body || '{}'));
  return updateAdminAsAdmin({ ...body, adminId });
});

export const senseiPhotoUpload = adminHandler(
  async (_event, adminId) => createSenseiPhotoUpload(adminId),
  201
);

export const deleteAdminMember = adminHandler(async (event, adminId) => {
  const body = deleteSchema.parse(JSON.parse(event.body || '{}'));
  return deleteAdminAsAdmin({ ...body, adminId });
});
