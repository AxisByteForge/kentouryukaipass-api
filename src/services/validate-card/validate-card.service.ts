import { findUserByCardId } from '@/infra/database/repository/user/user-db.service';
import { left, right } from '@/shared/types/either';
import { getCardValidity } from '@/shared/utils/getCardValidity';
import type {
  ValidateCardServiceRequest,
  ValidateCardUseCaseResponse
} from './validate-card.service.interface';

export const validateCard = async (
  input: ValidateCardServiceRequest
): Promise<ValidateCardUseCaseResponse> => {
  const user = await findUserByCardId(input.cardId);

  if (!user) {
    return left({
      reason: 'Card not found',
      statusCode: 404
    });
  }

  // Praticante removido: só diz que a carteirinha foi cancelada, sem nenhum
  // dado dele (foi tudo apagado, e o nome já é "Removido")
  if (user.deletedAt) {
    return right({
      cardId: input.cardId,
      isValid: false,
      reason: 'revoked',
      name: '',
      lastName: '',
      checkedAt: new Date().toISOString()
    });
  }

  const validity = getCardValidity(user);

  return right({
    cardId: input.cardId,
    isValid: validity.isValid,
    reason: validity.reason,
    validUntil: validity.validUntil,
    name: user.name,
    lastName: user.lastName,
    photoUrl: user.photoUrl,
    rank: user.rank,
    dojo: user.dojo,
    city: user.city,
    sensei: user.sensei,
    checkedAt: new Date().toISOString()
  });
};
