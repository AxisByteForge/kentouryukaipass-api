import { z } from 'zod';
import {
  createAdminAsPresident,
  getAdminMe,
  listAdminsAsPresident
} from '@/services/admin-team/admin-team.service';
import { ADMIN_ROLES } from '@/shared/utils/adminScope';
import { adminHandler } from '../_shared/admin-handler';

export const adminMe = adminHandler(async (_event, adminId) =>
  getAdminMe(adminId)
);

export const listAdminTeam = adminHandler(async (_event, adminId) =>
  listAdminsAsPresident(adminId)
);

const createSchema = z.object({
  email: z.string().trim().email().max(255),
  name: z.string().trim().min(2).max(255),
  lastName: z.string().trim().min(1).max(255),
  role: z.enum(ADMIN_ROLES).default('sensei')
});

export const createAdminMember = adminHandler(async (event, adminId) => {
  const body = createSchema.parse(JSON.parse(event.body || '{}'));
  return createAdminAsPresident({ ...body, adminId });
}, 201);
