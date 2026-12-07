import type { Either } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import type { CardFilter } from '@/infra/database/repository/user/user-db.service';
import type { CardValidity } from '@/shared/utils/getCardValidity';
import type { PublicUserData } from '@/shared/utils/identityDocument';

export const USER_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'revoked'
] as const;

export type UserStatusFilter = (typeof USER_STATUSES)[number];

export interface ListUsersRequest {
  adminId: string;
  status?: UserStatusFilter;
  search?: string;
  /** id do dojo, ou 'none' para praticantes sem dojo (só presidente) */
  dojoId?: string;
  rank?: string;
  card?: CardFilter;
  reviewedBy?: string;
  limit: number;
  offset: number;
}

export interface ListUsersOutput {
  users: Array<PublicUserData & { validity: CardValidity }>;
  total: number;
  limit: number;
  offset: number;
}

export type ListUsersResponse = Either<Failure, ListUsersOutput>;
