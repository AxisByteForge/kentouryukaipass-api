import { findUsers } from '@/infra/database/repository/user/user-db.service';
import { getAdminScope } from '@/services/admin-scope/admin-scope.service';
import { left, right } from '@/shared/types/either';
import { canSeeDojoFilter, visibleDojoIds } from '@/shared/utils/adminScope';
import { getCardValidity } from '@/shared/utils/getCardValidity';
import { withoutDocumentKey } from '@/shared/utils/identityDocument';
import type {
  ListUsersRequest,
  ListUsersResponse
} from './list-users.service.interface';

export const listUsers = async (
  input: ListUsersRequest
): Promise<ListUsersResponse> => {
  const scope = await getAdminScope(input.adminId);
  if (scope.isLeft()) return left(scope.value);

  if (!canSeeDojoFilter(scope.value, input.dojoId)) {
    return left({
      reason: 'This dojo is not one you are responsible for',
      statusCode: 403
    });
  }

  const { adminId: _adminId, ...filters } = input;
  const { data, total } = await findUsers({
    ...filters,
    scopeDojoIds: visibleDojoIds(scope.value)
  });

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
