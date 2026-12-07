import { findUserById } from '@/infra/database/repository/user/user-db.service';
import { left, right } from '@/shared/types/either';
import { getCardValidity } from '@/shared/utils/getCardValidity';
import { withoutDocumentKey } from '@/shared/utils/identityDocument';
import type {
  GetMeServiceRequest,
  GetMeUseCaseResponse
} from './get-me.service.interface';

export const getMe = async (
  input: GetMeServiceRequest
): Promise<GetMeUseCaseResponse> => {
  const user = await findUserById(input.userId);

  if (!user) {
    return left({
      reason: 'User not found',
      statusCode: 404
    });
  }

  // reviewedBy (id do admin) é interno da federação
  const { reviewedBy: _reviewedBy, ...profile } = user;

  return right({
    ...withoutDocumentKey(profile),
    validity: getCardValidity(user)
  });
};
