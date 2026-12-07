import { findAdminScope } from '@/infra/database/repository/admins/admins-db.service';
import { type Either, left, right } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import { type AdminScope, isAdminRole } from '@/shared/utils/adminScope';

/** Permissão atual do admin do token (403 se o admin não existe mais). */
export const getAdminScope = async (
  adminId: string
): Promise<Either<Failure, AdminScope>> => {
  const scope = await findAdminScope(adminId);
  if (!scope)
    return left({ reason: 'Administrator not found', statusCode: 403 });
  return right(scope);
};

/** Só o admin (cancelar carteirinha, cadastrar dojos e admins). */
export const requireAdminRole = async (
  adminId: string
): Promise<Either<Failure, AdminScope>> => {
  const scope = await getAdminScope(adminId);
  if (scope.isLeft()) return scope;
  if (!isAdminRole(scope.value)) {
    return left({
      reason: 'Only an admin can do this',
      statusCode: 403
    });
  }
  return scope;
};
