import { z } from 'zod';
import { KARATE_RANKS } from '@/shared/lib/config/karate-ranks';
import { listPendingUsers as listPendingUsersService } from '@/services/list-pending-users/list-pending-users.service';
import { adminHandler } from '../_shared/admin-handler';

const querySchema = z.object({
  dojoId: z.union([z.string().uuid(), z.literal('none')]).optional(),
  rank: z.enum(KARATE_RANKS).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

export const listPendingUsers = adminHandler(async (event, adminId) => {
  const params = event.queryStringParameters ?? {};
  const query = querySchema.parse({
    dojoId: params.dojoId || undefined,
    rank: params.rank || undefined,
    limit: params.limit,
    offset: params.offset
  });
  return listPendingUsersService({ ...query, adminId });
});
