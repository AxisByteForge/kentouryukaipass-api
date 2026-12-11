import { z } from 'zod';
import { removeUserAsAdmin } from '@/services/remove-user/remove-user.service';
import { adminHandler } from '../_shared/admin-handler';

const schema = z.object({ userId: z.string().uuid() });

/** Só o admin (presidente) remove um praticante; o service confere o papel. */
export const removeUser = adminHandler(async (event, adminId) => {
  const body = schema.parse(JSON.parse(event.body || '{}'));
  return removeUserAsAdmin({ ...body, adminId });
});
