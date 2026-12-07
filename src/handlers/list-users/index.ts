import { z } from 'zod';
import { CARD_FILTERS } from '@/infra/database/repository/user/user-db.service';
import { listUsers as listUsersService } from '@/services/list-users/list-users.service';
import { USER_STATUSES } from '@/services/list-users/list-users.service.interface';
import { KARATE_RANKS } from '@/shared/lib/config/karate-ranks';
import { adminHandler } from '../_shared/admin-handler';

const querySchema = z.object({
  status: z.enum(USER_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
  dojoId: z.union([z.string().uuid(), z.literal('none')]).optional(),
  rank: z.enum(KARATE_RANKS).optional(),
  card: z.enum(CARD_FILTERS).optional(),
  reviewedBy: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0)
});

const emptyToUndefined = (params: Record<string, string | undefined>) =>
  Object.fromEntries(
    Object.entries(params).map(([key, value]) => [key, value || undefined])
  );

export const listUsers = adminHandler(async (event, adminId) => {
  const query = querySchema.parse(
    emptyToUndefined(event.queryStringParameters ?? {})
  );
  return listUsersService({ ...query, adminId });
});
