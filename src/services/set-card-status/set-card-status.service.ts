import {
  findUserById,
  updateUser
} from '@/infra/database/repository/user/user-db.service';
import { requirePresident } from '@/services/admin-scope/admin-scope.service';
import { left, right } from '@/shared/types/either';
import {
  REVOCATION_REASON_MIN,
  type SetCardStatusRequest,
  type SetCardStatusResponse
} from './set-card-status.service.interface';

/**
 * Cancelamento e reativação da carteirinha pelo admin da federação.
 * Cancelar (status 'revoked') invalida a carteirinha na hora — inclusive na
 * validação pública pelo QR Code — sem mexer no pagamento. Reativar devolve
 * o status 'approved' e a validade volta a valer pela data paga.
 * O motivo fica em rejectionNote (o mesmo campo da recusa do cadastro).
 */
export const setCardStatus = async (
  input: SetCardStatusRequest
): Promise<SetCardStatusResponse> => {
  // Cancelar e reativar é decisão só do presidente
  const president = await requirePresident(input.adminId);
  if (president.isLeft()) return left(president.value);

  const user = await findUserById(input.userId);

  if (!user) {
    return left({ reason: 'User not found', statusCode: 404 });
  }

  const reviewedAt = new Date().toISOString();

  if (input.action === 'revoke') {
    if (user.status !== 'approved') {
      return left({
        reason: `Only approved cards can be cancelled (current status: ${user.status})`,
        statusCode: 409
      });
    }

    const reason = input.reason?.trim() ?? '';
    if (reason.length < REVOCATION_REASON_MIN) {
      return left({
        reason: `Cancellation reason must have at least ${REVOCATION_REASON_MIN} characters`,
        statusCode: 400
      });
    }

    await updateUser(input.userId, {
      status: 'revoked',
      reviewedBy: input.adminId,
      reviewedAt,
      rejectionCategory: null,
      rejectionNote: reason
    });

    return right({ message: 'Card cancelled', status: 'revoked' });
  }

  if (user.status !== 'revoked') {
    return left({
      reason: `Only cancelled cards can be reinstated (current status: ${user.status})`,
      statusCode: 409
    });
  }

  await updateUser(input.userId, {
    status: 'approved',
    reviewedBy: input.adminId,
    reviewedAt,
    rejectionCategory: null,
    rejectionNote: null
  });

  return right({ message: 'Card reinstated', status: 'approved' });
};
