import { findUsers } from '@/infra/database/repository/user/user-db.service';
import { right } from '@/shared/types/either';
import { getCardValidity } from '@/shared/utils/getCardValidity';
import { withoutDocumentKey } from '@/shared/utils/identityDocument';
import type {
  ListUsersRequest,
  ListUsersResponse
} from './list-users.service.interface';

export const listUsers = async (
  input: ListUsersRequest
): Promise<ListUsersResponse> => {
  const { data, total } = await findUsers(input);

  return right({
    users: data.map((user) => ({
      ...withoutDocumentKey(user),
      validity: getCardValidity(user)
    })),
    total,
    limit: input.limit,
    offset: input.offset
  });
};
